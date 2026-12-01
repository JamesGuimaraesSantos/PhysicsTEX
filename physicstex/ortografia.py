"""Corretor ortográfico, parte 2: idioma do documento, dicionários e verificação.

A página manda as palavras de texto do .tex (ela já separou comandos, matemática etc.); aqui cada palavra é
conferida nos dicionários do sistema (libenchant, num processo auxiliar), numa lista de termos de física que
vem com o PhysicsTEX e no dicionário do usuário (~/.config/physicstex/dicionario.txt, uma palavra por linha).
"""
import json
import os
import queue
import re
import select
import subprocess
import sys
import threading
import unicodedata
from pathlib import Path

from . import plataforma

AUX = Path(__file__).with_name('corretor_aux.py')
FISICA = Path(__file__).resolve().parent.parent / 'dados' / 'ortografia' / 'fisica.txt'

# nomes de idioma do babel/polyglossia -> dicionário
IDIOMAS = {
    'brazil': 'pt_BR', 'brazilian': 'pt_BR', 'portuges': 'pt_BR', 'portuguese': 'pt_BR', 'portugues': 'pt_BR',
    'english': 'en_US', 'american': 'en_US', 'usenglish': 'en_US', 'canadian': 'en_US', 'australian': 'en_US',
    'newzealand': 'en_US', 'british': 'en_GB', 'ukenglish': 'en_GB',
}
NOMES = {'pt_BR': 'Português (Brasil)', 'en_US': 'Inglês (EUA)', 'en_GB': 'Inglês (Reino Unido)'}
LIMITE_PALAVRAS = 60000
# pronomes depois do hífen (obtemo-las, calculá-lo, fazê-la): vale se o verbo existir
ENCLITICOS = {'lo', 'la', 'los', 'las', 'o', 'a', 'os', 'as', 'no', 'na', 'nos', 'nas', 'se', 'me', 'te', 'vos',
              'lhe', 'lhes'}
SEM_ACENTO = str.maketrans('áéíóúâêôàã', 'aeiouaeoaa')


def _verbos(parte):
    """Como o verbo pode ter sido escrito antes do pronome: obtemo(s), calculá → calcular, fazê → fazer, pô → pôr."""
    base = parte.translate(SEM_ACENTO)
    return [parte, parte + 's', parte + 'r', parte + 'z', base + 'r']


def detectar_idioma(cabecalho):
    """Idioma principal pelo preâmbulo: polyglossia, \\usepackage[...]{babel} (o último idioma é o principal)
    ou as opções do \\documentclass. Sem nada disso: português."""
    texto = re.sub(r'(?<!\\)%.*', '', cabecalho)
    m = re.search(r'\\set(?:default|main)language\s*(?:\[[^\]]*\])?\s*\{\s*(\w+)\s*\}', texto)
    if m and m.group(1).lower() in IDIOMAS:
        return IDIOMAS[m.group(1).lower()]
    m = re.search(r'\\usepackage\s*(?:\[([^\]]*)\])?\s*\{[^}]*\bbabel\b[^}]*\}', texto)
    if m:
        opcoes = m.group(1) or ''
        principal = re.search(r'main\s*=\s*(\w+)', opcoes)
        if principal and principal.group(1).lower() in IDIOMAS:
            return IDIOMAS[principal.group(1).lower()]
        langs = [o.strip().lower() for o in opcoes.split(',') if o.strip().lower() in IDIOMAS]
        if not langs:
            dc = re.search(r'\\documentclass\s*\[([^\]]*)\]', texto)
            langs = [o.strip().lower() for o in (dc.group(1).split(',') if dc else []) if o.strip().lower() in IDIOMAS]
        if langs:
            return IDIOMAS[langs[-1]]
    return 'pt_BR'


def normalizar(p):
    return unicodedata.normalize('NFC', str(p)).replace('’', "'")[:80]


def _ler_lista(arquivo):
    try:
        linhas = arquivo.read_text(encoding='utf-8').splitlines()
    except OSError:
        return set()
    return {normalizar(l.strip()) for l in linhas if l.strip() and not l.lstrip().startswith('#')}


