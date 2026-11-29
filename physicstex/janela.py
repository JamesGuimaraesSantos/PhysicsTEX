"""Janela GTK 4 + WebKitGTK 6. A interface é a página web/ servida pelo esquema physicstex://."""
import os
import threading
import urllib.parse
from pathlib import Path

import gi

gi.require_version('Gtk', '4.0')
gi.require_version('Gdk', '4.0')
gi.require_version('WebKit', '6.0')
from gi.repository import Gdk, Gio, GLib, Gtk, WebKit  # noqa: E402

from . import APP_ID, VERSAO  # noqa: E402
from .nucleo import Nucleo  # noqa: E402
from .roteador import Roteador  # noqa: E402

WEB = Path(__file__).resolve().parent.parent / 'web'
ORIGEM = 'physicstex://app'


class PhysicsTEX(Gtk.Application):
    def __init__(self, captura=None, espera=6000, hash_=''):
        flags = Gio.ApplicationFlags.HANDLES_OPEN
        if captura:
            flags |= Gio.ApplicationFlags.NON_UNIQUE
        super().__init__(application_id=APP_ID + ('.Teste' if captura else ''), flags=flags)
        GLib.set_application_name('PhysicsTEX')
        self.captura, self.espera, self.hash = captura, espera, hash_
        self.nucleo = None
        self.janela = None
        self.web = None
        self.zoom = 1.0
        self.barra = None
        self.css = None
        self.pode_fechar = False
        self._fechar_timer = None
        self._abrir = None
        self._tema = None

    # ------------------------------------------------------------------ ciclo de vida
    def do_open(self, arquivos, _n, _dica):
        caminho = arquivos[0].get_path() if arquivos else None
        if self.janela and caminho:
            alvo = Nucleo._alvo(caminho)
            if alvo:
                self.nucleo.emitir('abrir', alvo)
            self.janela.present()
            return
        self._abrir = caminho
        self.activate()

    def do_activate(self):
        if self.janela:
            self.janela.present()
            return
        self.nucleo = Nucleo(abrir=self._abrir)
        self.nucleo.ui = self
        self.roteador = Roteador(self.nucleo, WEB)

        ajustes = Gtk.Settings.get_default()
        if ajustes and self._tema_sistema_valor() == 'escuro':
            if hasattr(Gtk, 'InterfaceColorScheme'):
                ajustes.set_property('gtk-interface-color-scheme', Gtk.InterfaceColorScheme.DARK)
            else:
                ajustes.set_property('gtk-application-prefer-dark-theme', True)

        janela = Gtk.ApplicationWindow(application=self, title='PhysicsTEX')
        janela.set_default_size(1480, 920)
        janela.set_icon_name(APP_ID)
        janela.add_css_class('ptex-janela')
        self.zoom = float(self.nucleo.cfg.get('escala_interface') or 1.0)
        self.css = Gtk.CssProvider()
        Gtk.StyleContext.add_provider_for_display(Gdk.Display.get_default(), self.css,
                                                  Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION)
        self._cores = {'botoes': self.nucleo.cfg.get('tamanho_botoes_janela', 22)}
        self._cores_barra({})
        self.barra = self._criar_barra()
        if not self.nucleo.cfg.get('barra_sistema'):
            janela.set_titlebar(self.barra)
        janela.connect('close-request', self._ao_fechar)

        contexto = WebKit.WebContext.get_default()
        contexto.register_uri_scheme('physicstex', self._esquema)
        seg = contexto.get_security_manager()
        seg.register_uri_scheme_as_secure('physicstex')
        seg.register_uri_scheme_as_cors_enabled('physicstex')

        web = WebKit.WebView(web_context=contexto)
        fundo = Gdk.RGBA()
        fundo.parse('#16181d')
        web.set_background_color(fundo)
        aj = web.get_settings()
        aj.set_enable_developer_extras(bool(os.environ.get('PHYSICSTEX_DEV')))
        aj.set_enable_back_forward_navigation_gestures(False)
        aj.set_javascript_can_access_clipboard(True)
        # As páginas do PDF são desenhadas em <canvas>. Com a aceleração 2D (padrão do WebKitGTK), o desenho fica na
        # memória da placa de vídeo e pode ser descartado quando a memória aperta (placa integrada, que divide a RAM):
        # a página ficava branca até a próxima compilação. Desenhadas pela CPU, elas não se perdem.
        aj.set_enable_2d_canvas_acceleration(os.environ.get('PHYSICSTEX_CANVAS_GPU') == '1')
        if self.captura or os.environ.get('PHYSICSTEX_DEV'):
            aj.set_enable_write_console_messages_to_stdout(True)
        web.connect('decide-policy', self._politica)
        web.connect('context-menu', lambda *_a: not os.environ.get('PHYSICSTEX_DEV'))
        web.set_zoom_level(self.zoom)
        web.connect('notify::zoom-level', lambda w, _p: abs(w.get_zoom_level() - self.zoom) > 1e-3 and w.set_zoom_level(self.zoom))
        pinca = Gtk.GestureZoom()
        pinca.set_propagation_phase(Gtk.PropagationPhase.CAPTURE)
        pinca.connect('begin', self._pinca_comeca)
        pinca.connect('scale-changed', self._pinca_muda)
        web.add_controller(pinca)
        self._escala = 1.0

        janela.set_child(web)
        self.janela, self.web = janela, web
        janela.maximize()                      # abre ocupando todo o espaço disponível

        web.load_uri(ORIGEM + '/index.html' + ('#' + self.hash if self.hash else ''))
        janela.present()
        if self.captura:
            GLib.timeout_add(self.espera, self._capturar)
            if os.environ.get('PHYSICSTEX_TESTE_JS'):            # teste: roda um JS na página antes da captura (console.log sai no stdout)
                GLib.timeout_add(int(os.environ.get('PHYSICSTEX_TESTE_JS_MS') or max(500, self.espera - 3000)), lambda: self.web.evaluate_javascript(
                    os.environ['PHYSICSTEX_TESTE_JS'], -1, None, None, None, None, None) and False)
            if os.environ.get('PHYSICSTEX_TESTE_COMANDOS'):      # teste: aperta o botão "∑ Comandos" da barra
                GLib.timeout_add(max(500, self.espera - 2500), lambda: self.bt_comandos.emit('clicked') and False)

    # ------------------------------------------------------------------ esquema physicstex://
    def _esquema(self, pedido):
        uri = pedido.get_uri()
        partes = urllib.parse.urlsplit(uri)
        caminho = partes.path + ('?' + partes.query if partes.query else '')
        metodo = pedido.get_http_method() or 'GET'
        corpo = b''
        fluxo = pedido.get_http_body()
        if fluxo is not None:
            pedacos = []
            while True:
                bloco = fluxo.read_bytes(1 << 20, None)
                if bloco.get_size() == 0:
                    break
                pedacos.append(bloco.get_data())
            corpo = b''.join(pedacos)

        def responder(status, tipo, dados):
            GLib.idle_add(self._terminar, pedido, status, tipo, dados)

        self.roteador.tratar(metodo, caminho, corpo, responder)

    @staticmethod
    def _terminar(pedido, status, tipo, dados):
        try:
            fluxo = Gio.MemoryInputStream.new_from_bytes(GLib.Bytes.new(dados))
            resposta = WebKit.URISchemeResponse.new(fluxo, len(dados))
            resposta.set_status(status, None)
            resposta.set_content_type(tipo.split(';')[0])
            pedido.finish_with_response(resposta)
        except Exception as erro:  # pedido cancelado (página recarregou)
            if os.environ.get('PHYSICSTEX_DEV'):
                print('esquema:', erro)
        return False

    def _politica(self, _web, decisao, tipo):
        if tipo == WebKit.PolicyDecisionType.NAVIGATION_ACTION:
            uri = decisao.get_navigation_action().get_request().get_uri()
            if not uri.startswith(ORIGEM):
                decisao.ignore()
                if uri.startswith(('http://', 'https://', 'mailto:')):
                    Gio.AppInfo.launch_default_for_uri(uri, None)
                return True
        elif tipo == WebKit.PolicyDecisionType.NEW_WINDOW_ACTION:
            decisao.ignore()
            return True
        return False

    # ------------------------------------------------------------------ chamados pelo núcleo
    def _no_principal(self, funcao, *args):
        """Roda `funcao` na thread do GTK e espera o resultado."""
        if threading.current_thread() is threading.main_thread():
            return funcao(*args)
        caixa, pronto = {}, threading.Event()

        def rodar():
            try:
                caixa['r'] = funcao(*args)
            except Exception as erro:
                caixa['e'] = erro
            pronto.set()
            return False

        GLib.idle_add(rodar)
        pronto.wait()
        if 'e' in caixa:
            raise caixa['e']
        return caixa.get('r')

    def escolher_pasta(self, titulo, inicial=None):
        caixa, pronto = {}, threading.Event()

        def abrir():
            dialogo = Gtk.FileDialog(title=titulo, modal=True)
            if inicial and Path(inicial).is_dir():
                dialogo.set_initial_folder(Gio.File.new_for_path(inicial))

            def fim(dlg, resultado):
                try:
                    pasta = dlg.select_folder_finish(resultado)
                    caixa['r'] = pasta.get_path() if pasta else None
                except GLib.Error:
                    caixa['r'] = None
                pronto.set()

            dialogo.select_folder(self.janela, None, fim)
            return False

        GLib.idle_add(abrir)
        pronto.wait()
        return caixa.get('r')

    def escolher_arquivo(self, titulo, nome_filtro, tipos=(), padroes=()):
        """Diálogo do sistema para escolher um arquivo (ex.: um PDF para ler). Devolve o caminho ou None."""
        caixa, pronto = {}, threading.Event()

        def abrir():
            dialogo = Gtk.FileDialog(title=titulo, modal=True)
            filtro = Gtk.FileFilter()
            filtro.set_name(nome_filtro)
            for t in tipos:
                filtro.add_mime_type(t)
            for pad in padroes:
                filtro.add_pattern(pad)
            lista = Gio.ListStore.new(Gtk.FileFilter)
            lista.append(filtro)
            dialogo.set_filters(lista)
            dialogo.set_default_filter(filtro)
            for nome in ('Downloads', 'Documentos', 'Documents'):
                if (Path.home() / nome).is_dir():
                    dialogo.set_initial_folder(Gio.File.new_for_path(str(Path.home() / nome)))
                    break

            def fim(dlg, resultado):
                try:
                    arq = dlg.open_finish(resultado)
                    caixa['r'] = arq.get_path() if arq else None
                except GLib.Error:
                    caixa['r'] = None
                pronto.set()

            dialogo.open(self.janela, None, fim)
            return False

        GLib.idle_add(abrir)
        pronto.wait()
        return caixa.get('r')

    def escolher_arquivos(self, titulo, nome_filtro, tipos=(), padroes=()):
        """Diálogo do sistema para escolher um ou mais arquivos (ex.: fotos ou PDF escaneado). Devolve [caminhos]."""
        caixa, pronto = {}, threading.Event()

        def abrir():
            dialogo = Gtk.FileDialog(title=titulo, modal=True)
            filtro = Gtk.FileFilter()
            filtro.set_name(nome_filtro)
            for t in tipos:
                filtro.add_mime_type(t)
            for pad in padroes:
                filtro.add_pattern(pad)
            lista = Gio.ListStore.new(Gtk.FileFilter)
            lista.append(filtro)
            dialogo.set_filters(lista)
            dialogo.set_default_filter(filtro)
            for nome in ('Downloads', 'Imagens', 'Pictures', 'Documentos', 'Documents'):
                if (Path.home() / nome).is_dir():
                    dialogo.set_initial_folder(Gio.File.new_for_path(str(Path.home() / nome)))
                    break

            def fim(dlg, resultado):
                try:
                    arqs = dlg.open_multiple_finish(resultado)
                    caminhos = []
                    if arqs:
                        for i in range(arqs.get_n_items()):
                            it = arqs.get_item(i)
                            if it and it.get_path():
                                caminhos.append(it.get_path())
                    caixa['r'] = caminhos
                except GLib.Error:
                    caixa['r'] = []
                pronto.set()

            dialogo.open_multiple(self.janela, None, fim)
            return False

        GLib.idle_add(abrir)
        pronto.wait()
        return caixa.get('r') or []

    def acao_janela(self, acao, dados=None):
        return self._no_principal(self._acao, acao, dados)

    def _acao(self, acao, dados):
        j = self.janela
        if acao == 'minimizar':
            j.minimize()
        elif acao == 'maximizar':
            j.unmaximize() if j.is_maximized() else j.maximize()
        elif acao == 'tela_cheia':
            j.unfullscreen() if j.is_fullscreen() else j.fullscreen()
        elif acao == 'fechar':
            j.close()
        elif acao == 'fechar_confirmado':
            self.pode_fechar = True
            j.close()
        elif acao == 'fechar_aguarde':
            if self._fechar_timer:
                GLib.source_remove(self._fechar_timer)
                self._fechar_timer = None
        elif acao == 'titulo':
            j.set_title(dados or 'PhysicsTEX')
            self.titulo.set_label(dados or 'PhysicsTEX')
        elif acao == 'cores':
            self._cores_barra(dados or {})
        elif acao == 'comandos':
            (self.bt_comandos.add_css_class if dados else self.bt_comandos.remove_css_class)('ativo')
        elif acao == 'tipo':                   # sem tipo (tela inicial, sem projeto): os dois botões somem
            self.rotulo_tipo.set_label((dados or 'Assuntos') + ' ▾')
            self.bt_tipo.set_visible(bool(dados))
            self.bt_comandos.set_visible(bool(dados))
        elif acao == 'trilho':                 # barra de ícones visível? a seta aponta para onde ela vai
            self.img_trilho.set_from_icon_name('pan-up-symbolic' if dados else 'pan-down-symbolic')
            self.bt_trilho.set_tooltip_text('Ocultar a barra de ícones' if dados else 'Mostrar a barra de ícones')
        elif acao == 'destaque_tutorial':      # o tutorial marca com hover os botões da barra de que está falando
            ligados = set(dados or [])
            for nome, bt in (('tipo', self.bt_tipo), ('comandos', self.bt_comandos), ('trilho', self.bt_trilho)):
                (bt.add_css_class if nome in ligados else bt.remove_css_class)('tut-hover')
        elif acao == 'zoom':
            self.zoom = max(0.6, min(2.0, float(dados or 1.0)))
            self.web.set_zoom_level(self.zoom)
        return {'maximizada': j.is_maximized(), 'tela_cheia': j.is_fullscreen()}

    # ------------------------------------------------------------------ barra de título fina
    def _criar_barra(self):
        """Barra fina na cor do tema: arrasta a janela, duplo clique maximiza, botões à direita."""
        alca = Gtk.WindowHandle()
        alca.add_css_class('ptex-barra')
        caixa = Gtk.CenterBox()
        self.titulo = Gtk.Label(label='PhysicsTEX')
        self.titulo.add_css_class('ptex-titulo')
        self.titulo.set_ellipsize(3)
        controles = Gtk.WindowControls(side=Gtk.PackType.END)
        controles.set_decoration_layout(':minimize,maximize,close')
        # botão que mostra/esconde a barra de comandos personalizados (fica na página)
        self.bt_comandos = Gtk.Button()
        rotulo = Gtk.Label(label='∑  Comandos')
        self.bt_comandos.set_child(rotulo)
        self.bt_comandos.add_css_class('ptex-bt-comandos')
        self.bt_comandos.set_focusable(False)          # o foco continua no editor
        self.bt_comandos.set_focus_on_click(False)
        self.bt_comandos.set_tooltip_text('Mostrar/esconder a barra de comandos (Ctrl+Alt+C)')
        self.bt_comandos.connect('clicked', lambda _b: self.web.evaluate_javascript(
            'window.ptex && window.ptex.alternarComandos()', -1, None, None, None, None, None))
        # seletor do tipo de física (escolhe quais comandos aparecem), antes do "Comandos"
        self.bt_tipo = Gtk.Button()
        self.rotulo_tipo = Gtk.Label(label='Assuntos ▾')
        self.bt_tipo.set_child(self.rotulo_tipo)
        self.bt_tipo.add_css_class('ptex-bt-comandos')
        self.bt_tipo.add_css_class('ptex-bt-tipo')
        self.bt_tipo.set_tooltip_text('Assuntos do projeto e o que aparece na barra de comandos')
        self.bt_tipo.set_focusable(False)
        self.bt_tipo.set_focus_on_click(False)
        self.bt_tipo.connect('clicked', lambda _b: self.web.evaluate_javascript(
            'window.ptex && window.ptex.menuTipos()', -1, None, None, None, None, None))
        inicio = Gtk.Box(spacing=6)
        inicio.append(self.bt_tipo)
        inicio.append(self.bt_comandos)
        self.bt_tipo.set_visible(False)
        self.bt_comandos.set_visible(False)
        caixa.set_start_widget(inicio)
        caixa.set_center_widget(self.titulo)
        # mostra/oculta a barra de ícones da página; fica antes do minimizar, no mesmo estilo
        self.bt_trilho = Gtk.Button()
        self.img_trilho = Gtk.Image.new_from_icon_name('pan-up-symbolic')
        self.bt_trilho.set_child(self.img_trilho)
        self.bt_trilho.add_css_class('ptex-bt-trilho')
        self.bt_trilho.set_focusable(False)
        self.bt_trilho.set_focus_on_click(False)
        self.bt_trilho.set_valign(Gtk.Align.CENTER)
        self.bt_trilho.set_tooltip_text('Ocultar a barra de ícones')
        self.bt_trilho.connect('clicked', lambda _b: self.web.evaluate_javascript(
            'window.ptex && window.ptex.alternarTrilho()', -1, None, None, None, None, None))
        # um clique na barra da janela (fora da página) também fecha o painel de assuntos e os menus da página;
        # o botão de assuntos fica de fora: ele mesmo abre e fecha o painel
        clique = Gtk.GestureClick()
        clique.set_propagation_phase(Gtk.PropagationPhase.CAPTURE)
        clique.set_button(0)

        def _clicou(_g, _n, x, y):
            alvo = alca.pick(x, y, Gtk.PickFlags.DEFAULT)
            if alvo is not None and (alvo == self.bt_tipo or alvo.is_ancestor(self.bt_tipo)):
                return
            self.web.evaluate_javascript('window.ptex && window.ptex.fecharFlutuantes && window.ptex.fecharFlutuantes()',
                                         -1, None, None, None, None, None)
        clique.connect('pressed', _clicou)
        alca.add_controller(clique)
        fim = Gtk.Box(spacing=0)
        fim.append(self.bt_trilho)
        fim.append(controles)
        self._fim_barra = fim
        caixa.set_end_widget(fim)
        alca.set_child(caixa)
        return alca

    def _cores_barra(self, c):
        self._cores.update({k: v for k, v in c.items() if v not in (None, '')})
        c = self._cores
        fundo = c.get('fundo', '#121418')
        borda = c.get('borda', '#2a2e37')
        texto = c.get('texto', '#9aa1ad')
        destaque = c.get('destaque', '#6cb6ff')
        tam = max(16, min(32, int(c.get('botoes') or 22)))      # diâmetro dos botões da janela
        icone = max(8, round(tam * 0.5))
        pad = max(2, (tam - icone) // 2)
        css = """
        windowhandle.ptex-barra, .ptex-barra { min-height: %(altura)dpx; padding: 0 8px; background: %(fundo)s; border-bottom: 1px solid %(borda)s; box-shadow: none; }
        .ptex-barra .ptex-titulo { font-size: %(fonte)dpx; color: %(texto)s; opacity: .85; }
        .ptex-barra windowcontrols { border-spacing: %(espaco)dpx; margin: 0; padding: 0; min-height: 0; }
        .ptex-barra windowcontrols > button { min-height: 0; min-width: 0; padding: 0; margin: 0; background: none; box-shadow: none; border: none; outline: none; }
        .ptex-barra windowcontrols > button > image { min-width: 0; min-height: 0; padding: %(pad)dpx; margin: 0; border-radius: 9999px;
            -gtk-icon-size: %(icone)dpx; color: %(texto)s; background: alpha(%(texto)s, 0.16); box-shadow: none; }
        .ptex-barra windowcontrols > button:hover > image { background: alpha(%(texto)s, 0.32); }
        .ptex-barra windowcontrols > button.close:hover > image { background: #e5484d; color: #ffffff; }
        .ptex-barra button.ptex-bt-trilho { min-height: 0; min-width: 0; padding: 0; margin: 0 %(espaco)dpx 0 0; background: none; box-shadow: none; border: none; outline: none; }
        .ptex-barra button.ptex-bt-trilho > image { min-width: 0; min-height: 0; padding: %(pad)dpx; margin: 0; border-radius: 9999px;
            -gtk-icon-size: %(icone)dpx; color: %(texto)s; background: alpha(%(texto)s, 0.16); }
        .ptex-barra button.ptex-bt-trilho:hover > image, .ptex-barra button.ptex-bt-trilho.tut-hover > image { background: alpha(%(texto)s, 0.32); }
        .ptex-barra button.ptex-bt-trilho.tut-hover > image { box-shadow: inset 0 0 0 1.5px %(destaque)s; }
        .ptex-barra button.ptex-bt-comandos { min-height: 0; min-width: 0; padding: 1px 10px; margin: 2px 0; border-radius: 2px; border: none; box-shadow: none;
            background: alpha(%(texto)s, 0.12); color: %(texto)s; font-size: %(fonte)dpx; font-weight: 600; }
        .ptex-barra button.ptex-bt-comandos:hover, .ptex-barra button.ptex-bt-comandos.tut-hover { background: alpha(%(texto)s, 0.26); }
        .ptex-barra button.ptex-bt-comandos.ativo { background: %(destaque)s; color: %(fundo)s; }
        .ptex-barra button.ptex-bt-comandos.ativo:hover, .ptex-barra button.ptex-bt-comandos.ativo.tut-hover { background: mix(%(destaque)s, %(texto)s, 0.25); }
        .ptex-barra button.ptex-bt-comandos.tut-hover { box-shadow: inset 0 0 0 1.5px %(destaque)s; }
        window.ptex-janela { background: %(fundo)s; }
        """ % {'fundo': fundo, 'borda': borda, 'texto': texto, 'destaque': destaque, 'pad': pad, 'icone': icone,
               'altura': tam + 8, 'espaco': max(6, tam // 3), 'fonte': max(11, min(14, round(tam * 0.5)))}
        if hasattr(self.css, 'load_from_string'):
            self.css.load_from_string(css)
        else:
            self.css.load_from_data(css.encode(), -1)
        ajustes = Gtk.Settings.get_default()
        if ajustes and 'escuro' in c:
            if hasattr(Gtk, 'InterfaceColorScheme'):
                ajustes.set_property('gtk-interface-color-scheme',
                                     Gtk.InterfaceColorScheme.DARK if c['escuro'] else Gtk.InterfaceColorScheme.LIGHT)
            else:
                ajustes.set_property('gtk-application-prefer-dark-theme', bool(c['escuro']))

    def decoracao(self, sistema):
        def aplicar():
            if not sistema and self.barra.get_parent():
                return False
            self.janela.set_titlebar(None if sistema else self.barra)
            return False
        GLib.idle_add(aplicar)

    def _tema_sistema_valor(self):
        fonte = Gio.SettingsSchemaSource.get_default()
        if fonte and fonte.lookup('org.gnome.desktop.interface', True):
            if self._tema is None:
                self._tema = Gio.Settings.new('org.gnome.desktop.interface')
                self._tema.connect('changed::color-scheme', lambda *_a: self.nucleo and self.nucleo.emitir(
                    'tema_sistema', self._tema_sistema_valor()))
            return 'escuro' if self._tema.get_string('color-scheme') == 'prefer-dark' else 'claro'
        return None

    def tema_sistema(self):
        return self._no_principal(self._tema_sistema_valor)

    # ------------------------------------------------------------------ fechar
    def _ao_fechar(self, _janela):
        if self.pode_fechar:
            return False
        self.nucleo.emitir('pedido_fechar', {})
        # se a página não responder (travou), fecha mesmo assim
        self._fechar_timer = GLib.timeout_add(2500, self._fechar_forcado)
        return True

    def _fechar_forcado(self):
        self._fechar_timer = None
        self.pode_fechar = True
        self.janela.close()
        return False

    # ------------------------------------------------------------------ pinça no touchpad
    def _pinca_comeca(self, gesto, _seq):
        self._escala = 1.0
        gesto.set_state(Gtk.EventSequenceState.CLAIMED)

    def _pinca_muda(self, gesto, escala):
        if escala <= 0:
            return
        fator = escala / self._escala
        self._escala = escala
        ok, x, y = gesto.get_bounding_box_center()
        if ok:
            self.web.evaluate_javascript('window.ptex && window.ptex.pinca(%.1f, %.1f, %.5f)' % (x / self.zoom, y / self.zoom, fator),
                                         -1, None, None, None, None, None)

    # ------------------------------------------------------------------ captura (testes)
    def _capturar(self):
        def pronto(web, resultado):
            try:
                textura = web.get_snapshot_finish(resultado)
                textura.save_to_png(self.captura)
                print('captura salva em', self.captura)
            except GLib.Error as erro:
                print('falha na captura:', erro.message)
            try:   # a barra de título sozinha, para conferir altura e botões
                b = self.barra
                print('barra: %dx%d' % (b.get_width(), b.get_height()))
                pintura = Gtk.WidgetPaintable.new(b)
                foto = Gtk.Snapshot()
                pintura.snapshot(foto, b.get_width(), b.get_height())
                no = foto.to_node()
                if no:
                    self.janela.get_renderer().render_texture(no, None).save_to_png(self.captura.replace('.png', '-barra.png'))
                else:
                    print('barra sem desenho')
            except Exception as erro:
                print('sem captura da barra:', erro)
            self.pode_fechar = True
            self.quit()

        self.web.get_snapshot(WebKit.SnapshotRegion.VISIBLE, WebKit.SnapshotOptions.NONE, None, pronto)
        return False


def principal(argv):
    import argparse
    p = argparse.ArgumentParser(prog='physicstex', description='PhysicsTEX %s — editor de LaTeX' % VERSAO)
    p.add_argument('caminho', nargs='?', help='pasta do projeto ou arquivo .tex')
    p.add_argument('--captura', help=argparse.SUPPRESS)
    p.add_argument('--espera', type=int, default=6000, help=argparse.SUPPRESS)
    p.add_argument('--hash', default='', help=argparse.SUPPRESS)
    op = p.parse_args(argv[1:])
    app = PhysicsTEX(captura=op.captura, espera=op.espera, hash_=op.hash)
    args = [argv[0]] + ([os.path.abspath(op.caminho)] if op.caminho else [])
    return app.run(args)
