// Sessão de estudo com cartões (repetição espaçada): a mesma tela para os dois tipos de cartão do app, os de estudo
// (3.14: dúvidas respondidas no modo leitura, estudo.js) e os de revisão (5.0: trechos LaTeX dos projetos,
// cartoes_revisao.js). Quem chama diz o que vai na frente e no verso, o que fazer com a nota e quais botões a mais o
// cartão tem; a sessão cuida do resto: virar (3D, em duas metades, sem a frente aparecer por trás no WebKitGTK),
// andar entre os cartões, embaralhar, "Não lembrei" voltar no fim, confirmar dentro da janela e a tela de fim.
// Teclas: Espaço ou Enter vira; 1, 2, 3 respondem; ← e → passam (com a capa à vista); Esc fecha.
import { $, el, esc, avisar, modal, fecharModal } from './ui.js';
import { icone } from './icones.js';

// quanto falta, em palavras ("10 min", "amanhã", "3 dias", "2 meses")
export function quando(seg) {
  if (seg < 3600) return `${Math.max(1, Math.round(seg / 60))} min`;
  if (seg < 86400 * 1.5) return seg < 86400 * 0.9 ? `${Math.round(seg / 3600)} h` : 'amanhã';
  const d = Math.round(seg / 86400);
  if (d < 30) return `${d} dias`;
  const m = Math.round(d / 30);
  return m < 12 ? `${m} ${m === 1 ? 'mês' : 'meses'}` : `${(d / 365).toFixed(1).replace('.', ',')} anos`;
}

const PREVISOES_ERRO = [600, 86400, 86400];     // um "Não lembrei" volta nesta sessão: as previsões de cartão novo

