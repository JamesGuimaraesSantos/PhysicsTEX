// Nuvem (3.5). O botão da nuvem abre a TELA DA NUVEM enquanto o projeto não vai para lugar nenhum: as contas (GitHub,
// Google Drive, OneDrive, Dropbox), cada uma conectada pelo navegador, sem terminal, e onde este projeto fica. Com o
// projeto já guardado num serviço, o mesmo botão abre o PAINEL LATERAL, curto: situação, destinos, Enviar agora,
// Trazer, envio automático e histórico. Também aqui: o "Baixar da nuvem" da tela inicial e a seção das Configurações.
import { rpc, ouvir, instalarPacotes } from './ponte.js';
import { $, $$, el, esc, avisar, modal, menu, haQuanto, fecharModal } from './ui.js';
import { icone } from './icones.js';

const SIT = { novo: 'novo', mudou: 'mudou', apagado: 'apagado', renomeado: 'renomeado', trazer: 'vem de lá', conflito: 'nos dois lados' };
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const tempoEspera = (s) => (s >= 60 ? plural(Math.round(s / 60), 'minuto', 'minutos') : plural(s, 'segundo', 'segundos'));

export const SERVICOS = [
  { id: 'github', nome: 'GitHub', ic: 'github', frase: 'Guarda cada versão (dá para voltar a qualquer uma). O melhor para usar o projeto em mais de um computador.' },
  { id: 'drive', nome: 'Google Drive', ic: 'svDrive', frase: 'Uma cópia da pasta, com o PDF. O Drive guarda as versões anteriores de cada arquivo.' },
  { id: 'onedrive', nome: 'OneDrive', ic: 'nuvem', frase: 'Uma cópia da pasta, com o PDF, na sua conta da Microsoft.' },
  { id: 'dropbox', nome: 'Dropbox', ic: 'svCaixa', frase: 'Uma cópia da pasta, com o PDF. O Dropbox guarda as versões anteriores.' },
];
const nomeServico = (id) => SERVICOS.find((s) => s.id === id)?.nome || id;
const icServico = (tipo) => SERVICOS.find((s) => s.id === tipo)?.ic || 'nuvem';
const LINK_ID_GOOGLE = 'https://rclone.org/drive/#making-your-own-client-id';
// a conta de um tipo (se houver mais de uma: a com ID próprio, depois a criada pelo PhysicsTEX, depois a primeira)
const remotoDe = (contas, tipo) => (contas?.servicos || []).filter((x) => x.tipo === tipo)
  .sort((a, b) => (b.id_proprio - a.id_proprio) || (b.nosso - a.nosso))[0];

export class Nuvem {
  constructor(app) {
    this.app = app;
    this.corpo = $('#nuvem-corpo');
    this.estado = null;
    this.agendadoAte = 0;
    this.trabalhando = null;      // 'enviando' | 'trazendo' + destino
    this.tela = null;             // a tela da nuvem, quando aberta: { corpo, vista }
    ouvir('nuvem', (ev) => this._evento(ev));
    setInterval(() => { if (this.agendadoAte && this.visivel()) this._desenharStatus(); }, 1000);
  }

  visivel() { return this.app.painelAberto && this.app.painel === 'nuvem'; }

  async atualizar({ contas = false } = {}) {
    try { this.estado = await rpc('nuvem_estado', { contas }); } catch (e) { return; }
    if (!this.estado.agendado) this.agendadoAte = 0;
    this._selo();
    if (this.visivel()) this.desenhar();
    if (this.tela && this.tela.vista === 'contas') this._desenharTela();
    this.aoMudarContas?.();
  }

  // o botão da nuvem (barra de ícones): projeto sem destino → a tela da nuvem; com destino → o painel lateral
  async botao() {
    if (this.visivel()) { this.app.mostrarPainel('nuvem', false); return; }
    if (!this.estado || this.estado.projeto !== this.app.projeto?.caminho) await this.atualizar();
    if (this.estado?.destinos?.length) this.app.mostrarPainel('nuvem', true);
    else this.abrirTela();
  }

  // "gdrive · PhysicsTEX/X" → "Google Drive" (o nome do serviço, não o do rclone)
  _rotuloDestino(nome) {
    const n = String(nome || '').replace(/ · .*/, '');
    return (this.estado?.contas?.servicos || []).find((s) => s.nome === n)?.rotulo || n;
  }

  _servicoDo(d) { return d.tipo === 'git' ? 'github' : (this.estado?.contas?.servicos || []).find((s) => s.nome === d.remoto)?.tipo || 'rclone'; }

  // ------------------------------------------------------------ eventos do núcleo
  _evento(ev) {
    if (ev.estado === 'conexao') { this._conexao(ev); return; }
    const doProjeto = this.app.projeto && ev.caminho === this.estado?.projeto;
    if (ev.estado === 'agendado') { if (doProjeto) this.agendadoAte = Date.now() + ev.em * 1000; }
    else if (ev.estado === 'enviando' || ev.estado === 'trazendo') { this.trabalhando = { tipo: ev.estado, destino: ev.destino }; this.agendadoAte = 0; }
    else if (ev.estado === 'parado') this.trabalhando = null;
    else if (ev.estado === 'erro') {
      avisar(`Nuvem (${this._rotuloDestino(ev.destino)}): ${ev.texto}`, 'erro', { tempo: 9000, clique: () => this.app.mostrarPainel('nuvem') });
    } else if (ev.estado === 'ok' && ev.motivo !== 'automático' && ev.motivo !== 'ao abrir') {
      avisar(`${this._rotuloDestino(ev.destino)}: ${ev.texto}.`, 'ok', { tempo: 3500 });
    } else if (ev.estado === 'conflito') {
      const n = ev.arquivos.length;
      avisar(`${n === 1 ? '1 arquivo mudou' : `${n} arquivos mudaram`} aqui e em ${this._rotuloDestino(ev.destino)}: nada foi sobrescrito. Clique para comparar e escolher.`,
        'aviso', { tempo: 15000, clique: () => this.comparar(ev.destino) });
    } else if (ev.estado === 'trouxe') {
      avisar(`${ev.texto} ao abrir o projeto (mudanças feitas em outro computador).`, 'info', { tempo: 7000, clique: () => this.app.mostrarPainel('nuvem') });
    } else if (ev.estado === 'atrasado') {
      avisar(`O GitHub tem ${plural(ev.atras, 'versão nova', 'versões novas')} deste projeto. Clique para trazer.`, 'aviso', { tempo: 10000, clique: () => this.trazer() });
    }
    if (doProjeto || ev.estado === 'parado' || ev.estado === 'contas') this.atualizar();
  }

