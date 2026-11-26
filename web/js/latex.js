// LaTeX no editor: realce de sintaxe, dobras e autocompletar (comandos, ambientes, rótulos, citações, arquivos).
const { StreamLanguage, HighlightStyle, syntaxHighlighting, tags: t, foldService, snippet, indentService } = window.CM;

// ---------------------------------------------------------------- realce
const AMB_MAT = /^(equation|align|gather|multline|eqnarray|displaymath|math|flalign|alignat|dmath|dgroup)\*?$/;
const SECOES = /^\\(part|chapter|section|subsection|subsubsection|paragraph|subparagraph|frametitle|title|caption)\*?$/;
const ROTULOS = /^\\(label|ref|eqref|pageref|autoref|nameref|cref|Cref|vref|cite\w*|\w*cite|nocite|bibitem)\*?$/;
const ARQUIVOS = /^\\(usepackage|RequirePackage|documentclass|input|include|includegraphics|includeonly|bibliography|addbibresource|bibliographystyle|graphicspath|subfile|import)\*?$/;
const NEGRITO = /^\\(textbf|mathbf|bm|boldsymbol)$/;
const ITALICO = /^\\(emph|textit|textsl)$/;

function novoEstado() { return { mat: null, pend: null, pilha: [], amb: null }; }

