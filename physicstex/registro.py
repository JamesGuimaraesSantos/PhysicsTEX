"""Leitura do .log (e do .blg) do LaTeX: erros, avisos e caixas com arquivo e linha.

A compilação roda com -file-line-error e max_print_line enorme, então cada
mensagem ocupa uma linha só. Para os avisos ("on input line N") o arquivo vem
da pilha de parênteses que o TeX escreve ao abrir e fechar cada arquivo.
"""
import os
import re
from pathlib import Path

EXT = r'(?:tex|sty|cls|bib|ltx|dtx|def|cfg|clo|bbx|cbx|lbx|tikz|pgf|fd|ldf|lua|cnf|bst|ins|aux|bbl|toc|out|nav|snm|lof|lot|ind)'
RE_ERRO_ARQ = re.compile(r'^(?P<arq>.+?\.' + EXT + r'):(?P<linha>\d+): (?P<msg>.*)$')
RE_ERRO = re.compile(r'^! (?P<msg>.+)$')
RE_L = re.compile(r'^l\.(?P<linha>\d+)(?: (?P<resto>.*))?$')
RE_AVISO = re.compile(
    r'^(?:(?P<origem>(?:Class|Package) [\w.@-]+|LaTeX(?: Font)?|LaTeX3|pdfTeX|Font|Babel)\s+)?'
    r'(?:Warning|warning)(?:\s*\([^)]*\))?: (?P<msg>.*)$')
RE_CONTINUA = re.compile(r'^\((?P<origem>[\w.@ -]+)\)\s+(?P<msg>.*)$')
RE_LINHA_ENTRADA = re.compile(r'\s*on input line (\d+)\.?')
RE_CAIXA = re.compile(r'^(?P<msg>(?:Over|Under)full \\[hv]box \([^)]*\))(?P<resto>.*)$')
RE_LINHAS = re.compile(r'at lines? (\d+)(?:--(\d+))?')
RE_EXT = re.compile(r'\.[A-Za-z0-9]{1,8}(?=$|[\s)\[\]{}<>,;:\'"])')

IGNORAR_AVISOS = (
    'There were undefined references', 'There were multiply-defined labels',
    'Label(s) may have changed', 'Rerun to get', 'has changed. Rerun', 'Please (re)run',
    'Please rerun', 'There were undefined citations', 'Unused global option',
    'Writing or overwriting file', 'Tab has been converted', 'not supported for command \\fa@naming',
)

# Explicações curtas em português para os erros mais comuns.
DICAS = [
    (r'Undefined control sequence', 'Comando não definido: confira a grafia ou se falta carregar o pacote dele.'),
    (r'Missing \$ inserted', 'Faltou um $: há um comando de matemática fora do modo matemático (ou um $ sobrando).'),
    (r'LaTeX Error: Environment (\S+) undefined', 'O ambiente {0} não existe: confira o nome ou o pacote que o define.'),
    (r'File `([^\']+\.(?:sty|cls))\' not found', 'O pacote {0} não está instalado neste computador (ou o nome está errado).'),
    (r'LaTeX Error: File `([^\']+)\' not found', 'Arquivo {0} não encontrado: confira o nome e a pasta.'),
    (r'File `([^\']+)\' not found', 'Arquivo {0} não encontrado: confira o nome e a pasta.'),
    (r"I can't find file `([^']+)'", 'Arquivo {0} não encontrado: confira o caminho do \\input/\\include.'),
    (r'\\begin\{(\S+?)\} on input line (\d+) ended by \\end\{(\S+?)\}', 'O \\begin{{{0}}} (linha {1}) foi fechado com \\end{{{2}}}.'),
    (r'Missing \} inserted', 'Falta fechar uma chave }.'),
    (r'Missing \{ inserted', 'Falta abrir uma chave {.'),
    (r"Too many \}'s", 'Há uma chave } sobrando.'),
    (r'Extra \}, or forgotten', 'Há uma chave } sobrando (ou falta um \\end/um $).'),
    (r'Extra alignment tab', 'Colunas demais nesta linha da tabela/alinhamento (& sobrando).'),
    (r'Misplaced alignment tab', 'Um & fora de tabela/align. Para o símbolo use \\&.'),
    (r'Double subscript', 'Dois índices seguidos: use chaves, como x_{a_b}.'),
    (r'Double superscript', 'Dois expoentes seguidos: use chaves, como x^{a^b}.'),
    (r'Paragraph ended before (\S+) was complete', 'Linha em branco dentro do argumento de {0} (ou falta fechar uma chave).'),
    (r'Runaway argument', 'Argumento sem fim: provavelmente falta fechar uma chave.'),
    (r'Missing number', 'Esperava um número (ou uma medida) aqui.'),
    (r'Illegal unit of measure', 'Unidade de medida inválida: use pt, cm, mm, em, \\textwidth...'),
    (r'Missing \\begin\{document\}', 'Há texto antes do \\begin{document}.'),
    (r"Can be used only in preamble", 'Este comando só pode ficar no preâmbulo (antes do \\begin{document}).'),
    (r'Option clash for package (\S+)', 'O pacote {0} foi carregado duas vezes com opções diferentes.'),
    (r'Command (\S+) already defined', 'O comando {0} já existe: use \\renewcommand ou outro nome.'),
    (r"There's no line here to end", '\\\\ sem linha para terminar (por exemplo, logo após uma linha em branco).'),
    (r'Lonely \\item', '\\item fora de itemize/enumerate/description.'),
    (r'Something\'s wrong--perhaps a missing \\item', 'Lista sem \\item (ou \\item fora de lista).'),
    (r'Display math should end with \$\$', 'Fórmula aberta com $$ e não fechada direito.'),
    (r'Bad math environment delimiter', 'Delimitador de fórmula errado: \\[ e \\] ou \\( e \\) trocados ou aninhados.'),
    (r'Emergency stop', 'A compilação parou de vez (normalmente por causa do erro acima).'),
    (r'Undefined color', 'Cor não definida: confira o nome no \\definecolor.'),
    (r"Reference [`']([^']+)' on page \S+ undefined", 'Referência {0} sem \\label correspondente.'),
    (r"Citation [`']([^']+)' on page \S+ undefined", 'Citação {0} não encontrada na bibliografia.'),
    (r"Label [`']([^']+)' multiply defined", 'O rótulo {0} foi definido mais de uma vez.'),
    (r'Font shape .* undefined', 'Variante de fonte inexistente; o LaTeX usou outra no lugar.'),
]
DICAS = [(re.compile(p), t) for p, t in DICAS]


