"""Modo leitura: o PhysicsTEX como leitor de PDF, com as ferramentas da revisão e os agentes de IA para tirar dúvidas.

Cada PDF lido ganha uma pasta própria em ~/.config/physicstex/leituras/<chave>/, onde <chave> vem do CONTEÚDO do
arquivo (SHA-256): reabrir o mesmo PDF, mesmo renomeado ou movido, traz as marcas e as respostas de volta.

    leitura.json                    nome, caminho do original, quando foi criada
    .physicstex/revisao/            a mesma estrutura da revisão de um projeto (original.pdf + revisao.json)
    documento.pdf                   o mesmo arquivo (link físico): é o que o agente de IA consulta
    marcas/M1.png …                 recortes das marcas enviadas ao agente (as fórmulas, como aparecem no PDF)

A pasta da leitura faz o papel do "projeto" para a revisão (revisao.py) e para os agentes (cwd, conversa).
"""
import hashlib
import json
import os
import shutil
import time
from pathlib import Path

from . import locais, revisao


def pasta_base():
    p = locais.pasta_config() / 'leituras'
    p.mkdir(parents=True, exist_ok=True)
    return p


CHAVE_DICIONARIO = 'd1c10a10d1c10a10d1c1'


def chave_de(pdf):
    h = hashlib.sha256()
    with open(pdf, 'rb') as f:
        for bloco in iter(lambda: f.read(1 << 20), b''):
            h.update(bloco)
    return h.hexdigest()[:20]


def pasta(chave):
    if not chave or not all(c in '0123456789abcdef' for c in chave):
        raise ValueError('Leitura inválida.')
    return pasta_base() / chave


