// Editor de código: um EditorView do CodeMirror que troca de estado conforme a aba ativa.
import { latex, dobrasLatex, fonteLatex, recuoLatex, mudancasRecuo } from './latex.js';
import { extensaoOrtografia, reverificar } from './corretor.js';
import { imagensDe, inserirFigura, desenharPdf, dicaFiguras } from './figura.js';
import { $ } from './ui.js';
import { previaFormulas } from './previa.js';


const CM = window.CM;
const { EditorView, EditorState, Compartment, Prec, keymap, StateEffect, StateField, Decoration, ViewPlugin, RangeSetBuilder } = CM;

// Chaves coloridas: { } e [ ] ganham uma cor por nível (ajuda a achar a chave que falta).
const CORES_CHAVES = Array.from({ length: 6 }, (_, i) => Decoration.mark({ class: 'cm-chave-' + i }));
const chavesColoridas = ViewPlugin.fromClass(class {
  constructor(v) { this.decorations = this.calcular(v); }
  update(u) { if (u.docChanged || u.viewportChanged) this.decorations = this.calcular(u.view); }
  calcular(v) {
    const b = new RangeSetBuilder();
    const doc = v.state.doc;
    let ultimo = -1;
    for (const { from, to } of v.visibleRanges) {
      let n0 = doc.lineAt(from).number;
      // a profundidade começa a contar no início do parágrafo (chaves raramente atravessam linhas em branco)
      for (let k = 0; k < 400 && n0 > 1 && doc.line(n0 - 1).text.trim() !== ''; k++) n0--;
      let prof = 0;
      const nFim = doc.lineAt(to).number;
      for (let n = n0; n <= nFim; n++) {
        const l = doc.line(n), t = l.text;
        for (let i = 0; i < t.length; i++) {
          const c = t[i];
          if (c === '\\') { i++; continue; }
          if (c === '%') break;
          const abre = c === '{' || c === '[', fecha = c === '}' || c === ']';
          if (!abre && !fecha) continue;
          if (fecha) prof = Math.max(0, prof - 1);
          const pos = l.from + i;
          if (pos >= from && pos < to && pos > ultimo) { b.add(pos, pos + 1, CORES_CHAVES[prof % 6]); ultimo = pos; }
          if (abre) prof++;
        }
      }
    }
    return b.finish();
  }
}, { decorations: (p) => p.decorations });

// Linha longa quebrada na tela: a continuação começa alinhada com o texto recuado da linha (como no Python),
// e não na margem. Um ambiente dentro de outro soma o recuo, e a quebra acompanha.
const decoRecuo = new Map();
const recuoNaQuebra = ViewPlugin.fromClass(class {
  constructor(v) { this.decorations = this.calcular(v); }
  update(u) { if (u.docChanged || u.viewportChanged) this.decorations = this.calcular(u.view); }
  calcular(v) {
    const b = new RangeSetBuilder();
    const tab = v.state.tabSize, doc = v.state.doc;
    for (const { from, to } of v.visibleRanges) {
      for (let pos = from; pos <= to;) {
        const l = doc.lineAt(pos);
        const m = /^[ \t]+/.exec(l.text);
        if (m && m[0].length < l.length) {
          let col = 0;
          for (const c of m[0]) col = c === '\t' ? col + tab - (col % tab) : col + 1;
          if (!decoRecuo.has(col)) decoRecuo.set(col, Decoration.line({ attributes: { style: `text-indent:-${col}ch;padding-left:calc(${col}ch + 4px)` } }));
          b.add(l.from, l.from, decoRecuo.get(col));
        }
        pos = l.to + 1;
      }
    }
    return b.finish();
  }
}, { decorations: (p) => p.decorations });

const piscarEfeito = StateEffect.define();
const campoPiscar = StateField.define({
  create: () => Decoration.none,
  update(deco, tr) {
    deco = deco.map(tr.changes);
    for (const e of tr.effects) if (e.is(piscarEfeito)) deco = e.value === null ? Decoration.none : Decoration.set([Decoration.line({ class: 'linha-piscando' }).range(e.value)]);
    return deco;
  },
  provide: (f) => EditorView.decorations.from(f),
});

// O que o Claude mudou, como num diff: as linhas novas em verde (texto normal, editável) e, logo acima de cada
// trecho, as linhas antigas em vermelho (um bloco desenhado por cima, fora do texto: não se edita nem vai para o
// arquivo). A comparação é sempre com a versão de antes da primeira mudança dele (`base`), então várias edições
// seguidas no mesmo lugar mostram um diff só. Qualquer mudança que não seja do Claude (digitar, apagar, colar,
// Ctrl+Z) apaga tudo.
const definirClaude = StateEffect.define();
const linhaClaude = Decoration.line({ class: 'cm-linha-claude' });
const linhaClaudeTudo = Decoration.line({ class: 'cm-linha-claude cm-linha-claude-tudo' });
const marcaClaudeAdd = Decoration.mark({ class: 'cm-claude-add' });

