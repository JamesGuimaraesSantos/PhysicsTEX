"""Estatísticas e contagem de palavras do documento LaTeX (3.11).

Conta palavras de texto real (ignorando comentários, preâmbulo, equações e comandos),
além de equações, figuras, tabelas, citações e seções — tanto no arquivo atual quanto
no documento inteiro (seguindo \\input e \\include).
"""
import re
from pathlib import Path

from . import estrutura

RE_AMB_MATH = re.compile(
    r'\\begin\s*\{(equation|align|gather|multline|eqnarray|flalign|alignat|displaymath|math|dmath)\*?\}[\s\S]*?\\end\s*\{\1\*?\}',
    re.M,
)
RE_AMB_IGN = re.compile(
    r'\\begin\s*\{(verbatim|lstlisting|minted|tikzpicture|pgfpicture|filecontents)\*?\}[\s\S]*?\\end\s*\{\1\*?\}',
    re.M,
)
RE_FIG = re.compile(r'\\begin\s*\{(figure|wrapfigure|subfigure)\*?\}')
RE_TAB = re.compile(r'\\begin\s*\{(table|longtable|tabular|tabularx)\*?\}')
RE_CITE = re.compile(r'\\\w*cite\w*\*?(?:\[[^\]]*\])*\{([^}]*)\}')
RE_SEC = re.compile(r'\\(?:part|chapter|section|subsection|subsubsection)\*?(?:\[[^\]]*\])?\{')
RE_COMANDO_DESCARTAR = re.compile(
    r'\\(?:label|ref|eqref|pageref|autoref|cref|Cref|cite\w*|bibliography|bibliographystyle|addbibresource|'
    r'includegraphics|input|include|usepackage|documentclass|newcommand|renewcommand|DeclareMathOperator|'
    r'begin|end|hspace|vspace|setlength|pagestyle|thispagestyle|url)\*?(?:\[[^\]]*\])?(?:\{[^}]*\})*',
)
RE_PALAVRA = re.compile(r"[^\W\d_]+(?:[-'][^\W\d_]+)*", re.UNICODE)


def _sem_comentarios(texto):
    return re.sub(r'(?<!\\)%.*', '', texto)


def _so_corpo(texto):
    m = re.search(r'\\begin\s*\{document\}', texto)
    if m:
        texto = texto[m.end():]
    f = re.search(r'\\end\s*\{document\}', texto)
    if f:
        texto = texto[:f.start()]
    return texto


def analisar_texto(texto):
    """Estatísticas de um único trecho/arquivo .tex."""
    limpo = _so_corpo(_sem_comentarios(texto or ''))
    equacoes = len(RE_AMB_MATH.findall(limpo)) + len(re.findall(r'\\\[[\s\S]*?\\\]|\$\$[\s\S]*?\$\$', limpo))
    figuras = len(RE_FIG.findall(limpo))
    tabelas = len(RE_TAB.findall(limpo))
    secoes = len(RE_SEC.findall(limpo))
    citacoes = set()
    for m in RE_CITE.finditer(limpo):
        for k in m.group(1).split(','):
            if k.strip():
                citacoes.add(k.strip())

    # retira ambientes de código/desenho e matemática antes de contar palavras
    sem = RE_AMB_IGN.sub(' ', limpo)
    sem = RE_AMB_MATH.sub(' ', sem)
    sem = re.sub(r'\\\[[\s\S]*?\\\]|\$\$[\s\S]*?\$\$|(?<!\\)\$[^$\n]+?\$|\\\([\s\S]*?\\\)', ' ', sem)
    sem = RE_COMANDO_DESCARTAR.sub(' ', sem)
    # mantém o conteúdo dentro de \textbf{…}, \emph{…}, \section{…}, \caption{…} removendo só o nome do comando
    sem = re.sub(r'\\[a-zA-Z@]+\*?(?:\[[^\]]*\])?', ' ', sem)
    sem = re.sub(r'[{}~\\]', ' ', sem)
    palavras = RE_PALAVRA.findall(sem)
    caracteres = sum(len(p) for p in palavras)
    return {
        'palavras': len(palavras),
        'caracteres': caracteres,
        'equacoes': equacoes,
        'figuras': figuras,
        'tabelas': tabelas,
        'secoes': secoes,
        'citacoes': len(citacoes),
        'chaves_citacoes': citacoes,
    }


def _arquivos_documento(projeto, raiz):
    """Todos os .tex alcançáveis a partir de `raiz` via \\input / \\include, sem ciclos."""
    projeto = Path(projeto).resolve()
    raiz = Path(raiz).resolve()
    vistos, ordem = set(), []

    def visitar(p):
        if p in vistos or not p.is_file():
            return
        vistos.add(p)
        ordem.append(p)
        try:
            texto = _sem_comentarios(p.read_text(encoding='utf-8', errors='replace'))
        except OSError:
            return
        for m in re.finditer(r'\\(?:input|include|subfile)\s*\{([^}]+)\}', texto):
            alvo = estrutura._arquivo_incluido(p.parent, m.group(1).strip(), projeto)
            if alvo:
                visitar(alvo)

    visitar(raiz)
    return ordem


def contar(projeto, raiz=None, arquivo=None):
    """Devolve {'arquivo': {...} | None, 'documento': {...} | None}."""
    res = {'arquivo': None, 'documento': None}
    if arquivo and Path(arquivo).is_file():
        st = analisar_texto(Path(arquivo).read_text(encoding='utf-8', errors='replace'))
        st.pop('chaves_citacoes', None)
        st['nome'] = Path(arquivo).name
        st['minutos'] = max(1, round(st['palavras'] / 200)) if st['palavras'] else 0
        res['arquivo'] = st
    if raiz and Path(raiz).is_file():
        arqs = _arquivos_documento(projeto, raiz)
        tot = {'palavras': 0, 'caracteres': 0, 'equacoes': 0, 'figuras': 0, 'tabelas': 0, 'secoes': 0, 'arquivos': len(arqs)}
        cits = set()
        for p in arqs:
            try:
                st = analisar_texto(p.read_text(encoding='utf-8', errors='replace'))
            except OSError:
                continue
            for k in ('palavras', 'caracteres', 'equacoes', 'figuras', 'tabelas', 'secoes'):
                tot[k] += st[k]
            cits.update(st['chaves_citacoes'])
        tot['citacoes'] = len(cits)
        tot['minutos'] = max(1, round(tot['palavras'] / 200)) if tot['palavras'] else 0
        tot['nome'] = Path(raiz).name
        res['documento'] = tot
    return res
