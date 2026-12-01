"""Modelos de projeto novo, fontes do documento e pré-visualização.

Os arquivos dos modelos usam três marcas: <<TITULO>>, <<AUTOR>> e <<FONTE>> (os pacotes da fonte escolhida).
"""
import hashlib
import os
import shutil
import subprocess
from pathlib import Path

# --------------------------------------------------------------------------- fontes (todas testadas com pdflatex)
# id: (nome, estilo, pacotes, dependência opcional que precisa estar instalada)
FONTES = [
    ('latin-modern', 'Latin Modern (padrão do LaTeX)', 'serifa', r'\usepackage{lmodern}', None),
    ('libertinus', 'Libertinus', 'serifa', '\\usepackage{libertinus}\n\\usepackage{libertinust1math}', 'fontes'),
    ('times', 'Times (newtx)', 'serifa', '\\usepackage{newtxtext}\n\\usepackage{newtxmath}', 'fontes'),
    ('palatino', 'Palatino (newpx)', 'serifa', '\\usepackage{newpxtext}\n\\usepackage{newpxmath}', 'fontes'),
    ('charter', 'Charter', 'serifa', '\\usepackage{XCharter}\n\\usepackage[xcharter]{newtxmath}', 'fontes'),
    ('utopia', 'Utopia (Fourier)', 'serifa', r'\usepackage{fourier}', 'fontes'),
    ('kpfonts', 'Kp Fonts', 'serifa', r'\usepackage{kpfonts}', 'fontes'),
    ('stix', 'STIX Two', 'serifa', r'\usepackage{stix2}', 'fontes'),
    ('garamond', 'EB Garamond', 'serifa', '\\usepackage{ebgaramond}\n\\usepackage[ebgaramond,vvarbb]{newtxmath}', 'fontes'),
    ('cochineal', 'Cochineal', 'serifa', '\\usepackage{cochineal}\n\\usepackage[cochineal,vvarbb]{newtxmath}', 'fontes'),
    ('libertine', 'Linux Libertine', 'serifa', '\\usepackage{libertine}\n\\usepackage[libertine]{newtxmath}', 'fontes'),
    ('noto', 'Noto Serif', 'serifa', r'\usepackage{notomath}', 'fontes'),
    ('erewhon', 'Erewhon', 'serifa', '\\usepackage{erewhon}\n\\usepackage[utopia,vvarbb]{newtxmath}', 'fontes'),
    ('baskerville', 'Baskervaldx', 'serifa', '\\usepackage{Baskervaldx}\n\\usepackage[baskervaldx,vvarbb]{newtxmath}', 'fontes'),
    ('schoolbook', 'New Century Schoolbook', 'serifa', r'\usepackage{fouriernc}', 'fontes'),
    ('sourceserif', 'Source Serif', 'serifa', '\\usepackage{sourceserifpro}\n\\usepackage{newtxmath}', 'fontes'),
    ('iwona', 'Iwona', 'sem serifa', r'\usepackage[math]{iwona}', 'fontes'),
    ('kurier', 'Kurier', 'sem serifa', r'\usepackage[math]{kurier}', 'fontes'),
    ('cmbright', 'Computer Modern Bright', 'sem serifa', r'\usepackage{cmbright}', 'fontes'),
    ('fira', 'Fira Sans', 'sem serifa', '\\usepackage[sfdefault]{FiraSans}\n\\usepackage{newtxsf}', 'fontes'),
]
FONTE = {f[0]: f for f in FONTES}


def listar_fontes(instalados=None):
    instalados = instalados or {}
    return [{'id': i, 'nome': n, 'estilo': e, 'requer': r, 'disponivel': not r or instalados.get(r, True)}
            for i, n, e, p, r in FONTES]


