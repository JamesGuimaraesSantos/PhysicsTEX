r"""Pacote para enviar (3.9): um .zip só com o que o documento precisa para compilar em outro lugar (arXiv, revista,
orientador). A lista vem do próprio LaTeX: o latexmk grava no <raiz>.fls tudo o que a compilação leu (os .tex
incluídos, as figuras, os .sty e .cls do projeto). Entram também o .bbl (a bibliografia já pronta: o arXiv não roda
o biber/bibtex) e os .bib que o documento cita (as revistas pedem). Fica de fora o que sobrou na pasta: figuras que
não são usadas, rascunhos, PDFs, arquivos temporários.
"""
import os
import re
import zipfile
from pathlib import Path

from . import compilacao, referencias


def arquivos(projeto, raiz):
    """[(caminho, nome no zip)] do documento `raiz` (Path absoluto). LookupError se ainda não foi compilado."""
    projeto, raiz = Path(projeto).resolve(), Path(raiz).resolve()
    pasta = compilacao.pasta_de(raiz)
    fls = pasta / (raiz.stem + '.fls')
    if not fls.is_file():
        raise LookupError('Compile o documento antes (Ctrl+S): o pacote usa a lista do que a compilação leu.')
    base = raiz.parent
    achados = {raiz}
    for linha in fls.read_text(encoding='utf-8', errors='replace').splitlines():
        if linha.startswith('PWD '):
            base = Path(linha[4:].strip())
        elif linha.startswith('INPUT '):
            p = Path(linha[6:].strip())
            p = (p if p.is_absolute() else base / p).resolve()
            if p.is_file() and projeto in p.parents and pasta not in p.parents:
                achados.add(p)
    # a bibliografia: os .bib citados em qualquer .tex incluído (inclusive preâmbulos), no .bcf e o .bbl pronto
    bibs = set()
    for p in list(achados):
        if p.suffix.lower() in ('.tex', '.sty', '.cls', '.ltx'):
            try:
                bibs.update(referencias.bibs_da_raiz(p.read_text(encoding='utf-8', errors='replace')))
            except OSError:
                pass
    bcf = pasta / (raiz.stem + '.bcf')
    if bcf.is_file():
        try:
            for m in re.finditer(r'<bcf:datasource[^>]*type="file"[^>]*>([^<]+)</bcf:datasource>', bcf.read_text(encoding='utf-8', errors='replace')):
                bibs.add(m.group(1).strip())
        except OSError:
            pass
    for nome in sorted(bibs):
        for b in ((raiz.parent / nome).resolve(), (projeto / nome).resolve()):
            if b.is_file() and projeto in b.parents:
                achados.add(b)
                break
    lista = sorted((p, p.relative_to(projeto).as_posix()) for p in achados)
    bbl = pasta / (raiz.stem + '.bbl')
    if bbl.is_file():
        lista.append((bbl, (raiz.parent / bbl.name).resolve().relative_to(projeto).as_posix()))
    return lista


def montar(projeto, raiz, destino):
    """Grava o .zip em `destino`. Devolve {arquivos, tamanho}."""
    lista = arquivos(projeto, raiz)
    destino = Path(destino)
    tmp = destino.with_name('.' + destino.name + '.tmp')
    with zipfile.ZipFile(tmp, 'w', zipfile.ZIP_DEFLATED) as z:
        for p, nome in lista:
            z.write(p, nome)
    os.replace(tmp, destino)
    return {'arquivos': [n for _, n in lista], 'tamanho': destino.stat().st_size}
