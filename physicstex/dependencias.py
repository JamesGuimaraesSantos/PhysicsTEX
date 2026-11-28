"""Verifica o que o PhysicsTEX precisa no sistema e instala o que faltar (com permissão).

A instalação usa o gerenciador de pacotes da distribuição via pkexec, que abre a
janela de senha do sistema. Nada é instalado sem o usuário clicar em "Instalar".
"""
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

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
    for nome, prog in (('pacman', 'pacman'), ('apt', 'apt-get'), ('dnf', 'dnf'), ('zypper', 'zypper')):
        if shutil.which(prog):
            return nome
    return None


def distribuicao():
    try:
        dados = dict(l.split('=', 1) for l in Path('/etc/os-release').read_text().splitlines() if '=' in l)
        return dados.get('PRETTY_NAME', '').strip('"') or 'Linux'
    except OSError:
        return 'Linux'


def _tem(tipo, alvo):
    simulados = {s.strip() for s in os.environ.get('PHYSICSTEX_SIMULAR_FALTA', '').split(',') if s.strip()}
    if alvo in simulados:
        return False
    if tipo == 'prog':
        return shutil.which(alvo) is not None
    if tipo == 'dic':
        return _tem_dicionarios(alvo.split(','))
    if not shutil.which('kpsewhich'):
        return False
    if tipo == 'fmt':                       # formato de um motor: 'xetex:xelatex' → xelatex.fmt do xetex
        motor, nome = alvo.split(':')
        try:
            r = subprocess.run(['kpsewhich', '-engine=' + motor, nome + '.fmt'], capture_output=True, text=True, timeout=10)
            return bool(r.stdout.strip())
        except (OSError, subprocess.TimeoutExpired):
            return False
    nomes = [n.strip() for n in alvo.split(',') if n.strip()]          # vários arquivos: todos precisam existir
    try:
        r = subprocess.run(['kpsewhich'] + nomes, capture_output=True, text=True, timeout=10)
        return len([l for l in r.stdout.splitlines() if l.strip()]) == len(nomes)
    except (OSError, subprocess.TimeoutExpired):
        return False


def _tem_dicionarios(nomes):
    """Pergunta ao processo auxiliar do corretor (libenchant) se os dicionários existem."""
    aux = Path(__file__).with_name('corretor_aux.py')
    entrada = ''.join(json.dumps({'op': 'existe', 'd': n}) + '\n' for n in nomes)
    try:
        r = subprocess.run([sys.executable, '-I', str(aux)], input=entrada, capture_output=True, text=True, timeout=15)
        return all(json.loads(l).get('r') is True for l in r.stdout.splitlines()) and len(r.stdout.splitlines()) == len(nomes)
    except (OSError, ValueError, subprocess.TimeoutExpired):
        return False


def verificar():
    pm = gerenciador()
    itens = []
    for ident, descricao, obrigatorio, (tipo, alvo) in ITENS:
        if os.environ.get('PHYSICSTEX_SIMULAR_FALTA') and ident in os.environ['PHYSICSTEX_SIMULAR_FALTA'].split(','):
            ok = False
        else:
            ok = _tem(tipo, alvo)
        itens.append({'id': ident, 'descricao': descricao, 'obrigatorio': obrigatorio, 'ok': ok,
                      'pacotes': PACOTES.get(pm, {}).get(ident, []),
                      'arquivos': [n.strip() for n in alvo.split(',')] if tipo == 'tex' else []})
    faltando = [i for i in itens if not i['ok']]
    return {
        'itens': itens, 'gerenciador': pm, 'distribuicao': distribuicao(),
        'falta_obrigatorio': any(i['obrigatorio'] for i in faltando),
        'comando': comando([i['id'] for i in faltando]) if faltando else None,
        'comando_obrigatorios': comando([i['id'] for i in faltando if i['obrigatorio']]) if faltando else None,
        'pkexec': shutil.which('pkexec') is not None,
    }


def pacotes_para(ids):
    pm = gerenciador()
    lista = []
    for ident in ids:
        for p in PACOTES.get(pm, {}).get(ident, []):
            if p not in lista:
                lista.append(p)
    return pm, lista


def comando(ids):
    pm, lista = pacotes_para(ids)
    if not pm or not lista:
        return None
    return ['pkexec'] + COMANDOS[pm] + lista


def instalar(ids, emitir):
    """Roda a instalação (bloqueante) e manda a saída como eventos 'instalacao'."""
    cmd = comando(ids)
    if not cmd:
        emitir('instalacao', {'estado': 'erro', 'texto': 'Não reconheci o gerenciador de pacotes desta distribuição. '
                                                         'Instale o TeX Live e o latexmk pelo gerenciador do sistema.'})
        return False
    if os.environ.get('PHYSICSTEX_INSTALAR_SECO'):
        cmd = ['echo', '[simulação]'] + cmd
    emitir('instalacao', {'estado': 'iniciada', 'texto': '$ ' + ' '.join(cmd) + '\n'})
    try:
        proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL,
                                text=True, errors='replace')
    except FileNotFoundError as erro:
        emitir('instalacao', {'estado': 'erro', 'texto': 'Não consegui iniciar a instalação: %s' % erro})
        return False
    for linha in proc.stdout:
        emitir('instalacao', {'estado': 'rodando', 'texto': linha})
    rc = proc.wait()
    if rc == 126 or rc == 127:
        emitir('instalacao', {'estado': 'erro', 'texto': 'Instalação cancelada (a senha não foi confirmada).'})
        return False
    if rc != 0:
        emitir('instalacao', {'estado': 'erro', 'texto': 'A instalação terminou com erro (código %d).' % rc})
        return False
    emitir('instalacao', {'estado': 'ok', 'texto': 'Instalação concluída.'})
    return True
