"""Testes do núcleo (sem janela). Rode com:  python3 -m unittest discover -s tests

Usam pastas temporárias; nada toca em projetos reais. Os testes que compilam
precisam de latexmk/pdflatex/synctex e são pulados se não estiverem instalados.
"""
import atexit
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from unittest import mock
import zipfile
from pathlib import Path

AQUI = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(AQUI))
TMP = tempfile.mkdtemp(prefix='ptex-testes-')
atexit.register(shutil.rmtree, TMP, True)     # config, cache e projetos dos testes não ficam em /tmp (no fim, depois dos temporizadores do núcleo)
os.environ['PHYSICSTEX_CONFIG'] = os.path.join(TMP, 'config')
os.environ['PHYSICSTEX_CACHE'] = os.path.join(TMP, 'cache')

from physicstex import assistente, comandos, compilacao, estrutura, modelos, nuvem, ortografia, registro, revisao, sincronia  # noqa: E402
from physicstex.nucleo import limitar  # noqa: E402
from physicstex.eventos import Eventos  # noqa: E402
from physicstex.nucleo import Nucleo  # noqa: E402
from physicstex.dependencias import bibliotecas_faltando  # noqa: E402

# qpdf instalado e funcionando (numa atualização do sistema pela metade, ele existe mas não acha as bibliotecas)
QPDF_OK = bool(shutil.which('qpdf')) and not bibliotecas_faltando('qpdf')

TEM_TEX = all(shutil.which(p) for p in ('latexmk', 'pdflatex', 'synctex'))



def projeto(arquivos):
    pasta = Path(tempfile.mkdtemp(dir=TMP))
    for rel, texto in arquivos.items():
        (pasta / rel).parent.mkdir(parents=True, exist_ok=True)
        (pasta / rel).write_text(texto, encoding='utf-8')
    return pasta


class TesteRegistro(unittest.TestCase):
    def test_erro_com_arquivo_e_linha(self):
        base = projeto({'cap/a.tex': 'x\n'})
        log = ('(./main.tex\n(./cap/a.tex\n./cap/a.tex:12: Undefined control sequence.\n'
               'l.12 Texto \\foo\n             bar\n)\n)\n')
        ps = registro.ler_log(log, base)
        self.assertEqual(len(ps), 1)
        p = ps[0]
        self.assertEqual((p['tipo'], p['linha']), ('erro', 12))
        self.assertTrue(p['arquivo'].endswith('cap/a.tex'))
        self.assertIn('\\foo', p['mensagem'])
        self.assertIn('Comando não definido', p['dica'])

    def test_aviso_usa_pilha_de_arquivos(self):
        base = projeto({'main.tex': '', 'cap 1.tex': ''})
        log = ('(./main.tex (./cap 1.tex\nLaTeX Warning: Reference `eq:x\' on page 3 undefined on input line 57.\n) '
               '\nLaTeX Warning: Citation `k\' on page 4 undefined on input line 9.\n)')
        ps = registro.ler_log(log, base)
        self.assertEqual([p['linha'] for p in ps], [57, 9])
        self.assertTrue(ps[0]['arquivo'].endswith('cap 1.tex'))
        self.assertTrue(ps[1]['arquivo'].endswith('main.tex'))

    def test_aviso_de_pacote_em_varias_linhas(self):
        base = projeto({'main.tex': ''})
        log = ('(./main.tex\nPackage hyperref Warning: Token not allowed in a PDF string (Unicode):\n'
               '(hyperref)                removing `\\gamma\' on input line 33.\n)')
        ps = registro.ler_log(log, base)
        self.assertEqual(ps[0]['linha'], 33)
        self.assertIn('removing', ps[0]['mensagem'])

    def test_caixas_so_quando_pedido(self):
        base = projeto({'main.tex': ''})
        log = '(./main.tex\nOverfull \\hbox (12.0pt too wide) in paragraph at lines 10--12\n[]\\T1/cmr/m/n/10 (texto\n\n)'
        self.assertEqual(registro.ler_log(log, base), [])
        ps = registro.ler_log(log, base, mostrar_caixas=True)
        self.assertEqual((ps[0]['tipo'], ps[0]['linha']), ('caixa', 10))

    def test_blg(self):
        ps = registro.ler_blg('Warning--I didn\'t find a database entry for "abc"\n', '.', lambda k: ('x.tex', 4))
        self.assertEqual(ps[0]['linha'], 4)
        self.assertIn('abc', ps[0]['mensagem'])


class TesteRaizEMotor(unittest.TestCase):
    def test_raiz(self):
        base = projeto({'main.tex': '\\documentclass{article}\n', 'cap/a.tex': '% !TeX root = ../main.tex\ntexto',
                        'cap/b.tex': 'texto', 'solto.tex': '\\documentclass{article}\n'})
        principal = base / 'main.tex'
        self.assertEqual(compilacao.raiz_de(base / 'cap/a.tex', principal), principal.resolve())
        self.assertEqual(compilacao.raiz_de(base / 'cap/b.tex', principal), principal)
        self.assertEqual(compilacao.raiz_de(base / 'solto.tex', principal), base / 'solto.tex')

    def test_motor(self):
        base = projeto({'a.tex': '% !TEX program = lualatex\n', 'b.tex': '\\usepackage{fontspec}\n', 'c.tex': ''})
        self.assertEqual(compilacao.motor_de(base / 'a.tex'), 'lualatex')
        self.assertEqual(compilacao.motor_de(base / 'b.tex'), 'xelatex')
        self.assertEqual(compilacao.motor_de(base / 'c.tex'), 'pdflatex')
        self.assertEqual(compilacao.motor_de(base / 'c.tex', 'xelatex'), 'xelatex')


class TesteEventos(unittest.TestCase):
    def test_espera_e_entrega(self):
        ev = Eventos()
        recebido = threading.Event()
        caixa = {}
        ev.esperar(0, lambda p: (caixa.update(p), recebido.set()), tempo=5)
        ev.emitir('x', {'a': 1})
        self.assertTrue(recebido.wait(2))
        self.assertEqual(caixa['eventos'][0]['nome'], 'x')

    def test_expira_vazio(self):
        ev = Eventos()
        recebido = threading.Event()
        caixa = {}
        ev.esperar(0, lambda p: (caixa.update(p), recebido.set()), tempo=0.2)
        self.assertTrue(recebido.wait(2))
        self.assertEqual(caixa['eventos'], [])


class TesteNucleo(unittest.TestCase):
    def setUp(self):
        self.base = projeto({'main.tex': '\\documentclass{article}\n\\begin{document}\nOi\n\\end{document}\n',
                             'cap/a.tex': '\\section{A}\\label{sec:a}\n\\newcommand{\\vetor}[1]{\\mathbf{#1}}\n',
                             'refs.bib': '@book{knuth84,\n  author = {Knuth, Donald},\n  title = {The TeXbook},\n  year = 1984\n}\n',
                             'main.aux': '', '.git/HEAD': ''})
        self.n = Nucleo()
        self.n.cfg['compilar_ao_abrir'] = False
        self.r = self.n.rpc_abrir_projeto(str(self.base))

    def test_abrir_e_arvore(self):
        nomes = [i['n'] for i in self.r['arvore']]
        self.assertEqual(self.r['principal'], 'main.tex')
        self.assertIn('cap', nomes)
        self.assertNotIn('main.aux', nomes)     # auxiliares escondidos
        self.assertNotIn('.git', nomes)

    def test_nao_sai_do_projeto(self):
        with self.assertRaises(PermissionError):
            self.n.rpc_ler('../fora.tex')

    def test_ler_salvar(self):
        self.n.rpc_salvar([{'c': 'cap/a.tex', 'texto': 'novo ção\n'}])
        self.assertEqual(self.n.rpc_ler('cap/a.tex')['texto'], 'novo ção\n')

    def test_criar_renomear_excluir(self):
        r = self.n.rpc_criar('cap/b.tex')
        self.assertEqual(r['c'], 'cap/b.tex')
        self.assertIn('TeX root = ../main.tex', (self.base / 'cap/b.tex').read_text())
        self.n.rpc_renomear('cap/b.tex', 'cap/c.tex')
        self.assertTrue((self.base / 'cap/c.tex').exists())
        try:
            self.n.rpc_excluir('cap/c.tex')          # na pasta temporária não costuma haver lixeira
        except LookupError as erro:
            self.assertIn('SEM_LIXEIRA', str(erro))
            self.n.rpc_excluir('cap/c.tex', definitivo=True)
        self.assertFalse((self.base / 'cap/c.tex').exists())

    def test_completar(self):
        d = self.n.rpc_completar()
        self.assertEqual(d['rotulos'][0]['nome'], 'sec:a')
        self.assertEqual(d['citacoes'][0]['chave'], 'knuth84')
        self.assertEqual(d['citacoes'][0]['titulo'], 'The TeXbook')
        self.assertEqual(d['comandos'][0], {'nome': '\\vetor', 'args': 1, 'c': 'cap/a.tex', 'linha': 2})

    def test_pdfs_e_figuras(self):
        (self.base / 'main.pdf').write_bytes(b'%PDF-1.4\n')
        (self.base / 'figs').mkdir()
        (self.base / 'figs/grafico.pdf').write_bytes(b'%PDF-1.4\n')
        (self.base / 'figs/esquema.tex').write_text('\\documentclass{standalone}\n\\begin{document}x\\end{document}\n')
        (self.base / 'figs/esquema.pdf').write_bytes(b'%PDF-1.4\n')
        (self.base / 'figs/foto.png').write_bytes(b'\x89PNG\r\n')
        # o PDF compilado vai para a aba do PDF; figuras em PDF (inclusive de um standalone) abrem numa aba
        self.assertEqual(self.n.rpc_ler('main.pdf'), {'tipo': 'pdf', 'compilado_de': 'main.tex'})
        self.assertEqual(self.n.rpc_ler('figs/grafico.pdf')['tipo'], 'pdfimagem')
        self.assertEqual(self.n.rpc_ler('figs/esquema.pdf')['tipo'], 'pdfimagem')
        # \includegraphics{…}: com ou sem extensão, pelo \graphicspath, e nunca fora do projeto
        self.assertEqual(self.n.rpc_figura_de('main.tex', 'figs/grafico'), 'figs/grafico.pdf')
        self.assertEqual(self.n.rpc_figura_de('main.tex', 'figs/foto.png'), 'figs/foto.png')
        self.assertIsNone(self.n.rpc_figura_de('main.tex', 'foto'))
        (self.base / 'main.tex').write_text('\\documentclass{article}\n\\graphicspath{{figs/}}\n\\begin{document}\nOi\n\\end{document}\n')
        self.assertEqual(self.n.rpc_figura_de('main.tex', 'foto'), 'figs/foto.png')
        self.assertIsNone(self.n.rpc_figura_de('main.tex', '../../etc/passwd'))

    def test_busca(self):
        achados = self.n.rpc_buscar('sec:a')
        self.assertEqual(achados[0]['c'], 'cap/a.tex')

    def test_modelos(self):
        for m in modelos.MODELOS:
            destino = Path(TMP) / ('modelo-' + m)
            modelos.criar(destino, m, 'Título & 1', 'Eu', fonte='kpfonts')
            texto = ''.join(p.read_text() for p in destino.rglob('*.tex'))
            self.assertIn('\\&', texto)
            self.assertNotIn('<<', texto)
            self.assertIn('kpfonts', texto)


class TesteComandosELimites(unittest.TestCase):
    def test_tipos_e_comuns(self):
        p = comandos.padrao()
        self.assertEqual([t['nome'] for t in p['tipos']][:2], ['Mecânica Newtoniana', 'Relatividade Geral'])
        rg = next(t for t in p['tipos'] if t['id'] == 't:relatividade')
        self.assertFalse(any('ket' in c['id'] for c in rg['comandos']))      # sem kets na relatividade
        self.assertTrue(any(c['id'] == 'p:comum:equacao-label' for c in p['comuns']))
        self.assertNotIn('${0}', repr(p))

    def test_remover_e_restaurar_mantem_os_do_usuario(self):
        e = comandos.padrao()
        e['tipos'][0]['comandos'] = e['tipos'][0]['comandos'][1:]          # remove um padrão
        e['tipos'].append({'id': 'u:t1', 'nome': 'Meu tipo', 'comandos': [{'id': 'u:1', 'rotulo': 'x', 'nome': '', 'modelo': 'x'}]})
        salvo = comandos.salvar(e, [])
        self.assertEqual(salvo['removidos'], ['p:nw:vetor'])
        self.assertNotIn('p:nw:vetor', [c['id'] for c in comandos.mesclar(salvo)['tipos'][0]['comandos']])
        r = comandos.restaurar(salvo)
        self.assertIn('p:nw:vetor', [c['id'] for c in r['tipos'][0]['comandos']])
        self.assertEqual(r['tipos'][-1]['id'], 'u:t1')

    def test_migra_lista_da_versao_12(self):
        e = comandos.mesclar([{'id': 'u:9', 'rotulo': 'meu', 'nome': '', 'modelo': 'y'}, {'id': 'p:ket', 'rotulo': 'k', 'modelo': 'k'}])
        self.assertEqual(len(e['tipos']), 5)
        self.assertIn('u:9', [c['id'] for c in e['comuns']])

    def test_detectar_tipo(self):
        self.assertEqual(comandos.detectar_tipo('RELATIVIDADE GERAL'), 't:relatividade')
        self.assertEqual(comandos.detectar_tipo('TEORIA QUÂNTICA DE CAMPOS'), 't:campos')
        self.assertEqual(comandos.detectar_tipo('Termodinâmica'), 't:estatistica')

    def test_comando_retirado_some_das_listas_salvas(self):
        salvo = comandos.padrao()
        mq = next(t for t in salvo['tipos'] if t['id'] == 't:quantica')
        mq['comandos'].append({'id': 'p:mq:ket-puro', 'rotulo': '|ψ⟩ sem pacote', 'nome': '', 'modelo': 'x'})
        salvo['removidos'] = ['p:mq:ket-puro']
        e = comandos.mesclar(salvo)
        ids = [c['id'] for t in e['tipos'] for c in t['comandos']]
        self.assertNotIn('p:mq:ket-puro', ids)
        self.assertNotIn('p:mq:ket-puro', e['removidos'])

    def test_tema_personalizado_limpo(self):
        from physicstex.nucleo import PADRAO, _tema_limpo
        t = _tema_limpo({'base': 'nord', 'cores': {'--sx-comando': '#AABBCC', '--fundo': '#000000', 'color': 'red', '--sx-x': 'url(x)'}})
        self.assertEqual(t, {'base': 'nord', 'cores': {'--sx-comando': '#aabbcc', '--fundo': '#000000'}})
        self.assertIsNone(_tema_limpo('nada'))
        self.assertEqual((PADRAO['escala_interface'], PADRAO['tamanho_botoes_janela'], PADRAO['tamanho_icones'], PADRAO['tamanho_arvore']), (1.25, 26, 22, 18))
        self.assertTrue(PADRAO['recuar_ao_salvar'])

    def test_visuais_personalizados(self):
        from physicstex.nucleo import _temas_limpos
        lista = _temas_limpos([
            {'id': 'p1', 'nome': '  Noite   azul ', 'base': 'nord', 'cores': {'--sx-comando': '#ABCDEF'}, 'escuro': True},
            {'id': 'p1', 'nome': 'repetido', 'base': 'nord', 'cores': {}},          # id repetido: fora
            {'id': 'X!', 'nome': 'id ruim', 'base': 'nord', 'cores': {}},            # id inválido: fora
            {'id': 'p3', 'nome': '', 'base': 'papel', 'cores': {}},                  # sem nome e sem modo: claro pela base
        ])
        self.assertEqual([(t['id'], t['nome'], t['escuro']) for t in lista], [('p1', 'Noite azul', True), ('p3', 'Visual personalizado', False)])
        self.assertEqual(lista[0]['cores'], {'--sx-comando': '#abcdef'})

    def test_migra_tema_personalizado_antigo(self):
        with tempfile.TemporaryDirectory() as tmp:
            antigo = os.environ['PHYSICSTEX_CONFIG']
            os.environ['PHYSICSTEX_CONFIG'] = tmp
            try:
                Path(tmp, 'config.json').write_text(json.dumps({'versao_config': 6, 'tema_claro': 'personalizado',
                    'tema_personalizado': {'base': 'papel', 'cores': {'--fundo': '#ffffff'}}}), encoding='utf-8')
                cfg = Nucleo().cfg
            finally:
                os.environ['PHYSICSTEX_CONFIG'] = antigo
        self.assertEqual(cfg['tema_claro'], 'p:p1')
        self.assertIsNone(cfg['tema_personalizado'])
        self.assertEqual([(t['nome'], t['escuro']) for t in cfg['temas_personalizados']], [('Visual personalizado #1', False)])

    def test_limites(self):
        self.assertEqual(limitar('tamanho_fonte', 99), 28)
        self.assertEqual(limitar('tamanho_botoes_janela', 3), 16)
        self.assertEqual(limitar('escala_interface', 3), 1.5)
        self.assertEqual(limitar('tamanho_arvore', 'auto'), 'auto')
        self.assertEqual(limitar('largura_texto', 0), 0)
        self.assertEqual(limitar('autor', 'x'), 'x')



