// Revisão: uma cópia fixa do PDF (não muda ao compilar) para ler de uma vez e marcar tudo o que precisa mudar,
// sem parar para editar. Ferramentas: caneta, marca-texto, texto, nota (post-it) e apagar. Depois de revisar,
// "Clicável" liga o clique na revisão ao código LaTeX (SyncTeX da própria cópia). "Salvar PDF" grava um PDF com
// anotações de verdade (e, se ligado nas configurações, uma página final listando as notas).
// Coordenadas guardadas em pontos do PDF (origem embaixo à esquerda); a página começa em 0.
import { $, $$, el, esc, avisar, confirmar, menu, debounce } from './ui.js';
import { rpc } from './ponte.js';
import { icone } from './icones.js';

const CORES = {
  caneta: [['#e5484d', 'Vermelho'], ['#2f6feb', 'Azul'], ['#2da44e', 'Verde'], ['#1f2328', 'Preto']],
  marca: [['#ffd43b', 'Amarelo'], ['#8ce99a', 'Verde'], ['#faa2c1', 'Rosa'], ['#74c0fc', 'Azul']],
  texto: [['#e5484d', 'Vermelho'], ['#2f6feb', 'Azul'], ['#2da44e', 'Verde'], ['#1f2328', 'Preto']],
};
const FERRAMENTAS = [
  ['caneta', 'caneta', 'Caneta', 'Escrever à mão com o mouse'],
  ['marca', 'marcaTexto', 'Marca-texto', 'Arraste sobre um trecho para deixá-lo colorido'],
  ['texto', 'texto', 'Texto', 'Clique onde quer escrever'],
  ['nota', 'nota', 'Nota', 'Clique para colar um post-it com um comentário'],
  ['apagar', 'borracha', 'Apagar', 'Clique numa marca para apagá-la'],
];
const TAM_NOTA = 20, TAM_TEXTO = 11, LARG_CANETA = 1.6;
const novoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

export class Revisao {
  constructor(app) {
    this.app = app;
    this.info = { existe: false };
    this.itens = [];
    this.ferramenta = null;
    this.cor = { caneta: CORES.caneta[0][0], marca: CORES.marca[0][0], texto: CORES.texto[0][0] };
    this.historico = [];
    this.clicavel = false;
    this.notaAberta = null;
    this.textos = new Map();          // página → itens de texto (para o marca-texto grudar nas palavras)
    this.persistirDepois = debounce(() => this._persistir(), 500);
    this._barra();
    $('#pdf-rolagem').addEventListener('keydown', (e) => this._teclas(e));
  }

  get visor() { return this.app.visor; }
  get ativa() { return this.visor.raiz === '::revisao'; }
  podeClicar() { return this.clicavel && !this.ferramenta; }

  async carregarInfo() {
    this.info = await rpc('revisao').catch(() => ({ existe: false }));
    this.itens = this.info.itens || [];
    this.clicavel = !!this.info.clicavel;
    this.historico = [];
    this.textos.clear();
    this._atualizarBarra();
    return this.info;
  }

  // ------------------------------------------------------------ criar / recomeçar / excluir
  async criar() {
    if (!this.app.projeto) return false;
    try {
      this.info = await rpc('revisao_criar', { raiz: this.app.raizAtiva || this.app.projeto.principal });
    } catch (e) { avisar(e.message, 'aviso'); return false; }
    this.itens = []; this.clicavel = false; this.historico = []; this.textos.clear();
    this._atualizarBarra();
    avisar('Cópia de revisão criada. Ela não muda quando você compila: leia tudo de uma vez e marque o que precisa mudar.', 'ok', { tempo: 6500 });
    return true;
  }

  async recomecar() {
    const ok = await confirmar('Recomeçar a revisão?', 'A cópia de revisão passa a ser o PDF compilado agora, e <b>todas as marcas desta revisão são apagadas</b>. O PDF de revisão que você já salvou continua na pasta.', { sim: 'Recomeçar', perigo: true });
    if (!ok) return;
    if (await this.criar()) this.app.mostrarRevisao({ recarregar: true });
  }

