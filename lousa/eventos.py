"""Fila de eventos do núcleo para a página (entregues por long-polling em /eventos)."""
import threading


class Eventos:
    LIMITE = 400

    def __init__(self):
        self._lista = []          # (seq, nome, dados)
        self._seq = 0
        self._lock = threading.Lock()
        self._esperando = []      # [desde, callback, timer]

    @property
    def seq(self):
        with self._lock:
            return self._seq

    def emitir(self, nome, dados=None):
        with self._lock:
            self._seq += 1
            self._lista.append((self._seq, nome, dados))
            del self._lista[:-self.LIMITE]
            prontos, self._esperando = self._esperando, []
            pacotes = [(cb, timer, self._depois(desde)) for desde, cb, timer in prontos]
        for cb, timer, pacote in pacotes:
            timer.cancel()
            cb(pacote)

    def _depois(self, desde):
        eventos = [{'seq': s, 'nome': n, 'dados': d} for s, n, d in self._lista if s > desde]
        return {'seq': self._seq, 'eventos': eventos}

    def esperar(self, desde, callback, tempo=25.0):
        """Chama callback(pacote) assim que houver eventos depois de `desde` (ou vazio ao fim do tempo)."""
        with self._lock:
            if desde > self._seq:      # o núcleo reiniciou: manda tudo de novo
                desde = 0
            if any(s > desde for s, _n, _d in self._lista):
                pacote = self._depois(desde)
                imediato = True
            else:
                imediato = False
                item = [desde, callback, None]

                def expirou():
                    with self._lock:
                        if item not in self._esperando:
                            return
                        self._esperando.remove(item)
                        pac = {'seq': self._seq, 'eventos': []}
                    callback(pac)

                item[2] = threading.Timer(tempo, expirou)
                item[2].daemon = True
                self._esperando.append(item)
                item[2].start()
        if imediato:
            callback(pacote)