  _selo() {
    const s = $('#selo-nuvem');
    if (!s) return;
    const e = this.estado;
    let classe = '';
    if (e?.destinos?.length) {
      const ultimo = e.historico?.[e.historico.length - 1];
      classe = this.trabalhando || e.rodando ? 'enviando' : e.agendado ? 'pendente' : ultimo && !ultimo.ok ? 'erro' : 'ok';
    }
    s.className = 'selo-nuvem' + (classe ? ' ' + classe : ' oculto');
    const b = s.closest('button');
    if (b) b.title = { ok: 'Nuvem: tudo enviado', pendente: 'Nuvem: envio automático em breve', enviando: 'Nuvem: enviando…', erro: 'Nuvem: o último envio falhou' }[classe] || 'Nuvem: guardar o projeto no GitHub, Google Drive, OneDrive ou Dropbox';
  }

  // ------------------------------------------------------------ painel lateral (curto)
  desenhar() {
    const e = this.estado, c = this.corpo;
    if (!c) return;
    c.innerHTML = '';
    if (!e) { c.append(el('<div class="nv-vazio">Carregando…</div>')); return; }
    if (!e.projeto || !e.destinos.length) {
      c.append(el(`<div class="nv-vazio">${this.app.projeto?.somenteLeitura ? 'O projeto do tutorial não vai para a nuvem.' : !e.projeto ? 'Abra um projeto para guardá-lo na nuvem.' : 'Este projeto ainda não vai para a nuvem.'}</div>`));
      if (e.projeto) { const b = el(`<button class="botao primario">${icone('nuvem')}Escolher onde guardar</button>`); b.onclick = () => this.abrirTela(); c.append(b); }
      return;
    }
    c.append(el('<div class="nv-status"></div>'));
    this._desenharStatus();
    for (const [nome, arquivos] of Object.entries(e.conflitos || {})) {
      if (!arquivos?.length) continue;
      const q = el(`<div class="nv-conflito">${icone('aviso')}<div><b>${arquivos.length === 1 ? '1 arquivo mudou' : `${arquivos.length} arquivos mudaram`} aqui e em ${esc(this._rotuloDestino(nome))}</b>
        <span>Nada foi sobrescrito. Compare as versões e escolha qual fica (ou as duas).</span>
        <button class="botao primario">${icone('pergunta')}Comparar e escolher</button></div></div>`);
      $('button', q).onclick = () => this.comparar(nome);
      c.append(q);
    }
    for (const [i, d] of e.destinos.entries()) {
      const ultimo = e.ultimo?.[d.nome], serv = this._servicoDo(d);
      const onde = d.tipo === 'git' ? d.nome.replace(/^GitHub · /, '') : `${d.remoto}:${d.pasta}`;
      const linha = el(`<div class="nv-destino" title="${esc(onde)}"><span class="nv-ic">${icone(icServico(serv))}</span>
        <div class="nv-txt"><b>${esc(nomeServico(serv) === 'rclone' ? d.remoto : nomeServico(serv))}</b><span class="nv-quando">${ultimo ? 'enviado ' + haQuanto(ultimo) : 'ainda sem envio'}</span></div>
        <button class="bt-mini" title="Mais opções">${icone('maisOpcoes')}</button></div>`);
      $('.bt-mini', linha).onclick = (ev) => {
        const r = ev.currentTarget.getBoundingClientRect();
        menu(r.left - 180, r.bottom + 4, [
          { texto: onde, icone: icServico(serv), classe: 'fraco', acao: () => {} },
          d.tipo === 'git' && /^https:\/\/github\.com\//.test(d.url) ? { texto: 'Abrir no navegador', icone: 'externo', acao: () => rpc('abrir_url', { url: d.url.replace(/\.git$/, '') }) } : null,
          '-',
          { texto: 'Parar de enviar para cá', icone: 'x', perigo: true, acao: () => this._remover(i, d) },
        ]);
      };
      c.append(linha);
    }
    if (e.git?.repo && e.destinos.some((d) => d.tipo === 'git') && (e.git.alterados || e.git.frente)) {
      c.append(el(`<div class="nv-nota">${e.git.alterados ? plural(e.git.alterados, 'arquivo mudou', 'arquivos mudaram') : ''}${e.git.alterados && e.git.frente ? '; ' : ''}${e.git.frente ? plural(e.git.frente, 'versão a enviar', 'versões a enviar') : ''}</div>`));
    }
    const acoes = el(`<div class="nv-acoes"><button class="botao primario" title="Envia agora as mudanças para todos os destinos">${icone('enviarNuvem')}Enviar agora</button>
      <button class="botao" title="Traz o que mudou na nuvem (feito em outro computador)">${icone('trazerNuvem')}Trazer</button></div>`);
    const [bEnviar, bTrazer] = $$('button', acoes);
    bEnviar.onclick = () => this.enviar();
    bTrazer.onclick = () => this.trazer();
    if (this.trabalhando || e.rodando) { bEnviar.disabled = true; bTrazer.disabled = true; }
    c.append(acoes);
    const auto = el(`<div class="opcao nv-auto" title="Envia sozinho ${tempoEspera(e.espera)} depois do último Ctrl+S, ao trocar de projeto e ao fechar o PhysicsTEX"><div class="txt"><b>Enviar sozinho</b></div><button class="chave${e.auto ? ' ligada' : ''}" role="switch"></button></div>`);
    $('.chave', auto).onclick = async () => { this.estado = await rpc('nuvem_auto', { ligado: !e.auto }); this.desenhar(); this._selo(); };
    c.append(auto);
    if (e.historico?.length) {
      const h = el('<div class="nv-historico"></div>');
      for (const x of e.historico.slice(-5).reverse()) {
        h.append(el(`<div class="nv-linha${x.ok ? '' : ' erro'}" title="${esc(new Date(x.quando * 1000).toLocaleString('pt-BR'))}${x.motivo ? ' · ' + esc(x.motivo) : ''}"><span class="nv-hora">${esc(new Date(x.quando * 1000).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }))}</span>
          <span>${x.acao === 'trazer' ? '↓' : '↑'} ${esc(this._rotuloDestino(x.destino))}: ${esc(x.texto)}</span></div>`));
      }
      c.append(h);
    }
    const conf = el(`<button class="nv-link">${icone('config')}Contas e destinos…</button>`);
    conf.onclick = () => this.abrirTela();
    c.append(conf);
  }

  _desenharStatus() {
    const s = $('.nv-status', this.corpo), e = this.estado;
    if (!s || !e) return;
    let html;
    const ultimo = e.historico?.[e.historico.length - 1];
    if (this.trabalhando || e.rodando) html = `<i class="as-girando"></i>${this.trabalhando?.tipo === 'trazendo' ? 'Trazendo' : 'Enviando'}…`;
    else if (e.agendado) {
      const falta = this.agendadoAte ? Math.max(0, Math.round((this.agendadoAte - Date.now()) / 1000)) : null;
      html = `${icone('relogio')}Envio ${falta == null ? 'em breve' : falta >= 60 ? `em ${Math.floor(falta / 60)} min ${String(falta % 60).padStart(2, '0')} s` : `em ${falta} s`}`;
    } else if (ultimo && !ultimo.ok) html = `${icone('erro')}${esc(ultimo.texto)}`;
    else if (ultimo) html = `${icone('ok')}Tudo enviado · ${esc(haQuanto(ultimo.quando))}`;
    else html = 'Pronto para o primeiro envio.';
    s.className = 'nv-status' + (ultimo && !ultimo.ok && !e.rodando && !e.agendado ? ' erro' : '');
    s.innerHTML = html;
  }