// Um trecho mudado pelo Claude: faixa com "Aceitar" e "Recusar" e, embaixo, as linhas antigas (destacando em
// vermelho exatamente os trechos removidos/alterados). Os botões chamam o editor (decidirClaude); o resto não recebe cliques.
let editorDoModulo = null;
class TrechoClaude extends CM.WidgetType {
  constructor(id, linhas, novas, delPorLinha = null) {
    super();
    this.id = id; this.linhas = linhas; this.novas = novas; this.delPorLinha = delPorLinha;
  }
  eq(o) {
    return o.id === this.id && o.novas === this.novas && o.linhas.length === this.linhas.length
      && o.linhas.every((l, i) => l === this.linhas[i])
      && JSON.stringify(o.delPorLinha) === JSON.stringify(this.delPorLinha);
  }
  toDOM() {
    const caixa = document.createElement('div');
    caixa.className = 'cm-claude-trecho';
    const faixa = document.createElement('div');
    faixa.className = 'cm-claude-faixa';
    const quem = 'O ' + (editorDoModulo?.app?.assistente?.nomeDe(editorDoModulo.app.assistente._rodandoCom || editorDoModulo.app.assistente.agente) || 'agente');
    const o_que = !this.linhas.length ? `${quem} acrescentou as linhas abaixo` : !this.novas ? `${quem} apagou estas linhas` : `${quem} mudou este trecho`;
    faixa.innerHTML = `<span>${o_que}</span><button class="cm-claude-sim" title="Fica como ele deixou">✓ Aceitar</button><button class="cm-claude-nao" title="Volta ao que era antes (e salva o arquivo)">↶ Recusar</button>`;
    const decidir = (aceitar) => (e) => { e.preventDefault(); e.stopPropagation(); editorDoModulo?.decidirClaude(this.id, aceitar); };
    faixa.querySelector('.cm-claude-sim').addEventListener('mousedown', decidir(true));
    faixa.querySelector('.cm-claude-nao').addEventListener('mousedown', decidir(false));
    caixa.append(faixa);
    if (this.linhas.length) {
      const div = document.createElement('div');
      const tudo = !this.novas || !this.delPorLinha;
      div.className = 'cm-claude-antigo' + (tudo ? ' cm-claude-tudo' : '');
      div.title = 'Versão antiga (antes do agente de IA). Some quando você digitar; "Recusar" ou Ctrl+Z volta para ela.';
      this.linhas.forEach((l, idx) => {
        const linha = document.createElement('div');
        const recuo = /^[ \t]*/.exec(l)[0].length;
        if (recuo) { linha.style.textIndent = `-${recuo}ch`; linha.style.paddingLeft = `calc(${recuo}ch + 4px)`; }
        const faixas = !tudo ? this.delPorLinha[idx] : null;
        if (!l) {
          linha.textContent = '\u200b';
        } else if (!faixas?.length) {
          linha.textContent = l;
        } else {
          let pos = 0;
          for (const [a, b] of faixas) {
            if (a > pos) linha.append(document.createTextNode(l.slice(pos, a)));
            const sp = document.createElement('span');
            sp.className = 'cm-claude-del';
            sp.textContent = l.slice(a, b);
            linha.append(sp);
            pos = b;
          }
          if (pos < l.length) linha.append(document.createTextNode(l.slice(pos)));
        }
        div.append(linha);
      });
      caixa.append(div);
    }
    return caixa;
  }
  ignoreEvent() { return true; }
}

const VAZIO_CLAUDE = { base: null, deco: Decoration.none, trechos: [] };
const campoClaude = StateField.define({
  create: () => VAZIO_CLAUDE,
  update(v, tr) {
    for (const e of tr.effects) if (e.is(definirClaude)) return e.value;
    if (!tr.docChanged) return v;
    if (!tr.isUserEvent('input.claude')) return VAZIO_CLAUDE;
    return { ...v, deco: v.deco.map(tr.changes) };
  },
  provide: (f) => EditorView.decorations.from(f, (v) => v.deco),
});

// Diferença por trechos (palavras, espaços, quebras e símbolos) dentro de um bloco alterado.
// Devolve { del: [[ini, fim], ...], add: [[ini, fim], ...] } em índices de caractere (ou null se grande demais).
function diffTrechos(antigo, novo) {
  const tokenizar = (s) => {
    const out = [];
    const re = /[\p{L}\p{N}_]+|[ \t]+|\n|./gu;
    let m;
    while ((m = re.exec(s))) out.push({ t: m[0], i: m.index, f: m.index + m[0].length });
    return out;
  };
  const a = tokenizar(antigo), b = tokenizar(novo);
  let ini = 0;
  while (ini < a.length && ini < b.length && a[ini].t === b[ini].t) ini++;
  let fa = a.length, fb = b.length;
  while (fa > ini && fb > ini && a[fa - 1].t === b[fb - 1].t) { fa--; fb--; }
  const A = a.slice(ini, fa), B = b.slice(ini, fb), n = A.length, m = B.length;
  if (!n && !m) return { del: [], add: [] };
  if (n * m > 250000) return null;
  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = A[i].t === B[j].t ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const del = [], add = [];
  const juntar = (lista, tok) => {
    if (tok.t === '\n') return;
    const ult = lista[lista.length - 1];
    if (ult && ult[1] === tok.i) ult[1] = tok.f;
    else lista.push([tok.i, tok.f]);
  };
  let i = 0, j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && A[i].t === B[j].t) { i++; j++; continue; }
    if (j < m && (i >= n || dp[i][j + 1] >= dp[i + 1][j])) juntar(add, B[j++]);
    else juntar(del, A[i++]);
  }
  return { del, add };
}

function faixasPorLinha(linhas, faixas) {
  const porLinha = linhas.map(() => []);
  let off = 0, idx = 0;
  for (let k = 0; k < linhas.length; k++) {
    const fim = off + linhas[k].length;
    while (idx < faixas.length && faixas[idx][1] <= off) idx++;
    for (let j = idx; j < faixas.length && faixas[j][0] < fim; j++) {
      const a = Math.max(faixas[j][0], off) - off;
      const b = Math.min(faixas[j][1], fim) - off;
      if (b > a) porLinha[k].push([a, b]);
    }
    off = fim + 1;
  }
  return porLinha;
}

