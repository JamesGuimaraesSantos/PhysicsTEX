"""Estudo: revisão do PDF, modo leitura, dicionário pessoal, cartões de estudo (3.14) e cartões
de revisão LaTeX (5.0).

Parte da classe Nucleo (nucleo.py): os métodos `rpc_*` daqui são chamados pela página como os outros.
"""
import os
import threading
import time
from pathlib import Path

from . import assistente, cartoes_revisao, compilacao, dicionario, estudo, leitura, locais, revisao, sincronia


class EstudoMixin:
    # ------------------------------------------------------------------ cartões de estudo (3.14)
    def rpc_estudo_resumo(self):
        return estudo.resumo()

    def rpc_estudo_cartoes(self, leitura=None):
        return estudo.para_revisar(leitura)

    def rpc_estudo_responder(self, id, nota):
        return estudo.responder(str(id), nota)

    def rpc_estudo_esconder(self, id):
        return estudo.esconder(str(id))

    def rpc_estudo_mostrar_escondidos(self):
        return estudo.mostrar_escondidos()

    # ------------------------------------------------------------------ revisão (cópia fixa do PDF com anotações)
    def _projeto_aberto(self):
        if not self.projeto:
            raise LookupError('Abra um projeto primeiro.')
        return self.projeto

    def rpc_revisao(self):
        if self.leitura:
            return revisao.info(self.leitura['pasta'])
        return revisao.info(self.projeto) if self.projeto else {'existe': False}

    def rpc_revisao_criar(self, raiz=None):
        proj = self._projeto_aberto()
        self._gravavel()
        r = self._raiz(raiz)
        pasta = compilacao.pasta_de(r)
        pdf = pasta / 'visor.pdf' if (pasta / 'visor.pdf').is_file() else r.with_suffix('.pdf')
        return revisao.criar(proj, self._rel(r), pdf, pasta / 'visor.synctex.gz')

    def _base_revisao(self):
        """Onde ficam a cópia e as marcas: a pasta da leitura (modo leitura) ou o projeto aberto."""
        return Path(self.leitura['pasta']) if self.leitura else self._projeto_aberto()

    def rpc_revisao_anotacoes(self, itens, clicavel=None):
        return revisao.salvar_itens(self._base_revisao(), itens, clicavel)

    def rpc_revisao_salvar(self):
        if self.leitura:
            destino = leitura.destino_exportar(self.leitura['chave'])
            res = revisao.exportar(self._base_revisao(), destino, self.cfg.get('autor') or '', True, leitura=True)
            return {'c': str(destino), 'absoluto': True, 'paginas_resumo': res['paginas_resumo']}
        proj = self._projeto_aberto()
        info = revisao.info(proj)
        if not info.get('existe'):
            raise LookupError('Não há revisão aberta neste projeto.')
        r = self._raiz(info.get('raiz'))
        destino = r.with_name(r.stem + ' - revisão.pdf')
        res = revisao.exportar(proj, destino, self.cfg.get('autor') or '', bool(self.cfg.get('revisao_resumo', True)))
        return {'c': self._rel(destino), 'paginas_resumo': res['paginas_resumo']}

    def rpc_revisao_excluir(self):
        return revisao.excluir(self._projeto_aberto())

    def caminho_revisao(self):
        if self.leitura:
            return revisao.caminho_pdf(self.leitura['pasta'])
        return revisao.caminho_pdf(self.projeto) if self.projeto else None

    # ------------------------------------------------------------------ modo leitura (PDF sem projeto)
    def rpc_escolher_pdf(self):
        if self.ui:
            return self.ui.escolher_arquivo('Ler um PDF', 'PDF', ['application/pdf'], ['*.pdf', '*.PDF'])
        return os.environ.get('PHYSICSTEX_TESTE_PDF') or None

    def rpc_leitura_abrir(self, caminho=None, dados=None, nome=None):
        """Abre um PDF no modo leitura (pelo caminho, ou pelo conteúdo em base64 de um arquivo arrastado)."""
        import base64
        if dados:
            tmp = locais.pasta_cache() / 'pdf-arrastado.pdf'
            tmp.write_bytes(base64.b64decode(str(dados).split(',')[-1]))
            r = leitura.abrir(tmp, nome=Path(nome or 'PDF').stem)
            tmp.unlink(missing_ok=True)
        else:
            r = leitura.abrir(caminho)
        self.assistente.parar()
        if self.projeto:
            self.rpc_fechar_projeto()
        self.leitura = r
        with self.lock:
            lista = [x for x in self.cfg.get('leituras') or [] if x.get('chave') != r['chave']]
            lista.insert(0, {'chave': r['chave'], 'nome': r['nome'], 'aberto_em': time.time()})
            self.cfg['leituras'] = lista[:200]
            self._salvar_cfg()
        return dict(r, revisao=revisao.info(r['pasta']), posicao=leitura.posicao(r['chave']))

    def rpc_leitura_abrir_chave(self, chave):
        meta = leitura._meta(leitura.pasta(chave))
        original = meta.get('caminho')
        if original and Path(original).is_file() and leitura.chave_de(original) == chave:
            return self.rpc_leitura_abrir(original)
        # o original mudou de lugar (ou foi arrastado): a cópia guardada continua valendo
        pdf = revisao.caminho_pdf(leitura.pasta(chave))
        if not pdf:
            raise FileNotFoundError('Esta leitura não existe mais.')
        r = leitura.abrir(pdf, nome=meta.get('nome'))
        self.assistente.parar()
        if self.projeto:
            self.rpc_fechar_projeto()
        self.leitura = r
        with self.lock:
            lista = [x for x in self.cfg.get('leituras') or [] if x.get('chave') != chave]
            lista.insert(0, {'chave': chave, 'nome': r['nome'], 'aberto_em': time.time()})
            self.cfg['leituras'] = lista[:200]
            self._salvar_cfg()
        return dict(r, revisao=revisao.info(r['pasta']), posicao=leitura.posicao(chave))

    def rpc_leitura_posicao(self, posicao):
        """Onde a pessoa parou no PDF (rolagem e zoom), para reabrir no mesmo lugar."""
        if self.leitura:
            leitura.gravar_posicao(self.leitura['chave'], posicao)
        return True

    def rpc_leitura_fechar(self):
        if self.leitura:
            self.assistente.parar()
        self.leitura = None
        return True

    def rpc_leituras(self):
        """As leituras para a tela inicial (as mais recentes primeiro)."""
        saida = []
        for x in self.cfg.get('leituras') or []:
            try:
                r = leitura.resumo(x.get('chave'))
            except ValueError:
                r = None
            if r:
                r['aberto_em'] = x.get('aberto_em')
                saida.append(r)
        return saida

    def rpc_leitura_esquecer(self, chave):
        if self.leitura and self.leitura['chave'] == chave:
            self.leitura = None
        leitura.esquecer(chave)
        with self.lock:
            self.cfg['leituras'] = [x for x in self.cfg.get('leituras') or [] if x.get('chave') != chave]
            self._salvar_cfg()
        return True

    def rpc_leitura_recortes(self, imagens):
        if not self.leitura:
            raise LookupError('Nenhum PDF aberto para leitura.')
        return leitura.gravar_recortes(self.leitura['chave'], imagens)

    def rpc_revisao_perguntar_rapido(self, pergunta, trecho='', pagina=0, agente=None):
        """Pergunta rápida da ferramenta '?' (revisão de projeto ou leitura): resposta direta em post-it."""
        pergunta = str(pergunta or '').strip()
        if not pergunta:
            raise ValueError('Escreva a pergunta primeiro.')
        ag = self._agente(agente)
        esforco = self._esforco('low')
        base = self._base_revisao() if (self.leitura or self.projeto) else None
        nome_doc = self.leitura['nome'] if self.leitura else (self.projeto.name if self.projeto else 'documento')
        partes = [
            dicionario.PROMPT_PERGUNTA_RAPIDA,
            f'\nDocumento: {nome_doc} (página {int(pagina or 0) + 1})',
        ]
        if str(trecho or '').strip():
            partes.append(f'Trecho próximo no PDF: "{str(trecho).strip()[:700]}"')
        partes.append(f'Pergunta: {pergunta}')
        resposta, ag_usado = self._consulta_rapida_segura(base, '\n'.join(partes), ag, esforco=esforco, timeout=90)
        return {'resposta': resposta, 'agente': ag_usado}

    def rpc_leitura_traduzir(self, trecho, contexto='', pagina=0, agente=None):
        """Traduz um trecho no modo leitura de PDF e grava tradução + explicação + gramática no Dicionário Pessoal (PDF)."""
        if not self.leitura:
            raise PermissionError('A ferramenta de tradução está disponível apenas no modo de leitura de PDF.')
        if self.leitura.get('eh_dicionario'):
            raise PermissionError('A ferramenta de tradução não é usada dentro do próprio Dicionário Pessoal.')
        trecho = ' '.join(str(trecho or '').split()).strip()
        if not trecho:
            raise ValueError('Selecione um trecho para traduzir.')
        ag = self._agente(agente)
        esforco = self._esforco('low')
        partes = [
            dicionario.PROMPT_TRADUCAO,
            f'\nDocumento: {self.leitura["nome"]} (página {int(pagina or 0) + 1})',
            f'Trecho em inglês: "{trecho[:2000]}"',
        ]
        if str(contexto or '').strip() and str(contexto).strip() != trecho:
            partes.append(f'Contexto ao redor: "{str(contexto).strip()[:800]}"')
        bruto, ag_usado = self._consulta_rapida_segura(self.leitura['pasta'], '\n'.join(partes), ag, esforco=esforco, timeout=90)
        parsed = dicionario.extrair_json_traducao(bruto)
        entrada = dicionario.adicionar(
            trecho=trecho,
            traducao=parsed['traducao'],
            explicacao=parsed['explicacao'],
            gramatica=parsed['gramatica'],
            dicas=parsed['dicas'],
            livro=self.leitura['nome'],
            pagina=int(pagina or 0),
            agente=ag_usado,
        )
        return {
            'traducao': entrada['traducao'],
            'entrada': entrada,
            'agente': ag_usado,
            'dicionario': dicionario.resumo(),
        }

    # ------------------------------------------------------------------ dicionário pessoal (4.1)
    def rpc_dicionario_resumo(self):
        return dicionario.resumo()

    def rpc_dicionario_abrir_leitura(self):
        """Abre o PDF do Dicionário Pessoal dentro do próprio PhysicsTEX, em modo leitura com ferramentas de revisão (sem Traduzir)."""
        pdf = dicionario.caminho_pdf()
        if not pdf.is_file():
            pdf = dicionario.gerar_pdf()
        r = leitura.abrir_dicionario(pdf)
        self.assistente.parar()
        if self.projeto:
            self.rpc_fechar_projeto()
        self.leitura = r
        return dict(r, revisao=revisao.info(r['pasta']), posicao=leitura.posicao(r['chave']))

    # ------------------------------------------------------------------ cartões de revisão LaTeX (5.0)
    def _gerar_titulo_cartao_async(self, cid, proj, latex, texto_pdf, ag, modelo, esforco):
        """Gera a frase de capa do cartão de revisão em segundo plano e avisa a interface quando terminar."""
        def _worker():
            partes = [
                cartoes_revisao.PROMPT_TITULO_CARTAO,
                f'\nProjeto: {Path(proj).name if proj else "LaTeX"}',
                f'Trecho LaTeX do verso:\n```latex\n{str(latex or "")[:6000]}\n```',
            ]
            if str(texto_pdf or '').strip():
                partes.append(f'Texto visível no PDF (contexto): "{str(texto_pdf).strip()[:600]}"')
            try:
                bruto, ag_usado = assistente.consulta_rapida(
                    proj, '\n'.join(partes), ident=ag, modelo=modelo, esforco=esforco, timeout=90,
                    ao_fallback=self._resetar_modelo_padrao,
                )
                titulo = cartoes_revisao.limpar_titulo_ia(bruto)
                if not titulo:
                    raise RuntimeError('A IA não retornou uma frase de resumo.')
                card = cartoes_revisao.atualizar(
                    cid, titulo=titulo, titulo_estado='pronto', titulo_origem='ia', agente=ag_usado,
                )
                if card:
                    self.emitir('cartoes_revisao', {
                        'acao': 'titulo_pronto', 'cartao': card, 'resumo': cartoes_revisao.resumo(),
                    })
            except Exception as err:
                fallback = (str(texto_pdf or '').strip() or str(latex or '').strip()).splitlines()[0][:90] if (texto_pdf or latex) else 'Cartão sem título (clique para editar)'
                card = cartoes_revisao.atualizar(
                    cid, titulo=fallback, titulo_estado='erro', titulo_origem='ia',
                )
                if card:
                    self.emitir('cartoes_revisao', {
                        'acao': 'titulo_erro', 'cartao': card, 'erro': str(err), 'resumo': cartoes_revisao.resumo(),
                    })

        threading.Thread(target=_worker, name=f'ptex-cartao-{cid}', daemon=True).start()

    def rpc_cartoes_revisao_extrair_latex(self, pagina=0, pontos=None, texto_pdf=''):
        """Extrai o código LaTeX da fonte do projeto correspondente à região retangular selecionada na revisão."""
        if self.leitura:
            raise PermissionError('Cartões de revisão a partir do código LaTeX estão disponíveis apenas na revisão de projetos.')
        proj = self._projeto_aberto()
        try:
            raiz = self._raiz(revisao.info(proj).get('raiz'))
        except LookupError:
            raiz = None
        return cartoes_revisao.extrair_latex(proj, raiz, pontos or [], texto_pdf=texto_pdf)

    def rpc_cartoes_revisao_criar(self, latex, titulo='', modo='manual', texto_pdf='', macros=None,
                                  arquivo='', linha_de=0, linha_ate=0, pagina=0, agente=None):
        """Salva um cartão de revisão na pasta do projeto; no modo 'ia', gera o título em segundo plano."""
        if self.leitura:
            raise PermissionError('Cartões de revisão a partir do código LaTeX estão disponíveis apenas na revisão de projetos.')
        proj = self._projeto_aberto()
        latex = str(latex or '').strip()
        if not latex:
            raise ValueError('Não há conteúdo LaTeX selecionado para este cartão.')
        modo = 'ia' if str(modo or '').lower() == 'ia' else 'manual'
        if modo == 'manual':
            titulo = str(titulo or '').strip()
            if not titulo:
                raise ValueError('Escreva a frase de capa do cartão ou escolha gerar com IA.')
            card = cartoes_revisao.criar(
                proj, proj.name, titulo, latex, texto_pdf=texto_pdf, macros=macros,
                arquivo=arquivo, linha_de=linha_de, linha_ate=linha_ate, pagina=pagina,
                titulo_estado='pronto', titulo_origem='manual',
            )
            res = cartoes_revisao.resumo()
            self.emitir('cartoes_revisao', {'acao': 'criado', 'cartao': card, 'resumo': res})
            return {'cartao': card, 'resumo': res, 'em_segundo_plano': False}

        ag = self._agente(agente)
        esforco = self._esforco('low')
        modelo = self._modelo(ag)
        card = cartoes_revisao.criar(
            proj, proj.name, 'Gerando título com IA…', latex, texto_pdf=texto_pdf, macros=macros,
            arquivo=arquivo, linha_de=linha_de, linha_ate=linha_ate, pagina=pagina,
            titulo_estado='gerando', titulo_origem='ia', agente=ag,
        )
        res = cartoes_revisao.resumo()
        self.emitir('cartoes_revisao', {'acao': 'criado', 'cartao': card, 'resumo': res})
        self._gerar_titulo_cartao_async(card['id'], proj, latex, texto_pdf, ag, modelo, esforco)
        return {'cartao': card, 'resumo': res, 'em_segundo_plano': True}

    def rpc_cartoes_revisao_resumo(self):
        return cartoes_revisao.resumo()

    def rpc_cartoes_revisao_listar(self, projeto=None):
        return {'cartoes': cartoes_revisao.listar(projeto), 'resumo': cartoes_revisao.resumo()}

    def rpc_cartoes_revisao_atualizar(self, id, titulo=None, latex=None):
        campos = {}
        if titulo is not None:
            t = str(titulo).strip()
            if not t:
                raise ValueError('O título do cartão não pode ficar vazio.')
            campos['titulo'] = t
            campos['titulo_estado'] = 'pronto'
        if latex is not None:
            lx = str(latex).strip()
            if not lx:
                raise ValueError('O código LaTeX do verso não pode ficar vazio.')
            campos['latex'] = lx
        card = cartoes_revisao.atualizar(str(id), **campos)
        if not card:
            raise LookupError('Cartão não encontrado.')
        res = cartoes_revisao.resumo()
        self.emitir('cartoes_revisao', {'acao': 'atualizado', 'cartao': card, 'resumo': res})
        return {'cartao': card, 'resumo': res}

    def rpc_cartoes_revisao_responder(self, id, nota):
        card = cartoes_revisao.responder(str(id), nota)
        if not card:
            raise LookupError('Cartão não encontrado.')
        return {'cartao': card, 'resumo': cartoes_revisao.resumo()}

    def rpc_cartoes_revisao_excluir(self, id):
        ok = cartoes_revisao.excluir(str(id))
        res = cartoes_revisao.resumo()
        self.emitir('cartoes_revisao', {'acao': 'excluido', 'id': str(id), 'resumo': res})
        return {'ok': ok, 'resumo': res}

    def rpc_cartoes_revisao_excluir_pasta(self, projeto):
        n = cartoes_revisao.excluir_pasta(str(projeto or ''))
        res = cartoes_revisao.resumo()
        self.emitir('cartoes_revisao', {'acao': 'pasta_excluida', 'projeto': str(projeto or ''), 'resumo': res})
        return {'removidos': n, 'resumo': res}

    def miniatura_leitura(self, chave):
        try:
            return leitura.miniatura(chave)
        except ValueError:
            return None

    def rpc_revisao_editar(self, pagina, x, y):
        proj = self._projeto_aberto()
        r = revisao.sincronizar(proj, self._raiz(revisao.info(proj).get('raiz')), pagina, x, y)
        try:
            rel = os.path.relpath(r['arquivo'], str(proj))
        except ValueError:
            rel = '..'
        if rel.startswith('..'):
            raise LookupError('O trecho vem de um arquivo fora do projeto: %s' % r['arquivo'])
        return {'c': rel.replace(os.sep, '/'), 'linha': r['linha'], 'coluna': r['coluna']}

    def rpc_revisao_mapear(self, marcas):
        """Onde cada marca da revisão fica no código: [{id, c, de, ate}] pelos pontos dela (página a partir de 1,
        x e y em pontos a partir do alto), usando o SyncTeX guardado com a cópia de revisão."""
        proj = self._projeto_aberto()
        raiz = self._raiz(revisao.info(proj).get('raiz'))
        saida = []
        for m in (marcas or [])[:400]:
            achados = []
            for ponto in (m.get('pontos') or [])[:6]:
                try:
                    r = revisao.sincronizar(proj, raiz, int(ponto[0]), float(ponto[1]), float(ponto[2]))
                except (LookupError, ValueError, TypeError, IndexError, OSError):
                    continue
                rel = os.path.relpath(r['arquivo'], str(proj))
                if not rel.startswith('..'):
                    achados.append((rel.replace(os.sep, '/'), r['linha']))
            if achados:
                c = max({a for a, _ in achados}, key=lambda a: sum(1 for x, _ in achados if x == a))
                linhas = [l for a, l in achados if a == c]
                saida.append({'id': m.get('id'), 'c': c, 'de': min(linhas), 'ate': max(linhas)})
            else:
                saida.append({'id': m.get('id'), 'c': None})
        return saida

    def rpc_revisao_ver(self, c, linha, coluna=0):
        return revisao.ver(self._projeto_aberto(), str(self._p(c)), linha, coluna)

    def rpc_synctex_ver(self, raiz, c, linha, coluna=0):
        return sincronia.ver(self._raiz(raiz), str(self._p(c)), linha, coluna)