  // ------------------------------------------------------------ a tela da nuvem
  async abrirTela() {
    await this.atualizar({ contas: true });
    const corpo = el('<div class="nt"></div>');
    this.tela = { corpo, vista: 'contas' };
    this._desenharTela();
    await modal({ titulo: 'Nuvem', corpo, classe: 'nt-modal', botoes: [{ texto: 'Fechar', valor: false }],
      aoAbrir: () => { if (this.estado?.contas?.github_pendente) setTimeout(() => this.atualizar(), 1800); } });
    this.tela = null;
  }

  _desenharTela() {
    const t = this.tela, e = this.estado;
    if (!t || !e) return;
    t.vista = 'contas';
    const c = t.corpo, contas = e.contas || {};
    c.innerHTML = `<div class="nt-como">
        <div><span>1</span><b>Conecte uma conta</b>uma vez só, pelo navegador</div>
        <div><span>2</span><b>Escolha onde o projeto fica</b>${e.projeto ? `marque “${esc(e.nome)}” no serviço` : 'abra um projeto e marque o serviço'}</div>
        <div><span>3</span><b>Pronto</b>a cada Ctrl+S, as mudanças sobem sozinhas ${tempoEspera(e.espera)} depois (e ao fechar)</div>
      </div><div class="nt-grade"></div>`;
    const grade = $('.nt-grade', c);
    for (const s of SERVICOS) grade.append(this._cartao(s, contas, e));
    // outros serviços do rclone (configurados fora do app): também podem receber o projeto
    const outros = (contas.servicos || []).filter((s) => !SERVICOS.some((x) => x.id === s.tipo));
    if (outros.length && e.projeto) {
      const o = el('<div class="nt-outros"><span>Outros serviços do rclone:</span></div>');
      for (const s of outros) {
        const usado = e.destinos.some((d) => d.tipo === 'rclone' && d.remoto === s.nome);
        const b = el(`<label class="nt-marcar"><input type="checkbox"${usado ? ' checked' : ''}> ${esc(s.nome)} <i>(${esc(s.rotulo)})</i></label>`);
        $('input', b).onchange = (ev) => { ev.target.checked = usado; this._alternarDestino({ id: s.tipo, nome: s.rotulo }, s, usado); };
        o.append(b);
      }
      c.append(o);
    }
    if (!contas.rclone || !contas.gh) {
      const falta = [!contas.gh && 'o GitHub CLI (gh)', !contas.rclone && 'o rclone (Google Drive, OneDrive e Dropbox)'].filter(Boolean).join(' e ');
      const n = el(`<p class="nt-falta">Falta instalar ${falta}. <button class="link">Abrir as dependências</button></p>`);
      $('button', n).onclick = () => { fecharModal(); import('./config.js').then((m) => m.abrirConfiguracoes(this.app, 'dependencias')); };
      c.append(n);
    }
  }

  // um cartão por serviço: conta, conexão em andamento e "guardar este projeto aqui"
  _cartao(s, contas, e) {
    const cx = e.conexao?.ativa && e.conexao.servico === s.id ? e.conexao : null;
    const remoto = s.id === 'github' ? null : remotoDe(contas, s.id);
    const conta = s.id === 'github' ? contas.github : remoto?.nome;
    const falta = s.id === 'github' ? !contas.gh : !contas.rclone;
    const destino = e.projeto ? e.destinos.find((d) => (s.id === 'github' ? d.tipo === 'git' : d.tipo === 'rclone' && (contas.servicos || []).some((x) => x.nome === d.remoto && x.tipo === s.id))) : null;
    const k = el(`<div class="nt-cartao${conta ? ' conectado' : ''}${destino ? ' usado' : ''}" data-s="${s.id}">
      <div class="nt-cab"><span class="nt-ic">${icone(s.ic)}</span><b>${s.nome}</b><span class="esp"></span>
        <span class="nt-estado" title="${esc(conta ? (s.id === 'github' ? `Conta do GitHub: ${conta}` : `No rclone: ${conta}`) : '')}">${cx ? 'conectando…' : conta ? `${icone('ok')}${esc(s.id === 'github' ? conta : remoto.nosso ? 'conectado' : `conectado (${conta})`)}` : s.id === 'github' && contas.github_pendente ? 'verificando…' : 'não conectado'}</span></div>
      <p class="nt-frase">${s.frase}</p>
      <div class="nt-acao"></div></div>`);
    const acao = $('.nt-acao', k);
    if (cx) acao.append(this._passosConexao(s, cx));
    else if (falta) acao.append(el('<span class="nt-falta-ic">precisa de um programa (veja abaixo)</span>'));
    else if (!conta) {
      // o erro da última tentativa fica no cartão (o aviso some em 10 s) até tentar de novo
      const erro = e.conexao?.erros?.[s.id];
      if (erro) acao.before(el(`<p class="nt-erro">${icone('erro')}<span>Não conectou: ${esc(erro)}</span></p>`));
      const b = el(`<button class="botao primario">${icone('externo')}${erro ? 'Tentar de novo' : 'Conectar'}</button>`);
      b.onclick = () => this._conectar(s.id);
      acao.append(b);
      if (s.id === 'drive') acao.append(this._linkIdProprio());
    } else {
      if (e.projeto) {
        const m = el(`<label class="nt-marcar" title="${destino ? 'Este projeto já vai para cá. Desmarque para parar de enviar.' : 'Guardar este projeto aqui (você confere a lista de arquivos antes)'}"><input type="checkbox"${destino ? ' checked' : ''}> Guardar “${esc(e.nome)}” aqui</label>`);
        $('input', m).onchange = (ev) => { ev.target.checked = !!destino; this._alternarDestino(s, remoto, !!destino); };
        acao.append(m);
      }
      // o "⋯" só aparece quando há o que fazer (um serviço configurado fora do app, o usuário cuida pelo rclone)
      const itens = [
        s.id === 'github' ? { texto: 'Entrar com outra conta', icone: 'externo', acao: () => this._conectar('github') } : null,
        s.id === 'drive' && remoto && !remoto.id_proprio && remoto.nosso ? { texto: 'Usar um ID próprio do Google…', icone: 'config', acao: () => this._vistaIdProprio() } : null,
        remoto?.nosso ? { texto: 'Desconectar', icone: 'x', perigo: true, acao: () => this._desconectar(s, remoto) } : null,
      ].filter(Boolean);
      if (itens.length) {
        const mais = el(`<button class="bt-mini nt-mais" title="Conta">${icone('maisOpcoes')}</button>`);
        mais.onclick = (ev) => { const r = ev.currentTarget.getBoundingClientRect(); menu(r.right - 240, r.bottom + 4, itens); };
        acao.append(mais);
      }
      if (s.id === 'drive' && remoto && !remoto.id_proprio) {
        const aviso = el(`<p class="nt-aviso">${icone('aviso')}<span>O acesso compartilhado do rclone ao Google Drive está sendo desativado em 2026. Se o envio parar de funcionar, <button class="link">use um ID próprio do Google</button>.</span></p>`);
        $('button', aviso).onclick = () => this._vistaIdProprio();
        acao.before(aviso);              // antes da caixinha: as dos cartões lado a lado ficam alinhadas embaixo
      }
    }
    return k;
  }

