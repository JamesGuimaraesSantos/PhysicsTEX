"""Histórico automático (3.13): a cada compilação que dá certo, uma cópia leve dos arquivos de texto do projeto.

Serve a quem não usa git num projeto: dá para ver como um arquivo estava ontem, comparar com o atual e restaurar.
Fica FORA do projeto (<config>/historico/<chave do projeto>/), então não vai para a nuvem nem para o git:
  objetos/<sha1>.gz      o conteúdo de cada versão de arquivo, guardado uma vez só (comprimido)
  versoes/<id>.json      {id, quando, raiz, arquivos: {caminho relativo: sha1}}
Uma versão igual à anterior não é gravada. Limpeza: tudo dos últimos 2 dias; antes disso, uma por dia, por até
120 dias; os objetos que nenhuma versão usa mais são apagados.
"""
import difflib
import gzip
import hashlib
import json
import os
import time
from pathlib import Path

from . import locais

EXTENSOES = ('.tex', '.bib', '.sty', '.cls', '.bst', '.bbx', '.cbx', '.txt', '.md', '.tikz', '.pgf', '.csv', '.dat')
LIMITE_ARQUIVO = 2 * 1024 * 1024
LIMITE_ARQUIVOS = 400
DIAS_TUDO = 2
DIAS_MAX = 120


def pasta(projeto):
    return locais.pasta_config() / 'historico' / locais.chave(Path(projeto).resolve())


def _arquivos(projeto):
    projeto = Path(projeto)
    achados = {}
    for raiz, pastas, nomes in os.walk(projeto):
        pastas[:] = sorted(d for d in pastas if not d.startswith('.') and d not in ('build', 'node_modules', '__pycache__'))
        for n in sorted(nomes):
            if not n.lower().endswith(EXTENSOES) or n.startswith('.'):
                continue
            p = Path(raiz) / n
            try:
                if p.is_symlink() or p.stat().st_size > LIMITE_ARQUIVO:
                    continue
                achados[p.relative_to(projeto).as_posix()] = p.read_bytes()
            except OSError:
                continue
            if len(achados) >= LIMITE_ARQUIVOS:
                return achados
    return achados


def _versoes(base):
    lista = []
    for arq in (base / 'versoes').glob('*.json') if (base / 'versoes').is_dir() else []:
        try:
            lista.append(json.loads(arq.read_text(encoding='utf-8')))
        except (OSError, ValueError):
            continue
    return sorted(lista, key=lambda v: v['quando'])


def tirar(projeto, raiz=None, agora=None):
    """Grava uma versão do projeto, se algo mudou desde a última. Devolve o id ou None."""
    base = pasta(projeto)
    agora = agora or time.time()
    atuais = _arquivos(projeto)
    if not atuais:
        return None
    mapa = {}
    (base / 'objetos').mkdir(parents=True, exist_ok=True)
    (base / 'versoes').mkdir(parents=True, exist_ok=True)
    for rel, dados in atuais.items():
        h = hashlib.sha1(dados).hexdigest()
        mapa[rel] = h
        obj = base / 'objetos' / (h + '.gz')
        if not obj.exists():
            tmp = obj.with_suffix('.tmp')
            tmp.write_bytes(gzip.compress(dados, 6))
            os.replace(tmp, obj)
    anteriores = _versoes(base)
    if anteriores and anteriores[-1]['arquivos'] == mapa:
        return None
    vid = time.strftime('%Y%m%d-%H%M%S', time.localtime(agora)) + '-%03d' % int((agora % 1) * 1000)
    v = {'id': vid, 'quando': agora, 'raiz': raiz, 'arquivos': mapa}
    tmp = base / 'versoes' / (vid + '.tmp')
    tmp.write_text(json.dumps(v, ensure_ascii=False), encoding='utf-8')
    os.replace(tmp, base / 'versoes' / (vid + '.json'))
    limpar(projeto, agora)
    return vid


