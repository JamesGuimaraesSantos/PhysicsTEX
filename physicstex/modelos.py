"""Modelos de projeto novo."""
import subprocess
from pathlib import Path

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

PACOTES = r"""% !TeX root = ../main.tex
% Pacotes do projeto
\usepackage[utf8]{inputenc}
\usepackage[T1]{fontenc}
\usepackage[brazilian]{babel}
\usepackage{lmodern}
\usepackage{microtype}

\usepackage{amsmath, amssymb, amsthm, mathtools}
\usepackage{graphicx}
\usepackage{xcolor}
\usepackage[a4paper, margin=2.5cm]{geometry}
\usepackage{csquotes}
% biblatex com o BibTeX clássico (não precisa do biber); o aviso de "fall-back" é esperado
\usepackage{silence}
\WarningFilter{biblatex}{Using fall-back bibtex backend}
\usepackage[backend=bibtex, style=numeric, sorting=none]{biblatex}
\usepackage{hyperref}
\hypersetup{colorlinks=true, hypertexnames=false, linkcolor=blue!50!black, citecolor=teal!70!black, urlcolor=blue!60!black}

\graphicspath{{imagens/}}
"""

COMANDOS = r"""% !TeX root = ../main.tex
% Comandos e ambientes do projeto
\newcommand{\R}{\mathbb{R}}
\newcommand{\C}{\mathbb{C}}
\newcommand{\dd}{\mathrm{d}}

\theoremstyle{definition}
\newtheorem{definicao}{Definição}[chapter]
\theoremstyle{plain}
\newtheorem{teorema}{Teorema}[chapter]
"""

BIB = r"""@book{exemplo2024,
  author    = {Sobrenome, Nome},
  title     = {Um livro de exemplo},
  publisher = {Editora},
  year      = {2024}
}
"""

NOTAS_MAIN = r"""\documentclass[12pt, a4paper]{report}

\input{configuracoes/pacotes}
\input{configuracoes/comandos}
\addbibresource{configuracoes/bibliografia.bib}

\title{%(titulo)s}
\author{%(autor)s}
\date{\today}

\begin{document}

\maketitle
\tableofcontents

\input{capitulos/cap1}

\printbibliography

\end{document}
"""

NOTAS_CAP1 = r"""% !TeX root = ../main.tex
\chapter{Introdução}
\label{cap:introducao}

Comece a escrever aqui. Salve com \texttt{Ctrl+S} e o PDF aparece ao lado.
Um clique no PDF leva ao trecho correspondente do código.

\begin{equation}
    \label{eq:exemplo}
    E = mc^2
\end{equation}

A equação~\eqref{eq:exemplo} é só um exemplo~\cite{exemplo2024}.
"""

ARTIGO_MAIN = r"""\documentclass[11pt, a4paper]{article}

\usepackage[utf8]{inputenc}
\usepackage[T1]{fontenc}
\usepackage[brazilian]{babel}
\usepackage{lmodern}
\usepackage{microtype}
\usepackage{amsmath, amssymb, mathtools}
\usepackage{graphicx}
\usepackage[a4paper, margin=2.5cm]{geometry}
\usepackage{hyperref}

\hypersetup{colorlinks=true, hypertexnames=false}
\graphicspath{{imagens/}}

\title{%(titulo)s}
\author{%(autor)s}
\date{\today}

\begin{document}

\maketitle

\begin{abstract}
Resumo do artigo.
\end{abstract}

\input{secoes/introducao}

\bibliographystyle{plain}
\bibliography{referencias}

\end{document}
"""

ARTIGO_INTRO = r"""% !TeX root = ../main.tex
\section{Introdução}
\label{sec:introducao}

Texto da introdução~\cite{exemplo2024}.
"""

BEAMER_MAIN = r"""\documentclass{beamer}

\usepackage[utf8]{inputenc}
\usepackage[T1]{fontenc}
\usepackage[brazilian]{babel}
\usepackage{amsmath, amssymb}
\usetheme{Madrid}

\title{%(titulo)s}
\author{%(autor)s}
\date{\today}

\begin{document}

\maketitle

\begin{frame}{Primeiro slide}
    \begin{itemize}
        \item Um ponto
        \item Outro ponto
    \end{itemize}
\end{frame}

\end{document}
"""

VAZIO_MAIN = r"""\documentclass[12pt, a4paper]{article}

\usepackage[utf8]{inputenc}
\usepackage[T1]{fontenc}
\usepackage[brazilian]{babel}
\usepackage{amsmath, amssymb}

\title{%(titulo)s}
\author{%(autor)s}

\begin{document}

\maketitle

\end{document}
"""

MODELOS = {
    'notas': ('Notas de estudo', 'Capítulos, bibliografia e pastas organizadas (como seus projetos atuais).', {
        'main.tex': NOTAS_MAIN, 'configuracoes/pacotes.tex': PACOTES, 'configuracoes/comandos.tex': COMANDOS,
        'configuracoes/bibliografia.bib': BIB, 'capitulos/cap1.tex': NOTAS_CAP1, 'imagens/.gitkeep': '',
    }),
    'artigo': ('Artigo', 'Article com seções em arquivos separados e BibTeX.', {
        'main.tex': ARTIGO_MAIN, 'secoes/introducao.tex': ARTIGO_INTRO, 'referencias.bib': BIB, 'imagens/.gitkeep': '',
    }),
    'beamer': ('Apresentação', 'Slides com Beamer (tema Madrid).', {'main.tex': BEAMER_MAIN}),
    'vazio': ('Em branco', 'Só um main.tex.', {'main.tex': VAZIO_MAIN}),
}


def listar():
    return [{'id': k, 'nome': v[0], 'descricao': v[1]} for k, v in MODELOS.items()]


def _escapar(texto):
    """Escapa os caracteres que quebrariam o \\title/\\author (barra invertida fica, para permitir comandos)."""
    for a, b in (('&', r'\&'), ('%', r'\%'), ('$', r'\$'), ('#', r'\#'), ('_', r'\_')):
        texto = texto.replace(a, b)
    return texto


def criar(destino, modelo, titulo, autor, git=False):
    destino = Path(destino)
    if destino.exists() and any(destino.iterdir()):
        raise FileExistsError('A pasta %s já existe e não está vazia.' % destino)
    if modelo not in MODELOS:
        raise ValueError('Modelo desconhecido: %s' % modelo)
    destino.mkdir(parents=True, exist_ok=True)
    valores = {'titulo': _escapar(titulo or destino.name), 'autor': _escapar(autor or '')}
    for rel, conteudo in MODELOS[modelo][2].items():
        alvo = destino / rel
        alvo.parent.mkdir(parents=True, exist_ok=True)
        alvo.write_text(conteudo % valores if rel.endswith('main.tex') else conteudo, encoding='utf-8')
    (destino / '.gitignore').write_text(GITIGNORE, encoding='utf-8')
    if git:
        try:
            subprocess.run(['git', 'init', '-q', '-b', 'main'], cwd=destino, check=True, capture_output=True, timeout=20)
        except (OSError, subprocess.SubprocessError):
            pass
    return destino
