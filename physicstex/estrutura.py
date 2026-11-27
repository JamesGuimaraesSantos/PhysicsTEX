"""Estrutura do documento: partes, capítulos, seções, quadros (beamer), figuras, tabelas e equações com rótulo, na
ordem em que saem no PDF, seguindo \\input/\\include/\\subfile/\\import a partir do .tex principal.

Também: referências quebradas, rótulos repetidos, figuras e tabelas não citadas e rótulos sem uso; números e páginas
da última compilação (lidos do .aux, inclusive os \\@writefile{toc} das seções sem rótulo); e o "bloco" de cada seção
(da linha do título até antes do próximo título de mesmo nível ou acima, no mesmo arquivo) para arrastar e
reorganizar o texto.
"""
import os
import re
from pathlib import Path

NIVEIS = {'part': 0, 'chapter': 1, 'section': 2, 'subsection': 3, 'subsubsection': 4, 'paragraph': 5, 'subparagraph': 6}
RX_EVENTO = re.compile(
    r'\\(?P<secao>part|chapter|section|subsection|subsubsection|paragraph|subparagraph)(?P<estrela>\*?)\s*(?:\[[^\]]*\])?\s*\{'
    r'|\\(?P<inc>input|include|subfile)\s*\{(?P<arq>[^}]+)\}'
    r'|\\(?P<imp>import|subimport|inputfrom|subinputfrom|includefrom|subincludefrom)\*?\s*\{(?P<dir>[^}]*)\}\s*\{(?P<arq2>[^}]+)\}'
    r'|\\begin\s*\{(?P<ini>[A-Za-z*]+)\}'
    r'|\\end\s*\{(?P<fim>[A-Za-z*]+)\}'
    r'|\\label\s*\{(?P<rotulo>[^}]+)\}'
    r'|\\(?P<cap>caption)\s*(?:\[[^\]]*\])?\s*\{'
    r'|\\(?P<ft>frametitle)\s*(?:<[^>]*>)?\s*\{'
    r'|\\(?P<fimdoc>appendix|backmatter|bibliography|printbibliography)\b')
RX_REF = re.compile(r'\\(?:ref|eqref|pageref|autoref|nameref|vref|cref|Cref|cpageref|Cpageref|labelcref|crefrange|Crefrange)\*?\s*\{([^}]+)\}'
                    r'|\\hyperref\s*\[([^\]]+)\]')
FLUTUANTES = {'figure': 'figura', 'figure*': 'figura', 'wrapfigure': 'figura', 'sidewaysfigure': 'figura', 'subfigure': None,
              'table': 'tabela', 'table*': 'tabela', 'sidewaystable': 'tabela', 'longtable': 'tabela'}
MATEMATICA = re.compile(r'^(equation|align|alignat|gather|multline|flalign|eqnarray|dmath|IEEEeqnarray)\*?$')
TERMINA = ('appendix', 'backmatter', 'bibliography', 'printbibliography')


def _sem_comentarios(texto):
    """O texto com os comentários trocados por espaços (as posições continuam as mesmas)."""
    return re.sub(r'(?<!\\)%[^\n]*', lambda m: ' ' * len(m.group(0)), texto)


def _grupo(texto, i):
    """Conteúdo do grupo { … } que começa em texto[i] == '{' (aninhado); devolve (conteúdo, fim)."""
    prof, j = 0, i
    while j < len(texto):
        c = texto[j]
        if c == '\\':
            j += 2
            continue
        if c == '{':
            prof += 1
        elif c == '}':
            prof -= 1
            if prof == 0:
                return texto[i + 1:j], j + 1
        j += 1
    return texto[i + 1:], len(texto)


def titulo_limpo(t):
    """O título para mostrar: sem \\textbf{…}, \\label, \\footnote, ~ e afins (a matemática fica como está)."""
    t = re.sub(r'\\(label|footnote|index)\s*\{[^{}]*\}', '', t)
    t = re.sub(r'\\texorpdfstring\s*\{((?:[^{}]|\{[^{}]*\})*)\}\s*\{([^{}]*)\}', r'\1', t)
    for _ in range(3):
        t = re.sub(r'\\(?:textbf|textit|emph|textsc|textrm|textsf|texttt|mbox|text|underline|uppercase|MakeUppercase)\s*\{((?:[^{}]|\{[^{}]*\})*)\}', r'\1', t)
    t = t.replace('~', ' ').replace('\\\\', ' ').replace('\\,', ' ').replace('\\ ', ' ')
    return ' '.join(t.split())[:200]


