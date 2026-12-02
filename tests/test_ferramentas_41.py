"""Testes das ferramentas da 4.1: ferramenta '?' (post-it direto), Tradução (só modo leitura) e Dicionário Pessoal (PDF)."""
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from physicstex import assistente, dicionario, nucleo, revisao


class TesteFerramentas41(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.base = Path(self.tmp.name)
        self._env_ant = {k: os.environ.get(k) for k in ('PHYSICSTEX_CONFIG', 'PHYSICSTEX_CACHE')}
        os.environ['PHYSICSTEX_CONFIG'] = str(self.base / 'cfg')
        os.environ['PHYSICSTEX_CACHE'] = str(self.base / 'cache')

    def tearDown(self):
        for k, v in self._env_ant.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v
        self.tmp.cleanup()

    def test_dicionario_crud_e_geracao_pdf(self):
        self.assertEqual(dicionario.resumo()['total'], 0)
        entrada = dicionario.adicionar(
            trecho='Provided that the Lagrangian is non-degenerate, the Hamiltonian is unbounded below.',
            traducao='Desde que a Lagrangiana seja não degenerada, o Hamiltoniano não tem limite inferior.',
            explicacao='«Provided that» equivale a «desde que»; «unbounded below» significa «ilimitado por baixo».',
            gramatica='Oração condicional introduzida por «Provided that» + presente simples, seguida de voz passiva/adjetival.',
            dicas='Em física teórica, «provided that» sempre anuncia hipóteses essenciais de um teorema.',
            livro='Woodard (2015)',
            pagina=2,
            agente='agy',
        )
        self.assertTrue(entrada['id'])
        pdf = dicionario.caminho_pdf()
        self.assertTrue(pdf.is_file())
        self.assertTrue(pdf.read_bytes().startswith(b'%PDF-'))
        res = dicionario.resumo()
        self.assertEqual(res['total'], 1)
        self.assertTrue(res['tem_pdf'])
        self.assertEqual(res['ultimas'][0]['livro'], 'Woodard (2015)')

        # Fallback sem pdflatex também gera PDF válido
        with patch('subprocess.run', side_effect=OSError('sem pdflatex')):
            pdf_fb = dicionario.gerar_pdf()
        self.assertTrue(pdf_fb.read_bytes().startswith(b'%PDF-'))

        self.assertTrue(dicionario.excluir(entrada['id']))
        self.assertEqual(dicionario.resumo()['total'], 0)

    def test_extrair_json_traducao_robusto(self):
        bruto = 'Aqui:\n```json\n{"traducao": "Em particular", "explicacao": "Locução", "gramatica": "Advérbio", "dicas": "Muito comum"}\n```'
        r = dicionario.extrair_json_traducao(bruto)
        self.assertEqual(r['traducao'], 'Em particular')
        self.assertEqual(r['gramatica'], 'Advérbio')

    def test_revisao_limpar_itens_pergunta_e_traducao(self):
        itens = revisao.limpar_itens([
            {'id': 'n1', 'tipo': 'nota', 'origem': 'pergunta', 'pagina': 0, 'x': 100, 'y': 200,
             'pergunta': 'O que é c?', 'texto': 'Velocidade da luz no vácuo.', 'agente': 'claude'},
            {'id': 't1', 'tipo': 'traducao', 'pagina': 1, 'quads': [[10, 20, 120, 32]],
             'texto': 'Hence it follows', 'traducao': 'Logo, segue-se', 'agente': 'agy', 'dic_id': 'abc123'},
        ])
        self.assertEqual(len(itens), 2)
        self.assertEqual(itens[0]['origem'], 'pergunta')
        self.assertEqual(itens[0]['pergunta'], 'O que é c?')
        self.assertEqual(itens[1]['tipo'], 'traducao')
        self.assertEqual(itens[1]['traducao'], 'Logo, segue-se')
        self.assertEqual(itens[1]['dic_id'], 'abc123')

    def test_rpc_traduzir_so_no_modo_leitura_e_pergunta_rapida(self):
        nuc = nucleo.Nucleo()
        # Sem modo leitura (ou dentro de projeto LaTeX), traduzir DEVE ser bloqueado
        with self.assertRaises(PermissionError):
            nuc.rpc_leitura_traduzir(trecho='In other words')

        # Pergunta rápida funciona mesmo com projeto/revisão
        with patch.object(assistente, 'consulta_rapida', return_value=('É a constante de Planck reduzida.', 'claude')) as m:
            r = nuc.rpc_revisao_perguntar_rapido('O que é hbar?', trecho='E = hbar omega', pagina=0)
            self.assertEqual(r['resposta'], 'É a constante de Planck reduzida.')
            self.assertIn('MUITO DIRETA', m.call_args[0][1])

        # No modo leitura, traduzir funciona e grava no Dicionário Pessoal (PDF)
        pasta_l = self.base / 'leitura_fake'
        pasta_l.mkdir()
        nuc.leitura = {'chave': 'teste', 'nome': 'Artigo EN', 'pasta': pasta_l, 'caminho': ''}
        payload = json.dumps({
            'traducao': 'Em outras palavras',
            'explicacao': 'Expressão usada para reformular uma ideia.',
            'gramatica': 'Locução preposicional introdutória.',
            'dicas': 'Sinaliza que o autor vai repetir o ponto anterior de forma mais simples.',
        })
        with patch.object(assistente, 'consulta_rapida', return_value=(payload, 'agy')):
            res = nuc.rpc_leitura_traduzir('In other words', contexto='In other words, energy is conserved.', pagina=1)
        self.assertEqual(res['traducao'], 'Em outras palavras')
        self.assertEqual(res['dicionario']['total'], 1)
        self.assertTrue(dicionario.caminho_pdf().is_file())

        # Abrir o Dicionário Pessoal em modo leitura dentro do app: funciona, mas bloqueia Traduzir
        r_dic = nuc.rpc_dicionario_abrir_leitura()
        self.assertTrue(r_dic['eh_dicionario'])
        self.assertTrue(Path(r_dic['caminho']).is_file())
        with self.assertRaises(PermissionError):
            nuc.rpc_leitura_traduzir('Should not translate inside dictionary')


if __name__ == '__main__':
    unittest.main()