function embaralhado(lista) {
  const a = lista.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Abre a sessão e espera ela fechar.
 * - titulo: o nome no topo (a pasta ou o livro).
 * - cartoes: a lista; cada cartão tem `id` e `previsoes` ([seg. até voltar com nota 0, 1, 2]).
 * - meta(c): HTML curto no canto da capa (arquivo e linha, livro e página).
 * - frente(c), verso(c): o HTML de cada face. frenteLonga: a capa tem texto e figura (alinhada à esquerda, rola).
 * - codigo(c): se houver, o verso ganha "Código LaTeX" (mostra este texto cru).
 * - responder(c, nota): grava a nota (0 Não lembrei, 1 Difícil, 2 Lembrei).
 * - acoes: botões do topo [{ id, icone, titulo, mostrar(c), acao(c, sessao) }]; `sessao` tem tirar(), trocar(novo),
 *   confirmar(titulo, texto, sim), editar(caixa), fechar().
 * - textoFim({ feitos, errados }): o parágrafo (HTML) da tela de fim; pode ser async. deNovo: botão "Estudar de novo".
 */
export async function estudar(app, {
  titulo, cartoes, embaralhar = false, inicioId = null, meta = () => '', frente, verso, frenteLonga = false,
  codigo = null, responder, acoes = [], textoFim = null, deNovo = true, vazio = 'Não há cartões aqui.',
}) {
  let lista = embaralhar ? embaralhado(cartoes) : cartoes.slice();
  if (!lista.length) { avisar(vazio, 'info', { tempo: 6000 }); return; }
  let i = inicioId ? Math.max(0, lista.findIndex((c) => c.id === inicioId)) : 0;
  let virado = false, verCodigo = false, virando = false, feitos = 0, errados = 0, acabou = false;

  const corpo = el(`<div class="cr-estudo">
    <div class="cr-est-cab">
      <div class="cr-est-tit"><strong>${esc(titulo)}</strong><span class="cr-est-conta"></span></div>
      <div class="cr-est-acoes">
        <button type="button" class="bt-mini cr-ac-shuf" title="Embaralhar os cartões">${icone('atualizar')}</button>
        ${acoes.map((a) => `<button type="button" class="bt-mini" data-acao="${a.id}" title="${esc(a.titulo)}">${icone(a.icone)}</button>`).join('')}
        <span class="cr-est-sep"></span>
        <button type="button" class="bt-mini cr-ac-fechar" title="Fechar (Esc)">${icone('fechar')}</button>
      </div>
    </div>
    <div class="cr-prog"><i></i></div>
    <div class="cr-deck"></div>
    <div class="cr-est-extra"></div>
    <div class="cr-est-pe"></div>
  </div>`);
  const deck = $('.cr-deck', corpo), extra = $('.cr-est-extra', corpo), pe = $('.cr-est-pe', corpo);
  const botaoAcao = (id) => $(`[data-acao="${id}"]`, corpo);

  const face = (c) => {
    if (!virado) {
      return `<div class="cr-carta cr-lado-frente${frenteLonga ? ' cr-frente-longa' : ''}" title="Clique ou aperte Espaço para virar">
        <div class="cr-carta-meta"><span class="cr-face-rot">Capa</span>${meta(c)}</div>
        <div class="cr-frente-centro">${frente(c)}</div>
      </div>`;
    }
    return `<div class="cr-carta cr-lado-verso">
      <div class="cr-carta-meta">
        <span class="cr-face-rot verso">Verso</span><span class="esp"></span>
        ${codigo ? `<button type="button" class="link cr-toggle-cod">${verCodigo ? 'Ver renderizado' : 'Código LaTeX'}</button>` : ''}
        <button type="button" class="link cr-voltar-capa">↺ Capa</button>
      </div>
      <div class="cr-verso-corpo">${verCodigo ? `<pre class="cr-cod-raw">${esc(codigo(c) || '')}</pre>` : `<div class="cr-latex-render">${verso(c)}</div>`}</div>
    </div>`;
  };

  const desenharCarta = (c) => {
    deck.innerHTML = `<div class="cr-palco">${face(c)}</div>`;
    if (!virado) { $('.cr-carta', deck).addEventListener('click', () => virar(true)); return; }
    $('.cr-toggle-cod', deck)?.addEventListener('click', (e) => { e.stopPropagation(); verCodigo = !verCodigo; desenharCarta(c); });
    $('.cr-voltar-capa', deck).addEventListener('click', (e) => { e.stopPropagation(); virar(false); });
  };

  const ir = (k) => { if (k < 0 || k >= lista.length) return; i = k; virado = false; verCodigo = false; desenhar(); };

  const desenharPe = (c) => {
    if (!virado) {
      pe.innerHTML = `<div class="cr-nav-row">
        <button type="button" class="botao cr-ant" ${i === 0 ? 'disabled' : ''} title="Cartão anterior (←)">←</button>
        <button type="button" class="botao primario cr-virar">Virar cartão <span class="cr-atalho">Espaço</span></button>
        <button type="button" class="botao cr-prox" ${i >= lista.length - 1 ? 'disabled' : ''} title="Próximo cartão (→)">→</button>
      </div>`;
      $('.cr-virar', pe).onclick = () => virar(true);
      $('.cr-ant', pe).onclick = () => ir(i - 1);
      $('.cr-prox', pe).onclick = () => ir(i + 1);
      return;
    }
    const [p0, p1, p2] = c.previsoes || PREVISOES_ERRO;
    pe.innerHTML = `<div class="cr-notas-row">
      <button type="button" class="botao est-r0" data-n="0"><b>Não lembrei</b><span>${quando(p0)}</span></button>
      <button type="button" class="botao est-r1" data-n="1"><b>Difícil</b><span>${quando(p1)}</span></button>
      <button type="button" class="botao est-r2" data-n="2"><b>Lembrei</b><span>${quando(p2)}</span></button>
    </div>`;
    pe.querySelectorAll('[data-n]').forEach((b) => { b.onclick = () => notar(+b.dataset.n); });
  };

  // a virada em duas metades: a face sai girando até quase 90°, troca, e a outra entra do outro lado
  const virar = (paraVerso) => {
    const c = lista[i];
    if (!c || virando || paraVerso === virado) return;
    virando = true;
    $('.cr-carta', deck).classList.add('virando-sai');
    setTimeout(() => {
      virado = paraVerso;
      desenharCarta(c);
      desenharPe(c);
      const nova = $('.cr-carta', deck);
      nova.classList.add('virando-entra');
      requestAnimationFrame(() => requestAnimationFrame(() => nova.classList.remove('virando-entra')));
      setTimeout(() => { virando = false; }, 170);
    }, 130);
  };

  const desenhar = () => {
    extra.innerHTML = '';
    const c = lista[i];
    if (!c) { fim(); return; }
    $('.cr-est-conta', corpo).textContent = `${i + 1} / ${lista.length}`;
    $('.cr-prog i', corpo).style.width = `${((i + (virado ? 0.5 : 0)) / lista.length) * 100}%`;
    $('.cr-est-sep', corpo).classList.remove('oculto');
    $('.cr-ac-shuf', corpo).classList.toggle('oculto', lista.length < 2);
    for (const a of acoes) botaoAcao(a.id).classList.toggle('oculto', a.mostrar ? !a.mostrar(c) : false);
    desenharCarta(c);
    desenharPe(c);
  };

  const notar = async (nota) => {
    const c = lista[i];
    await responder(c, nota);
    feitos++;
    if (nota === 0) { errados++; lista.push({ ...c, novo: false, previsoes: PREVISOES_ERRO }); }    // volta no fim desta sessão
    i++;
    virado = false; verCodigo = false;
    desenhar();
  };

  const fim = async () => {
    acabou = true;
    $('.cr-prog i', corpo).style.width = '100%';
    $('.cr-est-conta', corpo).textContent = 'Concluído';
    corpo.querySelectorAll('.cr-est-acoes > :not(.cr-ac-fechar)').forEach((b) => b.classList.add('oculto'));
    extra.innerHTML = '';
    const texto = textoFim ? await textoFim({ feitos, errados }) : `${feitos} de ${lista.length} cartões respondidos.`;
    deck.innerHTML = `<div class="cr-fim">${icone('ok')}<h3>Sessão concluída!</h3><p>${texto}</p></div>`;
    pe.innerHTML = `<div class="cr-nav-row">${deNovo ? '<button type="button" class="botao cr-repetir">Estudar de novo</button>' : ''}<button type="button" class="botao primario cr-fechar">Fechar</button></div>`;
    $('.cr-repetir', pe)?.addEventListener('click', () => {
      lista = lista.filter((c, k) => lista.findIndex((x) => x.id === c.id) === k);     // sem as voltas do "Não lembrei"
      acabou = false; i = 0; feitos = 0; errados = 0; virado = false; verCodigo = false;
      desenhar();
    });
    $('.cr-fechar', pe).onclick = () => fecharModal();
  };

  // o que os botões a mais podem fazer com a sessão
  const sessao = {
    tirar() {                                    // o cartão saiu (apagado ou escondido): segue para o próximo
      const id = lista[i].id;                    // e sai também a volta dele no fim da sessão, se houver
      i -= lista.slice(0, i).filter((c) => c.id === id).length;
      lista = lista.filter((c) => c.id !== id);
      virado = false; verCodigo = false;
      desenhar();                                // era o último: vai para o fim
    },
    trocar(novo) { lista = lista.map((c, k) => (c.id !== novo.id ? c : k === i ? novo : { ...novo, previsoes: c.previsoes })); desenhar(); },
    // uma pergunta dentro da janela (o confirmar() comum fecharia a sessão)
    confirmar: (tit, texto, sim) => new Promise((ok) => {
      extra.innerHTML = '';
      const caixa = el(`<div class="est-confirma"><b>${esc(tit)}</b><span>${esc(texto)}</span><div><button type="button" class="botao">Cancelar</button><button type="button" class="botao perigo">${esc(sim)}</button></div></div>`);
      const [nao, s] = caixa.querySelectorAll('button');
      nao.onclick = () => { caixa.remove(); ok(false); };
      s.onclick = () => { caixa.remove(); ok(true); };
      extra.append(caixa);
    }),
    editar(caixa) {                              // um editor no lugar das confirmações; de novo no mesmo botão, fecha
      const aberto = extra.firstElementChild?.classList.contains('cr-inline-edit');
      extra.innerHTML = '';
      if (!aberto) extra.append(caixa);
      return !aberto;
    },
    fechar() { fecharModal(); },
  };
  for (const a of acoes) botaoAcao(a.id).onclick = () => { if (lista[i]) a.acao(lista[i], sessao); };
  $('.cr-ac-fechar', corpo).onclick = () => fecharModal();
  $('.cr-ac-shuf', corpo).onclick = () => {
    lista = embaralhado(lista);
    i = 0; virado = false; verCodigo = false;
    avisar('Cartões embaralhados.', 'info', { tempo: 2000 });
    desenhar();
  };

  const teclas = (e) => {
    if (acabou || !document.body.contains(corpo) || e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.target.closest?.('input, textarea')) return;
    const pare = () => { e.preventDefault(); e.stopPropagation(); };
    if (!virado && (e.key === ' ' || e.key === 'Enter')) { pare(); virar(true); }
    else if (virado && e.key === ' ') { pare(); virar(false); }
    else if (!virado && e.key === 'ArrowLeft') { pare(); ir(i - 1); }
    else if (!virado && e.key === 'ArrowRight') { pare(); ir(i + 1); }
    else if (virado && ['1', '2', '3'].includes(e.key)) { pare(); notar(+e.key - 1); }
  };
  addEventListener('keydown', teclas, true);
  desenhar();
  await modal({ titulo: '', corpo, classe: 'cr-estudo-modal', fecharFora: true });
  removeEventListener('keydown', teclas, true);
}