def _arquivo_incluido(base_dir, nome, projeto):
    nome = nome.strip()
    for cand in (nome, nome + '.tex'):
        p = (Path(base_dir) / cand)
        if p.is_file():
            return p.resolve()
    p = (Path(projeto) / (nome if nome.endswith('.tex') else nome + '.tex'))
    return p.resolve() if p.is_file() else None


def ler(projeto, raiz):
    """A estrutura a partir do .tex principal `raiz` (caminho absoluto)."""
    projeto, raiz = Path(projeto).resolve(), Path(raiz).resolve()
    nos, rotulos, refs = [], [], []
    visitados = set()
    pilha_amb = []               # ambientes abertos (para saber se um \label é de figura, equação…)

    def rel(p):
        return os.path.relpath(str(p), str(projeto)).replace(os.sep, '/')

    def visitar(arquivo, base_dir, prof):
        if arquivo in visitados or prof > 12:
            return
        visitados.add(arquivo)
        try:
            bruto = arquivo.read_text(encoding='utf-8', errors='replace')
        except OSError:
            return
        texto = _sem_comentarios(bruto)
        inicio = 0
        if prof == 0:
            m = re.search(r'\\begin\s*\{document\}', texto)
            if m:
                inicio = m.end()
        fim_doc = re.search(r'\\end\s*\{document\}', texto)
        limite = fim_doc.start() if fim_doc else len(texto)
        c = rel(arquivo)
        # linha de cada posição
        quebras = [m.start() for m in re.finditer('\n', texto)]

        def linha_de(pos):
            from bisect import bisect_right
            return bisect_right(quebras, pos - 1) + 1

        for m in RX_REF.finditer(texto, inicio, limite):
            for nome in (m.group(1) or m.group(2) or '').split(','):
                if nome.strip():
                    refs.append({'nome': nome.strip(), 'c': c, 'linha': linha_de(m.start())})
        for m in RX_EVENTO.finditer(texto, inicio, limite):
            linha = linha_de(m.start())
            if m.group('secao'):
                titulo, _ = _grupo(texto, m.end() - 1)
                nos.append({'tipo': 'secao', 'comando': m.group('secao'), 'nivel': NIVEIS[m.group('secao')],
                            'estrela': bool(m.group('estrela')), 'titulo': titulo_limpo(titulo), 'c': c, 'linha': linha})
            elif m.group('inc') or m.group('imp'):
                nome = m.group('arq') or m.group('arq2')
                pasta = (Path(base_dir) / m.group('dir')) if m.group('imp') else base_dir
                alvo = _arquivo_incluido(pasta, nome, projeto)
                if alvo:
                    nos.append({'tipo': 'entrada', 'c': c, 'linha': linha, 'alvo': rel(alvo)})
                    visitar(alvo, alvo.parent if m.group('imp') else base_dir, prof + 1)
            elif m.group('ini'):
                amb = m.group('ini')
                pilha_amb.append({'amb': amb, 'c': c, 'linha': linha, 'no': None})
                if FLUTUANTES.get(amb):
                    no = {'tipo': FLUTUANTES[amb], 'c': c, 'linha': linha, 'legenda': '', 'rotulo': ''}
                    nos.append(no)
                    pilha_amb[-1]['no'] = no
                elif amb in ('frame',):
                    depois = texto[m.end():m.end() + 300]
                    t = re.match(r'\s*(?:<[^>]*>)?\s*(?:\[[^\]]*\])?\s*\{', depois)
                    titulo = _grupo(texto, m.end() + t.end() - 1)[0] if t else ''
                    no = {'tipo': 'quadro', 'nivel': 7, 'titulo': titulo_limpo(titulo), 'c': c, 'linha': linha}
                    nos.append(no)
                    pilha_amb[-1]['no'] = no
            elif m.group('fim'):
                amb = m.group('fim')
                for k in range(len(pilha_amb) - 1, -1, -1):
                    if pilha_amb[k]['amb'] == amb:
                        del pilha_amb[k:]
                        break
            elif m.group('rotulo'):
                nome = m.group('rotulo').strip()
                dono = next((a for a in reversed(pilha_amb) if a['no'] is not None or MATEMATICA.match(a['amb'])), None)
                tipo = 'secao'
                if dono and dono['no'] is not None and dono['no']['tipo'] in ('figura', 'tabela'):
                    if not dono['no']['rotulo']:
                        dono['no']['rotulo'] = nome
                    tipo = dono['no']['tipo']
                elif dono and MATEMATICA.match(dono['amb']):
                    tipo = 'equacao'
                    nos.append({'tipo': 'equacao', 'ambiente': dono['amb'], 'rotulo': nome, 'c': c, 'linha': linha})
                elif not nos or nos[-1]['tipo'] != 'secao':
                    tipo = 'outro'
                elif not nos[-1].get('rotulo'):
                    nos[-1]['rotulo'] = nome
                rotulos.append({'nome': nome, 'c': c, 'linha': linha, 'tipo': tipo})
            elif m.group('cap'):
                legenda, _ = _grupo(texto, m.end() - 1)
                dono = next((a for a in reversed(pilha_amb) if a['no'] is not None and a['no']['tipo'] in ('figura', 'tabela')), None)
                if dono and not dono['no']['legenda']:
                    dono['no']['legenda'] = titulo_limpo(legenda)
            elif m.group('ft'):
                titulo, _ = _grupo(texto, m.end() - 1)
                quadro = next((a['no'] for a in reversed(pilha_amb) if a['amb'] == 'frame' and a['no']), None)
                if quadro and not quadro['titulo']:
                    quadro['titulo'] = titulo_limpo(titulo)
            elif m.group('fimdoc'):
                nos.append({'tipo': 'termina', 'c': c, 'linha': linha, 'comando': m.group('fimdoc')})
        if fim_doc:
            nos.append({'tipo': 'termina', 'c': c, 'linha': linha_de(fim_doc.start()), 'comando': 'end{document}'})
        nos.append({'tipo': 'fimarquivo', 'c': c, 'linha': len(bruto.splitlines()) + 1})

    visitar(raiz, raiz.parent, 0)
    _blocos(nos)
    return nos, rotulos, refs


