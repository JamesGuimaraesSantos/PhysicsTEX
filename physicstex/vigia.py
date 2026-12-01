"""Vigia de arquivos do projeto via inotify do Linux (com recuo para checagem periódica).

Substitui o os.walk contínuo a cada 1,5 s: enquanto nada muda no disco, a thread fica
parada no select() usando ~0% de CPU, e reage quase na hora quando um arquivo é criado,
apagado ou alterado por fora (git, script, outro editor).
"""
import ctypes
import ctypes.util
import os
import select
import sys
import threading
import time
from pathlib import Path

_WIN = sys.platform == 'win32'

IN_CLOSE_WRITE = 0x00000008
IN_ATTRIB = 0x00000004
IN_MOVED_FROM = 0x00000040
IN_MOVED_TO = 0x00000080
IN_CREATE = 0x00000100
IN_DELETE = 0x00000200
IN_DELETE_SELF = 0x00000400
IN_MOVE_SELF = 0x00000800
IN_NONBLOCK = 0x00000800
IN_CLOEXEC = 0x00080000

MASCARA = (
    IN_CLOSE_WRITE | IN_ATTRIB | IN_MOVED_FROM | IN_MOVED_TO
    | IN_CREATE | IN_DELETE | IN_DELETE_SELF | IN_MOVE_SELF
)
LIMITE_WATCHES = 512


def _carregar_libc():
    if _WIN:
        return None
    try:
        nome = ctypes.util.find_library('c') or 'libc.so.6'
        libc = ctypes.CDLL(nome, use_errno=True)
        libc.inotify_init1.argtypes = [ctypes.c_int]
        libc.inotify_init1.restype = ctypes.c_int
        libc.inotify_add_watch.argtypes = [ctypes.c_int, ctypes.c_char_p, ctypes.c_uint32]
        libc.inotify_add_watch.restype = ctypes.c_int
        libc.inotify_rm_watch.argtypes = [ctypes.c_int, ctypes.c_int]
        libc.inotify_rm_watch.restype = ctypes.c_int
        return libc
    except Exception:
        return None


class Vigia:
    """Observa a pasta do projeto aberto e chama `ao_mudar()` quando algo muda."""

    def __init__(self, ao_mudar, ignorar=()):
        self._ao_mudar = ao_mudar
        self._ignorar = set(ignorar)
        self._libc = _carregar_libc()
        self._lock = threading.Lock()
        self._pasta = None
        self._rearmar = False
        self._acordar_ev = threading.Event()
        if not _WIN and self._libc is not None:
            self._wake_r, self._wake_w = os.pipe()
            os.set_blocking(self._wake_r, False)
            os.set_blocking(self._wake_w, False)
        else:
            self._wake_r = self._wake_w = -1
        threading.Thread(target=self._loop, daemon=True, name='ptex-vigia').start()

    def definir(self, pasta):
        with self._lock:
            self._pasta = Path(pasta) if pasta else None
            self._rearmar = True
        self._acordar()

    def _acordar(self):
        self._acordar_ev.set()
        if self._wake_w >= 0:
            try:
                os.write(self._wake_w, b'1')
            except OSError:
                pass

    def _drenar(self, fd):
        while True:
            try:
                if not os.read(fd, 4096):
                    break
            except BlockingIOError:
                break
            except OSError:
                break

    def _instalar(self, fd, pasta):
        """Adiciona watches inotify em `pasta` e subpastas visíveis. Devolve {wd: dir} ou None se exceder."""
        if fd < 0 or not pasta or not pasta.is_dir():
            return {}
        wds = {}
        try:
            for base, pastas, _ in os.walk(pasta):
                pastas[:] = [p for p in pastas if p != '.git' and not p.startswith('.') and p not in self._ignorar]
                wd = self._libc.inotify_add_watch(fd, os.fsencode(base), MASCARA)
                if wd < 0:
                    return None
                wds[wd] = base
                if len(wds) >= LIMITE_WATCHES:
                    return None
        except OSError:
            return None
        return wds

    def _limpar(self, fd, wds):
        if fd < 0 or not wds:
            return
        for wd in list(wds):
            try:
                self._libc.inotify_rm_watch(fd, wd)
            except OSError:
                pass
        wds.clear()

    def _loop(self):
        fd = self._libc.inotify_init1(IN_NONBLOCK | IN_CLOEXEC) if self._libc else -1
        wds = {}
        usando_polling = fd < 0
        while True:
            try:
                with self._lock:
                    pasta = self._pasta
                    rearmar = self._rearmar
                    self._rearmar = False
                if rearmar:
                    self._limpar(fd, wds)
                    if fd >= 0 and pasta:
                        novos = self._instalar(fd, pasta)
                        if novos is None:
                            self._limpar(fd, wds)
                            usando_polling = True
                        else:
                            wds = novos
                            usando_polling = False
                    else:
                        usando_polling = fd < 0
                espera = 2.0 if (usando_polling and pasta) else (30.0 if pasta else None)
                if self._wake_r < 0:
                    if self._acordar_ev.wait(espera):
                        self._acordar_ev.clear()
                        continue
                    if pasta:
                        self._ao_mudar()
                    continue
                fds = [self._wake_r] + ([fd] if fd >= 0 and not usando_polling and pasta else [])
                prontos, _, _ = select.select(fds, [], [], espera)
                if self._wake_r in prontos:
                    self._drenar(self._wake_r)
                    self._acordar_ev.clear()
                    continue
                evento_disco = fd >= 0 and fd in prontos
                if evento_disco:
                    # agrupa rajadas de eventos (ex.: compilação ou git checkout) antes de reagir
                    time.sleep(0.15)
                    self._drenar(fd)
                    # re-escaneia subpastas caso uma pasta nova tenha sido criada
                    with self._lock:
                        mesma = self._pasta == pasta
                    if mesma and pasta:
                        novos = self._instalar(fd, pasta)
                        if novos is None:
                            self._limpar(fd, wds)
                            usando_polling = True
                        else:
                            wds = novos
                if pasta and (evento_disco or usando_polling):
                    self._ao_mudar()
            except Exception as erro:   # a vigia nunca pode morrer
                print('vigia:', erro)
                time.sleep(1.5)
