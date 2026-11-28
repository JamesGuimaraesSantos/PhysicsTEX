r"""Citar por DOI ou arXiv (3.9): a pessoa cola o DOI (10.1103/PhysRev.47.777) ou o número do arXiv (2401.12345,
hep-th/9901001), até como link; o PhysicsTEX busca a referência completa no doi.org (o arXiv também tem DOI:
10.48550/arXiv.<número>), dá uma chave legível (einstein1935) e grava no .bib do projeto.

A busca é o único acesso à rede, feito só quando a pessoa pede, e manda só o identificador do artigo.
"""
import os
import re
import unicodedata
import urllib.error
import urllib.request
from pathlib import Path

RX_DOI = re.compile(r'(10\.\d{4,9}/[^\s"<>{}]+)', re.I)
RX_ARXIV_NOVO = re.compile(r'(?:arxiv[:/ ]\s*|abs/|pdf/|^)(\d{4}\.\d{4,5})(v\d+)?(?:\.pdf)?$', re.I)
RX_ARXIV_VELHO = re.compile(r'(?:arxiv[:/ ]\s*|abs/|pdf/|^)([a-z-]+(?:\.[A-Z]{2})?/\d{7})(v\d+)?$', re.I)

# campos que não ajudam numa bibliografia de física (e só incham o .bib)
DESCARTAR = {'copyright', 'keywords', 'issn', 'isbn', 'abstract', 'language', 'file', 'urldate'}
ORDEM = ['author', 'title', 'journal', 'booktitle', 'publisher', 'volume', 'number', 'pages', 'year', 'month',
         'doi', 'eprint', 'archiveprefix', 'primaryclass', 'url', 'note']


def identificar(texto):
    """('doi', '10.…') ou ('arxiv', '2401.12345') ou None."""
    t = (texto or '').strip().rstrip('.,;')
    if not t or len(t) > 300:
        return None
    t = re.sub(r'^(https?://)?(dx\.)?(www\.)?', '', t, flags=re.I)
    for rx in (RX_ARXIV_NOVO, RX_ARXIV_VELHO):
        m = rx.search(re.sub(r'^arxiv\.org/', '', t, flags=re.I))
        if m:
            return ('arxiv', m.group(1))
    m = RX_DOI.search(t)
    if m:
        doi = m.group(1).rstrip('.,;')
        arx = re.match(r'10\.48550/arxiv\.(.+)$', doi, re.I)
        return ('arxiv', arx.group(1)) if arx else ('doi', doi)
    return None


def buscar(ident, tempo=20):
    """O BibTeX que o doi.org devolve para o artigo (levanta LookupError com uma frase em português)."""
    tipo, valor = ident
    falso = os.environ.get('PHYSICSTEX_REFERENCIA_FALSA')     # testes: sem rede
    if falso:
        return Path(falso).read_text(encoding='utf-8')
    doi = '10.48550/arXiv.' + valor if tipo == 'arxiv' else valor
    pedido = urllib.request.Request('https://doi.org/' + urllib.request.quote(doi, safe='/:.()-_;'),
                                    headers={'Accept': 'application/x-bibtex; charset=utf-8', 'User-Agent': 'PhysicsTEX'})
    try:
        with urllib.request.urlopen(pedido, timeout=tempo) as r:
            texto = r.read(200_000).decode('utf-8', errors='replace')
    except urllib.error.HTTPError as e:
        if e.code == 404:
            raise LookupError('Esse %s não foi encontrado. Confira se copiou inteiro.' % ('número do arXiv' if tipo == 'arxiv' else 'DOI'))
        raise LookupError('O doi.org não respondeu direito (erro %d). Tente de novo daqui a pouco.' % e.code)
    except (urllib.error.URLError, TimeoutError, OSError):
        raise LookupError('Sem conexão com a internet (ou o doi.org não respondeu). A busca precisa de internet.')
    if not texto.lstrip().startswith('@'):
        raise LookupError('O doi.org não tem a referência desse artigo em BibTeX.')
    return texto


def _valor(t, i):
    """Lê um valor de campo a partir de t[i]: {…} (com chaves dentro), "…" ou uma palavra. Devolve (valor, fim)."""
    while i < len(t) and t[i] in ' \t\n\r':
        i += 1
    if i < len(t) and t[i] == '{':
        nivel, j = 0, i
        while j < len(t):
            if t[j] == '{':
                nivel += 1
            elif t[j] == '}':
                nivel -= 1
                if nivel == 0:
                    return t[i + 1:j], j + 1
            j += 1
        return t[i + 1:], len(t)
    if i < len(t) and t[i] == '"':
        j = t.find('"', i + 1)
        j = len(t) if j < 0 else j
        return t[i + 1:j], j + 1
    m = re.match(r'[^,}\s]+', t[i:])
    return (m.group(0), i + m.end()) if m else ('', i)


