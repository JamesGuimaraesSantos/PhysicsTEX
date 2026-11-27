// Claude dentro do PhysicsTEX: painel embaixo do código onde se digita um pedido. O núcleo roda o Claude Code
// (já instalado e logado no computador) na pasta do projeto; aqui aparece o que ele vai fazendo, e os arquivos
// que ele edita são recarregados no editor com as linhas mudadas em destaque (Ctrl+Z desfaz).
import { rpc, ouvir } from './ponte.js';
import { $, el, esc, avisar, nomeDe } from './ui.js';
import { icone } from './icones.js';

// Markdown mínimo das respostas: parágrafos, listas, `código`, blocos ```, **negrito**, *itálico*, títulos.
function markdown(texto) {
  const blocos = [];
  let t = String(texto || '').replace(/```[^\n]*\n([\s\S]*?)(```|$)/g, (_, cod) => { blocos.push(cod.replace(/\n$/, '')); return `\u0000${blocos.length - 1}\u0000`; });
  const inline = (s) => esc(s)
    .replace(/`([^`\n]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
    .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,;:!?]|$)/g, '$1<i>$2</i>');
  const html = [];
  for (const par of t.split(/\n{2,}/)) {
    const linhas = par.split('\n');
    const m = /^\u0000(\d+)\u0000$/.exec(par.trim());
    if (m) { html.push(`<pre><code>${esc(blocos[+m[1]])}</code></pre>`); continue; }
    if (linhas.every((l) => /^\s*([-*•]|\d+[.)])\s+/.test(l) || !l.trim())) {
      const ord = /^\s*\d/.test(linhas[0]);
      html.push(`<${ord ? 'ol' : 'ul'}>${linhas.filter((l) => l.trim()).map((l) => `<li>${inline(l.replace(/^\s*([-*•]|\d+[.)])\s+/, ''))}</li>`).join('')}</${ord ? 'ol' : 'ul'}>`);
      continue;
    }
    const h = /^#{1,4}\s+(.*)$/.exec(linhas[0]);
    if (h && linhas.length === 1) { html.push(`<p><b>${inline(h[1])}</b></p>`); continue; }
    html.push(`<p>${linhas.map((l) => l.replace(/\u0000(\d+)\u0000/g, (_, i) => `</p><pre><code>${esc(blocos[+i])}</code></pre><p>`)).map((l) => (l.includes('<pre>') ? l : inline(l))).join('<br>')}</p>`);
  }
  return html.join('').replace(/<p><\/p>/g, '');
}

const PASSO_ICONE = { Lendo: 'arquivos', Editando: 'lapis', Criando: 'novoArquivo', 'Procurando arquivos': 'busca', Buscando: 'busca',
  'Pesquisando na internet': 'externo', 'Lendo a página': 'externo' };