const linguagemLatex = StreamLanguage.define({
  name: 'latex',
  startState: novoEstado,
  copyState: (s) => ({ mat: s.mat, pend: s.pend, pilha: s.pilha.map((p) => ({ ...p })), amb: s.amb }),
  blankLine(s) { s.pend = null; s.pilha = []; if (s.mat === '$') s.mat = null; },
  token(stream, s) {
    const estiloArg = () => (s.pilha.length ? s.pilha[s.pilha.length - 1].estilo : null);
    if (stream.match(/^%.*/)) return 'comment';

    // comandos
    if (stream.peek() === '\\') {
      if (stream.match(/^\\\\\*?/)) return 'operator';
      if (stream.match(/^\\[%$&#_{}~^ ,;:!|]/)) return 'escape';
      if (stream.match('\\[')) { s.mat = '\\]'; return 'meta'; }
      if (stream.match('\\(')) { s.mat = '\\)'; return 'meta'; }
      if (s.mat && stream.match(s.mat)) { s.mat = null; return 'meta'; }
      const m = stream.match(/^\\[A-Za-z@]+\*?/);
      if (m) {
        const cmd = m[0];
        if (cmd === '\\begin' || cmd === '\\end') { s.pend = cmd === '\\begin' ? 'amb-ini' : 'amb-fim'; return 'keyword'; }
        if (SECOES.test(cmd)) s.pend = 'heading';
        else if (ROTULOS.test(cmd)) s.pend = 'labelName';
        else if (ARQUIVOS.test(cmd)) s.pend = 'attributeValue';
        else if (NEGRITO.test(cmd)) s.pend = s.mat ? null : 'strong';
        else if (ITALICO.test(cmd)) s.pend = 'emphasis';
        else s.pend = null;
        return s.mat ? 'macroName' : (cmd === '\\item' ? 'keyword strong' : 'keyword');
      }
      stream.next();
      return 'escape';
    }

    // fórmulas com $
    if (stream.match('$$')) { s.mat = s.mat === '$$' ? null : (s.mat || '$$'); return 'meta'; }
    if (stream.match('$')) { s.mat = s.mat === '$' ? null : (s.mat || '$'); return 'meta'; }

    const c = stream.peek();
    if (c === '{') {
      stream.next();
      if (s.pend === 'amb-ini' || s.pend === 'amb-fim') {
        const nome = stream.match(/^[A-Za-z@*]+/);
        if (nome) {
          const ehMat = AMB_MAT.test(nome[0]);
          if (s.pend === 'amb-ini' && ehMat && !s.mat) { s.mat = 'env'; s.amb = nome[0]; }
          else if (s.pend === 'amb-fim' && s.mat === 'env' && nome[0] === s.amb) { s.mat = null; s.amb = null; }
          s.pilha.push({ estilo: 'className', prof: 1, nome: true });
          s.pend = null;
          stream.backUp(nome[0].length);
          return 'brace';
        }
      }
      if (s.pend) { s.pilha.push({ estilo: s.pend, prof: 1 }); s.pend = null; }
      else if (s.pilha.length) s.pilha[s.pilha.length - 1].prof++;
      return 'brace';
    }
    if (c === '}') {
      stream.next();
      if (s.pilha.length) { const topo = s.pilha[s.pilha.length - 1]; if (--topo.prof <= 0) s.pilha.pop(); }
      return 'brace';
    }
    if (c === '[' || c === ']') { stream.next(); return 'squareBracket'; }
    if (c === '&' || c === '~') { stream.next(); return 'operator'; }

    if (s.mat) {
      if (stream.match(/^[\^_]/)) return 'operator';
      if (stream.match(/^\d+(\.\d+)?/)) return 'number';
      if (stream.match(/^[^\\${}[\]&%^_\d]+/)) return 'string';
      stream.next();
      return 'string';
    }
    s.pend = (s.pend && /\s/.test(c)) ? s.pend : (c === '[' ? s.pend : null);
    if (stream.match(/^[^\\${}[\]&~%]+/)) return estiloArg();
    stream.next();
    return estiloArg();
  },
  // ao digitar \end, \] ou } no começo da linha, ela é recuada de novo (volta um nível)
  languageData: { commentTokens: { line: '%' }, closeBrackets: { brackets: ['(', '[', '{', '$'] }, indentOnInput: /^\s*(?:\\end|\\\]|\})$/ },
});

export const estiloRealce = HighlightStyle.define([
  { tag: t.comment, color: 'var(--sx-comentario)', fontStyle: 'italic' },
  { tag: t.keyword, color: 'var(--sx-comando)' },
  { tag: t.macroName, color: 'var(--sx-matematica)', fontWeight: '700' },
  { tag: t.className, color: 'var(--sx-ambiente)' },
  { tag: t.labelName, color: 'var(--sx-chave)' },
  { tag: t.attributeValue, color: 'var(--sx-chave)' },
  { tag: t.heading, color: 'var(--sx-secao)', fontWeight: '700' },
  { tag: t.strong, fontWeight: '700' },
  { tag: t.emphasis, fontStyle: 'italic' },
  { tag: t.string, color: 'var(--sx-matematica)' },
  { tag: t.meta, color: 'var(--sx-especial)', fontWeight: '700' },
  { tag: t.number, color: 'var(--sx-numero)' },
  { tag: t.operator, color: 'var(--sx-especial)' },
  { tag: t.escape, color: 'var(--sx-especial)' },
  { tag: t.brace, color: 'var(--sx-colchete)' },
  { tag: t.squareBracket, color: 'var(--sx-colchete)' },
  { tag: t.invalid, color: 'var(--erro)' },
]);

export const latex = [linguagemLatex, syntaxHighlighting(estiloRealce)];

// ---------------------------------------------------------------- recuo automático
// Profundidade de uma linha = ambientes abertos (\begin…\end, exceto document) + \[ … \] + chaves { } abertas
// nas linhas anteriores. Linhas que começam com \end, \] ou } voltam um nível. A conta é guardada por documento.
const RX_SALDO = /\\\\|\\(begin|end)\{([^}]*)\}|\\\[|\\\]|\\[{}]|[{}]/g;
function saldo(t) {
  t = t.replace(/(^|[^\\])%.*$/, '$1');
  let s = 0;
  for (const m of t.matchAll(RX_SALDO)) {
    if (m[1]) { if (m[2] !== 'document') s += m[1] === 'begin' ? 1 : -1; }
    else if (m[0] === '\\[') s++;
    else if (m[0] === '\\]') s--;
    else if (m[0] === '{') s++;
    else if (m[0] === '}') s--;
  }
  return s;
}
const profundidades = new WeakMap();
function profundidadeAntes(doc, numero) {
  let cache = profundidades.get(doc);
  if (!cache) { cache = [0, 0]; profundidades.set(doc, cache); }    // cache[n] = profundidade no início da linha n
  for (let n = cache.length; n <= numero; n++) cache[n] = Math.max(0, cache[n - 1] + saldo(doc.line(n - 1).text));
  return cache[numero];
}
export const recuoLatex = indentService.of((ctx, pos) => {
  const doc = ctx.state.doc;
  const linha = doc.lineAt(pos);
  if (linha.number > 30000) return null;
  let prof = profundidadeAntes(doc, linha.number);
  // Enter no meio/fim de uma linha: o que vem antes do cursor nessa linha também conta (ex.: \begin{itemize}⏎)
  if (pos > linha.from) prof = Math.max(0, prof + saldo(doc.sliceString(linha.from, pos)));
  const depois = ctx.textAfterPos(pos).trimStart();
  if (/^(\\end\b|\\\]|\})/.test(depois)) prof--;
  return Math.max(0, prof) * ctx.unit;
});

