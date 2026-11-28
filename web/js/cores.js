// Tema personalizado: escolher a cor de cada tipo de código num seletor de cores com três formatos
// (quadrado, triângulo e disco), arrastando para variar o tom.
import { $, $$, el, esc, modal, avisar } from './ui.js';

// ---------------------------------------------------------------- conversões
export function hexRgb(hex) {
  const h = String(hex || '').trim().replace(/^#/, '');
  const c = h.length === 3 ? h.split('').map((x) => x + x).join('') : h;
  if (!/^[0-9a-fA-F]{6}$/.test(c)) return null;
  return [0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16) / 255);
}
export const rgbHex = (r, g, b) => '#' + [r, g, b].map((x) => Math.round(Math.max(0, Math.min(1, x)) * 255).toString(16).padStart(2, '0')).join('');
export function rgbHsv(r, g, b) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [((h * 60) + 360) % 360, max ? d / max : 0, max];
}
export function hsvRgb(h, s, v) {
  const f = (n) => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return [f(5), f(3), f(1)];
}
const hueRgb = (h) => hsvRgb(h, 1, 1);

// ---------------------------------------------------------------- o seletor
const TAM = 248;          // lado da área de cor (px)

export class SeletorCor {
  constructor(aoMudar) {
    this.aoMudar = aoMudar;
    this.h = 210; this.s = 0.6; this.v = 0.9;
    this.modo = localStorage.getItem('ptex-seletor-modo') || 'quadrado';
    this.el = el(`<div class="seletor-cor">
      <div class="segmentos seletor-modos">
        <button data-m="quadrado">Quadrado</button><button data-m="triangulo">Triângulo</button><button data-m="disco">Disco</button>
      </div>
      <div class="seletor-area">
        <canvas class="sc-principal" width="${TAM}" height="${TAM}"></canvas>
        <canvas class="sc-barra" width="24" height="${TAM}"></canvas>
      </div>
      <div class="seletor-rodape"><span class="sc-amostra"></span><input class="entrada sc-hex" spellcheck="false" maxlength="7"><span class="sc-dica"></span></div>
    </div>`);
    this.cv = $('.sc-principal', this.el);
    this.barra = $('.sc-barra', this.el);
    this.hex = $('.sc-hex', this.el);
    $$('.seletor-modos button', this.el).forEach((b) => { b.onclick = () => { this.modo = b.dataset.m; localStorage.setItem('ptex-seletor-modo', this.modo); this.desenhar(); }; });
    this.hex.addEventListener('change', () => { const c = hexRgb(this.hex.value); if (c) { this.definir(this.hex.value); this._avisar(); } else this.hex.value = this.cor(); });
    this.hex.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') this.hex.blur(); });
    this._arrastar(this.cv, (x, y, inicio) => this._noPrincipal(x, y, inicio));
    this._arrastar(this.barra, (x, y) => this._naBarra(x, y));
  }

  cor() { return rgbHex(...hsvRgb(this.h, this.s, this.v)); }

  definir(hex) {
    const c = hexRgb(hex);
    if (!c) return;
    const [h, s, v] = rgbHsv(...c);
    if (s > 0.001 && v > 0.001) this.h = h;       // cinza/preto não têm matiz: mantém a que estava
    this.s = s; this.v = v;
    this.desenhar();
  }

  _avisar() { this.desenhar(); this.aoMudar?.(this.cor()); }