  _linkIdProprio() {
    const b = el('<button class="link nt-id">com um ID próprio do Google…</button>');
    b.onclick = () => this._vistaIdProprio();
    return b;
  }

  // os passos de uma conexão em andamento, dentro do cartão
  _passosConexao(s, cx) {
    const caixa = el('<div class="nt-passos"></div>');
    const cancelar = el('<button class="botao">Cancelar</button>');
    cancelar.onclick = () => rpc('nuvem_conectar_cancelar').catch(() => {});
    if (cx.passo === 'codigo') {
      caixa.append(el(`<div class="nt-codigo" title="Código de uso único do GitHub">${esc(cx.codigo)}</div>`),
        el('<p>Cole este código na página do GitHub e autorize. Depois, volte aqui: o PhysicsTEX percebe sozinho.</p>'));
      const abrir = el(`<button class="botao primario">${icone('copiar')}Copiar o código e abrir o GitHub</button>`);
      abrir.onclick = async () => {
        try { await navigator.clipboard.writeText(cx.codigo); } catch { /* o código está na tela */ }
        rpc('abrir_url', { url: cx.url }).catch(() => {});
      };
      const linha = el('<div class="nt-botoes"></div>');
      linha.append(abrir, cancelar);
      caixa.append(linha);
    } else if (cx.passo === 'navegador') {
      caixa.append(el(`<p><i class="as-girando"></i> Abri a página do ${esc(s.nome)} no navegador: entre na sua conta e autorize o acesso.</p>`));
      const de = el(`<button class="botao">${icone('externo')}Abrir de novo</button>`);
      de.onclick = () => rpc('abrir_url', { url: cx.url }).catch(() => {});
      const linha = el('<div class="nt-botoes"></div>');
      linha.append(de, cancelar);
      caixa.append(linha);
    } else if (cx.passo === 'criar') {
      // a conta nunca abriu o OneDrive: a Microsoft só o cria quando ele é aberto; o PhysicsTEX tenta sozinho até abrir
      caixa.append(el(`<p><i class="as-girando"></i> Sua conta ainda não tem o ${esc(s.nome)}: a Microsoft só o cria na primeira vez que ele é aberto. Abri o ${esc(s.nome)} no navegador; quando a página dele carregar, o PhysicsTEX continua sozinho.</p>`));
      const de = el(`<button class="botao">${icone('externo')}Abrir o ${esc(s.nome)} de novo</button>`);
      de.onclick = () => rpc('abrir_url', { url: cx.url }).catch(() => {});
      const linha = el('<div class="nt-botoes"></div>');
      linha.append(de, cancelar);
      caixa.append(linha);
    } else {
      caixa.append(el(`<p><i class="as-girando"></i> ${cx.passo === 'terminando' ? 'Autorizado. Terminando…' : 'Preparando…'}</p>`), cancelar);
    }
    return caixa;
  }

  async _conectar(id, extra = {}) {
    try { await rpc('nuvem_conectar', { qual: id, ...extra }); } catch (erro) { avisar(erro.message, 'erro', { tempo: 8000 }); return; }
    this.estado.conexao = { ativa: true, servico: id, passo: 'preparando' };
    if (this.tela) this._desenharTela();
    this.aoMudarContas?.();
  }

  _conexao(ev) {
    if (this.estado) {
      const erros = { ...(this.estado.conexao?.erros || {}) };
      if (ev.passo === 'erro') erros[ev.servico] = ev.texto; else delete erros[ev.servico];
      this.estado.conexao = ['ok', 'erro', 'cancelado'].includes(ev.passo) ? { ativa: false, erros } : { ...ev, ativa: true, erros };
    }
    const nome = nomeServico(ev.servico);
    if (ev.passo === 'ok') {
      avisar(`${nome} conectado.`, 'ok', { tempo: 3500 });
      this.atualizar({ contas: true }).then(() => {
        // conectou com um projeto aberto que ainda não vai para lá: já mostra o primeiro envio
        const e = this.estado, s = SERVICOS.find((x) => x.id === ev.servico);
        const remoto = remotoDe(e?.contas, ev.servico);
        const ja = e?.destinos?.some((d) => (ev.servico === 'github' ? d.tipo === 'git' : d.remoto === remoto?.nome));
        if (this.tela && e?.projeto && !ja && (ev.servico === 'github' ? e.contas.github : remoto)) this._alternarDestino(s, remoto, false);
      });
    } else if (ev.passo === 'erro') avisar(`${nome}: ${ev.texto}`, 'erro', { tempo: 10000 });
    else if (ev.passo === 'cancelado') avisar(`Conexão com o ${nome} cancelada.`, 'info', { tempo: 3000 });
    if (this.tela && this.tela.vista === 'contas') this._desenharTela();
    this.aoMudarContas?.();
  }

  async _desconectar(s, remoto) {
    if (!(await this._confirmarNaTela(`Desconectar o ${s.nome}?`, `O PhysicsTEX esquece a conta (o serviço “${remoto.nome}” sai do rclone). Os projetos que iam para lá param de ser enviados; o que já está lá continua lá.`, 'Desconectar'))) return;
    try { this.estado = await rpc('nuvem_desconectar', { remoto: remoto.nome }); } catch (erro) { avisar(erro.message, 'erro'); }
    this._desenharTela();
  }

  // pergunta dentro da própria tela (o app tem uma janela por vez)
  _confirmarNaTela(titulo, texto, sim) {
    return new Promise((ok) => {
      const t = this.tela;
      if (!t) { ok(false); return; }
      t.vista = 'pergunta';
      t.corpo.innerHTML = `<div class="nt-vista"><h3>${esc(titulo)}</h3><p>${esc(texto)}</p><div class="nt-botoes"><button class="botao">Voltar</button><button class="botao perigo">${esc(sim)}</button></div></div>`;
      const [nao, s] = $$('.nt-botoes button', t.corpo);
      nao.onclick = () => { ok(false); this._desenharTela(); };
      s.onclick = () => { ok(true); };
    });
  }

