"""Agentes de IA dentro do PhysicsTEX: Claude (Anthropic), Antigravity (Google) e Codex (OpenAI).

Não há login próprio: o PhysicsTEX roda, sem tela e na pasta do projeto, o programa de linha de comando que o usuário
já instalou e logou (`claude -p`, `agy --print`, `codex exec`), e repassa à página o que ele vai fazendo: o texto da
resposta, os arquivos que lê e os que edita. A conversa continua entre um pedido e outro (cada agente guarda a sua).

Cada agente tem um adaptador que sabe montar a linha de comando e traduzir a saída JSON dele para os mesmos eventos.
O que mudou nos arquivos não depende do que o agente diz: os arquivos de texto do projeto são fotografados antes do
pedido e comparados com o disco depois de cada ferramenta (o Codex, por exemplo, edita por comandos).

Segurança (o agente só lê e edita arquivos dentro da pasta do projeto):
- Claude: só as ferramentas de arquivo (`--tools`), sem conectores, editar só no projeto e nada de perguntas.
- Antigravity: modo `accept-edits`, fora da pasta não, e regras de permissão da sessão negando terminal, MCP e
  páginas da internet (`--settings`, que não muda o settings.json da pessoa).
- Codex: o sandbox dele em `workspace-write` (escrever só na pasta, sem rede), sem aprovações, sem plugins, apps,
  navegador e uso do computador. Ele lê e edita por comandos de terminal, mas presos pelo sandbox.
"""
import json
import os
import re
import shlex
import shutil
import signal
import subprocess
import threading
import time
from pathlib import Path

from . import plataforma

# arquivos de texto fotografados antes de cada pedido (para mostrar o que mudou mesmo num arquivo que não estava aberto)
TEXTOS = {'.tex', '.bib', '.sty', '.cls', '.bst', '.ltx', '.tikz', '.txt', '.md', '.py', '.csv', '.dat', '.json',
          '.yaml', '.yml', '.cfg', '.lua'}
PASTAS_FORA = ('node_modules', '__pycache__', 'build')


def _arquivos_texto(projeto):
    """(caminho relativo, Path) dos arquivos de texto do projeto, fora das pastas ocultas e de compilação."""
    base = Path(projeto)
    for raiz, pastas, nomes in os.walk(base):
        pastas[:] = [p for p in pastas if not p.startswith('.') and p not in PASTAS_FORA]
        for n in nomes:
            arq = Path(raiz) / n
            if arq.suffix.lower() in TEXTOS:
                yield arq.relative_to(base).as_posix(), arq


def marcas(projeto):
    """{caminho relativo: (mtime, tamanho)} dos arquivos de texto: o jeito barato de ver o que mudou."""
    saida = {}
    for rel, arq in _arquivos_texto(projeto):
        try:
            st = arq.stat()
            saida[rel] = (st.st_mtime_ns, st.st_size)
        except OSError:
            continue
    return saida


def fotografar(projeto, limite=40 * 1024 * 1024):
    """{caminho relativo: texto} dos arquivos de texto do projeto (até `limite` bytes no total)."""
    foto, total = {}, 0
    for rel, arq in _arquivos_texto(projeto):
        try:
            tam = arq.stat().st_size
            if tam > 2 * 1024 * 1024 or total + tam > limite:
                continue
            foto[rel] = arq.read_text(encoding='utf-8', errors='replace')
            total += tam
        except OSError:
            continue
    return foto


def _primeira_diferenca(antes, depois):
    """Linha (a partir de 1) onde o texto novo começa a diferir do antigo."""
    a, b = antes.split('\n'), depois.split('\n')
    for i, (x, y) in enumerate(zip(a, b)):
        if x != y:
            return i + 1
    return min(min(len(a), len(b)) + 1, len(b)) if len(a) != len(b) else 1


INSTRUCOES = (
    'Você está sendo usado dentro do PhysicsTEX, um editor de LaTeX para físicos. A pasta atual é o projeto LaTeX '
    'do usuário. Responda em português do Brasil, de forma curta e direta (o espaço na tela é pequeno). '
    'Quando pedirem mudanças, edite os arquivos do projeto diretamente, mudando só o necessário e mantendo o estilo, '
    'os comandos e o recuo que o arquivo já usa; não reformate o que não foi pedido. '
    'Economize leitura de arquivos: para ajustes ou dúvidas pontuais, use o trecho já enviado no contexto ou leia '
    'apenas a faixa de linhas necessária (ou procure com grep), evitando ler arquivos inteiros ou reler o que já está '
    'na conversa. Porém, sempre que o pedido exigir revisão do arquivo inteiro ou contexto mais amplo, leia o arquivo '
    'completo normalmente sem se limitar ao trecho do contexto. '
    'Não compile nem rode o LaTeX: o PhysicsTEX cuida da compilação. Se for só uma pergunta, responda sem editar. '
    'Ao terminar uma edição, diga em uma ou duas frases o que mudou e em qual arquivo.'
)

# Modo leitura: o PhysicsTEX como leitor de PDF; o agente só lê e tira dúvidas
INSTRUCOES_LEITURA = (
    'Você está sendo usado dentro do PhysicsTEX, no modo leitura: a pessoa está lendo um PDF (o arquivo '
    'documento.pdf nesta pasta) e quer tirar dúvidas sobre ele. Responda em português do Brasil, com clareza, '
    'como um bom professor: explique o raciocínio e não só o resultado, sem enrolar. '
    'Você só lê: não crie, não edite e não apague arquivos. Quando a dúvida depender de outra parte do documento '
    '(uma equação citada, uma notação definida antes), consulte documento.pdf. Os recortes das marcas ficam em '
    'marcas/ (M1.png, M2.png…): olhe a imagem para ver as fórmulas como estão no PDF, porque o texto extraído '
    'costuma embaralhar fórmulas. Escreva as fórmulas em LaTeX, entre $…$ (ou $$…$$ para destacar).'
)


# as regras que a pessoa escreveu em Configurações → Agentes; vão em todo pedido do modo projeto (nunca na leitura)
CABECALHO_DIRETRIZES = '[Diretrizes fixas do usuário ao editar arquivos .tex — siga rigorosamente]'


def _instrucoes_projeto(diretrizes=''):
    d = str(diretrizes or '').strip()
    return '%s\n\n%s\n%s' % (INSTRUCOES, CABECALHO_DIRETRIZES, d) if d else INSTRUCOES


