"""Cópia dos projetos na nuvem: GitHub (pelo git) e Google Drive ou outro serviço (pelo rclone).

Cada projeto escolhe um ou mais destinos, guardados nos dados do projeto (`nuvem.destinos`):
  {'tipo': 'git', 'url': 'https://github.com/…'}                        o repositório do projeto (remoto origin)
  {'tipo': 'rclone', 'remoto': 'gdrive', 'pasta': 'PhysicsTEX/Nome'}     uma pasta num serviço configurado no rclone
Enviar:  git → add, commit e push (se o GitHub tiver algo novo, reaplica por cima; conflito: para e mostra a
         comparação, e a pessoa escolhe arquivo por arquivo).
         rclone → sync no Google Drive (o que foi apagado vai para a lixeira do Drive) e copy nos outros (nada é
         apagado lá).
Trazer:  git → pull que só avança; rclone → copy --update (só o que está mais novo lá).
Nada sai do computador antes de o usuário ligar a nuvem no projeto; o primeiro envio mostra a lista antes.
Login: o do próprio `gh` e do próprio rclone (o PhysicsTEX não guarda senha nem chave nenhuma).

Rodando como programa (`python3 -m physicstex.nuvem enviar <pasta>`) faz um envio sozinho: é o que o PhysicsTEX
dispara ao fechar, num processo à parte que termina mesmo depois de a janela sumir.
"""
import json
import os
import re
import shlex
import shutil
import signal
import subprocess
import sys
import threading
import time
import tempfile
import unicodedata
from datetime import datetime
from difflib import SequenceMatcher
from pathlib import Path, PurePosixPath

from . import plataforma

PASTA_NUVEM = 'PhysicsTEX'
ESPERA_AUTO = int(os.environ.get('PHYSICSTEX_NUVEM_ESPERA') or 120)   # s depois do último Ctrl+S até o envio automático
HISTORICO = 30
# o que nunca vai para um serviço de arquivos (o git segue o .gitignore de cada projeto)
EXCLUIR = ['.git/**', '.physicstex/**', '*.aux', '*.log', '*.fls', '*.fdb_latexmk', '*.synctex.gz', '*.synctex',
           '*.synctex(busy)', '*.out', '*.toc', '*.lof', '*.lot', '*.bbl', '*.blg', '*.bcf', '*.run.xml', '*.nav',
           '*.snm', '*.vrb', '*.xdv', '*.dvi', '*.idx', '*.ilg', '*.ind', '*.ptex-tmp', '*~', '.~lock.*']
GITIGNORE = """# Criado pelo PhysicsTEX: arquivos temporários do LaTeX (o PhysicsTEX compila fora do projeto, outros editores não)
*.aux
*.log
*.fls
*.fdb_latexmk
*.synctex.gz
*.synctex(busy)
*.out
*.toc
*.lof
*.lot
*.bbl
*.blg
*.bcf
*.run.xml
*.nav
*.snm
*.vrb
*.xdv
*.dvi
build/
.physicstex/
"""


# ---------------------------------------------------------------- programas e contas
def _env():
    env = dict(os.environ)
    env.update({'GIT_TERMINAL_PROMPT': '0', 'GCM_INTERACTIVE': 'never', 'GH_PROMPT_DISABLED': '1',
                'LC_ALL': 'C.UTF-8', 'LANG': 'C.UTF-8'})
    return env


def _rodar(args, cwd=None, timeout=600):
    """(código, saída, erro) de um programa, sem nunca ficar esperando senha no terminal."""
    try:
        r = subprocess.run(args, cwd=cwd, capture_output=True, text=True, timeout=timeout, env=_env(),
                           stdin=subprocess.DEVNULL, errors='replace', **plataforma.run_kwargs())
        return r.returncode, r.stdout, r.stderr
    except subprocess.TimeoutExpired:
        return 124, '', 'Demorou demais (sem resposta em %d s).' % timeout
    except OSError as erro:
        return 127, '', str(erro)


def programa(nome):
    return plataforma.caminho_com_extensao(nome)


# Os quatro serviços da tela da nuvem. Os três do rclone entram pelo navegador (OAuth), sem terminal: o PhysicsTEX
# responde às perguntas do `rclone config create --non-interactive` e roda o `rclone authorize` que ele pede.
SERVICOS = {
    'github': {'rotulo': 'GitHub'},
    'drive': {'rotulo': 'Google Drive', 'remoto': 'physicstex-drive', 'args': ['scope=drive']},
    # sem Sites.Read.All (os sites SharePoint da instituição): só os arquivos. Contas de universidade e de empresa
    # costumam exigir a aprovação do administrador para essa permissão; para as de arquivos, não.
    'onedrive': {'rotulo': 'OneDrive', 'remoto': 'physicstex-onedrive', 'args': ['disable_site_permission=true']},
    'dropbox': {'rotulo': 'Dropbox', 'remoto': 'physicstex-dropbox', 'args': []},
}
OAUTH = ('drive', 'onedrive', 'dropbox')
# nesses, o que é apagado aqui vai para a lixeira do serviço e as versões antigas ficam guardadas: a pasta lá é um espelho
ESPELHO = ('drive', 'onedrive', 'dropbox')


def _config_rclone():
    """A configuração do rclone (só para saber quais serviços têm login: nada disto sai do processo)."""
    rc, out, _ = _rodar(['rclone', 'config', 'dump'], timeout=20)
    try:
        return json.loads(out) if rc == 0 else {}
    except ValueError:
        return {}


def servicos_rclone():
    """Os serviços configurados no rclone: [{'nome', 'tipo', 'rotulo'}]. Um serviço de login pelo navegador que ficou
    pela metade (sem token, de uma conexão cancelada) não conta."""
    if not programa('rclone'):
        return []
    r = []
    for nome, c in _config_rclone().items():
        tipo = c.get('type', '')
        if tipo in OAUTH and not c.get('token'):
            continue
        r.append({'nome': nome, 'tipo': tipo, 'rotulo': rotulo_servico(tipo), 'nosso': nome.startswith('physicstex-'),
                  'id_proprio': bool(c.get('client_id'))})
    return r


def desconectar(remoto):
    """Tira do rclone um serviço que o PhysicsTEX conectou (os do usuário, ele mesmo cuida)."""
    if not str(remoto).startswith('physicstex-'):
        raise PermissionError('Esse serviço foi configurado fora do PhysicsTEX: tire-o pelo rclone.')
    rc, out, err = _rodar(['rclone', 'config', 'delete', remoto], timeout=30)
    if rc != 0:
        raise RuntimeError('O rclone respondeu: ' + (err or out).strip()[:300])
    return True


def conta_github():
    """O login ativo do gh no github.com, ou None."""
    if not programa('gh'):
        return None
    rc, out, _ = _rodar(['gh', 'auth', 'status', '--json', 'hosts', '--hostname', 'github.com'], timeout=20)
    try:
        for conta in json.loads(out or '{}').get('hosts', {}).get('github.com', []):
            if conta.get('active') and conta.get('state') == 'success':
                return conta.get('login')
    except ValueError:
        pass
    return None


def contas():
    """Quem está conectado: GitHub (pelo gh) e os serviços configurados no rclone."""
    return {'git': bool(programa('git')), 'gh': bool(programa('gh')), 'rclone': bool(programa('rclone')),
            'github': conta_github(), 'servicos': servicos_rclone()}


def rotulo_servico(tipo):
    return {'drive': 'Google Drive', 'onedrive': 'OneDrive', 'dropbox': 'Dropbox', 'webdav': 'WebDAV (Nextcloud…)',
            'box': 'Box', 'mega': 'MEGA', 'pcloud': 'pCloud', 's3': 'S3', 'local': 'Pasta local', 'sftp': 'SFTP',
            'protondrive': 'Proton Drive', 'koofr': 'Koofr', 'yandex': 'Yandex Disk'}.get(tipo, tipo)


def tipo_servico(remoto):
    return next((s['tipo'] for s in servicos_rclone() if s['nome'] == remoto), None)


def nome_repositorio(nome):
    """Nome aceito pelo GitHub: sem acentos, espaços viram hífen."""
    s = unicodedata.normalize('NFKD', nome).encode('ascii', 'ignore').decode()
    s = re.sub(r'[^A-Za-z0-9._-]+', '-', s).strip('-.')
    return s[:90] or 'projeto-latex'


def _url_limpa(url):
    return re.sub(r'https://[^@/]+@', 'https://', url or '').strip()


# ---------------------------------------------------------------- git
def git_info(pasta):
    """O projeto é um repositório? Para onde aponta? Quanto falta enviar? (sem acessar a internet)"""
    pasta = str(pasta)
    if _rodar(['git', 'rev-parse', '--is-inside-work-tree'], pasta, 20)[0] != 0:
        return {'repo': False}
    raiz = _rodar(['git', 'rev-parse', '--show-toplevel'], pasta, 20)[1].strip()
    url = _url_limpa(_rodar(['git', 'remote', 'get-url', 'origin'], pasta, 20)[1].strip())
    alterados = [l for l in _rodar(['git', 'status', '--porcelain', '-uall'], pasta, 60)[1].splitlines() if l.strip()]
    frente = atras = 0
    rc, out, _ = _rodar(['git', 'rev-list', '--left-right', '--count', 'HEAD...@{u}'], pasta, 20)
    if rc == 0 and out.split():
        frente, atras = (int(x) for x in out.split()[:2])
    ramo = _rodar(['git', 'branch', '--show-current'], pasta, 20)[1].strip()
    return {'repo': True, 'raiz': raiz, 'mesma_pasta': os.path.normcase(os.path.realpath(raiz)) == os.path.normcase(os.path.realpath(pasta)), 'url': url,
            'github': 'github.com' in url, 'alterados': len(alterados), 'frente': frente, 'atras': atras, 'ramo': ramo}


