"""Cópia de revisão do PDF.

A revisão é uma cópia fixa do PDF compilado (não muda quando o projeto compila de novo), guardada em
<projeto>/.physicstex/revisao/ junto com o SyncTeX daquela compilação e as anotações em JSON:

    caneta  {pagina, cor, largura, pontos: [[x, y], ...]}
    marca   {pagina, cor, quads: [[x0, y0, x1, y1], ...], texto}      (marca-texto; texto = trecho marcado)
    texto   {pagina, cor, tamanho, x, y, largura, altura, texto}      (x, y = canto de cima à esquerda)
    nota    {pagina, x, y, texto}                                     (post-it; x, y = canto de cima à esquerda)

Coordenadas em pontos do PDF (origem no canto de baixo à esquerda, como no próprio PDF); página começa em 0.
"Salvar" gera "<nome> - revisão.pdf" ao lado do .tex, com anotações de PDF de verdade (o leitor de PDF mostra
e deixa apagar) e, se pedido, uma página final com todas as notas, para quem lê só o texto (pessoas e IAs).
"""
import base64
import json
import re
import shutil
import subprocess
import tempfile
import time
from pathlib import Path

from . import sincronia

TIPOS = ('caneta', 'marca', 'texto', 'nota', 'traducao')


def pasta(projeto):
    return Path(projeto) / '.physicstex' / 'revisao'


def _garantir_pasta(projeto):
    p = pasta(projeto)
    p.mkdir(parents=True, exist_ok=True)
    ign = p.parent / '.gitignore'          # .physicstex/ nunca entra no git do projeto
    if not ign.exists():
        ign.write_text('*\n', encoding='utf-8')
    return p


