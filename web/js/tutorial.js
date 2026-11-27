// Tutorial guiado pelo gato. A tela fica travada e apagada, menos o que está sendo explicado. O gato, no meio,
// fala num balão (o texto aparece aos poucos, como se falasse); quando termina, ele vira de costas e aponta a pata
// para o botão. Embaixo: Voltar, Próximo e Encerrar tutorial. Teclado: → / Enter próximo, ← voltar, Esc encerrar.
import { $, el, esc } from './ui.js';
import { gatoFrente, gatoCostas, OMBRO } from './gato.js';
import { rpc } from './ponte.js';

const VEL = 17;                 // ms por letra
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
const quadros = () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));

function passos(app) {
  const nativa = app.janelaNativa && !app.cfg.barra_sistema;
  const z = app.cfg.escala_interface || 1;
  const lista = [
    { texto: 'Oi! Eu sou o gato de Schrödinger, vivo e fora da caixa. Em dois minutinhos te mostro onde fica cada coisa. Use → para passar, ← para voltar e Esc para sair quando quiser.' },
    { alvo: '#editor-area', antes: () => { app.mostrarComandos(false, false); app.mostrarPainel('arquivos', true); app.mostrarCodigo(); },
      texto: 'Aqui você escreve o .tex. Ctrl+S salva e já compila o PDF, e o recuo das equações e dos ambientes é arrumado sozinho. Este projeto do tutorial é só para olhar.' },
    { alvo: '.aba-pdf', antes: () => app.mostrarCodigo(), texto: 'O PDF fica nesta aba, sempre a primeira. Ctrl+3 alterna entre o código e o PDF.' },
    { alvo: '#pdf-rolagem', antes: () => app.mostrarPdf(),
      texto: 'Clique num trecho do PDF e o cursor vai direto para a linha certa do código. Ctrl+Alt+J faz o caminho de volta.' },
    { alvo: '#pdf-barra', antes: () => app.mostrarPdf(),
      marcar: [['zoom', '#bt-zoom-menos, #bt-zoom-mais, #bt-zoom-largura, #bt-zoom-pagina'], ['a página', '.pagina-campo'], ['duas páginas', '#bt-pdf-duas'], ['PDF escuro', '#bt-pdf-escuro']],
      texto: 'Na barra do PDF: zoom, a página (digite o número, ou Ctrl+G), duas páginas lado a lado e o PDF escuro para ler à noite.' },
    app.cfg.revisao_ativa === false ? null : { alvo: '#bt-pdf-revisao', antes: () => app.mostrarPdf(),
      texto: 'Revisar cria uma cópia fixa do PDF. Leia tudo de uma vez marcando com caneta, marca-texto, texto e notas, sem parar para editar. Depois ligue "Clicável" e vá de cada marca ao código.' },
    { alvo: '#bt-lado', antes: () => app.mostrarCodigo(), texto: 'Código e PDF lado a lado (Ctrl+2). Arraste o divisor do meio para mudar a proporção.' },
    { alvo: '#bt-assistente', antes: () => app.mostrarCodigo(),
      texto: 'Agentes de IA: este botão mostra o Claude, o Antigravity (Gemini) e o Codex; escolha um e, embaixo do código, peça mudanças nos seus arquivos: corrigir um parágrafo, montar uma tabela… Cada um usa o programa dele neste computador, com a sua conta. Ctrl+K abre direto.' },
    { alvo: '#painel', antes: () => app.mostrarPainel('arquivos', true),
      texto: 'A árvore de arquivos: cada tipo tem o seu ícone. Um clique abre, duplo clique fixa a aba, botão direito mostra mais opções. Ctrl+B mostra e esconde.' },
    { alvo: '#trilho', antes: () => app.mostrarComandos(false, false),
      marcar: [['tela inicial', '#bt-inicio'], ['arquivos', '[data-painel=arquivos]'], ['problemas', '[data-painel=problemas]'], ['projetos', '[data-painel=projetos]'], ['compilar', '#bt-compilar'], ['configurações', '#bt-config']],
      texto: 'A barra de ícones: tela inicial, arquivos, a estrutura do documento (arraste uma seção para mudar a ordem), problemas (os erros da compilação, explicados em português) e projetos. À direita, compilar e configurações.' },
    { alvo: '#barra-comandos', antes: () => app.mostrarComandos(true, false), marcar: [['um clique', '.comandos-lista .comando:first-child']],
      texto: 'Comandos prontos de física: um clique insere no cursor. Com o botão direito numa parte vazia, você cria os seus.' },
    nativa
      ? { fora: { left: 8 / z, top: -30 / z, width: 250 / z, height: 26 / z }, antes: () => app.mostrarComandos(true, false),
          marcar: [['tipo de física', 'gtk:tipo'], ['∑ Comandos', 'gtk:comandos']],
          texto: 'Lá em cima, o tipo de física do projeto escolhe quais comandos aparecem, e o ∑ Comandos mostra e esconde esta barra.' }
      : { alvo: '#bt-tipo-barra', antes: () => app.mostrarComandos(true, false), texto: 'O tipo de física do projeto escolhe quais comandos aparecem nesta barra.' },
    nativa ? { fora: { left: innerWidth - 150 / z, top: -30 / z, width: 26 / z, height: 26 / z }, antes: () => app.mostrarComandos(false, false), marcar: [['setinha', 'gtk:trilho']],
      texto: 'E a setinha redonda, antes do minimizar, mostra e esconde a barra de ícones.' } : null,
    { alvo: '[data-painel=nuvem]', antes: () => app.mostrarComandos(false, false),
      texto: 'A nuvem guarda o projeto no GitHub ou no Google Drive: nada sai daqui antes de você escolher. Depois, ela envia sozinha pouco depois de você salvar.' },
    { alvo: '#bt-config', antes: () => app.mostrarComandos(false, false),
      texto: 'Em Configurações ficam os temas, as cores, os tamanhos, as fontes e a lista de atalhos. O tutorial também mora lá, se quiser ver de novo.' },
    { antes: () => app.mostrarCodigo(), texto: 'Pronto! O segredo do PhysicsTEX são os atalhos: Ctrl+S, Ctrl+P, Ctrl+B e Ctrl+1, 2, 3. Agora é com você. Bons estudos!' },
  ];
  return lista.filter(Boolean);
}

