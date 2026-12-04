// Cartões de estudo (3.14): as dúvidas respondidas no modo leitura viram cartões de revisão espaçada. A capa é o
// trecho marcado ou a pergunta (com o recorte do PDF); o verso, a resposta do agente. "Não lembrei / Difícil /
// Lembrei" decide quando o cartão volta (o núcleo agenda: estudo.py). A tela da sessão é a mesma dos cartões de
// revisão (sessao_cartoes.js).
import { esc, avisar, fecharModal } from './ui.js';
import { rpc } from './ponte.js';
import { markdown } from './assistente.js';
import { estudar, quando } from './sessao_cartoes.js';

// "amanhã" / "em 3 dias" (para frases)
const daqui = (seg) => { const q = quando(seg); return q === 'amanhã' ? q : `em ${q}`; };

export async function resumo() { return rpc('estudo_resumo').catch(() => null); }

// a pergunta do cartão: a que a pessoa escreveu ou, num trecho marcado, "Explique este trecho."
function pergunta(c) {
  const f = c.frente;
  return f.tipo === 'pergunta' ? f.texto : f.pergunta || (f.tipo === 'trecho' ? 'Explique este trecho.' : 'O que você perguntou sobre esta marca?');
}

// a sessão: os cartões de agora (de todas as leituras, ou de uma só)
export async function revisar(app, leitura = null, nomeLeitura = '') {
  const cartoes = await rpc('estudo_cartoes', { leitura }).catch(() => []);
  if (!cartoes.length) {
    const r = await resumo();
    avisar(r?.total ? `Nada para revisar agora${r.proxima ? `: o próximo cartão volta ${daqui(r.proxima - Date.now() / 1000)}` : ''}.`
      : 'Ainda não há cartões. No modo leitura, marque um trecho ou deixe uma nota e pergunte ao agente: cada dúvida respondida vira um cartão.', 'info', { tempo: 7000 });
    return;
  }
  const verNoPdf = async (c) => {
    fecharModal();
    if (!app.leitura || app.leitura.chave !== c.leitura) { if (!(await app.abrirLeitura({ chave: c.leitura }))) return; }
    else app.mostrarInicio?.(false);
    setTimeout(() => app.visor?.irParaPagina?.(c.pagina + 1), 700);
  };
  await estudar(app, {
    titulo: nomeLeitura ? `Cartões de ${nomeLeitura}` : 'Cartões de estudo',
    cartoes,
    frenteLonga: true,
    meta: (c) => `<span class="cr-carta-loc" title="${esc(c.livro)}">${esc(c.livro)} · p. ${c.pagina + 1}${c.rotulo ? ` · ${esc(c.rotulo)}` : ''}${c.novo ? '<span class="est-novo">novo</span>' : ''}</span>`,
    frente: (c) => `<div class="est-pergunta">${esc(pergunta(c))}</div>
      ${c.frente.tipo === 'trecho' && c.frente.texto ? `<blockquote class="est-trecho">${esc(c.frente.texto)}</blockquote>` : ''}
      ${c.imagem ? `<img class="est-recorte" src="${c.imagem}" alt="Recorte do PDF">` : ''}`,
    verso: (c) => `<p class="est-lembrete">${esc(pergunta(c))}</p>${markdown(c.resposta, { matematica: true })}`,
    responder: (c, nota) => rpc('estudo_responder', { id: c.id, nota }).catch(() => {}),
    acoes: [
      { id: 'pdf', icone: 'lerPdf', titulo: 'Ver no PDF', acao: verNoPdf },
      {
        id: 'tirar', icone: 'lixeira', titulo: 'Tirar dos cartões (a marca e a resposta continuam no PDF)',
        acao: async (c, sessao) => {
          if (!(await sessao.confirmar('Tirar este cartão?', 'Ele não aparece mais na revisão. A marca e a resposta continuam no PDF.', 'Tirar'))) return;
          await rpc('estudo_esconder', { id: c.id }).catch(() => {});
          sessao.tirar();
        },
      },
    ],
    deNovo: false,
    textoFim: async ({ feitos, errados }) => {
      const r = await resumo();
      return `${feitos} resposta${feitos === 1 ? '' : 's'}${errados ? `, ${errados} para rever` : ''}.${r?.proxima ? ` O próximo cartão volta ${daqui(r.proxima - Date.now() / 1000)}.` : ''}`
        + '<br><span class="est-dica">Quanto mais você tira dúvidas no modo leitura, mais cartões aparecem aqui.</span>';
    },
  });
  app.atualizarCartoes?.();
}
