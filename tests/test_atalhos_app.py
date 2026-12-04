"""Testes dos atalhos padrão personalizáveis, detecção de conflitos e atalhos do sistema."""
from __future__ import annotations

import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

from physicstex.nucleo import Nucleo, _atalhos_app_limpos


class TestAtalhosApp(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self._env_ant = {k: os.environ.get(k) for k in ('PHYSICSTEX_CONFIG', 'PHYSICSTEX_CACHE')}
        os.environ['PHYSICSTEX_CONFIG'] = str(Path(self.tmp.name) / 'cfg')
        os.environ['PHYSICSTEX_CACHE'] = str(Path(self.tmp.name) / 'cache')

    def tearDown(self):
        for k, v in self._env_ant.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v
        self.tmp.cleanup()

    def test_validacao_atalhos_app(self):
        limpo = _atalhos_app_limpos({
            'salvar': 'Ctrl+Shift+S',
            'compilar': 'Ctrl+Enter',
            'tela_cheia': 'F9',
            'fechar_app': '',
            'invalido-chave!': 'Ctrl+K',
            'barra_lateral': 'Ctrl+Alt+Shift+INVALIDO',
            'paleta': 'A B',
        })
        self.assertEqual(limpo, {
            'salvar': 'Ctrl+Shift+S',
            'compilar': 'Ctrl+Enter',
            'tela_cheia': 'F9',
            'fechar_app': '',
        })

    def test_persistencia_e_restauracao_no_nucleo(self):
        n = Nucleo()
        self.assertEqual(n.cfg['atalhos_app'], {})
        n.rpc_config({'atalhos_app': {'salvar': 'Ctrl+Alt+S', 'fechar_app': ''}})
        self.assertEqual(n.cfg['atalhos_app'], {'salvar': 'Ctrl+Alt+S', 'fechar_app': ''})

        # Recarrega do disco e confirma persistência
        n2 = Nucleo()
        self.assertEqual(n2.cfg['atalhos_app'], {'salvar': 'Ctrl+Alt+S', 'fechar_app': ''})

        # Restaurar padrões (dicionário vazio)
        n2.rpc_config({'atalhos_app': {}})
        n3 = Nucleo()
        self.assertEqual(n3.cfg['atalhos_app'], {})

    @unittest.skipUnless(shutil.which('node'), 'node não disponível')
    def test_logica_conflitos_e_sistema_js(self):
        raiz = Path(__file__).resolve().parent.parent
        atalhos_url = (raiz / 'web' / 'js' / 'atalhos.js').as_uri()
        script = f"""
Object.defineProperty(globalThis, 'navigator', {{ value: {{ userAgent: 'Linux x86_64' }}, configurable: true }});
globalThis.window = globalThis;
globalThis.addEventListener = () => {{}};
globalThis.removeEventListener = () => {{}};
globalThis.document = {{ createElement: () => ({{ innerHTML: '', content: {{}} }}), querySelector: () => null }};
const m = await import({atalhos_url!r});
const assert = (c, msg) => {{ if (!c) throw new Error(msg); }};

// Padrões e sobrescritas
assert(m.atalhoDe('salvar', {{}}) === 'Ctrl+S', 'padrão salvar');
assert(m.atalhoDe('salvar', {{ salvar: 'Ctrl+Alt+S' }}) === 'Ctrl+Alt+S', 'override salvar');
assert(m.atalhoDe('salvar', {{ salvar: '' }}) === '', 'limpar atalho');
assert(m.acaoDoCombo('Ctrl+Alt+S', {{ salvar: 'Ctrl+Alt+S' }}) === 'salvar', 'acaoDoCombo');
assert(m.acaoDoCombo('Ctrl+S', {{ salvar: 'Ctrl+Alt+S' }}) === null, 'combo antigo liberado');
assert(m.temPersonalizacao({{ salvar: 'Ctrl+Alt+S' }}) === true, 'temPersonalizacao true');
assert(m.temPersonalizacao({{}}) === false, 'temPersonalizacao false');

// Atalhos do sistema (Linux)
for (const sis of ['Alt+F4', 'Ctrl+Alt+T', 'Ctrl+Alt+L', 'Ctrl+Alt+F1', 'Alt+Tab']) {{
  const c = m.analisarConflito(sis, {{ permitirEnter: true }});
  assert(c && c.tipo === 'sistema' && c.resolvivel === false, 'sistema ' + sis);
}}

// Atalhos reservados do editor
for (const ed of ['Ctrl+C', 'Ctrl+V', 'Ctrl+Z', 'Ctrl+F']) {{
  const c = m.analisarConflito(ed, {{ permitirEnter: true }});
  assert(c && c.tipo === 'editor' && c.resolvivel === false, 'editor ' + ed);
}}

// Conflito entre dois atalhos padrão do app
const confApp = m.analisarConflito('Ctrl+B', {{ ignorarAppId: 'salvar', permitirEnter: true }});
assert(confApp && confApp.tipo === 'app' && confApp.resolvivel === true && confApp.acao.id === 'barra_lateral', 'conflito app');

// Mesmo atalho sem auto-conflito
assert(m.analisarConflito('Ctrl+S', {{ ignorarAppId: 'salvar', permitirEnter: true }}) === null, 'sem auto-conflito');

// Depois de mover salvar para Ctrl+Alt+S, Ctrl+S fica livre para outro comando
assert(m.analisarConflito('Ctrl+S', {{ atalhosApp: {{ salvar: 'Ctrl+Alt+S' }}, ignorarAppId: 'barra_lateral', permitirEnter: true }}) === null, 'Ctrl+S liberado');

// Conflito com comando LaTeX (exato e prefixo)
const cmds = [{{ id: 'p:nw:vetor', rotulo: 'v⃗', atalho: 'Ctrl+E V' }}];
const confCmd = m.analisarConflito('Ctrl+E', {{ comandos: cmds, ignorarAppId: 'salvar', permitirEnter: true }});
assert(confCmd && confCmd.tipo === 'comando' && confCmd.resolvivel === true && confCmd.comando.id === 'p:nw:vetor', 'conflito prefixo comando');

// Ctrl+Enter aceito para ação do app, bloqueado para comando LaTeX
assert(m.analisarConflito('Ctrl+Enter', {{ ignorarAppId: 'compilar', permitirEnter: true }}) === null, 'Ctrl+Enter no app');
const confEnter = m.analisarConflito('Ctrl+Enter', {{ ignorarCmdId: 'u:1', permitirEnter: false }});
assert(confEnter && confEnter.tipo === 'invalido', 'Ctrl+Enter bloqueado em comando');

console.log('JS_ATALHOS_OK');
"""
        r = subprocess.run(['node', '--input-type=module', '-e', script], capture_output=True, text=True, check=False)
        self.assertEqual(r.returncode, 0, f'stderr:\n{r.stderr}\nstdout:\n{r.stdout}')
        self.assertIn('JS_ATALHOS_OK', r.stdout)

    def test_buscar_palavra_inteira_e_multiplas_na_mesma_linha(self):
        proj = Path(self.tmp.name) / 'proj'
        proj.mkdir()
        (proj / 'main.tex').write_text(
            'psi e epsilon e psi de novo\n\\alpha + \\alphaBeta + \\alpha\n',
            encoding='utf-8',
        )
        n = Nucleo()
        n.projeto = proj
        # Sem palavra inteira: encontra 3 ocorrências de 'psi' na linha 1 (psi, epsilon, psi)
        todos = n.rpc_buscar('psi', palavra=False)
        self.assertEqual(len(todos), 3)
        # Com palavra inteira: encontra apenas os 2 'psi' isolados (ignora 'epsilon')
        exatos = n.rpc_buscar('psi', palavra=True)
        self.assertEqual(len(exatos), 2)
        self.assertEqual([a['col'] for a in exatos], [0, 16])
        # Comando LaTeX com palavra inteira: \alpha não casa com \alphaBeta
        alphas = n.rpc_buscar(r'\alpha', palavra=True)
        self.assertEqual(len(alphas), 2)

    def test_compilacao_reentrante_nao_trava_nem_emite_evento_velho(self):
        import threading
        import time
        from physicstex.compilacao import Compilador

        eventos = []
        ev_fim = threading.Event()
        def emitir(tipo, dados):
            eventos.append((tipo, dict(dados)))
            if dados.get('geracao') == 2 and dados.get('estado') in ('ok', 'erro', 'cancelada'):
                ev_fim.set()

        proj = Path(self.tmp.name) / 'proj_comp'
        proj.mkdir()
        tex = proj / 'main.tex'
        tex.write_text('\\documentclass{article}\\begin{document}Oi\\end{document}\n', encoding='utf-8')

        comp = Compilador(emitir)
        comp.compilar(tex, proj, {'motor': 'pdflatex'})
        time.sleep(0.05)
        comp.compilar(tex, proj, {'motor': 'pdflatex'})
        self.assertTrue(ev_fim.wait(timeout=30), f'Compilação 2 não terminou; eventos={eventos}')
        time.sleep(0.2)
        self.assertIsNone(comp.rodando)
        # Nenhum evento da geração 1 pode aparecer depois que a geração 2 iniciou
        geracoes = [d.get('geracao') for _, d in eventos if d.get('geracao')]
        self.assertEqual(geracoes, sorted(geracoes))
        self.assertIn(eventos[-1][1]['estado'], ('ok', 'erro', 'cancelada'))

    def test_diretrizes_fixas_agentes_tex(self):
        from physicstex.assistente import Claude, Antigravity, Codex

        regra = 'Use \\mathrm{d} para diferenciais e nunca altere o preâmbulo.'
        n = Nucleo()
        self.assertEqual(n.cfg['assistente_diretrizes'], '')
        n.rpc_config({'assistente_diretrizes': f'  {regra}  '})
        self.assertEqual(Nucleo().cfg['assistente_diretrizes'], regra)

        # Claude: vai em --append-system-prompt no modo projeto, nunca no modo leitura
        args_c, _ = Claude().argumentos('claude', 'corrija eq 1', None, 'haiku', False, 'projeto', (), '', regra)
        self.assertIn(regra, args_c[args_c.index('--append-system-prompt') + 1])
        args_cl, _ = Claude().argumentos('claude', 'explique', None, 'haiku', False, 'leitura', (), '', regra)
        self.assertNotIn(regra, args_cl[args_cl.index('--append-system-prompt') + 1])

        # Antigravity: incluído tanto na 1ª mensagem quanto em conversa retomada no modo projeto
        args_a1, _ = Antigravity().argumentos('agy', 'edite', None, '', False, 'projeto', (), '', regra)
        self.assertTrue(any(regra in x for x in args_a1))
        args_a2, _ = Antigravity().argumentos('agy', 'edite de novo', 'conv-1', '', False, 'projeto', (), '', regra)
        self.assertTrue(any(regra in x for x in args_a2))
        args_al, _ = Antigravity().argumentos('agy', 'explique', None, '', False, 'leitura', (), '', regra)
        self.assertFalse(any(regra in x for x in args_al))

        # Codex: incluído no stdin em modo projeto (nova e retomada), ausente em leitura
        _, in_x1 = Codex().argumentos('codex', 'edite', None, '', False, 'projeto', (), '', regra)
        self.assertIn(regra, in_x1)
        _, in_x2 = Codex().argumentos('codex', 'edite 2', 'sess-1', '', False, 'projeto', (), '', regra)
        self.assertIn(regra, in_x2)
        _, in_xl = Codex().argumentos('codex', 'explique', None, '', False, 'leitura', (), '', regra)
        self.assertNotIn(regra, in_xl)


if __name__ == '__main__':
    unittest.main()
