"""Atalho gráfico do PhysicsTEX no Windows (abre sem janela de terminal via pythonw.exe)."""
import runpy
import sys
from pathlib import Path

AQUI = Path(__file__).resolve().parent
if str(AQUI) not in sys.path:
    sys.path.insert(0, str(AQUI))

if __name__ == '__main__':
    runpy.run_path(str(AQUI / 'physicstex.py'), run_name='__main__')