// destaque nas linhas novas e um TrechoClaude acima de cada trecho; quando há antes e depois, pinta em vermelho/verde só o que mudou
function marcasClaude(doc, base, novo) {
  const marcas = [], trechos = [];
  let id = 0;
  for (const t of diffLinhas(base.split('\n'), novo.split('\n'))) {
    const n0 = t.ini + 1;                                         // linha (a partir de 1) no texto novo
    trechos.push({ id: ++id, ini: n0, novas: t.novas, antigas: t.antigas });
    const pos = n0 <= doc.lines ? doc.line(n0).from : doc.length;
    const antigasVis = t.antigas.slice(0, 300);
    const nVis = Math.min(t.novas, 400);
    let delPorLinha = null, addFaixas = null;
    if (antigasVis.length && nVis && t.antigas.length <= 300 && t.novas <= 400 && n0 + nVis - 1 <= doc.lines) {
      const novasVis = [];
      for (let k = 0; k < nVis; k++) novasVis.push(doc.line(n0 + k).text);
      const intra = diffTrechos(antigasVis.join('\n'), novasVis.join('\n'));
      if (intra) {
        delPorLinha = faixasPorLinha(antigasVis, intra.del);
        addFaixas = intra.add;
      }
    }
    marcas.push(Decoration.widget({ widget: new TrechoClaude(id, antigasVis, t.novas, delPorLinha), block: true, side: n0 <= doc.lines ? -1 : 1 }).range(pos));
    const decoLinha = addFaixas ? linhaClaude : linhaClaudeTudo;
    for (let k = 0; k < nVis; k++) if (n0 + k <= doc.lines) marcas.push(decoLinha.range(doc.line(n0 + k).from));
    if (addFaixas && n0 <= doc.lines) {
      const basePos = doc.line(n0).from;
      for (const [a, b] of addFaixas) {
        if (b > a && basePos + b <= doc.length) marcas.push(marcaClaudeAdd.range(basePos + a, basePos + b));
      }
    }
  }
  return { deco: Decoration.set(marcas, true), trechos };
}

// o texto atual com estes trechos voltados ao que eram (de baixo para cima, para as linhas não andarem)
function reverter(texto, trechos) {
  const linhas = texto.split('\n');
  for (const t of [...trechos].sort((a, b) => b.ini - a.ini)) linhas.splice(t.ini - 1, t.novas, ...t.antigas);
  return linhas.join('\n');
}

// Diferença por linhas entre `a` e `b` (listas de linhas): trechos {antigas, ini (linha em b, a partir de 0), novas}.
function diffLinhas(a, b) {
  let ini = 0;
  while (ini < a.length && ini < b.length && a[ini] === b[ini]) ini++;
  let fa = a.length, fb = b.length;
  while (fa > ini && fb > ini && a[fa - 1] === b[fb - 1]) { fa--; fb--; }
  const A = a.slice(ini, fa), B = b.slice(ini, fb), n = A.length, m = B.length;
  if (!n && !m) return [];
  if (!n || !m || n * m > 400000) return [{ antigas: A, ini, novas: m }];
  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const trechos = [];
  let atual = null, i = 0, j = 0;
  const fechar = () => { if (atual) { trechos.push(atual); atual = null; } };
  while (i < n || j < m) {
    if (i < n && j < m && A[i] === B[j]) { fechar(); i++; j++; continue; }
    if (!atual) atual = { antigas: [], ini: ini + j, novas: 0 };
    if (j < m && (i >= n || dp[i][j + 1] >= dp[i + 1][j])) { atual.novas++; j++; } else { atual.antigas.push(A[i]); i++; }
  }
  fechar();
  return trechos;
}

export class Editor {
  constructor(app) {
    this.app = app;
    editorDoModulo = this;
    this.docs = new Map();
    this.atual = null;
    this.problemas = new Map();     // c -> [problema]
    this.comp = { numeros: new Compartment(), quebra: new Compartment(), recuo: new Compartment(), completar: new Compartment(), leitura: new Compartment(),
      linha: new Compartment(), dobras: new Compartment(), chaves: new Compartment() };
    this.view = new EditorView({ parent: $('#editor'), state: this._criarEstado('', false) });
    this.view.dom.addEventListener('contextmenu', (e) => this.app.menuEditor(e));
  }

  get cfg() { return this.app.cfg; }

  // ------------------------------------------------------------ extensões
  _teclas() {
    const indentar = (v) => {
      if (!v.state.selection.ranges.every((r) => r.empty)) return CM.indentMore(v);
      const unidade = ' '.repeat(this.cfg.recuo || 4);
      v.dispatch(v.state.replaceSelection(unidade), { scrollIntoView: true, userEvent: 'input' });
      return true;
    };
    // Duplo toque rápido em qualquer seta (≤ 400 ms) fecha o menu de sugestões e move o cursor normalmente;
    // toques pausados em ↑/↓ continuam navegando pelas sugestões.
    let ultimaSeta = null;
    const setaCompletar = (tecla, mover) => (v) => {
      if (!CM.completionStatus(v.state)) { ultimaSeta = null; return false; }
      const agora = performance.now();
      if (ultimaSeta && ultimaSeta.tecla === tecla && ultimaSeta.doc === v.state.doc && agora - ultimaSeta.em <= 400) {
        ultimaSeta = null;
        CM.closeCompletion(v);
        return false;
      }
      ultimaSeta = { tecla, doc: v.state.doc, em: agora };
      return mover ? mover(v) : false;
    };
    return Prec.highest(keymap.of([
      { key: 'Tab', run: (v) => CM.acceptCompletion(v) || CM.nextSnippetField(v) || indentar(v) },
      { key: 'Shift-Tab', run: (v) => CM.prevSnippetField(v) || CM.indentLess(v) },
      { key: 'Ctrl-Space', run: CM.startCompletion },
      { key: 'Escape', run: (v) => CM.closeCompletion(v) || CM.clearSnippet(v) },
      { key: 'ArrowDown', run: setaCompletar('ArrowDown', CM.moveCompletionSelection(true)) },
      { key: 'ArrowUp', run: setaCompletar('ArrowUp', CM.moveCompletionSelection(false)) },
      { key: 'ArrowLeft', run: setaCompletar('ArrowLeft', null) },
      { key: 'ArrowRight', run: setaCompletar('ArrowRight', null) },
      { key: 'PageDown', run: CM.moveCompletionSelection(true, 'page') },
      { key: 'PageUp', run: CM.moveCompletionSelection(false, 'page') },
    ]));
  }

