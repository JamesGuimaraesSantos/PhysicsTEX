#!/usr/bin/env python3
"""PhysicsTEX — editor de LaTeX com o PDF ao lado.

Uso:
    physicstex.py [pasta-ou-arquivo.tex]     abre a janela
    physicstex.py --navegador [porta]        serve a interface num navegador (depuração)
"""
import os
import subprocess
import sys
from pathlib import Path

AQUI = Path(__file__).resolve().parent
sys.path.insert(0, str(AQUI))


def faltam_bibliotecas_linux():
    try:
        import gi
        gi.require_version('Gtk', '4.0')
        gi.require_version('WebKit', '6.0')
        from gi.repository import Gtk, WebKit  # noqa: F401
        return False
    except (ImportError, ValueError):
        return True


def faltam_bibliotecas_windows():
    try:
        import webview  # noqa: F401
        return False
    except ImportError:
        return True


def navegador(porta):
    from physicstex.nucleo import Nucleo
    from physicstex.roteador import Roteador
    from physicstex.servidor_http import servir
    nucleo = Nucleo(abrir=os.environ.get('PHYSICSTEX_ABRIR'))
    srv = servir(Roteador(nucleo, AQUI / 'web'), porta)
    print('PhysicsTEX em http://127.0.0.1:%d/index.html?t=%s' % (srv.server_address[1], srv.token), flush=True)
    try:
        import threading
        threading.Event().wait()
    except KeyboardInterrupt:
        pass


def main():
    if len(sys.argv) > 1 and sys.argv[1] == '--navegador':
        navegador(int(sys.argv[2]) if len(sys.argv) > 2 else 0)
        return 0

    if sys.platform == 'win32':
        if faltam_bibliotecas_windows():
            print(
                'O PhysicsTEX no Windows precisa do pacote pywebview.\n'
                'Instale com: python -m pip install pywebview  (ou rode .\\instalar.ps1)',
                file=sys.stderr,
            )
            return 1
        from physicstex.janela_win import principal
        return _depois(principal(sys.argv))

    if faltam_bibliotecas_linux():
        # Sem GTK 4/WebKitGTK 6 não há janela: o script pergunta (zenity ou terminal) e instala.
        script = AQUI / 'ferramentas' / 'dependencias-sistema.sh'
        r = subprocess.run(['bash', str(script), '--perguntar'])
        if r.returncode != 0 or faltam_bibliotecas_linux():
            print('O PhysicsTEX precisa de GTK 4, WebKitGTK 6 e PyGObject. Rode ./instalar.sh num terminal.', file=sys.stderr)
            return 1
        os.execv(sys.executable, [sys.executable] + sys.argv)
    from physicstex.janela import principal
    return _depois(principal(sys.argv))


def _depois(codigo):
    """A janela fechou. Se foi para aplicar uma atualização, abre o PhysicsTEX de novo."""
    from physicstex import atualizacao
    atualizacao.relancar_se_pedido()
    return codigo


if __name__ == '__main__':
    sys.exit(main())
