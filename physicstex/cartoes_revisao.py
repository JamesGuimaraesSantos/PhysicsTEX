"""Cartões de revisão (5.0): trechos LaTeX selecionados na revisão de projetos viram flashcards.

Cada cartão pertence a uma pasta com o nome do projeto ("Cartões de revisão - <nome do projeto>"):
- Frente (capa): uma frase curta de resumo/pedido sem entregar a resposta (escrita à mão ou gerada por IA).
- Verso: o código LaTeX extraído diretamente da fonte (.tex) via SyncTeX, renderizado com KaTeX + macros do projeto.

Os cartões são guardados em <config>/cartoes_revisao/cartoes.json (escrita atômica + trava para threads de IA).
"""
import json
import os
import re
import threading
import time
import uuid
from pathlib import Path

from . import compilacao, estudo, locais, revisao

_TRAVA = threading.Lock()

PREFIXO_PASTA = 'Cartões de revisão - '

PROMPT_TITULO_CARTAO = (
    'Você está criando a CAPA (frente) de um cartão de revisão (flashcard) de Física/Matemática.\n'
    'Leia o trecho em LaTeX abaixo (que ficará no VERSO do cartão) e escreva APENAS UMA frase curta '
    '(no máximo 18 palavras) em português que resuma o conceito, teorema, fórmula ou demonstração '
    'que o estudante deve tentar lembrar ou demonstrar ANTES de virar o cartão.\n'
    'REGRAS OBRIGATÓRIAS:\n'
    '- NÃO entregue a resposta, NÃO coloque a fórmula final nem o resultado da demonstração na capa.\n'
    '- Exemplos bons: "Enuncie e demonstre o teorema de Ostrogradsky para Lagrangiana não degenerada.", '
    '"Escreva a equação de Euler-Lagrange para uma Lagrangiana de segunda ordem.", '
    '"Mostre como a simetria de calibre implica a conservação da corrente."\n'
    '- Responda SOMENTE com a frase da capa, sem aspas, sem prefixos ("Capa:", "Título:") e sem texto extra.'
)

_AMBIENTES_IGNORAR = {'document', 'abstract', 'center', 'flushleft', 'flushright', 'minipage', 'figure', 'table'}
_RX_BEGIN = re.compile(r'\\begin\{([^}]+)\}')
_RX_END = re.compile(r'\\end\{([^}]+)\}')
_RX_NEWCMD = re.compile(
    r'\\(?:re)?(?:newcommand|providecommand)\*?\s*\{\s*(\\[A-Za-z]+)\s*\}\s*(?:\[(\d)\])?\s*\{([^{}]*(?:\{[^{}]*\}[^{}]*)*)\}'
)
_RX_MATHOP = re.compile(
    r'\\DeclareMathOperator\*?\s*\{\s*(\\[A-Za-z]+)\s*\}\s*\{([^{}]+)\}'
)


def _pasta():
    p = locais.pasta_config() / 'cartoes_revisao'
    p.mkdir(parents=True, exist_ok=True)
    return p


def _arquivo():
    return _pasta() / 'cartoes.json'


def _ler():
    try:
        dados = json.loads(_arquivo().read_text(encoding='utf-8'))
        if isinstance(dados, list):
            return dados
    except (OSError, ValueError):
        pass
    return []


def _gravar(itens):
    arq = _arquivo()
    tmp = arq.with_suffix('.tmp')
    tmp.write_text(json.dumps(itens, ensure_ascii=False, indent=2), encoding='utf-8')
    os.replace(tmp, arq)


def nome_pasta(projeto_nome):
    nome = str(projeto_nome or 'Projeto').strip() or 'Projeto'
    return f'{PREFIXO_PASTA}{nome}'


def limpar_titulo_ia(bruto):
    """Normaliza a resposta da IA para uma frase limpa de capa de cartão."""
    txt = str(bruto or '').strip()
    if not txt:
        return ''
    # Pega a primeira linha não vazia que não seja um fence markdown
    linhas = [l.strip() for l in txt.splitlines() if l.strip() and not l.strip().startswith('```')]
    frase = linhas[0] if linhas else txt
    frase = frase.strip('"\'“”‘’` ').strip()
    frase = re.sub(r'^(?:capa|t[ií]tulo|frente|resumo|cart[aã]o)\s*[:\-–—]\s*', '', frase, flags=re.I)
    frase = re.sub(r'^\*{1,2}(.+?)\*{1,2}$', r'\1', frase).strip()
    frase = frase.strip('"\'“”‘’` ').strip()
    if len(frase) > 220:
        frase = frase[:217].rstrip() + '…'
    return frase


