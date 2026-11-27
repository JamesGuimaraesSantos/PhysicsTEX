"""Claude dentro do PhysicsTEX.

Não há login próprio: o PhysicsTEX roda o Claude Code (o programa `claude`, já instalado e logado pelo usuário)
sem tela (`claude -p`), na pasta do projeto, e repassa à página o que ele vai fazendo: o texto da resposta enquanto
chega, os arquivos que lê e os que edita. A conversa continua entre um pedido e outro (`--resume`).

Segurança: só as ferramentas de arquivo (ler, procurar, editar, criar) ficam disponíveis; nada de terminal nem de
conectores (`--tools`, `--strict-mcp-config`). Editar é aceito sem perguntar só dentro da pasta do projeto
(`acceptEdits`); qualquer coisa que pediria permissão é negada (`--permission-prompts none`).
"""
import json
import os
import shlex
import shutil
import signal
import subprocess
import threading
import time
from pathlib import Path

FERRAMENTAS = ['Read', 'Edit', 'Write', 'Glob', 'Grep']
INTERNET = ['WebSearch', 'WebFetch']
EDITAM = ('Edit', 'Write', 'MultiEdit', 'NotebookEdit')
MODELOS = ('', 'fable', 'opus', 'sonnet', 'haiku')
# arquivos de texto fotografados antes de cada pedido (para mostrar o que mudou mesmo num arquivo que não estava aberto)
TEXTOS = {'.tex', '.bib', '.sty', '.cls', '.bst', '.ltx', '.tikz', '.txt', '.md', '.py', '.csv', '.dat', '.json',
          '.yaml', '.yml', '.cfg', '.lua'}


def fotografar(projeto, limite=40 * 1024 * 1024):
    """{caminho relativo: texto} dos arquivos de texto do projeto (até `limite` bytes no total)."""
    foto, total = {}, 0
    base = Path(projeto)
    for raiz, pastas, nomes in os.walk(base):
        pastas[:] = [p for p in pastas if not p.startswith('.') and p not in ('node_modules', '__pycache__', 'build')]
        for n in nomes:
            arq = Path(raiz) / n
            if arq.suffix.lower() not in TEXTOS:
                continue
            try:
                tam = arq.stat().st_size
                if tam > 2 * 1024 * 1024 or total + tam > limite:
                    continue
                foto[arq.relative_to(base).as_posix()] = arq.read_text(encoding='utf-8', errors='replace')
                total += tam
            except OSError:
                continue
    return foto

INSTRUCOES = (
    'Você está sendo usado dentro do PhysicsTEX, um editor de LaTeX para físicos. A pasta atual é o projeto LaTeX '
    'do usuário. Responda em português do Brasil, de forma curta e direta (o espaço na tela é pequeno). '
    'Quando pedirem mudanças, edite os arquivos do projeto diretamente com as ferramentas de edição, mudando só o '
    'necessário e mantendo o estilo, os comandos e o recuo que o arquivo já usa; não reformate o que não foi pedido. '
    'Não rode comandos nem compile: o PhysicsTEX cuida da compilação. Se for só uma pergunta, responda sem editar. '
    'Ao terminar uma edição, diga em uma ou duas frases o que mudou e em qual arquivo.'
)


def programa():
    """Onde está o `claude`. Quem abre o PhysicsTEX pelo menu nem sempre tem ~/.local/bin no PATH."""
    achado = shutil.which('claude')
    if achado:
        return achado
    casa = Path.home()
    for c in (casa / '.local/bin/claude', casa / '.claude/local/claude', casa / '.npm-global/bin/claude',
              Path('/usr/local/bin/claude'), Path('/usr/bin/claude')):
        if c.is_file() and os.access(c, os.X_OK):
            return str(c)
    return None


def _terminal(comando):
    """Abre o comando num terminal (para o login e a instalação, que conversam com a pessoa)."""
    script = comando + '; echo; read -r -p "Pronto. Aperte Enter para fechar esta janela." _'
    opcoes = (['kgx', '--', 'bash', '-c', script], ['gnome-terminal', '--', 'bash', '-c', script],
              ['ptyxis', '--', 'bash', '-c', script], ['konsole', '-e', 'bash', '-c', script],
              ['xfce4-terminal', '-x', 'bash', '-c', script], ['alacritty', '-e', 'bash', '-c', script],
              ['kitty', 'bash', '-c', script], ['foot', 'bash', '-c', script],
              ['x-terminal-emulator', '-e', 'bash', '-c', script], ['xterm', '-e', 'bash', '-c', script])
    for args in opcoes:
        if shutil.which(args[0]):
            subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
            return True
    return False