  _arrastar(alvo, fn) {
    alvo.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      alvo.setPointerCapture(e.pointerId);
      const r = alvo.getBoundingClientRect();
      const k = alvo.width / r.width;
      const ponto = (ev, inicio) => fn((ev.clientX - r.left) * k, (ev.clientY - r.top) * k, inicio);
      ponto(e, true);
      // arrastando rápido chegam vários movimentos por quadro: desenha uma vez por quadro, com o último (desenhar a cada
      // movimento deixava rastros na tela no WebKitGTK)
      let ultimo = null, quadro = 0;
      const mover = (ev) => {
        ultimo = ev;
        if (!quadro) quadro = requestAnimationFrame(() => { quadro = 0; if (ultimo) ponto(ultimo, false); ultimo = null; });
      };
      const soltar = (ev) => {
        alvo.removeEventListener('pointermove', mover); alvo.removeEventListener('pointerup', soltar);
        cancelAnimationFrame(quadro); quadro = 0;
        if (ev?.clientX != null) ponto(ev, false);        // termina exatamente onde o mouse soltou
        this._zona = null;
      };
      alvo.addEventListener('pointermove', mover);
      alvo.addEventListener('pointerup', soltar);
    });
  }

  // ------------------------------------------------ geometria de cada formato
  _geo() {
    const c = TAM / 2, R = c - 2, r = R - 20;            // anel de matiz (triângulo) entre r e R
    const a = (this.h * Math.PI) / 180;
    const v = (ang) => [c + r * Math.cos(ang), c - r * Math.sin(ang)];
    return { c, R, r, A: v(a), B: v(a + (2 * Math.PI) / 3), C: v(a + (4 * Math.PI) / 3) };   // A = matiz, B = preto, C = branco
  }

  _noPrincipal(x, y, inicio) {
    const lim = (t) => Math.max(0, Math.min(1, t));
    if (this.modo === 'quadrado') { this.s = lim(x / TAM); this.v = lim(1 - y / TAM); }
    else if (this.modo === 'disco') {
      const c = TAM / 2, R = c - 2;
      const dx = x - c, dy = c - y;
      this.h = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
      this.s = lim(Math.hypot(dx, dy) / R);
    } else {
      const g = this._geo();
      const dist = Math.hypot(x - g.c, y - g.c);
      if (inicio) this._zona = dist > g.r ? 'anel' : 'tri';
      if (this._zona === 'anel') this.h = ((Math.atan2(g.c - y, x - g.c) * 180) / Math.PI + 360) % 360;
      else {
        let [a, b, c] = baricentricas([x, y], g.A, g.B, g.C);
        a = Math.max(0, a); b = Math.max(0, b); c = Math.max(0, c);
        const soma = a + b + c || 1; a /= soma; c /= soma;
        this.v = lim(a + c); this.s = this.v > 0.001 ? lim(a / (a + c)) : 0;
      }
    }
    this._avisar();
  }

  _naBarra(_x, y) {
    const t = Math.max(0, Math.min(1, y / TAM));
    if (this.modo === 'disco') this.v = 1 - t; else this.h = t * 360;
    this._avisar();
  }

  // ------------------------------------------------ desenho
  desenhar() {
    $$('.seletor-modos button', this.el).forEach((b) => b.classList.toggle('ativo', b.dataset.m === this.modo));
    this.barra.classList.toggle('oculto', this.modo === 'triangulo');
    const ctx = this.cv.getContext('2d');
    ctx.clearRect(0, 0, TAM, TAM);
    if (this.modo === 'quadrado') this._quadrado(ctx);
    else if (this.modo === 'disco') this._disco(ctx);
    else this._triangulo(ctx);
    this._barra();
    const cor = this.cor();
    $('.sc-amostra', this.el).style.background = cor;
    if (document.activeElement !== this.hex) this.hex.value = cor;
    $('.sc-dica', this.el).textContent = { quadrado: 'Arraste no quadrado (claro/escuro, vivo/acinzentado) e na barra (tom).', triangulo: 'Arraste no anel (tom) e no triângulo (claro/escuro, vivo/acinzentado).', disco: 'Arraste no disco (tom e intensidade) e na barra (claro/escuro).' }[this.modo];
  }

  _alca(ctx, x, y) {
    ctx.beginPath(); ctx.arc(x, y, 7, 0, 2 * Math.PI);
    ctx.lineWidth = 3; ctx.strokeStyle = '#fff'; ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, 8.5, 0, 2 * Math.PI);
    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.stroke();
  }

  _quadrado(ctx) {
    // os cantos arredondados são desenhados aqui (recortar o canvas com border-radius no CSS piscava ao arrastar)
    ctx.save();
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(0, 0, TAM, TAM, 10); else ctx.rect(0, 0, TAM, TAM);
    ctx.clip();
    ctx.fillStyle = rgbHex(...hueRgb(this.h));
    ctx.fillRect(0, 0, TAM, TAM);
    let g = ctx.createLinearGradient(0, 0, TAM, 0);
    g.addColorStop(0, '#fff'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, TAM, TAM);
    g = ctx.createLinearGradient(0, 0, 0, TAM);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, '#000');
    ctx.fillStyle = g; ctx.fillRect(0, 0, TAM, TAM);
    ctx.restore();
    this._alca(ctx, this.s * TAM, (1 - this.v) * TAM);
  }

  _disco(ctx) {
    const c = TAM / 2, R = c - 2;
    const img = ctx.createImageData(TAM, TAM);
    for (let y = 0; y < TAM; y++) for (let x = 0; x < TAM; x++) {
      const dx = x + 0.5 - c, dy = c - (y + 0.5), d = Math.hypot(dx, dy);
      if (d > R + 1) continue;
      const [r, g, b] = hsvRgb(((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360, Math.min(1, d / R), this.v);
      const i = (y * TAM + x) * 4;
      img.data[i] = r * 255; img.data[i + 1] = g * 255; img.data[i + 2] = b * 255;
      img.data[i + 3] = 255 * Math.max(0, Math.min(1, R + 1 - d));     // borda suave
    }
    ctx.putImageData(img, 0, 0);
    const a = (this.h * Math.PI) / 180;
    this._alca(ctx, c + Math.cos(a) * this.s * R, c - Math.sin(a) * this.s * R);
  }

  _triangulo(ctx) {
    const g = this._geo();
    const hue = hueRgb(this.h);
    const img = ctx.createImageData(TAM, TAM);
    for (let y = 0; y < TAM; y++) for (let x = 0; x < TAM; x++) {
      const px = x + 0.5, py = y + 0.5;
      const d = Math.hypot(px - g.c, py - g.c);
      const i = (y * TAM + x) * 4;
      let r, gg, b, al = 0;
      if (d >= g.r + 2 && d <= g.R + 1) {
        [r, gg, b] = hueRgb(((Math.atan2(g.c - py, px - g.c) * 180) / Math.PI + 360) % 360);
        al = Math.min(1, g.R + 1 - d, d - g.r - 2 + 1);
      } else if (d < g.r) {
        const [a, bb, c] = baricentricas([px, py], g.A, g.B, g.C);
        const fora = Math.min(a, bb, c);
        if (fora > -0.02) {
          r = a * hue[0] + c; gg = a * hue[1] + c; b = a * hue[2] + c;
          al = Math.max(0, Math.min(1, 1 + fora * 50));
        }
      }
      if (!al) continue;
      img.data[i] = r * 255; img.data[i + 1] = gg * 255; img.data[i + 2] = b * 255; img.data[i + 3] = al * 255;
    }
    ctx.putImageData(img, 0, 0);
    // alça do anel (matiz) e do triângulo (claro/escuro, vivo/acinzentado)
    const ang = (this.h * Math.PI) / 180, meio = (g.r + g.R) / 2 + 1;
    this._alca(ctx, g.c + Math.cos(ang) * meio, g.c - Math.sin(ang) * meio);
    const a = this.s * this.v, c = this.v * (1 - this.s), bb = 1 - this.v;
    this._alca(ctx, a * g.A[0] + bb * g.B[0] + c * g.C[0], a * g.A[1] + bb * g.B[1] + c * g.C[1]);
  }

  _barra() {
    if (this.modo === 'triangulo') return;
    const ctx = this.barra.getContext('2d');
    const W = this.barra.width;
    const g = ctx.createLinearGradient(0, 0, 0, TAM);
    if (this.modo === 'disco') {
      g.addColorStop(0, rgbHex(...hsvRgb(this.h, this.s, 1))); g.addColorStop(1, '#000');
    } else for (let k = 0; k <= 6; k++) g.addColorStop(k / 6, rgbHex(...hueRgb(k * 60)));
    ctx.clearRect(0, 0, W, TAM);
    ctx.fillStyle = g;
    if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(3, 0, W - 6, TAM, 6); ctx.fill(); } else ctx.fillRect(3, 0, W - 6, TAM);
    const y = this.modo === 'disco' ? (1 - this.v) * TAM : (this.h / 360) * TAM;
    ctx.lineWidth = 3; ctx.strokeStyle = '#fff';
    ctx.strokeRect(1.5, Math.max(1.5, Math.min(TAM - 6.5, y - 2.5)), W - 3, 5);
  }
}

