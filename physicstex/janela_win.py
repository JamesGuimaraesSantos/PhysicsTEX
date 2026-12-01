"""Janela nativa para Windows usando Microsoft Edge WebView2 (via pywebview).

Serve a interface `web/` pelo servidor HTTP local (`127.0.0.1`, protegido por token) e
implementa o mesmo contrato de UI de `janela.py` (GTK 4 no Linux): instância única
(traz a janela existente para frente e abre o arquivo/pasta pedido), diálogos nativos de
pasta/arquivo, cores da barra de título (Windows 11 DWM), tema escuro/claro do sistema,
zoom da interface e fechamento seguro (esperando salvamento/nuvem).
"""
import argparse
import ctypes
import json
import os
import secrets
import shutil
import socket
import sys
import threading
import time
from pathlib import Path

from . import VERSAO, locais, plataforma
from .nucleo import Nucleo
from .roteador import Roteador
from .servidor_http import servir

WEB = Path(__file__).resolve().parent.parent / 'web'


def _cor_colorref(cor_hex):
    """Converte '#rrggbb' para COLORREF (0x00BBGGRR) usado pelo DWM do Windows."""
    s = str(cor_hex or '').strip().lstrip('#')
    if len(s) == 3:
        s = ''.join(c * 2 for c in s)
    if len(s) != 6:
        return None
    try:
        r, g, b = int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16)
    except ValueError:
        return None
    return (b << 16) | (g << 8) | r


def _ler_tema_windows():
    """'escuro' ou 'claro' conforme a preferência de aplicativos do Windows."""
    try:
        import winreg
        with winreg.OpenKey(
            winreg.HKEY_CURRENT_USER,
            r'Software\Microsoft\Windows\CurrentVersion\Themes\Personalize',
        ) as chave:
            valor, _ = winreg.QueryValueEx(chave, 'AppsUseLightTheme')
            return 'claro' if int(valor) else 'escuro'
    except OSError:
        return 'escuro'


def _aplicar_dwm(hwnd, escuro=True, fundo=None, texto=None):
    """Aplica modo escuro e cores do tema na barra de título nativa do Windows 10/11."""
    if not hwnd:
        return
    try:
        dwmapi = ctypes.windll.dwmapi
        DWMWA_USE_IMMERSIVE_DARK_MODE = 20
        DWMWA_CAPTION_COLOR = 35
        DWMWA_TEXT_COLOR = 36

        val = ctypes.c_int(1 if escuro else 0)
        dwmapi.DwmSetWindowAttribute(
            ctypes.c_void_p(hwnd), DWMWA_USE_IMMERSIVE_DARK_MODE,
            ctypes.byref(val), ctypes.sizeof(val),
        )
        cor_f = _cor_colorref(fundo)
        if cor_f is not None:
            cf = ctypes.c_uint32(cor_f)
            dwmapi.DwmSetWindowAttribute(
                ctypes.c_void_p(hwnd), DWMWA_CAPTION_COLOR,
                ctypes.byref(cf), ctypes.sizeof(cf),
            )
        cor_t = _cor_colorref(texto)
        if cor_t is not None:
            ct = ctypes.c_uint32(cor_t)
            dwmapi.DwmSetWindowAttribute(
                ctypes.c_void_p(hwnd), DWMWA_TEXT_COLOR,
                ctypes.byref(ct), ctypes.sizeof(ct),
            )
    except Exception:
        pass