def _procurar(nome, extras=()):
    """Onde está o programa. Quem abre o PhysicsTEX pelo menu nem sempre tem ~/.local/bin no PATH."""
    achado = plataforma.caminho_com_extensao(nome)
    if achado:
        return achado
    casa = Path.home()
    candidatos = [casa / '.local/bin' / nome, casa / '.npm-global/bin' / nome, casa / '.bun/bin' / nome]
    if plataforma.WINDOWS:
        local = Path(os.environ.get('LOCALAPPDATA') or casa / 'AppData' / 'Local')
        roaming = Path(os.environ.get('APPDATA') or casa / 'AppData' / 'Roaming')
        for ext in ('.exe', '.cmd', '.bat'):
            candidatos += [
                local / nome / 'bin' / (nome + ext),
                local / 'Programs' / nome / (nome + ext),
                roaming / 'npm' / (nome + ext),
                casa / '.local' / 'bin' / (nome + ext),
                casa / '.claude' / 'local' / (nome + ext),
            ]
        candidatos += [casa / e for e in extras]
    else:
        candidatos += [Path('/usr/local/bin') / nome, Path('/usr/bin') / nome, *[casa / e for e in extras]]
    for c in candidatos:
        if c.is_file() and (plataforma.WINDOWS or os.access(c, os.X_OK)):
            return str(c)
    return None


def _terminal(comando):
    """Abre o comando num terminal (para o login e a instalação, que conversam com a pessoa)."""
    if plataforma.WINDOWS:
        return plataforma.abrir_terminal_windows(comando)
    # 3.15: deu certo → avisa e fecha sozinho (a pessoa volta ao PhysicsTEX, que percebe e continua); deu errado → fica
    # aberto para ela ler o erro
    script = ('if { %s; }; then echo; echo "Pronto! Pode voltar ao PhysicsTEX (esta janela fecha sozinha)."; sleep 3; '
              'else echo; read -r -p "Algo deu errado (veja acima). Aperte Enter para fechar esta janela." _; fi') % comando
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
        p = Path(caminho)
        if not p.is_absolute():
            p = Path(projeto) / p
        p = p.resolve()
        base = Path(projeto).resolve()
        if p == base or base not in p.parents:
            return None
        return p.relative_to(base).as_posix()
    except (OSError, ValueError, TypeError):
        return None


def _rodar(args, timeout=20):
    try:
        r = subprocess.run(args, capture_output=True, text=True, timeout=timeout, stdin=subprocess.DEVNULL,
                           **plataforma.run_kwargs())
        return r.returncode, (r.stdout or '') + (r.stderr or '')
    except (OSError, subprocess.SubprocessError) as erro:
        return -1, str(erro)


def _passo(acao, alvo, projeto):
    """O passo que aparece no painel: o caminho dentro do projeto, ou só o nome de um caminho de fora."""
    alvo = str(alvo or '')
    rel = _rel(alvo, projeto) if alvo and ('/' in alvo or '\\' in alvo or '.' in alvo) and len(alvo) < 400 else None
    eh_abs = alvo.startswith('/') or (plataforma.WINDOWS and Path(alvo).is_absolute())
    return {'acao': acao, 'alvo': rel or (Path(alvo).name if eh_abs else alvo)}


# --------------------------------------------------------------------------------------------- adaptadores
class Agente:
    id = nome = empresa = programa_nome = ''
    extras = ()
    pagina = ''                  # onde instalar, para quem não tem
    instalar_cmd = ''            # comando de instalação num terminal (quando há um oficial e simples)

    def programa(self):
        return _procurar(self.programa_nome, self.extras)

    def estado(self):
        return {'instalado': bool(self.programa()), 'logado': False}

    def modelos(self):
        return []

    def entrar(self):
        exe = self.programa()
        if not exe:
            return _terminal(self.instalar_cmd) if self.instalar_cmd else False
        return _terminal(self.comando_entrar(exe))

    def comando_entrar(self, exe):
        if plataforma.WINDOWS:
            return "& '%s'" % exe.replace("'", "''")
        return shlex.quote(exe)

    def argumentos(self, exe, texto, sessao, modelo, internet, modo='projeto', imagens=(), esforco='', diretrizes=''):
        raise NotImplementedError

    def sessao_perdida(self, stderr):
        return False

    def traduzir(self, e, ctx, projeto):
        return []

    @staticmethod
    def com_instrucoes(texto, sessao, extra='', modo='projeto', diretrizes=''):
        """Agentes sem "system prompt" pela linha de comando: as instruções vão no começo da primeira mensagem."""
        d = str(diretrizes or '').strip() if modo == 'projeto' else ''
        if sessao:
            # na conversa retomada as instruções já foram, mas as diretrizes vão de novo (podem ter mudado)
            return '%s\n%s\n\n[Pedido]\n%s' % (CABECALHO_DIRETRIZES, d, texto) if d else texto
        base = INSTRUCOES_LEITURA if modo == 'leitura' else _instrucoes_projeto(d)
        return '[Instruções do PhysicsTEX]\n%s%s\n\n[Pedido]\n%s' % (base, (' ' + extra) if extra else '', texto)


