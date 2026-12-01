"""Processo auxiliar do corretor ortográfico: libenchant (Linux) ou API nativa do Windows.

Roda separado do PhysicsTEX (python3 -I corretor_aux.py) porque fala com bibliotecas C/COM: se
travar ou quebrar com alguma palavra estranha, só este processo cai, e o editor continua de pé.

Protocolo: uma linha JSON por pedido, uma linha JSON por resposta.
  {"op": "existe", "d": "pt_BR"}               -> {"r": true}
  {"op": "c", "d": "pt_BR", "p": ["a", "b"]}   -> {"r": [0, 1]}        (1 = errada)
  {"op": "s", "d": "pt_BR", "p": "fisica"}     -> {"r": ["física", …]}
"""
import ctypes
import ctypes.util
import json
import sys


# ------------------------------------------------------------------ Windows (ISpellCheckerFactory COM)
def _main_windows():
    try:
        sys.stdin.reconfigure(encoding='utf-8')
        sys.stdout.reconfigure(encoding='utf-8')
    except Exception:
        pass

    ole32 = ctypes.windll.ole32
    ole32.CoInitializeEx.argtypes = [ctypes.c_void_p, ctypes.c_uint32]
    ole32.CoInitializeEx.restype = ctypes.c_long
    ole32.CoCreateInstance.argtypes = [
        ctypes.c_void_p, ctypes.c_void_p, ctypes.c_uint32, ctypes.c_void_p, ctypes.POINTER(ctypes.c_void_p),
    ]
    ole32.CoCreateInstance.restype = ctypes.c_long
    ole32.CoTaskMemFree.argtypes = [ctypes.c_void_p]
    ole32.CoTaskMemFree.restype = None

    class GUID(ctypes.Structure):
        _fields_ = [
            ('Data1', ctypes.c_uint32),
            ('Data2', ctypes.c_uint16),
            ('Data3', ctypes.c_uint16),
            ('Data4', ctypes.c_ubyte * 8),
        ]

    def _guid(s):
        import uuid
        u = uuid.UUID(s)
        d = u.bytes_le
        return GUID.from_buffer_copy(d)

    def _vt(ptr, idx, proto):
        vtable = ctypes.cast(ptr, ctypes.POINTER(ctypes.POINTER(ctypes.c_void_p))).contents
        return proto(vtable[idx])

    RELEASE = ctypes.WINFUNCTYPE(ctypes.c_uint32, ctypes.c_void_p)
    IS_SUPPORTED = ctypes.WINFUNCTYPE(ctypes.c_long, ctypes.c_void_p, ctypes.c_wchar_p, ctypes.POINTER(ctypes.c_int))
    CREATE_CHECKER = ctypes.WINFUNCTYPE(ctypes.c_long, ctypes.c_void_p, ctypes.c_wchar_p, ctypes.POINTER(ctypes.c_void_p))
    CHECK = ctypes.WINFUNCTYPE(ctypes.c_long, ctypes.c_void_p, ctypes.c_wchar_p, ctypes.POINTER(ctypes.c_void_p))
    SUGGEST = ctypes.WINFUNCTYPE(ctypes.c_long, ctypes.c_void_p, ctypes.c_wchar_p, ctypes.POINTER(ctypes.c_void_p))
    ENUM_ERR_NEXT = ctypes.WINFUNCTYPE(ctypes.c_long, ctypes.c_void_p, ctypes.POINTER(ctypes.c_void_p))
    ENUM_STR_NEXT = ctypes.WINFUNCTYPE(
        ctypes.c_long, ctypes.c_void_p, ctypes.c_uint32, ctypes.POINTER(ctypes.c_void_p), ctypes.POINTER(ctypes.c_uint32),
    )

    def _release(ptr):
        if ptr:
            _vt(ptr, 2, RELEASE)(ptr)

    ole32.CoInitializeEx(None, 2)  # COINIT_APARTMENTTHREADED
    clsid = _guid('7AB36653-1796-484B-BDFA-E74F1DB7C1DC')
    iid = _guid('8E018A9D-2415-4677-BF08-794EA61F94BB')
    factory = ctypes.c_void_p()
    hr = ole32.CoCreateInstance(ctypes.byref(clsid), None, 1, ctypes.byref(iid), ctypes.byref(factory))
    saida = sys.stdout
    if hr != 0 or not factory.value:
        for _linha in sys.stdin:
            saida.write('{"erro": "sem spellchecker windows"}\n')
            saida.flush()
        return

    is_supported = _vt(factory.value, 4, IS_SUPPORTED)
    create_checker = _vt(factory.value, 5, CREATE_CHECKER)
    checkers = {}

    def _tag(nome):
        return nome.replace('_', '-')

    def _checker(nome):
        if nome not in checkers:
            tag = _tag(nome)
            sup = ctypes.c_int(0)
            if is_supported(factory.value, tag, ctypes.byref(sup)) == 0 and sup.value:
                chk = ctypes.c_void_p()
                if create_checker(factory.value, tag, ctypes.byref(chk)) == 0 and chk.value:
                    checkers[nome] = (chk.value, _vt(chk.value, 4, CHECK), _vt(chk.value, 5, SUGGEST))
                else:
                    checkers[nome] = None
            else:
                checkers[nome] = None
        return checkers[nome]

    def _errada(item, palavra):
        chk, fn_check, _ = item
        enum_ptr = ctypes.c_void_p()
        if fn_check(chk, palavra, ctypes.byref(enum_ptr)) != 0 or not enum_ptr.value:
            return 0
        try:
            err_ptr = ctypes.c_void_p()
            hr_n = _vt(enum_ptr.value, 3, ENUM_ERR_NEXT)(enum_ptr.value, ctypes.byref(err_ptr))
            if hr_n == 0 and err_ptr.value:
                _release(err_ptr.value)
                return 1
            return 0
        finally:
            _release(enum_ptr.value)

    def _sugerir(item, palavra):
        chk, _, fn_suggest = item
        enum_ptr = ctypes.c_void_p()
        if fn_suggest(chk, palavra, ctypes.byref(enum_ptr)) != 0 or not enum_ptr.value:
            return []
        res = []
        try:
            fn_next = _vt(enum_ptr.value, 3, ENUM_STR_NEXT)
            for _ in range(15):
                str_ptr = ctypes.c_void_p()
                fetched = ctypes.c_uint32(0)
                if fn_next(enum_ptr.value, 1, ctypes.byref(str_ptr), ctypes.byref(fetched)) != 0 or fetched.value == 0:
                    break
                if str_ptr.value:
                    try:
                        res.append(ctypes.wstring_at(str_ptr.value))
                    finally:
                        ole32.CoTaskMemFree(str_ptr.value)
        finally:
            _release(enum_ptr.value)
        return res

    for linha in sys.stdin:
        try:
            pedido = json.loads(linha)
            op, nome = pedido.get('op'), str(pedido.get('d', ''))
            if op == 'existe':
                r = _checker(nome) is not None
            elif op == 'c':
                item = _checker(nome)
                r = [0 if item is None else _errada(item, str(p)) for p in pedido.get('p', [])]
            elif op == 's':
                item = _checker(nome)
                r = _sugerir(item, str(pedido.get('p', ''))) if item is not None else []
            else:
                r = None
            saida.write(json.dumps({'r': r}, ensure_ascii=False) + '\n')
        except Exception as erro:
            saida.write(json.dumps({'erro': str(erro)}) + '\n')
        saida.flush()


# ------------------------------------------------------------------ Linux (libenchant-2)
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
    if sys.platform == 'win32':
        _main_windows()
        return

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