function baricentricas([x, y], [ax, ay], [bx, by], [cx, cy]) {
  const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
  const a = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / d;
  const b = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / d;
  return [a, b, 1 - a - b];
}

// ---------------------------------------------------------------- tema personalizado
// Cada tipo de código tem a sua variável de cor (as mesmas dos temas prontos).
export const PAPEIS = [
  ['--fundo', 'Fundo do editor', 'O fundo atrás do código'],
  ['--sx-texto', 'Texto comum', 'Parágrafos fora da matemática'],
  ['--sx-comando', 'Comandos', '\\section, \\frac, \\textbf…'],
  ['--sx-ambiente', 'Ambientes', 'equation, align, itemize… em \\begin e \\end'],
  ['--sx-matematica', 'Matemática', 'Tudo dentro de $ … $, \\[ … \\] e equações'],
  ['--sx-chave', 'Rótulos e arquivos', '\\label{…}, \\ref{…}, \\cite{…}, \\input{…}'],
  ['--sx-secao', 'Títulos', 'O texto de \\section{…}, \\chapter{…}…'],
  ['--sx-comentario', 'Comentários', 'Linhas e trechos depois de %'],
  ['--sx-numero', 'Números', 'Números dentro da matemática'],
  ['--sx-especial', 'Símbolos especiais', '$, \\[ \\], &, ^, _ e \\\\'],
  ['--sx-colchete', 'Chaves e colchetes', '{ } e [ ] (quando as chaves coloridas estão desligadas)'],
];