def limpar(projeto, agora=None):
    """Tudo dos últimos DIAS_TUDO dias; antes, a última de cada dia, até DIAS_MAX dias; depois, nada."""
    base = pasta(projeto)
    agora = agora or time.time()
    vistos_dia = set()
    manter = []
    for v in reversed(_versoes(base)):
        idade = (agora - v['quando']) / 86400
        dia = time.strftime('%Y%m%d', time.localtime(v['quando']))
        if idade <= DIAS_TUDO or (idade <= DIAS_MAX and dia not in vistos_dia):
            manter.append(v)
            vistos_dia.add(dia)
        else:
            (base / 'versoes' / (v['id'] + '.json')).unlink(missing_ok=True)
    usados = {h for v in manter for h in v['arquivos'].values()}
    for obj in (base / 'objetos').glob('*.gz') if (base / 'objetos').is_dir() else []:
        if obj.name[:-3] not in usados:
            obj.unlink(missing_ok=True)


def listar(projeto):
    """As versões, da mais nova para a mais antiga, cada uma com o que mudou em relação à anterior."""
    vs = _versoes(pasta(projeto))
    saida, antes = [], {}
    for v in vs:
        a = v['arquivos']
        mudou = sorted(r for r in a if antes.get(r) != a[r])
        sumiu = sorted(r for r in antes if r not in a)
        saida.append({'id': v['id'], 'quando': v['quando'], 'raiz': v.get('raiz'), 'n': len(a),
                      'mudados': mudou if antes else [], 'apagados': sumiu, 'primeira': not antes})
        antes = a
    return list(reversed(saida))


def _versao(projeto, vid):
    arq = pasta(projeto) / 'versoes' / (str(vid) + '.json')
    if '/' in str(vid) or '\\' in str(vid) or not arq.is_file():
        raise LookupError('Essa versão não existe mais no histórico.')
    return json.loads(arq.read_text(encoding='utf-8'))


def arquivos(projeto, vid):
    return sorted(_versao(projeto, vid)['arquivos'])


def diferentes(projeto, vid):
    """Os arquivos da versão que estão diferentes de agora (ou que não existem mais): o que restaurar mudaria."""
    mapa = _versao(projeto, vid)['arquivos']
    saida = []
    for rel, h in sorted(mapa.items()):
        p = Path(projeto) / rel
        try:
            atual = hashlib.sha1(p.read_bytes()).hexdigest() if p.is_file() else None
        except OSError:
            atual = None
        if atual != h:
            saida.append(rel)
    return saida


def ler(projeto, vid, rel):
    """O texto de `rel` na versão `vid` (None se o arquivo não existia nela)."""
    h = _versao(projeto, vid)['arquivos'].get(rel)
    if not h:
        return None
    return gzip.decompress((pasta(projeto) / 'objetos' / (h + '.gz')).read_bytes()).decode('utf-8', errors='replace')


def comparar(projeto, vid, rel):
    """Linhas da versão contra o arquivo de agora: [['=', texto] | ['-', texto] | ['+', texto] | ['…', n]]."""
    velho = ler(projeto, vid, rel)
    p = Path(projeto) / rel
    novo = p.read_text(encoding='utf-8', errors='replace') if p.is_file() else ''
    a, b = (velho or '').splitlines(), novo.splitlines()
    linhas = []
    for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
        if op == 'equal':
            trecho = a[i1:i2]
            if len(trecho) > 6:                         # o que não mudou aparece só em volta das mudanças
                linhas += [['=', t] for t in trecho[:3]] + [['…', len(trecho) - 6]] + [['=', t] for t in trecho[-3:]]
            else:
                linhas += [['=', t] for t in trecho]
        else:
            linhas += [['-', t] for t in a[i1:i2]] + [['+', t] for t in b[j1:j2]]
    if linhas and linhas[0][0] == '=' and len(linhas) > 3 and linhas[3][0] == '…':
        linhas = linhas[3:]
    return {'linhas': linhas[:4000], 'igual': velho == novo, 'existia': velho is not None, 'existe': p.is_file()}