def _sem_comentario(linha):
    return re.sub(r'(?<!\\)%.*', '', linha)


def expandir_trecho_latex(linhas, de, ate, limite_extra=70):
    """Expande [de, ate] (1-based, inclusivo) para fechar ambientes LaTeX (equation, align, proof, theorem, \\[...\\])."""
    total = len(linhas)
    if total == 0:
        return 1, 1
    de = max(1, min(total, int(de)))
    ate = max(de, min(total, int(ate)))

    # Se caiu em linha vazia única, procura a linha não vazia mais próxima
    if de == ate and not linhas[de - 1].strip():
        for dist in range(1, 6):
            if de - dist >= 1 and linhas[de - dist - 1].strip():
                de = ate = de - dist
                break
            if de + dist <= total and linhas[de + dist - 1].strip():
                de = ate = de + dist
                break

    # 1. Verifica ambientes \begin{env}...\end{env} abertos que envolvam ou cruzem [de, ate]
    min_de = max(1, de - limite_extra)
    max_ate = min(total, ate + limite_extra)

    # Sobe desde a linha `de` rastreando ambientes que ainda não foram fechados antes de `de`
    pilha_antes = []
    for idx in range(min_de, de):
        s = _sem_comentario(linhas[idx - 1])
        for m in re.finditer(r'\\(begin|end)\{([^}]+)\}', s):
            tipo, env = m.group(1), m.group(2)
            if env in _AMBIENTES_IGNORAR:
                continue
            if tipo == 'begin':
                pilha_antes.append((env, idx))
            elif pilha_antes and pilha_antes[-1][0] == env:
                pilha_antes.pop()
    if pilha_antes:
        # Envolve a partir do ambiente aberto mais externo dentro da janela (exceto document)
        de = min(de, pilha_antes[0][1])

    # Agora garante equilíbrio de \begin/\end dentro de [de, ate] expandindo para cima ou para baixo
    for _ in range(12):
        abertos = []
        faltando_inicio = None
        for idx in range(de, ate + 1):
            s = _sem_comentario(linhas[idx - 1])
            for m in re.finditer(r'\\(begin|end)\{([^}]+)\}', s):
                tipo, env = m.group(1), m.group(2)
                if env in _AMBIENTES_IGNORAR:
                    continue
                if tipo == 'begin':
                    abertos.append(env)
                elif abertos and abertos[-1] == env:
                    abertos.pop()
                elif not abertos:
                    faltando_inicio = env
                    break
            if faltando_inicio:
                break
        mudou = False
        if faltando_inicio and de > min_de:
            # Sobe até achar o \begin{faltando_inicio}
            for idx in range(de - 1, min_de - 1, -1):
                if f'\\begin{{{faltando_inicio}}}' in _sem_comentario(linhas[idx - 1]):
                    de = idx
                    mudou = True
                    break
        if abertos and ate < max_ate:
            alvo = abertos[-1]
            for idx in range(ate + 1, max_ate + 1):
                if f'\\end{{{alvo}}}' in _sem_comentario(linhas[idx - 1]):
                    ate = idx
                    mudou = True
                    break
        if not mudou:
            break

    # 2. Equilibra \[ ... \] se a seleção pegou metade de um bloco display math
    bloco_txt = '\n'.join(_sem_comentario(linhas[i - 1]) for i in range(de, ate + 1))
    n_abre = len(re.findall(r'(?<!\\)\\\[', bloco_txt))
    n_fecha = len(re.findall(r'(?<!\\)\\\]', bloco_txt))
    if n_fecha > n_abre and de > min_de:
        for idx in range(de - 1, min_de - 1, -1):
            if re.search(r'(?<!\\)\\\[', _sem_comentario(linhas[idx - 1])):
                de = idx
                break
    elif n_abre > n_fecha and ate < max_ate:
        for idx in range(ate + 1, max_ate + 1):
            if re.search(r'(?<!\\)\\\]', _sem_comentario(linhas[idx - 1])):
                ate = idx
                break

    # 3. Se está dentro de \[ ... \] que começou acima e termina abaixo
    if n_abre == 0 and n_fecha == 0:
        acima = '\n'.join(_sem_comentario(linhas[i - 1]) for i in range(max(1, de - 15), de))
        if len(re.findall(r'(?<!\\)\\\[', acima)) > len(re.findall(r'(?<!\\)\\\]', acima)):
            for idx in range(de - 1, max(1, de - 15) - 1, -1):
                if re.search(r'(?<!\\)\\\[', _sem_comentario(linhas[idx - 1])):
                    de = idx
                    break
            for idx in range(ate + 1, min(total, ate + 25) + 1):
                if re.search(r'(?<!\\)\\\]', _sem_comentario(linhas[idx - 1])):
                    ate = idx
                    break

    # Remove linhas totalmente em branco nas pontas
    while de < ate and not linhas[de - 1].strip():
        de += 1
    while ate > de and not linhas[ate - 1].strip():
        ate -= 1

    return de, ate