  // ID próprio do Google (o compartilhado do rclone está sendo desativado)
  _vistaIdProprio() {
    const t = this.tela;
    if (!t) return;
    t.vista = 'id';
    t.corpo.innerHTML = `<div class="nt-vista"><h3>${icone('svDrive')}Google Drive com um ID próprio</h3>
      <p>O rclone usa um acesso compartilhado ao Google Drive que o Google está desativando em 2026. Com um ID próprio (de graça, numa conta do Google), o envio não depende dele:</p>
      <ol><li>No Google Cloud Console, crie um projeto e ative a <b>Google Drive API</b>.</li>
        <li>Em “Tela de consentimento OAuth”, escolha <b>Externo</b> e acrescente o seu e-mail como usuário de teste.</li>
        <li>Em “Credenciais”, crie um <b>ID do cliente OAuth</b> do tipo <b>App para computador</b>.</li>
        <li>Copie o <b>ID do cliente</b> e a <b>chave secreta</b> para cá.</li></ol>
      <p><button class="link nt-guia">${icone('externo')}Passo a passo com imagens (site do rclone)</button></p>
      <div class="campo"><label>ID do cliente</label><input class="entrada" id="nt-cid" spellcheck="false" placeholder="123456789-abc….apps.googleusercontent.com"></div>
      <div class="campo"><label>Chave secreta do cliente</label><input class="entrada" id="nt-csec" spellcheck="false" placeholder="GOCSPX-…"></div>
      <div class="nt-botoes"><button class="botao">Voltar</button><button class="botao primario">${icone('externo')}Conectar com este ID</button></div></div>`;
    $('.nt-guia', t.corpo).onclick = () => rpc('abrir_url', { url: LINK_ID_GOOGLE }).catch(() => {});
    const [voltar, ir] = $$('.nt-botoes button', t.corpo);
    voltar.onclick = () => this._desenharTela();
    ir.onclick = async () => {
      const client_id = $('#nt-cid', t.corpo).value.trim(), client_secret = $('#nt-csec', t.corpo).value.trim();
      if (!client_id || !client_secret) { avisar('Preencha o ID e a chave secreta.', 'aviso'); return; }
      const remoto = (this.estado.contas.servicos || []).find((x) => x.tipo === 'drive' && x.nosso);
      if (remoto) { try { await rpc('nuvem_desconectar', { remoto: remoto.nome }); } catch (erro) { avisar(erro.message, 'erro'); return; } }
      this._desenharTela();
      this._conectar('drive', { client_id, client_secret });
    };
    setTimeout(() => $('#nt-cid', t.corpo)?.focus(), 30);
  }

  // marcar/desmarcar "Guardar este projeto aqui"
  async _alternarDestino(s, remoto, usado) {
    const e = this.estado;
    if (usado) {
      const i = e.destinos.findIndex((d) => (s.id === 'github' ? d.tipo === 'git' : d.remoto === remoto?.nome));
      if (i < 0) return;
      if (!(await this._confirmarNaTela(`Parar de enviar para o ${s.nome}?`, `“${e.nome}” deixa de ir para ${e.destinos[i].nome}. O que já está lá continua lá.`, 'Parar de enviar'))) return;
      this.estado = await rpc('nuvem_remover', { indice: i });
      this._selo();
      this._desenharTela();
      return;
    }
    if (s.id === 'github') this._vistaGit();
    else this._vistaRclone(s, remoto);
  }