class Claude(Agente):
    id, nome, empresa, programa_nome = 'claude', 'Claude', 'Anthropic', 'claude'
    extras = ('.claude/local/claude',)
    pagina = 'https://claude.com/product/claude-code'
    instalar_cmd = ('irm https://claude.ai/install.ps1 | iex; claude auth login'
                    if plataforma.WINDOWS else 'curl -fsSL https://claude.ai/install.sh | bash && ~/.local/bin/claude auth login')
    FERRAMENTAS = ['Read', 'Edit', 'Write', 'Glob', 'Grep']
    LEITURA = ['Read', 'Glob', 'Grep']
    INTERNET = ['WebSearch', 'WebFetch']
    EDITAM = ('Edit', 'Write', 'MultiEdit', 'NotebookEdit')

    def estado(self):
        exe = self.programa()
        if not exe:
            return {'instalado': False, 'logado': False}
        _, saida = _rodar([exe, 'auth', 'status', '--json'])
        try:
            dados = json.loads(saida[saida.find('{'):saida.rfind('}') + 1] if '{' in saida else '{}')
        except ValueError:
            dados = {}
        metodo = dados.get('authMethod') or ''
        return {'instalado': True, 'logado': bool(dados.get('loggedIn')), 'email': dados.get('email') or '',
                'conta': 'assinatura do Claude' if metodo == 'claude.ai' else ('conta da API' if metodo else '')}

    def modelos(self):
        return [['haiku', 'Haiku'], ['sonnet', 'Sonnet'], ['opus', 'Opus'], ['fable', 'Fable']]

    def comando_entrar(self, exe):
        if plataforma.WINDOWS:
            return "& '%s' auth login" % exe.replace("'", "''")
        return shlex.quote(exe) + ' auth login'

    def argumentos(self, exe, texto, sessao, modelo, internet, modo='projeto', imagens=(), esforco='', diretrizes=''):
        leitura = modo == 'leitura'
        ferramentas = (self.LEITURA if leitura else self.FERRAMENTAS) + (self.INTERNET if internet else [])
        args = [exe, '-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages',
                '--permission-mode', 'acceptEdits', '--permission-prompts', 'none', '--strict-mcp-config',
                '--tools', ','.join(ferramentas), '--append-system-prompt', INSTRUCOES_LEITURA if leitura else _instrucoes_projeto(diretrizes)]
        if internet:
            args += ['--allowedTools', ','.join(self.INTERNET)]
        if modelo and modelo in dict(self.modelos()):
            args += ['--model', modelo]
        if esforco in ('low', 'medium', 'high'):
            args += ['--effort', esforco]
        if sessao:
            args += ['--resume', sessao]
        return args, texto

    def sessao_perdida(self, stderr):
        return 'No conversation found' in stderr

    def traduzir(self, e, ctx, projeto):
        tipo = e.get('type')
        if tipo == 'system' and e.get('subtype') == 'init':
            yield 'inicio', {'sessao': e.get('session_id'), 'modelo': e.get('model', '')}
        elif tipo == 'stream_event':
            ev = e.get('event') or {}
            if ev.get('type') == 'content_block_delta':
                d = ev.get('delta') or {}
                if d.get('type') == 'text_delta' and d.get('text'):
                    yield 'texto', {'t': d['text']}
                elif d.get('type') == 'thinking_delta':
                    yield 'pensando', {}
            elif ev.get('type') == 'content_block_start' and (ev.get('content_block') or {}).get('type') == 'tool_use':
                yield 'preparando', {}
        elif tipo == 'assistant':
            for c in (e.get('message') or {}).get('content') or []:
                if c.get('type') == 'tool_use':
                    nome, entrada = c.get('name'), c.get('input') or {}
                    yield 'ferramenta', dict(id=c.get('id'), nome=nome, **self._resumo(nome, entrada, projeto))
                elif c.get('type') == 'text':
                    yield 'bloco', {'t': c.get('text', '')}
        elif tipo == 'user':
            for c in (e.get('message') or {}).get('content') or []:
                if isinstance(c, dict) and c.get('type') == 'tool_result':
                    yield 'ferramenta_fim', {'id': c.get('tool_use_id'), 'ok': not c.get('is_error')}
        elif tipo == 'rate_limit_event':
            info = e.get('rate_limit_info') or {}
            yield 'uso', {'info': info}                   # o uso do plano (sessão de 5 h, semana), para o botão de uso
            if info.get('status') not in (None, 'allowed', 'allowed_warning'):
                yield 'limite', {'ate': info.get('resetsAt'), 'tipo_limite': info.get('rateLimitType', '')}
        elif tipo == 'result':
            for d in e.get('permission_denials') or []:
                if d.get('tool_name'):
                    yield 'negada', {'nome': d['tool_name']}
            erro = (e.get('result') or 'O Claude Code devolveu um erro.') if e.get('is_error') else ''
            yield 'fim', {'texto': '' if e.get('is_error') else e.get('result', ''), 'erro': erro, 'sessao': e.get('session_id')}

    def _resumo(self, nome, entrada, projeto):
        alvo = entrada.get('file_path') or entrada.get('path') or ''
        if nome == 'Read':
            return _passo('Lendo', alvo, projeto)
        if nome in self.EDITAM:
            return _passo('Criando' if nome == 'Write' else 'Editando', alvo, projeto)
        if nome == 'Glob':
            return {'acao': 'Procurando arquivos', 'alvo': entrada.get('pattern', '')}
        if nome == 'Grep':
            return {'acao': 'Buscando', 'alvo': entrada.get('pattern', '')}
        if nome == 'WebSearch':
            return {'acao': 'Pesquisando na internet', 'alvo': entrada.get('query', '')}
        if nome == 'WebFetch':
            return {'acao': 'Lendo a página', 'alvo': entrada.get('url', '')}
        return {'acao': nome, 'alvo': ''}