export class Tutorial {
  constructor(app) {
    this.app = app;
    this.i = 0;
    this.ativo = false;
    this._vez = 0;
  }

  iniciar(passo = 0) {
    this.passos = passos(this.app);
    this.ativo = true;
    this.raiz = el(`<div id="tutorial">
      <div class="tut-trava"></div><div class="tut-foco"></div>
      <div class="tut-palco">
        <div class="tut-balao"><div class="tut-texto-caixa"><div class="tut-fantasma"></div><div class="tut-texto"></div></div>
          <div class="tut-pe"><span class="tut-passo"></span><span class="esp"></span>
            <button class="botao tut-voltar">‹ Voltar</button><button class="botao primario tut-prox">Próximo ›</button></div>
        </div>
        <div class="tut-gato"></div>
        <button class="tut-encerrar">Encerrar tutorial</button>
      </div></div>`);
    document.body.append(this.raiz);
    this.gato = $('.tut-gato', this.raiz);
    $('.tut-voltar', this.raiz).onclick = () => this.ir(this.i - 1);
    $('.tut-prox', this.raiz).onclick = () => this.ir(this.i + 1);
    $('.tut-encerrar', this.raiz).onclick = () => this.encerrar(false);
    $('.tut-balao', this.raiz).addEventListener('click', (e) => { if (!e.target.closest('button')) this._terminarFala(); });
    this._tecla = (e) => this._teclas(e);
    addEventListener('keydown', this._tecla, true);
    this._redim = () => { cancelAnimationFrame(this._raf); this._raf = requestAnimationFrame(() => this._posicionar(false)); };
    addEventListener('resize', this._redim);
    this.ir(Math.max(0, Math.min(this.passos.length - 1, passo)));
  }

  _teclas(e) {
    if (!this.ativo) return;
    e.stopPropagation();              // a tela está travada: nenhum atalho do app passa
    const k = e.key;
    if (k === 'Escape') { e.preventDefault(); this.encerrar(false); }
    else if (k === 'ArrowRight' || k === 'Enter' || k === ' ') { e.preventDefault(); if (this.falando) this._terminarFala(); else this.ir(this.i + 1); }
    else if (k === 'ArrowLeft') { e.preventDefault(); this.ir(this.i - 1); }
    else e.preventDefault();
  }