class TesteOrtografia(unittest.TestCase):
    def test_idioma_pelo_babel(self):
        d = ortografia.detectar_idioma
        self.assertEqual(d('\\documentclass{article}\n\\usepackage[english,brazilian]{babel}'), 'pt_BR')
        self.assertEqual(d('\\usepackage[brazilian,english]{babel}'), 'en_US')
        self.assertEqual(d('\\usepackage[main=english,brazil]{babel}'), 'en_US')
        self.assertEqual(d('\\documentclass[british]{article}\\usepackage{babel}'), 'en_GB')
        self.assertEqual(d('\\usepackage{polyglossia}\\setmainlanguage{english}'), 'en_US')
        self.assertEqual(d('% \\usepackage[english]{babel}\n\\documentclass{article}'), 'pt_BR')
        self.assertEqual(d(''), 'pt_BR')

    @unittest.skipUnless(subprocess.run([sys.executable, '-I', str(ortografia.AUX)], input='{"op":"existe","d":"pt_BR"}\n',
                                        capture_output=True, text=True).stdout.strip() == '{"r": true}', 'sem dicionário pt_BR')
    def test_verificar(self):
        with tempfile.TemporaryDirectory() as tmp:
            c = ortografia.Corretor(tmp)
            try:
                r = c.verificar(['física', 'fisica', 'hamiltoniana', 'Autoestados', 'mundo-brana', 'Obtemo-las', 'xão',
                                 'Schrödinger', 'schrödinger', 'spin'], 'pt_BR', True)
                self.assertEqual(sorted(r['erradas']), ['fisica', 'schrödinger', 'xão'])
                self.assertIn('xão', c.verificar(['xão', 'spin'], 'pt_BR', False)['erradas'])
                self.assertIn('física', c.sugerir('fisica', 'pt_BR'))
                c.adicionar('xão')
                self.assertEqual(c.verificar(['xão'], 'pt_BR')['erradas'], [])
                self.assertEqual(c.usuario(), ['xão'])
                c.remover('xão')
                self.assertEqual(c.verificar(['xão'], 'pt_BR')['erradas'], ['xão'])
            finally:
                c.fechar()

    @unittest.skipUnless(shutil.which('node'), 'sem node')
    def test_extrair_palavras(self):
        tex = (r'\documentclass{article}\usepackage[brazilian]{babel}\title{Título certo}\begin{document}' '\n'
               r'Texto com $x = errado$ e \(y\) e \ref{eq:rotulo}, \cite[p.~3]{chave}, \label{sec:um}.' '\n'
               r'\begin{equation} naomate \end{equation} \begin{tabular}{lcr} célula \end{tabular}' '\n'
               r'\textbf{negrito} % comentario' '\n'
               r'\verb|codigo| \url{http://x.org} QCD SyncTeX H2O colback=red auto-energia f\'isica' '\n'
               r'\begin{tikzpicture} \node {desenho}; \end{tikzpicture} \href{http://y.org}{link}' '\n'
               r'\end{document} depois')
        js = ('import(%s).then((m) => { const t = require("fs").readFileSync(0, "utf8"); '
              'console.log(JSON.stringify(m.extrairPalavras(t).map((w) => w.p))); })' % json.dumps(str(AQUI / 'web/js/ortografia.js')))
        saida = subprocess.run(['node', '-e', js], input=tex, capture_output=True, text=True, timeout=30)
        self.assertEqual(json.loads(saida.stdout), ['Título', 'certo', 'Texto', 'com', 'célula', 'negrito', 'auto-energia', 'link'])