def extrair_macros_preambulo(raiz):
    """Extrai macros simples (0 ou 1 argumento) do preâmbulo do projeto para ajudar o KaTeX no verso do cartão."""
    macros = {}
    if not raiz:
        return macros
    try:
        cab = compilacao.cabecalho(Path(raiz), 120000)
    except OSError:
        return macros
    cab = re.sub(r'(?<!\\)%.*', '', cab)
    for m in _RX_MATHOP.finditer(cab):
        cmd, corpo = m.group(1), m.group(2).strip()
        if cmd and corpo and len(macros) < 80:
            macros[cmd] = f'\\operatorname{{{corpo}}}'
    for m in _RX_NEWCMD.finditer(cab):
        cmd, nargs, corpo = m.group(1), int(m.group(2) or 0), m.group(3).strip()
        if nargs <= 2 and cmd and corpo and len(corpo) < 120 and len(macros) < 100:
            macros[cmd] = corpo
    return macros


def _buscar_por_texto(projeto, texto_pdf):
    """Fallback caso o SyncTeX não encontre nenhum ponto: procura palavras distintivas nos .tex do projeto."""
    palavras = [w for w in re.findall(r'[A-Za-zÀ-ÿ]{4,}', str(texto_pdf or ''))]
    if len(palavras) < 2:
        return None
    trecho_busca = ' '.join(palavras[:6]).lower()
    proj = Path(projeto).resolve()
    melhor = None
    for arq in sorted(proj.rglob('*.tex')):
        if '.physicstex' in arq.parts:
            continue
        try:
            linhas = arq.read_text(encoding='utf-8', errors='replace').splitlines()
        except OSError:
            continue
        for i, l in enumerate(linhas, 1):
            limpa = re.sub(r'\\[A-Za-z]+\*?(?:\[[^\]]*\])?', ' ', _sem_comentario(l))
            limpa = re.sub(r'[^A-Za-zÀ-ÿ0-9]+', ' ', limpa).lower()
            hits = sum(1 for w in palavras[:8] if w.lower() in limpa)
            if hits >= min(3, len(palavras)):
                if not melhor or hits > melhor[0]:
                    melhor = (hits, arq, i, linhas)
                    if trecho_busca in limpa:
                        break
    if not melhor:
        return None
    _, arq, linha, linhas = melhor
    de, ate = expandir_trecho_latex(linhas, linha, linha)
    rel = os.path.relpath(str(arq), str(proj)).replace(os.sep, '/')
    return {
        'latex': '\n'.join(linhas[de - 1:ate]).strip(),
        'arquivo': rel,
        'linha_de': de,
        'linha_ate': ate,
        'origem': 'busca',
    }