def git_lista(pasta):
    """O que vai no próximo envio: [(situação, arquivo)]."""
    sit = {'??': 'novo', 'A': 'novo', 'M': 'mudou', 'D': 'apagado', 'R': 'renomeado'}
    r = []
    for l in _rodar(['git', 'status', '--porcelain', '-uall'], str(pasta), 60)[1].splitlines():
        if len(l) > 3:
            cod = l[:2].strip() or l[:2]
            r.append((sit.get(cod, sit.get(cod[:1], 'mudou')), l[3:].strip().strip('"')))
    return r


def arquivos_locais(pasta, limite=2000):
    """Arquivos do projeto que iriam para a nuvem (sem os temporários do LaTeX), para a prévia do primeiro envio."""
    import fnmatch
    base = Path(pasta)
    r = []
    for raiz, pastas, nomes in os.walk(base):
        pastas[:] = sorted(p for p in pastas if p not in ('.git', '.physicstex', 'build', '__pycache__'))
        for n in sorted(nomes):
            if any(fnmatch.fnmatch(n, padrao) for padrao in EXCLUIR if '/' not in padrao):
                continue
            r.append(('novo', (Path(raiz) / n).relative_to(base).as_posix()))
            if len(r) >= limite:
                return r
    return r


def _mensagem(arquivos):
    nomes = [Path(a).name for _, a in arquivos][:3]
    resto = len(arquivos) - len(nomes)
    lista = ', '.join(nomes) + (' e mais %d' % resto if resto > 0 else '')
    return 'PhysicsTEX: %s · %s' % (datetime.now().strftime('%d/%m/%Y %H:%M'), lista or 'sem arquivos')


def git_enviar(pasta):
    """add + commit + push. Devolve {'arquivos': n, 'texto': …} ou levanta RuntimeError com a explicação."""
    pasta = str(pasta)
    git_excluir_local(pasta)
    arquivos = git_lista(pasta)
    if arquivos:
        _rodar(['git', 'add', '-A'], pasta, 120)
        rc, out, err = _rodar(['git', 'commit', '-q', '-m', _mensagem(arquivos)], pasta, 120)
        if rc != 0 and 'nothing to commit' not in (out + err):
            raise RuntimeError('O git não conseguiu registrar as mudanças: ' + (err or out).strip()[:400])
    tem_upstream = _rodar(['git', 'rev-parse', '--abbrev-ref', '@{u}'], pasta, 20)[0] == 0
    if tem_upstream and _rodar(['git', 'rev-list', '--count', '@{u}..HEAD'], pasta, 20)[1].strip() == '0':
        return {'arquivos': 0, 'texto': 'Nada novo para enviar.'}
    args = ['git', 'push', '-q'] + ([] if tem_upstream else ['-u', 'origin', 'HEAD'])
    rc, out, err = _rodar(args, pasta, 600)
    if rc != 0 and re.search(r'rejected|fetch first|non-fast-forward', err):
        # o GitHub tem mudanças feitas em outro lugar: traz e reaplica as daqui por cima
        rc2, out2, err2 = _rodar(['git', 'pull', '-q', '--rebase', '--autostash'], pasta, 600)
        if rc2 != 0:
            _rodar(['git', 'rebase', '--abort'], pasta, 60)
            raise Conflito(git_conflitos(pasta))
        rc, out, err = _rodar(args, pasta, 600)
    if rc != 0:
        raise RuntimeError(_explicar_git(err or out))
    return {'arquivos': len(arquivos), 'texto': '%d arquivo%s enviado%s' % (len(arquivos), '' if len(arquivos) == 1 else 's', '' if len(arquivos) == 1 else 's')
            if arquivos else 'Envios pendentes mandados.'}


def _pdfs_compilados(pasta, lista):
    """Dos arquivos mudados, os PDFs compilados (main.pdf ao lado de main.tex): são refeitos a cada compilação."""
    return [a for s, a in lista if s == 'mudou' and a.endswith('.pdf') and '/' not in a
            and (Path(pasta) / a).with_suffix('.tex').is_file()]


def _descartar_pdfs(pasta):
    """Se a única mudança daqui é o PDF compilado (refeito a cada Ctrl+S), ela não deve travar o trazer."""
    lista = git_lista(pasta)
    pdfs = _pdfs_compilados(pasta, lista)
    if pdfs and len(pdfs) == len(lista):
        _rodar(['git', 'checkout', '--', *pdfs], pasta, 60)


def git_trazer(pasta):
    """Traz o que há de novo no GitHub. Só avança (nunca mistura por conta própria)."""
    pasta = str(pasta)
    rc, out, err = _rodar(['git', 'fetch', '-q', 'origin'], pasta, 300)
    if rc != 0:
        raise RuntimeError(_explicar_git(err))
    if git_info(pasta).get('atras'):
        _descartar_pdfs(pasta)
    info = git_info(pasta)
    if not info.get('atras'):
        return {'arquivos': 0, 'texto': 'Já está igual ao GitHub.'}
    antes = _rodar(['git', 'rev-parse', 'HEAD'], pasta, 20)[1].strip()
    if info['alterados'] or info['frente']:
        rc, out, err = _rodar(['git', 'pull', '-q', '--rebase', '--autostash'], pasta, 600)
        if rc != 0:
            _rodar(['git', 'rebase', '--abort'], pasta, 60)
            _git_guardar_daqui(pasta)
            raise Conflito(git_conflitos(pasta))
    else:
        rc, out, err = _rodar(['git', 'merge', '-q', '--ff-only', '@{u}'], pasta, 120)
        if rc != 0:
            raise RuntimeError(_explicar_git(err))
    mudados = [l for l in _rodar(['git', 'diff', '--name-only', antes, 'HEAD'], pasta, 60)[1].splitlines() if l]
    return {'arquivos': len(mudados), 'mudados': mudados[:200], 'texto': '%d arquivo%s atualizado%s do GitHub' % (
        len(mudados), '' if len(mudados) == 1 else 's', '' if len(mudados) == 1 else 's')}


def git_excluir_local(pasta):
    """.physicstex (revisão, leitura e a ligação com a nuvem, deste computador) nunca vai para o GitHub, mesmo num projeto
    com .gitignore próprio: entra no exclude local do git (que não é enviado)."""
    arq = Path(pasta) / '.git' / 'info' / 'exclude'
    try:
        texto = arq.read_text(encoding='utf-8') if arq.exists() else ''
        if '.physicstex/' not in texto.split():
            arq.parent.mkdir(parents=True, exist_ok=True)
            arq.write_text(texto + ('' if texto.endswith('\n') or not texto else '\n') + '.physicstex/\n', encoding='utf-8')
    except OSError:
        pass


def _git_guardar_daqui(pasta):
    """As mudanças ainda não registradas daqui viram uma versão (o histórico do git guarda tudo: nada se perde)."""
    git_excluir_local(pasta)
    if git_lista(pasta):
        _rodar(['git', 'add', '-A'], pasta, 120)
        _rodar(['git', 'commit', '-q', '-m', 'Mudanças deste computador (PhysicsTEX)'], pasta, 120)


def git_conflitos(pasta):
    """Os arquivos que o git não consegue juntar sozinho (daqui × GitHub), sem mexer em nada."""
    rc, out, err = _rodar(['git', 'merge-tree', '--write-tree', '--name-only', 'HEAD', '@{u}'], pasta, 120)
    if rc == 1:
        linhas = out.splitlines()[1:]
        arquivos = []
        for l in linhas:
            if not l.strip():
                break
            arquivos.append(l.strip())
        return arquivos
    # git antigo (sem merge-tree --write-tree): os mudados dos dois lados desde o ancestral comum
    base = _rodar(['git', 'merge-base', 'HEAD', '@{u}'], pasta, 30)[1].strip()
    daqui = set(_rodar(['git', 'diff', '--name-only', base, 'HEAD'], pasta, 60)[1].split())
    de_la = set(_rodar(['git', 'diff', '--name-only', base, '@{u}'], pasta, 60)[1].split())
    return sorted(daqui & de_la)


def git_verificar(pasta):
    """Ao abrir: busca no GitHub e, se o projeto estiver limpo e só atrasado, avança sozinho."""
    pasta = str(pasta)
    if _rodar(['git', 'fetch', '-q', 'origin'], pasta, 120)[0] != 0:
        return {'atras': 0, 'trouxe': None}
    if git_info(pasta).get('atras'):
        _descartar_pdfs(pasta)
    info = git_info(pasta)
    if info.get('atras') and not info['alterados'] and not info['frente']:
        return {'atras': info['atras'], 'trouxe': git_trazer(pasta)}
    return {'atras': info.get('atras', 0), 'trouxe': None}


def git_preparar(pasta, criar_github=None, url=None, incluir_pdf=True, principal=None):
    """Deixa o projeto pronto para ir ao GitHub: git init (se preciso), .gitignore, primeira versão e o remoto
    (repositório novo pelo gh, ou um endereço dado). criar_github = {'nome': …, 'privado': bool}."""
    pasta = str(pasta)
    info = git_info(pasta)
    if info['repo'] and info.get('url'):
        return info                    # já tem para onde ir: o primeiro envio é um envio normal
    if not info['repo']:
        rc, _, err = _rodar(['git', 'init', '-q', '-b', 'main'], pasta, 60)
        if rc != 0:
            raise RuntimeError('git init falhou: ' + err.strip()[:300])
    gi = Path(pasta) / '.gitignore'
    if not gi.exists():
        texto = GITIGNORE
        if not incluir_pdf and principal:
            texto += '\n# o PDF compilado (fica de fora para o histórico não crescer a cada compilação)\n/%s\n' % (
                Path(principal).with_suffix('.pdf').as_posix())
        gi.write_text(texto, encoding='utf-8')
    if git_lista(pasta) or _rodar(['git', 'rev-parse', 'HEAD'], pasta, 20)[0] != 0:
        _rodar(['git', 'add', '-A'], pasta, 120)
        rc, out, err = _rodar(['git', 'commit', '-q', '-m', 'Primeira versão na nuvem (PhysicsTEX)'], pasta, 120)
        if rc != 0 and 'nothing to commit' not in out + err:
            raise RuntimeError('O git não conseguiu registrar os arquivos: ' + (err or out).strip()[:400])
    if criar_github:
        nome = nome_repositorio(criar_github.get('nome') or Path(pasta).name)
        args = ['gh', 'repo', 'create', nome, '--private' if criar_github.get('privado', True) else '--public',
                '--source', pasta, '--remote', 'origin', '--push']
        rc, out, err = _rodar(args, pasta, 600)
        if rc != 0:
            raise RuntimeError('Não consegui criar o repositório no GitHub: ' + (err or out).strip()[:400])
    elif url:
        _rodar(['git', 'remote', 'add', 'origin', url], pasta, 20)
        rc, out, err = _rodar(['git', 'push', '-q', '-u', 'origin', 'HEAD'], pasta, 600)
        if rc != 0:
            raise RuntimeError(_explicar_git(err))
    r = git_info(pasta)
    r['enviados'] = len([l for l in _rodar(['git', 'ls-files'], pasta, 60)[1].splitlines() if l])
    return r


