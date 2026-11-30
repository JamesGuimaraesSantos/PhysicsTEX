#!/usr/bin/env python3
"""Mouse de verdade na janela real do PhysicsTEX, sem aparecer na tela do usuário.

Roda dentro do mesmo `dbus-run-session` de um `mutter --headless` (veja CONTEXTO → Testes) e usa a interface de
área de trabalho remota do mutter (org.gnome.Mutter.RemoteDesktop) para mover o ponteiro e clicar: o WebKitGTK
recebe eventos nativos do GTK, como os de uma pessoa (os eventos sintéticos de JavaScript não passam pelo GTK).

Uso: python3 tests/mouse_mutter.py roteiro.json
     roteiro: [["esperar", ms], ["ir", x, y], ["clique"], ["duplo"], ["direito"], ["arrastar", x, y], ["rolar", dy],
               ["tecla", keysym, vezes, intervalo_ms]]
     x, y em pixels da tela (o monitor virtual), a partir do canto de cima à esquerda.
"""
import json
import sys
import time

from gi.repository import Gio, GLib

BTN_ESQ, BTN_DIR = 0x110, 0x111
NOME = 'org.gnome.Mutter.RemoteDesktop'


def sessao():
    bus = Gio.bus_get_sync(Gio.BusType.SESSION)
    for _ in range(50):                      # o mutter pode ainda estar subindo
        try:
            rd = Gio.DBusProxy.new_sync(bus, 0, None, NOME, '/org/gnome/Mutter/RemoteDesktop', NOME, None)
            caminho = rd.call_sync('CreateSession', None, 0, -1, None).unpack()[0]
            break
        except GLib.Error:
            time.sleep(0.2)
    else:
        raise SystemExit('sem org.gnome.Mutter.RemoteDesktop')
    s = Gio.DBusProxy.new_sync(bus, 0, None, NOME, caminho, NOME + '.Session', None)
    s.call_sync('Start', None, 0, -1, None)
    return s


class Mouse:
    def __init__(self):
        self.s = sessao()
        self.x = self.y = 0
        self._rel(-20000, -20000)            # o ponteiro para no canto de cima à esquerda: daí em diante, posição conhecida

    def _rel(self, dx, dy):
        self.s.call_sync('NotifyPointerMotionRelative', GLib.Variant('(dd)', (float(dx), float(dy))), 0, -1, None)

    def ir(self, x, y, passos=8):
        for k in range(1, passos + 1):        # em passos, como uma mão (o GTK vê o movimento)
            nx, ny = self.x + (x - self.x) * k / passos, self.y + (y - self.y) * k / passos
            self._rel(nx - self.x, ny - self.y)
            self.x, self.y = nx, ny
            time.sleep(0.008)

    def botao(self, b, apertado):
        self.s.call_sync('NotifyPointerButton', GLib.Variant('(ib)', (b, apertado)), 0, -1, None)

    def clique(self, b=BTN_ESQ):
        self.botao(b, True)
        time.sleep(0.06)
        self.botao(b, False)


def rodar(roteiro):
    m = Mouse()
    for passo in roteiro:
        acao, *args = passo
        if acao == 'esperar':
            time.sleep(args[0] / 1000)
        elif acao == 'ir':
            m.ir(*args)
        elif acao == 'clique':
            m.clique()
        elif acao == 'direito':
            m.clique(BTN_DIR)
        elif acao == 'duplo':
            m.clique()
            time.sleep(0.09)
            m.clique()
        elif acao == 'arrastar':
            m.botao(BTN_ESQ, True)
            m.ir(*args, passos=20)
            m.botao(BTN_ESQ, False)
        elif acao == 'tecla':                  # ["tecla", keysym, vezes, intervalo_ms]: tecla de verdade (ex.: 0xff54 = seta para baixo)
            for _ in range(int(args[1]) if len(args) > 1 else 1):
                for estado in (True, False):
                    m.s.call_sync('NotifyKeyboardKeysym', GLib.Variant('(ub)', (int(args[0]), estado)), 0, -1, None)
                time.sleep((int(args[2]) if len(args) > 2 else 60) / 1000)
        elif acao == 'rolar':
            m.s.call_sync('NotifyPointerAxisDiscrete', GLib.Variant('(ui)', (0, int(args[0]))), 0, -1, None)
        print('mouse:', passo, flush=True)


if __name__ == '__main__':
    rodar(json.load(open(sys.argv[1])))
