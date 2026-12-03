// Revisão: uma cópia fixa do PDF (não muda ao compilar) para ler de uma vez e marcar tudo o que precisa mudar,
// sem parar para editar. Ferramentas: caneta, marca-texto, texto, nota (post-it) e apagar. Depois de revisar,
// "Corrigir manualmente" liga o clique na revisão ao código LaTeX (SyncTeX da própria cópia). "Salvar PDF" grava um PDF com
// anotações de verdade (e, se ligado nas configurações, uma página final listando as notas).
// Coordenadas guardadas em pontos do PDF (origem embaixo à esquerda); a página começa em 0.
import { $, $$, el, esc, avisar, confirmar, menu, menuDe, fecharMenu, debounce, modal } from './ui.js';
import { rpc } from './ponte.js';
import { icone } from './icones.js';
import { AGENTES, ORDEM, seletorAgente, markdown, linkMarcas } from './assistente.js';
import * as leitura from './leitura.js';

const CORES = {
  caneta: [
    ['#e5484d', 'Vermelho'], ['#2f6feb', 'Azul'], ['#2da44e', 'Verde'], ['#1f2328', 'Preto'],
    ['#e8590c', 'Laranja'], ['#9c36b5', 'Roxo'], ['#0c8599', 'Ciano'], ['#d6336c', 'Rosa'],
  ],
  marca: [
    ['#ffd43b', 'Amarelo'], ['#8ce99a', 'Verde'], ['#faa2c1', 'Rosa'], ['#74c0fc', 'Azul'],
    ['#ffa94d', 'Laranja'], ['#d0bfff', 'Lilás'], ['#66d9e8', 'Ciano'], ['#ff8787', 'Vermelho'],
  ],
  texto: [
    ['#e5484d', 'Vermelho'], ['#2f6feb', 'Azul'], ['#2da44e', 'Verde'], ['#1f2328', 'Preto'],
    ['#e8590c', 'Laranja'], ['#9c36b5', 'Roxo'], ['#0c8599', 'Ciano'], ['#d6336c', 'Rosa'],
  ],
};
const FERRAMENTAS = [
  ['caneta', 'caneta', 'Caneta', 'Escrever à mão com o mouse'],
  ['marca', 'marcaTexto', 'Marca-texto', 'Arraste sobre um trecho para deixá-lo colorido'],
  ['traduzir', 'traducao', 'Traduzir', 'Passe sobre um trecho em inglês e clique em OK para traduzir logo abaixo (salva explicação e gramática no Dicionário Pessoal)'],
  ['texto', 'texto', 'Texto', 'Clique onde quer escrever'],
  ['nota', 'nota', 'Nota', 'Clique para colar um post-it com um comentário'],
  ['perguntar', 'interrogacao', '', 'Ferramenta ?: arraste sobre um trecho (ou clique na página) para perguntar ao agente — resposta direta em um post-it'],
  ['cartao', 'cartaoRevisao', 'Cartão', 'Selecione uma região do PDF (como um recorte) para criar um cartão de revisão com o código LaTeX da fonte'],
  ['apagar', 'borracha', 'Apagar', 'Borracha: um toque apaga a marca inteira; passando por cima, apaga o que a borracha tocar (na caneta, só o pedaço)'],
];
const TAM_NOTA = 20, TAM_TEXTO = 11, LARG_CANETA = 1.6;
const RAIO_BORRACHA = 9;              // px na tela (o raio em pontos do PDF depende do zoom)
const novoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
// marca já corrigida pelo Claude fica apagada; a que ele não conseguiu fica com um contorno
const estadoCls = (it) => (it.estado === 'feito' ? ' rev-feito' : it.estado === 'pendente' ? ' rev-pendente' : '');
const NOMES = { nota: 'Nota', texto: 'Texto escrito', marca: 'Marca-texto', caneta: 'Caneta', traducao: 'Tradução' };