def _contem_secao(nos, i, nivel):
    """O arquivo aberto pelo \\input em nos[i] tem (dele ou mais fundo) um título de nível <= nivel antes de voltar?"""
    alvo = nos[i]['alvo']
    for no in nos[i + 1:]:
        if no['tipo'] == 'secao' and no['nivel'] <= nivel:
            return True
        if no['tipo'] == 'fimarquivo' and no['c'] == alvo:
            return False
    return False


def _blocos(nos):
    """`fim` de cada seção: a linha (no mesmo arquivo) onde o bloco dela acaba (exclusive)."""
    for i, no in enumerate(nos):
        if no['tipo'] not in ('secao', 'quadro'):
            continue
        fim = None
        for j in range(i + 1, len(nos)):
            outro = nos[j]
            if outro['c'] != no['c']:
                continue
            if outro['tipo'] in ('termina', 'fimarquivo'):
                fim = outro['linha']
                break
            if outro['tipo'] in ('secao', 'quadro') and outro.get('nivel', 9) <= no['nivel']:
                fim = outro['linha']
                break
            if outro['tipo'] == 'entrada' and _contem_secao(nos, j, no['nivel']):
                fim = outro['linha']
                break
        no['fim'] = fim or no['linha'] + 1


# ---------------------------------------------------------------- números e páginas (última compilação)
RX_NEWLABEL = re.compile(r'\\newlabel\{([^}]*)\}\{\{((?:[^{}]|\{[^{}]*\})*)\}\{([^{}]*)\}')
RX_TOC = re.compile(r'\\@writefile\{toc\}\{\\contentsline\s*\{(\w+)\}\s*(?=\{)')


def _limpar_num(s):
    s = re.sub(r'\\relax\s*|\\ignorespaces\s*|\{|\}', '', s or '')
    return s.strip()