  executarAcao(id) {
    if (!this.view) return false;
    if (id === 'comentar') return CM.toggleComment(this.view);
    if (id === 'proxima_ocorrencia') return CM.selectNextOccurrence(this.view);
    if (id === 'selecionar_ocorrencias') return this.selecionarTodasOcorrencias();
    if (id === 'negrito') { this.envolver('\\textbf{', '}'); return true; }
    if (id === 'italico') { this.envolver('\\emph{', '}'); return true; }
    if (id === 'reindentar') return this.reindentar(this.view);
    return false;
  }

  palavraNoCursor() {
    if (!this.view) return '';
    const { state } = this.view;
    const { from, to } = state.selection.main;
    if (from !== to) {
      const sel = state.sliceDoc(from, to);
      return sel.includes('\n') ? '' : sel;
    }
    const linha = state.doc.lineAt(from);
    const col = from - linha.from;
    const txt = linha.text;
    let a = col, b = col;
    while (a > 0 && /[\p{L}\p{N}_\\:-]/u.test(txt[a - 1])) a--;
    while (b < txt.length && /[\p{L}\p{N}_:-]/u.test(txt[b])) b++;
    const w = txt.slice(a, b);
    return w && !/^-+$/.test(w) ? w : '';
  }

  selecionarTodasOcorrencias() {
    if (!this.view || !CM.EditorSelection) return false;
    const { state } = this.view;
    const termo = this.palavraNoCursor();
    if (!termo) return false;
    const texto = state.doc.toString();
    const selPrincipal = state.selection.main;
    const faixas = [];
    let pos = 0;
    let idxMain = 0;
    while (pos <= texto.length) {
      const achou = texto.indexOf(termo, pos);
      if (achou < 0) break;
      const fim = achou + termo.length;
      if (achou <= selPrincipal.from && fim >= selPrincipal.to) idxMain = faixas.length;
      faixas.push(CM.EditorSelection.range(achou, fim));
      pos = fim || achou + 1;
      if (faixas.length >= 1000) break;
    }
    if (!faixas.length) return false;
    this.view.dispatch({ selection: CM.EditorSelection.create(faixas, idxMain), scrollIntoView: true });
    return true;
  }

  _criarEstado(texto, somenteLeitura) {
    const cfg = this.cfg || {};
    return EditorState.create({
      doc: texto,
      extensions: [
        this._teclas(),
        this.comp.numeros.of(cfg.numeros_linha === false ? [] : CM.lineNumbers()),
        CM.highlightActiveLineGutter(), CM.highlightSpecialChars(), CM.history(),
        this.comp.dobras.of(this._dobras()),
        CM.codeFolding({ placeholderText: '…' }), dobrasLatex, recuoLatex,
        CM.drawSelection(), CM.dropCursor(), EditorState.allowMultipleSelections.of(true),
        CM.indentOnInput(), latex, CM.bracketMatching(), CM.closeBrackets(),
        this.comp.completar.of(this._completar()),
        CM.rectangularSelection(), CM.crosshairCursor(), this.comp.linha.of(cfg.linha_atual === false ? [] : CM.highlightActiveLine()),
        CM.highlightSelectionMatches(), this.comp.chaves.of(cfg.chaves_coloridas === false ? [] : chavesColoridas),
        this.comp.quebra.of(cfg.quebra_linha === false ? [] : [EditorView.lineWrapping, recuoNaQuebra]),
        this.comp.recuo.of(this._recuo()),
        this.comp.leitura.of(EditorState.readOnly.of(!!somenteLeitura || !!this.travado)),
        CM.search({ top: true }),
        // o painel de buscar e substituir (Ctrl+F / Ctrl+H) em português
        EditorState.phrases.of({
          'Find': 'Buscar…', 'Replace': 'Substituir por…', 'next': '↓', 'previous': '↑', 'all': 'Todos',
          'match case': 'Maiúsculas', 'regexp': 'Regex', 'by word': 'Palavra inteira', 'replace': 'Substituir',
          'replace all': 'Substituir tudo', 'close': 'Fechar', 'current match': 'ocorrência atual', 'on line': 'na linha',
          'Go to line': 'Ir para a linha', 'go': 'ir', 'replaced $ matches': '$ ocorrências substituídas',
          'replaced match on line $': 'ocorrência substituída na linha $', 'Folded lines': 'Linhas dobradas', 'Unfolded lines': 'Linhas desdobradas',
          'to': 'até', 'folded code': 'código dobrado', 'unfold': 'desdobrar', 'Fold line': 'Dobrar a linha', 'Unfold line': 'Desdobrar a linha',
        }),
        previaFormulas(this.app), CM.lintGutter(), campoPiscar, campoClaude, extensaoOrtografia(this), dicaFiguras(this.app),
        // Selecionar uma expressão e apertar $, (, [, { ou " envolve o trecho em vez de apagar (3.11)
        Prec.high(EditorView.inputHandler.of((v, from, to, text) => {
          const par = { '$': '$', '(': ')', '[': ']', '{': '}', '"': '"' }[text];
          if (!par || from >= to || !/\.(tex|ltx|sty|cls)$/i.test(this.atual || '')) return false;
          const sel = v.state.sliceDoc(from, to);
          v.dispatch({
            changes: { from, to, insert: text + sel + par },
            selection: { anchor: from + 1, head: to + 1 },
            userEvent: 'input',
          });
          return true;
        })),
        keymap.of([...CM.closeBracketsKeymap, ...CM.defaultKeymap, ...CM.searchKeymap, ...CM.historyKeymap, ...CM.foldKeymap, ...CM.lintKeymap]),
        EditorView.updateListener.of((u) => this._atualizou(u)),
        EditorView.domEventHandlers({
          // imagem colada ou arrastada: vira figura (arquivo na pasta de imagens + ambiente figure no cursor)
          paste: (e) => {
            const arqs = imagensDe(e.clipboardData);
            if (!arqs.length) return false;
            e.preventDefault();
            inserirFigura(this.app, arqs[0]);
            return true;
          },
          drop: (e, v) => {
            const arqs = imagensDe(e.dataTransfer);
            if (!arqs.length) return false;
            e.preventDefault();
            const pos = v.posAtCoords({ x: e.clientX, y: e.clientY });
            if (pos != null) v.dispatch({ selection: { anchor: pos } });
            (async () => { for (const a of arqs) await inserirFigura(this.app, a); })();
            return true;
          },
        }),
        EditorView.domEventHandlers({ scroll: () => {
          if (!this.atual || !this.view.scrollDOM.clientHeight) return;     // escondido (PDF na frente): scrollTop dá 0
          this.docs.get(this.atual).rolagem = this.view.scrollDOM.scrollTop;
          this.docs.get(this.atual).ancora = null;                          // a âncora é tirada ao sair da aba
          this.app.registrarAtividade();          // ler rolando o código conta como tempo dedicado
        } }),
      ],
    });
  }