# --------------------------------------------------------------------------- partes comuns
GITIGNORE = """# Arquivos auxiliares do LaTeX (o PhysicsTEX compila fora da pasta, mas outros editores não)
*.aux
*.log
*.fls
*.fdb_latexmk
*.synctex.gz
*.synctex(busy)
*.out
*.toc
*.lof
*.lot
*.bbl
*.blg
*.bcf
*.run.xml
*-blx.bib
*.nav
*.snm
*.vrb
*.xdv
*.dvi
"""

# amsmath/amssymb vêm ANTES da fonte: newtxmath e stix2 reclamam (\\Bbbk already defined) se vierem depois
CABECALHO = r"""\usepackage[utf8]{inputenc}
\usepackage[T1]{fontenc}
\usepackage[brazilian]{babel}
\usepackage{amsmath, amssymb, mathtools}
<<FONTE>>
\usepackage{microtype}
"""

BIB = r"""@book{exemplo2024,
  author    = {Sobrenome, Nome},
  title     = {Um livro de exemplo},
  publisher = {Editora},
  year      = {2024}
}
"""

BIBLATEX = r"""% biblatex com o BibTeX clássico (não precisa do biber); o aviso de "fall-back" é esperado
\usepackage{silence}
\WarningFilter{biblatex}{Using fall-back bibtex backend}
\usepackage[backend=bibtex, style=numeric, sorting=none]{biblatex}
"""

HYPERREF = r"""\usepackage{xcolor}
\usepackage{hyperref}
\hypersetup{colorlinks=true, hypertexnames=false, linkcolor=blue!50!black, citecolor=teal!70!black, urlcolor=blue!60!black}
"""

TEOREMAS = r"""\theoremstyle{definition}
\newtheorem{definicao}{Definição}[chapter]
\newtheorem{exemplo}{Exemplo}[chapter]
\theoremstyle{plain}
\newtheorem{teorema}{Teorema}[chapter]
\newtheorem{proposicao}[teorema]{Proposição}
\theoremstyle{remark}
\newtheorem*{observacao}{Observação}
"""

# --------------------------------------------------------------------------- notas de estudo
NOTAS = {
    'main.tex': r"""\documentclass[12pt, a4paper]{report}

\input{configuracoes/pacotes}
\input{configuracoes/comandos}
\addbibresource{configuracoes/bibliografia.bib}

\title{<<TITULO>>}
\author{<<AUTOR>>}
\date{\today}

\begin{document}

\maketitle
\tableofcontents

\input{capitulos/cap1}

\printbibliography

\end{document}
""",
    'configuracoes/pacotes.tex': "% !TeX root = ../main.tex\n% Pacotes do projeto\n" + CABECALHO + r"""
\usepackage{amsthm}
\usepackage{graphicx}
\usepackage{xcolor}
\usepackage[a4paper, margin=2.5cm]{geometry}
\usepackage{csquotes}
""" + BIBLATEX + HYPERREF + "\n\\graphicspath{{imagens/}}\n",
    'configuracoes/comandos.tex': "% !TeX root = ../main.tex\n% Comandos e ambientes do projeto\n"
                                  "\\newcommand{\\R}{\\mathbb{R}}\n\\newcommand{\\C}{\\mathbb{C}}\n\\newcommand{\\dd}{\\mathrm{d}}\n\n" + TEOREMAS,
    'configuracoes/bibliografia.bib': BIB,
    'capitulos/cap1.tex': r"""% !TeX root = ../main.tex
\chapter{Introdução}
\label{cap:introducao}

Comece a escrever aqui. Salve com \texttt{Ctrl+S} e o PDF aparece ao lado.

\begin{equation}\label{eq:exemplo}
    E = mc^2
\end{equation}

A equação~\eqref{eq:exemplo} é só um exemplo~\cite{exemplo2024}.
""",
    'imagens/.gitkeep': '',
}