def _explicar_git(err):
    err = (err or '').strip()
    if re.search(r'Authentication failed|could not read Username|terminal prompts disabled|403', err):
        return 'O GitHub não aceitou o envio: entre na sua conta de novo (botão da nuvem → GitHub).'
    if re.search(r'Could not resolve host|unable to access|Failed to connect|Network is unreachable', err):
        return 'Sem conexão com o GitHub agora. As mudanças ficam guardadas aqui e vão no próximo envio.'
    if 'Repository not found' in err:
        return 'O repositório não existe mais no GitHub (ou a sua conta não tem acesso a ele).'
    return 'O git respondeu: ' + err[:400]


# ---------------------------------------------------------------- rclone (Google Drive e outros)
def _alvo(dest):
    return '%s:%s' % (dest['remoto'], dest['pasta'])


def _rclone_log(err):
    """Conta o que o rclone fez a partir do log em JSON."""
    copiados, apagados, erros = [], [], []
    for linha in err.splitlines():
        try:
            e = json.loads(linha)
        except ValueError:
            continue
        msg, obj = e.get('msg', ''), e.get('object', '')
        if (msg.startswith('Copied') or msg.startswith('Skipped copy as --dry-run')) and obj:
            copiados.append(obj)
        elif (msg.startswith(('Deleted', 'Moved into backup')) or msg.startswith('Skipped delete as --dry-run')) and obj:
            apagados.append(obj)
        elif e.get('level') == 'error':
            erros.append(msg)
    return copiados, apagados, erros


# ---------------------------------------------------------------- sincronização segura (Drive, OneDrive, Dropbox…)
# Três vias: o que está aqui, o que está lá e como os dois estavam na última sincronia (a "base", guardada por
# destino). Com ela dá para saber QUEM mudou cada arquivo:
#   só aqui → envia;  só lá → traz;  nos dois lados (e diferentes) → CONFLITO: não toca em nada, avisa e a pessoa
#   compara e escolhe.  Um apagado de um lado só some do outro se o outro não mudou.
# Nada se perde: o que é sobrescrito ou apagado lá vai para <pasta>/.versoes/<projeto>/<data> no próprio serviço;
# o que é substituído ou apagado aqui vai para ~/.local/share/physicstex/recuperacao/<projeto>/<data>.
class Conflito(RuntimeError):
    """Arquivos mudados nos dois lados: nada foi sobrescrito; a pessoa escolhe (tela de comparação)."""
    def __init__(self, arquivos, texto=''):
        self.arquivos = list(arquivos)
        n = len(self.arquivos)
        super().__init__(texto or ('1 arquivo mudou aqui e na nuvem' if n == 1 else '%d arquivos mudaram aqui e na nuvem' % n)
                         + ': nada foi sobrescrito. Compare e escolha.')


def _exclusoes():
    return ['--exclude=' + p for p in EXCLUIR]


def _tempo(texto):
    t = re.sub(r'(\.\d{6})\d+', r'\1', str(texto or '').replace('Z', '+00:00'))
    try:
        return int(datetime.fromisoformat(t).timestamp())
    except ValueError:
        return 0


def _listar_arquivos(alvo):
    """{caminho relativo: [segundos, tamanho]} dos arquivos (com as mesmas exclusões do envio)."""
    rc, out, err = _rodar(['rclone', 'lsjson', '-R', '--files-only', str(alvo)] + _exclusoes(), None, 900)
    if rc != 0:
        if re.search(r'directory not found|not found|no such file|doesn.t exist', err, re.I):
            return {}
        raise RuntimeError(_explicar_rclone(err, []))
    # o horário exato que cada lado informa (só é comparado com ele mesmo, na sincronia seguinte) e o tamanho
    return {i['Path']: [str(i.get('ModTime') or ''), int(i.get('Size', -1))] for i in json.loads(out or '[]')}


def _com_lista(caminhos, funcao):
    with tempfile.NamedTemporaryFile('w', suffix='.txt', delete=False, encoding='utf-8') as f:
        f.write('\n'.join(caminhos) + '\n')
        nome = f.name
    try:
        return funcao(nome)
    finally:
        os.unlink(nome)


def _iguais(pasta, dest, candidatos):
    """Dos candidatos (existem dos dois lados), os de conteúdo igual (pelo hash; o rclone escolhe qual)."""
    if not candidatos:
        return set()
    rc, out, err = _com_lista(candidatos, lambda lista: _rodar(
        ['rclone', 'check', str(pasta), _alvo(dest), '--combined', '-', '--files-from', lista], None, 900))
    return {l[2:] for l in out.splitlines() if l.startswith('= ')}


# A ligação com a nuvem também fica DENTRO da pasta do projeto (.physicstex/nuvem.json: os destinos e a base de cada
# um): mover ou renomear a pasta não desliga a nuvem. A .physicstex nunca vai para a nuvem (é deste computador).
def _arq_ligacao(pasta):
    return Path(pasta) / '.physicstex' / 'nuvem.json'


def ler_ligacao(pasta):
    try:
        d = json.loads(_arq_ligacao(pasta).read_text(encoding='utf-8'))
        return d if isinstance(d, dict) else {}
    except (OSError, ValueError):
        return {}


def gravar_ligacao(pasta, **mud):
    arq = _arq_ligacao(pasta)
    d = ler_ligacao(pasta)
    d.update(mud)
    try:
        arq.parent.mkdir(parents=True, exist_ok=True)
        tmp = arq.with_suffix('.tmp')
        tmp.write_text(json.dumps(d), encoding='utf-8')
        os.replace(tmp, arq)
    except OSError:
        pass


def _arq_base_antigo(pasta):
    from . import locais
    return locais.pasta_config() / 'nuvem-base' / (locais.chave(str(pasta)) + '.json')


def ler_base(pasta, dest):
    nome = nome_destino(dest)
    bases = ler_ligacao(pasta).get('bases') or {}
    if nome in bases:
        return bases[nome]
    try:                                    # da versão de antes, guardada fora da pasta
        return json.loads(_arq_base_antigo(pasta).read_text(encoding='utf-8')).get(nome)
    except (OSError, ValueError):
        return None


def gravar_base(pasta, dest, base):
    bases = dict(ler_ligacao(pasta).get('bases') or {})
    bases[nome_destino(dest)] = base
    gravar_ligacao(pasta, bases=bases)


def _carimbo():
    return time.strftime('%Y-%m-%d %H-%M-%S')


def pasta_recuperacao(pasta):
    raiz = plataforma.pasta_dados_usuario() / 'recuperacao'
    return raiz / Path(pasta).name


def _versoes_la(dest, carimbo):
    """PhysicsTEX/Projeto → PhysicsTEX/.versoes/Projeto/<data> (ao lado, nunca dentro da pasta sincronizada)."""
    p = PurePosixPath(dest['pasta'])
    alvo = PurePosixPath('.versoes', p.name, carimbo) if str(p.parent) in ('.', '') else p.parent / '.versoes' / p.name / carimbo
    return '%s:%s' % (dest['remoto'], alvo.as_posix())


def rclone_planejar(pasta, dest, base):
    """O que fazer com cada arquivo (sem mudar nada)."""
    aqui, la = _listar_arquivos(pasta), _listar_arquivos(_alvo(dest))
    base = base if isinstance(base, dict) else None
    plano = {'enviar': [], 'trazer': [], 'apagar_la': [], 'apagar_aqui': [], 'conflitos': [], 'iguais': [],
             'aqui': aqui, 'la': la, 'tem_base': base is not None}
    candidatos = []
    for rel in sorted(set(aqui) | set(la) | set(base or {})):
        a, l, b = aqui.get(rel), la.get(rel), (base or {}).get(rel)
        if b is None:
            if a and not l:
                plano['enviar'].append(rel)
            elif l and not a:
                plano['trazer'].append(rel)
            elif a and l:
                candidatos.append(rel)
            continue
        mudou_aqui = a is None or a != b.get('a')
        mudou_la = l is None or l != b.get('l')
        if not mudou_aqui and not mudou_la:
            plano['iguais'].append(rel)
        elif mudou_aqui and not mudou_la:
            plano['enviar' if a else 'apagar_la'].append(rel)
        elif mudou_la and not mudou_aqui:
            plano['trazer' if l else 'apagar_aqui'].append(rel)
        elif a and l:
            candidatos.append(rel)
        elif a or l:                       # apagado de um lado e mudado do outro
            plano['conflitos'].append(rel)
    iguais = _iguais(pasta, dest, candidatos)
    for rel in candidatos:
        plano['iguais' if rel in iguais else 'conflitos'].append(rel)
    return plano


def _rclone_ok(args, tempo=1800):
    rc, out, err = _rodar(args, None, tempo)
    _, _, erros = _rclone_log(err)
    if rc != 0:
        raise RuntimeError(_explicar_rclone(err, erros))


