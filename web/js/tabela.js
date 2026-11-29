// Colar planilha / CSV como tabela LaTeX (3.11): converte dados separados por Tab (Excel/Calc/Sheets),
// vírgula ou ponto-e-vírgula em um ambiente table + tabular alinhado (com booktabs ou \hline).
import { $, el, esc, modal, avisar } from './ui.js';

function detectarSeparador(linhas) {
  const amostra = linhas.slice(0, 10);
  const contar = (sep) => amostra.reduce((s, l) => s + (l.split(sep).length - 1), 0);
  if (contar('\t') >= amostra.length) return '\t';
  const pv = contar(';'), vg = contar(',');
  if (pv > 0 && pv >= vg) return ';';
  if (vg > 0) return ',';
  return '\t';
}

function dividirLinha(linha, sep) {
  if (sep === '\t') return linha.split('\t').map((c) => c.trim());
  const celulas = [];
  let atual = '', emAspas = false;
  for (let i = 0; i < linha.length; i++) {
    const ch = linha[i];
    if (ch === '"') {
      if (emAspas && linha[i + 1] === '"') { atual += '"'; i++; }
      else emAspas = !emAspas;
    } else if (ch === sep && !emAspas) {
      celulas.push(atual.trim());
      atual = '';
    } else {
      atual += ch;
    }
  }
  celulas.push(atual.trim());
  return celulas;
}

// Escapa caracteres especiais do LaTeX fora de trechos matemáticos ($…$)
function escaparCelula(s) {
  const partes = s.split(/(\$[^$]*\$)/g);
  return partes.map((p, idx) => {
    if (idx % 2 === 1) return p;   // matemática intacta
    return p
      .replace(/\\/g, '\\textbackslash{}')
      .replace(/([%&#_])/g, '\\$1')
      .replace(/~/g, '\\textasciitilde{}')
      .replace(/\^/g, '\\textasciicircum{}');
  }).join('');
}

function pareceNumero(s) {
  return /^[+-]?\s*\d+([.,]\d+)?(\s*([eE][+-]?\d+|±|\+\/-|\\pm)\s*\d*([.,]\d+)?)?\s*%?$/.test(s.trim());
}

export function converterParaTabela(texto, { booktabs = true, cabecalho = true } = {}) {
  const linhas = (texto || '').replace(/\r\n?/g, '\n').split('\n').map((l) => l.trimEnd()).filter((l) => l.trim() !== '');
  if (!linhas.length) return '';
  const sep = detectarSeparador(linhas);
  const matriz = linhas.map((l) => dividirLinha(l, sep));
  const cols = Math.max(...matriz.map((r) => r.length));
  if (cols === 0) return '';
  const grade = matriz.map((r) => {
    const row = r.slice();
    while (row.length < cols) row.push('');
    return row;
  });
  const dados = cabecalho && grade.length > 1 ? grade.slice(1) : grade;
  const alinh = [];
  for (let j = 0; j < cols; j++) {
    const naoVazios = dados.map((r) => r[j]).filter(Boolean);
    const num = naoVazios.length && naoVazios.every(pareceNumero);
    alinh.push(num ? 'r' : 'l');
  }
  const escGrade = grade.map((r) => r.map(escaparCelula));
  const larg = Array.from({ length: cols }, (_, j) => Math.max(3, ...escGrade.map((r) => r[j].length)));
  const fmtLinha = (r) => '        ' + r.map((c, j) => c.padEnd(larg[j])).join(' & ') + ' \\\\';

  const topo = booktabs ? '        \\toprule' : '        \\hline';
  const meio = booktabs ? '        \\midrule' : '        \\hline';
  const base = booktabs ? '        \\bottomrule' : '        \\hline';
  const corpo = [topo];
  if (cabecalho && escGrade.length > 1) {
    corpo.push(fmtLinha(escGrade[0]));
    corpo.push(meio);
    for (let i = 1; i < escGrade.length; i++) corpo.push(fmtLinha(escGrade[i]));
  } else {
    for (const r of escGrade) corpo.push(fmtLinha(r));
  }
  corpo.push(base);

  return [
    '\\begin{table}[htbp]',
    '    \\centering',
    '    \\caption{Título da tabela}',
    '    \\label{tab:dados}',
    `    \\begin{tabular}{${alinh.join('')}}`,
    ...corpo,
    '    \\end{tabular}',
    '\\end{table}',
  ].join('\n');
}

export async function abrirTabela(app) {
  if (!app.editor.atual) { avisar('Abra um arquivo .tex para inserir a tabela.', 'aviso'); return; }
  let inicial = '';
  try {
    const clip = await navigator.clipboard.readText();
    if (clip && /[\t,;]/.test(clip) && clip.trim().includes('\n')) inicial = clip.trim();
  } catch { /* sem acesso automático à área de transferência */ }

  const corpo = el(`<div class="tab-modal">
    <p class="tab-dica">Cole os dados copiados do LibreOffice Calc, Excel, Google Planilhas ou um CSV (separados por Tab, vírgula ou ponto-e-vírgula).</p>
    <textarea class="tab-entrada" rows="7" spellcheck="false" placeholder="Tempo (s)\tPosição (m)\tErro (m)&#10;0,0\t0,00\t0,02&#10;1,0\t4,91\t0,05"></textarea>
    <div class="tab-opcoes">
      <label><input type="checkbox" id="tab-booktabs" checked> Usar <code>booktabs</code> (<code>\\toprule</code>, <code>\\midrule</code>, <code>\\bottomrule</code>)</label>
      <label><input type="checkbox" id="tab-cab" checked> Primeira linha é cabeçalho</label>
    </div>
    <pre class="tab-previa"></pre>
  </div>`);
  const inp = $('.tab-entrada', corpo);
  const pre = $('.tab-previa', corpo);
  const ckBook = $('#tab-booktabs', corpo);
  const ckCab = $('#tab-cab', corpo);
  inp.value = inicial;

  const atualizar = () => {
    const tex = converterParaTabela(inp.value, { booktabs: ckBook.checked, cabecalho: ckCab.checked });
    pre.textContent = tex || 'A prévia do código LaTeX aparece aqui.';
  };
  inp.oninput = ckBook.onchange = ckCab.onchange = atualizar;
  atualizar();

  const ok = await modal({
    titulo: 'Colar como tabela LaTeX', corpo, classe: 'modal-tabela',
    botoes: [{ texto: 'Cancelar', valor: false }, { texto: 'Inserir no código', valor: true, classe: 'primario' }],
    aoAbrir: () => { inp.focus(); inp.select(); },
  });
  if (!ok) return;
  const tex = converterParaTabela(inp.value, { booktabs: ckBook.checked, cabecalho: ckCab.checked });
  if (!tex) { avisar('Cole pelo menos uma linha de dados.', 'aviso'); return; }
  const v = app.editor.view;
  const sel = v.state.selection.main;
  v.dispatch({ changes: { from: sel.from, to: sel.to, insert: tex }, selection: { anchor: sel.from + tex.length } });
  v.focus();
}