# --------------------------------------------------------------------------- artigo
ARTIGO = {
    'main.tex': r"""\documentclass[11pt, a4paper]{article}

""" + CABECALHO + r"""\usepackage{graphicx}
\usepackage[a4paper, margin=2.5cm]{geometry}
""" + HYPERREF + r"""\graphicspath{{imagens/}}

\title{<<TITULO>>}
\author{<<AUTOR>>}
\date{\today}

\begin{document}

\maketitle

\begin{abstract}
Resumo do artigo, em um parágrafo.
\end{abstract}

\input{secoes/introducao}

\bibliographystyle{plain}
\bibliography{referencias}

\end{document}
""",
    'secoes/introducao.tex': "% !TeX root = ../main.tex\n\\section{Introdução}\n\\label{sec:introducao}\n\n"
                             "Texto da introdução~\\cite{exemplo2024}.\n",
    'referencias.bib': BIB,
    'imagens/.gitkeep': '',
}

DUAS_COLUNAS = {
    'main.tex': r"""\documentclass[10pt, a4paper, twocolumn]{article}

""" + CABECALHO + r"""\usepackage{graphicx}
\usepackage[a4paper, margin=1.8cm, columnsep=0.7cm]{geometry}
\usepackage{authblk}
""" + HYPERREF + r"""\graphicspath{{imagens/}}

\title{<<TITULO>>}
\author[1]{<<AUTOR>>}
\affil[1]{Departamento de Física, Universidade}
\date{}

\begin{document}

\twocolumn[
  \begin{@twocolumnfalse}
    \maketitle
    \begin{abstract}
      Resumo em uma coluna, acima do texto em duas colunas.
    \end{abstract}
    \vspace{1em}
  \end{@twocolumnfalse}
]

\section{Introdução}
\label{sec:introducao}
Texto da introdução~\cite{exemplo2024}.

\section{Modelo}
\begin{equation}\label{eq:modelo}
  H = \frac{p^2}{2m} + V(x)
\end{equation}

\section{Conclusão}
Conclusões.

\bibliographystyle{unsrt}
\bibliography{referencias}

\end{document}
""",
    'referencias.bib': BIB,
    'imagens/.gitkeep': '',
}

# --------------------------------------------------------------------------- dissertação / tese
DISSERTACAO = {
    'main.tex': r"""\documentclass[12pt, a4paper, oneside]{book}

\input{configuracoes/pacotes}
\input{configuracoes/comandos}
\addbibresource{referencias.bib}

\begin{document}

\frontmatter
\input{pre-textuais/capa}
\input{pre-textuais/agradecimentos}
\input{pre-textuais/resumo}
\tableofcontents
\listoffigures

\mainmatter
\input{capitulos/introducao}
\input{capitulos/fundamentacao}
\input{capitulos/conclusao}

\appendix
\input{apendices/apendiceA}

\backmatter
\printbibliography[heading=bibintoc, title={Referências}]

\end{document}
""",
    'configuracoes/pacotes.tex': "% !TeX root = ../main.tex\n" + CABECALHO + r"""
\usepackage{amsthm}
\usepackage{graphicx}
\usepackage{xcolor}
\usepackage[a4paper, top=3cm, bottom=2cm, left=3cm, right=2cm]{geometry}
\usepackage{setspace}
\onehalfspacing
\usepackage{csquotes}
""" + BIBLATEX + HYPERREF + "\n\\graphicspath{{imagens/}}\n",
    'configuracoes/comandos.tex': "% !TeX root = ../main.tex\n" + TEOREMAS,
    'pre-textuais/capa.tex': r"""% !TeX root = ../main.tex
\begin{titlepage}
    \centering
    {\large UNIVERSIDADE\par}
    {\large PROGRAMA DE PÓS-GRADUAÇÃO EM FÍSICA\par}
    \vfill
    {\Large <<AUTOR>>\par}
    \vspace{2cm}
    {\Huge\bfseries <<TITULO>>\par}
    \vfill
    \begin{flushright}
        \begin{minipage}{0.55\linewidth}
            Dissertação apresentada ao Programa de Pós-Graduação em Física,
            como requisito parcial para a obtenção do título de Mestre em Física.\\[1em]
            Orientador: Prof. Dr. Nome do Orientador
        \end{minipage}
    \end{flushright}
    \vfill
    {Cidade\\ \the\year\par}
\end{titlepage}
""",
    'pre-textuais/agradecimentos.tex': "% !TeX root = ../main.tex\n\\chapter*{Agradecimentos}\n\nAgradecimentos.\n",
    'pre-textuais/resumo.tex': "% !TeX root = ../main.tex\n\\chapter*{Resumo}\n\nResumo da dissertação.\n\n"
                               "\\noindent\\textbf{Palavras-chave:} física; teoria.\n\n"
                               "\\chapter*{Abstract}\n\nAbstract.\n\n\\noindent\\textbf{Keywords:} physics; theory.\n",
    'capitulos/introducao.tex': "% !TeX root = ../main.tex\n\\chapter{Introdução}\n\\label{cap:introducao}\n\n"
                                "Contexto e objetivos do trabalho~\\cite{exemplo2024}.\n",
    'capitulos/fundamentacao.tex': "% !TeX root = ../main.tex\n\\chapter{Fundamentação teórica}\n\\label{cap:fundamentacao}\n\n"
                                   "\\begin{definicao}\n    Uma definição importante.\n\\end{definicao}\n\n"
                                   "\\begin{equation}\\label{eq:principal}\n    \\mathcal{L} = \\frac{1}{2} \\partial_\\mu \\phi\\, \\partial^\\mu \\phi - V(\\phi)\n\\end{equation}\n",
    'capitulos/conclusao.tex': "% !TeX root = ../main.tex\n\\chapter{Conclusão}\n\\label{cap:conclusao}\n\nConclusões e perspectivas.\n",
    'apendices/apendiceA.tex': "% !TeX root = ../main.tex\n\\chapter{Cálculos auxiliares}\n\\label{ap:calculos}\n\nCálculos detalhados.\n",
    'referencias.bib': BIB,
    'imagens/.gitkeep': '',
}