  async ir(i) {
    if (i < 0) return;
    if (i >= this.passos.length) { this.encerrar(true); return; }
    const vez = ++this._vez;
    this.i = i;
    const p = this.passos[i];
    this._pararFala();
    this._desmarcar();
    $('.tut-voltar', this.raiz).disabled = i === 0;
    $('.tut-prox', this.raiz).textContent = i === this.passos.length - 1 ? 'Concluir ✓' : 'Próximo ›';
    $('.tut-passo', this.raiz).textContent = `${i + 1} de ${this.passos.length}`;
    this._frente();
    try { await p.antes?.(); } catch (e) { /* segue o tutorial mesmo assim */ }
    await quadros();
    if (vez !== this._vez) return;
    this._posicionar(true);
    // o botão explicado (quando é um botão ou uma aba) já fica com o efeito de hover
    const a = p.alvo && document.querySelector(p.alvo);
    if (a && a.matches('button, .aba')) a.classList.add('tut-hover');
    this._marcas = (p.marcar || []).map(([palavra, sel]) => ({ fim: p.texto.indexOf(palavra) + palavra.length, sel, feita: false }));
    await espera(220);
    if (vez !== this._vez) return;
    await this._falar(p.texto, vez);
    if (vez !== this._vez || !this._alvoRet()) return;
    await espera(260);
    if (vez !== this._vez) return;
    this._virarEApontar();
  }

  // ------------------------------------------------------------ alvo e posições
  _alvoRet() {
    const p = this.passos[this.i];
    if (p.fora) return { ...p.fora, right: p.fora.left + p.fora.width, bottom: p.fora.top + p.fora.height };
    if (!p.alvo) return null;
    const a = document.querySelector(p.alvo);
    if (!a) return null;
    const r = a.getBoundingClientRect();
    return r.width && r.height ? r : null;
  }

  _posicionar(animar) {
    const r = this._alvoRet();
    const foco = $('.tut-foco', this.raiz);
    foco.classList.toggle('sem-anim', !animar);
    const pad = 6;
    foco.classList.toggle('vazio', !r || !!this.passos[this.i].fora);
    if (r) Object.assign(foco.style, { left: r.left - pad + 'px', top: r.top - pad + 'px', width: r.width + 2 * pad + 'px', height: r.height + 2 * pad + 'px', opacity: 1 });
    else Object.assign(foco.style, { left: innerWidth / 2 + 'px', top: innerHeight / 2 + 'px', width: '0px', height: '0px' });
    // o gato fica no meio; se o meio cobre o que está sendo explicado, vai para o lado que estiver livre
    const palco = $('.tut-palco', this.raiz);
    const W = palco.offsetWidth || 420, H = palco.offsetHeight || 520;
    const cands = [[innerWidth / 2, innerHeight / 2], [innerWidth * 0.27, innerHeight / 2], [innerWidth * 0.73, innerHeight / 2],
      [innerWidth / 2, innerHeight * 0.62], [innerWidth * 0.27, innerHeight * 0.62], [innerWidth * 0.73, innerHeight * 0.62]];
    const sobra = (cx, cy) => {
      if (!r) return 0;
      const a = { l: cx - W / 2, t: cy - H / 2, r: cx + W / 2, b: cy + H / 2 };
      const x = Math.max(0, Math.min(a.r, r.right + 12) - Math.max(a.l, r.left - 12));
      const y = Math.max(0, Math.min(a.b, r.bottom + 12) - Math.max(a.t, r.top - 12));
      return x * y;
    };
    let melhor = cands[0], nota = Infinity;
    for (const [k, c] of cands.entries()) { const n = sobra(...c) + k * 2000; if (n < nota) { nota = n; melhor = c; } }
    const cx = Math.max(W / 2 + 10, Math.min(innerWidth - W / 2 - 10, melhor[0]));
    const cy = Math.max(H / 2 + 10, Math.min(innerHeight - H / 2 - 10, melhor[1]));
    palco.classList.toggle('sem-anim', !animar);
    palco.style.left = cx + 'px';
    palco.style.top = cy + 'px';
    if (this.deCostas) this._apontar();
  }

  // ------------------------------------------------------------ o gato
  _frente() {
    if (this.deCostas === false && this.gato.firstElementChild) return;
    this.deCostas = false;
    this.gato.classList.remove('espelhado');
    this.gato.innerHTML = gatoFrente();
  }

