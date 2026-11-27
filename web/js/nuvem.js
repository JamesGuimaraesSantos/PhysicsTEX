// Nuvem (3.0): o painel que guarda o projeto no GitHub (git) e no Google Drive ou outro serviço (rclone),
// a confirmação do primeiro envio, o "Baixar da nuvem" da tela inicial e a seção das Configurações.
import { rpc, ouvir } from './ponte.js';
import { $, $$, el, esc, avisar, modal, menu, haQuanto } from './ui.js';
import { icone } from './icones.js';

const SIT = { novo: 'novo', mudou: 'mudou', apagado: 'apagado', renomeado: 'renomeado' };
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const tempoEspera = (s) => (s >= 60 ? plural(Math.round(s / 60), 'minuto', 'minutos') : plural(s, 'segundo', 'segundos'));

export class Nuvem {
  constructor(app) {
    this.app = app;
    this.corpo = $('#nuvem-corpo');
    this.estado = null;
    this.agendadoAte = 0;
    this.trabalhando = null;      // 'enviando' | 'trazendo' + destino
    ouvir('nuvem', (ev) => this._evento(ev));
    setInterval(() => { if (this.agendadoAte && this.visivel()) this._desenharStatus(); }, 1000);
  }

  visivel() { return this.app.painelAberto && this.app.painel === 'nuvem'; }

  async atualizar({ contas = false } = {}) {
    try { this.estado = await rpc('nuvem_estado', { contas }); } catch (e) { return; }
    if (!this.estado.agendado) this.agendadoAte = 0;
    this._selo();
    if (this.visivel()) this.desenhar();
  }