# --------------------------------------------------------------------------- notas de aula
NOTAS_AULA = {
    'main.tex': r"""\documentclass[11pt, a4paper]{article}

""" + CABECALHO + r"""\usepackage{amsthm}
\usepackage{graphicx}
\usepackage[a4paper, margin=2.2cm]{geometry}
\usepackage[most]{tcolorbox}
""" + HYPERREF + r"""
\newtcbtheorem[number within=section]{definicao}{Definição}{colback=blue!4, colframe=blue!45!black, fonttitle=\bfseries}{def}
\newtcbtheorem[number within=section]{teorema}{Teorema}{colback=teal!5, colframe=teal!50!black, fonttitle=\bfseries}{teo}
\newtcbtheorem[number within=section]{exemplo}{Exemplo}{colback=orange!5, colframe=orange!60!black, fonttitle=\bfseries}{ex}

\title{<<TITULO>>}
\author{<<AUTOR>>}
\date{Aula de \today}

\begin{document}
\maketitle
\tableofcontents

\section{Tema da aula}

\begin{definicao}{Espaço de Hilbert}{hilbert}
    Um espaço vetorial complexo com produto interno, completo na norma induzida.
\end{definicao}

\begin{teorema}{Desigualdade de Cauchy–Schwarz}{cs}
    $|\langle \phi | \psi \rangle|^2 \le \langle \phi | \phi \rangle \langle \psi | \psi \rangle$.
\end{teorema}

\begin{exemplo}{Oscilador harmônico}{osc}
    $E_n = \hbar\omega\left(n + \tfrac{1}{2}\right)$.
\end{exemplo}

\end{document}
""",
}