  _dobras() {
    return CM.foldGutter({ markerDOM: (aberto) => { const s = document.createElement('span'); s.textContent = aberto ? '⌄' : '›'; return s; } });
  }

  _completar() {
    return CM.autocompletion({
      override: [fonteLatex], activateOnTyping: true, defaultKeymap: false,
      maxRenderedOptions: 60, icons: true, closeOnBlur: true, selectOnOpen: true,
    });
  }

  _recuo() {
    const n = this.cfg?.recuo || 4;
    return [CM.indentUnit.of(' '.repeat(n)), EditorState.tabSize.of(n)];
  }

  aplicarConfig() {
    const ef = [
      this.comp.numeros.reconfigure(this.cfg.numeros_linha === false ? [] : CM.lineNumbers()),
      this.comp.quebra.reconfigure(this.cfg.quebra_linha === false ? [] : [EditorView.lineWrapping, recuoNaQuebra]),
      this.comp.recuo.reconfigure(this._recuo()),
      this.comp.completar.reconfigure(this._completar()),
      this.comp.linha.reconfigure(this.cfg.linha_atual === false ? [] : CM.highlightActiveLine()),
      this.comp.dobras.reconfigure(this._dobras()),
      this.comp.chaves.reconfigure(this.cfg.chaves_coloridas === false ? [] : chavesColoridas),
    ];
    for (const [c, d] of this.docs) {
      if (d.tipo !== 'texto' && d.tipo !== 'registro') continue;
      if (c === this.atual) this.view.dispatch({ effects: ef }); else d.estado = d.estado.update({ effects: ef }).state;
    }
    if (this.atual && this.docs.get(this.atual)) this.docs.get(this.atual).estado = this.view.state;
    const r = document.documentElement.style;
    r.setProperty('--fonte-tamanho', (this.cfg.tamanho_fonte || 14) + 'px');
    r.setProperty('--altura-linha', this.cfg.altura_linha || 1.6);
    r.setProperty('--largura-texto', (this.cfg.largura_texto || 0) + 'ch');
    const b = document.body.classList;
    b.toggle('largura-limitada', (this.cfg.largura_texto || 0) > 0);
    b.toggle('cursor-bloco', this.cfg.cursor === 'bloco');
    b.toggle('cursor-sublinhado', this.cfg.cursor === 'sublinhado');
    b.toggle('cursor-fixo', this.cfg.cursor_pisca === false);
    this.view.requestMeasure();
  }

  // Enquanto o Claude trabalha, os arquivos ficam só para ler (ele edita o que está no disco; texto digitado
  // nesse meio-tempo entraria em conflito com a edição dele).
  travar(sim) {
    this.travado = !!sim;
    for (const [c, d] of this.docs) {
      if (!d.estado || d.tipo !== 'texto') continue;
      const ef = this.comp.leitura.reconfigure(EditorState.readOnly.of(this.travado || !!this.app.projeto?.somenteLeitura));
      if (c === this.atual) { this.view.dispatch({ effects: ef }); d.estado = this.view.state; } else d.estado = d.estado.update({ effects: ef }).state;
    }
    document.body.classList.toggle('claude-editando', this.travado);
  }

  // O arquivo mudou no disco por obra do Claude: troca só o trecho diferente (cursor e rolagem ficam onde estão),
  // destaca as linhas novas e deixa no histórico (Ctrl+Z desfaz). Devolve a primeira linha mudada.
  aplicarExterno(c, novo, { rolar = false, base: baseDada = null } = {}) {
    const d = this.docs.get(c);
    if (!d || !d.estado || d.tipo !== 'texto') return null;
    const atual = c === this.atual;
    const est = atual ? this.view.state : d.estado;
    const velho = est.doc.toString();
    const base = est.field(campoClaude, false)?.base ?? baseDada ?? velho;     // a versão de antes da primeira mudança dele
    if (velho === novo && base === novo) { this.marcarSalvo(c, novo); return null; }
    const aplicar = (spec) => { if (atual) { this.view.dispatch(spec); d.estado = this.view.state; } else d.estado = d.estado.update(spec).state; };
    if (velho !== novo) aplicar({ changes: this._mudancaMinima(velho, novo), annotations: CM.Transaction.addToHistory.of(true), userEvent: 'input.claude' });
    const doc = d.estado.doc;
    const { deco, trechos } = marcasClaude(doc, base, novo);
    const primeira = trechos.length ? Math.min(trechos[0].ini, doc.lines) : null;
    const efeitos = [definirClaude.of(trechos.length ? { base, deco, trechos } : VAZIO_CLAUDE)];
    if (rolar && atual && primeira != null) efeitos.push(EditorView.scrollIntoView(doc.line(primeira).from, { y: 'center' }));
    aplicar({ effects: efeitos });
    d.salvo = doc;
    if (d.sujo) { d.sujo = false; this.app.aoMudarSujo(c, false); }
    return primeira;
  }