  _virarEApontar() {
    const g = this.gato;
    g.classList.remove('virando');
    void g.offsetWidth;
    g.classList.add('virando');
    setTimeout(() => {
      if (!this.ativo) return;
      this.deCostas = true;
      g.innerHTML = gatoCostas();
      const braco = $('.tg-braco', g);
      braco.style.transform = 'rotate(90deg)';            // começa com o braço para baixo e sobe até o alvo
      this._apontar(true);
    }, 170);
    setTimeout(() => g.classList.remove('virando'), 360);
  }

  _apontar(primeira = false) {
    const r = this._alvoRet();
    const braco = $('.tg-braco', this.gato);
    if (!r || !braco) return;
    const tx = r.left + r.width / 2, ty = r.top + r.height / 2;
    const s = this.gato.getBoundingClientRect();
    const espelhar = tx < s.left + s.width / 2;            // alvo à esquerda: o gato espelha e aponta com a outra pata
    this.gato.classList.toggle('espelhado', espelhar);
    const ox = s.left + (espelhar ? 200 - OMBRO[0] : OMBRO[0]) / 200 * s.width;
    const oy = s.top + OMBRO[1] / 250 * s.height;
    let ang = Math.atan2(ty - oy, tx - ox) * 180 / Math.PI;
    if (espelhar) ang = 180 - ang;
    ang = ((ang + 540) % 360) - 180;
    ang = Math.max(-62, Math.min(80, ang));              // alvo bem em cima: aponta na diagonal (a pata não passa pela cabeça)
    const aplicar = () => { braco.style.transform = `rotate(${ang.toFixed(1)}deg)`; };
    if (primeira) requestAnimationFrame(() => requestAnimationFrame(aplicar)); else aplicar();
  }

  // ------------------------------------------------------------ fala (texto aparecendo aos poucos)
  _falar(texto, vez) {
    const alvo = $('.tut-texto', this.raiz);
    alvo.textContent = '';
    $('.tut-fantasma', this.raiz).textContent = texto;      // reserva o tamanho do balão: ele não cresce enquanto fala
    this.falando = true;
    this.raiz.classList.add('falando');
    this._textoInteiro = texto;
    return new Promise((ok) => {
      let n = 0;
      this._fimFala = () => { clearTimeout(this._tFala); alvo.textContent = texto; this._marcarAte(Infinity); this.falando = false; this.raiz.classList.remove('falando'); ok(); };
      const passo = () => {
        if (vez !== this._vez) { ok(); return; }
        n++;
        alvo.textContent = texto.slice(0, n);
        this._marcarAte(n);
        if (n >= texto.length) { this._fimFala(); return; }
        const c = texto[n - 1];
        this._tFala = setTimeout(passo, /[.!?]/.test(c) ? VEL * 14 : /[,:;]/.test(c) ? VEL * 6 : VEL);
      };
      passo();
    });
  }

  // marca com hover cada ícone na hora em que o gato fala dele
  _marcarAte(n) {
    let gtk = false;
    for (const m of this._marcas || []) {
      if (m.feita || m.fim > n) continue;
      m.feita = true;
      if (m.sel.startsWith('gtk:')) gtk = true;
      else document.querySelectorAll(m.sel).forEach((e) => e.classList.add('tut-hover'));
    }
    if (gtk) this._gtk((this._marcas || []).filter((m) => m.feita && m.sel.startsWith('gtk:')).map((m) => m.sel.slice(4)));
  }

  _gtk(lista) {
    if (!this.app.janelaNativa) return;
    this._temGtk = lista.length > 0;
    rpc('janela', { acao: 'destaque_tutorial', dados: lista }).catch(() => {});
  }

  _desmarcar() {
    document.querySelectorAll('.tut-hover').forEach((e) => e.classList.remove('tut-hover'));
    if (this._temGtk) this._gtk([]);
    this._marcas = [];
  }

  _terminarFala() { if (this.falando && this._fimFala) this._fimFala(); }
  _pararFala() { clearTimeout(this._tFala); this.falando = false; this.raiz?.classList.remove('falando'); }

  // ------------------------------------------------------------ fim
  async encerrar(concluido) {
    if (!this.ativo) return;
    this.ativo = false;
    this._pararFala();
    this._desmarcar();
    removeEventListener('keydown', this._tecla, true);
    removeEventListener('resize', this._redim);
    this.raiz.classList.add('saindo');
    setTimeout(() => this.raiz.remove(), 260);
    await this.app.fimTutorial(concluido);
  }
}
