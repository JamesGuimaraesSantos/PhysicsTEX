"""Processo auxiliar do corretor ortográfico: fala com a libenchant (a mesma do WebKitGTK).

Roda separado do PhysicsTEX (python3 -I corretor_aux.py) porque a libenchant é código C: se ela travar ou
quebrar com alguma palavra estranha, só este processo cai, e o editor (com o texto não salvo) continua de pé.
Os avisos que a libenchant imprime sobre plugins ausentes também ficam aqui (stderr descartado).

Protocolo: uma linha JSON por pedido, uma linha JSON por resposta.
  {"op": "existe", "d": "pt_BR"}               -> {"r": true}
  {"op": "c", "d": "pt_BR", "p": ["a", "b"]}   -> {"r": [0, 1]}        (1 = errada)
  {"op": "s", "d": "pt_BR", "p": "fisica"}     -> {"r": ["física", …]}
"""
import ctypes
import ctypes.util
import json
import sys


def carregar():
    for nome in ('libenchant-2.so.2', ctypes.util.find_library('enchant-2'), 'libenchant-2.so'):
        if not nome:
            continue
        try:
            return ctypes.CDLL(nome)
        except OSError:
            continue
    return None


def main():
    lib = carregar()
    saida = sys.stdout
    if lib is None:
        for _linha in sys.stdin:
            saida.write('{"erro": "sem libenchant"}\n')
            saida.flush()
        return
    vp, cp = ctypes.c_void_p, ctypes.c_char_p
    lib.enchant_broker_init.restype = vp
    lib.enchant_broker_dict_exists.argtypes = [vp, cp]
    lib.enchant_broker_request_dict.restype = vp
    lib.enchant_broker_request_dict.argtypes = [vp, cp]
    lib.enchant_dict_check.argtypes = [vp, cp, ctypes.c_ssize_t]
    lib.enchant_dict_suggest.restype = ctypes.POINTER(cp)
    lib.enchant_dict_suggest.argtypes = [vp, cp, ctypes.c_ssize_t, ctypes.POINTER(ctypes.c_size_t)]
    lib.enchant_dict_free_string_list.argtypes = [vp, ctypes.POINTER(cp)]
    broker = lib.enchant_broker_init()
    dicts = {}

    def dicionario(nome):
        if nome not in dicts:
            b = nome.encode()
            dicts[nome] = lib.enchant_broker_request_dict(broker, b) if lib.enchant_broker_dict_exists(broker, b) else None
        return dicts[nome]

    for linha in sys.stdin:
        try:
            pedido = json.loads(linha)
            op, nome = pedido.get('op'), str(pedido.get('d', ''))
            if op == 'existe':
                r = dicionario(nome) is not None
            elif op == 'c':
                d = dicionario(nome)
                # comprimento -1 (texto terminado em zero): com o comprimento em bytes a libenchant 2.8 falha em
                # algumas palavras acentuadas
                r = [0 if d is None else (1 if lib.enchant_dict_check(d, str(p).encode(), -1) > 0 else 0)
                     for p in pedido.get('p', [])]
            elif op == 's':
                d = dicionario(nome)
                r = []
                if d is not None:
                    n = ctypes.c_size_t()
                    lista = lib.enchant_dict_suggest(d, str(pedido.get('p', '')).encode(), -1, ctypes.byref(n))
                    if lista:
                        r = [lista[i].decode('utf-8', 'replace') for i in range(n.value)]
                        lib.enchant_dict_free_string_list(d, lista)
            else:
                r = None
            saida.write(json.dumps({'r': r}, ensure_ascii=False) + '\n')
        except Exception as erro:          # pedido malformado: responde e segue
            saida.write(json.dumps({'erro': str(erro)}) + '\n')
        saida.flush()


if __name__ == '__main__':
    main()