def extrair_latex(projeto, raiz, pontos, texto_pdf=''):
    """Mapeia os pontos amostrados do retângulo via SyncTeX e extrai o trecho LaTeX completo da fonte."""
    proj = Path(projeto).resolve()
    achados = []
    for pt in (pontos or [])[:32]:
        if not isinstance(pt, (list, tuple)) or len(pt) < 3:
            continue
        try:
            r = revisao.sincronizar(proj, raiz, int(pt[0]), float(pt[1]), float(pt[2]))
        except (LookupError, ValueError, TypeError, IndexError, OSError):
            continue
        arq = Path(r['arquivo']).resolve()
        try:
            rel = os.path.relpath(str(arq), str(proj))
        except ValueError:
            continue
        if rel.startswith('..') or not arq.is_file():
            continue
        achados.append((rel.replace(os.sep, '/'), arq, int(r['linha'])))

    macros = extrair_macros_preambulo(raiz)

    if achados:
        # Escolhe o arquivo mais frequente entre os pontos mapeados
        por_arq = {}
        for rel, arq, linha in achados:
            por_arq.setdefault(rel, {'arq': arq, 'linhas': []})['linhas'].append(linha)
        rel = max(por_arq, key=lambda k: len(por_arq[k]['linhas']))
        arq = por_arq[rel]['arq']
        linhas_hit = sorted(por_arq[rel]['linhas'])
        de_raw, ate_raw = linhas_hit[0], linhas_hit[-1]
        linhas = arq.read_text(encoding='utf-8', errors='replace').splitlines()
        de, ate = expandir_trecho_latex(linhas, de_raw, ate_raw)
        codigo = '\n'.join(linhas[de - 1:ate]).strip()
        if codigo:
            return {
                'latex': codigo,
                'arquivo': rel,
                'linha_de': de,
                'linha_ate': ate,
                'macros': macros,
                'origem': 'synctex',
            }

    # Fallback: busca textual no .tex ou usa o texto selecionado do PDF
    fb = _buscar_por_texto(proj, texto_pdf)
    if fb:
        fb['macros'] = macros
        return fb

    return {
        'latex': str(texto_pdf or '').strip(),
        'arquivo': '',
        'linha_de': 0,
        'linha_ate': 0,
        'macros': macros,
        'origem': 'pdf',
    }


def _com_previsoes(c):
    ag = {'intervalo': c.get('intervalo', 0), 'facilidade': c.get('facilidade', 2.5), 'vezes': c.get('vezes', 0)}
    saida = dict(c)
    saida['pasta_nome'] = nome_pasta(c.get('projeto_nome'))
    saida['previsoes'] = [estudo.previsao(ag, n)[0] for n in (0, 1, 2)]
    return saida


def criar(projeto, projeto_nome, titulo, latex, *, texto_pdf='', macros=None, arquivo='',
          linha_de=0, linha_ate=0, pagina=0, titulo_estado='pronto', titulo_origem='manual', agente=''):
    agora = time.time()
    proj_str = str(Path(projeto).resolve()) if projeto else ''
    proj_nome = str(projeto_nome or (Path(proj_str).name if proj_str else 'Projeto')).strip() or 'Projeto'
    item = {
        'id': 'cr_' + uuid.uuid4().hex[:12],
        'projeto': proj_str,
        'projeto_nome': proj_nome,
        'pasta_nome': nome_pasta(proj_nome),
        'titulo': str(titulo or '').strip()[:300],
        'titulo_estado': titulo_estado if titulo_estado in ('pronto', 'gerando', 'erro') else 'pronto',
        'titulo_origem': titulo_origem if titulo_origem in ('manual', 'ia') else 'manual',
        'latex': str(latex or '').strip()[:25000],
        'texto_pdf': str(texto_pdf or '').strip()[:4000],
        'macros': dict(macros) if isinstance(macros, dict) else {},
        'arquivo': str(arquivo or '')[:300],
        'linha_de': max(0, int(linha_de or 0)),
        'linha_ate': max(0, int(linha_ate or 0)),
        'pagina': max(0, int(pagina or 0)),
        'agente': agente if agente in ('claude', 'agy', 'codex') else '',
        'criado_em': agora,
        'atualizado_em': agora,
        'intervalo': 0,
        'facilidade': 2.5,
        'proxima': 0,
        'vezes': 0,
        'lapsos': 0,
        'ultima': 0,
    }
    with _TRAVA:
        itens = _ler()
        itens.insert(0, item)
        _gravar(itens)
    return _com_previsoes(item)