class Antigravity(Agente):
    id, nome, empresa, programa_nome = 'agy', 'Antigravity', 'Google', 'agy'
    pagina = 'https://antigravity.google/'
    # instalador oficial (põe o agy em ~/.local/bin); depois o agy abre e pede para entrar com a conta do Google
    instalar_cmd = ('irm https://antigravity.google/cli/install.ps1 | iex; agy'
                    if plataforma.WINDOWS else 'curl -fsSL https://antigravity.google/cli/install.sh | bash && ~/.local/bin/agy')
    _cache_modelos = (0, [])

    def estado(self):
        exe = self.programa()
        if not exe:
            return {'instalado': False, 'logado': False}
        # `agy models` precisa da conta: responde a lista (logado) ou pede para entrar
        rc, saida = _rodar([exe, 'models'], timeout=25)
        modelos = self._ler_modelos(saida) if rc == 0 else []
        if modelos:
            Antigravity._cache_modelos = (time.time(), modelos)
        falha = '' if modelos or re.search(r'sign in', saida, re.I) else saida.strip()[-200:]
        return {'instalado': True, 'logado': bool(modelos), 'conta': 'conta do Google' if modelos else '', 'falha': falha}

    @staticmethod
    def _ler_modelos(saida):
        lista = []
        for linha in saida.splitlines():
            partes = linha.split('\t')
            if len(partes) == 2 and re.match(r'^[a-z0-9][\w.-]*$', partes[0].strip()):
                lista.append([partes[0].strip(), partes[1].strip()])
        return lista

    def modelos(self):
        quando, lista = Antigravity._cache_modelos
        if lista and time.time() - quando < 600:
            return lista
        exe = self.programa()
        if exe:
            rc, saida = _rodar([exe, 'models'], timeout=25)
            lista = self._ler_modelos(saida) if rc == 0 else []
            if lista:
                Antigravity._cache_modelos = (time.time(), lista)
        return lista

    def argumentos(self, exe, texto, sessao, modelo, internet, modo='projeto', imagens=(), esforco='', diretrizes=''):
        negar = ['command(*)', 'unsandboxed(*)', 'mcp(*)'] + (['write_file(*)'] if modo == 'leitura' else [])
        if not internet:
            negar += ['read_url(*)', 'execute_url(*)', 'download_url(*)']
        ajustes = {'toolPermission': 'request-review', 'allowNonWorkspaceAccess': False, 'permissions': {'deny': negar}}
        args = [exe, '--output-format', 'stream-json', '--mode', 'accept-edits', '--disable-slash-commands',
                '--settings', json.dumps(ajustes)]
        if modelo and re.match(r'^[\w.-]+$', modelo):
            args += ['--model', modelo]
        if esforco in ('low', 'medium', 'high'):
            args += ['--effort', esforco]
        if sessao:
            args += ['--conversation', sessao]
        if modo == 'leitura':
            extra = 'Os comandos de terminal e a escrita de arquivos estão bloqueados aqui: leia com as ferramentas de arquivo.'
        else:
            extra = 'Os comandos de terminal estão bloqueados aqui: leia, procure e edite com as ferramentas de arquivo.'
        extra += '' if internet else ' Não pesquise na internet.'
        args.append('--print=' + self.com_instrucoes(texto, sessao, extra, modo, diretrizes))
        return args, None

    FERR = {
        'read_file': 'Lendo', 'view_file': 'Lendo', 'view_file_outline': 'Lendo', 'view_code_item': 'Lendo',
        'edit_file': 'Editando', 'replace_file_content': 'Editando', 'multi_replace_file_content': 'Editando',
        'sed_file': 'Editando', 'write_to_file': 'Criando', 'notebook_edit': 'Editando',
        'find_by_name': 'Procurando arquivos', 'list_dir': 'Procurando arquivos', 'grep_search': 'Buscando',
        'search_web': 'Pesquisando na internet', 'read_url_content': 'Lendo a página', 'run_command': 'Rodando',
    }
    CHAVES_ALVO = ('Path', 'AbsolutePath', 'TargetFile', 'File', 'FilePath', 'DirectoryPath', 'SearchPath',
                   'SearchDirectory', 'Query', 'Pattern', 'Url', 'CommandLine')

    def traduzir(self, e, ctx, projeto):
        tipo = e.get('event')
        if tipo == 'init':
            yield 'inicio', {'sessao': e.get('conversation_id'), 'modelo': (e.get('init') or {}).get('model', '')}
        elif tipo == 'step_update':
            s = e.get('step_update') or {}
            passo, estado, st = s.get('step_index'), s.get('state'), s.get('step_type') or ''
            if st == 'agent_response':
                if s.get('thinking_delta'):
                    yield 'pensando', {}
                t = s.get('text_delta') or ''
                if t:
                    if ctx.get('passo_texto') not in (None, passo):        # outro trecho de resposta (depois de ferramentas)
                        t = '\n\n' + t.lstrip('\n')
                    ctx['passo_texto'] = passo
                    yield 'texto', {'t': t}
            elif 'thinking' in st:
                yield 'pensando', {}
            elif st == 'tool':
                info = s.get('tool_info') or {}
                nome = s.get('tool_name') or info.get('name') or 'ferramenta'
                pid = 'agy-%s' % passo
                vistos = ctx.setdefault('vistos', set())
                if pid not in vistos:
                    vistos.add(pid)
                    par = info.get('parameters') or {}
                    alvo = next((str(par[k]) for k in self.CHAVES_ALVO if par.get(k)), '')
                    acao = self.FERR.get(nome, nome.replace('_', ' '))
                    yield 'ferramenta', dict(id=pid, nome=nome, **_passo(acao, alvo[:90] if acao == 'Rodando' else alvo, projeto))
                if estado in ('DONE', 'ERROR', 'CANCELED', 'CANCELLED'):
                    erro = info.get('error') or {}
                    msg = erro.get('message', '') if isinstance(erro, dict) else str(erro)
                    if estado != 'DONE' and re.search(r'permission denied|deny rule|not allowed', msg, re.I):
                        yield 'negada', {'nome': 'comandos de terminal' if nome == 'run_command' else nome}
                    yield 'ferramenta_fim', {'id': pid, 'ok': estado == 'DONE'}
        elif tipo == 'result':
            r = e.get('result') or {}
            ok = str(r.get('status', 'SUCCESS')).upper() == 'SUCCESS'
            erro = r.get('error') or ''
            if isinstance(erro, dict):
                erro = erro.get('message') or json.dumps(erro, ensure_ascii=False)
            yield 'fim', {'texto': r.get('response', '') if ok else '', 'sessao': r.get('conversation_id'),
                          'erro': '' if ok else (str(erro) or r.get('response') or 'O Antigravity devolveu um erro.')}
        elif tipo == 'error':
            msg = e.get('error') or e.get('message') or ''
            ctx['erro'] = msg.get('message', '') if isinstance(msg, dict) else str(msg)


