"""Servidor HTTP local (só 127.0.0.1) com as mesmas rotas do esquema physicstex://.

Usado nos testes automáticos e no modo `physicstex.py --navegador` (para depurar a
interface num navegador comum). O app normal não abre porta nenhuma.
"""
import secrets
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


class _Tratador(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def log_message(self, *args):
        pass

    def handle(self):
        try:
            super().handle()
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass

    def _atender(self, metodo):
        token = self.server.token
        if token and f'ptex_token={token}' not in (self.headers.get('Cookie') or '') and f't={token}' not in self.path:
            self.send_error(403)
            return
        tamanho = int(self.headers.get('Content-Length') or 0)
        if tamanho > 100 * 1024 * 1024:
            self.send_error(413)
            return
        corpo = self.rfile.read(tamanho) if tamanho else b''
        pronto = threading.Event()
        resposta = {}

        def responder(status, tipo, dados):
            resposta.update(status=status, tipo=tipo, dados=dados)
            pronto.set()

        self.server.roteador.tratar(metodo, self.path, corpo, responder)
        if not pronto.wait(120):
            responder(504, 'text/plain', b'tempo esgotado')
        self.send_response(resposta['status'])
        self.send_header('Content-Type', resposta['tipo'])
        self.send_header('Content-Length', str(len(resposta['dados'])))
        self.send_header('Cache-Control', 'no-store')
        if token:
            self.send_header('Set-Cookie', f'ptex_token={token}; SameSite=Strict; Path=/')
        self.end_headers()
        try:
            self.wfile.write(resposta['dados'])
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, OSError):
            pass

    def do_GET(self):
        self._atender('GET')

    def do_POST(self):
        self._atender('POST')


def servir(roteador, porta=0, token=True):
    servidor = ThreadingHTTPServer(('127.0.0.1', porta), _Tratador)
    servidor.daemon_threads = True
    servidor.roteador = roteador
    servidor.token = secrets.token_urlsafe(16) if token else None
    threading.Thread(target=servidor.serve_forever, daemon=True).start()
    return servidor
