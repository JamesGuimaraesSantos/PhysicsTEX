// Colar (Ctrl+V) ou arrastar uma imagem para o editor: ela vai para a pasta de imagens do projeto e o ambiente
// figure (ou só o \includegraphics) entra no cursor. PNG, JPG e PDF vão como estão; GIF, WebP, BMP e SVG viram PNG
// (o pdfLaTeX não os lê).
import { rpc } from './ponte.js';
import { $, $$, el, esc, modal, avisar, confirmar } from './ui.js';
import { carregarPdfjs, OPCOES_PDFJS } from './visor.js';

const ACEITOS = { 'image/png': 'png', 'image/jpeg': 'jpg', 'application/pdf': 'pdf' };

// imagens de uma colagem ou de um arrastar
export function imagensDe(dt) {
  const r = [];
  for (const f of dt?.files || []) if (/^image\//.test(f.type) || f.type === 'application/pdf') r.push(f);
  if (!r.length) {
    for (const it of dt?.items || []) {
      if (it.kind === 'file' && /^image\//.test(it.type)) { const f = it.getAsFile(); if (f) r.push(f); }
    }
  }
  return r;
}

async function paraPng(arquivo) {
  const img = await createImageBitmap(arquivo);
  const cv = document.createElement('canvas');
  cv.width = img.width; cv.height = img.height;
  cv.getContext('2d').drawImage(img, 0, 0);
  return new Promise((ok) => cv.toBlob(ok, 'image/png'));
}

const base64 = (blob) => new Promise((ok, erro) => {
  const fr = new FileReader();
  fr.onload = () => ok(String(fr.result).split(',')[1]);
  fr.onerror = erro;
  fr.readAsDataURL(blob);
});

// nome de arquivo que o LaTeX aceita: sem acentos nem espaços
const limparNome = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()
  .replace(/\s+/g, '-').replace(/[^A-Za-z0-9_-]/g, '').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

export async function inserirFigura(app, arquivo) {
  const c = app.editor.atual;
  if (!c || !/\.(tex|ltx)$/i.test(c) || app.editor.doc(c)?.tipo !== 'texto') { avisar('Abra um arquivo .tex para colar a imagem como figura.', 'aviso'); return; }
  if (app.projeto?.somenteLeitura) { avisar('O projeto do tutorial é só para olhar.', 'aviso'); return; }
  let blob = arquivo, ext = ACEITOS[arquivo.type];
  try { if (!ext) { blob = await paraPng(arquivo); ext = 'png'; } } catch (e) { avisar('Não consegui ler essa imagem.', 'erro'); return; }
  let destino;
  try { destino = await rpc('figura_destino', { c }); } catch (e) { avisar(e.message, 'erro'); return; }
  const original = arquivo.name && !/^image\.\w+$/i.test(arquivo.name) ? limparNome(arquivo.name.replace(/\.[^.]+$/, '')) : '';
  const url = ext === 'pdf' ? null : URL.createObjectURL(blob);
  let largura = 80, forma = 'figura', rotuloEditado = false;
  const corpo = el(`<div class="fig-inserir">
    <div class="fig-previa">${url ? `<img src="${url}" alt="">` : '<div class="fig-pdf">PDF</div>'}</div>
    <div class="fig-campos">
      <div class="campo"><label>Nome do arquivo</label><div class="fig-nome"><span>${esc(destino.pasta)}/</span><input class="entrada" id="fig-nome" spellcheck="false"><span>.${ext}</span></div></div>
      <div class="campo fig-so-figura"><label>Legenda</label><input class="entrada" id="fig-legenda" placeholder="O que a figura mostra (pode deixar em branco)"></div>
      <div class="campo fig-so-figura"><label>Rótulo (para o \\ref)</label><input class="entrada" id="fig-rotulo" spellcheck="false"></div>
      <div class="campo"><label>Largura</label><div class="segmentos" id="fig-largura">${[50, 70, 80, 100].map((w) => `<button data-w="${w}">${w}%</button>`).join('')}</div></div>
      <div class="campo"><label>Inserir</label><div class="segmentos" id="fig-forma"><button data-f="figura">Figura com legenda</button><button data-f="imagem">Só a imagem</button></div></div>
      ${destino.graphicx ? '' : '<label class="nv-check"><input type="checkbox" id="fig-graphicx" checked><div>Acrescentar <code>\\usepackage{graphicx}</code> ao preâmbulo <span>(sem ele a figura não compila)</span></div></label>'}
    </div></div>`);
  const nome = $('#fig-nome', corpo), rotulo = $('#fig-rotulo', corpo);
  nome.value = original || destino.sugestao;
  rotulo.value = 'fig:' + nome.value;
  nome.addEventListener('input', () => { if (!rotuloEditado) rotulo.value = 'fig:' + (limparNome(nome.value) || destino.sugestao); });
  rotulo.addEventListener('input', () => { rotuloEditado = true; });
  const desenhar = () => {
    $$('#fig-largura button', corpo).forEach((b) => b.classList.toggle('ativo', +b.dataset.w === largura));
    $$('#fig-forma button', corpo).forEach((b) => b.classList.toggle('ativo', b.dataset.f === forma));
    $$('.fig-so-figura', corpo).forEach((x) => x.classList.toggle('oculto', forma !== 'figura'));
  };
  $$('#fig-largura button', corpo).forEach((b) => { b.onclick = () => { largura = +b.dataset.w; desenhar(); }; });
  $$('#fig-forma button', corpo).forEach((b) => { b.onclick = () => { forma = b.dataset.f; desenhar(); }; });
  desenhar();
  const ok = await modal({ titulo: 'Inserir imagem', corpo, classe: 'fig-modal', fecharFora: false,
    aoAbrir: () => setTimeout(() => { nome.focus(); nome.select(); }, 40),
    botoes: [{ texto: 'Cancelar', valor: false }, { texto: 'Inserir', classe: 'primario', valor: true }] });
  if (url) URL.revokeObjectURL(url);
  if (!ok) return;
  const final = limparNome(nome.value) || destino.sugestao;
  const caminho = `${destino.pasta}/${final}.${ext}`;
  const dados = await base64(blob);
  let r;
  try { r = await rpc('figura_salvar', { c: caminho, dados }); } catch (e) {
    if (!/Já existe/.test(e.message)) { avisar(e.message, 'erro'); return; }
    if (!(await confirmar('Substituir a imagem?', `Já existe <b>${esc(caminho)}</b>. Substituir pela imagem nova?`, { sim: 'Substituir', perigo: true }))) return;
    try { r = await rpc('figura_salvar', { c: caminho, dados, sobrescrever: true }); } catch (e2) { avisar(e2.message, 'erro'); return; }
  }
  // o texto, com o recuo da linha do cursor
  const v = app.editor.view, st = v.state, sel = st.selection.main;
  const linha = st.doc.lineAt(sel.from), recuo = /^[ \t]*/.exec(linha.text)[0], u = ' '.repeat(app.cfg.recuo || 4);
  const larg = largura === 100 ? '\\linewidth' : `${largura / 100}\\linewidth`;
  const legenda = $('#fig-legenda', corpo).value.trim(), rot = rotulo.value.trim();
  let texto = forma === 'figura'
    ? [`\\begin{figure}[htbp]`, `${u}\\centering`, `${u}\\includegraphics[width=${larg}]{${r.incluir}}`, `${u}\\caption{${legenda}}`,
      ...(rot ? [`${u}\\label{${rot}}`] : []), '\\end{figure}'].map((l, i) => (i ? recuo : '') + l).join('\n')
    : `\\includegraphics[width=${larg}]{${r.incluir}}`;
  if (forma === 'figura') {
    const antes = st.sliceDoc(linha.from, sel.from).trim(), depois = st.sliceDoc(sel.to, linha.to).trim();
    if (antes) texto = '\n' + recuo + texto;
    if (depois) texto += '\n' + recuo;
  }
  v.dispatch({ changes: { from: sel.from, to: sel.to, insert: texto }, selection: { anchor: sel.from + texto.length }, userEvent: 'input.paste', scrollIntoView: true });
  v.focus();
  if (!destino.graphicx && $('#fig-graphicx', corpo)?.checked) await app.inserirNoPreambulo('\\usepackage{graphicx}', destino.raiz);
  avisar(`Imagem salva em ${r.c}. Ctrl+S compila.`, 'ok', { tempo: 4000 });
}

// ---------------------------------------------------------------- ver as figuras dentro do app
// Páginas de um PDF desenhadas pelo pdf.js, cada uma cabendo em largura × altura (até 3×), nítidas na tela.
export async function desenharPdf(url, caixa, { largura, altura, max = 30, continuar = () => true } = {}) {
  const lib = await carregarPdfjs();
  const r = await fetch(url);
  const doc = await lib.getDocument({ ...OPCOES_PDFJS, data: new Uint8Array(await r.arrayBuffer()) }).promise;
  try {
    for (let n = 1; n <= Math.min(doc.numPages, max); n++) {
      if (!continuar()) break;
      const pag = await doc.getPage(n);
      const vp1 = pag.getViewport({ scale: 1 });
      const escala = Math.min(3, Math.max(0.1, largura / vp1.width), Math.max(0.1, altura / vp1.height));
      const dpr = window.devicePixelRatio || 1;
      const vp = pag.getViewport({ scale: escala * dpr });
      const cv = document.createElement('canvas');
      cv.width = Math.ceil(vp.width); cv.height = Math.ceil(vp.height);
      cv.style.width = Math.round(vp.width / dpr) + 'px'; cv.style.height = Math.round(vp.height / dpr) + 'px';
      await pag.render({ canvasContext: cv.getContext('2d'), viewport: vp, canvas: cv }).promise;
      if (!continuar()) break;
      caixa.append(cv);
    }
    return doc.numPages;
  } finally {
    setTimeout(() => doc.loadingTask.destroy(), 0);
  }
}

// Mouse sobre um \includegraphics{…}: a figura aparece num balão; clicar nela abre numa aba.
const RE_INCLUDE = /\\includegraphics\*?\s*(?:\[[^\]]*\]\s*)?\{([^}]*)\}/g;
export function dicaFiguras(app) {
  const CM = window.CM;
  return CM.hoverTooltip(async (view, pos) => {
    const linha = view.state.doc.lineAt(pos);
    RE_INCLUDE.lastIndex = 0;
    for (let m; (m = RE_INCLUDE.exec(linha.text));) {
      const de = linha.from + m.index, ate = de + m[0].length;
      if (pos < de || pos > ate) continue;
      const nome = m[1].trim();
      const arq = await rpc('figura_de', { c: app.editor.atual, nome }).catch(() => null);
      return { pos: de, end: ate, above: true, create: () => ({ dom: cartaoFigura(app, arq, nome) }) };
    }
    return null;
  }, { hoverTime: 300 });
}

function cartaoFigura(app, arq, nome) {
  if (!arq) return el(`<div class="fig-dica"><div class="fig-dica-nome">${esc(nome)}</div><div class="fig-dica-falta">Não achei essa imagem no projeto.</div></div>`);
  const url = `arquivo?c=${encodeURIComponent(arq)}&v=${Math.floor(Date.now() / 5000)}`;
  const d = el(`<div class="fig-dica" title="Clique para abrir numa aba"><div class="fig-dica-img"></div>
    <div class="fig-dica-nome">${esc(arq)}<span>clique para abrir</span></div></div>`);
  const caixa = $('.fig-dica-img', d);
  if (/\.pdf$/i.test(arq)) desenharPdf(url, caixa, { largura: 340, altura: 240, max: 1 }).catch(() => { caixa.textContent = 'Não consegui mostrar este PDF.'; });
  else caixa.append(el(`<img alt="" src="${url}">`));
  d.onmousedown = (e) => { e.preventDefault(); e.stopPropagation(); app.abrirArquivo(arq); };
  return d;
}
