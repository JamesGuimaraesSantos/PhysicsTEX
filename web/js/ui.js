// Peças de interface reutilizáveis: diálogos, menu de contexto, avisos (toasts) e utilidades.
import { icone } from './icones.js';

export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function el(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

export function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

// ---------------------------------------------------------------- avisos
export function avisar(texto, tipo = 'info', { tempo = 3500, clique = null } = {}) {
  const ic = { erro: 'erro', ok: 'ok', info: 'info', aviso: 'aviso' }[tipo] || 'info';
  const t = el(`<div class="toast ${tipo}${clique ? ' clicavel' : ''}">${icone(ic)}<span>${esc(texto)}</span></div>`);
  $('#avisos').append(t);
  const sair = () => { t.classList.add('saindo'); setTimeout(() => t.remove(), 220); };
  if (clique) t.addEventListener('click', () => { clique(); sair(); });
  if (tempo) setTimeout(sair, tempo);
  return sair;
}

// ---------------------------------------------------------------- modal
let modalAtual = null;
export function modal({ titulo = '', corpo = '', botoes = [], classe = '', aoAbrir = null, fecharFora = true, fecharEsc = true }) {
  return new Promise((resolver) => {
    fecharModal();
    const camada = $('#camada-modal');
    const m = el(`<div class="modal ${classe}">
      ${titulo ? `<div class="modal-cabeca"><h2>${esc(titulo)}</h2></div>` : ''}
      <div class="modal-corpo"></div>
      ${botoes.length ? '<div class="modal-pe"></div>' : ''}
    </div>`);
    const c = $('.modal-corpo', m);
    if (typeof corpo === 'string') c.innerHTML = corpo; else if (corpo) c.append(corpo);
    if (!titulo && !botoes.length) { m.innerHTML = ''; m.append(...c.childNodes); }
    const pe = $('.modal-pe', m);
    const fim = (valor) => { if (modalAtual !== m) return; fecharModal(); resolver(valor); };
    for (const b of botoes) {
      const bt = el(`<button class="botao ${b.classe || ''}">${b.icone ? icone(b.icone) : ''}${esc(b.texto)}</button>`);
      bt.addEventListener('click', async () => {
        if (b.acao) { const r = await b.acao(m); if (r === false) return; }
        fim(b.valor);
      });
      pe.append(bt);
    }
    camada.innerHTML = '';
    camada.append(m);
    camada.classList.add('aberta');
    modalAtual = m;
    m._fim = fim;
    m._fecharEsc = fecharEsc;
    camada.onmousedown = (e) => { if (e.target === camada && fecharFora) fim(undefined); };
    if (aoAbrir) aoAbrir(m, fim);
    setTimeout(() => { const foco = $('[autofocus]', m) || $('.botao.primario', m); foco && foco.focus(); }, 30);
  });
}

export function fecharModal() {
  const camada = $('#camada-modal');
  camada.classList.remove('aberta');
  camada.innerHTML = '';
  modalAtual = null;
}
export const modalAberto = () => !!modalAtual;
// Esc: fecha a janela como "Cancelar" (exceto quando fecharEsc: false)
export function cancelarModal() {
  if (modalAtual && modalAtual._fecharEsc === false) return;
  if (modalAtual?._fim) modalAtual._fim(undefined); else fecharModal();
}
export const fimModal = (v) => modalAtual && modalAtual._fim(v);

export function confirmar(titulo, texto, { sim = 'Confirmar', nao = 'Cancelar', perigo = false } = {}) {
  return modal({
    titulo, corpo: `<p>${texto}</p>`,
    botoes: [{ texto: nao, valor: false }, { texto: sim, valor: true, classe: perigo ? 'perigo' : 'primario' }],
  });
}

export async function perguntar(titulo, rotulo, valor = '', { selecionar = null, botao = 'OK' } = {}) {
  const v = await modal({
    titulo,
    corpo: `<div class="campo"><label>${esc(rotulo)}</label><input type="text" autofocus value="${esc(valor)}"></div>`,
    botoes: [{ texto: 'Cancelar', valor: null }, {
      texto: botao, classe: 'primario', acao: (m) => { m._fim($('input', m).value); return false; },
    }],
    aoAbrir: (m, fim) => {
      const inp = $('input', m);
      setTimeout(() => { inp.focus(); if (selecionar) inp.setSelectionRange(...selecionar(valor)); else inp.select(); }, 40);
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); fim(inp.value); } });
    },
  });
  return typeof v === 'string' ? v : null;
}

