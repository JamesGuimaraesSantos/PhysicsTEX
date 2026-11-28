"""Comparação visual de versões com latexdiff (3.10).

Gera um PDF destacando adições (azul/sublinhado) e remoções (vermelho/riscado) entre
uma versão anterior (último commit do Git ou outro arquivo .tex) e o documento atual.
Todos os arquivos intermediários ficam em ~/.cache/physicstex/diffs/; na pasta do
projeto vai apenas `<documento>-diff.pdf`.
"""
import os
import shutil
import subprocess
from pathlib import Path

from . import compilacao, locais


def _git_anterior(projeto, raiz):
    """Conteúdo de `raiz` no último commit (HEAD), ou None se não estiver no Git."""
    rel = os.path.relpath(raiz, projeto).replace(os.sep, '/')
    try:
        r = subprocess.run(
            ['git', 'show', f'HEAD:{rel}'],
            cwd=str(projeto), capture_output=True, text=True, errors='replace', timeout=15,
        )
    except (FileNotFoundError, subprocess.TimeoutExpired):
        return None
    if r.returncode != 0 or not r.stdout.strip():
        return None
    return r.stdout


def gerar_diff(projeto, raiz, antigo_caminho=None, motor='auto', shell_escape=False):
    """Gera `<raiz>-diff.pdf` na pasta do projeto e devolve {pdf, origem}."""
    if not shutil.which('latexdiff'):
        raise LookupError(
            'O programa latexdiff não está instalado. '
            'No Arch Linux, instale texlive-binextra; no Debian/Ubuntu, instale latexdiff.'
        )
    if not shutil.which('latexmk'):
        raise LookupError('O latexmk não está instalado. Abra Configurações → Dependências para instalar.')

    projeto = Path(projeto).resolve()
    raiz = Path(raiz).resolve()
    pasta = locais.pasta_cache() / 'diffs' / locais.chave(raiz)
    shutil.rmtree(pasta, ignore_errors=True)
    pasta.mkdir(parents=True, exist_ok=True)

    antigo_tex = pasta / 'antigo.tex'
    if antigo_caminho:
        p_ant = Path(antigo_caminho).resolve()
        if not p_ant.is_file():
            raise FileNotFoundError('Arquivo anterior não encontrado: %s' % antigo_caminho)
        shutil.copyfile(p_ant, antigo_tex)
        origem = p_ant.name
    else:
        texto_git = _git_anterior(projeto, raiz)
        if texto_git is None:
            raise LookupError(
                'Não encontrei uma versão anterior no Git para comparar. '
                'Salve uma versão no Git/GitHub antes ou escolha outro arquivo .tex.'
            )
        antigo_tex.write_text(texto_git, encoding='utf-8')
        origem = 'último commit (HEAD)'

    diff_tex = pasta / (raiz.stem + '-diff.tex')
    try:
        r = subprocess.run(
            ['latexdiff', '--encoding=utf8', str(antigo_tex), str(raiz)],
            cwd=str(raiz.parent), capture_output=True, text=True, errors='replace', timeout=120,
        )
    except subprocess.TimeoutExpired:
        raise RuntimeError('O latexdiff demorou demais e foi interrompido.')
    if r.returncode != 0 or not r.stdout.strip():
        detalhe = (r.stderr or '').strip().splitlines()[-1:] or ['erro desconhecido']
        raise RuntimeError('O latexdiff falhou: %s' % detalhe[0])
    diff_tex.write_text(r.stdout, encoding='utf-8')

    motor_efetivo = compilacao.motor_de(raiz, motor)
    cmd = [
        'latexmk', compilacao.MOTORES[motor_efetivo],
        '-interaction=nonstopmode', '-f',
        '-outdir=' + str(pasta), str(diff_tex),
    ]
    if shell_escape:
        cmd.insert(2, '-shell-escape')
    amb = dict(os.environ, TEXINPUTS=str(raiz.parent) + os.pathsep + os.environ.get('TEXINPUTS', ''))
    try:
        subprocess.run(
            cmd, cwd=str(raiz.parent), env=amb,
            stdout=subprocess.PIPE, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL,
            timeout=300,
        )
    except subprocess.TimeoutExpired:
        raise RuntimeError('A compilação do PDF de diferenças demorou demais.')

    pdf_gerado = pasta / (diff_tex.stem + '.pdf')
    if not pdf_gerado.is_file():
        raise RuntimeError('O LaTeX não conseguiu gerar o PDF de diferenças. Verifique se o documento atual compila sem erros.')

    destino = raiz.parent / (raiz.stem + '-diff.pdf')
    tmp = destino.with_name('.' + destino.name + '.tmp')
    shutil.copyfile(pdf_gerado, tmp)
    os.replace(tmp, destino)
    return {'pdf': os.path.relpath(destino, projeto).replace(os.sep, '/'), 'origem': origem}