class Codex(Agente):
    id, nome, empresa, programa_nome = 'codex', 'Codex', 'OpenAI', 'codex'
    pagina = 'https://developers.openai.com/codex/cli'
    # instalador oficial (põe o codex em ~/.local/bin), sem as perguntas dele (a variável vale para o sh, não para o
    # curl); depois, o login pelo navegador
    instalar_cmd = ('npm install -g @openai/codex; codex login'
                    if plataforma.WINDOWS else 'curl -fsSL https://chatgpt.com/codex/install.sh | CODEX_NON_INTERACTIVE=1 sh && ~/.local/bin/codex login')

    def estado(self):
        exe = self.programa()
        if not exe:
            return {'instalado': False, 'logado': False}
        _, saida = _rodar([exe, 'login', 'status'])
        m = re.search(r'Logged in using (.+)', saida)
        conta = ''
        if m:
            jeito = m.group(1).lower()
            conta = 'conta do ChatGPT' if 'chatgpt' in jeito else ('chave da API' if 'api' in jeito else m.group(1).strip())
        return {'instalado': True, 'logado': bool(m) and 'not logged' not in saida.lower(), 'conta': conta}

    def modelos(self):
        casa = Path(os.environ.get('CODEX_HOME') or Path.home() / '.codex')
        try:
            dados = json.loads((casa / 'models_cache.json').read_text(encoding='utf-8'))
        except (OSError, ValueError):
            return []
        lista = dados.get('models') if isinstance(dados, dict) else dados
        return [[m.get('slug'), m.get('display_name') or m.get('slug')] for m in lista or []
                if isinstance(m, dict) and m.get('slug') and m.get('visibility', 'list') == 'list']

    def comando_entrar(self, exe):
        if plataforma.WINDOWS:
            return "& '%s' login" % exe.replace("'", "''")
        return shlex.quote(exe) + ' login'

    def argumentos(self, exe, texto, sessao, modelo, internet, modo='projeto', imagens=(), esforco='', diretrizes=''):
        leitura = modo == 'leitura'
        args = [exe, 'exec'] + (['resume'] if sessao else [])
        for img in imagens or ():
            args += ['-i', str(img)]
        args += [
            '--json', '--skip-git-repo-check',
            '-c', 'sandbox_mode="%s"' % ('read-only' if leitura else 'workspace-write'), '-c', 'approval_policy="never"',
            '-c', 'sandbox_workspace_write.network_access=%s' % ('true' if internet else 'false'),
            '-c', 'web_search="%s"' % ('live' if internet else 'disabled')]
        for f in ('plugins', 'apps', 'browser_use', 'in_app_browser', 'computer_use', 'image_generation'):
            args += ['--disable', f]
        if modelo and re.match(r'^[\w.-]+$', modelo):
            args += ['-m', modelo]
        if esforco in ('low', 'medium', 'high'):
            args += ['-c', f'model_reasoning_effort="{esforco}"']
        if sessao:
            args.append(sessao)
        args.append('-')
        if leitura:
            extra = ('Aqui você só lê (o sandbox não deixa escrever). Para ler o PDF use, por exemplo, '
                     '`pdftotext -layout -f 3 -l 3 documento.pdf -`. Os recortes das marcas vão anexados como imagens.')
        else:
            extra = ('Para editar, prefira o apply_patch, com mudanças pequenas e precisas. Use comandos só para ler e '
                     'procurar (rg, sed -n, cat), nunca para compilar.')
        extra += '' if internet else ' Não use a internet.'
        return args, self.com_instrucoes(texto, sessao, extra, modo, diretrizes)

    def sessao_perdida(self, stderr):
        return bool(re.search(r'no rollout found|thread/resume failed|session not found', stderr, re.I))

    @staticmethod
    def _comando(cmd):
        """O comando de verdade, sem o "/bin/bash -lc" em volta, e o que ele está fazendo."""
        m = re.match(r'^\S*(?:ba|z)?sh\s+-l?c\s+(["\'])(.*)\1$', cmd.strip(), re.S)
        interno = m.group(2).replace('\\"', '"') if m else cmd
        primeiro = (interno.strip().split() or [''])[0]
        acao = {'rg': 'Buscando', 'grep': 'Buscando', 'cat': 'Lendo', 'sed': 'Lendo', 'head': 'Lendo', 'tail': 'Lendo',
                'nl': 'Lendo', 'ls': 'Procurando arquivos', 'find': 'Procurando arquivos', 'fd': 'Procurando arquivos',
                'apply_patch': 'Editando'}.get(primeiro, 'Rodando')
        return acao, interno.strip()[:90]

    def traduzir(self, e, ctx, projeto):
        tipo = e.get('type')
        if tipo == 'thread.started':
            yield 'inicio', {'sessao': e.get('thread_id'), 'modelo': ''}
        elif tipo in ('item.started', 'item.updated', 'item.completed'):
            it = e.get('item') or {}
            k, iid = it.get('type'), it.get('id')
            if k == 'agent_message' and tipo == 'item.completed':
                ctx.setdefault('mensagens', []).append(it.get('text', ''))
                yield 'bloco', {'t': it.get('text', '')}
            elif k == 'reasoning':
                yield 'pensando', {}
            elif k in ('command_execution', 'file_change', 'web_search', 'mcp_tool_call'):
                vistos = ctx.setdefault('vistos', set())
                if iid not in vistos:
                    vistos.add(iid)
                    if k == 'command_execution':
                        acao, alvo = self._comando(it.get('command', ''))
                        passo = {'acao': acao, 'alvo': alvo}
                    elif k == 'file_change':
                        mud = it.get('changes') or []
                        caminho = (mud[0] or {}).get('path', '') if mud else ''
                        passo = _passo('Criando' if mud and mud[0].get('kind') == 'add' else 'Editando', caminho, projeto)
                        if len(mud) > 1:
                            passo['alvo'] += ' (+%d)' % (len(mud) - 1)
                    elif k == 'web_search':
                        passo = {'acao': 'Pesquisando na internet', 'alvo': it.get('query', '')}
                    else:
                        passo = {'acao': it.get('tool') or 'Ferramenta', 'alvo': it.get('server', '')}
                    yield 'ferramenta', dict(id=iid, nome=k, **passo)
                if tipo == 'item.completed':
                    ok = it.get('status') not in ('failed', 'declined') and it.get('exit_code') in (None, 0)
                    if it.get('status') == 'declined':
                        yield 'negada', {'nome': 'comandos fora do sandbox'}
                    yield 'ferramenta_fim', {'id': iid, 'ok': ok}
            elif k == 'error':
                ctx['erro'] = it.get('message', '')
        elif tipo == 'turn.completed':
            yield 'fim', {'texto': '\n\n'.join(ctx.get('mensagens') or []), 'erro': '', 'sessao': None}
        elif tipo == 'turn.failed':
            erro = (e.get('error') or {}).get('message') or ctx.get('erro') or 'O Codex devolveu um erro.'
            yield 'fim', {'texto': '', 'erro': erro, 'sessao': None}
        elif tipo == 'error':
            ctx['erro'] = e.get('message', '')


AGENTES = {a.id: a for a in (Claude(), Antigravity(), Codex())}
ORDEM = ('claude', 'agy', 'codex')


# --------------------------------------------------------------------------------------------- uso do limite
# O botão ao lado do modelo, no painel dos agentes. Claude: o uso do plano (sessão de 5 h e semana), que vem em cada
# resposta (rate_limit_event) e fica guardado; "Verificar agora" faz um pedido mínimo ao Haiku. Codex: o plano e os
# limites que ele mesmo grava nos registros de sessão (~/.codex/sessions). Antigravity: não informa o uso; mostra a
# situação (conta e modelos).
ROTULOS_CLAUDE = {'five_hour': 'Sessão (5 h)', 'seven_day': 'Semana', 'seven_day_opus': 'Semana (Opus)',
                  'seven_day_sonnet': 'Semana (Sonnet)'}