  async excluir() {
    const ok = await confirmar('Excluir a revisão?', 'A cópia de revisão e as marcas dela são apagadas. O PDF de revisão que você já salvou continua na pasta.', { sim: 'Excluir', perigo: true });
    if (!ok) return;
    await rpc('revisao_excluir').catch(() => {});
    this.info = { existe: false }; this.itens = [];
    this.app.mostrarFonte('compilado');
    this.app.abas.render();
  }

  // ------------------------------------------------------------ barra de ferramentas
  _barra() {
    const b = $('#rev-barra');
    b.innerHTML = `<span class="rev-selo" title="">${icone('revisao')}Revisão</span>
      <div class="rev-ferramentas">${FERRAMENTAS.map(([f, ic, nome, dica]) => `<button class="rev-ferr" data-f="${f}" title="${esc(dica)}">${icone(ic)}<span>${nome}</span></button>`).join('')}</div>
      <div class="rev-cores"></div>
      <button class="bt-mini" id="bt-rev-desfazer" title="Desfazer (Ctrl+Z)">${icone('desfazer')}</button>
      <span class="esp"></span>
      <button class="rev-ferr" id="bt-rev-clicavel">${icone('clicavel')}<span>Clicável</span></button>
      <button class="botao primario" id="bt-rev-salvar">${icone('salvar')}Salvar PDF</button>
      <button class="bt-mini" id="bt-rev-mais" title="Mais opções da revisão">${icone('maisOpcoes')}</button>`;
    $$('.rev-ferr[data-f]', b).forEach((bt) => { bt.onclick = () => this.escolher(this.ferramenta === bt.dataset.f ? null : bt.dataset.f); });
    $('#bt-rev-desfazer').onclick = () => this.desfazer();
    $('#bt-rev-clicavel').onclick = () => this.alternarClicavel();
    $('#bt-rev-salvar').onclick = () => this.salvarPdf();
    $('#bt-rev-mais').onclick = (e) => {
      const r = e.currentTarget.getBoundingClientRect();
      menu(r.right - 260, r.bottom + 4, [
        { texto: 'Recomeçar com o PDF compilado agora', icone: 'atualizar', acao: () => this.recomecar() },
        { texto: 'Apagar todas as marcas', icone: 'borracha', acao: () => this.apagarTudo() },
        '-',
        { texto: 'Excluir a revisão', icone: 'lixeira', perigo: true, acao: () => this.excluir() },
      ]);
    };
    // mousedown nos botões não tira o foco do PDF (as setas continuam rolando)
    b.addEventListener('mousedown', (e) => { if (e.target.closest('button') && e.button === 0) e.preventDefault(); });
  }

  _atualizarBarra() {
    const b = $('#rev-barra');
    $$('.rev-ferr[data-f]', b).forEach((bt) => bt.classList.toggle('ligado', bt.dataset.f === this.ferramenta));
    const cores = $('.rev-cores', b);
    const lista = CORES[this.ferramenta];
    cores.innerHTML = '';
    cores.classList.toggle('oculto', !lista);
    for (const [c, nome] of lista || []) {
      const bt = el(`<button class="rev-cor${this.cor[this.ferramenta] === c ? ' escolhida' : ''}" title="${nome}" style="--c:${c}"></button>`);
      bt.onclick = () => { this.cor[this.ferramenta] = c; this._atualizarBarra(); };
      cores.append(bt);
    }
    $('#bt-rev-desfazer').disabled = !this.historico.length;
    const cl = $('#bt-rev-clicavel');
    cl.classList.toggle('ligado', this.clicavel);
    cl.title = this.clicavel ? 'Clicável: um clique na revisão leva ao código LaTeX (clique para desligar)'
      : 'Tornar clicável: depois de revisar tudo, um clique na revisão leva ao trecho no código LaTeX';
    const quando = this.info.criada ? new Date(this.info.criada * 1000).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
    $('.rev-selo', b).title = `Cópia fixa do PDF${quando ? ' de ' + quando : ''}: não muda quando o projeto compila.`;
    $('#bt-pdf-revisao').title = this.info.existe ? 'Abrir a revisão (cópia fixa do PDF, com as suas marcas)' : 'Revisar: criar uma cópia fixa deste PDF para ler de uma vez e marcar o que precisa mudar';
    const pags = $('#pdf-paginas');
    pags.dataset.ferramenta = this.ferramenta || '';
    pags.classList.toggle('rev-clicavel', this.ativa && this.podeClicar());
  }

