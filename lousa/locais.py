"""Onde a Lousa guarda configuração e arquivos temporários (XDG)."""
import hashlib
import os
import re
from pathlib import Path


def _xdg(var, padrao):
    valor = os.environ.get(var)
    return Path(valor) if valor else Path.home() / padrao


def pasta_config():
    p = Path(os.environ['LOUSA_CONFIG']) if os.environ.get('LOUSA_CONFIG') else _xdg('XDG_CONFIG_HOME', '.config') / 'lousa'
    p.mkdir(parents=True, exist_ok=True)
    return p


def pasta_cache():
    p = Path(os.environ['LOUSA_CACHE']) if os.environ.get('LOUSA_CACHE') else _xdg('XDG_CACHE_HOME', '.cache') / 'lousa'
    p.mkdir(parents=True, exist_ok=True)
    return p


def chave(caminho):
    """Nome de pasta estável e legível para um caminho absoluto."""
    caminho = str(caminho)
    nome = re.sub(r'[^A-Za-z0-9_-]+', '-', Path(caminho).stem)[:24].strip('-') or 'doc'
    return nome + '-' + hashlib.sha1(caminho.encode('utf-8')).hexdigest()[:12]