def dica(msg):
    for padrao, texto in DICAS:
        m = padrao.search(msg)
        if m:
            try:
                return texto.format(*m.groups())
            except (IndexError, KeyError):
                return texto
    return ''


class _Pilha:
    """Pilha de arquivos abertos, reconstruída dos parênteses do log."""

    def __init__(self, base):
        self.base = Path(base)
        self.itens = []
        self._existe = {}

    def atual(self):
        for item in reversed(self.itens):
            if item:
                return item
        return None

    def _arquivo(self, texto):
        """Maior prefixo de `texto` que termina numa extensão e existe no disco."""
        candidatos = [m.end() for m in RE_EXT.finditer(texto)]
        for fim in reversed(candidatos):
            nome = texto[:fim]
            if nome in self._existe:
                achado = self._existe[nome]
            else:
                p = Path(nome) if os.path.isabs(nome) else self.base / nome
                achado = os.path.normpath(str(p)) if p.is_file() else None
                self._existe[nome] = achado
            if achado:
                return achado, fim
        return None, 0

    def consumir(self, linha):
        i, n = 0, len(linha)
        while i < n:
            c = linha[i]
            if c == '(':
                resto = linha[i + 1:]
                corte = len(resto)
                for sep in '()':
                    j = resto.find(sep)
                    if j != -1:
                        corte = min(corte, j)
                arquivo, fim = self._arquivo(resto[:corte]) if corte else (None, 0)
                self.itens.append(arquivo)
                i += 1 + fim
                continue
            if c == ')' and self.itens:
                self.itens.pop()
            i += 1


def _normal(arquivo, base):
    p = Path(arquivo)
    if not p.is_absolute():
        p = Path(base) / p
    return os.path.normpath(str(p))


def ler_log(texto, base, mostrar_caixas=False, mostrar_avisos=True):
    """Devolve a lista de problemas do log. `base` é a pasta onde o TeX rodou."""
    problemas = []
    linhas = texto.splitlines()
    pilha = _Pilha(base)
    pular_caixa = False
    i = 0
    while i < len(linhas):
        linha = linhas[i]
        atual = pilha.atual()

        if pular_caixa:                       # conteúdo impresso de uma caixa cheia
            if not linha.strip():
                pular_caixa = False
            i += 1
            continue

        m = RE_ERRO_ARQ.match(linha)
        m2 = None if m else RE_ERRO.match(linha)
        if m or m2:
            msg = (m or m2).group('msg').strip()
            arquivo = _normal(m.group('arq'), base) if m else atual
            num = int(m.group('linha')) if m else None
            detalhe, trecho, j = [], '', i + 1
            while j < len(linhas) and j < i + 14:
                ml = RE_L.match(linhas[j])
                if ml:
                    if num is None:
                        num = int(ml.group('linha'))
                    trecho = (ml.group('resto') or '').rstrip()
                    if j + 1 < len(linhas) and linhas[j + 1].strip():
                        trecho += ' ⟨aqui⟩ ' + linhas[j + 1].strip()
                    j += 1
                    break
                if RE_ERRO_ARQ.match(linhas[j]) or RE_ERRO.match(linhas[j]):
                    break
                t = linhas[j].strip()
                if t and not t.startswith(('See the LaTeX manual', 'Type  H <return>', '...')):
                    detalhe.append(t)
                j += 1
            if msg.startswith('==> Fatal error occurred'):
                i = j
                continue
            if 'Undefined control sequence' in msg and trecho:
                cs = re.findall(r'\\[A-Za-z@]+\*?|\\.', trecho.split(' ⟨aqui⟩ ')[0])
                if cs:
                    msg = 'Undefined control sequence %s' % cs[-1]
            problemas.append({
                'tipo': 'erro', 'arquivo': arquivo, 'linha': num, 'mensagem': msg,
                'detalhe': '\n'.join(detalhe[:6]), 'trecho': trecho, 'dica': dica(msg),
            })
            pilha.consumir(linha)
            i = j if j > i + 1 else i + 1
            continue

        ma = RE_AVISO.match(linha)
        if ma and mostrar_avisos:
            origem = (ma.group('origem') or 'LaTeX').replace('Package ', '').replace('Class ', '')
            partes = [ma.group('msg').strip()]
            j = i + 1
            while j < len(linhas):
                mc = RE_CONTINUA.match(linhas[j])
                if not mc:
                    break
                partes.append(mc.group('msg').strip())
                j += 1
            msg = ' '.join(partes)
            num = None
            ml = RE_LINHA_ENTRADA.search(msg)
            if ml:
                num = int(ml.group(1))
                msg = RE_LINHA_ENTRADA.sub('', msg).rstrip(' .') + '.'
            if not any(t in msg for t in IGNORAR_AVISOS):
                problemas.append({
                    'tipo': 'aviso', 'arquivo': atual, 'linha': num, 'mensagem': msg,
                    'origem': origem, 'dica': dica(msg),
                })
            for k in range(i, j):
                pilha.consumir(linhas[k])
            i = j
            continue

        mb = RE_CAIXA.match(linha)
        if mb:
            pular_caixa = True
            if mostrar_caixas:
                nums = RE_LINHAS.search(mb.group('resto'))
                problemas.append({
                    'tipo': 'caixa', 'arquivo': atual, 'linha': int(nums.group(1)) if nums else None,
                    'mensagem': mb.group('msg'), 'dica': '',
                })
            i += 1
            continue

        pilha.consumir(linha)
        i += 1

    return _sem_repetidos(problemas)