def _aplicar_icone(hwnd, icone_path):
    """Aplica o arquivo .ico na barra de título e na barra de tarefas do Windows."""
    if not hwnd or not icone_path or not Path(icone_path).is_file():
        return
    try:
        user32 = ctypes.windll.user32
        user32.LoadImageW.argtypes = [ctypes.c_void_p, ctypes.c_wchar_p, ctypes.c_uint, ctypes.c_int, ctypes.c_int, ctypes.c_uint]
        user32.LoadImageW.restype = ctypes.c_void_p
        user32.SendMessageW.argtypes = [ctypes.c_void_p, ctypes.c_uint, ctypes.c_size_t, ctypes.c_void_p]
        user32.SendMessageW.restype = ctypes.c_ssize_t

        IMAGE_ICON = 1
        LR_LOADFROMFILE = 0x0010
        LR_DEFAULTSIZE = 0x0040
        WM_SETICON = 0x0080
        ICON_SMALL = 0
        ICON_BIG = 1

        caminho = str(icone_path)
        h_small = user32.LoadImageW(None, caminho, IMAGE_ICON, 16, 16, LR_LOADFROMFILE)
        h_big = user32.LoadImageW(None, caminho, IMAGE_ICON, 48, 48, LR_LOADFROMFILE | LR_DEFAULTSIZE)
        if h_small:
            user32.SendMessageW(ctypes.c_void_p(hwnd), WM_SETICON, ICON_SMALL, h_small)
        if h_big:
            user32.SendMessageW(ctypes.c_void_p(hwnd), WM_SETICON, ICON_BIG, h_big)
    except Exception:
        pass


def _focar_hwnd(hwnd):
    """Restaura e traz a janela existente para a frente no Windows."""
    if not hwnd:
        return
    try:
        user32 = ctypes.windll.user32
        SW_RESTORE = 9
        if user32.IsIconic(ctypes.c_void_p(hwnd)):
            user32.ShowWindow(ctypes.c_void_p(hwnd), SW_RESTORE)
        user32.SetForegroundWindow(ctypes.c_void_p(hwnd))
    except Exception:
        pass


def _filtro_windows(nome_filtro, padroes):
    """Monta a tupla de filtros esperada pelo pywebview no Windows."""
    pats = []
    for p in padroes or ():
        s = str(p).strip()
        if s and s.lower() not in [x.lower() for x in pats]:
            pats.append(s)
    if not pats:
        return ()
    rotulo = '%s (%s)' % (nome_filtro or 'Arquivos', ';'.join(pats))
    return (rotulo, 'Todos os arquivos (*.*)')


# ------------------------------------------------------------------ instância única + pasta WebView2 segura
def _arq_instancia():
    return locais.pasta_cache() / 'instancia.json'


def _tentar_encaminhar_instancia(abrir=None):
    """Se já existir um PhysicsTEX aberto, pede a ele para aparecer (e abrir `abrir`). True = encaminhado."""
    arq = _arq_instancia()
    if not arq.is_file():
        return False
    try:
        info = json.loads(arq.read_text(encoding='utf-8'))
        porta = int(info['porta'])
        token = str(info['token'])
    except (OSError, ValueError, KeyError):
        return False
    try:
        with socket.create_connection(('127.0.0.1', porta), timeout=1.0) as s:
            msg = json.dumps({'token': token, 'abrir': abrir}, ensure_ascii=False).encode('utf-8') + b'\n'
            s.sendall(msg)
            resp = s.recv(64)
            return resp.startswith(b'OK')
    except OSError:
        arq.unlink(missing_ok=True)
        return False


def _reservar_pasta_webview():
    """Garante uma pasta `storage_path` exclusiva para o WebView2 (evita HRESULT 0x800700AA)."""
    import msvcrt

    base = locais.pasta_cache()
    # Limpa pastas temporárias antigas de execuções encerradas
    for antiga in base.glob('webview2-*'):
        if antiga.is_dir():
            shutil.rmtree(antiga, ignore_errors=True)

    principal = base / 'webview2'
    principal.mkdir(parents=True, exist_ok=True)
    trava_arq = principal / '.ptex.lock'
    try:
        fh = open(trava_arq, 'a+b')
        msvcrt.locking(fh.fileno(), msvcrt.LK_NBLCK, 1)
        return principal, fh
    except OSError:
        try:
            fh.close()
        except Exception:
            pass
    # Se outro processo ainda estiver segurando `webview2`, usa uma pasta exclusiva por PID
    alternativa = base / ('webview2-%d' % os.getpid())
    alternativa.mkdir(parents=True, exist_ok=True)
    return alternativa, None