// ---------------------------------------------------------------- dobras: \begin…\end e seções
const NIVEL = { part: 0, chapter: 1, section: 2, subsection: 3, subsubsection: 4, paragraph: 5 };
export const dobrasLatex = foldService.of((estado, inicio, fim) => {
  const linha = estado.doc.lineAt(inicio);
  const txt = linha.text;
  const mb = /^\s*\\begin\{([^}]+)\}/.exec(txt);
  if (mb) {
    const nome = mb[1];
    let prof = 0;
    for (let n = linha.number, lim = Math.min(estado.doc.lines, linha.number + 4000); n <= lim; n++) {
      const l = estado.doc.line(n).text.replace(/(^|[^\\])%.*/, '$1');
      const re = /\\(begin|end)\{([^}]+)\}/g;
      let m;
      while ((m = re.exec(l))) {
        if (m[2] !== nome) continue;
        prof += m[1] === 'begin' ? 1 : -1;
        if (prof === 0) {
          if (n === linha.number) return null;
          return { from: linha.to, to: estado.doc.line(n).from + estado.doc.line(n).text.indexOf('\\end') };
        }
      }
    }
    return null;
  }
  const ms = /^\s*\\(part|chapter|section|subsection|subsubsection|paragraph)\*?[\[{]/.exec(txt);
  if (ms) {
    const nivel = NIVEL[ms[1]];
    let ultimo = linha.number;
    for (let n = linha.number + 1, lim = Math.min(estado.doc.lines, linha.number + 6000); n <= lim; n++) {
      const l = estado.doc.line(n).text;
      const m2 = /^\s*\\(part|chapter|section|subsection|subsubsection|paragraph)\*?[\[{]/.exec(l);
      if ((m2 && NIVEL[m2[1]] <= nivel) || /^\s*\\end\{document\}/.test(l)) break;
      if (l.trim()) ultimo = n;
    }
    if (ultimo > linha.number) return { from: linha.to, to: estado.doc.line(ultimo).to };
  }
  return null;
});

// ---------------------------------------------------------------- dados do autocompletar
// Formato: nome + argumentos ({} obrigatório, [] opcional que vira campo) | descrição curta.
const COMANDOS_TXT = `
frac{}{}|fração;dfrac{}{}|fração grande;tfrac{}{}|fração pequena;sqrt{}|raiz;sqrt[]{}|raiz n-ésima;binom{}{}|binomial
sum_{}^{}|somatório;prod_{}^{}|produtório;int_{}^{}|integral;iint|integral dupla;iiint|integral tripla;oint|integral fechada
lim_{}|limite;sup|supremo;inf|ínfimo;max|máximo;min|mínimo;log|logaritmo;ln|log natural;exp|exponencial
sin;cos;tan;cot;sec;csc;arcsin;arccos;arctan;sinh;cosh;tanh;det|determinante;dim;ker;deg;arg;gcd
alpha;beta;gamma;delta;epsilon;varepsilon;zeta;eta;theta;vartheta;iota;kappa;lambda;mu;nu;xi;pi;varpi;rho;varrho
sigma;varsigma;tau;upsilon;phi;varphi;chi;psi;omega;Gamma;Delta;Theta;Lambda;Xi;Pi;Sigma;Upsilon;Phi;Psi;Omega
partial|∂;nabla|∇;infty|∞;hbar|ℏ;ell|ℓ;Re;Im;forall|∀;exists|∃;nexists|∄;emptyset|∅;varnothing|∅
in|∈;notin|∉;ni|∋;subset|⊂;subseteq|⊆;supset|⊃;supseteq|⊇;cup|∪;cap|∩;setminus|∖;times|×;cdot|·;cdots|⋯;ldots|…
vdots|⋮;ddots|⋱;pm|±;mp|∓;leq|≤;geq|≥;neq|≠;approx|≈;equiv|≡;sim|∼;simeq|≃;cong|≅;propto|∝;ll|≪;gg|≫
to|→;rightarrow|→;leftarrow|←;Rightarrow|⇒;Leftarrow|⇐;Leftrightarrow|⇔;leftrightarrow|↔;mapsto|↦;implies|⟹;iff|⟺
longrightarrow|⟶;hookrightarrow|↪;uparrow|↑;downarrow|↓;langle|⟨;rangle|⟩;dagger|†;ddagger|‡;otimes|⊗;oplus|⊕
wedge|∧;vee|∨;star|⋆;circ|∘;bullet|•;perp|⊥;parallel|∥;mid|∣;angle|∠;prime|′;Box|□;square|□;triangle|△
hat{}|acento circunflexo;bar{}|barra;vec{}|vetor;dot{}|derivada;ddot{}|derivada segunda;tilde{}|til;check{}
widehat{}|chapéu largo;widetilde{}|til largo;overline{}|traço em cima;underline{}|sublinhado;overbrace{}^{}|chave em cima
underbrace{}_{}|chave embaixo;overset{}{}|símbolo em cima;underset{}{}|símbolo embaixo;stackrel{}{}
xrightarrow{}|seta com texto;xleftarrow{}|seta com texto;boxed{}|caixa;cancel{}|riscado;phantom{};vphantom{};hphantom{}
mathrm{}|texto reto;mathbf{}|negrito;mathit{}|itálico;mathsf{};mathtt{};mathcal{}|caligráfico;mathbb{}|duplo (ℝ, ℂ…)
mathfrak{}|fraktur;mathscr{}|script;boldsymbol{}|negrito (símbolos);bm{}|negrito (bm);operatorname{}|operador;text{}|texto
displaystyle;textstyle;scriptstyle;limits;nolimits;nonumber;notag;tag{};intertext{};shortintertext{}
left(|parênteses ajustáveis;right);left[;right];left\\{;right\\};left.;right.
bigl;bigr;Bigl;Bigr;biggl;biggr;big;Big;bigg;Bigg;quad;qquad;,;;;!
dv{}{}|derivada (physics);pdv{}{}|derivada parcial (physics);qty()|parênteses (physics);abs{}|módulo;norm{}|norma
bra{}|⟨ψ|;ket{}|ket;braket{}{}|⟨φ|ψ⟩;expval{}|valor esperado;mel{}{}{}|elemento de matriz;comm{}{}|comutador
acomm{}{}|anticomutador;order{}|ordem;Tr|traço;tr|traço;vb{}|vetor negrito;vu{}|vetor unitário;grad;div;curl;laplacian
textbf{}|negrito;textit{}|itálico;emph{}|ênfase;texttt{}|monoespaçado;textsc{}|versalete;textsf{}|sem serifa
textrm{}|romano;textnormal{};textsuperscript{};textsubscript{};footnote{}|nota de rodapé;footnotemark;footnotetext{}
cite{}|citação;citep{};citet{};parencite{};textcite{};autocite{};footcite{};nocite{};ref{}|referência;eqref{}|referência de equação
label{}|rótulo;pageref{}|página;autoref{};cref{};Cref{};nameref{};url{}|link;href{}{}|link com texto
part{}|parte;chapter{}|capítulo;chapter*{};section{}|seção;section*{};subsection{}|subseção;subsection*{}
subsubsection{};subsubsection*{};paragraph{};subparagraph{};appendix|apêndices;frontmatter;mainmatter;backmatter
item|item de lista;caption{}|legenda;centering|centralizar;includegraphics[width=\\linewidth]{}|imagem
input{}|incluir arquivo;include{}|incluir capítulo;includeonly{};usepackage{}|pacote;usepackage[]{}|pacote com opções
documentclass[]{}|classe;newcommand{}{}|novo comando;newcommand{}[]{}|novo comando com argumentos;renewcommand{}{}
providecommand{}{};newenvironment{}{}{};renewenvironment{}{}{};newtheorem{}{}|novo teorema;DeclareMathOperator{}{}|novo operador
maketitle|título;tableofcontents|sumário;listoffigures;listoftables;title{};author{};date{};today|data de hoje;thanks{}
newpage|nova página;clearpage;cleardoublepage;pagebreak;linebreak;newline;noindent;indent;par
vspace{}|espaço vertical;hspace{}|espaço horizontal;vspace*{};hspace*{};hfill;vfill;smallskip;medskip;bigskip
tiny;scriptsize;footnotesize;small;normalsize;large;Large;LARGE;huge;Huge
textcolor{}{}|texto colorido;color{};colorbox{}{};definecolor{}{}{};hline|linha horizontal;cline{};toprule;midrule;bottomrule
multicolumn{}{}{}|várias colunas;multirow{}{}{}|várias linhas;addbibresource{}|arquivo .bib (biblatex);printbibliography|bibliografia
bibliography{}|bibliografia (BibTeX);bibliographystyle{};bibitem{};graphicspath{};hypersetup{};geometry{}
LaTeX;TeX;ldots;dots;textbackslash;S|§;P|¶;copyright;dag;ddag;textdegree;checkmark
SI{}{}|número com unidade (siunitx);si{}|unidade (siunitx);num{}|número (siunitx);ce{}|química (mhchem)
frametitle{}|título do slide;pause;only<>{};onslide<>{};alert{};titlepage;begin{}|abre ambiente;end{}|fecha ambiente
`;

const AMBIENTES = {
  equation: '\t${}\n', 'equation*': '\t${}\n', align: '\t${} &= ${}\n', 'align*': '\t${} &= ${}\n',
  gather: '\t${}\n', 'gather*': '\t${}\n', multline: '\t${}\n', 'multline*': '\t${}\n', split: '\t${} &= ${}\n',
  aligned: '\t${} &= ${}\n', cases: '\t${} & \\text{se } ${} \\\\\n\t${} & \\text{caso contrário}\n',
  matrix: '\t${} & ${} \\\\\n\t${} & ${}\n', pmatrix: '\t${} & ${} \\\\\n\t${} & ${}\n', bmatrix: '\t${} & ${} \\\\\n\t${} & ${}\n',
  vmatrix: '\t${} & ${} \\\\\n\t${} & ${}\n', Vmatrix: '\t${} & ${} \\\\\n\t${} & ${}\n',
  itemize: '\t\\item ${}\n', enumerate: '\t\\item ${}\n', description: '\t\\item[${}] ${}\n',
  figure: '[htbp]\n\t\\centering\n\t\\includegraphics[width=0.8\\linewidth]{${arquivo}}\n\t\\caption{${legenda}}\n\t\\label{fig:${rotulo}}\n',
  table: '[htbp]\n\t\\centering\n\t\\caption{${legenda}}\n\t\\label{tab:${rotulo}}\n\t\\begin{tabular}{${cc}}\n\t\t${} & ${} \\\\\n\t\\end{tabular}\n',
  tabular: '{${cc}}\n\t${} & ${} \\\\\n', center: '\t${}\n', flushleft: '\t${}\n', flushright: '\t${}\n',
  minipage: '{${0.45\\linewidth}}\n\t${}\n', abstract: '\t${}\n', quote: '\t${}\n', quotation: '\t${}\n',
  theorem: '\t${}\n', lemma: '\t${}\n', proposition: '\t${}\n', corollary: '\t${}\n', definition: '\t${}\n',
  proof: '\t${}\n', remark: '\t${}\n', example: '\t${}\n', verbatim: '${}\n', array: '{${cc}}\n\t${}\n',
  subequations: '\t${}\n', frame: '{${título}}\n\t${}\n', block: '{${título}}\n\t${}\n', columns: '\n\t\\column{0.5\\textwidth}\n\t${}\n',
  tikzpicture: '\n\t${}\n', titlepage: '\t${}\n', document: '\n${}\n', thebibliography: '{${99}}\n\t\\bibitem{${chave}} ${}\n',
  appendices: '\t${}\n', landscape: '\t${}\n', wrapfigure: '{${r}}{${0.4\\linewidth}}\n\t${}\n', 'figure*': '[htbp]\n\t\\centering\n\t${}\n',
};

function argsParaSnippet(args) {
  let n = 0;
  return args.replace(/\{\}|\[\]|\(\)|<>/g, (a) => { n++; return a[0] + '${' + n + '}' + a[1]; }) + (n ? '${0}' : '');
}

export const COMANDOS = COMANDOS_TXT.trim().split(/[\n;]/).filter(Boolean).map((linha) => {
  const [assin, desc = ''] = linha.split('|');
  const m = /^([A-Za-z@]+\*?|[,;!]|left\\?.|right\\?.)(.*)$/.exec(assin);
  const nome = m ? m[1] : assin;
  const args = m ? m[2] : '';
  return { nome: '\\' + nome, args, desc, modelo: '\\' + nome + (args.includes('{') || args.includes('[') || args.includes('(') || args.includes('<') ? argsParaSnippet(args) : args) };
});

const CMD_REF = /^(ref|eqref|pageref|autoref|nameref|cref|Cref|vref|labelcref|cpageref)\*?$/;
const CMD_CITE = /^(cite|citep|citet|citealp|citealt|citeauthor|citeyear|parencite|textcite|autocite|footcite|fullcite|smartcite|supercite|nocite|Cite|Parencite|Textcite|Autocite)\*?$/;
const CMD_ARQ = /^(input|include|subfile|import)$/;
const CMD_IMG = /^(includegraphics)\*?$/;
const CMD_PKG = /^(usepackage|RequirePackage)$/;
const CLASSES = ['article', 'report', 'book', 'beamer', 'memoir', 'amsart', 'amsbook', 'scrartcl', 'scrreprt', 'scrbook', 'revtex4-2', 'standalone', 'letter', 'abntex2', 'elsarticle', 'IEEEtran', 'llncs', 'jhep'];

let dados = { rotulos: [], citacoes: [], comandos: [], ambientes: [], arquivos: [], imagens: [] };
let pacotes = [];
export function definirDados(d) { dados = { ...dados, ...d }; }
export function definirPacotes(p) { pacotes = p || []; }

function info(html) {
  return () => { const d = document.createElement('div'); d.innerHTML = html; return d; };
}
const escH = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

function aplicarFechando(texto) {
  // insere `texto` e engole o "}" que o fecha-chaves automático já colocou
  return (view, _c, from, to) => {
    const depois = view.state.sliceDoc(to, to + 1);
    view.dispatch({ changes: { from, to: depois === '}' ? to + 1 : to, insert: texto + '}' },
      selection: { anchor: from + texto.length + 1 } });
  };
}

function aplicarAmbiente(nome) {
  // \begin{nome}[args] + corpo + \end{nome}; o CodeMirror recua as linhas pela linha atual
  return (view, completion, from, to) => {
    const depois = view.state.sliceDoc(to, to + 1);
    let corpo = AMBIENTES[nome] ?? '\t${}\n';
    let args = '';
    if (corpo[0] === '[' || corpo[0] === '{') { const i = corpo.indexOf('\n'); args = corpo.slice(0, i); corpo = corpo.slice(i + 1); }
    else if (corpo[0] === '\n') corpo = corpo.slice(1);
    corpo = corpo.replace(/\n$/, '') || '\t${}';
    snippet(nome + '}' + args + '\n' + corpo + '\n\\end{' + nome + '}')(view, completion, from, depois === '}' ? to + 1 : to);
  };
}

export function fonteLatex(ctx) {
  const linha = ctx.state.doc.lineAt(ctx.pos);
  const antes = linha.text.slice(0, ctx.pos - linha.from);

  // dentro do argumento de um comando: \ref{…}, \cite{a,…}, \begin{…}
  const ma = /\\([A-Za-z]+\*?)(?:\[[^\]]*\])*(?:\{[^{}]*\})?(?:\[[^\]]*\])*\{([^{}]*)$/.exec(antes);
  if (ma) {
    const cmd = ma[1];
    const parte = ma[2].split(',').pop().replace(/^\s+/, '');
    const from = ctx.pos - parte.length;
    let opcoes = null;
    if (cmd === 'begin' || cmd === 'end') {
      const nomes = new Set([...Object.keys(AMBIENTES), ...dados.ambientes]);
      opcoes = [...nomes].map((n) => ({
        label: n, type: 'class', detail: dados.ambientes.includes(n) ? 'do projeto' : '',
        apply: cmd === 'begin' ? aplicarAmbiente(n) : aplicarFechando(n), boost: AMBIENTES[n] ? 1 : 0,
      }));
    } else if (CMD_REF.test(cmd)) {
      opcoes = dados.rotulos.map((r) => ({
        label: r.nome, type: 'variable', detail: r.contexto.slice(0, 40),
        info: info(`<div class="ci-titulo">${escH(r.nome)}</div><div>${escH(r.contexto)}</div><div class="ci-onde">${escH(r.c)}:${r.linha}${r.secao ? ' · ' + escH(r.secao) : ''}</div>`),
        boost: /^eq/.test(r.nome) && cmd === 'eqref' ? 2 : 0,
      }));
    } else if (CMD_CITE.test(cmd)) {
      opcoes = dados.citacoes.map((b) => ({
        label: b.chave, type: 'text', detail: [b.autor.split(/ and |,/)[0], b.ano].filter(Boolean).join(', '),
        info: info(`<div class="ci-titulo">${escH(b.titulo || b.chave)}</div><div>${escH(b.autor)}${b.ano ? ' (' + escH(b.ano) + ')' : ''}</div><div class="ci-onde">@${escH(b.tipo)} · ${escH(b.c)}:${b.linha}</div>`),
      }));
    } else if (CMD_ARQ.test(cmd)) {
      opcoes = dados.arquivos.map((a) => { const s = cmd === 'include' || cmd === 'input' ? a.replace(/\.tex$/, '') : a; return { label: s, type: 'namespace' }; });
    } else if (CMD_IMG.test(cmd)) {
      opcoes = dados.imagens.map((a) => ({ label: a.replace(/^(imagens|figuras|images|figures|img)\//, ''), detail: a, type: 'namespace' }));
    } else if (CMD_PKG.test(cmd)) {
      opcoes = pacotes.map((p) => ({ label: p, type: 'keyword' }));
    } else if (cmd === 'documentclass') {
      opcoes = CLASSES.map((p) => ({ label: p, type: 'keyword' }));
    } else if (cmd === 'addbibresource' || cmd === 'bibliography') {
      opcoes = dados.citacoes.map((b) => b.c).filter((v, i, a) => a.indexOf(v) === i).map((c) => ({ label: cmd === 'bibliography' ? c.replace(/\.bib$/, '') : c, type: 'namespace' }));
    }
    if (opcoes) return { from, options: opcoes, validFor: /^[^{},\s]*$/ };
  }

  // nome de comando
  const mc = /\\[A-Za-z@]*\*?$/.exec(antes);
  if (mc) {
    const from = ctx.pos - mc[0].length;
    const vistos = new Set();
    const opcoes = [];
    for (const c of dados.comandos) {
      if (vistos.has(c.nome)) continue;
      vistos.add(c.nome);
      let n = 0;
      const tpl = c.nome.replace(/\\/g, '\\') + (c.args ? Array.from({ length: c.args }, () => '{${' + (++n) + '}}').join('') + '${0}' : '');
      opcoes.push({ label: c.nome, type: 'constant', detail: `do projeto · ${c.c}`, apply: c.args ? snippet(tpl) : c.nome, boost: 3 });
    }
    for (const c of COMANDOS) {
      if (vistos.has(c.nome + c.args)) continue;
      vistos.add(c.nome + c.args);
      const temCampos = c.modelo.includes('${');
      opcoes.push({
        label: c.nome + (c.args && /[{[(<]/.test(c.args) ? c.args.replace(/\{\}/g, '{…}').replace(/\[\]/g, '[…]').replace(/\(\)/g, '(…)').replace(/<>/g, '<…>') : c.args),
        detail: c.desc, type: 'function',
        apply: c.nome === '\\begin' ? snippet('\\begin{${1}}\n\t${2}\n\\end{${1}}${0}') : temCampos ? snippet(c.modelo) : c.modelo,
      });
    }
    return { from, options: opcoes, validFor: /^\\[A-Za-z@]*\*?$/ };
  }
  return null;
}