  escolher(f) {
    this.ferramenta = f;
    this._fecharNota();
    this._atualizarBarra();
    this.visor.focar();
  }

  async alternarClicavel() {
    this.clicavel = !this.clicavel;
    if (this.clicavel) {
      this.ferramenta = null;
      if (this.app.layout === 'abas') this.app.definirLayout('lado');      // código e revisão lado a lado
      avisar('Agora um clique na revisão leva ao trecho no código. Código e revisão ficaram lado a lado.', 'ok', { tempo: 5000 });
    }
    this._atualizarBarra();
    this.persistirDepois();
  }

  // ------------------------------------------------------------ histórico e gravação
  _mudar(fn) {
    this.historico.push(JSON.stringify(this.itens));
    if (this.historico.length > 120) this.historico.shift();
    fn();
    this.app.registrarAtividade();      // marcar a revisão é trabalho no projeto
    this.desenhar();
    this._atualizarBarra();
    this.app.abas.render();          // a aba da revisão mostra quantas marcas há
    this.persistirDepois();
  }

  desfazer() {
    if (!this.historico.length) return;
    this.itens = JSON.parse(this.historico.pop());
    this._fecharNota();
    this.desenhar();
    this._atualizarBarra();
    this.persistirDepois();
  }

  async apagarTudo() {
    if (!this.itens.length) return;
    const ok = await confirmar('Apagar todas as marcas?', `As ${this.itens.length} marcas desta revisão somem (Ctrl+Z desfaz).`, { sim: 'Apagar', perigo: true });
    if (ok) this._mudar(() => { this.itens = []; });
  }

  async _persistir() {
    if (!this.info.existe) return;
    await rpc('revisao_anotacoes', { itens: this.itens, clicavel: this.clicavel }).catch((e) => avisar('Não consegui guardar as marcas: ' + e.message, 'erro'));
  }

  async salvarPdf() {
    this._fecharNota();
    document.activeElement?.blur?.();
    const bt = $('#bt-rev-salvar');
    bt.disabled = true;
    try {
      await this._persistir();
      const r = await rpc('revisao_salvar');
      avisar(`Revisão salva em "${r.c}"${r.paginas_resumo ? ', com uma página final listando as notas' : ''}. Clique para ver na pasta.`, 'ok',
        { tempo: 7000, clique: () => rpc('mostrar_na_pasta', { c: r.c }) });
    } catch (e) { avisar('Não consegui salvar o PDF: ' + e.message, 'erro', { tempo: 8000 }); }
    bt.disabled = false;
  }

