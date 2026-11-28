// Árvore de arquivos do projeto: expandir, abrir, renomear, criar, excluir, arrastar para mover.
import { iconeArquivo, iconePasta, icone } from './icones.js';
import { $, $$, el, esc, menu, confirmar, avisar, nomeDe, pastaDe } from './ui.js';
import { rpc } from './ponte.js';

export class Arvore {
  constructor(app) {
    this.app = app;
    this.raiz = $('#arvore');
    this.dados = [];
    this.expandidas = new Set();
    this.limites = new Map();         // pasta -> limite de itens exibidos (evita travar o DOM em pastas com milhares de arquivos)
    this.selecionado = null;
    this.principal = null;
    this.marcas = new Map();          // c -> 'erro' | 'aviso'
    this.fonte = 13;
    this.raiz.tabIndex = 0;
    this.raiz.addEventListener('click', (e) => this._clique(e));
    this.raiz.addEventListener('dblclick', (e) => this._duploClique(e));
    this.raiz.addEventListener('contextmenu', (e) => this._menu(e));
    this.raiz.addEventListener('keydown', (e) => this._tecla(e));
    this._arrastar();
  }

  // Tamanho da letra/ícones: fixo ou 'auto' (cresce junto com a largura do painel).
  definirTamanho(tamanho, larguraPainel) {
    const f = tamanho === 'auto' || !tamanho
      ? Math.round(Math.max(13, Math.min(20, 13 + (larguraPainel - 260) / 38)) * 2) / 2
      : +tamanho;
    if (f === this.fonte) return;
    this.fonte = f;
    document.getElementById('painel').style.setProperty('--arvore-fonte', f + 'px');
    this.render();
  }

  get _recuo() { return Math.round(this.fonte * 1.08); }

  definir(dados, principal) {
    this.dados = dados || [];
    if (principal !== undefined) this.principal = principal;
    this.render();
  }

  // ------------------------------------------------------------ desenho
  render() {
    const frag = document.createDocumentFragment();
    const PASSO = 400;
    const visitar = (itens, base, nivel) => {
      const limite = this.limites.get(base) || PASSO;
      const corte = itens.length > limite ? itens.slice(0, limite) : itens;
      for (const it of corte) {
        const c = base ? base + '/' + it.n : it.n;
        const aberta = it.d && this.expandidas.has(c);
        const marca = this.marcas.get(c) || (it.d ? this._marcaPasta(c) : null);
        const no = el(`<div class="no ${it.d ? 'pasta' : 'arquivo'}${aberta ? ' expandido' : ''}${c === this.selecionado ? ' selecionado' : ''}${c === this.app.abas?.ativa ? ' aberto-agora' : ''}${marca ? ' ' + marca : ''}" data-c="${esc(c)}" data-pasta="${it.d ? 1 : 0}" draggable="true" style="padding-left:${8 + nivel * this._recuo}px" title="${esc(c)}">
          ${it.d ? `<span class="seta">${icone('setaDir')}</span>` : '<span class="seta"></span>'}
          ${it.d ? iconePasta(it.n, aberta) : iconeArquivo(it.n, c === this.principal)}
          <span class="nome">${esc(it.n)}</span>
          ${marca && !it.d ? '<span class="ponto"></span>' : ''}
        </div>`);
        for (let k = 0; k < nivel; k++) no.append(el(`<span class="guia" style="left:${8 + Math.round(this.fonte * 0.58) + k * this._recuo}px"></span>`));
        frag.append(no);
        if (aberta) visitar(it.f || [], c, nivel + 1);
      }
      if (itens.length > limite) {
        const resto = itens.length - limite;
        const mais = el(`<div class="no arquivo" style="padding-left:${8 + nivel * this._recuo}px;opacity:.75;font-style:italic" title="Mostrar mais arquivos desta pasta"><span class="seta"></span><span class="nome">Mostrar mais ${Math.min(resto, PASSO)} de ${resto} itens…</span></div>`);
        mais.onclick = (e) => { e.stopPropagation(); this.limites.set(base, limite + PASSO); this.render(); };
        frag.append(mais);
      }
    };
    visitar(this.dados, '', 0);
    this.raiz.innerHTML = '';
    if (!this.app.projeto) {
      this.raiz.append(el('<div class="vazio-vista">Nenhum projeto aberto.<br><button class="link" data-acao="proj">Ver projetos</button></div>'));
      $('[data-acao=proj]', this.raiz).onclick = () => this.app.mostrarPainel('projetos');
      return;
    }
    if (!this.dados.length) {
      this.raiz.append(el(`<div class="vazio-vista">Pasta vazia.<br><button class="link" data-acao="novo">Criar um arquivo</button></div>`));
      $('[data-acao=novo]', this.raiz).onclick = () => this.novo('', false);
    }
    this.raiz.append(frag);
  }

