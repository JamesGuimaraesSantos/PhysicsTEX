"""Compilação com latexmk numa pasta de cache (o projeto fica limpo: só o PDF).

Cada documento raiz tem sua pasta em ~/.cache/physicstex/compilacoes/. Quando a
compilação dá certo, o PDF é copiado para o lado do .tex e para `visor.pdf`
(com o `visor.synctex.gz`), que é o que o leitor mostra e o SyncTeX consulta.
Assim o PDF da tela e o SyncTeX sempre correspondem à última versão boa.
"""
import os
import re
import shutil
import signal
import subprocess
import threading
import time
from pathlib import Path

from . import locais, plataforma, registro

MOTORES = {'pdflatex': '-pdf', 'xelatex': '-xelatex', 'lualatex': '-lualatex'}
RE_MAGICO = re.compile(r'^\s*%\s*!\s*TEX\s+(?:TS-)?program\s*=\s*(\w+)', re.I | re.M)
RE_RAIZ = re.compile(r'^\s*%\s*!\s*TEX\s+root\s*=\s*(.+?)\s*$', re.I | re.M)
RE_DOCCLASS = re.compile(r'^[^%\n]*\\documentclass', re.M)
RE_ETAPA = re.compile(r"(?:Run number (\d+) of rule '([^']+)'|applying rule '([^']+)')")
LIMITE_SEGUNDOS = 600


def pasta_de(raiz):
    p = locais.pasta_cache() / 'compilacoes' / locais.chave(raiz)
    p.mkdir(parents=True, exist_ok=True)
    return p


def cabecalho(caminho, tamanho=6000):
    try:
        with open(caminho, 'r', encoding='utf-8', errors='replace') as f:
            return f.read(tamanho)
    except OSError:
        return ''


def raiz_de(arquivo, principal):
    """Documento a compilar quando `arquivo` é salvo: % !TeX root, ele mesmo (se tem
    \\documentclass) ou o principal do projeto."""
    arquivo = Path(arquivo)
    if arquivo.suffix.lower() == '.tex' and arquivo.is_file():
        texto = cabecalho(arquivo, 200000)
        m = RE_RAIZ.search(texto[:4000])
        if m:
            alvo = (arquivo.parent / m.group(1)).resolve()
            if alvo.suffix == '':
                alvo = alvo.with_suffix('.tex')
            if alvo.is_file():
                return alvo
        if RE_DOCCLASS.search(texto):
            return arquivo
    return Path(principal) if principal else None


def motor_de(raiz, escolhido='auto'):
    if escolhido in MOTORES:
        return escolhido
    texto = cabecalho(raiz, 20000)
    m = RE_MAGICO.search(texto[:3000])
    if m and m.group(1).lower() in MOTORES:
        return m.group(1).lower()
    if re.search(r'^[^%\n]*\\usepackage(\[[^\]]*\])?\{[^}]*\b(fontspec|unicode-math|polyglossia)\b', texto, re.M):
        return 'xelatex'
    return 'pdflatex'