class JanelaWindows:
    """Ponte entre `Nucleo` e a janela WebView2 (`pywebview`)."""

    def __init__(self, abrir=None, hash_=''):
        self.nucleo = Nucleo(abrir=abrir)
        self.nucleo.ui = self
        self.roteador = Roteador(self.nucleo, WEB)
        self.servidor = servir(self.roteador, porta=0, token=True)
        self.hash = hash_
        self.janela = None
        self.zoom = float(self.nucleo.cfg.get('escala_interface') or 1.0)
        self.pode_fechar = False
        self._fechar_timer = None
        self._maximizada = True
        self._tela_cheia = False
        self._cores = {'escuro': True, 'fundo': '#121418', 'texto': '#9aa1ad'}
        self._encerrado = threading.Event()
        self._tema_atual = _ler_tema_windows()
        self._ipc_sock = None
        self._ipc_token = secrets.token_urlsafe(12)

    def _iniciar_ipc(self):
        try:
            sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            sock.bind(('127.0.0.1', 0))
            sock.listen(4)
            sock.settimeout(1.0)
            porta = sock.getsockname()[1]
            self._ipc_sock = sock
            _arq_instancia().write_text(
                json.dumps({'porta': porta, 'token': self._ipc_token, 'pid': os.getpid()}),
                encoding='utf-8',
            )
            threading.Thread(target=self._loop_ipc, daemon=True, name='ptex-ipc-win').start()
        except OSError:
            self._ipc_sock = None

    def _loop_ipc(self):
        sock = self._ipc_sock
        while not self._encerrado.is_set() and sock:
            try:
                conn, _ = sock.accept()
            except socket.timeout:
                continue
            except OSError:
                break
            with conn:
                try:
                    conn.settimeout(2.0)
                    dados = conn.recv(8192).decode('utf-8', 'replace').strip()
                    pedido = json.loads(dados)
                    if pedido.get('token') != self._ipc_token:
                        conn.sendall(b'NO')
                        continue
                    caminho = pedido.get('abrir')
                    if caminho:
                        alvo = Nucleo._alvo(caminho)
                        if alvo:
                            self.nucleo.emitir('abrir', alvo)
                    _focar_hwnd(self._hwnd())
                    conn.sendall(b'OK')
                except Exception:
                    pass

    def _url_inicial(self):
        porta = self.servidor.server_address[1]
        url = 'http://127.0.0.1:%d/index.html?t=%s' % (porta, self.servidor.token)
        if self.hash:
            url += '#' + self.hash
        return url

    def _hwnd(self):
        if not self.janela:
            return None
        try:
            native = getattr(self.janela, 'native', None)
            if native is not None and hasattr(native, 'Handle'):
                return int(native.Handle.ToInt64())
        except Exception:
            pass
        return None

    def _aplicar_zoom(self):
        if not self.janela:
            return
        try:
            self.janela.evaluate_js(
                'document.documentElement.style.zoom = "%s";' % ('%.3f' % self.zoom)
            )
        except Exception:
            pass

    def _vigiar_tema(self):
        while not self._encerrado.wait(3.0):
            novo = _ler_tema_windows()
            if novo != self._tema_atual:
                self._tema_atual = novo
                self.nucleo.emitir('tema_sistema', novo)

    # ------------------------------------------------------------------ contrato `nucleo.ui`
    def tema_sistema(self):
        self._tema_atual = _ler_tema_windows()
        return self._tema_atual

    def decoracao(self, sistema):
        # No Windows mantemos sempre a barra nativa com cores DWM para preservar Snap Layouts e bordas nativas.
        pass

    def escolher_pasta(self, titulo, inicial=None):
        import webview
        if not self.janela:
            return None
        pasta_ini = str(inicial) if inicial and Path(inicial).is_dir() else str(Path.home())
        try:
            res = self.janela.create_file_dialog(webview.FileDialog.FOLDER, directory=pasta_ini)
        except AttributeError:
            res = self.janela.create_file_dialog(webview.FOLDER_DIALOG, directory=pasta_ini)
        if res and len(res) > 0:
            return str(res[0])
        return None

    def escolher_arquivo(self, titulo, nome_filtro, tipos=(), padroes=()):
        import webview
        if not self.janela:
            return None
        pasta_ini = str(Path.home())
        for nome in ('Downloads', 'Documentos', 'Documents'):
            if (Path.home() / nome).is_dir():
                pasta_ini = str(Path.home() / nome)
                break
        filtros = _filtro_windows(nome_filtro, padroes)
        try:
            res = self.janela.create_file_dialog(
                webview.FileDialog.OPEN, directory=pasta_ini, allow_multiple=False, file_types=filtros,
            )
        except AttributeError:
            res = self.janela.create_file_dialog(
                webview.OPEN_DIALOG, directory=pasta_ini, allow_multiple=False, file_types=filtros,
            )
        if res and len(res) > 0:
            return str(res[0])
        return None

    def escolher_arquivos(self, titulo, nome_filtro, tipos=(), padroes=()):
        import webview
        if not self.janela:
            return []
        pasta_ini = str(Path.home())
        for nome in ('Downloads', 'Imagens', 'Pictures', 'Documentos', 'Documents'):
            if (Path.home() / nome).is_dir():
                pasta_ini = str(Path.home() / nome)
                break
        filtros = _filtro_windows(nome_filtro, padroes)
        try:
            res = self.janela.create_file_dialog(
                webview.FileDialog.OPEN, directory=pasta_ini, allow_multiple=True, file_types=filtros,
            )
        except AttributeError:
            res = self.janela.create_file_dialog(
                webview.OPEN_DIALOG, directory=pasta_ini, allow_multiple=True, file_types=filtros,
            )
        return [str(x) for x in res] if res else []

    def acao_janela(self, acao, dados=None):
        j = self.janela
        if not j:
            return {'maximizada': False, 'tela_cheia': False}
        if acao == 'minimizar':
            j.minimize()
        elif acao == 'maximizar':
            if self._maximizada:
                j.restore()
                self._maximizada = False
            else:
                j.maximize()
                self._maximizada = True
        elif acao == 'tela_cheia':
            j.toggle_fullscreen()
            self._tela_cheia = not self._tela_cheia
        elif acao == 'fechar':
            self._ao_fechar()
        elif acao == 'fechar_confirmado':
            self._cancelar_timer_fechar()
            self.pode_fechar = True
            threading.Thread(target=j.destroy, daemon=True).start()
        elif acao == 'fechar_aguarde':
            self._cancelar_timer_fechar()
        elif acao == 'titulo':
            j.set_title(dados or 'PhysicsTEX')
        elif acao == 'cores':
            c = dados or {}
            self._cores.update({k: v for k, v in c.items() if v not in (None, '')})
            _aplicar_dwm(
                self._hwnd(),
                escuro=bool(self._cores.get('escuro', True)),
                fundo=self._cores.get('fundo'),
                texto=self._cores.get('texto'),
            )
        elif acao == 'zoom':
            self.zoom = max(0.6, min(2.0, float(dados or 1.0)))
            self._aplicar_zoom()
        return {'maximizada': self._maximizada, 'tela_cheia': self._tela_cheia}

    # ------------------------------------------------------------------ ciclo de vida
    def _cancelar_timer_fechar(self):
        if self._fechar_timer:
            self._fechar_timer.cancel()
            self._fechar_timer = None

    def _fechar_forcado(self):
        self._fechar_timer = None
        self.pode_fechar = True
        if self.janela:
            try:
                self.janela.destroy()
            except Exception:
                pass

    def _ao_fechar(self):
        if self.pode_fechar:
            return True
        self.nucleo.emitir('pedido_fechar', {})
        self._cancelar_timer_fechar()
        self._fechar_timer = threading.Timer(2.5, self._fechar_forcado)
        self._fechar_timer.daemon = True
        self._fechar_timer.start()
        return False

    def _ao_carregar(self):
        hwnd = self._hwnd()
        _aplicar_icone(hwnd, Path(__file__).resolve().parent.parent / 'dados' / 'icone.ico')
        _aplicar_dwm(
            hwnd,
            escuro=bool(self._cores.get('escuro', True)),
            fundo=self._cores.get('fundo'),
            texto=self._cores.get('texto'),
        )
        if abs(self.zoom - 1.0) > 1e-3:
            self._aplicar_zoom()
        # Garante que links externos (<a href="https://...">) abram no navegador padrão do Windows
        try:
            self.janela.evaluate_js("""
                (function() {
                  if (window.__ptexWinLinks) return;
                  window.__ptexWinLinks = true;
                  document.addEventListener('click', function(e) {
                    const a = e.target && e.target.closest && e.target.closest('a[href]');
                    if (!a) return;
                    const h = a.getAttribute('href') || '';
                    if (/^(https?:|mailto:)/i.test(h)) {
                      e.preventDefault();
                      fetch('rpc', { method: 'POST', headers: {'Content-Type': 'application/json'},
                        body: JSON.stringify({ m: 'abrir_link', a: { url: h } }) }).catch(() => {});
                    }
                  }, true);
                })();
            """)
        except Exception:
            pass

    def executar(self):
        import webview

        # Define AppUserModelID para ícone e agrupamento corretos na barra de tarefas do Windows
        try:
            ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID('io.github.jamesguimaraessantos.PhysicsTEX')
        except Exception:
            pass

        self._iniciar_ipc()
        cache_wv, trava_fh = _reservar_pasta_webview()

        self.janela = webview.create_window(
            title='PhysicsTEX',
            url=self._url_inicial(),
            width=1440,
            height=900,
            min_size=(960, 620),
            maximized=True,
            background_color='#16181d',
            text_select=True,
        )
        self.janela.events.closing += self._ao_fechar
        self.janela.events.loaded += self._ao_carregar
        self.janela.events.shown += lambda: _aplicar_icone(self._hwnd(), Path(__file__).resolve().parent.parent / 'dados' / 'icone.ico')

        threading.Thread(target=self._vigiar_tema, daemon=True, name='ptex-tema-win').start()

        icone = Path(__file__).resolve().parent.parent / 'dados' / 'icone.ico'
        kw = {'gui': 'edgechromium', 'debug': bool(os.environ.get('PHYSICSTEX_DEV')), 'storage_path': str(cache_wv), 'private_mode': False}
        if icone.is_file():
            kw['icon'] = str(icone)
        try:
            webview.start(**kw)
        except TypeError:
            kw.pop('icon', None)
            webview.start(**kw)
        finally:
            self._encerrado.set()
            if self._ipc_sock:
                try:
                    self._ipc_sock.close()
                except OSError:
                    pass
            _arq_instancia().unlink(missing_ok=True)
            if trava_fh:
                try:
                    trava_fh.close()
                except OSError:
                    pass
            try:
                self.nucleo.corretor.fechar()
            except Exception:
                pass
            try:
                self.servidor.shutdown()
            except Exception:
                pass
        return 0


def principal(argv):
    plataforma.atualizar_path_windows()
    p = argparse.ArgumentParser(prog='physicstex', description='PhysicsTEX %s — editor de LaTeX' % VERSAO)
    p.add_argument('caminho', nargs='?', help='pasta do projeto, arquivo .tex ou arquivo .pdf')
    p.add_argument('--hash', default='', help=argparse.SUPPRESS)
    op = p.parse_args(argv[1:])
    abrir = os.path.abspath(op.caminho) if op.caminho else os.environ.get('PHYSICSTEX_ABRIR')
    if _tentar_encaminhar_instancia(abrir=abrir):
        return 0
    app = JanelaWindows(abrir=abrir, hash_=op.hash)
    return app.executar()
