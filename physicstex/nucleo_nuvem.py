"""Nuvem: GitHub, Google Drive e outros serviços (o trabalho pesado fica em nuvem.py).

Parte da classe Nucleo (nucleo.py): os métodos `rpc_*` daqui são chamados pela página como os outros.
"""
import re
import time
from pathlib import Path

from . import nuvem


class NuvemMixin:
    # ------------------------------------------------------------------ nuvem (GitHub, Google Drive e outros)
    def _projeto_nuvem(self):
        if not self.projeto:
            raise LookupError('Nenhum projeto aberto.')
        if self.projeto == self._pasta_tutorial():
            raise PermissionError('O projeto do tutorial não vai para a nuvem.')
        return self.projeto

    def rpc_nuvem_estado(self, contas=False):
        r = {'contas': self.nuvem.contas(novamente=bool(contas)), 'pasta_nuvem': nuvem.PASTA_NUVEM, 'espera': nuvem.ESPERA_AUTO,
             'conexao': self.conexao.situacao()}
        if self.projeto and self.projeto != self._pasta_tutorial():
            r.update(self.nuvem.estado(self.projeto), projeto=str(self.projeto), nome=self.projeto.name,
                     nome_repo=nuvem.nome_repositorio(self.projeto.name), principal=self._principal())
            r['destinos'] = [dict(d, nome=nuvem.nome_destino(d)) for d in r['destinos']]
        return r

    def rpc_nuvem_previa(self, destino):
        """O que vai no primeiro envio para este destino (para mostrar antes de ligar a nuvem)."""
        projeto = self._projeto_nuvem()
        if destino.get('tipo') == 'git':
            info = nuvem.git_info(projeto)
            lista = nuvem.git_lista(projeto) if info.get('repo') else nuvem.arquivos_locais(projeto)
            return {'lista': lista[:2000], 'total': len(lista), 'git': info}
        d = nuvem.destino_limpo(dict(destino, pasta=destino.get('pasta') or '%s/%s' % (nuvem.PASTA_NUVEM, projeto.name)))
        if not d:
            raise ValueError('Destino inválido.')
        # o primeiro envio já é uma sincronização segura: o que só existe aqui vai, o que só existe lá vem, e o que
        # existe dos dois lados com conteúdo diferente fica para comparar (nada é apagado nem sobrescrito)
        plano = nuvem.rclone_planejar(projeto, d, nuvem.ler_base(projeto, d))
        lista = [('novo', x) for x in plano['enviar']] + [('trazer', x) for x in plano['trazer']] + [('conflito', x) for x in plano['conflitos']]
        return {'lista': lista[:2000], 'total': len(lista), 'pasta': d['pasta']}

    def rpc_nuvem_adicionar(self, destino):
        """Liga a nuvem num destino (já confirmado pela pessoa) e faz o primeiro envio."""
        projeto = self._projeto_nuvem()
        cfg = self.nuvem.config(projeto)
        if destino.get('tipo') == 'git':
            info = nuvem.git_info(projeto)
            if info.get('repo') and not info.get('mesma_pasta'):
                raise ValueError('Este projeto está dentro de outro repositório git (%s); use o GitHub por lá.' % info['raiz'])
            criar = destino.get('criar')
            info = nuvem.git_preparar(projeto, criar_github=criar if criar else None, url=destino.get('url') or None,
                                      incluir_pdf=bool(destino.get('incluir_pdf', True)), principal=self._principal())
            if not info.get('url'):
                raise RuntimeError('O projeto ficou sem endereço no GitHub.')
            novo = {'tipo': 'git', 'url': info['url'], 'confirmado': True}
            if 'enviados' in info:     # repositório criado agora: a criação já levou tudo
                destinos = [d for d in cfg['destinos'] if d['tipo'] != 'git'] + [novo]
                self.nuvem.gravar(projeto, destinos=destinos)
                n = info['enviados']
                self.nuvem.registrar(projeto, {'ok': True, 'acao': 'enviar', 'destino': nuvem.nome_destino(novo), 'quando': int(time.time()),
                                               'motivo': 'primeiro envio', 'texto': 'Repositório criado com %d arquivo%s' % (n, '' if n == 1 else 's')})
                return self.rpc_nuvem_estado()
        else:
            novo = nuvem.destino_limpo({'tipo': 'rclone', 'remoto': destino.get('remoto'), 'confirmado': True,
                                        'pasta': destino.get('pasta') or '%s/%s' % (nuvem.PASTA_NUVEM, projeto.name)})
            if not novo:
                raise ValueError('Destino inválido.')
        destinos = [d for d in cfg['destinos'] if nuvem.nome_destino(d) != nuvem.nome_destino(novo)] + [novo]
        self.nuvem.gravar(projeto, destinos=destinos)
        self.nuvem.enviar(projeto, 'primeiro envio', indices=[len(destinos) - 1])
        return self.rpc_nuvem_estado()

    def rpc_nuvem_remover(self, indice):
        """Para de usar um destino (o que já está na nuvem fica lá)."""
        projeto = self._projeto_nuvem()
        destinos = self.nuvem.config(projeto)['destinos']
        if 0 <= int(indice) < len(destinos):
            destinos.pop(int(indice))
        self.nuvem.gravar(projeto, destinos=destinos)
        if not destinos:
            self.nuvem.cancelar_agendado(projeto)
        return self.rpc_nuvem_estado()

    def rpc_nuvem_auto(self, ligado):
        projeto = self._projeto_nuvem()
        self.nuvem.gravar(projeto, auto=bool(ligado))
        if not ligado:
            self.nuvem.cancelar_agendado(projeto)
        return self.rpc_nuvem_estado()

    def rpc_nuvem_enviar(self):
        return self.nuvem.enviar(self._projeto_nuvem(), 'pedido por você')

    def rpc_nuvem_trazer(self):
        return self.nuvem.trazer(self._projeto_nuvem())

    def rpc_nuvem_comparar(self, destino, arquivo):
        return self.nuvem.comparar(self._projeto_nuvem(), destino, arquivo)

    def rpc_nuvem_resolver(self, destino, escolhas):
        if not isinstance(escolhas, dict) or any(v not in ('aqui', 'la', 'ambas') for v in escolhas.values()):
            raise ValueError('Escolha inválida.')
        projeto = self._projeto_nuvem()
        for a in escolhas:                          # só arquivos dentro do projeto
            if Path(a).is_absolute() or '..' in Path(a).parts:
                raise ValueError('Arquivo inválido: %s' % a)
        r = self.nuvem.resolver(projeto, destino, escolhas)
        return dict(r, estado=self.rpc_nuvem_estado())

    def rpc_nuvem_fechar(self):
        """A janela vai fechar: o envio automático que estava esperando sai agora, num processo à parte."""
        if self.projeto and self.projeto != self._pasta_tutorial():
            return self.nuvem.ao_fechar(self.projeto)
        return False

    def rpc_nuvem_conectar(self, qual, client_id='', client_secret=''):
        """Entrar numa conta pelo navegador, sem terminal (os passos chegam pelos eventos 'nuvem')."""
        if client_id and not (re.fullmatch(r'[\w.-]{10,200}', client_id) and re.fullmatch(r'[\w.-]{6,200}', client_secret or '')):
            raise ValueError('O ID ou o segredo do cliente não parecem certos: copie de novo do Google Cloud.')
        return self.conexao.iniciar(qual, client_id or '', client_secret or '')

    def rpc_nuvem_conectar_cancelar(self):
        return self.conexao.cancelar()

    def rpc_nuvem_desconectar(self, remoto):
        nuvem.desconectar(remoto)
        return self.rpc_nuvem_estado(contas=True)

    def rpc_nuvem_listar(self, origem):
        """Para "Baixar da nuvem": os repositórios do GitHub ou as pastas de projeto de um serviço do rclone."""
        if origem == 'github':
            return nuvem.github_listar()
        return nuvem.rclone_listar(origem)

    def rpc_nuvem_baixar(self, origem, pasta_mae):
        """Traz um projeto da nuvem para uma pasta nova e o registra (a nuvem já fica ligada nele)."""
        mae = Path(pasta_mae).expanduser()
        if not mae.is_dir():
            raise FileNotFoundError('A pasta não existe: %s' % pasta_mae)
        caminho, destino = nuvem.baixar(origem, mae)
        p = Path(caminho).resolve()
        self._gravar_projeto(p, {'nuvem': {'destinos': [destino], 'auto': True, 'historico': [], 'ultimo': {}}})
        self._registrar(p)
        return str(p)
