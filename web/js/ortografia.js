// Corretor ortográfico, parte 1: acha no .tex as palavras que são texto de verdade.
// Fica de fora: comandos, matemática ($ $, \( \), \[ \], equation, align…), comentários, rótulos e citações,
// nomes de arquivos e pacotes, opções entre [ ], código (verbatim, lstlisting, \verb), desenhos (tikz, pgfplots),
// a bibliografia e o preâmbulo (menos \title). Sem dependências: roda no navegador e no Node (testes).

// ambientes cujo conteúdo inteiro não é texto
const AMB_PULAR = new Set(('equation align alignat xalignat xxalignat flalign gather multline eqnarray IEEEeqnarray ' +
  'displaymath math dmath dgroup darray dseries empheq tikzpicture tikzcd pgfpicture circuitikz axis semilogxaxis ' +
  'semilogyaxis loglogaxis polaraxis groupplot forest feynman feynhand fmffile fmfgraph pspicture asy CD ' +
  'verbatim Verbatim BVerbatim LVerbatim lstlisting minted comment filecontents alltt thebibliography ' +
  'otherlanguage sageblock sagesilent pycode luacode codigo').split(' '));
// ambientes cujo argumento entre { } é um título (texto); nos outros, os { } logo depois do \begin são
// especificação (tabular{lcr}, minipage{0.5\textwidth}…)
const AMB_TITULO = new Set(['frame', 'block', 'alertblock', 'exampleblock']);

// comandos cujos argumentos não são texto: quantos { } pular (Infinity = todos os que vierem em seguida)
const PULAR = {};
const pular = (n, nomes) => { for (const c of nomes.split(' ')) PULAR[c] = n; };
pular(1, 'label ref eqref pageref autoref nameref cref Cref vref cpageref labelcref nocite bibitem ' +
  'usepackage RequirePackage documentclass input include includeonly includegraphics includesvg includepdf ' +
  'bibliography bibliographystyle addbibresource graphicspath subfile lstinputlisting usetikzlibrary ' +
  'usepgfplotslibrary tikzset pgfplotsset hypersetup geometry newgeometry lstset sisetup captionsetup setlist ' +
  'color textcolor colorbox pagecolor url nolinkurl href hyperlink hypertarget stepcounter refstepcounter ' +
  'newcounter value arabic roman Roman alph Alph fnsymbol pagestyle thispagestyle pagenumbering newtheorem ' +
  'theoremstyle hspace vspace raisebox scalebox rotatebox parbox linespread selectlanguage cline cmidrule si ' +
  'unit num ang ce pu texttt path tikz index gls Gls glspl Glspl acrshort acrlong acrfull ac Ac acp ' +
  'usetheme usecolortheme usefonttheme useinnertheme useoutertheme titlegraphic logo email affiliation ' +
  'mathrm mathbf mathcal mathbb mathsf mathtt mathit operatorname tcbset tcbuselibrary printfield usebibmacro ' +
  'printtext bibstring setmainlanguage setotherlanguage setdefaultlanguage');
pular(2, 'import subimport inputminted mintinline colorlet fcolorbox setlength addtolength settowidth settoheight ' +
  'setcounter addtocounter numberwithin counterwithin counterwithout DeclareMathOperator resizebox rule fontsize ' +
  'foreignlanguage multicolumn multirow SI qty numrange setbeamercolor setbeamerfont texorpdfstring addcontentsline');