def ler_bibtex(texto):
    """(tipo, {campo: valor}) da primeira entrada."""
    m = re.search(r'@(\w+)\s*\{\s*([^,]*),', texto)
    if not m:
        raise LookupError('A referência veio num formato que o PhysicsTEX não entende.')
    campos, i = {}, m.end()
    while True:
        c = re.compile(r'\s*([A-Za-z][\w-]*)\s*=').match(texto, i)
        if not c:
            break
        v, i = _valor(texto, c.end())
        campos[c.group(1).lower()] = re.sub(r'\s+', ' ', v).strip()
        r = re.compile(r'\s*,').match(texto, i)
        if not r:
            break
        i = r.end()
    return m.group(1).lower(), campos


def _ascii(s):
    s = unicodedata.normalize('NFKD', re.sub(r'\\[a-zA-Z]+\s*|[{}\\"\'`^~]', '', s))
    return re.sub(r'[^a-z0-9]', '', s.encode('ascii', 'ignore').decode().lower())


def chave_para(campos, existentes):
    """sobrenome do 1º autor + ano (einstein1935); repetida, ganha a, b, c…"""
    autor = (campos.get('author') or '').split(' and ')[0]
    sobrenome = autor.split(',')[0] if ',' in autor else (autor.split() or [''])[-1]
    base = (_ascii(sobrenome) or _ascii((campos.get('title') or 'ref').split()[0]) or 'ref') + (campos.get('year') or '')[:4]
    existentes = {e.lower() for e in existentes}
    chave, n = base, 0
    while chave.lower() in existentes:
        chave = base + 'abcdefghijklmnopqrstuvwxyz'[n % 26] + ('' if n < 26 else str(n // 26))
        n += 1
    return chave


def montar(tipo, campos, chave, ident):
    """A entrada limpa e alinhada, pronta para o .bib."""
    campos = {k: v for k, v in campos.items() if k not in DESCARTAR and v}
    campos['pages'] = campos['pages'].replace('–', '--').replace('—', '--') if 'pages' in campos else None
    if ident[0] == 'arxiv':
        campos.update(eprint=ident[1], archiveprefix='arXiv')
        campos.pop('publisher', None)
        campos['doi'] = '10.48550/arXiv.' + ident[1]
        tipo = 'misc' if tipo in ('misc', 'article') and 'journal' not in campos else tipo
    elif 'doi' in campos:
        campos['doi'] = ident[1]                            # como a pessoa colou (o doi.org às vezes devolve em minúsculas)
        if campos.get('url', '').startswith(('http://dx.doi.org/', 'https://doi.org/', 'http://doi.org/')):
            campos.pop('url')                               # o doi já leva ao artigo
    if campos.get('month'):
        campos['month'] = campos['month'].lower()[:3]
    nomes = {'archiveprefix': 'archivePrefix', 'primaryclass': 'primaryClass'}
    chaves = sorted((k for k, v in campos.items() if v), key=lambda k: (ORDEM.index(k) if k in ORDEM else 99, k))
    largura = max((len(nomes.get(k, k)) for k in chaves), default=0)
    linhas = []
    for k in chaves:
        v = campos[k]
        valor = v if k == 'month' and re.fullmatch(r'[a-z]{3}', v) else '{%s}' % v
        linhas.append('  %s = %s' % (nomes.get(k, k).ljust(largura), valor))
    return '@%s{%s,\n%s\n}\n' % (tipo, chave, ',\n'.join(linhas))


def bibs_da_raiz(texto_raiz):
    r"""Os .bib que o documento usa (\addbibresource{a.bib}, \bibliography{a,b}), na ordem."""
    sem = re.sub(r'(?<!\\)%.*', '', texto_raiz or '')
    lista = []
    for m in re.finditer(r'\\addbibresource\s*(?:\[[^\]]*\])?\s*\{([^}]+)\}', sem):
        lista.append(m.group(1).strip())
    for m in re.finditer(r'\\bibliography\s*\{([^}]+)\}', sem):
        lista += [n.strip() if n.strip().endswith('.bib') else n.strip() + '.bib' for n in m.group(1).split(',') if n.strip()]
    return lista


def chaves_do_bib(texto):
    return re.findall(r'@\w+\s*\{\s*([^,\s]+)\s*,', texto)


def doi_no_bib(texto, doi):
    """A chave de uma entrada do .bib que já tem esse DOI (ou None)."""
    alvo = doi.lower()
    for m in re.finditer(r'@\w+\s*\{\s*([^,\s]+)\s*,', texto):
        fim = texto.find('\n@', m.end())
        corpo = texto[m.end():fim if fim > 0 else len(texto)]
        d = re.search(r'\bdoi\s*=\s*[{"]\s*([^}"]+)', corpo, re.I)
        if d and d.group(1).strip().lower() == alvo:
            return m.group(1)
        e = re.search(r'\beprint\s*=\s*[{"]\s*([^}"]+)', corpo, re.I)
        if e and alvo == ('10.48550/arxiv.' + e.group(1).strip()).lower():
            return m.group(1)
    return None