// cores atuais de um tema pronto (lidas do CSS aplicando o tema num elemento escondido)
export function coresDoTema(id) {
  const t = el(`<div data-tema="${esc(id)}" style="position:absolute;visibility:hidden"></div>`);
  document.body.append(t);
  const cs = getComputedStyle(t);
  const r = {};
  for (const [v] of PAPEIS) r[v] = normalizarCor(cs.getPropertyValue(v).trim());
  t.remove();
  return r;
}
function normalizarCor(c) {
  if (/^#[0-9a-f]{6}$/i.test(c)) return c.toLowerCase();
  const m = /rgba?\(([^)]+)\)/.exec(c);
  if (m) { const [r, g, b] = m[1].split(',').map((x) => parseFloat(x) / 255); return rgbHex(r, g, b); }
  return '#888888';
}

const AMOSTRA = `<div class="tema-amostra" style="background:var(--fundo);color:var(--sx-texto)">
<div><span style="color:var(--sx-comentario);font-style:italic">% Notas de Mecânica Quântica</span></div>
<div><span style="color:var(--sx-comando)">\\section</span><span style="color:var(--sx-colchete)">{</span><span style="color:var(--sx-secao);font-weight:700">Oscilador harmônico</span><span style="color:var(--sx-colchete)">}</span></div>
<div>O hamiltoniano do oscilador é</div>
<div><span style="color:var(--sx-comando)">\\begin</span><span style="color:var(--sx-colchete)">{</span><span style="color:var(--sx-ambiente)">equation</span><span style="color:var(--sx-colchete)">}</span></div>
<div>&nbsp;&nbsp;&nbsp;&nbsp;<b style="color:var(--sx-matematica)">\\hat</b><span style="color:var(--sx-colchete)">{</span><span style="color:var(--sx-matematica)">H</span><span style="color:var(--sx-colchete)">}</span><span style="color:var(--sx-matematica)"> = </span><b style="color:var(--sx-matematica)">\\frac</b><span style="color:var(--sx-colchete)">{</span><span style="color:var(--sx-matematica)">p</span><span style="color:var(--sx-especial)">^</span><span style="color:var(--sx-numero)">2</span><span style="color:var(--sx-colchete)">}{</span><span style="color:var(--sx-numero)">2</span><span style="color:var(--sx-matematica)">m</span><span style="color:var(--sx-colchete)">}</span></div>
<div>&nbsp;&nbsp;&nbsp;&nbsp;<span style="color:var(--sx-comando)">\\label</span><span style="color:var(--sx-colchete)">{</span><span style="color:var(--sx-chave)">eq:oscilador</span><span style="color:var(--sx-colchete)">}</span></div>
<div><span style="color:var(--sx-comando)">\\end</span><span style="color:var(--sx-colchete)">{</span><span style="color:var(--sx-ambiente)">equation</span><span style="color:var(--sx-colchete)">}</span></div>
<div>com energias <span style="color:var(--sx-especial)">$</span><span style="color:var(--sx-matematica)">E</span><span style="color:var(--sx-especial)">_</span><span style="color:var(--sx-matematica)">n = </span><b style="color:var(--sx-matematica)">\\hbar\\omega</b><span style="color:var(--sx-matematica)">(n + </span><span style="color:var(--sx-numero)">1/2</span><span style="color:var(--sx-matematica)">)</span><span style="color:var(--sx-especial)">$</span>, veja <span style="color:var(--sx-comando)">\\eqref</span><span style="color:var(--sx-colchete)">{</span><span style="color:var(--sx-chave)">eq:oscilador</span><span style="color:var(--sx-colchete)">}</span>.</div>
</div>`;