def rclone_aplicar(pasta, dest, enviar=(), trazer=(), apagar_la=(), apagar_aqui=(), carimbo=None):
    """Faz as cópias com rede de segurança dos dois lados (nada é perdido)."""
    carimbo = carimbo or _carimbo()
    log = ['--use-json-log', '-v', '--stats', '0']
    if enviar:
        _com_lista(list(enviar), lambda lista: _rclone_ok(['rclone', 'copy', str(pasta), _alvo(dest), '--files-from', lista,
                                                           '--backup-dir', _versoes_la(dest, carimbo)] + log))
    if apagar_la:
        _com_lista(list(apagar_la), lambda lista: _rclone_ok(['rclone', 'move', _alvo(dest), _versoes_la(dest, carimbo),
                                                              '--files-from', lista] + log))
    if trazer:
        rec = pasta_recuperacao(pasta) / carimbo
        _com_lista(list(trazer), lambda lista: _rclone_ok(['rclone', 'copy', _alvo(dest), str(pasta), '--files-from', lista,
                                                           '--backup-dir', str(rec)] + log))
    for rel in apagar_aqui:
        origem = Path(pasta) / rel
        if origem.exists():
            alvo = pasta_recuperacao(pasta) / carimbo / rel
            alvo.parent.mkdir(parents=True, exist_ok=True)
            shutil.move(str(origem), str(alvo))


def _contar(n, um, varios):
    return '%d %s' % (n, um if n == 1 else varios)


def rclone_sincronizar(pasta, dest, enviar=True, trazer=True):
    """Envia o que só mudou aqui, traz o que só mudou lá e deixa os conflitos para a pessoa (Conflito)."""
    base = ler_base(pasta, dest)
    plano = rclone_planejar(pasta, dest, base)
    feito_env = plano['enviar'] if enviar else []
    feito_tra = plano['trazer'] if trazer else []
    apaga_la = plano['apagar_la'] if enviar and plano['tem_base'] else []
    apaga_aqui = plano['apagar_aqui'] if trazer and plano['tem_base'] else []
    rclone_aplicar(pasta, dest, feito_env, feito_tra, apaga_la, apaga_aqui)
    # a nova base: o que ficou igual nos dois lados. Do lado que mudou na cópia, o valor de depois; do outro, o de
    # antes (uma mudança feita durante a cópia não é tomada por sincronizada)
    depois_aqui = _listar_arquivos(pasta) if feito_tra else plano['aqui']
    depois_la = _listar_arquivos(_alvo(dest)) if feito_env else plano['la']
    nova = {}
    antiga = base or {}
    pendentes = set(plano['conflitos']) | (set() if enviar else set(plano['enviar']) | set(plano['apagar_la'])) | \
        (set() if trazer else set(plano['trazer']) | set(plano['apagar_aqui']))
    for rel in set(depois_aqui) | set(depois_la):
        if rel in pendentes:
            if rel in antiga:
                nova[rel] = antiga[rel]
            continue
        a = depois_aqui.get(rel) if rel in feito_tra else plano['aqui'].get(rel)
        l = depois_la.get(rel) if rel in feito_env else plano['la'].get(rel)
        if a and l:
            nova[rel] = {'a': a, 'l': l}
    gravar_base(pasta, dest, nova)
    partes = []
    if feito_env:
        partes.append(_contar(len(feito_env), 'arquivo enviado', 'arquivos enviados'))
    if feito_tra:
        partes.append(_contar(len(feito_tra), 'arquivo trazido', 'arquivos trazidos'))
    if apaga_la:
        partes.append(_contar(len(apaga_la), 'apagado lá', 'apagados lá'))
    if apaga_aqui:
        partes.append(_contar(len(apaga_aqui), 'apagado aqui (guardado na recuperação)', 'apagados aqui (guardados na recuperação)'))
    r = {'arquivos': len(feito_env) + len(feito_tra), 'mudados': (feito_tra + apaga_aqui)[:200], 'enviados': feito_env[:300],
         'conflitos': plano['conflitos'], 'texto': ', '.join(partes) if partes else 'Tudo igual à nuvem.'}
    if plano['conflitos']:
        e = Conflito(plano['conflitos'])
        e.resultado = r
        raise e
    return r


def rclone_trazer(pasta, dest):
    return rclone_sincronizar(pasta, dest, enviar=False, trazer=True)


def rclone_trazer_tudo(pasta, dest):
    """Para "Baixar da nuvem": a pasta é nova, então tudo vem (e a base já fica marcada)."""
    args = ['rclone', 'copy', _alvo(dest), str(pasta), '--use-json-log', '-v', '--stats', '0'] + _exclusoes()
    rc, out, err = _rodar(args, None, 1800)
    copiados, _, erros = _rclone_log(err)
    if rc != 0:
        raise RuntimeError(_explicar_rclone(err, erros))
    aqui, la = _listar_arquivos(pasta), _listar_arquivos(_alvo(dest))
    gravar_base(pasta, dest, {rel: {'a': aqui[rel], 'l': la[rel]} for rel in set(aqui) & set(la)})
    return {'arquivos': len(copiados), 'mudados': copiados[:200], 'texto': '%d arquivo%s trazido%s da nuvem' % (
        len(copiados), '' if len(copiados) == 1 else 's', '' if len(copiados) == 1 else 's')}


def _explicar_rclone(err, erros):
    texto = ' '.join(erros) or err
    if re.search(r'invalid_grant|token expired|oauth2|unauthorized|401', texto, re.I):
        return 'A conexão com o serviço expirou: conecte de novo (botão da nuvem, na barra de ícones).'
    if re.search(r'no such host|dial tcp|connection refused|network is unreachable|timeout', texto, re.I):
        return 'Sem conexão com a nuvem agora. As mudanças ficam aqui e vão no próximo envio.'
    if re.search(r"didn't find section in config file|not found in config", texto, re.I):
        return 'Esse serviço não está mais configurado no rclone.'
    return 'O rclone respondeu: ' + texto.strip()[:400]


def rclone_listar(remoto):
    """Projetos guardados na pasta PhysicsTEX de um serviço."""
    rc, out, err = _rodar(['rclone', 'lsjson', '%s:%s' % (remoto, PASTA_NUVEM), '--dirs-only'], None, 120)
    if rc != 0:
        if re.search(r'directory not found|not found', err, re.I):
            return []
        raise RuntimeError(_explicar_rclone(err, []))
    itens = json.loads(out or '[]')
    return [{'nome': i['Name'], 'quando': i.get('ModTime', '')} for i in itens if not i['Name'].startswith('.')]   # .versoes


def github_listar():
    rc, out, err = _rodar(['gh', 'repo', 'list', '--limit', '300', '--json',
                           'name,nameWithOwner,description,updatedAt,isPrivate,url'], None, 120)
    if rc != 0:
        raise RuntimeError('Não consegui listar os repositórios do GitHub: ' + err.strip()[:300])
    lista = json.loads(out or '[]')
    lista.sort(key=lambda r: r.get('updatedAt') or '', reverse=True)
    return lista


def baixar(origem, pasta_mae):
    """Traz um projeto da nuvem para uma pasta nova dentro de `pasta_mae`. Devolve (caminho, destino)."""
    if origem['tipo'] == 'git':
        nome = origem.get('nome') or Path(origem['url']).stem
        alvo = Path(pasta_mae) / nome
        if alvo.exists():
            raise FileExistsError('Já existe uma pasta com esse nome: %s' % alvo)
        rc, out, err = _rodar(['git', 'clone', '-q', origem['url'], str(alvo)], None, 1800)
        if rc != 0:
            raise RuntimeError(_explicar_git(err))
        return str(alvo), {'tipo': 'git', 'url': _url_limpa(origem['url']), 'confirmado': True}
    alvo = Path(pasta_mae) / origem['nome']
    if alvo.exists():
        raise FileExistsError('Já existe uma pasta com esse nome: %s' % alvo)
    alvo.mkdir(parents=True)
    dest = {'tipo': 'rclone', 'remoto': origem['remoto'], 'pasta': '%s/%s' % (PASTA_NUVEM, origem['nome']), 'confirmado': True}
    try:
        rclone_trazer_tudo(alvo, dest)
    except RuntimeError:
        shutil.rmtree(alvo, ignore_errors=True)
        raise
    return str(alvo), dest


