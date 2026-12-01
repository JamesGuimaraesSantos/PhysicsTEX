"""Onde o PhysicsTEX guarda configuração e arquivos temporários (XDG no Linux, AppData no Windows)."""
import hashlib
import os
import re
import shutil
import sys
from pathlib import Path

_WIN = sys.platform == 'win32'


def _xdg(var, padrao):
    valor = os.environ.get(var)
    return Path(valor) if valor else Path.home() / padrao


def _pasta_config_padrao():
    if _WIN:
        base = os.environ.get('APPDATA')
        return (Path(base) if base else Path.home() / 'AppData' / 'Roaming') / 'physicstex'
    return _xdg('XDG_CONFIG_HOME', '.config') / 'physicstex'


def _pasta_cache_padrao():
    if _WIN:
        base = os.environ.get('LOCALAPPDATA')
        return (Path(base) if base else Path.home() / 'AppData' / 'Local') / 'physicstex' / 'cache'
    return _xdg('XDG_CACHE_HOME', '.cache') / 'physicstex'


def pasta_config():
    p = Path(os.environ['PHYSICSTEX_CONFIG']) if os.environ.get('PHYSICSTEX_CONFIG') else _pasta_config_padrao()
    if not p.exists() and not os.environ.get('PHYSICSTEX_CONFIG') and not _WIN:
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
    p = Path(os.environ['PHYSICSTEX_CACHE']) if os.environ.get('PHYSICSTEX_CACHE') else _pasta_cache_padrao()
    p.mkdir(parents=True, exist_ok=True)
    return p


def chave(caminho):
    """Nome de pasta estável e legível para um caminho absoluto."""
    caminho = str(caminho)
    nome = re.sub(r'[^A-Za-z0-9_-]+', '-', Path(caminho).stem)[:24].strip('-') or 'doc'
    return nome + '-' + hashlib.sha1(caminho.encode('utf-8')).hexdigest()[:12]
