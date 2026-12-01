"""Verifica o que o PhysicsTEX precisa no sistema e instala o que faltar (com permissão).

A instalação usa o gerenciador de pacotes da distribuição via pkexec, que abre a
janela de senha do sistema. Nada é instalado sem o usuário clicar em "Instalar".
"""
import json
import os
import shutil
import subprocess
import sys
import threading
import time
from pathlib import Path

from . import plataforma

# id: (descrição, obrigatório, como verificar)
ITENS = [
    ('latexmk', 'latexmk — organiza as passagens da compilação', True, ('prog', 'latexmk')),
    ('pdflatex', 'pdfLaTeX e os pacotes LaTeX mais usados', True, ('prog', 'pdflatex')),
    ('synctex', 'SyncTeX — liga o PDF ao código', True, ('prog', 'synctex')),
    ('biblatex', 'biblatex — a bibliografia dos modelos (Notas de estudo, Dissertação)', True, ('tex', 'biblatex.sty')),
    ('portugues', 'Hifenização e babel em português', False, ('tex', 'portuges.ldf')),
    # o programa xelatex vem com o TeX básico; o que faz ele compilar é o formato (no Arch, o texlive-xetex)
    ('xelatex', 'XeLaTeX (fontes do sistema)', False, ('fmt', 'xetex:xelatex')),
    ('lualatex', 'LuaLaTeX', False, ('fmt', 'luahbtex:lualatex')),
    ('biber', 'Biber (biblatex com backend=biber)', False, ('prog', 'biber')),
    ('pdftoppm', 'Miniaturas dos projetos e prévias dos modelos (poppler)', False, ('prog', 'pdftoppm')),
    # todas as fontes da janela de novo projeto, menos a Latin Modern (no Arch, o texlive-fontsextra: ~1,8 GB)
    ('fontes', 'Fontes extras do TeX: Libertinus, Times, Palatino, Garamond, Fira… (download grande, ~1,8 GB)', False,
     ('tex', 'newtxtext.sty,libertinus.sty,binhex.tex')),
    ('qpdf', 'qpdf — salvar a revisão do PDF com as anotações', False, ('prog', 'qpdf')),
    ('corretor', 'Corretor ortográfico (dicionários de português e inglês)', False, ('dic', 'pt_BR,en_US')),
    ('git', 'git — guardar os projetos no GitHub', False, ('prog', 'git')),
    ('gh', 'GitHub CLI (gh) — entrar no GitHub e criar repositórios', False, ('prog', 'gh')),
    ('rclone', 'rclone — guardar os projetos no Google Drive e em outros serviços', False, ('prog', 'rclone')),
    ('gs', 'Ghostscript — mostrar figuras EPS dentro do app', False, ('prog', 'gs')),
]