# ---------------------------------------------------------------- conectar uma conta (sem terminal)
class Conexao:
    """Entrar numa conta pelo navegador. GitHub: o `gh auth login --web` dá um código de uso único, que a página mostra
    (a pessoa cola no site). Google Drive, OneDrive e Dropbox: o rclone abre um servidor local, o navegador vai à página
    de autorização do serviço e volta com o token. Uma conexão de cada vez; os passos chegam como eventos 'nuvem'
    {estado: 'conexao', servico, passo: codigo|navegador|criar|terminando|ok|erro|cancelado}."""
    ESPERA = 600            # s para a pessoa autorizar no navegador

    def __init__(self, emitir, abrir_url, ao_conectar=None, registro=None):
        self.emitir, self.abrir_url, self.ao_conectar = emitir, abrir_url, ao_conectar
        self.qual, self.proc, self.cancelado, self.ultimo = None, None, False, None
        self.erros = {}                 # serviço -> o erro da última tentativa (fica no cartão até tentar de novo)
        self._cancelou = threading.Event()
        self.registro = Path(registro) if registro else None      # passos e erros de cada tentativa (nunca token nem código)
        self._lock = threading.Lock()

    def situacao(self):
        r = dict(self.ultimo or {}, ativa=True) if self.qual else {'ativa': False}
        r['erros'] = dict(self.erros)
        return r

    def _log(self, texto):
        if not self.registro:
            return
        try:
            self.registro.parent.mkdir(parents=True, exist_ok=True)
            if self.registro.is_file() and self.registro.stat().st_size > 300_000:
                self.registro.write_text(self.registro.read_text(errors='replace')[-100_000:])
            with open(self.registro, 'a', encoding='utf-8') as f:
                f.write('%s [%s] %s\n' % (time.strftime('%Y-%m-%d %H:%M:%S'), self.qual or '-', str(texto).replace('\n', ' | ')[:2000]))
        except OSError:
            pass

    def _passo(self, passo, **d):
        self.ultimo = dict(d, passo=passo, servico=self.qual)
        self.emitir('nuvem', dict(self.ultimo, estado='conexao'))

    def iniciar(self, qual, client_id='', client_secret=''):
        if qual not in SERVICOS:
            raise ValueError('Serviço desconhecido.')
        with self._lock:
            if self.qual:
                raise RuntimeError('Já há uma conexão em andamento (%s): termine-a ou cancele.' % SERVICOS[self.qual]['rotulo'])
            if not programa('gh' if qual == 'github' else 'rclone'):
                raise FileNotFoundError('Falta o %s (Configurações → Dependências).' % ('GitHub CLI (gh)' if qual == 'github' else 'rclone'))
            self.qual, self.cancelado, self.ultimo = qual, False, None
            self._cancelou.clear()
            self.erros.pop(qual, None)
        self._log('começou (rclone %s)' % (self._versao_rclone() if qual != 'github' else '-'))
        alvo = self._github if qual == 'github' else self._rclone
        threading.Thread(target=self._rodar, args=(alvo, client_id.strip(), client_secret.strip()), daemon=True, name='ptex-conexao').start()
        return True

    def cancelar(self):
        self.cancelado = True
        self._cancelou.set()
        proc = self.proc
        if proc and proc.poll() is None:
            plataforma.matar_arvore(proc, espera=2)
        return True

    def _rodar(self, alvo, *args):
        qual = self.qual
        try:
            alvo(*args)
            if self.cancelado:
                raise InterruptedError
            if self.ao_conectar:
                self.ao_conectar(qual)
            self._passo('ok', texto='%s conectado.' % SERVICOS[qual]['rotulo'])
            self._log('conectado')
        except InterruptedError:
            self._log('cancelado')
            self._passo('cancelado')
        except Exception as erro:  # noqa: BLE001 — qualquer falha vira uma mensagem para a página
            bruto = str(erro) or 'Não deu certo.'
            self._log('erro: ' + bruto)
            self.erros[qual] = explicar_conexao(bruto)
            self._passo('erro', texto=self.erros[qual])
        finally:
            self.proc, self.qual = None, None

    def _popen(self, args, env=None):
        self.proc = subprocess.Popen(args, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
                                     errors='replace', env=env or _env(), **plataforma.popen_kwargs(nova_sessao=True))
        return self.proc

    def _esperar(self, proc, ler_linha=None, ler='stderr'):
        """Lê as linhas do programa enquanto ele roda (até ESPERA s). Devolve (código, saída, erro)."""
        saida, erro = [], []
        fios = []
        for nome, fluxo, destino in (('stdout', proc.stdout, saida), ('stderr', proc.stderr, erro)):
            def ler_fluxo(fluxo=fluxo, destino=destino, nome=nome):
                for linha in fluxo:
                    destino.append(linha)
                    if ler_linha and nome == ler:
                        ler_linha(linha)
            t = threading.Thread(target=ler_fluxo, daemon=True)
            t.start()
            fios.append(t)
        try:
            proc.wait(self.ESPERA)
        except subprocess.TimeoutExpired:
            self.cancelar()
            proc.wait(5)
            raise RuntimeError('O tempo para autorizar acabou (10 minutos). Tente de novo.')
        for t in fios:
            t.join(2)
        for f in (proc.stdout, proc.stderr):
            try:
                f.close()
            except OSError:
                pass
        if self.cancelado:
            raise InterruptedError
        return proc.returncode, ''.join(saida), ''.join(erro)

    # ---- GitHub
    def _github(self, *_):
        noop = 'cmd /c rem' if plataforma.WINDOWS else 'true'
        env = dict(_env(), BROWSER=noop, GH_BROWSER=noop)      # quem abre a página é o PhysicsTEX, depois do código copiado
        proc = self._popen(['gh', 'auth', 'login', '--hostname', 'github.com', '--web', '--git-protocol', 'https', '--skip-ssh-key'], env)
        visto = {}

        def linha(l):
            m = re.search(r'\b([A-Z0-9]{4}-[A-Z0-9]{4})\b', l)
            if m:
                visto['codigo'] = m.group(1)
            u = re.search(r'(https://github\.com/login/device\S*)', l)
            if u:
                visto['url'] = u.group(1)
            if visto.get('codigo') and visto.get('url') and not visto.get('mostrado'):
                visto['mostrado'] = True
                self._passo('codigo', codigo=visto['codigo'], url=visto['url'])
        rc, out, err = self._esperar(proc, linha)
        if rc != 0:
            ultima = ((err or out).strip().splitlines() or [''])[-1]
            raise RuntimeError('O GitHub não confirmou a entrada.' + (' (%s)' % ultima[:300] if ultima else ''))
        self._passo('terminando')
        _rodar(['gh', 'auth', 'setup-git'], timeout=60)

    # ---- Google Drive, OneDrive e Dropbox (rclone)
    def _rclone(self, client_id='', client_secret=''):
        tipo = self.qual
        nome = SERVICOS[tipo]['remoto']
        _rodar(['rclone', 'config', 'delete', nome], timeout=30)           # sobra de uma conexão anterior que não terminou
        extra = list(SERVICOS[tipo]['args']) + (['client_id=' + client_id, 'client_secret=' + client_secret] if client_id else [])
        estado_tipo = None                                          # OneDrive: a pergunta do tipo (para listar as unidades de novo)
        try:
            r = self._config(['config', 'create', nome, tipo] + extra)
            for _ in range(40):                                             # as perguntas do rclone, uma por vez
                estado, op = r.get('State') or '', r.get('Option') or {}
                if r.get('Error'):
                    raise RuntimeError('O rclone respondeu: ' + r['Error'][:1500])
                if not estado:
                    return
                nome_op = op.get('Name')
                self._log('pergunta %s (estado %s)' % (nome_op, estado))
                if nome_op == 'config_driveid':                            # OneDrive: qual unidade (e se ela existe)
                    r = self._unidade(nome, estado, op.get('Examples') or [], estado_tipo)
                    continue
                if nome_op == 'config_shared_client_id':
                    resposta = 'true'            # o ID compartilhado do rclone (o aviso de que ele vai acabar aparece na tela)
                elif nome_op == 'config_is_local':
                    resposta = 'false'           # o PhysicsTEX roda o "rclone authorize" ele mesmo
                elif nome_op == 'config_token':
                    resposta = self._autorizar(op.get('Help') or '', tipo)
                else:                            # o resto (tipo de conta do OneDrive, Shared Drive…) fica no padrão
                    exemplos = op.get('Examples') or []
                    resposta = op.get('DefaultStr') or (exemplos[0].get('Value') if exemplos else '') or ''
                    if nome_op == 'config_type':
                        estado_tipo = estado
                if self.cancelado:
                    raise InterruptedError
                r = self._config(['config', 'update', nome, '--continue', '--state', estado, '--result', resposta])
            raise RuntimeError('O rclone fez perguntas demais.')
        except BaseException:
            _rodar(['rclone', 'config', 'delete', nome], timeout=30)       # nada pela metade fica configurado
            raise

    # ---- OneDrive: escolher a unidade; se a conta nunca abriu o OneDrive, abrir e esperar a Microsoft criá-lo
    ESPERA_CRIAR = 300      # s esperando o OneDrive novo ficar pronto
    INTERVALO = 6           # s entre uma tentativa e outra

    def _tentar_unidades(self, nome, estado, unidades):
        """Tenta cada unidade, na ordem; devolve (resposta do rclone da que abriu, None) ou (None, o erro)."""
        tentadas, erro = [], ''
        for valor, rotulo in unidades:
            r = self._config(['config', 'update', nome, '--continue', '--state', estado, '--result', valor])
            if not r.get('Error'):
                return r, None
            tentadas.append('%s [%s…]' % (rotulo, valor[:6]))
            erro = r['Error']
            self._log('a unidade %s não abriu: %s' % (tentadas[-1], erro[:300]))
        if len(tentadas) > 1:
            erro = 'nenhuma das %d unidades do OneDrive abriu (%s). Último erro: %s' % (len(tentadas), ', '.join(tentadas), erro)
        return None, erro

    def _unidade(self, nome, estado, exemplos, estado_tipo):
        unidades = ordenar_unidades(exemplos)
        self._log('unidades: ' + '; '.join('%s [%s…]' % (h, v[:6]) for v, h in unidades))
        r, erro = self._tentar_unidades(nome, estado, unidades) if unidades else (None, 'O OneDrive não mostrou nenhuma unidade.')
        if r:
            return r
        if not (estado_tipo and re.search(UNIDADE_NAO_CRIADA, erro or '', re.I)):
            raise RuntimeError('O rclone respondeu: ' + erro[:1500])
        # A conta nunca abriu o OneDrive: a Microsoft só o cria na primeira vez que ele é aberto no navegador (a unidade
        # aparece na lista, mas não abre). O PhysicsTEX abre o OneDrive (a pessoa acabou de entrar na conta, então ele
        # carrega direto) e tenta de novo sozinho até a unidade abrir, sem pedir login outra vez.
        empresa = any('(business)' in h for _, h in unidades)
        url = 'https://www.office.com/launch/onedrive' if empresa else 'https://onedrive.live.com/'
        self._log('a unidade não abre: o OneDrive ainda não foi criado? abrindo %s e tentando de novo' % url)
        self._passo('criar', url=url)
        try:
            self.abrir_url(url)
        except Exception:  # noqa: BLE001 — o cartão tem o botão para abrir à mão
            pass
        fim, tentativa = time.time() + self.ESPERA_CRIAR, 0
        while time.time() < fim:
            if self._cancelou.wait(self.INTERVALO):
                raise InterruptedError
            tentativa += 1
            lista = self._config(['config', 'update', nome, '--continue', '--state', estado_tipo, '--result', 'onedrive'])
            op = lista.get('Option') or {}
            if lista.get('Error') or op.get('Name') != 'config_driveid':
                self._log('tentativa %d: a lista de unidades não veio (%s)' % (tentativa, (lista.get('Error') or op.get('Name') or '')[:200]))
                continue
            unidades = ordenar_unidades(op.get('Examples') or [])
            r, erro = self._tentar_unidades(nome, lista.get('State') or estado, unidades)
            if r:
                self._log('o OneDrive ficou pronto na tentativa %d (%s)' % (tentativa, '; '.join(h for _, h in unidades)))
                self._passo('terminando')
                return r
        raise RuntimeError('O OneDrive não ficou pronto em %d minutos. Último erro: %s' % (self.ESPERA_CRIAR // 60, erro or ''))

    @staticmethod
    def _versao_rclone():
        return (_rodar(['rclone', 'version'], timeout=10)[1].splitlines() or ['?'])[0].replace('rclone ', '')

    def _config(self, args):
        rc, out, err = _rodar(['rclone'] + args + ['--non-interactive'], timeout=120)
        try:
            return json.loads(out)
        except ValueError:
            raise RuntimeError('O rclone respondeu: ' + (err or out).strip()[:300])

    def _autorizar(self, ajuda, tipo):
        m = re.search(r'rclone authorize ((?:"[^"]*"\s*)+)', ajuda)
        args = shlex.split(m.group(1)) if m else [tipo]
        proc = self._popen(['rclone', 'authorize'] + args + ['--auth-no-open-browser'])
        aberto = {}

        def linha(l):
            u = re.search(r'(http://127\.0\.0\.1:\d+/auth\?state=[\w-]+)', l)
            if u and not aberto:
                aberto['url'] = u.group(1)
                self._passo('navegador', url=aberto['url'])
                try:
                    self.abrir_url(aberto['url'])
                except Exception:  # noqa: BLE001 — a página mostra o link para abrir à mão
                    pass
        rc, out, err = self._esperar(proc, linha)
        token = re.search(r'--->\s*(.+?)\s*<---End paste', out, re.S)
        if rc != 0 or not token:
            linhas = [l.strip() for l in err.splitlines() if l.strip()]
            uteis = [l for l in linhas if re.search(r'rror|AADSTS|denied|declin|consent|admin|failed', l, re.I)] or linhas[-2:]
            self._log('autorize terminou com código %s: %s' % (rc, ' | '.join(linhas[-8:])))
            raise RuntimeError('A autorização não terminou: ' + ' '.join(uteis)[:1500])
        self._passo('terminando')
        return token.group(1).strip()


# a unidade aparece na lista, mas não abre: a conta ainda não tem o OneDrive criado (ou ele é de outra pessoa)
UNIDADE_NAO_CRIADA = r'ObjectHandle is Invalid|Failed to query root for drive|itemNotFound|mysite not found|ResourceNotFound|nenhuma das \d+ unidades'


def ordenar_unidades(exemplos):
    """As unidades que o OneDrive lista ([(id, 'Nome (tipo)')]) na ordem de tentar: a que se chama "OneDrive" (a principal
    da conta), depois a última da lista (o rclone acrescenta no fim a de /me/drive quando /me/drives não a traz), depois
    as outras; as internas do serviço (arquivo de metadados, pacotes) por último."""
    lista = [(str(e.get('Value') or ''), str(e.get('Help') or '')) for e in exemplos if e.get('Value')]
    if not lista:
        return []
    internas = re.compile(r'metadata|archive|bundle|vault|cofre', re.I)
    ordem = [x for x in lista if re.match(r'\s*OneDrive\b', x[1], re.I)] + [lista[-1]] + lista
    vistos, saida = set(), []
    for x in ordem:
        if x[0] not in vistos:
            vistos.add(x[0])
            saida.append(x)
    return [x for x in saida if not internas.search(x[1])] + [x for x in saida if internas.search(x[1])]


def explicar_conexao(texto):
    """O erro de uma conexão em português, para os casos conhecidos (o texto original vai junto, entre parênteses)."""
    t = str(texto)
    if re.search(r'AADSTS(65001|90094|90095|900941)|admin(istrator)?\s*(approval|consent)|need admin|requires admin', t, re.I):
        msg = ('A conta é de uma instituição (universidade ou empresa) que exige a aprovação do administrador para apps como '
               'o rclone. Tente com uma conta pessoal da Microsoft ou peça ao suporte de TI para aprovar o app “rclone”.')
    elif re.search(r'access_denied|declined|user_cancel|cancell?ed by (the )?user', t, re.I):
        msg = 'A autorização foi recusada na página do serviço. Se foi sem querer, tente de novo e clique em Aceitar/Permitir.'
    elif re.search(r'não ficou pronto', t, re.I):
        msg = ('A conta entrou, mas o OneDrive dela não ficou pronto. Abra o OneDrive no navegador (onedrive.live.com), espere '
               'a página dele carregar e clique em “Tentar de novo”.')
    elif re.search(UNIDADE_NAO_CRIADA, t, re.I):
        msg = 'Você entrou na conta, mas a unidade do OneDrive não abriu.'
    elif re.search(r'query available drives|drive ID manually', t, re.I):
        msg = ('Você entrou na conta, mas o OneDrive não mostrou nenhuma unidade (acontece em contas de instituição em que o '
               'OneDrive ainda não foi aberto). Abra o OneDrive uma vez pelo navegador e tente de novo.')
    elif re.search(r'address already in use|bind:', t, re.I):
        msg = 'Outra autorização do rclone está aberta neste computador (porta 53682 ocupada). Feche-a e tente de novo.'
    else:
        return t[:600]
    return '%s (%s)' % (msg, t[:300])


# ---------------------------------------------------------------- envio por projeto
def destino_limpo(d):
    if not isinstance(d, dict):
        return None
    if d.get('tipo') == 'git':
        return {'tipo': 'git', 'url': _url_limpa(str(d.get('url') or ''))[:300], 'confirmado': bool(d.get('confirmado'))}
    if d.get('tipo') == 'rclone' and re.fullmatch(r'[\w.@ -]{1,60}', str(d.get('remoto') or '')):
        pasta = str(d.get('pasta') or '').strip('/')[:300]
        if pasta and '..' not in pasta.split('/'):
            return {'tipo': 'rclone', 'remoto': d['remoto'], 'pasta': pasta, 'confirmado': bool(d.get('confirmado'))}
    return None


def nome_destino(d):
    if d['tipo'] == 'git':
        m = re.search(r'github\.com[/:]([^/]+/[^/.]+)', d.get('url', ''))
        return 'GitHub · ' + (m.group(1) if m else d.get('url', ''))
    # um serviço conectado pelo PhysicsTEX aparece pelo nome do serviço ("Dropbox"), não pelo nome no rclone
    remoto = d['remoto']
    if remoto.startswith('physicstex-') and remoto[len('physicstex-'):] in SERVICOS:
        remoto = SERVICOS[remoto[len('physicstex-'):]]['rotulo']
    return '%s · %s' % (remoto, d['pasta'])


# ---------------------------------------------------------------- comparar e escolher (os dois tipos)
def _ler_bytes_la(pasta, d, rel):
    if d['tipo'] == 'git':
        rc, out, err = _rodar_bytes(['git', 'show', '@{u}:' + rel], str(pasta))
    else:
        rc, out, err = _rodar_bytes(['rclone', 'cat', '%s/%s' % (_alvo(d), rel)], None)
    return out if rc == 0 else None


def _rodar_bytes(args, cwd, tempo=300):
    try:
        r = subprocess.run(args, cwd=cwd, capture_output=True, timeout=tempo, stdin=subprocess.DEVNULL, **plataforma.run_kwargs())
        return r.returncode, r.stdout, r.stderr.decode('utf-8', 'replace')
    except (OSError, subprocess.SubprocessError) as erro:
        return -1, b'', str(erro)


def _texto(b):
    if b is None or len(b) > 2 * 1024 * 1024 or b'\0' in b[:8000]:
        return None
    try:
        return b.decode('utf-8')
    except UnicodeDecodeError:
        return None


def comparar(pasta, d, rel):
    """As duas versões de um arquivo, lado a lado: linhas iguais, mudadas, só aqui e só lá (com contexto)."""
    arq = Path(pasta) / rel
    daqui = arq.read_bytes() if arq.is_file() else None
    de_la = _ler_bytes_la(pasta, d, rel)
    info = {'arquivo': rel, 'aqui': None if daqui is None else {'tamanho': len(daqui), 'quando': arq.stat().st_mtime},
            'la': None if de_la is None else {'tamanho': len(de_la)}}
    ta, tl = _texto(daqui), _texto(de_la)
    if daqui is not None and de_la is not None and (ta is None or tl is None):
        info['binario'] = True
        return info
    a, l = (ta or '').splitlines(), (tl or '').splitlines()
    linhas = []
    for op, i1, i2, j1, j2 in SequenceMatcher(None, a, l, autojunk=False).get_opcodes():
        if op == 'equal':
            bloco = list(range(i1, i2))
            mostrar = bloco if len(bloco) <= 7 else bloco[:3] + [None] + bloco[-3:]
            if not linhas:
                mostrar = [x for x in mostrar[-3:] if x is not None] if len(bloco) > 3 else mostrar
            for k in mostrar:
                linhas.append({'t': 'pulo'} if k is None else {'t': 'igual', 'a': a[k], 'l': l[j1 + k - i1], 'na': k + 1, 'nl': j1 + k - i1 + 1})
        else:
            for k in range(max(i2 - i1, j2 - j1)):
                ia, jl = i1 + k, j1 + k
                linhas.append({'t': 'mudou', 'a': a[ia] if ia < i2 else None, 'l': l[jl] if jl < j2 else None,
                               'na': ia + 1 if ia < i2 else None, 'nl': jl + 1 if jl < j2 else None})
    if linhas and linhas[-1].get('t') == 'igual':
        while len(linhas) > 3 and all(x.get('t') == 'igual' for x in linhas[-4:]):
            linhas.pop()
    info['linhas'] = linhas[:4000]
    info['diferencas'] = sum(1 for x in linhas if x['t'] == 'mudou')
    return info


def nome_ambas(rel, rotulo):
    p = PurePosixPath(rel)
    return str(p.with_name('%s (%s)%s' % (p.stem, rotulo, p.suffix)))


def resolver_rclone(pasta, d, escolhas):
    """escolhas: {arquivo: 'aqui' | 'la' | 'ambas'}. Depois, uma sincronização normal deixa tudo igual."""
    carimbo = _carimbo()
    aqui, la = _listar_arquivos(pasta), _listar_arquivos(_alvo(d))
    enviar, trazer, apagar_la, apagar_aqui = [], [], [], []
    for rel, esc in escolhas.items():
        if esc == 'ambas':
            if rel in aqui and rel in la:
                copia = nome_ambas(rel, 'nuvem')
                _rclone_ok(['rclone', 'copyto', '%s/%s' % (_alvo(d), rel), str(Path(pasta) / copia)])
                enviar += [rel, copia]
            elif rel in aqui:
                enviar.append(rel)
            elif rel in la:
                trazer.append(rel)
        elif esc == 'aqui':
            (enviar if rel in aqui else apagar_la).append(rel)
        elif esc == 'la':
            (trazer if rel in la else apagar_aqui).append(rel)
    rclone_aplicar(pasta, d, enviar, trazer, apagar_la, apagar_aqui, carimbo)
    return rclone_sincronizar(pasta, d)


def resolver_git(pasta, escolhas):
    """Junta as versões daqui e do GitHub escolhendo, nos arquivos em conflito, a daqui, a de lá ou as duas."""
    pasta = str(pasta)
    _git_guardar_daqui(pasta)
    rc, out, err = _rodar(['git', 'merge', '--no-ff', '--no-commit', '@{u}'], pasta, 300)
    em_conflito = set(_rodar(['git', 'diff', '--name-only', '--diff-filter=U'], pasta, 60)[1].split('\n')) - {''}
    try:
        for rel in em_conflito:
            esc = escolhas.get(rel, 'ambas')
            estagios = {l.split()[2] for l in _rodar(['git', 'ls-files', '-u', '--', rel], pasta, 30)[1].splitlines() if len(l.split()) > 2}
            tem_aqui, tem_la = '2' in estagios, '3' in estagios
            if esc == 'la' and tem_la or (esc == 'ambas' and not tem_aqui and tem_la):
                _rodar(['git', 'checkout', '--theirs', '--', rel], pasta, 30)
            elif esc == 'la' or (esc == 'aqui' and not tem_aqui):
                _rodar(['git', 'rm', '-q', '--', rel], pasta, 30)
                continue
            else:
                _rodar(['git', 'checkout', '--ours', '--', rel], pasta, 30)
                if esc == 'ambas' and tem_la:
                    rc2, dados, _ = _rodar_bytes(['git', 'show', '@{u}:' + rel], pasta)
                    if rc2 == 0:
                        destino = Path(pasta) / nome_ambas(rel, 'GitHub')
                        destino.write_bytes(dados)
            _rodar(['git', 'add', '--', rel], pasta, 30)
        _rodar(['git', 'add', '-A'], pasta, 120)
        sobrou = _rodar(['git', 'diff', '--name-only', '--diff-filter=U'], pasta, 60)[1].strip()
        if sobrou:
            raise RuntimeError('Ainda há arquivos em conflito: ' + sobrou[:300])
        rc, out, err = _rodar(['git', 'commit', '-q', '-m', 'Juntando as mudanças deste computador e as do GitHub (PhysicsTEX)'], pasta, 120)
        if rc != 0 and 'nothing to commit' not in out + err:
            raise RuntimeError('O git não conseguiu juntar as versões: ' + (err or out).strip()[:300])
    except Exception:
        _rodar(['git', 'merge', '--abort'], pasta, 60)
        raise
    rc, out, err = _rodar(['git', 'push', '-q'], pasta, 600)
    if rc != 0:
        raise RuntimeError(_explicar_git(err or out))
    return {'arquivos': len(em_conflito), 'texto': 'Versões juntadas e enviadas ao GitHub', 'mudados': sorted(em_conflito)}


def enviar_destino(pasta, d):
    if d['tipo'] == 'git':
        return git_enviar(pasta)
    return rclone_sincronizar(pasta, d)


def trazer_destino(pasta, d):
    if d['tipo'] == 'git':
        return git_trazer(pasta)
    return rclone_trazer(pasta, d)


class Nuvem:
    """Envios por projeto: um de cada vez, com o automático agendado depois de cada salvamento."""

    def __init__(self, emitir, ler_dados, gravar_dados):
        self.emitir = emitir
        self.ler = lambda p: (ler_dados(p).get('nuvem') or {})
        self._gravar = gravar_dados
        self._lock = threading.Lock()
        self._rodando = set()
        self._de_novo = set()
        self._timers = {}
        # a conta do GitHub vem do gh, que lê o chaveiro do sistema: pode demorar (ou esperar o chaveiro ser
        # destrancado). Por isso ela é buscada em segundo plano e o painel nunca fica esperando por ela.
        self._github = None
        self._github_quando = 0
        self._github_buscando = False
        self._github_evento = threading.Event()

    def _buscar_github(self):
        login = None
        try:
            login = conta_github()
        finally:
            self._github, self._github_quando, self._github_buscando = login, time.time(), False
            self._github_evento.set()
            self.emitir('nuvem', {'estado': 'contas'})

    def contas(self, novamente=False, esperar=1.5):
        if (novamente or not self._github_quando) and not self._github_buscando and programa('gh'):
            self._github_buscando = True
            self._github_evento.clear()
            threading.Thread(target=self._buscar_github, daemon=True, name='ptex-nuvem-contas').start()
        if self._github_buscando and esperar:
            self._github_evento.wait(esperar)
        return {'git': bool(programa('git')), 'gh': bool(programa('gh')), 'rclone': bool(programa('rclone')),
                'github': self._github, 'github_pendente': self._github_buscando, 'servicos': servicos_rclone()}

    def config(self, projeto):
        c = self.ler(projeto)
        destinos = [x for x in (destino_limpo(d) for d in c.get('destinos') or []) if x]
        if not destinos and not c.get('destinos_vistos'):
            # a pasta foi movida ou renomeada (as configurações do app são por caminho): a ligação vem de dentro dela
            destinos = [x for x in (destino_limpo(d) for d in ler_ligacao(projeto).get('destinos') or []) if x]
        return {'destinos': destinos, 'auto': c.get('auto', True) is not False, 'historico': (c.get('historico') or [])[-HISTORICO:],
                'ultimo': c.get('ultimo') or {}, 'conflitos': c.get('conflitos') or {}}

    def _conflitos(self, projeto, nome, arquivos):
        """Guarda (ou limpa) os arquivos em conflito de um destino; o painel mostra "Comparar e escolher"."""
        c = self.config(projeto)
        conf = dict(c['conflitos'])
        antes = conf.get(nome)
        if arquivos:
            conf[nome] = list(arquivos)
        else:
            conf.pop(nome, None)
        self.gravar(projeto, conflitos=conf)
        if arquivos and arquivos != antes:
            self.emitir('nuvem', {'caminho': str(projeto), 'estado': 'conflito', 'destino': nome, 'arquivos': list(arquivos)})

    def registrar(self, projeto, entrada):
        """Uma linha no histórico (e avisa a página)."""
        self._registrar(projeto, entrada)
        self.emitir('nuvem', dict(entrada, caminho=str(projeto), estado='ok' if entrada['ok'] else 'erro'))

    def gravar(self, projeto, **mud):
        c = self.config(projeto)
        c.update(mud)
        c['destinos_vistos'] = True        # a partir daqui, "nenhum destino" é escolha da pessoa (não volta da pasta)
        self._gravar(projeto, {'nuvem': c})
        if 'destinos' in mud and (mud['destinos'] or _arq_ligacao(projeto).exists()):
            gravar_ligacao(projeto, destinos=mud['destinos'])
        return c

    def _registrar(self, projeto, entrada):
        c = self.config(projeto)
        historico = (c['historico'] + [entrada])[-HISTORICO:]
        ultimo = dict(c['ultimo'])
        if entrada.get('ok'):
            ultimo[entrada['destino']] = entrada['quando']
        self.gravar(projeto, historico=historico, ultimo=ultimo)

    def estado(self, projeto):
        c = self.config(projeto)
        info = git_info(projeto) if programa('git') else {'repo': False}
        return dict(c, git=info, rodando=str(projeto) in self._rodando, agendado=str(projeto) in self._timers)

    # -------------------------------------------------- envio
    def agendar(self, projeto):
        """Depois de um Ctrl+S: com o automático ligado, envia 2 min depois do último salvamento."""
        c = self.config(projeto)
        if not c['auto'] or not any(d['confirmado'] for d in c['destinos']):
            return False
        chave = str(projeto)
        with self._lock:
            antigo = self._timers.pop(chave, None)
            if antigo:
                antigo.cancel()
            t = threading.Timer(ESPERA_AUTO, lambda: self._disparar(chave))
            t.daemon = True
            self._timers[chave] = t
            t.start()
        self.emitir('nuvem', {'caminho': chave, 'estado': 'agendado', 'em': ESPERA_AUTO})
        return True

    def _disparar(self, chave):
        with self._lock:
            self._timers.pop(chave, None)
        self.enviar(chave, 'automático')

    def pendente(self, projeto):
        return str(projeto) in self._timers

    def cancelar_agendado(self, projeto):
        with self._lock:
            t = self._timers.pop(str(projeto), None)
        if t:
            t.cancel()
        return bool(t)

    def enviar(self, projeto, motivo='manual', indices=None, esperar=False):
        chave = str(projeto)
        self.cancelar_agendado(chave)
        with self._lock:
            if chave in self._rodando:
                self._de_novo.add(chave)
                return False
            self._rodando.add(chave)
        t = threading.Thread(target=self._enviar, args=(chave, motivo, indices), daemon=True, name='ptex-nuvem')
        t.start()
        if esperar:
            t.join()
        return True

    def _enviar(self, chave, motivo, indices):
        try:
            c = self.config(chave)
            for i, d in enumerate(c['destinos']):
                if indices is not None and i not in indices:
                    continue
                if not d['confirmado']:
                    continue
                nome = nome_destino(d)
                self.emitir('nuvem', {'caminho': chave, 'estado': 'enviando', 'destino': nome})
                inicio = time.time()
                try:
                    r = enviar_destino(chave, d)
                    entrada = {'ok': True, 'acao': 'enviar', 'destino': nome, 'texto': r['texto'], 'quando': int(time.time()),
                               'motivo': motivo, 'duracao': round(time.time() - inicio, 1)}
                    self._conflitos(chave, nome, [])
                    if r.get('mudados'):
                        self.emitir('nuvem', {'caminho': chave, 'estado': 'trouxe', 'texto': r['texto'], 'destino': nome, 'mudados': r['mudados']})
                except Conflito as erro:
                    entrada = {'ok': False, 'acao': 'enviar', 'destino': nome, 'texto': str(erro), 'quando': int(time.time()), 'motivo': motivo, 'conflito': True}
                    self._conflitos(chave, nome, erro.arquivos)
                    if getattr(erro, 'resultado', None) and erro.resultado.get('mudados'):
                        self.emitir('nuvem', {'caminho': chave, 'estado': 'trouxe', 'texto': erro.resultado['texto'], 'destino': nome, 'mudados': erro.resultado['mudados']})
                except (RuntimeError, OSError) as erro:
                    entrada = {'ok': False, 'acao': 'enviar', 'destino': nome, 'texto': str(erro), 'quando': int(time.time()), 'motivo': motivo}
                self._registrar(chave, entrada)
                self.emitir('nuvem', dict(entrada, caminho=chave, estado='ok' if entrada['ok'] else 'erro'))
        finally:
            with self._lock:
                self._rodando.discard(chave)
                de_novo = chave in self._de_novo
                self._de_novo.discard(chave)
            self.emitir('nuvem', {'caminho': chave, 'estado': 'parado'})
            if de_novo:
                self.enviar(chave, motivo)

    def trazer(self, projeto, indices=None):
        chave = str(projeto)
        with self._lock:
            if chave in self._rodando:
                raise RuntimeError('Espere o envio em andamento terminar.')
            self._rodando.add(chave)
        resultados = []
        try:
            c = self.config(chave)
            for i, d in enumerate(c['destinos']):
                if indices is not None and i not in indices:
                    continue
                nome = nome_destino(d)
                self.emitir('nuvem', {'caminho': chave, 'estado': 'trazendo', 'destino': nome})
                try:
                    r = trazer_destino(chave, d)
                    entrada = {'ok': True, 'acao': 'trazer', 'destino': nome, 'texto': r['texto'], 'quando': int(time.time()), 'motivo': 'manual'}
                    resultados.append(dict(r, destino=nome))
                    self._conflitos(chave, nome, [])
                except Conflito as erro:
                    entrada = {'ok': False, 'acao': 'trazer', 'destino': nome, 'texto': str(erro), 'quando': int(time.time()), 'motivo': 'manual', 'conflito': True}
                    resultados.append(dict(getattr(erro, 'resultado', None) or {}, destino=nome, conflito=erro.arquivos))
                    self._conflitos(chave, nome, erro.arquivos)
                except (RuntimeError, OSError) as erro:
                    entrada = {'ok': False, 'acao': 'trazer', 'destino': nome, 'texto': str(erro), 'quando': int(time.time()), 'motivo': 'manual'}
                    resultados.append({'erro': str(erro), 'destino': nome})
                self._registrar(chave, entrada)
                self.emitir('nuvem', dict(entrada, caminho=chave, estado='ok' if entrada['ok'] else 'erro'))
        finally:
            with self._lock:
                self._rodando.discard(chave)
            self.emitir('nuvem', {'caminho': chave, 'estado': 'parado'})
        return resultados

    def ao_abrir(self, projeto):
        """Projeto aberto: busca o que há de novo na nuvem. GitHub: avança sozinho se der. Drive, OneDrive, Dropbox:
        traz o que só mudou lá (o que mudou dos dois lados vira conflito, para comparar)."""
        c = self.config(projeto)
        arquivos = [d for d in c['destinos'] if d['tipo'] == 'rclone' and d['confirmado']]
        if arquivos and programa('rclone'):
            threading.Thread(target=lambda: self._abrir_arquivos(projeto, arquivos), daemon=True, name='ptex-nuvem-abrir-r').start()
        if not any(d['tipo'] == 'git' and d['confirmado'] for d in c['destinos']) or not programa('git'):
            return

        def trabalho():
            try:
                r = git_verificar(projeto)
            except (RuntimeError, OSError):
                return
            if r.get('trouxe') and r['trouxe'].get('arquivos'):
                entrada = {'ok': True, 'acao': 'trazer', 'destino': nome_destino(next(d for d in c['destinos'] if d['tipo'] == 'git')),
                           'texto': r['trouxe']['texto'], 'quando': int(time.time()), 'motivo': 'ao abrir'}
                self._registrar(projeto, entrada)
                self.emitir('nuvem', dict(entrada, caminho=str(projeto), estado='trouxe', mudados=r['trouxe'].get('mudados', [])))
            elif r.get('atras'):
                self.emitir('nuvem', {'caminho': str(projeto), 'estado': 'atrasado', 'atras': r['atras']})
        threading.Thread(target=trabalho, daemon=True, name='ptex-nuvem-abrir').start()

    def _abrir_arquivos(self, projeto, destinos):
        chave = str(projeto)
        with self._lock:
            if chave in self._rodando:
                return
            self._rodando.add(chave)
        try:
            for d in destinos:
                nome = nome_destino(d)
                try:
                    r = rclone_trazer(chave, d)
                    self._conflitos(chave, nome, [])
                except Conflito as erro:
                    r = getattr(erro, 'resultado', None) or {}
                    self._conflitos(chave, nome, erro.arquivos)
                except (RuntimeError, OSError):
                    continue
                if r.get('mudados'):
                    entrada = {'ok': True, 'acao': 'trazer', 'destino': nome, 'texto': r['texto'], 'quando': int(time.time()), 'motivo': 'ao abrir'}
                    self._registrar(chave, entrada)
                    self.emitir('nuvem', dict(entrada, caminho=chave, estado='trouxe', mudados=r['mudados']))
        finally:
            with self._lock:
                self._rodando.discard(chave)
            self.emitir('nuvem', {'caminho': chave, 'estado': 'parado'})

    # -------------------------------------------------- conflitos: comparar e escolher
    def comparar(self, projeto, nome, arquivo):
        d = next((x for x in self.config(projeto)['destinos'] if nome_destino(x) == nome), None)
        if not d:
            raise LookupError('Esse destino não existe mais.')
        return comparar(projeto, d, arquivo)

    def resolver(self, projeto, nome, escolhas):
        chave = str(projeto)
        d = next((x for x in self.config(projeto)['destinos'] if nome_destino(x) == nome), None)
        if not d:
            raise LookupError('Esse destino não existe mais.')
        with self._lock:
            if chave in self._rodando:
                raise RuntimeError('Espere o envio em andamento terminar.')
            self._rodando.add(chave)
        try:
            try:
                r = resolver_git(chave, escolhas) if d['tipo'] == 'git' else resolver_rclone(chave, d, escolhas)
                self._conflitos(chave, nome, [])
                conflitos = []
            except Conflito as erro:          # mudou mais alguma coisa enquanto isso: volta para a comparação
                r = getattr(erro, 'resultado', None) or {'texto': str(erro), 'mudados': []}
                self._conflitos(chave, nome, erro.arquivos)
                conflitos = erro.arquivos
            mudados = sorted(set(r.get('mudados') or []) | {nome_ambas(a, 'GitHub' if d['tipo'] == 'git' else 'nuvem')
                                                           for a, e in escolhas.items() if e == 'ambas'} | {a for a, e in escolhas.items() if e == 'la'})
            entrada = {'ok': True, 'acao': 'resolver', 'destino': nome, 'texto': 'Escolhas aplicadas: ' + r.get('texto', ''), 'quando': int(time.time()), 'motivo': 'comparação'}
            self._registrar(chave, entrada)
            self.emitir('nuvem', dict(entrada, caminho=chave, estado='trouxe', mudados=mudados))
            return {'conflitos': conflitos, 'texto': r.get('texto', '')}
        finally:
            with self._lock:
                self._rodando.discard(chave)
            self.emitir('nuvem', {'caminho': chave, 'estado': 'parado'})

    def ao_fechar(self, projeto):
        """Fechando o PhysicsTEX (ou trocando de projeto) com um envio automático esperando: envia já. Ao fechar,
        num processo à parte, que continua depois de a janela sumir."""
        if not self.cancelar_agendado(projeto):
            return False
        subprocess.Popen([sys.executable, '-m', 'physicstex.nuvem', 'enviar', str(projeto)],
                         cwd=str(Path(__file__).resolve().parent.parent), stdin=subprocess.DEVNULL,
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, **plataforma.popen_kwargs(destacado=True))
        return True


# ---------------------------------------------------------------- envio sozinho (ao fechar)
def _principal_cli(argv):
    if len(argv) < 3 or argv[1] != 'enviar':
        print('uso: python3 -m physicstex.nuvem enviar <pasta-do-projeto>')
        return 2
    from . import locais
    projeto = os.path.realpath(argv[2])
    arq = locais.pasta_config() / 'projetos' / (locais.chave(projeto) + '.json')

    def ler(_p):
        try:
            return json.loads(arq.read_text(encoding='utf-8'))
        except (OSError, ValueError):
            return {}

    def gravar(_p, dados):
        atual = ler(_p)
        atual.update(dados)
        arq.write_text(json.dumps(atual, ensure_ascii=False), encoding='utf-8')

    Nuvem(lambda *_a: None, ler, gravar).enviar(projeto, 'ao fechar', esperar=True)
    return 0


if __name__ == '__main__':
    sys.exit(_principal_cli(sys.argv))