# --------------------------------------------------------------------------- lista de exercícios
LISTA = {
    'main.tex': r"""\documentclass[11pt, a4paper]{article}

""" + CABECALHO + r"""\usepackage[a4paper, margin=2.2cm]{geometry}
\usepackage{enumitem}
\usepackage{xcolor}

% Troque para \solucoesfalse para imprimir a lista sem as soluções
\newif\ifsolucoes
\solucoestrue
\newenvironment{solucao}{\par\smallskip\noindent\color{teal!60!black}\textbf{Solução.}\ }{\par\medskip}
\newcounter{questao}
\newcommand{\questao}{\par\bigskip\stepcounter{questao}\noindent\textbf{Questão \thequestao.}\ }

\title{<<TITULO>>}
\author{<<AUTOR>>}
\date{Entrega: \today}

\begin{document}
\maketitle

\questao Uma partícula de massa $m$ está num poço infinito de largura $L$. Encontre os níveis de energia.
\ifsolucoes
\begin{solucao}
    $E_n = \dfrac{n^2 \pi^2 \hbar^2}{2 m L^2}$, com $n = 1, 2, \dots$
\end{solucao}
\fi

\questao Mostre que $[\hat{x}, \hat{p}] = i\hbar$.
\ifsolucoes
\begin{solucao}
    Aplique o comutador a uma função de teste $f(x)$.
\end{solucao}
\fi

\end{document}
""",
}

# --------------------------------------------------------------------------- relatório de laboratório
RELATORIO = {
    'main.tex': r"""\documentclass[11pt, a4paper]{article}

""" + CABECALHO + r"""\usepackage{graphicx}
\usepackage[a4paper, margin=2.5cm]{geometry}
\usepackage{siunitx}
\sisetup{output-decimal-marker = {,}, separate-uncertainty = true}
\usepackage{booktabs}
\usepackage{caption}
""" + HYPERREF + r"""\graphicspath{{imagens/}}

\title{<<TITULO>>}
\author{<<AUTOR>>}
\date{\today}

\begin{document}
\maketitle

\section{Objetivos}
Determinar a aceleração da gravidade com um pêndulo simples.

\section{Materiais e métodos}
Pêndulo, cronômetro e trena. O período é dado por
\begin{equation}\label{eq:periodo}
    T = 2\pi \sqrt{\frac{L}{g}}.
\end{equation}

\section{Resultados}
\begin{table}[htbp]
    \centering
    \caption{Medidas do período para cada comprimento.}
    \label{tab:medidas}
    \begin{tabular}{S[table-format=1.2] S[table-format=1.3(1)]}
        \toprule
        {$L$ (\si{\metre})} & {$T$ (\si{\second})} \\
        \midrule
        0.50 & 1.418(5) \\
        0.75 & 1.737(5) \\
        1.00 & 2.006(5) \\
        \bottomrule
    \end{tabular}
\end{table}

\section{Análise}
Com propagação de incertezas,
\begin{equation}\label{eq:incerteza}
    \sigma_g = g \sqrt{\left(\frac{\sigma_L}{L}\right)^2 + \left(\frac{2\sigma_T}{T}\right)^2},
\end{equation}
obtemos $g = \SI{9.79(4)}{\metre\per\second\squared}$.

\section{Conclusão}
O valor medido é compatível com o esperado.

\end{document}
""",
    'imagens/.gitkeep': '',
}

# --------------------------------------------------------------------------- resumo para congresso
RESUMO = {
    'main.tex': r"""\documentclass[11pt, a4paper]{article}

""" + CABECALHO + r"""\usepackage[a4paper, margin=2.5cm]{geometry}
\usepackage{authblk}
\pagestyle{empty}

\title{\vspace{-1.5cm}<<TITULO>>}
\author[1]{<<AUTOR>>}
\author[2]{Coautor}
\affil[1]{Departamento de Física, Universidade}
\affil[2]{Instituto de Física, Outra Universidade}
\date{}

\begin{document}
\maketitle
\thispagestyle{empty}

\noindent Resumo de uma página: motivação, método, resultado principal e conclusão.
Use no máximo uma equação, como $\langle \bar{\psi}\psi \rangle \neq 0$.

\bigskip
\noindent\textbf{Palavras-chave:} teoria de campos; simetria; quebra espontânea.

\end{document}
""",
}

