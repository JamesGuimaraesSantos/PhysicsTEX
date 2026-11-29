"""Cartões de estudo (3.14): cada dúvida respondida no modo leitura vira um cartão de revisão espaçada.

Frente: o trecho marcado (marca-texto, "explique este trecho") ou a pergunta da nota, com o recorte em imagem.
Verso: a resposta do agente. Os cartões saem das próprias leituras (nada é copiado: apagar a marca apaga o cartão);
aqui fica só o agendamento, em <config>/estudo/estado.json, e uma cópia de cada recorte em <config>/estudo/recortes/
(os de marcas/ são refeitos a cada envio ao agente).

Agendamento no estilo do SM-2, com três respostas:
  0 "Não lembrei"  volta daqui a 10 min (nesta sessão ainda) e o intervalo recomeça; a facilidade cai
  1 "Difícil"      intervalo × 1,2 (no mínimo 1 dia); a facilidade cai um pouco
  2 "Lembrei"      1 dia, depois 3, depois intervalo × facilidade (começa em 2,5)
"""
import base64
import json
import os
import shutil
import time

from . import leitura, locais, revisao

DIA = 86400
MIN_FACILIDADE, MAX_FACILIDADE = 1.3, 3.0


def _pasta():
    p = locais.pasta_config() / 'estudo'
    (p / 'recortes').mkdir(parents=True, exist_ok=True)
    return p


def _estado():
    try:
        d = json.loads((_pasta() / 'estado.json').read_text(encoding='utf-8'))
        return {'cartoes': d.get('cartoes') or {}, 'escondidos': d.get('escondidos') or []}
    except (OSError, ValueError):
        return {'cartoes': {}, 'escondidos': []}


def _gravar(est):
    arq = _pasta() / 'estado.json'
    tmp = arq.with_suffix('.tmp')
    tmp.write_text(json.dumps(est, ensure_ascii=False), encoding='utf-8')
    os.replace(tmp, arq)


def _recorte(chave, it):
    """O recorte da marca em data: URL (guarda uma cópia na primeira vez que o vê)."""
    nome = '%s-%s.png' % (chave, ''.join(c for c in str(it.get('id')) if c.isalnum() or c in '-_')[:40])
    copia = _pasta() / 'recortes' / nome
    if not copia.is_file() and it.get('rotulo'):
        orig = leitura.pasta(chave) / 'marcas' / ('%s.png' % it['rotulo'])
        if orig.is_file():
            shutil.copyfile(orig, copia)
    if copia.is_file():
        return 'data:image/png;base64,' + base64.b64encode(copia.read_bytes()).decode()
    return None


def todos(com_imagem=False):
    """Todos os cartões (das marcas respondidas de todas as leituras), com o agendamento de cada um."""
    est = _estado()
    escondidos = set(est['escondidos'])
    saida = []
    for p in sorted(leitura.pasta_base().iterdir()) if leitura.pasta_base().is_dir() else []:
        chave = p.name
        try:
            meta = json.loads((p / 'leitura.json').read_text(encoding='utf-8'))
            itens = revisao.info(p).get('itens') or []
        except (OSError, ValueError):
            continue
        for it in itens:
            if not str(it.get('resposta') or '').strip():
                continue
            cid = '%s:%s' % (chave, it.get('id'))
            if cid in escondidos:
                continue
            ag = est['cartoes'].get(cid) or {}
            texto = str(it.get('texto') or '').strip()
            if it['tipo'] == 'marca':
                frente = {'tipo': 'trecho', 'texto': texto, 'pergunta': str(it.get('instrucao') or '').strip()}
            elif it['tipo'] == 'nota':
                frente = {'tipo': 'pergunta', 'texto': texto}
            else:
                frente = {'tipo': 'marca', 'texto': texto}
            c = {'id': cid, 'leitura': chave, 'livro': meta.get('nome') or 'PDF', 'pagina': it.get('pagina', 0),
                 'rotulo': it.get('rotulo') or '', 'agente': it.get('agente') or '', 'frente': frente,
                 'resposta': it['resposta'], 'novo': not ag, 'proxima': ag.get('proxima', 0),
                 'intervalo': ag.get('intervalo', 0), 'vezes': ag.get('vezes', 0)}
            if com_imagem:
                c['imagem'] = _recorte(chave, it)
            saida.append(c)
    return saida


def resumo(agora=None):
    agora = agora or time.time()
    cs = todos()
    para_hoje = [c for c in cs if c['novo'] or c['proxima'] <= agora + 3600]
    futuros = sorted(c['proxima'] for c in cs if not c['novo'] and c['proxima'] > agora + 3600)
    return {'total': len(cs), 'hoje': len(para_hoje), 'novos': sum(1 for c in cs if c['novo']),
            'proxima': futuros[0] if futuros else None}


def para_revisar(leitura_chave=None, agora=None, limite_novos=20):
    """Os cartões de agora: os vencidos (mais atrasados primeiro) e depois os novos (até `limite_novos`)."""
    agora = agora or time.time()
    cs = [c for c in todos(com_imagem=True) if not leitura_chave or c['leitura'] == leitura_chave]
    vencidos = sorted((c for c in cs if not c['novo'] and c['proxima'] <= agora + 3600), key=lambda c: c['proxima'])
    novos = [c for c in cs if c['novo']][:limite_novos]
    lista = vencidos + novos
    est = _estado()
    for c in lista:                                      # quando cada resposta faria o cartão voltar (para os botões)
        ag = est['cartoes'].get(c['id']) or {}
        c['previsoes'] = [previsao(ag, n)[0] for n in (0, 1, 2)]
    return lista


def previsao(ag, nota):
    """(intervalo em segundos, facilidade) depois de responder `nota` (0, 1 ou 2)."""
    intervalo, fac, vezes = ag.get('intervalo', 0), ag.get('facilidade', 2.5), ag.get('vezes', 0)
    if nota == 0:
        return 600, max(MIN_FACILIDADE, fac - 0.2)
    if nota == 1:
        return max(DIA, intervalo * 1.2), max(MIN_FACILIDADE, fac - 0.15)
    if vezes == 0 or intervalo < DIA:
        return DIA, fac
    if intervalo < 3 * DIA:
        return 3 * DIA, min(MAX_FACILIDADE, fac + 0.05)
    return intervalo * fac, min(MAX_FACILIDADE, fac + 0.05)


def responder(cid, nota, agora=None):
    agora = agora or time.time()
    nota = max(0, min(2, int(nota)))
    est = _estado()
    ag = est['cartoes'].get(cid) or {}
    intervalo, fac = previsao(ag, nota)
    est['cartoes'][cid] = {'intervalo': intervalo, 'facilidade': round(fac, 3), 'proxima': agora + intervalo,
                           'vezes': ag.get('vezes', 0) + 1, 'lapsos': ag.get('lapsos', 0) + (nota == 0), 'ultima': agora}
    _gravar(est)
    return est['cartoes'][cid]


def esconder(cid):
    est = _estado()
    if cid not in est['escondidos']:
        est['escondidos'].append(cid)
    est['cartoes'].pop(cid, None)
    _gravar(est)
    return True


def mostrar_escondidos():
    est = _estado()
    n = len(est['escondidos'])
    est['escondidos'] = []
    _gravar(est)
    return n
