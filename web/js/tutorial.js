// Tutorial guiado pelo gato: começa na tela inicial e vai abrindo as telas que explica. A tela fica travada e apagada,
// menos o que está sendo explicado. O gato, no meio,
// fala num balão (o texto aparece aos poucos, como se falasse); quando termina, ele vira de costas e aponta a pata
// para o botão. Embaixo: Voltar, Próximo e Encerrar tutorial. Teclado: → / Enter próximo, ← voltar, Esc encerrar.
import { $, el, esc, cancelarModal } from './ui.js';
import { gatoFrente, gatoCostas, OMBRO } from './gato.js';
import { rpc } from './ponte.js';

const VEL = 17;                 // ms por letra
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
const quadros = () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));

// Cada passo arruma a própria tela no `antes` (o gato vai abrindo as telas): a tela inicial, a janela de novo projeto,
// o projeto de exemplo, os painéis e a tela da nuvem. `modal` = a janela que o passo usa (as outras são fechadas);
// voltar com ← refaz a tela do passo anterior. As Configurações ficam de fora (só são citadas).
function passos(app) {
  const nativa = app.janelaNativa && !app.cfg.barra_sistema;
  const z = app.cfg.escala_interface || 1;
  // abre uma janela (sem esperar ela fechar) e espera ela aparecer
  const abrir = async (sel, fn) => {
    if (!document.querySelector(sel)) fn();
    for (let t = 0; t < 80 && !document.querySelector(sel); t++) await espera(100);
    await espera(200);
  };
  const casa = () => { if (!app.inicioVisivel) app.mostrarInicio(true); };
  // no projeto de exemplo, com o layout de abas, sem a barra de comandos e sem o painel dos agentes
  const projeto = ({ painel = 'arquivos', aberto = true, comandos = false, lado = false, agentes = false, pdf = false } = {}) => async () => {
    if (app.inicioVisivel) app.mostrarInicio(false);
    if (app.assistente?.visivel && !agentes) app.assistente.alternar(false);
    app.definirLayout(lado ? 'lado' : 'abas');
    app.mostrarComandos(comandos, false);
    app.mostrarPainel(painel, aberto);
    if (pdf) app.mostrarPdf(); else app.mostrarCodigo();
    if (agentes && !app.assistente?.visivel) app.assistente.alternar(true);
    // o projeto de exemplo compila ao abrir: o PDF pode ainda não estar pronto (no máximo 25 s)
    if (pdf || lado) for (let t = 0; t < 250 && !app.visor.doc; t++) await espera(100);
  };
  const lista = [
    // ---------------------------------------------------------------- a tela inicial
    { antes: casa,
      texto: 'Oi! Eu sou o gato de Schrödinger, vivo e fora da caixa. Vou abrindo as telas e te mostrando como tudo funciona. Use → para passar, ← para voltar e Esc para sair quando quiser.' },
    { alvo: '#inicio .ini-topo .acoes', antes: casa,
      marcar: [['projeto novo', '[data-a=novo]'], ['pasta que já existe', '[data-a=abrir]'], ['PDF', '[data-a=ler]'], ['nuvem', '[data-a=nuvem]']],
      texto: 'Esta é a tela inicial, onde tudo começa. Daqui você cria um projeto novo, adiciona a pasta de um projeto que já existe, abre um PDF para estudar, transcreve um caderno ou um PDF escaneado ou baixa um projeto que está na nuvem.' },
    { alvo: '.novo-projeto .modelos', modal: '.novo-projeto', antes: () => { casa(); return abrir('.novo-projeto', () => app.novoProjeto()); },
      marcar: [['fonte', '#np-fonte'], ['tipo de física', '#np-tipo']],
      texto: 'Novo projeto abre esta janela. Escolha o modelo: notas de estudo, artigo, dissertação, lista de exercícios, slides, pôster… Embaixo, a fonte do documento e o tipo de física, que decide os comandos prontos.' },
    { alvo: '.novo-projeto .np-previa', modal: '.novo-projeto', antes: () => { casa(); return abrir('.novo-projeto', () => app.novoProjeto()); },
      marcar: [['Pré-visualizar', '#np-ver']],
      texto: 'Antes de criar, Pré-visualizar mostra como o modelo fica com a fonte escolhida. Se faltar algum pacote do TeX, ele oferece instalar ali mesmo.' },
    { alvo: '#inicio [data-a=ler]', antes: casa,
      texto: 'Ler um PDF abre qualquer PDF, um livro ou um artigo, para estudar: você marca trechos e pergunta a um agente de IA, que responde ali do lado. Cada dúvida respondida vira um cartão de estudo: Revisar cartões, aqui na tela inicial, mostra os de hoje para você fixar o que estudou. Dá também para arrastar o PDF para esta tela.' },
    { alvo: '#inicio [data-a=scan]', antes: casa,
      texto: 'Transcrever scan: fotos de um caderno ou do quadro, ou um PDF escaneado, viram um projeto LaTeX inteiro, escrito por um agente de IA. Você escolhe o modelo e o estilo: fiel ao original, conectando melhor os argumentos, no estilo de outro projeto seu ou reescrito.' },
    { alvo: '#inicio .continuar, #inicio .grade-projetos', antes: casa,
      texto: 'Aqui ficam os seus projetos e, na outra aba, as leituras (os PDFs que você estuda), do mais recente para o mais antigo, com a capa do PDF. O último aberto aparece grande, em Continuar. Botão direito num cartão mostra mais opções.' },
    { alvo: '#inicio .ini-atalhos', antes: casa,
      texto: 'E estes são os atalhos que mais valem a pena: com eles você quase não precisa do mouse.' },
    { alvo: '#inicio [data-a=feedback]', antes: casa,
      texto: 'Achou um problema ou teve uma ideia? Feedback / Relatar bug, aqui no rodapé, abre uma página no GitHub para você contar.' },
    // ---------------------------------------------------------------- o projeto de exemplo
    { alvo: '#editor-area', antes: projeto(),
      texto: 'Agora abri um projeto de exemplo, só para olhar. Aqui você escreve o .tex. Ctrl+S salva e já compila o PDF, e o recuo das equações e dos ambientes é arrumado sozinho. Com o cursor dentro de uma fórmula, um balão mostra ela desenhada. E o que ainda não foi salvo fica guardado: se o app ou o computador cair, nada se perde.' },
    { alvo: '#editor-area', antes: projeto(),
      texto: 'Botão direito no código: em cima de uma equação, Salvar em Minhas equações (ela fica para todos os projetos, e a lupa acha pelo nome). Sem nada selecionado, também Colar como tabela (de uma planilha), Citar por DOI ou arXiv e o Histórico deste arquivo: a cada compilação que dá certo, uma cópia fica guardada para comparar e restaurar.' },
    { alvo: '.aba-pdf', antes: projeto(), texto: 'O PDF fica nesta aba, sempre a primeira. Ctrl+3 alterna entre o código e o PDF.' },
    { alvo: '#pdf-rolagem', antes: projeto({ pdf: true }),
      texto: 'Clique num trecho do PDF e o cursor vai direto para a linha certa do código. Ctrl+Alt+J faz o caminho de volta.' },
    { alvo: '#pdf-barra', antes: projeto({ pdf: true }),
      marcar: [['zoom', '#bt-zoom-menos, #bt-zoom-mais, #bt-zoom-largura, #bt-zoom-pagina'], ['a página', '.pagina-campo'], ['duas páginas', '#bt-pdf-duas'], ['PDF escuro', '#bt-pdf-escuro']],
      texto: 'Na barra do PDF: zoom, a página (digite o número, ou Ctrl+G), duas páginas lado a lado e o PDF escuro para ler à noite. Com o PDF em foco, Ctrl+F busca no texto dele; em livros com sumário, aparece um botão com os capítulos e seções.' },
    app.cfg.revisao_ativa === false ? null : { alvo: '#bt-pdf-revisao', antes: projeto({ pdf: true }),
      texto: 'Revisar cria uma cópia fixa do PDF. Leia tudo de uma vez marcando com caneta, marca-texto, texto e notas, sem parar para editar. Depois, "Corrigir manualmente" leva de cada marca ao código, ou "Revisar com o agente": escolha o Claude, o Antigravity ou o Codex, e ele corrige no código o que você marcou.' },
    { alvo: '#bt-pdf-pacote', antes: projeto({ pdf: true }),
      texto: 'Na hora de enviar ao arXiv, a uma revista ou ao orientador, este botão monta um .zip só com o que o documento usa: os .tex, as figuras e a bibliografia já pronta. O que sobrou na pasta fica de fora.' },
    { alvo: '#area', antes: projeto({ lado: true }), marcar: [['divisor', '#divisor-pdf']],
      texto: 'Código e PDF lado a lado (Ctrl+2). Arraste o divisor do meio para mudar a proporção; Ctrl+1 volta a mostrar só o código.' },
    { alvo: '#assistente', antes: projeto({ agentes: true }), marcar: [['Claude', '#as-agente']],
      texto: 'Este é o painel dos agentes de IA (Ctrl+K): Claude, Antigravity (Gemini) ou Codex. Peça mudanças nos seus arquivos, como corrigir um parágrafo ou montar uma tabela, e aceite ou recuse cada trecho. Cada um usa o programa dele neste computador, com a sua conta.' },
    // ---------------------------------------------------------------- os painéis da barra de ícones
    { alvo: '#painel', junto: '[data-painel=arquivos]', antes: projeto({ painel: 'arquivos' }), marcar: [['árvore de arquivos', '[data-painel=arquivos]']],
      texto: 'Na barra de ícones, a árvore de arquivos: cada tipo tem o seu ícone. Um clique abre, duplo clique fixa a aba, botão direito mostra mais opções. Ctrl+B mostra e esconde.' },
    { alvo: '#painel', junto: '[data-painel=estrutura]', antes: projeto({ painel: 'estrutura' }), marcar: [['estrutura', '[data-painel=estrutura]']],
      texto: 'A estrutura do documento: capítulos, seções, figuras e equações, na ordem do PDF. Um clique leva até o lugar no código.' },
    { alvo: '#painel', junto: '[data-painel=problemas]', antes: projeto({ painel: 'problemas' }), marcar: [['Problemas', '[data-painel=problemas]']],
      texto: 'Problemas: os erros e avisos da compilação, explicados em português, com o arquivo e a linha. Se faltar um pacote, ele oferece instalar; e um botão pede a solução a um agente de IA.' },
    { alvo: '#painel', junto: '[data-painel=projetos]', antes: projeto({ painel: 'projetos' }), marcar: [['Projetos', '[data-painel=projetos]']],
      texto: 'Projetos: troque de projeto sem voltar à tela inicial, crie um novo ou adicione os que já existem.' },
    { alvo: '#trilho', antes: projeto({ aberto: false }),
      marcar: [['tela inicial', '#bt-inicio'], ['compilar', '#bt-compilar'], ['configurações', '#bt-config']],
      texto: 'Na mesma barra ficam a tela inicial e, à direita, compilar e as configurações: temas, fontes, atalhos e este tutorial, se quiser ver de novo.' },
    { alvo: '#barra-comandos', antes: projeto({ aberto: false, comandos: true }), marcar: [['um clique', '.comandos-lista .comando:first-child']],
      texto: 'Comandos prontos de física: um clique insere no cursor. Com o botão direito numa parte vazia, você cria os seus.' },
    nativa
      ? { fora: { left: 8 / z, top: -30 / z, width: 250 / z, height: 26 / z }, antes: projeto({ aberto: false, comandos: true }),
          marcar: [['Assuntos', 'gtk:tipo'], ['∑ Comandos', 'gtk:comandos']],
          texto: 'Lá em cima, o botão Assuntos escolhe quais comandos aparecem: marque os assuntos do projeto (quantos quiser) e quais grupos ficam na barra. O ∑ Comandos mostra e esconde esta barra.' }
      : { alvo: '#bt-tipo-barra', antes: projeto({ aberto: false, comandos: true }), texto: 'Assuntos: marque os assuntos do projeto (Mecânica Quântica, Relatividade…, quantos quiser) e escolha quais grupos aparecem nesta barra.' },
    { alvo: '#bt-buscar-cmd', antes: projeto({ aberto: true, comandos: true }),
      texto: 'A lupa (ou Ctrl+Shift+P) busca comandos, símbolos matemáticos e ações, mesmo sem lembrar o nome: "integral dupla", "seta", "alfa". Cole ali o DOI ou o número do arXiv de um artigo e ele vai para o seu .bib, já com o \\cite no cursor. As equações que você salva em Minhas equações (botão direito numa equação) também aparecem aqui. Lá também ficam as estatísticas do texto (contagem de palavras), comparar versões e o histórico do projeto.' },
    nativa ? { fora: { left: innerWidth - 150 / z, top: -30 / z, width: 26 / z, height: 26 / z }, antes: projeto({ aberto: false }), marcar: [['setinha', 'gtk:trilho']],
      texto: 'E a setinha redonda, antes do minimizar, mostra e esconde a barra de ícones.' } : null,
    // ---------------------------------------------------------------- a nuvem
    { alvo: '.nt-modal .nt-como', modal: '.nt-modal', antes: async () => { await projeto({ aberto: false })(); return abrir('.nt-modal', () => app.nuvem.abrirTela()); },
      texto: 'O botão da nuvem abre esta tela. A nuvem guarda o projeto no GitHub, no Google Drive, no OneDrive ou no Dropbox, em três passos: conecte uma conta (uma vez só), escolha onde o projeto fica e pronto.' },
    { alvo: '.nt-modal .nt-grade > :first-child', modal: '.nt-modal', antes: async () => { await projeto({ aberto: false })(); return abrir('.nt-modal', () => app.nuvem.abrirTela()); },
      texto: 'Cada serviço tem um cartão como este. Conectar abre o navegador para você entrar na sua conta, e nada sai daqui antes de você marcar o projeto. Depois, as mudanças sobem sozinhas pouco depois do último Ctrl+S e quando você fecha o projeto.' },
    { alvo: '[data-painel=nuvem]', antes: projeto({ aberto: false }),
      texto: 'Com o projeto guardado, este botão passa a abrir um painel ao lado: quando foi o último envio, Enviar agora e Trazer, que traz o que você mudou em outro computador. Para pegar o projeto num computador novo, use Baixar da nuvem, na tela inicial.' },
    { antes: projeto(), texto: 'Pronto! O segredo do PhysicsTEX são os atalhos: Ctrl+S, Ctrl+P, Ctrl+B e Ctrl+1, 2, 3. Agora é com você. Bons estudos!' },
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
    // a janela aberta que este passo não usa é fechada (a de novo projeto, a da nuvem)
    const aberta = document.querySelector('#camada-modal.aberta .modal');
    if (aberta && !(p.modal && aberta.matches(p.modal))) cancelarModal();
    try { await p.antes?.(); } catch (e) { /* segue o tutorial mesmo assim */ }
    await quadros();
    if (vez !== this._vez) return;
    // o que está sendo explicado precisa estar à vista (na tela inicial, os atalhos podem estar lá embaixo)
    const visto = p.alvo && document.querySelector(p.alvo), rv = visto?.getBoundingClientRect();
    if (rv && (rv.top < 8 || rv.bottom > innerHeight - 8)) visto.scrollIntoView({ block: 'center' });
    // o balão já com o tamanho do texto deste passo: o lugar do gato é escolhido pelo tamanho certo
    $('.tut-texto', this.raiz).textContent = '';
    $('.tut-fantasma', this.raiz).textContent = p.texto;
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
    let r = a.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    // `junto`: o destaque abrange também o botão de onde aquilo vem (o ícone do painel, na barra de cima)
    const j = p.junto && document.querySelector(p.junto)?.getBoundingClientRect();
    if (j?.width) {
      const left = Math.min(r.left, j.left), top = Math.min(r.top, j.top), right = Math.max(r.right, j.right), bottom = Math.max(r.bottom, j.bottom);
      r = { left, top, right, bottom, width: right - left, height: bottom - top };
    }
    return r;
  }

  _posicionar(animar) {
    const r = this._alvoRet();
    const foco = $('.tut-foco', this.raiz);
    foco.classList.toggle('sem-anim', !animar);
    const pad = 6;
    foco.classList.toggle('vazio', !r || !!this.passos[this.i].fora);
    if (r) Object.assign(foco.style, { left: r.left - pad + 'px', top: r.top - pad + 'px', width: r.width + 2 * pad + 'px', height: r.height + 2 * pad + 'px', opacity: 1 });
    else Object.assign(foco.style, { left: innerWidth / 2 + 'px', top: innerHeight / 2 + 'px', width: '0px', height: '0px' });
    // o gato fica no meio; se o meio cobre o que está sendo explicado, vai para o lado que estiver livre. Os primeiros
    // lugares são os preferidos; os das pontas (mais acima, mais abaixo, nos cantos) só quando cobrem bem menos.
    const palco = $('.tut-palco', this.raiz);
    const lugares = [[0.5, 0.5], [0.27, 0.5], [0.73, 0.5], [0.5, 0.62], [0.27, 0.62], [0.73, 0.62],
      [0.5, 0.78], [0.27, 0.78], [0.73, 0.78], [0.5, 0.3], [0.27, 0.3], [0.73, 0.3],
      [0.14, 0.5], [0.86, 0.5], [0.14, 0.78], [0.86, 0.78], [0.14, 0.3], [0.86, 0.3],
      [0.5, 0.1], [0.27, 0.1], [0.73, 0.1], [0.5, 0.92], [0.27, 0.92], [0.73, 0.92]];
    const escolher = () => {
      const W = palco.offsetWidth || 420, H = palco.offsetHeight || 520;
      let melhor = null;
      for (const [k, [fx, fy]] of lugares.entries()) {
        const cx = Math.max(W / 2 + 10, Math.min(innerWidth - W / 2 - 10, innerWidth * fx));
        const cy = Math.max(H / 2 + 10, Math.min(innerHeight - H / 2 - 10, innerHeight * fy));
        let cobre = 0;
        if (r) {
          const x = Math.max(0, Math.min(cx + W / 2, r.right + 12) - Math.max(cx - W / 2, r.left - 12));
          const y = Math.max(0, Math.min(cy + H / 2, r.bottom + 12) - Math.max(cy - H / 2, r.top - 12));
          cobre = x * y;
        }
        const nota = cobre + k * W * H * 0.01;          // a preferência pelo meio pesa pouco perto de cobrir o alvo
        if (!melhor || nota < melhor.nota) melhor = { cx, cy, cobre, nota, area: W * H };
      }
      return melhor;
    };
    // sem lugar livre para o gato inteiro: ele se recolhe e fica só o balão, se assim nada for coberto
    palco.classList.remove('compacto');
    let lugar = escolher();
    if (r && lugar.cobre > 0.05 * lugar.area) {
      palco.classList.add('compacto');
      const so = escolher();
      if (so.cobre < 0.01 * so.area) lugar = so; else palco.classList.remove('compacto');
    }
    this.compacto = palco.classList.contains('compacto');
    const { cx, cy } = lugar;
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
    if (this.compacto) return;              // recolhido (só o balão): o destaque já mostra o alvo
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
    // desfaz o que o gato abriu: a janela, o painel dos agentes, o lado a lado
    if (document.querySelector('#camada-modal.aberta')) cancelarModal();
    if (this.app.assistente?.visivel) this.app.assistente.alternar(false);
    if (this.app.layout !== 'abas') this.app.definirLayout('abas');
    await this.app.fimTutorial(concluido);
  }
}