PACOTES = {
    'pacman': {
        'latexmk': ['texlive-binextra'], 'pdflatex': ['texlive-basic', 'texlive-latex', 'texlive-latexrecommended',
                                                      'texlive-latexextra', 'texlive-fontsrecommended', 'texlive-mathscience'],
        'synctex': ['texlive-bin'], 'biblatex': ['texlive-bibtexextra'], 'portugues': ['texlive-langportuguese'], 'xelatex': ['texlive-xetex'],
        'lualatex': ['texlive-luatex'], 'biber': ['biber'], 'pdftoppm': ['poppler'], 'fontes': ['texlive-fontsextra', 'texlive-plaingeneric'], 'qpdf': ['qpdf'], 'git': ['git'], 'gh': ['github-cli'], 'rclone': ['rclone'], 'gs': ['ghostscript'], 'corretor': ['aspell', 'aspell-pt', 'aspell-en', 'enchant'],
    },
    'apt': {
        'latexmk': ['latexmk'], 'pdflatex': ['texlive-latex-base', 'texlive-latex-recommended', 'texlive-latex-extra',
                                             'texlive-fonts-recommended', 'texlive-science'],
        'synctex': ['texlive-binaries'], 'biblatex': ['texlive-bibtex-extra'], 'portugues': ['texlive-lang-portuguese'], 'xelatex': ['texlive-xetex'],
        'lualatex': ['texlive-luatex'], 'biber': ['biber'], 'pdftoppm': ['poppler-utils'], 'fontes': ['texlive-fonts-extra', 'texlive-plain-generic'], 'qpdf': ['qpdf'], 'git': ['git'], 'gh': ['gh'], 'rclone': ['rclone'], 'gs': ['ghostscript'], 'corretor': ['hunspell-pt-br', 'hunspell-en-us', 'libenchant-2-2'],
    },
    'dnf': {
        'latexmk': ['latexmk'], 'pdflatex': ['texlive-scheme-medium'], 'synctex': ['texlive-synctex'], 'biblatex': ['texlive-biblatex'],
        'portugues': ['texlive-babel-portuges', 'texlive-hyphen-portuguese'], 'xelatex': ['texlive-xetex'],
        'lualatex': ['texlive-luatex'], 'biber': ['biber'], 'pdftoppm': ['poppler-utils'], 'fontes': ['texlive-collection-fontsextra', 'texlive-binhex'], 'qpdf': ['qpdf'], 'git': ['git'], 'gh': ['gh'], 'rclone': ['rclone'], 'gs': ['ghostscript'], 'corretor': ['hunspell-pt', 'hunspell-en-US', 'enchant2'],
    },
    'zypper': {
        'latexmk': ['texlive-latexmk'], 'pdflatex': ['texlive-scheme-medium'], 'synctex': ['texlive-synctex'], 'biblatex': ['texlive-biblatex'],
        'portugues': ['texlive-babel-portuges', 'texlive-hyphen-portuguese'], 'xelatex': ['texlive-xetex'],
        'lualatex': ['texlive-luatex'], 'biber': ['biber'], 'pdftoppm': ['poppler-tools'], 'fontes': ['texlive-collection-fontsextra', 'texlive-binhex'], 'qpdf': ['qpdf'], 'git': ['git'], 'gh': ['gh'], 'rclone': ['rclone'], 'gs': ['ghostscript'], 'corretor': ['myspell-pt_BR', 'myspell-en_US', 'libenchant-2-2'],
    },
    'winget': {
        'latexmk': ['MiKTeX.MiKTeX'], 'pdflatex': ['MiKTeX.MiKTeX'], 'synctex': ['MiKTeX.MiKTeX'],
        'biblatex': ['MiKTeX.MiKTeX'], 'portugues': ['MiKTeX.MiKTeX'], 'xelatex': ['MiKTeX.MiKTeX'],
        'lualatex': ['MiKTeX.MiKTeX'], 'biber': ['MiKTeX.MiKTeX'], 'pdftoppm': ['MiKTeX.MiKTeX'],
        'fontes': ['MiKTeX.MiKTeX'], 'qpdf': ['QPDF.QPDF'], 'git': ['Git.Git'], 'gh': ['GitHub.cli'],
        'rclone': ['Rclone.Rclone'], 'gs': ['ArtifexSoftware.GhostScript'], 'corretor': [],
    },
}

# Pacotes internos do MiKTeX no Windows (instalados via `miktex packages require` quando o MiKTeX já está presente)
PACOTES_MIKTEX = {
    'latexmk': ['latexmk'],
    'biblatex': ['biblatex'],
    'portugues': ['babel-portuges'],
    'biber': ['biber-windows-x64'],
    'fontes': ['newtx', 'libertinus', 'libertinust1math', 'binhex'],
}

# Códigos de saída do winget que indicam que o pacote já está instalado / sem atualização disponível
_WINGET_JA_INSTALADO = frozenset({
    0x8A15002B,  # 2316632107 — APPINSTALLER_CLI_ERROR_UPDATE_NOT_APPLICABLE
    0x8A150061,  # 2316632161 — APPINSTALLER_CLI_ERROR_PACKAGE_ALREADY_INSTALLED
})

# atualizar o sistema inteiro (o conserto de um programa que ficou sem as bibliotecas numa atualização pela metade)
ATUALIZAR_SISTEMA = {
    'pacman': ['pacman', '-Syu', '--noconfirm'],
    'apt': ['sh', '-c', 'apt-get update && DEBIAN_FRONTEND=noninteractive apt-get -y upgrade'],
    'dnf': ['dnf', 'upgrade', '-y'],
    'zypper': ['zypper', '--non-interactive', 'update'],
}