# --------------------------------------------------------------------------- livro
LIVRO = {
    'main.tex': r"""\documentclass[11pt, a4paper]{book}

""" + CABECALHO + r"""\usepackage{amsthm}
\usepackage{graphicx}
\usepackage[a4paper, margin=2.5cm]{geometry}
""" + HYPERREF + TEOREMAS + r"""
\title{<<TITULO>>}
\author{<<AUTOR>>}

\begin{document}

\frontmatter
\maketitle
\tableofcontents

\mainmatter
\part{Fundamentos}
\input{capitulos/cap1}

\part{Aplicações}
\input{capitulos/cap2}

\end{document}
""",
    'capitulos/cap1.tex': "% !TeX root = ../main.tex\n\\chapter{Primeiro capítulo}\n\\label{cap:primeiro}\n\nTexto.\n",
    'capitulos/cap2.tex': "% !TeX root = ../main.tex\n\\chapter{Segundo capítulo}\n\\label{cap:segundo}\n\nTexto.\n",
}

# --------------------------------------------------------------------------- apresentação e pôster
BEAMER = {
    'main.tex': r"""\documentclass{beamer}

\usepackage[utf8]{inputenc}
\usepackage[T1]{fontenc}
\usepackage[brazilian]{babel}
\usefonttheme{professionalfonts}
\usepackage{amsmath, amssymb}
<<FONTE>>
\usetheme{Madrid}

\title{<<TITULO>>}
\author{<<AUTOR>>}
\date{\today}

\begin{document}

\maketitle

\begin{frame}{Primeiro slide}
    \begin{itemize}
        \item Um ponto
        \item Outro ponto: $E = \hbar \omega$
    \end{itemize}
\end{frame}

\end{document}
""",
}

POSTER = {
    'main.tex': r"""\documentclass[25pt, a0paper, portrait]{tikzposter}

\usepackage[utf8]{inputenc}
\usepackage[T1]{fontenc}
\usepackage[brazilian]{babel}
\usepackage{amsmath, amssymb}
<<FONTE>>
\usetheme{Simple}

\title{<<TITULO>>}
\author{<<AUTOR>>}
\institute{Departamento de Física, Universidade}

\begin{document}
\maketitle

\begin{columns}
    \column{0.5}
    \block{Introdução}{
        Motivação e objetivo do trabalho.
    }
    \block{Modelo}{
        \[ \mathcal{L} = \bar{\psi} \left( i \gamma^\mu \partial_\mu - m \right) \psi \]
    }
    \column{0.5}
    \block{Resultados}{
        Principais resultados.
    }
    \block{Conclusões}{
        Conclusões e próximos passos.
    }
\end{columns}

\end{document}
""",
}

VAZIO = {
    'main.tex': r"""\documentclass[12pt, a4paper]{article}

""" + CABECALHO + r"""
\title{<<TITULO>>}
\author{<<AUTOR>>}

\begin{document}

\maketitle

\end{document}
""",
}

# id: (nome, descrição, arquivos)
MODELOS = {
    'notas': ('Notas de estudo', 'Capítulos, bibliografia e pastas organizadas.', NOTAS),
    'artigo': ('Artigo', 'Article com seções em arquivos separados e BibTeX.', ARTIGO),
    'duas-colunas': ('Artigo em duas colunas', 'Formato de revista, com resumo em uma coluna e afiliações.', DUAS_COLUNAS),
    'dissertacao': ('Dissertação ou tese', 'Capa, resumo, abstract, agradecimentos, capítulos, apêndices e referências.', DISSERTACAO),
    'notas-aula': ('Notas de aula', 'Caixas coloridas para definições, teoremas e exemplos.', NOTAS_AULA),
    'lista': ('Lista de exercícios', 'Questões numeradas com soluções que podem ser escondidas.', LISTA),
    'relatorio': ('Relatório de laboratório', 'siunitx para unidades e incertezas, tabelas e análise de erros.', RELATORIO),
    'resumo': ('Resumo para congresso', 'Uma página, com autores e afiliações.', RESUMO),
    'livro': ('Livro', 'Partes e capítulos, com sumário.', LIVRO),
    'beamer': ('Apresentação', 'Slides com Beamer (tema Madrid).', BEAMER),
    'poster': ('Pôster', 'Pôster A0 com tikzposter, em duas colunas.', POSTER),
    'vazio': ('Em branco', 'Só um main.tex.', VAZIO),
}


