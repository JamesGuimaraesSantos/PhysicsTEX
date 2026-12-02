// Abas no estilo do Code OSS: prévia (itálico) com um clique, fixa com duplo clique ou ao editar,
// arrastar para reordenar, botão do meio fecha, ponto quando há alterações não salvas.
import { iconeArquivo, icone } from './icones.js';
import { $, el, esc, menu, nomeDe, pastaDe, avisar } from './ui.js';
import { rpc } from './ponte.js';

export const ROTULOS_ESPECIAIS = { '::registro': 'Registro da compilação' };

export class Abas {
  constructor(app) {
    this.app = app;
    this.lista = [];          // {c, previa}
    this.ativa = null;
    this.el = $('#abas .lista-abas');
    this.el.addEventListener('wheel', (e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { this.el.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
    this.el.addEventListener('scroll', () => this._setas(), { passive: true });
    $('#bt-abas-ant')?.addEventListener('click', () => this._rolar(-1));
    $('#bt-abas-prox')?.addEventListener('click', () => this._rolar(1));
    const ro = new ResizeObserver(() => requestAnimationFrame(() => this._setas()));
    ro.observe(this.el);
    if ($('#abas')) ro.observe($('#abas'));
    this._arrastar();
  }

  _rolar(dir) {
    this.el.scrollBy({ left: dir * Math.max(120, this.el.clientWidth * 0.75), behavior: 'smooth' });
  }

  _setas() {
    const ant = $('#bt-abas-ant'), prox = $('#bt-abas-prox');
    if (!ant || !prox) return;
    const sobra = this.el.scrollWidth - this.el.clientWidth > 2;
    ant.classList.toggle('oculto', !sobra);
    prox.classList.toggle('oculto', !sobra);
    ant.disabled = this.el.scrollLeft <= 1;
    prox.disabled = this.el.scrollLeft >= this.el.scrollWidth - this.el.clientWidth - 1;
  }

  tem(c) { return this.lista.some((a) => a.c === c); }

  abrir(c, { previa = false } = {}) {
    const existente = this.lista.find((a) => a.c === c);
    if (existente) {
      if (!previa) existente.previa = false;
    } else {
      const velha = previa ? this.lista.find((a) => a.previa && !this.app.editor.doc(a.c)?.sujo) : null;
      const i = this.ativa ? this.lista.findIndex((a) => a.c === this.ativa) + 1 : this.lista.length;
      if (velha) {
        const j = this.lista.indexOf(velha);
        this.lista[j] = { c, previa: true };
        if (velha.c !== c) this.app.editor.fechar(velha.c);
      } else this.lista.splice(i || this.lista.length, 0, { c, previa });
    }
    this.ativa = c;
    this.render();
  }

  fixar(c) {
    const a = this.lista.find((x) => x.c === c);
    if (a && a.previa) { a.previa = false; this.render(); }
  }

  // devolve a aba que deve ficar ativa depois de fechar `c`
  remover(c) {
    const i = this.lista.findIndex((a) => a.c === c);
    if (i < 0) return this.ativa;
    this.lista.splice(i, 1);
    if (this.ativa === c) this.ativa = this.lista[Math.min(i, this.lista.length - 1)]?.c || null;
    this.render();
    return this.ativa;
  }

  renomear(de, para) {
    for (const a of this.lista) {
      if (a.c === de) a.c = para;
      else if (a.c.startsWith(de + '/')) a.c = para + a.c.slice(de.length);
    }
    if (this.ativa === de) this.ativa = para;
    else if (this.ativa?.startsWith(de + '/')) this.ativa = para + this.ativa.slice(de.length);
    this.render();
  }

  vizinha(passo) {
    const pdfs = this.comPdf ? ['::pdf'].concat(this.app.revisao?.disponivel ? ['::revisao'] : []) : [];
    const ids = pdfs.concat(this.lista.map((a) => a.c));
    if (!ids.length) return null;
    const atual = this.comPdf && this.app.verPdf ? (this.app.fontePdf === 'revisao' ? '::revisao' : '::pdf') : this.ativa;
    const i = ids.indexOf(atual);
    return ids[(i + passo + ids.length) % ids.length];
  }

  // as abas de PDF aparecem no modo abas; no lado a lado, só quando há revisão (para escolher o que vai do lado)
  get comPdf() { return !!this.app.projeto && (this.app.layout === 'abas' || !!this.app.revisao?.info.existe); }

  render() {
    const nomes = new Map();
    for (const a of this.lista) { const n = nomeDe(a.c); nomes.set(n, (nomes.get(n) || 0) + 1); }
    const probs = this.app.editor.problemas;
    this.el.innerHTML = '';
    if (this.comPdf) {
      // a aba do PDF: fica sempre na frente e não fecha
      const raiz = this.app.raizAtiva || this.app.projeto?.principal || 'main.tex';
      const nomePdf = nomeDe(raiz).replace(/\.tex$/i, '') + '.pdf';
      const est = this.app.estadoCompilacao?.estado;
      const estado = est === 'iniciada' || est === 'rodando' ? 'rodando' : est === 'erro' ? 'erro' : '';
      const emAbas = this.app.layout === 'abas', rev = this.app.fontePdf === 'revisao';
      const ligada = (eRev) => (emAbas ? this.app.verPdf && rev === eRev : rev === eRev) ? (emAbas ? ' ativa' : ' no-lado') : '';
      const aba = el(`<div class="aba aba-pdf${ligada(false)}" title="PDF de ${esc(raiz)}: muda a cada compilação (Ctrl+3)">
        ${iconeArquivo('x.pdf')}<span class="nome">${esc(nomePdf)}</span><span class="estado ${estado}"></span></div>`);
      aba.addEventListener('click', () => this.app.mostrarPdf());
      this.el.append(aba);
      if (this.app.revisao?.disponivel) {
        // a revisão: segunda aba de PDF, com cor própria para não confundir com o PDF compilado
        const n = this.app.revisao.itens.length;
        const r = el(`<div class="aba aba-revisao${ligada(true)}" title="Revisão: cópia fixa do PDF (não muda ao compilar)${n ? ` · ${n} marca${n > 1 ? 's' : ''}` : ''}">
          ${icone('revisao')}<span class="nome">Revisão</span>${n ? `<span class="contagem">${n}</span>` : ''}</div>`);
        r.addEventListener('click', () => this.app.mostrarRevisao());
        r.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          menu(e.clientX, e.clientY, [
            { texto: 'Recomeçar com o PDF compilado agora', icone: 'atualizar', acao: () => this.app.revisao.recomecar() },
            { texto: 'Excluir a revisão', icone: 'lixeira', perigo: true, acao: () => this.app.revisao.excluir() },
          ]);
        });
        this.el.append(r);
      }
    }
    for (const a of this.lista) {
      const doc = this.app.editor.doc(a.c);
      const especial = ROTULOS_ESPECIAIS[a.c];
      const nome = especial || nomeDe(a.c);
      const dica = !especial && nomes.get(nome) > 1 ? pastaDe(a.c) || './' : '';
      const temErro = (probs.get(a.c) || []).some((p) => p.tipo === 'erro');
      const aba = el(`<div class="aba${a.c === this.ativa && !(this.comPdf && this.app.verPdf) ? ' ativa' : ''}${a.previa ? ' previa' : ''}${doc?.sujo ? ' suja' : ''}${temErro ? ' erro' : ''}" data-c="${esc(a.c)}" draggable="true" title="${esc(especial || a.c)}">
        ${especial ? icone('registro') : iconeArquivo(nome, a.c === this.app.projeto?.principal)}
        <span class="nome">${esc(nome)}</span>${dica ? `<span class="dica">${esc(dica)}</span>` : ''}
        <button class="fecha" title="Fechar (Ctrl+W)">${icone('fechar')}</button></div>`);
      if (especial) aba.querySelector('.ic').style.cssText = 'width:16px;height:16px';
      aba.addEventListener('mousedown', (e) => {
        if (e.button === 1) { e.preventDefault(); this.app.fecharAba(a.c); }
      });
      aba.addEventListener('click', (e) => {
        if (e.target.closest('.fecha')) { this.app.fecharAba(a.c); return; }
        this.app.ativarAba(a.c);
      });
      aba.addEventListener('dblclick', (e) => { if (!e.target.closest('.fecha')) this.fixar(a.c); });
      aba.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        const i = this.lista.indexOf(a);
        menu(e.clientX, e.clientY, [
          { texto: 'Fechar', icone: 'fechar', atalho: 'Ctrl+W', acao: () => this.app.fecharAba(a.c) },
          { texto: 'Fechar as outras', acao: () => this.app.fecharVarias(this.lista.filter((x) => x !== a).map((x) => x.c)) },
          { texto: 'Fechar à direita', acao: () => this.app.fecharVarias(this.lista.slice(i + 1).map((x) => x.c)) },
          { texto: 'Fechar todas', acao: () => this.app.fecharVarias(this.lista.map((x) => x.c)) },
          '-',
          !especial ? { texto: 'Copiar caminho', icone: 'copiar', acao: () => { navigator.clipboard?.writeText(a.c); avisar('Caminho copiado.', 'ok', { tempo: 1500 }); } } : null,
          !especial ? { texto: 'Mostrar na árvore', icone: 'arquivos', acao: () => { this.app.mostrarPainel('arquivos'); this.app.arvore.revelar(a.c); } } : null,
          !especial ? { texto: 'Mostrar na pasta', icone: 'pastaAbrir', acao: () => rpc('mostrar_na_pasta', { c: a.c }) } : null,
        ]);
      });
      this.el.append(aba);
    }
    const ativa = this.el.querySelector('.aba.ativa');
    if (ativa) ativa.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    this.app.aoMudarAbas();
    requestAnimationFrame(() => this._setas());
  }

  _arrastar() {
    let origem = null;
    this.el.addEventListener('dragstart', (e) => {
      const aba = e.target.closest('.aba');
      if (!aba) return;
      origem = aba.dataset.c;
      aba.classList.add('arrastada');
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', origem);
    });
    this.el.addEventListener('dragover', (e) => {
      if (!origem) return;
      e.preventDefault();
      this.el.querySelectorAll('.solta-antes').forEach((x) => x.classList.remove('solta-antes'));
      const alvo = e.target.closest('.aba');
      if (alvo && alvo.dataset.c !== origem) alvo.classList.add('solta-antes');
    });
    this.el.addEventListener('drop', (e) => {
      e.preventDefault();
      const alvo = e.target.closest('.aba');
      if (!origem) return;
      const de = this.lista.findIndex((a) => a.c === origem);
      const item = this.lista.splice(de, 1)[0];
      let para = alvo ? this.lista.findIndex((a) => a.c === alvo.dataset.c) : this.lista.length;
      if (para < 0) para = this.lista.length;
      this.lista.splice(para, 0, item);
      origem = null;
      this.render();
      this.app.salvarSessaoDepois();
    });
    this.el.addEventListener('dragend', () => { origem = null; this.render(); });
  }
}