  _mudancaMinima(velho, novo) {
    const max = Math.min(velho.length, novo.length);
    let i = 0;
    while (i < max && velho.charCodeAt(i) === novo.charCodeAt(i)) i++;
    let j = 0;
    while (j < max - i && velho.charCodeAt(velho.length - 1 - j) === novo.charCodeAt(novo.length - 1 - j)) j++;
    return { from: i, to: velho.length - j, insert: novo.slice(i, novo.length - j) };
  }

  // uma transação num arquivo (na tela ou não); fora da tela, o "não salvo" é conferido aqui (o listener do
  // CodeMirror só vê o arquivo da tela)
  _aplicarEm(c, spec) {
    const d = this.docs.get(c);
    if (c === this.atual) { this.view.dispatch(spec); d.estado = this.view.state; return; }
    d.estado = d.estado.update(spec).state;
    const sujo = !d.estado.doc.eq(d.salvo);
    if (sujo !== d.sujo) { d.sujo = sujo; this.app.aoMudarSujo(c, sujo); }
  }

  // quantos trechos do Claude ainda esperam "Aceitar" ou "Recusar" neste arquivo
  pendentesClaude(c) {
    const d = this.docs.get(c);
    const est = c === this.atual ? this.view.state : d?.estado;
    return est?.field(campoClaude, false)?.trechos.length || 0;
  }

  // Aceitar: o trecho fica como está e sai do diff (entra na base). Recusar: volta ao texto antigo e o arquivo é
  // salvo (no disco estava a versão do Claude).
  decidirClaude(id, aceitar, c = this.atual) {
    const d = this.docs.get(c);
    const atual = c === this.atual;
    const est = atual ? this.view.state : d?.estado;
    const campo = est?.field(campoClaude, false);
    const t = campo?.trechos.find((x) => x.id === id);
    if (!t) return;
    const texto = est.doc.toString();
    const aplicar = (spec) => this._aplicarEm(c, spec);
    let base = campo.base, novo = texto;
    if (aceitar) base = reverter(texto, campo.trechos.filter((x) => x.id !== id));
    else {
      novo = reverter(texto, [t]);
      aplicar({ changes: this._mudancaMinima(texto, novo), annotations: CM.Transaction.addToHistory.of(true), userEvent: 'input.claude' });
    }
    const { deco, trechos } = marcasClaude(d.estado.doc, base, novo);
    aplicar({ effects: definirClaude.of(trechos.length ? { base, deco, trechos } : VAZIO_CLAUDE) });
    if (!aceitar) this.app.salvar({ apenas: [c], recuar: false });
    if (atual) this.view.focus();
    this.app.revisao?.aoDecidirAgente(aceitar);
  }

  temClaudePendente() {
    for (const [c, d] of this.docs) {
      const est = c === this.atual ? this.view.state : d?.estado;
      if (est?.field(campoClaude, false)?.trechos?.length) return true;
    }
    return false;
  }

  // todos os trechos de um arquivo de uma vez
  decidirTudoClaude(c, aceitar) {
    const d = this.docs.get(c);
    const atual = c === this.atual;
    const est = atual ? this.view.state : d?.estado;
    const campo = est?.field(campoClaude, false);
    if (!campo?.trechos.length) return false;
    const aplicar = (spec) => this._aplicarEm(c, spec);
    if (!aceitar) {
      const texto = est.doc.toString();
      aplicar({ changes: this._mudancaMinima(texto, campo.base), annotations: CM.Transaction.addToHistory.of(true), userEvent: 'input.claude' });
    }
    aplicar({ effects: definirClaude.of(VAZIO_CLAUDE) });
    return true;
  }

  // confere a ortografia de novo (mudou o idioma, o dicionário ou a configuração)
  reverificarOrtografia() {
    if (this.atual && this.docs.get(this.atual)?.estado) this.view.dispatch({ effects: reverificar.of(null) });
  }

  _atualizou(u) {
    const d = this.docs.get(this.atual);
    if (!d) return;
    d.estado = u.state;
    if (u.docChanged) {
      const sujo = u.state.doc.length !== d.salvo.length || !u.state.doc.eq(d.salvo);
      if (sujo !== d.sujo) { d.sujo = sujo; this.app.aoMudarSujo(this.atual, sujo); }
      this.app.aoEditar(this.atual);
    }
    if (u.selectionSet || u.docChanged) this.app.aoMoverCursor();
  }

  // ------------------------------------------------------------ documentos
  tem(c) { return this.docs.has(c); }
  doc(c) { return this.docs.get(c); }

  criar(c, dados) {
    let d;
    if (dados.tipo === 'texto' || dados.tipo === 'registro') {
      const estado = this._criarEstado(dados.texto, dados.tipo === 'registro' || !!this.app.projeto?.somenteLeitura);
      d = { c, tipo: dados.tipo, estado, salvo: estado.doc, sujo: false, codificacao: dados.codificacao || 'utf-8', crlf: !!dados.crlf, rolagem: 0 };
      const probs = this.problemas.get(c);
      if (probs) d.estado = d.estado.update(CM.setDiagnostics(d.estado, this._diags(d.estado, probs))).state;
    } else {
      d = { c, tipo: dados.tipo, versao: dados.mtime || Date.now() };
    }
    this.docs.set(c, d);
    return d;
  }

  mostrar(c) {
    const d = this.docs.get(c);
    if (!d) return;
    if (this.atual && this.atual !== c) {
      const ant = this.docs.get(this.atual);
      if (ant && ant.estado) { ant.estado = this.view.state; ant.rolagem = this._rolagemAtual(); }
    }
    this.atual = c;
    const img = $('#imagem-vista');
    if (d.tipo === 'imagem') {
      $('#editor').classList.add('oculto-vista');
      img.classList.remove('oculto');
      img.innerHTML = `<img alt="" src="arquivo?c=${encodeURIComponent(c)}&v=${d.versao}">`;
      return;
    }
    if (d.tipo === 'pdfimagem') {
      $('#editor').classList.add('oculto-vista');
      img.classList.remove('oculto');
      img.innerHTML = '<div class="pdf-figura"></div>';
      this._mostrarPdfFigura(c, d, $('.pdf-figura', img));
      return;
    }
    img.classList.add('oculto');
    img.innerHTML = '';
    $('#editor').classList.remove('oculto-vista');
    if (this.view.state !== d.estado) this.view.setState(d.estado);
    const rol = d.rolagem || 0, ancora = d.ancora;
    cancelAnimationFrame(this._rafRolagem);
    this._rafRolagem = requestAnimationFrame(() => {
      // pela linha que estava no alto (o setState recomeça as alturas das linhas quebradas por estimativa, e o mesmo
      // pixel caía umas linhas acima a cada troca de aba); pelo pixel só se o texto mudou desde então
      if (ancora && ancora.doc === this.view.state.doc) this.view.dispatch({ effects: ancora.efeito });
      else this.view.scrollDOM.scrollTop = rol;
    });
  }