def _arq_uso_claude():
    from . import locais
    return locais.pasta_cache() / 'uso-claude.json'


def salvar_uso_claude(info):
    janelas = []
    for k, j in (info.get('unifiedWindows') or {}).items():
        if isinstance(j, dict) and j.get('utilization') is not None:
            janelas.append({'rotulo': ROTULOS_CLAUDE.get(k, k), 'usado': float(j['utilization']), 'renova': j.get('resetsAt')})
    if not janelas and info.get('utilization') is not None:
        janelas.append({'rotulo': ROTULOS_CLAUDE.get(info.get('rateLimitType'), info.get('rateLimitType') or 'Limite'),
                        'usado': float(info['utilization']), 'renova': info.get('resetsAt')})
    if not janelas:
        return
    ordem = list(ROTULOS_CLAUDE.values())
    janelas.sort(key=lambda j: ordem.index(j['rotulo']) if j['rotulo'] in ordem else 99)
    try:
        arq = _arq_uso_claude()
        arq.parent.mkdir(parents=True, exist_ok=True)
        arq.write_text(json.dumps({'quando': time.time(), 'janelas': janelas}), encoding='utf-8')
    except OSError:
        pass


def _janela_codex(minutos):
    m = int(minutos or 0)
    return {300: 'Sessão (5 h)', 10080: 'Semana', 43200: '30 dias'}.get(m) or (
        '%d h' % round(m / 60) if m < 2880 else '%d dias' % round(m / 1440))


def uso_codex():
    """O último registro de limites do Codex (plano e janelas), lido das sessões que ele grava."""
    casa = Path(os.environ.get('CODEX_HOME') or Path.home() / '.codex') / 'sessions'
    try:
        arquivos = sorted(casa.glob('*/*/*/rollout-*.jsonl'), key=lambda p: p.stat().st_mtime, reverse=True)[:15]
    except OSError:
        arquivos = []
    for arq in arquivos:
        try:
            linhas = arq.read_text(encoding='utf-8', errors='replace').splitlines()
        except OSError:
            continue
        for linha in reversed(linhas):
            if '"rate_limits"' not in linha:
                continue
            try:
                e = json.loads(linha)
            except ValueError:
                continue
            lim = ((e.get('payload') or {}).get('rate_limits')) or e.get('rate_limits')
            if not isinstance(lim, dict):
                continue
            janelas = []
            for k in ('primary', 'secondary'):
                j = lim.get(k)
                if isinstance(j, dict) and j.get('used_percent') is not None:
                    renova = j.get('resets_at') or (arq.stat().st_mtime + j['resets_in_seconds'] if j.get('resets_in_seconds') else None)
                    janelas.append({'rotulo': _janela_codex(j.get('window_minutes')), 'usado': float(j['used_percent']) / 100, 'renova': renova})
            if janelas:
                return {'tipo': 'uso', 'plano': lim.get('plan_type') or '', 'janelas': janelas, 'quando': arq.stat().st_mtime}
    return {'tipo': 'uso', 'janelas': [], 'texto': 'O Codex ainda não registrou o seu limite: faça um pedido a ele e veja de novo.'}


def uso(ident):
    ag = agente(ident)
    if ag.id == 'claude':
        try:
            d = json.loads(_arq_uso_claude().read_text(encoding='utf-8'))
        except (OSError, ValueError):
            d = {'janelas': []}
        d.update(tipo='uso', verificar=bool(ag.programa()))
        if not d['janelas']:
            d['texto'] = 'O Claude informa o uso a cada resposta: faça um pedido, ou verifique agora.'
        return d
    if ag.id == 'codex':
        return uso_codex()
    est = ag.estado()
    n = len(ag.modelos()) if est.get('logado') else 0
    return {'tipo': 'situacao', 'instalado': est.get('instalado'), 'logado': est.get('logado'), 'conta': est.get('conta') or '',
            'modelos': n, 'texto': 'O Antigravity não informa quanto da cota já foi usado; se ela acabar, o painel avisa.'}


def verificar_uso_claude(pasta):
    """Um pedido mínimo ao Haiku (sem ferramentas e sem guardar a conversa) só para o Claude informar o uso do plano."""
    exe = agente('claude').programa()
    if not exe:
        raise RuntimeError('O Claude Code não está instalado.')
    Path(pasta).mkdir(parents=True, exist_ok=True)
    try:
        r = subprocess.run([exe, '-p', 'Responda apenas: ok', '--model', 'haiku', '--output-format', 'stream-json', '--verbose',
                            '--max-turns', '1', '--tools', '', '--no-session-persistence', '--strict-mcp-config'],
                           cwd=pasta, capture_output=True, text=True, timeout=90, stdin=subprocess.DEVNULL,
                           **plataforma.run_kwargs())
    except (OSError, subprocess.SubprocessError) as erro:
        raise RuntimeError('Não consegui perguntar ao Claude: %s' % erro)
    for linha in r.stdout.splitlines():
        try:
            e = json.loads(linha)
        except ValueError:
            continue
        if isinstance(e, dict) and e.get('type') == 'rate_limit_event':
            salvar_uso_claude(e.get('rate_limit_info') or {})
    return uso('claude')


def agente(ident):
    return AGENTES.get(ident) or AGENTES['claude']


def _resumo_erro(stderr):
    """A linha que explica o erro (o resto do stderr costuma ser aviso)."""
    linhas = [l.strip() for l in stderr.splitlines() if l.strip()]
    for l in reversed(linhas):
        if re.search(r'error|erro|failed|denied|not logged|sign in', l, re.I):
            return l[:400]
    return linhas[-1][:400] if linhas else ''


