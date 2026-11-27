// Leitor de PDF (pdf.js): rolagem contínua, zoom, recarga sem piscar e clique → código (SyncTeX).
import { $, el } from './ui.js';

let pdfjs = null;
async function carregarPdfjs() {
  if (!pdfjs) {
    pdfjs = await import('../vendor/pdfjs/pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
  }
  return pdfjs;
}

const destruir = (doc) => { try { (doc.loadingTask || doc).destroy(); } catch (e) { /* já destruído */ } };
const MARGEM = 18, ESPACO = 14, MAX_PIXELS = 24e6;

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
    this.rolagem.tabIndex = 0;
    this.rolagem.addEventListener('scroll', () => this._aoRolar(), { passive: true });
    // clicar no PDF dá o foco a ele: as setas passam a rolar o PDF (e não o código)
    this.rolagem.addEventListener('mousedown', () => this.rolagem.focus({ preventScroll: true }));
    this.rolagem.addEventListener('keydown', (e) => this._teclado(e));
    this.rolagem.addEventListener('wheel', (e) => this._roda(e), { passive: false });
    new ResizeObserver(() => { cancelAnimationFrame(this._rafRedim); this._rafRedim = requestAnimationFrame(() => this._aoRedimensionar()); }).observe(this.rolagem);
    this._cliques();
    this._barra();
  }

  get cfg() { return this.app.cfg; }

  // ------------------------------------------------------------ carregar
  async carregar(raiz, versao, { forcar = false } = {}) {
    if (!raiz) { this.limpar(); return; }
    if (!forcar && raiz === this.raiz && versao === this.versao && this.doc) return;
    const outraRaiz = raiz !== this.raiz;
    if (outraRaiz && this.raiz) this.posicoes[this.raiz] = this.posicao();
    const pedido = Symbol('carga');
    this.carregando = pedido;
    let doc;
    try {
      const lib = await carregarPdfjs();
      // '::revisao' é a cópia fixa de revisão; o resto, o PDF compilado de uma raiz
      const r = await fetch(raiz === '::revisao' ? `revisao?v=${encodeURIComponent(versao)}` : `pdf?r=${encodeURIComponent(raiz)}&v=${encodeURIComponent(versao)}`);
      if (!r.ok) throw new Error('sem PDF');
      const dados = new Uint8Array(await r.arrayBuffer());
      doc = await lib.getDocument({ data: dados, isEvalSupported: false, enableXfa: false }).promise;
    } catch (e) {
      if (this.carregando === pedido) { this.carregando = null; if (outraRaiz) this.limpar(raiz); }
      return false;
    }
    if (this.carregando !== pedido) { destruir(doc); return false; }
    const tamanhos = await Promise.all(Array.from({ length: doc.numPages }, (_, i) => doc.getPage(i + 1).then((p) => {
      const vp = p.getViewport({ scale: 1 });
      return { w: vp.width, h: vp.height, pagina: p };
    })));
    if (this.carregando !== pedido) { destruir(doc); return false; }
    this.carregando = null;
    const velho = this.doc;
    const topoAntes = this.rolagem.scrollTop, esqAntes = this.rolagem.scrollLeft;
    this.doc = doc;
    this.raiz = raiz;
    this.versao = versao;
    this.lado.classList.remove('sem-pdf');
    $('#pdf-vazio').classList.add('oculto');
    // reaproveita as divs das páginas: só troca o desenho quando o novo estiver pronto
    while (this.paginas.length > tamanhos.length) this.paginas.pop().div.remove();
    tamanhos.forEach((t, i) => {
      let p = this.paginas[i];
      if (!p) {
        p = { div: el(`<div class="pagina" data-i="${i}"></div>`) };
        this.cont.append(p.div);
        this.paginas.push(p);
      }
      Object.assign(p, { w: t.w, h: t.h, pag: t.pagina, versao: -1 });
    });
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
    this.rolagem.scrollTop = topo;
    if (!outraRaiz) this.rolagem.scrollLeft = esqAntes;
    this._renderizarVisiveis();
    this._atualizarIndicador(false);
    if (velho) setTimeout(() => destruir(velho), 1500);
    this.app.revisao?.aoMudarPaginas();
    return true;
  }

  limpar(raiz = null) {
    if (this.doc) destruir(this.doc);
    this.doc = null;
    this.paginas.forEach((p) => p.div.remove());
    this.paginas = [];
    this.raiz = raiz;
    this.versao = 0;
    this.lado.classList.add('sem-pdf');
    $('#pdf-vazio').classList.remove('oculto');
    $('#pdf-pagina-total').textContent = '–';
    this.app.revisao?.aoMudarPaginas();
  }

  // ------------------------------------------------------------ geometria
  _escalaAlvo() {
    if (!this.paginas.length) return 1;
    const largura = this.rolagem.clientWidth - 2 * MARGEM;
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
    this.rolagem.scrollTop = topo;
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
      this.rolagem.scrollTop = centro * this.rolagem.scrollHeight - this.rolagem.clientHeight / 2;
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
    // libera desenhos distantes (economia de memória em documentos longos)
    const atual = this.paginaAtual();
    this.paginas.forEach((p, i) => {
      if (!set.has(i) && Math.abs(i - atual) > 8 && p.canvas) {
        p.canvas.remove(); p.canvas = null; p.escala = 0;
      }
    });
  }

  async _renderizar(i) {
    const p = this.paginas[i];
    if (!p || !p.pag) return;
    const dpr = window.devicePixelRatio || 1;
    if (p.canvas && p.escala === this.escala && p.versao === this.versao) return;
    if (p.tarefa) { if (p.tarefaEscala === this.escala && p.tarefaVersao === this.versao) return; p.tarefa.cancel(); }
    let fator = this.escala * dpr;
    const px = p.w * p.h * fator * fator;
    if (px > MAX_PIXELS) fator *= Math.sqrt(MAX_PIXELS / px);
    const vp = p.pag.getViewport({ scale: fator });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(vp.width);
    canvas.height = Math.ceil(vp.height);
    const escala = this.escala, versao = this.versao;
    const tarefa = p.pag.render({ canvasContext: canvas.getContext('2d', { alpha: false }), viewport: vp, canvas });
    p.tarefa = tarefa; p.tarefaEscala = escala; p.tarefaVersao = versao;
    try {
      await tarefa.promise;
    } catch (e) {
      if (p.tarefa === tarefa) p.tarefa = null;
      return;
    }
    if (p.tarefa === tarefa) p.tarefa = null;
    if (this.paginas[i] !== p || versao !== this.versao) return;
    if (p.canvas) p.canvas.replaceWith(canvas); else p.div.prepend(canvas);
    p.canvas = canvas; p.escala = escala; p.versao = versao;
  }

  _aoRolar() {
    if (this._rafRolar) return;
    this._rafRolar = requestAnimationFrame(() => {
      this._rafRolar = null;
      this._renderizarVisiveis();
      this._atualizarIndicador(true);
      this.app.salvarSessaoDepois();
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

  _teclado(e) {
    if (e.ctrlKey || e.metaKey || e.altKey || !this.paginas.length) return;
    const r = this.rolagem, h = r.clientHeight;
    const passo = { ArrowDown: 70, ArrowUp: -70, PageDown: h * 0.9, PageUp: -h * 0.9, ' ': e.shiftKey ? -h * 0.9 : h * 0.9 }[e.key];
    if (passo !== undefined) { r.scrollBy({ top: passo, behavior: Math.abs(passo) > 100 ? 'smooth' : 'auto' }); e.preventDefault(); return; }
    if (e.key === 'g' || e.key === 'G') { this.focarPagina(); e.preventDefault(); return; }
    if (e.key === 'Home') { r.scrollTo({ top: 0 }); e.preventDefault(); }
    else if (e.key === 'End') { r.scrollTo({ top: r.scrollHeight }); e.preventDefault(); }
    else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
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
    this.rolagem.scrollTop = (cy - MARGEM) * f + MARGEM - ay;
    this.rolagem.scrollLeft = Math.max(0, cx * f - ax);
    // prévia imediata com o desenho antigo esticado; o novo vem logo depois
    clearTimeout(this._tZoom);
    this._tZoom = setTimeout(() => this._renderizarVisiveis(), 140);
    this.app.salvarSessaoDepois();
  }

  zoomEm(fator, x, y) { this.definirZoom(this.escala * fator, { x, y }); }

  _roda(e) {
    if (!e.ctrlKey) return;
    e.preventDefault();
    this.zoomEm(Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0022)), e.clientX, e.clientY);
  }

  // ------------------------------------------------------------ SyncTeX
  _cliques() {
    let ini = null;
    this.cont.addEventListener('mousedown', (e) => { if (e.button === 0) ini = { x: e.clientX, y: e.clientY }; });
    const tratar = (e, tipo) => {
      const pag = e.target.closest('.pagina');
      if (!pag || !this.raiz) return;
      // na revisão o clique só leva ao código depois de "Clicável" (e sem ferramenta escolhida)
      if (this.raiz === '::revisao' && !this.app.revisao?.podeClicar()) return;
      if (ini && Math.hypot(e.clientX - ini.x, e.clientY - ini.y) > 4) return;
      const modo = this.cfg.clique_pdf || 'simples';
      if (modo === 'simples' && tipo !== 'click') return;
      if (modo === 'duplo' && tipo !== 'dblclick') return;
      if (modo === 'ctrl' && !(tipo === 'click' && (e.ctrlKey || e.metaKey))) return;
      const r = pag.getBoundingClientRect();
      const x = (e.clientX - r.left) / this.escala, y = (e.clientY - r.top) / this.escala;
      const onda = el('<div class="onda"></div>');
      onda.style.left = (e.clientX - r.left) + 'px';
      onda.style.top = (e.clientY - r.top) + 'px';
      pag.append(onda);
      setTimeout(() => onda.remove(), 650);
      if (this.raiz === '::revisao') this.app.sincronizarRevisao(+pag.dataset.i + 1, x, y);
      else this.app.sincronizarParaCodigo(this.raiz, +pag.dataset.i + 1, x, y);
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
    this.rolagem.scrollTo({ top: y, behavior: Math.abs(this.rolagem.scrollTop - y) < 3000 ? 'smooth' : 'auto' });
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
    this.rolagem.scrollTo({ top: p.div.offsetTop - MARGEM, behavior: longe ? 'auto' : 'smooth' });
  }

  // ------------------------------------------------------------ estado
  posicao() { return { topo: this._pendente ? this._pendente.topo : this.rolagem.scrollTop, zoom: this.zoom }; }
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
        if (p) this.rolagem.scrollTop = p.div.offsetTop - MARGEM;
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
}
