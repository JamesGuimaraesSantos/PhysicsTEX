// Prévia da fórmula sob o cursor (3.9): com o cursor dentro de $…$, \(…\), \[…\], $$…$$ ou de um ambiente de
// equação (equation, align, gather, multline…), um balão acima da fórmula mostra ela desenhada pelo KaTeX, já com os
// \newcommand do projeto. Um erro (chave faltando, comando desconhecido) aparece na hora, embaixo do último desenho
// que deu certo. Opção "previa_formulas" em Configurações → Editor.
import { esc } from './ui.js';

const CM = window.CM;

const AMBIENTES = 'equation|align|gather|multline|eqnarray|flalign|alignat|displaymath|math|dmath';
const RX_AMB = new RegExp(`\\\\(begin|end)\\s*\\{(${AMBIENTES})(\\*?)\\}`, 'g');

// os comandos do pacote physics mais usados (o KaTeX não tem o pacote);
// os de argumentos variáveis/opcionais (\dv, \pdv, \fdv, \dd, \braket, \ketbra, \expval, \ev) são expandidos em expandirPhysics()
const PHYSICS = {
  '\\abs': '\\left\\lvert #1\\right\\rvert', '\\norm': '\\left\\lVert #1\\right\\rVert',
  '\\comm': '\\left[#1,#2\\right]', '\\acomm': '\\left\\{#1,#2\\right\\}',
  '\\dd': '\\mathrm{d}', '\\order': '\\mathcal{O}\\left(#1\\right)', '\\tr': '\\operatorname{tr}', '\\Tr': '\\operatorname{Tr}',
  '\\vb': '\\mathbf{#1}', '\\va': '\\vec{#1}', '\\vu': '\\hat{\\mathbf{#1}}', '\\grad': '\\nabla', '\\div': '\\nabla\\cdot',
  '\\curl': '\\nabla\\times', '\\laplacian': '\\nabla^2', '\\bra': '\\left\\langle #1\\right\\rvert', '\\ket': '\\left\\lvert #1\\right\\rangle',
  '\\mel': '\\left\\langle #1\\middle\\vert #2\\middle\\vert #3\\right\\rangle', '\\flatfrac': '{#1}/{#2}',
  '\\qty': '\\left(#1\\right)', '\\pqty': '\\left(#1\\right)', '\\bqty': '\\left[#1\\right]', '\\Bqty': '\\left\\{#1\\right\\}',
  '\\eval': '\\left.#1\\right\\rvert', '\\Re': '\\operatorname{Re}', '\\Im': '\\operatorname{Im}',
  '\\qq': '\\quad\\text{#1}\\quad', '\\C': '\\mathbb{C}',
  '\\si': '\\mathrm{#1}', '\\SI': '#1\\,\\mathrm{#2}', '\\num': '#1', '\\unit': '\\mathrm{#1}',
};

function _lerGrupo(s, i, ab = '{', fe = '}') {
  while (i < s.length && (s[i] === ' ' || s[i] === '\t')) i++;
  if (s[i] !== ab) return null;
  let n = 0, j = i;
  while (j < s.length) {
    if (s[j] === '\\') { j += 2; continue; }
    if (s[j] === ab) n++;
    else if (s[j] === fe) { n--; if (n === 0) return { val: s.slice(i + 1, j), fim: j + 1 }; }
    j++;
  }
  return null;
}

