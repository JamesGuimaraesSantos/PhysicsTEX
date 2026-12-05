// Revisão: uma cópia fixa do PDF (não muda ao compilar) para ler de uma vez e marcar tudo o que precisa mudar,
// sem parar para editar. Ferramentas: caneta, marca-texto, texto, nota (post-it) e apagar. Depois de revisar,
// "Corrigir manualmente" liga o clique na revisão ao código LaTeX (SyncTeX da própria cópia). "Salvar PDF" grava um PDF com
// anotações de verdade (e, se ligado nas configurações, uma página final listando as notas).
// Coordenadas guardadas em pontos do PDF (origem embaixo à esquerda); a página começa em 0.
import { $, $$, el, esc, avisar, confirmar, menu, debounce } from './ui.js';
import { rpc } from './ponte.js';
import { icone } from './icones.js';
import * as leitura from './leitura.js';
import { CORES, FERRAMENTAS, TAM_NOTA, TAM_TEXTO, MIN_LARG_TEXTO, LARG_CANETA, RAIO_BORRACHA, novoId, estadoCls, distSegmento, cortarTraco, cursorBorracha, simplificar } from './revisao_comum.js';
import { RevisaoAgente } from './revisao_agente.js';
import { RevisaoCaixas } from './revisao_caixas.js';

export { tipoDoPedido } from './revisao_comum.js';