  // figura em PDF: as páginas do tamanho da área (até 3×)
  async _mostrarPdfFigura(c, d, caixa) {
    const area = $('#imagem-vista');
    try {
      await desenharPdf(`arquivo?c=${encodeURIComponent(c)}&v=${d.versao || d.mtime || 0}`, caixa,
        { largura: area.clientWidth - 64, altura: area.clientHeight - 64, continuar: () => this.atual === c });
    } catch (e) {
      caixa.innerHTML = '<div class="vazio-vista">Não consegui mostrar este PDF.</div>';
    }
  }

  esvaziar() {
    this.atual = null;
    this.view.setState(this._criarEstado('', true));
    $('#imagem-vista').classList.add('oculto');
  }

  focar() { if (this.atual && this.docs.get(this.atual)?.estado) this.view.focus(); }

  fechar(c) {
    this.docs.delete(c);
    if (this.atual === c) this.atual = null;
  }

  renomear(de, para) {
    const d = this.docs.get(de);
    if (!d) return;
    this.docs.delete(de);
    d.c = para;
    this.docs.set(para, d);
    if (this.atual === de) this.atual = para;
  }

  texto(c) {
    const d = this.docs.get(c);
    if (!d || !d.estado) return null;
    return (c === this.atual ? this.view.state : d.estado).doc.toString();
  }

  sujos() { return [...this.docs.values()].filter((d) => d.sujo); }

  marcarSalvo(c, textoSalvo) {
    const d = this.docs.get(c);
    if (!d) return;
    const atual = c === this.atual ? this.view.state : d.estado;
    if (atual.doc.toString() === textoSalvo) { d.salvo = atual.doc; d.sujo = false; }
    else { d.salvo = CM.Text.of(textoSalvo.split('\n')); d.sujo = true; }
  }

  recarregar(c, texto) {
    const d = this.docs.get(c);
    if (!d || !d.estado) return;
    const estado = c === this.atual ? this.view.state : d.estado;
    const sel = Math.min(estado.selection.main.head, texto.length);
    const tr = { changes: { from: 0, to: estado.doc.length, insert: texto }, selection: { anchor: sel }, annotations: CM.Transaction.addToHistory.of(true) };
    if (c === this.atual) this.view.dispatch(tr); else d.estado = estado.update(tr).state;
    d.estado = c === this.atual ? this.view.state : d.estado;
    d.salvo = d.estado.doc;
    d.sujo = false;
  }

  // Recuo do arquivo inteiro (ao salvar). Fica no histórico: Ctrl+Z desfaz. O cursor acompanha o texto.
  recuarDoc(c) {
    const d = this.docs.get(c);
    if (!d || d.tipo !== 'texto' || !d.estado) return false;
    const atual = c === this.atual;
    const estado = atual ? this.view.state : d.estado;
    const mud = mudancasRecuo(estado, ' '.repeat(this.cfg.recuo || 4));
    if (!mud.length) return false;
    const tr = { changes: mud, userEvent: 'input.indent' };
    if (atual) { this.view.dispatch(tr); d.estado = this.view.state; }
    else d.estado = estado.update(tr).state;
    return true;
  }

  // Refaz o recuo da seleção (ou do arquivo todo, se nada estiver selecionado).
  reindentar(v = this.view) {
    const sel = v.state.selection.main;
    if (!sel.empty) { CM.indentSelection(v); return true; }
    const l = v.state.doc.lineAt(sel.head);
    const recuoAntes = /^\s*/.exec(l.text)[0].length, col = sel.head - l.from;
    v.dispatch({ selection: { anchor: 0, head: v.state.doc.length } });
    CM.indentSelection(v);
    const nova = v.state.doc.line(l.number);
    const recuoDepois = /^\s*/.exec(nova.text)[0].length;
    v.dispatch({ selection: { anchor: Math.min(nova.to, nova.from + recuoDepois + Math.max(0, col - recuoAntes)) }, scrollIntoView: true });
    return true;
  }

  // Insere um comando da barra de comandos. Texto selecionado entra no primeiro lugar do modelo
  // (ou, se tiver várias linhas, na primeira linha que é só um ${}).
  envolver(antes, depois = '') {
    if (!this.atual || this.travado) return;
    const v = this.view;
    const sel = v.state.selection.main;
    const texto = v.state.sliceDoc(sel.from, sel.to);
    v.dispatch({
      changes: { from: sel.from, to: sel.to, insert: antes + texto + depois },
      selection: sel.empty
        ? { anchor: sel.from + antes.length }
        : { anchor: sel.from + antes.length, head: sel.from + antes.length + texto.length },
      userEvent: 'input',
    });
    v.focus();
  }