  async _vistaGit() {
    const t = this.tela, e = this.estado;
    if (!t) return;
    t.vista = 'confirmar';
    t.corpo.innerHTML = '<div class="nt-vista"><p><i class="as-girando"></i> Conferindo o que vai para o GitHub…</p></div>';
    let previa;
    try { previa = await rpc('nuvem_previa', { destino: { tipo: 'git' } }); } catch (erro) { avisar(erro.message, 'erro'); this._desenharTela(); return; }
    const g = e.git || {};
    const usar = !!(g.repo && g.url && g.mesma_pasta !== false);
    if (g.repo && !g.mesma_pasta) { avisar(`Este projeto está dentro de outro repositório git (${g.raiz}): use o GitHub por lá.`, 'aviso', { tempo: 8000 }); this._desenharTela(); return; }
    const semIgnore = !previa.git?.repo;
    t.corpo.innerHTML = `<div class="nt-vista nv-confirmar"><h3>${icone('github')}${usar ? 'Enviar para o GitHub' : 'Criar um repositório no GitHub'}</h3>
      ${usar ? `<p>Este projeto já é o repositório <b>${esc(g.url.replace(/^https:\/\/github\.com\//, '').replace(/\.git$/, ''))}</b>. Cada envio vira uma versão nova lá.</p>`
        : `<div class="campo"><label>Nome do repositório</label><input class="entrada" id="nv-nome" value="${esc(e.nome_repo)}" spellcheck="false"></div>
        <label class="nv-check"><input type="checkbox" id="nv-privado" checked> Privado (só você vê)</label>`}
      ${semIgnore ? '<label class="nv-check"><input type="checkbox" id="nv-pdf"> Incluir o PDF compilado <span>(cada compilação vira uma versão nova dele; para o PDF, Drive, OneDrive ou Dropbox são melhores)</span></label>' : ''}
      ${listaPrevia(previa, usar ? 'Vão no primeiro envio' : 'Vão para o repositório')}
      <div class="nt-botoes"><button class="botao">Voltar</button><button class="botao primario">${icone('enviarNuvem')}${usar ? 'Enviar' : 'Criar e enviar'}</button></div></div>`;
    const [voltar, ir] = $$('.nt-botoes button', t.corpo);
    voltar.onclick = () => this._desenharTela();
    ir.onclick = () => {
      const destino = { tipo: 'git', incluir_pdf: !!$('#nv-pdf', t.corpo)?.checked };
      if (!usar) destino.criar = { nome: $('#nv-nome', t.corpo).value.trim() || e.nome_repo, privado: $('#nv-privado', t.corpo).checked };
      this._adicionar(destino, usar ? 'Enviando para o GitHub…' : 'Criando o repositório no GitHub…');
    };
  }

  async _vistaRclone(s, remoto) {
    const t = this.tela, e = this.estado;
    if (!t || !remoto) return;
    t.vista = 'confirmar';
    const pasta = `${e.pasta_nuvem}/${e.nome}`;
    t.corpo.innerHTML = `<div class="nt-vista"><p><i class="as-girando"></i> Conferindo o que vai para o ${esc(s.nome)}…</p></div>`;
    let previa;
    try { previa = await rpc('nuvem_previa', { destino: { tipo: 'rclone', remoto: remoto.nome, pasta } }); } catch (erro) { avisar(erro.message, 'erro', { tempo: 9000 }); this._desenharTela(); return; }
    t.corpo.innerHTML = `<div class="nt-vista nv-confirmar"><h3>${icone(s.ic)}Guardar no ${esc(s.nome)}</h3>
      <p>A pasta do projeto vai para <b>${esc(pasta)}</b> no ${esc(s.nome)}. Os temporários do LaTeX ficam de fora; o que você apagar aqui vai para a lixeira de lá.</p>
      ${listaPrevia(previa, 'Vão no primeiro envio')}
      <div class="nt-botoes"><button class="botao">Voltar</button><button class="botao primario">${icone('enviarNuvem')}Enviar</button></div></div>`;
    const [voltar, ir] = $$('.nt-botoes button', t.corpo);
    voltar.onclick = () => this._desenharTela();
    ir.onclick = () => this._adicionar({ tipo: 'rclone', remoto: remoto.nome, pasta }, `Enviando para o ${s.nome}…`);
  }

  async _adicionar(destino, texto) {
    const t = this.tela;
    if (t) t.corpo.innerHTML = `<div class="nt-vista"><p><i class="as-girando"></i> ${esc(texto)}</p></div>`;
    try { this.estado = await rpc('nuvem_adicionar', { destino }); } catch (erro) { avisar(erro.message, 'erro', { tempo: 10000 }); this._desenharTela(); return; }
    fecharModal();                       // pronto: daqui em diante, o botão da nuvem abre o painel lateral
    this.tela = null;
    this.app.mostrarPainel('nuvem', true);
    this.atualizar();
  }

  async _remover(i, d) {
    const ok = await modal({ titulo: 'Parar de enviar para cá?', corpo: `<p>O PhysicsTEX deixa de enviar este projeto para <b>${esc(d.nome)}</b>. O que já está lá continua lá.</p>`,
      botoes: [{ texto: 'Cancelar', valor: false }, { texto: 'Parar de enviar', classe: 'perigo', valor: true }] });
    if (!ok) return;
    this.estado = await rpc('nuvem_remover', { indice: i });
    this.desenhar();
    this._selo();
  }

  async enviar() {
    if (this.app.editor.sujos().length) await this.app.salvar({ compilar: false });
    try { await rpc('nuvem_enviar'); } catch (erro) { avisar(erro.message, 'erro'); }
  }

  async trazer() {
    if (this.app.editor.sujos().length) await this.app.salvar({ compilar: false });
    this.trabalhando = { tipo: 'trazendo', destino: '' };
    if (this.visivel()) this.desenhar();
    let r = [];
    try { r = await rpc('nuvem_trazer'); } catch (erro) { avisar(erro.message, 'erro', { tempo: 9000 }); }
    this.trabalhando = null;
    if (r.some((x) => x.arquivos)) {
      for (const c of new Set(r.flatMap((x) => x.mudados || []))) if (this.app.editor.tem(c)) this.app._mudouFora({ c, existe: true });
      this.app.compilar();
    }
    this.atualizar();
  }
}

function listaPrevia(previa, titulo) {
  const n = previa.total || 0;
  if (!n) return '<p class="nv-nada">Nada novo para enviar (já está tudo lá).</p>';
  const linhas = previa.lista.slice(0, 400).map(([s, a]) => `<div><span class="nv-sit-${esc(s)}">${esc(SIT[s] || s)}</span>${esc(a)}</div>`).join('');
  return `<div class="nv-previa"><b>${esc(titulo)}: ${plural(n, 'arquivo', 'arquivos')}</b><div class="nv-lista">${linhas}${previa.lista.length > 400 ? `<div>… e mais ${previa.lista.length - 400}</div>` : ''}</div></div>`;
}

// ---------------------------------------------------------------- tela inicial: baixar um projeto da nuvem
// "Baixar da nuvem" (tela inicial): os quatro serviços aparecem sempre. Num serviço ainda não conectado, a própria tela
// faz o que falta: instala o programa (gh ou rclone, com a permissão do sistema) e conecta a conta pelo navegador; ao
// conectar, a lista de projetos daquele serviço aparece ali mesmo.
export async function baixarDaNuvem(app) {
  const nv = app.nuvem;
  try {
    await nv.atualizar({ contas: true });
    for (let i = 0; i < 6 && nv.estado?.contas?.github_pendente; i++) {
      if (!i) avisar('Verificando a conta do GitHub…', 'info', { tempo: 2000 });
      await new Promise((r) => setTimeout(r, 1500));
      await nv.atualizar({ contas: true });
    }
  } catch (e) { avisar(e.message, 'erro'); return; }
  if (!nv.estado) { avisar('Não consegui ver as contas da nuvem.', 'erro'); return; }
  const contas = () => nv.estado?.contas || {};
  // os quatro serviços (conectados ou não) e os outros serviços do rclone, configurados fora do app
  const origensAgora = () => {
    const c = contas(), usados = new Set();
    const lista = SERVICOS.map((sv) => {
      const remoto = sv.id === 'github' ? null : remotoDe(c, sv.id);
      if (remoto) usados.add(remoto.nome);
      return { id: sv.id, sv, nome: sv.nome, ic: sv.ic, conectado: sv.id === 'github' ? !!c.github : !!remoto,
        alvo: sv.id === 'github' ? 'github' : remoto?.nome, falta: sv.id === 'github' ? !c.gh : !c.rclone };
    });
    for (const r of c.servicos || []) {
      if (usados.has(r.nome)) continue;
      lista.push({ id: r.nome, nome: SERVICOS.some((x) => x.id === r.tipo) ? `${r.rotulo} (${r.nome})` : `${r.rotulo} (${r.nome})`, ic: icServico(r.tipo), conectado: true, alvo: r.nome });
    }
    return lista;
  };
  let origens = origensAgora();
  const ultimo = app.projetos.find((p) => p.existe)?.caminho;
  let mae = ultimo ? ultimo.replace(/\/[^/]+$/, '') : '';
  let origem = origens.find((o) => o.conectado) || origens[0], itens = [], escolhido = null, carregadoDe = null, instalando = false;
  const corpo = el(`<div class="nv-baixar">
    <div class="segmentos nv-origens"></div>
    <input class="entrada nv-filtro" placeholder="Buscar…" spellcheck="false">
    <div class="nv-itens"></div>
    <div class="campo"><label>Guardar em</label><div class="nv-pasta"><span class="nv-mae"></span><button class="botao">${icone('pastaAbrir')}Escolher…</button></div></div>
  </div>`);
  const lista = $('.nv-itens', corpo);
  const desenharAbas = () => {
    const abas = $('.nv-origens', corpo);
    abas.innerHTML = origens.map((o) => `<button data-o="${esc(o.id)}" class="${o.id === origem.id ? 'ativo' : ''}${o.conectado ? '' : ' desligado'}" title="${o.conectado ? '' : 'Ainda não conectado: clique para conectar'}">${icone(o.ic)}${esc(o.nome)}</button>`).join('');
    $$('button', abas).forEach((b) => { b.onclick = () => { origem = origens.find((o) => o.id === b.dataset.o); mostrar(); }; });
  };
  const desenharItens = () => {
    const f = $('.nv-filtro', corpo).value.toLowerCase();
    lista.innerHTML = '';
    const vis = itens.filter((x) => !f || (x.nome + ' ' + (x.desc || '')).toLowerCase().includes(f));
    if (!vis.length) lista.append(el(`<div class="nv-vazio">${itens.length ? 'Nada com esse nome.' : origem.id === 'github' ? 'Nenhum repositório.' : `Nenhum projeto na pasta ${esc(nv.estado.pasta_nuvem)} desse serviço.`}</div>`));
    for (const x of vis) {
      const b = el(`<button class="nv-item${escolhido === x ? ' escolhido' : ''}"><b>${esc(x.nome)}</b>${x.privado ? '<span class="nv-tag">privado</span>' : ''}<span>${esc(x.desc || '')}</span><i>${esc(x.quando ? haQuanto(Date.parse(x.quando) / 1000) : '')}</i></button>`);
      b.onclick = () => { escolhido = x; desenharItens(); };
      b.ondblclick = () => { escolhido = x; $('.modal-pe .primario')?.click(); };
      lista.append(b);
    }
  };
  const carregar = async () => {
    const o = origem;
    lista.innerHTML = '<div class="nv-vazio"><i class="as-girando"></i> Carregando…</div>';
    escolhido = null; itens = []; carregadoDe = o.id;
    try {
      const r = await rpc('nuvem_listar', { origem: o.alvo });
      if (origem.id !== o.id) return;                // trocou de serviço enquanto carregava
      itens = o.id === 'github'
        ? r.map((x) => ({ nome: x.name, desc: x.description || x.nameWithOwner, quando: x.updatedAt, privado: x.isPrivate, url: x.url }))
        : r.map((x) => ({ nome: x.nome, quando: x.quando }));
    } catch (erro) { if (origem.id === o.id) lista.innerHTML = `<div class="nv-vazio erro">${esc(erro.message)}</div>`; return; }
    desenharItens();
  };
  // serviço ainda não conectado: instalar o programa (se faltar) e conectar, ali mesmo
  const desenharConectar = () => {
    const sv = origem.sv, c = contas(), e = nv.estado;
    const cx = e.conexao?.ativa && e.conexao.servico === sv.id ? e.conexao : null;
    const programa = sv.id === 'github' ? 'GitHub CLI (gh)' : 'rclone';
    const dep = sv.id === 'github' ? 'gh' : 'rclone';
    const caixa = el(`<div class="nv-conectar"><div class="nv-conectar-cab"><span class="nt-ic">${icone(sv.ic)}</span><b>${esc(sv.nome)}</b><span class="esp"></span><span class="nt-estado">não conectado</span></div>
      <p>${sv.frase}</p><div class="nv-conectar-acao"></div></div>`);
    const acao = $('.nv-conectar-acao', caixa);
    if (cx) acao.append(nv._passosConexao(sv, cx));
    else if (origem.falta || instalando) {
      acao.append(el(`<p>Para usar o ${esc(sv.nome)}, o PhysicsTEX precisa do <b>${programa}</b>${sv.id === 'github' ? '' : ', que também conecta o Google Drive, o OneDrive e o Dropbox'}. Depois de instalar, a conta é conectada pelo navegador.</p>`));
      const b = el(`<button class="botao primario">${icone('baixar')}Instalar e conectar</button>`);
      const term = el('<div class="terminal oculto"></div>');
      b.disabled = instalando;
      b.onclick = async () => {
        instalando = true; b.disabled = true; term.classList.remove('oculto');
        const ok = await instalarPacotes([dep], (ev) => { term.textContent += ev.texto + (ev.texto.endsWith('\n') ? '' : '\n'); term.scrollTop = term.scrollHeight; });
        instalando = false;
        await nv.atualizar({ contas: true });
        if (ok && !(origensAgora().find((o) => o.id === sv.id)?.falta)) nv._conectar(sv.id);
        else { b.disabled = false; mostrar(); }
      };
      acao.append(b, term);
    } else {
      const erro = e.conexao?.erros?.[sv.id];
      if (erro) acao.append(el(`<p class="nt-erro">${icone('erro')}<span>Não conectou: ${esc(erro)}</span></p>`));
      const b = el(`<button class="botao primario">${icone('externo')}${erro ? 'Tentar de novo' : 'Conectar'}</button>`);
      b.onclick = () => nv._conectar(sv.id);
      acao.append(b);
      acao.append(el(`<p class="nv-conectar-nota">${sv.id === 'github' ? 'O GitHub mostra um código de uso único aqui; você o cola na página do GitHub e autoriza.' : `Abre a página do ${esc(sv.nome)} no navegador: você entra na sua conta e autoriza.`}</p>`));
    }
    lista.innerHTML = '';
    lista.append(caixa);
  };
  const mostrar = () => {
    origens = origensAgora();
    origem = origens.find((o) => o.id === origem.id) || origens[0];
    desenharAbas();
    $('.nv-filtro', corpo).classList.toggle('invisivel', !origem.conectado);    // invisível, não some: a janela não muda de altura
    if (!origem.conectado) { carregadoDe = null; desenharConectar(); return; }
    if (carregadoDe !== origem.id) carregar(); else if (!lista.querySelector('.erro, .as-girando')) desenharItens();
  };
  const mostrarMae = () => { $('.nv-mae', corpo).textContent = mae || '(escolha uma pasta)'; };
  $('.nv-filtro', corpo).addEventListener('input', desenharItens);
  $('.nv-pasta .botao', corpo).onclick = async () => {
    const p = await rpc('escolher_pasta', { titulo: 'Onde guardar o projeto baixado', inicial: mae || null }).catch(() => null);
    if (p) { mae = p; mostrarMae(); }
  };
  mostrarMae();
  nv.aoMudarContas = () => { if (corpo.isConnected) mostrar(); };
  mostrar();
  const ok = await modal({ titulo: 'Baixar um projeto da nuvem', corpo, classe: 'nv-modal largo-medio', fecharFora: false, fecharEsc: false,
    botoes: [{ texto: 'Cancelar', valor: false }, { texto: 'Baixar e abrir', classe: 'primario', valor: true, acao: () => {
      if (!origem.conectado) { avisar(`Conecte o ${origem.nome} primeiro.`, 'aviso'); return false; }
      if (!escolhido) { avisar('Escolha um projeto da lista.', 'aviso'); return false; }
      if (!mae) { avisar('Escolha onde guardar.', 'aviso'); return false; }
      return true;
    } }] });
  nv.aoMudarContas = null;
  if (nv.estado?.conexao?.ativa) rpc('nuvem_conectar_cancelar').catch(() => {});      // fechou no meio: não deixa pela metade
  if (!ok) return;
  avisar(`Baixando ${escolhido.nome}…`, 'info', { tempo: 4000 });
  const o = origem.id === 'github' ? { tipo: 'git', url: escolhido.url, nome: escolhido.nome } : { tipo: 'rclone', remoto: origem.alvo, nome: escolhido.nome };
  try {
    const caminho = await rpc('nuvem_baixar', { origem: o, pasta_mae: mae });
    await app.abrirProjeto(caminho);
    avisar(`${escolhido.nome} baixado. A nuvem já está ligada neste projeto.`, 'ok', { tempo: 5000 });
  } catch (erro) { avisar(erro.message, 'erro', { tempo: 10000 }); }
}

// ---------------------------------------------------------------- comparar e escolher (conflitos)
// Arquivos que mudaram aqui e na nuvem desde a última sincronização: nada foi sobrescrito. Para cada um, a pessoa vê as
// duas versões lado a lado e escolhe: a daqui, a de lá ou as duas (a de lá fica ao lado, com "(nuvem)" ou "(GitHub)"
// no nome). O que for substituído continua guardado: lá, em .versoes; aqui, na recuperação (ou no histórico do git).
Nuvem.prototype.comparar = async function (nome) {
  const nv = this;
  await nv.atualizar();
  const arquivos = nv.estado?.conflitos?.[nome] || [];
  if (!arquivos.length) { avisar('Não há mais nada para comparar.', 'ok'); return; }
  const git = /^GitHub/.test(nome), la = git ? 'do GitHub' : `da nuvem (${nv._rotuloDestino(nome)})`, rotulo = git ? 'GitHub' : 'nuvem';
  const escolhas = Object.fromEntries(arquivos.map((a) => [a, 'ambas']));
  const corpo = el(`<div class="cmp">
    <p class="cmp-intro">${arquivos.length === 1 ? 'Este arquivo mudou' : 'Estes arquivos mudaram'} <b>aqui</b> e <b>${esc(la)}</b> desde a última sincronização.
      Nada foi sobrescrito. Escolha qual versão fica: <b>As duas</b> guarda a ${git ? 'do GitHub' : 'da nuvem'} ao lado, com “(${rotulo})” no nome.
      A versão que sair continua guardada (${git ? 'no histórico do git' : 'em .versoes, na nuvem, e na recuperação, neste computador'}).</p>
    <div class="cmp-lista"></div></div>`);
  const lista = $('.cmp-lista', corpo);
  const fmt = (b) => (b < 1024 ? `${b} bytes` : b < 1048576 ? `${(b / 1024).toFixed(1).replace('.', ',')} KB` : `${(b / 1048576).toFixed(1).replace('.', ',')} MB`);
  for (const a of arquivos) {
    const linha = el(`<div class="cmp-arq"><div class="cmp-cab"><span class="cmp-nome" title="${esc(a)}">${esc(a)}</span>
      <div class="segmentos cmp-esc"><button data-v="aqui">Esta daqui</button><button data-v="la">A ${git ? 'do GitHub' : 'da nuvem'}</button><button data-v="ambas" class="ativo">As duas</button></div>
      <button class="botao cmp-ver">${icone('lado')}Comparar</button></div><div class="cmp-diff oculto"></div></div>`);
    $$('.cmp-esc button', linha).forEach((b) => { b.onclick = () => { escolhas[a] = b.dataset.v; $$('.cmp-esc button', linha).forEach((x) => x.classList.toggle('ativo', x === b)); }; });
    const caixa = $('.cmp-diff', linha);
    $('.cmp-ver', linha).onclick = async () => {
      if (!caixa.classList.contains('oculto')) { caixa.classList.add('oculto'); return; }
      caixa.classList.remove('oculto');
      if (caixa.dataset.pronto) return;
      caixa.innerHTML = '<div class="nv-vazio"><i class="as-girando"></i> Buscando as duas versões…</div>';
      try {
        const r = await rpc('nuvem_comparar', { destino: nome, arquivo: a });
        caixa.dataset.pronto = '1';
        if (r.binario || !r.aqui || !r.la) {
          caixa.innerHTML = `<div class="cmp-bin"><div><b>Aqui</b>${r.aqui ? fmt(r.aqui.tamanho) : 'apagado'}</div><div><b>${esc(la)}</b>${r.la ? fmt(r.la.tamanho) : 'apagado'}</div>
            ${r.binario ? '<p>Arquivo que não é texto (imagem, PDF…): não dá para mostrar as linhas. Na dúvida, fique com as duas.</p>' : ''}</div>`;
          return;
        }
        const ln = (n) => (n == null ? '' : n);
        const cel = (t) => (t == null ? '<span class="cmp-vazio">—</span>' : esc(t) || '&nbsp;');
        caixa.innerHTML = `<div class="cmp-resumo">${r.diferencas === 1 ? '1 linha diferente' : `${r.diferencas} linhas diferentes`}</div>
          <div class="cmp-grade"><div class="cmp-tit">Aqui</div><div class="cmp-tit">${esc(la)}</div>
          ${r.linhas.map((x) => (x.t === 'pulo' ? '<div class="cmp-pulo">⋯</div><div class="cmp-pulo">⋯</div>'
            : `<div class="cmp-l ${x.t}${x.t === 'mudou' && x.a == null ? ' sem' : ''}"><i>${ln(x.na)}</i><code>${cel(x.a)}</code></div><div class="cmp-l ${x.t} lado-la${x.t === 'mudou' && x.l == null ? ' sem' : ''}"><i>${ln(x.nl)}</i><code>${cel(x.l)}</code></div>`)).join('')}</div>`;
      } catch (e) { caixa.innerHTML = `<div class="nv-vazio erro">${esc(e.message)}</div>`; }
    };
    lista.append(linha);
  }
  if (arquivos.length === 1) setTimeout(() => $('.cmp-ver', lista)?.click(), 50);       // um só: já abre a comparação
  const ok = await modal({ titulo: 'Comparar e escolher', corpo, classe: 'largo cmp-modal',
    botoes: [{ texto: 'Agora não', valor: false }, { texto: 'Aplicar as escolhas', classe: 'primario', icone: 'ok', valor: true }] });
  if (!ok) return;
  try {
    const r = await rpc('nuvem_resolver', { destino: nome, escolhas });
    nv.estado = r.estado; nv.desenhar(); nv._selo();
    if (r.conflitos?.length) { avisar('Mais alguma coisa mudou enquanto isso: compare de novo.', 'aviso', { tempo: 6000 }); nv.comparar(nome); }
    else avisar('Pronto: as escolhas foram aplicadas e os dois lados estão iguais.', 'ok', { tempo: 5000 });
  } catch (e) { avisar(e.message, 'erro', { tempo: 10000 }); }
};

// ---------------------------------------------------------------- Configurações → Nuvem: só leva à tela da nuvem
export function secaoConfig(app, corpo, h, p) {
  h('Nuvem');
  p('As contas (GitHub, Google Drive, OneDrive e Dropbox) e onde cada projeto fica estão na tela da nuvem, que abre pelo botão da nuvem na barra de ícones. O PhysicsTEX não guarda senha: usa o login do GitHub CLI (gh) e do rclone deste computador.');
  const b = el(`<button class="botao">${icone('nuvem')}Abrir a tela da nuvem</button>`);
  b.onclick = () => { fecharModal(); app.nuvem.abrirTela(); };
  corpo.append(b);
}