def _meta(p):
    try:
        return json.loads((Path(p) / 'leitura.json').read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return {}


def _gravar_meta(p, meta):
    alvo = Path(p) / 'leitura.json'
    tmp = alvo.with_suffix('.tmp')
    tmp.write_text(json.dumps(meta, ensure_ascii=False), encoding='utf-8')
    tmp.replace(alvo)


def abrir(caminho, nome=None):
    """Prepara a leitura de um PDF (cria a pasta na primeira vez). Devolve {'chave', 'nome', 'caminho', 'pasta'}."""
    pdf = Path(caminho)
    if not pdf.is_file():
        raise FileNotFoundError('Não achei o PDF: %s' % caminho)
    tam = pdf.stat().st_size
    if tam < 16:
        raise ValueError('Este arquivo está vazio ou corrompido.')
    if tam > 250 * 1024 * 1024:
        raise ValueError('Este PDF é grande demais para abrir no app (limite: 250 MB).')
    with open(pdf, 'rb') as f:
        if f.read(5) != b'%PDF-':
            raise ValueError('Este arquivo não é um PDF.')
        f.seek(max(0, tam - 4096))
        if b'%%EOF' not in f.read():
            raise ValueError('Este PDF parece corrompido ou incompleto (falta o marcador de fim).')
    chave = chave_de(pdf)
    p = pasta(chave)
    nome = nome or pdf.stem
    if not revisao.info(p).get('existe'):
        revisao.criar(p, None, pdf)
    doc = p / 'documento.pdf'
    if not doc.is_file():
        try:
            os.link(revisao.caminho_pdf(p), doc)           # o mesmo arquivo, sem ocupar espaço de novo
        except OSError:
            shutil.copyfile(revisao.caminho_pdf(p), doc)
    meta = _meta(p)
    meta.update(nome=meta.get('nome') or nome, criada=meta.get('criada') or time.time())
    if caminho and not str(caminho).startswith(str(locais.pasta_cache())):   # um PDF enviado (arrastado) não tem caminho
        meta['caminho'] = str(pdf.resolve())
    _gravar_meta(p, meta)
    return {'chave': chave, 'nome': meta['nome'], 'caminho': meta.get('caminho') or '', 'pasta': str(p)}


def abrir_dicionario(caminho):
    """Abre o PDF do Dicionário Pessoal em uma leitura dedicada (atualiza o PDF mantendo as anotações)."""
    pdf = Path(caminho)
    if not pdf.is_file():
        raise FileNotFoundError('Não achei o PDF do Dicionário Pessoal: %s' % caminho)
    chave = CHAVE_DICIONARIO
    p = pasta(chave)
    if not revisao.info(p).get('existe'):
        revisao.criar(p, None, pdf)
    else:
        # Atualiza a cópia do PDF com as entradas mais recentes preservando as anotações em revisao.json
        alvo = revisao.caminho_pdf(p)
        if alvo:
            shutil.copyfile(pdf, alvo)
    doc = p / 'documento.pdf'
    shutil.copyfile(pdf, doc)
    meta = _meta(p)
    meta.update(
        nome='Dicionário Pessoal de Inglês',
        criada=meta.get('criada') or time.time(),
        caminho=str(pdf.resolve()),
        eh_dicionario=True,
    )
    _gravar_meta(p, meta)
    return {
        'chave': chave, 'nome': meta['nome'], 'caminho': meta['caminho'],
        'pasta': str(p), 'eh_dicionario': True,
    }


def resumo(chave):
    """Para a tela inicial: nome, quantas marcas e quantas ainda sem resposta."""
    p = pasta(chave)
    meta, info = _meta(p), revisao.info(p)
    if not info.get('existe'):
        return None
    itens = info.get('itens') or []
    return {'chave': chave, 'nome': meta.get('nome') or 'PDF', 'caminho': meta.get('caminho') or '',
            'marcas': len(itens), 'respondidas': sum(1 for i in itens if i.get('resposta')),
            'original_existe': bool(meta.get('caminho') and Path(meta['caminho']).is_file()),
            'versao': info.get('versao')}


def posicao(chave):
    pos = _meta(pasta(chave)).get('posicao')
    return pos if isinstance(pos, dict) else None


def gravar_posicao(chave, pos):
    if not isinstance(pos, dict):
        return
    try:
        limpa = {'topo': max(0.0, float(pos.get('topo') or 0)), 'zoom': pos.get('zoom')}
    except (TypeError, ValueError):
        return
    if not (limpa['zoom'] in ('largura', 'pagina') or isinstance(limpa['zoom'], (int, float))):
        limpa['zoom'] = None
    p = pasta(chave)
    meta = _meta(p)
    if meta:
        meta['posicao'] = limpa
        _gravar_meta(p, meta)


def esquecer(chave):
    shutil.rmtree(pasta(chave), ignore_errors=True)
    return True


def destino_exportar(chave):
    """'<nome> — anotado.pdf' ao lado do original (ou em Documentos, se a pasta dele não aceitar)."""
    meta = _meta(pasta(chave))
    nome = (meta.get('nome') or 'PDF') + ' — anotado.pdf'
    original = Path(meta['caminho']) if meta.get('caminho') else None
    if original and original.parent.is_dir() and os.access(original.parent, os.W_OK):
        return original.parent / nome
    for d in ('Documentos', 'Documents'):
        if (Path.home() / d).is_dir():
            return Path.home() / d / nome
    return Path.home() / nome


def gravar_recortes(chave, imagens):
    """Recortes das marcas (PNG em base64) para o agente ver as fórmulas: marcas/M1.png…"""
    import base64
    import re
    alvo = pasta(chave) / 'marcas'
    shutil.rmtree(alvo, ignore_errors=True)
    alvo.mkdir(parents=True, exist_ok=True)
    feitos = []
    for nome, dados in (imagens or {}).items():
        if not re.fullmatch(r'M\d{1,4}', str(nome)):
            continue
        b = base64.b64decode(str(dados).split(',')[-1])
        if b[:8] != b'\x89PNG\r\n\x1a\n' or len(b) > 8 * 1024 * 1024:
            continue
        (alvo / ('%s.png' % nome)).write_bytes(b)
        feitos.append('marcas/%s.png' % nome)
    return feitos


def miniatura(chave):
    """PNG da primeira página (para a tela inicial)."""
    import subprocess
    from . import plataforma
    p = pasta(chave)
    pdf = revisao.caminho_pdf(p)
    if not pdf or not shutil.which('pdftoppm'):
        return None
    alvo = locais.pasta_cache() / 'miniaturas' / ('leitura-%s.png' % chave)
    alvo.parent.mkdir(parents=True, exist_ok=True)
    if not alvo.is_file():
        subprocess.run(['pdftoppm', '-png', '-f', '1', '-l', '1', '-scale-to', '420', '-singlefile', str(pdf), str(alvo)[:-4]],
                       capture_output=True, timeout=30, **plataforma.run_kwargs())
    return alvo if alvo.is_file() else None
