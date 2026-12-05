"""Atualizações (5.4): versão nova no remoto, bloqueios (mudanças locais) e git pull, com repositórios locais."""
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from physicstex import atualizacao  # noqa: E402

GIT_OK = shutil.which('git') is not None
CHANGELOG = """# Mudanças

## 9.1 — 2030-01-02

Resumo da 9.1.

- **Coisa nova.** Detalhe.
- **Outra coisa.** Detalhe.

## 9.0 — 2030-01-01

Resumo da 9.0.

- **Velha.** Não aparece.
"""


def git(pasta, *args):
    env = dict(os.environ, GIT_AUTHOR_NAME='t', GIT_AUTHOR_EMAIL='t@t', GIT_COMMITTER_NAME='t', GIT_COMMITTER_EMAIL='t@t')
    return subprocess.run(['git', '-C', str(pasta), *args], capture_output=True, text=True, check=True, env=env).stdout


class TesteVersoes(unittest.TestCase):
    def test_comparar(self):
        self.assertTrue(atualizacao.mais_nova('5.10', '5.9'))
        self.assertTrue(atualizacao.mais_nova('5.4', '5.3'))
        self.assertFalse(atualizacao.mais_nova('5.3', '5.3'))
        self.assertFalse(atualizacao.mais_nova('', '5.3'))

    def test_novidades_so_as_mais_novas(self):
        n = atualizacao.novidades(CHANGELOG, '9.0')
        self.assertEqual([x['versao'] for x in n], ['9.1'])
        self.assertEqual(n[0]['resumo'], 'Resumo da 9.1.')
        self.assertEqual(n[0]['itens'], ['Coisa nova', 'Outra coisa'])


@unittest.skipUnless(GIT_OK, 'precisa do git')
class TesteGit(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.origem = self.tmp / 'origem.git'
        git(self.tmp, 'init', '--bare', '-b', 'main', str(self.origem))
        self.autor = self.tmp / 'autor'
        git(self.tmp, 'clone', '-q', str(self.origem), str(self.autor))
        self._escrever(self.autor, '9.0')
        git(self.autor, 'checkout', '-q', '-b', 'main')
        git(self.autor, 'add', '-A')
        git(self.autor, 'commit', '-q', '-m', 'v9.0')
        git(self.autor, 'push', '-q', 'origin', 'main')
        self.app = self.tmp / 'app'
        git(self.tmp, 'clone', '-q', str(self.origem), str(self.app))
        self.raiz_velha, self.versao_velha = atualizacao.RAIZ, atualizacao.VERSAO
        atualizacao.RAIZ, atualizacao.VERSAO = self.app, '9.0'

    def tearDown(self):
        atualizacao.RAIZ, atualizacao.VERSAO = self.raiz_velha, self.versao_velha
        shutil.rmtree(self.tmp, ignore_errors=True)

    @staticmethod
    def _escrever(pasta, versao):
        (pasta / 'physicstex').mkdir(exist_ok=True)
        (pasta / 'physicstex' / '__init__.py').write_text("VERSAO = '%s'\n" % versao)
        (pasta / 'CHANGELOG.md').write_text(CHANGELOG)

    def _publicar(self, versao):
        self._escrever(self.autor, versao)
        git(self.autor, 'commit', '-q', '-am', 'v' + versao)
        git(self.autor, 'push', '-q', 'origin', 'main')

    def test_sem_novidade(self):
        r = atualizacao.verificar()
        self.assertIsNone(r['erro'])
        self.assertFalse(r['disponivel'])

    def test_detecta_e_atualiza(self):
        self._publicar('9.1')
        r = atualizacao.verificar()
        self.assertTrue(r['disponivel'])
        self.assertTrue(r['pode_atualizar'], r['motivo'])
        self.assertEqual(r['nova'], '9.1')
        self.assertEqual([n['versao'] for n in r['novidades']], ['9.1'])
        a = atualizacao.atualizar()
        self.assertTrue(a['ok'], a)
        self.assertEqual(a['versao'], '9.1')
        self.assertIn("'9.1'", (self.app / 'physicstex' / '__init__.py').read_text())

    def test_mudanca_local_bloqueia(self):
        self._publicar('9.1')
        (self.app / 'CHANGELOG.md').write_text('mexido')
        r = atualizacao.verificar()
        self.assertTrue(r['disponivel'])
        self.assertFalse(r['pode_atualizar'])
        self.assertIn('modificados', r['motivo'])
        a = atualizacao.atualizar()
        self.assertFalse(a['ok'])
        self.assertEqual((self.app / 'CHANGELOG.md').read_text(), 'mexido')   # nada foi apagado

    def test_sem_rede(self):
        git(self.app, 'remote', 'set-url', 'origin', str(self.tmp / 'nao-existe.git'))
        r = atualizacao.verificar()
        self.assertTrue(r['erro'])
        self.assertFalse(r['disponivel'])


if __name__ == '__main__':
    unittest.main()