export class Assistente {
  constructor(app) {
    this.app = app;
    this.raiz = $('#assistente');
    this.conversa = $('.as-conversa', this.raiz);
    this.entrada = $('#as-texto');
    this.visivel = false;
    this.rodando = false;
    this.estado = null;
    this.mexidos = new Map();     // arquivo -> quando o Claude o editou (para o editor recarregar sem aviso)
    this.atual = null;            // a resposta que está chegando
    $('.as-titulo', this.raiz).insertAdjacentHTML('afterbegin', icone('assistente'));
    $('#as-nova').insertAdjacentHTML('afterbegin', icone('mais'));
    $('#as-enviar').innerHTML = icone('enviar');
    $('#as-nova').onclick = () => this.novaConversa();
    $('#as-enviar').onclick = () => (this.rodando ? this.parar() : this.enviar());
    this.entrada.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!this.rodando) this.enviar(); }
      else if (e.key === 'Escape') { e.preventDefault(); this.alternar(false); }
    });
    this.entrada.addEventListener('input', () => this._altura());
    this.entrada.addEventListener('focus', () => this.atualizarContexto());
    this.conversa.addEventListener('click', (e) => {
      const b = e.target.closest('[data-arquivo]');
      if (b) this.app.abrirArquivo(b.dataset.arquivo, { previa: false, focar: true, linha: +b.dataset.linha || 1 });
      const ac = e.target.closest('[data-acao]');
      if (ac?.dataset.acao === 'entrar') this.entrar();
      if (ac?.dataset.acao === 'verificar') this.carregar();
    });
    ouvir('assistente', (ev) => this._evento(ev));
  }

  // ------------------------------------------------------------ abrir e fechar
  alternar(mostrar = !this.visivel) {
    if (mostrar && this.app.layout === 'abas' && this.app.verPdf) this.app.mostrarCodigo();
    this.visivel = mostrar;
    this.raiz.classList.toggle('oculto', !mostrar);
    $('#bt-assistente').classList.toggle('ligado', mostrar);
    if (mostrar) {
      this.carregar();
      this.atualizarContexto();
      requestAnimationFrame(() => { this.entrada.focus(); this._fundo(); });
    } else this.app.editor.focar();
  }

  // estado do Claude Code (instalado? logado?) e a conversa guardada deste projeto
  async carregar() {
    let e;
    try { e = await rpc('assistente_estado'); } catch (erro) { return; }
    this.estado = e;
    $('.as-modelo', this.raiz).textContent = { haiku: 'Haiku', sonnet: 'Sonnet', opus: 'Opus', fable: 'Fable' }[this.app.cfg.assistente_modelo] || '';
    this.raiz.classList.toggle('sem-conta', !e.instalado || !e.logado || e.bloqueado);
    if (!this.rodando) this._desenharConversa(e);
    if (e.instalado && !e.logado || !e.instalado) this._esperarLogin();
  }

  _desenharConversa(e) {
    this.conversa.innerHTML = '';
    if (e.bloqueado) { this.conversa.append(el('<div class="as-cartao">No projeto do tutorial o Claude fica desligado (ele é só para olhar). Abra um projeto seu para usar.</div>')); return; }
    if (!e.instalado) {
      this.conversa.append(el(`<div class="as-cartao"><b>O Claude Code não está instalado neste computador.</b>
        <p>É o programa oficial da Anthropic que o PhysicsTEX usa por baixo, com a sua conta. O botão abre um terminal que instala
        (<code>curl -fsSL https://claude.ai/install.sh | bash</code>) e depois pede para entrar na conta.</p>
        <div class="as-botoes"><button class="botao primario" data-acao="entrar">${icone('baixar')}Instalar e entrar</button><button class="botao" data-acao="verificar">Já instalei</button></div></div>`));
      return;
    }
    if (!e.logado) {
      this.conversa.append(el(`<div class="as-cartao"><b>Entre na sua conta do Claude</b>
        <p>O PhysicsTEX usa o Claude Code deste computador. Para conectar, ele abre um terminal com <code>claude auth login</code>,
        que abre a página de autorização da Anthropic no navegador. Depois de autorizar, volte aqui: o painel percebe sozinho.</p>
        <div class="as-botoes"><button class="botao primario" data-acao="entrar">${icone('externo')}Entrar</button><button class="botao" data-acao="verificar">Já entrei</button></div></div>`));
      return;
    }
    for (const m of e.mensagens || []) {
      this._msgEu(m.pedido, '');
      const r = this._msgClaude();
      r.texto.innerHTML = markdown(m.resposta || '');
      this._rodape(r, m);
    }
    if (!(e.mensagens || []).length) {
      this.conversa.append(el(`<div class="as-dica">Peça mudanças nos arquivos do projeto, como no terminal. O arquivo aberto, a linha do cursor e o
        trecho selecionado (no código ou no PDF) vão junto. Exemplos: <i>corrija a gramática do parágrafo selecionado</i>,
        <i>transforme esta lista em uma tabela</i>, <i>crie a seção de conclusão a partir do capítulo 2</i>.</div>`));
    }
    this._fundo();
  }

  _esperarLogin() {
    clearInterval(this._tLogin);
    const ate = Date.now() + 5 * 60000;
    this._tLogin = setInterval(async () => {
      if (!this.visivel || Date.now() > ate) { clearInterval(this._tLogin); return; }
      const e = await rpc('assistente_estado').catch(() => null);
      if (e?.instalado && e.logado) { clearInterval(this._tLogin); this.carregar(); avisar('Claude conectado.', 'ok', { tempo: 2500 }); }
    }, 3000);
  }

  async entrar() {
    try { await rpc('assistente_entrar'); avisar('Abri um terminal: siga as instruções dele (o navegador abre para autorizar).', 'info', { tempo: 6000 }); this._esperarLogin(); }
    catch (e) { avisar(e.message, 'erro', { tempo: 8000 }); }
  }

  async novaConversa() {
    if (this.rodando) return;
    await rpc('assistente_nova');
    this.carregar();
    this.entrada.focus();
  }

  // ------------------------------------------------------------ contexto: o que vai junto com o pedido
  _contexto() {
    const ed = this.app.editor, c = ed.atual, partes = [], chip = [];
    const d = c && ed.doc(c);
    if (d?.tipo === 'texto') {
      const cur = ed.cursor();
      partes.push(`Arquivo aberto no editor: ${c} (cursor na linha ${cur.linha}).`);
      chip.push(`${nomeDe(c)} · linha ${cur.linha}`);
      const st = c === ed.atual ? ed.view.state : d.estado;
      const sel = st.selection.main;
      if (!sel.empty) {
        const l1 = st.doc.lineAt(sel.from).number, l2 = st.doc.lineAt(sel.to).number;
        partes.push(`Trecho selecionado no editor (${c}, linhas ${l1} a ${l2}):\n\`\`\`latex\n${st.sliceDoc(sel.from, sel.to).slice(0, 12000)}\n\`\`\``);
        chip.push(l1 === l2 ? 'trecho selecionado' : `${l2 - l1 + 1} linhas selecionadas`);
      }
    }
    const pdf = this.app.visor.selecionado?.();
    if (pdf) { partes.push(`Trecho selecionado no PDF:\n"""\n${pdf.slice(0, 4000)}\n"""`); chip.push('trecho do PDF'); }
    return { texto: partes.length ? '[Contexto enviado pelo PhysicsTEX]\n' + partes.join('\n') : '', chip: chip.join(' · ') };
  }

  atualizarContexto() {
    if (!this.visivel) return;
    const { chip } = this._contexto();
    $('.as-contexto', this.raiz).textContent = chip ? 'Vai junto: ' + chip : '';
  }

  // ------------------------------------------------------------ enviar e receber
  async enviar() {
    const pedido = this.entrada.value.trim();
    if (!pedido || this.rodando) return;
    if (!this.estado?.logado) { await this.carregar(); if (!this.estado?.logado) return; }
    if (this.app.editor.sujos().length) await this.app.salvar({ compilar: false });   // o Claude edita o que está no disco
    const ctx = this._contexto();
    this.entrada.value = '';
    this._altura();
    this.conversa.querySelector('.as-dica')?.remove();
    this._msgEu(pedido, ctx.chip);
    this.atual = this._msgClaude(true);
    this._rodando(true);
    try {
      await rpc('assistente_enviar', { pedido, contexto: ctx.texto });
    } catch (e) {
      this._erro(e.message);
      this._rodando(false);
    }
  }

  // pedido montado por outra parte do app (ex.: "Corrigir com o Claude" da revisão): o balão mostra `pedido`, o
  // Claude recebe `contexto` + `pedido`, e `aoTerminar(fim)` recebe o resultado
  async pedir({ pedido, contexto = '', chip = '', aoTerminar = null }) {
    if (this.rodando) { avisar('O Claude ainda está trabalhando no pedido anterior.', 'aviso'); return false; }
    this.alternar(true);
    await this.carregar();
    if (!this.estado?.logado) { avisar('Entre na sua conta do Claude no painel do Claude e tente de novo.', 'aviso', { tempo: 6000 }); return false; }
    if (this.app.editor.sujos().length) await this.app.salvar({ compilar: false });
    this.conversa.querySelector('.as-dica')?.remove();
    this._msgEu(pedido, chip);
    this.atual = this._msgClaude(true);
    this._aoTerminar = aoTerminar;
    this._rodando(true);
    try { await rpc('assistente_enviar', { pedido, contexto }); } catch (e) { this._erro(e.message); this._rodando(false); this._aoTerminar = null; return false; }
    return true;
  }

  parar() { rpc('assistente_parar').catch(() => {}); }

  _rodando(sim) {
    this.rodando = sim;
    this.raiz.classList.toggle('rodando', sim);
    const b = $('#as-enviar');
    b.innerHTML = icone(sim ? 'parar' : 'enviar');
    b.title = sim ? 'Parar o Claude' : 'Enviar (Enter)';
    b.classList.toggle('parar', sim);
    this.app.editor.travar(sim);
    if (sim) this.mexidos.clear();
    else this.app.editor.focar();
  }

  mexeuEm(c) { return this.rodando || Date.now() - (this.mexidos.get(c) || 0) < 10000; }

  _evento(ev) {
    const r = this.atual;
    if (!r) return;
    switch (ev.tipo) {
      case 'texto':
        r.bruto += ev.t;
        this._agendarTexto(r);
        this._status(r, 'Escrevendo…');
        break;
      case 'bloco':      // o bloco de texto completo: o que veio aos pedaços é trocado pela versão final
        r.final.push(ev.t);
        r.bruto = r.final.join('\n\n');
        this._agendarTexto(r);
        break;
      case 'pensando': this._status(r, 'Pensando…'); break;
      case 'preparando': this._status(r, 'Preparando…'); break;
      case 'inicio': this._status(r, 'Lendo o pedido…'); break;
      case 'ferramenta': {
        const p = el(`<div class="as-passo" data-id="${esc(ev.id || '')}">${icone(PASSO_ICONE[ev.acao] || 'config')}<span>${esc(ev.acao)}</span><code>${esc(ev.alvo || '')}</code></div>`);
        r.passos.append(p);
        this._status(r, ev.acao + '…');
        this._fundo();
        break;
      }
      case 'ferramenta_fim': {
        const p = r.passos.querySelector(`[data-id="${CSS.escape(ev.id || '')}"]`);
        if (p) p.classList.add(ev.ok ? 'ok' : 'falhou');
        break;
      }
      case 'editou':
        this.mexidos.set(ev.c, Date.now());
        this.app.aplicarDoClaude(ev.c, ev.linha);
        break;
      case 'limite': {
        const quando = ev.ate ? new Date(ev.ate * 1000).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';
        r.notas.append(el(`<div class="as-nota aviso">Você chegou ao limite de uso do Claude${quando ? ` (libera às ${quando})` : ''}.</div>`));
        break;
      }
      case 'aviso': r.notas.append(el(`<div class="as-nota">${esc(ev.texto)}</div>`)); break;
      case 'fim': this._fim(r, ev); break;
      default: break;
    }
  }

  _agendarTexto(r) {
    if (r.raf) return;
    r.raf = requestAnimationFrame(() => { r.raf = null; r.texto.innerHTML = markdown(r.bruto); this._fundo(); });
  }

  _fim(r, ev) {
    cancelAnimationFrame(r.raf);
    r.raf = null;
    if (ev.texto && !r.bruto.trim()) r.bruto = ev.texto;
    r.texto.innerHTML = markdown(r.bruto);
    r.status.remove();
    if (ev.negadas?.length) r.notas.append(el(`<div class="as-nota">O Claude quis usar ${esc(ev.negadas.join(', '))}, que o PhysicsTEX não permite (aqui ele só lê e edita arquivos do projeto).</div>`));
    if (ev.erro && !ev.parado) this._erro(ev.erro, r);
    if (ev.parado) r.notas.append(el('<div class="as-nota">Parado. O que ele já tinha mudado continua nos arquivos (Ctrl+Z desfaz).</div>'));
    this._rodape(r, ev);
    this._decisao(r, ev.editados || []);
    this.atual = null;
    this._rodando(false);
    const depois = this._aoTerminar;
    this._aoTerminar = null;
    try { depois?.(ev); } catch (e) { console.error(e); }
    if (ev.editados?.length) {
      this.app.atualizarDadosCompletar?.();
      if (this.app.cfg.assistente_compilar !== false) this.app.compilar();
    }
    this._fundo();
  }

  _rodape(r, m) {
    const ed = m.editados || [];
    if (ed.length) {
      r.rodape.append(el(`<div class="as-editados">${icone('lapis')}<span>Mudou:</span>${ed.map((x) => `<button class="as-arquivo" data-arquivo="${esc(x.c)}" data-linha="${x.linha || 1}" title="Abrir ${esc(x.c)} na linha ${x.linha || 1}">${esc(nomeDe(x.c))}<i>:${x.linha || 1}</i></button>`).join('')}</div>`));
    }
    if (m.erro && !r.erroMostrado && !m.parado) this._erro(m.erro, r);
    if (m.duracao) r.rodape.append(el(`<span class="as-tempo">${String(m.duracao).replace('.', ',')} s</span>`));
  }

  // "Aceitar tudo" e "Recusar tudo": valem para os trechos ainda sem decisão nos arquivos que ele mudou
  _decisao(r, editados) {
    const arquivos = [...new Set(editados.map((x) => x.c))];
    if (!arquivos.length) return;
    const barra = el(`<div class="as-decisao"><span>Confira as mudanças no editor (verde = novo, vermelho = como era). Cada trecho tem Aceitar e Recusar, ou:</span>
      <button class="botao as-aceitar">✓ Aceitar tudo</button><button class="botao as-recusar">↶ Recusar tudo</button></div>`);
    const decidir = async (aceitar) => {
      const mudados = arquivos.filter((c) => this.app.editor.decidirTudoClaude(c, aceitar));
      if (!aceitar && mudados.length) await this.app.salvar({ apenas: mudados, recuar: false });
      barra.remove();
      avisar(aceitar ? 'Mudanças aceitas.' : 'Mudanças recusadas: os arquivos voltaram ao que eram.', 'ok', { tempo: 3000 });
    };
    $('.as-aceitar', barra).onclick = () => decidir(true);
    $('.as-recusar', barra).onclick = () => decidir(false);
    r.rodape.after(barra);
  }

  _erro(texto, r = this.atual) {
    if (!r) return;
    r.erroMostrado = true;
    r.status?.remove();
    r.notas.append(el(`<div class="as-nota erro">${esc(texto)}</div>`));
    this._fundo();
  }

  _status(r, texto) { if (r.status.isConnected) $('span', r.status).textContent = texto; }

  // ------------------------------------------------------------ desenho
  _msgEu(texto, chip) {
    this.conversa.append(el(`<div class="as-msg eu"><div class="as-balao">${esc(texto)}</div>${chip ? `<div class="as-chip">${esc(chip)}</div>` : ''}</div>`));
  }

  _msgClaude(comStatus = false) {
    const m = el(`<div class="as-msg claude"><div class="as-passos"></div><div class="as-texto"></div><div class="as-notas"></div>
      ${comStatus ? '<div class="as-status"><i class="as-girando"></i><span>Começando…</span></div>' : ''}<div class="as-rodape"></div></div>`);
    this.conversa.append(m);
    this._fundo();
    return { el: m, passos: $('.as-passos', m), texto: $('.as-texto', m), notas: $('.as-notas', m), status: $('.as-status', m) || el('<i></i>'),
      rodape: $('.as-rodape', m), bruto: '', final: [], raf: null };
  }

  _fundo() { this.conversa.scrollTop = this.conversa.scrollHeight; }

  _altura() {
    const t = this.entrada;
    t.style.height = 'auto';
    t.style.height = Math.min(t.scrollHeight, 160) + 'px';
    t.style.overflowY = t.scrollHeight > 160 ? 'auto' : 'hidden';      // a barra de rolagem só depois da altura máxima
  }
}
