// Comunicação com o núcleo em Python: chamadas (POST /rpc) e eventos (long-polling em /eventos).
const ouvintes = new Map();

export async function rpc(m, a = {}) {
  const r = await fetch('rpc', { method: 'POST', body: JSON.stringify({ m, a }), headers: { 'Content-Type': 'application/json' } });
  const j = await r.json();
  if (!j.ok) throw new Error(j.erro || 'erro desconhecido');
  return j.r;
}

export function ouvir(nome, fn) {
  if (!ouvintes.has(nome)) ouvintes.set(nome, []);
  ouvintes.get(nome).push(fn);
}

export function emitirLocal(nome, dados) {
  for (const fn of ouvintes.get(nome) || []) {
    try { fn(dados); } catch (e) { console.error('evento', nome, e); }
  }
}

let seq = 0;
export async function escutar(inicio) {
  seq = inicio || 0;
  for (;;) {
    try {
      const r = await fetch('eventos?desde=' + seq);
      const pac = await r.json();
      seq = pac.seq;
      for (const ev of pac.eventos) emitirLocal(ev.nome, ev.dados);
    } catch (e) {
      await new Promise((ok) => setTimeout(ok, 1200));
    }
  }
}

// Instalação de pacotes do sistema. Cada pedido recebe só os próprios eventos: duas instalações pedidas juntas esperam
// na fila do núcleo, e a segunda não rouba a saída da primeira. Resolve com true (instalado) ou false (erro/cancelada).
const instalacoes = new Map();
let pedidos = 0;
ouvir('instalacao', (ev) => { instalacoes.get(ev.pedido)?.(ev); });
export function instalarPacotes(ids, aoEvento) {
  const pedido = 'i' + Date.now().toString(36) + '-' + (++pedidos);
  return new Promise((resolver) => {
    const fim = (ok) => { instalacoes.delete(pedido); resolver(ok); };
    instalacoes.set(pedido, (ev) => {
      try { aoEvento?.(ev); } catch (e) { console.error('instalacao', e); }
      if (ev.estado === 'ok' || ev.estado === 'erro') fim(ev.estado === 'ok');
    });
    rpc('instalar', { ids, pedido }).catch((e) => { aoEvento?.({ estado: 'erro', texto: e.message }); fim(false); });
  });
}
