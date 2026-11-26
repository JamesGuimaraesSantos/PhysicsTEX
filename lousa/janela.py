"""Janela GTK 4 + WebKitGTK 6. A interface é a página web/ servida pelo esquema lousa://."""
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
ORIGEM = 'lousa://app'


class Lousa(Gtk.Application):
    def __init__(self, captura=None, espera=6000, hash_=''):
        flags = Gio.ApplicationFlags.HANDLES_OPEN
        if captura:
            flags |= Gio.ApplicationFlags.NON_UNIQUE
        super().__init__(application_id=APP_ID + ('.Teste' if captura else ''), flags=flags)
        GLib.set_application_name('Lousa')
        self.captura, self.espera, self.hash = captura, espera, hash_
        self.nucleo = None
        self.janela = None
        self.web = None
        self.alcas = []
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

        janela = Gtk.ApplicationWindow(application=self, title='Lousa')
        janela.set_default_size(1480, 920)
        janela.set_icon_name(APP_ID)
        if not self.nucleo.cfg.get('barra_sistema'):
            janela.set_titlebar(Gtk.Box())       # sem barra de título: a página desenha tudo
        janela.connect('close-request', self._ao_fechar)

        contexto = WebKit.WebContext.get_default()
        contexto.register_uri_scheme('lousa', self._esquema)
        seg = contexto.get_security_manager()
        seg.register_uri_scheme_as_secure('lousa')
        seg.register_uri_scheme_as_cors_enabled('lousa')

        web = WebKit.WebView(web_context=contexto)
        fundo = Gdk.RGBA()
        fundo.parse('#16181d')
        web.set_background_color(fundo)
        aj = web.get_settings()
        aj.set_enable_developer_extras(bool(os.environ.get('LOUSA_DEV')))
        aj.set_enable_back_forward_navigation_gestures(False)
        aj.set_javascript_can_access_clipboard(True)
        if self.captura or os.environ.get('LOUSA_DEV'):
            aj.set_enable_write_console_messages_to_stdout(True)
        web.connect('decide-policy', self._politica)
        web.connect('context-menu', lambda *_a: not os.environ.get('LOUSA_DEV'))
        web.connect('notify::zoom-level', lambda w, _p: w.get_zoom_level() != 1.0 and w.set_zoom_level(1.0))
        pinca = Gtk.GestureZoom()
        pinca.set_propagation_phase(Gtk.PropagationPhase.CAPTURE)
        pinca.connect('begin', self._pinca_comeca)
        pinca.connect('scale-changed', self._pinca_muda)
        web.add_controller(pinca)
        self._escala = 1.0

        sobrepor = Gtk.Overlay()
        sobrepor.set_child(web)
        self.sobrepor = sobrepor
        janela.set_child(sobrepor)
        self.janela, self.web = janela, web

        web.load_uri(ORIGEM + '/index.html' + ('#' + self.hash if self.hash else ''))
        janela.present()
        if self.captura:
            GLib.timeout_add(self.espera, self._capturar)

    # ------------------------------------------------------------------ esquema lousa://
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
            if os.environ.get('LOUSA_DEV'):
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
        elif acao == 'regioes':
            self._regioes(dados or [])
        elif acao == 'titulo':
            j.set_title(dados or 'Lousa')
        return {'maximizada': j.is_maximized(), 'tela_cheia': j.is_fullscreen()}

    def _regioes(self, retangulos):
        """Áreas vazias da interface que servem para arrastar a janela (não há barra de título)."""
        while len(self.alcas) < len(retangulos):
            alca = Gtk.WindowHandle()
            alca.set_halign(Gtk.Align.START)
            alca.set_valign(Gtk.Align.START)
            self.sobrepor.add_overlay(alca)
            self.alcas.append(alca)
        for i, alca in enumerate(self.alcas):
            if i < len(retangulos):
                r = retangulos[i]
                alca.set_margin_start(max(0, int(r['x'])))
                alca.set_margin_top(max(0, int(r['y'])))
                alca.set_size_request(max(1, int(r['w'])), max(1, int(r['h'])))
                alca.set_visible(r['w'] > 2 and r['h'] > 2)
            else:
                alca.set_visible(False)

    def decoracao(self, sistema):
        def aplicar():
            self.janela.set_titlebar(None if sistema else Gtk.Box())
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
            self.web.evaluate_javascript('window.lousa && window.lousa.pinca(%.1f, %.1f, %.5f)' % (x, y, fator),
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
            self.pode_fechar = True
            self.quit()

        self.web.get_snapshot(WebKit.SnapshotRegion.VISIBLE, WebKit.SnapshotOptions.NONE, None, pronto)
        return False


def principal(argv):
    import argparse
    p = argparse.ArgumentParser(prog='lousa', description='Lousa %s — editor de LaTeX' % VERSAO)
    p.add_argument('caminho', nargs='?', help='pasta do projeto ou arquivo .tex')
    p.add_argument('--captura', help=argparse.SUPPRESS)
    p.add_argument('--espera', type=int, default=6000, help=argparse.SUPPRESS)
    p.add_argument('--hash', default='', help=argparse.SUPPRESS)
    op = p.parse_args(argv[1:])
    app = Lousa(captura=op.captura, espera=op.espera, hash_=op.hash)
    args = [argv[0]] + ([os.path.abspath(op.caminho)] if op.caminho else [])
    return app.run(args)