# --------------------------------------------------------------------------------------------- o pedido
class Assistente:
    def __init__(self, emitir):
        self.emitir = emitir
        self.proc = None
        self._parado = False
        self._lock = threading.Lock()
        self.foto = {}                  # os arquivos de texto como estavam antes do último pedido
        self._marcas, self._vistos = {}, {}
        self._estados = {}              # agente -> (quando, estado): o agy leva ~2 s para responder
        self.agente_atual = 'claude'

    def _evento(self, tipo, **dados):
        self.emitir('assistente', dict(dados, tipo=tipo))

    # ------------------------------------------------------------ estado e login
    def estado(self, ident='claude', forcar=False):
        ag = agente(ident)
        quando, est = self._estados.get(ag.id, (0, None))
        if forcar or not est or time.time() - quando > (90 if est.get('logado') else 6):
            est = ag.estado()
            self._estados[ag.id] = (time.time(), est)
        return dict(est, agente=ag.id, nome=ag.nome, empresa=ag.empresa, pagina=ag.pagina,
                    instala_sozinho=bool(ag.instalar_cmd), rodando=self.rodando())

    def estados(self, forcar=False):
        """Os três de uma vez (em paralelo: o agy é o mais lento)."""
        saida = {}
        fios = [threading.Thread(target=lambda i=i: saida.__setitem__(i, self.estado(i, forcar)), daemon=True) for i in ORDEM]
        for f in fios:
            f.start()
        for f in fios:
            f.join(30)
        return {i: saida.get(i) or {'agente': i, 'nome': AGENTES[i].nome, 'instalado': False, 'logado': False} for i in ORDEM}

    def entrar(self, ident='claude'):
        self._estados.pop(agente(ident).id, None)
        return agente(ident).entrar()

    # ------------------------------------------------------------ pedido
    def rodando(self):
        return self.proc is not None and self.proc.poll() is None

    def enviar(self, projeto, pedido, sessao=None, modelo='', internet=False, ao_terminar=None, ident='claude',
               modo='projeto', imagens=(), esforco='', ja_fallback=False, ao_fallback=None, diretrizes=''):
        ag = agente(ident)
        if modelo and not modelo_compativel(ag.id, modelo) and not ja_fallback:
            if ao_fallback:
                ao_fallback(ag.id, modelo, f'modelo incompatível com {ag.nome}')
            self._evento('aviso', texto=f'Conflito com o modelo “{modelo}” no {ag.nome}: trocado automaticamente para o Padrão.')
            modelo = ''
            ja_fallback = True
        with self._lock:
            if self.rodando():
                raise RuntimeError('O %s ainda está trabalhando no pedido anterior.' % agente(self.agente_atual).nome)
            exe = ag.programa()
            if not exe:
                raise FileNotFoundError('O %s não está instalado neste computador.' % ag.nome)
            self.foto = fotografar(projeto)
            self._marcas, self._vistos = marcas(projeto), {}
            imagens = [i for i in imagens or () if (Path(projeto) / i).is_file()]
            args, entrada = ag.argumentos(exe, pedido, sessao, modelo, internet, modo, imagens, esforco, diretrizes)
            self._parado = False
            self.agente_atual = ag.id
            self.proc = subprocess.Popen(args, cwd=str(projeto), stdin=subprocess.PIPE if entrada is not None else subprocess.DEVNULL,
                                         stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding='utf-8',
                                         errors='replace', bufsize=1, **plataforma.popen_kwargs(nova_sessao=True))
            proc = self.proc
        if entrada is not None:
            try:
                proc.stdin.write(entrada)
                proc.stdin.close()
            except OSError:
                pass
        argumentos = (ag, proc, str(projeto), pedido, sessao, modelo, internet, ao_terminar, modo, imagens, esforco, ja_fallback, ao_fallback, diretrizes)
        threading.Thread(target=self._ler, args=argumentos, daemon=True, name='ptex-agente').start()
        return True

    def parar(self):
        proc = self.proc
        if proc is None or proc.poll() is not None:
            return False
        self._parado = True
        plataforma.matar_arvore(proc, espera=2)
        return True

    def _varrer(self, projeto, editados):
        """Arquivos de texto que mudaram desde a última olhada: cada um vira um evento 'editou'."""
        for rel, m in marcas(projeto).items():
            if self._marcas.get(rel) == m:
                continue
            self._marcas[rel] = m
            try:
                texto = (Path(projeto) / rel).read_text(encoding='utf-8', errors='replace')
            except OSError:
                continue
            antes = self._vistos.get(rel, self.foto.get(rel))
            if texto == antes:
                continue
            self._vistos[rel] = texto
            linha = 1 if antes is None else _primeira_diferenca(antes, texto)
            editados.append({'c': rel, 'linha': linha})
            self._evento('editou', c=rel, linha=linha, novo=rel not in self.foto)

    def _ler(self, ag, proc, projeto, pedido, sessao, modelo, internet, ao_terminar, modo='projeto', imagens=(), esforco='',
             ja_fallback=False, ao_fallback=None, diretrizes=''):
        leitura = modo == 'leitura'          # só lê: nada de procurar arquivos mudados
        inicio = time.time()
        erros = []
        threading.Thread(target=lambda: erros.extend(proc.stderr.read().splitlines()), daemon=True).start()
        ctx, editados, negadas, resultado, sessao_nova = {}, [], set(), None, sessao
        for linha in proc.stdout:
            try:
                e = json.loads(linha)
            except ValueError:
                continue
            if not isinstance(e, dict):
                continue
            for tipo, dados in ag.traduzir(e, ctx, projeto):
                if tipo == 'fim':
                    resultado = dados
                    continue
                if tipo == 'negada':
                    negadas.add(dados['nome'])
                    continue
                if tipo == 'uso':
                    salvar_uso_claude(dados['info'])
                    continue
                if tipo == 'inicio':
                    sessao_nova = dados.get('sessao') or sessao_nova
                self._evento(tipo, **dados)
                if tipo == 'ferramenta_fim' and not leitura:
                    self._varrer(projeto, editados)
        proc.wait()
        time.sleep(0.05)
        for f in (proc.stdout, proc.stderr):
            try:
                f.close()
            except OSError:
                pass
        if not leitura:
            self._varrer(projeto, editados)
        stderr = '\n'.join(erros[-12:]).strip()

        # a conversa guardada não existe mais (apagada ou de outra máquina): começa uma nova, uma vez
        if sessao and not resultado and not self._parado and ag.sessao_perdida(stderr):
            self.proc = None
            self._evento('aviso', texto='A conversa anterior não existe mais no %s; comecei uma nova.' % ag.nome)
            self.enviar(projeto, pedido, None, modelo, internet, ao_terminar, ag.id, modo, imagens, esforco, ja_fallback, ao_fallback, diretrizes)
            return
        if sessao and ag.id == 'agy' and re.search(r'conversation .* not found', stderr):
            self._evento('aviso', texto='A conversa anterior não existe mais no Antigravity; comecei uma nova.')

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
            erro = ctx.get('erro') or _resumo_erro(stderr) or 'O %s terminou sem responder.' % ag.nome
        elif r.get('erro'):
            erro = r['erro']

        # Conflito de modelo/esforço selecionado: troca automaticamente para o Padrão do agente e avisa
        if erro and not self._parado and not ja_fallback and (modelo or esforco) and _eh_conflito_modelo(erro, modelo, esforco):
            self.proc = None
            alvo = modelo or f'esforço {esforco}'
            if ao_fallback:
                try:
                    ao_fallback(ag.id, alvo, erro)
                except Exception:
                    pass
            self._evento('aviso', texto=f'Conflito com o modelo “{alvo}” no {ag.nome}: trocado automaticamente para o Padrão.')
            self.enviar(projeto, pedido, sessao, '', internet, ao_terminar, ag.id, modo, imagens, '', True, ao_fallback, diretrizes)
            return
        if erro and not self._parado and re.search(r'usage limit|rate limit|quota|RESOURCE_EXHAUSTED|out of credits', erro, re.I):
            erro = 'Você chegou ao limite de uso do %s. (%s)' % (ag.nome, erro.strip()[:300])
        fim = {
            'ok': not erro, 'erro': erro, 'parado': self._parado, 'sessao': r.get('sessao') or sessao_nova,
            'texto': r.get('texto', '') if not erro else '', 'duracao': round(time.time() - inicio, 1),
            'editados': unicos, 'negadas': sorted(negadas), 'agente': ag.id, 'modo': modo,
        }
        self.proc = None
        if ao_terminar:
            try:
                ao_terminar(fim)
            except Exception as falha:          # guardar o histórico nunca pode impedir o fim de chegar à página
                print('assistente:', falha)
        self._evento('fim', **fim)