def ler_aux(pasta, aux_principal):
    """{rótulo: (número, página)} e a lista do sumário [(nível, número, página)] da última compilação."""
    rot, toc, vistos = {}, [], set()

    def ler_um(arq):
        if arq in vistos or not arq.is_file():
            return
        vistos.add(arq)
        try:
            linhas = arq.read_text(encoding='utf-8', errors='replace').splitlines()
        except OSError:
            return
        for l in linhas:
            m = RX_NEWLABEL.match(l)
            if m:
                rot[m.group(1)] = (_limpar_num(m.group(2)), m.group(3).strip())
                continue
            m = RX_TOC.match(l)
            if m and m.group(1) in NIVEIS:
                # \contentsline {nível}{título}{página}{âncora}\protected@file@percent: grupos lidos pelas chaves
                titulo, fim = _grupo(l, m.end())
                pagina = _grupo(l, l.index('{', fim))[0] if '{' in l[fim:] else ''
                num = re.search(r'\\numberline\s*\{((?:[^{}]|\{[^{}]*\})*)\}', titulo)
                toc.append((NIVEIS[m.group(1)], _limpar_num(num.group(1)) if num else '', pagina.strip()))
                continue
            m = re.match(r'\\@input\{([^}]+)\}', l)
            if m:
                ler_um(Path(pasta) / m.group(1))

    ler_um(Path(aux_principal))
    return rot, toc


def anotar_numeros(nos, rot, toc):
    """Põe número e página nos nós: pelos rótulos e, nas seções numeradas, pela ordem do sumário."""
    fila = list(toc)
    for no in nos:
        if no['tipo'] == 'secao' and not no['estrela'] and fila:
            # o próximo do sumário com o mesmo nível (pula os que não batem, como \addcontentsline manuais)
            for k, (nivel, num, pag) in enumerate(fila[:6]):
                if nivel == no['nivel']:
                    no['numero'], no['pagina'] = num, pag
                    del fila[:k + 1]
                    break
        r = rot.get(no.get('rotulo') or '')
        if r:
            no.setdefault('numero', r[0])
            no['pagina'] = no.get('pagina') or r[1]


def problemas(rotulos, refs, nos):
    nomes = {}
    for r in rotulos:
        nomes.setdefault(r['nome'], []).append(r)
    usados = {r['nome'] for r in refs}
    return {
        'quebradas': [r for r in refs if r['nome'] not in nomes][:300],
        'repetidos': [v[0] | {'vezes': len(v)} for v in nomes.values() if len(v) > 1][:300],
        'sem_citacao': [n for n in nos if n['tipo'] in ('figura', 'tabela') and n.get('rotulo') and n['rotulo'] not in usados][:300],
        'sem_uso': [r for r in rotulos if r['nome'] not in usados and r['tipo'] not in ('figura', 'tabela')][:500],
    }


# ---------------------------------------------------------------- mover uma seção (arrastar no painel)
def mover(projeto, origem, destino):
    """Move o bloco de `origem` ({c, linha, fim, titulo}) para antes da linha `destino` ({c, linha}).
    Devolve {c: texto antigo} dos arquivos mexidos (para desfazer)."""
    projeto = Path(projeto)

    def caminho(c):
        p = (projeto / c).resolve()
        if projeto.resolve() not in p.parents:
            raise PermissionError('Fora do projeto: %s' % c)
        return p

    po, pd = caminho(origem['c']), caminho(destino['c'])
    antigos = {origem['c']: po.read_text(encoding='utf-8')}
    linhas_o = antigos[origem['c']].splitlines(keepends=True)
    a, b = int(origem['linha']) - 1, int(origem['fim']) - 1
    if not (0 <= a < b <= len(linhas_o)) or not re.search(r'\\(part|chapter|section|subsection|subsubsection|paragraph|subparagraph|begin\s*\{frame\})', linhas_o[a]):
        raise LookupError('O texto mudou desde a última leitura da estrutura. Atualize o painel e tente de novo.')
    bloco = linhas_o[a:b]
    if bloco and not bloco[-1].endswith('\n'):
        bloco[-1] += '\n'
    if origem['c'] == destino['c']:
        d = int(destino['linha']) - 1
        if a <= d <= b:
            return {}
        resto = linhas_o[:a] + linhas_o[b:]
        if d > a:
            d -= len(bloco)
        novo = resto[:d] + bloco + resto[d:]
        po.write_text(''.join(novo), encoding='utf-8')
    else:
        antigos[destino['c']] = pd.read_text(encoding='utf-8')
        linhas_d = antigos[destino['c']].splitlines(keepends=True)
        d = max(0, min(len(linhas_d), int(destino['linha']) - 1))
        if linhas_d and d == len(linhas_d) and not linhas_d[-1].endswith('\n'):
            linhas_d[-1] += '\n'
        po.write_text(''.join(linhas_o[:a] + linhas_o[b:]), encoding='utf-8')
        pd.write_text(''.join(linhas_d[:d] + bloco + linhas_d[d:]), encoding='utf-8')
    return antigos