  _marcaPasta(c) {
    let r = null;
    for (const [k, v] of this.marcas) if (k.startsWith(c + '/')) { if (v === 'erro') return 'erro'; r = 'aviso'; }
    return r;
  }

  definirMarcas(problemas) {
    this.marcas = new Map();
    for (const p of problemas) {
      if (!p.arquivo || p.externo || p.tipo === 'caixa') continue;
      if (p.tipo === 'erro' || !this.marcas.has(p.arquivo)) this.marcas.set(p.arquivo, p.tipo);
    }
    this.render();
  }

  revelar(c) {
    if (!c || c.startsWith('::')) return;
    let p = pastaDe(c);
    while (p) { this.expandidas.add(p); p = pastaDe(p); }
    this.selecionado = c;
    this.render();
    const no = $(`.no[data-c="${CSS.escape(c)}"]`, this.raiz);
    if (no) no.scrollIntoView({ block: 'nearest' });
  }

  existe(c) {
    const partes = c.split('/');
    let itens = this.dados;
    for (const p of partes) {
      const it = (itens || []).find((i) => i.n === p);
      if (!it) return false;
      itens = it.f;
    }
    return true;
  }

  todos() {
    const r = [];
    const visitar = (itens, base) => { for (const it of itens) { const c = base ? base + '/' + it.n : it.n; if (it.d) visitar(it.f || [], c); else r.push(c); } };
    visitar(this.dados, '');
    return r;
  }

  recolherTudo() { this.expandidas.clear(); this.render(); }

  // ------------------------------------------------------------ interação
  _no(e) { return e.target.closest('.no'); }

  _clique(e) {
    const no = this._no(e);
    if (!no || e.target.closest('input')) return;
    const c = no.dataset.c;
    this.selecionado = c;
    if (no.dataset.pasta === '1') {
      this.expandidas.has(c) ? this.expandidas.delete(c) : this.expandidas.add(c);
      this.render();
      this.app.salvarSessaoDepois();
      return;
    }
    this.app.abrirArquivo(c, { previa: true, focar: false });
    this.render();
  }

  _duploClique(e) {
    const no = this._no(e);
    if (!no || no.dataset.pasta === '1') return;
    this.app.abrirArquivo(no.dataset.c, { previa: false, focar: true });
  }