COMANDOS = {
    'pacman': ['pacman', '-S', '--needed', '--noconfirm'],
    'apt': ['sh', '-c', 'apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y "$@"', 'apt'],
    'dnf': ['dnf', 'install', '-y'],
    'zypper': ['zypper', '--non-interactive', 'install'],
}


def item_do_arquivo(nome):
    """O item que traz um arquivo do TeX que faltou na compilação (ex.: libertinus.sty → 'fontes'), ou None.
    Conhece os arquivos que cada item confere e os pacotes de todas as fontes da janela de novo projeto."""
    import re
    from . import modelos
    nome = str(nome or '').strip()
    for ident, _d, _o, (tipo, alvo) in ITENS:
        if tipo == 'tex' and nome in [n.strip() for n in alvo.split(',')]:
            return ident
    for f in modelos.FONTES:
        if f[4]:
            for grupo in re.findall(r'\\usepackage(?:\[[^\]]*\])?\{([^}]*)\}', f[3]):
                if nome in [p.strip() + '.sty' for p in grupo.split(',')]:
                    return f[4]
    return None


def instalar_sugerido(nome):
    """{'id', 'descricao', 'pacotes'} do item que traz `nome`, se ele ainda não estiver instalado."""
    ident = item_do_arquivo(nome)
    if not ident:
        return None
    _i, descricao, _o, (tipo, alvo) = next(x for x in ITENS if x[0] == ident)
    if _tem(tipo, alvo):
        return None
    return {'id': ident, 'descricao': descricao, 'pacotes': PACOTES.get(gerenciador(), {}).get(ident, [])}


def gerenciador():
    if plataforma.WINDOWS:
        return 'winget' if shutil.which('winget') else None
    for nome, prog in (('pacman', 'pacman'), ('apt', 'apt-get'), ('dnf', 'dnf'), ('zypper', 'zypper')):
        if shutil.which(prog):
            return nome
    return None


def distribuicao():
    return plataforma.nome_sistema()


def _tem(tipo, alvo):
    simulados = {s.strip() for s in os.environ.get('PHYSICSTEX_SIMULAR_FALTA', '').split(',') if s.strip()}
    if alvo in simulados:
        return False
    if tipo == 'prog':
        if alvo == 'gs' and plataforma.WINDOWS:
            return plataforma.caminho_com_extensao(plataforma.executavel_gs()) is not None
        return plataforma.caminho_com_extensao(alvo) is not None
    if tipo == 'dic':
        return _tem_dicionarios(alvo.split(','))
    if not shutil.which('kpsewhich'):
        return False
    kpse_timeout = 2.5 if plataforma.WINDOWS else 10
    kpse_env = dict(os.environ, MIKTEX_ENABLE_INSTALLER='f') if plataforma.WINDOWS else None
    if tipo == 'fmt':                       # formato de um motor: 'xetex:xelatex' → xelatex.fmt do xetex
        motor, nome = alvo.split(':')
        try:
            r = subprocess.run(['kpsewhich', '-engine=' + motor, nome + '.fmt'], capture_output=True, text=True,
                               stdin=subprocess.DEVNULL, env=kpse_env, timeout=kpse_timeout, **plataforma.run_kwargs())
            if r.stdout.strip():
                return True
            # No MiKTeX (Windows) o formato .fmt pode ser gerado sob demanda na primeira compilação
            return plataforma.WINDOWS and shutil.which(nome) is not None
        except (OSError, subprocess.TimeoutExpired):
            return plataforma.WINDOWS and shutil.which(nome) is not None
    nomes = [n.strip() for n in alvo.split(',') if n.strip()]          # vários arquivos: todos precisam existir
    try:
        r = subprocess.run(['kpsewhich'] + nomes, capture_output=True, text=True,
                           stdin=subprocess.DEVNULL, env=kpse_env, timeout=kpse_timeout, **plataforma.run_kwargs())
        return len([l for l in r.stdout.splitlines() if l.strip()]) == len(nomes)
    except (OSError, subprocess.TimeoutExpired):
        return False