_MODELOS_CLAUDE_OK = {'haiku', 'sonnet', 'opus', 'fable'}
_RX_ERRO_AUT = re.compile(r'sign\s*in|not\s+logged|login|unauthoriz|não está instalado|demorou demais|rate\s*limit|usage\s*limit|out of credits', re.I)
_RX_ERRO_MODELO = re.compile(
    r'model|effort|reasoning|invalid|not\s*found|unsupported|unavailable|unknown|does\s+not\s+exist|'
    r'not\s+available|not\s+enabled|incompatible|conflict|not\s+supported|terminou sem responder|\b400\b|\b404\b',
    re.I,
)


def modelo_compativel(ident, modelo):
    """Confere incompatibilidades óbvias entre agente e nome de modelo antes mesmo de chamar o CLI."""
    m = str(modelo or '').strip().lower()
    if not m:
        return True
    if ident == 'claude':
        return m in _MODELOS_CLAUDE_OK or m.startswith('claude')
    if ident == 'codex':
        return m not in _MODELOS_CLAUDE_OK and not m.startswith(('claude', 'gemini'))
    if ident == 'agy':
        _, lista = Antigravity._cache_modelos
        if lista:
            ids = {str(x[0]).strip().lower() for x in lista if x}
            if m in ids:
                return True
            # Se temos cache fresco do Antigravity e o modelo não está lá, é incompatível
            return False
        if m in _MODELOS_CLAUDE_OK or m.startswith('codex'):
            return False
    return True


def _eh_conflito_modelo(erro, modelo, esforco):
    if not (modelo or esforco):
        return False
    txt = str(erro or '')
    if _RX_ERRO_AUT.search(txt):
        return False
    return bool(_RX_ERRO_MODELO.search(txt) or modelo)


def _executar_consulta_rapida(ag, exe, cwd, prompt, modelo, esforco, timeout):
    args, entrada = ag.argumentos(exe, prompt, None, modelo or '', False, 'leitura', (), esforco or '')
    try:
        r = subprocess.run(
            args, cwd=cwd, input=entrada, capture_output=True, text=True,
            encoding='utf-8', errors='replace', timeout=timeout, **plataforma.run_kwargs(),
        )
    except subprocess.TimeoutExpired:
        raise RuntimeError('O %s demorou demais para responder.' % ag.nome)
    except OSError as erro:
        raise RuntimeError('Não consegui chamar o %s: %s' % (ag.nome, erro))

    ctx, partes_texto, resultado = {}, [], None
    for linha in (r.stdout or '').splitlines():
        try:
            ev = json.loads(linha)
        except ValueError:
            continue
        if not isinstance(ev, dict):
            continue
        for tipo, dados in ag.traduzir(ev, ctx, cwd):
            if tipo == 'texto' and dados.get('t'):
                partes_texto.append(dados['t'])
            elif tipo == 'fim':
                resultado = dados
            elif tipo == 'uso':
                salvar_uso_claude(dados['info'])

    stderr = (r.stderr or '').strip()
    if resultado and resultado.get('erro'):
        raise RuntimeError(str(resultado['erro']))
    texto = (resultado.get('texto') if resultado else '') or ''.join(partes_texto)
    texto = texto.strip()
    if not texto:
        erro = ctx.get('erro') or _resumo_erro(stderr) or ('O %s terminou sem responder.' % ag.nome)
        raise RuntimeError(erro)
    return texto


def consulta_rapida(projeto, prompt, ident='claude', modelo='', esforco='', timeout=90, ao_fallback=None):
    """Chamada única, isolada e somente leitura a um agente ('?', tradução, capa de cartão).
    Se houver conflito com o modelo/esforço selecionado, tenta automaticamente com o Padrão e chama `ao_fallback`."""
    ag = agente(ident)
    exe = ag.programa()
    if not exe:
        raise FileNotFoundError('O %s não está instalado neste computador.' % ag.nome)
    cwd = str(projeto) if projeto and Path(projeto).is_dir() else str(Path.home())
    mod_atual = str(modelo or '').strip()
    esf_atual = str(esforco or '').strip()

    if mod_atual and not modelo_compativel(ag.id, mod_atual):
        if ao_fallback:
            ao_fallback(ag.id, mod_atual, f'modelo incompatível com {ag.nome}')
        mod_atual = ''

    try:
        texto = _executar_consulta_rapida(ag, exe, cwd, prompt, mod_atual, esf_atual, timeout)
        return texto, ag.id
    except RuntimeError as erro:
        if (mod_atual or esf_atual) and _eh_conflito_modelo(str(erro), mod_atual, esf_atual):
            alvo = mod_atual or f'esforço {esf_atual}'
            texto = _executar_consulta_rapida(ag, exe, cwd, prompt, '', '', timeout)
            if ao_fallback:
                ao_fallback(ag.id, alvo, str(erro))
            return texto, ag.id
        raise