class TesteAssistente(unittest.TestCase):
    """Os agentes de IA com programas de mentira (tests/*_falso.py): nada vai para a Anthropic, o Google ou a OpenAI."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix='ptex-agentes-')
        bin_ = Path(self.tmp) / 'bin'
        bin_.mkdir()
        for nome in ('claude', 'agy', 'codex'):
            shutil.copy(AQUI / 'tests' / ('%s_falso.py' % nome), bin_ / nome)
            (bin_ / nome).chmod(0o755)
        self.path = os.environ['PATH']
        os.environ['PATH'] = str(bin_) + os.pathsep + self.path
        os.environ['FALSO_LOG'] = str(Path(self.tmp) / 'log')
        self.proj = Path(self.tmp) / 'proj'
        self.proj.mkdir()
        (self.proj / 'main.tex').write_text('As soluções xão boas.\nAs variaveis.\n', encoding='utf-8')

    def tearDown(self):
        os.environ['PATH'] = self.path
        os.environ.pop('FALSO_LOGADO', None)
        shutil.rmtree(self.tmp, ignore_errors=True)

    def _rodar(self, agente='claude', sessao=None, modelo='haiku'):
        eventos, fim = [], threading.Event()
        a = assistente.Assistente(lambda nome, d: (eventos.append(d), d['tipo'] == 'fim' and fim.set()))
        a.enviar(self.proj, 'corrija', sessao, modelo, False, None, agente)
        self.assertTrue(fim.wait(20))
        return eventos

    def _args(self, programa):
        for l in Path(os.environ['FALSO_LOG']).read_text(encoding='utf-8').splitlines():
            if l.startswith('['):
                a = json.loads(l)
                if a[0] == programa or (programa == 'claude' and a[0] not in ('agy', 'codex')):
                    return a

    def test_pedido_completo(self):
        ev = self._rodar()
        tipos = [e['tipo'] for e in ev]
        self.assertEqual(tipos[0], 'inicio')
        self.assertIn('texto', tipos)
        editou = [e for e in ev if e['tipo'] == 'editou']
        self.assertEqual(editou, [{'tipo': 'editou', 'c': 'main.tex', 'linha': 1, 'novo': False}])
        f = ev[-1]
        self.assertTrue(f['ok'])
        self.assertEqual(f['editados'], [{'c': 'main.tex', 'linha': 1}])
        self.assertEqual(f['negadas'], ['Bash'])
        self.assertEqual(f['agente'], 'claude')
        self.assertIn('são', (self.proj / 'main.tex').read_text(encoding='utf-8'))
        args = self._args('claude')
        self.assertIn('--strict-mcp-config', args)
        self.assertEqual(args[args.index('--tools') + 1], 'Read,Edit,Write,Glob,Grep')
        self.assertEqual(args[args.index('--model') + 1], 'haiku')

    def test_antigravity(self):
        ev = self._rodar('agy', modelo='gemini-3.8-flash-low')
        f = ev[-1]
        self.assertTrue(f['ok'], f)
        self.assertEqual(f['agente'], 'agy')
        self.assertEqual(f['sessao'], '379e7b2c-b851-48c0-baaf-6bf365baa578')
        self.assertEqual(f['editados'], [{'c': 'main.tex', 'linha': 2}])       # achado pela comparação com o disco
        self.assertEqual(f['negadas'], ['comandos de terminal'])
        passos = [(e['acao'], e['alvo']) for e in ev if e['tipo'] == 'ferramenta']
        self.assertEqual(passos[1:], [('Lendo', 'main.tex'), ('Editando', 'main.tex')])
        self.assertIn('Corrigi', ''.join(e['t'] for e in ev if e['tipo'] == 'texto'))
        args = self._args('agy')
        ajustes = json.loads(args[args.index('--settings') + 1])
        self.assertIn('command(*)', ajustes['permissions']['deny'])
        self.assertIn('read_url(*)', ajustes['permissions']['deny'])         # sem internet
        self.assertEqual(args[args.index('--mode') + 1], 'accept-edits')
        self.assertEqual(args[args.index('--model') + 1], 'gemini-3.8-flash-low')
        self.assertTrue(args[-1].startswith('--print=[Instruções do PhysicsTEX]'))

    def test_codex(self):
        ev = self._rodar('codex', modelo='')
        f = ev[-1]
        self.assertTrue(f['ok'], f)
        self.assertEqual(f['sessao'], '01a21eb0-781b-7660-857c-46fd47e252e2')
        self.assertEqual(f['editados'], [{'c': 'main.tex', 'linha': 1}])       # editou por comando: achado no disco
        self.assertIn('Troquei', f['texto'])
        passos = [(e['acao'], e['alvo']) for e in ev if e['tipo'] == 'ferramenta']
        self.assertEqual(passos[0], ('Buscando', "rg -n 'xão' main.tex"))
        args = self._args('codex')
        self.assertEqual(args[1:3], ['exec', '--json'])
        self.assertIn('sandbox_mode="workspace-write"', args)
        self.assertIn('sandbox_workspace_write.network_access=false', args)
        self.assertNotIn('-m', args)                                          # "Padrão": o modelo do config.toml
        self.assertEqual(args[-1], '-')

    def test_conversa_perdida_recomeca(self):
        for agente in ('claude', 'codex'):
            ev = self._rodar(agente, 'perdida')
            self.assertIn('aviso', [e['tipo'] for e in ev], agente)
            self.assertTrue(ev[-1]['ok'], agente)
        ev = self._rodar('agy', 'perdida')                                   # o agy recomeça sozinho e avisa
        self.assertIn('aviso', [e['tipo'] for e in ev])

    def test_estados(self):
        a = assistente.Assistente(lambda *x: None)
        e = a.estados()
        self.assertTrue(all(e[i]['instalado'] and e[i]['logado'] for i in assistente.ORDEM), e)
        self.assertEqual(e['codex']['conta'], 'conta do ChatGPT')
        self.assertEqual(assistente.agente('agy').modelos()[0], ['gemini-3.8-flash-low', 'Gemini 3.8 Flash (Low)'])
        os.environ['FALSO_LOGADO'] = '0'
        e = a.estados(forcar=True)
        self.assertFalse(any(e[i]['logado'] for i in assistente.ORDEM), e)

    def test_troca_de_agente_no_meio(self):
        n = Nucleo()
        n.cfg['compilar_ao_abrir'] = False
        n.rpc_abrir_projeto(str(self.proj))
        # conversa da 3.2 (só o Claude, com "sessao"): continua valendo
        n._gravar_projeto(n.projeto, {'assistente': {'sessao': 'antiga', 'mensagens': [{'pedido': 'oi', 'resposta': 'olá'}]}})
        conversa = n._conversa()
        self.assertEqual(conversa['sessoes'], {'claude': 'antiga'})
        self.assertEqual(conversa['mensagens'][0]['agente'], 'claude')

        def esperar():
            for _ in range(200):
                if not n.assistente.rodando() and len(n._conversa()['mensagens']) > total:
                    return
                time.sleep(0.05)
            self.fail('o agente não terminou')
        total = len(n._conversa()['mensagens'])
        n.rpc_assistente_enviar('corrija os acentos', agente='codex')
        esperar()
        pedidos = [l for l in Path(os.environ['FALSO_LOG']).read_text(encoding='utf-8').splitlines() if l.startswith('PEDIDO ')]
        enviado = json.loads(pedidos[-1][7:])
        self.assertIn('[Conversa até aqui neste projeto', enviado)          # o Codex não viu a conversa do Claude
        self.assertIn('Claude: olá', enviado)
        c = n._conversa()
        self.assertEqual(c['sessoes']['codex'], '01a21eb0-781b-7660-857c-46fd47e252e2')
        self.assertEqual(c['sessoes']['claude'], 'antiga')
        self.assertEqual(c['mensagens'][-1]['agente'], 'codex')
        n.rpc_assistente_nova()
        self.assertEqual(n._conversa(), {'sessoes': {}, 'mensagens': []})

    def test_fora_do_projeto_nao_conta(self):
        self.assertIsNone(assistente._rel('/etc/passwd', self.proj))
        self.assertEqual(assistente._rel(str(self.proj / 'a' / 'b.tex'), self.proj), 'a/b.tex')


@unittest.skipUnless(shutil.which('git'), 'sem git')
class TesteNuvem(unittest.TestCase):
    """GitHub e Google Drive de mentira: um repositório "bare" numa pasta e um serviço do rclone que é uma pasta."""

    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix='ptex-nuvem-'))
        self.g = lambda *a, cwd=None: subprocess.run(['git', *a], cwd=cwd, capture_output=True, text=True)
        self.remoto = self.tmp / 'remoto.git'
        self.g('init', '-q', '--bare', '-b', 'main', str(self.remoto))
        self.proj = self.tmp / 'Meu Projeto'
        self.proj.mkdir()
        (self.proj / 'main.tex').write_text('linha 1\nlinha 2\nlinha 3\n', encoding='utf-8')
        (self.proj / 'main.aux').write_text('aux', encoding='utf-8')
        (self.proj / 'main.pdf').write_text('pdf', encoding='utf-8')
        self.rclone_antigo = os.environ.get('RCLONE_CONFIG')
        (self.tmp / 'drive').mkdir()
        (self.tmp / 'rclone.conf').write_text('[nuvemfalsa]\ntype = alias\nremote = %s\n' % (self.tmp / 'drive'), encoding='utf-8')
        os.environ['RCLONE_CONFIG'] = str(self.tmp / 'rclone.conf')

    def tearDown(self):
        if self.rclone_antigo is None:
            os.environ.pop('RCLONE_CONFIG', None)
        else:
            os.environ['RCLONE_CONFIG'] = self.rclone_antigo
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_nome_e_previa(self):
        self.assertEqual(nuvem.nome_repositorio('ANOTAÇÕES PARA A DISSERTAÇÃO'), 'ANOTACOES-PARA-A-DISSERTACAO')
        self.assertEqual(nuvem.arquivos_locais(self.proj), [('novo', 'main.pdf'), ('novo', 'main.tex')])

    def test_git_enviar_trazer_e_conflito(self):
        info = nuvem.git_preparar(self.proj, url=str(self.remoto), incluir_pdf=False, principal='main.tex')
        self.assertEqual(info['enviados'], 2)                          # .gitignore e main.tex (sem .aux, sem o PDF)
        self.assertEqual(sorted(self.g('ls-tree', '-r', '--name-only', 'main', cwd=self.remoto).stdout.split()), ['.gitignore', 'main.tex'])
        (self.proj / 'main.tex').write_text('linha 1 editada\nlinha 2\nlinha 3\n', encoding='utf-8')
        self.assertEqual(nuvem.git_enviar(self.proj)['arquivos'], 1)
        self.assertEqual(nuvem.git_enviar(self.proj)['texto'], 'Nada novo para enviar.')
        outro = self.tmp / 'outro'
        self.g('clone', '-q', str(self.remoto), str(outro))
        (outro / 'main.tex').write_text('linha 1 editada\nlinha 2\nlinha 3 do outro\n', encoding='utf-8')
        self.g('commit', '-qam', 'outro', cwd=outro)
        self.g('push', '-q', cwd=outro)
        r = nuvem.git_verificar(self.proj)                             # ao abrir: limpo e atrasado, avança sozinho
        self.assertEqual(r['trouxe']['mudados'], ['main.tex'])
        self.assertIn('do outro', (self.proj / 'main.tex').read_text(encoding='utf-8'))
        (outro / 'main.tex').write_text('CONFLITO A\nlinha 2\nlinha 3 do outro\n', encoding='utf-8')
        self.g('commit', '-qam', 'o2', cwd=outro)
        self.g('push', '-q', cwd=outro)
        (self.proj / 'main.tex').write_text('CONFLITO B\nlinha 2\nlinha 3 do outro\n', encoding='utf-8')
        with self.assertRaises(RuntimeError):
            nuvem.git_enviar(self.proj)
        self.assertTrue((self.proj / 'main.tex').read_text(encoding='utf-8').startswith('CONFLITO B'))   # nada perdido

    def test_pdf_compilado_nao_trava_o_trazer(self):
        nuvem.git_preparar(self.proj, url=str(self.remoto), incluir_pdf=True, principal='main.tex')
        outro = self.tmp / 'outro'
        self.g('clone', '-q', str(self.remoto), str(outro))
        (outro / 'main.tex').write_text('nova\n', encoding='utf-8')
        self.g('commit', '-qam', 'outro', cwd=outro)
        self.g('push', '-q', cwd=outro)
        (self.proj / 'main.pdf').write_text('pdf recompilado', encoding='utf-8')      # o PDF compilado mudou aqui
        self.assertTrue(nuvem.git_verificar(self.proj)['trouxe'])
        self.assertEqual((self.proj / 'main.tex').read_text(encoding='utf-8'), 'nova\n')

    @unittest.skipUnless(shutil.which('rclone'), 'sem rclone')
    def test_rclone(self):
        dest = {'tipo': 'rclone', 'remoto': 'nuvemfalsa', 'pasta': 'PhysicsTEX/Meu Projeto'}
        self.assertEqual(sorted(nuvem.rclone_planejar(self.proj, dest, None)['enviar']), ['main.pdf', 'main.tex'])
        self.assertFalse((self.tmp / 'drive' / 'PhysicsTEX').exists())   # planejar não envia nada
        self.assertEqual(nuvem.rclone_sincronizar(self.proj, dest)['arquivos'], 2)
        self.assertEqual(nuvem.rclone_sincronizar(self.proj, dest)['arquivos'], 0)
        lá = self.tmp / 'drive' / 'PhysicsTEX' / 'Meu Projeto' / 'main.tex'
        lá.write_text('mudado na nuvem\n', encoding='utf-8')
        os.utime(lá, (2e9, 2e9))
        self.assertEqual(nuvem.rclone_trazer(self.proj, dest)['arquivos'], 1)
        self.assertEqual((self.proj / 'main.tex').read_text(encoding='utf-8'), 'mudado na nuvem\n')
        self.assertEqual([x['nome'] for x in nuvem.rclone_listar('nuvemfalsa')], ['Meu Projeto'])
        (self.tmp / 'baixados').mkdir()
        caminho, d = nuvem.baixar({'tipo': 'rclone', 'remoto': 'nuvemfalsa', 'nome': 'Meu Projeto'}, self.tmp / 'baixados')
        self.assertEqual(sorted(x for x in os.listdir(caminho) if not x.startswith('.')), ['main.pdf', 'main.tex'])   # + .physicstex (a ligação)
        self.assertTrue(d['confirmado'])

    def test_envio_automatico_agendado(self):
        nuvem.git_preparar(self.proj, url=str(self.remoto), incluir_pdf=False, principal='main.tex')
        dados = {'nuvem': {'destinos': [{'tipo': 'git', 'url': str(self.remoto), 'confirmado': True}]}}
        eventos = []
        n = nuvem.Nuvem(lambda nome, d: eventos.append(d), lambda p: dados, lambda p, mud: dados.update(mud))
        antigo, nuvem.ESPERA_AUTO = nuvem.ESPERA_AUTO, 0.3
        try:
            (self.proj / 'main.tex').write_text('salvo\n', encoding='utf-8')
            self.assertTrue(n.agendar(self.proj))
            for _ in range(60):
                if any(e.get('estado') == 'ok' for e in eventos):
                    break
                time.sleep(0.1)
        finally:
            nuvem.ESPERA_AUTO = antigo
        ok = [e for e in eventos if e.get('estado') == 'ok']
        self.assertEqual(ok[0]['motivo'], 'automático')
        self.assertEqual(dados['nuvem']['historico'][-1]['texto'], '1 arquivo enviado')


@unittest.skipUnless(shutil.which('rclone'), 'precisa do rclone')
class TesteConexao(unittest.TestCase):
    """Entrar nas contas sem terminal (3.5), com gh e rclone falsos: nada vai para o GitHub, o Google, a Microsoft ou o
    Dropbox, e a configuração do rclone é um arquivo temporário."""

    VARS = ('PATH', 'RCLONE_REAL', 'RCLONE_CONFIG', 'GH_FALSO', 'FALSO_ESPERA', 'FALSO_LOG', 'FALSO_RECUSAR')

    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(dir=TMP))
        bin_ = self.tmp / 'bin'
        bin_.mkdir()
        real = shutil.which('rclone')
        for nome, arq in (('gh', 'gh_falso.py'), ('rclone', 'rclone_falso.py')):
            shutil.copy(AQUI / 'tests' / arq, bin_ / nome)
            (bin_ / nome).chmod(0o755)
        self.antes = {k: os.environ.get(k) for k in self.VARS}
        os.environ.update(PATH=str(bin_) + os.pathsep + os.environ['PATH'], RCLONE_REAL=real, RCLONE_CONFIG=str(self.tmp / 'rclone.conf'),
                          GH_FALSO=str(self.tmp / 'gh'), FALSO_ESPERA='0.3', FALSO_LOG=str(self.tmp / 'log'))
        os.environ.pop('FALSO_RECUSAR', None)

    def tearDown(self):
        for k, v in self.antes.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v

    def _conectar(self, qual, cancelar_em=None, **kw):
        eventos, fim, abertos = [], threading.Event(), []
        c = nuvem.Conexao(lambda _n, d: (eventos.append(d), d.get('passo') in ('ok', 'erro', 'cancelado') and fim.set()), abertos.append,
                          registro=self.tmp / 'conexoes.log')
        self.ultima = c
        c.iniciar(qual, **kw)
        if cancelar_em:
            for _ in range(200):
                if any(e.get('passo') == cancelar_em for e in eventos):
                    break
                time.sleep(0.05)
            c.cancelar()
        self.assertTrue(fim.wait(40), eventos)
        return [{k: v for k, v in e.items() if k != 'estado'} for e in eventos], abertos

    def _remotos(self):
        r = subprocess.run([os.environ['RCLONE_REAL'], 'config', 'dump'], capture_output=True, text=True)
        return json.loads(r.stdout or '{}')

    def test_dropbox(self):
        ev, abertos = self._conectar('dropbox')
        self.assertEqual([e['passo'] for e in ev], ['navegador', 'terminando', 'ok'])
        self.assertNotIn('access_token', (self.tmp / 'conexoes.log').read_text())
        self.assertEqual(abertos, ['http://127.0.0.1:53682/auth?state=teste-falso'])
        self.assertEqual([(s['nome'], s['tipo'], s['nosso']) for s in nuvem.servicos_rclone()], [('physicstex-dropbox', 'dropbox', True)])
        nuvem.desconectar('physicstex-dropbox')
        self.assertEqual(nuvem.servicos_rclone(), [])
        with self.assertRaises(PermissionError):
            nuvem.desconectar('gdrive')                               # um serviço do usuário, configurado fora do app

    def test_drive_com_escopo_e_id_proprio(self):
        ev, _ = self._conectar('drive')                               # o aviso do ID compartilhado é respondido sozinho
        self.assertEqual(ev[-1]['passo'], 'ok', ev)
        c = self._remotos()['physicstex-drive']
        self.assertEqual((c['scope'], bool(c.get('token')), c.get('client_id')), ('drive', True, None))
        ev, _ = self._conectar('drive', client_id='123456789-abc.apps.googleusercontent.com', client_secret='segredo-123')
        self.assertEqual(ev[-1]['passo'], 'ok', ev)
        self.assertEqual(self._remotos()['physicstex-drive']['client_id'], '123456789-abc.apps.googleusercontent.com')
        self.assertTrue(nuvem.servicos_rclone()[0]['id_proprio'])

    def test_cancelar_ou_recusar_nao_deixa_sobra(self):
        os.environ['FALSO_ESPERA'] = '8'
        ev, _ = self._conectar('onedrive', cancelar_em='navegador')
        self.assertEqual(ev[-1]['passo'], 'cancelado')
        self.assertNotIn('physicstex-onedrive', self._remotos())
        log = (self.tmp / 'log').read_text()
        self.assertIn('"config", "create", "physicstex-onedrive", "onedrive", "disable_site_permission=true"', log)   # sem Sites.Read.All
        os.environ.update(FALSO_ESPERA='0.2', FALSO_RECUSAR='1')
        ev, _ = self._conectar('dropbox')
        self.assertEqual(ev[-1]['passo'], 'erro')
        self.assertIn('recusada', ev[-1]['texto'])
        self.assertIn('access_denied', ev[-1]['texto'])
        self.assertEqual(self.ultima.situacao()['erros'], {'dropbox': ev[-1]['texto']})     # fica no cartão até tentar de novo
        self.assertNotIn('physicstex-dropbox', self._remotos())
        registro = (self.tmp / 'conexoes.log').read_text()
        self.assertIn('[dropbox] erro: A autorização não terminou', registro)
        self.assertIn('pergunta config_token', registro)
        self.assertNotIn('access_token', registro)                     # o token nunca vai para o registro

    def test_onedrive_tenta_as_unidades(self):
        # como na conta dele (2026-11-27): a primeira unidade da lista não abre ("ObjectHandle is Invalid")
        os.environ.update(FALSO_ONEDRIVE='1', FALSO_UNIDADES='b!ruim1|Pacotes (personal),b!boa|OneDrive (personal),b!ruim2|ODCMetadataArchive (personal)',
                          FALSO_UNIDADES_OK='b!boa')
        try:
            ev, _ = self._conectar('onedrive')
            self.assertEqual(ev[-1]['passo'], 'ok', ev)
            self.assertIn('physicstex-onedrive', self._remotos())
            registro = (self.tmp / 'conexoes.log').read_text()
            self.assertIn('unidades: OneDrive (personal) [b!boa…]', registro)          # a principal vai primeiro
            self.assertNotIn('não abriu', registro)
            # nenhuma abre, menos a última: tenta uma por uma e conecta na que abre
            nuvem.desconectar('physicstex-onedrive')
            os.environ.update(FALSO_UNIDADES='b!a|Arquivos (business),b!b|Outra (business),b!c|Minha (business)', FALSO_UNIDADES_OK='b!b')
            ev, _ = self._conectar('onedrive')
            self.assertEqual(ev[-1]['passo'], 'ok', ev)
            registro = (self.tmp / 'conexoes.log').read_text()
            self.assertEqual(registro.count('não abriu'), 2)
            # nenhuma abre (nem depois de abrir o OneDrive no navegador): desiste no fim da espera, dizendo quais tentou
            nuvem.desconectar('physicstex-onedrive')
            os.environ['FALSO_UNIDADES_OK'] = ''
            nuvem.Conexao.INTERVALO, nuvem.Conexao.ESPERA_CRIAR = 0.2, 1
            ev, abertos = self._conectar('onedrive')
            self.assertEqual(ev[-1]['passo'], 'erro')
            self.assertIn('criar', [e['passo'] for e in ev])
            self.assertEqual(abertos[-1], 'https://www.office.com/launch/onedrive')       # conta de instituição
            self.assertIn('não ficou pronto', ev[-1]['texto'])
            self.assertIn('nenhuma das 3 unidades', ev[-1]['texto'])
            self.assertNotIn('physicstex-onedrive', self._remotos())
        finally:
            nuvem.Conexao.INTERVALO, nuvem.Conexao.ESPERA_CRIAR = 6, 300
            for k in ('FALSO_ONEDRIVE', 'FALSO_UNIDADES', 'FALSO_UNIDADES_OK'):
                os.environ.pop(k, None)

    def test_onedrive_nunca_aberto(self):
        # o caso dele: a conta nunca usou o OneDrive. A unidade aparece na lista, mas não abre ("ObjectHandle is Invalid")
        # até alguém abrir o OneDrive no navegador; o app abre, espera e continua sozinho, sem pedir login de novo.
        pronto = self.tmp / 'onedrive-aberto'
        os.environ.update(FALSO_ONEDRIVE='1', FALSO_UNIDADES='b!86xH|OneDrive (personal)', FALSO_UNIDADES_OK='',
                          FALSO_PRONTO=str(pronto), FALSO_UNIDADES_DEPOIS='b!nova|OneDrive (personal)')
        antes = (nuvem.Conexao.INTERVALO, nuvem.Conexao.ESPERA_CRIAR)
        nuvem.Conexao.INTERVALO, nuvem.Conexao.ESPERA_CRIAR = 0.3, 20
        try:
            eventos, fim, abertos = [], threading.Event(), []

            def abrir(url):                           # "abrir o OneDrive": daqui a 1 s a Microsoft o terá criado
                abertos.append(url)
                if 'onedrive.live.com' in url:
                    threading.Timer(1, pronto.touch).start()
            c = nuvem.Conexao(lambda _n, d: (eventos.append(d), d.get('passo') in ('ok', 'erro', 'cancelado') and fim.set()), abrir,
                              registro=self.tmp / 'conexoes.log')
            c.iniciar('onedrive')
            self.assertTrue(fim.wait(30), eventos)
            self.assertEqual([e['passo'] for e in eventos], ['navegador', 'terminando', 'criar', 'terminando', 'ok'])
            self.assertEqual(abertos[-1], 'https://onedrive.live.com/')
            self.assertEqual(self._remotos()['physicstex-onedrive'].get('token') is not None, True)
            self.assertIn('o OneDrive ficou pronto na tentativa', (self.tmp / 'conexoes.log').read_text())
            # sem abrir o OneDrive: desiste no fim da espera, com a explicação e sem sobra
            nuvem.desconectar('physicstex-onedrive')
            pronto.unlink()
            nuvem.Conexao.ESPERA_CRIAR = 2
            eventos.clear(); fim.clear()
            c2 = nuvem.Conexao(lambda _n, d: (eventos.append(d), d.get('passo') in ('ok', 'erro', 'cancelado') and fim.set()), lambda u: None)
            c2.iniciar('onedrive')
            self.assertTrue(fim.wait(30), eventos)
            self.assertEqual(eventos[-1]['passo'], 'erro')
            self.assertIn('não ficou pronto', eventos[-1]['texto'])
            self.assertNotIn('physicstex-onedrive', self._remotos())
        finally:
            nuvem.Conexao.INTERVALO, nuvem.Conexao.ESPERA_CRIAR = antes
            for k in ('FALSO_ONEDRIVE', 'FALSO_UNIDADES', 'FALSO_UNIDADES_OK', 'FALSO_PRONTO', 'FALSO_UNIDADES_DEPOIS'):
                os.environ.pop(k, None)

    def test_explicar(self):
        e = nuvem.explicar_conexao
        self.assertIn('aprovação do administrador', e('A autorização não terminou: AADSTS65001: The user or administrator has not consented'))
        self.assertIn('nenhuma unidade', e('O rclone respondeu: Failed to query available drives: 401. Enter the drive ID manually instead'))
        self.assertIn('porta 53682', e('listen tcp 127.0.0.1:53682: bind: address already in use'))
        self.assertEqual(e('outra coisa'), 'outra coisa')

    def test_servico_pela_metade_nao_conta(self):
        subprocess.run(['rclone', 'config', 'create', 'metade', 'dropbox', '--non-interactive'], capture_output=True, text=True)
        self.assertIn('metade', self._remotos())
        self.assertEqual(nuvem.servicos_rclone(), [])

    def test_github(self):
        ev, abertos = self._conectar('github')
        self.assertEqual(ev[0], {'passo': 'codigo', 'codigo': 'ABCD-1234', 'url': 'https://github.com/login/device', 'servico': 'github'})
        self.assertEqual(ev[-1]['passo'], 'ok')
        self.assertEqual(abertos, [])                                # a página abre o GitHub depois de copiar o código
        self.assertEqual(nuvem.conta_github(), 'ana-souza')
        self.assertIn('["gh", "auth", "setup-git"]', (self.tmp / 'log').read_text())


class TesteEstrutura(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix='ptex-estrutura-'))
        (self.tmp / 'cap').mkdir()
        (self.tmp / 'main.tex').write_text('\\documentclass{report}\n% \\section{comentada}\n\\begin{document}\n\\input{cap/um}\n\\input{cap/dois}\n\\end{document}\n', encoding='utf-8')
        (self.tmp / 'cap' / 'um.tex').write_text(
            '\\chapter{Introdução}\\label{cap:intro}\nVer \\ref{fig:a} e \\eqref{eq:falta}.\n'
            '\\section{\\textbf{Motivação}}\\label{sec:m}\nTexto.\n\n'
            '\\section{Objetivos}\n\\begin{equation}E=mc^2\\label{eq:e}\\end{equation}\n\\subsection{Detalhe}\nMais.\n', encoding='utf-8')
        (self.tmp / 'cap' / 'dois.tex').write_text(
            '\\chapter{Métodos}\n\\begin{figure}\\caption{Uma figura}\\label{fig:a}\\end{figure}\n'
            '\\begin{figure}\\caption{Esquecida}\\label{fig:b}\\end{figure}\n\\section{Análise}\\label{sec:m}\nFim.\n', encoding='utf-8')

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_ler_e_problemas(self):
        nos, rot, refs = estrutura.ler(self.tmp, self.tmp / 'main.tex')
        secoes = [(n['comando'], n['titulo'], n['c']) for n in nos if n['tipo'] == 'secao']
        self.assertEqual(secoes[:3], [('chapter', 'Introdução', 'cap/um.tex'), ('section', 'Motivação', 'cap/um.tex'), ('section', 'Objetivos', 'cap/um.tex')])
        self.assertNotIn('comentada', [t for _, t, _ in secoes])
        figs = [(n['legenda'], n['rotulo']) for n in nos if n['tipo'] == 'figura']
        self.assertEqual(figs, [('Uma figura', 'fig:a'), ('Esquecida', 'fig:b')])
        self.assertEqual([n['rotulo'] for n in nos if n['tipo'] == 'equacao'], ['eq:e'])
        pr = estrutura.problemas(rot, refs, nos)
        self.assertEqual([r['nome'] for r in pr['quebradas']], ['eq:falta'])
        self.assertEqual([r['nome'] for r in pr['repetidos']], ['sec:m'])
        self.assertEqual([n['rotulo'] for n in pr['sem_citacao']], ['fig:b'])
        objetivos = next(n for n in nos if n.get('titulo') == 'Objetivos')
        self.assertEqual((objetivos['linha'], objetivos['fim']), (6, 10))      # até o fim do arquivo (com a subseção)

    def test_numeros_do_aux(self):
        aux = self.tmp / 'main.aux'
        aux.write_text('\\newlabel{fig:a}{{2.1}{5}{Uma figura}{figure.2.1}{}}\n'
                       '\\@writefile{toc}{\\contentsline {chapter}{\\numberline {1}Introdução}{2}{chapter.1}\\protected@file@percent }\n'
                       '\\@writefile{toc}{\\contentsline {section}{\\numberline {1.1}\\textbf {Motivação}}{2}{section.1.1}\\protected@file@percent }\n',
                       encoding='utf-8')
        nos, _, _ = estrutura.ler(self.tmp, self.tmp / 'main.tex')
        rot, toc = estrutura.ler_aux(self.tmp, aux)
        self.assertEqual(toc, [(1, '1', '2'), (2, '1.1', '2')])
        estrutura.anotar_numeros(nos, rot, toc)
        self.assertEqual([(n.get('numero'), n.get('pagina')) for n in nos if n['tipo'] == 'secao'][:2], [('1', '2'), ('1.1', '2')])
        self.assertEqual(next(n for n in nos if n.get('rotulo') == 'fig:a')['numero'], '2.1')

    def test_revisao_guarda_pedido_e_estado(self):
        itens = revisao.limpar_itens([{'id': 'a', 'tipo': 'nota', 'pagina': 0, 'x': 1, 'y': 2, 'texto': 'oi', 'estado': 'feito', 'motivo': '', 'instrucao': 'mais curto'},
                                      {'id': 'b', 'tipo': 'nota', 'pagina': 0, 'x': 1, 'y': 2, 'texto': 'x', 'estado': 'qualquer'}])
        self.assertEqual((itens[0]['estado'], itens[0]['instrucao']), ('feito', 'mais curto'))
        self.assertNotIn('estado', itens[1])

class TesteTempo(unittest.TestCase):
    def test_tempo_dedicado_soma_e_sobrevive_a_reabrir(self):
        tmp = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, tmp, True)
        velho = {k: os.environ.get(k) for k in ('PHYSICSTEX_CONFIG', 'PHYSICSTEX_CACHE')}
        os.environ['PHYSICSTEX_CONFIG'], os.environ['PHYSICSTEX_CACHE'] = str(tmp / 'cfg'), str(tmp / 'cache')
        self.addCleanup(lambda: [os.environ.pop(k, None) if v is None else os.environ.__setitem__(k, v) for k, v in velho.items()])
        proj = tmp / 'proj'
        proj.mkdir()
        (proj / 'main.tex').write_text('\\documentclass{article}\\begin{document}x\\end{document}\n', encoding='utf-8')
        n = Nucleo()
        n.cfg['compilar_ao_abrir'] = False
        n.rpc_abrir_projeto(str(proj))
        self.assertEqual(n.rpc_tempo(90), 90)
        self.assertEqual(n.rpc_tempo(30), 120)
        n.rpc_abrir_projeto(str(proj))                                   # reabrir não zera
        n.rpc_adicionar_projeto(str(proj))                               # registrar de novo também não
        self.assertEqual(n.rpc_projetos()[0]['tempo'], 120)
        self.assertEqual(n.rpc_tempo(99999), 120 + 3600)                 # um envio nunca passa de 1 h


class TesteTutorial(unittest.TestCase):
    def test_projeto_do_tutorial_so_para_olhar(self):
        tmp = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, tmp, True)
        velho = {k: os.environ.get(k) for k in ('PHYSICSTEX_CONFIG', 'PHYSICSTEX_CACHE')}
        os.environ['PHYSICSTEX_CONFIG'], os.environ['PHYSICSTEX_CACHE'] = str(tmp / 'cfg'), str(tmp / 'cache')
        self.addCleanup(lambda: [os.environ.pop(k, None) if v is None else os.environ.__setitem__(k, v) for k, v in velho.items()])
        n = Nucleo()
        n.cfg['compilar_ao_abrir'] = False
        self.assertEqual(n.cfg['tutorial_estado'], 'pendente')          # primeira vez: aparece na tela inicial
        caminho = n.rpc_tutorial_preparar()['caminho']
        self.assertTrue((Path(caminho) / 'main.tex').is_file())
        r = n.rpc_abrir_projeto(caminho)
        self.assertTrue(r['somente_leitura'])
        self.assertEqual(n.cfg.get('projetos'), [])                        # não entra na lista de projetos
        with self.assertRaises(LookupError):
            n.rpc_salvar([{'c': 'main.tex', 'texto': 'x'}])
        with self.assertRaises(LookupError):
            n.rpc_criar('novo.tex')
        n.rpc_salvar([], compilar=None)                                     # salvar sem mudanças (só compilar) pode
        n.rpc_fechar_projeto()


PDF_MINIMO = (b'%PDF-1.4\n1 0 obj <</Type/Catalog/Pages 2 0 R>> endobj\n2 0 obj <</Type/Pages/Kids[3 0 R]/Count 1>> endobj\n'
              b'3 0 obj <</Type/Page/Parent 2 0 R/MediaBox[0 0 300 300]>> endobj\ntrailer <</Root 1 0 R>>\n%%EOF\n')
PNG_1X1 = ('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==')


class TesteLeitura(unittest.TestCase):
    """Modo leitura (3.4): um PDF qualquer, sem projeto, com marcas, perguntas e as respostas dos agentes."""

    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(dir=TMP))
        self.pdf = self.tmp / 'artigo.pdf'
        self.pdf.write_bytes(PDF_MINIMO)

    def test_identifica_pelo_conteudo(self):
        from physicstex import leitura
        r = leitura.abrir(self.pdf)
        revisao.salvar_itens(r['pasta'], [{'id': 'n', 'tipo': 'nota', 'pagina': 0, 'x': 10, 'y': 200, 'texto': 'por quê?', 'rotulo': 'M1'}])
        outro = self.tmp / 'sub' / 'renomeado.pdf'
        outro.parent.mkdir()
        shutil.copy(self.pdf, outro)
        r2 = leitura.abrir(outro)                                  # renomeado e movido: as marcas voltam
        self.assertEqual(r2['chave'], r['chave'])
        self.assertEqual(r2['nome'], 'artigo')                     # o nome da primeira vez fica
        self.assertEqual(r2['caminho'], str(outro.resolve()))      # o caminho é o mais recente
        self.assertEqual(leitura.resumo(r['chave'])['marcas'], 1)
        self.assertTrue((Path(r['pasta']) / 'documento.pdf').is_file())     # o que o agente lê
        (self.tmp / 'falso.pdf').write_text('não sou PDF')
        with self.assertRaises(ValueError):
            leitura.abrir(self.tmp / 'falso.pdf')
        with self.assertRaises(ValueError):
            leitura.pasta('../../etc')

    def test_itens_com_resposta(self):
        itens = revisao.limpar_itens([
            {'id': 'a', 'tipo': 'nota', 'pagina': 0, 'x': 1, 'y': 2, 'texto': 'q', 'rotulo': 'M3', 'estado': 'respondida',
             'agente': 'codex', 'resposta': 'r', 'instrucao': 'i'},
            {'id': 'b', 'tipo': 'nota', 'pagina': 0, 'x': 1, 'y': 2, 'texto': 'q', 'rotulo': 'X1', 'estado': 'outro', 'agente': 'gpt'},
        ])
        self.assertEqual({k: itens[0][k] for k in ('rotulo', 'estado', 'agente', 'resposta', 'instrucao')},
                         {'rotulo': 'M3', 'estado': 'respondida', 'agente': 'codex', 'resposta': 'r', 'instrucao': 'i'})
        self.assertFalse({'rotulo', 'estado', 'agente'} & set(itens[1]))

    def test_recortes_e_destino(self):
        from physicstex import leitura
        r = leitura.abrir(self.pdf)
        feitos = leitura.gravar_recortes(r['chave'], {'M1': 'data:image/png;base64,' + PNG_1X1, 'M2': 'bm90IHBuZw==', '../x': PNG_1X1})
        self.assertEqual(feitos, ['marcas/M1.png'])
        self.assertEqual(leitura.destino_exportar(r['chave']), self.tmp / 'artigo — anotado.pdf')
        self.tmp.chmod(0o555)                                      # pasta do original sem escrita: vai para Documentos (ou a casa)
        try:
            self.assertNotEqual(leitura.destino_exportar(r['chave']).parent, self.tmp)
        finally:
            self.tmp.chmod(0o755)

    def test_nucleo(self):
        from physicstex import leitura
        n = Nucleo()
        self.assertEqual(Nucleo._alvo(str(self.pdf)), {'leitura': str(self.pdf.resolve())})
        r = n.rpc_leitura_abrir(str(self.pdf))
        self.assertTrue(r['revisao']['existe'])
        self.assertIsNone(r['posicao'])
        self.assertEqual(n.caminho_revisao(), leitura.pasta(r['chave']) / '.physicstex' / 'revisao' / 'original.pdf')
        self.assertEqual(n._alvo_agente(), (leitura.pasta(r['chave']), 'leitura'))
        n.rpc_revisao_anotacoes([{'id': 'm', 'tipo': 'marca', 'pagina': 0, 'quads': [[10, 10, 90, 20]], 'texto': 'x', 'rotulo': 'M1',
                                  'resposta': 'ok', 'agente': 'claude', 'estado': 'respondida'},
                                 {'id': 'n', 'tipo': 'nota', 'pagina': 0, 'x': 10, 'y': 200, 'texto': 'e isto?', 'rotulo': 'M2'}])
        n.rpc_leitura_posicao({'topo': 420, 'zoom': 1.5})
        lst = n.rpc_leituras()
        self.assertEqual([(x['nome'], x['marcas'], x['respondidas']) for x in lst], [('artigo', 2, 1)])
        self.assertEqual(n.rpc_iniciar()['leituras'][0]['chave'], r['chave'])
        r2 = n.rpc_leitura_abrir_chave(r['chave'])
        self.assertEqual(r2['posicao'], {'topo': 420.0, 'zoom': 1.5})
        self.assertEqual(len(r2['revisao']['itens']), 2)
        proj = projeto({'main.tex': '\\documentclass{article}\\begin{document}x\\end{document}\n'})
        n.rpc_abrir_projeto(str(proj))                            # abrir um projeto sai da leitura
        self.assertIsNone(n.leitura)
        self.assertEqual(n._alvo_agente(), (proj.resolve(), 'projeto'))
        n.rpc_leitura_esquecer(r['chave'])
        self.assertEqual(n.rpc_leituras(), [])
        self.assertFalse(leitura.pasta(r['chave']).exists())

    def test_agentes_so_leem(self):
        c = assistente.AGENTES['claude'].argumentos('claude', 'oi', None, '', False, 'leitura', ['marcas/M1.png'])[0]
        self.assertEqual(c[c.index('--tools') + 1], 'Read,Glob,Grep')
        self.assertIn('modo leitura', c[c.index('--append-system-prompt') + 1])
        c = assistente.AGENTES['claude'].argumentos('claude', 'oi', None, '', False)[0]
        self.assertEqual(c[c.index('--tools') + 1], 'Read,Edit,Write,Glob,Grep')
        g = assistente.AGENTES['agy'].argumentos('agy', 'oi', None, '', False, 'leitura')[0]
        self.assertIn('write_file(*)', json.loads(g[g.index('--settings') + 1])['permissions']['deny'])
        self.assertIn('modo leitura', g[-1])
        g = assistente.AGENTES['agy'].argumentos('agy', 'oi', None, '', False)[0]
        self.assertNotIn('write_file(*)', json.loads(g[g.index('--settings') + 1])['permissions']['deny'])
        x, entrada = assistente.AGENTES['codex'].argumentos('codex', 'oi', 'sessao-1', '', False, 'leitura', ['marcas/M1.png', 'marcas/M2.png'])
        self.assertEqual(x[1:8], ['exec', 'resume', '-i', 'marcas/M1.png', '-i', 'marcas/M2.png', '--json'])   # imagens antes das opções
        self.assertIn('sandbox_mode="read-only"', x)
        self.assertEqual(x[-2:], ['sessao-1', '-'])
        x = assistente.AGENTES['codex'].argumentos('codex', 'oi', None, '', False)[0]
        self.assertIn('sandbox_mode="workspace-write"', x)

    def test_pergunta_ao_claude(self):
        bin_ = self.tmp / 'bin'
        bin_.mkdir()
        shutil.copy(AQUI / 'tests' / 'claude_falso.py', bin_ / 'claude')
        (bin_ / 'claude').chmod(0o755)
        caminho, log = os.environ['PATH'], self.tmp / 'log'
        os.environ['PATH'] = str(bin_) + os.pathsep + caminho
        os.environ['FALSO_LOG'] = str(log)
        try:
            n = Nucleo()
            n.cfg['agente_padrao'] = 'claude'
            r = n.rpc_leitura_abrir(str(self.pdf))
            from physicstex import leitura
            leitura.gravar_recortes(r['chave'], {'M1': PNG_1X1})
            n.rpc_assistente_enviar('Dúvida M1', '[Dúvidas de leitura, enviadas pelo PhysicsTEX]\nM1 · nota na página 1\nPergunta: "?"',
                                    'claude', ['marcas/M1.png', '../../x.png'])
            for _ in range(200):
                if not n.assistente.rodando() and n._conversa(Path(r['pasta']))['mensagens']:
                    break
                time.sleep(0.05)
            msgs = n.rpc_assistente_estado('claude')['mensagens']
            self.assertEqual(len(msgs), 1)
            self.assertIn('### M1', msgs[0]['resposta'])
            self.assertEqual(msgs[0]['editados'], [])
            args = json.loads(next(l for l in log.read_text(encoding='utf-8').splitlines() if l.startswith('[')))
            self.assertEqual(args[args.index('--tools') + 1], 'Read,Glob,Grep')
            self.assertFalse((Path(r['pasta']) / 'main.tex').exists())
        finally:
            os.environ['PATH'] = caminho

    @unittest.skipUnless(QPDF_OK and shutil.which('pdflatex') and shutil.which('pdftotext'), 'precisa de qpdf funcionando, pdflatex e pdftotext')
    def test_pdf_anotado_com_formulas(self):
        doc = self.tmp / 'b.tex'
        doc.write_text('\\documentclass{article}\\begin{document}A equa\\c{c}\\~ao de Schr\\"odinger.\\end{document}\n', encoding='utf-8')
        subprocess.run(['pdflatex', '-interaction=nonstopmode', 'b.tex'], cwd=self.tmp, capture_output=True, timeout=120)
        n = Nucleo()
        n.rpc_leitura_abrir(str(self.tmp / 'b.pdf'))
        base = {'id': 'm', 'tipo': 'marca', 'pagina': 0, 'quads': [[100, 650, 200, 660]], 'texto': 'Schrödinger', 'rotulo': 'M1',
                'agente': 'claude', 'estado': 'respondida', 'instrucao': 'o que é?'}
        for resposta, esperado, nao in (('É **a lei** de evolução: $i\\hbar\\,\\partial_t\\psi = \\hat H\\psi$.', 'a lei', '\\psi'),
                                         ('Fórmula quebrada: $\\comandoquenaoexiste x$.', '\\comandoquenaoexiste', None)):
            n.rpc_revisao_anotacoes([dict(base, resposta=resposta)])
            r = n.rpc_revisao_salvar()
            self.assertEqual(r['c'], str(self.tmp / 'b — anotado.pdf'))
            texto = subprocess.run(['pdftotext', '-f', '2', '-l', '2', r['c'], '-'], capture_output=True, text=True).stdout
            self.assertIn('Anotações e respostas', texto)
            self.assertIn('Resposta (Claude)', texto)
            self.assertIn(esperado, texto)
            if nao:
                self.assertNotIn(nao, texto)                       # a fórmula virou fórmula (não código)
            else:
                self.assertIn('código', texto)                     # não compilou: tudo como texto, com o aviso


class TesteRevisao(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.tmp, True)

    def test_limpar_itens(self):
        from physicstex import revisao
        itens = revisao.limpar_itens([
            {'id': 'a', 'tipo': 'caneta', 'pagina': 0, 'cor': '#FF0000', 'pontos': [[1, 2], [3, 4]]},
            {'id': 'b', 'tipo': 'caneta', 'pagina': 0, 'pontos': [[1, 2]]},                      # um ponto só: sai
            {'id': 'c', 'tipo': 'nota', 'pagina': 1, 'x': 10, 'y': 20, 'texto': '   '},           # nota vazia: sai
            {'id': 'd', 'tipo': 'marca', 'pagina': 2, 'cor': 'red', 'quads': [[0, 0, 5, 5]], 'texto': 'oi'},
            {'id': 'e', 'tipo': 'script', 'pagina': 0},
            {'id': 't1', 'tipo': 'texto', 'pagina': 0, 'x': 50, 'y': 700, 'largura': 140, 'altura': 42, 'tamanho': 14, 'caixa': True, 'texto': 'Caixa redimensionada'},
        ])
        self.assertEqual([i['id'] for i in itens], ['a', 'd', 't1'])
        self.assertEqual(itens[0]['cor'], '#ff0000')
        self.assertEqual(itens[1]['cor'], '#ffd43b')               # cor inválida vira a padrão
        self.assertTrue(itens[2]['caixa'])
        self.assertEqual(itens[2]['largura'], 140)
        self.assertEqual(itens[2]['altura'], 42)
        self.assertEqual(itens[2]['tamanho'], 14)
        linhas = revisao._quebrar_texto_pdf('Um texto bem comprido para quebrar dentro da caixa estreita', 80, 11)
        self.assertGreater(len(linhas), 2)
        self.assertEqual(' '.join(linhas), 'Um texto bem comprido para quebrar dentro da caixa estreita')

    @unittest.skipUnless(QPDF_OK and shutil.which('pdflatex'), 'precisa de qpdf funcionando e pdflatex')
    def test_criar_e_exportar(self):
        from physicstex import revisao
        doc = self.tmp / 'a.tex'
        doc.write_text('\\documentclass{article}\\begin{document}Ol\\\'a mundo, texto para revisar.\\end{document}\n', encoding='utf-8')
        subprocess.run(['pdflatex', '-interaction=nonstopmode', 'a.tex'], cwd=self.tmp, capture_output=True, timeout=120)
        info = revisao.criar(self.tmp, 'a.tex', self.tmp / 'a.pdf')
        self.assertTrue(info['existe'])
        self.assertEqual((self.tmp / '.physicstex' / '.gitignore').read_text(), '*\n')     # fora do git do projeto
        revisao.salvar_itens(self.tmp, [
            {'id': 'n', 'tipo': 'nota', 'pagina': 0, 'x': 100, 'y': 700, 'texto': 'Trocar ψ por φ'},
            {'id': 'k', 'tipo': 'caneta', 'pagina': 0, 'pontos': [[100, 600], [200, 610]]},
            {'id': 'm', 'tipo': 'marca', 'pagina': 0, 'quads': [[100, 650, 200, 660]], 'texto': 'texto para revisar'},
            {'id': 't', 'tipo': 'texto', 'pagina': 0, 'x': 300, 'y': 500, 'texto': 'Revisar'},
        ], clicavel=True)
        self.assertTrue(revisao.info(self.tmp)['clicavel'])
        saida = self.tmp / 'a - revisão.pdf'
        r = revisao.exportar(self.tmp, saida, 'Ana', resumo=True)
        self.assertEqual(r['paginas_resumo'], 1)
        js = json.loads(subprocess.run(['qpdf', '--json=2', '--json-key=pages', str(saida)], capture_output=True, text=True).stdout)
        self.assertEqual(len(js['pages']), 2)
        pag = js['pages'][0]['object']
        obj = json.loads(subprocess.run(['qpdf', '--json=2', '--json-key=qpdf', '--json-object=' + pag, str(saida)], capture_output=True, text=True).stdout)
        self.assertEqual(len(obj['qpdf'][1]['obj:' + pag]['value']['/Annots']), 5)   # nota + popup + caneta + marca + texto
        if shutil.which('pdftotext'):
            ultima = subprocess.run(['pdftotext', '-f', '2', '-l', '2', str(saida), '-'], capture_output=True, text=True).stdout
            self.assertIn('Trocar ψ por φ', ultima)
            self.assertIn('texto para revisar', ultima)
        revisao.excluir(self.tmp)
        self.assertFalse(revisao.info(self.tmp)['existe'])


@unittest.skipUnless(TEM_TEX, 'precisa de latexmk, pdflatex e synctex')
class TesteCompilacao(unittest.TestCase):
    def compilar(self, base, raiz):
        eventos = []
        pronto = threading.Event()

        def emitir(nome, dados):
            eventos.append(dados)
            if dados.get('estado') in ('ok', 'erro'):
                pronto.set()

        compilacao.Compilador(emitir).compilar(base / raiz, base, {'pdf_na_pasta': True})
        self.assertTrue(pronto.wait(120))
        return eventos[-1]

    def test_compila_e_sincroniza(self):
        base = projeto({'main.tex': '\\documentclass{article}\n\\begin{document}\n\\input{cap/a}\n\\end{document}\n',
                        'cap/a.tex': 'Primeira linha.\n\nUma frase bem no meio.\n'})
        fim = self.compilar(base, 'main.tex')
        self.assertEqual(fim['estado'], 'ok')
        self.assertTrue((base / 'main.pdf').is_file())
        self.assertFalse((base / 'main.aux').exists())     # temporários fora do projeto
        caixas = sincronia.ver(base / 'main.tex', str(base / 'cap/a.tex'), 3)
        c = caixas[0]
        volta = sincronia.editar(base / 'main.tex', c['pagina'], c['x'] + 5, c['y'] + c['h'] / 2)
        self.assertTrue(volta['arquivo'].endswith('cap/a.tex'))
        self.assertEqual(volta['linha'], 3)

    def test_erro_mantem_pdf_anterior(self):
        base = projeto({'main.tex': '\\documentclass{article}\n\\begin{document}\nOi\n\\end{document}\n'})
        self.assertEqual(self.compilar(base, 'main.tex')['estado'], 'ok')
        antes = (base / 'main.pdf').stat().st_mtime_ns
        time.sleep(0.05)
        (base / 'main.tex').write_text('\\documentclass{article}\n\\begin{document}\n\\naoexiste\n\\end{document}\n')
        fim = self.compilar(base, 'main.tex')
        self.assertEqual(fim['estado'], 'erro')
        self.assertEqual(fim['problemas'][0]['linha'], 3)
        self.assertEqual((base / 'main.pdf').stat().st_mtime_ns, antes)


class TesteReferencias(unittest.TestCase):
    """3.9: citar por DOI/arXiv (sem rede: a resposta do doi.org vem de um arquivo) e o pacote para enviar."""

    def test_identificar(self):
        from physicstex import referencias as R
        self.assertEqual(R.identificar('https://doi.org/10.1103/PhysRev.47.777'), ('doi', '10.1103/PhysRev.47.777'))
        self.assertEqual(R.identificar('doi:10.1103/PhysRev.47.777.'), ('doi', '10.1103/PhysRev.47.777'))
        self.assertEqual(R.identificar('arXiv:1706.03762v7'), ('arxiv', '1706.03762'))
        self.assertEqual(R.identificar('https://arxiv.org/pdf/2401.12345v2.pdf'), ('arxiv', '2401.12345'))
        self.assertEqual(R.identificar('hep-th/9901001'), ('arxiv', 'hep-th/9901001'))
        self.assertEqual(R.identificar('10.48550/arXiv.1706.03762'), ('arxiv', '1706.03762'))
        self.assertIsNone(R.identificar('integral dupla'))

    def test_citar_grava_no_bib_do_documento(self):
        pasta = Path(tempfile.mkdtemp(dir=TMP)) / 'Artigo'
        (pasta / 'cfg').mkdir(parents=True)
        (pasta / 'main.tex').write_text('\\documentclass{article}\n\\usepackage{biblatex}\n\\addbibresource{cfg/refs.bib}\n'
                                        '% \\addbibresource{velho.bib}\n\\begin{document}x\\end{document}\n', encoding='utf-8')
        (pasta / 'cfg' / 'refs.bib').write_text('@book{einstein1935, title={Outro}}\n', encoding='utf-8')
        falsa = pasta.parent / 'resposta.bib'
        falsa.write_text(' @article{Einstein_1935, title={Can Quantum-Mechanical Description of Physical Reality Be Considered Complete?}, '
                         'volume={47}, ISSN={0031-899X}, url={http://dx.doi.org/10.1103/PhysRev.47.777}, DOI={10.1103/physrev.47.777}, '
                         'number={10}, journal={Physical Review}, author={Einstein, A. and Podolsky, B. and Rosen, N.}, year={1935}, '
                         'month=May, pages={777–780} }', encoding='utf-8')
        with mock.patch.dict(os.environ, {'PHYSICSTEX_REFERENCIA_FALSA': str(falsa)}):
            n = Nucleo()
            n.cfg['compilar_ao_abrir'] = False
            n.rpc_abrir_projeto(str(pasta))
            r = n.rpc_referencia('https://doi.org/10.1103/PhysRev.47.777', 'main.tex')
            self.assertEqual((r['chave'], r['bib'], r['nova'], r['aviso']), ('einstein1935a', 'cfg/refs.bib', True, None))
            bib = (pasta / 'cfg' / 'refs.bib').read_text(encoding='utf-8')
            self.assertRegex(bib, r'pages +\= \{777--780\}')
            self.assertRegex(bib, r'doi +\= \{10\.1103/PhysRev\.47\.777\}')
            self.assertRegex(bib, r'month +\= may,')
            self.assertNotIn('ISSN', bib)
            self.assertNotIn('dx.doi.org', bib)
            again = n.rpc_referencia('10.1103/PhysRev.47.777', 'main.tex')       # repetido: não duplica
            self.assertEqual((again['chave'], again['nova']), ('einstein1935a', False))
            self.assertEqual((pasta / 'cfg' / 'refs.bib').read_text(encoding='utf-8'), bib)
            with self.assertRaises(ValueError):
                n.rpc_referencia('banana')

    def test_pacote_so_com_o_que_o_documento_usa(self):
        from physicstex import compilacao, pacote
        pasta = Path(tempfile.mkdtemp(dir=TMP)) / 'Artigo'
        (pasta / 'cap').mkdir(parents=True)
        (pasta / 'img').mkdir()
        raiz = pasta / 'main.tex'
        raiz.write_text('\\documentclass{article}\\bibliography{refs}\n', encoding='utf-8')
        for nome in ('cap/a.tex', 'img/usada.png', 'img/sobra.png', 'refs.bib', 'rascunho.tex', 'meu.sty'):
            (pasta / nome).write_text('x', encoding='utf-8')
        saida = compilacao.pasta_de(raiz)
        (saida / 'main.fls').write_text('PWD %s\nINPUT /usr/share/texmf/article.cls\nINPUT main.tex\nINPUT ./cap/a.tex\n'
                                        'INPUT img/usada.png\nINPUT meu.sty\nINPUT %s/main.aux\nOUTPUT main.pdf\n' % (pasta, saida), encoding='utf-8')
        (saida / 'main.bbl').write_text('bbl', encoding='utf-8')
        r = pacote.montar(pasta, raiz, pasta / 'envio.zip')
        self.assertEqual(sorted(r['arquivos']), ['cap/a.tex', 'img/usada.png', 'main.bbl', 'main.tex', 'meu.sty', 'refs.bib'])
        with zipfile.ZipFile(pasta / 'envio.zip') as z:
            self.assertEqual(z.read('main.bbl'), b'bbl')
        (saida / 'main.fls').unlink()
        with self.assertRaises(LookupError):
            pacote.arquivos(pasta, raiz)


class TesteCartoes(unittest.TestCase):
    """3.14: as dúvidas respondidas no modo leitura viram cartões de revisão espaçada."""

    def test_cartoes_e_agendamento(self):
        from physicstex import estudo, leitura
        cfg = Path(tempfile.mkdtemp(dir=TMP))
        with mock.patch.dict(os.environ, {'PHYSICSTEX_CONFIG': str(cfg)}):
            pdf = Path(tempfile.mkdtemp(dir=TMP)) / 'livro.pdf'
            pdf.write_bytes(PDF_MINIMO)
            info = leitura.abrir(str(pdf))
            chave = info['chave']
            pasta = leitura.pasta(chave)
            revisao.salvar_itens(pasta, [
                {'id': 'a1', 'tipo': 'marca', 'pagina': 2, 'quads': [[1, 2, 3, 4]], 'texto': 'o comutador [x,p]', 'resposta': 'Porque $[x,p]=i\\hbar$.', 'rotulo': 'M1', 'agente': 'claude'},
                {'id': 'a2', 'tipo': 'nota', 'pagina': 0, 'x': 1, 'y': 2, 'texto': 'O que é spin?', 'resposta': 'Momento angular intrínseco.', 'rotulo': 'M2'},
                {'id': 'a3', 'tipo': 'nota', 'pagina': 0, 'x': 1, 'y': 2, 'texto': 'sem resposta ainda'},
            ])
            (pasta / 'marcas').mkdir(exist_ok=True)
            (pasta / 'marcas' / 'M1.png').write_bytes(b'\x89PNG\r\n\x1a\n' + b'x' * 20)
            r = estudo.resumo()
            self.assertEqual((r['total'], r['hoje'], r['novos']), (2, 2, 2))      # só as respondidas viram cartão
            cs = {c['id'].split(':')[1]: c for c in estudo.para_revisar()}
            self.assertEqual(cs['a1']['frente'], {'tipo': 'trecho', 'texto': 'o comutador [x,p]', 'pergunta': ''})
            self.assertTrue(cs['a1']['imagem'].startswith('data:image/png;base64,'))
            self.assertEqual(cs['a2']['frente']['tipo'], 'pergunta')
            # o recorte fica guardado mesmo se a pasta marcas/ for refeita
            shutil.rmtree(pasta / 'marcas')
            self.assertTrue(estudo.para_revisar()[0]['imagem'] or estudo.para_revisar()[1]['imagem'])
            agora = time.time()
            id1 = cs['a1']['id']
            a = estudo.responder(id1, 2, agora)                                     # lembrei: amanhã
            self.assertAlmostEqual(a['intervalo'], 86400)
            a = estudo.responder(id1, 2, agora + 86400)                             # de novo: 3 dias
            self.assertAlmostEqual(a['intervalo'], 3 * 86400)
            a = estudo.responder(id1, 2, agora + 4 * 86400)                         # depois: × facilidade
            self.assertGreater(a['intervalo'], 7 * 86400)
            a = estudo.responder(id1, 0, agora + 20 * 86400)                        # esqueceu: volta já e recomeça
            self.assertEqual(a['intervalo'], 600)
            self.assertEqual(a['lapsos'], 1)
            self.assertEqual(estudo.resumo(agora)['novos'], 1)
            estudo.esconder(cs['a2']['id'])
            self.assertEqual(estudo.resumo()['total'], 1)
            self.assertEqual(estudo.mostrar_escondidos(), 1)
            self.assertEqual(estudo.resumo()['total'], 2)


class TesteHistoricoFormulario(unittest.TestCase):
    """3.13: histórico automático (cópias fora do projeto) e o formulário de equações."""

    def _projeto(self):
        pasta = Path(tempfile.mkdtemp(dir=TMP)) / 'Notas'
        pasta.mkdir()
        (pasta / 'main.tex').write_text('linha 1\nlinha 2\n', encoding='utf-8')
        (pasta / 'img.png').write_bytes(b'png')
        return pasta

    def test_versoes_comparar_restaurar_e_limpar(self):
        from physicstex import historico
        pasta = self._projeto()
        n = Nucleo()
        n.cfg['compilar_ao_abrir'] = False
        n.rpc_abrir_projeto(str(pasta))
        t0 = time.time() - 10 * 86400
        v1 = historico.tirar(pasta, 'main.tex', agora=t0)
        self.assertIsNotNone(v1)
        self.assertIsNone(historico.tirar(pasta, 'main.tex', agora=t0 + 60))          # nada mudou: não repete
        (pasta / 'main.tex').write_text('linha 1\nlinha DOIS\n', encoding='utf-8')
        (pasta / 'cap.tex').write_text('novo', encoding='utf-8')
        v2 = historico.tirar(pasta, 'main.tex', agora=t0 + 120)
        lista = n.rpc_historico()
        self.assertEqual([x['id'] for x in lista], [v2, v1])
        self.assertEqual(lista[0]['mudados'], ['cap.tex', 'main.tex'])
        self.assertTrue(lista[1]['primeira'])
        self.assertFalse(any(p.name.endswith('.gz') for p in pasta.rglob('*')))      # nada dentro do projeto
        (pasta / 'main.tex').write_text('linha 1\nlinha TRES\n', encoding='utf-8')
        c = n.rpc_historico_comparar(v1, 'main.tex')
        self.assertIn(['-', 'linha 2'], c['linhas'])
        self.assertIn(['+', 'linha TRES'], c['linhas'])
        self.assertEqual(n.rpc_historico_arquivos(v1), ['main.tex'])
        r = n.rpc_historico_restaurar(v1, ['main.tex'])
        self.assertEqual(r['restaurados'], ['main.tex'])
        self.assertEqual((pasta / 'main.tex').read_text(encoding='utf-8'), 'linha 1\nlinha 2\n')
        # o estado de antes da restauração ficou guardado
        antes = n.rpc_historico()[0]['id']
        self.assertEqual(historico.ler(pasta, antes, 'main.tex'), 'linha 1\nlinha TRES\n')
        # limpeza: de dias antigos fica uma por dia
        historico.limpar(pasta, agora=time.time())
        ids = [x['id'] for x in n.rpc_historico()]
        self.assertNotIn(v1, ids)
        self.assertIn(v2, ids)

    def test_compilacao_certa_tira_versao(self):
        pasta = self._projeto()
        n = Nucleo()
        n.cfg['compilar_ao_abrir'] = False
        n.rpc_abrir_projeto(str(pasta))
        n.compilador.ao_sucesso(pasta, 'main.tex')
        self.assertEqual(len(n.rpc_historico()), 1)
        n.cfg['historico'] = False
        (pasta / 'main.tex').write_text('mudou', encoding='utf-8')
        n.compilador.ao_sucesso(pasta, 'main.tex')
        self.assertEqual(len(n.rpc_historico()), 1)

    def test_formulario(self):
        n = Nucleo()
        antes = len(n.rpc_formulario())
        lista = n.rpc_formulario_salvar({'nome': 'Schrödinger', 'assunto': 'Mecânica Quântica', 'latex': 'i\\hbar\\pdv{t}\\psi = \\hat H\\psi'})
        self.assertEqual(len(lista), antes + 1)
        f = [x for x in lista if x['nome'] == 'Schrödinger'][0]
        lista = n.rpc_formulario_salvar(dict(f, nome='Schrödinger (tempo)'))           # mesmo id: edita
        self.assertEqual(len(lista), antes + 1)
        self.assertEqual(n.rpc_formulario_remover(f['id']), [x for x in lista if x['id'] != f['id']])
        with self.assertRaises(ValueError):
            n.rpc_formulario_salvar({'nome': 'vazia', 'latex': '  '})


class TesteRascunhos(unittest.TestCase):
    """3.9: o texto não salvo vai para uma cópia fora do projeto; ao abrir de novo, só os diferentes do disco voltam."""

    def test_guardar_listar_e_apagar(self):
        pasta = Path(tempfile.mkdtemp(dir=TMP)) / 'Notas'
        pasta.mkdir()
        (pasta / 'main.tex').write_text('original\n', encoding='utf-8')
        (pasta / 'b.tex').write_text('igual\r\n', encoding='utf-8')
        n = Nucleo()
        n.cfg['compilar_ao_abrir'] = False
        n.rpc_abrir_projeto(str(pasta))
        n.rpc_rascunho('main.tex', 'original\nnão salvo ç\n')
        n.rpc_rascunho('b.tex', 'igual\n')                              # igual ao disco (só o fim de linha difere)
        self.assertEqual((pasta / 'main.tex').read_text(encoding='utf-8'), 'original\n')   # o arquivo não muda
        self.assertFalse(any(p.name.endswith('.json') for p in pasta.rglob('*')))       # nada dentro do projeto
        r = n.rpc_rascunhos()
        self.assertEqual([(x['c'], x['texto']) for x in r], [('main.tex', 'original\nnão salvo ç\n')])
        self.assertEqual(n.rpc_rascunhos(), r)                          # o igual foi apagado; o diferente fica
        n.rpc_rascunho('main.tex')                                      # salvou ou descartou: some
        self.assertEqual(n.rpc_rascunhos(), [])
        with self.assertRaises(PermissionError):
            n.rpc_rascunho('../fora.tex', 'x')


class TesteComandosProjeto(unittest.TestCase):
    """3.8: os comandos deste projeto (no arquivo da pasta), os \newcommand detectados e o atalho de cada comando."""

    def test_varios_assuntos_ou_nenhum(self):
        pasta = Path(tempfile.mkdtemp(dir=TMP)) / 'Notas'
        pasta.mkdir()
        (pasta / 'main.tex').write_text('\\documentclass{article}\\begin{document}x\\end{document}\n')
        n = Nucleo()
        n.rpc_abrir_projeto(str(pasta))
        n._gravar_projeto(n.projeto, {'tipo': 't:quantica'})            # projeto antigo: um só assunto
        self.assertEqual(n.rpc_tipos(), ['t:quantica'])
        self.assertEqual(n.rpc_tipos(['t:quantica', 't:estatistica', 't:quantica', '']), ['t:quantica', 't:estatistica'])
        self.assertEqual(n.rpc_tipos(), ['t:quantica', 't:estatistica'])
        self.assertEqual(n.rpc_tipos([]), [])                           # nenhum também vale (não volta a adivinhar)
        self.assertEqual(n.rpc_tipos(), [])
    def test_detecta_newcommand_e_guarda_na_pasta(self):
        pasta = Path(tempfile.mkdtemp(dir=TMP))
        (pasta / 'comandos.tex').write_text(
            '\\newcommand{\\ket}[1]{\\left|#1\\right\\rangle}\n\\newcommand\\R{\\mathbb{R}}\n'
            '\\newcommand{\\vecd}[2][x]{#1_{#2}}\n\\DeclareMathOperator{\\Tr}{Tr}\n'
            '% \\newcommand{\\comentado}{nao}\n\\renewcommand{\\chaptermark}[1]{\\markboth{#1}{}}\n')
        d = {c['rotulo']: c['modelo'] for c in comandos.detectar_macros(pasta)}
        self.assertEqual(d, {'\\ket': '\\ket{${}}', '\\R': '\\R', '\\vecd': '\\vecd{${}}', '\\Tr': '\\Tr'})
        salvo = comandos.projeto_salvar(pasta, [{'id': 'j:1', 'rotulo': 'Ĥ', 'nome': 'h', 'modelo': '\\hat{H}', 'atalho': 'Ctrl+Alt+H'},
                                                {'id': 'j:2', 'rotulo': 'x', 'modelo': 'x', 'atalho': 'tecla ruim'}], ['d:R'])
        self.assertEqual(salvo['comandos'][0]['atalho'], 'Ctrl+Alt+H')
        self.assertNotIn('atalho', salvo['comandos'][1])                    # combinação inválida não é guardada
        self.assertEqual(comandos.projeto_ler(pasta), salvo)
        self.assertTrue((pasta / '.physicstex-comandos.json').exists())
        comandos.projeto_salvar(pasta, [], [])                              # vazio: o arquivo some
        self.assertFalse((pasta / '.physicstex-comandos.json').exists())

    def test_atalho_dos_comandos_globais(self):
        e = comandos.mesclar(None)
        e['comuns'][0]['atalho'] = 'Ctrl+Alt+E'
        self.assertEqual(comandos.salvar(e, [])['comuns'][0]['atalho'], 'Ctrl+Alt+E')


class TesteAmostraFonte(unittest.TestCase):
    @unittest.skipUnless(shutil.which('pdflatex') and shutil.which('pdftoppm'), 'precisa de pdflatex e pdftoppm')
    def test_amostra_gera_imagem_e_usa_cache(self):
        cache = Path(TMP) / 'amostras'
        r = modelos.amostra_fonte('latin-modern', cache)
        png = modelos.imagem_previa(cache, r['chave'], 1)
        self.assertTrue(png and png.stat().st_size > 1000)
        t = time.time()
        self.assertEqual(modelos.amostra_fonte('latin-modern', cache), r)       # da segunda vez, do cache
        self.assertLess(time.time() - t, 0.1)
        self.assertEqual(modelos.amostra_fonte('nao-existe', cache)['chave'], r['chave'])


@unittest.skipUnless(shutil.which('rclone'), 'precisa do rclone')
class TesteSincronizacaoSegura(unittest.TestCase):
    """Dois computadores (pc e note) e uma "nuvem" (um serviço alias do rclone numa pasta). Nada pode se perder."""

    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(dir=TMP))
        (self.tmp / 'raiz').mkdir()
        self.pc, self.note = self.tmp / 'pc' / 'Proj', self.tmp / 'note' / 'Proj'
        self.pc.mkdir(parents=True)
        self.note.mkdir(parents=True)
        (self.tmp / 'rclone.conf').write_text('[nv]\ntype = alias\nremote = %s\n' % (self.tmp / 'raiz'))
        self.env = {k: os.environ.get(k) for k in ('RCLONE_CONFIG', 'XDG_DATA_HOME')}
        os.environ.update(RCLONE_CONFIG=str(self.tmp / 'rclone.conf'), XDG_DATA_HOME=str(self.tmp / 'dados'))
        self.d = {'tipo': 'rclone', 'remoto': 'nv', 'pasta': 'PhysicsTEX/Proj', 'confirmado': True}
        self.t = time.time() - 1000

    def tearDown(self):
        for k, v in self.env.items():
            if v is None: os.environ.pop(k, None)
            else: os.environ[k] = v

    def escrever(self, pasta, rel, texto):
        self.t += 10                               # cada edição num horário diferente
        f = pasta / rel
        f.write_text(texto)
        os.utime(f, (self.t, self.t))

    def la(self, rel):
        f = self.tmp / 'raiz' / 'PhysicsTEX' / 'Proj' / rel
        return f.read_text() if f.exists() else None

    def test_dois_computadores_sem_perder_nada(self):
        N = nuvem
        self.escrever(self.pc, 'main.tex', 'A1\nlinha 2\n')
        self.escrever(self.pc, 'cap.tex', 'C1\n')
        self.assertEqual(N.rclone_sincronizar(self.pc, self.d)['arquivos'], 2)
        N.rclone_trazer_tudo(self.note, self.d)                       # o notebook baixa o projeto
        self.assertEqual((self.note / 'main.tex').read_text(), 'A1\nlinha 2\n')
        # o PC muda o main; o notebook (desatualizado) muda o cap: os dois chegam aos dois lados
        self.escrever(self.pc, 'main.tex', 'A2\nlinha 2\n')
        N.rclone_sincronizar(self.pc, self.d)
        self.escrever(self.note, 'cap.tex', 'C2 (note)\n')
        r = N.rclone_sincronizar(self.note, self.d)
        self.assertEqual((self.note / 'main.tex').read_text(), 'A2\nlinha 2\n')       # trouxe o do PC
        self.assertEqual(self.la('cap.tex'), 'C2 (note)\n')                           # enviou o seu
        self.assertEqual(r['conflitos'], [])
        self.assertEqual(N.rclone_trazer(self.pc, self.d)['mudados'], ['cap.tex'])
        self.assertEqual((self.pc / 'cap.tex').read_text(), 'C2 (note)\n')
        # os dois mudam o main: conflito, ninguém sobrescreve ninguém
        self.escrever(self.pc, 'main.tex', 'A3 do PC\nlinha 2\n')
        N.rclone_sincronizar(self.pc, self.d)
        self.escrever(self.note, 'main.tex', 'A3 do note\nlinha 2\n')
        with self.assertRaises(N.Conflito) as c:
            N.rclone_sincronizar(self.note, self.d)
        self.assertEqual(c.exception.arquivos, ['main.tex'])
        self.assertEqual((self.note / 'main.tex').read_text(), 'A3 do note\nlinha 2\n')
        self.assertEqual(self.la('main.tex'), 'A3 do PC\nlinha 2\n')
        with self.assertRaises(N.Conflito):                                          # continua em conflito
            N.rclone_sincronizar(self.note, self.d)
        cmp = N.comparar(self.note, self.d, 'main.tex')
        self.assertEqual(cmp['diferencas'], 1)
        self.assertIn({'t': 'mudou', 'a': 'A3 do note', 'l': 'A3 do PC', 'na': 1, 'nl': 1}, cmp['linhas'])
        # "manter as duas": a daqui fica com o nome, a de lá ao lado; a versão sobrescrita lá vai para .versoes
        N.resolver_rclone(self.note, self.d, {'main.tex': 'ambas'})
        self.assertEqual((self.note / 'main.tex').read_text(), 'A3 do note\nlinha 2\n')
        self.assertEqual((self.note / 'main (nuvem).tex').read_text(), 'A3 do PC\nlinha 2\n')
        self.assertEqual(self.la('main.tex'), 'A3 do note\nlinha 2\n')
        self.assertEqual(self.la('main (nuvem).tex'), 'A3 do PC\nlinha 2\n')
        versoes = list((self.tmp / 'raiz' / 'PhysicsTEX' / '.versoes' / 'Proj').rglob('main.tex'))
        self.assertTrue(any(v.read_text() == 'A3 do PC\nlinha 2\n' for v in versoes))
        self.assertEqual([x['nome'] for x in N.rclone_listar('nv')], ['Proj'])          # .versoes não aparece em Baixar
        # apagar no PC: some lá (guardado em .versoes) e no notebook (guardado na recuperação)
        N.rclone_sincronizar(self.pc, self.d)
        (self.pc / 'cap.tex').unlink()
        N.rclone_sincronizar(self.pc, self.d)
        self.assertIsNone(self.la('cap.tex'))
        N.rclone_sincronizar(self.note, self.d)
        self.assertFalse((self.note / 'cap.tex').exists())
        self.assertTrue(list((self.tmp / 'dados' / 'physicstex' / 'recuperacao' / 'Proj').rglob('cap.tex')))

    def test_pasta_movida_continua_ligada(self):
        N = nuvem
        self.escrever(self.pc, 'main.tex', 'A1\n')
        dados = {}
        n = N.Nuvem(lambda *a: None, lambda p: dados.get(str(p), {}), lambda p, mud: dados.setdefault(str(p), {}).update(mud))
        n.gravar(self.pc, destinos=[self.d])
        N.rclone_sincronizar(self.pc, self.d)
        nova = self.tmp / 'outro lugar' / 'Projeto renomeado'
        nova.parent.mkdir()
        shutil.move(str(self.pc), str(nova))
        self.assertEqual([N.nome_destino(d) for d in n.config(nova)['destinos']], [N.nome_destino(self.d)])   # veio da pasta
        self.assertEqual(N.rclone_sincronizar(nova, self.d)['texto'], 'Tudo igual à nuvem.')                  # e a base também
        n.gravar(nova, destinos=[])                    # tirar a nuvem é respeitado (não volta da pasta)
        self.assertEqual(n.config(nova)['destinos'], [])

    def test_primeiro_envio_nao_apaga_o_que_ja_esta_la(self):
        N = nuvem
        (self.tmp / 'raiz' / 'PhysicsTEX' / 'Proj').mkdir(parents=True)
        (self.tmp / 'raiz' / 'PhysicsTEX' / 'Proj' / 'so-la.tex').write_text('lá\n')
        (self.tmp / 'raiz' / 'PhysicsTEX' / 'Proj' / 'main.tex').write_text('versão de lá\n')
        self.escrever(self.pc, 'main.tex', 'versão daqui\n')
        self.escrever(self.pc, 'so-aqui.tex', 'aqui\n')
        with self.assertRaises(N.Conflito) as c:
            N.rclone_sincronizar(self.pc, self.d)
        self.assertEqual(c.exception.arquivos, ['main.tex'])
        self.assertEqual((self.pc / 'so-la.tex').read_text(), 'lá\n')                  # veio
        self.assertEqual(self.la('so-aqui.tex'), 'aqui\n')                             # foi
        self.assertEqual(self.la('main.tex'), 'versão de lá\n')                        # nada sobrescrito
        self.assertEqual((self.pc / 'main.tex').read_text(), 'versão daqui\n')


@unittest.skipUnless(shutil.which('git'), 'precisa do git')
class TesteConflitoGit(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(dir=TMP))
        for k, v in (('GIT_AUTHOR_NAME', 'Teste'), ('GIT_AUTHOR_EMAIL', 't@e.st'), ('GIT_COMMITTER_NAME', 'Teste'), ('GIT_COMMITTER_EMAIL', 't@e.st')):
            os.environ[k] = v
        g = lambda *a, cwd=None: subprocess.run(['git', *a], cwd=cwd, capture_output=True, check=True)
        g('init', '-q', '--bare', '-b', 'main', str(self.tmp / 'nuvem.git'))
        g('clone', '-q', str(self.tmp / 'nuvem.git'), str(self.tmp / 'a'))
        (self.tmp / 'a' / 'f.tex').write_text('linha 1\nlinha 2\n')
        g('add', '-A', cwd=self.tmp / 'a'); g('commit', '-q', '-m', 'um', cwd=self.tmp / 'a'); g('push', '-q', '-u', 'origin', 'main', cwd=self.tmp / 'a')
        g('clone', '-q', str(self.tmp / 'nuvem.git'), str(self.tmp / 'b'))

    def test_conflito_compara_e_mantem_as_duas(self):
        a, b = self.tmp / 'a', self.tmp / 'b'
        (a / 'f.tex').write_text('linha 1 (A)\nlinha 2\n')
        nuvem.git_enviar(str(a))
        (b / 'f.tex').write_text('linha 1 (B)\nlinha 2\n')
        with self.assertRaises(nuvem.Conflito) as c:
            nuvem.git_enviar(str(b))
        self.assertEqual(c.exception.arquivos, ['f.tex'])
        self.assertEqual((b / 'f.tex').read_text(), 'linha 1 (B)\nlinha 2\n')         # nada mudou aqui
        cmp = nuvem.comparar(b, {'tipo': 'git'}, 'f.tex')
        self.assertIn({'t': 'mudou', 'a': 'linha 1 (B)', 'l': 'linha 1 (A)', 'na': 1, 'nl': 1}, cmp['linhas'])
        nuvem.resolver_git(b, {'f.tex': 'ambas'})
        self.assertEqual((b / 'f.tex').read_text(), 'linha 1 (B)\nlinha 2\n')
        self.assertEqual((b / 'f (GitHub).tex').read_text(), 'linha 1 (A)\nlinha 2\n')
        nuvem.git_trazer(str(a))
        self.assertEqual((a / 'f.tex').read_text(), 'linha 1 (B)\nlinha 2\n')
        self.assertTrue((a / 'f (GitHub).tex').exists())


class TesteUsoAgentes(unittest.TestCase):
    """O botão de uso: o Claude guarda o que vem no rate_limit_event; o Codex é lido dos registros de sessão."""

    def test_claude_guarda_as_janelas(self):
        info = {'status': 'allowed', 'rateLimitType': 'seven_day', 'utilization': 0.62, 'resetsAt': 1796356800,
                'unifiedWindows': {'seven_day': {'utilization': 0.62, 'resetsAt': 1796356800}, 'five_hour': {'utilization': 0.69, 'resetsAt': 1795898400}}}
        eventos = list(assistente.agente('claude').traduzir({'type': 'rate_limit_event', 'rate_limit_info': info}, {}, TMP))
        self.assertEqual(eventos, [('uso', {'info': info})])
        assistente.salvar_uso_claude(info)
        u = assistente.uso('claude')
        self.assertEqual([(j['rotulo'], j['usado']) for j in u['janelas']], [('Sessão (5 h)', 0.69), ('Semana', 0.62)])

    def test_codex_le_os_registros(self):
        casa = Path(TMP) / 'codex-casa'
        dia = casa / 'sessions' / '2026' / '11' / '27'
        dia.mkdir(parents=True, exist_ok=True)
        lim = {'primary': {'used_percent': 12.0, 'window_minutes': 300, 'resets_at': 1795900000},
               'secondary': {'used_percent': 40.0, 'window_minutes': 10080, 'resets_at': 1796300000}, 'plan_type': 'plus'}
        (dia / 'rollout-x.jsonl').write_text(json.dumps({'type': 'event_msg', 'payload': {'type': 'token_count', 'rate_limits': lim}}) + '\n')
        antes = os.environ.get('CODEX_HOME')
        os.environ['CODEX_HOME'] = str(casa)
        try:
            u = assistente.uso_codex()
        finally:
            if antes is None: os.environ.pop('CODEX_HOME')
            else: os.environ['CODEX_HOME'] = antes
        self.assertEqual(u['plano'], 'plus')
        self.assertEqual([(j['rotulo'], j['usado']) for j in u['janelas']], [('Sessão (5 h)', 0.12), ('Semana', 0.4)])


class TesteInstalarAgentes(unittest.TestCase):
    """Sem o programa, o botão do agente abre um terminal com o instalador oficial e o login (nada é instalado aqui)."""

    def test_instalador_de_cada_agente(self):
        abertos = []
        orig = (assistente._terminal, assistente._procurar)
        assistente._terminal = lambda cmd: abertos.append(cmd) or True
        assistente._procurar = lambda nome, extras=(): None
        try:
            for ident in assistente.ORDEM:
                self.assertTrue(assistente.agente(ident).entrar())
        finally:
            assistente._terminal, assistente._procurar = orig
        self.assertEqual(len(abertos), 3)
        self.assertIn('https://claude.ai/install.sh | bash', abertos[0])
        self.assertIn('https://antigravity.google/cli/install.sh | bash', abertos[1])
        self.assertTrue(abertos[1].endswith('~/.local/bin/agy'))
        self.assertIn('https://chatgpt.com/codex/install.sh | CODEX_NON_INTERACTIVE=1 sh', abertos[2])
        self.assertTrue(abertos[2].endswith('codex login'))
        for cmd in abertos:              # o terminal roda isso com bash -c: tem de ser um comando válido
            self.assertEqual(subprocess.run(['bash', '-n', '-c', cmd]).returncode, 0)


class TesteInstalacao(unittest.TestCase):
    """Fila das instalações e espera pelo gerenciador de pacotes (com comandos e trava falsos: nada é instalado)."""

    def setUp(self):
        from physicstex import dependencias
        self.d = dependencias
        self.orig = (dependencias.comando, dependencias.gerenciador, dependencias._rodando, dependencias.TRAVA_PACMAN)
        self.path = os.environ['PATH']
        self.trava = os.path.join(TMP, 'db.lck')
        dependencias.TRAVA_PACMAN = self.trava
        dependencias.gerenciador = lambda: 'pacman'
        dependencias._rodando = lambda nomes: []
        os.environ.pop('PHYSICSTEX_INSTALAR_SECO', None)

    def tearDown(self):
        self.d.comando, self.d.gerenciador, self.d._rodando, self.d.TRAVA_PACMAN = self.orig
        os.environ['PATH'] = self.path
        if os.path.exists(self.trava):
            os.remove(self.trava)

    def _rodar(self, ids, eventos):
        return self.d.instalar(ids, lambda nome, dados: eventos.append(dados), ids[0])

    def test_duas_instalacoes_viram_fila(self):
        marca = os.path.join(TMP, 'rodando')
        # cada "instalação" falha se encontrar outra rodando (como o pacman com o banco travado)
        self.d.comando = lambda ids: ['pkexec', 'sh', '-c', 'test ! -e "$0" || exit 9; touch "$0"; sleep 0.6; rm "$0"; echo feito', marca]
        os.environ['PATH'] = os.path.join(TMP, 'bin') + os.pathsep + os.environ['PATH']
        os.makedirs(os.path.join(TMP, 'bin'), exist_ok=True)
        falso = os.path.join(TMP, 'bin', 'pkexec')
        Path(falso).write_text('#!/bin/sh\nexec "$@"\n')
        os.chmod(falso, 0o755)
        ev1, ev2, res = [], [], {}
        t1 = threading.Thread(target=lambda: res.update(a=self._rodar(['a'], ev1)))
        t1.start()
        time.sleep(0.15)
        res['b'] = self._rodar(['b'], ev2)
        t1.join()
        self.assertEqual(res, {'a': True, 'b': True})
        self.assertEqual(ev2[0]['estado'], 'esperando')
        self.assertIn('(a)', ev2[0]['texto'])
        self.assertTrue(all(e['pedido'] == 'b' for e in ev2))
        self.assertEqual(ev1[-1]['estado'], 'ok')

    def test_tamanho_da_instalacao(self):
        self.d.gerenciador = self.orig[1]
        self.assertEqual(self.d.tamanho([]), 0)
        if self.d.gerenciador() == 'pacman':
            n = self.d.tamanho(['git'])           # já instalado (ou só uma atualização): pequeno, nunca erro
            self.assertIsInstance(n, int)
            self.assertLess(n, 500 * 1024 ** 2)
        self.d.gerenciador = lambda: 'apt'        # sem resposta rápida e sem senha: None (a janela não mostra tamanho)
        self.assertIsNone(self.d.tamanho(['git']))

    def test_espera_outro_programa_e_destrava_trava_velha(self):
        self.d.comando = lambda ids: ['pkexec', 'echo', 'instalando']
        os.environ['PHYSICSTEX_INSTALAR_SECO'] = '1'
        Path(self.trava).write_text('')
        # um pacman de verdade segura a trava por ~1,5 s: a instalação espera e roda o comando normal
        inicio = time.monotonic()
        threading.Timer(1.5, os.remove, (self.trava,)).start()
        self.d._rodando = lambda nomes: ['pacman'] if 'pacman' in nomes and os.path.exists(self.trava) else []
        ev = []
        self.assertTrue(self._rodar(['x'], ev))
        self.assertGreater(time.monotonic() - inicio, 1.4)
        self.assertEqual(ev[0]['estado'], 'esperando')
        self.assertIn('Pronto', ev[1]['texto'])
        self.assertNotIn('rm -f', ev[2]['texto'])
        # trava sem nenhum programa instalando (instalação interrompida): o comando apaga a trava antes
        Path(self.trava).write_text('')
        self.d._rodando = lambda nomes: []
        ev = []
        self.assertTrue(self._rodar(['x'], ev))
        cmd = next(e['texto'] for e in ev if e['estado'] == 'iniciada')
        self.assertIn('rm -f "$0" && exec "$@" ' + self.trava + ' echo instalando', cmd)
        # trava com a loja de aplicativos aberta: nunca é tida como velha
        self.d._rodando = lambda nomes: ['packagekitd'] if 'packagekitd' in nomes else []
        self.assertEqual(self.d._ocupado('pacman'), (['packagekitd'], False))
        os.environ.pop('PHYSICSTEX_INSTALAR_SECO')

    def test_winget_ja_instalado_e_pacotes_miktex(self):
        self.d.gerenciador = lambda: 'winget'
        chamados = []

        class _ProcFalso:
            def __init__(self, rc, saida=''):
                self._rc = rc
                self.stdout = saida.splitlines(keepends=True)

            def __enter__(self):
                return self

            def __exit__(self, *a):
                return False

            def wait(self):
                return self._rc

        def popen_falso(cmd, **kw):
            chamados.append((cmd, kw.get('encoding')))
            if 'QPDF.QPDF' in cmd:
                return _ProcFalso(2316632107, 'Nenhuma atualização disponível.\n')
            return _ProcFalso(0, 'ok\n')

        with mock.patch.object(self.d.shutil, 'which', side_effect=lambda p: 'C:\\MiKTeX\\miktex.exe' if p == 'miktex' else None), \
             mock.patch.object(self.d.subprocess, 'Popen', side_effect=popen_falso), \
             mock.patch.object(self.d.plataforma, 'atualizar_path_windows'):
            ev = []
            ok = self._rodar(['portugues', 'fontes', 'qpdf'], ev)
        self.assertTrue(ok)
        self.assertEqual(ev[-1]['estado'], 'ok')
        # Não tentou reinstalar o MiKTeX via winget (já estava presente), tolerou código 2316632107 no QPDF e chamou miktex
        cmds = [c for c, _ in chamados]
        self.assertFalse(any('MiKTeX.MiKTeX' in c for c in cmds))
        self.assertTrue(any('QPDF.QPDF' in c for c in cmds))
        self.assertTrue(any(c[:3] == ['miktex', 'packages', 'require'] and 'babel-portuges' in c and 'newtx' in c for c in cmds))
        self.assertTrue(all(enc == 'utf-8' for _, enc in chamados))


class TestVersao310(unittest.TestCase):
    def setUp(self):
        self.proj = Path(tempfile.mkdtemp(prefix='ptex-310-'))
        self.addCleanup(shutil.rmtree, self.proj, True)
        (self.proj / 'main.tex').write_text(
            '\\documentclass{article}\n\\begin{document}\nOla mundo.\n\\end{document}\n',
            encoding='utf-8',
        )

    def test_symlink_fora_do_projeto_recusado(self):
        fora = Path(tempfile.mkdtemp(prefix='ptex-fora-'))
        self.addCleanup(shutil.rmtree, fora, True)
        segredo = fora / 'segredo.txt'
        segredo.write_text('nao deveria ler', encoding='utf-8')
        os.symlink(segredo, self.proj / 'link.tex')
        n = Nucleo()
        n.rpc_abrir_projeto(str(self.proj))
        with self.assertRaises(PermissionError):
            n.rpc_ler('link.tex')

    def test_pacote_inclui_bib_de_preambulo(self):
        from physicstex import compilacao, pacote
        (self.proj / 'preambulo.tex').write_text('\\addbibresource{refs.bib}\n', encoding='utf-8')
        (self.proj / 'refs.bib').write_text('@article{einstein1905, author={Einstein}, title={Relatividade}, year={1905}}\n', encoding='utf-8')
        raiz = self.proj / 'main.tex'
        raiz.write_text('\\documentclass{article}\n\\input{preambulo}\n\\begin{document}\nOi\n\\end{document}\n', encoding='utf-8')
        pasta = compilacao.pasta_de(raiz)
        (pasta / 'main.fls').write_text(f'PWD {self.proj}\nINPUT main.tex\nINPUT preambulo.tex\n', encoding='utf-8')
        lista = dict((nome, p) for p, nome in pacote.arquivos(self.proj, raiz))
        self.assertIn('main.tex', lista)
        self.assertIn('preambulo.tex', lista)
        self.assertIn('refs.bib', lista)

    def test_referencias_inspire_e_isbn(self):
        from physicstex import referencias
        self.assertEqual(referencias.identificar('https://inspirehep.net/literature/451647'), ('inspire', '451647'))
        self.assertEqual(referencias.identificar('inspire:123456'), ('inspire', '123456'))
        self.assertEqual(referencias.identificar('ISBN 978-0-471-11432-1'), ('isbn', '9780471114321'))
        self.assertEqual(referencias.identificar('0-471-11432-4'), ('isbn', '0471114324'))
        self.assertIsNone(referencias.identificar('978-0-471-11432-9'))   # dígito verificador inválido
        bib = '@book{sakurai1994,\n  author = {Sakurai},\n  isbn = {978-0-471-11432-1}\n}\n'
        self.assertEqual(referencias.doi_no_bib(bib, '9780471114321'), 'sakurai1994')

    def test_shell_escape_por_projeto(self):
        n = Nucleo()
        ab = n.rpc_abrir_projeto(str(self.proj))
        self.assertFalse(ab['shell_escape'])
        self.assertFalse(n._opcoes()['shell_escape'])
        self.assertTrue(n.rpc_shell_escape(True))
        self.assertTrue(n._opcoes()['shell_escape'])
        # reabrir preserva a configuração por projeto
        ab2 = n.rpc_abrir_projeto(str(self.proj))
        self.assertTrue(ab2['shell_escape'])

    def test_vigia_detecta_novo_arquivo(self):
        from physicstex.vigia import Vigia
        sinal = threading.Event()
        v = Vigia(sinal.set)
        v.definir(self.proj)
        time.sleep(0.1)
        (self.proj / 'novo.tex').write_text('oi', encoding='utf-8')
        self.assertTrue(sinal.wait(timeout=3.0))
        v.definir(None)

    def test_comparar_versoes_sem_git_avisa(self):
        from physicstex import comparacao
        # sem latexdiff ou sem git, levanta LookupError com mensagem clara em português
        with self.assertRaises(LookupError):
            comparacao.gerar_diff(self.proj, self.proj / 'main.tex')

    def test_pdf_corrompido_recusado_na_leitura(self):
        from physicstex import leitura
        quebrado = self.proj / 'truncado.pdf'
        quebrado.write_bytes(b'%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\n')
        with self.assertRaises(ValueError):
            leitura.abrir(quebrado)

    def test_symlink_circular_na_arvore_nao_trava(self):
        os.symlink(self.proj, self.proj / 'loop')
        n = Nucleo()
        n.rpc_abrir_projeto(str(self.proj))
        arvore = n.rpc_arvore()
        nomes = [i['n'] for i in arvore]
        self.assertIn('main.tex', nomes)
        # o symlink circular não é percorrido recursivamente como subpasta
        loop = next((i for i in arvore if i['n'] == 'loop'), None)
        if loop:
            self.assertFalse(loop['d'])

    def test_roteador_recusa_binario_gigante(self):
        from physicstex import roteador
        orig = roteador.LIMITE_BINARIO
        roteador.LIMITE_BINARIO = 10
        try:
            res = {}
            roteador.Roteador._binario(lambda: self.proj / 'main.tex', lambda st, tp, b: res.update(st=st, b=b))
            self.assertEqual(res['st'], 413)
        finally:
            roteador.LIMITE_BINARIO = orig


class TestVersao311(unittest.TestCase):
    def setUp(self):
        self.proj = Path(tempfile.mkdtemp(prefix='ptex-311-'))
        self.addCleanup(shutil.rmtree, self.proj, True)
        (self.proj / 'cap1.tex').write_text(
            '\\section{Introdução}\n'
            'A energia cinética é dada por $T = \\frac{1}{2}mv^2$.\n'
            '% este comentário não entra na contagem\n'
            '\\begin{equation} E = mc^2 \\end{equation}\n'
            'Veja \\cite{einstein1905,dirac1928}.\n',
            encoding='utf-8',
        )
        (self.proj / 'main.tex').write_text(
            '\\documentclass{article}\n'
            '\\usepackage{amsmath}\n'
            '\\begin{document}\n'
            '\\textbf{Resumo} curto.\n'
            '\\input{cap1}\n'
            '\\begin{figure}\\caption{Gráfico}\\end{figure}\n'
            '\\begin{table}\\caption{Dados}\\end{table}\n'
            '\\end{document}\n',
            encoding='utf-8',
        )

    def test_estatisticas_arquivo_e_documento(self):
        n = Nucleo()
        n.rpc_abrir_projeto(str(self.proj))
        r = n.rpc_estatisticas(c='cap1.tex', raiz='main.tex')
        self.assertEqual(r['arquivo']['equacoes'], 1)
        self.assertEqual(r['arquivo']['citacoes'], 2)
        self.assertEqual(r['arquivo']['secoes'], 1)
        # não contou palavras do comentário nem da equação
        self.assertGreaterEqual(r['arquivo']['palavras'], 7)
        self.assertLessEqual(r['arquivo']['palavras'], 12)
        doc = r['documento']
        self.assertEqual(doc['arquivos'], 2)
        self.assertEqual(doc['figuras'], 1)
        self.assertEqual(doc['tabelas'], 1)
        self.assertEqual(doc['equacoes'], 1)
        self.assertEqual(doc['citacoes'], 2)
        self.assertGreater(doc['palavras'], r['arquivo']['palavras'])

    def test_comparar_origens_e_ref_invalida(self):
        from physicstex import comparacao
        n = Nucleo()
        n.rpc_abrir_projeto(str(self.proj))
        orig = n.rpc_comparar_origens('main.tex')
        self.assertIn('cap1.tex', orig['arquivos'])
        self.assertNotIn('main.tex', orig['arquivos'])
        with self.assertRaises(ValueError):
            comparacao._git_anterior(self.proj, self.proj / 'main.tex', ref='HEAD;rm -rf /')


class TestVersao312(unittest.TestCase):
    def setUp(self):
        self.base = Path(tempfile.mkdtemp(prefix='ptex-312-'))
        self.addCleanup(shutil.rmtree, self.base, True)
        # PNG 1x1 válido mínimo
        self.png_bytes = (
            b'\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01'
            b'\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc```\x00\x00\x00\x04\x00\x01'
            b'\xf6\x178U\x00\x00\x00\x00IEND\xaeB`\x82'
        )
        self.img1 = self.base / 'pag1.png'
        self.img1.write_bytes(self.png_bytes)

    def test_criar_projeto_de_scan_imagens_e_estilo(self):
        import base64
        n = Nucleo()
        b64 = 'data:image/png;base64,' + base64.b64encode(self.png_bytes).decode()
        r = n.rpc_criar_de_scan(
            str(self.base), 'Caderno Quântica',
            [{'caminho': str(self.img1)}, {'nome': 'pag2.png', 'dados': b64}],
            modelo='auto', estilo='conectado', instrucoes='Use notação de Dirac',
        )
        destino = Path(r['caminho'])
        self.assertTrue((destino / 'main.tex').is_file())
        self.assertEqual(r['paginas'], 2)
        self.assertEqual(r['prompt']['imagens'], ['.physicstex/scan/pagina-01.png', '.physicstex/scan/pagina-02.png'])
        self.assertIn('ordem dos argumentos', r['prompt']['contexto'])
        self.assertIn('Use notação de Dirac', r['prompt']['contexto'])

    def test_scan_no_estilo_de_outro_projeto(self):
        ref = self.base / 'ProjetoRef'
        ref.mkdir()
        (ref / 'main.tex').write_text('\\documentclass{article}\n\\newcommand{\\ket}[1]{|#1\\rangle}\n', encoding='utf-8')
        n = Nucleo()
        r = n.rpc_criar_de_scan(
            str(self.base), 'Caderno Ref',
            [{'caminho': str(self.img1)}],
            modelo='artigo', estilo='projeto', projeto_ref=str(ref),
        )
        self.assertIn('ProjetoRef', r['prompt']['contexto'])
        self.assertIn('\\newcommand{\\ket}', r['prompt']['contexto'])

    def test_scan_formato_invalido_limpa_pasta(self):
        txt = self.base / 'nota.txt'
        txt.write_text('nao e imagem', encoding='utf-8')
        n = Nucleo()
        with self.assertRaises(ValueError):
            n.rpc_criar_de_scan(str(self.base), 'Falha', [{'caminho': str(txt)}])
        self.assertFalse((self.base / 'Falha').exists())

    def test_incorporar_scan_em_projeto_existente(self):
        proj = self.base / 'Existente'
        proj.mkdir()
        (proj / 'main.tex').write_text('\\documentclass{article}\n\\begin{document}\nConteudo antigo.\n\\end{document}\n', encoding='utf-8')
        n = Nucleo()
        r = n.rpc_incorporar_scan(str(proj), [{'caminho': str(self.img1)}], estilo='didatico')
        self.assertEqual(Path(r['caminho']), proj.resolve())
        self.assertEqual(r['paginas'], 1)
        self.assertIn('INCORPORANDO', r['prompt']['contexto'])
        self.assertTrue((proj / '.physicstex' / 'scan' / 'pagina-01.png').is_file())

    def test_scan_recusa_pdf_gigante_muitas_paginas(self):
        from physicstex import scan
        # PDF sintético indicando 50 páginas (acima do limite de 30)
        falso_pdf = self.base / 'livro.pdf'
        falso_pdf.write_bytes(b'%PDF-1.4\n' + b'/Type /Page\n' * 50 + b'%%EOF\n')
        orig = scan.shutil.which
        scan.shutil.which = lambda _n: None   # força fallback de contagem sem pdfinfo
        try:
            with self.assertRaises(ValueError) as ctx:
                scan.inspecionar_arquivo(falso_pdf)
            self.assertIn('50 páginas', str(ctx.exception))
            self.assertIn('Ler um PDF', str(ctx.exception))
        finally:
            scan.shutil.which = orig

    def test_esforco_nos_tres_agentes(self):
        from physicstex import assistente
        args_c, _ = assistente.Claude().argumentos('claude', 'oi', None, 'haiku', False, esforco='high')
        self.assertIn('--effort', args_c)
        self.assertEqual(args_c[args_c.index('--effort') + 1], 'high')
        args_a, _ = assistente.Antigravity().argumentos('agy', 'oi', None, '', False, esforco='low')
        self.assertIn('--effort', args_a)
        self.assertEqual(args_a[args_a.index('--effort') + 1], 'low')
        args_x, _ = assistente.Codex().argumentos('codex', 'oi', None, '', False, esforco='medium')
        self.assertIn('model_reasoning_effort="medium"', args_x)


if __name__ == '__main__':
    unittest.main()