class Corretor:
    def __init__(self, pasta_config):
        self._arq_usuario = Path(pasta_config) / 'dicionario.txt'
        self._lock = threading.Lock()
        self._proc = None
        self._fila = None
        self._cache = {}            # dicionário -> {palavra: True se errada}
        self._existe = {}
        self._listas = {}           # arquivo -> (mtime, conjunto)
        self._idiomas = {}          # raiz -> (mtime, idioma)

    # ------------------------------------------------------------ processo auxiliar
    def _matar(self):
        if self._proc:
            try:
                self._proc.kill()
                self._proc.wait(timeout=2)
            except (OSError, subprocess.SubprocessError):
                pass
            for f in (self._proc.stdin, self._proc.stdout):
                try:
                    f.close()
                except OSError:
                    pass
        self._proc = None
        self._fila = None

    @staticmethod
    def _leitor_stdout(stdout, fila):
        try:
            for linha in stdout:
                fila.put(linha)
        except OSError:
            pass
        finally:
            fila.put('')

    def _aux(self, pedido):
        """Manda um pedido ao processo auxiliar (com o lock na mão). None se não deu."""
        for _tentativa in range(2):
            if self._proc is None or self._proc.poll() is not None:
                try:
                    self._proc = subprocess.Popen(
                        [sys.executable, '-I', str(AUX)], stdin=subprocess.PIPE,
                        stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True,
                        encoding='utf-8', bufsize=1, **plataforma.popen_kwargs(),
                    )
                    if plataforma.WINDOWS:
                        self._fila = queue.Queue()
                        threading.Thread(
                            target=self._leitor_stdout, args=(self._proc.stdout, self._fila),
                            daemon=True, name='ptex-corretor',
                        ).start()
                except OSError:
                    self._proc = None
                    self._fila = None
                    return None
            try:
                self._proc.stdin.write(json.dumps(pedido, ensure_ascii=False) + '\n')
                self._proc.stdin.flush()
                if plataforma.WINDOWS:
                    try:
                        linha = self._fila.get(timeout=20)
                    except queue.Empty:
                        linha = ''
                else:
                    pronto, _, _ = select.select([self._proc.stdout], [], [], 20)
                    linha = self._proc.stdout.readline() if pronto else ''
                if linha:
                    resposta = json.loads(linha)
                    return None if 'erro' in resposta else resposta.get('r')
            except (OSError, ValueError):
                pass
            self._matar()                  # travou ou caiu: o próximo pedido começa um processo novo
        return None

    def reiniciar(self):
        """Depois de instalar dicionários: o processo novo enxerga os que chegaram."""
        with self._lock:
            self._matar()
            self._cache.clear()
            self._existe.clear()

    def fechar(self):
        with self._lock:
            self._matar()

    def disponivel(self, dic):
        if 'corretor' in os.environ.get('PHYSICSTEX_SIMULAR_FALTA', '').split(','):
            return False                   # teste: finge que os dicionários não estão instalados
        with self._lock:
            if dic not in self._existe:
                r = self._aux({'op': 'existe', 'd': dic})
                if r is None:
                    return False           # sem libenchant ou o auxiliar não subiu: tenta de novo depois
                self._existe[dic] = bool(r)
            return self._existe[dic]

    # ------------------------------------------------------------ listas de palavras
    def _lista(self, arquivo):
        try:
            mtime = arquivo.stat().st_mtime
        except OSError:
            return set()
        guardado = self._listas.get(arquivo)
        if not guardado or guardado[0] != mtime:
            guardado = (mtime, _ler_lista(arquivo))
            self._listas[arquivo] = guardado
        return guardado[1]

    def _conhecida(self, p):
        """Está na lista de física ou no dicionário do usuário? Entrada em minúsculas aceita a palavra com a
        primeira letra maiúscula (começo de frase); entrada com maiúscula (nomes) só do jeito que está."""
        listas = (self._lista(FISICA), self._lista(self._arq_usuario))
        for lista in listas:
            if p in lista or (p[:1].isupper() and (p[:1].lower() + p[1:]) in lista):
                return True
        return False

    def usuario(self):
        return sorted(self._lista(self._arq_usuario), key=str.casefold)

    def adicionar(self, palavra):
        p = normalizar(palavra).strip()
        if not p or '\n' in p or p in self._lista(self._arq_usuario):
            return self.usuario()
        with self._lock:
            self._arq_usuario.parent.mkdir(parents=True, exist_ok=True)
            atual = self._arq_usuario.read_text(encoding='utf-8') if self._arq_usuario.exists() else ''
            if atual and not atual.endswith('\n'):
                atual += '\n'
            self._arq_usuario.write_text(atual + p + '\n', encoding='utf-8')
        return self.usuario()

    def remover(self, palavra):
        p = normalizar(palavra).strip()
        with self._lock:
            if self._arq_usuario.exists():
                linhas = self._arq_usuario.read_text(encoding='utf-8').splitlines()
                self._arq_usuario.write_text(''.join(l + '\n' for l in linhas if normalizar(l.strip()) != p), encoding='utf-8')
        return self.usuario()

    # ------------------------------------------------------------ idioma
    def idioma_de(self, raiz):
        raiz = Path(raiz)
        try:
            mtime = raiz.stat().st_mtime
        except OSError:
            return 'pt_BR'
        guardado = self._idiomas.get(raiz)
        if not guardado or guardado[0] != mtime:
            try:
                with open(raiz, encoding='utf-8', errors='replace') as f:
                    cabecalho = f.read(200000)
            except OSError:
                cabecalho = ''
            fim = cabecalho.find('\\begin{document}')
            guardado = (mtime, detectar_idioma(cabecalho[:fim] if fim >= 0 else cabecalho))
            self._idiomas[raiz] = guardado
        return guardado[1]

    @staticmethod
    def dicionarios(idioma, ingles):
        """Em que dicionários uma palavra pode estar: o do idioma e, no texto em português, também o inglês."""
        lista = [idioma]
        if ingles and idioma.startswith('pt'):
            lista.append('en_US')
        return lista

    # ------------------------------------------------------------ verificar e sugerir
    def verificar(self, palavras, idioma, ingles=True):
        dics = self.dicionarios(idioma, ingles)
        prontos = [d for d in dics if self.disponivel(d)]
        falta = [d for d in dics if d not in prontos]
        resposta = {'idioma': idioma, 'nome': NOMES.get(idioma, idioma), 'erradas': [], 'falta': falta,
                    'sem_dicionario': not prontos}
        if not prontos:
            return resposta
        palavras = [p for p in dict.fromkeys(str(x) for x in list(palavras)[:LIMITE_PALAVRAS]) if 0 < len(p) <= 80]
        norm = {p: normalizar(p) for p in palavras}
        candidatas = set()
        for n in norm.values():
            if not self._conhecida(n):
                candidatas.add(n)
                if '-' in n:
                    partes = [x for x in n.split('-') if x]
                    candidatas.update(x for x in partes if not self._conhecida(x))
                    if len(partes) >= 2 and partes[-1].lower() in ENCLITICOS:
                        candidatas.update(_verbos(partes[0]))
        with self._lock:
            for d in prontos:
                cache = self._cache.setdefault(d, {})
                if len(cache) > 300000:
                    cache.clear()
                novas = [p for p in candidatas if p not in cache]
                for i in range(0, len(novas), 4000):
                    lote = novas[i:i + 4000]
                    r = self._aux({'op': 'c', 'd': d, 'p': lote})
                    if r is None or len(r) != len(lote):
                        return resposta            # auxiliar falhou: nada marcado desta vez
                    cache.update(zip(lote, (bool(x) for x in r)))

            def errada(n):
                if self._conhecida(n):
                    return False
                if not all(self._cache[d].get(n, False) for d in prontos):
                    return False
                if '-' in n:                   # auto-energia: vale se cada pedaço existir (D-brana: letra solta vale)
                    partes = [x for x in n.split('-') if x]
                    if len(partes) >= 2 and partes[-1].lower() in ENCLITICOS and \
                            any(not errada(v) for v in _verbos(partes[0])):
                        return False
                    return not partes or any(len(x) > 1 and errada(x) for x in partes)
                return True

            resposta['erradas'] = [p for p in palavras if errada(norm[p])]
        return resposta

    def sugerir(self, palavra, idioma, ingles=True, limite=7):
        p = normalizar(palavra)
        vistas = []
        for d in self.dicionarios(idioma, ingles):
            if not self.disponivel(d):
                continue
            with self._lock:
                r = self._aux({'op': 's', 'd': d, 'p': p}) or []
            for s in r[:limite]:
                if s not in vistas and s != p:
                    vistas.append(s)
        return vistas[:limite]
