"""Núcleo do PhysicsTEX: projetos, arquivos, compilação e configurações.

Todo método `rpc_*` pode ser chamado pela página (POST /rpc). Os eventos
(compilação, mudanças no disco, instalação) vão para a página por /eventos.
"""
import json
import hashlib
import os
import re
import shutil
import subprocess
import threading
import time
from pathlib import Path

from . import VERSAO, assistente, cartoes_revisao, comandos, comparacao, compilacao, dependencias, dicionario, estudo, estatisticas, estrutura, historico, leitura, locais, modelos, nuvem, ortografia, pacote, plataforma, referencias, revisao, scan, sincronia, vigia
from .eventos import Eventos

PADRAO = {
    'tema_modo': 'escuro',            # escuro | claro | sistema
    'tema_escuro': 'grafite',
    'tema_claro': 'papel',
    'tamanho_fonte': 14,
    'altura_linha': 1.6,
    'quebra_linha': True,
    'historico': True,                   # 3.13: cópia leve do projeto a cada compilação que dá certo
    'inicio_aba': 'projetos',            # 3.9: a aba da tela inicial (projetos ou leituras)
    'previa_formulas': True,             # 3.9: balão com a fórmula desenhada (KaTeX) sob o cursor
    'numeros_linha': True,
    'recuo': 4,
    'compilar_ao_salvar': True,
    'compilar_ao_abrir': True,
    'motor': 'auto',
    'pdf_na_pasta': True,
    'pdf_com_erros': False,
    'mostrar_avisos': True,
    'mostrar_caixas': False,
    'clique_pdf': 'simples',          # simples | duplo | ctrl
    'pdf_escuro': False,
    'pdf_lado': 'direita',
    'barra_auto': False,
    'barra_sistema': plataforma.WINDOWS,
    'mostrar_ocultos': False,
    'cor_destaque': '',               # '' = a do tema
    'escala_interface': 1.0 if plataforma.WINDOWS else 1.25,
    'tamanho_arvore': 18,             # 'auto' (acompanha a largura do painel) ou px
    'animacoes': True,
    'linha_atual': True,
    'chaves_coloridas': True,
    'cursor': 'linha',                # linha | bloco | sublinhado
    'cursor_pisca': True,
    'largura_texto': 0,               # 0 = sem limite; senão, colunas
    'pdf_cor': 'normal',              # normal | escuro | sepia
    'pdf_barra': 'sempre',            # sempre (fixa no topo do PDF) | mouse (aparece no topo ao passar o mouse) | nunca
    'novidades_vistas': '',
    'versao_config': 7,
    'pdf_zoom': 'largura',            # largura | pagina
    'ao_abrir': 'inicio',             # inicio | ultimo
    'tamanho_botoes_janela': 26,      # px dos botões minimizar/maximizar/fechar
    'tamanho_icones': 22,             # px dos ícones das barras
    'comandos': None,                 # None = só os padrões (physicstex/comandos.py)
    'comandos_removidos': [],
    'atalhos_app': {},                # sobrescritas dos atalhos padrão do app ({id_acao: 'Ctrl+...' ou ''})
    'comandos_visiveis': False,
    'pdf_duas': False,                 # PDF com duas páginas lado a lado
    'recuar_ao_salvar': True,          # refaz o recuo dos .tex a cada Ctrl+S
    'revisao_resumo': True,            # PDF de revisão salvo com uma página final listando as notas
    'revisao_ativa': True,             # o botão Revisar e tudo da revisão (desligado: some da tela)
    'tutorial_estado': 'pendente',     # pendente (aparece na tela inicial) | feito
    'tutorial_ate': 0,                 # pedido de novo nas configurações: fica na tela inicial até este instante
    'tema_personalizado': None,        # (até a 2.2: um só, sem nome; migra para temas_personalizados)
    'temas_personalizados': [],        # [{'id', 'nome', 'base', 'cores', 'escuro'}]; escolhido como 'p:<id>'
    'comandos_quebra': False,          # barra de comandos em várias linhas
    'ortografia': 'auto',              # auto (pelo babel do projeto) | pt_BR | en_US | desligado
    'ortografia_ingles': True,         # no texto em português, aceitar também palavras em inglês
    'agente_padrao': 'claude',         # agente de IA que o painel usa ao abrir: claude | agy | codex
    'assistente_modelo': 'haiku',      # Claude: '' = o padrão do Claude Code | fable | opus | sonnet | haiku (o mais rápido e econômico)
    'assistente_modelo_agy': '',       # Antigravity: '' = o padrão do agy | um id de `agy models`
    'assistente_modelo_codex': '',     # Codex: '' = o padrão do codex | um slug do models_cache.json
    'assistente_compilar': True,       # compila depois que o agente edita
    'assistente_internet': False,      # deixa o agente pesquisar na internet
    'autor': '',
    'comandos_grupos': ['comuns', 'tipo', 'projeto'],   # o que a barra de comandos mostra: universais, do assunto, deste projeto
    'nome_confirmado': False,          # na primeira vez, o app pergunta o nome (saudação e autor dos projetos novos)
    'projetos': [],
    'leituras': [],                    # PDFs lidos no modo leitura: [{'chave', 'nome', 'aberto_em'}]
    'leitura_painel': 0.4,             # modo leitura: largura do painel do agente (fração da área)
    'ultimo_projeto': None,
}

# Limites dos ajustes de tamanho: fora deles o layout quebra.
LIMITES = {
    'tamanho_fonte': (10, 28), 'altura_linha': (1.2, 2.4), 'escala_interface': (0.8, 1.5), 'recuo': (2, 8),
    'tamanho_arvore': (11, 22), 'tamanho_botoes_janela': (16, 32), 'tamanho_icones': (16, 26), 'largura_texto': (60, 160),
    'leitura_painel': (0.18, 0.82),
}


def limitar(chave, valor):
    if chave not in LIMITES:
        return valor
    if chave == 'tamanho_arvore' and valor == 'auto':
        return valor
    if chave == 'largura_texto' and not valor:
        return 0
    minimo, maximo = LIMITES[chave]
    try:
        v = float(valor)
    except (TypeError, ValueError):
        return PADRAO[chave]
    v = max(minimo, min(maximo, v))
    return int(round(v)) if isinstance(minimo, int) else round(v, 2)


TEMAS_CLAROS = {'claro', 'papel', 'catppuccin-latte', 'gruvbox-claro', 'solarized-claro'}


def _temas_limpos(lista):
    """Visuais personalizados: cada um com id, nome, tema de base, cores e se é escuro ou claro."""
    saida, ids = [], set()
    for t in (lista if isinstance(lista, list) else [])[:40]:
        limpo = _tema_limpo(t)
        ident = str((t or {}).get('id', '')) if isinstance(t, dict) else ''
        if not limpo or not re.fullmatch(r'[a-z0-9]{1,16}', ident) or ident in ids:
            continue
        ids.add(ident)
        nome = ' '.join(str(t.get('nome') or '').split())[:60] or 'Visual personalizado'
        escuro = t.get('escuro')
        saida.append(dict(limpo, id=ident, nome=nome,
                          escuro=bool(escuro) if isinstance(escuro, bool) else limpo['base'] not in TEMAS_CLAROS))
    return saida


def _tema_limpo(t):
    """Tema personalizado: só aceita {'base': id, 'cores': {'--variável': '#rrggbb'}}."""
    if not isinstance(t, dict) or not isinstance(t.get('base'), str):
        return None
    cores = {k: v.lower() for k, v in (t.get('cores') or {}).items()
             if isinstance(k, str) and re.fullmatch(r'--(fundo|sx-[a-z]+)', k) and isinstance(v, str) and re.fullmatch(r'#[0-9a-fA-F]{6}', v)}
    return {'base': t['base'][:40], 'cores': cores}


_ATALHO_APP_RE = re.compile(r'^(Ctrl\+)?(Alt\+)?(Shift\+)?([A-Z0-9]|F\d{1,2}|Enter|[\[\];\',./\\`=-])$')


def _atalhos_app_limpos(d):
    """Sobrescritas dos atalhos padrão do PhysicsTEX: {id_acao: combo_ou_vazio}."""
    if not isinstance(d, dict):
        return {}
    saida = {}
    for k, v in list(d.items())[:100]:
        if not isinstance(k, str) or not re.fullmatch(r'[a-z0-9_]{1,40}', k):
            continue
        val = str(v or '').strip()
        if val == '' or _ATALHO_APP_RE.match(val):
            saida[k] = val
    return saida


OCULTAR_PASTAS = {'.git', '__pycache__', 'node_modules', '.vscode', '.idea', '.physicstex'}
AUXILIARES = ('.aux', '.log', '.fls', '.fdb_latexmk', '.synctex.gz', '.synctex', '.synctex(busy)', '.out', '.toc',
              '.lof', '.lot', '.bbl', '.blg', '.bcf', '.run.xml', '.nav', '.snm', '.vrb', '.xdv', '.dvi', '.idx',
              '.ilg', '.ind', '.glo', '.gls', '.glg', '.acn', '.acr', '.alg', '.ist', '.loa', '.thm', '.ptex-tmp')
TEXTO = ('.tex', '.bib', '.sty', '.cls', '.bst', '.bbx', '.cbx', '.txt', '.md', '.tikz', '.pgf', '.py', '.sh', '.json',
         '.yaml', '.yml', '.cfg', '.csv', '.dat', '.lua', '.ltx', '.dtx', '.ins', '.gitignore', '.latexmkrc', '.log', '.def')
IMAGENS = ('.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.bmp')
LIMITE_LEITURA = 8 * 1024 * 1024
LIMITE_ARVORE = 20000


def _natural(nome):
    return [int(t) if t.isdigit() else t.casefold() for t in re.split(r'(\d+)', nome)]


def _sem_comentario(linha):
    return re.split(r'(?<!\\)%', linha, maxsplit=1)[0]