def listar():
    return [{'id': k, 'nome': v[0], 'descricao': v[1]} for k, v in MODELOS.items()]


def _escapar(texto):
    """Escapa o que quebraria o \\title/\\author (a barra invertida fica, para permitir comandos)."""
    for a, b in (('&', r'\&'), ('%', r'\%'), ('$', r'\$'), ('#', r'\#'), ('_', r'\_')):
        texto = texto.replace(a, b)
    return texto


def _preencher(conteudo, titulo, autor, fonte):
    pacotes = FONTE.get(fonte, FONTE['latin-modern'])[3]
    return conteudo.replace('<<TITULO>>', titulo).replace('<<AUTOR>>', autor).replace('<<FONTE>>', pacotes)


def criar(destino, modelo, titulo, autor, git=False, fonte='latin-modern'):
    destino = Path(destino)
    if destino.exists() and any(destino.iterdir()):
        raise FileExistsError('A pasta %s já existe e não está vazia.' % destino)
    if modelo not in MODELOS:
        raise ValueError('Modelo desconhecido: %s' % modelo)
    destino.mkdir(parents=True, exist_ok=True)
    titulo, autor = _escapar(titulo or destino.name), _escapar(autor or '')
    for rel, conteudo in MODELOS[modelo][2].items():
        alvo = destino / rel
        alvo.parent.mkdir(parents=True, exist_ok=True)
        alvo.write_text(_preencher(conteudo, titulo, autor, fonte), encoding='utf-8')
    (destino / '.gitignore').write_text(GITIGNORE, encoding='utf-8')
    if git:
        try:
            from . import plataforma
            subprocess.run(['git', 'init', '-q', '-b', 'main'], cwd=destino, check=True, capture_output=True, timeout=20, **plataforma.run_kwargs())
        except (OSError, subprocess.SubprocessError):
            pass
    return destino


# --------------------------------------------------------------------------- pré-visualização
def chave_previa(modelo, fonte):
    conteudo = repr(sorted(MODELOS[modelo][2].items())) + FONTE.get(fonte, FONTE['latin-modern'])[3]
    return '%s-%s-%s' % (modelo, fonte, hashlib.sha1(conteudo.encode()).hexdigest()[:10])


def previa(modelo, fonte, pasta_cache, paginas=4):
    """Compila o modelo com a fonte numa pasta de cache e gera PNGs das primeiras páginas."""
    if modelo not in MODELOS:
        raise ValueError('Modelo desconhecido.')
    if fonte not in FONTE:
        fonte = 'latin-modern'
    chave = chave_previa(modelo, fonte)
    base = Path(pasta_cache) / 'previas' / chave
    imagens = base / 'paginas'
    prontas = sorted(imagens.glob('p*.png'), key=lambda p: int(p.stem[1:])) if imagens.is_dir() else []
    if prontas:
        return {'chave': chave, 'paginas': len(prontas)}
    shutil.rmtree(base, ignore_errors=True)
    projeto, saida = base / 'projeto', base / 'saida'
    criar(projeto, modelo, 'Título do documento', 'Seu Nome', fonte=fonte)
    from . import plataforma
    r = subprocess.run(['latexmk', '-pdf', '-interaction=nonstopmode', '-outdir=' + str(saida), 'main.tex'],
                       cwd=projeto, capture_output=True, text=True, errors='replace', timeout=240, **plataforma.run_kwargs())
    pdf = saida / 'main.pdf'
    if not pdf.is_file():
        erro = next((l for l in (saida / 'main.log').read_text(errors='replace').splitlines() if l.startswith('!')), '') \
            if (saida / 'main.log').is_file() else r.stdout[-300:]
        raise RuntimeError('Não consegui compilar a prévia: %s' % (erro or 'erro desconhecido'))
    imagens.mkdir(parents=True, exist_ok=True)
    subprocess.run(['pdftoppm', '-png', '-f', '1', '-l', str(paginas), '-scale-to', '900', str(pdf), str(imagens / 'tmp')],
                   capture_output=True, timeout=120, **plataforma.run_kwargs())
    geradas = sorted(imagens.glob('tmp-*.png'), key=lambda p: int(p.stem.split('-')[-1]))
    for n, p in enumerate(geradas, 1):
        os.replace(p, imagens / ('p%d.png' % n))
    shutil.rmtree(projeto, ignore_errors=True)
    return {'chave': chave, 'paginas': len(geradas)}


