"""Testes da versão 5.0: cartões de revisão LaTeX (extração da fonte, pastas por projeto e capa via IA em segundo plano)."""
import os
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest import mock

from physicstex import VERSAO, cartoes_revisao, nucleo


class TesteCartoesRevisao50(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory(prefix='ptex_cr50_')
        self.base = Path(self._tmp.name)
        self.proj = self.base / 'Mecanica Analitica'
        self.proj.mkdir(parents=True)
        self.tex = self.proj / 'main.tex'
        self.tex.write_text(
            '\\documentclass{article}\n'
            '\\newcommand{\\dd}{\\mathrm{d}}\n'
            '\\DeclareMathOperator{\\Tr}{Tr}\n'
            '\\begin{document}\n'
            '\\section{Ostrogradsky}\n'
            '\\begin{theorem}[Ostrogradsky]\n'
            'Se a Lagrangiana $L(q, \\dot{q}, \\ddot{q})$ for não degenerada,\n'
            '\\begin{equation}\n'
            'H = P_1 \\dot{q} + P_2 \\ddot{q} - L(q, \\dot{q}, \\ddot{q})\n'
            '\\end{equation}\n'
            'não possui limite inferior.\n'
            '\\end{theorem}\n'
            '\\end{document}\n',
            encoding='utf-8',
        )
        self._env = mock.patch.dict(os.environ, {
            'XDG_CONFIG_HOME': str(self.base / 'cfg'),
            'XDG_CACHE_HOME': str(self.base / 'cache'),
        })
        self._env.start()

    def tearDown(self):
        self._env.stop()
        self._tmp.cleanup()

    def test_versao_50_e_nome_pasta(self):
        self.assertTrue(VERSAO.startswith('5.'))
        self.assertEqual(cartoes_revisao.nome_pasta('Mecanica Analitica'), 'Cartões de revisão - Mecanica Analitica')
        n = nucleo.Nucleo()
        self.assertEqual(n.cfg['ao_abrir'], 'inicio')
        n.cfg['ultimo_projeto'] = str(self.proj)
        self.assertIsNone(n.rpc_iniciar()['abrir'])

    def test_expandir_trecho_latex_e_macros(self):
        linhas = self.tex.read_text(encoding='utf-8').splitlines()
        # SyncTeX acertando a linha interna da equação (linha 9) deve expandir para envolver o teorema inteiro
        de, ate = cartoes_revisao.expandir_trecho_latex(linhas, 9, 9)
        trecho = '\n'.join(linhas[de - 1:ate])
        self.assertIn('\\begin{theorem}[Ostrogradsky]', trecho)
        self.assertIn('\\begin{equation}', trecho)
        self.assertIn('\\end{theorem}', trecho)
        self.assertNotIn('\\begin{document}', trecho)

        macros = cartoes_revisao.extrair_macros_preambulo(self.tex)
        self.assertEqual(macros.get('\\dd'), '\\mathrm{d}')
        self.assertEqual(macros.get('\\Tr'), '\\operatorname{Tr}')

    def test_extrair_latex_via_synctex_mock(self):
        def fake_sync(proj, raiz, pag, x, y):
            return {'arquivo': str(self.tex), 'linha': 9, 'coluna': 0}

        with mock.patch('physicstex.revisao.sincronizar', side_effect=fake_sync):
            res = cartoes_revisao.extrair_latex(self.proj, self.tex, [[1, 100.0, 200.0], [1, 150.0, 210.0]])
        self.assertEqual(res['origem'], 'synctex')
        self.assertEqual(res['arquivo'], 'main.tex')
        self.assertIn('H = P_1', res['latex'])
        self.assertIn('\\begin{theorem}', res['latex'])
        self.assertEqual(res['macros'].get('\\dd'), '\\mathrm{d}')

    def test_crud_pastas_e_sm2(self):
        c1 = cartoes_revisao.criar(self.proj, self.proj.name, 'Enuncie o teorema de Ostrogradsky.', 'H = P_1 \\dot{q}', arquivo='main.tex', linha_de=6, linha_ate=12)
        self.assertEqual(c1['pasta_nome'], 'Cartões de revisão - Mecanica Analitica')
        res = cartoes_revisao.resumo()
        self.assertEqual(res['total'], 1)
        self.assertEqual(len(res['pastas']), 1)
        self.assertEqual(res['pastas'][0]['nome'], 'Cartões de revisão - Mecanica Analitica')

        # Responder SM-2
        r = cartoes_revisao.responder(c1['id'], 2)
        self.assertEqual(r['vezes'], 1)
        self.assertGreater(r['proxima'], time.time())

        # Atualizar e excluir
        u = cartoes_revisao.atualizar(c1['id'], titulo='Qual o conteúdo do teorema de Ostrogradsky?')
        self.assertEqual(u['titulo'], 'Qual o conteúdo do teorema de Ostrogradsky?')
        self.assertTrue(cartoes_revisao.excluir(c1['id']))
        self.assertEqual(cartoes_revisao.resumo()['total'], 0)

    def test_rpc_criar_com_ia_em_segundo_plano_e_manual(self):
        n = nucleo.Nucleo()
        n.projeto = self.proj
        eventos = []
        pronto = threading.Event()

        def cap_emitir(nome, dados):
            eventos.append((nome, dados))
            if nome == 'cartoes_revisao' and dados.get('acao') == 'titulo_pronto':
                pronto.set()

        n.emitir = cap_emitir

        # Manual
        r_man = n.rpc_cartoes_revisao_criar(
            latex='\\begin{equation}E=mc^2\\end{equation}',
            titulo='Relação massa-energia no repouso',
            modo='manual', arquivo='main.tex', linha_de=1, linha_ate=1,
        )
        self.assertFalse(r_man['em_segundo_plano'])
        self.assertEqual(r_man['cartao']['titulo'], 'Relação massa-energia no repouso')

        # Com IA: deve voltar imediatamente e preencher o título em background
        with mock.patch('physicstex.assistente.consulta_rapida', return_value=('"Capa: Enuncie o teorema de Ostrogradsky."', 'agy')) as m_ia:
            r_ia = n.rpc_cartoes_revisao_criar(
                latex='\\begin{theorem}H = P_1 \\dot{q} - L\\end{theorem}',
                modo='ia', agente='agy', arquivo='main.tex', linha_de=6, linha_ate=12,
            )
            self.assertTrue(r_ia['em_segundo_plano'])
            self.assertEqual(r_ia['cartao']['titulo_estado'], 'gerando')
            self.assertTrue(pronto.wait(timeout=5.0), 'Evento titulo_pronto não chegou no tempo esperado')
            m_ia.assert_called_once()

        atual = cartoes_revisao.obter(r_ia['cartao']['id'])
        self.assertEqual(atual['titulo_estado'], 'pronto')
        self.assertEqual(atual['titulo'], 'Enuncie o teorema de Ostrogradsky.')
        self.assertEqual(atual['agente'], 'agy')

        # inicio_aba aceita 'cartoes'
        cfg = n.rpc_config({'inicio_aba': 'cartoes'})
        self.assertEqual(cfg['inicio_aba'], 'cartoes')

        # Bloqueia no modo leitura
        n.leitura = {'chave': 'abc', 'nome': 'Livro', 'pasta': self.base}
        with self.assertRaises(PermissionError):
            n.rpc_cartoes_revisao_criar(latex='x=1', titulo='t', modo='manual')

    def test_conflito_de_modelo_troca_para_padrao_e_avisa(self):
        from physicstex import assistente as asmod

        n = nucleo.Nucleo()
        n.projeto = self.proj
        n.cfg['assistente_modelo'] = 'gemini-2.5-pro'  # modelo incompatível com Claude
        avisos = []
        n.emitir = lambda nome, dados: avisos.append((nome, dados))

        chamadas = []

        def fake_exec(ag, exe, cwd, prompt, modelo, esforco, timeout):
            chamadas.append((ag.id, modelo, esforco))
            return 'Resposta direta ok.'

        with mock.patch.object(asmod.Claude, 'programa', return_value='/usr/bin/claude'), \
             mock.patch.object(asmod, '_executar_consulta_rapida', side_effect=fake_exec):
            r = n.rpc_revisao_perguntar_rapido('O que é isso?', agente='claude')

        self.assertEqual(r['resposta'], 'Resposta direta ok.')
        # Deve ter caído direto para '' (Padrão) antes de chamar o CLI e resetado na config
        self.assertEqual(chamadas, [('claude', '', 'low')])
        self.assertEqual(n.cfg['assistente_modelo'], '')
        fb = [d for nm, d in avisos if nm == 'modelo_fallback']
        self.assertEqual(len(fb), 1)
        self.assertIn('Padrão', fb[0]['mensagem'])

        # Agora testa erro em tempo de execução no modelo selecionado -> retry automático com Padrão
        n.cfg['assistente_modelo'] = 'opus'
        avisos.clear()
        chamadas2 = []

        def fake_exec_erro(ag, exe, cwd, prompt, modelo, esforco, timeout):
            chamadas2.append((ag.id, modelo, esforco))
            if modelo:
                raise RuntimeError('Error 400: invalid model opus for this tier')
            return 'Resposta no padrão.'

        with mock.patch.object(asmod.Claude, 'programa', return_value='/usr/bin/claude'), \
             mock.patch.object(asmod, '_executar_consulta_rapida', side_effect=fake_exec_erro):
            r2 = n.rpc_revisao_perguntar_rapido('Segunda pergunta?', agente='claude')

        self.assertEqual(r2['resposta'], 'Resposta no padrão.')
        self.assertEqual(chamadas2, [('claude', 'opus', 'low'), ('claude', '', '')])
        self.assertEqual(n.cfg['assistente_modelo'], '')
        fb2 = [d for nm, d in avisos if nm == 'modelo_fallback']
        self.assertEqual(len(fb2), 1)
        self.assertIn('opus', fb2[0]['mensagem'])


if __name__ == '__main__':
    unittest.main()
