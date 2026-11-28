"""Rotas da página: arquivos estáticos, /rpc, /eventos, /pdf e /arquivo.

O mesmo roteador atende o esquema physicstex:// dentro do WebKitGTK (janela.py) e um
servidor HTTP local usado nos testes (servidor_http.py). A página não sabe a diferença.
"""
import json
import traceback
import urllib.parse
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

TIPOS = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
    '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json',
    '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
    '.webp': 'image/webp', '.bmp': 'image/bmp', '.pdf': 'application/pdf', '.txt': 'text/plain; charset=utf-8',
    '.ico': 'image/x-icon', '.wasm': 'application/wasm',
}
JSON = 'application/json; charset=utf-8'
LIMITE_BINARIO = 250 * 1024 * 1024   # 250 MB: evita pico de RAM com arquivos gigantes acidentais


def tipo_de(caminho):
    return TIPOS.get(Path(caminho).suffix.lower(), 'application/octet-stream')


class Roteador:
    def __init__(self, nucleo, pasta_web):
        self.nucleo = nucleo
        self.web = Path(pasta_web).resolve()
        self.pool = ThreadPoolExecutor(max_workers=8, thread_name_prefix='ptex-rpc')

    def tratar(self, metodo, uri, corpo, responder):
        """Atende uma requisição. responder(status, tipo, bytes) pode vir de outra thread."""
        partes = urllib.parse.urlsplit(uri)
        caminho = urllib.parse.unquote(partes.path) or '/'
        consulta = {k: v[-1] for k, v in urllib.parse.parse_qs(partes.query).items()}
        try:
            if caminho == '/rpc':
                self.pool.submit(self._rpc, corpo, responder)
            elif caminho == '/eventos':
                desde = int(consulta.get('desde', '0') or 0)
                self.nucleo.eventos.esperar(desde, lambda pac: responder(200, JSON, json.dumps(pac, ensure_ascii=False).encode()))
            elif caminho == '/pdf':
                self.pool.submit(self._binario, lambda: self.nucleo.caminho_pdf(consulta.get('r', '')), responder)
            elif caminho == '/revisao':
                self.pool.submit(self._binario, lambda: self.nucleo.caminho_revisao(), responder)
            elif caminho == '/arquivo':
                self.pool.submit(self._binario, lambda: self.nucleo.caminho_arquivo(consulta.get('c', '')), responder)
            elif caminho == '/previa':
                self.pool.submit(self._binario, lambda: self.nucleo.imagem_previa(consulta.get('k', ''), consulta.get('p', '1')), responder)
            elif caminho == '/miniatura':
                if consulta.get('l'):
                    self.pool.submit(self._binario, lambda: self.nucleo.miniatura_leitura(consulta.get('l', '')), responder)
                else:
                    self.pool.submit(self._binario, lambda: self.nucleo.miniatura(consulta.get('p', '')), responder)
            else:
                self._estatico(caminho, responder)
        except Exception as erro:  # nunca deixar a página sem resposta
            responder(500, 'text/plain; charset=utf-8', str(erro).encode())

    def _rpc(self, corpo, responder):
        try:
            pedido = json.loads(corpo.decode('utf-8') if corpo else '{}')
            nome = pedido.get('m', '')
            funcao = getattr(self.nucleo, 'rpc_' + nome, None)
            if not callable(funcao):
                raise LookupError('método desconhecido: %s' % nome)
            resultado = {'ok': True, 'r': funcao(**(pedido.get('a') or {}))}
        except Exception as erro:
            if not isinstance(erro, (OSError, ValueError, LookupError, PermissionError)):
                traceback.print_exc()
            resultado = {'ok': False, 'erro': str(erro) or erro.__class__.__name__}
        responder(200, JSON, json.dumps(resultado, ensure_ascii=False).encode())

    @staticmethod
    def _binario(obter, responder):
        try:
            caminho = obter()
        except Exception as erro:
            responder(404, 'text/plain; charset=utf-8', str(erro).encode())
            return
        if not caminho or not Path(caminho).is_file():
            responder(404, 'text/plain; charset=utf-8', b'nao encontrado')
            return
        arq = Path(caminho)
        if arq.stat().st_size > LIMITE_BINARIO:
            responder(413, 'text/plain; charset=utf-8', 'Arquivo grande demais para abrir no app (limite: 250 MB).'.encode())
            return
        responder(200, tipo_de(arq), arq.read_bytes())

    def _estatico(self, caminho, responder):
        if caminho in ('/', ''):
            caminho = '/index.html'
        alvo = (self.web / caminho.lstrip('/')).resolve()
        if self.web not in alvo.parents or not alvo.is_file():
            responder(404, 'text/plain; charset=utf-8', b'nao encontrado')
            return
        responder(200, tipo_de(alvo), alvo.read_bytes())