  _tecla(e) {
    if (e.target.closest('input')) return;
    const nos = $$('.no', this.raiz);
    const i = nos.findIndex((n) => n.dataset.c === this.selecionado);
    const no = nos[i];
    const mover = (j) => { const n = nos[Math.max(0, Math.min(nos.length - 1, j))]; if (n) { this.selecionado = n.dataset.c; this.render(); $(`.no[data-c="${CSS.escape(this.selecionado)}"]`, this.raiz)?.scrollIntoView({ block: 'nearest' }); } };
    if (e.key === 'ArrowDown') { mover(i + 1); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { mover(i - 1); e.preventDefault(); }
    else if (e.key === 'ArrowRight' && no?.dataset.pasta === '1') { this.expandidas.add(no.dataset.c); this.render(); e.preventDefault(); }
    else if (e.key === 'ArrowLeft' && no) {
      if (no.dataset.pasta === '1' && this.expandidas.has(no.dataset.c)) { this.expandidas.delete(no.dataset.c); this.render(); }
      else if (pastaDe(no.dataset.c)) { this.selecionado = pastaDe(no.dataset.c); this.render(); }
      e.preventDefault();
    } else if (e.key === 'Enter' && no) {
      if (no.dataset.pasta === '1') { this.expandidas.has(no.dataset.c) ? this.expandidas.delete(no.dataset.c) : this.expandidas.add(no.dataset.c); this.render(); }
      else this.app.abrirArquivo(no.dataset.c, { previa: false, focar: true });
      e.preventDefault();
    } else if (e.key === 'F2' && no) { this.renomear(no.dataset.c); e.preventDefault(); }
    else if (e.key === 'Delete' && no) { this.excluir(no.dataset.c); e.preventDefault(); }
  }

  _menu(e) {
    e.preventDefault();
    const no = this._no(e);
    const c = no ? no.dataset.c : '';
    const pasta = no ? no.dataset.pasta === '1' : true;
    const base = pasta ? c : pastaDe(c);
    if (no) { this.selecionado = c; this.render(); }
    const ehTex = /\.tex$/i.test(c);
    menu(e.clientX, e.clientY, [
      { texto: 'Novo arquivo…', icone: 'novoArquivo', acao: () => this.novo(base, false) },
      { texto: 'Nova pasta…', icone: 'novaPasta', acao: () => this.novo(base, true) },
      no ? '-' : null,
      no && !pasta ? { texto: 'Abrir', icone: 'arquivos', acao: () => this.app.abrirArquivo(c, { previa: false, focar: true }) } : null,
      no && ehTex && c !== this.principal ? { texto: 'Usar como arquivo principal', icone: 'estrela', acao: () => this.app.definirPrincipal(c) } : null,
      no ? { texto: 'Renomear…', icone: 'lapis', atalho: 'F2', acao: () => this.renomear(c) } : null,
      no ? { texto: 'Copiar caminho', icone: 'copiar', acao: () => { navigator.clipboard?.writeText(c); avisar('Caminho copiado: ' + c, 'ok', { tempo: 1800 }); } } : null,
      no && !pasta ? { texto: 'Abrir com outro programa', icone: 'externo', acao: () => rpc('abrir_externo', { c }) } : null,
      { texto: 'Mostrar na pasta', icone: 'pastaAbrir', acao: () => rpc('mostrar_na_pasta', { c: c || '' }) },
      no ? '-' : null,
      no ? { texto: 'Mover para a lixeira', icone: 'lixeira', perigo: true, atalho: 'Del', acao: () => this.excluir(c) } : null,
    ]);
  }

  // ------------------------------------------------------------ edição inline
  _entradaInline(noRef, valor, nivel, aoConfirmar) {
    const no = el(`<div class="no" style="padding-left:${8 + nivel * this._recuo}px"><span class="seta"></span>${iconeArquivo(valor || 'novo.tex')}<input class="renomear" spellcheck="false"></div>`);
    const inp = $('input', no);
    inp.value = valor;
    if (noRef) noRef.replaceWith(no); else this.raiz.prepend(no);
    inp.focus();
    const ponto = valor.lastIndexOf('.');
    inp.setSelectionRange(0, ponto > 0 ? ponto : valor.length);
    let feito = false;
    const fim = async (ok) => {
      if (feito) return;
      feito = true;
      const v = inp.value.trim();
      if (ok && v && v !== valor) await aoConfirmar(v);
      this.render();
    };
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') fim(true); else if (e.key === 'Escape') fim(false); e.stopPropagation(); });
    inp.addEventListener('input', () => { const svg = $('.ic-arq', no); svg.outerHTML = iconeArquivo(inp.value || 'x'); });
    inp.addEventListener('blur', () => fim(true));
  }

  async novo(base, pasta) {
    if (base) { this.expandidas.add(base); this.render(); }
    const nivel = base ? base.split('/').length : 0;
    const ref = base ? $(`.no[data-c="${CSS.escape(base)}"]`, this.raiz) : null;
    const marcador = el('<div></div>');
    if (ref) ref.after(marcador); else this.raiz.prepend(marcador);
    this._entradaInline(marcador, pasta ? 'nova-pasta' : 'novo.tex', nivel, async (nome) => {
      const c = base ? base + '/' + nome : nome;
      try {
        const r = await rpc('criar', { c, pasta });
        this.dados = r.arvore;
        if (!pasta) this.app.abrirArquivo(r.c, { previa: false, focar: true });
        else this.expandidas.add(r.c);
      } catch (e) { avisar(e.message, 'erro'); }
    });
  }

  renomear(c) {
    const no = $(`.no[data-c="${CSS.escape(c)}"]`, this.raiz);
    if (!no) return;
    const nivel = c.split('/').length - 1;
    this._entradaInline(no, nomeDe(c), nivel, async (nome) => {
      const para = pastaDe(c) ? pastaDe(c) + '/' + nome : nome;
      await this.mover(c, para);
    });
  }

  async mover(de, para) {
    try {
      const r = await rpc('renomear', { de, para });
      this.dados = r.arvore;
      if (this.expandidas.has(de)) { this.expandidas.delete(de); this.expandidas.add(r.c); }
      this.app.aoRenomear(de, r.c);
      this.selecionado = r.c;
      this.render();
    } catch (e) { avisar(e.message, 'erro'); }
  }

  async excluir(c) {
    const ok = await confirmar('Mover para a lixeira?', `<b>${esc(c)}</b> vai para a lixeira do sistema (dá para recuperar de lá).`, { sim: 'Mover para a lixeira', perigo: true });
    if (!ok) return;
    try {
      let r;
      try { r = await rpc('excluir', { c }); } catch (e) {
        if (!e.message.startsWith('SEM_LIXEIRA')) throw e;
        const deVez = await confirmar('Esta pasta não tem lixeira', `O sistema não permite mandar <b>${esc(c)}</b> para a lixeira neste local. Apagar <b>de vez</b>? Isso não dá para desfazer.`, { sim: 'Apagar de vez', perigo: true });
        if (!deVez) return;
        r = await rpc('excluir', { c, definitivo: true });
      }
      this.dados = r.arvore;
      this.app.aoExcluir(c);
      this.render();
    } catch (e) { avisar(e.message, 'erro'); }
  }

  // ------------------------------------------------------------ arrastar e soltar
  _arrastar() {
    let origem = null;
    this.raiz.addEventListener('dragstart', (e) => {
      const no = this._no(e);
      if (!no) return;
      origem = no.dataset.c;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', origem);
    });
    const alvo = (e) => {
      const no = this._no(e);
      if (!no) return '';
      return no.dataset.pasta === '1' ? no.dataset.c : pastaDe(no.dataset.c);
    };
    this.raiz.addEventListener('dragover', (e) => {
      if (!origem) return;
      const destino = alvo(e);
      if (destino === pastaDe(origem) || destino === origem || destino.startsWith(origem + '/')) return;
      e.preventDefault();
      $$('.solta-aqui', this.raiz).forEach((n) => n.classList.remove('solta-aqui'));
      const n = destino ? $(`.no[data-c="${CSS.escape(destino)}"]`, this.raiz) : null;
      if (n) n.classList.add('solta-aqui');
    });
    this.raiz.addEventListener('dragleave', () => $$('.solta-aqui', this.raiz).forEach((n) => n.classList.remove('solta-aqui')));
    this.raiz.addEventListener('drop', async (e) => {
      e.preventDefault();
      $$('.solta-aqui', this.raiz).forEach((n) => n.classList.remove('solta-aqui'));
      if (!origem) return;
      const destino = alvo(e);
      const de = origem;
      origem = null;
      if (destino === pastaDe(de) || destino.startsWith(de)) return;
      await this.mover(de, (destino ? destino + '/' : '') + nomeDe(de));
    });
    this.raiz.addEventListener('dragend', () => { origem = null; });
  }
}