pular(3, 'definecolor newacronym qtyrange SIrange');
pular(Infinity, 'newcommand renewcommand providecommand newenvironment renewenvironment newglossaryentry ' +
  'setbeamertemplate DeclareRobustCommand NewDocumentCommand RenewDocumentCommand DeclarePairedDelimiter ' +
  'newcolumntype NewDocumentEnvironment RenewDocumentEnvironment DeclareDocumentCommand ProvideDocumentCommand ' +
  'newtcolorbox renewtcolorbox newtcbtheorem tcolorboxenvironment DeclareTColorBox NewTColorBox DeclareFieldFormat ' +
  'DeclareCiteCommand newbibmacro renewbibmacro DeclareBibliographyDriver DeclareNameFormat DeclareListFormat ' +
  'defbibheading AtBeginDocument AtEndDocument AtBeginEnvironment AtEndEnvironment pretocmd apptocmd patchcmd ' +
  'titleformat titlespacing setmainfont setsansfont setmonofont setmathfont newfontfamily DeclareSymbolFont ' +
  'SetSymbolFont DeclareMathAlphabet DeclareMathSymbol addtocontents makeatletter');
// comandos que, encostados numa palavra, são pedaços dela (acentos à moda antiga, letras especiais): a palavra
// inteira fica sem verificar
const ACENTO_LETRA = new Set(['c', 'u', 'v', 'H', 'd', 'b', 'r', 'k', 't']);
const LETRA_ESPECIAL = new Set(['ss', 'ae', 'AE', 'oe', 'OE', 'aa', 'AA', 'o', 'O', 'l', 'L', 'i', 'j']);

const RX_LETRA = /[\p{L}\p{M}]/u;
const ehLetra = (c) => {
  if (!c) return false;
  const k = c.charCodeAt(0);
  if (k < 128) return (k >= 65 && k <= 90) || (k >= 97 && k <= 122);
  return RX_LETRA.test(c);
};
const ehDigito = (c) => c >= '0' && c <= '9';
const ehAsciiLetra = (c) => /[A-Za-z@]/.test(c || '');

// fim de um grupo que começa em t[i] ('{', '[' ou '<'), respeitando aninhamento, \{ \} e comentários
function fimGrupo(t, i, fim) {
  const abre = t[i], fecha = abre === '{' ? '}' : abre === '[' ? ']' : '>';
  let prof = 0;
  for (let j = i; j < fim; j++) {
    const c = t[j];
    if (c === '\\') { j++; continue; }
    if (c === '%') { const n = t.indexOf('\n', j); if (n < 0 || n >= fim) return fim; j = n; continue; }
    if (abre === '[' && c === '{') { const k = fimGrupo(t, j, fim); j = k - 1; continue; }   // [label={[x]}]
    if (c === abre) prof++;
    else if (c === fecha && --prof === 0) return j + 1;
    else if (abre !== '{' && c === '\n' && t[j + 1] === '\n') return j;           // [ ou < sem fechar
  }
  return fim;
}

// pula espaços (e uma quebra de linha simples, nunca uma linha em branco)
function pularEspacos(t, i, fim) {
  let quebras = 0;
  while (i < fim) {
    const c = t[i];
    if (c === ' ' || c === '\t') { i++; continue; }
    if (c === '\n') { if (++quebras > 1) break; i++; continue; }
    break;
  }
  return i;
}

// pula os grupos de argumentos depois de um comando: até `n` grupos { }, com os [ ] e < > que vierem no meio
function pularArgs(t, i, fim, n) {
  let pulados = 0;
  for (;;) {
    const j = pularEspacos(t, i, fim);
    const c = t[j];
    if (c === '[' || c === '<') { i = fimGrupo(t, j, fim); continue; }
    if (c === '{' && pulados < n) { i = fimGrupo(t, j, fim); pulados++; continue; }
    if (c === '*' && pulados === 0) { i = j + 1; continue; }
    return i;
  }
}

// fim da matemática aberta com $ ou $$ em t[i]
function fimDolar(t, i, fim) {
  const duplo = t[i + 1] === '$';
  for (let j = i + (duplo ? 2 : 1); j < fim; j++) {
    const c = t[j];
    if (c === '\\') { j++; continue; }
    if (c === '$') return duplo && t[j + 1] === '$' ? j + 2 : j + 1;
    if (c === '\n' && /^[ \t]*\n/.test(t.slice(j + 1, j + 80))) return j;   // linha em branco: fórmula sem fechar
  }
  return fim;
}