def _meta(projeto):
    try:
        return json.loads((pasta(projeto) / 'revisao.json').read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return None


def _gravar_meta(projeto, meta):
    alvo = pasta(projeto) / 'revisao.json'
    tmp = alvo.with_suffix('.tmp')
    tmp.write_text(json.dumps(meta, ensure_ascii=False), encoding='utf-8')
    tmp.replace(alvo)


def info(projeto):
    meta = _meta(projeto)
    pdf = pasta(projeto) / 'original.pdf'
    if not meta or not pdf.is_file():
        return {'existe': False}
    return {'existe': True, 'raiz': meta.get('raiz'), 'criada': meta.get('criada'), 'versao': pdf.stat().st_mtime_ns,
            'itens': meta.get('itens', []), 'clicavel': bool(meta.get('clicavel')), 'salvo': meta.get('salvo'),
            'sincronizado': (pasta(projeto) / 'original.synctex.gz').is_file()}


def criar(projeto, raiz_rel, pdf, synctex=None):
    """Copia o PDF compilado (e o SyncTeX dele) para a revisão, começando sem anotações."""
    if not Path(pdf).is_file():
        raise LookupError('Ainda não há PDF para revisar: compile o documento primeiro (Ctrl+S).')
    p = _garantir_pasta(projeto)
    shutil.copyfile(pdf, p / 'original.pdf')
    sync = p / 'original.synctex.gz'
    if synctex and Path(synctex).is_file():
        shutil.copyfile(synctex, sync)
    else:
        sync.unlink(missing_ok=True)
    _gravar_meta(projeto, {'raiz': raiz_rel, 'criada': time.time(), 'itens': [], 'clicavel': False})
    return info(projeto)


def _num(v, padrao=0.0):
    try:
        f = float(v)
        return f if f == f and abs(f) < 1e6 else padrao
    except (TypeError, ValueError):
        return padrao


def _cor(c, padrao):
    return c.lower() if isinstance(c, str) and re.fullmatch(r'#[0-9a-fA-F]{6}', c) else padrao


def limpar_itens(itens):
    """Só aceita os campos conhecidos de cada tipo (o JSON vem da página)."""
    saida = []
    for it in itens or []:
        if not isinstance(it, dict) or it.get('tipo') not in TIPOS:
            continue
        base = {'id': str(it.get('id') or '')[:40], 'tipo': it['tipo'], 'pagina': max(0, int(_num(it.get('pagina'))))}
        # "Corrigir com…" (projeto): o pedido escrito para a marca e se o agente já a corrigiu;
        # "Perguntar ao…" (leitura): a pergunta, a resposta, quem respondeu e o número dela (M3)
        if it.get('estado') in ('feito', 'pendente', 'respondida'):
            base['estado'] = it['estado']
        for campo, limite in (('instrucao', 2000), ('motivo', 600), ('resposta', 20000), ('pergunta', 2000)):
            if str(it.get(campo) or '').strip():
                base[campo] = str(it[campo])[:limite]
        if it.get('origem') in ('pergunta',):
            base['origem'] = it['origem']
        if it.get('dic_id'):
            base['dic_id'] = str(it['dic_id'])[:40]
        if it.get('agente') in ('claude', 'agy', 'codex'):
            base['agente'] = it['agente']
        if it.get('pedido_tipo') in ('editar', 'duvida'):          # 3.15: pedido de alteração ou dúvida (escolhido à mão)
            base['pedido_tipo'] = it['pedido_tipo']
        if re.fullmatch(r'M\d{1,4}', str(it.get('rotulo') or '')):
            base['rotulo'] = it['rotulo']
        t = it['tipo']
        if t == 'caneta':
            pts = [[round(_num(p[0]), 2), round(_num(p[1]), 2)] for p in (it.get('pontos') or [])[:5000]
                   if isinstance(p, (list, tuple)) and len(p) == 2]
            if len(pts) < 2:
                continue
            base.update(cor=_cor(it.get('cor'), '#e5484d'), largura=max(0.3, min(12, _num(it.get('largura'), 1.6))), pontos=pts)
        elif t == 'marca':
            quads = [[round(_num(q[i]), 2) for i in range(4)] for q in (it.get('quads') or [])[:500]
                     if isinstance(q, (list, tuple)) and len(q) == 4]
            if not quads:
                continue
            base.update(cor=_cor(it.get('cor'), '#ffd43b'), quads=quads, texto=str(it.get('texto') or '')[:4000])
        elif t == 'traducao':
            quads = [[round(_num(q[i]), 2) for i in range(4)] for q in (it.get('quads') or [])[:500]
                     if isinstance(q, (list, tuple)) and len(q) == 4]
            if not quads:
                continue
            base.update(quads=quads, texto=str(it.get('texto') or '')[:4000], traducao=str(it.get('traducao') or '')[:4000])
            if it.get('oculta') is True:
                base['oculta'] = True
        else:
            base.update(x=round(_num(it.get('x')), 2), y=round(_num(it.get('y')), 2), texto=str(it.get('texto') or '')[:8000])
            if t == 'texto':
                base.update(cor=_cor(it.get('cor'), '#e5484d'), tamanho=max(5, min(48, _num(it.get('tamanho'), 11))),
                            largura=max(4, _num(it.get('largura'), 60)), altura=max(4, _num(it.get('altura'), 14)))
                if it.get('caixa') is True:
                    base['caixa'] = True
            if not base['texto'].strip():
                continue
        saida.append(base)
    return saida


def salvar_itens(projeto, itens, clicavel=None):
    meta = _meta(projeto)
    if not meta:
        raise LookupError('Não há revisão aberta neste projeto.')
    meta['itens'] = limpar_itens(itens)
    if clicavel is not None:
        meta['clicavel'] = bool(clicavel)
    _gravar_meta(projeto, meta)
    return True


def excluir(projeto):
    p = pasta(projeto)
    for nome in ('original.pdf', 'original.synctex.gz', 'revisao.json'):
        (p / nome).unlink(missing_ok=True)
    return True


def caminho_pdf(projeto):
    p = pasta(projeto) / 'original.pdf'
    return p if p.is_file() else None


def sincronizar(projeto, raiz, pagina, x, y):
    """Clique na revisão → linha do código, usando o SyncTeX guardado junto com a cópia."""
    p = pasta(projeto)
    if not (p / 'original.synctex.gz').is_file():
        raise LookupError('Esta revisão foi criada sem SyncTeX: compile e crie uma nova revisão para ligar o PDF ao código.')
    return sincronia.editar_em(p / 'original.pdf', p, raiz, pagina, x, y)


def ver(projeto, arquivo, linha, coluna=0):
    p = pasta(projeto)
    if not (p / 'original.synctex.gz').is_file():
        raise LookupError('Esta revisão foi criada sem SyncTeX.')
    return sincronia.ver_em(p / 'original.pdf', p, arquivo, linha, coluna)


# --------------------------------------------------------------------------- PDF anotado
def _rgb(cor):
    return [round(int(cor[i:i + 2], 16) / 255, 3) for i in (1, 3, 5)]


def _n(v):
    return ('%.2f' % v).rstrip('0').rstrip('.')


def _fluxo(dicionario, dados):
    return {'stream': {'dict': dicionario, 'data': base64.b64encode(dados).decode()}}


def _texto_pdf(t):
    """Texto para Helvetica (WinAnsi): acentos do português passam; o resto vira '?'. Já escapado para ( )."""
    b = t.encode('cp1252', errors='replace')
    return b.replace(b'\\', b'\\\\').replace(b'(', b'\\(').replace(b')', b'\\)')


def _largura_char_pdf(ch, tam):
    if ch in " ilI1.,:;'!|tfrj":
        return tam * 0.29
    if ch in 'mwMW@%':
        return tam * 0.84
    if ch.isupper():
        return tam * 0.67
    return tam * 0.54


def _quebrar_texto_pdf(texto, largura, tam):
    """Quebra linhas de texto para caber dentro de `largura` (pontos PDF) na fonte Helvetica."""
    disp = max(tam * 1.5, largura - 4)
    saida = []
    for paragrafo in str(texto or '').split('\n'):
        if not paragrafo:
            saida.append('')
            continue
        linha, w_linha = '', 0.0
        for tok in re.findall(r'\S+|\s+', paragrafo):
            w_tok = sum(_largura_char_pdf(c, tam) for c in tok)
            if linha and w_linha + w_tok > disp and not tok.isspace():
                saida.append(linha.rstrip())
                linha, w_linha = '', 0.0
            if tok.isspace() and not linha:
                continue
            if not linha and w_tok > disp:
                pedaco, w_p = '', 0.0
                for ch in tok:
                    wc = _largura_char_pdf(ch, tam)
                    if pedaco and w_p + wc > disp:
                        saida.append(pedaco)
                        pedaco, w_p = ch, wc
                    else:
                        pedaco += ch
                        w_p += wc
                linha, w_linha = pedaco, w_p
            else:
                linha += tok
                w_linha += w_tok
        saida.append(linha.rstrip())
    return saida or ['']


def _data_pdf():
    return 'D:' + time.strftime('%Y%m%d%H%M%S')


NOMES_AGENTES = {'claude': 'Claude', 'agy': 'Antigravity', 'codex': 'Codex'}


def _com_resposta(texto, it):
    """O texto da anotação com o comentário/pergunta e a resposta do agente, para o leitor de PDF mostrar."""
    if not it.get('resposta') and not it.get('instrucao'):
        return texto
    partes = [texto] if texto else []
    if it.get('instrucao'):
        partes.append(('Pergunta: ' if it.get('resposta') else 'Comentário: ') + it['instrucao'])
    if it.get('resposta'):
        partes.append('Resposta (%s): %s' % (NOMES_AGENTES.get(it.get('agente'), 'IA'), it['resposta']))
    return '\n\n'.join(partes)


def _anotacoes(itens, pagina_ref, proximo, autor):
    """Objetos novos (dicionário obj:N 0 R → valor) e as referências que entram em /Annots de cada página."""
    objs, por_pagina = {}, {}

    def novo(valor):
        nonlocal proximo
        ref = '%d 0 R' % proximo
        proximo += 1
        objs['obj:' + ref] = valor
        return ref

    comum = lambda it, pg: {'/Type': '/Annot', '/F': 4, '/P': pg, '/M': 'u:' + _data_pdf(), '/NM': 'u:ptex-' + (it.get('id') or str(proximo)),
                            '/T': 'u:' + (autor or 'Revisão')}
    for it in itens:
        pg = pagina_ref.get(it['pagina'])
        if not pg:
            continue
        refs = por_pagina.setdefault(it['pagina'], [])
        t = it['tipo']
        if t == 'caneta':
            w = it['largura']
            xs, ys = [p[0] for p in it['pontos']], [p[1] for p in it['pontos']]
            rect = [min(xs) - w, min(ys) - w, max(xs) + w, max(ys) + w]
            r, g, b = _rgb(it['cor'])
            caminho = ' '.join('%s %s %s' % (_n(x), _n(y), 'm' if i == 0 else 'l') for i, (x, y) in enumerate(it['pontos']))
            ap = novo(_fluxo({'/Type': '/XObject', '/Subtype': '/Form', '/BBox': rect},
                             ('%s %s %s RG %s w 1 J 1 j %s S' % (_n(r), _n(g), _n(b), _n(w), caminho)).encode()))
            refs.append(novo(dict(comum(it, pg), **{'/Subtype': '/Ink', '/Rect': rect, '/InkList': [[c for p in it['pontos'] for c in p]],
                                                   '/C': [r, g, b], '/BS': {'/W': w}, '/AP': {'/N': ap}, '/Contents': 'u:' + _com_resposta('Traço à mão', it)})))
        elif t == 'marca':
            qs = it['quads']
            rect = [min(q[0] for q in qs), min(q[1] for q in qs), max(q[2] for q in qs), max(q[3] for q in qs)]
            r, g, b = _rgb(it['cor'])
            quadpoints = [c for x0, y0, x1, y1 in qs for c in (x0, y1, x1, y1, x0, y0, x1, y0)]
            corpo = '/G0 gs %s %s %s rg ' % (_n(r), _n(g), _n(b)) + ' '.join('%s %s %s %s re f' % (_n(x0), _n(y0), _n(x1 - x0), _n(y1 - y0)) for x0, y0, x1, y1 in qs)
            ap = novo(_fluxo({'/Type': '/XObject', '/Subtype': '/Form', '/BBox': rect,
                              '/Resources': {'/ExtGState': {'/G0': {'/Type': '/ExtGState', '/ca': 0.42, '/BM': '/Multiply'}}}}, corpo.encode()))
            refs.append(novo(dict(comum(it, pg), **{'/Subtype': '/Highlight', '/Rect': rect, '/QuadPoints': quadpoints, '/C': [r, g, b],
                                                   '/CA': 1, '/AP': {'/N': ap}, '/Contents': 'u:' + _com_resposta(it.get('texto') or 'Trecho marcado', it)})))
        elif t == 'traducao':
            qs = it['quads']
            rect = [min(q[0] for q in qs), min(q[1] for q in qs), max(q[2] for q in qs), max(q[3] for q in qs)]
            quadpoints = [c for x0, y0, x1, y1 in qs for c in (x0, y1, x1, y1, x0, y0, x1, y0)]
            r, g, b = _rgb('#4c5bd4')
            corpo = '%s %s %s RG 1.1 w [3 2] 0 d ' % (_n(r), _n(g), _n(b)) + ' '.join(
                '%s %s m %s %s l S' % (_n(x0), _n(y0 + 0.6), _n(x1), _n(y0 + 0.6)) for x0, y0, x1, y1 in qs)
            ap = novo(_fluxo({'/Type': '/XObject', '/Subtype': '/Form', '/BBox': rect}, corpo.encode()))
            conteudo = ('Tradução: %s\n\nOriginal: %s' % (it.get('traducao') or '', it.get('texto') or '')).strip()
            refs.append(novo(dict(comum(it, pg), **{'/Subtype': '/Underline', '/Rect': rect, '/QuadPoints': quadpoints,
                                                   '/C': [r, g, b], '/AP': {'/N': ap}, '/Contents': 'u:' + conteudo})))
        elif t == 'texto':
            tam, x, y = it['tamanho'], it['x'], it['y']
            linhas = _quebrar_texto_pdf(it['texto'], it['largura'], tam) if it.get('caixa') else it['texto'].split('\n')
            alt = max(it['altura'], len(linhas) * tam * 1.25 + 2)
            rect = [x, y - alt, x + it['largura'], y]
            r, g, b = _rgb(it['cor'])
            corpo = b'BT /F1 %s Tf %s %s %s rg %s TL %s %s Td ' % (_n(tam).encode(), _n(r).encode(), _n(g).encode(), _n(b).encode(),
                                                                _n(tam * 1.25).encode(), _n(x + 2).encode(), _n(y - tam * 0.95).encode())
            corpo += b' T* '.join(b'(' + _texto_pdf(l) + b') Tj' for l in linhas) + b' ET'
            fonte = {'/Type': '/Font', '/Subtype': '/Type1', '/BaseFont': '/Helvetica', '/Encoding': '/WinAnsiEncoding'}
            ap = novo(_fluxo({'/Type': '/XObject', '/Subtype': '/Form', '/BBox': rect, '/Resources': {'/Font': {'/F1': fonte}}}, corpo))
            refs.append(novo(dict(comum(it, pg), **{'/Subtype': '/FreeText', '/Rect': rect, '/Contents': 'u:' + _com_resposta(it['texto'], it),
                                                   '/DA': 'u:%s %s %s rg /Helv %s Tf' % (_n(r), _n(g), _n(b), _n(tam)),
                                                   '/AP': {'/N': ap}, '/BS': {'/W': 0}})))
        elif t == 'nota':
            x, y, s = it['x'], it['y'], 20
            rect = [x, y - s, x + s, y]
            desenho = ('0.62 0.46 0.05 RG 0.8 w 1 0.85 0.3 rg %(x)s %(y0)s 20 20 re B '
                       '0.93 0.72 0.16 rg %(xd)s %(y0)s m %(xr)s %(yd)s l %(xr)s %(y0)s l f '
                       '0.55 0.4 0.05 RG 1 w %(xa)s %(l1)s m %(xb)s %(l1)s l %(xa)s %(l2)s m %(xb)s %(l2)s l %(xa)s %(l3)s m %(xc)s %(l3)s l S') % {
                'x': _n(x), 'y0': _n(y - s), 'xd': _n(x + 13), 'xr': _n(x + s), 'yd': _n(y - s + 7),
                'xa': _n(x + 4), 'xb': _n(x + 16), 'xc': _n(x + 11), 'l1': _n(y - 6), 'l2': _n(y - 10), 'l3': _n(y - 14)}
            ap = novo(_fluxo({'/Type': '/XObject', '/Subtype': '/Form', '/BBox': rect}, desenho.encode()))
            nota = '%d 0 R' % proximo
            popup = '%d 0 R' % (proximo + 1)
            novo(dict(comum(it, pg), **{'/Subtype': '/Text', '/Rect': rect, '/Contents': 'u:' + _com_resposta(it['texto'], it), '/Name': '/Comment',
                                        '/C': [1, 0.85, 0.3], '/Open': False, '/AP': {'/N': ap}, '/Popup': popup}))
            novo({'/Type': '/Annot', '/Subtype': '/Popup', '/Parent': nota, '/Open': False, '/F': 4, '/P': pg,
                  '/Rect': [x + s + 4, y - 130, x + s + 224, y]})
            refs += [nota, popup]
    return objs, por_pagina


def _json_qpdf(*args):
    from . import plataforma
    r = subprocess.run(['qpdf', '--json=2'] + list(args), capture_output=True, text=True, timeout=120, **plataforma.run_kwargs())
    if r.returncode not in (0, 3):           # 3 = avisos
        raise RuntimeError('qpdf: ' + (r.stderr.strip() or 'falhou'))
    return json.loads(r.stdout)


# Letras gregas e símbolos de matemática digitados no texto (ψ, ℏ, ∂, →, ≤…) viram fórmulas: as fontes de matemática
# vêm com qualquer TeX, e o grego em texto precisaria do texlive-langgreek (sem ele, a página final inteira falhava).
# (φ U+03C6 é a forma curvada, \varphi; ϕ U+03D5 é \phi. O mesmo com ε/\varepsilon e ϵ/\epsilon.)
_GREGO = 'alpha beta gamma delta varepsilon zeta eta theta iota kappa lambda mu nu xi o pi rho varsigma sigma tau upsilon varphi chi psi omega'.split()
UNICODE_MAT = {chr(0x3B1 + i): '\\' + n for i, n in enumerate(_GREGO) if n != 'o'}
UNICODE_MAT.update({'ο': 'o', 'ϑ': r'\vartheta', 'ϕ': r'\phi', 'ϵ': r'\epsilon', 'ϖ': r'\varpi', 'ϱ': r'\varrho'})
UNICODE_MAT.update({'Γ': r'\Gamma', 'Δ': r'\Delta', 'Θ': r'\Theta', 'Λ': r'\Lambda', 'Ξ': r'\Xi', 'Π': r'\Pi', 'Σ': r'\Sigma',
                    'Υ': r'\Upsilon', 'Φ': r'\Phi', 'Ψ': r'\Psi', 'Ω': r'\Omega', 'Α': 'A', 'Β': 'B', 'Ε': 'E', 'Ζ': 'Z',
                    'Η': 'H', 'Ι': 'I', 'Κ': 'K', 'Μ': 'M', 'Ν': 'N', 'Ο': 'O', 'Ρ': 'P', 'Τ': 'T', 'Χ': 'X'})
UNICODE_MAT.update({'ℏ': r'\hbar', '∂': r'\partial', '∇': r'\nabla', '→': r'\to', '←': r'\leftarrow', '↔': r'\leftrightarrow',
                    '⇒': r'\Rightarrow', '⇔': r'\Leftrightarrow', '≤': r'\le', '≥': r'\ge', '≠': r'\neq', '≈': r'\approx',
                    '≡': r'\equiv', '∝': r'\propto', '∼': r'\sim', '∞': r'\infty', '±': r'\pm', '∓': r'\mp', '×': r'\times',
                    '÷': r'\div', '·': r'\cdot', '√': r'\surd', '∫': r'\int', '∮': r'\oint', '∑': r'\sum', '∏': r'\prod',
                    '⟨': r'\langle', '⟩': r'\rangle', '∈': r'\in', '∉': r'\notin', '⊂': r'\subset', '⊆': r'\subseteq',
                    '∪': r'\cup', '∩': r'\cap', '∀': r'\forall', '∃': r'\exists', '∅': r'\emptyset', '†': r'\dagger',
                    '⊗': r'\otimes', '⊕': r'\oplus', '∘': r'\circ', '′': "'", '″': "''", '⊥': r'\perp', '∥': r'\parallel',
                    '¬': r'\neg', '∧': r'\wedge', '∨': r'\vee', '∠': r'\angle', '½': r'\tfrac12', '²': '^2', '³': '^3', '¹': '^1',
                    'ℓ': r'\ell', 'ℝ': r'\mathbb{R}', 'ℂ': r'\mathbb{C}', 'ℕ': r'\mathbb{N}', 'ℤ': r'\mathbb{Z}', '∆': r'\Delta'})
# o que o utf8 + T1 do LaTeX já sabe escrever em texto: latim (com acentos), aspas, travessões, reticências…
_TEXTO_OK = set(chr(c) for c in range(0x20, 0x17F)) | set('–—‘’‚“”„†‡•…‰‹›€™\n\t\x01')    # \x01: o marcador das fórmulas das respostas


def _latex_esc(t):
    t = t.replace('\\', '\x00')
    for a, b in (('{', r'\{'), ('}', r'\}'), ('$', r'\$'), ('&', r'\&'), ('#', r'\#'), ('%', r'\%'), ('_', r'\_'),
                 ('^', r'\^{}'), ('~', r'\~{}')):
        t = t.replace(a, b)
    t = t.replace('\x00', r'\textbackslash{}')
    saida = []
    for ch in t:
        if ch in UNICODE_MAT:
            saida.append(r'\ensuremath{%s}' % UNICODE_MAT[ch])
        elif ch in _TEXTO_OK:
            saida.append(ch)
        else:
            saida.append('?')                 # um caractere que o LaTeX não sabe escrever não derruba a página
    return ''.join(saida)


# Respostas dos agentes (modo leitura) na página final: as fórmulas $…$ entram como fórmulas de verdade e o markdown
# simples (**negrito**, `código`, listas, títulos) vira LaTeX. Se alguma fórmula não compilar, tudo sai como texto.
_FORMULA = re.compile(r'(\$\$.+?\$\$|\\\[.+?\\\]|\\\(.+?\\\)|(?<![\\$])\$(?![\s$])[^$\n]+?(?<![\s\\])\$)', re.S)
_PERIGOSOS = re.compile(r'\\(input|include|write|openin|openout|read|immediate|catcode|[egx]?def|let|csname|directlua|special|'
                        r'usepackage|documentclass|newcommand|renewcommand|providecommand|expandafter|endinput|end\s*\{document)', re.I)


def _resposta_latex(texto, matematica=True):
    formulas = []

    def guardar(m):
        f = m.group(0)
        if not matematica or _PERIGOSOS.search(f):
            return f                              # fica como texto (escapado com o resto)
        if f.startswith('$$'):
            f = '\\[' + f[2:-2].strip() + '\\]'
        formulas.append(f)
        return '\x01%d\x01' % (len(formulas) - 1)

    t = _FORMULA.sub(guardar, str(texto or '').replace('\x01', ''))
    linhas = []
    for l in t.split('\n'):
        h = re.match(r'^\s*#{1,6}\s+(.*)$', l)
        li = re.match(r'^\s*(?:[-*•]|\d+[.)])\s+(.*)$', l)
        l = h.group(1) if h else li.group(1) if li else l
        l = _latex_esc(l)
        l = re.sub(r'\*\*(.+?)\*\*', r'\\textbf{\1}', l)
        l = re.sub(r'`([^`]+)`', r'\\texttt{\1}', l)
        l = re.sub(r'(?<![\w*])\*(?![\s*])([^*]+?)(?<![\s*])\*(?![\w*])', r'\\emph{\1}', l)
        if h:
            l = r'\textbf{' + l + '}'
        elif li:
            l = r'\textbullet\ ' + l
        linhas.append(l)
    # junta as linhas: linha em branco = parágrafo; \newline só entre linhas de texto (nunca encostado numa fórmula em destaque)
    saida, anterior = '', None
    for l in linhas:
        destaque = bool(re.fullmatch(r'\s*\x01(\d+)\x01\s*', l)) and formulas[int(re.search(r'\d+', l).group())].startswith('\\[')
        if not l.strip():
            if anterior is not None:
                saida += '\n\\par '
            anterior = None
            continue
        if anterior is None or anterior == 'destaque' or destaque or saida.endswith('\\par '):
            saida += '\n' + l
        else:
            saida += r'\newline ' + l
        anterior = 'destaque' if destaque else 'texto'
    return re.sub(r'\x01(\d+)\x01', lambda m: formulas[int(m.group(1))], saida.strip()), bool(formulas)


def _pagina_resumo(itens, largura, altura, nome_pdf, tmp, leitura=False):
    """Páginas 'Anotações da revisão' (lista por página), do mesmo tamanho do documento. Devolve o PDF ou None.
    Na leitura, 'Anotações e respostas': cada marca com a pergunta e a resposta do agente de IA."""
    textuais = [i for i in itens if i['tipo'] != 'caneta']
    if not textuais and not itens:
        return None
    margem = max(28, min(largura, altura) * 0.08)

    def corpo_de(matematica):
        linhas, com_formulas = [], False
        for pag in sorted({i['pagina'] for i in itens}):
            linhas.append(r'\subsection*{Página %d}' % (pag + 1))
            linhas.append(r'\begin{itemize}')
            doPag = sorted((i for i in itens if i['pagina'] == pag), key=lambda i: -(i.get('y') or max((q[3] for q in i.get('quads', [[0, 0, 0, 0]])), default=0)))
            for i in doPag:
                linhas.append(_item_resumo(i))
                if i.get('resposta'):
                    if i.get('instrucao'):
                        linhas.append(r'\newline \textbf{Pergunta:} ' + _latex_esc(i['instrucao']).replace('\n', r'\newline '))
                    quem = NOMES_AGENTES.get(i.get('agente'), 'IA')
                    resp, tem = _resposta_latex(i['resposta'], matematica)
                    com_formulas = com_formulas or tem
                    linhas.append(r'\newline \textbf{Resposta (%s):}\par ' % quem + resp + r'\par\smallskip')
            linhas.append(r'\end{itemize}')
        return '\n'.join(linhas), com_formulas

    tentativas = []
    for matematica in ((True, False) if leitura and any(i.get('resposta') for i in itens) else (False,)):
        corpo, com_formulas = corpo_de(matematica)
        if matematica and not com_formulas:
            continue
        for grego in (True, False):          # letras gregas precisam do LGR; sem ele, tenta de novo sem
            tentativas.append((corpo, grego, matematica))
    for k, (corpo, grego, matematica) in enumerate(tentativas):
        ultima = k == len(tentativas) - 1
        tex = _tex_resumo(corpo, grego, matematica, largura, altura, margem, nome_pdf, leitura)
        arq = Path(tmp) / 'resumo.tex'
        arq.write_text(tex, encoding='utf-8')
        pdf = Path(tmp) / 'resumo.pdf'
        pdf.unlink(missing_ok=True)
        try:
            from . import plataforma
            subprocess.run(['pdflatex', '-no-shell-escape', '-interaction=nonstopmode', '-halt-on-error', 'resumo.tex'],
                           cwd=tmp, capture_output=True, timeout=120, **plataforma.run_kwargs())
        except (OSError, subprocess.TimeoutExpired):
            return None
        log = (Path(tmp) / 'resumo.log').read_text(encoding='utf-8', errors='replace') if (Path(tmp) / 'resumo.log').is_file() else ''
        if pdf.is_file() and (ultima or '! ' not in log):
            break
    return pdf if pdf.is_file() else None


def _item_resumo(i):
    t = i['tipo']
    rot = (i['rotulo'] + ' · ') if i.get('rotulo') and i.get('resposta') else ''
    if t == 'nota':
        if i.get('origem') == 'pergunta' and i.get('pergunta'):
            return r'\item \textbf{%sPergunta rápida:} %s\newline \textbf{Resposta:} %s' % (
                rot, _latex_esc(i['pergunta']).replace('\n', r'\newline '), _latex_esc(i['texto']).replace('\n', r'\newline '))
        return r'\item \textbf{%sNota:} ' % rot + _latex_esc(i['texto']).replace('\n', r'\newline ')
    if t == 'traducao':
        orig = _latex_esc(i.get('texto') or '').replace('\n', ' ')
        trad = _latex_esc(i.get('traducao') or '').replace('\n', ' ')
        return r"\item \textbf{Tradução:} ``%s'' $\rightarrow$ %s" % (orig, trad)
    if t == 'texto':
        return r'\item \textbf{%sTexto escrito no PDF:} ' % rot + _latex_esc(i['texto']).replace('\n', r'\newline ')
    if t == 'marca':
        trecho = i.get('texto') or ''
        return r'\item \textbf{%sTrecho marcado:} ' % rot + ('``' + _latex_esc(trecho).replace('\n', ' ') + "''" if trecho.strip() else '(área sem texto)')
    return r'\item \textbf{%sTraço à mão} (veja o desenho na página)' % rot


def _tex_resumo(corpo, grego, matematica, largura, altura, margem, nome_pdf, leitura):
    if leitura:
        intro = ('Tudo o que foi marcado em \\emph{%s}, página por página, com as dúvidas e as respostas do agente de IA%s. '
                 'No PDF, cada marca também guarda a pergunta e a resposta.') % (_latex_esc(nome_pdf), '' if matematica else ' (as fórmulas aparecem como código \\LaTeX)')
    else:
        intro = ('Lista de tudo o que foi marcado em \\emph{%s}, página por página. As notas também estão no PDF como '
                 'post-its (clique para ler); esta página repete o conteúdo delas para quem lê só o texto.') % _latex_esc(nome_pdf)
    pacotes = '\\usepackage{amsmath,amssymb}\n' + ('\\IfFileExists{physics.sty}{\\usepackage{physics}}{}\n' if matematica else '')
    return r'''\documentclass{article}
\input{glyphtounicode}\pdfgentounicode=1
\usepackage[%(enc)s]{fontenc}
\usepackage[utf8]{inputenc}
%(grego)s
\usepackage{lmodern}
\usepackage[scaled=0.92]{helvet}
\renewcommand{\familydefault}{\sfdefault}
%(pacotes)s\usepackage[paperwidth=%(w).2fpt,paperheight=%(h).2fpt,margin=%(m).2fpt]{geometry}
\setlength{\parindent}{0pt}
\pagestyle{empty}
\begin{document}
{\Large\bfseries %(titulo)s\par}
\medskip
{\small %(intro)s\par}
%(corpo)s
\end{document}
''' % {'titulo': 'Anotações e respostas' if leitura else 'Anotações da revisão', 'intro': intro, 'pacotes': pacotes,
       'enc': 'LGR,T1' if grego else 'T1', 'grego': r'\usepackage{textalpha}' if grego else '', 'w': largura, 'h': altura, 'm': margem,
       'corpo': corpo}


def exportar(projeto, destino, autor='', resumo=True, leitura=False):
    """Gera o PDF anotado em `destino`. Devolve {'caminho', 'paginas_resumo'}."""
    if not shutil.which('qpdf'):
        raise LookupError('Para salvar a revisão falta o programa qpdf (Configurações → Dependências).')
    meta = _meta(projeto)
    original = caminho_pdf(projeto)
    if not meta or not original:
        raise LookupError('Não há revisão aberta neste projeto.')
    itens = limpar_itens(meta.get('itens'))
    with tempfile.TemporaryDirectory(prefix='ptex-rev-') as tmp:
        base = Path(tmp) / 'base.pdf'
        info0 = _json_qpdf('--json-key=pages', '--json-key=qpdf', '--json-object=trailer', str(original))
        pags = info0['pages']
        n_resumo = 0
        res = None
        if resumo and itens:
            mb = _json_qpdf('--json-key=qpdf', '--json-object=' + pags[0]['object'], str(original))['qpdf'][1]['obj:' + pags[0]['object']]['value']
            caixa = mb.get('/MediaBox') or [0, 0, 595.28, 841.89]
            if isinstance(caixa, list) and len(caixa) == 4:
                nome = Path(destino).name.replace(' — anotado', '') if leitura else Path(destino).name
                res = _pagina_resumo(itens, float(caixa[2]) - float(caixa[0]), float(caixa[3]) - float(caixa[1]), nome, tmp, leitura)
        if res:
            from . import plataforma
            r = subprocess.run(['qpdf', str(original), '--pages', '.', str(res), '--', str(base)], capture_output=True, text=True, timeout=120, **plataforma.run_kwargs())
            if r.returncode not in (0, 3):
                raise RuntimeError('qpdf: ' + r.stderr.strip())
            n_resumo = len(_json_qpdf('--json-key=pages', str(base))['pages']) - len(pags)
        else:
            shutil.copyfile(original, base)
        if not itens:
            shutil.copyfile(base, destino)
            return {'caminho': str(destino), 'paginas_resumo': n_resumo}
        dados = _json_qpdf('--json-key=pages', '--json-key=qpdf', '--json-object=trailer', str(base))
        maxid = dados['qpdf'][0]['maxobjectid']
        paginas = [p['object'] for p in dados['pages']]
        usadas = sorted({i['pagina'] for i in itens if i['pagina'] < len(paginas)})
        args = ['--json-key=qpdf'] + ['--json-object=' + paginas[i] for i in usadas]
        objetos = _json_qpdf(*args, str(base))['qpdf'][1]
        objs, por_pagina = _anotacoes(itens, {i: paginas[i] for i in usadas}, maxid + 1, autor)
        for i, refs in por_pagina.items():
            chave = 'obj:' + paginas[i]
            pagina = dict(objetos[chave]['value'])
            atuais = pagina.get('/Annots')
            if isinstance(atuais, str):                       # /Annots indireto: muda o próprio vetor
                vet = _json_qpdf('--json-key=qpdf', '--json-object=' + atuais, str(base))['qpdf'][1]['obj:' + atuais]['value']
                objs['obj:' + atuais] = {'value': list(vet) + refs}
            else:
                pagina['/Annots'] = list(atuais or []) + refs
                objs[chave] = {'value': pagina}
        upd = {'qpdf': [{'jsonversion': 2, 'pushedinheritedpageresources': False, 'calledgetallpages': False, 'maxobjectid': maxid},
                        {k: (v if 'stream' in v or 'value' in v else {'value': v}) for k, v in objs.items()}]}
        arq = Path(tmp) / 'anotacoes.json'
        arq.write_text(json.dumps(upd, ensure_ascii=False), encoding='utf-8')
        saida = Path(tmp) / 'saida.pdf'
        from . import plataforma
        r = subprocess.run(['qpdf', str(base), '--update-from-json=' + str(arq), str(saida)], capture_output=True, text=True, timeout=120, **plataforma.run_kwargs())
        if r.returncode not in (0, 3) or not saida.is_file():
            raise RuntimeError('qpdf: ' + (r.stderr.strip() or 'falhou ao gravar as anotações'))
        shutil.copyfile(saida, destino)
    meta['salvo'] = time.time()
    _gravar_meta(projeto, meta)
    return {'caminho': str(destino), 'paginas_resumo': n_resumo}
