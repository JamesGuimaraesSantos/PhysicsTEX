"""Agentes de IA (Claude, Antigravity, Codex) no painel do projeto (o processo fica em assistente.py).

Parte da classe Nucleo (nucleo.py): os métodos `rpc_*` daqui são chamados pela página como os outros.
"""
import re
import time
from pathlib import Path

from . import assistente, locais


class AgentesMixin:
    # ------------------------------------------------------------------ agentes de IA (Claude, Antigravity, Codex)
    def _conversa(self, projeto=None):
        """A conversa do projeto: as mensagens (de qualquer agente) e a sessão de cada agente."""
        projeto = projeto or self.projeto
        c = dict((self._dados_projeto(projeto).get('assistente') or {}) if projeto else {})
        sessoes = dict(c.get('sessoes') or {})
        if c.get('sessao') and 'claude' not in sessoes:          # até a 3.2 só havia o Claude
            sessoes['claude'] = c['sessao']
        c['sessoes'] = sessoes
        c['mensagens'] = [dict(m, agente=m.get('agente') or 'claude') for m in c.get('mensagens') or []]
        return c

    def _agente(self, agente=None):
        return agente if agente in assistente.ORDEM else self.cfg.get('agente_padrao') or 'claude'

    def _alvo_agente(self):
        """(pasta onde o agente trabalha, modo): a pasta da leitura (só ler) ou o projeto aberto."""
        if self.leitura:
            return Path(self.leitura['pasta']), 'leitura'
        return self.projeto, 'projeto'

    def rpc_assistente_estado(self, agente=None, forcar=False):
        estado = self.assistente.estado(self._agente(agente), bool(forcar))
        estado['mensagens'] = self._conversa(self._alvo_agente()[0]).get('mensagens') or []
        estado['bloqueado'] = bool(not self.leitura and self.projeto and self.projeto == self._pasta_tutorial())
        return estado

    def rpc_assistente_agentes(self, forcar=False):
        """Os três agentes: instalado? conectado? (para o menu do ✦ e as configurações)"""
        return self.assistente.estados(bool(forcar))

    def rpc_assistente_uso(self, agente):
        return assistente.uso(self._agente(agente))

    def rpc_assistente_verificar_uso(self):
        return assistente.verificar_uso_claude(locais.pasta_cache() / 'verificar-uso')

    def rpc_assistente_modelos(self, agente):
        return assistente.agente(self._agente(agente)).modelos()

    def _chave_modelo(self, agente):
        return 'assistente_modelo' if agente == 'claude' else 'assistente_modelo_' + agente

    def _modelo(self, agente):
        return self.cfg.get(self._chave_modelo(agente)) or ''

    def _esforco(self, padrao):
        """O esforço escolhido nas Configurações; o painel usa 'medium' por padrão e as consultas rápidas, 'low'."""
        esforco = str(self.cfg.get('assistente_esforco') or padrao).lower()
        return esforco if esforco in ('low', 'medium', 'high') else padrao

    def _resetar_modelo_padrao(self, ag, modelo_antigo, motivo=''):
        """Em conflito de modelo/esforço, volta o agente para o Padrão e avisa a página."""
        chave = self._chave_modelo(ag)
        ag_nome = assistente.agente(ag).nome
        with self.lock:
            self.cfg[chave] = ''
            if str(modelo_antigo or '').startswith('esforço '):
                self.cfg['assistente_esforco'] = 'medium'
            self._salvar_cfg()
            cfg_copia = dict(self.cfg)
        msg = f'Conflito com o modelo “{modelo_antigo}” no {ag_nome}: trocado automaticamente para o modelo Padrão.'
        self.emitir('modelo_fallback', {
            'agente': ag, 'agente_nome': ag_nome, 'modelo': str(modelo_antigo or ''),
            'motivo': str(motivo or '')[:240], 'mensagem': msg, 'cfg': cfg_copia,
        })
        return msg

    def _consulta_rapida_segura(self, base, prompt, ag, esforco='low', timeout=90):
        modelo = self._modelo(ag)
        return assistente.consulta_rapida(
            base, prompt, ident=ag, modelo=modelo, esforco=esforco, timeout=timeout,
            ao_fallback=self._resetar_modelo_padrao,
        )

    def rpc_assistente_enviar(self, pedido, contexto='', agente=None, imagens=None):
        """Manda o pedido ao agente, na pasta do projeto (ou da leitura). A resposta chega pelos eventos 'assistente'."""
        projeto, modo = self._alvo_agente()
        if not projeto:
            raise LookupError('Nenhum projeto aberto.')
        if modo == 'projeto' and self.projeto == self._pasta_tutorial():
            raise PermissionError('No projeto do tutorial os agentes não editam nada. Abra um projeto seu.')
        pedido = str(pedido or '').strip()[:20000]
        if not pedido:
            raise ValueError('Escreva o pedido.')
        agente = self._agente(agente)
        conversa = self._conversa(projeto)
        sessao = conversa['sessoes'].get(agente)

        def terminou(fim):
            atual = self._conversa(projeto)
            msgs = (atual.get('mensagens') or [])[-39:]
            msgs.append({'pedido': pedido, 'resposta': fim.get('texto', ''), 'erro': fim.get('erro', ''), 'agente': agente,
                         'editados': fim.get('editados', []), 'quando': int(time.time()), 'duracao': fim.get('duracao')})
            sessoes = dict(atual['sessoes'], **{agente: fim.get('sessao') or atual['sessoes'].get(agente)})
            self._gravar_projeto(projeto, {'assistente': {'sessoes': sessoes, 'mensagens': msgs}})

        texto = (str(contexto or '')[:30000] + '\n\n' + pedido) if contexto else pedido
        anteriores = [m for m in conversa['mensagens'] if m.get('resposta') or m.get('pedido')]
        if not sessao and anteriores:
            # trocou de agente no meio da conversa: o novo não viu nada; vai junto um resumo das últimas mensagens
            nomes = {i: assistente.agente(i).nome for i in assistente.ORDEM}
            linhas = []
            for m in anteriores[-6:]:
                linhas.append('Pessoa: %s\n%s: %s' % (m['pedido'][:1500], nomes.get(m.get('agente'), 'Agente'),
                                                       (m.get('resposta') or m.get('erro') or '(sem resposta)')[:1500]))
            texto = ('[Conversa até aqui neste projeto, com outro agente de IA; continue a partir dela]\n'
                     + '\n\n'.join(linhas) + '\n\n[Novo pedido]\n' + texto)
        if modo == 'leitura':
            imagens = [str(i) for i in imagens or [] if re.fullmatch(r'marcas/M\d{1,4}\.png', str(i))]
        else:
            imagens = [str(i) for i in imagens or [] if re.fullmatch(r'\.physicstex/scan/pagina-\d{2,3}\.(png|jpg|jpeg|webp|bmp|gif)', str(i), re.I)]
        esforco = self._esforco('medium')
        diretrizes = str(self.cfg.get('assistente_diretrizes') or '').strip() if modo == 'projeto' else ''
        self.assistente.enviar(projeto, texto, sessao, self._modelo(agente), bool(self.cfg.get('assistente_internet')),
                               terminou, agente, modo=modo, imagens=imagens, esforco=esforco,
                               ao_fallback=self._resetar_modelo_padrao, diretrizes=diretrizes)
        return True

    def rpc_assistente_base(self, c):
        """O arquivo como estava antes do último pedido ao agente (None se não existia)."""
        return self.assistente.foto.get(str(c or '').strip('/'))

    def rpc_assistente_parar(self):
        return self.assistente.parar()

    def rpc_assistente_nova(self):
        """Nova conversa: os agentes esquecem o que foi dito antes neste projeto (ou nesta leitura)."""
        alvo = self._alvo_agente()[0]
        if alvo:
            self._gravar_projeto(alvo, {'assistente': {'sessoes': {}, 'mensagens': []}})
        return True

    def rpc_assistente_limpar(self):
        """Limpa as mensagens exibidas no chat sem perder a sessão ativa dos agentes."""
        alvo = self._alvo_agente()[0]
        if alvo:
            dados = self._dados_projeto(alvo).get('assistente') or {}
            sessoes = dados.get('sessoes') if isinstance(dados.get('sessoes'), dict) else {}
            self._gravar_projeto(alvo, {'assistente': {'sessoes': sessoes, 'mensagens': []}})
        return True

    def rpc_assistente_entrar(self, agente=None):
        ag = assistente.agente(self._agente(agente))
        if not ag.programa() and not ag.instalar_cmd:
            self.rpc_abrir_url(ag.pagina)
            return {'pagina': ag.pagina}
        if not self.assistente.entrar(ag.id):
            raise RuntimeError('Não achei um terminal para abrir. Rode "%s" num terminal.' % ag.comando_entrar(ag.programa_nome))
        return True
