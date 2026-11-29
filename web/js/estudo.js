// Cartões de estudo (3.14): as dúvidas respondidas no modo leitura viram cartões de revisão espaçada. A frente é o
// trecho marcado ou a pergunta (com o recorte do PDF); o verso, a resposta do agente. "Não lembrei / Difícil /
// Lembrei" decide quando o cartão volta (o núcleo agenda: estudo.py). Teclado: Espaço mostra a resposta; 1, 2, 3
// respondem; Esc fecha.
import { $, el, esc, avisar, confirmar, modal, fecharModal } from './ui.js';
import { rpc } from './ponte.js';
import { icone } from './icones.js';
import { markdown } from './assistente.js';

export function quando(seg) {
  if (seg < 3600) return `${Math.max(1, Math.round(seg / 60))} min`;
  if (seg < 86400 * 1.5) return seg < 86400 * 0.9 ? `${Math.round(seg / 3600)} h` : 'amanhã';
  const d = Math.round(seg / 86400);
  if (d < 30) return `${d} dias`;
  const m = Math.round(d / 30);
  return m < 12 ? `${m} ${m === 1 ? 'mês' : 'meses'}` : `${(d / 365).toFixed(1).replace('.', ',')} anos`;
}

// "amanhã" / "em 3 dias" (para frases)
const daqui = (seg) => { const q = quando(seg); return q === 'amanhã' ? q : `em ${q}`; };

export async function resumo() { return rpc('estudo_resumo').catch(() => null); }

