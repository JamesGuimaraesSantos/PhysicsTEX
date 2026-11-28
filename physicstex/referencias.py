r"""Citar por DOI, arXiv, INSPIRE-HEP ou ISBN (3.9 / 3.10): a pessoa cola o DOI (10.1103/PhysRev.47.777), o número
do arXiv (2401.12345, hep-th/9901001), um link/ID do INSPIRE-HEP (inspirehep.net/literature/451647) ou um ISBN de
livro (978-0-471-11432-1); o PhysicsTEX busca a referência completa, dá uma chave legível (einstein1935) e grava no
.bib do projeto.

A busca é o único acesso à rede, feito só quando a pessoa pede, e manda só o identificador do artigo/livro.
"""
import json
import os
import re
import unicodedata
import urllib.error
import urllib.request
from pathlib import Path

RX_DOI = re.compile(r'(10\.\d{4,9}/[^\s"<>{}]+)', re.I)
RX_ARXIV_NOVO = re.compile(r'(?:arxiv[:/ ]\s*|abs/|pdf/|^)(\d{4}\.\d{4,5})(v\d+)?(?:\.pdf)?$', re.I)
RX_ARXIV_VELHO = re.compile(r'(?:arxiv[:/ ]\s*|abs/|pdf/|^)([a-z-]+(?:\.[A-Z]{2})?/\d{7})(v\d+)?$', re.I)
RX_INSPIRE = re.compile(r'(?:inspirehep\.net/(?:literature|record)/|inspire(?:hep)?\s*[:/]\s*)(\d{4,10})(?:/|$|\?)', re.I)
RX_ISBN = re.compile(r'^(?:isbn(?:-?1[03])?[:\s]*)?([0-9][0-9\-\s]{8,16}[0-9Xx])$', re.I)

# campos que não ajudam numa bibliografia de física (e só incham o .bib)
DESCARTAR = {'copyright', 'keywords', 'issn', 'abstract', 'language', 'file', 'urldate'}
ORDEM = ['author', 'title', 'journal', 'booktitle', 'publisher', 'volume', 'number', 'pages', 'year', 'month',
         'doi', 'eprint', 'archiveprefix', 'primaryclass', 'isbn', 'url', 'note']


def _isbn_valido(digitos):
    """Confere o dígito verificador de ISBN-10 ou ISBN-13."""
    if len(digitos) == 10:
        if not re.fullmatch(r'\d{9}[\dX]', digitos):
            return False
        soma = sum((10 - i) * (10 if c == 'X' else int(c)) for i, c in enumerate(digitos))
        return soma % 11 == 0
    if len(digitos) == 13 and digitos.startswith(('978', '979')) and digitos.isdigit():
        soma = sum((1 if i % 2 == 0 else 3) * int(c) for i, c in enumerate(digitos))
        return soma % 10 == 0
    return False


def identificar(texto):
    """('doi', '10.…'), ('arxiv', '2401.12345'), ('inspire', '451647'), ('isbn', '978…') ou None."""
    t = (texto or '').strip().rstrip('.,;')
    if not t or len(t) > 300:
        return None
    t = re.sub(r'^(https?://)?(dx\.)?(www\.)?', '', t, flags=re.I)
    m = RX_INSPIRE.search(t)
    if m:
        return ('inspire', m.group(1))
    for rx in (RX_ARXIV_NOVO, RX_ARXIV_VELHO):
        m = rx.search(re.sub(r'^arxiv\.org/', '', t, flags=re.I))
        if m:
            return ('arxiv', m.group(1))
    m = RX_DOI.search(t)
    if m:
        doi = m.group(1).rstrip('.,;')
        arx = re.match(r'10\.48550/arxiv\.(.+)$', doi, re.I)
        return ('arxiv', arx.group(1)) if arx else ('doi', doi)
    m = RX_ISBN.match(t)
    if m:
        digitos = re.sub(r'[^0-9X]', '', m.group(1).upper())
        if _isbn_valido(digitos):
            return ('isbn', digitos)
    return None


