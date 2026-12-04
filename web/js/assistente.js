// Agentes de IA dentro do PhysicsTEX (Claude, Antigravity e Codex): painel embaixo do código onde se digita um pedido.
// O núcleo roda o programa do agente (já instalado e logado no computador) na pasta do projeto; aqui aparece o que
// ele vai fazendo, e os arquivos que ele edita são recarregados no editor com as linhas mudadas em destaque.
// O agente do painel é escolhido no menu do botão ✦ (ou no título do painel); o padrão vem das Configurações.
import { rpc, ouvir } from './ponte.js';
import { $, el, esc, avisar, nomeDe, menu, menuDe, haQuanto } from './ui.js';
import { icone } from './icones.js';
import { katexHtml } from './previa.js';

const EH_WIN = /Windows/i.test(navigator.userAgent);
export const ORDEM = ['claude', 'agy', 'codex'];
// `instalar`: o instalador oficial que o botão roda num terminal (depois, o mesmo terminal pede para entrar na conta)
export const AGENTES = {
  claude: { nome: 'Claude', empresa: 'Anthropic', icone: 'agClaude', programa: 'Claude Code',
    instalar: EH_WIN ? 'irm https://claude.ai/install.ps1 | iex' : 'curl -fsSL https://claude.ai/install.sh | bash' },
  agy: { nome: 'Antigravity', empresa: 'Google · Gemini', icone: 'agAgy', programa: 'Antigravity (agy)',
    instalar: EH_WIN ? 'irm https://antigravity.google/cli/install.ps1 | iex' : 'curl -fsSL https://antigravity.google/cli/install.sh | bash' },
  codex: { nome: 'Codex', empresa: 'OpenAI', icone: 'agCodex', programa: 'Codex',
    instalar: EH_WIN ? 'npm install -g @openai/codex' : 'curl -fsSL https://chatgpt.com/codex/install.sh | sh' },
};
const MODELOS_CLAUDE = { haiku: 'Haiku', sonnet: 'Sonnet', opus: 'Opus', fable: 'Fable' };

