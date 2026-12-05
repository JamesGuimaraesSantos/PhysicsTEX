"""Atualizações do PhysicsTEX (5.4): buscar versão nova no GitHub, atualizar e reiniciar.

O PhysicsTEX roda direto da pasta clonada do GitHub (Linux e Windows). Atualizar é um `git pull --ff-only`
nessa pasta, seguido de reiniciar o app. Sem git (pasta baixada como .zip), só dá para avisar que há versão nova
e abrir a página do projeto.
"""
import os
import re
import shutil
import subprocess
import sys
import urllib.request
from pathlib import Path

from . import VERSAO, plataforma

RAIZ = Path(__file__).resolve().parent.parent
REPO = 'JamesGuimaraesSantos/PhysicsTEX'
RAMO = 'main'
PAGINA = 'https://github.com/%s' % REPO
_RAW = 'https://raw.githubusercontent.com/%s/%s/' % (REPO, RAMO)

_reiniciar = False


def numero(versao):
    """'5.10.1' -> (5, 10, 1), para comparar versões como números."""
    return tuple(int(p) for p in re.findall(r'\d+', str(versao or ''))[:4])


def mais_nova(a, b):
    return numero(a) > numero(b)


def _versao_de(texto):
    m = re.search(r"^VERSAO\s*=\s*['\"]([^'\"]+)['\"]", texto or '', re.M)
    return m.group(1) if m else None


def novidades(changelog, desde):
    """Seções do CHANGELOG com versão maior que `desde`: [{'versao', 'resumo', 'itens': [títulos em negrito]}]."""
    saida = []
    for bloco in re.split(r'^## ', changelog or '', flags=re.M)[1:]:
        cabeca, _, corpo = bloco.partition('\n')
        versao = cabeca.split('—')[0].strip()
        if not numero(versao) or not mais_nova(versao, desde):
            continue
        linhas = [l.strip() for l in corpo.strip().split('\n')]
        resumo = next((l for l in linhas if l and not l.startswith('-')), '')
        itens = [m.group(1).rstrip('.') for l in linhas for m in [re.match(r'^- \*\*(.+?)\*\*', l)] if m]
        saida.append({'versao': versao, 'resumo': resumo, 'itens': itens[:12]})
    return saida[:6]


def _git(*args, timeout=60):
    env = dict(os.environ, GIT_TERMINAL_PROMPT='0', LC_ALL='C')
    return subprocess.run(['git', '-C', str(RAIZ), *args], capture_output=True, text=True, timeout=timeout,
                          env=env, encoding='utf-8', errors='replace', **plataforma.run_kwargs())


def _tem_git():
    return (RAIZ / '.git').exists() and shutil.which('git') is not None


def _baixar(caminho, timeout=15):
    req = urllib.request.Request(_RAW + caminho, headers={'User-Agent': 'PhysicsTEX/%s' % VERSAO})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read().decode('utf-8', 'replace')


def _erro_rede(texto):
    t = (texto or '').strip().splitlines()
    return 'Sem conexão com o GitHub agora.' if any(
        k in (texto or '').lower() for k in ('could not resolve', 'unable to access', 'timed out', 'connection', 'network')
    ) else (t[-1] if t else 'Não foi possível falar com o GitHub.')