def _tem_dicionarios(nomes):
    """Pergunta ao processo auxiliar do corretor se os dicionários existem."""
    aux = Path(__file__).with_name('corretor_aux.py')
    entrada = ''.join(json.dumps({'op': 'existe', 'd': n}) + '\n' for n in nomes)
    try:
        r = subprocess.run([sys.executable, '-I', str(aux)], input=entrada, capture_output=True, text=True,
                           timeout=15, **plataforma.run_kwargs())
        linhas = r.stdout.splitlines()
        if not linhas:
            return False
        resultados = [json.loads(l).get('r') is True for l in linhas]
        # No Windows, se o idioma principal (ex.: pt_BR) estiver instalado no sistema, o corretor já funciona
        if plataforma.WINDOWS:
            return any(resultados)
        return all(resultados) and len(resultados) == len(nomes)
    except (OSError, ValueError, subprocess.TimeoutExpired):
        return False


def bibliotecas_faltando(programa):
    """As bibliotecas que um programa instalado não acha (ex.: libcrypto.so.4 depois de uma atualização pela metade
    no Arch). Programas que são scripts (latexmk, em Perl) não têm: lista vazia."""
    if plataforma.WINDOWS:
        return []
    caminho = shutil.which(programa)
    if not caminho or not shutil.which('ldd'):
        return []
    try:
        r = subprocess.run(['ldd', caminho], capture_output=True, text=True, timeout=10)
    except (OSError, subprocess.TimeoutExpired):
        return []
    return [l.split('=>')[0].strip() for l in r.stdout.splitlines() if 'not found' in l]


def verificar():
    from concurrent.futures import ThreadPoolExecutor
    pm = gerenciador()
    simulados = os.environ.get('PHYSICSTEX_SIMULAR_FALTA', '').split(',') if os.environ.get('PHYSICSTEX_SIMULAR_FALTA') else []

    def _checar(entrada):
        ident, descricao, obrigatorio, (tipo, alvo) = entrada
        quebrado = []
        if ident in simulados:
            ok = False
        else:
            ok = _tem(tipo, alvo)
            if ok and tipo == 'prog':
                quebrado = bibliotecas_faltando(alvo)
                ok = not quebrado
        return {'id': ident, 'descricao': descricao, 'obrigatorio': obrigatorio, 'ok': ok, 'quebrado': quebrado,
                'pacotes': PACOTES.get(pm, {}).get(ident, []),
                'arquivos': [n.strip() for n in alvo.split(',')] if tipo == 'tex' else []}

    with ThreadPoolExecutor(max_workers=6) as pool:
        itens = list(pool.map(_checar, ITENS))
    quebrados = [i for i in itens if i['quebrado']]
    # instalado mas sem as bibliotecas: reinstalar não adianta; no Arch, é o sistema que ficou atualizado pela metade
    faltando = [i for i in itens if not i['ok'] and not i['quebrado']]
    return {
        'quebrados': [i['id'] for i in quebrados],
        'comando_sistema': (['pkexec'] + ATUALIZAR_SISTEMA[pm]) if quebrados and pm in ATUALIZAR_SISTEMA else None,
        'itens': itens, 'gerenciador': pm, 'distribuicao': distribuicao(),
        'falta_obrigatorio': any(i['obrigatorio'] for i in faltando),
        'comando': comando([i['id'] for i in faltando]) if faltando else None,
        'comando_obrigatorios': comando([i['id'] for i in faltando if i['obrigatorio']]) if faltando else None,
        'pkexec': (not plataforma.WINDOWS) and (shutil.which('pkexec') is not None),
        'sistema': 'windows' if plataforma.WINDOWS else 'linux',
    }


def pacotes_para(ids):
    pm = gerenciador()
    lista = []
    for ident in ids:
        for p in PACOTES.get(pm, {}).get(ident, []):
            if p not in lista:
                lista.append(p)
    return pm, lista