def atualizar(cid, **campos):
    with _TRAVA:
        itens = _ler()
        alvo = None
        for it in itens:
            if it.get('id') == cid:
                alvo = it
                break
        if not alvo:
            return None
        for k in ('titulo', 'titulo_estado', 'titulo_origem', 'latex', 'agente'):
            if k in campos and campos[k] is not None:
                alvo[k] = str(campos[k]).strip()[:25000 if k == 'latex' else 300]
        alvo['atualizado_em'] = time.time()
        _gravar(itens)
        return _com_previsoes(alvo)


def obter(cid):
    with _TRAVA:
        for it in _ler():
            if it.get('id') == cid:
                return _com_previsoes(it)
    return None


def excluir(cid):
    with _TRAVA:
        itens = _ler()
        novos = [it for it in itens if it.get('id') != cid]
        if len(novos) == len(itens):
            return False
        _gravar(novos)
    return True


def excluir_pasta(projeto):
    alvo = str(Path(projeto).resolve()) if projeto else ''
    with _TRAVA:
        itens = _ler()
        novos = [it for it in itens if (it.get('projeto') or '') != alvo]
        removidos = len(itens) - len(novos)
        if removidos:
            _gravar(novos)
    return removidos


def listar(projeto=None):
    alvo = str(Path(projeto).resolve()) if projeto else None
    with _TRAVA:
        itens = _ler()
    if alvo is not None:
        itens = [it for it in itens if (it.get('projeto') or '') == alvo]
    return [_com_previsoes(it) for it in itens]


def responder(cid, nota, agora=None):
    agora = agora or time.time()
    nota = max(0, min(2, int(nota)))
    with _TRAVA:
        itens = _ler()
        alvo = None
        for it in itens:
            if it.get('id') == cid:
                alvo = it
                break
        if not alvo:
            return None
        ag = {'intervalo': alvo.get('intervalo', 0), 'facilidade': alvo.get('facilidade', 2.5), 'vezes': alvo.get('vezes', 0)}
        intervalo, fac = estudo.previsao(ag, nota)
        alvo['intervalo'] = intervalo
        alvo['facilidade'] = round(fac, 3)
        alvo['proxima'] = agora + intervalo
        alvo['vezes'] = ag['vezes'] + 1
        alvo['lapsos'] = alvo.get('lapsos', 0) + (1 if nota == 0 else 0)
        alvo['ultima'] = agora
        alvo['atualizado_em'] = agora
        _gravar(itens)
        return _com_previsoes(alvo)


def resumo(agora=None):
    agora = agora or time.time()
    with _TRAVA:
        itens = _ler()
    por_proj = {}
    hoje_total = 0
    gerando_total = 0
    for it in itens:
        proj = it.get('projeto') or ''
        pnome = it.get('projeto_nome') or (Path(proj).name if proj else 'Projeto')
        p = por_proj.setdefault(proj, {
            'projeto': proj,
            'projeto_nome': pnome,
            'nome': nome_pasta(pnome),
            'total': 0,
            'hoje': 0,
            'gerando': 0,
            'atualizado_em': 0,
            'previa': '',
            'previas': [],
        })
        p['total'] += 1
        tit = str(it.get('titulo') or '').strip()
        if tit and it.get('titulo_estado') != 'gerando':
            if not p['previa']:
                p['previa'] = tit
            if len(p['previas']) < 3:
                p['previas'].append(tit)
        eh_hoje = (it.get('vezes', 0) == 0) or (it.get('proxima', 0) <= agora + 3600)
        if eh_hoje:
            p['hoje'] += 1
            hoje_total += 1
        if it.get('titulo_estado') == 'gerando':
            p['gerando'] += 1
            gerando_total += 1
        p['atualizado_em'] = max(p['atualizado_em'], float(it.get('atualizado_em') or it.get('criado_em') or 0))
    pastas = sorted(por_proj.values(), key=lambda x: (-x['atualizado_em'], x['projeto_nome'].lower()))
    return {
        'total': len(itens),
        'hoje': hoje_total,
        'gerando': gerando_total,
        'pastas': pastas,
    }