// a sessão: os cartões de agora (de todas as leituras, ou de uma só)
export async function revisar(app, leitura = null, nomeLeitura = '') {
  let cartoes = await rpc('estudo_cartoes', { leitura }).catch(() => []);
  if (!cartoes.length) {
    const r = await resumo();
    avisar(r?.total ? `Nada para revisar agora${r.proxima ? `: o próximo cartão volta ${daqui(r.proxima - Date.now() / 1000)}` : ''}.`
      : 'Ainda não há cartões. No modo leitura, marque um trecho ou deixe uma nota e pergunte ao agente: cada dúvida respondida vira um cartão.', 'info', { tempo: 7000 });
    return;
  }
  let i = 0, mostrando = false, feitos = 0, errados = 0;
  const corpo = el('<div class="est"><div class="est-topo"><span class="est-onde"></span><span class="est-conta"></span></div><div class="est-barra"><i></i></div><div class="est-cartao"></div><div class="est-pe"></div></div>');
  const cartao = $('.est-cartao', corpo), pe = $('.est-pe', corpo);

  const desenhar = () => {
    const c = cartoes[i];
    if (!c) { fim(); return; }
    $('.est-onde', corpo).innerHTML = `${icone('lerPdf')}<b>${esc(c.livro)}</b> · página ${c.pagina + 1}${c.rotulo ? ` · ${esc(c.rotulo)}` : ''}${c.novo ? '<span class="est-novo">novo</span>' : ''}`;
    const total = feitos + cartoes.length - i;                 // cresce quando um "Não lembrei" volta para o fim
    $('.est-conta', corpo).textContent = `${feitos + 1} de ${total}`;
    $('.est-barra i', corpo).style.width = `${(feitos / total) * 100}%`;
    const f = c.frente;
    const pergunta = f.tipo === 'pergunta' ? f.texto : f.pergunta || (f.tipo === 'trecho' ? 'Explique este trecho.' : 'O que você perguntou sobre esta marca?');
    cartao.innerHTML = `<div class="est-frente">
        <div class="est-pergunta">${esc(pergunta)}</div>
        ${f.tipo === 'trecho' && f.texto ? `<blockquote class="est-trecho">${esc(f.texto)}</blockquote>` : ''}
        ${c.imagem ? `<img class="est-recorte" src="${c.imagem}" alt="Recorte do PDF">` : ''}</div>
      ${mostrando ? `<div class="est-verso">${markdown(c.resposta, { matematica: true })}</div>` : ''}`;
    if (!mostrando) {
      pe.innerHTML = `<button class="botao primario est-mostrar">Mostrar resposta <kbd>Espaço</kbd></button>`;
      $('.est-mostrar', pe).onclick = () => { mostrando = true; desenhar(); };
    } else {
      const [p0, p1, p2] = c.previsoes || [600, 86400, 86400];
      pe.innerHTML = `<button class="botao est-r0" data-n="0"><b>Não lembrei</b><span>${quando(p0)}</span><kbd>1</kbd></button>
        <button class="botao est-r1" data-n="1"><b>Difícil</b><span>${quando(p1)}</span><kbd>2</kbd></button>
        <button class="botao est-r2" data-n="2"><b>Lembrei</b><span>${quando(p2)}</span><kbd>3</kbd></button>`;
      pe.querySelectorAll('[data-n]').forEach((b) => { b.onclick = () => responder(+b.dataset.n); });
    }
    pe.insertAdjacentHTML('beforeend', `<div class="est-mais"><button class="link" data-a="pdf">${icone('lerPdf')}Ver no PDF</button>
      <button class="link" data-a="tirar">${icone('x')}Tirar dos cartões</button></div>`);
    $('[data-a=pdf]', pe).onclick = () => verNoPdf(c);
    $('[data-a=tirar]', pe).onclick = async () => {
      if (!(await confirmarDentro('Tirar este cartão?', 'Ele não aparece mais na revisão. A marca e a resposta continuam no PDF.'))) return;
      await rpc('estudo_esconder', { id: c.id }).catch(() => {});
      cartoes.splice(i, 1);
      desenhar();
    };
    cartao.scrollTop = 0;
  };

  const responder = async (n) => {
    const c = cartoes[i];
    await rpc('estudo_responder', { id: c.id, nota: n }).catch(() => {});
    feitos++;
    if (n === 0) { errados++; cartoes.push({ ...c, novo: false, previsoes: [600, 86400, 86400] }); }   // volta no fim desta sessão
    i++;
    mostrando = false;
    desenhar();
  };

  // uma pergunta sem fechar a sessão (o confirmar() comum fecharia a janela dos cartões)
  const confirmarDentro = (titulo, texto) => new Promise((ok) => {
    const caixa = el(`<div class="est-confirma"><b>${esc(titulo)}</b><span>${esc(texto)}</span><div><button class="botao">Cancelar</button><button class="botao perigo">Tirar</button></div></div>`);
    const [nao, sim] = caixa.querySelectorAll('button');
    nao.onclick = () => { caixa.remove(); ok(false); };
    sim.onclick = () => { caixa.remove(); ok(true); };
    pe.append(caixa);
  });

  const verNoPdf = async (c) => {
    fecharModal();
    removeEventListener('keydown', teclas, true);
    if (!app.leitura || app.leitura.chave !== c.leitura) { if (!(await app.abrirLeitura({ chave: c.leitura }))) return; }
    else app.mostrarInicio?.(false);
    setTimeout(() => app.visor?.irParaPagina?.(c.pagina + 1), 700);
  };

  const fim = async () => {
    removeEventListener('keydown', teclas, true);
    const r = await resumo();
    $('.est-barra i', corpo).style.width = '100%';
    $('.est-conta', corpo).textContent = '';
    $('.est-onde', corpo).innerHTML = '';
    cartao.innerHTML = `<div class="est-fim">${icone('ok')}<h3>Pronto por agora!</h3>
      <p>${feitos} resposta${feitos === 1 ? '' : 's'}${errados ? `, ${errados} para rever` : ''}.${r?.proxima ? ` O próximo cartão volta ${daqui(r.proxima - Date.now() / 1000)}.` : ''}</p>
      <p class="est-dica">Quanto mais você tira dúvidas no modo leitura, mais cartões aparecem aqui.</p></div>`;
    pe.innerHTML = '<button class="botao primario">Fechar</button>';
    $('button', pe).onclick = () => fecharModal();
    app.atualizarCartoes?.();
  };

  const teclas = (e) => {
    if (!document.body.contains(corpo) || e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.target.closest?.('input, textarea')) return;
    if (!mostrando && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); e.stopPropagation(); if (cartoes[i]) { mostrando = true; desenhar(); } return; }
    if (mostrando && ['1', '2', '3'].includes(e.key)) { e.preventDefault(); e.stopPropagation(); responder(+e.key - 1); }
  };
  addEventListener('keydown', teclas, true);
  desenhar();
  await modal({ titulo: nomeLeitura ? `Cartões de ${nomeLeitura}` : 'Cartões de estudo', corpo, classe: 'est-modal', fecharFora: false });
  removeEventListener('keydown', teclas, true);
  app.atualizarCartoes?.();
}
