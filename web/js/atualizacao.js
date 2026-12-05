// Atualizações (5.4): busca versão nova no GitHub, mostra o que muda e atualiza com um clique (git pull + reiniciar).
import { $, el, esc, avisar, modal } from './ui.js';
import { rpc } from './ponte.js';
import { icone } from './icones.js';

const DOZE_HORAS = 12 * 3600 * 1000;
let buscando = null;

// Busca no GitHub. `silencioso`: sem aviso de erro nem de "já está na última versão" (a busca automática).
export async function verificar(app, { silencioso = false } = {}) {
  if (buscando) return buscando;
  buscando = (async () => {
    let r;
    try { r = await rpc('atualizacao_verificar'); } catch (e) { r = { erro: e.message }; }
    buscando = null;
    app.atualizacao = r;
    app._atualizacaoEm = Date.now();
    redesenhar(app);
    if (r.erro) { if (!silencioso) avisar(r.erro, 'erro', { tempo: 6000 }); return r; }
    if (!r.disponivel) { if (!silencioso) avisar(`Você já está na versão mais nova (${r.atual}).`, 'ok'); return r; }
    if (silencioso && !app._avisouAtualizacao) {
      app._avisouAtualizacao = true;
      avisar(`PhysicsTEX ${r.nova} disponível. Clique para ver o que mudou e atualizar.`, 'info', { tempo: 12000, clique: () => janela(app) });
    }
    return r;
  })();
  return buscando;
}

// Busca automática: ao abrir e depois a cada 12 horas (se ligada em Configurações → Sobre).
export function agendar(app) {
  const vez = () => { if (app.cfg.atualizacoes_auto !== false) verificar(app, { silencioso: true }); };
  setTimeout(vez, 8000);
  setInterval(() => { if (Date.now() - (app._atualizacaoEm || 0) >= DOZE_HORAS) vez(); }, 30 * 60 * 1000);
}

// Faixa da tela inicial (só aparece quando há versão nova).
export function faixa(app) {
  const r = app.atualizacao;
  if (!r?.disponivel) return '';
  const msg = r.nova && r.nova !== r.atual ? `PhysicsTEX <b>${esc(r.nova)}</b> disponível` : 'Correções novas do PhysicsTEX disponíveis';
  return `<div class="ini-atualizacao">${icone('nuvem')}<div class="txt"><span>${msg}</span>
    <small>Você está na ${esc(r.atual)}. ${r.pode_atualizar ? 'Atualizar leva poucos segundos e reabre o app.' : esc(r.motivo || '')}</small></div>
    <button class="botao primario" data-a="atualizar">${icone('trazerNuvem')}${r.pode_atualizar ? 'Atualizar' : 'Ver detalhes'}</button></div>`;
}

export function ligarFaixa(app, raiz) {
  const b = $('.ini-atualizacao [data-a=atualizar]', raiz);
  if (b) b.onclick = () => janela(app);
}

function redesenhar(app) {
  const ini = $('#inicio');
  if (!ini || !app.inicioVisivel) return;
  const velha = $('.ini-atualizacao', ini);
  const html = faixa(app);
  if (velha) { if (html) velha.outerHTML = html; else velha.remove(); }
  else if (html) $('.ini-topo', ini)?.insertAdjacentHTML('afterend', html);
  ligarFaixa(app, ini);
  const st = $('.cfg-atualizacao');
  if (st) st.replaceWith(blocoConfig(app));
}