def verificar():
    """Procura versão nova. Nunca levanta exceção: o erro volta em 'erro'."""
    r = {'atual': VERSAO, 'nova': None, 'disponivel': False, 'pode_atualizar': False, 'motivo': '',
         'novidades': [], 'erro': None, 'modo': 'git' if _tem_git() else 'manual', 'pagina': PAGINA}
    try:
        if r['modo'] == 'git':
            f = _git('fetch', '--quiet', 'origin', RAMO, timeout=60)
            if f.returncode != 0:
                r['erro'] = _erro_rede(f.stderr)
                return r
            remoto = 'origin/' + RAMO
            r['nova'] = _versao_de(_git('show', remoto + ':physicstex/__init__.py').stdout) or VERSAO
            atras = int((_git('rev-list', '--count', 'HEAD..' + remoto).stdout or '0').strip() or 0)
            frente = int((_git('rev-list', '--count', remoto + '..HEAD').stdout or '0').strip() or 0)
            r['atras'] = atras
            r['disponivel'] = atras > 0
            if r['disponivel']:
                r['novidades'] = novidades(_git('show', remoto + ':CHANGELOG.md').stdout, VERSAO)
            ramo = _git('rev-parse', '--abbrev-ref', 'HEAD').stdout.strip()
            mudadas = [l for l in _git('status', '--porcelain', '--untracked-files=no').stdout.splitlines() if l.strip()]
            if ramo != RAMO:
                r['motivo'] = 'A pasta do PhysicsTEX está no ramo "%s", não no "%s".' % (ramo, RAMO)
            elif mudadas:
                r['motivo'] = ('Há %d arquivo(s) do PhysicsTEX modificados nesta pasta; atualizar por cima apagaria '
                               'essas mudanças. Envie-as ao GitHub (ou descarte-as) e tente de novo.' % len(mudadas))
            elif frente:
                r['motivo'] = 'Esta pasta tem %d commit(s) que ainda não estão no GitHub. Envie-os antes de atualizar.' % frente
            r['pode_atualizar'] = r['disponivel'] and not r['motivo']
        else:
            r['nova'] = _versao_de(_baixar('physicstex/__init__.py')) or VERSAO
            r['disponivel'] = mais_nova(r['nova'], VERSAO)
            if r['disponivel']:
                try:
                    r['novidades'] = novidades(_baixar('CHANGELOG.md'), VERSAO)
                except OSError:
                    pass
                r['motivo'] = ('Esta cópia do PhysicsTEX não veio do git (sem a pasta .git), então não dá para '
                               'atualizar por dentro do app. Baixe a versão nova na página do projeto.')
    except subprocess.TimeoutExpired:
        r['erro'] = 'O GitHub demorou demais para responder.'
    except OSError as e:
        r['erro'] = _erro_rede(str(e))
    except Exception as e:                       # nada aqui pode derrubar o app
        r['erro'] = 'Falha ao buscar atualizações: %s' % e
    return r


def atualizar():
    """git pull --ff-only. Devolve {'ok', 'versao' (a nova, já no disco), 'erro'}."""
    v = verificar()
    if v.get('erro'):
        return {'ok': False, 'erro': v['erro']}
    if not v['disponivel']:
        return {'ok': True, 'versao': VERSAO, 'nada': True}
    if not v['pode_atualizar']:
        return {'ok': False, 'erro': v['motivo'] or 'Não dá para atualizar esta cópia por dentro do app.'}
    try:
        p = _git('pull', '--ff-only', '--quiet', 'origin', RAMO, timeout=300)
    except subprocess.TimeoutExpired:
        return {'ok': False, 'erro': 'O download da atualização demorou demais. Tente de novo.'}
    if p.returncode != 0:
        return {'ok': False, 'erro': _erro_rede(p.stderr or p.stdout)}
    try:
        nova = _versao_de((RAIZ / 'physicstex' / '__init__.py').read_text(encoding='utf-8')) or v['nova']
    except OSError:
        nova = v['nova']
    return {'ok': True, 'versao': nova}


# ---------------------------------------------------------------------- reiniciar
def pedir_reinicio():
    global _reiniciar
    _reiniciar = True


def cancelar_reinicio():
    global _reiniciar
    _reiniciar = False


def relancar_se_pedido():
    """Chamado depois que a janela fechou: abre o PhysicsTEX de novo (já com o código novo)."""
    if not _reiniciar:
        return False
    exe = sys.executable
    try:
        if plataforma.WINDOWS:
            script = RAIZ / ('physicstex.pyw' if exe.lower().endswith('pythonw.exe') else 'physicstex.py')
            flags = getattr(subprocess, 'DETACHED_PROCESS', 0x8) | getattr(subprocess, 'CREATE_NEW_PROCESS_GROUP', 0x200)
            subprocess.Popen([exe, str(script)], cwd=str(RAIZ), creationflags=flags, close_fds=True)
        else:
            # um segundo de folga: a instância velha solta o nome no D-Bus antes de a nova pedir o mesmo nome
            subprocess.Popen(['sh', '-c', 'sleep 1; exec "$0" "$1"', exe, str(RAIZ / 'physicstex.py')],
                             cwd=str(RAIZ), start_new_session=True, close_fds=True,
                             stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return True
    except OSError:
        return False
