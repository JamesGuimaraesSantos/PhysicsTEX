"""Escrita: comandos da barra, citações, pacote para enviar, Minhas equações, histórico,
rascunhos, estrutura, figuras e corretor ortográfico.

Parte da classe Nucleo (nucleo.py): os métodos `rpc_*` daqui são chamados pela página como os outros.
"""
import hashlib
import json
import os
import re
import shutil
import subprocess
import time
from pathlib import Path

from . import comandos, comparacao, compilacao, estatisticas, estrutura, historico, locais, pacote, plataforma, referencias, sincronia


class EscritaMixin:
    # ------------------------------------------------------------------ comandos personalizados
    def rpc_comandos(self):
        return comandos.mesclar(self.cfg.get('comandos'))

    def rpc_comandos_salvar(self, estrutura):
        antes = comandos.normalizar(self.cfg.get('comandos')) or {}
        with self.lock:
            self.cfg['comandos'] = comandos.salvar(estrutura, antes.get('removidos'))
            self._salvar_cfg()
        return self.rpc_comandos()

    def rpc_comandos_projeto(self):
        """Os comandos deste projeto: os criados (no arquivo da pasta) e os \\newcommand dele (detectados)."""
        if not self.projeto or self.projeto == self._pasta_tutorial():
            return {'comandos': [], 'detectados': [], 'ignorados': []}
        d = comandos.projeto_ler(self.projeto)
        ign = set(d['ignorados'])
        todos = comandos.detectar_macros(self.projeto)
        # macros: as definições de todos (mesmo os escondidos da barra), para a prévia das fórmulas no editor
        return dict(d, detectados=[c for c in todos if c['id'] not in ign],
                    macros={c['rotulo']: c['katex'] for c in todos if c.get('katex') is not None})

    def rpc_comandos_projeto_salvar(self, comandos_projeto, ignorados=None):
        if not self.projeto or self.projeto == self._pasta_tutorial():
            raise PermissionError('Abra um projeto seu para guardar comandos nele.')
        antes = comandos.projeto_ler(self.projeto)
        comandos.projeto_salvar(self.projeto, comandos_projeto, antes['ignorados'] if ignorados is None else ignorados)
        return self.rpc_comandos_projeto()

    def rpc_comandos_restaurar(self):
        with self.lock:
            self.cfg['comandos'] = comandos.restaurar(self.cfg.get('comandos'))
            self._salvar_cfg()
        return self.rpc_comandos()

    def rpc_tipo(self, tipo=None):
        """O assunto do projeto (compatibilidade: o primeiro de rpc_tipos)."""
        if tipo:
            return (self.rpc_tipos([tipo]) or [None])[0]
        return (self.rpc_tipos() or [None])[0]

    def rpc_tipos(self, tipos=None):
        """Os assuntos (tipos de física) do projeto aberto: quantos quiser, ou nenhum. Os comandos de todos eles
        aparecem na barra. Sem valor: lê (projetos antigos guardavam um só, em 'tipo'; sem nada, adivinha um)."""
        if not self.projeto:
            return None
        if tipos is not None:
            limpos = []
            for t in tipos if isinstance(tipos, list) else []:
                t = str(t)[:80]
                if t and t not in limpos:
                    limpos.append(t)
            self._gravar_projeto(self.projeto, {'tipos': limpos[:40]})
            return limpos[:40]
        dados = self._dados_projeto(self.projeto)
        if isinstance(dados.get('tipos'), list):
            return dados['tipos']
        if dados.get('tipo'):
            return [dados['tipo']]
        principal = self._principal()
        amostra = compilacao.cabecalho(self.projeto / principal, 4000) if principal else ''
        return [comandos.detectar_tipo(self.projeto.name, amostra)]

    # ------------------------------------------------------------------ citar por DOI ou arXiv (3.9)
    def _bib_para(self, raiz):
        """O .bib onde entra a referência nova: o primeiro que o documento usa; senão algum do projeto; senão um
        referencias.bib novo (com o aviso de ligá-lo ao documento). Devolve (Path, aviso)."""
        raiz_p = self._p(raiz) if raiz else (self.projeto / self._principal() if self._principal() else None)
        texto = raiz_p.read_text(encoding='utf-8', errors='replace') if raiz_p and raiz_p.is_file() else ''
        nomes = referencias.bibs_da_raiz(texto)
        for nome in nomes:
            for base in (raiz_p.parent if raiz_p else self.projeto, self.projeto):
                alvo = (base / nome).resolve()
                if alvo.is_file() and self.projeto in alvo.parents:
                    return alvo, None
        if nomes:                                           # o documento cita um .bib que ainda não existe: cria ele
            alvo = ((raiz_p.parent if raiz_p else self.projeto) / nomes[0]).resolve()
            if self.projeto in alvo.parents:
                return alvo, None
        achados = sorted(self.projeto.rglob('*.bib'), key=lambda x: (len(x.parts), str(x)))
        achados = [b for b in achados if not any(parte.startswith('.') for parte in b.relative_to(self.projeto).parts)]
        if achados:
            return achados[0], 'O documento ainda não usa %s: acrescente \\addbibresource{%s} (biblatex) ou \\bibliography{%s} para a bibliografia aparecer.' % (
                achados[0].name, self._rel(achados[0]), self._rel(achados[0])[:-4])
        return self.projeto / 'referencias.bib', 'Criei o referencias.bib. Acrescente \\addbibresource{referencias.bib} (biblatex) ou \\bibliography{referencias} ao documento para a bibliografia aparecer.'

    def rpc_referencia(self, texto, raiz=None):
        """Busca o artigo pelo DOI ou arXiv e grava no .bib. {chave, bib, titulo, autor, ano, nova, aviso}."""
        self._gravavel()
        ident = referencias.identificar(texto)
        if not ident:
            raise ValueError('Isso não parece um DOI (10.xxxx/…), arXiv (2401.12345), INSPIRE-HEP nem ISBN.')
        bib, aviso = self._bib_para(raiz)
        atual = bib.read_text(encoding='utf-8', errors='replace') if bib.is_file() else ''
        doi = ('10.48550/arXiv.' + ident[1]) if ident[0] == 'arxiv' else ident[1]
        ja = referencias.doi_no_bib(atual, doi) if ident[0] != 'inspire' else None
        if ja:
            return {'chave': ja, 'bib': self._rel(bib), 'nova': False, 'aviso': aviso, 'titulo': '', 'autor': '', 'ano': ''}
        tipo, campos = referencias.ler_bibtex(referencias.buscar(ident))
        if ident[0] == 'inspire' and campos.get('doi'):
            ja = referencias.doi_no_bib(atual, campos['doi'])
            if ja:
                return {'chave': ja, 'bib': self._rel(bib), 'nova': False, 'aviso': aviso, 'titulo': '', 'autor': '', 'ano': ''}
        chave = referencias.chave_para(campos, referencias.chaves_do_bib(atual))
        entrada = referencias.montar(tipo, campos, chave, ident)
        bib.parent.mkdir(parents=True, exist_ok=True)
        novo = atual.rstrip('\n') + ('\n\n' if atual.strip() else '') + entrada
        self._gravar(self._rel(bib), novo)
        self._assinatura = None
        autor = re.sub(r'[{}]', '', (campos.get('author') or '').split(' and ')[0])
        return {'chave': chave, 'bib': self._rel(bib), 'nova': True, 'aviso': aviso,
                'titulo': re.sub(r'[{}]', '', campos.get('title', ''))[:200], 'autor': autor[:80], 'ano': campos.get('year', '')}

    # ------------------------------------------------------------------ pacote para enviar (3.9)
    def rpc_pacote_envio(self, raiz=None):
        """Monta <nome>-para-envio.zip na pasta do projeto, com só o que o documento usa (veja pacote.py)."""
        raiz = raiz or self._principal()
        if not raiz:
            raise LookupError('Este projeto não tem um documento principal (.tex com \\documentclass).')
        p = self._p(raiz, existir=True)
        destino = self.projeto / (p.stem + '-para-envio.zip')
        r = pacote.montar(self.projeto, p, destino)
        self._assinatura = None
        return dict(r, zip=self._rel(destino))

    # ------------------------------------------------------------------ meu formulário (3.13)
    # As equações que a pessoa guarda para reusar, em todos os projetos: <config>/formulario.json
    def _arq_formulario(self):
        return locais.pasta_config() / 'formulario.json'

    def rpc_formulario(self):
        try:
            lista = json.loads(self._arq_formulario().read_text(encoding='utf-8'))
            return [f for f in lista if isinstance(f, dict) and f.get('latex')]
        except (OSError, ValueError):
            return []

    def rpc_formulario_salvar(self, item):
        """Cria ou atualiza (mesmo id) uma equação: {id, nome, assunto, latex}."""
        latex = str((item or {}).get('latex') or '').strip()
        if not latex:
            raise ValueError('A equação está vazia.')
        sem_esc = re.sub(r'\\[{}]', '', re.sub(r'\\\\', '', latex))      # \\{ e \\} são chaves escritas, não grupos
        if sem_esc.count('{') != sem_esc.count('}') or len(re.findall(r'\\begin\b', latex)) != len(re.findall(r'\\end\b', latex)):
            raise ValueError('Esta equação está incompleta (chaves ou \\begin/\\end sem par) e não pode ser salva.')
        limpo = {'id': re.sub(r'[^\w-]', '', str(item.get('id') or ''))[:40] or 'f' + str(int(time.time() * 1000)),
                 'nome': str(item.get('nome') or '').strip()[:120], 'assunto': str(item.get('assunto') or '').strip()[:60],
                 'latex': latex[:8000], 'quando': time.time()}
        lista = [f for f in self.rpc_formulario() if f.get('id') != limpo['id']]
        lista.append(limpo)
        arq = self._arq_formulario()
        tmp = arq.with_suffix('.tmp')
        tmp.write_text(json.dumps(lista, ensure_ascii=False, indent=1), encoding='utf-8')
        os.replace(tmp, arq)
        return lista

    def rpc_formulario_remover(self, id):
        lista = [f for f in self.rpc_formulario() if f.get('id') != id]
        arq = self._arq_formulario()
        tmp = arq.with_suffix('.tmp')
        tmp.write_text(json.dumps(lista, ensure_ascii=False, indent=1), encoding='utf-8')
        os.replace(tmp, arq)
        return lista

    # ------------------------------------------------------------------ histórico automático (3.13)
    def _historico_tirar(self, projeto, raiz=None):
        if self.cfg.get('historico', True) and Path(projeto) != self._pasta_tutorial():
            historico.tirar(projeto, raiz)

    def rpc_historico(self):
        """As versões guardadas deste projeto (da mais nova para a mais antiga)."""
        if not self.projeto:
            return []
        return historico.listar(self.projeto)

    def rpc_historico_arquivos(self, versao):
        return historico.arquivos(self.projeto, versao) if self.projeto else []

    def rpc_historico_diferentes(self, versao):
        return historico.diferentes(self.projeto, versao) if self.projeto else []

    def rpc_historico_comparar(self, versao, c):
        self._p(c)
        return historico.comparar(self.projeto, versao, c)

    def rpc_historico_restaurar(self, versao, arquivos):
        """Volta os arquivos à versão escolhida. Antes, guarda o estado de agora como uma versão (nada se perde)."""
        self._gravavel()
        # lê tudo da versão ANTES de guardar o estado de agora (guardar faz a limpeza, que poderia levar esta versão)
        textos = {c: historico.ler(self.projeto, versao, c) for c in arquivos or []}
        for c in textos:
            self._p(c)
        historico.tirar(self.projeto, None)
        feitos = []
        for c, texto in textos.items():
            if texto is None:
                continue
            self._gravar(c, texto)
            feitos.append(c)
        self._assinatura = None
        return {'restaurados': feitos, 'arvore': self.rpc_arvore()}

    # ------------------------------------------------------------------ rascunhos (3.9)
    # O texto ainda não salvo de cada arquivo vai, a cada poucos segundos, para uma cópia fora do projeto
    # (<config>/rascunhos/<projeto>/). Salvar ou descartar apaga a cópia; se o app ou o computador cair, ao abrir o
    # projeto de novo o app oferece recuperar. O arquivo de verdade só muda quando a pessoa salva.
    def _pasta_rascunhos(self):
        return locais.pasta_config() / 'rascunhos' / locais.chave(self.projeto)

    def _arq_rascunho(self, c):
        return self._pasta_rascunhos() / (hashlib.sha1(str(c).encode('utf-8')).hexdigest()[:20] + '.json')

    def rpc_rascunho(self, c, texto=None):
        """Guarda (texto) ou apaga (texto None) o rascunho de um arquivo do projeto aberto."""
        if not self.projeto or self.projeto == self._pasta_tutorial():
            return False
        self._p(c)                                          # valida: o arquivo é deste projeto
        arq = self._arq_rascunho(c)
        if texto is None:
            arq.unlink(missing_ok=True)
            return True
        arq.parent.mkdir(parents=True, exist_ok=True)
        tmp = arq.with_suffix('.tmp')
        tmp.write_text(json.dumps({'c': c, 'texto': str(texto), 'quando': time.time()}, ensure_ascii=False), encoding='utf-8')
        os.replace(tmp, arq)
        return True

    def rpc_rascunhos(self):
        """Os rascunhos deste projeto que ainda são diferentes do arquivo no disco (os iguais são apagados)."""
        if not self.projeto:
            return []
        pasta = self._pasta_rascunhos()
        lista = []
        for arq in sorted(pasta.glob('*.json')) if pasta.is_dir() else []:
            try:
                d = json.loads(arq.read_text(encoding='utf-8'))
                p = self._p(d['c'])
                no_disco = p.read_text(encoding='utf-8', errors='replace').replace('\r\n', '\n') if p.is_file() else None
            except (OSError, ValueError, KeyError, PermissionError, LookupError):
                arq.unlink(missing_ok=True)
                continue
            if no_disco == d['texto']:
                arq.unlink(missing_ok=True)
                continue
            lista.append({'c': d['c'], 'texto': d['texto'], 'quando': d.get('quando', 0), 'existe': no_disco is not None})
        return lista

    def rpc_salvar(self, arquivos, compilar=None):
        if arquivos:
            self._gravavel()
        """Grava os arquivos [{c, texto, codificacao, crlf}] e, se pedido, compila a raiz de `compilar`."""
        mtimes = {}
        for a in arquivos or []:
            mtimes[a['c']] = self._gravar(a['c'], a['texto'], a.get('codificacao', 'utf-8'), a.get('crlf', False))
        raiz = None
        if compilar is not None and self.cfg.get('compilar_ao_salvar', True):
            raiz = self.rpc_compilar(compilar)
        if arquivos and self.projeto != self._pasta_tutorial():
            self.nuvem.agendar(self.projeto)          # com a nuvem ligada, envia 2 min depois do último salvamento
        return {'mtimes': mtimes, 'raiz': raiz}

    def rpc_criar(self, c, pasta=False):
        self._gravavel()
        p = self._p(c)
        if p.exists():
            raise FileExistsError('Já existe um item com esse nome.')
        if pasta:
            p.mkdir(parents=True)
        else:
            p.parent.mkdir(parents=True, exist_ok=True)
            conteudo = ''
            if p.suffix == '.tex' and p.parent != self.projeto and self._principal():
                raiz = os.path.relpath(self.projeto / self._principal(), p.parent).replace(os.sep, '/')
                conteudo = '%% !TeX root = %s\n' % raiz
            p.write_text(conteudo, encoding='utf-8')
        self._assinatura = None
        return {'c': self._rel(p), 'arvore': self.rpc_arvore()}

    # ------------------------------------------------------------------ estrutura do documento (painel)
    def rpc_estrutura(self, c=None):
        """Seções, figuras, tabelas e equações do documento (a partir da raiz do arquivo `c`), com números e páginas
        da última compilação e os problemas de rótulos e referências."""
        proj = self._projeto_aberto()
        raiz = self._raiz(c) if c else self._raiz()
        nos, rotulos, refs = estrutura.ler(proj, raiz)
        pasta = compilacao.pasta_de(raiz)
        aux = pasta / (raiz.stem + '.aux')
        if aux.is_file():
            rot, toc = estrutura.ler_aux(pasta, aux)
            estrutura.anotar_numeros(nos, rot, toc)
        return {'raiz': self._rel(raiz), 'compilado': aux.is_file(),
                'nos': [n for n in nos if n['tipo'] in ('secao', 'quadro', 'figura', 'tabela', 'equacao')],
                'problemas': estrutura.problemas(rotulos, refs, nos)}

    # ------------------------------------------------------------------ figuras (colar ou arrastar uma imagem)
    PASTAS_IMAGENS = ('imagens', 'figuras', 'figures', 'figs', 'fig', 'img', 'imgs', 'images', 'graficos')

    def rpc_figura_destino(self, c=None):
        """Onde guardar uma imagem colada e como chamá-la no \\includegraphics (o caminho é relativo à pasta do
        .tex principal, de onde o LaTeX compila). Diz também se o preâmbulo carrega o graphicx."""
        proj = self._projeto_aberto()
        raiz = self._raiz(c) if c else self._raiz()
        pasta = next((n for n in self.PASTAS_IMAGENS if (proj / n).is_dir()), None)
        if not pasta:
            pasta = next((d.name for d in sorted(proj.iterdir()) if d.is_dir() and d.name.lower() in self.PASTAS_IMAGENS), 'imagens')
        cab = compilacao.cabecalho(raiz, 200000)
        cab = cab[:cab.find('\\begin{document}')] if '\\begin{document}' in cab else cab
        sem_coment = re.sub(r'(?<!\\)%.*', '', cab)
        usados = {p.stem.lower() for p in (proj / pasta).glob('*')} if (proj / pasta).is_dir() else set()
        n = 1
        while 'figura-%d' % n in usados:
            n += 1
        return {'pasta': pasta, 'sugestao': 'figura-%d' % n, 'raiz': self._rel(raiz),
                'graphicx': bool(re.search(r'\\usepackage\s*(\[[^\]]*\])?\s*\{[^}]*\bgraphicx\b', sem_coment) or
                                 re.search(r'\\documentclass\s*(\[[^\]]*\])?\s*\{(beamer|revtex4-?\d?|memoir|tufte-\w+)\}', sem_coment)),
                'graphicspath': bool(re.search(r'\\graphicspath', sem_coment))}

    def rpc_inserir_no_preambulo(self, c, linha):
        """Uma linha antes do \\begin{document} de um .tex que não está aberto no editor."""
        self._gravavel()
        p = self._p(c, existir=True)
        texto = p.read_text(encoding='utf-8')
        i = texto.find('\\begin{document}')
        if i < 0:
            raise LookupError('Não achei o \\begin{document} em %s.' % c)
        inicio = texto.rfind('\n', 0, i) + 1
        p.write_text(texto[:inicio] + str(linha).rstrip('\n') + '\n' + texto[inicio:], encoding='utf-8')
        return True

    def rpc_figura_salvar(self, c, dados, sobrescrever=False):
        """Grava a imagem (base64) dentro do projeto e devolve o caminho para o \\includegraphics."""
        import base64
        self._gravavel()
        p = self._p(c)
        if p.suffix.lower() not in ('.png', '.jpg', '.jpeg', '.pdf', '.eps'):
            raise ValueError('O LaTeX não usa esse tipo de imagem (use PNG, JPG ou PDF).')
        if p.exists() and not sobrescrever:
            raise FileExistsError('Já existe uma imagem com esse nome: %s' % self._rel(p))
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(base64.b64decode(dados))
        self._assinatura = None
        raiz = self._raiz()
        incluir = os.path.relpath(p, raiz.parent).replace(os.sep, '/')
        return {'c': self._rel(p), 'incluir': incluir}

    def rpc_renomear(self, de, para):
        self._gravavel()
        a, b = self._p(de, existir=True), self._p(para)
        if b.exists():
            raise FileExistsError('Já existe um item com esse nome.')
        b.parent.mkdir(parents=True, exist_ok=True)
        os.rename(a, b)
        self._assinatura = None
        return {'c': self._rel(b), 'arvore': self.rpc_arvore()}

    def rpc_excluir(self, c, definitivo=False):
        self._gravavel()
        """Manda para a lixeira. Onde não há lixeira (ex.: /tmp), só apaga de vez se `definitivo`."""
        p = self._p(c, existir=True)
        if p == self.projeto:
            raise PermissionError('Não dá para excluir a pasta do projeto daqui.')
        if definitivo:
            shutil.rmtree(p) if p.is_dir() and not p.is_symlink() else p.unlink()
        else:
            plataforma.mover_para_lixeira(p)
        self._assinatura = None
        return {'arvore': self.rpc_arvore()}

    def rpc_principal(self, c):
        p = self._p(c, existir=True)
        self._gravar_projeto(self.projeto, {'principal': self._rel(p)})
        return self._principal()

    def rpc_motor(self, motor):
        if motor not in ('auto',) + tuple(compilacao.MOTORES):
            raise ValueError('Motor desconhecido.')
        self._gravar_projeto(self.projeto, {'motor': motor})
        return motor

    def rpc_shell_escape(self, ativo):
        self._gravavel()
        self._gravar_projeto(self.projeto, {'shell_escape': bool(ativo)})
        return bool(ativo)

    def rpc_estatisticas(self, c=None, raiz=None):
        """Contagem de palavras, equações, figuras, tabelas e citações (3.11)."""
        if not self.projeto:
            raise LookupError('Nenhum projeto aberto.')
        arq = self._p(c, existir=True) if c else None
        r = raiz or self._principal()
        p_raiz = self._p(r, existir=True) if r else None
        return estatisticas.contar(self.projeto, raiz=p_raiz, arquivo=arq)

    def rpc_comparar_origens(self, raiz=None):
        """Commits recentes do Git e outros .tex do projeto para escolher no latexdiff (3.11)."""
        if not self.projeto:
            raise LookupError('Nenhum projeto aberto.')
        raiz = raiz or self._principal()
        if not raiz:
            raise LookupError('Este projeto não tem um documento principal (.tex com \\documentclass).')
        return comparacao.listar_origens(self.projeto, self._p(raiz, existir=True))

    def rpc_comparar_versoes(self, raiz=None, arquivo_antigo=None, ref_git=None):
        """Gera <documento>-diff.pdf com latexdiff comparando com um commit do Git ou outro .tex (3.10 / 3.11)."""
        self._gravavel()
        raiz = raiz or self._principal()
        if not raiz:
            raise LookupError('Este projeto não tem um documento principal (.tex com \\documentclass).')
        p = self._p(raiz, existir=True)
        ant = self._p(arquivo_antigo, existir=True) if arquivo_antigo else None
        op = self._opcoes()
        res = comparacao.gerar_diff(
            self.projeto, p, antigo_caminho=ant, ref_git=ref_git,
            motor=op.get('motor', 'auto'), shell_escape=op.get('shell_escape', False),
        )
        self._assinatura = None
        return res

    def rpc_sessao(self, estado):
        if self.projeto and self.projeto != self._pasta_tutorial():      # o tutorial sempre recomeça do zero
            self._gravar_projeto(self.projeto, {'sessao': estado})
        return True

    def caminho_arquivo(self, c):
        p = self._p(c, existir=True)
        if p.suffix.lower() in ('.eps', '.ps'):
            return self._eps_png(p)
        return p

    def _eps_png(self, p):
        """EPS não abre no navegador: o Ghostscript desenha um PNG (guardado no cache até o EPS mudar)."""
        st = p.stat()
        destino = locais.pasta_cache() / 'eps' / ('%s-%d-%d.png' % (locais.chave(p), st.st_mtime_ns, st.st_size))
        if not destino.is_file():
            destino.parent.mkdir(parents=True, exist_ok=True)
            for velho in destino.parent.glob(locais.chave(p) + '-*.png'):
                velho.unlink(missing_ok=True)
            tmp = destino.with_suffix('.tmp.png')
            r = subprocess.run([plataforma.executavel_gs(), '-q', '-dSAFER', '-dBATCH', '-dNOPAUSE', '-dEPSCrop', '-sDEVICE=png16m', '-r200',
                                '-dTextAlphaBits=4', '-dGraphicsAlphaBits=4', '-dFirstPage=1', '-dLastPage=1',
                                '-o', str(tmp), str(p)], capture_output=True, timeout=60, **plataforma.run_kwargs())
            if r.returncode != 0 or not tmp.is_file():
                raise ValueError('Não consegui desenhar este EPS.')
            tmp.replace(destino)
        return destino

    EXT_FIGURA = ('', '.pdf', '.png', '.jpg', '.jpeg', '.eps', '.ps', '.svg', '.gif', '.webp', '.bmp')

    def rpc_figura_de(self, c, nome):
        """O arquivo de um \\includegraphics{nome} escrito em `c`: procura a partir da pasta do .tex principal (de onde
        o LaTeX compila), nas pastas do \\graphicspath e na pasta do próprio .tex, com ou sem extensão."""
        nome = str(nome or '').strip().strip('"')
        if not nome or '\\' in nome or '#' in nome:
            return None
        proj = self._projeto_aberto()
        raiz = self._raiz(c)
        cab = re.sub(r'(?<!\\)%.*', '', compilacao.cabecalho(raiz, 200000))
        pastas = [raiz.parent]
        m = re.search(r'\\graphicspath\s*\{((?:\s*\{[^}]*\})+)\s*\}', cab)
        if m:
            pastas += [(raiz.parent / x.strip()).resolve() for x in re.findall(r'\{([^}]*)\}', m.group(1)) if x.strip()]
        try:
            pastas.append(self._p(c).parent)
        except (OSError, ValueError):
            pass
        vistos = set()
        for pasta in pastas:
            for ext in self.EXT_FIGURA:
                arq = (pasta / (nome + ext)).resolve()
                if arq in vistos:
                    continue
                vistos.add(arq)
                if arq.is_file() and (ext or arq.suffix.lower() in self.EXT_FIGURA) and arq.is_relative_to(proj.resolve()):
                    return self._rel(arq)
        return None

    # ------------------------------------------------------------------ corretor ortográfico
    def _idioma(self, c=None):
        modo = self.cfg.get('ortografia', 'auto')
        if modo not in ('auto', 'desligado'):
            return modo
        try:
            return self.corretor.idioma_de(self._raiz(c))
        except (LookupError, PermissionError, OSError):
            return 'pt_BR'

    def rpc_ortografia(self, palavras=None, c=None):
        """Quais destas palavras (já separadas pela página) estão erradas no idioma do documento."""
        if self.cfg.get('ortografia') == 'desligado':
            return {'idioma': None, 'erradas': [], 'falta': []}
        return self.corretor.verificar(palavras or [], self._idioma(c), bool(self.cfg.get('ortografia_ingles', True)))

    def rpc_ortografia_sugestoes(self, palavra, c=None):
        return self.corretor.sugerir(palavra, self._idioma(c), bool(self.cfg.get('ortografia_ingles', True)))

    def rpc_dicionario(self):
        return self.corretor.usuario()

    def rpc_dicionario_adicionar(self, palavra):
        return self.corretor.adicionar(palavra)

    def rpc_dicionario_remover(self, palavra):
        return self.corretor.remover(palavra)

    def rpc_raiz(self, c=None):
        try:
            return self._rel(self._raiz(c))
        except LookupError:
            return None

    def rpc_compilar(self, c=None, forcar=False):
        raiz = self._raiz(c)
        opcoes = self._opcoes()
        if forcar:
            # "Verificar de novo" (painel Problemas): algo pode ter sido instalado fora do app; o latexmk, vendo os
            # arquivos iguais, só repetiria o resultado anterior
            self._depend = None
            opcoes['forcar'] = True
        self.compilador.compilar(raiz, self.projeto, opcoes)
        return self._rel(raiz)

    def rpc_parar(self):
        self.compilador.parar()
        return True

    def rpc_limpar(self, raiz=None):
        compilacao.limpar(self._raiz(raiz))
        return True

    def rpc_saida(self, raiz=None):
        """Log completo da última compilação."""
        r = self._raiz(raiz)
        log = compilacao.pasta_de(r) / (r.stem + '.log')
        return log.read_text(encoding='utf-8', errors='replace') if log.is_file() else ''

    def rpc_pdf_info(self, raiz):
        r = self._raiz(raiz)
        pasta = compilacao.pasta_de(r)
        visor = pasta / 'visor.pdf'
        if visor.is_file():
            return {'existe': True, 'sincronizado': (pasta / 'visor.synctex.gz').is_file(),
                    'versao': visor.stat().st_mtime_ns}
        local = r.with_suffix('.pdf')
        if local.is_file():
            return {'existe': True, 'sincronizado': False, 'versao': local.stat().st_mtime_ns}
        return {'existe': False}

    def caminho_pdf(self, raiz):
        r = self._raiz(raiz)
        visor = compilacao.pasta_de(r) / 'visor.pdf'
        return visor if visor.is_file() else r.with_suffix('.pdf')

    def rpc_synctex_editar(self, raiz, pagina, x, y):
        r = sincronia.editar(self._raiz(raiz), pagina, x, y)
        try:
            rel = os.path.relpath(r['arquivo'], str(self.projeto))
        except ValueError:
            rel = '..'
        if rel.startswith('..'):
            raise LookupError('O trecho vem de um arquivo fora do projeto: %s' % r['arquivo'])
        return {'c': rel.replace(os.sep, '/'), 'linha': r['linha'], 'coluna': r['coluna']}