  inserirModelo(modelo) {
    const d = this.docs.get(this.atual);
    if (!d || d.tipo !== 'texto') return false;
    const v = this.view;
    const sel = v.state.selection.main;
    const texto = v.state.sliceDoc(sel.from, sel.to);
    let tpl = modelo;
    if (texto) {
      const linhas = tpl.split('\n');
      const i = texto.includes('\n') ? linhas.findIndex((l) => /^\t*\$\{\}\s*$/.test(l)) : -1;
      if (i >= 0) {
        const tabs = /^\t*/.exec(linhas[i])[0];
        const base = /^\s*/.exec(texto)[0].length;
        linhas.splice(i, 1, ...texto.split('\n').map((l) => tabs + l.replace(new RegExp('^\\s{0,' + base + '}'), '').replace(/[{}]/g, (c) => '\\' + c).replace(/\$\{/g, '$\\{')));
        tpl = linhas.join('\n');
      } else if (!texto.includes('\n')) {
        const m = /\$\{(?!0\})(?:\d+:)?((?:\\[{}]|[^{}])*)\}/.exec(tpl);
        if (m) tpl = tpl.slice(0, m.index) + '${' + texto.replace(/[{}]/g, (c) => '\\' + c) + '}' + tpl.slice(m.index + m[0].length);
      }
    }
    try {
      CM.snippet(tpl)(v, null, sel.from, sel.to);
    } catch (e) {
      v.dispatch(v.state.replaceSelection(modelo.replace(/\$\{(\d+:)?((?:\\[{}]|[^{}])*)\}/g, '$2').replace(/\\([{}])/g, '$1')));
    }
    v.focus();
    return true;
  }

  // ------------------------------------------------------------ navegação
  irPara(linha, coluna = 0, { piscar = true, foco = true } = {}) {
    cancelAnimationFrame(this._rafRolagem);
    const v = this.view;
    const n = Math.max(1, Math.min(linha, v.state.doc.lines));
    const l = v.state.doc.line(n);
    const pos = l.from + Math.max(0, Math.min(coluna, l.length));
    v.dispatch({
      selection: { anchor: pos },
      effects: [EditorView.scrollIntoView(pos, { y: 'center' }), ...(piscar ? [piscarEfeito.of(l.from)] : [])],
    });
    if (piscar) setTimeout(() => { if (v.state.field(campoPiscar, false)) v.dispatch({ effects: piscarEfeito.of(null) }); }, 1500);
    if (foco) v.focus();
  }

  selecionar(linha, de, ate) {
    cancelAnimationFrame(this._rafRolagem);
    const v = this.view;
    const l = v.state.doc.line(Math.max(1, Math.min(linha, v.state.doc.lines)));
    v.dispatch({ selection: { anchor: l.from + de, head: l.from + ate }, effects: EditorView.scrollIntoView(l.from + de, { y: 'center' }) });
    v.focus();
  }

  cursor() {
    if (!this.atual) return null;
    const d = this.docs.get(this.atual);
    if (!d || !d.estado) return null;
    const pos = this.view.state.selection.main.head;
    const l = this.view.state.doc.lineAt(pos);
    return { c: this.atual, linha: l.number, coluna: pos - l.from };
  }

  posicoes() {
    const r = {};
    for (const [c, d] of this.docs) {
      if (d.tipo !== 'texto') continue;
      const est = c === this.atual ? this.view.state : d.estado;
      r[c] = { cursor: est.selection.main.head, rolagem: c === this.atual ? this._rolagemAtual() : d.rolagem };
    }
    return r;
  }

  // Rolagem do arquivo à vista. No modo abas, com o PDF na frente, o editor fica escondido (display: none) e
  // scrollTop dá 0: vale a última guardada. Antes, esse 0 era guardado e o .tex voltava ao topo ao sair do PDF.
  _rolagemAtual() {
    const s = this.view.scrollDOM, d = this.docs.get(this.atual);
    if (!d) return 0;
    if (s.clientHeight) {
      d.rolagem = s.scrollTop;
      d.ancora = { efeito: this.view.scrollSnapshot(), doc: this.view.state.doc };
    }
    return d.rolagem || 0;
  }

  restaurarPosicao(c, p) {
    const d = this.docs.get(c);
    if (!d || !d.estado || !p) return;
    const pos = Math.min(p.cursor || 0, d.estado.doc.length);
    d.estado = d.estado.update({ selection: { anchor: pos } }).state;
    d.rolagem = p.rolagem || 0;
  }

  // ------------------------------------------------------------ problemas da compilação
  _diags(estado, probs) {
    const out = [];
    for (const p of probs) {
      if (!p.linha) continue;
      const n = Math.min(Math.max(1, p.linha), estado.doc.lines);
      const l = estado.doc.line(n);
      let de = l.from + (l.text.length - l.text.trimStart().length), ate = l.to;
      if (p.trecho && p.trecho.includes(' ⟨aqui⟩ ')) {
        const antes = p.trecho.split(' ⟨aqui⟩ ')[0];
        const cauda = antes.slice(-24);
        const i = cauda ? l.text.indexOf(cauda) : -1;
        if (i >= 0) {
          const fim = i + cauda.length;
          const cs = /\\[A-Za-z@]+\*?$|\S+$/.exec(l.text.slice(0, fim));
          de = l.from + (cs ? cs.index : Math.max(0, fim - 1));
          ate = l.from + fim;
        }
      }
      if (ate <= de) ate = Math.min(l.to, de + 1);
      out.push({
        from: de, to: Math.max(ate, de), severity: p.tipo === 'erro' ? 'error' : p.tipo === 'aviso' ? 'warning' : 'info',
        message: p.mensagem + (p.dica ? '\n' + p.dica : ''), source: p.origem || 'LaTeX',
      });
    }
    return out;
  }

  definirProblemas(lista) {
    this.problemas = new Map();
    for (const p of lista) {
      if (!p.arquivo || p.externo) continue;
      if (!this.problemas.has(p.arquivo)) this.problemas.set(p.arquivo, []);
      this.problemas.get(p.arquivo).push(p);
    }
    for (const [c, d] of this.docs) {
      if (d.tipo !== 'texto') continue;
      const est = c === this.atual ? this.view.state : d.estado;
      const spec = CM.setDiagnostics(est, this._diags(est, this.problemas.get(c) || []));
      if (c === this.atual) { this.view.dispatch(spec); d.estado = this.view.state; } else d.estado = est.update(spec).state;
    }
  }
}