// Expande comandos do pacote `physics` com argumento opcional [n] ou número variável de argumentos (3.10)
export function expandirPhysics(src) {
  const rx = /\\(dv|pdv|fdv|dd|braket|ketbra|expval|ev)(?![a-zA-Z])/g;
  let out = '', pos = 0, m;
  while ((m = rx.exec(src))) {
    const cmd = m[1];
    let i = m.index + m[0].length;
    if (src[i] === '*') i++;
    const opt = (cmd === 'dv' || cmd === 'pdv' || cmd === 'fdv' || cmd === 'dd') ? _lerGrupo(src, i, '[', ']') : null;
    if (opt) i = opt.fim;
    const args = [];
    const maxArgs = (cmd === 'pdv' || cmd === 'braket') ? 3 : (cmd === 'dd' ? 1 : 2);
    for (let k = 0; k < maxArgs; k++) {
      const g = _lerGrupo(src, i);
      if (!g) break;
      args.push(g.val);
      i = g.fim;
    }
    let rep = null;
    if (cmd === 'dv' || cmd === 'pdv' || cmd === 'fdv') {
      const d = cmd === 'dv' ? '\\mathrm{d}' : cmd === 'pdv' ? '\\partial ' : '\\delta ';
      const n = opt ? `^{${opt.val}}` : '';
      if (args.length === 1) rep = `\\frac{${d}${n}}{${d}${args[0]}${n}}`;
      else if (args.length === 2) rep = `\\frac{${d}${n}${args[0]}}{${d}${args[1]}${n}}`;
      else if (args.length === 3 && cmd === 'pdv') rep = `\\frac{\\partial^{2}${args[0]}}{\\partial ${args[1]}\\partial ${args[2]}}`;
    } else if (cmd === 'dd') {
      if (opt || args.length === 1) {
        const n = opt ? `^{${opt.val}}` : '';
        rep = `\\mathrm{d}${n}${args.length ? `{${args[0]}}` : ''}`;
      }
    } else if (cmd === 'braket') {
      if (args.length === 1) rep = `\\left\\langle ${args[0]}\\middle\\vert ${args[0]}\\right\\rangle`;
      else if (args.length === 2) rep = `\\left\\langle ${args[0]}\\middle\\vert ${args[1]}\\right\\rangle`;
      else if (args.length === 3) rep = `\\left\\langle ${args[0]}\\middle\\vert ${args[1]}\\middle\\vert ${args[2]}\\right\\rangle`;
    } else if (cmd === 'ketbra') {
      if (args.length === 1) rep = `\\left\\lvert ${args[0]}\\right\\rangle\\left\\langle ${args[0]}\\right\\rvert`;
      else if (args.length === 2) rep = `\\left\\lvert ${args[0]}\\right\\rangle\\left\\langle ${args[1]}\\right\\rvert`;
    } else if (cmd === 'expval' || cmd === 'ev') {
      if (args.length === 1) rep = `\\left\\langle ${args[0]}\\right\\rangle`;
      else if (args.length === 2) rep = `\\left\\langle ${args[1]}\\middle\\vert ${args[0]}\\middle\\vert ${args[1]}\\right\\rangle`;
    }
    if (rep !== null) {
      out += src.slice(pos, m.index) + expandirPhysics(rep);
      pos = i;
      rx.lastIndex = i;
    }
  }
  return out + src.slice(pos);
}

// troca o que é comentário (% até o fim da linha, fora de \%) por espaços: as posições continuam as mesmas
function semComentarios(t) {
  return t.replace(/(^|[^\\])(%[^\n]*)/g, (_, a, c) => a + ' '.repeat(c.length));
}

// A fórmula em volta da posição p do texto t: { ini, fim, src, bloco } (ini/fim no texto) ou null.
export function acharFormula(t, p) {
  t = semComentarios(t);
  // 1) ambientes de equação: o mais de dentro que abre antes do cursor e fecha depois
  const pilha = [];
  let m;
  RX_AMB.lastIndex = 0;
  const marcas = [];
  while ((m = RX_AMB.exec(t))) marcas.push({ tipo: m[1], nome: m[2] + m[3], ini: m.index, fim: m.index + m[0].length });
  for (const x of marcas) {
    if (x.ini >= p) break;
    if (x.tipo === 'begin') { if (x.fim <= p) pilha.push(x); }
    else {
      const i = pilha.map((y) => y.nome).lastIndexOf(x.nome);
      if (i >= 0 && x.fim <= p) pilha.splice(i);
    }
  }
  if (pilha.length) {
    const ab = pilha[pilha.length - 1];
    const fecha = marcas.find((x) => x.tipo === 'end' && x.nome === ab.nome && x.fim > p && x.ini >= ab.fim);
    if (fecha) {
      let corpo = t.slice(ab.fim, fecha.ini);
      if (/^alignat/.test(ab.nome)) corpo = corpo.replace(/^\s*\{\d+\}/, '');
      return { ini: ab.ini, fim: fecha.fim, src: corpo, ambiente: ab.nome.replace('*', ''), bloco: ab.nome !== 'math' };
    }
  }
  // 2) \[ … \] e \( … \) (\\[2pt] é quebra de linha, não fórmula)
  for (const [a, f, bloco] of [['\\[', '\\]', true], ['\\(', '\\)', false]]) {
    let i = p;
    while ((i = t.lastIndexOf(a, i - 1)) >= 0 && t[i - 1] === '\\');
    if (i < 0) continue;
    let j = t.indexOf(f, i + 2);
    while (j >= 0 && t[j - 1] === '\\') j = t.indexOf(f, j + 1);
    if (j >= 0 && j + 2 >= p && i + 2 <= p) return { ini: i, fim: j + 2, src: t.slice(i + 2, j), bloco };
  }
  // 3) $ … $ e $$ … $$ no parágrafo do cursor (o $ escapado, \$, é cifrão de verdade)
  const antes = t.lastIndexOf('\n\n', p - 1), depois = t.indexOf('\n\n', p);
  const pi = antes < 0 ? 0 : antes + 2, pf = depois < 0 ? t.length : depois;
  let aberto = null;
  for (let i = pi; i < pf; i++) {
    if (t[i] === '\\') { i++; continue; }
    if (t[i] !== '$') continue;
    const duplo = t[i + 1] === '$';
    if (!aberto) aberto = { ini: i, duplo };
    else if (aberto.duplo === duplo) {
      const fim = i + (duplo ? 2 : 1);
      const dentro = aberto.ini + (duplo ? 2 : 1);
      if (dentro <= p && i >= p) return { ini: aberto.ini, fim, src: t.slice(dentro, i), bloco: duplo };
      aberto = null;
    }
    if (duplo) i++;
  }
  // uma fórmula ainda sem o $ de fechar (sendo digitada): até o cursor
  if (aberto && aberto.ini + (aberto.duplo ? 2 : 1) <= p && p - aberto.ini < 1500) {
    const dentro = aberto.ini + (aberto.duplo ? 2 : 1);
    return { ini: aberto.ini, fim: p, src: t.slice(dentro, p), bloco: aberto.duplo, aberta: true };
  }
  return null;
}