const listaNovidades = (r) => (r.novidades || []).map((n) => `<div class="atu-versao">
  <h4>${esc(n.versao)}</h4>${n.resumo ? `<p>${esc(n.resumo)}</p>` : ''}
  ${n.itens.length ? `<ul>${n.itens.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>` : ''}</div>`).join('');

// Janela com o que muda e o botão de atualizar.
export async function janela(app) {
  let r = app.atualizacao;
  if (!r || r.erro) r = await verificar(app);
  if (!r || r.erro) return;
  if (!r.disponivel) { avisar(`Você já está na versão mais nova (${r.atual}).`, 'ok'); return; }
  const corpo = el(`<div class="atu-corpo">
    <p class="atu-sub">Você está na <b>${esc(r.atual)}</b>; no GitHub já há a <b>${esc(r.nova || r.atual)}</b>.</p>
    <div class="atu-lista">${listaNovidades(r) || '<p class="atu-sub">Correções pequenas (sem nota no CHANGELOG).</p>'}</div>
    ${r.pode_atualizar ? '<p class="config-nota">Os arquivos abertos são salvos e o PhysicsTEX fecha e abre de novo, já na versão nova.</p>'
      : `<p class="atu-motivo">${icone('aviso')}<span>${esc(r.motivo || 'Não dá para atualizar esta cópia por dentro do app.')}</span></p>`}
  </div>`);
  const botoes = r.pode_atualizar
    ? [{ texto: 'Agora não', valor: false }, { texto: 'Atualizar e reiniciar', classe: 'primario', icone: 'trazerNuvem', valor: true }]
    : [{ texto: 'Fechar', valor: false }, ...(r.modo === 'manual' ? [{ texto: 'Abrir a página do projeto', classe: 'primario', valor: 'pagina' }] : [])];
  const v = await modal({ titulo: 'Atualizar o PhysicsTEX', corpo, classe: 'atu-modal', botoes });
  if (v === 'pagina') { rpc('abrir_url', { url: r.pagina }).catch(() => {}); return; }
  if (v === true) await aplicar(app);
}

export async function aplicar(app) {
  const sair = avisar('Baixando a atualização…', 'info', { tempo: 0 });
  let r;
  try { r = await rpc('atualizacao_aplicar'); } catch (e) { r = { ok: false, erro: e.message }; }
  sair();
  if (!r.ok) { avisar(r.erro || 'A atualização falhou.', 'erro', { tempo: 8000 }); return; }
  if (r.nada) { avisar('Você já está na versão mais nova.', 'ok'); return; }
  // salva o que estiver aberto antes de reabrir
  try {
    if (app.editor?.sujos?.().length) await app.salvar({ compilar: false });
    await app.salvarSessao?.();
  } catch (e) { console.error('salvar antes de reiniciar', e); }
  avisar(`PhysicsTEX ${r.versao} instalado. Reabrindo…`, 'ok', { tempo: 0 });
  const re = await rpc('atualizacao_reiniciar').catch((e) => ({ ok: false, erro: e.message }));
  if (!re.ok) avisar(re.erro || 'Feche e abra o PhysicsTEX para usar a versão nova.', 'info', { tempo: 10000 });
}

// Bloco de Configurações → Sobre.
export function blocoConfig(app) {
  const r = app.atualizacao;
  let estado;
  if (buscando) estado = 'Buscando…';
  else if (!r) estado = 'Ainda não buscou nesta sessão.';
  else if (r.erro) estado = r.erro;
  else if (r.disponivel) estado = `Versão nova disponível: <b>${esc(r.nova || r.atual)}</b>.`;
  else estado = `Você está na versão mais nova (${esc(r.atual)}).`;
  const b = el(`<div class="opcao cfg-atualizacao"><div class="txt"><b>Atualizações</b><span>${estado}</span></div>
    <div class="cfg-atu-botoes">
      <button class="botao" data-a="buscar">${icone('busca')}Buscar atualizações</button>
      ${r?.disponivel ? `<button class="botao primario" data-a="atualizar">${icone('trazerNuvem')}Atualizar</button>` : ''}
    </div></div>`);
  $('[data-a=buscar]', b).onclick = async (e) => {
    e.currentTarget.disabled = true;
    e.currentTarget.lastChild.textContent = 'Buscando…';
    await verificar(app);
  };
  const at = $('[data-a=atualizar]', b);
  if (at) at.onclick = () => janela(app);
  return b;
}