// 3.15: numa revisão cabem pedidos de alteração (o agente muda o .tex) e dúvidas (o agente só responde). O tipo sai do
// que a pessoa escreveu (pergunta → dúvida) e ela pode trocar na janela de envio.
const INTERROGATIVAS = /^(por\s*qu[eê]|porque|o\s+qu[eê]|qu[eê]\s|como\s|qual|quais|quando|onde|quem|quanto|explique|explica|me\s+explica|n[ãa]o\s+entendi|d[úu]vida|isso\s+(é|significa|quer)|é\s+verdade|faz\s+sentido|seria|ser[áa]\s)/i;
export function tipoDoPedido(texto) {
  const t = String(texto || '').trim();
  if (!t) return 'editar';
  return /\?\s*$/.test(t) || INTERROGATIVAS.test(t) ? 'duvida' : 'editar';
}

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
    this.itemAberto = null;           // marca-texto ou texto selecionado para trocar cor, editar ou apagar
    this.perguntaPendente = null;     // ferramenta '?': {pagina, x, y, trecho, enviando}
    this.traducaoPendente = null;     // ferramenta Traduzir (só leitura): {pagina, quads, texto}
    this.cartaoPendente = null;       // ferramenta Cartão (só projeto): {pagina, rect, latex, ...}
    this.traduzindoIds = new Set();   // traduções aguardando o modelo responder
    this.textos = new Map();          // página → itens de texto (para o marca-texto grudar nas palavras)
    this.esperando = new Set();       // modo leitura: marcas enviadas ao agente, esperando a resposta
    this.respostaAberta = null;       // modo leitura: a marca cuja resposta está aberta no PDF
    this._geometriaCaixas = new Map(); // posição/tamanho escolhidos pelo usuário nas caixas da revisão
    this._aguardandoEncerramento = false;
    this._aceitouAgente = false;
    this.persistirDepois = debounce(() => this._persistir(), 500);
    cursorBorracha();
    this._barra();
    $('#pdf-rolagem').addEventListener('keydown', (e) => this._teclas(e));
    // barra estreita (painel do agente ou código ao lado): as ferramentas ficam só com o ícone, numa linha só
    new ResizeObserver(() => this._compactar()).observe($('#lado-pdf'));
    // clicar fora do balão da resposta ou do menu da marca os fecha; clicar numa marca-texto sem ferramenta abre o menu dela
    let cliqueIni = null;
    const pags = $('#pdf-paginas');
    pags.addEventListener('pointerdown', (e) => {
      if (e.button === 0) cliqueIni = { x: e.clientX, y: e.clientY, tinhaSel: !!this.visor.selecionado?.() };
      if (this.respostaAberta && !e.target.closest('.rev-resposta, .rev-selo-marca')) this._fecharResposta();
      if (this.itemAberto && !e.target.closest('.rev-acao-popup, .rev-texto, .rev-marca-nota')) this._fecharItem();
      if (this.perguntaPendente && !this.perguntaPendente.enviando && !e.target.closest('.rev-perg-popup')) { this.perguntaPendente = null; this._geometriaCaixas.delete('perg'); this.desenhar(); }
      if (this.traducaoPendente && !e.target.closest('.rev-trad-conf')) { this.traducaoPendente = null; this._geometriaCaixas.delete('tradconf'); this.desenhar(); }
      if (this.cartaoPendente && !this.cartaoPendente.salvando && !e.target.closest('.rev-cartao-popup')) { this.cartaoPendente = null; this._geometriaCaixas.delete('cartao'); this.desenhar(); }
    });
    pags.addEventListener('click', (e) => {
      if (!this.ativa || this.ferramenta) return;
      if (e.target.closest('.rev-popup, .rev-acao-popup, .rev-perg-popup, .rev-trad-conf, .rev-trad-box, .rev-trad-tag, .rev-cartao-popup, .rev-nota, .rev-selo-marca, .rev-marca-nota, .rev-texto, .pdf-link')) return;
      if (cliqueIni && (Math.hypot(e.clientX - cliqueIni.x, e.clientY - cliqueIni.y) > 4 || cliqueIni.tinhaSel)) return;
      if (this.visor.selecionado?.()) return;
      const pag = e.target.closest('.pagina');
      const cam = pag?.querySelector('.rev-camada');
      if (!pag || !cam) return;
      const i = +pag.dataset.i;
      const ponto = this._paraPdf(i, e, cam);
      const hitTrad = this._tocados(i, ponto, 2).filter((x) => x.tipo === 'traducao').at(-1);
      if (hitTrad) {
        e.stopPropagation();
        this._alternarTraducao(hitTrad.id);
        return;
      }
      const hit = this._tocados(i, ponto, 2).filter((x) => x.tipo === 'marca').at(-1);
      if (!hit) return;
      e.stopPropagation();
      this._abrirItem(hit.id);
    }, true);
  }

  get visor() { return this.app.visor; }
  get ativa() { return this.visor.raiz === '::revisao'; }
  // a revisão pode ser desligada nas configurações: some o botão, a aba e as ferramentas (as marcas ficam guardadas)
  get ligada() { return !!this.app.leitura || this.app.cfg.revisao_ativa !== false; }   // no modo leitura, sempre
  get disponivel() { return this.ligada && !!this.info.existe; }
  podeClicar() { return this.clicavel && !this.ferramenta; }

  async carregarInfo() {
    this.info = await rpc('revisao').catch(() => ({ existe: false }));
    this.itens = this.info.itens || [];
    this.clicavel = !!this.info.clicavel;
    this.historico = [];
    this.textos.clear();
    this._geometriaCaixas.clear();
    this._aguardandoEncerramento = false;
    this._aceitouAgente = false;
    this._atualizarBarra();
    return this.info;
  }

  // ------------------------------------------------------------ criar / recomeçar / excluir
  async criar() {
    if (!this.app.projeto) return false;
    const raiz = this.app.raizAtiva || this.app.projeto.principal;
    try {
      this.info = await rpc('revisao_criar', { raiz });
    } catch (e) { avisar(e.message, 'aviso'); return false; }
    const pos = this.visor.raiz && this.visor.raiz !== '::revisao' ? this.visor.posicao() : this.visor.posicoes[raiz];
    if (pos) this.visor.restaurar('::revisao', { ...pos });
    this.itens = []; this.clicavel = false; this.historico = []; this.textos.clear();
    this._aguardandoEncerramento = false; this._aceitouAgente = false;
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
    this._aguardandoEncerramento = false; this._aceitouAgente = false;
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
      <button class="rev-ferr" id="bt-rev-claude"></button>
      <button class="rev-ferr" id="bt-rev-perguntar"></button>
      <button class="rev-ferr" id="bt-rev-clicavel">${icone('clicavel')}<span>Corrigir manualmente</span></button>
      <button class="botao primario" id="bt-rev-salvar">${icone('salvar')}Salvar PDF</button>
      <button class="bt-mini" id="bt-rev-mais" title="Mais opções da revisão">${icone('maisOpcoes')}</button>`;
    $$('.rev-ferr[data-f]', b).forEach((bt) => {
      // 3.15: texto já selecionado no PDF + Marca-texto / Traduzir / '?' age direto na seleção
      bt.onpointerdown = () => {
        const f = bt.dataset.f;
        this._selecaoGuardada = (f === 'marca' || f === 'traduzir' || f === 'perguntar') ? this._selecaoNoPdf() : null;
      };
      bt.onclick = () => {
        const f = bt.dataset.f;
        if (f === 'traduzir' && (!this.app.leitura || this.app.leitura.eh_dicionario)) return;
        if (f === 'cartao' && this.app.leitura) return;
        const sel = (f === 'marca' || f === 'traduzir' || f === 'perguntar') ? this._selecaoGuardada || this._selecaoNoPdf() : null;
        this._selecaoGuardada = null;
        if (sel && f === 'marca' && this._marcarSelecao(sel)) return;
        if (sel && f === 'traduzir' && this._prepararTraducaoSelecao(sel)) return;
        if (sel && f === 'perguntar' && this._prepararPerguntaSelecao(sel)) return;
        this.escolher(this.ferramenta === f ? null : f);
      };
    });
    $('#bt-rev-desfazer').onclick = () => this.desfazer();
    $('#bt-rev-clicavel').onclick = () => this.alternarClicavel();
    $('#bt-rev-claude').onclick = () => this.escolherAgente();
    $('#bt-rev-perguntar').onclick = () => leitura.perguntar(this.app);
    // a barra nasce antes do painel dos agentes (app.iniciar): o nome entra logo depois
    setTimeout(() => {
      this._botaoAgente();
      if (!this._ouvindoAgente && this.app.assistente) { this._ouvindoAgente = true; this.app.assistente.aoTrocar.add(() => this._botaoAgente()); }
    }, 0);
    $('#bt-rev-salvar').onclick = () => this.salvarPdf();
    $('#bt-rev-mais').onclick = (e) => {
      const r = e.currentTarget.getBoundingClientRect();
      if (this.app.leitura) { this._menuLeitura(r); return; }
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

  // "Mais opções" no modo leitura
  _menuLeitura(r) {
    const l = this.app.leitura, respondidas = this.itens.filter((it) => it.resposta).length;
    menu(r.right - 280, r.bottom + 4, [
      l.caminho ? { texto: 'Mostrar o PDF original na pasta', icone: 'externo', acao: () => rpc('mostrar_na_pasta', { c: l.caminho }) } : null,
      respondidas ? { texto: `Apagar as respostas (${respondidas})`, icone: 'borracha', acao: () => this.apagarRespostas() } : null,
      { texto: 'Apagar todas as marcas', icone: 'borracha', acao: () => this.apagarTudo() },
      '-',
      { texto: 'Esquecer esta leitura', icone: 'lixeira', perigo: true, acao: () => leitura.esquecer(this.app, l) },
    ]);
  }

  async apagarRespostas() {
    const ok = await confirmar('Apagar as respostas?', 'As marcas ficam; as respostas dos agentes guardadas nelas somem (Ctrl+Z desfaz). A conversa no painel continua.', { sim: 'Apagar', perigo: true });
    if (ok) this._mudar(() => { for (const it of this.itens) { delete it.resposta; delete it.agente; if (it.estado === 'respondida') delete it.estado; } });
  }

  _atualizarBarra() {
    if (this.ferramenta === 'traduzir' && (!this.app.leitura || this.app.leitura.eh_dicionario)) this.ferramenta = null;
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
    cl.title = this.clicavel ? 'Corrigir manualmente: um clique na revisão leva ao trecho do código LaTeX (clique para desligar)'
      : 'Corrigir manualmente: depois de revisar tudo, um clique em cada marca leva ao trecho no código LaTeX';
    const quando = this.info.criada ? new Date(this.info.criada * 1000).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
    const l = this.app.leitura;
    $('.rev-selo', b).innerHTML = l ? `${icone('lerPdf')}<span>Leitura</span>` : `${icone('revisao')}<span>Revisão</span>`;
    $('.rev-selo', b).title = l ? `${l.nome}${l.caminho ? '\n' + l.caminho : ''}\nAs marcas e as respostas ficam guardadas sozinhas.`
      : `Cópia fixa do PDF${quando ? ' de ' + quando : ''}: não muda quando o projeto compila.`;
    const salvar = $('#bt-rev-salvar');
    salvar.title = l ? `Salvar uma cópia anotada ao lado do original ("${l.nome} — anotado.pdf"), com as perguntas e as respostas. O original não muda.`
      : 'Salvar o PDF de revisão, com as marcas como anotações de verdade';
    $('#bt-pdf-revisao').title = this.info.existe ? 'Abrir a revisão (cópia fixa do PDF, com as suas marcas)' : 'Revisar: criar uma cópia fixa deste PDF para ler de uma vez e marcar o que precisa mudar';
    const pags = $('#pdf-paginas');
    pags.dataset.ferramenta = this.ferramenta || '';
    pags.classList.toggle('rev-clicavel', this.ativa && this.podeClicar());
  }

  _compactar() {
    const b = $('#rev-barra');
    if (!b.offsetParent) return;
    b.classList.remove('compacta', 'compacta2');
    const quebrou = () => { const vis = [...b.children].filter((x) => x.offsetParent); return vis.some((x) => x.offsetTop > vis[0].offsetTop + 8); };
    if (quebrou()) b.classList.add('compacta');           // 1º: as ferramentas só com o ícone
    if (quebrou()) b.classList.add('compacta2');          // 2º: o selo (Leitura/Revisão) também
  }

  // a seleção de texto atual, se estiver dentro do PDF (Range copiado) ou null
  _selecaoNoPdf() {
    const sel = window.getSelection?.();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
    const r = sel.getRangeAt(0);
    if (!this.visor.cont.contains(r.commonAncestorContainer) || !r.toString().trim()) return null;
    return r.cloneRange();
  }

  _extrairSelecaoQuads(range) {
    const porPagina = new Map();
    for (const q of range.getClientRects()) {
      if (q.width < 1 || q.height < 1) continue;
      const cx = q.left + q.width / 2, cy = q.top + q.height / 2;
      const i = this.visor.paginas.findIndex((p) => { const r = p.div.getBoundingClientRect(); return cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom; });
      if (i < 0 || !this.visor.paginas[i].pag) continue;
      const r = this.visor.paginas[i].div.getBoundingClientRect(), vp = this._vp(i);
      const a = vp.convertToPdfPoint((q.left - r.left) / r.width * vp.width, (q.top - r.top) / r.height * vp.height);
      const b = vp.convertToPdfPoint((q.right - r.left) / r.width * vp.width, (q.bottom - r.top) / r.height * vp.height);
      const quad = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])].map((v) => Math.round(v * 100) / 100);
      if (!porPagina.has(i)) porPagina.set(i, []);
      porPagina.get(i).push(quad);
    }
    const textoDe = (r) => {
      let t = '';
      const andar = (n) => { for (const f of n.childNodes) { if (f.nodeType === 3) t += f.nodeValue; else if (f.nodeName === 'BR') t += ' '; else andar(f); } };
      andar(r.cloneContents());
      return t;
    };
    const textoDa = (i) => {
      const camada = this.visor.paginas[i].div.querySelector('.textLayer');
      if (!camada || porPagina.size === 1) return textoDe(range);
      const pr = document.createRange();
      pr.selectNodeContents(camada);
      if (range.compareBoundaryPoints(Range.START_TO_START, pr) > 0) pr.setStart(range.startContainer, range.startOffset);
      if (range.compareBoundaryPoints(Range.END_TO_END, pr) < 0) pr.setEnd(range.endContainer, range.endOffset);
      return textoDe(pr);
    };
    return { porPagina, textoDa };
  }

  // transforma a seleção em marcas de marca-texto (uma por página). true se marcou algo
  _marcarSelecao(range) {
    const { porPagina, textoDa } = this._extrairSelecaoQuads(range);
    if (!porPagina.size) return false;
    this._mudar(() => {
      for (const [i, quads] of porPagina) {
        this.itens.push({ id: novoId(), tipo: 'marca', pagina: i, cor: this.cor.marca, quads, texto: textoDa(i).replace(/\s+/g, ' ').trim().slice(0, 4000) });
      }
    });
    window.getSelection()?.removeAllRanges();
    return true;
  }

  // seleção de texto + botão Traduzir (somente modo leitura): abre confirmação OK logo abaixo do trecho
  _prepararTraducaoSelecao(range) {
    if (!this.app.leitura || this.app.leitura.eh_dicionario) return false;
    const { porPagina, textoDa } = this._extrairSelecaoQuads(range);
    if (!porPagina.size) return false;
    const [[i, quads]] = [...porPagina.entries()];
    const texto = textoDa(i).replace(/\s+/g, ' ').trim().slice(0, 2000);
    window.getSelection()?.removeAllRanges();
    this._abrirConfirmarTraducao(i, quads, texto);
    return true;
  }

  // seleção de texto + botão '?': abre a pergunta rápida já com o trecho selecionado
  _prepararPerguntaSelecao(range) {
    const { porPagina, textoDa } = this._extrairSelecaoQuads(range);
    if (!porPagina.size) return false;
    const [[i, quads]] = [...porPagina.entries()];
    const texto = textoDa(i).replace(/\s+/g, ' ').trim().slice(0, 2000);
    window.getSelection()?.removeAllRanges();
    const ult = quads[quads.length - 1];
    this._abrirPerguntaRapida(i, ult[2] + 4, ult[3] + 4, texto, quads);
    return true;
  }

  escolher(f) {
    if (f === 'traduzir' && (!this.app.leitura || this.app.leitura.eh_dicionario)) return;
    if (f === 'cartao' && this.app.leitura) return;
    this.ferramenta = f;
    this._fecharNota();
    this._fecharItem();
    this.perguntaPendente = null;
    this.traducaoPendente = null;
    this.cartaoPendente = null;
    this._atualizarBarra();
    this.desenhar();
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

  // ------------------------------------------------------------ corrigir com o Claude
  // A caixa de uma marca em pontos do PDF (origem embaixo): [x0, y0, x1, y1]
  _caixaMarca(it) {
    if (it.tipo === 'marca' || it.tipo === 'traducao') {
      const xs = it.quads.flatMap((q) => [q[0], q[2]]), ys = it.quads.flatMap((q) => [q[1], q[3]]);
      return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    }
    if (it.tipo === 'caneta') {
      const xs = it.pontos.map((p) => p[0]), ys = it.pontos.map((p) => p[1]);
      return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    }
    if (it.tipo === 'nota') return [it.x, it.y - TAM_NOTA, it.x + TAM_NOTA, it.y];
    return [it.x, it.y - (it.altura || 14), it.x + (it.largura || 60), it.y];
  }

  // o texto do PDF em volta da marca (para o Claude achar o lugar certo no código)
  async _textoPerto(it) {
    if (it.tipo === 'marca' || it.tipo === 'traducao') return it.texto || '';
    const [x0, y0, x1, y1] = this._caixaMarca(it);
    const itens = await this._textoDaPagina(it.pagina);
    const meio = (y0 + y1) / 2, perto = it.tipo === 'caneta' ? 4 : 12;
    const linhas = itens.filter((t) => t.base >= y0 - perto && t.base <= y1 + perto || Math.abs(t.base - meio) < 9);
    const escolhidos = it.tipo === 'caneta' ? linhas.filter((t) => t.x1 >= x0 - 20 && t.x0 <= x1 + 20) : linhas;
    return escolhidos.sort((a, b) => b.base - a.base || a.x0 - b.x0).map((t) => t.s).join(' ').replace(/\s+/g, ' ').trim().slice(0, 500);
  }

  // recorte do PDF em volta da marca, com a marca desenhada por cima
  async _recorte(it, { mx = 150, my = 22, largura = 520 } = {}) {
    const pag = await this.visor.garantirPagina(it.pagina);
    if (!pag) return null;
    const vp1 = pag.getViewport({ scale: 1 });
    const [x0, y0, x1, y1] = this._caixaMarca(it);
    const a = vp1.convertToViewportPoint(x0, y1), b = vp1.convertToViewportPoint(x1, y0);
    const cx0 = Math.max(0, Math.min(a[0], b[0]) - mx), cx1 = Math.min(vp1.width, Math.max(a[0], b[0]) + mx);
    const cy0 = Math.max(0, Math.min(a[1], b[1]) - my), cy1 = Math.min(vp1.height, Math.max(a[1], b[1]) + my);
    const esc = Math.min(largura > 600 ? 3 : 2.2, largura / Math.max(1, cx1 - cx0));
    const vp = pag.getViewport({ scale: esc, offsetX: -cx0 * esc, offsetY: -cy0 * esc });
    const cv = document.createElement('canvas');
    cv.width = Math.ceil((cx1 - cx0) * esc); cv.height = Math.ceil((cy1 - cy0) * esc);
    const g = cv.getContext('2d', { alpha: false });
    g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
    try { await pag.render({ canvasContext: g, viewport: vp, canvas: cv }).promise; } catch (e) { return null; }
    const pt = (x, y) => vp.convertToViewportPoint(x, y);
    g.save();
    if (it.tipo === 'marca') {
      g.globalAlpha = 0.38; g.fillStyle = it.cor;
      for (const q of it.quads) { const [ax, ay] = pt(q[0], q[3]), [bx, by] = pt(q[2], q[1]); g.fillRect(ax, ay, bx - ax, by - ay); }
    } else if (it.tipo === 'caneta') {
      g.strokeStyle = it.cor; g.lineWidth = Math.max(1.5, it.largura * esc); g.lineCap = 'round'; g.lineJoin = 'round';
      g.beginPath(); it.pontos.forEach(([x, y], k) => { const [px, py] = pt(x, y); if (k) g.lineTo(px, py); else g.moveTo(px, py); }); g.stroke();
    } else if (it.tipo === 'nota') {
      const [px, py] = pt(it.x, it.y);
      g.fillStyle = '#ffd43b'; g.strokeStyle = '#b08800'; g.lineWidth = 1.2;
      g.fillRect(px, py, TAM_NOTA * esc, TAM_NOTA * esc); g.strokeRect(px, py, TAM_NOTA * esc, TAM_NOTA * esc);
    } else {
      const [px, py] = pt(it.x, it.y);
      g.fillStyle = it.cor; g.font = `${it.tamanho * esc}px Inter, sans-serif`; g.textBaseline = 'top';
      g.fillText(it.texto.split('\n')[0].slice(0, 80), px, py);
    }
    g.restore();
    return cv;
  }

  // pontos (página a partir de 1, x e y a partir do alto) para achar a marca no código
  _pontos(it) {
    const vp = this.visor.paginas[it.pagina]?.pag?.getViewport({ scale: 1 });
    if (!vp) return [];
    const [x0, y0, x1, y1] = this._caixaMarca(it);
    const crus = it.tipo === 'marca' ? [[it.quads[0][0] + 2, (it.quads[0][1] + it.quads[0][3]) / 2], [it.quads.at(-1)[2] - 2, (it.quads.at(-1)[1] + it.quads.at(-1)[3]) / 2]]
      : it.tipo === 'caneta' ? [[(x0 + x1) / 2, y1], [(x0 + x1) / 2, (y0 + y1) / 2], [(x0 + x1) / 2, y0]]
        : [[(x0 + x1) / 2, (y0 + y1) / 2]];
    return crus.map(([x, y]) => { const [vx, vy] = vp.convertToViewportPoint(x, y); return [it.pagina + 1, vx, vy]; });
  }

  // "Revisar com o agente": o botão abre a escolha do agente; a janela de envio ainda deixa trocar
  _botaoAgente() {
    const b = $('#bt-rev-claude');
    if (!b || !this.app.assistente) return;
    b.innerHTML = `${icone('assistente')}<span>Revisar com o agente</span>${icone('setaBaixo', 'seta')}`;
    b.title = 'Revisar com o agente: escolha o Claude, o Antigravity ou o Codex, e ele corrige no código o que você marcou (você confere a lista antes)';
    const p = $('#bt-rev-perguntar');
    p.innerHTML = `${icone('pergunta')}<span>Perguntar ao agente</span>`;
    p.title = `Perguntar a um agente de IA (Claude, Antigravity ou Codex: você escolhe) sobre o que você marcou: marca-texto = explique este trecho; nota = a sua pergunta.`;
  }

  // o botão "Revisar com o agente": primeiro a escolha do agente (o atual vem marcado), depois a janela de envio
  escolherAgente() {
    const as = this.app.assistente, b = $('#bt-rev-claude'), r = b.getBoundingClientRect();
    if (menuDe('rev-agentes')) { fecharMenu(); return; }
    menu(r.left, r.bottom + 4, ORDEM.map((id) => {
      const a = AGENTES[id], est = as.agentes?.[id];
      const situacao = !est ? a.empresa : !est.instalado ? 'não instalado' : !est.logado ? 'sem conta conectada' : a.empresa;
      return { icone: a.icone, texto: `Revisar com o ${a.nome}`, sub: situacao, marcado: id === as.agente, classe: est && (!est.instalado || !est.logado) ? 'fraco' : '',
        acao: () => { as.trocar(id); if (as.agente === id) this.corrigirComClaude(); } };
    }), 'rev-agentes');
    as.atualizarAgentes?.();
  }

  async corrigirComClaude() {
    const marcas = this.itens.filter((it) => it.tipo !== 'traducao').sort((a, b) => a.pagina - b.pagina || this._caixaMarca(b)[3] - this._caixaMarca(a)[3]);
    if (!marcas.length) { avisar('Ainda não há marcas nesta revisão: marque o PDF com caneta, marca-texto, texto ou nota.', 'aviso', { tempo: 5000 }); return; }
    if (this.app.assistente.rodando) { avisar('Um agente de IA ainda está trabalhando no pedido anterior.', 'aviso'); return; }
    if (!this.ativa) await this.app.mostrarRevisao();
    this.escolher(null);
    avisar('Achando cada marca no código…', 'info', { tempo: 2000 });
    let onde = [];
    try { onde = await rpc('revisao_mapear', { marcas: marcas.map((it) => ({ id: it.id, pontos: this._pontos(it) })) }); } catch (e) { avisar(e.message, 'aviso', { tempo: 6000 }); }
    const lugar = new Map(onde.map((x) => [x.id, x]));
    const perto = new Map(await Promise.all(marcas.map(async (it) => [it.id, await this._textoPerto(it)])));
    const corpo = el(`<div class="rc">
      <p>Cada marca é um <b>pedido de alteração</b> (o <span class="rc-agente"></span> muda o .tex) ou uma <b>dúvida</b> (ele só responde, sem mexer no código; a resposta fica na marca, na margem do PDF). O tipo vem do que você escreveu: troque se precisar. Só vai o que estiver com ✓.</p>
      <div class="campo"><label>Instrução geral (opcional)</label><input class="entrada" id="rc-geral" placeholder="Ex.: corrija só o que marquei, sem mudar o estilo do texto"></div>
      <div class="rc-lista"></div></div>`);
    const lista = $('.rc-lista', corpo);
    const linhas = [];
    const contar = () => {
      const n = linhas.filter((x) => x.caixa.checked).length;
      const b = $('.modal-pe .primario');
      if (b) { b.textContent = n ? `Enviar ${n} marca${n > 1 ? 's' : ''} ao ${this.app.assistente.nome}` : 'Nenhuma marca escolhida'; b.disabled = !n; }
      const t = $('.rc-modal .modal-cabeca h2');
      if (t) t.textContent = `Revisar com o ${this.app.assistente.nome}`;
      $('.rc-agente', corpo).textContent = this.app.assistente.nome;
    };
    marcas.forEach((it, k) => {
      const l = lugar.get(it.id);
      const pedido = it.tipo === 'nota' || it.tipo === 'texto' ? it.texto : '';
      const feita = it.estado === 'feito' || it.estado === 'respondida';
      const trecho = it.tipo === 'marca' ? (it.texto || '').trim() : '';
      let tipo = it.pedido_tipo || tipoDoPedido(it.instrucao || pedido);
      let escolhido = !!it.pedido_tipo;               // a pessoa trocou à mão: não adivinha mais
      const corStyle = it.cor ? ` style="--marca-cor:${esc(it.cor)}"` : '';
      const cartao = el(`<div class="rc-cartao${feita ? ' rc-feita' : ''}"${corStyle}>
        <label class="rc-marcar"><input type="checkbox"${!feita && (pedido || it.instrucao) ? ' checked' : ''}></label>
        <div class="rc-corpo">
          <div class="rc-topo"><b class="rc-num">${it.cor ? '<span class="rc-cor-ponto"></span>' : ''}M${k + 1}</b>
            ${it.estado === 'feito' ? '<span class="rc-ok">feita ✓</span>' : it.estado === 'respondida' ? '<span class="rc-ok">respondida ✓</span>' : it.estado === 'pendente' ? '<span class="rc-pend">não feita da última vez</span>' : ''}
            <span class="esp"></span>
            <div class="segmentos rc-tipo"><button data-t="editar" title="O agente muda o .tex">Alterar o .tex</button><button data-t="duvida" title="O agente só responde (não mexe no código)">Dúvida</button></div></div>
          ${trecho ? `<blockquote class="rc-trecho">${esc(trecho)}</blockquote>` : '<div class="rc-recorte"></div>'}
          ${pedido ? `<div class="rc-pedido">${esc(pedido)}</div>` : ''}
          ${it.motivo && it.estado === 'pendente' ? `<div class="rc-motivo">Da última vez: ${esc(it.motivo)}</div>` : ''}
          <input class="entrada rc-instrucao" placeholder="${pedido ? 'Algo a mais? (opcional)' : 'O que fazer aqui? Ou a sua pergunta sobre este trecho'}" value="${esc(it.instrucao || '')}">
        </div></div>`);
      const caixa = $('input[type=checkbox]', cartao), instr = $('.rc-instrucao', cartao);
      const marcarTipo = () => $$('.rc-tipo button', cartao).forEach((b) => b.classList.toggle('ativo', b.dataset.t === tipo));
      marcarTipo();
      $$('.rc-tipo button', cartao).forEach((b) => { b.onclick = () => { tipo = b.dataset.t; escolhido = true; marcarTipo(); }; });
      instr.addEventListener('input', () => {
        if (instr.value.trim()) caixa.checked = true;
        if (!escolhido) { tipo = tipoDoPedido(instr.value || pedido); marcarTipo(); }
        contar();
      });
      caixa.addEventListener('change', contar);
      lista.append(cartao);
      const linha = { it, k, caixa, instr, pedido, l, get tipo() { return tipo; }, get escolhido() { return escolhido; } };
      linhas.push(linha);
      if (!trecho) this._recorte(it).then((cv) => { if (cv) $('.rc-recorte', cartao)?.append(cv); });
    });
    // embaixo da lista, a troca de agente (vale também para o painel)
    const sel = seletorAgente(this.app, { rotulo: 'Agente:' });
    sel.classList.add('rc-agentes');
    corpo.append(sel);
    const aoTrocar = () => contar();
    this.app.assistente.aoTrocar.add(aoTrocar);
    const ok = await modal({ titulo: `Revisar com o ${this.app.assistente.nome}`, corpo, classe: 'rc-modal largo', fecharFora: false,
      aoAbrir: () => setTimeout(contar, 0),
      botoes: [{ texto: 'Cancelar', valor: false }, { texto: `Enviar ao ${this.app.assistente.nome}`, classe: 'primario', valor: true }] });
    this.app.assistente.aoTrocar.delete(aoTrocar);
    // o que foi escrito fica guardado na marca, mesmo cancelando
    this._mudar(() => { for (const x of linhas) { x.it.instrucao = x.instr.value.trim(); if (x.escolhido) x.it.pedido_tipo = x.tipo; } });
    if (!ok) return;
    const escolhidas = linhas.filter((x) => x.caixa.checked);
    if (!escolhidas.length) return;
    const geral = $('#rc-geral', corpo).value.trim();
    const blocos = escolhidas.map(({ it, k, pedido, l, tipo }) => {
      const partes = [`M${k + 1} · ${tipo === 'duvida' ? 'DÚVIDA (não altere nenhum arquivo por causa dela: só responda)' : 'PEDIDO DE ALTERAÇÃO (altere o .tex)'} · ${NOMES[it.tipo].toLowerCase()} na página ${it.pagina + 1}${l?.c ? ` · ${l.c}, linha${l.de === l.ate ? ' ' + l.de : `s ${l.de} a ${l.ate}`}` : ''}`];
      const texto = perto.get(it.id);
      if (texto) partes.push(`Trecho do PDF${it.tipo === 'marca' ? ' marcado' : ' perto da marca'}: "${texto}"`);
      const pedidos = [pedido, it.instrucao].filter(Boolean);
      partes.push(`${tipo === 'duvida' ? 'Pergunta' : 'Pedido'}: ${pedidos.length ? pedidos.map((x) => `"${x}"`).join(' / ') : tipo === 'duvida' ? '(nenhuma escrita: explique este trecho)' : '(nenhum: revise este trecho)'}`);
      return partes.join('\n');
    });
    const duvidas = escolhidas.filter((x) => x.tipo === 'duvida'), alteracoes = escolhidas.filter((x) => x.tipo !== 'duvida');
    const contexto = `[Revisão do PDF feita no PhysicsTEX]
O usuário marcou o PDF compilado do projeto. Há dois tipos de marca:
- PEDIDO DE ALTERAÇÃO: corrija no código LaTeX o que foi pedido. Mude só o necessário e mantenha o estilo do texto.
- DÚVIDA: o usuário quer entender o trecho. NÃO altere nenhum arquivo por causa de uma dúvida; responda em português, com clareza e com as fórmulas entre $…$ (ou $$…$$).
Para cada marca vão: o tipo, onde ela fica no código (aproximado, pela ligação PDF→código da cópia de revisão; o arquivo pode ter mudado desde então, então use o trecho do PDF para achar o lugar certo), o trecho do PDF e o pedido ou a pergunta.${geral ? `\nInstrução geral: ${geral}` : ''}

${blocos.join('\n\n')}

No fim da sua resposta:${duvidas.length ? `
- para cada DÚVIDA, um bloco que começa com uma linha exatamente assim: "Resposta M2:" (com o número da marca), seguido da resposta (pode ter várias linhas);` : ''}${alteracoes.length ? `
- para cada PEDIDO DE ALTERAÇÃO, uma linha exatamente assim: "M1: feito" ou "M1: não feito — motivo".` : ''}`;
    if (this.app.layout === 'abas') this.app.definirLayout('lado');      // código (com o agente) e revisão lado a lado
    const ids = new Map(escolhidas.map(({ it, k }) => [k + 1, it.id]));
    const tipos = new Map(escolhidas.map(({ k, tipo }) => [k + 1, tipo]));
    await this.app.assistente.pedir({
      pedido: [alteracoes.length ? `corrigir ${alteracoes.length} marca${alteracoes.length > 1 ? 's' : ''}` : '', duvidas.length ? `responder ${duvidas.length} dúvida${duvidas.length > 1 ? 's' : ''}` : ''].filter(Boolean).join(' e ').replace(/^./, (c) => c.toUpperCase()) + ' da revisão do PDF', contexto,
      chip: 'marcas da revisão', aoTerminar: (fim) => this._resultadoClaude(ids, fim, tipos),
    });
  }

  // a resposta do agente: "M3: feito" / "M3: não feito — motivo" vira o estado de cada marca
  _resultadoClaude(ids, fim, tipos = new Map()) {
    const texto = String(fim.texto || '');
    const vistos = new Map(), respostas = new Map();
    // "Resposta M2:" + o texto até a próxima resposta, a próxima linha "Mn: feito" ou o fim
    const rxResp = /^[ \t]*[*_#>\s]*Resposta\s+M(\d+)\s*[*_]*\s*:[*_]*[ \t]*([\s\S]*?)(?=^[ \t]*[*_#>\s]*Resposta\s+M\d+\s*[*_]*\s*:|^\s*[-*•]?\s*\**\s*M\d+\s*\**\s*[:—–-]\s*\**\s*(?:n[ãa]o\s+feit[oa]|feit[oa]|parcial)|(?![\s\S]))/gim;
    for (const m of texto.matchAll(rxResp)) if (m[2].trim()) respostas.set(+m[1], m[2].trim());
    const rx = /^\s*[-*•]?\s*\**\s*M(\d+)\s*\**\s*[:—–-]\s*\**\s*(n[ãa]o\s+feit[oa]|feit[oa]|parcial)\**\s*(?:[—–:-]\s*(.*))?$/gim;
    for (const m of texto.matchAll(rx)) vistos.set(+m[1], { feito: /^feit/i.test(m[2]), motivo: (m[3] || '').trim() });
    if (!vistos.size && !respostas.size) {
      if (fim.ok) { avisar(`O ${this.app.assistente.nomeDe(fim.agente)} terminou. Confira as mudanças; ao aceitar e fechar o painel do agente, a revisão se encerra.`, 'info', { tempo: 7000 }); this._fecharDepoisDoAgente(fim); }
      return;
    }
    let feitas = 0, pendentes = 0, respondidas = 0;
    this._mudar(() => {
      for (const [n, id] of ids) {
        const it = this.itens.find((x) => x.id === id);
        if (!it) continue;
        if (respostas.has(n)) {
          it.resposta = respostas.get(n); it.estado = 'respondida'; it.agente = fim.agente; it.rotulo = `M${n}`; it.motivo = '';
          respondidas++;
          continue;
        }
        const v = vistos.get(n);
        if (!v) continue;
        it.estado = v.feito ? 'feito' : 'pendente';
        it.motivo = v.feito ? '' : v.motivo;
        if (v.feito) feitas++; else pendentes++;
      }
    });
    const partes = [];
    if (feitas + pendentes) partes.push(`fez ${feitas} de ${feitas + pendentes} alteraç${feitas + pendentes > 1 ? 'ões' : 'ão'}${pendentes ? ` (${pendentes} em destaque na revisão)` : ''}`);
    if (respondidas) partes.push(`respondeu ${respondidas} dúvida${respondidas > 1 ? 's' : ''} (as respostas estão no painel e nos selos M da aba Revisão)`);
    const temEdicoes = !!(fim.editados?.length || this.app.editor.temClaudePendente());
    const fecho = temEdicoes ? 'Aceite as mudanças e feche o painel do agente para encerrar a revisão.' : 'Feche o painel do agente para encerrar a revisão.';
    avisar(`O ${this.app.assistente.nomeDe(fim.agente)} ${partes.join(' e ')}. ${fecho}`, pendentes ? 'aviso' : 'ok', { tempo: 9000 });
    this._fecharDepoisDoAgente(fim);
  }

  // Terminada a revisão com o agente, o lado do PDF volta ao compilado; a aba/cópia de revisão fecha de vez
  // assim que o usuário aceitar as mudanças no código e fechar o painel do agente (em qualquer ordem).
  async _fecharDepoisDoAgente(fim = {}) {
    this.escolher(null);
    if (this.app.fontePdf === 'revisao') await this.app.mostrarFonte('compilado');
    if (this.app.projeto && !this.app.leitura) {
      const temEdicoes = !!(fim.editados?.length || this.app.editor.temClaudePendente());
      this._aguardandoEncerramento = true;
      this._aceitouAgente = !temEdicoes;
      this.app.compilar?.();
      this._tentarEncerrarRevisao();
    }
  }

  aoDecidirAgente(aceitar) {
    if (!this._aguardandoEncerramento) return;
    if (!aceitar) {
      this._aguardandoEncerramento = false;
      this._aceitouAgente = false;
      return;
    }
    if (!this.app.editor.temClaudePendente()) {
      this._aceitouAgente = true;
      this._tentarEncerrarRevisao();
    }
  }

  aoFecharAssistente() {
    if (!this._aguardandoEncerramento) return;
    this._tentarEncerrarRevisao();
  }

  async _tentarEncerrarRevisao() {
    if (!this._aguardandoEncerramento || this.app.leitura || !this.info?.existe) return;
    if (!this._aceitouAgente || this.app.editor.temClaudePendente()) return;
    if (this.app.assistente?.visivel) return;
    this._aguardandoEncerramento = false;
    this._aceitouAgente = false;
    await rpc('revisao_excluir').catch(() => {});
    this.info = { existe: false };
    this.itens = [];
    this.escolher(null);
    if (this.app.fontePdf === 'revisao') await this.app.mostrarFonte('compilado');
    this._atualizarBarra();
    this.app.abas.render();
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
      const nome = r.c.split(/[/\\]/).pop();
      const msg = this.app.leitura
        ? `PDF anotado salvo: "${nome}"${r.paginas_resumo ? ', com as perguntas e as respostas no fim' : ''}. Clique para ver na pasta.`
        : `Revisão salva em "${r.c}"${r.paginas_resumo ? ', com uma página final listando as notas' : ''}. Clique para ver na pasta.`;
      avisar(msg, 'ok', { tempo: 7000, clique: () => rpc('mostrar_na_pasta', { c: r.c }) });
    } catch (e) { avisar('Não consegui salvar o PDF: ' + e.message, 'erro', { tempo: 8000 }); }
    bt.disabled = false;
  }

  _teclas(e) {
    if (!this.ativa) return;
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); e.stopPropagation(); this.desfazer(); }
    else if (e.key === 'Escape' && this.traducaoPendente) { e.preventDefault(); this.traducaoPendente = null; this.desenhar(); }
    else if (e.key === 'Escape' && this.cartaoPendente && !this.cartaoPendente.salvando) { e.preventDefault(); this.cartaoPendente = null; this.desenhar(); }
    else if (e.key === 'Escape' && this.perguntaPendente && !this.perguntaPendente.enviando) { e.preventDefault(); this.perguntaPendente = null; this.desenhar(); }
    else if (e.key === 'Escape' && this.itemAberto) { e.preventDefault(); this._fecharItem(); }
    else if (e.key === 'Escape' && this.respostaAberta) { e.preventDefault(); this._fecharResposta(); }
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

  // Conferência antes de pôr uma marca (2026-11-29: pontos da caneta caíram ~4 linhas abaixo do clique numa página,
  // e o problema sumiu depois de rolar para outra página e voltar; não reproduzido em teste). A marca só entra se o
  // desenho da página está atualizado (desta versão e deste zoom) e alinhado com a camada dos cliques. Se não estiver:
  // redesenha, pede outro clique e anota tudo em <cache>/diagnostico.log para achar a causa.
  _paginaAlinhada(i, cam, e) {
    const v = this.visor, p = v.paginas[i];
    if (!p) return true;
    const canvas = p.canvas || p.div.querySelector('canvas');
    const rc = cam.getBoundingClientRect(), rd = p.div.getBoundingClientRect(), rv = canvas?.getBoundingClientRect();
    const desatualizado = !canvas || p.versao !== v.versao || p.escala !== v.escala;
    const torto = (a, b) => b && (Math.abs(a.top - b.top) > 2 || Math.abs(a.height - b.height) > 2 || Math.abs(a.left - b.left) > 2);
    const desalinhado = torto(rc, rd) || torto(rc, rv);
    if (!desatualizado && !desalinhado) return true;
    const arred = (r) => r ? [r.left, r.top, r.width, r.height].map(Math.round).join(',') : '-';
    rpc('diagnostico', { texto: `revisao: clique na pagina ${i} ${desatualizado ? 'DESATUALIZADA' : ''} ${desalinhado ? 'DESALINHADA' : ''}`
      + ` | clique ${Math.round(e.clientX)},${Math.round(e.clientY)} | camada ${arred(rc)} | pagina ${arred(rd)} | desenho ${arred(rv)}`
      + ` | p.versao ${p.versao} visor.versao ${v.versao} p.escala ${p.escala} visor.escala ${v.escala} zoom ${v.zoom}`
      + ` | raiz ${v.raiz} rolagem ${Math.round(v.rolagem.scrollTop)} pag ${p.pag ? 'ok' : 'nao carregada'} dpr ${devicePixelRatio}` }).catch(() => {});
    v._renderizar?.(i);
    this.desenhar(i);
    avisar('A página ainda estava sendo redesenhada: clique de novo.', 'aviso', { tempo: 3500 });
    return false;
  }

  // retângulo do PDF ([x0, y0, x1, y1]) → caixa na tela (unidades do viewBox)
  _caixa(i, [x0, y0, x1, y1]) {
    const [a, b] = this._naTela(i, x0, y0), [c, d] = this._naTela(i, x1, y1);
    return { x: Math.min(a, c), y: Math.min(b, d), w: Math.abs(c - a), h: Math.abs(d - b) };
  }

  // ------------------------------------------------------------ texto da página (para o marca-texto)
  async _textoDaPagina(i) {
    if (this.textos.has(i)) return this.textos.get(i);
    const pag = await this.visor.garantirPagina(i);
    if (!pag) return [];
    const prom = pag.getTextContent().then((tc) => tc.items.filter((it) => it.str && it.str.trim() !== '' || it.str === ' ').map((it) => {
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
    requestAnimationFrame(() => this._compactar());
    if (!ativa) { $$('#pdf-paginas .rev-camada').forEach((c) => c.remove()); this.notaAberta = null; this.itemAberto = null; this.perguntaPendente = null; this.traducaoPendente = null; this.cartaoPendente = null; this._geometriaCaixas.clear(); }
    else this.desenhar();
    this._atualizarBarra();
  }

  desenhar(so = null) {
    if (!this.ativa) return;
    clearTimeout(this._tTexto);
    this._tTexto = setTimeout(() => { if (this.ativa) this.visor._visiveis().forEach((k) => this.visor.paginas[k]?.pag && this._textoDaPagina(k)); }, 300);
    this.visor.paginas.forEach((p, i) => {
      if (!p.pag || (so != null && i !== so)) return;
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
          const dica = it.instrucao?.trim() ? `${it.instrucao.trim()}\n—\n${it.texto || 'Trecho marcado'}` : (it.texto || 'Trecho marcado');
          s += `<g class="rev-item rev-marca${estadoCls(it)}" data-id="${it.id}" fill="${it.cor}">${it.quads.map((q) => { const c = this._caixa(i, q); return `<rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" rx="1"/>`; }).join('')}<title>${esc(dica)}</title></g>`;
          if (it.instrucao?.trim() && it.quads?.length) {
            const q0 = it.quads[0];
            const [bx, by] = this._naTela(i, q0[2], q0[3]);
            const badge = el(`<button class="rev-marca-nota${this.itemAberto === it.id ? ' aberto' : ''}" data-id="${it.id}" style="left:${bx / vp.width * 100}%;top:${by / vp.height * 100}%;--c:${it.cor}" title="${esc(it.instrucao.trim())}">${icone('nota')}</button>`);
            badge.addEventListener('pointerdown', (e) => e.stopPropagation());
            badge.addEventListener('click', (e) => { e.stopPropagation(); this._abrirItem(it.id); });
            html.append(badge);
          }
        } else if (it.tipo === 'caneta') {
          const pts = it.pontos.map(([x, y]) => this._naTela(i, x, y).map((v) => v.toFixed(2)).join(',')).join(' ');
          s += `<g class="rev-item rev-caneta${estadoCls(it)}" data-id="${it.id}"><polyline points="${pts}" stroke="${it.cor}" stroke-width="${it.largura}" fill="none" stroke-linecap="round" stroke-linejoin="round"/><polyline class="rev-alvo" points="${pts}" stroke-width="${Math.max(8, it.largura * 4)}" fill="none"/></g>`;
        } else if (it.tipo === 'texto') {
          const [vx, vy] = this._naTela(i, it.x, it.y);
          const t = el(`<div class="rev-item rev-texto${estadoCls(it)}" data-id="${it.id}" style="left:${vx / vp.width * 100}%;top:${vy / vp.height * 100}%;color:${it.cor};font-size:calc(var(--esc) * ${it.tamanho}px)"></div>`);
          t.textContent = it.texto;
          html.append(t);
        } else if (it.tipo === 'traducao') {
          const dica = it.traducao ? `Tradução: ${it.traducao}\n—\nClique para mostrar/esconder` : 'Traduzindo…';
          s += `<g class="rev-item rev-trad" data-id="${it.id}">${it.quads.map((q) => {
            const c = this._caixa(i, q);
            const yLin = (c.y + c.h).toFixed(2);
            return `<rect class="rev-trad-fundo" x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" rx="2"/><line class="rev-trad-linha" x1="${c.x}" y1="${yLin}" x2="${c.x + c.w}" y2="${yLin}"/>`;
          }).join('')}<title>${esc(dica)}</title></g>`;
          if (it.quads?.length) {
            const [x0, y0, , y1] = this._caixaMarca(it);
            const q0 = it.quads[0];
            const [tx, ty] = this._naTela(i, q0[0], q0[3]);
            const tag = el(`<button class="rev-trad-tag${it.oculta ? ' ocultada' : ''}" data-id="${it.id}" style="left:${tx / vp.width * 100}%;top:${ty / vp.height * 100}%" title="${it.oculta ? 'Mostrar tradução' : 'Esconder tradução'}">${icone('traducao')}</button>`);
            tag.addEventListener('pointerdown', (e) => e.stopPropagation());
            tag.addEventListener('click', (e) => { e.stopPropagation(); this._alternarTraducao(it.id); });
            html.append(tag);

            if (!it.oculta || this.traduzindoIds.has(it.id)) {
              const [bx, by] = this._naTela(i, x0, y0);
              const esperando = this.traduzindoIds.has(it.id);
              const box = esperando
                ? el(`<div class="rev-trad-box carregando" data-id="${it.id}" style="left:${bx / vp.width * 100}%;top:${by / vp.height * 100}%" title="Traduzindo trecho…">
                    <span class="rev-trad-ic">${icone('traducao')}</span>
                  </div>`)
                : el(`<div class="rev-trad-box" data-id="${it.id}" style="left:${bx / vp.width * 100}%;top:${by / vp.height * 100}%">
                    <span class="rev-trad-ic" title="Arraste para mover">${icone('traducao')}</span>
                    <span class="rev-trad-txt">${esc(it.traducao || '')}</span>
                    <button class="bt-mini rev-trad-esc" title="Recolher tradução">${icone('menos')}</button><button class="bt-mini rev-trad-del" title="Apagar tradução">${icone('lixeira')}</button>
                  </div>`);
              box.addEventListener('pointerdown', (e) => e.stopPropagation());
              box.addEventListener('click', (e) => e.stopPropagation());
              $('.rev-trad-esc', box)?.addEventListener('click', () => this._alternarTraducao(it.id));
              $('.rev-trad-del', box)?.addEventListener('click', () => this._mudar(() => { this.itens = this.itens.filter((x) => x.id !== it.id); }));
              html.append(box);
              if (!esperando) {
                this._tornarFlutuante(box, { alca: $('.rev-trad-ic', box), chave: `trad:${it.id}`, minW: 200, minH: 48 });
              }
              requestAnimationFrame(() => {
                if (box.dataset.posTravada) return;
                const pg = box.closest('.pagina')?.getBoundingClientRect(), r = box.getBoundingClientRect();
                if (pg && r.right > pg.right - 6) box.style.marginLeft = `${-(r.right - pg.right + 10)}px`;
              });
            }
          }
        } else if (it.tipo === 'nota') {
          const [vx, vy] = this._naTela(i, it.x, it.y);
          const ehPerg = it.origem === 'pergunta';
          const dica = ehPerg && it.pergunta ? `Pergunta: ${it.pergunta}\n—\n${it.texto}` : it.texto;
          const n = el(`<div class="rev-item rev-nota${ehPerg ? ' rev-nota-ia' : ''}${estadoCls(it)}${this.notaAberta === it.id ? ' aberta' : ''}" data-id="${it.id}" style="left:${vx / vp.width * 100}%;top:${vy / vp.height * 100}%" title="${esc(dica)}"><span class="rev-postit${ehPerg ? ' rev-postit-ia' : ''}">${ehPerg ? '?' : ''}</span></div>`);
          html.append(n);
          if (this.notaAberta === it.id) this._popupNota(n, it);
        }
      }
      if (this.traducaoPendente?.pagina === i) {
        s += `<g class="rev-trad rev-previa">${this.traducaoPendente.quads.map((q) => {
          const c = this._caixa(i, q);
          const yLin = (c.y + c.h).toFixed(2);
          return `<rect class="rev-trad-fundo" x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" rx="2"/><line class="rev-trad-linha" x1="${c.x}" y1="${yLin}" x2="${c.x + c.w}" y2="${yLin}"/>`;
        }).join('')}</g>`;
      }
      if (this.perguntaPendente?.pagina === i && this.perguntaPendente.quads?.length) {
        s += `<g class="rev-perg-previa">${this.perguntaPendente.quads.map((q) => {
          const c = this._caixa(i, q);
          return `<rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" rx="2"/>`;
        }).join('')}</g>`;
      }
      if (this.cartaoPendente?.pagina === i && this.cartaoPendente.rect) {
        const c = this._caixa(i, this.cartaoPendente.rect);
        s += `<g class="rev-cartao-previa"><rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" rx="3"/></g>`;
      }
      svg.innerHTML = s;
      if (this.app.leitura || this.itens.some((it) => it.pagina === i && it.resposta)) this._selos(i, vp, html);
      if (this.itemAberto) {
        const it = this.itens.find((x) => x.id === this.itemAberto && x.pagina === i && (x.tipo === 'marca' || x.tipo === 'texto'));
        if (it) this._popupItem(html, it, i, vp);
      }
      if (this.perguntaPendente?.pagina === i) this._popupPerguntaRapida(html, this.perguntaPendente, i, vp);
      if (this.traducaoPendente?.pagina === i) this._popupConfirmarTraducao(html, this.traducaoPendente, i, vp);
      if (this.cartaoPendente?.pagina === i) this._popupCriarCartao(html, this.cartaoPendente, i, vp);
      const aberto = [this.notaAberta, this.respostaAberta, this.itemAberto].filter(Boolean);
      const temPend = this.perguntaPendente?.pagina === i || this.traducaoPendente?.pagina === i || this.cartaoPendente?.pagina === i || this.itens.some((it) => it.tipo === 'traducao' && it.pagina === i && !it.oculta);
      p.div.classList.toggle('com-nota-aberta', temPend || this.itens.some((it) => aberto.includes(it.id) && it.pagina === i));
    });
  }

  // ------------------------------------------------------------ modo leitura: selos e respostas
  // Cada marca com rótulo ganha um selo (M3) no canto de cima à esquerda: vazado = sem resposta; cheio = respondida;
  // pulsando = esperando o agente. O selo abre a resposta num balão logo embaixo da marca.
  _selos(i, vp, html) {
    const usados = [];                // selos já postos (lado, altura): os da mesma linha ficam lado a lado
    const marcas = this.itens.filter((it) => it.pagina === i && it.rotulo && (this.app.leitura || it.resposta)).sort((a, b) => this._caixaMarca(b)[3] - this._caixaMarca(a)[3]);
    for (const it of marcas) {
      const [x0, y0, x1, y1] = this._caixaMarca(it);
      const [vx, vy] = this._naTela(i, x0, y1);
      // na margem do lado mais perto da marca, na altura da primeira linha dela
      const topo = it.tipo === 'marca' ? it.quads[0] : null;
      const meio = topo ? (topo[1] + topo[3]) / 2 : y1 - Math.min(10, (y1 - y0) / 2);
      const [, my] = this._naTela(i, x0, meio);
      const [ax] = this._naTela(i, x0, meio), [bx] = this._naTela(i, x1, meio);
      const direita = Math.min(ax, bx) > vp.width * 0.5;      // marca na metade direita (2ª coluna, nota na margem direita)
      const lado = direita ? 'd' : 'e';
      const vizinhos = usados.filter((u) => u.lado === lado && Math.abs(u.y - my) < 16).length;
      usados.push({ lado, y: my });
      const estado = this.esperando.has(it.id) ? ' esperando' : it.resposta ? ' respondida' : '';
      const dica = this.esperando.has(it.id) ? `${it.rotulo}: esperando a resposta` : it.resposta ? `${it.rotulo}: clique para ler a resposta` : `${it.rotulo}: ainda sem resposta`;
      let pos = lado === 'e' ? `left:calc(3.2% + ${vizinhos * 46}px)` : `right:calc(3.2% + ${vizinhos * 46}px)`;
      pos += `;top:${my / vp.height * 100}%`;
      if (it.tipo === 'nota') {          // a nota já é a marca: o selo fica no canto dela
        const [nx, ny] = this._naTela(i, it.x + TAM_NOTA, it.y);
        pos = `left:${nx / vp.width * 100}%;top:${ny / vp.height * 100}%`;
        usados.pop();
      }
      const selo = el(`<button class="rev-selo-marca${it.tipo === 'nota' ? ' na-nota' : ''}${estado}${this.respostaAberta === it.id ? ' aberto' : ''}" data-id="${it.id}" style="${pos}" title="${esc(dica)}">${it.rotulo}</button>`);
      selo.addEventListener('pointerdown', (e) => e.stopPropagation());
      selo.addEventListener('click', (e) => {
        e.stopPropagation();
        if (it.resposta) this.abrirResposta(this.respostaAberta === it.id ? null : it.id);
        else if (!this.esperando.has(it.id)) leitura.perguntar(this.app, { so: [it.id] });
      });
      html.append(selo);
      if (this.respostaAberta === it.id && it.resposta) {
        const [, by] = this._naTela(i, x0, y0);
        this._balaoResposta(html, it, vx / vp.width * 100, by / vp.height * 100);
      }
    }
  }

  abrirResposta(id) {
    this.respostaAberta = id;
    this._fecharNota();
    this._fecharItem();
    this.desenhar();
    this.visor.focar();             // o selo clicado é redesenhado: sem isto, o Esc não chegaria ao PDF
  }

  _fecharResposta() {
    if (!this.respostaAberta) return;
    this.respostaAberta = null;
    this.desenhar();
  }

  _balaoResposta(html, it, x, y) {
    const quem = AGENTES[it.agente]?.nome || 'agente';
    const escrita = it.tipo === 'nota' || it.tipo === 'texto' ? it.texto : '';
    const pergunta = [escrita, it.instrucao].filter((t) => t && t.trim()).join(' / ');
    const rotulos = new Set(this.itens.map((x) => x.rotulo).filter(Boolean));
    const b = el(`<div class="rev-popup rev-resposta" style="left:${x}%;top:${y}%">
      <div class="rr-cab"><span class="rr-rotulo">${it.rotulo}</span><span>Resposta do ${esc(quem)}</span><span class="esp"></span>
        <button class="bt-mini rr-fechar" title="Fechar (Esc)">${icone('fechar')}</button></div>
      <div class="rr-pergunta">${pergunta ? `Pergunta: ${esc(pergunta)}` : it.tipo === 'marca' && it.texto ? `Explique: “${esc(it.texto.slice(0, 160))}${it.texto.length > 160 ? '…' : ''}”` : 'Explique este trecho'}</div>
      <div class="rr-texto as-texto">${linkMarcas(markdown(it.resposta, { matematica: true }), rotulos)}</div>
      <div class="rev-popup-pe"><button class="bt-mini rr-apagar" title="Apagar esta resposta (a marca fica)">${icone('lixeira')}</button><span class="esp"></span>
        <button class="botao rr-mais" title="Continuar a conversa sobre esta marca no painel">${icone('pergunta')}Perguntar mais</button></div></div>`);
    b.addEventListener('pointerdown', (e) => e.stopPropagation());
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      const m = e.target.closest('[data-marca]');
      if (m) leitura.irParaMarca(this.app, m.dataset.marca);
    });
    b.addEventListener('wheel', (e) => { const t = $('.rr-texto', b); if (t.scrollHeight > t.clientHeight) e.stopPropagation(); }, { passive: true });
    $('.rr-fechar', b).onclick = () => this._fecharResposta();
    if (this.app.leitura) $('.rr-mais', b).onclick = () => { this._fecharResposta(); leitura.perguntarMais(this.app, it); };
    else $('.rr-mais', b).remove();          // no projeto, a conversa continua no painel do agente
    $('.rr-apagar', b).onclick = () => {
      this.respostaAberta = null;
      this._mudar(() => { const alvo = this.itens.find((x) => x.id === it.id); if (alvo) { delete alvo.resposta; delete alvo.agente; delete alvo.estado; } });
    };
    html.append(b);
    this._tornarFlutuante(b, { alca: $('.rr-cab', b), chave: `resp:${it.id}`, minW: 300, minH: 180 });
    // abre para dentro da página (não passa da borda direita)
    requestAnimationFrame(() => {
      if (b.dataset.posTravada) return;
      const pg = b.closest('.pagina')?.getBoundingClientRect(), r = b.getBoundingClientRect();
      if (pg && r.right > pg.right - 6) b.style.marginLeft = `${-(r.right - pg.right + 10)}px`;
    });
  }

  // ------------------------------------------------------------ menu flutuante (marca-texto e texto)
  _abrirItem(id) {
    this.respostaAberta = null;
    this._fecharNota();
    this.itemAberto = this.itemAberto === id ? null : id;
    this.desenhar();
    this.visor.focar();
  }

  _fecharItem() {
    if (!this.itemAberto) return;
    this.itemAberto = null;
    this.desenhar();
  }

  _popupItem(html, it, i, vp) {
    const [x0, y0, x1, y1] = this._caixaMarca(it);
    const [cx, cy] = this._naTela(i, (x0 + x1) / 2, y1);
    const cores = CORES[it.tipo] || [];
    const ehMarca = it.tipo === 'marca';
    const temCom = !!(it.instrucao && it.instrucao.trim());
    const bar = el(`<div class="rev-acao-popup${temCom ? ' com-nota' : ''}" style="left:${cx / vp.width * 100}%;top:${cy / vp.height * 100}%">
      <div class="rev-acao-topo">
        <span class="rev-pega-pontos" title="Arraste para mover" aria-hidden="true"></span>
        <div class="rev-acao-cores">${cores.map(([c, nome]) => `<button class="rev-cor${it.cor === c ? ' escolhida' : ''}" data-c="${c}" style="--c:${c}" title="${nome}"></button>`).join('')}</div>
        <span class="rev-acao-sep"></span>
        ${ehMarca ? `<button class="bt-mini rev-acao-comentar${temCom ? ' ligado' : ''}" title="${temCom ? 'Editar comentário' : 'Adicionar comentário'}">${icone('nota')}</button>` : ''}
        ${it.tipo === 'texto' ? `<button class="bt-mini rev-acao-editar" title="Alterar texto">${icone('lapis')}</button>` : ''}
        <button class="bt-mini rev-acao-apagar" title="Apagar">${icone('lixeira')}</button>
      </div>
      ${ehMarca ? `<div class="rev-acao-nota${temCom ? '' : ' oculto'}">
        <textarea class="rev-acao-comentario" rows="2" placeholder="Escreva um comentário sobre este trecho…" spellcheck="true"></textarea>
        <div class="rev-acao-nota-pe"><span class="esp"></span><button class="botao rev-acao-pronto">Pronto</button></div>
      </div>` : ''}
    </div>`);
    bar.addEventListener('pointerdown', (e) => e.stopPropagation());
    bar.addEventListener('click', (e) => e.stopPropagation());
    const ajustarPos = () => {
      if (bar.dataset.posTravada) return;
      const pg = bar.closest('.pagina')?.getBoundingClientRect(), r = bar.getBoundingClientRect();
      if (!pg) return;
      if (r.top < pg.top + 6 && !bar.classList.contains('embaixo')) {
        const [, by] = this._naTela(i, (x0 + x1) / 2, y0);
        bar.style.top = `${by / vp.height * 100}%`;
        bar.classList.add('embaixo');
      }
      bar.style.marginLeft = '';
      const r2 = bar.getBoundingClientRect();
      if (r2.right > pg.right - 6) bar.style.marginLeft = `${-(r2.right - pg.right + 8)}px`;
      else if (r2.left < pg.left + 6) bar.style.marginLeft = `${pg.left - r2.left + 8}px`;
    };
    $$('.rev-cor', bar).forEach((b) => {
      b.onclick = () => {
        const cor = b.dataset.c;
        this._mudar(() => {
          const alvo = this.itens.find((x) => x.id === it.id);
          if (alvo) alvo.cor = cor;
        });
      };
    });
    if (ehMarca) {
      const caixaNota = $('.rev-acao-nota', bar);
      const area = $('.rev-acao-comentario', bar);
      const btCom = $('.rev-acao-comentar', bar);
      area.value = it.instrucao || '';
      let antes = area.value;
      btCom.onclick = () => {
        const abrir = caixaNota.classList.contains('oculto');
        caixaNota.classList.toggle('oculto', !abrir);
        bar.classList.toggle('com-nota', abrir);
        btCom.classList.toggle('ligado', abrir || !!area.value.trim());
        if (abrir) { requestAnimationFrame(() => { ajustarPos(); area.focus(); }); }
      };
      area.addEventListener('input', () => {
        const alvo = this.itens.find((x) => x.id === it.id);
        if (alvo) alvo.instrucao = area.value.trim();
        this.persistirDepois();
        this.app.registrarAtividade();
      });
      area.addEventListener('focus', () => { antes = it.instrucao || ''; });
      area.addEventListener('blur', () => {
        const agora = area.value.trim();
        if (agora !== antes) {
          this.historico.push(JSON.stringify(this.itens.map((x) => (x.id === it.id ? { ...x, instrucao: antes } : x))));
          this._atualizarBarra();
        }
      });
      area.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
          e.preventDefault();
          area.blur();
          this._fecharItem();
        }
      });
      $('.rev-acao-pronto', bar).onclick = () => { area.blur(); this._fecharItem(); };
    }
    const btEd = $('.rev-acao-editar', bar);
    if (btEd) {
      btEd.onclick = () => {
        this.itemAberto = null;
        this.desenhar(i);
        const p = this.visor.paginas[i];
        const t = p?.div.querySelector(`.rev-texto[data-id="${it.id}"]`);
        const alvo = this.itens.find((x) => x.id === it.id);
        if (t && alvo) this._editarTexto(t, alvo, i);
      };
    }
    $('.rev-acao-apagar', bar).onclick = () => {
      this.itemAberto = null;
      this._mudar(() => { this.itens = this.itens.filter((x) => x.id !== it.id); });
    };
    html.append(bar);
    this._tornarFlutuante(bar, { alca: $('.rev-acao-topo', bar), chave: `item:${it.id}`, minW: 260, minH: ehMarca ? 140 : 44, redimensionar: ehMarca });
    requestAnimationFrame(ajustarPos);
  }

  // ------------------------------------------------------------ interação
  _eventos(cam, i) {
    cam.addEventListener('pointerdown', (e) => this._pointerdown(e, cam, i));
    cam.addEventListener('click', (e) => {
      const alvo = e.target.closest('.rev-item');
      if (!alvo) return;
      const it = this.itens.find((x) => x.id === alvo.dataset.id);
      if (!it) return;
      if (this.ferramenta === 'apagar') { e.stopPropagation(); return; }          // a borracha já cuidou (pointerdown)
      if (it.tipo === 'nota' && !e.target.closest('.rev-popup')) { e.stopPropagation(); this._abrirNota(it.id); }
      else if (it.tipo === 'texto' && !alvo.isContentEditable && (!this.ferramenta || this.ferramenta === 'texto')) {
        e.stopPropagation();
        this._abrirItem(it.id);
      }
    });
    cam.addEventListener('dblclick', (e) => {
      const alvo = e.target.closest('.rev-texto');
      if (!alvo || alvo.isContentEditable || this.ferramenta === 'apagar') return;
      const it = this.itens.find((x) => x.id === alvo.dataset.id);
      if (!it) return;
      e.stopPropagation();
      this._fecharItem();
      const novoAlvo = cam.querySelector(`.rev-texto[data-id="${it.id}"]`) || alvo;
      this._editarTexto(novoAlvo, it, i);
    });
  }

  _pointerdown(e, cam, i) {
    // a camada bloqueia o mousedown (que é quem dá o foco ao PDF): dá o foco aqui, para as setas rolarem o PDF pelo
    // caminho do app (visor._teclado), e não pelo do WebKit a partir do botão da ferramenta que ficou com o foco
    if (e.button === 0) this.visor.rolagem.focus({ preventScroll: true });
    if (e.button === 0 && this.ferramenta === 'apagar' && !e.target.closest('.rev-popup, .rev-acao-popup, .rev-perg-popup, .rev-trad-conf, .rev-trad-box, .rev-cartao-popup, .rev-selo-marca')) { this._borracha(e, cam, i); return; }
    if (e.button !== 0 || !this.ferramenta || this.ferramenta === 'apagar') return;
    if (e.target.closest('.rev-nota, .rev-texto[contenteditable], .rev-popup, .rev-acao-popup, .rev-perg-popup, .rev-trad-conf, .rev-trad-box, .rev-trad-tag, .rev-cartao-popup')) return;
    if (e.target.closest('.rev-texto') && this.ferramenta === 'texto') return;      // o clique abre o menu / duplo clique edita
    e.preventDefault();
    e.stopPropagation();
    if (!this._paginaAlinhada(i, cam, e)) return;          // a página na tela não bate com a camada: não grava no lugar errado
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
    } else if (f === 'marca' || f === 'traduzir' || f === 'perguntar') {
      const ehTrad = f === 'traduzir';
      const ehPerg = f === 'perguntar';
      if (ehTrad && (!this.app.leitura || this.app.leitura.eh_dicionario)) return;
      // os eventos entram já; o trecho é calculado quando o texto da página chegar (arraste rápido não se perde)
      const x0 = e.clientX, y0 = e.clientY;
      let textos = null, ini = null, ultimo = ponto, pronto = false, solto = false, atual = null, arrastou = false;
      const g = document.createElementNS(ns, 'g');
      if (ehTrad) {
        g.setAttribute('class', 'rev-trad rev-previa');
      } else if (ehPerg) {
        g.setAttribute('class', 'rev-perg-previa');
      } else {
        g.setAttribute('fill', this.cor.marca);
        g.setAttribute('class', 'rev-marca rev-previa');
      }
      svg.append(g);
      const desenhar = (quads) => {
        if (ehTrad) {
          g.innerHTML = quads.map((q) => {
            const c = this._caixa(i, q);
            const yLin = (c.y + c.h).toFixed(2);
            return `<rect class="rev-trad-fundo" x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" rx="2"/><line class="rev-trad-linha" x1="${c.x}" y1="${yLin}" x2="${c.x + c.w}" y2="${yLin}"/>`;
          }).join('');
        } else {
          g.innerHTML = quads.map((q) => { const c = this._caixa(i, q); return `<rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" rx="${ehPerg ? 2 : 1}"/>`; }).join('');
        }
      };
      const calcular = () => {
        if (!pronto) return;
        const q = ultimo;
        if (ini) atual = this._selecao(textos, ini, this._posicaoTexto(textos, q) || ini);
        else atual = { quads: [[Math.min(ponto[0], q[0]), Math.min(ponto[1], q[1]), Math.max(ponto[0], q[0]), Math.max(ponto[1], q[1])]], texto: '' };   // longe do texto: um retângulo
        desenhar(atual.quads);
      };
      const concluir = () => {
        if (!arrastou) {
          if (ehTrad) {
            const hitT = this._tocados(i, ponto, 2).filter((x) => x.tipo === 'traducao').at(-1);
            if (hitT) { g.remove(); this._alternarTraducao(hitT.id); return; }
          } else if (ehPerg) {
            g.remove();
            const px = ponto[0] - TAM_NOTA / 2, py = ponto[1] + TAM_NOTA / 2;
            const trechoIni = atual?.texto || '';
            const quadsIni = ini && atual?.quads?.length ? atual.quads : null;
            this._abrirPerguntaRapida(i, px, py, trechoIni, quadsIni);
            if (!trechoIni) {
              this._textoPerto({ tipo: 'nota', pagina: i, x: px, y: py }).then((t) => {
                if (this.perguntaPendente && this.perguntaPendente.pagina === i && this.perguntaPendente.x === px) {
                  this.perguntaPendente.trecho = t || '';
                  this.desenhar(i);
                }
              });
            }
            return;
          } else {
            const hit = this._tocados(i, ponto, 2).filter((x) => x.tipo === 'marca').at(-1);
            if (hit) { g.remove(); this._abrirItem(hit.id); return; }
          }
        }
        calcular();
        g.remove();
        if (!atual || !atual.quads.length) return;
        const [q] = atual.quads;
        if (!ini && (q[2] - q[0] < 3 || q[3] - q[1] < 3)) return;
        const sel = atual;
        if (ehTrad) {
          this._abrirConfirmarTraducao(i, sel.quads, sel.texto);
        } else if (ehPerg) {
          const ult = sel.quads[sel.quads.length - 1];
          this._abrirPerguntaRapida(i, ult[2] + 4, ult[3] + 4, sel.texto, sel.quads);
        } else {
          this._mudar(() => this.itens.push({ id: novoId(), tipo: 'marca', pagina: i, cor: this.cor.marca, quads: sel.quads, texto: sel.texto }));
        }
      };
      this._textoDaPagina(i).then((t) => { textos = t; ini = this._posicaoTexto(t, ponto); pronto = true; if (solto) concluir(); else calcular(); });
      mover = (ev) => {
        if (!arrastou && Math.hypot(ev.clientX - x0, ev.clientY - y0) >= 4) arrastou = true;
        ultimo = this._paraPdf(i, ev, cam);
        calcular();
      };
      soltar = () => { solto = true; if (pronto) concluir(); };
    } else if (f === 'cartao') {
      if (this.app.leitura) return;
      let ultimo = ponto;
      const g = document.createElementNS(ns, 'g');
      g.setAttribute('class', 'rev-cartao-previa');
      const rectEl = document.createElementNS(ns, 'rect');
      rectEl.setAttribute('rx', '3');
      g.append(rectEl);
      svg.append(g);
      const atualizarRet = () => {
        const q = [Math.min(ponto[0], ultimo[0]), Math.min(ponto[1], ultimo[1]), Math.max(ponto[0], ultimo[0]), Math.max(ponto[1], ultimo[1])];
        const c = this._caixa(i, q);
        rectEl.setAttribute('x', c.x);
        rectEl.setAttribute('y', c.y);
        rectEl.setAttribute('width', c.w);
        rectEl.setAttribute('height', c.h);
        return q;
      };
      atualizarRet();
      mover = (ev) => {
        ultimo = this._paraPdf(i, ev, cam);
        atualizarRet();
      };
      soltar = () => {
        const q = atualizarRet();
        g.remove();
        if (q[2] - q[0] < 8 || q[3] - q[1] < 6) return;
        this._abrirCriarCartao(i, q);
      };
    }
    const fim = () => { cam.removeEventListener('pointermove', mover); cam.removeEventListener('pointerup', fim); cam.removeEventListener('pointercancel', fim); soltar(); };
    cam.addEventListener('pointermove', mover);
    cam.addEventListener('pointerup', fim);
    cam.addEventListener('pointercancel', fim);
  }

  // ------------------------------------------------------------ borracha
  // Um toque (sem arrastar) apaga a marca inteira que estiver embaixo. Arrastando, apaga tudo o que a borracha tocar:
  // na caneta, só o pedaço por onde ela passou (o traço é cortado); marca-texto, texto e nota saem inteiros.
  // Uma passada inteira é um passo só do Ctrl+Z.
  _borracha(e, cam, i) {
    e.preventDefault();
    e.stopPropagation();
    cam.setPointerCapture(e.pointerId);
    const antes = JSON.stringify(this.itens);
    const raio = () => RAIO_BORRACHA / (this.visor.escala || 1);          // em pontos do PDF
    const ini = this._paraPdf(i, e, cam), x0 = e.clientX, y0 = e.clientY;
    let ultimo = ini, arrastou = false, mudou = false, quadro = 0;
    const area = () => {
      const svg = cam.querySelector('svg');
      svg.querySelector('.rev-borracha-area')?.remove();
      if (!arrastou) return;
      const [cx, cy] = this._naTela(i, ...ultimo);
      svg.insertAdjacentHTML('beforeend', `<circle class="rev-borracha-area" cx="${cx}" cy="${cy}" r="${raio()}"/>`);
    };
    const redesenhar = () => { if (!quadro) quadro = requestAnimationFrame(() => { quadro = 0; this.desenhar(i); area(); }); };
    const mover = (ev) => {
      if (!arrastou && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 4) return;
      arrastou = true;
      const q = this._paraPdf(i, ev, cam), r = raio();
      // passos de meio raio entre o ponto anterior e o atual (movimento rápido não pula nada)
      const n = Math.max(1, Math.ceil(Math.hypot(q[0] - ultimo[0], q[1] - ultimo[1]) / (r / 2)));
      for (let k = 1; k <= n; k++) {
        const p = [ultimo[0] + (q[0] - ultimo[0]) * k / n, ultimo[1] + (q[1] - ultimo[1]) * k / n];
        if (this._apagarEm(i, p, r)) mudou = true;
      }
      ultimo = q;
      redesenhar();
    };
    const fim = () => {
      cam.removeEventListener('pointermove', mover);
      cam.removeEventListener('pointerup', fim);
      cam.removeEventListener('pointercancel', fim);
      cancelAnimationFrame(quadro);
      if (!arrastou) {                       // um toque: a marca inteira que estiver embaixo (a de cima, se houver várias)
        const alvo = this._tocados(i, ini, raio() * 0.6).at(-1);
        if (alvo) { this.itens = this.itens.filter((x) => x !== alvo); mudou = true; }
      }
      if (mudou) {
        this.historico.push(antes);
        if (this.historico.length > 120) this.historico.shift();
        this._fecharNota();
        this.app.registrarAtividade();
        this._atualizarBarra();
        this.app.abas.render();
        this.persistirDepois();
      }
      this.desenhar(i);
    };
    cam.addEventListener('pointermove', mover);
    cam.addEventListener('pointerup', fim);
    cam.addEventListener('pointercancel', fim);
  }

  // as marcas da página `i` que um círculo (centro p, raio r, em pontos do PDF) toca, na ordem do desenho
  _tocados(i, [x, y], r) {
    const naCaixa = ([a, b, c, d]) => Math.hypot(Math.max(a - x, 0, x - c), Math.max(b - y, 0, y - d)) <= r;
    return this.itens.filter((it) => {
      if (it.pagina !== i) return false;
      if (it.tipo === 'marca' || it.tipo === 'traducao') return it.quads.some(naCaixa);
      if (it.tipo === 'caneta') {
        const lim = r + (it.largura || LARG_CANETA) / 2;
        return it.pontos.some((p, k) => k > 0 && distSegmento([x, y], it.pontos[k - 1], p) <= lim) || (it.pontos.length === 1 && Math.hypot(it.pontos[0][0] - x, it.pontos[0][1] - y) <= lim);
      }
      return naCaixa(this._caixaMarca(it));
    });
  }

  // passada da borracha num ponto: corta os traços de caneta e tira as outras marcas tocadas. Devolve se mudou algo.
  _apagarEm(i, p, r) {
    const tocados = this._tocados(i, p, r);
    if (!tocados.length) return false;
    const novos = [];
    for (const it of tocados) {
      if (it.tipo !== 'caneta') continue;
      for (const pedaco of cortarTraco(it.pontos, p, r + (it.largura || LARG_CANETA) / 2)) {
        novos.push({ ...it, id: novoId(), pontos: simplificar(pedaco, 0.35) });
      }
    }
    this.itens = this.itens.filter((x) => !tocados.includes(x)).concat(novos);
    return true;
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
    this.respostaAberta = null;
    this.itemAberto = null;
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
    if (it.origem === 'pergunta') {
      const quem = AGENTES[it.agente]?.nome || 'agente';
      let editando = false;
      const p = el(`<div class="rev-popup rev-popup-ia">
        <div class="rev-ia-cab"><span class="rev-ia-selo">?</span><span>Resposta do ${esc(quem)}</span><span class="esp"></span>
          <button class="bt-mini rev-ia-edit" title="Editar texto do post-it">${icone('lapis')}</button></div>
        ${it.pergunta ? `<div class="rev-ia-perg">${esc(it.pergunta)}</div>` : ''}
        <div class="rev-ia-resp as-texto">${markdown(it.texto || '', { matematica: true })}</div>
        <textarea class="rev-ia-area oculto" spellcheck="true"></textarea>
        <div class="rev-popup-pe"><button class="bt-mini rev-ia-del" title="Apagar este post-it">${icone('lixeira')}</button><span class="esp"></span><button class="botao rev-ia-ok">Pronto</button></div></div>`);
      const area = $('.rev-ia-area', p);
      const respDiv = $('.rev-ia-resp', p);
      area.value = it.texto || '';
      p.addEventListener('pointerdown', (e) => e.stopPropagation());
      p.addEventListener('click', (e) => e.stopPropagation());
      p.addEventListener('wheel', (e) => { if (respDiv.scrollHeight > respDiv.clientHeight) e.stopPropagation(); }, { passive: true });
      $('.rev-ia-edit', p).onclick = () => {
        editando = !editando;
        area.classList.toggle('oculto', !editando);
        respDiv.classList.toggle('oculto', editando);
        if (editando) area.focus();
        else { respDiv.innerHTML = markdown(it.texto || '', { matematica: true }); }
      };
      area.addEventListener('input', () => { it.texto = area.value; this.persistirDepois(); n.title = area.value; this.app.registrarAtividade(); });
      area.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); this._fecharNota(); } });
      $('.rev-ia-del', p).onclick = () => { this.notaAberta = null; this._mudar(() => { this.itens = this.itens.filter((x) => x.id !== it.id); }); };
      $('.rev-ia-ok', p).onclick = () => this._fecharNota();
      n.append(p);
      this._tornarFlutuante(p, { alca: $('.rev-ia-cab', p), chave: `nota:${it.id}`, minW: 280, minH: 170 });
      requestAnimationFrame(() => {
        if (p.dataset.posTravada) return;
        const pg = n.closest('.pagina')?.getBoundingClientRect(), r = p.getBoundingClientRect();
        if (pg && r.right > pg.right + 4) p.classList.add('esquerda');
      });
      return;
    }
    const dica = this.app.leitura ? 'Escreva a sua pergunta sobre este trecho…' : 'Escreva o comentário…';
    const p = el(`<div class="rev-popup rev-popup-nota">
      <div class="rev-nota-cab" title="Arraste para mover"><span class="rev-nota-tit">${this.app.leitura ? 'Pergunta' : 'Nota'}</span><span class="esp"></span><span class="rev-pega-pontos" aria-hidden="true"></span></div>
      <textarea placeholder="${dica}" spellcheck="true"></textarea>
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
    this._tornarFlutuante(p, { alca: $('.rev-nota-cab', p), chave: `nota:${it.id}`, minW: 240, minH: 150 });
    // abre para o lado que cabe na página
    requestAnimationFrame(() => {
      if (!p.dataset.posTravada) {
        const pg = n.closest('.pagina').getBoundingClientRect(), r = p.getBoundingClientRect();
        if (r.right > pg.right + 4) p.classList.add('esquerda');
      }
      if (this._notaNova === it.id || !it.texto) area.focus();
    });
  }

  // ------------------------------------------------------------ ferramenta '?' (selecionar trecho + pergunta direta → post-it)
  _abrirPerguntaRapida(i, x, y, trecho = '', quads = null) {
    this._fecharNota();
    this._fecharItem();
    this.traducaoPendente = null;
    this._geometriaCaixas.delete('perg');
    this.perguntaPendente = { pagina: i, x, y, trecho: trecho || '', quads: quads || null, enviando: false };
    this.desenhar(i);
  }

  _popupPerguntaRapida(html, pend, i, vp) {
    const [vx, vy] = this._naTela(i, pend.x + TAM_NOTA, pend.y);
    const trechoCurto = (pend.trecho || '').trim();
    const p = el(`<div class="rev-popup rev-perg-popup" style="left:${vx / vp.width * 100}%;top:${vy / vp.height * 100}%">
      <div class="rev-ia-cab"><span class="rev-ia-selo">?</span><span>Pergunta direta</span><span class="esp"></span>
        <button class="bt-mini rev-perg-fechar" title="Cancelar (Esc)">${icone('fechar')}</button></div>
      <div class="rev-perg-agente"></div>
      ${trechoCurto ? `<div class="rev-perg-trecho">“${esc(trechoCurto.slice(0, 220))}${trechoCurto.length > 220 ? '…' : ''}”</div>` : ''}
      <textarea class="rev-perg-entrada" rows="3" placeholder="Escreva sua dúvida sobre este trecho… (Enter envia)" spellcheck="true"></textarea>
      <div class="rev-popup-pe"><span class="rev-perg-st"></span><span class="esp"></span>
        <button class="botao rev-perg-cancel">Cancelar</button>
        <button class="botao primario rev-perg-ok">Perguntar</button></div></div>`);
    const agWrap = $('.rev-perg-agente', p);
    if (this.app.assistente) agWrap.append(seletorAgente(this.app, { rotulo: '', comModelo: true }));
    const area = $('.rev-perg-entrada', p);
    const btOk = $('.rev-perg-ok', p);
    const btCancel = $('.rev-perg-cancel', p);
    const st = $('.rev-perg-st', p);
    p.addEventListener('pointerdown', (e) => e.stopPropagation());
    p.addEventListener('click', (e) => e.stopPropagation());
    const fechar = () => {
      if (pend.enviando) return;
      this.perguntaPendente = null;
      this.desenhar(i);
    };
    $('.rev-perg-fechar', p).onclick = fechar;
    btCancel.onclick = fechar;
    const enviar = async () => {
      const pergunta = area.value.trim();
      if (!pergunta || pend.enviando) { area.focus(); return; }
      const agId = this.app.assistente?.agente || undefined;
      const agNome = this.app.assistente?.nome || 'agente';
      pend.enviando = true;
      area.disabled = true;
      btOk.disabled = true;
      btCancel.disabled = true;
      agWrap.classList.add('travado');
      st.textContent = `Consultando ${agNome}…`;
      try {
        const r = await rpc('revisao_perguntar_rapido', {
          pergunta, trecho: pend.trecho || '', pagina: i, agente: agId,
        });
        const it = {
          id: novoId(), tipo: 'nota', origem: 'pergunta', pagina: i,
          x: pend.x, y: pend.y, pergunta, texto: r.resposta, agente: r.agente,
        };
        this.perguntaPendente = null;
        this._mudar(() => this.itens.push(it));
        this._abrirNota(it.id, false);
      } catch (err) {
        pend.enviando = false;
        area.disabled = false;
        btOk.disabled = false;
        btCancel.disabled = false;
        agWrap.classList.remove('travado');
        st.textContent = '';
        avisar(err.message, 'erro', 6000);
        area.focus();
      }
    };
    btOk.onclick = enviar;
    area.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); fechar(); }
      else if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); enviar(); }
    });
    html.append(p);
    this._tornarFlutuante(p, { alca: $('.rev-ia-cab', p), chave: 'perg', minW: 310, minH: 190 });
    requestAnimationFrame(() => {
      if (!p.dataset.posTravada) {
        const pg = p.closest('.pagina')?.getBoundingClientRect(), r = p.getBoundingClientRect();
        if (pg && r.right > pg.right - 6) p.style.marginLeft = `${-(r.right - pg.right + 10)}px`;
      }
      area.focus();
    });
  }

  // ------------------------------------------------------------ ferramenta Traduzir (somente modo leitura de PDF)
  _abrirConfirmarTraducao(i, quads, texto) {
    if (!this.app.leitura || this.app.leitura.eh_dicionario) return;
    this._fecharNota();
    this._fecharItem();
    this.perguntaPendente = null;
    this._geometriaCaixas.delete('tradconf');
    this.traducaoPendente = { pagina: i, quads, texto: texto || '' };
    this.desenhar(i);
  }

  _popupConfirmarTraducao(html, pend, i, vp) {
    const xs = pend.quads.flatMap((q) => [q[0], q[2]]), ys = pend.quads.flatMap((q) => [q[1], q[3]]);
    const x0 = Math.min(...xs), y0 = Math.min(...ys);
    const [bx, by] = this._naTela(i, x0, y0);
    const box = el(`<div class="rev-trad-conf" style="left:${bx / vp.width * 100}%;top:${by / vp.height * 100}%">
      <div class="rev-trad-conf-topo"><span class="rev-trad-ic">${icone('traducao')}</span><span>Traduzir trecho</span></div>
      <div class="rev-trad-agente"></div>
      <textarea class="rev-trad-conf-txt" rows="2" placeholder="Trecho em inglês para traduzir…" spellcheck="false"></textarea>
      <div class="rev-trad-conf-pe"><span class="esp"></span>
        <button class="botao rev-trad-cancel">Cancelar</button>
        <button class="botao primario rev-trad-ok">OK</button></div></div>`);
    if (this.app.assistente) $('.rev-trad-agente', box).append(seletorAgente(this.app, { rotulo: '', comModelo: true }));
    const area = $('.rev-trad-conf-txt', box);
    area.value = pend.texto || '';
    box.addEventListener('pointerdown', (e) => e.stopPropagation());
    box.addEventListener('click', (e) => e.stopPropagation());
    const cancelar = () => { this.traducaoPendente = null; this.desenhar(i); };
    const confirmarTrad = () => {
      const trecho = area.value.replace(/\s+/g, ' ').trim();
      if (!trecho) { avisar('Selecione ou digite um trecho para traduzir.', 'aviso'); area.focus(); return; }
      const dados = { pagina: i, quads: pend.quads, texto: trecho };
      this.traducaoPendente = null;
      this._executarTraducao(dados);
    };
    $('.rev-trad-cancel', box).onclick = cancelar;
    $('.rev-trad-ok', box).onclick = confirmarTrad;
    area.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); cancelar(); }
      else if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); confirmarTrad(); }
    });
    html.append(box);
    this._tornarFlutuante(box, { alca: $('.rev-trad-conf-topo', box), chave: 'tradconf', minW: 300, minH: 165 });
    requestAnimationFrame(() => {
      if (!box.dataset.posTravada) {
        const pg = box.closest('.pagina')?.getBoundingClientRect(), r = box.getBoundingClientRect();
        if (pg && r.right > pg.right - 6) box.style.marginLeft = `${-(r.right - pg.right + 10)}px`;
      }
      $('.rev-trad-ok', box).focus();
    });
  }

  async _executarTraducao({ pagina, quads, texto }) {
    const id = novoId();
    const it = { id, tipo: 'traducao', pagina, quads, texto, traducao: '' };
    this.traduzindoIds.add(id);
    this.itens.push(it);
    this.desenhar(pagina);
    try {
      const contexto = await this._textoPerto({ tipo: 'nota', pagina, x: quads[0][0], y: quads[0][3] });
      const agId = this.app.assistente?.agente || undefined;
      const r = await rpc('leitura_traduzir', { trecho: texto, contexto, pagina, agente: agId });
      this.traduzindoIds.delete(id);
      this._mudar(() => {
        const alvo = this.itens.find((x) => x.id === id);
        if (alvo) {
          alvo.traducao = r.traducao;
          alvo.agente = r.agente;
          alvo.dic_id = r.entrada?.id || '';
        }
      });
      if (r.dicionario) this.app.dicionario = r.dicionario;
      avisar('Trecho traduzido e salvo com gramática e dicas no Dicionário Pessoal.', 'ok', { tempo: 4200 });
    } catch (err) {
      this.traduzindoIds.delete(id);
      this.itens = this.itens.filter((x) => x.id !== id);
      this.desenhar(pagina);
      avisar('Não consegui traduzir: ' + err.message, 'erro', 6500);
    }
  }

  _alternarTraducao(id) {
    const it = this.itens.find((x) => x.id === id && x.tipo === 'traducao');
    if (!it || this.traduzindoIds.has(id)) return;
    it.oculta = !it.oculta;
    this.desenhar(it.pagina);
    this.persistirDepois();
  }

  // ------------------------------------------------------------ ferramenta Cartão de revisão (5.0 — só revisão de projeto)
  _pontosNaCaixa(i, [x0, y0, x1, y1]) {
    const vp = this._vp(i);
    if (!vp) return [];
    const w = x1 - x0, h = y1 - y0;
    const cols = 4;
    const rows = Math.max(3, Math.min(7, Math.ceil(h / 18)));
    const pts = [];
    for (let r = 0; r < rows; r++) {
      const y = y1 - (h * (r + 0.5)) / rows;
      for (let c = 0; c < cols; c++) {
        const x = x0 + (w * (c + 0.5)) / cols;
        const [vx, vy] = vp.convertToViewportPoint(x, y);
        pts.push([i + 1, Math.round(vx * 100) / 100, Math.round(vy * 100) / 100]);
      }
    }
    return pts;
  }

  async _textoNaCaixa(i, [x0, y0, x1, y1]) {
    try {
      const itens = await this._textoDaPagina(i);
      const dentro = itens.filter((t) => {
        const ty0 = t.base - 0.25 * t.fs, ty1 = t.base + 0.85 * t.fs;
        return t.x1 >= x0 && t.x0 <= x1 && ty1 >= y0 && ty0 <= y1;
      });
      return dentro.map((t) => t.s).join(' ').replace(/\s+/g, ' ').trim();
    } catch (e) {
      return '';
    }
  }

  async _abrirCriarCartao(i, rect) {
    if (this.app.leitura) return;
    this._fecharNota();
    this._fecharItem();
    this.perguntaPendente = null;
    this.traducaoPendente = null;
    this._geometriaCaixas.delete('cartao');
    const pend = {
      pagina: i, rect, carregando: true, salvando: false,
      latex: '', arquivo: '', linha_de: 0, linha_ate: 0, macros: {}, texto_pdf: '', erro: '',
    };
    this.cartaoPendente = pend;
    this.desenhar(i);
    try {
      const [textoPdf, pontos] = [await this._textoNaCaixa(i, rect), this._pontosNaCaixa(i, rect)];
      pend.texto_pdf = textoPdf;
      const r = await rpc('cartoes_revisao_extrair_latex', { pagina: i, pontos, texto_pdf: textoPdf });
      if (this.cartaoPendente !== pend) return;
      pend.carregando = false;
      pend.latex = r.latex || textoPdf || '';
      pend.arquivo = r.arquivo || '';
      pend.linha_de = r.linha_de || 0;
      pend.linha_ate = r.linha_ate || 0;
      pend.macros = r.macros || {};
      this.desenhar(i);
    } catch (err) {
      if (this.cartaoPendente !== pend) return;
      pend.carregando = false;
      pend.erro = err.message || 'Não consegui extrair o LaTeX deste trecho.';
      pend.latex = pend.texto_pdf || '';
      this.desenhar(i);
    }
  }

  _popupCriarCartao(html, pend, i, vp) {
    const [x0, y0] = pend.rect;
    const [bx, by] = this._naTela(i, x0, y0);
    const local = pend.arquivo
      ? `${pend.arquivo}${pend.linha_de ? ` · L${pend.linha_de}${pend.linha_ate && pend.linha_ate !== pend.linha_de ? `–${pend.linha_ate}` : ''}` : ''}`
      : (pend.carregando ? 'Extraindo código LaTeX…' : 'Trecho selecionado');
    const box = el(`<div class="rev-cartao-popup" style="left:${bx / vp.width * 100}%;top:${by / vp.height * 100}%">
      <div class="rev-cartao-topo">
        <span class="rev-cartao-ic">${icone('cartaoRevisao')}</span>
        <strong>Novo cartão de revisão</strong>
        <span class="rev-cartao-loc">${esc(local)}</span>
        <span class="esp"></span>
        <button class="bt-mini rev-cartao-fechar" title="Cancelar (Esc)">${icone('fechar')}</button>
      </div>
      <div class="rev-cartao-agente"></div>
      <input class="entrada rev-cartao-titulo" placeholder="Frase da capa (resumo sem resposta) ou clique em Gerar com IA…" spellcheck="true">
      <div class="rev-cartao-prev-cab">
        <span>Código LaTeX do verso</span>
        <button type="button" class="link rev-cartao-edit-btn">Editar LaTeX</button>
      </div>
      <pre class="rev-cartao-cod">${pend.carregando ? 'Buscando trecho na fonte .tex via SyncTeX…' : esc(pend.latex || pend.erro || '(vazio)')}</pre>
      <textarea class="rev-cartao-latex oculto" rows="5" spellcheck="false"></textarea>
      <div class="rev-cartao-pe">
        <button type="button" class="botao rev-cartao-cancel">Cancelar</button>
        <span class="esp"></span>
        <button type="button" class="botao rev-cartao-ia" title="Fecha o cartão agora e a IA cria a frase de capa em segundo plano">${icone('estrela')}Gerar título com IA</button>
        <button type="button" class="botao primario rev-cartao-ok">Salvar</button>
      </div>
    </div>`);
    if (this.app.assistente) $('.rev-cartao-agente', box).append(seletorAgente(this.app, { rotulo: '', comModelo: true }));
    const inp = $('.rev-cartao-titulo', box);
    const codPre = $('.rev-cartao-cod', box);
    const areaLatex = $('.rev-cartao-latex', box);
    const btEdit = $('.rev-cartao-edit-btn', box);
    const btIa = $('.rev-cartao-ia', box);
    const btOk = $('.rev-cartao-ok', box);
    const btCancel = $('.rev-cartao-cancel', box);
    areaLatex.value = pend.latex || '';
    if (pend.carregando) { btIa.disabled = true; btOk.disabled = true; }

    box.addEventListener('pointerdown', (e) => e.stopPropagation());
    box.addEventListener('click', (e) => e.stopPropagation());
    const fechar = () => {
      this.cartaoPendente = null;
      this.desenhar(i);
    };
    $('.rev-cartao-fechar', box).onclick = fechar;
    btCancel.onclick = fechar;
    btEdit.onclick = () => {
      const editando = areaLatex.classList.contains('oculto');
      areaLatex.classList.toggle('oculto', !editando);
      codPre.classList.toggle('oculto', editando);
      btEdit.textContent = editando ? 'Ver resumo' : 'Editar LaTeX';
      if (editando) areaLatex.focus();
      else {
        pend.latex = areaLatex.value;
        codPre.textContent = pend.latex || '(vazio)';
      }
    };
    areaLatex.addEventListener('input', () => { pend.latex = areaLatex.value; });

    const obterLatex = () => (areaLatex.classList.contains('oculto') ? (pend.latex || '') : areaLatex.value).trim();

    const salvarManual = async () => {
      const titulo = inp.value.trim();
      const latex = obterLatex();
      if (!latex) { avisar('Não há código LaTeX para salvar neste cartão.', 'aviso'); return; }
      if (!titulo) { avisar('Escreva a frase da capa ou clique em "Gerar título com IA".', 'aviso'); inp.focus(); return; }
      pend.salvando = true;
      btOk.disabled = true; btIa.disabled = true;
      try {
        const r = await rpc('cartoes_revisao_criar', {
          latex, titulo, modo: 'manual', texto_pdf: pend.texto_pdf || '', macros: pend.macros || {},
          arquivo: pend.arquivo || '', linha_de: pend.linha_de || 0, linha_ate: pend.linha_ate || 0, pagina: i,
        });
        if (r.resumo) this.app.cartoesRevisao = r.resumo;
        this.cartaoPendente = null;
        this.desenhar(i);
        avisar(`Cartão salvo em "${r.cartao?.pasta_nome || 'Cartões de revisão'}".`, 'ok', { tempo: 3800 });
      } catch (err) {
        pend.salvando = false;
        btOk.disabled = false; btIa.disabled = false;
        avisar(err.message, 'erro', 5000);
      }
    };

    const salvarComIa = () => {
      const latex = obterLatex();
      if (!latex) { avisar('Não há código LaTeX para salvar neste cartão.', 'aviso'); return; }
      const agId = this.app.assistente?.agente || undefined;
      const agNome = this.app.assistente?.nome || 'agente';
      const payload = {
        latex, titulo: '', modo: 'ia', texto_pdf: pend.texto_pdf || '', macros: pend.macros || {},
        arquivo: pend.arquivo || '', linha_de: pend.linha_de || 0, linha_ate: pend.linha_ate || 0, pagina: i, agente: agId,
      };
      // Fecha imediatamente da vista para permitir criar vários cartões em sequência sem esperar a IA
      this.cartaoPendente = null;
      this.desenhar(i);
      avisar(`Cartão guardado! ${agNome} está criando a frase de capa em segundo plano…`, 'info', { tempo: 3400 });
      rpc('cartoes_revisao_criar', payload).then((r) => {
        if (r.resumo) this.app.cartoesRevisao = r.resumo;
      }).catch((err) => {
        avisar('Não consegui guardar o cartão: ' + err.message, 'erro', 6000);
      });
    };

    btOk.onclick = salvarManual;
    btIa.onclick = salvarComIa;
    inp.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); fechar(); }
      else if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); salvarManual(); }
    });
    areaLatex.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); fechar(); }
    });
    html.append(box);
    this._tornarFlutuante(box, { alca: box, chave: 'cartao', minW: 340, minH: 230 });
    requestAnimationFrame(() => {
      if (!box.dataset.posTravada) {
        const pg = box.closest('.pagina')?.getBoundingClientRect(), r = box.getBoundingClientRect();
        if (pg && r.right > pg.right - 6) box.style.marginLeft = `${-(r.right - pg.right + 10)}px`;
      }
      if (!pend.carregando) inp.focus();
    });
  }

  // ------------------------------------------------------------ arrastar e redimensionar caixas da revisão
  _tornarFlutuante(box, { alca = null, chave = '', minW = 240, minH = 120, redimensionar = true } = {}) {
    if (!box) return;
    box.classList.add('rev-caixa-flut');

    const geoSalva = chave ? this._geometriaCaixas.get(chave) : null;
    if (geoSalva) {
      if (geoSalva.movido) {
        box.style.left = `${geoSalva.left}px`;
        box.style.top = `${geoSalva.top}px`;
        box.style.right = 'auto';
        box.style.bottom = 'auto';
        box.style.marginLeft = '0px';
        box.style.marginTop = '0px';
        box.style.transform = 'none';
        box.classList.remove('esquerda', 'embaixo');
        box.dataset.posTravada = '1';
      }
      if (geoSalva.w && geoSalva.h) {
        box.style.width = `${geoSalva.w}px`;
        box.style.height = `${geoSalva.h}px`;
        box.style.maxWidth = 'none';
        box.style.maxHeight = 'none';
        box.classList.add('rev-redimensionada');
      }
    }

    const travarPosicao = () => {
      if (box.dataset.posTravada) {
        return {
          left: parseFloat(box.style.left) || 0,
          top: parseFloat(box.style.top) || 0,
        };
      }
      const pai = box.offsetParent;
      const rp = pai ? pai.getBoundingClientRect() : { left: 0, top: 0 };
      const rb = box.getBoundingClientRect();
      const left = Math.round(rb.left - rp.left);
      const top = Math.round(rb.top - rp.top);
      box.style.left = `${left}px`;
      box.style.top = `${top}px`;
      box.style.right = 'auto';
      box.style.bottom = 'auto';
      box.style.marginLeft = '0px';
      box.style.marginTop = '0px';
      box.style.transform = 'none';
      box.classList.remove('esquerda', 'embaixo');
      box.dataset.posTravada = '1';
      return { left, top };
    };

    const salvarGeo = (parcial) => {
      if (!chave) return;
      const atual = this._geometriaCaixas.get(chave) || {};
      this._geometriaCaixas.set(chave, { ...atual, ...parcial });
    };

    if (alca) {
      alca.classList.add('rev-arrastar');
      alca.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        if (e.target.closest('button, input, textarea, select, a, label, .agente-seletor, .rev-caixa-alca, .rev-cartao-cod, [contenteditable]')) return;
        e.preventDefault();
        e.stopPropagation();
        const { left: left0, top: top0 } = travarPosicao();
        const x0 = e.clientX, y0 = e.clientY;
        alca.setPointerCapture?.(e.pointerId);
        box.classList.add('rev-arrastando');
        const mover = (ev) => {
          const left = Math.round(left0 + (ev.clientX - x0));
          const top = Math.round(top0 + (ev.clientY - y0));
          box.style.left = `${left}px`;
          box.style.top = `${top}px`;
          salvarGeo({ movido: true, left, top });
        };
        const fim = () => {
          box.classList.remove('rev-arrastando');
          alca.removeEventListener('pointermove', mover);
          alca.removeEventListener('pointerup', fim);
          alca.removeEventListener('pointercancel', fim);
        };
        alca.addEventListener('pointermove', mover);
        alca.addEventListener('pointerup', fim);
        alca.addEventListener('pointercancel', fim);
      });
    }

    if (redimensionar) {
      const canto = el('<div class="rev-caixa-alca" title="Arraste para redimensionar" aria-hidden="true"></div>');
      box.append(canto);
      canto.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        const { left, top } = travarPosicao();
        const rb = box.getBoundingClientRect();
        const w0 = rb.width, h0 = rb.height;
        const x0 = e.clientX, y0 = e.clientY;
        canto.setPointerCapture?.(e.pointerId);
        box.classList.add('rev-redimensionando', 'rev-redimensionada');
        box.style.maxWidth = 'none';
        box.style.maxHeight = 'none';
        const mover = (ev) => {
          const maxW = Math.max(minW, Math.round(window.innerWidth * 0.92));
          const maxH = Math.max(minH, Math.round(window.innerHeight * 0.85));
          const w = Math.round(Math.max(minW, Math.min(maxW, w0 + (ev.clientX - x0))));
          const h = Math.round(Math.max(minH, Math.min(maxH, h0 + (ev.clientY - y0))));
          box.style.width = `${w}px`;
          box.style.height = `${h}px`;
          salvarGeo({ movido: true, left, top, w, h });
        };
        const fim = () => {
          box.classList.remove('rev-redimensionando');
          canto.removeEventListener('pointermove', mover);
          canto.removeEventListener('pointerup', fim);
          canto.removeEventListener('pointercancel', fim);
        };
        canto.addEventListener('pointermove', mover);
        canto.addEventListener('pointerup', fim);
        canto.addEventListener('pointercancel', fim);
      });
    }
  }
}

// distância do ponto p ao segmento ab
function distSegmento(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]);
}

// o traço sem o que fica dentro do círculo (centro c, raio r): os pedaços que sobram (cada um com 2 pontos ou mais)
function cortarTraco(pts, c, r) {
  const denso = [pts[0]];                    // pontos a cada ~0,6 pt, para o corte cair no lugar certo do segmento
  for (let k = 1; k < pts.length; k++) {
    const [a, b] = [pts[k - 1], pts[k]], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.6));
    for (let j = 1; j <= n; j++) denso.push([a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n]);
  }
  const pedacos = [];
  let atual = [];
  for (const q of denso) {
    if (Math.hypot(q[0] - c[0], q[1] - c[1]) <= r) { if (atual.length > 1) pedacos.push(atual); atual = []; }
    else atual.push([Math.round(q[0] * 100) / 100, Math.round(q[1] * 100) / 100]);
  }
  if (atual.length > 1) pedacos.push(atual);
  return pedacos.filter((pd) => Math.hypot(pd.at(-1)[0] - pd[0][0], pd.at(-1)[1] - pd[0][1]) > 0.8 || pd.length > 3);
}

// cursor de borracha (rosa na ponta, azul-clara no corpo, contorno escuro e borda branca para aparecer no PDF escuro)
function cursorBorracha() {
  if (document.documentElement.style.getPropertyValue('--cursor-borracha')) return;
  const t = 32, cv = document.createElement('canvas');
  cv.width = cv.height = t;
  const g = cv.getContext('2d');
  g.translate(17, 15);
  g.rotate(-Math.PI / 4);
  const corpo = (cor, x0, x1) => { g.fillStyle = cor; g.fillRect(x0, -5.5, x1 - x0, 11); };
  g.lineJoin = 'round';
  g.strokeStyle = '#fff'; g.lineWidth = 4; g.strokeRect(-12, -5.5, 24, 11);
  corpo('#f4a3b4', -12, -4); corpo('#dbe4ff', -4, 12);
  g.strokeStyle = '#1f2328'; g.lineWidth = 1.5; g.strokeRect(-12, -5.5, 24, 11);
  g.beginPath(); g.moveTo(-4, -5.5); g.lineTo(-4, 5.5); g.stroke();
  // a ponta da borracha (canto de baixo à esquerda) é o ponto que apaga
  document.documentElement.style.setProperty('--cursor-borracha', `url(${cv.toDataURL('image/png')}) 7 25, crosshair`);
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
