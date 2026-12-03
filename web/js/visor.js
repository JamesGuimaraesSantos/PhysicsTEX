// Leitor de PDF (pdf.js): rolagem contínua, zoom, recarga sem piscar, clique → código (SyncTeX), texto
// selecionável (camada de texto do pdf.js) e links do PDF (\ref, \cite, sumário, URLs).
import { $, el, esc, avisar, menu } from './ui.js';
import { icone } from './icones.js';
import { rpc } from './ponte.js';

let pdfjs = null;
export async function carregarPdfjs() {
  if (!pdfjs) {
    pdfjs = await import('../vendor/pdfjs/pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
  }
  return pdfjs;
}

// O que o pdf.js 6 busca à parte para PDFs que não são do LaTeX (livros escaneados, artigos de editora): os
// decodificadores de imagem (CCITT/JBIG2 dos escaneados, JPEG 2000) e de cor ICC em vendor/pdfjs/wasm, as tabelas
// de fontes CJK (cmaps) e as fontes padrão não embutidas. Sem eles, a página de um livro escaneado saía toda preta.
const BASE_PDFJS = new URL('../vendor/pdfjs/', import.meta.url).href;
export const OPCOES_PDFJS = {
  isEvalSupported: false, cMapUrl: BASE_PDFJS + 'cmaps/', cMapPacked: true, standardFontDataUrl: BASE_PDFJS + 'standard_fonts/',
  wasmUrl: BASE_PDFJS + 'wasm/', iccUrl: BASE_PDFJS + 'iccs/',
};

// ponto do PDF (origem embaixo à esquerda) → ponto na página em escala 1 (origem no alto), pela matriz da página
// (o pdf.js 6 não tem mais convertToViewportRectangle)
const noVp = (vp, x, y) => { const [a, b, c, d, e, f] = vp.transform; return [a * x + c * y + e, b * x + d * y + f]; };
const destruir = (doc) => { try { (doc.loadingTask || doc).destroy(); } catch (e) { /* já destruído */ } };
// texto copiado do PDF: ligaduras viram letras (ﬁ → fi), hífens invisíveis somem e a palavra quebrada no fim da
// linha volta inteira (fun-⏎ção → função)
const LIGADURAS = { 'ﬀ': 'ff', 'ﬁ': 'fi', 'ﬂ': 'fl', 'ﬃ': 'ffi', 'ﬄ': 'ffl', 'ﬅ': 'st', 'ﬆ': 'st' };
const limparCopia = (t) => t.replace(/[ﬀ-ﬆ]/g, (c) => LIGADURAS[c] || c).replace(/\u00ad/g, '').replace(/\0/g, '')
  .replace(/(\p{Ll})-\n(\p{Ll})/gu, '$1$2');
const MARGEM = 18, ESPACO = 14, MAX_PIXELS = 16e6;
const ORCAMENTO = 24e6;     // pixels guardados em páginas fora da tela (≈ 96 MB); além disso, as mais longe são liberadas
const PERTO = 4;            // páginas guardadas de cada lado da atual (dentro do orçamento)
// um desenho descartado devolve a memória na hora (o WebKit só a devolveria quando o coletor de lixo passasse)
const soltar = (c) => { if (c) { c.width = 0; c.height = 0; c.remove(); } };

export class Visor {
  constructor(app) {
    this.app = app;
    this.lado = $('#lado-pdf');
    this.rolagem = $('#pdf-rolagem');
    this.cont = $('#pdf-paginas');
    this.doc = null;
    this.paginas = [];      // {div, w, h, canvas, escala, versao, tarefa}
    this.zoom = 'largura';
    this.escala = 1;
    this.raiz = null;
    this.versao = 0;
    this.carregando = null;
    this.posicoes = {};     // raiz -> {topo, zoom}
    this.historico = [];    // onde o leitor estava antes de seguir um link: {raiz, topo, pagina}
    this.rolagem.tabIndex = 0;
    this.rolagem.addEventListener('scroll', () => { this._rolagemAtual(); this._aoRolar(); }, { passive: true });
    // clicar no PDF dá o foco a ele: as setas passam a rolar o PDF (e não o código)
    this.rolagem.addEventListener('mousedown', () => {
      this._cancelarSincronia();
      this._alvoTeclado = null;
      this.rolagem.focus({ preventScroll: true });
    });
    this.rolagem.addEventListener('keydown', (e) => this._teclado(e));
    this.rolagem.addEventListener('wheel', (e) => this._roda(e), { passive: false });
    new ResizeObserver(() => { cancelAnimationFrame(this._rafRedim); this._rafRedim = requestAnimationFrame(() => this._aoRedimensionar()); }).observe(this.rolagem);
    this._cliques();
    this._texto();
    this._barra();
    this._busca();
    setInterval(() => this._conferirDesenhos(), 4000);
    document.addEventListener('visibilitychange', () => setTimeout(() => this._conferirDesenhos(), 200));
    addEventListener('focus', () => setTimeout(() => this._conferirDesenhos(), 200));
  }

  get cfg() { return this.app.cfg; }

  // ------------------------------------------------------------ carregar
  async carregar(raiz, versao, { forcar = false } = {}) {
    if (!raiz) { this.limpar(); return; }
    if (!forcar && raiz === this.raiz && versao === this.versao && this.doc) return;
    const outraRaiz = raiz !== this.raiz;
    if (outraRaiz && this.raiz) this.posicoes[this.raiz] = this.posicao();
    if (outraRaiz) { this.historico = []; this._botaoVoltar(); }
    const pedido = Symbol('carga');
    this.carregando = pedido;
    let doc;
    try {
      const lib = await carregarPdfjs();
      // '::revisao' é a cópia fixa de revisão; o resto, o PDF compilado de uma raiz
      const r = await fetch(raiz === '::revisao' ? `revisao?v=${encodeURIComponent(versao)}` : `pdf?r=${encodeURIComponent(raiz)}&v=${encodeURIComponent(versao)}`);
      if (r.status === 413) throw new Error(await r.text() || 'PDF grande demais para abrir no app.');
      if (!r.ok) throw new Error('sem PDF');
      const dados = new Uint8Array(await r.arrayBuffer());
      doc = await lib.getDocument({ ...OPCOES_PDFJS, data: dados, enableXfa: false }).promise;
    } catch (e) {
      if (this.carregando === pedido) {
        this.carregando = null;
        if (outraRaiz) this.limpar(raiz);
        if (e?.name === 'PasswordException') avisar('Este PDF é protegido por senha e não pode ser aberto.', 'erro', { tempo: 8000 });
        else if (e?.message && e.message !== 'sem PDF') avisar('Não consegui abrir este PDF: ' + (e.name === 'InvalidPDFException' ? 'o arquivo parece corrompido.' : e.message), 'erro', { tempo: 8000 });
      }
      return false;
    }
    if (this.carregando !== pedido) { destruir(doc); return false; }
    // Abertura instantânea em PDFs grandes (3.10): carrega só a página 1 agora e usa o tamanho dela como
    // estimativa para as demais; cada página é buscada sob demanda quando entra na tela (ou na busca).
    const p1 = await doc.getPage(1);
    const vp1 = p1.getViewport({ scale: 1 });
    if (this.carregando !== pedido) { destruir(doc); return false; }
    this.carregando = null;
    const velho = this.doc;
    const { topo: topoAntes, esq: esqAntes } = this._rolagemAtual();
    this.doc = doc;
    this.raiz = raiz;
    this.versao = versao;
    this._limparResultadosBusca();
    this._carregarSumario(doc);
    this.lado.classList.remove('sem-pdf');
    $('#pdf-vazio').classList.add('oculto');
    // reaproveita as divs das páginas: só troca o desenho quando o novo estiver pronto
    while (this.paginas.length > doc.numPages) this.paginas.pop().div.remove();
    for (let i = 0; i < doc.numPages; i++) {
      let p = this.paginas[i];
      if (!p) {
        p = { div: el(`<div class="pagina" data-i="${i}"></div>`) };
        this.cont.append(p.div);
        this.paginas.push(p);
      }
      Object.assign(p, {
        w: vp1.width, h: vp1.height, pag: i === 0 ? p1 : null, carregandoPag: null,
        versao: -1, textoBusca: null, textoBuscaDoc: null,
      });
    }
    let topo = topoAntes;
    if (outraRaiz) {
      const pos = this.posicoes[raiz];
      this.zoom = pos?.zoom ?? (this.cfg.pdf_zoom || this.zoom);
      topo = pos ? pos.topo : 0;
    } else if (this._pendente) topo = this._pendente.topo;
    if (!this.rolagem.clientWidth) {
      this._pendente = { topo };
      $('#pdf-pagina-total').textContent = this.paginas.length;
      if (velho) setTimeout(() => destruir(velho), 1500);
      this.app.revisao?.aoMudarPaginas();
      return true;
    }
    this._pendente = null;
    this._layout();
    this._fixar(topo);
    if (!outraRaiz) this.rolagem.scrollLeft = esqAntes;
    this._renderizarVisiveis();
    this._atualizarIndicador(false);
    if (velho) setTimeout(() => destruir(velho), 1500);
    this.app.revisao?.aoMudarPaginas();
    return true;
  }

  limpar(raiz = null) {
    this._cancelarSincronia();
    this._alvoTeclado = null;
    if (this.doc) destruir(this.doc);
    this.doc = null;
    this.paginas.forEach((p) => { p.tarefa?.cancel(); soltar(p.canvas); p.div.remove(); });
    this.paginas = [];
    this.raiz = raiz;
    this.versao = 0;
    this._ultimaRolagem = null;
    this.historico = [];
    this._botaoVoltar();
    this.fecharBusca();
    this._limparSumario();
    this.lado.classList.add('sem-pdf');
    $('#pdf-vazio').classList.remove('oculto');
    $('#pdf-pagina-total').textContent = '–';
    this.app.revisao?.aoMudarPaginas();
  }

  // ------------------------------------------------------------ geometria
  _escalaAlvo() {
    if (!this.paginas.length) return 1;
    const largura = this.rolagem.clientWidth - 2 * MARGEM - 2;      // folga: a largura da área pode ser fracionária (a barra horizontal aparecia por 1 px)
    const altura = this.rolagem.clientHeight - 2 * MARGEM;
    const maxW = Math.max(...this.paginas.map((p) => p.w));
    const ref = this.paginas[0];
    const duas = this.cfg.pdf_duas && this.paginas.length > 1;
    const util = duas ? (largura - ESPACO) / 2 : largura;
    if (this.zoom === 'largura') return Math.max(0.1, util / maxW - (duas ? 0.002 : 0));
    if (this.zoom === 'pagina') return Math.max(0.1, Math.min(util / ref.w, altura / ref.h));
    return this.zoom;
  }

  _layout() {
    this.escala = this._escalaAlvo();
    this.cont.style.setProperty('--esc', this.escala);        // as marcas da revisão (texto, notas) crescem com o zoom
    for (const p of this.paginas) {
      p.div.style.width = Math.floor(p.w * this.escala) + 'px';
      p.div.style.height = Math.floor(p.h * this.escala) + 'px';
    }
    $('#pdf-zoom-valor').textContent = Math.round(this.escala * 100) + '%';
  }

  // desenha o que ficou pendente enquanto o PDF estava escondido
  garantirLayout() {
    if (!this._pendente || !this.rolagem.clientWidth || !this.paginas.length) return;
    const topo = this._pendente.topo;
    this._pendente = null;
    this._layout();
    this._fixar(topo);
    this._renderizarVisiveis();
    this._atualizarIndicador(false);
  }

  _aoRedimensionar() {
    if (this._pendente) { this.garantirLayout(); return; }
    if (!this.rolagem.clientWidth) return;
    if (!this.paginas.length || typeof this.zoom === 'number') return;
    const antes = this.escala;
    const centro = (this.rolagem.scrollTop + this.rolagem.clientHeight / 2) / Math.max(1, this.rolagem.scrollHeight);
    this._layout();
    if (Math.abs(antes - this.escala) > 0.001) {
      this._fixar(centro * this.rolagem.scrollHeight - this.rolagem.clientHeight / 2);
      clearTimeout(this._tRedim);
      this._tRedim = setTimeout(() => this._renderizarVisiveis(), 120);
    }
  }

  _visiveis() {
    const topo = this.rolagem.scrollTop, fundo = topo + this.rolagem.clientHeight;
    const r = [];
    for (let i = 0; i < this.paginas.length; i++) {
      const d = this.paginas[i].div;
      const a = d.offsetTop, b = a + d.offsetHeight;
      if (b >= topo - 400 && a <= fundo + 400) r.push(i);
      else if (a > fundo + 400) break;
    }
    return r;
  }

  paginaAtual() {
    const meio = this.rolagem.scrollTop + this.rolagem.clientHeight * 0.35;
    for (let i = 0; i < this.paginas.length; i++) {
      const d = this.paginas[i].div;
      if (d.offsetTop + d.offsetHeight + ESPACO / 2 >= meio) return i;
    }
    return Math.max(0, this.paginas.length - 1);
  }

  // ------------------------------------------------------------ desenho
  _renderizarVisiveis() {
    if (!this.rolagem.clientHeight || this._pendente) return;
    const vis = this._visiveis();
    const set = new Set(vis);
    vis.forEach((i) => this._renderizar(i));
    // Memória em documentos longos (um livro escaneado tem uma imagem de ~70 MB por página):
    // 1) o desenho de uma página que já saiu de perto da tela é cancelado (rolando rápido, eles se acumulavam);
    // 2) os desenhos distantes são liberados: mais de PERTO páginas longe, ou além do orçamento de pixels, começando
    //    pelos mais distantes.
    const atual = this.paginaAtual();
    this.paginas.forEach((p, i) => {
      if (p.tarefa && !set.has(i) && Math.abs(i - atual) > 1) { p.tarefa.cancel(); p.tarefa = null; }
    });
    const fora = this.paginas.map((p, i) => [p, i]).filter(([p, i]) => p.canvas && !set.has(i)).sort((a, b) => Math.abs(a[1] - atual) - Math.abs(b[1] - atual));
    let soma = 0;
    for (const [p, i] of fora) {
      soma += p.canvas.width * p.canvas.height;
      if (Math.abs(i - atual) <= PERTO && soma <= ORCAMENTO) continue;
      soltar(p.canvas); p.canvas = null; p.escala = 0;
      p.div.querySelector('.textLayer')?.remove(); p.div.querySelector('.pdf-links')?.remove(); p.camadas = null;
      p.pag?.cleanup();
    }
  }

  async garantirPagina(i) {
    const p = this.paginas[i];
    if (!p || !this.doc) return null;
    if (p.pag) return p.pag;
    const doc = this.doc;
    if (!p.carregandoPag) {
      p.carregandoPag = doc.getPage(i + 1).then((pag) => {
        p.carregandoPag = null;
        if (this.doc !== doc || this.paginas[i] !== p) return null;
        p.pag = pag;
        const vp = pag.getViewport({ scale: 1 });
        if (Math.abs(vp.width - p.w) > 0.5 || Math.abs(vp.height - p.h) > 0.5) {
          p.w = vp.width; p.h = vp.height;
          p.div.style.width = Math.floor(p.w * this.escala) + 'px';
          p.div.style.height = Math.floor(p.h * this.escala) + 'px';
        }
        this.app.revisao?.desenhar(i);
        return pag;
      }).catch(() => { p.carregandoPag = null; return null; });
    }
    return p.carregandoPag;
  }

  async _renderizar(i) {
    const p = this.paginas[i];
    if (!p) return;
    if (!p.pag) {
      const pag = await this.garantirPagina(i);
      if (!pag || this.paginas[i] !== p) return;
    }
    this._camadas(i);
    this._desenharBusca(i);
    if (this.app.revisao?.ativa && !p.div.querySelector('.rev-camada')) this.app.revisao.desenhar(i);
    const dpr = window.devicePixelRatio || 1;
    if (p.canvas && p.escala === this.escala && p.versao === this.versao) return;
    if (p.tarefa) {
      // o mesmo desenho já está em andamento (a não ser que esteja travado há mais de 15 s: aí começa de novo)
      if (p.tarefaEscala === this.escala && p.tarefaVersao === this.versao && performance.now() - p.tarefaInicio < 15000) return;
      p.tarefa.cancel();
    }
    let fator = this.escala * dpr;
    const px = p.w * p.h * fator * fator;
    if (px > MAX_PIXELS) fator *= Math.sqrt(MAX_PIXELS / px);
    const vp = p.pag.getViewport({ scale: fator });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(vp.width);
    canvas.height = Math.ceil(vp.height);
    const escala = this.escala, versao = this.versao;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;                          // sem memória para o desenho agora: a conferência periódica tenta de novo
    const tarefa = p.pag.render({ canvasContext: ctx, viewport: vp, canvas });
    p.tarefa = tarefa; p.tarefaEscala = escala; p.tarefaVersao = versao; p.tarefaInicio = performance.now();
    try {
      await tarefa.promise;
    } catch (e) {
      if (p.tarefa === tarefa) p.tarefa = null;
      soltar(canvas);
      return;
    }
    if (p.tarefa === tarefa) p.tarefa = null;
    // o desenho pronto basta: as imagens decodificadas da página (dezenas de MB num PDF escaneado) são soltas na hora;
    // um novo zoom decodifica de novo
    if (!p.tarefa) p.pag.cleanup();
    if (this.paginas[i] !== p || versao !== this.versao) { soltar(canvas); return; }
    if (p.canvas) { const velho = p.canvas; velho.replaceWith(canvas); soltar(velho); } else p.div.prepend(canvas);
    p.canvas = canvas; p.escala = escala; p.versao = versao;
  }

  // ------------------------------------------------------------ texto e links de cada página
  // As duas camadas são montadas em escala 1 e crescem com o zoom pelo CSS (--total-scale-factor = --esc):
  // trocar o zoom não refaz nada; só um PDF novo (outra compilação) refaz.
  _camadas(i) {
    const p = this.paginas[i];
    if (!p?.pag) return;
    // cada camada pertence à página carregada (p.pag): o mesmo PDF pode ser carregado duas vezes seguidas, e a
    // camada feita sobre a cópia descartada se perderia se o controle fosse pela versão
    const pag = p.pag;
    // links primeiro e independentes do texto: são rápidos, e uma falha na camada de texto não os tira da página
    if (p.camadaLinks !== pag) {
      p.camadaLinks = pag;
      this._anotacoes(p).then((lista) => {
        if (this.paginas[i] !== p || p.pag !== pag) return;
        p.div.querySelector('.pdf-links')?.remove();
        const links = this._links(lista, pag.getViewport({ scale: 1 }));
        if (links) p.div.append(links);
      }).catch(() => { if (p.camadaLinks === pag) p.camadaLinks = null; });
    }
    if (p.camadas === pag) return;
    p.camadas = pag;
    carregarPdfjs().then(async (lib) => {
      const texto = el('<div class="textLayer"></div>');
      try {
        await new lib.TextLayer({ textContentSource: pag.streamTextContent({ includeMarkedContent: true, disableNormalization: true }), container: texto, viewport: pag.getViewport({ scale: 1 }) }).render();
      } catch (e) {
        if (p.camadas === pag) p.camadas = null;
        if (this.paginas[i] === p && p.pag !== pag) this._camadas(i);       // já há uma cópia mais nova da página
        return;
      }
      texto.append(el('<div class="endOfContent"></div>'));
      if (this.paginas[i] !== p || p.pag !== pag || p.camadas !== pag) return;
      p.div.querySelector('.textLayer')?.remove();
      p.div.prepend(texto);
      if (p.canvas) p.div.prepend(p.canvas);                                  // ordem: desenho, texto, links
    });
  }

  // links da página (anotações do PDF), guardados por página carregada
  _anotacoes(p) {
    if (p.anotPag !== p.pag || !p.anot) {
      p.anotPag = p.pag;
      p.anot = p.pag.getAnnotations({ intent: 'display' })
        .then((l) => l.filter((a) => a.subtype === 'Link' && (a.dest || a.url || a.unsafeUrl || a.action)));
      p.anot.catch(() => { if (p.anotPag === p.pag) p.anot = null; });
    }
    return p.anot;
  }

  // o link no ponto (x, y em pontos, a partir do alto da página), mesmo que a camada de links ainda não exista
  async _linkNoPonto(i, x, y) {
    const p = this.paginas[i];
    if (!p) return null;
    const pag = p.pag || await this.garantirPagina(i);
    if (!pag) return null;
    const lista = await this._anotacoes(p).catch(() => []);
    const vp = pag.getViewport({ scale: 1 });
    for (const a of lista) {
      const [x1, y1] = noVp(vp, a.rect[0], a.rect[1]), [x2, y2] = noVp(vp, a.rect[2], a.rect[3]);
      if (x >= Math.min(x1, x2) - 1 && x <= Math.max(x1, x2) + 1 && y >= Math.min(y1, y2) - 1 && y <= Math.max(y1, y2) + 1) return a;
    }
    return null;
  }

  _links(lista, vp) {
    if (!lista.length) return null;
    const div = el('<div class="pdf-links"></div>');
    for (const a of lista) {
      const r = [...noVp(vp, a.rect[0], a.rect[1]), ...noVp(vp, a.rect[2], a.rect[3])];
      const x = Math.min(r[0], r[2]), y = Math.min(r[1], r[3]);
      const link = document.createElement('a');
      link.className = 'pdf-link';
      Object.assign(link.style, { left: (100 * x / vp.width) + '%', top: (100 * y / vp.height) + '%',
        width: (100 * Math.abs(r[2] - r[0]) / vp.width) + '%', height: (100 * Math.abs(r[3] - r[1]) / vp.height) + '%' });
      link._ptex = a;
      div.append(link);
    }
    return div;
  }

  // destino de um link interno: {pagina (a partir de 0), topo (em pontos, a partir do alto da página)}
  async _destino(dest) {
    let d = dest;
    if (typeof d === 'string') d = await this.doc.getDestination(d).catch(() => null);
    if (!Array.isArray(d) || !d.length) return null;
    let idx = null;
    if (d[0] && typeof d[0] === 'object') idx = await this.doc.getPageIndex(d[0]).catch(() => null);
    else if (Number.isInteger(d[0])) idx = d[0];
    const p = this.paginas[idx];
    if (idx == null || !p) return null;
    const tipo = d[1]?.name;
    let x = null, y = null;
    if (tipo === 'XYZ') { x = d[2]; y = d[3]; }
    else if (tipo === 'FitH' || tipo === 'FitBH') y = d[2];
    else if (tipo === 'FitR') { x = d[2]; y = d[5]; }
    let topo = 0;
    if (y != null) {
      const pag = p.pag || await this.garantirPagina(idx);
      if (pag) topo = noVp(pag.getViewport({ scale: 1 }), x || 0, y)[1];
    }
    return { pagina: idx, topo: Math.max(0, Math.min(p.h, topo)) };
  }

  async _seguir(a) {
    const url = a.url || a.unsafeUrl;
    if (url && !a.dest) {
      if (/^(https?:|mailto:)/i.test(url)) {
        rpc('abrir_url', { url }).catch(() => {});
        avisar('Abrindo no navegador: ' + url, 'info', { tempo: 2500 });
      }
      return;
    }
    if (a.action) {
      const n = this.paginaAtual() + 1, total = this.paginas.length;
      const alvo = { NextPage: n + 1, PrevPage: n - 1, FirstPage: 1, LastPage: total }[a.action];
      if (a.action === 'GoBack') this.voltarLink();
      else if (alvo) { this._lembrar(); this.irParaPagina(Math.max(1, Math.min(total, alvo))); }
      return;
    }
    const alvo = await this._destino(a.dest);
    if (!alvo) return;
    this._lembrar();
    const p = this.paginas[alvo.pagina];
    const y = p.div.offsetTop + alvo.topo * this.escala - 36;
    this.rolarPara(y, Math.abs(this.rolagem.scrollTop - y) < 3000);
    // uma faixa mostra onde o link levou
    const faixa = el('<div class="marca-link"></div>');
    faixa.style.top = Math.max(0, alvo.topo * this.escala - 4) + 'px';
    faixa.style.height = Math.max(14, 22 * this.escala) + 'px';
    p.div.append(faixa);
    setTimeout(() => faixa.remove(), 1800);
  }

  // o título do link (aparece com o mouse em cima): a página de destino ou o endereço
  async _tituloLink(link) {
    const a = link._ptex;
    if (!a) return;
    link.title = ' ';
    const url = a.url || a.unsafeUrl;
    if (url && !a.dest) { link.title = 'Abrir no navegador: ' + url; return; }
    if (a.action) { link.title = { NextPage: 'Próxima página', PrevPage: 'Página anterior', FirstPage: 'Primeira página', LastPage: 'Última página', GoBack: 'Voltar' }[a.action] || ''; return; }
    const alvo = await this._destino(a.dest);
    if (alvo) link.title = `Ir para a página ${alvo.pagina + 1} (depois, Alt+← volta)`;
  }

  _lembrar() {
    this.historico.push({ raiz: this.raiz, topo: this.rolagem.scrollTop, pagina: this.paginaAtual() + 1 });
    if (this.historico.length > 30) this.historico.shift();
    this._botaoVoltar();
  }

  voltarLink() {
    const h = this.historico.pop();
    this._botaoVoltar();
    if (!h || h.raiz !== this.raiz) return false;
    this.rolarPara(h.topo, Math.abs(this.rolagem.scrollTop - h.topo) < 3000);
    return true;
  }

  // o botão "Voltar à p. N" fica na barra do PDF e some sozinho 1 minuto depois de aparecer (Alt+← continua valendo)
  _botaoVoltar() {
    const b = $('#pdf-voltar');
    if (!b) return;
    const h = this.historico[this.historico.length - 1];
    const mostrar = !!h && h.raiz === this.raiz;
    b.classList.toggle('oculto', !mostrar);
    clearTimeout(this._tVoltar);
    if (!mostrar) return;
    b.querySelector('span').textContent = `Voltar à p. ${h.pagina}`;
    b.title = `Voltar à página ${h.pagina}, onde você estava antes de clicar no link (Alt+←). Some sozinho depois de 1 minuto.`;
    this._tVoltar = setTimeout(() => b.classList.add('oculto'), 60000);
  }

  // seleção de texto: copiar (Ctrl+C ou botão direito) e o clique que só desfaz a seleção não vai para o código
  _texto() {
    const sel = () => {
      const s = window.getSelection();
      if (!s || s.isCollapsed || !s.rangeCount) return '';
      const no = s.getRangeAt(0).commonAncestorContainer;
      return this.cont.contains(no.nodeType === 1 ? no : no.parentNode) ? s.toString() : '';
    };
    this.selecionado = sel;
    this.cont.addEventListener('copy', (e) => {
      const t = sel();
      if (!t) return;
      e.clipboardData.setData('text/plain', limparCopia(t));
      e.preventDefault();
    });
    // como no leitor do pdf.js: enquanto arrasta, o fim da camada cobre a página (a seleção não pula)
    this.cont.addEventListener('mousedown', (e) => {
      const camada = e.target.closest?.('.textLayer');
      if (camada) camada.classList.add('selecting');
    });
    addEventListener('mouseup', () => { for (const c of this.cont.querySelectorAll('.textLayer.selecting')) c.classList.remove('selecting'); });
    this.cont.addEventListener('contextmenu', (e) => {
      const t = sel();
      if (!t) return;
      e.preventDefault();
      const copiar = async () => {
        try { await navigator.clipboard.writeText(limparCopia(t)); } catch { document.execCommand('copy'); }
      };
      menu(e.clientX, e.clientY, [
        { texto: 'Copiar', icone: 'copiar', atalho: 'Ctrl+C', acao: copiar },
        this.app.leitura
          ? { texto: 'Perguntar ao agente sobre isto', sub: `agora: ${this.app.assistente.nome} (troque no painel)`, icone: 'pergunta', atalho: 'Ctrl+K', acao: () => this.app.assistente.perguntarSobre(limparCopia(t).trim()) }
          : { texto: 'Buscar no projeto', icone: 'busca', atalho: 'Ctrl+Shift+F', acao: () => this.app.buscarNoProjeto(limparCopia(t).replace(/\s+/g, ' ').trim().slice(0, 200)) },
      ]);
    });
    this.cont.addEventListener('mouseover', (e) => {
      const l = e.target.closest?.('.pdf-link');
      if (l && !l.title) this._tituloLink(l);
    });
  }

  // Rede de segurança: uma página visível cujo desenho se perdeu (o canvas fica transparente e aparece o branco da
  // página) é desenhada de novo sem esperar a próxima compilação. Um canvas válido sem transparência tem sempre
  // alfa 255; alfa 0 num canto = desenho perdido. Roda a cada 4 s com a janela à vista e ao voltar para ela.
  _conferirDesenhos() {
    if (document.visibilityState !== 'visible' || !this.paginas.length || !this.rolagem.clientHeight || this._pendente) return;
    for (const i of this._visiveis()) {
      const p = this.paginas[i];
      if (!p?.canvas || p.tarefa) continue;
      let perdido = false;
      try { perdido = p.canvas.getContext('2d', { alpha: false })?.getImageData(0, 0, 1, 1).data[3] === 0; } catch (e) { perdido = true; }
      if (perdido) {
        console.warn(`PhysicsTEX: o desenho da página ${i + 1} se perdeu; desenhando de novo`);
        soltar(p.canvas); p.canvas = null; p.escala = 0;
      }
    }
    this._renderizarVisiveis();
  }

  _aoRolar() {
    if (this._rafRolar) return;
    this._rafRolar = requestAnimationFrame(() => {
      this._rafRolar = null;
      this._renderizarVisiveis();
      this._atualizarIndicador(true);
      this.app.salvarSessaoDepois();
      this.app.registrarAtividade();             // ler rolando o PDF conta como tempo dedicado
    });
  }

  _atualizarIndicador(mostrar) {
    if (!this.paginas.length) return;
    const n = this.paginaAtual() + 1;
    const campo = $('#pdf-pagina-entrada');
    if (document.activeElement !== campo) campo.value = n;
    $('#pdf-pagina-total').textContent = this.paginas.length;
    const ind = $('#pdf-pagina-indicador');
    ind.textContent = `${n} / ${this.paginas.length}`;
    if (mostrar) {
      ind.classList.add('visivel');
      clearTimeout(this._tInd);
      this._tInd = setTimeout(() => ind.classList.remove('visivel'), 900);
    }
  }

  // Rolagem por código (2026-11-29). Com a interface em 1,25, depois de rolar por código (setas, restaurar a posição
  // ao abrir, ir para a página…) a TELA às vezes ficava mostrando uma posição um pouco acima da que o código usa:
  // a caneta e o marca-texto da revisão marcavam linhas abaixo do clique, até a pessoa rolar com a roda (que o
  // WebKit faz por conta própria e ressincroniza). Por isso toda rolagem por código: vai para uma posição absoluta
  // em pixels inteiros da tela (_alinhar) e, depois que a rolagem sossega, força a tela a receber a posição
  // (_sincronizar). Tanto o timer quanto os dois requestAnimationFrame são canceláveis: antes, o segundo rAF
  // ficava solto e devolvia scrollTop para uma posição antiga no meio da repetição das setas, causando travadas e saltos.
  _alinhar(y) { const d = window.devicePixelRatio || 1; return Math.round(Math.max(0, y) * d) / d; }

  _limitarY(y) {
    const max = Math.max(0, this.rolagem.scrollHeight - this.rolagem.clientHeight);
    return this._alinhar(Math.min(max, Math.max(0, y)));
  }

  _cancelarSincronia() {
    clearTimeout(this._tSinc);
    cancelAnimationFrame(this._rafSinc1);
    cancelAnimationFrame(this._rafSinc2);
    this._tSinc = this._rafSinc1 = this._rafSinc2 = null;
  }

  rolarPara(y, suave = false) {
    this._cancelarSincronia();
    const alvo = this._limitarY(y);
    this.rolagem.scrollTo({ top: alvo, behavior: suave ? 'smooth' : 'auto' });
    this._sincronizar(suave ? 700 : 120);
    return alvo;
  }

  _fixar(y, x = null) {
    this._cancelarSincronia();
    this._alvoTeclado = null;
    this.rolagem.scrollTop = this._alinhar(y);
    if (x != null) this.rolagem.scrollLeft = this._alinhar(x);
    this._rolagemAtual();
    this._sincronizar(120);
  }

  // mexe a rolagem um pixel da tela e devolve no quadro seguinte: o WebKit manda a posição nova para a tela
  _sincronizar(atraso = 120) {
    this._cancelarSincronia();
    this._tSinc = setTimeout(() => {
      this._tSinc = null;
      this._rafSinc1 = requestAnimationFrame(() => {
        this._rafSinc1 = null;
        const r = this.rolagem, y = r.scrollTop, um = 1 / (window.devicePixelRatio || 1);
        const max = Math.max(0, r.scrollHeight - r.clientHeight);
        if (!max) return;
        r.scrollTop = y + um <= max ? y + um : Math.max(0, y - um);
        this._rafSinc2 = requestAnimationFrame(() => {
          this._rafSinc2 = null;
          r.scrollTop = y;
        });
      });
    }, atraso);
  }

  _teclado(e) {
    if ((e.altKey && e.key === 'ArrowLeft' && !e.ctrlKey) || (e.key === 'Backspace' && !e.ctrlKey && !e.altKey)) {
      if (this.voltarLink()) e.preventDefault();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey || !this.paginas.length) return;
    const r = this.rolagem, h = r.clientHeight;
    const passo = { ArrowDown: 70, ArrowUp: -70, PageDown: h * 0.9, PageUp: -h * 0.9, ' ': e.shiftKey ? -h * 0.9 : h * 0.9 }[e.key];
    if (passo !== undefined) {
      const suave = Math.abs(passo) > 100;
      const base = suave ? (this._alvoTeclado ?? r.scrollTop) : r.scrollTop;
      const alvo = this.rolarPara(base + passo, suave);
      clearTimeout(this._tAlvo);
      if (suave) {
        this._alvoTeclado = alvo;
        this._tAlvo = setTimeout(() => { this._alvoTeclado = null; }, 450);
      } else {
        this._alvoTeclado = null;
      }
      e.preventDefault();
      return;
    }
    if (e.key === 'g' || e.key === 'G') { this.focarPagina(); e.preventDefault(); return; }
    if (e.key === 'Home') { this._alvoTeclado = null; this.rolarPara(0); e.preventDefault(); }
    else if (e.key === 'End') { this._alvoTeclado = null; this.rolarPara(r.scrollHeight); e.preventDefault(); }
    else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      this._alvoTeclado = null;
      const atual = this.paginaAtual(), p = this.paginas[atual];
      const inicioDela = p ? p.div.offsetTop - MARGEM : 0;
      let alvo = e.key === 'ArrowRight' ? atual + 2 : (r.scrollTop > inicioDela + 8 ? atual + 1 : atual);
      this.irParaPagina(Math.max(1, Math.min(this.paginas.length, alvo)));
      e.preventDefault();
    } else if (e.key === '+' || e.key === '=') { this.definirZoom(this.escala * 1.15); e.preventDefault(); }
    else if (e.key === '-') { this.definirZoom(this.escala / 1.15); e.preventDefault(); }
  }

  focar() { this.rolagem.focus({ preventScroll: true }); }

  // Ctrl+G: digitar a página
  focarPagina() {
    if (!this.paginas.length) return;
    const campo = $('#pdf-pagina-entrada');
    $('#pdf-barra').classList.add('fixa');
    campo.focus();
    campo.select();
  }

  // ------------------------------------------------------------ zoom
  definirZoom(z, ancora = null) {
    if (!this.paginas.length) { this.zoom = z; return; }
    const r = this.rolagem.getBoundingClientRect();
    const ax = ancora ? ancora.x - r.left : this.rolagem.clientWidth / 2;
    const ay = ancora ? ancora.y - r.top : this.rolagem.clientHeight / 2;
    const antes = this.escala;
    const cx = this.rolagem.scrollLeft + ax, cy = this.rolagem.scrollTop + ay;
    this.zoom = typeof z === 'number' ? Math.max(0.25, Math.min(5, z)) : z;
    this._layout();
    const f = this.escala / antes;
    // as páginas ficam centralizadas: ajusta para manter o ponto sob o cursor
    this._fixar((cy - MARGEM) * f + MARGEM - ay, cx * f - ax);
    // prévia imediata com o desenho antigo esticado; o novo vem logo depois
    clearTimeout(this._tZoom);
    this._tZoom = setTimeout(() => this._renderizarVisiveis(), 140);
    this.app.salvarSessaoDepois();
  }

  zoomEm(fator, x, y) { this.definirZoom(this.escala * fator, { x, y }); }

  _roda(e) {
    this._cancelarSincronia();
    this._alvoTeclado = null;
    if (!e.ctrlKey) return;
    e.preventDefault();
    this.zoomEm(Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0022)), e.clientX, e.clientY);
  }

  // ------------------------------------------------------------ SyncTeX
  _cliques() {
    let ini = null;
    this.cont.addEventListener('mousedown', (e) => { if (e.button === 0) ini = { x: e.clientX, y: e.clientY, tinhaSelecao: !!this.selecionado?.() }; });
    const tratar = (e, tipo) => {
      const pag = e.target.closest('.pagina');
      if (!pag || !this.raiz) return;
      if (ini && Math.hypot(e.clientX - ini.x, e.clientY - ini.y) > 4) return;          // arrastou (seleção de texto)
      if (this.raiz === '::revisao' && this.app.revisao?.ferramenta) return;            // marcando a revisão
      const i = +pag.dataset.i, r = pag.getBoundingClientRect();
      const x = (e.clientX - r.left) / this.escala, y = (e.clientY - r.top) / this.escala;
      const link = e.target.closest('.pdf-link');
      if (link) { if (tipo === 'click') { e.preventDefault(); this._seguir(link._ptex); } return; }
      if (tipo === 'click' && (ini?.tinhaSelecao || this.selecionado?.())) return;   // o clique só desfez (ou fez) uma seleção de texto
      const sincronizar = () => {
        // na revisão o clique só leva ao código depois de "Corrigir manualmente" (e sem ferramenta escolhida)
        if (this.raiz === '::revisao' && !this.app.revisao?.podeClicar()) return;
        const modo = this.cfg.clique_pdf || 'simples';
        if (modo === 'simples' && tipo !== 'click') return;
        if (modo === 'duplo' && tipo !== 'dblclick') return;
        if (modo === 'ctrl' && !(tipo === 'click' && (e.ctrlKey || e.metaKey))) return;
        const onda = el('<div class="onda"></div>');
        onda.style.left = (e.clientX - r.left) + 'px';
        onda.style.top = (e.clientY - r.top) + 'px';
        pag.append(onda);
        setTimeout(() => onda.remove(), 650);
        if (this.raiz === '::revisao') this.app.sincronizarRevisao(i + 1, x, y);
        else this.app.sincronizarParaCodigo(this.raiz, i + 1, x, y);
      };
      // a camada de links da página pode ainda não estar pronta (página recém-desenhada ou recompilada):
      // o clique confere direto nas anotações do PDF antes de ir para o código
      if (tipo === 'click') this._linkNoPonto(i, x, y).then((a) => (a ? this._seguir(a) : sincronizar()));
      else sincronizar();
    };
    this.cont.addEventListener('click', (e) => tratar(e, 'click'));
    this.cont.addEventListener('dblclick', (e) => tratar(e, 'dblclick'));
  }

  destacar(caixas) {
    if (!caixas?.length || !this.paginas.length) return;
    const alvo = caixas[0];
    const p = this.paginas[alvo.pagina - 1];
    if (!p) return;
    const mesmas = caixas.filter((c) => c.pagina === alvo.pagina);
    const topo = Math.min(...mesmas.map((c) => c.y)), fim = Math.max(...mesmas.map((c) => c.y + c.h));
    const y = p.div.offsetTop + ((topo + fim) / 2) * this.escala - this.rolagem.clientHeight / 2;
    this.rolarPara(y, Math.abs(this.rolagem.scrollTop - y) < 3000);
    for (const c of mesmas) {
      const m = el('<div class="marca-sync"></div>');
      Object.assign(m.style, { left: (c.x * this.escala - 3) + 'px', top: (c.y * this.escala - 2) + 'px', width: (c.w * this.escala + 6) + 'px', height: (c.h * this.escala + 4) + 'px' });
      p.div.append(m);
      setTimeout(() => m.remove(), 2300);
    }
  }

  irParaPagina(n) {
    const p = this.paginas[n - 1];
    if (!p) return;
    const longe = Math.abs(p.div.offsetTop - this.rolagem.scrollTop) > this.rolagem.clientHeight * 6;
    this.rolarPara(p.div.offsetTop - MARGEM, !longe);
  }

  // ------------------------------------------------------------ estado
  posicao() { return { topo: this._pendente ? this._pendente.topo : this._rolagemAtual().topo, zoom: this.zoom }; }

  // Onde o PDF está rolado. No modo abas, com um .tex na frente, o PDF fica escondido (display: none) e scrollTop
  // dá 0: vale a última posição vista na tela. Antes, recarregar o PDF escondido (trocar de aba depois de compilar)
  // guardava esse 0, e o PDF voltava ao topo ao abrir a aba dele de novo.
  _rolagemAtual() {
    const r = this.rolagem;
    if (r.clientHeight) this._ultimaRolagem = { topo: r.scrollTop, esq: r.scrollLeft };
    return this._ultimaRolagem || { topo: 0, esq: 0 };
  }
  restaurar(raiz, pos) { if (raiz && pos) this.posicoes[raiz] = pos; }

  aplicarConfig() {
    const cor = this.cfg.pdf_cor || 'normal';
    this.lado.classList.toggle('pdf-escuro', cor === 'escuro');
    this.lado.classList.toggle('pdf-sepia', cor === 'sepia');
    this.lado.classList.toggle('clique-ativo', (this.cfg.clique_pdf || 'simples') === 'simples');
    const barra = this.cfg.pdf_barra || 'sempre';
    this.lado.classList.toggle('barra-sempre', barra === 'sempre');
    this.lado.classList.toggle('barra-mouse', barra === 'mouse');
    this.lado.classList.toggle('barra-nunca', barra === 'nunca');
    $('#bt-pdf-escuro').classList.toggle('ligado', cor === 'escuro');
    $('#bt-pdf-escuro').title = cor === 'escuro' ? 'Voltar às cores normais' : 'PDF escuro';
    const duas = !!this.cfg.pdf_duas;
    $('#bt-pdf-duas').classList.toggle('ligado', duas);
    $('#bt-pdf-duas').title = duas ? 'Uma página por vez' : 'Duas páginas lado a lado';
    if (this.cont.classList.contains('duas') !== duas) {
      this.cont.classList.toggle('duas', duas);
      if (this.paginas.length && this.rolagem.clientWidth) {
        const atual = this.paginaAtual();
        this._layout();
        const p = this.paginas[atual];
        if (p) this._fixar(p.div.offsetTop - MARGEM);
        this._renderizarVisiveis();
      }
    }
    if (!this.doc && this.cfg.pdf_zoom) this.zoom = this.cfg.pdf_zoom;
  }

  // ------------------------------------------------------------ barra flutuante
  _barra() {
    const barra = $('#pdf-barra');
    let t;
    this.lado.addEventListener('mousemove', () => {
      if (!this.paginas.length) return;
      barra.classList.add('visivel');
      clearTimeout(t);
      t = setTimeout(() => barra.classList.remove('visivel'), 2200);
    });
    $('#pdf-voltar').onclick = () => { this.voltarLink(); this.focar(); };
    const btSum = $('#bt-pdf-sumario');
    if (btSum) {
      btSum.innerHTML = icone('estrutura');
      btSum.onclick = (e) => { e.stopPropagation(); this.alternarSumario(); };
    }
    document.addEventListener('mousedown', (e) => {
      const box = $('#pdf-sumario');
      if (box && !box.classList.contains('oculto') && !box.contains(e.target) && !e.target.closest?.('#bt-pdf-sumario')) this.fecharSumario();
    });
    $('#bt-zoom-menos').onclick = () => this.definirZoom(this.escala / 1.15);
    $('#bt-zoom-mais').onclick = () => this.definirZoom(this.escala * 1.15);
    $('#bt-zoom-largura').onclick = () => this.definirZoom('largura');
    $('#bt-zoom-pagina').onclick = () => this.definirZoom('pagina');
    $('#bt-pdf-escuro').onclick = () => this.app.mudarConfig({ pdf_cor: this.cfg.pdf_cor === 'escuro' ? 'normal' : 'escuro' });
    $('#bt-pdf-duas').onclick = () => this.app.mudarConfig({ pdf_duas: !this.cfg.pdf_duas });
    const campo = $('#pdf-pagina-entrada');
    campo.addEventListener('focus', () => { barra.classList.add('fixa'); campo.select(); });
    campo.addEventListener('blur', () => { barra.classList.remove('fixa'); campo.value = this.paginaAtual() + 1; });
    campo.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        const n = parseInt(campo.value, 10);
        if (n >= 1) this.irParaPagina(Math.min(n, this.paginas.length));
        this.focar();
        e.preventDefault();
      } else if (e.key === 'Escape') { this.focar(); e.preventDefault(); }
    });
  }

  // ------------------------------------------------------------ busca no PDF (Ctrl+F, 3.10)
  _busca() {
    this._buscaOcorrencias = [];   // [{ pagina, caixas: [[xPct, yPct, wPct, hPct]], topo }]
    this._buscaAtual = -1;
    this._buscaId = 0;
    const ant = $('#bt-pdf-busca-ant'), prox = $('#bt-pdf-busca-prox'), fechar = $('#bt-pdf-busca-fechar');
    const entrada = $('#pdf-busca-entrada');
    if (!entrada) return;
    ant.innerHTML = icone('setaEsq');
    prox.innerHTML = icone('setaDir');
    fechar.innerHTML = icone('fechar');
    ant.onclick = () => this._irBusca(-1);
    prox.onclick = () => this._irBusca(1);
    fechar.onclick = () => this.fecharBusca();
    entrada.addEventListener('input', () => {
      clearTimeout(this._tBusca);
      this._tBusca = setTimeout(() => this._buscarPdf(entrada.value), 140);
    });
    entrada.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        this._irBusca(e.shiftKey ? -1 : 1);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        this.fecharBusca();
      }
    });
  }

  abrirBusca() {
    if (!this.paginas.length) return;
    const barra = $('#pdf-busca'), entrada = $('#pdf-busca-entrada');
    if (!barra || !entrada) return;
    barra.classList.remove('oculto');
    const sel = limparCopia(this.selecionado?.() || '').replace(/\s+/g, ' ').trim();
    if (sel && sel.length <= 120) {
      entrada.value = sel;
      this._buscarPdf(sel);
    } else if (entrada.value) {
      this._buscarPdf(entrada.value);
    }
    entrada.focus();
    entrada.select();
  }

  fecharBusca() {
    this._buscaId = (this._buscaId || 0) + 1;
    clearTimeout(this._tBusca);
    this._limparResultadosBusca();
    const barra = $('#pdf-busca');
    if (barra && !barra.classList.contains('oculto')) {
      barra.classList.add('oculto');
      this.focar();
    }
  }

  _limparResultadosBusca() {
    this._buscaOcorrencias = [];
    this._buscaAtual = -1;
    const cont = $('#pdf-busca-cont');
    if (cont) cont.textContent = '';
    for (const p of this.paginas) p.div.querySelector('.pdf-busca-marcas')?.remove();
  }

  async _extrairBusca(i) {
    const p = this.paginas[i];
    if (!p || !this.doc) return null;
    if (p.textoBusca && p.textoBuscaDoc === this.doc) return p.textoBusca;
    const pag = p.pag || await this.garantirPagina(i);
    if (!pag) return null;
    const vp = pag.getViewport({ scale: 1 });
    const tc = await pag.getTextContent().catch(() => null);
    if (!tc) return null;
    const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    let texto = '';
    const trechos = [];
    for (const it of tc.items) {
      if (!it.str) continue;
      const limpo = norm(limparCopia(it.str));
      if (!limpo) continue;
      const ini = texto.length;
      texto += limpo;
      const fim = texto.length;
      const [a, b, c, d, tx, ty] = it.transform;
      const alt = Math.hypot(c, d) || Math.hypot(a, b) || 10;
      const larg = Math.abs(it.width || 0) || alt * 0.5 * it.str.length;
      const [x1, y1] = noVp(vp, tx, ty + alt);
      const [x2, y2] = noVp(vp, tx + larg, ty - alt * 0.15);
      const x = Math.min(x1, x2), y = Math.min(y1, y2);
      const w = Math.max(4, Math.abs(x2 - x1)), h = Math.max(8, Math.abs(y2 - y1));
      trechos.push({ ini, fim, x, y, w, h, vpW: vp.width, vpH: vp.height });
      if (it.hasEOL) texto += ' ';
    }
    p.textoBusca = { texto, trechos };
    p.textoBuscaDoc = this.doc;
    return p.textoBusca;
  }

  async _buscarPdf(consulta) {
    const id = ++this._buscaId;
    this._limparResultadosBusca();
    const cont = $('#pdf-busca-cont');
    const q = (consulta || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
    if (!q || !this.doc) return;
    if (cont) cont.textContent = '…';
    const doc = this.doc;
    const lista = [];
    const pagInicial = this.paginaAtual();
    for (let i = 0; i < this.paginas.length; i++) {
      if (this._buscaId !== id || this.doc !== doc) return;
      const dados = await this._extrairBusca(i);
      if (this._buscaId !== id || this.doc !== doc) return;
      if (dados && dados.texto) {
        let pos = 0;
        while ((pos = dados.texto.indexOf(q, pos)) >= 0) {
          const fim = pos + q.length;
          const caixas = [];
          let topo = null;
          for (const tr of dados.trechos) {
            if (tr.fim <= pos) continue;
            if (tr.ini >= fim) break;
            const len = Math.max(1, tr.fim - tr.ini);
            const f0 = Math.max(0, (pos - tr.ini) / len);
            const f1 = Math.min(1, (fim - tr.ini) / len);
            const x = tr.x + tr.w * f0, w = Math.max(4, tr.w * (f1 - f0));
            caixas.push([100 * x / tr.vpW, 100 * tr.y / tr.vpH, 100 * w / tr.vpW, 100 * tr.h / tr.vpH]);
            if (topo === null || tr.y < topo) topo = tr.y;
          }
          if (caixas.length) lista.push({ pagina: i, caixas, topo: topo || 0 });
          pos += Math.max(1, q.length);
        }
      }
      if ((i + 1) % 15 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    if (this._buscaId !== id || this.doc !== doc) return;
    this._buscaOcorrencias = lista;
    if (!lista.length) {
      if (cont) cont.textContent = '0 / 0';
      return;
    }
    let idx = lista.findIndex((o) => o.pagina >= pagInicial);
    if (idx < 0) idx = 0;
    this._buscaAtual = idx;
    this._atualizarContBusca();
    for (const i of this._visiveis()) this._desenharBusca(i);
    this._focarOcorrencia(idx);
  }

  _atualizarContBusca() {
    const cont = $('#pdf-busca-cont');
    if (!cont) return;
    const total = this._buscaOcorrencias.length;
    cont.textContent = total ? `${this._buscaAtual + 1} / ${total}` : '0 / 0';
  }

  _desenharBusca(i) {
    const p = this.paginas[i];
    if (!p) return;
    p.div.querySelector('.pdf-busca-marcas')?.remove();
    if (!this._buscaOcorrencias?.length) return;
    const daPag = [];
    this._buscaOcorrencias.forEach((o, idx) => { if (o.pagina === i) daPag.push([o, idx]); });
    if (!daPag.length) return;
    const camada = el('<div class="pdf-busca-marcas"></div>');
    for (const [o, idx] of daPag) {
      const atual = idx === this._buscaAtual;
      for (const [x, y, w, h] of o.caixas) {
        const m = document.createElement('span');
        m.className = atual ? 'atual' : '';
        Object.assign(m.style, { left: x + '%', top: y + '%', width: w + '%', height: h + '%' });
        camada.append(m);
      }
    }
    p.div.append(camada);
  }

  _irBusca(delta) {
    const total = this._buscaOcorrencias?.length || 0;
    if (!total) return;
    const antPag = this._buscaOcorrencias[this._buscaAtual]?.pagina;
    this._buscaAtual = (this._buscaAtual + delta + total) % total;
    this._atualizarContBusca();
    const novaPag = this._buscaOcorrencias[this._buscaAtual].pagina;
    if (antPag != null && antPag !== novaPag) this._desenharBusca(antPag);
    this._desenharBusca(novaPag);
    this._focarOcorrencia(this._buscaAtual);
  }

  _focarOcorrencia(idx) {
    const o = this._buscaOcorrencias[idx];
    if (!o) return;
    const p = this.paginas[o.pagina];
    if (!p) return;
    const y = p.div.offsetTop + o.topo * this.escala - this.rolagem.clientHeight * 0.4;
    const longe = Math.abs(y - this.rolagem.scrollTop) > this.rolagem.clientHeight * 5;
    this.rolarPara(y, !longe);
    this._desenharBusca(o.pagina);
  }

  // ------------------------------------------------------------ sumário do PDF (3.11)
  _limparSumario() {
    this._outline = null;
    this.fecharSumario();
    $('#bt-pdf-sumario')?.classList.add('oculto');
  }

  _carregarSumario(doc) {
    this._limparSumario();
    doc.getOutline().then((lista) => {
      if (this.doc !== doc || !Array.isArray(lista) || !lista.length) return;
      this._outline = lista;
      $('#bt-pdf-sumario')?.classList.remove('oculto');
    }).catch(() => {});
  }

  fecharSumario() {
    const box = $('#pdf-sumario');
    if (box) box.classList.add('oculto');
    $('#bt-pdf-sumario')?.classList.remove('ligado');
  }

  alternarSumario() {
    const box = $('#pdf-sumario');
    if (!box || !this._outline?.length) return;
    if (!box.classList.contains('oculto')) { this.fecharSumario(); return; }
    this._montarSumario();
    box.classList.remove('oculto');
    $('#bt-pdf-sumario')?.classList.add('ligado');
    box.querySelector('input')?.focus();
  }

  _montarSumario() {
    const box = $('#pdf-sumario');
    if (!box || !this._outline) return;
    const planos = [];
    const achatar = (itens, nivel) => {
      for (const it of itens || []) {
        if (it?.title) planos.push({ titulo: it.title.trim(), dest: it.dest, url: it.url, nivel: Math.min(nivel, 4) });
        if (it?.items?.length) achatar(it.items, nivel + 1);
      }
    };
    achatar(this._outline, 0);
    box.innerHTML = `<div class="sum-topo"><span>Sumário (${planos.length})</span><button class="bt-mini" title="Fechar (Esc)">${icone('fechar')}</button></div>
      ${planos.length > 10 ? '<input class="sum-filtro" placeholder="Filtrar capítulos e seções…" spellcheck="false">' : ''}
      <div class="sum-lista"></div>`;
    box.querySelector('.sum-topo button').onclick = () => this.fecharSumario();
    const listaEl = box.querySelector('.sum-lista');
    const desenhar = (filtro = '') => {
      const q = filtro.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
      listaEl.innerHTML = '';
      const mostrados = q ? planos.filter((p) => p.titulo.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().includes(q)) : planos;
      if (!mostrados.length) { listaEl.innerHTML = '<div class="sum-vazio">Nenhum item encontrado.</div>'; return; }
      for (const it of mostrados) {
        const b = el(`<button class="sum-item" style="padding-left:${10 + (q ? 0 : it.nivel * 14)}px" title="${esc(it.titulo)}">${esc(it.titulo)}</button>`);
        b.onclick = async () => {
          this.fecharSumario();
          if (it.dest) await this._seguir({ dest: it.dest });
          else if (it.url) await this._seguir({ url: it.url });
          this.focar();
        };
        listaEl.append(b);
      }
    };
    desenhar();
    const inp = box.querySelector('.sum-filtro');
    if (inp) {
      inp.oninput = () => desenhar(inp.value);
      inp.onkeydown = (e) => { if (e.key === 'Escape') { e.stopPropagation(); this.fecharSumario(); this.focar(); } };
    }
  }
}