// Markdown mínimo das respostas: parágrafos, listas, `código`, blocos ```, **negrito**, *itálico*, títulos, [links](…).
// Um link para um arquivo do projeto ([main.tex](file:///…/main.tex), como o Antigravity e o Codex escrevem) vira o nome
// clicável, que abre o arquivo; os outros links ficam só com o texto.
let raizProjeto = '', semArquivos = false;
function _normCaminho(s) {
  return String(s || '').replace(/\\/g, '/').replace(/^\/([A-Za-z]:\/)/, '$1');
}
function link(_, texto, alvo) {
  if (semArquivos) return texto;
  let c = alvo.replace(/^&lt;|&gt;$/g, '').replace(/^file:\/\//, '');
  try { c = decodeURIComponent(c); } catch (e) { /* fica como veio */ }
  const linha = /[#:]L?(\d+)(?:-L?\d+)?$/.exec(c);
  if (linha) c = c.slice(0, linha.index);
  c = _normCaminho(c);
  const raizNorm = _normCaminho(raizProjeto).replace(/\/+$/, '');
  const relativo = c && !/^[a-z][\w+.-]*:/i.test(c) && !c.startsWith('/') && !c.startsWith('#') && !c.split('/').includes('..');      // [notas.txt](notas.txt), do Codex
  const dentro = raizNorm && (EH_WIN ? c.toLowerCase().startsWith(raizNorm.toLowerCase() + '/') : c.startsWith(raizNorm + '/'));
  if (relativo || dentro) {
    const rel = relativo ? c.replace(/^\.\//, '') : c.slice(raizNorm.length + 1);
    return `<button class="as-arquivo as-link" data-arquivo="${rel}" data-linha="${linha ? linha[1] : 1}" title="Abrir ${rel}">${texto}</button>`;
  }
  return texto;
}
// Fórmulas ($…$, $$…$$, \(…\), \[…\]) desenhadas pelo KaTeX, no projeto e na leitura; o que está em bloco de código ou
// entre crases (código para colar no .tex) fica como texto. Os comandos do pacote physics mais usados viram macros.
const FORMULA = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|(?<![\\$\w])\$(?![\s$])([^$\n]+?)(?<![\s\\])\$(?!\d)/g;
const formula = (src, display) => katexHtml(src, { display });

export function markdown(texto, { matematica = false } = {}) {
  const blocos = [], formulas = [];
  let t = String(texto || '').replace(/```[^\n]*\n([\s\S]*?)(```|$)/g, (_, cod) => { blocos.push(cod.replace(/\n$/, '')); return `\u0000${blocos.length - 1}\u0000`; });
  if (matematica && window.katex) {
    // o que está entre crases é código: um $ ali não é fórmula (protege, troca as fórmulas, devolve)
    const codigos = [];
    t = t.replace(/`([^`\n]+)`/g, (_, c) => { codigos.push(c); return `\u0002${codigos.length - 1}\u0002`; });
    t = t.replace(FORMULA, (m, a, b, c, d) => { formulas.push([a ?? b ?? c ?? d, a != null || b != null]); return `\u0001${formulas.length - 1}\u0001`; });
    t = t.replace(/\u0002(\d+)\u0002/g, (_, i) => '`' + codigos[+i] + '`');
  }
  t = t.replace(/^(#{1,4}[ \t]+.*)$/gm, '\n$1\n');        // título colado no parágrafo ("### M3\nresposta") vira um bloco só dele
  const inline = (s) => esc(s)
    .replace(/\[([^\]\n]+)\]\((&lt;.*?&gt;|[^()\n]*(?:\([^()\n]*\)[^()\n]*)*)\)/g, link)
    .replace(/`([^`\n]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
    .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,;:!?]|$)/g, '$1<i>$2</i>');
  const html = [];
  for (const par of t.split(/\n{2,}/)) {
    const linhas = par.split('\n');
    const m = /^\u0000(\d+)\u0000$/.exec(par.trim());
    if (m) { html.push(`<pre><code>${esc(blocos[+m[1]])}</code></pre>`); continue; }
    if (linhas.every((l) => /^\s*([-*•]|\d+[.)])\s+/.test(l) || !l.trim())) {
      const ord = /^\s*\d/.test(linhas[0]), ini = ord ? parseInt(linhas[0], 10) : 1;   // "5." continua do 5
      html.push(`<${ord ? `ol${ini > 1 ? ` start="${ini}"` : ''}` : 'ul'}>${linhas.filter((l) => l.trim()).map((l) => `<li>${inline(l.replace(/^\s*([-*•]|\d+[.)])\s+/, ''))}</li>`).join('')}</${ord ? 'ol' : 'ul'}>`);
      continue;
    }
    const h = /^#{1,4}\s+(.*)$/.exec(linhas[0]);
    if (h && linhas.length === 1) { html.push(`<p><b>${inline(h[1])}</b></p>`); continue; }
    html.push(`<p>${linhas.map((l) => l.replace(/\u0000(\d+)\u0000/g, (_, i) => `</p><pre><code>${esc(blocos[+i])}</code></pre><p>`)).map((l) => (l.includes('<pre>') ? l : inline(l))).join('<br>')}</p>`);
  }
  const saida = html.join('').replace(/<p><\/p>/g, '');
  // fórmula em destaque já é um bloco: as quebras de linha em volta dela sobrariam como linhas em branco
  return formulas.length ? saida.replace(/(<br>)?\u0001(\d+)\u0001(<br>)?/g, (_, a, i, b) => (formulas[+i][1] ? formula(...formulas[+i]) : (a || '') + formula(...formulas[+i]) + (b || ''))) : saida;
}

// Modo leitura: cada "M3" de uma resposta (fora de código) vira um botão que leva à marca no PDF
export function linkMarcas(html, rotulos) {
  if (!rotulos?.size) return html;
  return html.replace(/(<pre[\s\S]*?<\/pre>)|(<[^>]+>)|([^<]+)/g, (m, pre, tag, txt) => pre || tag
    || txt.replace(/\bM(\d{1,4})\b/g, (r) => (rotulos.has(r) ? `<button class="as-marca" data-marca="${r}" title="Mostrar a marca ${r} no PDF">${r}</button>` : r)));
}

const PASSO_ICONE = { Lendo: 'arquivos', Editando: 'lapis', Criando: 'novoArquivo', 'Procurando arquivos': 'busca', Buscando: 'busca',
  'Pesquisando na internet': 'externo', 'Lendo a página': 'externo', Rodando: 'agCodex' };

const ESFORCOS = [
  ['low', 'Low', 'rápido e econômico'],
  ['medium', 'Medium', 'equilibrado'],
  ['high', 'High', 'raciocínio profundo'],
];

// Seletor de agente + modelo/esforço (Problemas, Revisão, Leitura, Scan…): trocar aqui sincroniza com o painel.
export function seletorAgente(app, { rotulo = 'Agente:', comModelo = true } = {}) {
  const s = el(`<div class="agente-seletor" role="radiogroup" aria-label="Agente de IA">${rotulo ? `<span>${esc(rotulo)}</span>` : ''}${ORDEM.map((id) => {
    const est = app.assistente.agentes?.[id];
    const falta = est && (!est.instalado || !est.logado) ? (est.instalado ? ' (sem conta)' : ' (não instalado)') : '';
    return `<button type="button" data-ag="${id}" role="radio" title="${esc(AGENTES[id].nome + ', ' + AGENTES[id].empresa + falta)}">${icone(AGENTES[id].icone)}${AGENTES[id].nome}</button>`;
  }).join('')}${comModelo ? '<button type="button" class="as-modelo-inline" title="Escolher modelo e esforço (Low, Medium, High)"></button>' : ''}</div>`);
  const btMod = s.querySelector('.as-modelo-inline');
  const marcar = () => {
    s.querySelectorAll('button[data-ag]').forEach((b) => {
      const sim = b.dataset.ag === app.assistente.agente;
      b.classList.toggle('ativo', sim);
      b.setAttribute('aria-checked', sim);
    });
    if (btMod) {
      const txt = app.assistente.rotuloModelo();
      btMod.innerHTML = `<span class="as-mod-ag">${esc(app.assistente.nome)}:</span><span>${esc(txt)}</span>${icone('setaBaixo', 'seta')}`;
      btMod.title = `Modelo e esforço exclusivos do ${app.assistente.nome}: ${txt}. Clique para trocar.`;
    }
  };
  s.querySelectorAll('button[data-ag]').forEach((b) => { b.onclick = (e) => { e.stopPropagation(); app.assistente.trocar(b.dataset.ag); marcar(); }; });
  if (btMod) {
    btMod.onclick = (e) => { e.stopPropagation(); app.assistente.menuModelos(btMod, marcar); };
    const ouvinte = () => { if (s.isConnected) marcar(); else app.assistente.aoTrocar.delete(ouvinte); };
    app.assistente.aoTrocar.add(ouvinte);
  }
  marcar();
  return s;
}

export class Assistente {
  constructor(app) {
    this.app = app;
    this.raiz = $('#assistente');
    this.conversa = $('.as-conversa', this.raiz);
    this.entrada = $('#as-texto');
    this.visivel = false;
    this.rodando = false;
    this.estado = null;
    this.agentes = null;          // estado dos três (instalado? conectado?), para o menu e os seletores
    this._agente = null;          // o do painel (null = o padrão das configurações)
    this.aoTrocar = new Set();    // quem mostra o nome do agente (botões de Problemas e Revisão)
    this.mexidos = new Map();     // arquivo -> quando o agente o editou (para o editor recarregar sem aviso)
    this.atual = null;            // a resposta que está chegando
    $('#as-limpar')?.insertAdjacentHTML('afterbegin', icone('lixeira'));
    $('#as-nova').insertAdjacentHTML('afterbegin', icone('mais'));
    $('#as-enviar').innerHTML = icone('enviar');
    $('#as-agente').onclick = (e) => { e.stopPropagation(); if (!menuDe('agentes')) this.menu($('#as-agente'), { noPainel: true }); };
    $('#as-modelo').onclick = (e) => { e.stopPropagation(); if (!menuDe('modelos')) this.menuModelos(); };
    $('#as-uso').innerHTML = icone('relogio');
    $('#as-uso').onclick = (e) => { e.stopPropagation(); this.mostrarUso(); };
    if ($('#as-limpar')) $('#as-limpar').onclick = () => this.limparChat();
    $('#as-nova').onclick = () => this.novaConversa();
    $('#as-fechar').innerHTML = icone('x');
    $('#as-fechar').onclick = () => this.alternar(false);
    $('#as-enviar').onclick = () => (this.rodando ? this.parar() : this.enviar());
    this.entrada.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!this.rodando) this.enviar(); }
      else if (e.key === 'Escape') { e.preventDefault(); this.alternar(false); }
    });
    this.entrada.addEventListener('input', () => this._altura());
    this.entrada.addEventListener('focus', () => this.atualizarContexto());
    const divAs = $('#as-divisor');
    if (divAs) {
      divAs.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || this.app.leitura) return;
        e.preventDefault();
        const area = $('#lado-codigo');
        const y0 = e.clientY;
        const h0 = this.raiz.getBoundingClientRect().height;
        const maxH = Math.max(160, Math.round((area?.getBoundingClientRect().height || window.innerHeight) * 0.82));
        divAs.classList.add('ativo');
        divAs.setPointerCapture?.(e.pointerId);
        document.body.style.cursor = 'ns-resize';
        const mover = (ev) => {
          const h = Math.max(96, Math.min(maxH, Math.round(h0 + (y0 - ev.clientY))));
          this.raiz.style.height = `${h}px`;
          this.raiz.style.maxHeight = 'none';
        };
        const fim = () => {
          divAs.classList.remove('ativo');
          document.body.style.cursor = '';
          divAs.removeEventListener('pointermove', mover);
          divAs.removeEventListener('pointerup', fim);
          divAs.removeEventListener('pointercancel', fim);
        };
        divAs.addEventListener('pointermove', mover);
        divAs.addEventListener('pointerup', fim);
        divAs.addEventListener('pointercancel', fim);
      });
      divAs.addEventListener('dblclick', () => {
        if (this.app.leitura) return;
        this.raiz.style.height = '';
        this.raiz.style.maxHeight = '';
      });
    }
    this.conversa.addEventListener('click', (e) => {
      const b = e.target.closest('[data-arquivo]');
      if (b) this.app.abrirArquivo(b.dataset.arquivo, { previa: false, focar: true, linha: +b.dataset.linha || 1 });
      const mk = e.target.closest('[data-marca]');
      if (mk) this.app.irParaMarca?.(mk.dataset.marca);
      const ac = e.target.closest('[data-acao]');
      if (ac?.dataset.acao === 'entrar') this.entrar();
      if (ac?.dataset.acao === 'verificar') this.carregar(true);
      if (ac?.dataset.acao === 'agente') this.trocar(ac.dataset.ag);
    });
    ouvir('assistente', (ev) => this._evento(ev));
    this._desenharTopo();
    setTimeout(() => this.atualizarAgentes(), 2500);      // o menu já abre sabendo quem está instalado e conectado
  }

  // ------------------------------------------------------------ qual agente
  get agente() { return this._agente || (ORDEM.includes(this.app.cfg?.agente_padrao) ? this.app.cfg.agente_padrao : 'claude'); }
  get nome() { return AGENTES[this.agente].nome; }
  nomeDe(id) { return AGENTES[id]?.nome || 'agente'; }

  async atualizarAgentes(forcar = false) {
    try { this.agentes = await rpc('assistente_agentes', { forcar }); } catch (e) { /* fica o que havia */ }
    return this.agentes;
  }

  trocar(id) {
    if (!AGENTES[id] || id === this.agente) return;
    if (this.rodando) { avisar(`Espere o ${this.nome} terminar (ou pare) para trocar de agente.`, 'aviso'); return; }
    this._agente = id;
    this._desenharTopo();
    this._conferirModelo(id);
    for (const f of this.aoTrocar) { try { f(id); } catch (e) { console.error(e); } }
    if (this.visivel) this.carregar();
  }

  async _conferirModelo(ag) {
    const k = this._chaveModelo(ag), atual = this.app.cfg?.[k] || '';
    if (!atual) return;
    let lista = ag === 'claude' ? Object.entries(MODELOS_CLAUDE) : null;
    if (!lista) {
      lista = await rpc('assistente_modelos', { agente: ag }).catch(() => []);
      if (lista.length) this._nomesModelos = { ...(this._nomesModelos || {}), [ag]: Object.fromEntries(lista) };
    }
    if (lista.length && !lista.some(([v]) => v === atual)) {
      await this.app.mudarConfig({ [k]: '' });
      this._desenharModelo();
      avisar(`O modelo “${atual}” entrou em conflito com o ${AGENTES[ag].nome} e foi trocado para o Padrão.`, 'aviso', { tempo: 6500 });
    } else if (lista.length) {
      this._desenharModelo();
    }
  }

  // menu do botão ✦ e do título do painel: os três agentes, o atual marcado
  menu(ancora, { noPainel = false } = {}) {
    const r = ancora.getBoundingClientRect();
    const itens = ORDEM.map((id) => {
      const a = AGENTES[id], est = this.agentes?.[id];
      const situacao = !est ? a.empresa : !est.instalado ? 'não instalado' : !est.logado ? 'sem conta conectada' : a.empresa;
      return { icone: a.icone, texto: a.nome, sub: situacao, marcado: id === this.agente, padrao: id === (this.app.cfg?.agente_padrao || 'claude'),
        classe: est && (!est.instalado || !est.logado) ? 'fraco' : '',
        acao: () => { this.trocar(id); if (!this.visivel) this.alternar(true); else this.entrada.focus(); } };
    });
    itens.push('-');
    if (this.visivel && !noPainel) itens.push({ icone: 'fechar', texto: 'Fechar o painel', atalho: 'Esc', acao: () => this.alternar(false) });
    itens.push({ icone: 'config', texto: 'Configurar os agentes…', acao: () => import('./config.js').then((c) => c.abrirConfiguracoes(this.app, 'assistente')) });
    menu(noPainel ? r.left : r.right - 250, r.bottom + 4, itens, 'agentes');
    this.atualizarAgentes();           // o próximo menu já sai atualizado
  }

  _desenharTopo() {
    const a = AGENTES[this.agente];
    $('#as-agente').innerHTML = `${icone(a.icone)}<span>${a.nome}</span>${icone('setaBaixo', 'seta')}`;
    $('#as-agente').title = `Trocar de agente (agora: ${a.nome}, ${a.empresa})`;
    this.entrada.placeholder = this.app.leitura ? `Pergunte ao ${a.nome} sobre o PDF… (Enter envia, Esc fecha)` : `Peça ao ${a.nome}… (Enter envia, Esc fecha)`;
    this.raiz.dataset.agente = this.agente;
    $('#bt-assistente').title = `Agentes de IA: ${a.nome} (Ctrl+K abre o painel)`;
    this._desenharModelo();
  }

  _chaveModelo(agente = this.agente) { return agente === 'claude' ? 'assistente_modelo' : 'assistente_modelo_' + agente; }

  _esforco() {
    const e = this.app.cfg?.assistente_esforco || 'medium';
    return ESFORCOS.some(([id]) => id === e) ? e : 'medium';
  }

  rotuloModelo() {
    const cfg = this.app.cfg || {}, v = cfg[this._chaveModelo()] || '';
    const nome = !v ? 'Padrão' : this.agente === 'claude' ? (MODELOS_CLAUDE[v] || v) : (this._nomesModelos?.[this.agente]?.[v] || v);
    const esf = ESFORCOS.find(([id]) => id === this._esforco())?.[1] || 'Medium';
    return `${nome} · ${esf}`;
  }

  _desenharModelo() {
    const txt = this.rotuloModelo();
    $('#as-modelo').innerHTML = `<span>${esc(txt)}</span>${icone('setaBaixo', 'seta')}`;
    $('#as-modelo').title = `Modelo e esforço do ${this.nome}: ${txt}. Clique para trocar.`;
    $('#as-uso').title = this.agente === 'agy' ? 'Situação do Antigravity' : `Uso do limite do ${this.nome}`;
    for (const f of this.aoTrocar) f();
  }

  // modelo e esforço (Low / Medium / High), escolhido no painel ou em qualquer tela com IA
  async menuModelos(ancora = null, aoMudar = null) {
    const ag = this.agente, k = this._chaveModelo(ag), atual = this.app.cfg?.[k] || '';
    const esfAtual = this._esforco();
    const r = (ancora || $('#as-modelo')).getBoundingClientRect();
    let lista = ag === 'claude' ? Object.entries(MODELOS_CLAUDE) : null;
    if (!lista) {
      lista = await rpc('assistente_modelos', { agente: ag }).catch(() => []);
      this._nomesModelos = { ...(this._nomesModelos || {}), [ag]: Object.fromEntries(lista) };
    }
    let atualEfetivo = atual;
    if (atualEfetivo && lista.length && !lista.some(([v]) => v === atualEfetivo)) {
      await this.app.mudarConfig({ [k]: '' });
      atualEfetivo = '';
      this._desenharModelo();
      if (aoMudar) aoMudar();
      avisar(`O modelo “${atual}” não está disponível no ${AGENTES[ag].nome}: trocado automaticamente para o Padrão.`, 'aviso', { tempo: 6500 });
    }
    const sub = { haiku: 'o mais rápido e econômico', opus: 'mais caprichado, gasta mais do limite' };
    const aplicar = async (mud) => {
      await this.app.mudarConfig(mud);
      this._desenharModelo();
      if (aoMudar) aoMudar();
    };
    menu(r.left, r.bottom + 4, [
      { texto: `Modelo do ${AGENTES[ag].nome}`, classe: 'apagado' },
      { texto: `Padrão (${AGENTES[ag].nome})`, sub: `o mesmo do ${AGENTES[ag].programa} no terminal`, marcado: !atualEfetivo, acao: () => aplicar({ [k]: '' }) },
      '-',
      ...lista.map(([v, n]) => ({ texto: n, sub: ag === 'claude' ? sub[v] : undefined, marcado: v === atualEfetivo, acao: () => aplicar({ [k]: v }) })),
      ...(lista.length ? [] : [{ texto: ag === 'agy' ? 'Entre na conta para ver os modelos' : 'Faça um pedido para o Codex listar os modelos', classe: 'apagado' }]),
      '-',
      ...ESFORCOS.map(([id, rot, desc]) => ({
        texto: `Esforço: ${rot}`, sub: desc, marcado: id === esfAtual,
        acao: () => aplicar({ assistente_esforco: id }),
      })),
    ], 'modelos');
  }

  // ------------------------------------------------------------ uso do limite (ou situação, no Antigravity)
  async mostrarUso() {
    const velho = document.querySelector('.uso-caixa');
    if (velho) { velho.remove(); if (velho.dataset.agente === this.agente) return; }
    const ag = this.agente, bt = $('#as-uso');
    const caixa = el(`<div class="uso-caixa" data-agente="${ag}"><div class="uso-carregando"><i class="as-girando"></i></div></div>`);
    document.body.append(caixa);
    const posicionar = () => {
      const r = bt.getBoundingClientRect(), w = caixa.offsetWidth, h = caixa.offsetHeight;
      caixa.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left - 8)) + 'px';
      caixa.style.top = (r.bottom + 6 + h > innerHeight - 8 ? r.top - h - 6 : r.bottom + 6) + 'px';
    };
    posicionar();
    const fechar = (e) => {
      if (e && (caixa.contains(e.target) || bt.contains(e.target))) return;
      caixa.remove(); removeEventListener('mousedown', fechar, true); removeEventListener('keydown', esc_, true);
    };
    const esc_ = (e) => { if (e.key === 'Escape') { e.stopPropagation(); fechar(); } };
    addEventListener('mousedown', fechar, true);
    addEventListener('keydown', esc_, true);
    const desenhar = (u) => {
      if (!caixa.isConnected) return;
      const a = AGENTES[ag];
      const quando = (t) => {
        if (!t) return '';
        const d = new Date(t * 1000), hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
        if (d - Date.now() < 20 * 3600e3) return `renova às ${hora}`;
        return `renova ${d.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' }).replace('.', '')}, ${hora}`;
      };
      let html;
      if (u.tipo === 'situacao') {
        const sit = !u.instalado ? 'não instalado' : !u.logado ? 'sem conta conectada' : `conectado${u.conta ? ` (${esc(u.conta)})` : ''}`;
        html = `<div class="uso-cab"><b>${a.nome}</b><span>${sit}</span></div>
          ${u.logado ? `<div class="uso-linha-texto">${u.modelos} ${u.modelos === 1 ? 'modelo disponível' : 'modelos disponíveis'}</div>` : ''}
          <p class="uso-nota">${esc(u.texto || '')}</p>`;
      } else {
        const linhas = (u.janelas || []).map((j) => {
          const pct = Math.round(j.usado * 100), cor = pct >= 95 ? 'var(--erro)' : pct >= 80 ? 'var(--aviso)' : 'var(--destaque)';
          return `<div class="uso-linha"><span class="uso-rot">${esc(j.rotulo)}</span><span class="uso-barra"><i style="width:${Math.min(100, pct)}%;background:${cor}"></i></span><span class="uso-pct">${pct}%</span></div>
            <div class="uso-renova">${quando(j.renova)}</div>`;
        }).join('');
        html = `<div class="uso-cab"><b>Uso do ${a.nome}</b>${u.plano ? `<span>plano ${esc(u.plano)}</span>` : ''}</div>
          ${linhas || `<p class="uso-nota">${esc(u.texto || '')}</p>`}
          <div class="uso-pe">${u.quando ? `<span>visto ${haQuanto(u.quando)}</span>` : '<span></span>'}${u.verificar ? '<button class="link">Verificar agora</button>' : ''}</div>`;
      }
      caixa.innerHTML = html;
      const v = $('.uso-pe .link', caixa);
      if (v) v.onclick = async () => {
        v.disabled = true; v.textContent = 'verificando…';
        try { desenhar(await rpc('assistente_verificar_uso')); } catch (e) { avisar(e.message, 'erro', { tempo: 6000 }); v.disabled = false; v.textContent = 'Verificar agora'; }
      };
      posicionar();
    };
    try { desenhar(await rpc('assistente_uso', { agente: ag })); } catch (e) { caixa.innerHTML = `<p class="uso-nota">${esc(e.message)}</p>`; posicionar(); }
  }

  // ------------------------------------------------------------ abrir e fechar
  alternar(mostrar = !this.visivel) {
    const lendo = !!this.app.leitura;
    if (mostrar && !lendo && this.app.layout === 'abas' && this.app.verPdf) this.app.mostrarCodigo();
    this.visivel = mostrar;
    this.raiz.classList.toggle('oculto', !mostrar);
    $('#bt-assistente').classList.toggle('ligado', mostrar);
    $('#bt-rev-perguntar')?.classList.toggle('ligado', mostrar && lendo);
    if (lendo) this.app.aplicarLayout();          // na leitura, o painel fica ao lado do PDF
    if (mostrar) {
      this._desenharTopo();
      this.carregar();
      this.atualizarContexto();
      requestAnimationFrame(() => { this.entrada.focus(); this._fundo(); });
    } else {
      if (lendo) this.app.visor.focar();
      else this.app.editor.focar();
      this.app.revisao?.aoFecharAssistente();
    }
  }

  // estado do agente (instalado? logado?) e a conversa guardada deste projeto
  async carregar(forcar = false) {
    const agente = this.agente;
    let e;
    try { e = await rpc('assistente_estado', { agente, forcar }); } catch (erro) { return; }
    if (agente !== this.agente) return;            // trocou enquanto perguntava
    this.estado = e;
    if (this.agentes) this.agentes[agente] = e;
    this._desenharModelo();
    this.raiz.classList.toggle('sem-conta', !e.instalado || !e.logado || e.bloqueado);
    if (!this.rodando) this._desenharConversa(e);
    if (!e.instalado || !e.logado) this._esperarLogin();
  }

  _desenharConversa(e) {
    this._raiz();
    this.conversa.innerHTML = '';
    const a = AGENTES[this.agente];
    if (e.bloqueado) { this.conversa.append(el('<div class="as-cartao">No projeto do tutorial os agentes de IA ficam desligados (ele é só para olhar). Abra um projeto seu para usar.</div>')); return; }
    if (!e.instalado || !e.logado) { this.conversa.append(this._cartaoConta(e)); return; }
    let anterior = null;
    for (const m of e.mensagens || []) {
      this._msgEu(m.pedido, '');
      const r = this._msgAgente(m.agente, m.agente !== anterior);
      anterior = m.agente;
      r.texto.innerHTML = this._html(m.resposta || '');
      this._rodape(r, m);
    }
    this._ultimo = anterior;
    if (!(e.mensagens || []).length && this.app.leitura) {
      this.conversa.append(el(`<div class="as-dica">Pergunte ao ${a.nome} sobre o PDF. Ele lê o documento inteiro, mas não muda nada.
        Para perguntar sobre trechos, marque-os (marca-texto = <i>explique isto</i>; nota = a sua pergunta) e use
        <b>Perguntar ao agente</b> na barra: cada resposta fica guardada na marca. A página que você está lendo e o
        texto selecionado no PDF vão junto.</div>`));
    } else if (!(e.mensagens || []).length) {
      this.conversa.append(el(`<div class="as-dica">Peça ao ${a.nome} mudanças nos arquivos do projeto, como no terminal. O arquivo aberto, a linha do cursor e o
        trecho selecionado (no código ou no PDF) vão junto. Exemplos: <i>corrija a gramática do parágrafo selecionado</i>,
        <i>transforme esta lista em uma tabela</i>, <i>crie a seção de conclusão a partir do capítulo 2</i>.</div>`));
    }
    this._fundo();
  }

  // cartão de quem não tem o agente instalado ou conectado (e os outros agentes, para trocar)
  _cartaoConta(e) {
    const id = this.agente, a = AGENTES[id];
    const outros = ORDEM.filter((x) => x !== id && this.agentes?.[x]?.logado);
    const trocar = outros.length ? `<p class="as-outros">Ou use ${outros.map((x) => `<button class="link" data-acao="agente" data-ag="${x}">${AGENTES[x].nome}</button>`).join(' ou ')}, que já está conectado.</p>` : '';
    const textos = {
      claude: {
        instalar: ['O Claude Code não está instalado neste computador.', `É o programa oficial da Anthropic que o PhysicsTEX usa por baixo, com a sua conta. O botão abre um terminal que instala (<code>${esc(AGENTES.claude.instalar)}</code>) e depois pede para entrar na conta.`, 'Instalar e entrar'],
        entrar: ['Entre na sua conta do Claude', 'O PhysicsTEX usa o Claude Code deste computador. O botão abre um terminal com <code>claude auth login</code>, que abre a página de autorização da Anthropic no navegador. Depois de autorizar, volte aqui: o painel percebe sozinho.'],
      },
      agy: {
        instalar: ['O Antigravity não está instalado neste computador.', `É o agente do Google (comando <code>agy</code>), que usa os modelos Gemini com a sua conta do Google. O botão abre um terminal que instala (<code>${esc(AGENTES.agy.instalar)}</code>) e depois abre o <code>agy</code>, que pede para entrar com a conta do Google no navegador.`, 'Instalar e entrar'],
        entrar: ['Entre na sua conta do Google no Antigravity', 'O botão abre um terminal com o <code>agy</code>, que pede para entrar com a conta do Google (pelo navegador). Depois de entrar, pode fechar o terminal: o painel percebe sozinho.'],
      },
      codex: {
        instalar: ['O Codex não está instalado neste computador.', `É o agente da OpenAI (comando <code>codex</code>), que usa a sua conta do ChatGPT ou uma chave da API. O botão abre um terminal que instala (<code>${esc(AGENTES.codex.instalar)}</code>) e depois roda <code>codex login</code>, que abre a autorização no navegador.`, 'Instalar e entrar'],
        entrar: ['Entre na sua conta da OpenAI no Codex', 'O botão abre um terminal com <code>codex login</code>, que abre a autorização no navegador (conta do ChatGPT). Depois de autorizar, volte aqui: o painel percebe sozinho.'],
      },
    }[id];
    const [titulo, texto, botao] = e.instalado ? [...textos.entrar, 'Entrar'] : textos.instalar;
    const falha = e.instalado && e.falha ? `<p class="as-falha">O ${a.nome} respondeu: <code>${esc(e.falha)}</code></p>` : '';
    return el(`<div class="as-cartao"><b>${titulo}</b><p>${texto}</p>${falha}
      <div class="as-botoes"><button class="botao primario" data-acao="entrar">${icone(e.instalado ? 'externo' : 'baixar')}${botao}</button><button class="botao" data-acao="verificar">${e.instalado ? 'Já entrei' : 'Já instalei'}</button></div>${trocar}</div>`);
  }

  _esperarLogin() {
    clearInterval(this._tLogin);
    const ate = Date.now() + 20 * 60000, agente = this.agente;      // instalar + entrar na conta pode levar alguns minutos
    this._tLogin = setInterval(async () => {
      if (!this.visivel || Date.now() > ate || agente !== this.agente) { clearInterval(this._tLogin); return; }
      const e = await rpc('assistente_estado', { agente, forcar: true }).catch(() => null);
      if (e?.instalado && e.logado) {
        clearInterval(this._tLogin);
        await this.carregar();
        this.atualizarAgentes();
        // 3.15: um pedido que esperava o agente ficar pronto (ex.: Revisar com o agente) segue sozinho
        const pendente = this._pendente?.agente === agente ? this._pendente : null;
        this._pendente = null;
        if (pendente) { avisar(`${AGENTES[agente].nome} pronto: enviando o pedido que estava esperando.`, 'ok', { tempo: 4000 }); this.pedir(pendente.args); }
        else avisar(`${AGENTES[agente].nome} conectado.`, 'ok', { tempo: 2500 });
      }
    }, agente === 'agy' ? 5000 : 3000);
  }

  async entrar(agente = this.agente) {
    try {
      const r = await rpc('assistente_entrar', { agente });
      if (r?.pagina) avisar(`Abri a página do ${AGENTES[agente].nome} no navegador.`, 'info', { tempo: 5000 });
      else avisar('Abri um terminal: siga as instruções dele (o navegador abre para autorizar).', 'info', { tempo: 6000 });
      if (agente === this.agente) this._esperarLogin();
    } catch (e) { avisar(e.message, 'erro', { tempo: 8000 }); }
  }

  async limparChat() {
    if (this.rodando) return;
    await rpc('assistente_limpar');
    this.carregar();
    this.entrada.focus();
  }

  async novaConversa() {
    if (this.rodando) return;
    await rpc('assistente_nova');
    this.carregar();
    this.entrada.focus();
  }

  // ------------------------------------------------------------ contexto: o que vai junto com o pedido
  _contexto() {
    if (this.app.leitura) return this._contextoLeitura();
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
      } else {
        const totalLinhas = st.doc.lines;
        const l1 = Math.max(1, cur.linha - 25);
        const l2 = Math.min(totalLinhas, cur.linha + 25);
        const linhas = [];
        for (let n = l1; n <= l2; n++) linhas.push(`${n}: ${st.doc.line(n).text}`);
        const trecho = linhas.join('\n').slice(0, 4500);
        const rotulo = l1 === 1 && l2 === totalLinhas
          ? `Conteúdo completo de ${c} (${totalLinhas} linhas)`
          : `Trecho ao redor do cursor em ${c} (linhas ${l1} a ${l2} de ${totalLinhas})`;
        partes.push(`${rotulo}:\n\`\`\`latex\n${trecho}\n\`\`\``);
      }
    }
    const pdf = this.app.visor.selecionado?.();
    if (pdf) { partes.push(`Trecho selecionado no PDF:\n"""\n${pdf.slice(0, 4000)}\n"""`); chip.push('trecho do PDF'); }
    return { texto: partes.length ? '[Contexto enviado pelo PhysicsTEX]\n' + partes.join('\n') : '', chip: chip.join(' · ') };
  }

  // modo leitura: a página que a pessoa está lendo e o trecho selecionado no PDF
  _contextoLeitura() {
    const v = this.app.visor, partes = [], chip = [];
    if (v.paginas.length) {
      const pg = v.paginaAtual() + 1;
      partes.push(`A pessoa está lendo "${this.app.leitura.nome}" (documento.pdf nesta pasta), na página ${pg} de ${v.paginas.length}.`);
      chip.push(`página ${pg}`);
    }
    const sel = this._trechoPdf || v.selecionado?.();
    if (sel) { partes.push(`Trecho selecionado no PDF:\n"""\n${sel.slice(0, 4000)}\n"""`); chip.push('trecho selecionado'); }
    return { texto: partes.length ? '[Contexto enviado pelo PhysicsTEX]\n' + partes.join('\n') : '', chip: chip.join(' · ') };
  }

  // "Perguntar ao … sobre isto" (botão direito num texto selecionado do PDF): o trecho fica guardado até o envio
  perguntarSobre(trecho) {
    this._trechoPdf = trecho;
    if (!this.visivel) this.alternar(true);
    else { this.atualizarContexto(); this.entrada.focus(); }
  }

  atualizarContexto() {
    if (!this.visivel) return;
    const { chip } = this._contexto();
    const box = $('.as-contexto', this.raiz);
    const nMsgs = (this.estado?.mensagens || []).length;
    box.innerHTML = '';
    if (chip) box.append(el(`<span>Vai junto: ${esc(chip)}</span>`));
    if (nMsgs >= 12) {
      const dica = el(`<button type="button" class="as-dica-longa" title="Iniciar nova conversa zera o histórico e economiza tokens">Conversa longa (${nMsgs} mensagens) · Nova conversa economiza tokens</button>`);
      dica.onclick = () => this.novaConversa();
      box.append(dica);
    }
  }

  // ------------------------------------------------------------ enviar e receber
  async enviar() {
    const pedido = this.entrada.value.trim();
    if (!pedido || this.rodando) return;
    if (!this.estado?.logado || this.estado.agente !== this.agente) { await this.carregar(); if (!this.estado?.logado) return; }
    if (this.app.editor.sujos().length) await this.app.salvar({ compilar: false });   // o agente edita o que está no disco
    const ctx = this._contexto();
    this._trechoPdf = null;
    this.entrada.value = '';
    this._altura();
    this._comecar(pedido, ctx.chip);
    try {
      await rpc('assistente_enviar', { pedido, contexto: ctx.texto, agente: this.agente });
    } catch (e) {
      this._erro(e.message);
      this._rodando(false);
    }
  }

  // pedido montado por outra parte do app (ex.: "Corrigir com…" da revisão, "Resolver com…" dos erros): o balão mostra
  // `pedido`, o agente recebe `contexto` + `pedido`, e `aoTerminar(fim)` recebe o resultado
  async pedir({ pedido, contexto = '', chip = '', aoTerminar = null, imagens = [] }) {
    if (this.rodando) { avisar(`O ${this.nomeDe(this._rodandoCom)} ainda está trabalhando no pedido anterior.`, 'aviso'); return false; }
    if (!this.visivel) this.alternar(true);
    await this.carregar();
    if (!this.estado?.logado) {
      // 3.15: o pedido fica guardado; instalado e conectado o agente (o painel mostra o botão), ele segue sozinho
      this._pendente = { agente: this.agente, args: { pedido, contexto, chip, aoTerminar, imagens } };
      this._esperarLogin();
      avisar(`O ${this.nome} ainda não está pronto: use o botão no painel ${this.app.leitura ? 'ao lado do PDF' : 'embaixo do código'}. Assim que ele estiver instalado e conectado, o pedido segue sozinho.`, 'aviso', { tempo: 9000 });
      return false;
    }
    if (this.app.editor.sujos().length) await this.app.salvar({ compilar: false });
    this._comecar(pedido, chip);
    this._aoTerminar = aoTerminar;
    try { await rpc('assistente_enviar', { pedido, contexto, agente: this.agente, imagens }); } catch (e) { this._erro(e.message); this._rodando(false); this._aoTerminar = null; return false; }
    return true;
  }

  _comecar(pedido, chip) {
    this._raiz();
    this.conversa.querySelector('.as-dica')?.remove();
    this._msgEu(pedido, chip);
    this.atual = this._msgAgente(this.agente, this.agente !== this._ultimo, true);
    this._ultimo = this.agente;
    this._rodandoCom = this.agente;
    this._rodando(true);
  }

  parar() { rpc('assistente_parar').catch(() => {}); }

  _rodando(sim) {
    this.rodando = sim;
    this.raiz.classList.toggle('rodando', sim);
    const b = $('#as-enviar');
    b.innerHTML = icone(sim ? 'parar' : 'enviar');
    b.title = sim ? `Parar o ${this.nomeDe(this._rodandoCom)}` : 'Enviar (Enter)';
    b.classList.toggle('parar', sim);
    this.app.editor.travar(sim);
    if (sim) this.mexidos.clear();
    else if (!this.app.leitura) this.app.editor.focar();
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
        r.notas.append(el(`<div class="as-nota aviso">Você chegou ao limite de uso do ${this.nomeDe(r.agente)}${quando ? ` (libera às ${quando})` : ''}.</div>`));
        break;
      }
      case 'aviso': r.notas.append(el(`<div class="as-nota">${esc(ev.texto)}</div>`)); break;
      case 'fim': this._fim(r, ev); break;
      default: break;
    }
  }

  _raiz() { raizProjeto = (this.app.projeto?.caminho || '').replace(/\/$/, ''); semArquivos = !!this.app.leitura; }

  // markdown da resposta; na leitura, "M3" leva à marca
  _html(texto) {
    const h = markdown(texto, { matematica: true });       // fórmulas desenhadas (no projeto também; código entre crases fica como está)
    return this.app.leitura ? linkMarcas(h, new Set(this.app.revisao.itens.map((x) => x.rotulo).filter(Boolean))) : h;
  }

  _agendarTexto(r) {
    if (r.raf) return;
    r.raf = requestAnimationFrame(() => { r.raf = null; r.texto.innerHTML = this._html(r.bruto); this._fundo(); });
  }

  _fim(r, ev) {
    cancelAnimationFrame(r.raf);
    r.raf = null;
    if (ev.texto && !r.bruto.trim()) r.bruto = ev.texto;
    r.texto.innerHTML = this._html(r.bruto);
    r.status.remove();
    if (ev.negadas?.length) r.notas.append(el(`<div class="as-nota">O ${this.nomeDe(r.agente)} tentou usar ${esc(ev.negadas.join(', '))}, que o PhysicsTEX não permite (${ev.modo === 'leitura' ? 'no modo leitura ele só lê o PDF' : 'aqui ele só lê e edita arquivos do projeto'}).</div>`));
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
      this.app.revisao?.aoDecidirAgente(aceitar);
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

  // a resposta de um agente; o nome dele aparece na primeira resposta e quando a conversa troca de agente
  _msgAgente(agente = this.agente, comNome = true, comStatus = false) {
    const a = AGENTES[agente] || AGENTES.claude;
    const m = el(`<div class="as-msg agente" data-agente="${agente}">${comNome ? `<div class="as-quem">${icone(a.icone)}${a.nome}</div>` : ''}<div class="as-passos"></div><div class="as-texto"></div><div class="as-notas"></div>
      ${comStatus ? '<div class="as-status"><i class="as-girando"></i><span>Começando…</span></div>' : ''}<div class="as-rodape"></div></div>`);
    this.conversa.append(m);
    this._fundo();
    return { el: m, agente, passos: $('.as-passos', m), texto: $('.as-texto', m), notas: $('.as-notas', m), status: $('.as-status', m) || el('<i></i>'),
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