def _buscar_isbn(isbn, tempo=20):
    url = 'https://openlibrary.org/api/books?bibkeys=ISBN:%s&format=json&jscmd=data' % isbn
    pedido = urllib.request.Request(url, headers={'Accept': 'application/json', 'User-Agent': 'PhysicsTEX'})
    try:
        with urllib.request.urlopen(pedido, timeout=tempo) as r:
            dados = json.loads(r.read(200_000).decode('utf-8', errors='replace'))
    except urllib.error.HTTPError as e:
        raise LookupError('O OpenLibrary não respondeu direito (erro %d). Tente de novo daqui a pouco.' % e.code)
    except (urllib.error.URLError, TimeoutError, OSError):
        raise LookupError('Sem conexão com a internet (ou o OpenLibrary não respondeu). A busca precisa de internet.')
    except ValueError:
        raise LookupError('Não consegui ler a resposta do OpenLibrary para esse ISBN.')
    livro = dados.get('ISBN:' + isbn)
    if not isinstance(livro, dict) or not livro.get('title'):
        raise LookupError('Esse ISBN não foi encontrado no OpenLibrary. Confira os dígitos.')
    autores = ' and '.join(a.get('name', '').strip() for a in (livro.get('authors') or []) if a.get('name'))
    editoras = ', '.join(p.get('name', '').strip() for p in (livro.get('publishers') or []) if p.get('name'))
    m_ano = re.search(r'\b(1[5-9]\d{2}|20\d{2})\b', str(livro.get('publish_date') or ''))
    ano = m_ano.group(1) if m_ano else ''
    titulo = livro['title'].strip()
    if livro.get('subtitle'):
        titulo = '%s: %s' % (titulo, livro['subtitle'].strip())
    campos = [
        ('author', autores), ('title', titulo), ('publisher', editoras),
        ('year', ano), ('isbn', isbn),
    ]
    corpo = ',\n'.join('  %s = {%s}' % (k, v) for k, v in campos if v)
    return '@book{livro,\n%s\n}\n' % corpo


def buscar(ident, tempo=20):
    """O BibTeX devolvido para o artigo/livro (levanta LookupError com uma frase em português)."""
    tipo, valor = ident
    falso = os.environ.get('PHYSICSTEX_REFERENCIA_FALSA')     # testes: sem rede
    if falso:
        return Path(falso).read_text(encoding='utf-8')
    if tipo == 'isbn':
        return _buscar_isbn(valor, tempo=tempo)
    if tipo == 'inspire':
        url = 'https://inspirehep.net/api/literature/%s?format=bibtex' % urllib.request.quote(valor, safe='')
        origem = 'INSPIRE-HEP'
    else:
        doi = '10.48550/arXiv.' + valor if tipo == 'arxiv' else valor
        url = 'https://doi.org/' + urllib.request.quote(doi, safe='/:.()-_;')
        origem = 'doi.org'
    pedido = urllib.request.Request(url, headers={'Accept': 'application/x-bibtex; charset=utf-8', 'User-Agent': 'PhysicsTEX'})
    try:
        with urllib.request.urlopen(pedido, timeout=tempo) as r:
            texto = r.read(200_000).decode('utf-8', errors='replace')
    except urllib.error.HTTPError as e:
        if e.code == 404:
            nomes = {'arxiv': 'número do arXiv', 'inspire': 'registro do INSPIRE-HEP', 'doi': 'DOI'}
            raise LookupError('Esse %s não foi encontrado. Confira se copiou inteiro.' % nomes.get(tipo, tipo))
        raise LookupError('O %s não respondeu direito (erro %d). Tente de novo daqui a pouco.' % (origem, e.code))
    except (urllib.error.URLError, TimeoutError, OSError):
        raise LookupError('Sem conexão com a internet (ou o %s não respondeu). A busca precisa de internet.' % origem)
    if not texto.lstrip().startswith('@'):
        raise LookupError('O %s não tem a referência desse artigo em BibTeX.' % origem)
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
    elif ident[0] == 'doi' and 'doi' in campos:
        campos['doi'] = ident[1]                            # como a pessoa colou (o doi.org às vezes devolve em minúsculas)
        if campos.get('url', '').startswith(('http://dx.doi.org/', 'https://doi.org/', 'http://doi.org/')):
            campos.pop('url')                               # o doi já leva ao artigo
    elif ident[0] == 'isbn':
        campos['isbn'] = ident[1]
    elif ident[0] != 'isbn':
        campos.pop('isbn', None)                            # em artigos comuns, o ISBN da coletânea só incha o .bib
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
    """A chave de uma entrada do .bib que já tem esse DOI/arXiv/ISBN (ou None)."""
    alvo = doi.lower()
    alvo_dig = re.sub(r'[^0-9x]', '', alvo)
    for m in re.finditer(r'@\w+\s*\{\s*([^,\s]+)\s*,', texto):
        fim = texto.find('\n@', m.end())
        corpo = texto[m.end():fim if fim > 0 else len(texto)]
        d = re.search(r'\bdoi\s*=\s*[{"]\s*([^}"]+)', corpo, re.I)
        if d and d.group(1).strip().lower() == alvo:
            return m.group(1)
        e = re.search(r'\beprint\s*=\s*[{"]\s*([^}"]+)', corpo, re.I)
        if e and alvo == ('10.48550/arxiv.' + e.group(1).strip()).lower():
            return m.group(1)
        i = re.search(r'\bisbn\s*=\s*[{"]\s*([^}"]+)', corpo, re.I)
        if i and alvo_dig and len(alvo_dig) in (10, 13) and re.sub(r'[^0-9x]', '', i.group(1).lower()) == alvo_dig:
            return m.group(1)
    return None