  _teclas(e) {
    if (!this.ativa) return;
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); e.stopPropagation(); this.desfazer(); }
    else if (e.key === 'Escape' && (this.ferramenta || this.notaAberta)) { e.preventDefault(); this._fecharNota(); this.escolher(null); }
  }

  // ------------------------------------------------------------ geometria
  _vp(i) {
    const p = this.visor.paginas[i];
    if (!p) return null;
    if (!p.vp1 || p.vp1Pag !== p.pag) { p.vp1 = p.pag.getViewport({ scale: 1 }); p.vp1Pag = p.pag; }
    return p.vp1;
  }

  _paraPdf(i, ev, camada) {
    const vp = this._vp(i), r = camada.getBoundingClientRect();
    const [x, y] = vp.convertToPdfPoint((ev.clientX - r.left) / r.width * vp.width, (ev.clientY - r.top) / r.height * vp.height);
    return [Math.round(x * 100) / 100, Math.round(y * 100) / 100];
  }

  _naTela(i, x, y) { return this._vp(i).convertToViewportPoint(x, y); }

  // retângulo do PDF ([x0, y0, x1, y1]) → caixa na tela (unidades do viewBox)
  _caixa(i, [x0, y0, x1, y1]) {
    const [a, b] = this._naTela(i, x0, y0), [c, d] = this._naTela(i, x1, y1);
    return { x: Math.min(a, c), y: Math.min(b, d), w: Math.abs(c - a), h: Math.abs(d - b) };
  }

  // ------------------------------------------------------------ texto da página (para o marca-texto)
  async _textoDaPagina(i) {
    if (this.textos.has(i)) return this.textos.get(i);
    const p = this.visor.paginas[i];
    const prom = p.pag.getTextContent().then((tc) => tc.items.filter((it) => it.str && it.str.trim() !== '' || it.str === ' ').map((it) => {
      const [, , c, d, e, f] = it.transform;
      const fs = Math.hypot(c, d) || it.height || 10;
      return { s: it.str, x0: e, x1: e + (it.width || fs * 0.5 * it.str.length), base: f, fs, eol: !!it.hasEOL };
    }).filter((t) => t.s.length)).catch(() => []);
    this.textos.set(i, prom);
    return prom;
  }

  _posicaoTexto(itens, [x, y]) {
    let melhor = null, nota = Infinity;
    itens.forEach((t, k) => {
      const dy = y < t.base - 0.25 * t.fs ? t.base - 0.25 * t.fs - y : y > t.base + 0.8 * t.fs ? y - t.base - 0.8 * t.fs : 0;
      const dx = x < t.x0 ? t.x0 - x : x > t.x1 ? x - t.x1 : 0;
      const n = dy * 3 + dx;
      if (n < nota) { nota = n; melhor = k; }
    });
    if (melhor === null || nota > 24) return null;
    const t = itens[melhor];
    const c = Math.max(0, Math.min(t.s.length, Math.round((x - t.x0) / Math.max(0.01, t.x1 - t.x0) * t.s.length)));
    return { k: melhor, c };
  }

  _selecao(itens, a, b) {
    if (a.k > b.k || (a.k === b.k && a.c > b.c)) [a, b] = [b, a];
    // gruda em palavras inteiras: começa no início da palavra e termina no fim dela
    a = { ...a }; b = { ...b };
    while (a.c > 0 && /\S/.test(itens[a.k].s[a.c - 1])) a.c--;
    while (b.c < itens[b.k].s.length && /\S/.test(itens[b.k].s[b.c])) b.c++;
    const linhas = [];
    let texto = '';
    for (let k = a.k; k <= b.k; k++) {
      const t = itens[k];
      const c0 = k === a.k ? a.c : 0, c1 = k === b.k ? b.c : t.s.length;
      if (c1 <= c0) continue;
      const larg = (t.x1 - t.x0) / t.s.length;
      const r = [t.x0 + larg * c0, t.base - 0.22 * t.fs, t.x0 + larg * c1, t.base + 0.8 * t.fs];
      const ult = linhas[linhas.length - 1];
      if (ult && Math.abs(ult.base - t.base) < 0.35 * t.fs && r[0] >= ult.r[0] - 1) {
        if (r[0] - ult.r[2] > 0.15 * t.fs && !texto.endsWith(' ')) texto += ' ';
        ult.r = [Math.min(ult.r[0], r[0]), Math.min(ult.r[1], r[1]), Math.max(ult.r[2], r[2]), Math.max(ult.r[3], r[3])];
      } else {
        if (texto && !texto.endsWith(' ')) texto += ' ';
        linhas.push({ base: t.base, r });
      }
      texto += t.s.slice(c0, c1);
    }
    return { quads: linhas.map((l) => l.r.map((v) => Math.round(v * 100) / 100)), texto: texto.replace(/\s+/g, ' ').trim() };
  }

  // ------------------------------------------------------------ desenho das marcas
  aoMudarPaginas() {
    const ativa = this.ativa;
    $('#lado-pdf').classList.toggle('modo-revisao', ativa);
    if (!ativa) { $$('#pdf-paginas .rev-camada').forEach((c) => c.remove()); this.notaAberta = null; }
    else this.desenhar();
    this._atualizarBarra();
  }

  desenhar() {
    if (!this.ativa) return;
    clearTimeout(this._tTexto);
    this._tTexto = setTimeout(() => { if (this.ativa) this.visor._visiveis().forEach((k) => this.visor.paginas[k]?.pag && this._textoDaPagina(k)); }, 300);
    this.visor.paginas.forEach((p, i) => {
      if (!p.pag) return;
      let cam = p.div.querySelector('.rev-camada');
      if (!cam) {
        cam = el('<div class="rev-camada"><svg class="rev-svg" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="none"></svg><div class="rev-html"></div></div>');
        p.div.append(cam);
        this._eventos(cam, i);
      }
      const vp = this._vp(i);
      const svg = cam.querySelector('svg'), html = cam.querySelector('.rev-html');
      svg.setAttribute('viewBox', `0 0 ${vp.width} ${vp.height}`);
      let s = '';
      html.innerHTML = '';
      for (const it of this.itens) {
        if (it.pagina !== i) continue;
        if (it.tipo === 'marca') {
          s += `<g class="rev-item rev-marca" data-id="${it.id}" fill="${it.cor}">${it.quads.map((q) => { const c = this._caixa(i, q); return `<rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" rx="1"/>`; }).join('')}<title>${esc(it.texto || 'Trecho marcado')}</title></g>`;
        } else if (it.tipo === 'caneta') {
          const pts = it.pontos.map(([x, y]) => this._naTela(i, x, y).map((v) => v.toFixed(2)).join(',')).join(' ');
          s += `<g class="rev-item rev-caneta" data-id="${it.id}"><polyline points="${pts}" stroke="${it.cor}" stroke-width="${it.largura}" fill="none" stroke-linecap="round" stroke-linejoin="round"/><polyline class="rev-alvo" points="${pts}" stroke-width="${Math.max(8, it.largura * 4)}" fill="none"/></g>`;
        } else if (it.tipo === 'texto') {
          const [vx, vy] = this._naTela(i, it.x, it.y);
          const t = el(`<div class="rev-item rev-texto" data-id="${it.id}" style="left:${vx / vp.width * 100}%;top:${vy / vp.height * 100}%;color:${it.cor};font-size:calc(var(--esc) * ${it.tamanho}px)"></div>`);
          t.textContent = it.texto;
          html.append(t);
        } else if (it.tipo === 'nota') {
          const [vx, vy] = this._naTela(i, it.x, it.y);
          const n = el(`<div class="rev-item rev-nota${this.notaAberta === it.id ? ' aberta' : ''}" data-id="${it.id}" style="left:${vx / vp.width * 100}%;top:${vy / vp.height * 100}%" title="${esc(it.texto)}"><span class="rev-postit"></span></div>`);
          html.append(n);
          if (this.notaAberta === it.id) this._popupNota(n, it);
        }
      }
      svg.innerHTML = s;
      p.div.classList.toggle('com-nota-aberta', !!this.notaAberta && this.itens.some((it) => it.id === this.notaAberta && it.pagina === i));
    });
  }

  // ------------------------------------------------------------ interação
  _eventos(cam, i) {
    cam.addEventListener('pointerdown', (e) => this._pointerdown(e, cam, i));
    cam.addEventListener('click', (e) => {
      const alvo = e.target.closest('.rev-item');
      if (!alvo) return;
      const it = this.itens.find((x) => x.id === alvo.dataset.id);
      if (!it) return;
      if (this.ferramenta === 'apagar') { e.stopPropagation(); this._mudar(() => { this.itens = this.itens.filter((x) => x !== it); }); return; }
      if (it.tipo === 'nota' && !e.target.closest('.rev-popup')) { e.stopPropagation(); this._abrirNota(it.id); }
      else if (it.tipo === 'texto' && this.ferramenta === 'texto') { e.stopPropagation(); this._editarTexto(alvo, it, i); }
    });
  }

  _pointerdown(e, cam, i) {
    if (e.button !== 0 || !this.ferramenta || this.ferramenta === 'apagar') return;
    if (e.target.closest('.rev-nota, .rev-texto[contenteditable], .rev-popup')) return;
    if (e.target.closest('.rev-texto') && this.ferramenta === 'texto') return;      // o clique edita o texto
    e.preventDefault();
    e.stopPropagation();
    const ponto = this._paraPdf(i, e, cam);
    const f = this.ferramenta;
    if (f === 'texto') { this._novoTexto(cam, i, ponto); return; }
    if (f === 'nota') {
      const it = { id: novoId(), tipo: 'nota', pagina: i, x: ponto[0] - TAM_NOTA / 2, y: ponto[1] + TAM_NOTA / 2, texto: '' };
      this._mudar(() => this.itens.push(it));
      this._abrirNota(it.id, true);
      return;
    }
    cam.setPointerCapture(e.pointerId);
    const svg = cam.querySelector('svg');
    const ns = 'http://www.w3.org/2000/svg';
    let mover, soltar;
    if (f === 'caneta') {
      const pts = [ponto];
      const linha = document.createElementNS(ns, 'polyline');
      Object.entries({ stroke: this.cor.caneta, 'stroke-width': LARG_CANETA, fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }).forEach(([k, v]) => linha.setAttribute(k, v));
      svg.append(linha);
      const tela = () => pts.map(([x, y]) => this._naTela(i, x, y).join(',')).join(' ');
      mover = (ev) => {
        const q = this._paraPdf(i, ev, cam), u = pts[pts.length - 1];
        if (Math.hypot(q[0] - u[0], q[1] - u[1]) < 0.6) return;
        pts.push(q);
        linha.setAttribute('points', tela());
      };
      soltar = () => {
        linha.remove();
        const simples = simplificar(pts, 0.35);
        if (simples.length < 2) simples.push([simples[0][0] + 0.5, simples[0][1]]);      // um clique vira um pontinho
        this._mudar(() => this.itens.push({ id: novoId(), tipo: 'caneta', pagina: i, cor: this.cor.caneta, largura: LARG_CANETA, pontos: simples }));
      };
    } else if (f === 'marca') {
      // os eventos entram já; o trecho é calculado quando o texto da página chegar (arraste rápido não se perde)
      let textos = null, ini = null, ultimo = ponto, pronto = false, solto = false, atual = null;
      const g = document.createElementNS(ns, 'g');
      g.setAttribute('fill', this.cor.marca);
      g.setAttribute('class', 'rev-marca rev-previa');
      svg.append(g);
      const desenhar = (quads) => { g.innerHTML = quads.map((q) => { const c = this._caixa(i, q); return `<rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" rx="1"/>`; }).join(''); };
      const calcular = () => {
        if (!pronto) return;
        const q = ultimo;
        if (ini) atual = this._selecao(textos, ini, this._posicaoTexto(textos, q) || ini);
        else atual = { quads: [[Math.min(ponto[0], q[0]), Math.min(ponto[1], q[1]), Math.max(ponto[0], q[0]), Math.max(ponto[1], q[1])]], texto: '' };   // longe do texto: um retângulo
        desenhar(atual.quads);
      };
      const concluir = () => {
        calcular();
        g.remove();
        if (!atual || !atual.quads.length) return;
        const [q] = atual.quads;
        if (!ini && (q[2] - q[0] < 3 || q[3] - q[1] < 3)) return;
        const sel = atual;
        this._mudar(() => this.itens.push({ id: novoId(), tipo: 'marca', pagina: i, cor: this.cor.marca, quads: sel.quads, texto: sel.texto }));
      };
      this._textoDaPagina(i).then((t) => { textos = t; ini = this._posicaoTexto(t, ponto); pronto = true; if (solto) concluir(); else calcular(); });
      mover = (ev) => { ultimo = this._paraPdf(i, ev, cam); calcular(); };
      soltar = () => { solto = true; if (pronto) concluir(); };
    }
    const fim = () => { cam.removeEventListener('pointermove', mover); cam.removeEventListener('pointerup', fim); cam.removeEventListener('pointercancel', fim); soltar(); };
    cam.addEventListener('pointermove', mover);
    cam.addEventListener('pointerup', fim);
    cam.addEventListener('pointercancel', fim);
  }

  // ------------------------------------------------------------ texto escrito em cima
  _novoTexto(cam, i, [x, y]) {
    const it = { id: novoId(), tipo: 'texto', pagina: i, cor: this.cor.texto, tamanho: TAM_TEXTO, x, y: y + TAM_TEXTO * 0.6, largura: 60, altura: 14, texto: '' };
    const vp = this._vp(i);
    const [vx, vy] = this._naTela(i, it.x, it.y);
    const t = el(`<div class="rev-item rev-texto" data-id="${it.id}" style="left:${vx / vp.width * 100}%;top:${vy / vp.height * 100}%;color:${it.cor};font-size:calc(var(--esc) * ${it.tamanho}px)"></div>`);
    cam.querySelector('.rev-html').append(t);
    this._editarTexto(t, it, i, true);
  }

  _editarTexto(t, it, i, novo = false) {
    t.contentEditable = 'plaintext-only';
    t.spellcheck = true;
    t.focus();
    const sel = getSelection();
    sel.selectAllChildren(t);
    sel.collapseToEnd();
    t.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); t.blur(); }
    });
    t.addEventListener('pointerdown', (e) => e.stopPropagation());
    t.addEventListener('blur', () => {
      const texto = t.innerText.replace(/\n+$/, '');
      const esc = parseFloat(getComputedStyle($('#pdf-paginas')).getPropertyValue('--esc')) || this.visor.escala || 1;
      const largura = Math.max(8, t.offsetWidth / esc), altura = Math.max(8, t.offsetHeight / esc);
      t.contentEditable = 'false';
      if (novo) {
        if (texto.trim()) this._mudar(() => this.itens.push({ ...it, texto, largura, altura }));
        else t.remove();
      } else if (texto !== it.texto) {
        this._mudar(() => {
          const alvo = this.itens.find((x) => x.id === it.id);
          if (!texto.trim()) this.itens = this.itens.filter((x) => x.id !== it.id);
          else Object.assign(alvo, { texto, largura, altura });
        });
      }
    }, { once: true });
  }

  // ------------------------------------------------------------ notas (post-it)
  _abrirNota(id, novo = false) {
    this.notaAberta = this.notaAberta === id && !novo ? null : id;
    this._notaNova = novo ? id : null;
    this.desenhar();
  }

  _fecharNota() {
    if (!this.notaAberta) return;
    const id = this.notaAberta;
    this.notaAberta = null;
    const it = this.itens.find((x) => x.id === id);
    if (it && !it.texto.trim()) this.itens = this.itens.filter((x) => x.id !== id);     // nota vazia não fica
    this.desenhar();
    this.persistirDepois();
  }

  _popupNota(n, it) {
    const p = el(`<div class="rev-popup"><textarea placeholder="Escreva o comentário…" spellcheck="true"></textarea>
      <div class="rev-popup-pe"><button class="bt-mini" title="Apagar esta nota">${icone('lixeira')}</button><span class="esp"></span><button class="botao">Pronto</button></div></div>`);
    const area = $('textarea', p);
    area.value = it.texto;
    let antes = it.texto;
    area.addEventListener('input', () => { it.texto = area.value; this.persistirDepois(); n.title = area.value; this.app.registrarAtividade(); });
    area.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); this._fecharNota(); } });
    area.addEventListener('focus', () => { antes = it.texto; });
    area.addEventListener('blur', () => { if (it.texto !== antes) { this.historico.push(JSON.stringify(this.itens.map((x) => (x.id === it.id ? { ...x, texto: antes } : x)))); this._atualizarBarra(); } });
    p.addEventListener('pointerdown', (e) => e.stopPropagation());
    p.addEventListener('click', (e) => e.stopPropagation());
    $('.rev-popup-pe .bt-mini', p).onclick = () => { this.notaAberta = null; this._mudar(() => { this.itens = this.itens.filter((x) => x.id !== it.id); }); };
    $('.rev-popup-pe .botao', p).onclick = () => this._fecharNota();
    n.append(p);
    // abre para o lado que cabe na página
    requestAnimationFrame(() => {
      const pg = n.closest('.pagina').getBoundingClientRect(), r = p.getBoundingClientRect();
      if (r.right > pg.right + 4) p.classList.add('esquerda');
      if (this._notaNova === it.id || !it.texto) area.focus();
    });
  }
}

// Ramer–Douglas–Peucker: tira pontos quase alinhados do traço da caneta
function simplificar(pts, eps) {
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