class Compilador:
    """Uma compilação por vez; um pedido novo interrompe o que estiver rodando."""

    def __init__(self, emitir):
        self.emitir = emitir
        self._lock = threading.Lock()
        self._run_lock = threading.Lock()
        self._proc = None
        self._geracao = 0
        self._cancelado = False
        self.versoes = {}       # raiz -> contador do PDF do visor
        self.ao_sucesso = None  # (projeto, raiz relativa): chamado depois de cada compilação que deu certo (histórico)
        self.rodando = None

    def parar(self):
        with self._lock:
            self._geracao += 1
            self._cancelado = True
            proc = self._proc
        self._matar(proc)

    @staticmethod
    def _matar(proc):
        plataforma.matar_arvore(proc, espera=3)

    def compilar(self, raiz, projeto, opcoes):
        with self._lock:
            self._geracao += 1
            self._cancelado = False
            geracao = self._geracao
            anterior = self._proc
        threading.Thread(target=self._rodar, args=(Path(raiz), Path(projeto), dict(opcoes), geracao, anterior),
                         daemon=True, name='ptex-compilacao').start()

    def _rodar(self, raiz, projeto, opcoes, geracao, anterior):
        self._matar(anterior)
        with self._run_lock:
            with self._lock:
                if geracao != self._geracao:
                    return
                if self._proc is not None:
                    sobra = self._proc
                else:
                    sobra = None
            if sobra is not None:
                self._matar(sobra)
            with self._lock:
                if geracao != self._geracao:
                    return
            rel = os.path.relpath(raiz, projeto).replace(os.sep, '/')
            pasta = pasta_de(raiz)
            motor = motor_de(raiz, opcoes.get('motor', 'auto'))
            alvo_tex = ('./' + raiz.name) if raiz.name.startswith('-') else raiz.name
            cmd = ['latexmk', MOTORES[motor], '-interaction=nonstopmode', '-file-line-error', '-synctex=1',
                   '-outdir=' + str(pasta), alvo_tex]
            if opcoes.get('shell_escape'):
                cmd.insert(2, '-shell-escape')
            if opcoes.get('forcar'):
                cmd.insert(1, '-g')         # do zero, mesmo sem arquivo mudado (depois de instalar um pacote, por exemplo)
            amb = dict(os.environ, max_print_line='10000', error_line='254', half_error_line='238')
            inicio = time.monotonic()
            self.rodando = rel
            self.emitir('compilacao', {'estado': 'iniciada', 'raiz': rel, 'motor': motor, 'geracao': geracao})
            saida = []
            relogio = None
            proc = None
            try:
                try:
                    proc = subprocess.Popen(cmd, cwd=str(raiz.parent), env=amb, stdout=subprocess.PIPE,
                                            stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL,
                                            text=True, errors='replace', **plataforma.popen_kwargs(nova_sessao=True))
                except FileNotFoundError:
                    self.rodando = None
                    self.emitir('compilacao', {'estado': 'erro', 'raiz': rel, 'duracao': 0, 'falta': 'latexmk', 'geracao': geracao, 'problemas': [{
                        'tipo': 'erro', 'arquivo': None, 'linha': None, 'dica': 'Abra as Configurações → Dependências para instalar.',
                        'mensagem': 'O latexmk não está instalado.'}]})
                    return
                with self._lock:
                    if geracao != self._geracao:
                        self._matar(proc)
                        return
                    self._proc = proc
                expirou = threading.Event()
                def _timeout():
                    expirou.set()
                    self._matar(proc)
                relogio = threading.Timer(LIMITE_SEGUNDOS, _timeout)
                relogio.daemon = True
                relogio.start()
                etapa_anterior = None
                for linha in proc.stdout:
                    saida.append(linha)
                    m = RE_ETAPA.search(linha)
                    if m:
                        regra = (m.group(2) or m.group(3) or '').split()[-1]
                        etapa = (regra, m.group(1))
                        if etapa != etapa_anterior:
                            etapa_anterior = etapa
                            with self._lock:
                                ainda_atual = geracao == self._geracao
                            if ainda_atual:
                                self.emitir('compilacao', {'estado': 'rodando', 'raiz': rel, 'etapa': regra, 'passagem': int(m.group(1) or 1), 'geracao': geracao})
                proc.stdout.close()
                rc = proc.wait()
                relogio.cancel()
                with self._lock:
                    atual = geracao == self._geracao
                    cancelado = self._cancelado or expirou.is_set()
                    if self._proc is proc:
                        self._proc = None
                if not atual:
                    if cancelado:
                        self.rodando = None
                        self.emitir('compilacao', {'estado': 'cancelada', 'raiz': rel, 'duracao': round(time.monotonic() - inicio, 2), 'geracao': geracao})
                    return                          # outra compilação já começou; esta não informa nada
                self.rodando = None
                duracao = round(time.monotonic() - inicio, 2)
                if rc < 0 or cancelado:
                    self.emitir('compilacao', {'estado': 'cancelada', 'raiz': rel, 'duracao': duracao, 'geracao': geracao})
                    return
                problemas = self._problemas(raiz, projeto, pasta, opcoes, saida, rc)
                erros = [p for p in problemas if p['tipo'] == 'erro']
                pdf = pasta / (raiz.stem + '.pdf')
                sucesso = rc == 0 and not erros and pdf.is_file()
                atualizou = False
                if pdf.is_file() and (sucesso or opcoes.get('pdf_com_erros')):
                    novo = pdf.stat().st_mtime_ns
                    if novo != getattr(self, '_ultimo_' + locais.chave(raiz), None):
                        self._copiar(pdf, pasta / 'visor.pdf')
                        sync = pasta / (raiz.stem + '.synctex.gz')
                        if sync.is_file():
                            self._copiar(sync, pasta / 'visor.synctex.gz')
                        setattr(self, '_ultimo_' + locais.chave(raiz), novo)
                        self.versoes[str(raiz)] = self.versoes.get(str(raiz), 0) + 1
                        atualizou = True
                if sucesso and opcoes.get('pdf_na_pasta', True):
                    try:
                        self._copiar(pdf, raiz.with_suffix('.pdf'))
                    except OSError as erro:
                        problemas.append({'tipo': 'aviso', 'arquivo': None, 'linha': None, 'dica': '',
                                          'mensagem': 'Não consegui copiar o PDF para a pasta do projeto: %s' % erro})
                if sucesso and self.ao_sucesso:
                    try:
                        self.ao_sucesso(projeto, rel)
                    except Exception:                   # o histórico nunca atrapalha a compilação
                        pass
                self.emitir('compilacao', {
                    'estado': 'ok' if sucesso else 'erro', 'raiz': rel, 'duracao': duracao, 'motor': motor,
                    'problemas': [self._relativo(p, projeto) for p in problemas],
                    'pdf': atualizou, 'versao': self.versoes.get(str(raiz), 0),
                    'saida': ''.join(saida[-400:]), 'geracao': geracao,
                })
            except Exception as erro:
                if relogio:
                    relogio.cancel()
                with self._lock:
                    atual = geracao == self._geracao
                    if proc is not None and self._proc is proc:
                        self._proc = None
                if atual:
                    self.rodando = None
                    self.emitir('compilacao', {
                        'estado': 'erro', 'raiz': rel, 'duracao': round(time.monotonic() - inicio, 2),
                        'motor': motor, 'geracao': geracao,
                        'problemas': [{'tipo': 'erro', 'arquivo': None, 'linha': None, 'dica': '',
                                       'mensagem': 'Erro interno na compilação: %s' % erro}],
                        'pdf': False, 'versao': self.versoes.get(str(raiz), 0),
                        'saida': ''.join(saida[-400:]),
                    })

    @staticmethod
    def _copiar(de, para):
        tmp = Path(str(para) + '.ptex-tmp')
        shutil.copyfile(de, tmp)
        for tentativa in range(5):
            try:
                os.replace(tmp, para)
                return
            except PermissionError:
                if tentativa == 4:
                    tmp.unlink(missing_ok=True)
                    raise
                time.sleep(0.15)

    def _problemas(self, raiz, projeto, pasta, opcoes, saida, rc):
        log = pasta / (raiz.stem + '.log')
        problemas = []
        if log.is_file():
            texto = log.read_text(encoding='utf-8', errors='replace')
            problemas = registro.ler_log(texto, raiz.parent, opcoes.get('mostrar_caixas', False),
                                         opcoes.get('mostrar_avisos', True))
        blg = pasta / (raiz.stem + '.blg')
        if blg.is_file() and blg.stat().st_mtime >= (log.stat().st_mtime - 600 if log.is_file() else 0):
            problemas += registro.ler_blg(blg.read_text(encoding='utf-8', errors='replace'), raiz.parent,
                                          lambda k: achar(projeto, r'\\\w*cite\w*\*?(?:\[[^\]]*\])*\{[^}]*\b' + re.escape(k) + r'\b', ('.tex',)),
                                          lambda k: achar(projeto, r'@\w+\s*\{\s*' + re.escape(k) + r'\s*,', ('.bib',)))
        # arquivo do TeX que falta e que um item das dependências traz (ex.: libertinus.sty): o painel oferece instalar
        from . import dependencias
        for p in problemas:
            m = re.search(r"File `([^']+)' not found", p.get('mensagem') or '')
            sugestao = m and dependencias.instalar_sugerido(m.group(1))
            if sugestao:
                p['instalar'] = sugestao
                p['dica'] = 'O arquivo %s vem de um pacote do TeX que não está instalado: use o botão Instalar no topo.' % m.group(1)
        erros = [p for p in problemas if p['tipo'] == 'erro']
        if erros:
            # Com erro, o latexmk para na primeira passagem: referências e citações
            # ainda não resolvidas não são problemas de verdade.
            problemas = [p for p in problemas if p['tipo'] == 'erro' or not re.search(
                r'(Reference|Citation) .* undefined|Empty bibliography|There were undefined', p['mensagem'])]
        if rc != 0 and not erros:
            texto = ''.join(saida)
            falha = re.findall(r'^(?:Latexmk: |\S+: )?(.*(?:failed|Error|error|not found|Missing).*)$', texto, re.M)
            msg = falha[-1].strip() if falha else 'A compilação falhou (código %d).' % rc
            problemas.insert(0, {'tipo': 'erro', 'arquivo': None, 'linha': None, 'mensagem': msg,
                                 'dica': 'Veja a saída completa da compilação para mais detalhes.'})
        return problemas

    @staticmethod
    def _relativo(p, projeto):
        p = dict(p)
        if p.get('arquivo'):
            try:
                rel = os.path.relpath(p['arquivo'], projeto)
            except ValueError:
                rel = None
            if rel and not rel.startswith('..'):
                p['arquivo'] = rel.replace(os.sep, '/')
                p['externo'] = False
            else:
                p['externo'] = True
        return p


def achar(projeto, padrao, extensoes):
    """Primeira ocorrência de `padrao` nos arquivos do projeto: (caminho, linha)."""
    rx = re.compile(padrao)
    for base, pastas, arquivos in os.walk(projeto):
        pastas[:] = [p for p in pastas if not p.startswith('.')]
        for nome in sorted(arquivos):
            if not nome.endswith(extensoes):
                continue
            caminho = os.path.join(base, nome)
            try:
                with open(caminho, encoding='utf-8', errors='replace') as f:
                    for n, linha in enumerate(f, 1):
                        if rx.search(linha.split('%')[0] if nome.endswith('.tex') else linha):
                            return caminho, n
            except OSError:
                continue
    return None, None


def limpar(raiz):
    pasta = locais.pasta_cache() / 'compilacoes' / locais.chave(raiz)
    shutil.rmtree(pasta, ignore_errors=True)