// ---------------------------------------------------------------- menu de contexto
// `dono` identifica quem abriu o menu: o mesmo botão clicado de novo recolhe o menu em vez de reabrir
let menuDono = null, fechouEm = { dono: null, t: 0 };
export function menu(x, y, itens, dono = null) {
  const m = $('#menu-contexto');
  menuDono = dono;
  m.innerHTML = '';
  for (const it of itens) {
    if (!it) continue;
    if (it === '-') { m.append(el('<div class="sep-menu"></div>')); continue; }
    // `sub` = segunda linha (menor), `marcado` = ✓ à direita, `padrao` = etiqueta "padrão" ao lado do nome
    const texto = it.sub || it.padrao ? `<span class="txt-menu"><span>${esc(it.texto)}${it.padrao ? '<em>padrão</em>' : ''}</span>${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</span>` : `<span>${esc(it.texto)}</span>`;
    const b = el(`<button class="item-menu ${it.perigo ? 'perigo' : ''} ${it.classe || ''}${it.sub ? ' duplo' : ''}${it.marcado ? ' marcado' : ''}"${it.classe === 'apagado' ? ' disabled' : ''}>${it.icone ? icone(it.icone) : '<span style="width:15px"></span>'}${texto}${it.marcado ? icone('ok', 'marca') : ''}${it.atalho ? `<span class="atalho">${esc(it.atalho)}</span>` : ''}</button>`);
    b.addEventListener('click', () => { fecharMenu(); it.acao && it.acao(); });
    m.append(b);
  }
  m.classList.add('aberto');
  const r = m.getBoundingClientRect();
  m.style.left = Math.min(x, innerWidth - r.width - 8) + 'px';
  m.style.top = Math.min(y, innerHeight - r.height - 8) + 'px';
}
export function fecharMenu() {
  const m = $('#menu-contexto');
  if (m.classList.contains('aberto')) fechouEm = { dono: menuDono, t: performance.now() };
  m.classList.remove('aberto');
  menuDono = null;
}
// o menu deste dono está aberto, ou acabou de fechar (o clique que fechou foi no próprio botão dele)?
export function menuDe(dono) {
  return ($('#menu-contexto').classList.contains('aberto') && menuDono === dono) || (fechouEm.dono === dono && performance.now() - fechouEm.t < 350);
}
addEventListener('mousedown', (e) => { if (!e.target?.closest?.('#menu-contexto')) fecharMenu(); }, true);
addEventListener('blur', fecharMenu);

// ---------------------------------------------------------------- tempo relativo
export function haQuanto(segundos) {
  if (!segundos) return 'nunca aberto';
  const d = Date.now() / 1000 - segundos;
  if (d < 60) return 'agora mesmo';
  if (d < 3600) return `há ${Math.round(d / 60)} min`;
  if (d < 86400) return `há ${Math.round(d / 3600)} h`;
  if (d < 86400 * 30) { const n = Math.round(d / 86400); return n === 1 ? 'ontem' : `há ${n} dias`; }
  return new Date(segundos * 1000).toLocaleDateString('pt-BR');
}

export const nomeDe = (c) => c.split('/').pop();
export const pastaDe = (c) => c.includes('/') ? c.slice(0, c.lastIndexOf('/')) : '';

// WebKitGTK (a janela de verdade) começa a arrastar um elemento arrastável com 1 px de movimento: o clique de uma mão
// de verdade, que mexe um pouco, virava um "arrastar" que não ia a lugar nenhum e não clicava (a pasta da árvore, o
// bloco da Estrutura, a aba e o botão de comando pediam dois cliques; no primeiro, a linha só ficava cinza). Aqui, um
// arrastar que termina a até `limiar` px de onde começou vira o clique que era: o soltar é engolido (nada se move) e o
// clique é disparado no mesmo ponto (no elemento que estiver lá, se a lista se redesenhou no fim do arrastar).
export function cliqueSemArrasto(limiar = 6) {
  let ini = null, pos = null, origem = null;
  const perto = () => ini && pos && Math.hypot(pos.x - ini.x, pos.y - ini.y) <= limiar;
  // Arrastar perdido: solto fora da página (na barra de título, fora da janela), o WebKitGTK não manda o dragend, e o
  // item ficava "arrastando" (cinza e apagado) até a lista ser redesenhada. No próximo clique, se o fim não chegou, ele
  // é disparado aqui e cada lista limpa o próprio estado. (Movimento do mouse não serve de sinal: no WebKitGTK chegam
  // movimentos "sem botão" no meio de um arrastar de verdade.)
  document.addEventListener('dragstart', (e) => { origem = e.target; }, true);
  const fimPerdido = () => {
    if (!origem) return;
    const o = origem;
    origem = null;
    ini = null;
    if (o.isConnected) o.dispatchEvent(new DragEvent('dragend', { bubbles: true }));
    for (const x of document.querySelectorAll('.arrastando:not(#app)')) x.classList.remove('arrastando');
  };
  document.addEventListener('mousedown', fimPerdido, true);
  document.addEventListener('mousedown', (e) => {
    ini = e.button === 0 && e.target.closest?.('[draggable="true"]') ? { x: e.clientX, y: e.clientY, alvo: e.target } : null;
    pos = null;
  }, true);
  document.addEventListener('dragover', (e) => { if (ini) pos = { x: e.clientX, y: e.clientY }; }, true);
  document.addEventListener('drop', (e) => {
    if (!ini) return;
    pos = { x: e.clientX, y: e.clientY };
    if (perto()) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  document.addEventListener('dragend', () => {
    const i = ini, curto = perto();
    ini = null;
    origem = null;
    if (!i || !curto) return;
    setTimeout(() => {
      const alvo = i.alvo.isConnected ? i.alvo : document.elementFromPoint(i.x, i.y);
      alvo?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window, detail: 1, clientX: i.x, clientY: i.y, button: 0 }));
    }, 0);
  }, true);
}
