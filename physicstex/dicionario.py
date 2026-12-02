"""Dicionário pessoal de inglês (PhysicsTEX 4.1): guarda trechos traduzidos no modo leitura de PDF
junto com tradução, explicação de vocabulário, gramática e dicas de leitura, e gera um arquivo PDF
atualizado automaticamente em <config>/dicionario/dicionario-pessoal.pdf.
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import tempfile
import time
import uuid
from pathlib import Path

from . import locais, plataforma, revisao

PROMPT_PERGUNTA_RAPIDA = (
    'Você está respondendo a uma dúvida rápida feita com a ferramenta "?" em um post-it no PDF dentro do PhysicsTEX.\n'
    'REGRAS ESTRITAS:\n'
    '- Responda em português do Brasil de maneira MUITO DIRETA, objetiva e concisa (1 a 4 frases curtas).\n'
    '- Sem introduções ("Ótima pergunta!", "Claro..."), sem rodeios e sem criar/editar arquivos.\n'
    '- Se envolver fórmulas, use LaTeX curto ($...$).'
)

PROMPT_TRADUCAO = (
    'Você é um tutor de inglês científico/acadêmico para um leitor brasileiro que está aprendendo a ler artigos e livros em inglês.\n'
    'O leitor destacou um trecho em inglês durante a leitura de um PDF.\n'
    'Responda EXCLUSIVAMENTE com um objeto JSON válido (sem texto antes nem depois, sem blocos fora do JSON) com exatamente estas 4 chaves:\n'
    '{\n'
    '  "traducao": "Tradução fiel, natural e direta do trecho para o português do Brasil (usada logo abaixo do trecho no PDF).",\n'
    '  "explicacao": "Explicação clara de palavras-chave, expressões idiomáticas, termos técnicos ou falsos cognatos presentes no trecho (2 a 4 frases).",\n'
    '  "gramatica": "Explicação objetiva da estrutura gramatical do trecho (tempos verbais, conectivos, voz passiva, orações relativas, preposições, ordem das palavras) para ensinar o leitor a decifrar frases parecidas.",\n'
    '  "dicas": "1 a 2 dicas práticas para reconhecer esse padrão rapidamente em futuras leituras em inglês."\n'
    '}\n'
    'Não crie, não edite e não leia arquivos externos: use apenas o trecho fornecido abaixo.'
)


def pasta() -> Path:
    p = locais.pasta_config() / 'dicionario'
    p.mkdir(parents=True, exist_ok=True)
    return p


def caminho_json() -> Path:
    return pasta() / 'entradas.json'


def caminho_pdf() -> Path:
    return pasta() / 'dicionario-pessoal.pdf'


def listar() -> list[dict]:
    arq = caminho_json()
    if not arq.is_file():
        return []
    try:
        dados = json.loads(arq.read_text(encoding='utf-8'))
        itens = dados.get('entradas', []) if isinstance(dados, dict) else (dados if isinstance(dados, list) else [])
        return [e for e in itens if isinstance(e, dict) and e.get('trecho')]
    except (OSError, ValueError):
        return []


def _gravar(entradas: list[dict]) -> None:
    arq = caminho_json()
    tmp = arq.with_suffix('.tmp')
    tmp.write_text(json.dumps({'versao': 1, 'entradas': entradas}, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    os.replace(tmp, arq)


def extrair_json_traducao(texto: str) -> dict:
    """Extrai o JSON {traducao, explicacao, gramatica, dicas} mesmo se o modelo envolver em ```json```."""
    s = (texto or '').strip()
    candidatos = [s]
    for m in re.finditer(r'```(?:json)?\s*([\s\S]*?)```', s, re.I):
        candidatos.append(m.group(1).strip())
    i, j = s.find('{'), s.rfind('}')
    if i >= 0 and j > i:
        candidatos.append(s[i:j + 1])
    for cand in candidatos:
        try:
            obj = json.loads(cand)
        except ValueError:
            continue
        if isinstance(obj, dict) and (obj.get('traducao') or obj.get('tradução')):
            return {
                'traducao': str(obj.get('traducao') or obj.get('tradução') or '').strip(),
                'explicacao': str(obj.get('explicacao') or obj.get('explicação') or '').strip(),
                'gramatica': str(obj.get('gramatica') or obj.get('gramática') or '').strip(),
                'dicas': str(obj.get('dicas') or obj.get('dica') or '').strip(),
            }
    # Fallback limpo caso o modelo responda texto puro
    return {'traducao': s[:2000], 'explicacao': '', 'gramatica': '', 'dicas': ''}


def adicionar(trecho: str, traducao: str, explicacao: str = '', gramatica: str = '', dicas: str = '',
              livro: str = '', pagina: int = 0, agente: str = '') -> dict:
    trecho = ' '.join(str(trecho or '').split()).strip()
    traducao = str(traducao or '').strip()
    if not trecho or not traducao:
        raise ValueError('Trecho e tradução são obrigatórios.')
    entradas = listar()
    item = {
        'id': uuid.uuid4().hex[:12],
        'trecho': trecho[:4000],
        'traducao': traducao[:4000],
        'explicacao': str(explicacao or '').strip()[:4000],
        'gramatica': str(gramatica or '').strip()[:4000],
        'dicas': str(dicas or '').strip()[:2500],
        'livro': str(livro or '').strip()[:160],
        'pagina': max(0, int(pagina or 0)),
        'agente': str(agente or '').strip()[:24],
        'criado_em': int(time.time()),
    }
    entradas.insert(0, item)
    _gravar(entradas)
    gerar_pdf(entradas)
    return item


def excluir(eid: str) -> bool:
    entradas = listar()
    novas = [e for e in entradas if e.get('id') != eid]
    if len(novas) == len(entradas):
        return False
    _gravar(novas)
    gerar_pdf(novas)
    return True


def resumo() -> dict:
    entradas = listar()
    pdf = caminho_pdf()
    return {
        'total': len(entradas),
        'tem_pdf': pdf.is_file(),
        'pdf': str(pdf),
        'ultimas': [
            {
                'id': e['id'],
                'trecho': e.get('trecho', '')[:120],
                'traducao': e.get('traducao', '')[:120],
                'livro': e.get('livro', ''),
                'criado_em': e.get('criado_em', 0),
            }
            for e in entradas[:3]
        ],
    }


def _tex_dicionario(entradas: list[dict]) -> str:
    esc = revisao._latex_esc
    blocos = []
    if not entradas:
        blocos.append(
            r'\begin{center}\vspace{2cm}{\large\color{cinza}Nenhum trecho traduzido ainda.}\par\medskip'
            r'{\small Use a ferramenta \textbf{Traduzir} no modo de leitura de PDF para adicionar trechos com explicação e gramática.}\end{center}'
        )
    else:
        for idx, e in enumerate(entradas, start=1):
            data_str = time.strftime('%d/%m/%Y', time.localtime(e.get('criado_em') or time.time()))
            meta_partes = []
            if e.get('livro'):
                meta_partes.append(esc(e['livro']))
            if e.get('pagina') is not None and e.get('livro'):
                meta_partes.append('p. %d' % (int(e['pagina']) + 1))
            meta_partes.append(data_str)
            meta = ' $\\cdot$ '.join(meta_partes)

            partes = [
                r'\noindent\begin{minipage}{\linewidth}',
                r'\vspace{4pt}',
                r'{\color{indigo}\bfseries\small \#%d}\hfill{\footnotesize\color{cinza}%s}\par\vspace{3pt}' % (idx, meta),
                r"{\color{escuro}\emph{``%s''}}\par\vspace{4pt}" % esc(e.get('trecho', '')),
                r'{\color{indigo}\bfseries Tradução: }%s\par' % esc(e.get('traducao', '')),
            ]
            if e.get('explicacao'):
                partes.append(r'\vspace{3pt}{\small\textbf{Vocabulário e explicação: }%s\par}' % esc(e['explicacao']))
            if e.get('gramatica'):
                partes.append(r'\vspace{3pt}{\small\textbf{Gramática: }%s\par}' % esc(e['gramatica']))
            if e.get('dicas'):
                partes.append(r'\vspace{3pt}{\small\color{dica}\textbf{Dica de leitura: }%s\par}' % esc(e['dicas']))
            partes += [
                r'\vspace{6pt}\noindent{\color{linha}\rule{\linewidth}{0.5pt}}\vspace{6pt}',
                r'\end{minipage}\par',
            ]
            blocos.append('\n'.join(partes))

    corpo = '\n'.join(blocos)
    atualizado = time.strftime('%d/%m/%Y às %H:%M')
    return r'''\documentclass[11pt,a4paper]{article}
\input{glyphtounicode}\pdfgentounicode=1
\usepackage[T1]{fontenc}
\usepackage[utf8]{inputenc}
\usepackage{lmodern}
\usepackage[scaled=0.94]{helvet}
\renewcommand{\familydefault}{\sfdefault}
\usepackage{amsmath,amssymb}
\usepackage{xcolor}
\usepackage[margin=2.0cm]{geometry}
\definecolor{indigo}{HTML}{3B49DF}
\definecolor{escuro}{HTML}{1B2028}
\definecolor{cinza}{HTML}{667085}
\definecolor{dica}{HTML}{1E6B52}
\definecolor{linha}{HTML}{D8DEE9}
\setlength{\parindent}{0pt}
\setlength{\parskip}{2pt}
\begin{document}
{\LARGE\bfseries\color{escuro} Dicionário Pessoal de Inglês}\par
\vspace{2pt}
{\small\color{cinza} Trechos traduzidos com vocabulário, gramática e dicas \hfill %(total)d %(rotulo)s $\cdot$ %(data)s}\par
\vspace{6pt}
\noindent{\color{indigo}\rule{\linewidth}{1.4pt}}\par
\vspace{10pt}
%(corpo)s
\end{document}
''' % {
        'total': len(entradas),
        'rotulo': 'trecho' if len(entradas) == 1 else 'trechos',
        'data': esc(atualizado),
        'corpo': corpo,
    }


def _pdf_minimo_fallback(destino: Path, entradas: list[dict]) -> Path:
    """Fallback em Python puro caso o pdflatex não esteja disponível na máquina (gera um PDF válido legível)."""
    linhas_txt = ['Dicionario Pessoal de Ingles - PhysicsTEX', '']
    if not entradas:
        linhas_txt.append('Nenhum trecho traduzido ainda.')
    for idx, e in enumerate(entradas, start=1):
        linhas_txt.append('#%d (%s)' % (idx, e.get('livro') or 'Leitura'))
        linhas_txt.append('EN: ' + e.get('trecho', ''))
        linhas_txt.append('PT: ' + e.get('traducao', ''))
        if e.get('explicacao'):
            linhas_txt.append('Explicacao: ' + e['explicacao'])
        if e.get('gramatica'):
            linhas_txt.append('Gramatica: ' + e['gramatica'])
        if e.get('dicas'):
            linhas_txt.append('Dica: ' + e['dicas'])
        linhas_txt.append('-' * 68)

    # Quebra linhas longas (~86 chars) e pagina a cada 48 linhas
    quebradas: list[str] = []
    for l in linhas_txt:
        if not l:
            quebradas.append('')
            continue
        palavras, atual = l.split(' '), ''
        for w in palavras:
            if len(atual) + len(w) + 1 > 86:
                quebradas.append(atual)
                atual = w
            else:
                atual = (atual + ' ' + w).strip()
        if atual:
            quebradas.append(atual)

    paginas = [quebradas[i:i + 48] for i in range(0, max(1, len(quebradas)), 48)]
    objs: list[bytes] = []

    def add_obj(data: bytes) -> int:
        objs.append(data)
        return len(objs)

    # 1: Catalog, 2: Pages, 3: Font
    add_obj(b'<< /Type /Catalog /Pages 2 0 R >>')
    add_obj(b'')  # placeholder para Pages
    add_obj(b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>')

    page_refs = []
    for pg in paginas:
        comandos = [b'BT /F1 10 Tf 14 TL 48 790 Td']
        for k, linha in enumerate(pg):
            esc_b = revisao._texto_pdf(linha)
            comandos.append((b'T* ' if k else b'') + b'(' + esc_b + b') Tj')
        comandos.append(b'ET')
        stream = b'\n'.join(comandos)
        cid = add_obj(b'<< /Length %d >>\nstream\n' % len(stream) + stream + b'\nendstream')
        pid = add_obj(b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents %d 0 R >>' % cid)
        page_refs.append(b'%d 0 R' % pid)

    objs[1] = b'<< /Type /Pages /Kids [%s] /Count %d >>' % (b' '.join(page_refs), len(page_refs))

    out = bytearray(b'%PDF-1.4\n%\xe2\xe3\xcf\xd3\n')
    offsets = [0]
    for i, data in enumerate(objs, start=1):
        offsets.append(len(out))
        out += ('%d 0 obj\n' % i).encode() + data + b'\nendobj\n'
    xref_pos = len(out)
    out += ('xref\n0 %d\n0000000000 65535 f \n' % (len(objs) + 1)).encode()
    for off in offsets[1:]:
        out += ('%010d 00000 n \n' % off).encode()
    out += ('trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n' % (len(objs) + 1, xref_pos)).encode()
    tmp = destino.with_suffix('.tmp')
    tmp.write_bytes(bytes(out))
    os.replace(tmp, destino)
    return destino


def gerar_pdf(entradas: list[dict] | None = None) -> Path:
    """Gera (ou atualiza) <config>/dicionario/dicionario-pessoal.pdf via pdflatex (com fallback Python puro)."""
    itens = listar() if entradas is None else entradas
    destino = caminho_pdf()
    tex = _tex_dicionario(itens)
    with tempfile.TemporaryDirectory(prefix='ptex-dic-') as tmp:
        arq = Path(tmp) / 'dicionario.tex'
        arq.write_text(tex, encoding='utf-8')
        try:
            subprocess.run(
                ['pdflatex', '-no-shell-escape', '-interaction=nonstopmode', '-halt-on-error', 'dicionario.tex'],
                cwd=tmp, capture_output=True, timeout=90, **plataforma.run_kwargs(),
            )
            pdf = Path(tmp) / 'dicionario.pdf'
            if pdf.is_file() and pdf.stat().st_size > 200:
                tmp_dest = destino.with_suffix('.tmp')
                tmp_dest.write_bytes(pdf.read_bytes())
                os.replace(tmp_dest, destino)
                return destino
        except (OSError, subprocess.TimeoutExpired):
            pass
    return _pdf_minimo_fallback(destino, itens)