# Amostra da fonte (janela de novo projeto): um parágrafo compilado com a fonte, como sai no PDF (as fontes do TeX não
# são fontes do sistema, então a tela não consegue mostrá-las de outro jeito). Fica no cache das prévias.
AMOSTRA_FONTE = r"""\documentclass[11pt,varwidth=12.6cm,border=5pt]{standalone}
\usepackage[T1]{fontenc}
\usepackage{amsmath}
\IfFileExists{portuges.ldf}{\usepackage[brazil]{babel}}{\hyphenpenalty=10000}
<<FONTE>>
\begin{document}
\textbf{O oscilador harmônico.} A equação de Schrödinger, $i\hbar\,\partial_t\psi = \hat{H}\psi$, descreve como
o estado evolui no tempo; os níveis de energia são $E_n = \hbar\omega\,(n + \tfrac{1}{2})$, e ao medir
o sistema \emph{colapsa} num autoestado.
\end{document}
"""


def amostra_fonte(fonte, pasta_cache):
    if fonte not in FONTE:
        fonte = 'latin-modern'
    pacotes = FONTE[fonte][3]
    chave = 'amostra-%s-%s' % (fonte, hashlib.sha1((AMOSTRA_FONTE + pacotes).encode()).hexdigest()[:10])
    base = Path(pasta_cache) / 'previas' / chave
    png = base / 'paginas' / 'p1.png'
    if png.is_file():
        return {'chave': chave}
    shutil.rmtree(base, ignore_errors=True)
    tmp = base / 'tmp'
    tmp.mkdir(parents=True, exist_ok=True)
    (tmp / 'amostra.tex').write_text(AMOSTRA_FONTE.replace('<<FONTE>>', pacotes), encoding='utf-8')
    from . import plataforma
    subprocess.run(['pdflatex', '-no-shell-escape', '-interaction=nonstopmode', '-halt-on-error', 'amostra.tex'],
                   cwd=tmp, capture_output=True, timeout=90, **plataforma.run_kwargs())
    if not (tmp / 'amostra.pdf').is_file():
        log = (tmp / 'amostra.log').read_text(errors='replace') if (tmp / 'amostra.log').is_file() else ''
        erro = next((l for l in log.splitlines() if l.startswith('!')), '')
        shutil.rmtree(base, ignore_errors=True)
        raise RuntimeError('Não consegui compilar a amostra: %s' % (erro or 'erro desconhecido'))
    png.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(['pdftoppm', '-png', '-r', '200', '-singlefile', str(tmp / 'amostra.pdf'), str(png.with_suffix(''))],
                   capture_output=True, timeout=60, **plataforma.run_kwargs())
    shutil.rmtree(tmp, ignore_errors=True)
    if not png.is_file():
        raise RuntimeError('Não consegui gerar a imagem da amostra (falta o pdftoppm, do poppler?).')
    return {'chave': chave}


def imagem_previa(pasta_cache, chave, pagina):
    alvo = Path(pasta_cache) / 'previas' / Path(chave).name / 'paginas' / ('p%d.png' % int(pagina))
    return alvo if alvo.is_file() else None
