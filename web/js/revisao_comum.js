// Revisão: constantes e funções puras usadas pelas partes da classe Revisao
// (revisao.js, revisao_agente.js, revisao_caixas.js).

export const CORES = {
  caneta: [
    ['#e5484d', 'Vermelho'], ['#2f6feb', 'Azul'], ['#2da44e', 'Verde'], ['#1f2328', 'Preto'],
    ['#e8590c', 'Laranja'], ['#9c36b5', 'Roxo'], ['#0c8599', 'Ciano'], ['#d6336c', 'Rosa'],
  ],
  marca: [
    ['#ffd43b', 'Amarelo'], ['#8ce99a', 'Verde'], ['#faa2c1', 'Rosa'], ['#74c0fc', 'Azul'],
    ['#ffa94d', 'Laranja'], ['#d0bfff', 'Lilás'], ['#66d9e8', 'Ciano'], ['#ff8787', 'Vermelho'],
  ],
  texto: [
    ['#e5484d', 'Vermelho'], ['#2f6feb', 'Azul'], ['#2da44e', 'Verde'], ['#1f2328', 'Preto'],
    ['#e8590c', 'Laranja'], ['#9c36b5', 'Roxo'], ['#0c8599', 'Ciano'], ['#d6336c', 'Rosa'],
  ],
};
export const FERRAMENTAS = [
  ['caneta', 'caneta', 'Caneta', 'Escrever à mão com o mouse'],
  ['marca', 'marcaTexto', 'Marca-texto', 'Arraste sobre um trecho para deixá-lo colorido'],
  ['traduzir', 'traducao', 'Traduzir', 'Passe sobre um trecho em inglês e clique em OK para traduzir logo abaixo (salva explicação e gramática no Dicionário Pessoal)'],
  ['texto', 'texto', 'Texto', 'Clique ou arraste para escrever; arraste o texto para mover e use as bordas para ajustar o tamanho da caixa'],
  ['nota', 'nota', 'Nota', 'Clique para colar um post-it com um comentário'],
  ['perguntar', 'interrogacao', '', 'Ferramenta ?: arraste sobre um trecho (ou clique na página) para perguntar ao agente — resposta direta em um post-it'],
  ['cartao', 'cartaoRevisao', 'Cartão', 'Selecione uma região do PDF (como um recorte) para criar um cartão de revisão com o código LaTeX da fonte'],
  ['apagar', 'borracha', 'Apagar', 'Borracha: um toque apaga a marca inteira; passando por cima, apaga o que a borracha tocar (na caneta, só o pedaço)'],
];
export const TAM_NOTA = 20, TAM_TEXTO = 11, LARG_CANETA = 1.6;
export const TAMANHOS_TEXTO = [7, 8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 42, 48];
export const MIN_LARG_TEXTO = 24;
export const RAIO_BORRACHA = 9;              // px na tela (o raio em pontos do PDF depende do zoom)
export const novoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
// marca já corrigida pelo Claude fica apagada; a que ele não conseguiu fica com um contorno
export const estadoCls = (it) => (it.estado === 'feito' ? ' rev-feito' : it.estado === 'pendente' ? ' rev-pendente' : '');
export const NOMES = { nota: 'Nota', texto: 'Texto escrito', marca: 'Marca-texto', caneta: 'Caneta', traducao: 'Tradução' };

// 3.15: numa revisão cabem pedidos de alteração (o agente muda o .tex) e dúvidas (o agente só responde). O tipo sai do
// que a pessoa escreveu (pergunta → dúvida) e ela pode trocar na janela de envio.
export const INTERROGATIVAS = /^(por\s*qu[eê]|porque|o\s+qu[eê]|qu[eê]\s|como\s|qual|quais|quando|onde|quem|quanto|explique|explica|me\s+explica|n[ãa]o\s+entendi|d[úu]vida|isso\s+(é|significa|quer)|é\s+verdade|faz\s+sentido|seria|ser[áa]\s)/i;
export function tipoDoPedido(texto) {
  const t = String(texto || '').trim();
  if (!t) return 'editar';
  return /\?\s*$/.test(t) || INTERROGATIVAS.test(t) ? 'duvida' : 'editar';
}

// distância do ponto p ao segmento ab
export function distSegmento(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]);
}

// o traço sem o que fica dentro do círculo (centro c, raio r): os pedaços que sobram (cada um com 2 pontos ou mais)
export function cortarTraco(pts, c, r) {
  const denso = [pts[0]];                    // pontos a cada ~0,6 pt, para o corte cair no lugar certo do segmento
  for (let k = 1; k < pts.length; k++) {
    const [a, b] = [pts[k - 1], pts[k]], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.6));
    for (let j = 1; j <= n; j++) denso.push([a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n]);
  }
  const pedacos = [];
  let atual = [];
  for (const q of denso) {
    if (Math.hypot(q[0] - c[0], q[1] - c[1]) <= r) { if (atual.length > 1) pedacos.push(atual); atual = []; }
    else atual.push([Math.round(q[0] * 100) / 100, Math.round(q[1] * 100) / 100]);
  }
  if (atual.length > 1) pedacos.push(atual);
  return pedacos.filter((pd) => Math.hypot(pd.at(-1)[0] - pd[0][0], pd.at(-1)[1] - pd[0][1]) > 0.8 || pd.length > 3);
}

// cursor de borracha (rosa na ponta, azul-clara no corpo, contorno escuro e borda branca para aparecer no PDF escuro)
export function cursorBorracha() {
  if (document.documentElement.style.getPropertyValue('--cursor-borracha')) return;
  const t = 32, cv = document.createElement('canvas');
  cv.width = cv.height = t;
  const g = cv.getContext('2d');
  g.translate(17, 15);
  g.rotate(-Math.PI / 4);
  const corpo = (cor, x0, x1) => { g.fillStyle = cor; g.fillRect(x0, -5.5, x1 - x0, 11); };
  g.lineJoin = 'round';
  g.strokeStyle = '#fff'; g.lineWidth = 4; g.strokeRect(-12, -5.5, 24, 11);
  corpo('#f4a3b4', -12, -4); corpo('#dbe4ff', -4, 12);
  g.strokeStyle = '#1f2328'; g.lineWidth = 1.5; g.strokeRect(-12, -5.5, 24, 11);
  g.beginPath(); g.moveTo(-4, -5.5); g.lineTo(-4, 5.5); g.stroke();
  // a ponta da borracha (canto de baixo à esquerda) é o ponto que apaga
  document.documentElement.style.setProperty('--cursor-borracha', `url(${cv.toDataURL('image/png')}) 7 25, crosshair`);
}

// Ramer–Douglas–Peucker: tira pontos quase alinhados do traço da caneta
export function simplificar(pts, eps) {
  if (pts.length < 3) return pts.slice();
  const [a, b] = [pts[0], pts[pts.length - 1]];
  let maior = 0, k = 0;
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1e-9;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = Math.abs(dy * pts[i][0] - dx * pts[i][1] + b[0] * a[1] - b[1] * a[0]) / L;
    if (d > maior) { maior = d; k = i; }
  }
  if (maior <= eps) return [a, b];
  return simplificar(pts.slice(0, k + 1), eps).slice(0, -1).concat(simplificar(pts.slice(k), eps));
}