// o LaTeX do ambiente no que o KaTeX entende (align → aligned etc.), sem \label, \nonumber, \notag
export function paraKatex(f) {
  let s = expandirPhysics(f.src.replace(/\\label\s*\{[^}]*\}/g, '').replace(/\\(nonumber|notag)\b/g, '').replace(/\\tag\*?\s*\{[^}]*\}/g, ''));
  const amb = f.ambiente || '';
  if (/^(align|flalign|eqnarray|alignat)$/.test(amb)) s = `\\begin{aligned}${s}\\end{aligned}`;
  else if (/^(gather|multline|dmath)$/.test(amb) || (amb === 'equation' && /\\\\/.test(s) && !/\\begin\s*\{(split|aligned|gathered|cases|[pbBvV]?matrix|array)/.test(s))) s = `\\begin{gathered}${s}\\end{gathered}`;
  return s.trim();
}

// as macros que a prévia usa (pacote physics + \newcommand do projeto), para outros desenhos (formulário, 3.13)
export function macrosDe(app = window.ptex) { return { ...PHYSICS, ...(app?.comandosProjeto?.macros || {}) }; }

// Uma fórmula desenhada pelo KaTeX, com o pacote physics e as macros dadas (as do projeto, por exemplo).
// Usada nas respostas dos agentes e nos cartões de revisão; se o KaTeX não der conta, fica o código.
export function katexHtml(src, { display = false, macros = null } = {}) {
  if (!window.katex) return `<code>${esc(src)}</code>`;
  try {
    return window.katex.renderToString(expandirPhysics(src), {
      displayMode: display, throwOnError: false, output: 'html', strict: 'ignore', trust: false, macros: { ...PHYSICS, ...(macros || {}) },
    });
  } catch { return `<code>${esc(src)}</code>`; }
}

// o LaTeX da fórmula como a pessoa escreveu (sem \label/\nonumber/\tag; align → aligned), sem expandir o physics
export function fonteDe(f) {
  let s = f.src.replace(/\\label\s*\{[^}]*\}/g, '').replace(/\\(nonumber|notag)\b/g, '').replace(/\\tag\*?\s*\{[^}]*\}/g, '');
  const amb = f.ambiente || '';
  if (/^(align|flalign|eqnarray|alignat)$/.test(amb)) s = `\\begin{aligned}${s}\\end{aligned}`;
  else if (/^(gather|multline|dmath)$/.test(amb)) s = `\\begin{gathered}${s}\\end{gathered}`;
  return s.trim().replace(/[ \t]*\n[ \t]*/g, '\n');
}