def _rel(caminho, projeto):
    try:
        p = Path(caminho).resolve()
        base = Path(projeto).resolve()
        if p == base or base not in p.parents:
            return None
        return p.relative_to(base).as_posix()
    except (OSError, ValueError, TypeError):
        return None


def _linha_da_edicao(projeto, rel, entrada):
    """Linha (a partir de 1) onde a edição caiu: procura o texto novo no arquivo já editado."""
    novo = entrada.get('new_string') or ''
    if not novo:
        return 1
    try:
        texto = (Path(projeto) / rel).read_text(encoding='utf-8', errors='replace')
    except OSError:
        return 1
    i = texto.find(novo)
    return texto.count('\n', 0, i) + 1 if i >= 0 else 1


def _resumo(nome, entrada, projeto):
    """O que a ferramenta está fazendo, em poucas palavras (aparece no painel)."""
    alvo = entrada.get('file_path') or entrada.get('path') or ''
    rel = _rel(alvo, projeto) if alvo else None
    if nome == 'Read':
        return {'acao': 'Lendo', 'alvo': rel or Path(alvo).name}
    if nome in EDITAM:
        return {'acao': 'Criando' if nome == 'Write' else 'Editando', 'alvo': rel or alvo}
    if nome == 'Glob':
        return {'acao': 'Procurando arquivos', 'alvo': entrada.get('pattern', '')}
    if nome == 'Grep':
        return {'acao': 'Buscando', 'alvo': entrada.get('pattern', '')}
    if nome == 'WebSearch':
        return {'acao': 'Pesquisando na internet', 'alvo': entrada.get('query', '')}
    if nome == 'WebFetch':
        return {'acao': 'Lendo a página', 'alvo': entrada.get('url', '')}
    return {'acao': nome, 'alvo': ''}