export class Revisao {
  constructor(app) {
    this.app = app;
    this.info = { existe: false };
    this.itens = [];
    this.ferramenta = null;
    this.cor = { caneta: CORES.caneta[0][0], marca: CORES.marca[0][0], texto: CORES.texto[0][0] };
    this.tamTexto = TAM_TEXTO;
    this.historico = [];
    this.clicavel = false;
    this.notaAberta = null;
    this.itemAberto = null;           // marca-texto ou texto selecionado para trocar cor, editar ou apagar
    this._editandoTexto = null;       // caixa de texto atualmente em edição
    this._arrastouTexto = false;      // suprime o click logo após arrastar ou redimensionar texto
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
      bt.onclick = () => {
        this.cor[this.ferramenta] = c;
        if (this.ferramenta === 'texto' && this._editandoTexto) {
          this._editandoTexto.cor = c;
          this._editandoTexto.t.style.color = c;
          this._editandoTexto.mudouGeo = true;
        }
        this._atualizarBarra();
      };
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
    this._editandoTexto?.finalizar();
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
    this._editandoTexto = null;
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
    this._editandoTexto?.finalizar();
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
    if (!ativa) { $$('#pdf-paginas .rev-camada').forEach((c) => c.remove()); this._editandoTexto = null; this.notaAberta = null; this.itemAberto = null; this.perguntaPendente = null; this.traducaoPendente = null; this.cartaoPendente = null; this._geometriaCaixas.clear(); }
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
          html.append(this._criarElTexto(it, i, vp, { selecionado: this.itemAberto === it.id }));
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

  // ------------------------------------------------------------ interação
  _eventos(cam, i) {
    cam.addEventListener('pointerdown', (e) => this._pointerdown(e, cam, i));
    cam.addEventListener('click', (e) => {
      if (this._arrastouTexto) return;
      const alvo = e.target.closest('.rev-item');
      if (!alvo) return;
      const it = this.itens.find((x) => x.id === alvo.dataset.id);
      if (!it) return;
      if (this.ferramenta === 'apagar') { e.stopPropagation(); return; }          // a borracha já cuidou (pointerdown)
      if (it.tipo === 'nota' && !e.target.closest('.rev-popup')) { e.stopPropagation(); this._abrirNota(it.id); }
      else if (it.tipo === 'texto' && !alvo.classList.contains('editando') && !e.target.closest('.rev-texto-alca, .rev-texto-pega') && (!this.ferramenta || this.ferramenta === 'texto')) {
        e.stopPropagation();
        if (e.detail >= 2) {
          this._fecharItem();
          const novoAlvo = cam.querySelector(`.rev-texto[data-id="${it.id}"]`) || alvo;
          this._editarTexto(novoAlvo, it, i);
        } else {
          this._abrirItem(it.id);
        }
      }
    });
    cam.addEventListener('dblclick', (e) => {
      const alvo = e.target.closest('.rev-texto');
      if (!alvo || alvo.classList.contains('editando') || e.target.closest('.rev-texto-alca, .rev-texto-pega') || this.ferramenta === 'apagar') return;
      const it = this.itens.find((x) => x.id === alvo.dataset.id);
      if (!it) return;
      e.stopPropagation();
      this._fecharItem();
      const novoAlvo = cam.querySelector(`.rev-texto[data-id="${it.id}"]`) || alvo;
      this._editarTexto(novoAlvo, it, i);
    });
  }

  _pointerdown(e, cam, i) {
    if (e.button === 0 && this.ferramenta === 'apagar' && !e.target.closest('.rev-popup, .rev-acao-popup, .rev-perg-popup, .rev-trad-conf, .rev-trad-box, .rev-cartao-popup, .rev-selo-marca')) {
      this.visor.rolagem.focus({ preventScroll: true });
      this._borracha(e, cam, i);
      return;
    }
    if (e.button !== 0) return;

    const alcaTexto = e.target.closest('.rev-texto-alca');
    const pegaTexto = e.target.closest('.rev-texto-pega');
    let textoAlvo = e.target.closest('.rev-texto');

    if (this._editandoTexto && (!textoAlvo || textoAlvo.dataset.id !== this._editandoTexto.id)) {
      const idOutro = textoAlvo?.dataset.id || null;
      this._editandoTexto.finalizar();
      if (!idOutro && this.ferramenta === 'texto') {
        e.preventDefault();
        e.stopPropagation();
        this.visor.rolagem.focus({ preventScroll: true });
        return;
      }
      textoAlvo = idOutro ? cam.querySelector(`.rev-texto[data-id="${idOutro}"]`) : null;
    }

    if (textoAlvo && (!this.ferramenta || this.ferramenta === 'texto')) {
      const ed = this._editandoTexto && this._editandoTexto.id === textoAlvo.dataset.id ? this._editandoTexto : null;
      const it = ed ? { id: ed.id, ...ed } : this.itens.find((x) => x.id === textoAlvo.dataset.id);
      if (it) {
        if (alcaTexto) {
          this._redimensionarTexto(e, cam, textoAlvo, it, i, alcaTexto.dataset.dir, ed);
          return;
        }
        if (pegaTexto) {
          this._arrastarTexto(e, cam, textoAlvo, it, i, ed);
          return;
        }
        if (ed) {
          e.stopPropagation();
          return;
        }
        this.visor.rolagem.focus({ preventScroll: true });
        this._arrastarTexto(e, cam, textoAlvo, it, i, null);
        return;
      }
    }

    // a camada bloqueia o mousedown (que é quem dá o foco ao PDF): dá o foco aqui, para as setas rolarem o PDF pelo
    // caminho do app (visor._teclado), e não pelo do WebKit a partir do botão da ferramenta que ficou com o foco
    this.visor.rolagem.focus({ preventScroll: true });
    if (!this.ferramenta || this.ferramenta === 'apagar') return;
    if (e.target.closest('.rev-nota, .rev-texto.editando, .rev-popup, .rev-acao-popup, .rev-perg-popup, .rev-trad-conf, .rev-trad-box, .rev-trad-tag, .rev-cartao-popup')) return;
    if (e.target.closest('.rev-texto') && this.ferramenta === 'texto') return;
    e.preventDefault();
    e.stopPropagation();
    if (!this._paginaAlinhada(i, cam, e)) return;          // a página na tela não bate com a camada: não grava no lugar errado
    const ponto = this._paraPdf(i, e, cam);
    const f = this.ferramenta;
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
    if (f === 'texto') {
      const x0 = e.clientX, y0 = e.clientY;
      let ultimo = ponto, arrastou = false;
      const g = document.createElementNS(ns, 'g');
      g.setAttribute('class', 'rev-texto-previa');
      const rectEl = document.createElementNS(ns, 'rect');
      rectEl.setAttribute('rx', '2');
      rectEl.setAttribute('stroke', this.cor.texto);
      g.append(rectEl);
      svg.append(g);
      const caixaPdf = () => [
        Math.min(ponto[0], ultimo[0]), Math.min(ponto[1], ultimo[1]),
        Math.max(ponto[0], ultimo[0]), Math.max(ponto[1], ultimo[1]),
      ];
      mover = (ev) => {
        if (!arrastou && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
        arrastou = true;
        ultimo = this._paraPdf(i, ev, cam);
        const c = this._caixa(i, caixaPdf());
        rectEl.setAttribute('x', c.x);
        rectEl.setAttribute('y', c.y);
        rectEl.setAttribute('width', c.w);
        rectEl.setAttribute('height', c.h);
      };
      soltar = () => {
        g.remove();
        const tam = this.tamTexto || TAM_TEXTO;
        if (arrastou) {
          const c = this._caixa(i, caixaPdf());
          if (c.w >= 18 || c.h >= 12) {
            const vp = this._vp(i);
            const [tx, ty] = vp.convertToPdfPoint(c.x, c.y);
            this._novoTexto(cam, i, [Math.round(tx * 100) / 100, Math.round(ty * 100) / 100], {
              largura: Math.round(Math.max(MIN_LARG_TEXTO, c.w) * 100) / 100,
              altura: Math.round(Math.max(tam * 1.25, c.h) * 100) / 100,
              caixa: true,
              topoExato: true,
            });
            return;
          }
        }
        this._novoTexto(cam, i, ponto);
      };
    } else if (f === 'caneta') {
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

  // ------------------------------------------------------------ texto escrito em cima (criar, editar, arrastar e redimensionar)
  _criarElTexto(it, i, vp, { selecionado = false, editando = false } = {}) {
    const [vx, vy] = this._naTela(i, it.x, it.y);
    const tam = it.tamanho || TAM_TEXTO;
    const estilos = [
      `left:${vx / vp.width * 100}%`,
      `top:${vy / vp.height * 100}%`,
      `color:${it.cor}`,
      `font-size:calc(var(--esc) * ${tam}px)`,
    ];
    if (it.caixa) {
      estilos.push(`width:${(it.largura || 60) / vp.width * 100}%`);
      if (it.altura) estilos.push(`min-height:${it.altura / vp.height * 100}%`);
    } else {
      const maxW = Math.max(40, vp.width - vx - 6);
      estilos.push(`max-width:${maxW / vp.width * 100}%`);
    }
    const cls = `rev-item rev-texto${it.caixa ? ' caixa' : ''}${selecionado ? ' selecionado' : ''}${editando ? ' editando' : ''}${estadoCls(it)}`;
    const t = el(`<div class="${cls}" data-id="${it.id}" style="${estilos.join(';')}"><div class="rev-texto-corpo"></div></div>`);
    $('.rev-texto-corpo', t).textContent = it.texto || '';
    if (selecionado || editando) this._adicionarControlesTexto(t, editando);
    return t;
  }

  _adicionarControlesTexto(t, comPega = false) {
    if (comPega && !t.querySelector('.rev-texto-pega')) {
      t.append(el('<div class="rev-texto-pega" title="Arraste para mover a caixa de texto" aria-hidden="true"></div>'));
    }
    if (!t.querySelector('.rev-texto-alca')) {
      for (const dir of ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']) {
        t.append(el(`<div class="rev-texto-alca" data-dir="${dir}" title="Arraste para ajustar o tamanho da caixa" aria-hidden="true"></div>`));
      }
    }
  }

  _sincronizarTamanhoTexto(id, i) {
    const p = this.visor.paginas[i];
    const cam = p?.div.querySelector('.rev-camada');
    const t = cam?.querySelector(`.rev-texto[data-id="${id}"]`);
    const it = this.itens.find((x) => x.id === id);
    const vp = this._vp(i);
    if (!t || !it || !vp || !cam) return;
    const rc = cam.getBoundingClientRect(), rb = t.getBoundingClientRect();
    if (!rc.width || !rc.height) return;
    const w = Math.round(Math.max(8, (rb.width / rc.width) * vp.width) * 100) / 100;
    const h = Math.round(Math.max(8, (rb.height / rc.height) * vp.height) * 100) / 100;
    if (!it.caixa) it.largura = w;
    it.altura = Math.max(it.caixa ? (it.altura || 0) : 0, h);
    this.persistirDepois();
  }

  _arrastarTexto(e, cam, t, it, i, edicao = null) {
    if (e.button !== 0) return;
    const vp = this._vp(i);
    if (!vp) return;
    e.preventDefault();
    e.stopPropagation();
    const r = cam.getBoundingClientRect();
    const alvo = edicao || it;
    const [vx0, vy0] = this._naTela(i, alvo.x, alvo.y);
    const rb = t.getBoundingClientRect();
    const wVp = (rb.width / r.width) * vp.width;
    const hVp = (rb.height / r.height) * vp.height;
    const x0 = e.clientX, y0 = e.clientY;
    let moveu = false;
    let nx = alvo.x, ny = alvo.y;
    const popup = !edicao ? cam.querySelector('.rev-acao-popup') : null;

    const mover = (ev) => {
      const dx = ev.clientX - x0, dy = ev.clientY - y0;
      if (!moveu && Math.hypot(dx, dy) < 4) return;
      if (!moveu) {
        moveu = true;
        t.classList.add('rev-texto-arrastando');
        if (popup) popup.style.visibility = 'hidden';
        if (!edicao && this.itemAberto && this.itemAberto !== it.id) this.itemAberto = null;
      }
      const dvx = (dx / r.width) * vp.width;
      const dvy = (dy / r.height) * vp.height;
      const vx = Math.max(0, Math.min(Math.max(0, vp.width - Math.min(wVp, vp.width)), vx0 + dvx));
      const vy = Math.max(0, Math.min(Math.max(0, vp.height - Math.min(hVp, vp.height)), vy0 + dvy));
      t.style.left = `${vx / vp.width * 100}%`;
      t.style.top = `${vy / vp.height * 100}%`;
      if (!alvo.caixa) {
        const maxW = Math.max(40, vp.width - vx - 6);
        t.style.maxWidth = `${maxW / vp.width * 100}%`;
      }
      const [px, py] = vp.convertToPdfPoint(vx, vy);
      nx = Math.round(px * 100) / 100;
      ny = Math.round(py * 100) / 100;
    };

    const fim = () => {
      t.classList.remove('rev-texto-arrastando');
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerup', fim);
      window.removeEventListener('pointercancel', fim);
      if (!moveu) return;
      this._arrastouTexto = true;
      setTimeout(() => { this._arrastouTexto = false; }, 0);
      this._geometriaCaixas.delete(`item:${it.id}`);
      if (edicao) {
        edicao.x = nx;
        edicao.y = ny;
        edicao.mudouGeo = true;
      } else {
        this._mudar(() => {
          const item = this.itens.find((x) => x.id === it.id);
          if (item) { item.x = nx; item.y = ny; }
        });
      }
    };

    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', fim);
    window.addEventListener('pointercancel', fim);
  }

  _redimensionarTexto(e, cam, t, it, i, dir, edicao = null) {
    if (e.button !== 0) return;
    const vp = this._vp(i);
    if (!vp) return;
    e.preventDefault();
    e.stopPropagation();
    const r = cam.getBoundingClientRect();
    const alvo = edicao || it;
    const [vx0, vy0] = this._naTela(i, alvo.x, alvo.y);
    const rb = t.getBoundingClientRect();
    const w0 = (rb.width / r.width) * vp.width;
    const h0 = (rb.height / r.height) * vp.height;
    const right0 = vx0 + w0;
    const bottom0 = vy0 + h0;
    const tam = alvo.tamanho || TAM_TEXTO;
    const minW = Math.max(MIN_LARG_TEXTO, tam * 1.8);
    const minH = Math.max(12, tam * 1.25);
    const mexeH = dir.includes('e') || dir.includes('w');
    const mexeV = dir.includes('n') || dir.includes('s');
    const x0 = e.clientX, y0 = e.clientY;
    const popup = !edicao ? cam.querySelector('.rev-acao-popup') : null;
    let moveu = false;
    let nx = alvo.x, ny = alvo.y, nw = alvo.largura || w0, nh = alvo.altura || h0;

    t.classList.add('rev-texto-redim', 'caixa');
    if (popup) popup.style.visibility = 'hidden';

    const mover = (ev) => {
      const dx = ev.clientX - x0, dy = ev.clientY - y0;
      if (!moveu && Math.hypot(dx, dy) < 2) return;
      moveu = true;
      const dvx = (dx / r.width) * vp.width;
      const dvy = (dy / r.height) * vp.height;

      let vx = vx0, vy = vy0, w = w0, h = h0;
      if (dir.includes('e')) {
        w = Math.max(minW, Math.min(vp.width - vx0, w0 + dvx));
      } else if (dir.includes('w')) {
        vx = Math.max(0, Math.min(right0 - minW, vx0 + dvx));
        w = right0 - vx;
      }
      if (dir.includes('s')) {
        h = Math.max(minH, Math.min(vp.height - vy0, h0 + dvy));
      } else if (dir.includes('n')) {
        vy = Math.max(0, Math.min(bottom0 - minH, vy0 + dvy));
        h = bottom0 - vy;
      }

      t.style.left = `${vx / vp.width * 100}%`;
      t.style.width = `${w / vp.width * 100}%`;
      t.style.maxWidth = 'none';
      if (mexeV) {
        t.style.minHeight = `${h / vp.height * 100}%`;
      } else if (mexeH) {
        t.style.minHeight = '';
      }

      const hReal = (t.getBoundingClientRect().height / r.height) * vp.height;
      if (dir.includes('n')) {
        vy = Math.max(0, Math.min(vy, bottom0 - hReal));
        h = Math.max(h, hReal);
      } else {
        h = Math.max(mexeV ? h : 0, hReal);
      }
      t.style.top = `${vy / vp.height * 100}%`;

      const [px, py] = vp.convertToPdfPoint(vx, vy);
      nx = Math.round(px * 100) / 100;
      ny = Math.round(py * 100) / 100;
      nw = Math.round(w * 100) / 100;
      nh = Math.round(h * 100) / 100;
    };

    const fim = () => {
      t.classList.remove('rev-texto-redim');
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerup', fim);
      window.removeEventListener('pointercancel', fim);
      if (!moveu) {
        if (popup) popup.style.visibility = '';
        return;
      }
      this._arrastouTexto = true;
      setTimeout(() => { this._arrastouTexto = false; }, 0);
      this._geometriaCaixas.delete(`item:${it.id}`);
      if (edicao) {
        edicao.x = nx;
        edicao.y = ny;
        edicao.largura = nw;
        edicao.altura = nh;
        edicao.caixa = true;
        edicao.mudouGeo = true;
      } else {
        this._mudar(() => {
          const item = this.itens.find((x) => x.id === it.id);
          if (item) Object.assign(item, { x: nx, y: ny, largura: nw, altura: nh, caixa: true });
        });
      }
    };

    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', fim);
    window.addEventListener('pointercancel', fim);
  }

  _novoTexto(cam, i, [x, y], { largura = 60, altura = 14, caixa = false, topoExato = false } = {}) {
    const tam = this.tamTexto || TAM_TEXTO;
    const it = {
      id: novoId(), tipo: 'texto', pagina: i, cor: this.cor.texto, tamanho: tam,
      x, y: topoExato ? y : Math.round((y + tam * 0.6) * 100) / 100,
      largura, altura, texto: '', ...(caixa ? { caixa: true } : {}),
    };
    const vp = this._vp(i);
    const t = this._criarElTexto(it, i, vp, { editando: true });
    cam.querySelector('.rev-html').append(t);
    this._editarTexto(t, it, i, true);
  }

  _editarTexto(t, it, i, novo = false) {
    if (this._editandoTexto && this._editandoTexto.t !== t) this._editandoTexto.finalizar();
    const cam = t.closest('.rev-camada');
    const corpo = $('.rev-texto-corpo', t) || t;
    const ed = {
      id: it.id, t, corpo,
      x: it.x, y: it.y,
      largura: it.largura || 60,
      altura: it.altura || 14,
      caixa: !!it.caixa,
      cor: it.cor,
      tamanho: it.tamanho || this.tamTexto || TAM_TEXTO,
      mudouGeo: false,
      finalizado: false,
    };
    t.classList.add('editando');
    this._adicionarControlesTexto(t, true);
    corpo.contentEditable = 'plaintext-only';
    corpo.spellcheck = true;
    corpo.focus();
    const sel = getSelection();
    sel.selectAllChildren(corpo);
    sel.collapseToEnd();

    const finalizar = () => {
      if (ed.finalizado) return;
      ed.finalizado = true;
      if (this._editandoTexto === ed) this._editandoTexto = null;
      const texto = corpo.innerText.replace(/\n+$/, '');
      const vp = this._vp(i);
      const rCam = cam?.getBoundingClientRect();
      const rb = t.getBoundingClientRect();
      const esc = parseFloat(getComputedStyle($('#pdf-paginas')).getPropertyValue('--esc')) || this.visor.escala || 1;
      const largMedida = vp && rCam?.width ? (rb.width / rCam.width) * vp.width : rb.width / esc;
      const altMedida = vp && rCam?.height ? (rb.height / rCam.height) * vp.height : rb.height / esc;
      const largura = Math.round(Math.max(8, ed.caixa ? ed.largura : largMedida) * 100) / 100;
      const altura = Math.round(Math.max(8, ed.caixa ? Math.max(ed.altura, altMedida) : altMedida) * 100) / 100;
      corpo.contentEditable = 'false';
      t.classList.remove('editando');
      if (novo) {
        if (texto.trim()) {
          this._mudar(() => this.itens.push({
            ...it, x: ed.x, y: ed.y, cor: ed.cor, texto, largura, altura, tamanho: ed.tamanho,
            ...(ed.caixa ? { caixa: true } : {}),
          }));
        } else {
          t.remove();
        }
      } else {
        const mudou = texto !== it.texto || ed.mudouGeo || largura !== it.largura || altura !== it.altura;
        if (!texto.trim()) {
          this._mudar(() => { this.itens = this.itens.filter((x) => x.id !== it.id); });
        } else if (mudou) {
          this._mudar(() => {
            const alvo = this.itens.find((x) => x.id === it.id);
            if (alvo) {
              Object.assign(alvo, { x: ed.x, y: ed.y, cor: ed.cor, texto, largura, altura });
              if (ed.caixa) alvo.caixa = true;
            }
          });
        } else {
          this.desenhar(i);
        }
      }
    };
    ed.finalizar = finalizar;
    this._editandoTexto = ed;

    corpo.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
        e.preventDefault();
        corpo.blur();
        this.visor.focar();
      }
    });
    corpo.addEventListener('blur', finalizar, { once: true });
  }

}

// as partes da classe (revisao_agente.js e revisao_caixas.js) entram aqui como se fossem escritas dentro dela
for (const parte of [RevisaoAgente, RevisaoCaixas]) {
  for (const nome of Object.getOwnPropertyNames(parte.prototype)) {
    if (nome !== 'constructor') Object.defineProperty(Revisao.prototype, nome, Object.getOwnPropertyDescriptor(parte.prototype, nome));
  }
}
