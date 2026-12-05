// Revisão, parte 2: mandar as marcas ao agente (pedidos de alteração e dúvidas), receber o resultado, fechar a
// revisão quando ele termina e, no modo leitura, os selos M com as respostas na margem.
// Os métodos entram na classe Revisao (revisao.js) como se estivessem escritos lá.
import { $, $$, el, esc, avisar, menu, menuDe, fecharMenu, modal } from './ui.js';
import { rpc } from './ponte.js';
import { icone } from './icones.js';
import { AGENTES, ORDEM, seletorAgente, markdown, linkMarcas } from './assistente.js';
import * as leitura from './leitura.js';
import { TAM_NOTA, NOMES, tipoDoPedido } from './revisao_comum.js';

export class RevisaoAgente {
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
      const tam = (it.tamanho || 11) * esc;
      const entrelinha = tam * 1.25;
      const maxW = it.caixa && it.largura ? Math.max(tam, it.largura * esc - 2) : Infinity;
      g.fillStyle = it.cor; g.font = `${tam}px Helvetica, Arial, sans-serif`; g.textBaseline = 'top';
      let ly = py;
      for (const paragrafo of String(it.texto || '').split('\n')) {
        if (!Number.isFinite(maxW)) { g.fillText(paragrafo.slice(0, 120), px, ly); ly += entrelinha; continue; }
        let linha = '';
        for (const tok of paragrafo.split(/(\s+)/)) {
          if (linha && g.measureText(linha + tok).width > maxW && tok.trim()) {
            g.fillText(linha.trimEnd(), px, ly);
            ly += entrelinha;
            linha = tok;
          } else linha += tok;
        }
        g.fillText(linha.trimEnd(), px, ly);
        ly += entrelinha;
      }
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
}