export function previaFormulas(app) {
  return CM.ViewPlugin.fromClass(class {
    constructor(view) {
      this.view = view;
      this.caixa = document.createElement('div');
      this.caixa.className = 'previa-formula oculta';
      this.caixa.innerHTML = '<div class="pf-desenho"></div><div class="pf-erro"></div>';
      document.body.append(this.caixa);
      this.ultimo = { src: null, html: '' };
      this.agendar();
    }
    update(u) {
      if (u.docChanged || u.selectionSet || u.focusChanged || u.geometryChanged || u.viewportChanged) this.agendar();
    }
    agendar() {
      clearTimeout(this.t);
      this.t = setTimeout(() => this.desenhar(), 90);
    }
    esconder() { this.caixa.classList.add('oculta'); this.formula = null; }
    desenhar() {
      const v = this.view;
      const doc = app.editor?.atual || '';
      const ligado = app.cfg?.previa_formulas !== false && window.katex && /\.(tex|sty|cls|ltx)$/i.test(doc);
      const foco = v.contentDOM.contains(document.activeElement);
      const sel = v.state.selection.main;
      if (!ligado || !foco || !sel.empty) { this.esconder(); return; }
      // um pedaço de texto em volta do cursor basta (equações não têm páginas)
      const ini = Math.max(0, sel.head - 6000), fim = Math.min(v.state.doc.length, sel.head + 6000);
      const f = acharFormula(v.state.doc.sliceString(ini, fim), sel.head - ini);
      if (!f) { this.esconder(); return; }
      const src = paraKatex(f);
      if (!src) { this.esconder(); return; }
      if (src !== this.ultimo.src) {
        const macros = { ...PHYSICS, ...(app.comandosProjeto?.macros || {}) };
        const erro = $(this.caixa, '.pf-erro');
        try {
          // a de texto ($…$) também em tamanho de equação: frações e índices legíveis no balão
          const html = window.katex.renderToString(f.bloco ? src : '\\displaystyle ' + src, { displayMode: f.bloco, throwOnError: true, output: 'html', strict: 'ignore', trust: false, macros, maxSize: 20, maxExpand: 500 });
          this.ultimo = { src, html };
          $(this.caixa, '.pf-desenho').innerHTML = html;
          erro.textContent = '';
          this.caixa.classList.remove('com-erro');
        } catch (e) {
          this.ultimo.src = src;
          // mostra o último desenho bom (se for desta mesma fórmula) e o erro, em português quando dá
          if (this.formulaIni !== f.ini + ini) $(this.caixa, '.pf-desenho').innerHTML = '';
          erro.innerHTML = esc(traduzir(e.message || String(e)));
          this.caixa.classList.add('com-erro');
        }
      }
      this.formulaIni = f.ini + ini;
      this.posicionar(f.ini + ini, sel.head);
    }
    posicionar(inicio, cursor) {
      const v = this.view;
      const a = v.coordsAtPos(inicio) || v.coordsAtPos(cursor), c = v.coordsAtPos(cursor);
      if (!a || !c) { this.esconder(); return; }
      const caixa = this.caixa;
      caixa.classList.remove('oculta');
      const ed = v.scrollDOM.getBoundingClientRect();
      const w = caixa.offsetWidth, h = caixa.offsetHeight;
      let x = Math.min(Math.max(ed.left + 8, Math.min(a.left, c.left) - 10), innerWidth - w - 8);
      // em cima da linha onde a fórmula começa (embaixo do cursor fica a lista de sugestões); sem espaço, embaixo
      let y = Math.min(a.top, c.top) - h - 8;
      if (y < ed.top + 2) y = c.bottom + 8;
      if (y + h > innerHeight - 4 || c.bottom < ed.top || c.top > ed.bottom) { caixa.classList.add('oculta'); return; }
      caixa.style.left = Math.max(4, x) + 'px';
      caixa.style.top = y + 'px';
    }
    destroy() { clearTimeout(this.t); this.caixa.remove(); }
  });
}

function $(raiz, sel) { return raiz.querySelector(sel); }

export function traduzirErro(msg) { return traduzir(msg); }

function traduzir(msg) {
  msg = msg.replace(/^KaTeX parse error:\s*/, '');
  return msg
    .replace(/^Expected '(.+?)', got 'EOF' at end of input.*/s, 'Falta fechar: $1')
    .replace(/^Expected group after '(.+?)'.*/s, 'Falta o argumento de $1')
    .replace(/^Undefined control sequence: (\\\S+).*/s, 'Comando desconhecido: $1')
    .replace(/^Expected '(.+?)', got '(.+?)'.*/s, "Esperava '$1' e veio '$2'")
    .replace(/^Unexpected end of input in a macro argument.*/s, 'Um argumento ficou sem fechar a chave')
    .replace(/^Extra (.+?)(?: at position .*)?$/s, 'Sobrou $1')
    .replace(/^Missing \$ inserted.*/s, 'Falta um $')
    .replace(/ at position \d+: .*/s, '');
}