def _sem_repetidos(problemas):
    vistos, saida = set(), []
    tem_erro_real = any(p['tipo'] == 'erro' and 'Emergency stop' not in p['mensagem'] for p in problemas)
    for p in problemas:
        if tem_erro_real and p['tipo'] == 'erro' and 'Emergency stop' in p['mensagem']:
            continue
        chave = (p['tipo'], p['arquivo'], p['linha'], p['mensagem'])
        if chave in vistos:
            continue
        vistos.add(chave)
        saida.append(p)
    return saida


RE_BLG_LINHA = re.compile(r'^(?P<msg>.*?)---line (?P<linha>\d+) of file (?P<arq>.+)$')
RE_BLG_SEM_ENTRADA = re.compile(r'^Warning--I didn\'t find a database entry for "(?P<chave>[^"]+)"')
RE_BLG_AVISO = re.compile(r'^Warning--(?P<msg>.*?)(?: in (?P<chave>\S+))?$')
RE_BIBER = re.compile(r'^\[\d+\] (?:[\w:]+> )?(?P<nivel>WARN|ERROR) - (?P<msg>.*)$')


def ler_blg(texto, base, achar_citacao=None, achar_entrada=None):
    """Problemas do BibTeX/Biber. Os achar_* localizam a chave nos .tex/.bib."""
    problemas = []
    linhas = texto.splitlines()
    for idx, linha in enumerate(linhas):
        m = RE_BLG_LINHA.match(linha)
        if m:
            msg = m.group('msg').strip() or (linhas[idx - 1].strip() if idx else '')
            problemas.append({'tipo': 'erro', 'arquivo': _normal(m.group('arq'), base),
                              'linha': int(m.group('linha')), 'mensagem': 'BibTeX: ' + msg, 'dica': ''})
            continue
        m = RE_BLG_SEM_ENTRADA.match(linha)
        if m:
            chave = m.group('chave')
            onde = achar_citacao(chave) if achar_citacao else (None, None)
            problemas.append({'tipo': 'aviso', 'arquivo': onde[0], 'linha': onde[1],
                              'mensagem': 'Citação "%s" não existe no arquivo .bib.' % chave, 'origem': 'BibTeX', 'dica': ''})
            continue
        if linha.startswith(("I couldn't open", 'I found no')):
            problemas.append({'tipo': 'erro', 'arquivo': None, 'linha': None,
                              'mensagem': 'BibTeX: ' + linha.split('---')[0].strip(), 'dica': ''})
            continue
        m = RE_BLG_AVISO.match(linha)
        if m:
            chave = m.group('chave')
            onde = achar_entrada(chave) if (chave and achar_entrada) else (None, None)
            problemas.append({'tipo': 'aviso', 'arquivo': onde[0], 'linha': onde[1],
                              'mensagem': 'BibTeX: ' + linha[len('Warning--'):], 'origem': 'BibTeX', 'dica': ''})
            continue
        m = RE_BIBER.match(linha)
        if m:
            problemas.append({'tipo': 'erro' if m.group('nivel') == 'ERROR' else 'aviso', 'arquivo': None, 'linha': None,
                              'mensagem': 'Biber: ' + m.group('msg'), 'origem': 'Biber', 'dica': ''})
    return problemas
