"""SyncTeX: do PDF para o código (editar) e do código para o PDF (ver)."""
import os
import re
import subprocess
from pathlib import Path

from . import plataforma
from .compilacao import pasta_de


def _rodar(args):
    try:
        r = subprocess.run(['synctex'] + args, capture_output=True, text=True, errors='replace', timeout=15, **plataforma.run_kwargs())
    except FileNotFoundError:
        raise LookupError('O programa synctex não está instalado.')
    except subprocess.TimeoutExpired:
        raise LookupError('O SyncTeX demorou demais para responder.')
    return r.stdout


def _visor(raiz):
    pasta = pasta_de(raiz)
    pdf, sync = pasta / 'visor.pdf', pasta / 'visor.synctex.gz'
    if not (pdf.is_file() and sync.is_file()):
        raise LookupError('Compile o documento uma vez (Ctrl+S) para ligar o PDF ao código.')
    return pdf, pasta


def editar(raiz, pagina, x, y):
    """Clique no PDF (página 1..N, x/y em pontos a partir do canto superior esquerdo)."""
    pdf, pasta = _visor(raiz)
    return editar_em(pdf, pasta, raiz, pagina, x, y)


def editar_em(pdf, pasta, raiz, pagina, x, y):
    """Como editar(), mas com um PDF e um SyncTeX escolhidos (a cópia de revisão usa os dela)."""
    saida = _rodar(['edit', '-o', '%d:%.2f:%.2f:%s' % (int(pagina), float(x), float(y), pdf), '-d', str(pasta)])
    entrada = re.search(r'^Input:(.+)$', saida, re.M)
    linha = re.search(r'^Line:(-?\d+)$', saida, re.M)
    coluna = re.search(r'^Column:(-?\d+)$', saida, re.M)
    if not entrada or not linha:
        raise LookupError('Não achei o trecho correspondente no código.')
    arquivo = entrada.group(1).strip()
    if not os.path.isabs(arquivo):
        arquivo = os.path.join(str(Path(raiz).parent), arquivo)
    return {'arquivo': os.path.normpath(arquivo), 'linha': max(1, int(linha.group(1))),
            'coluna': max(0, int(coluna.group(1))) if coluna else 0}


def ver(raiz, arquivo, linha, coluna=0):
    """Posições no PDF para uma linha do código: [{pagina, x, y, w, h}] em pontos."""
    pdf, pasta = _visor(raiz)
    return ver_em(pdf, pasta, arquivo, linha, coluna)


def ver_em(pdf, pasta, arquivo, linha, coluna=0):
    saida = _rodar(['view', '-i', '%d:%d:%s' % (int(linha), int(coluna), arquivo), '-o', str(pdf), '-d', str(pasta)])
    caixas = []
    for bloco in saida.split('Output:')[1:]:
        campos = dict(re.findall(r'^(\w+):(.*)$', bloco, re.M))
        try:
            pagina = int(campos['Page'])
            h, v, w, a = (float(campos[k]) for k in ('h', 'v', 'W', 'H'))
        except (KeyError, ValueError):
            continue
        caixas.append({'pagina': pagina, 'x': h, 'y': v - a, 'w': w, 'h': a})
    if not caixas:
        raise LookupError('Esta linha não aparece no PDF.')
    # junta caixas repetidas da mesma linha
    unicas = []
    for c in caixas:
        if not any(u['pagina'] == c['pagina'] and abs(u['y'] - c['y']) < 1 and abs(u['x'] - c['x']) < 1 for u in unicas):
            unicas.append(c)
    return unicas