  // ------------------------------------------------------------ eventos do núcleo
  _evento(ev) {
    const doProjeto = this.app.projeto && ev.caminho === this.estado?.projeto;
    if (ev.estado === 'agendado') { if (doProjeto) this.agendadoAte = Date.now() + ev.em * 1000; }
    else if (ev.estado === 'enviando' || ev.estado === 'trazendo') { this.trabalhando = { tipo: ev.estado, destino: ev.destino }; this.agendadoAte = 0; }
    else if (ev.estado === 'parado') this.trabalhando = null;
    else if (ev.estado === 'erro') {
      avisar(`Nuvem (${ev.destino}): ${ev.texto}`, 'erro', { tempo: 9000, clique: () => this.app.mostrarPainel('nuvem') });
    } else if (ev.estado === 'ok' && ev.motivo !== 'automático' && ev.motivo !== 'ao abrir') {
      avisar(`${ev.destino}: ${ev.texto}.`, 'ok', { tempo: 3500 });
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
    if (b) b.title = { ok: 'Nuvem: tudo enviado', pendente: 'Nuvem: envio automático em breve', enviando: 'Nuvem: enviando…', erro: 'Nuvem: o último envio falhou' }[classe] || 'Nuvem: guardar o projeto no GitHub ou no Google Drive';
  }

  // ------------------------------------------------------------ painel
  desenhar() {
    const e = this.estado, c = this.corpo;
    if (!c) return;
    c.innerHTML = '';
    if (!e) { c.append(el('<div class="nv-vazio">Carregando…</div>')); return; }
    if (!e.projeto) {
      c.append(el(`<div class="nv-vazio">${this.app.projeto?.somenteLeitura ? 'O projeto do tutorial não vai para a nuvem.' : 'Abra um projeto para guardá-lo na nuvem.'}</div>`));
      const b = el(`<button class="botao">${icone('baixar')}Baixar um projeto da nuvem</button>`);
      b.onclick = () => baixarDaNuvem(this.app);
      c.append(b);
      return;
    }
    if (!e.destinos.length) { this._opcoes(c, true); return; }

    c.append(el('<div class="nv-status"></div>'));
    this._desenharStatus();
    for (const [i, d] of e.destinos.entries()) {
      const ultimo = e.ultimo?.[d.nome];
      const bloco = el(`<div class="nv-destino"><span class="nv-ic">${icone(d.tipo === 'git' ? 'github' : 'nuvem')}</span>
        <div class="nv-txt"><b>${esc(d.tipo === 'git' ? 'GitHub' : this._rotuloServico(d.remoto))}</b><span>${esc(d.tipo === 'git' ? d.nome.replace(/^GitHub · /, '') : `${d.remoto}:${d.pasta}`)}</span>
        <span class="nv-quando">${ultimo ? 'Último envio ' + haQuanto(ultimo) : 'Ainda sem envio'}</span></div>
        <button class="bt-mini" title="Mais opções">${icone('maisOpcoes')}</button></div>`);
      $('.bt-mini', bloco).onclick = (ev) => {
        const r = ev.currentTarget.getBoundingClientRect();
        menu(r.left, r.bottom + 4, [
          d.tipo === 'git' && /^https:\/\/github\.com\//.test(d.url) ? { texto: 'Abrir no navegador', icone: 'externo', acao: () => rpc('abrir_url', { url: d.url.replace(/\.git$/, '') }) } : null,
          { texto: 'Parar de usar este destino', icone: 'x', perigo: true, acao: () => this._remover(i, d) },
        ]);
      };
      c.append(bloco);
    }
    if (e.git?.repo && e.destinos.some((d) => d.tipo === 'git')) {
      const pend = e.git.alterados, frente = e.git.frente;
      if (pend || frente) c.append(el(`<div class="nv-nota">${pend ? plural(pend, 'arquivo mudou', 'arquivos mudaram') + ' desde o último envio ao GitHub' : ''}${pend && frente ? '; ' : ''}${frente ? plural(frente, 'versão ainda não subiu', 'versões ainda não subiram') : ''}.</div>`));
    }
    const acoes = el(`<div class="nv-acoes"><button class="botao primario">${icone('enviarNuvem')}Enviar agora</button><button class="botao">${icone('trazerNuvem')}Trazer da nuvem</button></div>`);
    const [bEnviar, bTrazer] = $$('button', acoes);
    bEnviar.onclick = () => this.enviar();
    bTrazer.onclick = () => this.trazer();
    if (this.trabalhando || e.rodando) { bEnviar.disabled = true; bTrazer.disabled = true; }
    c.append(acoes);
    const auto = el(`<div class="opcao nv-auto"><div class="txt"><b>Enviar sozinho</b><span>${tempoEspera(e.espera)} depois do último Ctrl+S, ao trocar de projeto e ao fechar o PhysicsTEX.</span></div><button class="chave${e.auto ? ' ligada' : ''}" role="switch"></button></div>`);
    $('.chave', auto).onclick = async () => { this.estado = await rpc('nuvem_auto', { ligado: !e.auto }); this.desenhar(); this._selo(); };
    c.append(auto);
    if (e.historico?.length) {
      const h = el('<div class="nv-historico"><h4>Histórico</h4></div>');
      for (const x of e.historico.slice(-8).reverse()) {
        h.append(el(`<div class="nv-linha${x.ok ? '' : ' erro'}" title="${esc(new Date(x.quando * 1000).toLocaleString('pt-BR'))}"><span class="nv-hora">${esc(new Date(x.quando * 1000).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }))}</span>
          <span>${x.acao === 'trazer' ? '↓' : '↑'} ${esc(x.destino.replace(/ · .*/, ''))} · ${esc(x.texto)}${x.motivo && x.motivo !== 'pedido por você' && x.motivo !== 'manual' ? ` <i>(${esc(x.motivo)})</i>` : ''}</span></div>`));
      }
      c.append(h);
    }
    const mais = el(`<button class="nv-link">${icone('mais')}Guardar também em outro lugar</button>`);
    mais.onclick = () => { mais.remove(); this._opcoes(c, false); };
    c.append(mais);
  }

  _desenharStatus() {
    const s = $('.nv-status', this.corpo), e = this.estado;
    if (!s || !e) return;
    let html;
    const ultimo = e.historico?.[e.historico.length - 1];
    if (this.trabalhando || e.rodando) html = `<i class="as-girando"></i>${this.trabalhando?.tipo === 'trazendo' ? 'Trazendo de' : 'Enviando para'} ${esc((this.trabalhando?.destino || '').replace(/ · .*/, '') || 'a nuvem')}…`;
    else if (e.agendado) {
      const falta = this.agendadoAte ? Math.max(0, Math.round((this.agendadoAte - Date.now()) / 1000)) : null;
      html = `${icone('relogio')}Envio automático ${falta == null ? 'em breve' : falta >= 60 ? `em ${Math.floor(falta / 60)} min ${String(falta % 60).padStart(2, '0')} s` : `em ${falta} s`}`;
    } else if (ultimo && !ultimo.ok) html = `${icone('erro')}${esc(ultimo.texto)}`;
    else if (ultimo) html = `${icone('ok')}Tudo enviado · ${esc(haQuanto(ultimo.quando))}`;
    else html = 'Pronto para o primeiro envio.';
    s.className = 'nv-status' + (ultimo && !ultimo.ok && !e.rodando && !e.agendado ? ' erro' : '');
    s.innerHTML = html;
  }

  _rotuloServico(nome) {
    const s = this.estado?.contas?.servicos?.find((x) => x.nome === nome);
    return s ? s.rotulo : nome;
  }

  // ------------------------------------------------------------ escolher onde guardar
  _opcoes(c, primeira) {
    const e = this.estado, contas = e.contas || {};
    if (primeira) c.append(el(`<div class="nv-intro"><b>Guarde este projeto na nuvem</b> para não perder nada e poder abri-lo em outro computador.
      Nada sai daqui antes de você escolher e confirmar: o primeiro envio mostra a lista de arquivos.</div>`));
    const usados = new Set((e.destinos || []).map((d) => d.tipo === 'git' ? 'git' : 'rclone:' + d.remoto));
    // GitHub
    if (!usados.has('git')) {
      const g = e.git || {};
      let linha, botao = null;
      if (!contas.git) linha = 'Falta o git (Configurações → Dependências).';
      else if (g.repo && !g.mesma_pasta) linha = `Este projeto está dentro de outro repositório (${esc(g.raiz)}).`;
      else if (g.repo && g.url) { linha = g.github ? `Este projeto já é o repositório <b>${esc(g.url.replace(/^https:\/\/github\.com\//, '').replace(/\.git$/, ''))}</b>.` : `Já aponta para ${esc(g.url)}.`; botao = ['Usar este repositório', () => this._confirmarGit({ usar: true })]; }
      else if (!contas.gh) linha = 'Para criar o repositório, falta o GitHub CLI (Configurações → Dependências).';
      else if (contas.github_pendente) linha = '<i class="as-girando"></i> Verificando a conta do GitHub…';
      else if (!contas.github) { linha = 'Nenhuma conta do GitHub conectada.'; botao = ['Entrar no GitHub', () => conectar(this.app, 'github')]; }
      else { linha = `Cria um repositório <b>privado</b> na conta <b>${esc(contas.github)}</b>.`; botao = ['Criar repositório', () => this._confirmarGit({ usar: false })]; }
      const cartao = el(`<div class="nv-cartao"><div class="nv-cab">${icone('github')}<b>GitHub</b></div>
        <p>Guarda cada versão (dá para voltar a qualquer uma) e é o melhor para usar o projeto em mais de um computador: ao abrir, o PhysicsTEX traz o que mudou no outro.</p>
        <p class="nv-sit">${linha}</p></div>`);
      if (botao) { const b = el(`<button class="botao primario">${esc(botao[0])}</button>`); b.onclick = botao[1]; cartao.append(b); }
      c.append(cartao);
    }
    // Google Drive e outros serviços do rclone
    const servicos = (contas.servicos || []).filter((s) => !usados.has('rclone:' + s.nome));
    const cartao = el(`<div class="nv-cartao"><div class="nv-cab">${icone('nuvem')}<b>Google Drive e outros serviços</b></div>
      <p>Uma cópia da pasta inteira (com o PDF) na pasta <b>${esc(e.pasta_nuvem)}</b> do serviço. No Google Drive, o que você apagar aqui vai para a lixeira de lá, e ele guarda as versões anteriores de cada arquivo.</p></div>`);
    if (!contas.rclone) cartao.append(el('<p class="nv-sit">Falta o rclone (Configurações → Dependências).</p>'));
    for (const s of servicos) {
      const b = el(`<button class="botao${s.tipo === 'drive' ? ' primario' : ''}">${icone('nuvem')}Guardar em ${esc(s.rotulo)} (${esc(s.nome)})</button>`);
      b.onclick = () => this._confirmarRclone(s);
      cartao.append(b);
    }
    if (contas.rclone) {
      const links = el('<div class="nv-links"></div>');
      if (!(contas.servicos || []).some((s) => s.tipo === 'drive')) {
        const b = el(`<button class="botao primario">${icone('externo')}Conectar o Google Drive</button>`);
        b.onclick = () => conectar(this.app, 'drive');
        cartao.append(b);
      }
      const outro = el('<button class="nv-link">Outro serviço (OneDrive, Dropbox, Nextcloud…)</button>');
      outro.onclick = () => conectar(this.app, 'outro');
      const atual = el('<button class="nv-link">Já configurei: atualizar a lista</button>');
      atual.onclick = () => this.atualizar({ contas: true });
      links.append(outro, atual);
      cartao.append(links);
    }
    c.append(cartao);
  }

  async _confirmarGit({ usar }) {
    const e = this.estado;
    let previa;
    try { previa = await rpc('nuvem_previa', { destino: { tipo: 'git' } }); } catch (erro) { avisar(erro.message, 'erro'); return; }
    const semIgnore = !previa.git?.repo;
    const corpo = el(`<div class="nv-confirmar">
      ${usar ? `<p>As mudanças deste projeto vão para <b>${esc(e.git.url)}</b>. Daqui em diante, cada envio vira uma versão nova lá.</p>`
        : `<div class="campo"><label>Nome do repositório</label><input class="entrada" id="nv-nome" value="${esc(e.nome_repo)}" spellcheck="false"></div>
        <label class="nv-check"><input type="checkbox" id="nv-privado" checked> Privado (só você vê)</label>`}
      ${semIgnore ? `<label class="nv-check"><input type="checkbox" id="nv-pdf"> Incluir o PDF compilado <span>(cada compilação vira uma versão nova dele e o repositório cresce; o Google Drive é melhor para o PDF)</span></label>` : ''}
      ${listaPrevia(previa, usar ? 'Vão no primeiro envio' : 'Vão para o repositório')}
    </div>`);
    const ok = await modal({ titulo: usar ? 'Enviar para o GitHub' : 'Criar repositório no GitHub', corpo, classe: 'nv-modal',
      botoes: [{ texto: 'Cancelar', valor: false }, { texto: usar ? 'Enviar' : 'Criar e enviar', classe: 'primario', valor: true }] });
    if (!ok) return;
    const destino = { tipo: 'git', incluir_pdf: !!$('#nv-pdf', corpo)?.checked };
    if (!usar) destino.criar = { nome: $('#nv-nome', corpo).value.trim() || e.nome_repo, privado: $('#nv-privado', corpo).checked };
    await this._adicionar(destino, usar ? 'Enviando para o GitHub…' : 'Criando o repositório no GitHub…');
  }

  async _confirmarRclone(s) {
    const e = this.estado;
    const pasta = `${e.pasta_nuvem}/${e.nome}`;
    let previa;
    avisar(`Conferindo o que vai para ${s.rotulo}…`, 'info', { tempo: 2000 });
    try { previa = await rpc('nuvem_previa', { destino: { tipo: 'rclone', remoto: s.nome, pasta } }); } catch (erro) { avisar(erro.message, 'erro', { tempo: 9000 }); return; }
    const corpo = el(`<div class="nv-confirmar"><p>A pasta do projeto vai para <b>${esc(s.nome)}:${esc(pasta)}</b> (${esc(s.rotulo)}). Os temporários do LaTeX ficam de fora.</p>
      ${listaPrevia(previa, 'Vão no primeiro envio')}</div>`);
    const ok = await modal({ titulo: `Guardar em ${s.rotulo}`, corpo, classe: 'nv-modal',
      botoes: [{ texto: 'Cancelar', valor: false }, { texto: 'Enviar', classe: 'primario', valor: true }] });
    if (ok) await this._adicionar({ tipo: 'rclone', remoto: s.nome, pasta }, `Enviando para ${s.rotulo}…`);
  }

  async _adicionar(destino, texto) {
    avisar(texto, 'info', { tempo: 3000 });
    try { this.estado = await rpc('nuvem_adicionar', { destino }); } catch (erro) { avisar(erro.message, 'erro', { tempo: 10000 }); return; }
    this.app.mostrarPainel('nuvem');
    this.atualizar();
  }

  async _remover(i, d) {
    const ok = await modal({ titulo: 'Parar de usar este destino', corpo: `<p>O PhysicsTEX deixa de enviar para <b>${esc(d.nome)}</b>. O que já está lá continua lá.</p>`,
      botoes: [{ texto: 'Cancelar', valor: false }, { texto: 'Parar de usar', classe: 'perigo', valor: true }] });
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

async function conectar(app, qual) {
  try {
    await rpc('nuvem_conectar', { qual });
    avisar(qual === 'outro' ? 'Abri o assistente do rclone num terminal. Quando terminar, clique em "atualizar a lista".' : 'Abri um terminal: siga as instruções (o navegador abre para autorizar). Depois volte aqui.', 'info', { tempo: 8000 });
    const ate = Date.now() + 5 * 60000;
    clearInterval(app._tConectar);
    app._tConectar = setInterval(async () => {
      if (Date.now() > ate) { clearInterval(app._tConectar); return; }
      const c = await rpc('nuvem_estado', { contas: true }).catch(() => null);
      const pronto = c && (qual === 'github' ? c.contas.github : qual === 'drive' ? c.contas.servicos.some((s) => s.tipo === 'drive') : false);
      if (pronto) { clearInterval(app._tConectar); avisar('Conectado.', 'ok'); app.nuvem.atualizar({ contas: true }); }
    }, 4000);
  } catch (erro) { avisar(erro.message, 'erro'); }
}

// ---------------------------------------------------------------- tela inicial: baixar um projeto da nuvem
export async function baixarDaNuvem(app) {
  let estado;
  try {
    estado = await rpc('nuvem_estado', { contas: true });
    for (let i = 0; i < 6 && estado.contas.github_pendente; i++) {
      if (!i) avisar('Verificando a conta do GitHub…', 'info', { tempo: 2000 });
      await new Promise((r) => setTimeout(r, 1500));
      estado = await rpc('nuvem_estado', {});
    }
  } catch (e) { avisar(e.message, 'erro'); return; }
  const contas = estado.contas;
  const origens = [];
  if (contas.github) origens.push({ id: 'github', nome: 'GitHub', ic: 'github' });
  for (const s of contas.servicos || []) origens.push({ id: s.nome, nome: `${s.rotulo} (${s.nome})`, ic: 'nuvem' });
  if (!origens.length) {
    await modal({ titulo: 'Baixar da nuvem', corpo: '<p>Nenhuma conta conectada ainda. Em Configurações → Nuvem você entra no GitHub ou conecta o Google Drive.</p>', botoes: [{ texto: 'Entendi', classe: 'primario', valor: true }] });
    return;
  }
  const ultimo = app.projetos.find((p) => p.existe)?.caminho;
  let mae = ultimo ? ultimo.replace(/\/[^/]+$/, '') : '';
  let origem = origens[0], itens = [], escolhido = null;
  const corpo = el(`<div class="nv-baixar">
    <div class="segmentos nv-origens">${origens.map((o) => `<button data-o="${esc(o.id)}">${icone(o.ic)}${esc(o.nome)}</button>`).join('')}</div>
    <input class="entrada nv-filtro" placeholder="Buscar…" spellcheck="false">
    <div class="nv-itens"></div>
    <div class="campo"><label>Guardar em</label><div class="nv-pasta"><span class="nv-mae"></span><button class="botao">${icone('pastaAbrir')}Escolher…</button></div></div>
  </div>`);
  const lista = $('.nv-itens', corpo);
  const desenharItens = () => {
    const f = $('.nv-filtro', corpo).value.toLowerCase();
    lista.innerHTML = '';
    const vis = itens.filter((x) => !f || (x.nome + ' ' + (x.desc || '')).toLowerCase().includes(f));
    if (!vis.length) lista.append(el(`<div class="nv-vazio">${itens.length ? 'Nada com esse nome.' : origem.id === 'github' ? 'Nenhum repositório.' : `Nenhum projeto na pasta ${esc(estado.pasta_nuvem)} desse serviço.`}</div>`));
    for (const x of vis) {
      const b = el(`<button class="nv-item${escolhido === x ? ' escolhido' : ''}"><b>${esc(x.nome)}</b>${x.privado ? '<span class="nv-tag">privado</span>' : ''}<span>${esc(x.desc || '')}</span><i>${esc(x.quando ? haQuanto(Date.parse(x.quando) / 1000) : '')}</i></button>`);
      b.onclick = () => { escolhido = x; desenharItens(); };
      b.ondblclick = () => { escolhido = x; $('.modal-pe .primario')?.click(); };
      lista.append(b);
    }
  };
  const carregar = async () => {
    $$('.nv-origens button', corpo).forEach((b) => b.classList.toggle('ativo', b.dataset.o === origem.id));
    lista.innerHTML = '<div class="nv-vazio"><i class="as-girando"></i> Carregando…</div>';
    escolhido = null;
    try {
      const r = await rpc('nuvem_listar', { origem: origem.id });
      itens = origem.id === 'github'
        ? r.map((x) => ({ nome: x.name, desc: x.description || x.nameWithOwner, quando: x.updatedAt, privado: x.isPrivate, url: x.url }))
        : r.map((x) => ({ nome: x.nome, quando: x.quando }));
    } catch (erro) { itens = []; lista.innerHTML = `<div class="nv-vazio erro">${esc(erro.message)}</div>`; return; }
    desenharItens();
  };
  const mostrarMae = () => { $('.nv-mae', corpo).textContent = mae || '(escolha uma pasta)'; };
  $$('.nv-origens button', corpo).forEach((b) => { b.onclick = () => { origem = origens.find((o) => o.id === b.dataset.o); carregar(); }; });
  $('.nv-filtro', corpo).addEventListener('input', desenharItens);
  $('.nv-pasta .botao', corpo).onclick = async () => {
    const p = await rpc('escolher_pasta', { titulo: 'Onde guardar o projeto baixado', inicial: mae || null }).catch(() => null);
    if (p) { mae = p; mostrarMae(); }
  };
  mostrarMae();
  carregar();
  const ok = await modal({ titulo: 'Baixar um projeto da nuvem', corpo, classe: 'nv-modal largo-medio',
    botoes: [{ texto: 'Cancelar', valor: false }, { texto: 'Baixar e abrir', classe: 'primario', valor: true, acao: () => {
      if (!escolhido) { avisar('Escolha um projeto da lista.', 'aviso'); return false; }
      if (!mae) { avisar('Escolha onde guardar.', 'aviso'); return false; }
      return true;
    } }] });
  if (!ok) return;
  avisar(`Baixando ${escolhido.nome}…`, 'info', { tempo: 4000 });
  const o = origem.id === 'github' ? { tipo: 'git', url: escolhido.url, nome: escolhido.nome } : { tipo: 'rclone', remoto: origem.id, nome: escolhido.nome };
  try {
    const caminho = await rpc('nuvem_baixar', { origem: o, pasta_mae: mae });
    await app.abrirProjeto(caminho);
    avisar(`${escolhido.nome} baixado. A nuvem já está ligada neste projeto.`, 'ok', { tempo: 5000 });
  } catch (erro) { avisar(erro.message, 'erro', { tempo: 10000 }); }
}

// ---------------------------------------------------------------- Configurações → Nuvem
export function secaoConfig(app, corpo, h, p) {
  h('Nuvem');
  p('Cada projeto pode ir para o <b>GitHub</b> (guarda cada versão; o melhor para usar em mais de um computador) e para o <b>Google Drive</b> ou outro serviço (uma cópia da pasta, com o PDF). Escolha no botão da nuvem, na barra de ícones. O PhysicsTEX não guarda senha nenhuma: usa o login do GitHub CLI (gh) e do rclone deste computador.');
  const caixa = el('<div><div class="nv-vazio"><i class="as-girando"></i> Verificando as contas…</div></div>');
  corpo.append(caixa);
  let primeira = true;
  const secaoRefazer = () => rpc('nuvem_estado', { contas: primeira }).then(desenharContas);
  const desenharContas = (e) => {
    primeira = false;
    const c = e.contas;
    caixa.innerHTML = '';
    const linha = (titulo, texto, botoes) => {
      const o = el(`<div class="opcao"><div class="txt"><b>${titulo}</b><span>${texto}</span></div><div class="as-botoes"></div></div>`);
      for (const [rot, ic, fn] of botoes) { const b = el(`<button class="botao">${icone(ic)}${esc(rot)}</button>`); b.onclick = fn; $('.as-botoes', o).append(b); }
      caixa.append(o);
    };
    if (c.github_pendente) setTimeout(() => { if (caixa.isConnected) secaoRefazer().catch(() => {}); }, 2000);
    linha('GitHub', !c.gh ? 'Falta o GitHub CLI (gh): instale em Dependências.' : c.github_pendente ? 'Verificando a conta…' : c.github ? `Conectado como <b>${esc(c.github)}</b>.` : 'Nenhuma conta conectada.',
      c.gh ? [[c.github ? 'Trocar de conta' : 'Entrar no GitHub', 'externo', () => conectar(app, 'github')]] : []);
    const servicos = (c.servicos || []).map((s) => `<b>${esc(s.nome)}</b> (${esc(s.rotulo)})`).join(', ');
    linha('Google Drive e outros serviços', !c.rclone ? 'Falta o rclone: instale em Dependências.' : servicos ? `Configurados no rclone: ${servicos}.` : 'Nenhum serviço configurado no rclone.',
      c.rclone ? [
        ...(c.servicos.some((s) => s.tipo === 'drive') ? [] : [['Conectar o Google Drive', 'externo', () => conectar(app, 'drive')]]),
        ['Outro serviço…', 'mais', () => conectar(app, 'outro')],
      ] : []);
    caixa.append(el(`<p class="config-nota nv-fim">Os projetos vão para a pasta <b>${esc(e.pasta_nuvem)}</b> de cada serviço. O envio automático sai ${tempoEspera(e.espera)} depois do último Ctrl+S, ao trocar de projeto e ao fechar o PhysicsTEX (dá para desligar em cada projeto). No GitHub, ao abrir um projeto, o PhysicsTEX traz o que mudou em outro computador (só quando não há mudanças daqui por enviar; se houver, ele avisa).</p>`));
  };
  secaoRefazer().catch((erro) => { caixa.innerHTML = `<div class="nv-vazio erro">${esc(erro.message)}</div>`; });
}