def tamanho(ids):
    """Espaço em disco (bytes) que instalar `ids` vai ocupar, com as dependências; None quando não dá para saber
    (por enquanto só o pacman responde rápido e sem senha). O que já está instalado não conta."""
    import re
    pm, lista = pacotes_para(ids)
    if not lista:
        return 0
    if pm != 'pacman':
        return None
    env = dict(os.environ, LC_ALL='C')
    try:
        r = subprocess.run(['pacman', '-Sp', '--needed', '--print-format', '%n'] + lista, capture_output=True,
                           text=True, env=env, timeout=30)
        if r.returncode != 0:
            return None
        nomes = r.stdout.split()
        if not nomes:
            return 0
        info = subprocess.run(['pacman', '-Si'] + nomes, capture_output=True, text=True, env=env, timeout=30).stdout
    except (OSError, subprocess.SubprocessError):
        return None
    unidade = {'B': 1, 'KiB': 1024, 'MiB': 1024 ** 2, 'GiB': 1024 ** 3}
    return int(sum(float(n) * unidade.get(u, 1) for n, u in re.findall(r'^Installed Size\s*:\s*([\d.]+)\s*(\w+)', info, re.M)))


def comando(ids):
    if list(ids) == ['sistema']:
        pm = gerenciador()
        return ['pkexec'] + ATUALIZAR_SISTEMA[pm] if pm in ATUALIZAR_SISTEMA else None
    pm, lista = pacotes_para(ids)
    if not pm or not lista:
        return None
    if pm == 'winget':
        return ['winget', 'install', '--exact', '--accept-package-agreements', '--accept-source-agreements'] + lista
    return ['pkexec'] + COMANDOS[pm] + lista


# O sistema instala um pacote de cada vez: duas instalações juntas (a do aviso do início e a das Configurações, por
# exemplo) davam "unable to lock database". As do app esperam numa fila; a de outro programa (atualização do sistema,
# loja de aplicativos), o app espera terminar. Uma trava velha do pacman (de uma instalação interrompida, sem nenhum
# programa instalando) é apagada no mesmo comando que pede a senha, como o próprio pacman sugere.
_fila = threading.Lock()
_em_curso = []
TRAVA_PACMAN = os.environ.get('PHYSICSTEX_TRAVA_PACMAN', '/var/lib/pacman/db.lck')
# programas que instalam pacotes: enquanto um deles roda, o gerenciador está ocupado
INSTALANDO = {
    'pacman': ('pacman', 'yay', 'paru', 'pamac', 'trizen', 'pikaur'),
    'apt': ('apt', 'apt-get', 'aptitude', 'dpkg', 'unattended-upgr'),
    'dnf': ('dnf', 'dnf5', 'yum', 'rpm'),
    'zypper': ('zypper', 'rpm'),
}
# serviços que ficam abertos à toa, mas também podem estar instalando: com eles, a trava nunca é tida como velha
SERVICOS = ('pamac-daemon', 'packagekitd')
_TRAVADO = ('unable to lock database', 'could not lock database', 'Could not get lock', 'Unable to acquire the dpkg',
            'is held by another process', 'System management is locked', 'Waiting for process with pid')
ESPERA_MAX = 3600


def _rodando(nomes):
    achados = []
    for n in nomes:
        try:
            if subprocess.run(['pgrep', '-x', n], capture_output=True).returncode == 0:
                achados.append(n)
        except OSError:
            pass
    return achados


def _ocupado(pm):
    """(o que está instalando agora, trava_velha): ([], False) = livre."""
    if pm == 'pacman':
        if not os.path.exists(TRAVA_PACMAN):
            return [], False
        quem = _rodando(INSTALANDO['pacman']) or _rodando(SERVICOS)
        return (quem, False) if quem else (['pacman'], True)
    return _rodando(INSTALANDO.get(pm, ())), False