/**
 * Palavras de texto do .tex: [{de, ate, p}] (posições no texto; p é a palavra).
 * Ficam de fora palavras de uma letra, siglas (QCD), palavras com maiúscula no meio (SyncTeX), coladas em números
 * (2cm, H2O) e as que têm acento escrito como comando (f\'isica).
 */
export function extrairPalavras(t) {
  const out = [];
  let fim = t.length, inicio = 0;
  const doc = /\\begin\s*\{document\}/.exec(t);
  if (doc && /\\documentclass/.test(t.slice(0, doc.index))) {
    // preâmbulo: só o título conta
    for (const m of t.slice(0, doc.index).matchAll(/\\(?:title|subtitle)\s*(?:\[[^\]]*\])?\s*\{/g)) {
      const a = m.index + m[0].length - 1;
      varrer(t, a + 1, fimGrupo(t, a, doc.index) - 1, out);
    }
    inicio = doc.index + doc[0].length;
    const e = t.indexOf('\\end{document}', inicio);
    if (e >= 0) fim = e;
  }
  varrer(t, inicio, fim, out);
  // linhas geradas por programa (posicionamento: \Pos{371.02}{203.10}{…}{texto}): os pedaços de palavra não contam
  const geradas = [];
  for (const m of t.matchAll(/^.*\{-?[\d.]+\}.*\{-?[\d.]+\}.*$/gm)) geradas.push([m.index, m.index + m[0].length]);
  if (!geradas.length) return out;
  let g = 0;
  return out.filter((w) => {
    while (g < geradas.length && geradas[g][1] < w.de) g++;
    return !(g < geradas.length && geradas[g][0] <= w.de);
  });
}

