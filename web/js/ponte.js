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
