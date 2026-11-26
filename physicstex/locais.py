"""Onde o PhysicsTEX guarda configuração e arquivos temporários (XDG)."""
import hashlib
import os
import re
import shutil
from pathlib import Path


def _xdg(var, padrao):
    valor = os.environ.get(var)
    return Path(valor) if valor else Path.home() / padrao


def pasta_config():
    p = Path(os.environ['PHYSICSTEX_CONFIG']) if os.environ.get('PHYSICSTEX_CONFIG') else _xdg('XDG_CONFIG_HOME', '.config') / 'physicstex'
    if not p.exists() and not os.environ.get('PHYSICSTEX_CONFIG'):
        antiga = _xdg('XDG_CONFIG_HOME', '.config') / 'lousa'      # o app se chamava Lousa até a versão 1.0
        if antiga.is_dir():
            shutil.copytree(antiga, p)
            _ajustar_migrada(p / 'config.json')
    p.mkdir(parents=True, exist_ok=True)
    return p


def _ajustar_migrada(arquivo):
    """Na 1.1 a barra de título virou uma barra fina própria; a opção antiga volta ao padrão."""
    import json
    try:
        cfg = json.loads(arquivo.read_text(encoding='utf-8'))
        cfg['barra_sistema'] = False
        arquivo.write_text(json.dumps(cfg, ensure_ascii=False, indent=2), encoding='utf-8')
    except (OSError, ValueError):
        pass


def pasta_cache():
    p = Path(os.environ['PHYSICSTEX_CACHE']) if os.environ.get('PHYSICSTEX_CACHE') else _xdg('XDG_CACHE_HOME', '.cache') / 'physicstex'
    p.mkdir(parents=True, exist_ok=True)
    return p


def chave(caminho):
    """Nome de pasta estável e legível para um caminho absoluto."""
    caminho = str(caminho)
    nome = re.sub(r'[^A-Za-z0-9_-]+', '-', Path(caminho).stem)[:24].strip('-') or 'doc'
    return nome + '-' + hashlib.sha1(caminho.encode('utf-8')).hexdigest()[:12]