function varrer(t, de, fim, out) {
  let i = de;
  let sujoAte = -1;          // a palavra que começar aqui é continuação de um acento à moda antiga: não conta
  const descartarAnterior = (pos) => { const u = out[out.length - 1]; if (u && u.ate === pos) out.pop(); };
  while (i < fim) {
    const c = t[i];
    if (ehLetra(c)) {
      let j = i + 1;
      while (j < fim) {
        const d = t[j];
        if (ehLetra(d)) { j++; continue; }
        if ((d === '-' || d === "'" || d === '’') && ehLetra(t[j + 1])) { j++; continue; }
        break;
      }
      if (i !== sujoAte) adicionar(t, i, j, out);
      i = j;
      continue;
    }
    if (c === '%') { const n = t.indexOf('\n', i); i = n < 0 ? fim : n + 1; continue; }
    if (c === '$') { i = fimDolar(t, i, fim); continue; }
    if (c !== '\\') { i++; continue; }

    // ---- comandos
    const d = t[i + 1];
    if (d === '(' || d === '[') {
      const k = t.indexOf(d === '(' ? '\\)' : '\\]', i + 2);
      i = k < 0 || k > fim ? fim : k + 2;
      continue;
    }
    if (d === '\\') { i = pularArgs(t, i + 2, fim, 0); continue; }        // \\ e \\[2pt]
    if ("'`^~\"=.-".includes(d)) {                                           // f\'isica, fun\-ção
      descartarAnterior(i);
      let k = i + 2;
      if (d !== '-') {
        if (t[k] === '{') k = fimGrupo(t, k, fim);
        else if (t[k] === '\\' && ehAsciiLetra(t[k + 1])) { k += 2; while (ehAsciiLetra(t[k])) k++; }
        else k++;
      }
      sujoAte = k;
      i = k;
      continue;
    }
    if (!ehAsciiLetra(d)) { i += 2; continue; }                              // \% \$ \& \{ \, …
    let k = i + 1;
    while (k < fim && ehAsciiLetra(t[k])) k++;
    const nome = t.slice(i + 1, k);
    if (t[k] === '*') k++;
    if ((ACENTO_LETRA.has(nome) && (t[k] === '{' || (t[k] === ' ' && ehLetra(t[k + 1])))) ||
        (LETRA_ESPECIAL.has(nome) && (ehLetra(t[i - 1]) || ehLetra(t[k]) || t[k] === '{'))) {
      descartarAnterior(i);
      if (t[k] === '{') k = fimGrupo(t, k, fim);
      else if (t[k] === ' ' && ACENTO_LETRA.has(nome)) k += 2;
      sujoAte = k;
      i = k;
      continue;
    }
    if (nome === 'begin' || nome === 'end') {
      const j = pularEspacos(t, k, fim);
      if (t[j] !== '{') { i = k; continue; }
      const f = fimGrupo(t, j, fim);
      const amb = t.slice(j + 1, f - 1).trim().replace(/\*$/, '');
      if (nome === 'end') { i = f; continue; }
      if (AMB_PULAR.has(amb)) {
        const e = t.indexOf('\\end', f);
        // acha o \end{amb} certo (pode ter espaços: \end {amb})
        const rx = new RegExp('\\\\end\\s*\\{' + amb.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\*?\\}', 'g');
        rx.lastIndex = e < 0 ? fim : e;
        const m = rx.exec(t);
        i = m && m.index < fim ? m.index + m[0].length : fim;
        continue;
      }
      i = pularArgs(t, f, fim, AMB_TITULO.has(amb) ? 0 : Infinity);
      continue;
    }
    if (nome === 'verb' || nome === 'lstinline') {
      let j = k;
      if (t[j] === '[') j = fimGrupo(t, j, fim);
      if (t[j] === '{') { i = fimGrupo(t, j, fim); continue; }
      const sep = t[j];
      const e = sep ? t.indexOf(sep, j + 1) : -1;
      i = e < 0 || e > fim ? fim : e + 1;
      continue;
    }
    if (nome === 'def' || nome === 'gdef' || nome === 'edef' || nome === 'let') {
      let j = pularEspacos(t, k, fim);
      if (t[j] === '\\') { j++; while (ehAsciiLetra(t[j])) j++; }
      if (nome === 'let') { i = j + 1; continue; }
      while (j < fim && t[j] !== '{' && t[j] !== '\n') j++;
      i = t[j] === '{' ? fimGrupo(t, j, fim) : j;
      continue;
    }
    const n = PULAR[nome] ?? (/cite/i.test(nome) ? 1 : 0);
    if (n === Infinity) {                                                   // \newcommand\foo{…}: o nome vem sem chaves
      const j = pularEspacos(t, k, fim);
      if (t[j] === '\\') { k = j + 1; while (ehAsciiLetra(t[k])) k++; }
    }
    i = pularArgs(t, k, fim, n);
  }
}

// o "pedaço" em volta da palavra (até um espaço, ~, chave, parêntese, $ ou \): se tiver =, :, /, _, @, # ou
// número no meio, a palavra faz parte de um identificador (eq:gibbs, colback=red, figuras/grafico, x_1, 2-forma)
const LIMITE = /[\s~{}()[\]$\\,;"`]/;
const RX_IDENT = /[=:/_@#&\d]|\.[\p{L}]/u;

function adicionar(t, de, ate, out) {
  const p = t.slice(de, ate);
  if (t[de - 1] === '\\') return;
  let a = de, b = ate;
  while (a > 0 && de - a < 80 && !LIMITE.test(t[a - 1])) a--;
  while (b < t.length && b - ate < 80 && !LIMITE.test(t[b])) b++;
  if (RX_IDENT.test(t.slice(a, b).replace(/[.:!?'’]+$/, ''))) return;
  const letras = [...p.replace(/[-'’]/g, '')];
  if (letras.length < 2) return;
  if (p === p.toUpperCase()) return;                       // sigla: QCD, TQC, LHC
  if (/[\p{Lu}]/u.test(p.slice(1).replace(/-[\p{Lu}]/gu, ''))) return;   // SyncTeX, McDonald (mas Yang-Mills conta)
  if (/^.['’]/.test(p)) return;                                           // W's, d'' (símbolo + apóstrofo)
  out.push({ de, ate, p });
}