class Nucleo:
    def __init__(self, abrir=None):
        self.eventos = Eventos()
        self.emitir = self.eventos.emitir
        self._cfg_arquivo = locais.pasta_config() / 'config.json'
        self.cfg = self._carregar_cfg()
        self.lock = threading.RLock()
        self.projeto = None
        self.abertos = []
        self.mtimes = {}
        self.compilador = compilacao.Compilador(self.emitir)
        self.compilador.ao_sucesso = self._historico_tirar
        self.corretor = ortografia.Corretor(locais.pasta_config())
        self.assistente = assistente.Assistente(self.emitir)
        self.leitura = None            # modo leitura: {'chave', 'nome', 'caminho', 'pasta'} do PDF aberto
        self.nuvem = nuvem.Nuvem(self.emitir, self._dados_projeto, self._gravar_projeto)
        self.conexao = nuvem.Conexao(self.emitir, self.rpc_abrir_url, ao_conectar=lambda _q: self.nuvem.contas(novamente=True, esperar=0),
                                     registro=locais.pasta_cache() / 'conexoes.log')
        threading.Timer(2, lambda: self.nuvem.contas(esperar=0)).start()     # conta do GitHub já verificada ao abrir o painel
        self.ui = None                 # janela GTK: escolher_pasta(), acao_janela()
        self.abrir_inicial = self._alvo(abrir) if abrir else None
        self._assinatura = None
        self._pacotes = None
        self._depend = None
        self.vigia = vigia.Vigia(self._verificar_mudancas, ignorar=OCULTAR_PASTAS)

    # ------------------------------------------------------------------ config
    def _carregar_cfg(self):
        cfg = dict(PADRAO)
        salvo = {}
        try:
            salvo = json.loads(self._cfg_arquivo.read_text(encoding='utf-8'))
            cfg.update(salvo)
        except (OSError, ValueError):
            pass
        if salvo and salvo.get('versao_config', 1) < 2:   # vindo da 1.0/1.1: a barra do PDF agora fica fixa no topo
            if salvo.get('pdf_barra', 'mouse') == 'mouse':
                cfg['pdf_barra'] = 'sempre'
        if salvo and salvo.get('versao_config', 1) < 3:   # 1.3: a barra de ícones (agora à direita) aparece por padrão
            cfg['barra_auto'] = False
        if salvo and salvo.get('versao_config', 1) < 5:   # 1.4: barra horizontal, só o botão antes do minimizar a oculta
            cfg['barra_auto'] = False
        if salvo and salvo.get('versao_config', 1) < 6:   # 2.0: o tutorial aparece uma vez também para quem já usava
            cfg['tutorial_estado'] = 'pendente'
        if salvo and salvo.get('versao_config', 1) < 8:   # 5.1: abrir na tela inicial (Home) por padrão
            cfg['ao_abrir'] = 'inicio'
        if cfg.get('tema_personalizado') and not cfg.get('temas_personalizados'):
            # 2.3: o tema personalizado único (sem nome) vira o primeiro "visual personalizado" da lista
            antigo = _tema_limpo(cfg['tema_personalizado'])
            if antigo:
                if cfg.get('tema_escuro') == 'personalizado':
                    escuro = True
                elif cfg.get('tema_claro') == 'personalizado':
                    escuro = False
                else:
                    escuro = antigo['base'] not in TEMAS_CLAROS
                cfg['temas_personalizados'] = [dict(antigo, id='p1', nome='Visual personalizado #1', escuro=escuro)]
        cfg['tema_personalizado'] = None
        for k in ('tema_escuro', 'tema_claro'):
            if cfg.get(k) == 'personalizado':
                cfg[k] = 'p:p1' if cfg.get('temas_personalizados') else PADRAO[k]
        cfg['temas_personalizados'] = _temas_limpos(cfg.get('temas_personalizados'))
        cfg['atalhos_app'] = _atalhos_app_limpos(cfg.get('atalhos_app'))
        cfg['versao_config'] = 8
        for k in LIMITES:
            if k in cfg:
                cfg[k] = limitar(k, cfg[k])
        if cfg.get('pdf_escuro') and cfg.get('pdf_cor', 'normal') == 'normal':   # opção da 1.0
            cfg['pdf_cor'] = 'escuro'
            cfg['pdf_escuro'] = False
        # opções que deixaram de existir (fonte do editor, setas de dobrar e sugestões agora são fixas; só o Tab aceita)
        for k in ('fonte_editor', 'autocompletar', 'enter_aceita', 'mostrar_dobras'):
            cfg.pop(k, None)
        if salvo and 'nome_confirmado' not in salvo and salvo.get('autor'):
            cfg['nome_confirmado'] = True      # quem já usava antes da pergunta não é perguntado
        if not cfg.get('autor'):
            try:
                cfg['autor'] = subprocess.run(['git', 'config', '--global', 'user.name'], capture_output=True,
                                              text=True, timeout=5, **plataforma.run_kwargs()).stdout.strip()
            except (OSError, subprocess.SubprocessError):
                pass
        return cfg

    def _salvar_cfg(self):
        tmp = self._cfg_arquivo.with_suffix('.tmp')
        tmp.write_text(json.dumps(self.cfg, ensure_ascii=False, indent=2), encoding='utf-8')
        os.replace(tmp, self._cfg_arquivo)

    def _dados_projeto(self, caminho):
        arq = locais.pasta_config() / 'projetos' / (locais.chave(caminho) + '.json')
        try:
            return json.loads(arq.read_text(encoding='utf-8'))
        except (OSError, ValueError):
            return {}

    def _gravar_projeto(self, caminho, dados):
        pasta = locais.pasta_config() / 'projetos'
        pasta.mkdir(parents=True, exist_ok=True)
        atual = self._dados_projeto(caminho)
        atual.update(dados)
        atual['caminho'] = str(caminho)
        (pasta / (locais.chave(caminho) + '.json')).write_text(json.dumps(atual, ensure_ascii=False), encoding='utf-8')

    # ------------------------------------------------------------------ caminhos
    def _p(self, rel, existir=False):
        """Caminho absoluto de `rel` dentro do projeto aberto (recusa sair dele, inclusive por symlinks)."""
        if not self.projeto:
            raise LookupError('Nenhum projeto aberto.')
        rel = (rel or '').replace('\\', '/').strip('/')
        proj = self.projeto.resolve()
        alvo = (proj / rel).resolve() if rel else proj
        if alvo != proj and proj not in alvo.parents:
            raise PermissionError('Caminho fora do projeto: %s' % rel)
        if existir and not alvo.exists():
            raise FileNotFoundError('Não existe: %s' % rel)
        return alvo

    def _rel(self, caminho):
        return os.path.relpath(str(caminho), str(self.projeto)).replace(os.sep, '/')

    @staticmethod
    def _alvo(caminho):
        """Projeto (e arquivo) para um caminho vindo da linha de comando."""
        p = Path(caminho).expanduser().resolve()
        if p.is_dir():
            return {'projeto': str(p), 'arquivo': None}
        if p.is_file() and p.suffix.lower() == '.pdf':
            return {'leitura': str(p)}                 # um PDF abre no modo leitura
        if p.is_file():
            pasta = p.parent
            for candidato in [p.parent] + list(p.parent.parents)[:4]:
                if (candidato / 'main.tex').is_file() or (candidato / '.git').exists():
                    pasta = candidato
                    break
            return {'projeto': str(pasta), 'arquivo': os.path.relpath(p, pasta).replace(os.sep, '/')}
        return None

    def _principal(self, projeto=None):
        projeto = Path(projeto or self.projeto)
        escolhido = self._dados_projeto(projeto).get('principal')
        if escolhido and (projeto / escolhido).is_file():
            return escolhido
        if (projeto / 'main.tex').is_file():
            return 'main.tex'
        candidatos = sorted(projeto.glob('*.tex'), key=lambda p: _natural(p.name))
        for c in candidatos:
            if compilacao.RE_DOCCLASS.search(compilacao.cabecalho(c, 100000)):
                return c.name
        return candidatos[0].name if candidatos else None

    # ------------------------------------------------------------------ início
    def rpc_iniciar(self):
        abrir = self.abrir_inicial
        if not abrir and self.cfg.get('ao_abrir') != 'inicio' and self.cfg.get('ultimo_projeto') and Path(self.cfg['ultimo_projeto']).is_dir():
            abrir = {'projeto': self.cfg['ultimo_projeto'], 'arquivo': None}
        self.abrir_inicial = None
        return {
            'versao': VERSAO, 'cfg': self.cfg, 'projetos': self.rpc_projetos(), 'seq': self.eventos.seq,
            'abrir': abrir, 'modelos': modelos.listar(), 'janela_nativa': self.ui is not None,
            'tema_sistema': self.ui.tema_sistema() if self.ui else None,
            'dependencias': self.rpc_dependencias(), 'comandos': self.rpc_comandos(), 'limites': LIMITES,
            'leituras': self.rpc_leituras(),
        }

    def rpc_info_sistema(self):
        """Informações básicas do ambiente para relatos de bug (sem dados pessoais nem caminhos)."""
        import platform
        return {
            'versao': VERSAO, 'distro': plataforma.nome_sistema(),
            'python': platform.python_version(), 'sessao': plataforma.sessao_sistema(),
            'sistema': 'windows' if plataforma.WINDOWS else 'linux',
        }

    # ------------------------------------------------------------------ comandos personalizados
    def rpc_comandos(self):
        return comandos.mesclar(self.cfg.get('comandos'))

    def rpc_comandos_salvar(self, estrutura):
        antes = comandos.normalizar(self.cfg.get('comandos')) or {}
        with self.lock:
            self.cfg['comandos'] = comandos.salvar(estrutura, antes.get('removidos'))
            self._salvar_cfg()
        return self.rpc_comandos()

    def rpc_comandos_projeto(self):
        """Os comandos deste projeto: os criados (no arquivo da pasta) e os \\newcommand dele (detectados)."""
        if not self.projeto or self.projeto == self._pasta_tutorial():
            return {'comandos': [], 'detectados': [], 'ignorados': []}
        d = comandos.projeto_ler(self.projeto)
        ign = set(d['ignorados'])
        todos = comandos.detectar_macros(self.projeto)
        # macros: as definições de todos (mesmo os escondidos da barra), para a prévia das fórmulas no editor
        return dict(d, detectados=[c for c in todos if c['id'] not in ign],
                    macros={c['rotulo']: c['katex'] for c in todos if c.get('katex') is not None})

    def rpc_comandos_projeto_salvar(self, comandos_projeto, ignorados=None):
        if not self.projeto or self.projeto == self._pasta_tutorial():
            raise PermissionError('Abra um projeto seu para guardar comandos nele.')
        antes = comandos.projeto_ler(self.projeto)
        comandos.projeto_salvar(self.projeto, comandos_projeto, antes['ignorados'] if ignorados is None else ignorados)
        return self.rpc_comandos_projeto()

    def rpc_comandos_restaurar(self):
        with self.lock:
            self.cfg['comandos'] = comandos.restaurar(self.cfg.get('comandos'))
            self._salvar_cfg()
        return self.rpc_comandos()

    def rpc_tipo(self, tipo=None):
        """O assunto do projeto (compatibilidade: o primeiro de rpc_tipos)."""
        if tipo:
            return (self.rpc_tipos([tipo]) or [None])[0]
        return (self.rpc_tipos() or [None])[0]

    def rpc_tipos(self, tipos=None):
        """Os assuntos (tipos de física) do projeto aberto: quantos quiser, ou nenhum. Os comandos de todos eles
        aparecem na barra. Sem valor: lê (projetos antigos guardavam um só, em 'tipo'; sem nada, adivinha um)."""
        if not self.projeto:
            return None
        if tipos is not None:
            limpos = []
            for t in tipos if isinstance(tipos, list) else []:
                t = str(t)[:80]
                if t and t not in limpos:
                    limpos.append(t)
            self._gravar_projeto(self.projeto, {'tipos': limpos[:40]})
            return limpos[:40]
        dados = self._dados_projeto(self.projeto)
        if isinstance(dados.get('tipos'), list):
            return dados['tipos']
        if dados.get('tipo'):
            return [dados['tipo']]
        principal = self._principal()
        amostra = compilacao.cabecalho(self.projeto / principal, 4000) if principal else ''
        return [comandos.detectar_tipo(self.projeto.name, amostra)]


    # ------------------------------------------------------------------ modelos e prévias
    def rpc_fontes(self):
        d = self.rpc_dependencias()
        instalados = {i['id']: i['ok'] for i in d['itens']}
        return modelos.listar_fontes(instalados)

    def rpc_amostra_fonte(self, fonte):
        return modelos.amostra_fonte(fonte, locais.pasta_cache())

    def rpc_previa_modelo(self, modelo, fonte='latin-modern'):
        return modelos.previa(modelo, fonte, locais.pasta_cache())

    def imagem_previa(self, chave, pagina):
        return modelos.imagem_previa(locais.pasta_cache(), chave, pagina)

    def rpc_config(self, valores):
        proibidas = {'projetos', 'ultimo_projeto', 'leituras'}
        with self.lock:
            for k, v in (valores or {}).items():
                if k in PADRAO and k not in proibidas | {'comandos', 'comandos_removidos'}:
                    if k == 'agente_padrao' and v not in assistente.ORDEM:
                        v = 'claude'
                    if k.startswith('assistente_modelo') and not re.match(r'^[\w.-]{0,80}$', str(v or '')):
                        v = ''
                    if k == 'inicio_aba' and v not in ('projetos', 'leituras', 'cartoes'):
                        v = 'projetos'
                    if k == 'comandos_grupos':
                        v = [g for g in ('comuns', 'tipo', 'projeto') if g in (v if isinstance(v, list) else [])]
                    self.cfg[k] = (_tema_limpo(v) if k == 'tema_personalizado' else
                                   _temas_limpos(v) if k == 'temas_personalizados' else
                                   _atalhos_app_limpos(v) if k == 'atalhos_app' else limitar(k, v))
            self._salvar_cfg()
        if self.ui and 'barra_sistema' in (valores or {}):
            self.ui.decoracao(bool(self.cfg['barra_sistema']))
        if self.ui and 'escala_interface' in (valores or {}):
            self.ui.acao_janela('zoom', self.cfg['escala_interface'])
        return self.cfg

    # ------------------------------------------------------------------ projetos
    def rpc_projetos(self):
        lista = []
        for item in self.cfg.get('projetos', []):
            p = Path(item['caminho'])
            principal = self._principal(p) if p.is_dir() else None
            pdf = (p / principal).with_suffix('.pdf') if principal else None
            lista.append({
                'caminho': str(p), 'nome': p.name, 'existe': p.is_dir(), 'principal': principal,
                'aberto_em': item.get('aberto_em'), 'tempo': int(item.get('tempo') or 0), 'tem_pdf': bool(pdf and pdf.is_file()),
                'pdf_mtime': int(pdf.stat().st_mtime) if pdf and pdf.is_file() else 0,
            })
        lista.sort(key=lambda x: -(x['aberto_em'] or 0))
        return lista

    def _registrar(self, caminho):
        caminho = str(Path(caminho).resolve())
        with self.lock:
            lista = [i for i in self.cfg.get('projetos', []) if i['caminho'] != caminho]
            antigo = next((i for i in self.cfg.get('projetos', []) if i['caminho'] == caminho), {})
            lista.append({'caminho': caminho, 'aberto_em': antigo.get('aberto_em'), 'tempo': int(antigo.get('tempo') or 0)})
            self.cfg['projetos'] = lista
            self._salvar_cfg()

    def rpc_abrir_projeto(self, caminho):
        self.assistente.parar()                # o pedido em andamento era do projeto anterior
        self.leitura = None
        p = Path(caminho).expanduser().resolve()
        if not p.is_dir():
            raise FileNotFoundError('A pasta não existe mais: %s' % caminho)
        if self.projeto and self.projeto != p and self.nuvem.pendente(self.projeto):
            self.nuvem.enviar(self.projeto, 'ao trocar de projeto')
        if p != self._pasta_tutorial():
            self.nuvem.ao_abrir(p)
        with self.lock:
            self.projeto = p
            self.abertos = []
            self._assinatura = None
            if p != self._pasta_tutorial():
                antigo = next((i for i in self.cfg.get('projetos', []) if i['caminho'] == str(p)), {})
                lista = [i for i in self.cfg.get('projetos', []) if i['caminho'] != str(p)]
                lista.append({'caminho': str(p), 'aberto_em': time.time(), 'tempo': int(antigo.get('tempo') or 0)})
                self.cfg['projetos'] = lista
                self.cfg['ultimo_projeto'] = str(p)
                self._salvar_cfg()
        self.vigia.definir(p)
        dados = self._dados_projeto(p)
        principal = self._principal(p)
        if self.cfg.get('compilar_ao_abrir') and principal:
            raiz = p / principal
            if not (compilacao.pasta_de(raiz) / 'visor.synctex.gz').is_file():
                self.compilador.compilar(raiz, p, self._opcoes(dados))
        return {
            'caminho': str(p), 'nome': p.name, 'principal': principal, 'arvore': self.rpc_arvore(),
            'sessao': dados.get('sessao') or {}, 'motor': dados.get('motor', 'auto'),
            'shell_escape': bool(dados.get('shell_escape')),
            'somente_leitura': p == self._pasta_tutorial(),
        }

    def rpc_tempo(self, segundos):
        """Soma tempo dedicado ao projeto aberto (a página só conta com o projeto na tela e com alteração nos últimos 5 min)."""
        if not self.projeto or self.projeto == self._pasta_tutorial():
            return False
        s = max(0, min(int(segundos or 0), 3600))
        with self.lock:
            for item in self.cfg.get('projetos', []):
                if item['caminho'] == str(self.projeto):
                    item['tempo'] = int(item.get('tempo') or 0) + s
                    self._salvar_cfg()
                    return item['tempo']
        return False

    def rpc_fechar_projeto(self):
        self.assistente.parar()                # o pedido em andamento era deste projeto
        self.leitura = None
        if self.projeto and self.nuvem.pendente(self.projeto):
            self.nuvem.enviar(self.projeto, 'ao fechar o projeto')
        with self.lock:
            era_tutorial = self.projeto == self._pasta_tutorial()
            self.projeto = None
            self.abertos = []
            if not era_tutorial:
                self.cfg['ultimo_projeto'] = None
                self._salvar_cfg()
        self.vigia.definir(None)
        return True

    # ------------------------------------------------------------------ tutorial
    @staticmethod
    def _pasta_tutorial():
        return (locais.pasta_cache() / 'tutorial' / 'Tutorial do PhysicsTEX').resolve()

    def rpc_tutorial_preparar(self):
        """Cópia nova do projeto de exemplo (o tutorial não deixa editar, mas recomeça sempre do original)."""
        origem = Path(__file__).resolve().parent.parent / 'dados' / 'tutorial'
        destino = self._pasta_tutorial()
        destino.mkdir(parents=True, exist_ok=True)
        for arq in origem.iterdir():
            if arq.is_file():
                shutil.copyfile(arq, destino / arq.name)
        return {'caminho': str(destino)}

    def _gravavel(self):
        if self.projeto and self.projeto == self._pasta_tutorial():
            raise LookupError('O projeto do tutorial é só para olhar: não dá para alterá-lo.')

    @staticmethod
    def _parece_projeto(pasta):
        for f in sorted(Path(pasta).glob('*.tex'))[:30]:
            if compilacao.RE_DOCCLASS.search(compilacao.cabecalho(f, 60000)):
                return True
        return False

    def rpc_adicionar_projeto(self, caminho):
        p = Path(caminho).expanduser().resolve()
        if not p.is_dir():
            raise FileNotFoundError('Pasta não encontrada.')
        self._registrar(p)
        return self.rpc_projetos()

    def rpc_adicionar_pasta(self, caminho):
        """Adiciona cada subpasta que tem um documento LaTeX (ou a própria pasta)."""
        p = Path(caminho).expanduser().resolve()
        if not p.is_dir():
            raise FileNotFoundError('Pasta não encontrada.')
        achados = [d for d in sorted(p.iterdir(), key=lambda d: _natural(d.name))
                   if d.is_dir() and not d.name.startswith('.') and self._parece_projeto(d)]
        if not achados and self._parece_projeto(p):
            achados = [p]
        for d in achados:
            self._registrar(d)
        return {'adicionados': len(achados), 'projetos': self.rpc_projetos()}

    def rpc_remover_projeto(self, caminho):
        with self.lock:
            self.cfg['projetos'] = [i for i in self.cfg.get('projetos', []) if i['caminho'] != caminho]
            if self.cfg.get('ultimo_projeto') == caminho:
                self.cfg['ultimo_projeto'] = None
            self._salvar_cfg()
        return self.rpc_projetos()

    def rpc_criar_projeto(self, pasta, nome, modelo='notas', titulo='', autor='', git=False, fonte='latin-modern', tipo=None):
        nome = (nome or '').strip()
        if plataforma.nome_pasta_invalido(nome):
            raise ValueError('Dê um nome válido à pasta do projeto.')
        destino = Path(pasta).expanduser().resolve() / nome
        modelos.criar(destino, modelo, titulo or nome, autor, git, fonte=fonte)
        if tipo:
            self._gravar_projeto(destino, {'tipos': [tipo]})
        if autor and autor != self.cfg.get('autor'):
            self.cfg['autor'] = autor
            self._salvar_cfg()
        self._registrar(destino)
        return {'caminho': str(destino)}

    def rpc_escolher_scan(self):
        """Diálogo do sistema para escolher imagens ou PDF escaneado para transcrever (3.12)."""
        if self.ui:
            return self.ui.escolher_arquivos(
                'Escolher PDF ou imagens do scan',
                'PDF e imagens',
                ['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'image/bmp', 'image/gif'],
                ['*.pdf', '*.PDF', '*.png', '*.PNG', '*.jpg', '*.jpeg', '*.JPG', '*.JPEG', '*.webp', '*.bmp', '*.gif'],
            )
        return []

    def rpc_inspecionar_scan(self, caminhos):
        """Valida arquivos escolhidos para scan (tipo, tamanho e nº de páginas de PDF) antes de iniciar (3.12)."""
        aceitos, avisos = [], []
        for c in (caminhos or []):
            try:
                aceitos.append(scan.inspecionar_arquivo(c))
            except Exception as e:
                avisos.append(str(e))
        return {'aceitos': aceitos, 'avisos': avisos}

    def rpc_criar_de_scan(self, pasta, nome, entradas, modelo='auto', estilo='fiel', projeto_ref=None, instrucoes='', fonte='latin-modern', tipo=None, autor=''):
        """Cria um projeto novo a partir de um scan (imagens ou PDF) e prepara o prompt para o agente (3.12)."""
        nome = (nome or '').strip()
        if plataforma.nome_pasta_invalido(nome):
            raise ValueError('Dê um nome válido à pasta do projeto.')
        if not entradas:
            raise ValueError('Adicione pelo menos uma imagem ou um PDF escaneado.')
        destino = Path(pasta).expanduser().resolve() / nome
        modelo_base = 'notas' if modelo == 'auto' or modelo not in modelos.MODELOS else modelo
        autor_efetivo = (autor or self.cfg.get('autor') or '').strip()
        modelos.criar(destino, modelo_base, nome, autor_efetivo, git=False, fonte=fonte)
        try:
            imagens = scan.preparar(destino, entradas)
        except Exception:
            shutil.rmtree(destino, ignore_errors=True)
            raise
        if tipo:
            self._gravar_projeto(destino, {'tipos': [tipo]})
        amostra, nome_ref = '', None
        if estilo == 'projeto' and projeto_ref:
            amostra = scan.amostra_projeto(projeto_ref)
            nome_ref = Path(projeto_ref).name
        prompt = scan.montar_prompt(
            imagens, modelo=modelo, estilo=estilo,
            projeto_ref_nome=nome_ref, amostra_ref=amostra, instrucoes=instrucoes,
        )
        self._registrar(destino)
        return {'caminho': str(destino), 'paginas': len(imagens), 'prompt': prompt}

    def rpc_incorporar_scan(self, projeto, entradas, estilo='fiel', projeto_ref=None, instrucoes=''):
        """Prepara um scan para ser incorporado em um projeto existente (3.12)."""
        destino = Path(projeto).expanduser().resolve()
        if not destino.is_dir():
            raise FileNotFoundError('Projeto não encontrado: %s' % projeto)
        if destino == self._pasta_tutorial():
            raise LookupError('O projeto do tutorial é só para olhar: escolha outro projeto.')
        if not entradas:
            raise ValueError('Adicione pelo menos uma imagem ou um PDF escaneado.')
        imagens = scan.preparar(destino, entradas)
        amostra, nome_ref = '', None
        if estilo == 'projeto' and projeto_ref:
            amostra = scan.amostra_projeto(projeto_ref)
            nome_ref = Path(projeto_ref).name
        prompt = scan.montar_prompt(
            imagens, modelo='existente', estilo=estilo,
            projeto_ref_nome=nome_ref, amostra_ref=amostra, instrucoes=instrucoes, incorporar=True,
        )
        return {'caminho': str(destino), 'paginas': len(imagens), 'prompt': prompt}

    def rpc_escolher_pasta(self, titulo='Escolha uma pasta', inicial=None):
        if self.ui:
            return self.ui.escolher_pasta(titulo, inicial)
        return os.environ.get('PHYSICSTEX_TESTE_PASTA') or None

    def rpc_pasta_padrao(self):
        """Pasta sugerida para projetos novos: a pasta-mãe do projeto mais recente."""
        projetos = self.rpc_projetos()
        if projetos:
            return str(Path(projetos[0]['caminho']).parent)
        for nome in ('Documentos', 'Documents'):
            if (Path.home() / nome).is_dir():
                return str(Path.home() / nome)
        return str(Path.home())

    # ------------------------------------------------------------------ árvore
    def _listar(self, pasta, ocultos, contador, profundidade=0):
        itens = []
        if profundidade > 20:
            return itens
        try:
            entradas = list(os.scandir(pasta))
        except OSError:
            return itens
        for e in entradas:
            if contador[0] > LIMITE_ARVORE:
                break
            nome = e.name
            if not ocultos and (nome.startswith('.') or nome in OCULTAR_PASTAS):
                continue
            if nome in ('.git',) or nome.endswith('.ptex-tmp'):
                continue
            contador[0] += 1
            try:
                pasta_ = e.is_dir(follow_symlinks=False)
            except OSError:
                continue
            if pasta_:
                itens.append({'n': nome, 'd': True, 'f': self._listar(e.path, ocultos, contador, profundidade + 1)})
            elif ocultos or not nome.lower().endswith(AUXILIARES):
                itens.append({'n': nome, 'd': False})
        itens.sort(key=lambda i: (not i['d'], _natural(i['n'])))
        return itens

    def rpc_arvore(self):
        if not self.projeto:
            return []
        return self._listar(str(self.projeto), bool(self.cfg.get('mostrar_ocultos')), [0])

    def _assinar(self):
        if not self.projeto:
            return None
        partes, n = [], 0
        ocultos = bool(self.cfg.get('mostrar_ocultos'))
        for base, pastas, arquivos in os.walk(self.projeto):
            pastas[:] = sorted(p for p in pastas if p != '.git' and (ocultos or not (p.startswith('.') or p in OCULTAR_PASTAS)))
            partes.append(base + '|' + '|'.join(sorted(arquivos)) + '|' + '/'.join(pastas))
            n += len(arquivos)
            if n > LIMITE_ARVORE:
                break
        return hash('\n'.join(partes))

    # ------------------------------------------------------------------ vigia
    def _verificar_mudancas(self):
        if not self.projeto:
            return
        projeto = self.projeto
        assinatura = self._assinar()
        if projeto is not self.projeto:
            return
        if self._assinatura is None:
            self._assinatura = assinatura
        elif assinatura != self._assinatura:
            self._assinatura = assinatura
            self.emitir('arvore', {'arvore': self.rpc_arvore(), 'principal': self._principal()})
        for rel in list(self.abertos):
            try:
                p = self._p(rel)
                m = p.stat().st_mtime_ns if p.exists() else None
            except (OSError, LookupError, PermissionError):
                continue
            if rel in self.mtimes and self.mtimes[rel] != m:
                self.mtimes[rel] = m
                self.emitir('externo', {'c': rel, 'existe': m is not None})

    def rpc_abertos(self, lista):
        self.abertos = [c for c in (lista or []) if isinstance(c, str)]
        return True

    # ------------------------------------------------------------------ arquivos
    def rpc_ler(self, c):
        p = self._p(c, existir=True)
        if p.is_dir():
            raise IsADirectoryError('É uma pasta.')
        ext = p.suffix.lower()
        if ext in IMAGENS or (ext in ('.eps', '.ps') and shutil.which(plataforma.executavel_gs())):
            self.mtimes[c] = p.stat().st_mtime_ns
            return {'tipo': 'imagem', 'mtime': p.stat().st_mtime_ns}
        if ext == '.pdf':
            # o PDF compilado de um .tex do projeto (main.pdf ao lado do main.tex) vai para a aba fixa do PDF;
            # os outros (figuras em PDF) abrem numa aba dentro do app
            tex = p.with_suffix('.tex')
            cab = compilacao.cabecalho(tex, 100000) if tex.is_file() else ''
            if compilacao.RE_DOCCLASS.search(cab) and not re.search(r'^[^%\n]*\\documentclass\s*(\[[^\]]*\])?\s*\{standalone\}', cab, re.M):
                return {'tipo': 'pdf', 'compilado_de': self._rel(tex)}
            self.mtimes[c] = p.stat().st_mtime_ns
            return {'tipo': 'pdfimagem', 'mtime': p.stat().st_mtime_ns}
        if p.stat().st_size > LIMITE_LEITURA:
            return {'tipo': 'grande', 'tamanho': p.stat().st_size}
        dados = p.read_bytes()
        if b'\x00' in dados[:8192]:
            return {'tipo': 'binario'}
        try:
            texto, codificacao = dados.decode('utf-8'), 'utf-8'
        except UnicodeDecodeError:
            texto, codificacao = dados.decode('latin-1'), 'latin-1'
        self.mtimes[c] = p.stat().st_mtime_ns
        return {'tipo': 'texto', 'texto': texto, 'codificacao': codificacao, 'crlf': '\r\n' in texto[:20000],
                'mtime': self.mtimes[c]}

    def _gravar(self, c, texto, codificacao='utf-8', crlf=False):
        p = self._p(c)
        if crlf:
            texto = texto.replace('\r\n', '\n').replace('\n', '\r\n')
        dados = texto.encode(codificacao or 'utf-8', errors='replace')
        p.parent.mkdir(parents=True, exist_ok=True)
        tmp = p.with_name('.' + p.name + '.ptex-tmp')
        tmp.write_bytes(dados)
        if p.exists():
            shutil.copymode(p, tmp)
        os.replace(tmp, p)
        self.mtimes[c] = p.stat().st_mtime_ns
        return self.mtimes[c]

    # ------------------------------------------------------------------ citar por DOI ou arXiv (3.9)
    def _bib_para(self, raiz):
        """O .bib onde entra a referência nova: o primeiro que o documento usa; senão algum do projeto; senão um
        referencias.bib novo (com o aviso de ligá-lo ao documento). Devolve (Path, aviso)."""
        raiz_p = self._p(raiz) if raiz else (self.projeto / self._principal() if self._principal() else None)
        texto = raiz_p.read_text(encoding='utf-8', errors='replace') if raiz_p and raiz_p.is_file() else ''
        nomes = referencias.bibs_da_raiz(texto)
        for nome in nomes:
            for base in (raiz_p.parent if raiz_p else self.projeto, self.projeto):
                alvo = (base / nome).resolve()
                if alvo.is_file() and self.projeto in alvo.parents:
                    return alvo, None
        if nomes:                                           # o documento cita um .bib que ainda não existe: cria ele
            alvo = ((raiz_p.parent if raiz_p else self.projeto) / nomes[0]).resolve()
            if self.projeto in alvo.parents:
                return alvo, None
        achados = sorted(self.projeto.rglob('*.bib'), key=lambda x: (len(x.parts), str(x)))
        achados = [b for b in achados if not any(parte.startswith('.') for parte in b.relative_to(self.projeto).parts)]
        if achados:
            return achados[0], 'O documento ainda não usa %s: acrescente \\addbibresource{%s} (biblatex) ou \\bibliography{%s} para a bibliografia aparecer.' % (
                achados[0].name, self._rel(achados[0]), self._rel(achados[0])[:-4])
        return self.projeto / 'referencias.bib', 'Criei o referencias.bib. Acrescente \\addbibresource{referencias.bib} (biblatex) ou \\bibliography{referencias} ao documento para a bibliografia aparecer.'

    def rpc_referencia(self, texto, raiz=None):
        """Busca o artigo pelo DOI ou arXiv e grava no .bib. {chave, bib, titulo, autor, ano, nova, aviso}."""
        self._gravavel()
        ident = referencias.identificar(texto)
        if not ident:
            raise ValueError('Isso não parece um DOI (10.xxxx/…), arXiv (2401.12345), INSPIRE-HEP nem ISBN.')
        bib, aviso = self._bib_para(raiz)
        atual = bib.read_text(encoding='utf-8', errors='replace') if bib.is_file() else ''
        doi = ('10.48550/arXiv.' + ident[1]) if ident[0] == 'arxiv' else ident[1]
        ja = referencias.doi_no_bib(atual, doi) if ident[0] != 'inspire' else None
        if ja:
            return {'chave': ja, 'bib': self._rel(bib), 'nova': False, 'aviso': aviso, 'titulo': '', 'autor': '', 'ano': ''}
        tipo, campos = referencias.ler_bibtex(referencias.buscar(ident))
        if ident[0] == 'inspire' and campos.get('doi'):
            ja = referencias.doi_no_bib(atual, campos['doi'])
            if ja:
                return {'chave': ja, 'bib': self._rel(bib), 'nova': False, 'aviso': aviso, 'titulo': '', 'autor': '', 'ano': ''}
        chave = referencias.chave_para(campos, referencias.chaves_do_bib(atual))
        entrada = referencias.montar(tipo, campos, chave, ident)
        bib.parent.mkdir(parents=True, exist_ok=True)
        novo = atual.rstrip('\n') + ('\n\n' if atual.strip() else '') + entrada
        self._gravar(self._rel(bib), novo)
        self._assinatura = None
        autor = re.sub(r'[{}]', '', (campos.get('author') or '').split(' and ')[0])
        return {'chave': chave, 'bib': self._rel(bib), 'nova': True, 'aviso': aviso,
                'titulo': re.sub(r'[{}]', '', campos.get('title', ''))[:200], 'autor': autor[:80], 'ano': campos.get('year', '')}

    # ------------------------------------------------------------------ pacote para enviar (3.9)
    def rpc_pacote_envio(self, raiz=None):
        """Monta <nome>-para-envio.zip na pasta do projeto, com só o que o documento usa (veja pacote.py)."""
        raiz = raiz or self._principal()
        if not raiz:
            raise LookupError('Este projeto não tem um documento principal (.tex com \\documentclass).')
        p = self._p(raiz, existir=True)
        destino = self.projeto / (p.stem + '-para-envio.zip')
        r = pacote.montar(self.projeto, p, destino)
        self._assinatura = None
        return dict(r, zip=self._rel(destino))

    # ------------------------------------------------------------------ cartões de estudo (3.14)
    def rpc_estudo_resumo(self):
        return estudo.resumo()

    def rpc_estudo_cartoes(self, leitura=None):
        return estudo.para_revisar(leitura)

    def rpc_estudo_responder(self, id, nota):
        return estudo.responder(str(id), nota)

    def rpc_estudo_esconder(self, id):
        return estudo.esconder(str(id))

    def rpc_estudo_mostrar_escondidos(self):
        return estudo.mostrar_escondidos()

    # ------------------------------------------------------------------ meu formulário (3.13)
    # As equações que a pessoa guarda para reusar, em todos os projetos: <config>/formulario.json
    def _arq_formulario(self):
        return locais.pasta_config() / 'formulario.json'

    def rpc_formulario(self):
        try:
            lista = json.loads(self._arq_formulario().read_text(encoding='utf-8'))
            return [f for f in lista if isinstance(f, dict) and f.get('latex')]
        except (OSError, ValueError):
            return []

    def rpc_formulario_salvar(self, item):
        """Cria ou atualiza (mesmo id) uma equação: {id, nome, assunto, latex}."""
        latex = str((item or {}).get('latex') or '').strip()
        if not latex:
            raise ValueError('A equação está vazia.')
        sem_esc = re.sub(r'\\[{}]', '', re.sub(r'\\\\', '', latex))      # \\{ e \\} são chaves escritas, não grupos
        if sem_esc.count('{') != sem_esc.count('}') or len(re.findall(r'\\begin\b', latex)) != len(re.findall(r'\\end\b', latex)):
            raise ValueError('Esta equação está incompleta (chaves ou \\begin/\\end sem par) e não pode ser salva.')
        limpo = {'id': re.sub(r'[^\w-]', '', str(item.get('id') or ''))[:40] or 'f' + str(int(time.time() * 1000)),
                 'nome': str(item.get('nome') or '').strip()[:120], 'assunto': str(item.get('assunto') or '').strip()[:60],
                 'latex': latex[:8000], 'quando': time.time()}
        lista = [f for f in self.rpc_formulario() if f.get('id') != limpo['id']]
        lista.append(limpo)
        arq = self._arq_formulario()
        tmp = arq.with_suffix('.tmp')
        tmp.write_text(json.dumps(lista, ensure_ascii=False, indent=1), encoding='utf-8')
        os.replace(tmp, arq)
        return lista

    def rpc_formulario_remover(self, id):
        lista = [f for f in self.rpc_formulario() if f.get('id') != id]
        arq = self._arq_formulario()
        tmp = arq.with_suffix('.tmp')
        tmp.write_text(json.dumps(lista, ensure_ascii=False, indent=1), encoding='utf-8')
        os.replace(tmp, arq)
        return lista

    # ------------------------------------------------------------------ histórico automático (3.13)
    def _historico_tirar(self, projeto, raiz=None):
        if self.cfg.get('historico', True) and Path(projeto) != self._pasta_tutorial():
            historico.tirar(projeto, raiz)

    def rpc_historico(self):
        """As versões guardadas deste projeto (da mais nova para a mais antiga)."""
        if not self.projeto:
            return []
        return historico.listar(self.projeto)

    def rpc_historico_arquivos(self, versao):
        return historico.arquivos(self.projeto, versao) if self.projeto else []

    def rpc_historico_diferentes(self, versao):
        return historico.diferentes(self.projeto, versao) if self.projeto else []

    def rpc_historico_comparar(self, versao, c):
        self._p(c)
        return historico.comparar(self.projeto, versao, c)

    def rpc_historico_restaurar(self, versao, arquivos):
        """Volta os arquivos à versão escolhida. Antes, guarda o estado de agora como uma versão (nada se perde)."""
        self._gravavel()
        # lê tudo da versão ANTES de guardar o estado de agora (guardar faz a limpeza, que poderia levar esta versão)
        textos = {c: historico.ler(self.projeto, versao, c) for c in arquivos or []}
        for c in textos:
            self._p(c)
        historico.tirar(self.projeto, None)
        feitos = []
        for c, texto in textos.items():
            if texto is None:
                continue
            self._gravar(c, texto)
            feitos.append(c)
        self._assinatura = None
        return {'restaurados': feitos, 'arvore': self.rpc_arvore()}

    # ------------------------------------------------------------------ rascunhos (3.9)
    # O texto ainda não salvo de cada arquivo vai, a cada poucos segundos, para uma cópia fora do projeto
    # (<config>/rascunhos/<projeto>/). Salvar ou descartar apaga a cópia; se o app ou o computador cair, ao abrir o
    # projeto de novo o app oferece recuperar. O arquivo de verdade só muda quando a pessoa salva.
    def _pasta_rascunhos(self):
        return locais.pasta_config() / 'rascunhos' / locais.chave(self.projeto)

    def _arq_rascunho(self, c):
        return self._pasta_rascunhos() / (hashlib.sha1(str(c).encode('utf-8')).hexdigest()[:20] + '.json')

    def rpc_rascunho(self, c, texto=None):
        """Guarda (texto) ou apaga (texto None) o rascunho de um arquivo do projeto aberto."""
        if not self.projeto or self.projeto == self._pasta_tutorial():
            return False
        self._p(c)                                          # valida: o arquivo é deste projeto
        arq = self._arq_rascunho(c)
        if texto is None:
            arq.unlink(missing_ok=True)
            return True
        arq.parent.mkdir(parents=True, exist_ok=True)
        tmp = arq.with_suffix('.tmp')
        tmp.write_text(json.dumps({'c': c, 'texto': str(texto), 'quando': time.time()}, ensure_ascii=False), encoding='utf-8')
        os.replace(tmp, arq)
        return True

    def rpc_rascunhos(self):
        """Os rascunhos deste projeto que ainda são diferentes do arquivo no disco (os iguais são apagados)."""
        if not self.projeto:
            return []
        pasta = self._pasta_rascunhos()
        lista = []
        for arq in sorted(pasta.glob('*.json')) if pasta.is_dir() else []:
            try:
                d = json.loads(arq.read_text(encoding='utf-8'))
                p = self._p(d['c'])
                no_disco = p.read_text(encoding='utf-8', errors='replace').replace('\r\n', '\n') if p.is_file() else None
            except (OSError, ValueError, KeyError, PermissionError, LookupError):
                arq.unlink(missing_ok=True)
                continue
            if no_disco == d['texto']:
                arq.unlink(missing_ok=True)
                continue
            lista.append({'c': d['c'], 'texto': d['texto'], 'quando': d.get('quando', 0), 'existe': no_disco is not None})
        return lista

    def rpc_salvar(self, arquivos, compilar=None):
        if arquivos:
            self._gravavel()
        """Grava os arquivos [{c, texto, codificacao, crlf}] e, se pedido, compila a raiz de `compilar`."""
        mtimes = {}
        for a in arquivos or []:
            mtimes[a['c']] = self._gravar(a['c'], a['texto'], a.get('codificacao', 'utf-8'), a.get('crlf', False))
        raiz = None
        if compilar is not None and self.cfg.get('compilar_ao_salvar', True):
            raiz = self.rpc_compilar(compilar)
        if arquivos and self.projeto != self._pasta_tutorial():
            self.nuvem.agendar(self.projeto)          # com a nuvem ligada, envia 2 min depois do último salvamento
        return {'mtimes': mtimes, 'raiz': raiz}

    def rpc_criar(self, c, pasta=False):
        self._gravavel()
        p = self._p(c)
        if p.exists():
            raise FileExistsError('Já existe um item com esse nome.')
        if pasta:
            p.mkdir(parents=True)
        else:
            p.parent.mkdir(parents=True, exist_ok=True)
            conteudo = ''
            if p.suffix == '.tex' and p.parent != self.projeto and self._principal():
                raiz = os.path.relpath(self.projeto / self._principal(), p.parent).replace(os.sep, '/')
                conteudo = '%% !TeX root = %s\n' % raiz
            p.write_text(conteudo, encoding='utf-8')
        self._assinatura = None
        return {'c': self._rel(p), 'arvore': self.rpc_arvore()}

    # ------------------------------------------------------------------ estrutura do documento (painel)
    def rpc_estrutura(self, c=None):
        """Seções, figuras, tabelas e equações do documento (a partir da raiz do arquivo `c`), com números e páginas
        da última compilação e os problemas de rótulos e referências."""
        proj = self._projeto_aberto()
        raiz = self._raiz(c) if c else self._raiz()
        nos, rotulos, refs = estrutura.ler(proj, raiz)
        pasta = compilacao.pasta_de(raiz)
        aux = pasta / (raiz.stem + '.aux')
        if aux.is_file():
            rot, toc = estrutura.ler_aux(pasta, aux)
            estrutura.anotar_numeros(nos, rot, toc)
        return {'raiz': self._rel(raiz), 'compilado': aux.is_file(),
                'nos': [n for n in nos if n['tipo'] in ('secao', 'quadro', 'figura', 'tabela', 'equacao')],
                'problemas': estrutura.problemas(rotulos, refs, nos)}

    # ------------------------------------------------------------------ figuras (colar ou arrastar uma imagem)
    PASTAS_IMAGENS = ('imagens', 'figuras', 'figures', 'figs', 'fig', 'img', 'imgs', 'images', 'graficos')

    def rpc_figura_destino(self, c=None):
        """Onde guardar uma imagem colada e como chamá-la no \\includegraphics (o caminho é relativo à pasta do
        .tex principal, de onde o LaTeX compila). Diz também se o preâmbulo carrega o graphicx."""
        proj = self._projeto_aberto()
        raiz = self._raiz(c) if c else self._raiz()
        pasta = next((n for n in self.PASTAS_IMAGENS if (proj / n).is_dir()), None)
        if not pasta:
            pasta = next((d.name for d in sorted(proj.iterdir()) if d.is_dir() and d.name.lower() in self.PASTAS_IMAGENS), 'imagens')
        cab = compilacao.cabecalho(raiz, 200000)
        cab = cab[:cab.find('\\begin{document}')] if '\\begin{document}' in cab else cab
        sem_coment = re.sub(r'(?<!\\)%.*', '', cab)
        usados = {p.stem.lower() for p in (proj / pasta).glob('*')} if (proj / pasta).is_dir() else set()
        n = 1
        while 'figura-%d' % n in usados:
            n += 1
        return {'pasta': pasta, 'sugestao': 'figura-%d' % n, 'raiz': self._rel(raiz),
                'graphicx': bool(re.search(r'\\usepackage\s*(\[[^\]]*\])?\s*\{[^}]*\bgraphicx\b', sem_coment) or
                                 re.search(r'\\documentclass\s*(\[[^\]]*\])?\s*\{(beamer|revtex4-?\d?|memoir|tufte-\w+)\}', sem_coment)),
                'graphicspath': bool(re.search(r'\\graphicspath', sem_coment))}

    def rpc_inserir_no_preambulo(self, c, linha):
        """Uma linha antes do \\begin{document} de um .tex que não está aberto no editor."""
        self._gravavel()
        p = self._p(c, existir=True)
        texto = p.read_text(encoding='utf-8')
        i = texto.find('\\begin{document}')
        if i < 0:
            raise LookupError('Não achei o \\begin{document} em %s.' % c)
        inicio = texto.rfind('\n', 0, i) + 1
        p.write_text(texto[:inicio] + str(linha).rstrip('\n') + '\n' + texto[inicio:], encoding='utf-8')
        return True

    def rpc_figura_salvar(self, c, dados, sobrescrever=False):
        """Grava a imagem (base64) dentro do projeto e devolve o caminho para o \\includegraphics."""
        import base64
        self._gravavel()
        p = self._p(c)
        if p.suffix.lower() not in ('.png', '.jpg', '.jpeg', '.pdf', '.eps'):
            raise ValueError('O LaTeX não usa esse tipo de imagem (use PNG, JPG ou PDF).')
        if p.exists() and not sobrescrever:
            raise FileExistsError('Já existe uma imagem com esse nome: %s' % self._rel(p))
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(base64.b64decode(dados))
        self._assinatura = None
        raiz = self._raiz()
        incluir = os.path.relpath(p, raiz.parent).replace(os.sep, '/')
        return {'c': self._rel(p), 'incluir': incluir}

    def rpc_renomear(self, de, para):
        self._gravavel()
        a, b = self._p(de, existir=True), self._p(para)
        if b.exists():
            raise FileExistsError('Já existe um item com esse nome.')
        b.parent.mkdir(parents=True, exist_ok=True)
        os.rename(a, b)
        self._assinatura = None
        return {'c': self._rel(b), 'arvore': self.rpc_arvore()}

    def rpc_excluir(self, c, definitivo=False):
        self._gravavel()
        """Manda para a lixeira. Onde não há lixeira (ex.: /tmp), só apaga de vez se `definitivo`."""
        p = self._p(c, existir=True)
        if p == self.projeto:
            raise PermissionError('Não dá para excluir a pasta do projeto daqui.')
        if definitivo:
            shutil.rmtree(p) if p.is_dir() and not p.is_symlink() else p.unlink()
        else:
            plataforma.mover_para_lixeira(p)
        self._assinatura = None
        return {'arvore': self.rpc_arvore()}

    def rpc_principal(self, c):
        p = self._p(c, existir=True)
        self._gravar_projeto(self.projeto, {'principal': self._rel(p)})
        return self._principal()

    def rpc_motor(self, motor):
        if motor not in ('auto',) + tuple(compilacao.MOTORES):
            raise ValueError('Motor desconhecido.')
        self._gravar_projeto(self.projeto, {'motor': motor})
        return motor

    def rpc_shell_escape(self, ativo):
        self._gravavel()
        self._gravar_projeto(self.projeto, {'shell_escape': bool(ativo)})
        return bool(ativo)

    def rpc_estatisticas(self, c=None, raiz=None):
        """Contagem de palavras, equações, figuras, tabelas e citações (3.11)."""
        if not self.projeto:
            raise LookupError('Nenhum projeto aberto.')
        arq = self._p(c, existir=True) if c else None
        r = raiz or self._principal()
        p_raiz = self._p(r, existir=True) if r else None
        return estatisticas.contar(self.projeto, raiz=p_raiz, arquivo=arq)

    def rpc_comparar_origens(self, raiz=None):
        """Commits recentes do Git e outros .tex do projeto para escolher no latexdiff (3.11)."""
        if not self.projeto:
            raise LookupError('Nenhum projeto aberto.')
        raiz = raiz or self._principal()
        if not raiz:
            raise LookupError('Este projeto não tem um documento principal (.tex com \\documentclass).')
        return comparacao.listar_origens(self.projeto, self._p(raiz, existir=True))

    def rpc_comparar_versoes(self, raiz=None, arquivo_antigo=None, ref_git=None):
        """Gera <documento>-diff.pdf com latexdiff comparando com um commit do Git ou outro .tex (3.10 / 3.11)."""
        self._gravavel()
        raiz = raiz or self._principal()
        if not raiz:
            raise LookupError('Este projeto não tem um documento principal (.tex com \\documentclass).')
        p = self._p(raiz, existir=True)
        ant = self._p(arquivo_antigo, existir=True) if arquivo_antigo else None
        op = self._opcoes()
        res = comparacao.gerar_diff(
            self.projeto, p, antigo_caminho=ant, ref_git=ref_git,
            motor=op.get('motor', 'auto'), shell_escape=op.get('shell_escape', False),
        )
        self._assinatura = None
        return res

    def rpc_sessao(self, estado):
        if self.projeto and self.projeto != self._pasta_tutorial():      # o tutorial sempre recomeça do zero
            self._gravar_projeto(self.projeto, {'sessao': estado})
        return True

    def caminho_arquivo(self, c):
        p = self._p(c, existir=True)
        if p.suffix.lower() in ('.eps', '.ps'):
            return self._eps_png(p)
        return p

    def _eps_png(self, p):
        """EPS não abre no navegador: o Ghostscript desenha um PNG (guardado no cache até o EPS mudar)."""
        st = p.stat()
        destino = locais.pasta_cache() / 'eps' / ('%s-%d-%d.png' % (locais.chave(p), st.st_mtime_ns, st.st_size))
        if not destino.is_file():
            destino.parent.mkdir(parents=True, exist_ok=True)
            for velho in destino.parent.glob(locais.chave(p) + '-*.png'):
                velho.unlink(missing_ok=True)
            tmp = destino.with_suffix('.tmp.png')
            r = subprocess.run([plataforma.executavel_gs(), '-q', '-dSAFER', '-dBATCH', '-dNOPAUSE', '-dEPSCrop', '-sDEVICE=png16m', '-r200',
                                '-dTextAlphaBits=4', '-dGraphicsAlphaBits=4', '-dFirstPage=1', '-dLastPage=1',
                                '-o', str(tmp), str(p)], capture_output=True, timeout=60, **plataforma.run_kwargs())
            if r.returncode != 0 or not tmp.is_file():
                raise ValueError('Não consegui desenhar este EPS.')
            tmp.replace(destino)
        return destino

    EXT_FIGURA = ('', '.pdf', '.png', '.jpg', '.jpeg', '.eps', '.ps', '.svg', '.gif', '.webp', '.bmp')

    def rpc_figura_de(self, c, nome):
        """O arquivo de um \\includegraphics{nome} escrito em `c`: procura a partir da pasta do .tex principal (de onde
        o LaTeX compila), nas pastas do \\graphicspath e na pasta do próprio .tex, com ou sem extensão."""
        nome = str(nome or '').strip().strip('"')
        if not nome or '\\' in nome or '#' in nome:
            return None
        proj = self._projeto_aberto()
        raiz = self._raiz(c)
        cab = re.sub(r'(?<!\\)%.*', '', compilacao.cabecalho(raiz, 200000))
        pastas = [raiz.parent]
        m = re.search(r'\\graphicspath\s*\{((?:\s*\{[^}]*\})+)\s*\}', cab)
        if m:
            pastas += [(raiz.parent / x.strip()).resolve() for x in re.findall(r'\{([^}]*)\}', m.group(1)) if x.strip()]
        try:
            pastas.append(self._p(c).parent)
        except (OSError, ValueError):
            pass
        vistos = set()
        for pasta in pastas:
            for ext in self.EXT_FIGURA:
                arq = (pasta / (nome + ext)).resolve()
                if arq in vistos:
                    continue
                vistos.add(arq)
                if arq.is_file() and (ext or arq.suffix.lower() in self.EXT_FIGURA) and arq.is_relative_to(proj.resolve()):
                    return self._rel(arq)
        return None

    # ------------------------------------------------------------------ compilação
    def _opcoes(self, dados=None):
        dados = dados if dados is not None else (self._dados_projeto(self.projeto) if self.projeto else {})
        motor = dados.get('motor') or 'auto'
        return {'motor': motor if motor != 'auto' else self.cfg.get('motor', 'auto'),
                'shell_escape': bool(dados.get('shell_escape')),
                'pdf_na_pasta': self.cfg.get('pdf_na_pasta', True), 'pdf_com_erros': self.cfg.get('pdf_com_erros'),
                'mostrar_caixas': self.cfg.get('mostrar_caixas'), 'mostrar_avisos': self.cfg.get('mostrar_avisos', True)}

    def _raiz(self, c=None):
        principal = self._principal()
        alvo = compilacao.raiz_de(self._p(c), self.projeto / principal if principal else None) if c else \
            (self.projeto / principal if principal else None)
        if not alvo:
            raise LookupError('Este projeto não tem um arquivo .tex principal.')
        return Path(alvo)

    # ------------------------------------------------------------------ nuvem (GitHub, Google Drive e outros)
    def _projeto_nuvem(self):
        if not self.projeto:
            raise LookupError('Nenhum projeto aberto.')
        if self.projeto == self._pasta_tutorial():
            raise PermissionError('O projeto do tutorial não vai para a nuvem.')
        return self.projeto

    def rpc_nuvem_estado(self, contas=False):
        r = {'contas': self.nuvem.contas(novamente=bool(contas)), 'pasta_nuvem': nuvem.PASTA_NUVEM, 'espera': nuvem.ESPERA_AUTO,
             'conexao': self.conexao.situacao()}
        if self.projeto and self.projeto != self._pasta_tutorial():
            r.update(self.nuvem.estado(self.projeto), projeto=str(self.projeto), nome=self.projeto.name,
                     nome_repo=nuvem.nome_repositorio(self.projeto.name), principal=self._principal())
            r['destinos'] = [dict(d, nome=nuvem.nome_destino(d)) for d in r['destinos']]
        return r

    def rpc_nuvem_previa(self, destino):
        """O que vai no primeiro envio para este destino (para mostrar antes de ligar a nuvem)."""
        projeto = self._projeto_nuvem()
        if destino.get('tipo') == 'git':
            info = nuvem.git_info(projeto)
            lista = nuvem.git_lista(projeto) if info.get('repo') else nuvem.arquivos_locais(projeto)
            return {'lista': lista[:2000], 'total': len(lista), 'git': info}
        d = nuvem.destino_limpo(dict(destino, pasta=destino.get('pasta') or '%s/%s' % (nuvem.PASTA_NUVEM, projeto.name)))
        if not d:
            raise ValueError('Destino inválido.')
        # o primeiro envio já é uma sincronização segura: o que só existe aqui vai, o que só existe lá vem, e o que
        # existe dos dois lados com conteúdo diferente fica para comparar (nada é apagado nem sobrescrito)
        plano = nuvem.rclone_planejar(projeto, d, nuvem.ler_base(projeto, d))
        lista = [('novo', x) for x in plano['enviar']] + [('trazer', x) for x in plano['trazer']] + [('conflito', x) for x in plano['conflitos']]
        return {'lista': lista[:2000], 'total': len(lista), 'pasta': d['pasta']}

    def rpc_nuvem_adicionar(self, destino):
        """Liga a nuvem num destino (já confirmado pela pessoa) e faz o primeiro envio."""
        projeto = self._projeto_nuvem()
        cfg = self.nuvem.config(projeto)
        if destino.get('tipo') == 'git':
            info = nuvem.git_info(projeto)
            if info.get('repo') and not info.get('mesma_pasta'):
                raise ValueError('Este projeto está dentro de outro repositório git (%s); use o GitHub por lá.' % info['raiz'])
            criar = destino.get('criar')
            info = nuvem.git_preparar(projeto, criar_github=criar if criar else None, url=destino.get('url') or None,
                                      incluir_pdf=bool(destino.get('incluir_pdf', True)), principal=self._principal())
            if not info.get('url'):
                raise RuntimeError('O projeto ficou sem endereço no GitHub.')
            novo = {'tipo': 'git', 'url': info['url'], 'confirmado': True}
            if 'enviados' in info:     # repositório criado agora: a criação já levou tudo
                destinos = [d for d in cfg['destinos'] if d['tipo'] != 'git'] + [novo]
                self.nuvem.gravar(projeto, destinos=destinos)
                n = info['enviados']
                self.nuvem.registrar(projeto, {'ok': True, 'acao': 'enviar', 'destino': nuvem.nome_destino(novo), 'quando': int(time.time()),
                                               'motivo': 'primeiro envio', 'texto': 'Repositório criado com %d arquivo%s' % (n, '' if n == 1 else 's')})
                return self.rpc_nuvem_estado()
        else:
            novo = nuvem.destino_limpo({'tipo': 'rclone', 'remoto': destino.get('remoto'), 'confirmado': True,
                                        'pasta': destino.get('pasta') or '%s/%s' % (nuvem.PASTA_NUVEM, projeto.name)})
            if not novo:
                raise ValueError('Destino inválido.')
        destinos = [d for d in cfg['destinos'] if nuvem.nome_destino(d) != nuvem.nome_destino(novo)] + [novo]
        self.nuvem.gravar(projeto, destinos=destinos)
        self.nuvem.enviar(projeto, 'primeiro envio', indices=[len(destinos) - 1])
        return self.rpc_nuvem_estado()

    def rpc_nuvem_remover(self, indice):
        """Para de usar um destino (o que já está na nuvem fica lá)."""
        projeto = self._projeto_nuvem()
        destinos = self.nuvem.config(projeto)['destinos']
        if 0 <= int(indice) < len(destinos):
            destinos.pop(int(indice))
        self.nuvem.gravar(projeto, destinos=destinos)
        if not destinos:
            self.nuvem.cancelar_agendado(projeto)
        return self.rpc_nuvem_estado()

    def rpc_nuvem_auto(self, ligado):
        projeto = self._projeto_nuvem()
        self.nuvem.gravar(projeto, auto=bool(ligado))
        if not ligado:
            self.nuvem.cancelar_agendado(projeto)
        return self.rpc_nuvem_estado()

    def rpc_nuvem_enviar(self):
        return self.nuvem.enviar(self._projeto_nuvem(), 'pedido por você')

    def rpc_nuvem_trazer(self):
        return self.nuvem.trazer(self._projeto_nuvem())

    def rpc_nuvem_comparar(self, destino, arquivo):
        return self.nuvem.comparar(self._projeto_nuvem(), destino, arquivo)

    def rpc_nuvem_resolver(self, destino, escolhas):
        if not isinstance(escolhas, dict) or any(v not in ('aqui', 'la', 'ambas') for v in escolhas.values()):
            raise ValueError('Escolha inválida.')
        projeto = self._projeto_nuvem()
        for a in escolhas:                          # só arquivos dentro do projeto
            if Path(a).is_absolute() or '..' in Path(a).parts:
                raise ValueError('Arquivo inválido: %s' % a)
        r = self.nuvem.resolver(projeto, destino, escolhas)
        return dict(r, estado=self.rpc_nuvem_estado())

    def rpc_nuvem_fechar(self):
        """A janela vai fechar: o envio automático que estava esperando sai agora, num processo à parte."""
        if self.projeto and self.projeto != self._pasta_tutorial():
            return self.nuvem.ao_fechar(self.projeto)
        return False

    def rpc_nuvem_conectar(self, qual, client_id='', client_secret=''):
        """Entrar numa conta pelo navegador, sem terminal (os passos chegam pelos eventos 'nuvem')."""
        if client_id and not (re.fullmatch(r'[\w.-]{10,200}', client_id) and re.fullmatch(r'[\w.-]{6,200}', client_secret or '')):
            raise ValueError('O ID ou o segredo do cliente não parecem certos: copie de novo do Google Cloud.')
        return self.conexao.iniciar(qual, client_id or '', client_secret or '')

    def rpc_nuvem_conectar_cancelar(self):
        return self.conexao.cancelar()

    def rpc_nuvem_desconectar(self, remoto):
        nuvem.desconectar(remoto)
        return self.rpc_nuvem_estado(contas=True)

    def rpc_nuvem_listar(self, origem):
        """Para "Baixar da nuvem": os repositórios do GitHub ou as pastas de projeto de um serviço do rclone."""
        if origem == 'github':
            return nuvem.github_listar()
        return nuvem.rclone_listar(origem)

    def rpc_nuvem_baixar(self, origem, pasta_mae):
        """Traz um projeto da nuvem para uma pasta nova e o registra (a nuvem já fica ligada nele)."""
        mae = Path(pasta_mae).expanduser()
        if not mae.is_dir():
            raise FileNotFoundError('A pasta não existe: %s' % pasta_mae)
        caminho, destino = nuvem.baixar(origem, mae)
        p = Path(caminho).resolve()
        self._gravar_projeto(p, {'nuvem': {'destinos': [destino], 'auto': True, 'historico': [], 'ultimo': {}}})
        self._registrar(p)
        return str(p)

    # ------------------------------------------------------------------ agentes de IA (Claude, Antigravity, Codex)
    def _conversa(self, projeto=None):
        """A conversa do projeto: as mensagens (de qualquer agente) e a sessão de cada agente."""
        projeto = projeto or self.projeto
        c = dict((self._dados_projeto(projeto).get('assistente') or {}) if projeto else {})
        sessoes = dict(c.get('sessoes') or {})
        if c.get('sessao') and 'claude' not in sessoes:          # até a 3.2 só havia o Claude
            sessoes['claude'] = c['sessao']
        c['sessoes'] = sessoes
        c['mensagens'] = [dict(m, agente=m.get('agente') or 'claude') for m in c.get('mensagens') or []]
        return c

    def _agente(self, agente=None):
        return agente if agente in assistente.ORDEM else self.cfg.get('agente_padrao') or 'claude'

    def _alvo_agente(self):
        """(pasta onde o agente trabalha, modo): a pasta da leitura (só ler) ou o projeto aberto."""
        if self.leitura:
            return Path(self.leitura['pasta']), 'leitura'
        return self.projeto, 'projeto'

    def rpc_assistente_estado(self, agente=None, forcar=False):
        estado = self.assistente.estado(self._agente(agente), bool(forcar))
        estado['mensagens'] = self._conversa(self._alvo_agente()[0]).get('mensagens') or []
        estado['bloqueado'] = bool(not self.leitura and self.projeto and self.projeto == self._pasta_tutorial())
        return estado

    def rpc_assistente_agentes(self, forcar=False):
        """Os três agentes: instalado? conectado? (para o menu do ✦ e as configurações)"""
        return self.assistente.estados(bool(forcar))

    def rpc_assistente_uso(self, agente):
        return assistente.uso(self._agente(agente))

    def rpc_assistente_verificar_uso(self):
        return assistente.verificar_uso_claude(locais.pasta_cache() / 'verificar-uso')

    def rpc_assistente_modelos(self, agente):
        return assistente.agente(self._agente(agente)).modelos()

    def _chave_modelo(self, agente):
        return 'assistente_modelo' if agente == 'claude' else 'assistente_modelo_' + agente

    def _modelo(self, agente):
        return self.cfg.get(self._chave_modelo(agente)) or ''

    def _resetar_modelo_padrao(self, ag, modelo_antigo, motivo=''):
        """Em conflito de modelo/esforço, volta o agente para o Padrão e avisa a página."""
        chave = self._chave_modelo(ag)
        ag_nome = assistente.agente(ag).nome
        with self.lock:
            self.cfg[chave] = ''
            if str(modelo_antigo or '').startswith('esforço '):
                self.cfg['assistente_esforco'] = 'medium'
            self._salvar_cfg()
            cfg_copia = dict(self.cfg)
        msg = f'Conflito com o modelo “{modelo_antigo}” no {ag_nome}: trocado automaticamente para o modelo Padrão.'
        self.emitir('modelo_fallback', {
            'agente': ag, 'agente_nome': ag_nome, 'modelo': str(modelo_antigo or ''),
            'motivo': str(motivo or '')[:240], 'mensagem': msg, 'cfg': cfg_copia,
        })
        return msg

    def _consulta_rapida_segura(self, base, prompt, ag, esforco='low', timeout=90):
        modelo = self._modelo(ag)
        return assistente.consulta_rapida(
            base, prompt, ident=ag, modelo=modelo, esforco=esforco, timeout=timeout,
            ao_fallback=self._resetar_modelo_padrao,
        )

    def rpc_assistente_enviar(self, pedido, contexto='', agente=None, imagens=None):
        """Manda o pedido ao agente, na pasta do projeto (ou da leitura). A resposta chega pelos eventos 'assistente'."""
        projeto, modo = self._alvo_agente()
        if not projeto:
            raise LookupError('Nenhum projeto aberto.')
        if modo == 'projeto' and self.projeto == self._pasta_tutorial():
            raise PermissionError('No projeto do tutorial os agentes não editam nada. Abra um projeto seu.')
        pedido = str(pedido or '').strip()[:20000]
        if not pedido:
            raise ValueError('Escreva o pedido.')
        agente = self._agente(agente)
        conversa = self._conversa(projeto)
        sessao = conversa['sessoes'].get(agente)

        def terminou(fim):
            atual = self._conversa(projeto)
            msgs = (atual.get('mensagens') or [])[-39:]
            msgs.append({'pedido': pedido, 'resposta': fim.get('texto', ''), 'erro': fim.get('erro', ''), 'agente': agente,
                         'editados': fim.get('editados', []), 'quando': int(time.time()), 'duracao': fim.get('duracao')})
            sessoes = dict(atual['sessoes'], **{agente: fim.get('sessao') or atual['sessoes'].get(agente)})
            self._gravar_projeto(projeto, {'assistente': {'sessoes': sessoes, 'mensagens': msgs}})

        texto = (str(contexto or '')[:30000] + '\n\n' + pedido) if contexto else pedido
        anteriores = [m for m in conversa['mensagens'] if m.get('resposta') or m.get('pedido')]
        if not sessao and anteriores:
            # trocou de agente no meio da conversa: o novo não viu nada; vai junto um resumo das últimas mensagens
            nomes = {i: assistente.agente(i).nome for i in assistente.ORDEM}
            linhas = []
            for m in anteriores[-6:]:
                linhas.append('Pessoa: %s\n%s: %s' % (m['pedido'][:1500], nomes.get(m.get('agente'), 'Agente'),
                                                       (m.get('resposta') or m.get('erro') or '(sem resposta)')[:1500]))
            texto = ('[Conversa até aqui neste projeto, com outro agente de IA; continue a partir dela]\n'
                     + '\n\n'.join(linhas) + '\n\n[Novo pedido]\n' + texto)
        if modo == 'leitura':
            imagens = [str(i) for i in imagens or [] if re.fullmatch(r'marcas/M\d{1,4}\.png', str(i))]
        else:
            imagens = [str(i) for i in imagens or [] if re.fullmatch(r'\.physicstex/scan/pagina-\d{2,3}\.(png|jpg|jpeg|webp|bmp|gif)', str(i), re.I)]
        esforco = str(self.cfg.get('assistente_esforco') or 'medium').lower()
        if esforco not in ('low', 'medium', 'high'):
            esforco = 'medium'
        self.assistente.enviar(projeto, texto, sessao, self._modelo(agente), bool(self.cfg.get('assistente_internet')),
                               terminou, agente, modo=modo, imagens=imagens, esforco=esforco,
                               ao_fallback=self._resetar_modelo_padrao)
        return True

    def rpc_assistente_base(self, c):
        """O arquivo como estava antes do último pedido ao agente (None se não existia)."""
        return self.assistente.foto.get(str(c or '').strip('/'))

    def rpc_assistente_parar(self):
        return self.assistente.parar()

    def rpc_assistente_nova(self):
        """Nova conversa: os agentes esquecem o que foi dito antes neste projeto (ou nesta leitura)."""
        alvo = self._alvo_agente()[0]
        if alvo:
            self._gravar_projeto(alvo, {'assistente': {'sessoes': {}, 'mensagens': []}})
        return True

    def rpc_assistente_entrar(self, agente=None):
        ag = assistente.agente(self._agente(agente))
        if not ag.programa() and not ag.instalar_cmd:
            self.rpc_abrir_url(ag.pagina)
            return {'pagina': ag.pagina}
        if not self.assistente.entrar(ag.id):
            raise RuntimeError('Não achei um terminal para abrir. Rode "%s" num terminal.' % ag.comando_entrar(ag.programa_nome))
        return True

    # ------------------------------------------------------------------ corretor ortográfico
    def _idioma(self, c=None):
        modo = self.cfg.get('ortografia', 'auto')
        if modo not in ('auto', 'desligado'):
            return modo
        try:
            return self.corretor.idioma_de(self._raiz(c))
        except (LookupError, PermissionError, OSError):
            return 'pt_BR'

    def rpc_ortografia(self, palavras=None, c=None):
        """Quais destas palavras (já separadas pela página) estão erradas no idioma do documento."""
        if self.cfg.get('ortografia') == 'desligado':
            return {'idioma': None, 'erradas': [], 'falta': []}
        return self.corretor.verificar(palavras or [], self._idioma(c), bool(self.cfg.get('ortografia_ingles', True)))

    def rpc_ortografia_sugestoes(self, palavra, c=None):
        return self.corretor.sugerir(palavra, self._idioma(c), bool(self.cfg.get('ortografia_ingles', True)))

    def rpc_dicionario(self):
        return self.corretor.usuario()

    def rpc_dicionario_adicionar(self, palavra):
        return self.corretor.adicionar(palavra)

    def rpc_dicionario_remover(self, palavra):
        return self.corretor.remover(palavra)

    def rpc_raiz(self, c=None):
        try:
            return self._rel(self._raiz(c))
        except LookupError:
            return None

    def rpc_compilar(self, c=None, forcar=False):
        raiz = self._raiz(c)
        opcoes = self._opcoes()
        if forcar:
            # "Verificar de novo" (painel Problemas): algo pode ter sido instalado fora do app; o latexmk, vendo os
            # arquivos iguais, só repetiria o resultado anterior
            self._depend = None
            opcoes['forcar'] = True
        self.compilador.compilar(raiz, self.projeto, opcoes)
        return self._rel(raiz)

    def rpc_parar(self):
        self.compilador.parar()
        return True

    def rpc_limpar(self, raiz=None):
        compilacao.limpar(self._raiz(raiz))
        return True

    def rpc_saida(self, raiz=None):
        """Log completo da última compilação."""
        r = self._raiz(raiz)
        log = compilacao.pasta_de(r) / (r.stem + '.log')
        return log.read_text(encoding='utf-8', errors='replace') if log.is_file() else ''

    def rpc_pdf_info(self, raiz):
        r = self._raiz(raiz)
        pasta = compilacao.pasta_de(r)
        visor = pasta / 'visor.pdf'
        if visor.is_file():
            return {'existe': True, 'sincronizado': (pasta / 'visor.synctex.gz').is_file(),
                    'versao': visor.stat().st_mtime_ns}
        local = r.with_suffix('.pdf')
        if local.is_file():
            return {'existe': True, 'sincronizado': False, 'versao': local.stat().st_mtime_ns}
        return {'existe': False}

    def caminho_pdf(self, raiz):
        r = self._raiz(raiz)
        visor = compilacao.pasta_de(r) / 'visor.pdf'
        return visor if visor.is_file() else r.with_suffix('.pdf')

    def rpc_synctex_editar(self, raiz, pagina, x, y):
        r = sincronia.editar(self._raiz(raiz), pagina, x, y)
        try:
            rel = os.path.relpath(r['arquivo'], str(self.projeto))
        except ValueError:
            rel = '..'
        if rel.startswith('..'):
            raise LookupError('O trecho vem de um arquivo fora do projeto: %s' % r['arquivo'])
        return {'c': rel.replace(os.sep, '/'), 'linha': r['linha'], 'coluna': r['coluna']}

    # ------------------------------------------------------------------ revisão (cópia fixa do PDF com anotações)
    def _projeto_aberto(self):
        if not self.projeto:
            raise LookupError('Abra um projeto primeiro.')
        return self.projeto

    def rpc_revisao(self):
        if self.leitura:
            return revisao.info(self.leitura['pasta'])
        return revisao.info(self.projeto) if self.projeto else {'existe': False}

    def rpc_revisao_criar(self, raiz=None):
        proj = self._projeto_aberto()
        self._gravavel()
        r = self._raiz(raiz)
        pasta = compilacao.pasta_de(r)
        pdf = pasta / 'visor.pdf' if (pasta / 'visor.pdf').is_file() else r.with_suffix('.pdf')
        return revisao.criar(proj, self._rel(r), pdf, pasta / 'visor.synctex.gz')

    def _base_revisao(self):
        """Onde ficam a cópia e as marcas: a pasta da leitura (modo leitura) ou o projeto aberto."""
        return Path(self.leitura['pasta']) if self.leitura else self._projeto_aberto()

    def rpc_revisao_anotacoes(self, itens, clicavel=None):
        return revisao.salvar_itens(self._base_revisao(), itens, clicavel)

    def rpc_revisao_salvar(self):
        if self.leitura:
            destino = leitura.destino_exportar(self.leitura['chave'])
            res = revisao.exportar(self._base_revisao(), destino, self.cfg.get('autor') or '', True, leitura=True)
            return {'c': str(destino), 'absoluto': True, 'paginas_resumo': res['paginas_resumo']}
        proj = self._projeto_aberto()
        info = revisao.info(proj)
        if not info.get('existe'):
            raise LookupError('Não há revisão aberta neste projeto.')
        r = self._raiz(info.get('raiz'))
        destino = r.with_name(r.stem + ' - revisão.pdf')
        res = revisao.exportar(proj, destino, self.cfg.get('autor') or '', bool(self.cfg.get('revisao_resumo', True)))
        return {'c': self._rel(destino), 'paginas_resumo': res['paginas_resumo']}

    def rpc_revisao_excluir(self):
        return revisao.excluir(self._projeto_aberto())

    def caminho_revisao(self):
        if self.leitura:
            return revisao.caminho_pdf(self.leitura['pasta'])
        return revisao.caminho_pdf(self.projeto) if self.projeto else None

    # ------------------------------------------------------------------ modo leitura (PDF sem projeto)
    def rpc_escolher_pdf(self):
        if self.ui:
            return self.ui.escolher_arquivo('Ler um PDF', 'PDF', ['application/pdf'], ['*.pdf', '*.PDF'])
        return os.environ.get('PHYSICSTEX_TESTE_PDF') or None

    def rpc_leitura_abrir(self, caminho=None, dados=None, nome=None):
        """Abre um PDF no modo leitura (pelo caminho, ou pelo conteúdo em base64 de um arquivo arrastado)."""
        import base64
        if dados:
            tmp = locais.pasta_cache() / 'pdf-arrastado.pdf'
            tmp.write_bytes(base64.b64decode(str(dados).split(',')[-1]))
            r = leitura.abrir(tmp, nome=Path(nome or 'PDF').stem)
            tmp.unlink(missing_ok=True)
        else:
            r = leitura.abrir(caminho)
        self.assistente.parar()
        if self.projeto:
            self.rpc_fechar_projeto()
        self.leitura = r
        with self.lock:
            lista = [x for x in self.cfg.get('leituras') or [] if x.get('chave') != r['chave']]
            lista.insert(0, {'chave': r['chave'], 'nome': r['nome'], 'aberto_em': time.time()})
            self.cfg['leituras'] = lista[:200]
            self._salvar_cfg()
        return dict(r, revisao=revisao.info(r['pasta']), posicao=leitura.posicao(r['chave']))

    def rpc_leitura_abrir_chave(self, chave):
        meta = leitura._meta(leitura.pasta(chave))
        original = meta.get('caminho')
        if original and Path(original).is_file() and leitura.chave_de(original) == chave:
            return self.rpc_leitura_abrir(original)
        # o original mudou de lugar (ou foi arrastado): a cópia guardada continua valendo
        pdf = revisao.caminho_pdf(leitura.pasta(chave))
        if not pdf:
            raise FileNotFoundError('Esta leitura não existe mais.')
        r = leitura.abrir(pdf, nome=meta.get('nome'))
        self.assistente.parar()
        if self.projeto:
            self.rpc_fechar_projeto()
        self.leitura = r
        with self.lock:
            lista = [x for x in self.cfg.get('leituras') or [] if x.get('chave') != chave]
            lista.insert(0, {'chave': chave, 'nome': r['nome'], 'aberto_em': time.time()})
            self.cfg['leituras'] = lista[:200]
            self._salvar_cfg()
        return dict(r, revisao=revisao.info(r['pasta']), posicao=leitura.posicao(chave))

    def rpc_leitura_posicao(self, posicao):
        """Onde a pessoa parou no PDF (rolagem e zoom), para reabrir no mesmo lugar."""
        if self.leitura:
            leitura.gravar_posicao(self.leitura['chave'], posicao)
        return True

    def rpc_leitura_fechar(self):
        if self.leitura:
            self.assistente.parar()
        self.leitura = None
        return True

    def rpc_leituras(self):
        """As leituras para a tela inicial (as mais recentes primeiro)."""
        saida = []
        for x in self.cfg.get('leituras') or []:
            try:
                r = leitura.resumo(x.get('chave'))
            except ValueError:
                r = None
            if r:
                r['aberto_em'] = x.get('aberto_em')
                saida.append(r)
        return saida

    def rpc_leitura_esquecer(self, chave):
        if self.leitura and self.leitura['chave'] == chave:
            self.leitura = None
        leitura.esquecer(chave)
        with self.lock:
            self.cfg['leituras'] = [x for x in self.cfg.get('leituras') or [] if x.get('chave') != chave]
            self._salvar_cfg()
        return True

    def rpc_leitura_recortes(self, imagens):
        if not self.leitura:
            raise LookupError('Nenhum PDF aberto para leitura.')
        return leitura.gravar_recortes(self.leitura['chave'], imagens)

    def rpc_revisao_perguntar_rapido(self, pergunta, trecho='', pagina=0, agente=None):
        """Pergunta rápida da ferramenta '?' (revisão de projeto ou leitura): resposta direta em post-it."""
        pergunta = str(pergunta or '').strip()
        if not pergunta:
            raise ValueError('Escreva a pergunta primeiro.')
        ag = self._agente(agente)
        esforco = str(self.cfg.get('assistente_esforco') or 'low').lower()
        if esforco not in ('low', 'medium', 'high'):
            esforco = 'low'
        base = self._base_revisao() if (self.leitura or self.projeto) else None
        nome_doc = self.leitura['nome'] if self.leitura else (self.projeto.name if self.projeto else 'documento')
        partes = [
            dicionario.PROMPT_PERGUNTA_RAPIDA,
            f'\nDocumento: {nome_doc} (página {int(pagina or 0) + 1})',
        ]
        if str(trecho or '').strip():
            partes.append(f'Trecho próximo no PDF: "{str(trecho).strip()[:700]}"')
        partes.append(f'Pergunta: {pergunta}')
        resposta, ag_usado = self._consulta_rapida_segura(base, '\n'.join(partes), ag, esforco=esforco, timeout=90)
        return {'resposta': resposta, 'agente': ag_usado}

    def rpc_leitura_traduzir(self, trecho, contexto='', pagina=0, agente=None):
        """Traduz um trecho no modo leitura de PDF e grava tradução + explicação + gramática no Dicionário Pessoal (PDF)."""
        if not self.leitura:
            raise PermissionError('A ferramenta de tradução está disponível apenas no modo de leitura de PDF.')
        if self.leitura.get('eh_dicionario'):
            raise PermissionError('A ferramenta de tradução não é usada dentro do próprio Dicionário Pessoal.')
        trecho = ' '.join(str(trecho or '').split()).strip()
        if not trecho:
            raise ValueError('Selecione um trecho para traduzir.')
        ag = self._agente(agente)
        esforco = str(self.cfg.get('assistente_esforco') or 'low').lower()
        if esforco not in ('low', 'medium', 'high'):
            esforco = 'low'
        partes = [
            dicionario.PROMPT_TRADUCAO,
            f'\nDocumento: {self.leitura["nome"]} (página {int(pagina or 0) + 1})',
            f'Trecho em inglês: "{trecho[:2000]}"',
        ]
        if str(contexto or '').strip() and str(contexto).strip() != trecho:
            partes.append(f'Contexto ao redor: "{str(contexto).strip()[:800]}"')
        bruto, ag_usado = self._consulta_rapida_segura(self.leitura['pasta'], '\n'.join(partes), ag, esforco=esforco, timeout=90)
        parsed = dicionario.extrair_json_traducao(bruto)
        entrada = dicionario.adicionar(
            trecho=trecho,
            traducao=parsed['traducao'],
            explicacao=parsed['explicacao'],
            gramatica=parsed['gramatica'],
            dicas=parsed['dicas'],
            livro=self.leitura['nome'],
            pagina=int(pagina or 0),
            agente=ag_usado,
        )
        return {
            'traducao': entrada['traducao'],
            'entrada': entrada,
            'agente': ag_usado,
            'dicionario': dicionario.resumo(),
        }

    # ------------------------------------------------------------------ dicionário pessoal (4.1)
    def rpc_dicionario_resumo(self):
        return dicionario.resumo()

    def rpc_dicionario_listar(self):
        return {'entradas': dicionario.listar(), 'resumo': dicionario.resumo()}

    def rpc_dicionario_excluir(self, id):
        ok = dicionario.excluir(str(id))
        return {'ok': ok, 'resumo': dicionario.resumo()}

    def rpc_dicionario_abrir_pdf(self):
        pdf = dicionario.caminho_pdf()
        if not pdf.is_file():
            pdf = dicionario.gerar_pdf()
        plataforma.abrir_externo(pdf)
        return {'caminho': str(pdf)}

    def rpc_dicionario_abrir_leitura(self):
        """Abre o PDF do Dicionário Pessoal dentro do próprio PhysicsTEX, em modo leitura com ferramentas de revisão (sem Traduzir)."""
        pdf = dicionario.caminho_pdf()
        if not pdf.is_file():
            pdf = dicionario.gerar_pdf()
        r = leitura.abrir_dicionario(pdf)
        self.assistente.parar()
        if self.projeto:
            self.rpc_fechar_projeto()
        self.leitura = r
        return dict(r, revisao=revisao.info(r['pasta']), posicao=leitura.posicao(r['chave']))

    def rpc_dicionario_mostrar_pasta(self):
        pdf = dicionario.caminho_pdf()
        if not pdf.is_file():
            pdf = dicionario.gerar_pdf()
        plataforma.mostrar_na_pasta(pdf)
        return {'caminho': str(pdf)}

    # ------------------------------------------------------------------ cartões de revisão LaTeX (5.0)
    def _gerar_titulo_cartao_async(self, cid, proj, latex, texto_pdf, ag, modelo, esforco):
        """Gera a frase de capa do cartão de revisão em segundo plano e avisa a interface quando terminar."""
        def _worker():
            partes = [
                cartoes_revisao.PROMPT_TITULO_CARTAO,
                f'\nProjeto: {Path(proj).name if proj else "LaTeX"}',
                f'Trecho LaTeX do verso:\n```latex\n{str(latex or "")[:6000]}\n```',
            ]
            if str(texto_pdf or '').strip():
                partes.append(f'Texto visível no PDF (contexto): "{str(texto_pdf).strip()[:600]}"')
            try:
                bruto, ag_usado = assistente.consulta_rapida(
                    proj, '\n'.join(partes), ident=ag, modelo=modelo, esforco=esforco, timeout=90,
                    ao_fallback=self._resetar_modelo_padrao,
                )
                titulo = cartoes_revisao.limpar_titulo_ia(bruto)
                if not titulo:
                    raise RuntimeError('A IA não retornou uma frase de resumo.')
                card = cartoes_revisao.atualizar(
                    cid, titulo=titulo, titulo_estado='pronto', titulo_origem='ia', agente=ag_usado,
                )
                if card:
                    self.emitir('cartoes_revisao', {
                        'acao': 'titulo_pronto', 'cartao': card, 'resumo': cartoes_revisao.resumo(),
                    })
            except Exception as err:
                fallback = (str(texto_pdf or '').strip() or str(latex or '').strip()).splitlines()[0][:90] if (texto_pdf or latex) else 'Cartão sem título (clique para editar)'
                card = cartoes_revisao.atualizar(
                    cid, titulo=fallback, titulo_estado='erro', titulo_origem='ia',
                )
                if card:
                    self.emitir('cartoes_revisao', {
                        'acao': 'titulo_erro', 'cartao': card, 'erro': str(err), 'resumo': cartoes_revisao.resumo(),
                    })

        threading.Thread(target=_worker, name=f'ptex-cartao-{cid}', daemon=True).start()

    def rpc_cartoes_revisao_extrair_latex(self, pagina=0, pontos=None, texto_pdf=''):
        """Extrai o código LaTeX da fonte do projeto correspondente à região retangular selecionada na revisão."""
        if self.leitura:
            raise PermissionError('Cartões de revisão a partir do código LaTeX estão disponíveis apenas na revisão de projetos.')
        proj = self._projeto_aberto()
        try:
            raiz = self._raiz(revisao.info(proj).get('raiz'))
        except LookupError:
            raiz = None
        return cartoes_revisao.extrair_latex(proj, raiz, pontos or [], texto_pdf=texto_pdf)

    def rpc_cartoes_revisao_criar(self, latex, titulo='', modo='manual', texto_pdf='', macros=None,
                                  arquivo='', linha_de=0, linha_ate=0, pagina=0, agente=None):
        """Salva um cartão de revisão na pasta do projeto; no modo 'ia', gera o título em segundo plano."""
        if self.leitura:
            raise PermissionError('Cartões de revisão a partir do código LaTeX estão disponíveis apenas na revisão de projetos.')
        proj = self._projeto_aberto()
        latex = str(latex or '').strip()
        if not latex:
            raise ValueError('Não há conteúdo LaTeX selecionado para este cartão.')
        modo = 'ia' if str(modo or '').lower() == 'ia' else 'manual'
        if modo == 'manual':
            titulo = str(titulo or '').strip()
            if not titulo:
                raise ValueError('Escreva a frase de capa do cartão ou escolha gerar com IA.')
            card = cartoes_revisao.criar(
                proj, proj.name, titulo, latex, texto_pdf=texto_pdf, macros=macros,
                arquivo=arquivo, linha_de=linha_de, linha_ate=linha_ate, pagina=pagina,
                titulo_estado='pronto', titulo_origem='manual',
            )
            res = cartoes_revisao.resumo()
            self.emitir('cartoes_revisao', {'acao': 'criado', 'cartao': card, 'resumo': res})
            return {'cartao': card, 'resumo': res, 'em_segundo_plano': False}

        ag = self._agente(agente)
        esforco = str(self.cfg.get('assistente_esforco') or 'low').lower()
        if esforco not in ('low', 'medium', 'high'):
            esforco = 'low'
        modelo = self._modelo(ag)
        card = cartoes_revisao.criar(
            proj, proj.name, 'Gerando título com IA…', latex, texto_pdf=texto_pdf, macros=macros,
            arquivo=arquivo, linha_de=linha_de, linha_ate=linha_ate, pagina=pagina,
            titulo_estado='gerando', titulo_origem='ia', agente=ag,
        )
        res = cartoes_revisao.resumo()
        self.emitir('cartoes_revisao', {'acao': 'criado', 'cartao': card, 'resumo': res})
        self._gerar_titulo_cartao_async(card['id'], proj, latex, texto_pdf, ag, modelo, esforco)
        return {'cartao': card, 'resumo': res, 'em_segundo_plano': True}

    def rpc_cartoes_revisao_resumo(self):
        return cartoes_revisao.resumo()

    def rpc_cartoes_revisao_listar(self, projeto=None):
        return {'cartoes': cartoes_revisao.listar(projeto), 'resumo': cartoes_revisao.resumo()}

    def rpc_cartoes_revisao_atualizar(self, id, titulo=None, latex=None):
        campos = {}
        if titulo is not None:
            t = str(titulo).strip()
            if not t:
                raise ValueError('O título do cartão não pode ficar vazio.')
            campos['titulo'] = t
            campos['titulo_estado'] = 'pronto'
        if latex is not None:
            lx = str(latex).strip()
            if not lx:
                raise ValueError('O código LaTeX do verso não pode ficar vazio.')
            campos['latex'] = lx
        card = cartoes_revisao.atualizar(str(id), **campos)
        if not card:
            raise LookupError('Cartão não encontrado.')
        res = cartoes_revisao.resumo()
        self.emitir('cartoes_revisao', {'acao': 'atualizado', 'cartao': card, 'resumo': res})
        return {'cartao': card, 'resumo': res}

    def rpc_cartoes_revisao_regenerar_titulo(self, id, agente=None):
        card = cartoes_revisao.obter(str(id))
        if not card:
            raise LookupError('Cartão não encontrado.')
        ag = self._agente(agente)
        esforco = str(self.cfg.get('assistente_esforco') or 'low').lower()
        if esforco not in ('low', 'medium', 'high'):
            esforco = 'low'
        modelo = self._modelo(ag)
        atualizado = cartoes_revisao.atualizar(card['id'], titulo='Gerando título com IA…', titulo_estado='gerando', titulo_origem='ia', agente=ag)
        res = cartoes_revisao.resumo()
        self.emitir('cartoes_revisao', {'acao': 'atualizado', 'cartao': atualizado, 'resumo': res})
        proj = Path(card['projeto']) if card.get('projeto') and Path(card['projeto']).is_dir() else self.projeto
        self._gerar_titulo_cartao_async(card['id'], proj, card.get('latex', ''), card.get('texto_pdf', ''), ag, modelo, esforco)
        return {'cartao': atualizado, 'resumo': res}

    def rpc_cartoes_revisao_responder(self, id, nota):
        card = cartoes_revisao.responder(str(id), nota)
        if not card:
            raise LookupError('Cartão não encontrado.')
        return {'cartao': card, 'resumo': cartoes_revisao.resumo()}

    def rpc_cartoes_revisao_excluir(self, id):
        ok = cartoes_revisao.excluir(str(id))
        res = cartoes_revisao.resumo()
        self.emitir('cartoes_revisao', {'acao': 'excluido', 'id': str(id), 'resumo': res})
        return {'ok': ok, 'resumo': res}

    def rpc_cartoes_revisao_excluir_pasta(self, projeto):
        n = cartoes_revisao.excluir_pasta(str(projeto or ''))
        res = cartoes_revisao.resumo()
        self.emitir('cartoes_revisao', {'acao': 'pasta_excluida', 'projeto': str(projeto or ''), 'resumo': res})
        return {'removidos': n, 'resumo': res}

    def miniatura_leitura(self, chave):
        try:
            return leitura.miniatura(chave)
        except ValueError:
            return None

    def rpc_revisao_editar(self, pagina, x, y):
        proj = self._projeto_aberto()
        r = revisao.sincronizar(proj, self._raiz(revisao.info(proj).get('raiz')), pagina, x, y)
        try:
            rel = os.path.relpath(r['arquivo'], str(proj))
        except ValueError:
            rel = '..'
        if rel.startswith('..'):
            raise LookupError('O trecho vem de um arquivo fora do projeto: %s' % r['arquivo'])
        return {'c': rel.replace(os.sep, '/'), 'linha': r['linha'], 'coluna': r['coluna']}

    def rpc_revisao_mapear(self, marcas):
        """Onde cada marca da revisão fica no código: [{id, c, de, ate}] pelos pontos dela (página a partir de 1,
        x e y em pontos a partir do alto), usando o SyncTeX guardado com a cópia de revisão."""
        proj = self._projeto_aberto()
        raiz = self._raiz(revisao.info(proj).get('raiz'))
        saida = []
        for m in (marcas or [])[:400]:
            achados = []
            for ponto in (m.get('pontos') or [])[:6]:
                try:
                    r = revisao.sincronizar(proj, raiz, int(ponto[0]), float(ponto[1]), float(ponto[2]))
                except (LookupError, ValueError, TypeError, IndexError, OSError):
                    continue
                rel = os.path.relpath(r['arquivo'], str(proj))
                if not rel.startswith('..'):
                    achados.append((rel.replace(os.sep, '/'), r['linha']))
            if achados:
                c = max({a for a, _ in achados}, key=lambda a: sum(1 for x, _ in achados if x == a))
                linhas = [l for a, l in achados if a == c]
                saida.append({'id': m.get('id'), 'c': c, 'de': min(linhas), 'ate': max(linhas)})
            else:
                saida.append({'id': m.get('id'), 'c': None})
        return saida

    def rpc_revisao_ver(self, c, linha, coluna=0):
        return revisao.ver(self._projeto_aberto(), str(self._p(c)), linha, coluna)

    def rpc_synctex_ver(self, raiz, c, linha, coluna=0):
        return sincronia.ver(self._raiz(raiz), str(self._p(c)), linha, coluna)

    # ------------------------------------------------------------------ autocompletar
    def rpc_completar(self):
        """Rótulos, citações, comandos e arquivos do projeto, para o autocompletar."""
        if not self.projeto:
            return {}
        rotulos, comandos, ambientes, chaves, arquivos, imagens = [], {}, set(), [], [], []
        rx_label = re.compile(r'\\label\{([^}]+)\}')
        rx_cmd = re.compile(r'\\(?:re)?(?:newcommand|providecommand|DeclareMathOperator|DeclareRobustCommand)\*?\s*\{?\s*(\\[A-Za-z@]+)\s*\}?\s*(?:\[(\d)\])?')
        rx_def = re.compile(r'\\def\s*(\\[A-Za-z@]+)((?:#\d)*)')
        rx_ndc = re.compile(r'\\(?:New|Renew|Provide|Declare)DocumentCommand\s*\{?\s*(\\[A-Za-z@]+)\s*\}?\s*\{([^}]*)\}')
        rx_env = re.compile(r'\\(?:re)?newenvironment\*?\s*\{([^}]+)\}|\\newtheorem\*?\s*\{([^}]+)\}|\\(?:New|Renew)DocumentEnvironment\s*\{([^}]+)\}|\\declaretheorem(?:\[[^\]]*\])?\{([^}]+)\}')
        rx_bib = re.compile(r'@(\w+)\s*\{\s*([^,\s]+)\s*,')
        rx_titulo = re.compile(r'\btitle\s*=\s*[{"](.+?)[}"]\s*,?\s*$', re.I | re.M)
        rx_autor = re.compile(r'\bauthor\s*=\s*[{"](.+?)[}"]\s*,?\s*$', re.I | re.M)
        rx_ano = re.compile(r'\byear\s*=\s*[{"]?(\d{4})', re.I)
        rx_moldura = re.compile(r'\\(?:begin|end)\{[^}]*\}(?:\[[^\]]*\])?|\\label\{[^}]*\}|\\centering|\\nonumber')
        rx_secao = re.compile(r'\\(?:part|chapter|section|subsection|subsubsection|paragraph)\*?\s*(?:\[[^\]]*\])?\{(.+)\}')
        contador = 0
        for base, pastas, nomes in os.walk(self.projeto):
            pastas[:] = sorted(p for p in pastas if not p.startswith('.') and p not in OCULTAR_PASTAS)
            for nome in sorted(nomes, key=_natural):
                contador += 1
                if contador > LIMITE_ARVORE:
                    break
                caminho = Path(base) / nome
                rel = self._rel(caminho)
                ext = caminho.suffix.lower()
                if ext in IMAGENS + ('.pdf', '.eps'):
                    imagens.append(rel)
                    continue
                if ext not in ('.tex', '.sty', '.cls', '.bib') or caminho.stat().st_size > LIMITE_LEITURA:
                    continue
                texto = caminho.read_text(encoding='utf-8', errors='replace')
                if ext == '.bib':
                    entradas = list(rx_bib.finditer(texto))
                    for k, m in enumerate(entradas):
                        if m.group(1).lower() in ('comment', 'string', 'preamble'):
                            continue
                        fim = entradas[k + 1].start() if k + 1 < len(entradas) else len(texto)
                        corpo = texto[m.end():fim]
                        t, a, y = rx_titulo.search(corpo), rx_autor.search(corpo), rx_ano.search(corpo)
                        chaves.append({'chave': m.group(2), 'tipo': m.group(1).lower(),
                                       'titulo': re.sub(r'[{}]', '', t.group(1)) if t else '',
                                       'autor': re.sub(r'[{}]', '', a.group(1)) if a else '',
                                       'ano': y.group(1) if y else '', 'c': rel,
                                       'linha': texto.count('\n', 0, m.start()) + 1})
                    continue
                if ext == '.tex':
                    arquivos.append(rel)
                secao_atual = ''
                linhas = texto.split('\n')
                for n, linha_bruta in enumerate(linhas, 1):
                    linha = _sem_comentario(linha_bruta)
                    if '\\' not in linha:
                        continue
                    ms = rx_secao.search(linha)
                    if ms:
                        secao_atual = ms.group(1)
                    for m in rx_label.finditer(linha):
                        contexto = rx_moldura.sub('', linha.replace(m.group(0), '')).strip()
                        if len(contexto) < 4:
                            # rótulo sozinho (ou logo após \begin{...}): mostra a fórmula de baixo ou o texto de cima
                            perto = [j for j in range(n, min(len(linhas), n + 3))] + list(range(n - 2, max(-1, n - 5), -1))
                            for j in perto:
                                t = rx_moldura.sub('', _sem_comentario(linhas[j])).strip()
                                if len(t) >= 4:
                                    contexto = t
                                    break
                        rotulos.append({'nome': m.group(1), 'c': rel, 'linha': n, 'contexto': contexto[:90],
                                        'secao': secao_atual[:60]})
                    for m in rx_cmd.finditer(linha):
                        comandos[m.group(1)] = {'nome': m.group(1), 'args': int(m.group(2) or 0), 'c': rel, 'linha': n}
                    for m in rx_def.finditer(linha):
                        comandos.setdefault(m.group(1), {'nome': m.group(1), 'args': len(m.group(2)) // 2, 'c': rel, 'linha': n})
                    for m in rx_ndc.finditer(linha):
                        args = len(re.findall(r'[mo]', m.group(2)))
                        comandos[m.group(1)] = {'nome': m.group(1), 'args': args, 'c': rel, 'linha': n}
                    for m in rx_env.finditer(linha):
                        ambientes.add(next(g for g in m.groups() if g))
        return {'rotulos': rotulos, 'comandos': list(comandos.values()), 'ambientes': sorted(ambientes),
                'citacoes': chaves, 'arquivos': arquivos, 'imagens': imagens}

    def rpc_pacotes(self):
        """Nomes de todos os pacotes (.sty) da instalação TeX, para \\usepackage{...}."""
        if self._pacotes is None:
            nomes = set()
            try:
                raizes = subprocess.run(['kpsewhich', '-var-value=TEXMFDIST'], capture_output=True, text=True,
                                        timeout=10, **plataforma.run_kwargs()).stdout.strip().split(os.pathsep)
                for raiz in raizes:
                    raiz_p = Path(raiz.strip('!'))
                    lsr = raiz_p / 'ls-R'
                    if lsr.is_file():
                        for linha in lsr.read_text(errors='replace').splitlines():
                            if linha.endswith('.sty'):
                                nomes.add(linha[:-4])
                    elif plataforma.WINDOWS and (raiz_p / 'tex' / 'latex').is_dir():
                        for sty in (raiz_p / 'tex' / 'latex').rglob('*.sty'):
                            nomes.add(sty.stem)
            except (OSError, subprocess.SubprocessError):
                pass
            self._pacotes = sorted(nomes)
        return self._pacotes

    # ------------------------------------------------------------------ busca
    def rpc_buscar(self, texto, maiusculas=False, regex=False, palavra=False, limite=2000):
        if not self.projeto or not texto:
            return []
        try:
            padrao = texto if regex else re.escape(texto)
            if palavra:
                esq = r'(?<!\w)' if re.match(r'\w', texto) else ''
                dir_ = r'(?!\w)' if re.search(r'\w$', texto) else ''
                padrao = f'{esq}(?:{padrao}){dir_}'
            rx = re.compile(padrao, 0 if maiusculas else re.I)
        except re.error as erro:
            raise ValueError('Expressão inválida: %s' % erro)
        achados = []
        for base, pastas, nomes in os.walk(self.projeto):
            pastas[:] = sorted(p for p in pastas if not p.startswith('.') and p not in OCULTAR_PASTAS)
            for nome in sorted(nomes, key=_natural):
                if not nome.lower().endswith(TEXTO) or nome.lower().endswith(AUXILIARES):
                    continue
                caminho = Path(base) / nome
                try:
                    if caminho.stat().st_size > LIMITE_LEITURA:
                        continue
                    linhas = caminho.read_text(encoding='utf-8', errors='replace').split('\n')
                except OSError:
                    continue
                for n, linha in enumerate(linhas, 1):
                    for m in rx.finditer(linha):
                        if m.start() == m.end():
                            continue
                        achados.append({'c': self._rel(caminho), 'linha': n, 'col': m.start(), 'fim': m.end(),
                                        'texto': linha[:300]})
                        if len(achados) >= limite:
                            return achados
        return achados

    # ------------------------------------------------------------------ sistema
    def rpc_dependencias(self, novamente=False):
        if self._depend is None or novamente:
            self._depend = dependencias.verificar()
        return self._depend

    def rpc_tamanho_instalacao(self, ids):
        return dependencias.tamanho(ids)

    def rpc_instalar(self, ids, pedido=None):
        def trabalho():
            dependencias.instalar(ids, self.emitir, pedido)
            self.corretor.reiniciar()          # dicionários novos só aparecem num processo novo da libenchant
            self._depend = dependencias.verificar()
            self.emitir('dependencias', self._depend)
        threading.Thread(target=trabalho, daemon=True).start()
        return True

    def rpc_abrir_externo(self, c):
        p = self._p(c, existir=True)
        plataforma.abrir_externo(p)
        return True

    def rpc_abrir_url(self, url):
        """Link de um PDF (\\url, \\href, DOI): abre no navegador padrão. Só http(s) e mailto."""
        url = str(url or '')
        if not re.match(r'(https?://|mailto:)[^\s]+$', url, re.I):
            raise ValueError('Endereço não suportado: %s' % url[:80])
        if os.environ.get('PHYSICSTEX_SEM_NAVEGADOR'):      # testes: não abre o navegador de verdade
            self.emitir('url_aberta', url)
            return True
        plataforma.abrir_url(url)
        return True

    def rpc_mostrar_na_pasta(self, c=''):
        p = self._p(c, existir=True) if self.projeto else Path(c)
        plataforma.mostrar_na_pasta(p)
        return True

    def rpc_abrir_link(self, url):
        if not re.match(r'^(https?|mailto):', url or ''):
            raise ValueError('Link não permitido.')
        plataforma.abrir_url(url)
        return True

    def rpc_diagnostico(self, texto):
        """Anota um problema da interface em <cache>/diagnostico.log (para depurar o que não se reproduz)."""
        arq = locais.pasta_cache() / 'diagnostico.log'
        try:
            velho = arq.read_text(encoding='utf-8', errors='replace')[-200_000:] if arq.is_file() else ''
            arq.write_text(velho + time.strftime('%Y-%m-%d %H:%M:%S ') + str(texto)[:4000] + '\n', encoding='utf-8')
        except OSError:
            pass
        return True

    def rpc_janela(self, acao, dados=None):
        if self.ui:
            return self.ui.acao_janela(acao, dados)
        return False

    def miniatura(self, caminho):
        """PNG da primeira página do PDF do projeto (gerado uma vez por versão do PDF)."""
        p = Path(caminho)
        principal = self._principal(p)
        if not principal:
            return None
        raiz = p / principal
        visor = compilacao.pasta_de(raiz) / 'visor.pdf'
        pdf = raiz.with_suffix('.pdf') if raiz.with_suffix('.pdf').is_file() else visor
        if not pdf.is_file() or not shutil.which('pdftoppm'):
            return None
        pasta = locais.pasta_cache() / 'miniaturas'
        pasta.mkdir(parents=True, exist_ok=True)
        alvo = pasta / ('%s-%d.png' % (locais.chave(p), pdf.stat().st_mtime_ns))
        if not alvo.is_file():
            for velho in pasta.glob(locais.chave(p) + '-*.png'):
                velho.unlink(missing_ok=True)
            subprocess.run(['pdftoppm', '-png', '-f', '1', '-l', '1', '-scale-to', '420', '-singlefile', str(pdf),
                            str(alvo)[:-4]], capture_output=True, timeout=30, **plataforma.run_kwargs())
        return alvo if alvo.is_file() else None