// próximo nome livre: "Visual personalizado #N"
function nomeSugerido(lista) {
  const usados = new Set(lista.map((t) => t.nome));
  let n = lista.length + 1;               // o terceiro visual sugere "#3", mesmo que o segundo tenha outro nome
  for (const t of lista) { const m = /#(\d+)\s*$/.exec(t.nome); if (m) n = Math.max(n, +m[1] + 1); }
  while (usados.has(`Visual personalizado #${n}`)) n++;
  return `Visual personalizado #${n}`;
}

// Criar (id = null) ou editar um visual personalizado. Ao salvar, pede o nome e se ele é escuro ou claro.
export async function editarTemaPersonalizado(app, TEMAS, id = null) {
  const lista = app.cfg.temas_personalizados || [];
  const salvo = id ? lista.find((t) => t.id === id) : null;
  // começa do tema em uso (se ele for um visual personalizado, da base dele)
  const emUso = (app.cfg.tema_modo === 'claro' ? app.cfg.tema_claro : app.cfg.tema_escuro) || 'grafite';
  let base = salvo?.base && TEMAS[salvo.base] ? salvo.base : (lista.find((t) => 'p:' + t.id === emUso)?.base || emUso);
  if (!TEMAS[base]) base = 'grafite';
  let cores = { ...coresDoTema(base), ...(salvo?.cores || {}) };
  let papel = '--sx-comando';
  const corpo = el(`<div class="tema-editor-grade">
    <div class="tema-coluna">
      <div class="campo"><label>Começar a partir do tema</label><select id="te-base">${Object.entries(TEMAS).map(([i, t]) => `<option value="${i}"${i === base ? ' selected' : ''}>${esc(t.nome)} (${t.escuro ? 'escuro' : 'claro'})</option>`).join('')}</select>
        <div class="ajuda-campo">O resto da janela (barras, painéis) segue esse tema. Trocar aqui recomeça as cores a partir dele.</div></div>
      <div class="tema-papeis"></div>
    </div>
    <div class="tema-coluna">
      <div class="tema-escolhendo"></div>
      <div class="tema-seletor"></div>
      <div class="tema-previa-rot">Como fica</div>
      <div class="tema-previa"></div>
    </div>
  </div>`);
  // ao arrastar no seletor, muda só a amostra do item escolhido e as cores da prévia
  const seletor = new SeletorCor((cor) => {
    cores[papel] = cor;
    const b = $('.tema-papel.ativo', corpo);
    if (b) { $('.amostra', b).style.background = cor; $('code', b).textContent = cor; }
    desenharPrevia();
  });
  $('.tema-seletor', corpo).append(seletor.el);
  const desenharPapeis = () => {
    const l = $('.tema-papeis', corpo);
    l.innerHTML = '';
    for (const [v, nome, desc] of PAPEIS) {
      const b = el(`<button class="tema-papel${v === papel ? ' ativo' : ''}"><span class="amostra" style="background:${cores[v]}"></span><span class="txt"><b>${esc(nome)}</b><span>${esc(desc)}</span></span><code>${cores[v]}</code></button>`);
      b.onclick = () => { papel = v; seletor.definir(cores[v]); desenharPapeis(); };
      l.append(b);
    }
    const pp = PAPEIS.find(([v]) => v === papel);
    $('.tema-escolhendo', corpo).innerHTML = `Cor de <b>${esc(pp[1])}</b>`;
  };
  const desenharPrevia = () => {
    const caixa = $('.tema-previa', corpo);
    if (!caixa.firstElementChild) caixa.innerHTML = AMOSTRA;
    const a = caixa.firstElementChild;
    for (const [k, v] of Object.entries(cores)) a.style.setProperty(k, v);
  };
  $('#te-base', corpo).onchange = (e) => { base = e.target.value; cores = coresDoTema(base); seletor.definir(cores[papel]); desenharPapeis(); desenharPrevia(); };
  desenharPapeis(); desenharPrevia(); seletor.definir(cores[papel]);

  let nome = salvo?.nome || nomeSugerido(lista);
  let escuro = salvo ? !!salvo.escuro : !!TEMAS[base].escuro;
  let baseDoModo = base;                 // se o tema de base mudar, o modo sugerido acompanha
  for (;;) {
    const ok = await modal({
      titulo: salvo ? `Editar "${salvo.nome}"` : 'Criar visual personalizado', corpo, classe: 'largo tema-editor', fecharFora: false,
      botoes: [{ texto: 'Cancelar', valor: false }, { texto: 'Salvar…', classe: 'primario', valor: true }],
    });
    if (!ok) return false;
    if (base !== baseDoModo) { escuro = !!TEMAS[base].escuro; baseDoModo = base; }
    const r = await pedirNome(nome, escuro, TEMAS[base]);
    if (r === 'voltar') continue;          // volta para as cores, do jeito que estavam
    if (!r) return false;
    nome = r.nome;
    escuro = r.escuro;
    break;
  }
  // nome repetido (de outro visual) ganha um número
  let final = nome, k = 2;
  while (lista.some((t) => t.nome === final && t.id !== salvo?.id)) final = `${nome} (${k++})`;
  const novoId = salvo?.id || (() => { let n = lista.length + 1; while (lista.some((t) => t.id === 'p' + n)) n++; return 'p' + n; })();
  const item = { id: novoId, nome: final, base, cores, escuro };
  const nova = salvo ? lista.map((t) => (t.id === salvo.id ? item : t)) : [...lista, item];
  const mud = { temas_personalizados: nova, [escuro ? 'tema_escuro' : 'tema_claro']: 'p:' + novoId,
    tema_modo: app.cfg.tema_modo === 'sistema' ? 'sistema' : (escuro ? 'escuro' : 'claro') };
  // editado e trocado de modo: sai do lugar antigo
  const outro = escuro ? 'tema_claro' : 'tema_escuro';
  if (app.cfg[outro] === 'p:' + novoId) mud[outro] = escuro ? 'papel' : 'grafite';
  await app.mudarConfig(mud);
  avisar(`"${final}" em uso (modo ${escuro ? 'escuro' : 'claro'}).`, 'ok');
  return true;
}

// O passo do "Salvar": nome (com uma sugestão já escrita) e se o visual é escuro ou claro.
function pedirNome(sugestao, escuro, base) {
  const corpo = el(`<div class="tema-nome">
    <div class="campo"><label>Nome</label><input class="entrada" id="tn-nome" maxlength="60" spellcheck="false" autofocus>
      <div class="ajuda-campo">É assim que ele aparece na lista de temas, nas Configurações.</div></div>
    <div class="campo"><label>Modo</label><div class="segmentos" id="tn-modo"><button data-m="escuro">Escuro</button><button data-m="claro">Claro</button></div>
      <div class="ajuda-campo" id="tn-ajuda"></div></div>
  </div>`);
  const entrada = $('#tn-nome', corpo);
  entrada.value = sugestao;
  const desenhar = () => {
    $$('#tn-modo button', corpo).forEach((b) => b.classList.toggle('ativo', (b.dataset.m === 'escuro') === escuro));
    const diverge = !!base.escuro !== escuro;
    $('#tn-ajuda', corpo).innerHTML = `Ele entra na lista de temas ${escuro ? 'escuros' : 'claros'} e é usado quando o PhysicsTEX está no modo ${escuro ? 'escuro' : 'claro'}
      (ou quando o computador está ${escuro ? 'escuro' : 'claro'}, no modo "Sistema"). ${diverge ? `<b>Atenção:</b> ele começou do tema ${esc(base.nome)}, que é ${base.escuro ? 'escuro' : 'claro'}, então as barras e os painéis continuam ${base.escuro ? 'escuros' : 'claros'}.` : `Ele começou do tema ${esc(base.nome)}, que também é ${escuro ? 'escuro' : 'claro'}.`}`;
  };
  $$('#tn-modo button', corpo).forEach((b) => { b.onclick = () => { escuro = b.dataset.m === 'escuro'; desenhar(); }; });
  desenhar();
  const ler = () => ({ nome: entrada.value.trim().replace(/\s+/g, ' ').slice(0, 60) || sugestao, escuro });
  let fechar = null;
  return modal({
    titulo: 'Salvar visual personalizado', corpo, classe: 'tema-nome-modal', fecharFora: false,
    botoes: [{ texto: 'Voltar às cores', valor: 'voltar' }, { texto: 'Salvar e usar', classe: 'primario', acao: () => { fechar(ler()); return false; } }],
    aoAbrir: (m, fim) => {
      fechar = fim;
      setTimeout(() => { entrada.focus(); entrada.select(); }, 40);
      entrada.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); fim(ler()); } });
    },
  });
}