def _esperar_gerenciador(pm, ev):
    """'livre', 'trava_velha' ou 'desistiu'. Espera (sem limite curto) quem estiver instalando."""
    inicio = time.monotonic()
    avisou = False
    velha = 0
    while True:
        quem, trava_velha = _ocupado(pm)
        if not quem:
            if avisou:
                ev('rodando', 'Pronto, terminou. Continuando.\n')
            return 'livre'
        if trava_velha:
            velha += 1
            if velha >= 3:                 # 3 s seguidos com a trava e nenhum programa instalando
                ev('rodando', 'O banco de pacotes ficou travado por uma instalação interrompida, sem nenhum programa '
                              'instalando agora. Vou destravar junto com a instalação.\n')
                return 'trava_velha'
        else:
            velha = 0
            if not avisou:
                ev('esperando', 'Outro programa está instalando pacotes agora (%s), e o sistema só deixa um por vez. '
                                'Espero ele terminar…\n' % ', '.join(quem))
                avisou = True
            if time.monotonic() - inicio > ESPERA_MAX:
                return 'desistiu'
        time.sleep(1)


def instalar(ids, emitir, pedido=None):
    """Roda a instalação (bloqueante) e manda a saída como eventos 'instalacao' (com o `pedido` de quem pediu)."""
    def ev(estado, texto):
        emitir('instalacao', {'estado': estado, 'texto': texto, 'pedido': pedido})
    if not _fila.acquire(blocking=False):
        ev('esperando', 'Esperando a outra instalação do PhysicsTEX (%s) terminar: o sistema instala um pacote de cada '
                        'vez. Esta começa logo depois.\n' % ', '.join(_em_curso))
        _fila.acquire()
    try:
        _em_curso[:] = ids
        return _instalar(ids, ev)
    finally:
        _em_curso.clear()
        _fila.release()