class Assistente:
    def __init__(self, emitir):
        self.emitir = emitir
        self.proc = None
        self._parado = False
        self._lock = threading.Lock()
        self.foto = {}                  # os arquivos de texto como estavam antes do último pedido

    def _evento(self, tipo, **dados):
        self.emitir('assistente', dict(dados, tipo=tipo))

    # ------------------------------------------------------------ estado e login
    def estado(self):
        exe = programa()
        if not exe:
            return {'instalado': False, 'logado': False, 'rodando': False}
        dados = {}
        try:
            r = subprocess.run([exe, 'auth', 'status', '--json'], capture_output=True, text=True, timeout=20)
            dados = json.loads(r.stdout or '{}')
        except (OSError, ValueError, subprocess.SubprocessError):
            pass
        return {'instalado': True, 'logado': bool(dados.get('loggedIn')), 'email': dados.get('email') or '',
                'metodo': dados.get('authMethod') or '', 'plano': dados.get('subscriptionType') or '',
                'rodando': self.rodando()}

    @staticmethod
    def entrar():
        exe = programa()
        if not exe:
            return _terminal('curl -fsSL https://claude.ai/install.sh | bash && ~/.local/bin/claude auth login')
        return _terminal(shlex.quote(exe) + ' auth login')

    # ------------------------------------------------------------ pedido
    def rodando(self):
        return self.proc is not None and self.proc.poll() is None

    def enviar(self, projeto, pedido, sessao=None, modelo='', internet=False, ao_terminar=None):
        with self._lock:
            if self.rodando():
                raise RuntimeError('O Claude ainda está trabalhando no pedido anterior.')
            exe = programa()
            if not exe:
                raise FileNotFoundError('O Claude Code não está instalado.')
            self.foto = fotografar(projeto)
            ferramentas = FERRAMENTAS + (INTERNET if internet else [])
            args = [exe, '-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages',
                    '--permission-mode', 'acceptEdits', '--permission-prompts', 'none', '--strict-mcp-config',
                    '--tools', ','.join(ferramentas), '--append-system-prompt', INSTRUCOES]
            if internet:
                args += ['--allowedTools', ','.join(INTERNET)]
            if modelo in MODELOS and modelo:
                args += ['--model', modelo]
            if sessao:
                args += ['--resume', sessao]
            self._parado = False
            self.proc = subprocess.Popen(args, cwd=str(projeto), stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                         stderr=subprocess.PIPE, text=True, encoding='utf-8', errors='replace',
                                         start_new_session=True, bufsize=1)
            proc = self.proc
        try:
            proc.stdin.write(pedido)
            proc.stdin.close()
        except OSError:
            pass
        argumentos = (proc, str(projeto), pedido, sessao, modelo, internet, ao_terminar)
        threading.Thread(target=self._ler, args=argumentos, daemon=True, name='ptex-claude').start()
        return True

    def parar(self):
        proc = self.proc
        if proc is None or proc.poll() is not None:
            return False
        self._parado = True
        try:
            os.killpg(proc.pid, signal.SIGTERM)
        except OSError:
            proc.terminate()
        return True

    def _ler(self, proc, projeto, pedido, sessao, modelo, internet, ao_terminar):
        inicio = time.time()
        erros = []
        threading.Thread(target=lambda: erros.extend(proc.stderr.read().splitlines()), daemon=True).start()
        ferramentas, editados, resultado, sessao_nova = {}, [], None, sessao
        for linha in proc.stdout:
            try:
                e = json.loads(linha)
            except ValueError:
                continue
            tipo = e.get('type')
            if tipo == 'system' and e.get('subtype') == 'init':
                sessao_nova = e.get('session_id') or sessao_nova
                self._evento('inicio', sessao=sessao_nova, modelo=e.get('model', ''))
            elif tipo == 'stream_event':
                ev = e.get('event') or {}
                if ev.get('type') == 'content_block_delta':
                    d = ev.get('delta') or {}
                    if d.get('type') == 'text_delta' and d.get('text'):
                        self._evento('texto', t=d['text'])
                    elif d.get('type') == 'thinking_delta':
                        self._evento('pensando')
                elif ev.get('type') == 'content_block_start' and (ev.get('content_block') or {}).get('type') == 'tool_use':
                    self._evento('preparando')
            elif tipo == 'assistant':
                for c in (e.get('message') or {}).get('content') or []:
                    if c.get('type') == 'tool_use':
                        entrada = c.get('input') or {}
                        ferramentas[c.get('id')] = (c.get('name'), entrada)
                        self._evento('ferramenta', id=c.get('id'), nome=c.get('name'), **_resumo(c.get('name'), entrada, projeto))
                    elif c.get('type') == 'text':
                        self._evento('bloco', t=c.get('text', ''))
            elif tipo == 'user':
                for c in (e.get('message') or {}).get('content') or []:
                    if not isinstance(c, dict) or c.get('type') != 'tool_result':
                        continue
                    nome, entrada = ferramentas.get(c.get('tool_use_id'), (None, {}))
                    ok = not c.get('is_error')
                    self._evento('ferramenta_fim', id=c.get('tool_use_id'), ok=ok)
                    if ok and nome in EDITAM:
                        rel = _rel(entrada.get('file_path') or entrada.get('notebook_path') or '', projeto)
                        if rel:
                            linha_ed = 1 if nome == 'Write' else _linha_da_edicao(projeto, rel, entrada)
                            editados.append({'c': rel, 'linha': linha_ed})
                            self._evento('editou', c=rel, linha=linha_ed, novo=nome == 'Write')
            elif tipo == 'rate_limit_event':
                info = e.get('rate_limit_info') or {}
                if info.get('status') not in (None, 'allowed', 'allowed_warning'):
                    self._evento('limite', ate=info.get('resetsAt'), tipo_limite=info.get('rateLimitType', ''))
            elif tipo == 'result':
                resultado = e
        proc.wait()
        time.sleep(0.05)
        for f in (proc.stdout, proc.stderr):
            try:
                f.close()
            except OSError:
                pass
        stderr = '\n'.join(erros[-8:]).strip()

        # a conversa guardada não existe mais (apagada ou de outra máquina): começa uma nova, uma vez
        if sessao and 'No conversation found' in stderr and not self._parado:
            self.proc = None
            self._evento('aviso', texto='A conversa anterior não existe mais no Claude Code; comecei uma nova.')
            self.enviar(projeto, pedido, None, modelo, internet, ao_terminar)
            return

        vistos, unicos = set(), []
        for ed in editados:
            if ed['c'] not in vistos:
                vistos.add(ed['c'])
                unicos.append(ed)
        r = resultado or {}
        erro = ''
        if self._parado:
            erro = 'Parado por você.'
        elif not resultado:
            erro = stderr or 'O Claude Code terminou sem responder.'
        elif r.get('is_error'):
            erro = r.get('result') or stderr or 'O Claude Code devolveu um erro.'
        fim = {
            'ok': not erro, 'erro': erro, 'parado': self._parado, 'sessao': r.get('session_id') or sessao_nova,
            'texto': r.get('result', '') if not r.get('is_error') else '', 'duracao': round(time.time() - inicio, 1),
            'editados': unicos, 'negadas': sorted({d.get('tool_name', '') for d in r.get('permission_denials') or []} - {''}),
        }
        self.proc = None
        if ao_terminar:
            try:
                ao_terminar(fim)
            except Exception as falha:          # guardar o histórico nunca pode impedir o fim de chegar à página
                print('assistente:', falha)
        self._evento('fim', **fim)