def _instalar(ids, ev):
    pm = gerenciador()
    if pm == 'winget':
        _, lista = pacotes_para(ids)
        miktex_pkgs = []
        for ident in ids:
            for p in PACOTES_MIKTEX.get(ident, []):
                if p not in miktex_pkgs:
                    miktex_pkgs.append(p)
        miktex_presente = bool(shutil.which('miktex') or shutil.which('pdflatex'))
        if miktex_presente and 'MiKTeX.MiKTeX' in lista:
            lista = [p for p in lista if p != 'MiKTeX.MiKTeX']
        if not lista and not miktex_pkgs:
            ev('erro', 'No Windows, instale pacotes LaTeX extras pelo MiKTeX Console ou idiomas nas Configurações do Windows.')
            return False
        for pkg in lista:
            rodar = ['winget', 'install', '--id', pkg, '--exact', '--accept-package-agreements', '--accept-source-agreements']
            if os.environ.get('PHYSICSTEX_INSTALAR_SECO'):
                ev('iniciada', '$ ' + ' '.join(rodar) + '\n')
                ev('rodando', '[simulação] ' + ' '.join(rodar) + '\n')
                continue
            ev('iniciada', '$ ' + ' '.join(rodar) + '\n')
            try:
                proc = subprocess.Popen(rodar, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL,
                                        text=True, encoding='utf-8', errors='replace', **plataforma.popen_kwargs())
            except FileNotFoundError as erro:
                ev('erro', 'Não consegui iniciar o winget: %s' % erro)
                return False
            with proc:
                for linha in proc.stdout:
                    ev('rodando', linha)
                rc = proc.wait()
            if (rc & 0xFFFFFFFF) in _WINGET_JA_INSTALADO:
                ev('rodando', '%s já está instalado e atualizado.\n' % pkg)
            elif rc != 0:
                ev('erro', 'A instalação de %s terminou com erro (código %d).' % (pkg, rc))
                return False
        plataforma.atualizar_path_windows()
        if miktex_pkgs:
            miktex_bin = shutil.which('miktex')
            if miktex_bin:
                rodar = ['miktex', 'packages', 'require'] + miktex_pkgs
                if os.environ.get('PHYSICSTEX_INSTALAR_SECO'):
                    ev('iniciada', '$ ' + ' '.join(rodar) + '\n')
                    ev('rodando', '[simulação] ' + ' '.join(rodar) + '\n')
                else:
                    ev('iniciada', '$ ' + ' '.join(rodar) + '\n')
                    try:
                        proc = subprocess.Popen(rodar, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL,
                                                text=True, encoding='utf-8', errors='replace', **plataforma.popen_kwargs())
                    except FileNotFoundError as erro:
                        ev('erro', 'Não consegui iniciar o MiKTeX: %s' % erro)
                        return False
                    with proc:
                        for linha in proc.stdout:
                            ev('rodando', linha)
                        rc = proc.wait()
                    if rc != 0:
                        ev('erro', 'A instalação dos pacotes MiKTeX terminou com erro (código %d).' % rc)
                        return False
                plataforma.atualizar_path_windows()
            elif not lista:
                ev('erro', 'Instale os pacotes LaTeX extras (%s) pelo MiKTeX Console.' % ', '.join(miktex_pkgs))
                return False
        ev('ok', 'Instalação concluída.')
        return True

    cmd = comando(ids)
    if not cmd:
        if plataforma.WINDOWS:
            ev('erro', 'Instale o MiKTeX (https://miktex.org) ou TeX Live para Windows.')
        else:
            ev('erro', 'Não reconheci o gerenciador de pacotes desta distribuição. '
                       'Instale o TeX Live e o latexmk pelo gerenciador do sistema.')
        return False
    for tentativa in range(2):
        situacao = _esperar_gerenciador(pm, ev)
        if situacao == 'desistiu':
            ev('erro', 'Outro programa ficou mais de uma hora instalando pacotes. Espere ele terminar (ou reinicie o '
                       'computador) e clique em Instalar de novo.')
            return False
        rodar = list(cmd)
        if situacao == 'trava_velha':
            rodar = ['pkexec', 'sh', '-c', 'rm -f "$0" && exec "$@"', TRAVA_PACMAN] + cmd[1:]
        if os.environ.get('PHYSICSTEX_INSTALAR_SECO'):
            rodar = ['echo', '[simulação]'] + rodar
        ev('iniciada', '$ ' + ' '.join(rodar) + '\n')
        try:
            proc = subprocess.Popen(rodar, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL,
                                    text=True, errors='replace')
        except FileNotFoundError as erro:
            ev('erro', 'Não consegui iniciar a instalação: %s' % erro)
            return False
        travado = False
        with proc:
            for linha in proc.stdout:
                travado = travado or any(t in linha for t in _TRAVADO)
                ev('rodando', linha)
            rc = proc.wait()
        if rc == 126 or rc == 127:
            ev('erro', 'Instalação cancelada (a senha não foi confirmada).')
            return False
        if rc != 0 and travado and tentativa == 0:
            # outro programa começou a instalar entre a conferência e o comando: espera ele e tenta mais uma vez
            ev('rodando', '\nOutro programa começou a instalar pacotes no mesmo instante. Espero ele terminar e tento '
                          'de novo (o sistema vai pedir a senha mais uma vez).\n')
            time.sleep(2)
            continue
        if rc != 0:
            ev('erro', 'A instalação terminou com erro (código %d).' % rc)
            return False
        ev('ok', 'Instalação concluída.')
        return True
    return False


def texto_tamanho(b):
    """'~670 MB' / '~2,7 GB' (vazio quando não se sabe)."""
    if not b:
        return ''
    if b >= 1024 ** 3:
        return '~%s GB' % ('%.1f' % (b / 1024 ** 3)).replace('.', ',')
    return '~%d MB' % max(1, round(b / 1024 ** 2 / 10) * 10)


if __name__ == '__main__':
    # Para o ferramentas/dependencias-sistema.sh (o instalar.sh do README): as mesmas listas que o app usa, como
    # variáveis de shell. Assim o terminal e o aviso do app oferecem exatamente os mesmos pacotes.
    import shlex
    v = verificar()
    necessarios = [i['id'] for i in v['itens'] if not i['ok'] and i['obrigatorio']]
    todos = [i['id'] for i in v['itens'] if not i['ok']]
    for nome, ids in (('NECESSARIO', necessarios), ('TUDO', todos)):
        print('%s=%s' % (nome, shlex.quote(' '.join(pacotes_para(ids)[1]))))
        print('TAM_%s=%s' % (nome, shlex.quote(texto_tamanho(tamanho(ids)) if ids else '')))
