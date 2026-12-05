// Configurações, novo projeto e instalação de dependências.
import { ORDEM, AGENTES } from './assistente.js';
import { icone, LOGO } from './icones.js';
import { $, $$, el, esc, modal, fimModal, avisar, confirmar, perguntar } from './ui.js';
import { rpc, instalarPacotes } from './ponte.js';
import { mostrar as mostrarAtalho, ATALHOS_PADRAO, DO_SISTEMA, EH_WIN, atalhoDe, analisarConflito } from './atalhos.js';
import { editarTemaPersonalizado } from './cores.js';
import { secaoConfig as secaoNuvem } from './nuvem.js';
import * as atualizacao from './atualizacao.js';

export const TEMAS = {
  grafite: { nome: 'Grafite', escuro: true, cores: ['#121418', '#17191e', '#1b1d23', '#6fb3ff', '#ff9e64', '#c3e88d', '#121317'] },
  lousa: { nome: 'Lousa', escuro: true, cores: ['#151e1a', '#1a2420', '#1e2925', '#f2d388', '#f4a6a6', '#9fd3f2', '#131b18'] },
  'meia-noite': { nome: 'Meia-noite', escuro: true, cores: ['#0c0e1a', '#111322', '#141627', '#9d8cff', '#5ce1e6', '#ff9ad5', '#0b0c17'] },
  nord: { nome: 'Nord', escuro: true, cores: ['#242933', '#2a2f3a', '#2e3440', '#88c0d0', '#b48ead', '#a3be8c', '#222730'] },
  dracula: { nome: 'Dracula', escuro: true, cores: ['#191a21', '#21222c', '#282a36', '#ff79c6', '#8be9fd', '#f1fa8c', '#1b1c24'] },
  gruvbox: { nome: 'Gruvbox', escuro: true, cores: ['#1d2021', '#232323', '#282828', '#fb4934', '#fabd2f', '#8ec07c', '#1b1b1b'] },
  catppuccin: { nome: 'Catppuccin', escuro: true, cores: ['#11111b', '#181825', '#1e1e2e', '#cba6f7', '#fab387', '#94e2d5', '#13131d'] },
  tokyo: { nome: 'Tokyo Night', escuro: true, cores: ['#111118', '#16161e', '#1a1b26', '#7dcfff', '#9ece6a', '#bb9af7', '#13131b'] },
  solarized: { nome: 'Solarized', escuro: true, cores: ['#001f27', '#00252f', '#002b36', '#859900', '#268bd2', '#b58900', '#001d25'] },
  'rose-pine': { nome: 'Rosé Pine', escuro: true, cores: ['#12101a', '#16141f', '#191724', '#ebbcba', '#9ccfd8', '#c4a7e7', '#110f19'] },
  claro: { nome: 'Claro', escuro: false, cores: ['#eceef2', '#f6f7f9', '#ffffff', '#0550ae', '#953800', '#116329', '#e4e7ec'] },
  papel: { nome: 'Papel', escuro: false, cores: ['#ebe4d4', '#f3eee2', '#fbf8f1', '#8b2f2f', '#1f5f8b', '#2e6b3a', '#e3dccb'] },
  'catppuccin-latte': { nome: 'Catppuccin Latte', escuro: false, cores: ['#dce0e8', '#e6e9ef', '#eff1f5', '#8839ef', '#fe640b', '#179299', '#d5d9e2'] },
  'gruvbox-claro': { nome: 'Gruvbox Claro', escuro: false, cores: ['#ebdbb2', '#f2e5bc', '#fbf1c7', '#9d0006', '#b57614', '#427b58', '#e0d0a6'] },
  'solarized-claro': { nome: 'Solarized Claro', escuro: false, cores: ['#eee8d5', '#f5efdc', '#fdf6e3', '#268bd2', '#6c71c4', '#cb4b16', '#e4ddc8'] },
};

export const DESTAQUES = [
  ['Tema', ''], ['Azul', '#4c8dff'], ['Ciano', '#22b8cf'], ['Verde', '#3fb950'], ['Amarelo', '#e3b341'],
  ['Laranja', '#f0883e'], ['Vermelho', '#f85149'], ['Rosa', '#db61a2'], ['Roxo', '#a371f7'], ['Giz', '#c9d1d9'],
];

export const ATALHOS = [
  ['Salvar e compilar', 'Ctrl+S'], ['Compilar sem salvar', 'Ctrl+Enter'], ['Abrir arquivo do projeto', 'Ctrl+P'],
  ['Buscar no arquivo / substituir', 'Ctrl+F / Ctrl+H'], ['Buscar no projeto', 'Ctrl+Shift+F'], ['Mostrar/esconder os arquivos (barra lateral)', 'Ctrl+B'],
  ['Arquivos · Problemas · Projetos', 'Ctrl+Shift+E · M · O'], ['Código em tela cheia', 'Ctrl+1'], ['Lado a lado (liga/desliga)', 'Ctrl+2'],
  ['PDF em tela cheia (de novo: volta ao código)', 'Ctrl+3'], ['Barra de comandos', 'Ctrl+Alt+C'], ['Digitar a página do PDF', 'Ctrl+G'],
  ['Refazer o recuo (seleção ou arquivo)', 'Ctrl+Shift+I'],
  ['Ir do código para o PDF', 'Ctrl+Alt+J'], ['Ir do PDF para o código', 'clique no PDF'], ['Fechar aba', 'Ctrl+W'],
  ['Copiar texto do PDF', 'arrastar + Ctrl+C'], ['Voltar depois de seguir um link do PDF', 'Alt+← (ou Backspace)'],
  ['Sugestões para uma palavra sublinhada', 'botão direito nela'], ['Pedir ao agente de IA (abre o painel; de novo: volta ao campo)', 'Ctrl+K'],
  ['Buscar comandos, símbolos e ações', 'Ctrl+Shift+P'], ['Próxima / anterior aba', 'Ctrl+Tab / Ctrl+Shift+Tab'], ['Aceitar sugestão', 'Tab'], ['Pedir sugestões', 'Ctrl+Espaço'],
  ['Tela inicial', 'Ctrl+Shift+H'], ['Rolar o PDF (clique nele antes)', '↑ ↓ PageUp PageDown'], ['Página anterior / próxima do PDF', '← →'],
  ['Tamanho dos arquivos (barra lateral em foco)', 'Ctrl+= / Ctrl+-'], ['Comentar linhas', 'Ctrl+/'], ['Próxima ocorrência (vários cursores)', 'Ctrl+D'], ['Ir para a linha', 'Ctrl+Alt+G'],
  ['Zoom do PDF', 'Ctrl+roda do mouse'], ['Tamanho da letra do editor', 'Ctrl+= / Ctrl+-'], ['Configurações', 'Ctrl+,'], ['Tela cheia', 'F11'],
];

function previaPersonalizado(pers) {
  const c = pers.cores || {}, t = TEMAS[pers.base].cores;
  return `<div class="previa" style="background:${c['--fundo'] || t[2]}">
    <div class="t-trilho" style="background:${t[0]}"></div><div class="t-painel" style="background:${t[1]}"></div>
    <div class="t-cod"><i style="width:70%;background:${c['--sx-comando']}"></i><i style="width:45%;background:${c['--sx-ambiente']}"></i><i style="width:80%;background:${c['--sx-matematica']};opacity:.8"></i><i style="width:55%;background:${c['--sx-comando']};opacity:.7"></i><i style="width:35%;background:${c['--sx-comentario']};opacity:.8"></i></div>
    </div>`;
}

function previaTema(id) {
  const t = TEMAS[id];
  const [trilho, painel, fundo, a, b, c] = t.cores;
  return `<div class="previa" style="background:${fundo}">
    <div class="t-trilho" style="background:${trilho}"></div><div class="t-painel" style="background:${painel}"></div>
    <div class="t-cod"><i style="width:70%;background:${a}"></i><i style="width:45%;background:${b}"></i><i style="width:80%;background:${c};opacity:.8"></i><i style="width:55%;background:${a};opacity:.7"></i><i style="width:35%;background:${b};opacity:.6"></i></div>
    </div>`;
}

// ---------------------------------------------------------------- Agentes de IA (Claude, Antigravity, Codex)
const TEXTO_MODELO = {
  claude: 'Qual modelo responde. "Padrão" usa o mesmo do seu Claude Code no terminal. O Haiku é o mais rápido e o que menos gasta do seu limite.',
  agy: 'Qual modelo responde. "Padrão" usa o mesmo do seu agy no terminal. Os Flash são os mais rápidos e os que menos gastam da sua cota.',
  codex: 'Qual modelo responde. "Padrão" usa o mesmo do seu Codex no terminal (o do config.toml).',
};
function secaoAgentes(app, corpo, { h, p, chave, escolha, salvar }) {
  h('Agentes de IA');
  p('O botão ✦ no canto das abas mostra os três agentes: escolha um e peça mudanças nos arquivos do projeto (<b>Ctrl+K</b> abre direto). Cada um usa o próprio programa, instalado neste computador e com a sua conta: o PhysicsTEX não guarda senha nem chave.');
  const padrao = escolha('agente_padrao', 'Agente padrão', 'O que o painel usa ao abrir o PhysicsTEX. Para trocar só por um momento, use o menu do ✦.',
    ORDEM.map((id) => [id, AGENTES[id].nome]));
  $$('button', padrao).forEach((b) => b.addEventListener('click', () => app.assistente.trocar(b.dataset.v)));
  corpo.append(padrao);
  const contas = {};
  for (const id of ORDEM) {
    const a = AGENTES[id];
    h(`${a.nome} · ${a.empresa.split(' · ')[0]}`);
    const conta = el(`<div class="opcao"><div class="txt"><b>Conta</b><span>Verificando…</span></div><div class="as-botoes"></div></div>`);
    corpo.append(conta);
    contas[id] = conta;
    // modelo: o do Claude é fixo; os do Antigravity e do Codex vêm do próprio programa
    const k = id === 'claude' ? 'assistente_modelo' : 'assistente_modelo_' + id;
    const atual = app.cfg[k] || '';
    const m = el(`<div class="opcao"><div class="txt"><b>Modelo</b><span>${TEXTO_MODELO[id]}</span></div><select><option value="">Padrão</option>${atual ? `<option value="${esc(atual)}" selected>${esc(atual)}</option>` : ''}</select></div>`);
    const sel = $('select', m);
    sel.onchange = () => salvar({ [k]: sel.value });
    corpo.append(m);
    rpc('assistente_modelos', { agente: id }).then((lista) => {
      if (!lista?.length) return;
      sel.innerHTML = `<option value="">Padrão</option>` + lista.map(([v, n]) => `<option value="${esc(v)}"${v === atual ? ' selected' : ''}>${esc(n)}</option>`).join('')
        + (atual && !lista.some(([v]) => v === atual) ? `<option value="${esc(atual)}" selected>${esc(atual)}</option>` : '');
    }).catch(() => {});
  }
  app.assistente.atualizarAgentes(false).then((estados) => {
    for (const id of ORDEM) {
      const e = estados?.[id], conta = contas[id];
      if (!e || !conta.isConnected) continue;
      const a = AGENTES[id], txt = $('.txt span', conta), bts = $('.as-botoes', conta);
      const bt = (rotulo, ic) => { const b = el(`<button class="botao">${icone(ic)}${rotulo}</button>`); b.onclick = () => app.assistente.entrar(id); bts.append(b); };
      if (!e.instalado) {
        txt.textContent = `O ${a.programa} não está instalado. O botão abre um terminal que instala com o instalador oficial (${a.instalar}) e depois pede para entrar na conta.`;
        bt('Instalar e entrar', 'baixar');
      } else if (!e.logado) {
        txt.textContent = { claude: 'Instalado, mas sem conta conectada. O botão abre um terminal com "claude auth login", que abre a autorização da Anthropic no navegador.',
          agy: 'Instalado, mas sem conta conectada. O botão abre um terminal com o agy, que pede para entrar com a conta do Google no navegador.',
          codex: 'Instalado, mas sem conta conectada. O botão abre um terminal com "codex login", que abre a autorização da OpenAI no navegador.' }[id];
        bt('Entrar', 'externo');
      } else {
        txt.textContent = `Conectado${e.email ? ' como ' + e.email : ''}${e.conta ? ` (${e.conta})` : ''}. Os pedidos gastam do mesmo limite que você usa no terminal.`;
        bt('Trocar de conta', 'externo');
      }
    }
  });
  h('Para os três');
  corpo.append(chave('assistente_compilar', 'Compilar depois que o agente editar', 'Quando ele termina e mudou algum arquivo, o PDF é gerado de novo, como num Ctrl+S.'));
  corpo.append(chave('assistente_internet', 'Deixar o agente pesquisar na internet', 'Para pedidos como "ache a referência do artigo X e ponha no .bib". Desligado, ele só lê e edita os arquivos do projeto.'));
  h('Diretrizes fixas ao editar .tex');
  p('Regras permanentes enviadas automaticamente a <b>Claude, Antigravity e Codex</b> sempre que editarem um arquivo <code>.tex</code> em qualquer projeto (notação preferida, pacotes, estilo de equações, convenções de <code>\\label</code>, idioma…).');
  const dirAtual = app.cfg.assistente_diretrizes || '';
  const dirBox = el(`<div class="as-dir-box">
    <textarea class="entrada as-dir-campo" rows="5" maxlength="6000" spellcheck="false" placeholder="Exemplos:&#10;- Use \\mathrm{d} para diferenciais e \\vec{} para vetores.&#10;- Prefira align em vez de eqnarray.&#10;- Não altere o preâmbulo sem pedir.&#10;- Mantenha rótulos no padrão eq:, fig:, sec:."></textarea>
    <div class="as-dir-pe">
      <span class="as-dir-cont">${dirAtual.length} / 6000</span>
      <span class="esp"></span>
      <button type="button" class="botao as-dir-limpar"${dirAtual ? '' : ' disabled'}>Limpar</button>
      <button type="button" class="botao primario as-dir-salvar" disabled>Salvar diretrizes</button>
    </div>
  </div>`);
  const dirCampo = $('.as-dir-campo', dirBox);
  const dirCont = $('.as-dir-cont', dirBox);
  const dirLimpar = $('.as-dir-limpar', dirBox);
  const dirSalvar = $('.as-dir-salvar', dirBox);
  dirCampo.value = dirAtual;
  let salvoDir = dirAtual;
  const atualizarBtsDir = () => {
    const val = dirCampo.value.trim();
    dirCont.textContent = `${dirCampo.value.length} / 6000`;
    dirLimpar.disabled = !dirCampo.value.length && !salvoDir;
    dirSalvar.disabled = val === salvoDir;
  };
  const gravarDir = async (silencioso = false) => {
    const val = dirCampo.value.trim();
    if (val === salvoDir) return;
    await app.mudarConfig({ assistente_diretrizes: val });
    salvoDir = val;
    dirCampo.value = val;
    atualizarBtsDir();
    if (!silencioso) avisar(val ? 'Diretrizes fixas salvas para os três agentes.' : 'Diretrizes fixas removidas.', 'ok', { tempo: 3200 });
  };
  dirCampo.addEventListener('input', atualizarBtsDir);
  dirCampo.addEventListener('blur', () => gravarDir(true));
  dirSalvar.onclick = () => gravarDir(false);
  dirLimpar.onclick = async () => { dirCampo.value = ''; await gravarDir(false); dirCampo.focus(); };
  corpo.append(dirBox);
  h('Segurança e privacidade');
  p('Os agentes só leem e editam arquivos <b>dentro da pasta do projeto</b>, cada um com as travas do próprio programa: o <b>Claude</b> recebe só as ferramentas de arquivo (nada de terminal nem conectores); o <b>Antigravity</b> roda com o terminal, os conectores e as páginas da internet bloqueados, sem acesso fora da pasta; o <b>Codex</b> lê e edita por comandos, mas dentro do sandbox dele, que só deixa escrever na pasta do projeto e sem internet (plugins, apps e navegador desligados). Enquanto um agente trabalha, o editor fica só para leitura; o que ele muda fica em destaque, com Aceitar e Recusar.');
  p('O pedido, o trecho selecionado e os arquivos que o agente abrir vão para a empresa dele (Anthropic, Google ou OpenAI), como quando você o usa no terminal. Cada agente continua a própria conversa de um pedido para o outro; ao trocar de agente no meio, o novo recebe um resumo das últimas mensagens. "Nova conversa", no painel, começa do zero.');
}

export async function abrirConfiguracoes(app, secao = 'aparencia', rolagem = 0) {
  const cfg = app.cfg;
  const secoes = [
    ['aparencia', 'Aparência', 'lua'], ['editor', 'Editor', 'soCodigo'], ['compilacao', 'Compilação', 'compilar'],
    ['pdf', 'PDF', 'soPdf'], ['interface', 'Interface', 'lado'], ['comandos', 'Comandos', 'sigma'], ['assistente', 'Agentes de IA', 'assistente'], ['nuvem', 'Nuvem', 'nuvem'], ['dependencias', 'Dependências', 'baixar'],
    ['atalhos', 'Atalhos', 'teclado'], ['sobre', 'Sobre', 'info'],
  ];
  const raiz = el(`<div class="config">
    <nav class="config-nav"><h2>Configurações</h2>${secoes.map(([id, nome, ic]) => `<button data-s="${id}">${icone(ic)}${nome}</button>`).join('')}
    <div class="versao">PhysicsTEX ${esc(app.versao)}</div></nav>
    <div class="config-corpo"></div></div>`);
  const corpo = $('.config-corpo', raiz);

  // Mudar uma opção muda só o próprio botão: a seção não é redesenhada e a tela fica parada onde está (redesenhar
  // fazia a tela andar sozinha, porque as partes que carregam depois, como as contas e o dicionário, mudam de altura).
  // Só as opções que mostram ou escondem outras (REDESENHAM) redesenham, guardando a rolagem.
  const REDESENHAM = new Set(['revisao_ativa', 'tema_modo']);
  const salvar = async (mud) => { const y = corpo.scrollTop; await app.mudarConfig(mud); desenhar(atual, y); };
  const mudar = async (mud) => {
    await app.mudarConfig(mud);
    if (Object.keys(mud).some((k) => REDESENHAM.has(k))) desenhar(atual, corpo.scrollTop);
  };
  const chave = (k, titulo, desc) => {
    const o = el(`<div class="opcao"><div class="txt"><b>${titulo}</b>${desc ? `<span>${desc}</span>` : ''}</div><button class="chave${app.cfg[k] ? ' ligada' : ''}" role="switch"></button></div>`);
    const bt = $('.chave', o);
    bt.onclick = () => { const v = !app.cfg[k]; bt.classList.toggle('ligada', v); mudar({ [k]: v }); };
    return o;
  };
  const escolha = (k, titulo, desc, opcoes) => {
    const o = el(`<div class="opcao"><div class="txt"><b>${titulo}</b>${desc ? `<span>${desc}</span>` : ''}</div><div class="segmentos">${opcoes.map(([v, n]) => `<button data-v="${esc(v)}" class="${String(app.cfg[k]) === String(v) ? 'ativo' : ''}">${n}</button>`).join('')}</div></div>`);
    $$('button', o).forEach((b) => {
      b.onclick = () => {
        $$('button', o).forEach((x) => x.classList.toggle('ativo', x === b));
        mudar({ [k]: opcoes.find(([v]) => String(v) === b.dataset.v)[0] });
      };
    });
    return o;
  };
  const lista = (k, titulo, desc, opcoes) => {
    const o = el(`<div class="opcao"><div class="txt"><b>${titulo}</b>${desc ? `<span>${desc}</span>` : ''}</div><select>${opcoes.map(([v, n]) => `<option value="${esc(v)}"${String(app.cfg[k]) === String(v) ? ' selected' : ''}>${n}</option>`).join('')}</select></div>`);
    $('select', o).onchange = (e) => { const v = opcoes.find(([x]) => String(x) === e.target.value)[0]; mudar({ [k]: v }); };
    return o;
  };
  const deslizante = (k, titulo, desc, { passo = 1, formato = (v) => v, auto = null, zero = null } = {}) => {
    const [min, max] = (app.limites || {})[k] || [0, 100];
    const atual = app.cfg[k];
    const ehAuto = auto && atual === 'auto';
    const ehZero = zero && !atual;
    const v = ehAuto || ehZero ? (zero ? min : (auto?.padrao ?? min)) : +atual;
    const o = el(`<div class="opcao"><div class="txt"><b>${titulo}</b>${desc ? `<span>${desc}</span>` : ''}</div>
      <div class="deslizante"><div class="deslizante-linha"><span class="limite">${formato(min)}</span><input type="range" min="${min}" max="${max}" step="${passo}" value="${v}"${ehAuto || ehZero ? ' disabled' : ''}>
      <span class="limite">${formato(max)}</span><span class="valor-atual">${ehAuto ? 'auto' : ehZero ? '—' : formato(v)}</span></div>
      ${auto || zero ? `<label class="auto"><input type="checkbox"${ehAuto || ehZero ? ' checked' : ''}>${auto ? 'Automático' : zero}</label>` : ''}</div></div>`);
    const faixa = $('input[type=range]', o), mostra = $('.valor-atual', o), caixa = $('input[type=checkbox]', o);
    let tempo;
    faixa.addEventListener('input', () => {
      mostra.textContent = formato(+faixa.value);
      clearTimeout(tempo);
      tempo = setTimeout(() => app.mudarConfig({ [k]: +faixa.value }), 120);
    });
    if (caixa) caixa.addEventListener('change', () => {
      faixa.disabled = caixa.checked;
      mostra.textContent = caixa.checked ? (auto ? 'auto' : '—') : formato(+faixa.value);
      app.mudarConfig({ [k]: caixa.checked ? (auto ? 'auto' : 0) : +faixa.value });
    });
    return o;
  };
  const numero = (k, titulo, desc, min, max, passo = 1) => {
    const o = el(`<div class="opcao"><div class="txt"><b>${titulo}</b>${desc ? `<span>${desc}</span>` : ''}</div><input type="number" min="${min}" max="${max}" step="${passo}" value="${app.cfg[k]}"></div>`);
    $('input', o).onchange = (e) => { const v = Math.max(min, Math.min(max, +e.target.value)); e.target.value = v; mudar({ [k]: v }); };
    return o;
  };
  const temas = (escuros, k) => {
    const g = el('<div class="temas"></div>');
    const modo = app.cfg.tema_modo === 'sistema' ? 'sistema' : (escuros ? 'escuro' : 'claro');
    for (const [id, t] of Object.entries(TEMAS)) {
      if (t.escuro !== escuros) continue;
      const b = el(`<button class="tema-cartao${app.cfg[k] === id ? ' escolhido' : ''}">${previaTema(id)}<div class="nome-tema">${t.nome}</div></button>`);
      b.onclick = () => salvar({ [k]: id, tema_modo: modo });
      g.append(b);
    }
    // os visuais personalizados aparecem na lista do modo (escuro/claro) escolhido ao salvar, com lápis e lixeira
    for (const pers of app.cfg.temas_personalizados || []) {
      if (!TEMAS[pers.base] || !!pers.escuro !== escuros) continue;
      const valor = 'p:' + pers.id;
      const b = el(`<div class="tema-cartao pessoal${app.cfg[k] === valor ? ' escolhido' : ''}" role="button" tabindex="0">${previaPersonalizado(pers)}
        <div class="nome-tema"><span title="${esc(pers.nome)}">${esc(pers.nome)}</span><button class="bt-mini" data-a="editar" title="Editar as cores e o nome">${icone('lapis')}</button><button class="bt-mini" data-a="apagar" title="Apagar este visual">${icone('lixeira')}</button></div></div>`);
      b.onclick = async (e) => {
        const a = e.target.closest('[data-a]')?.dataset.a;
        const y = corpo.scrollTop;
        if (a === 'editar') { await editarTemaPersonalizado(app, TEMAS, pers.id); abrirConfiguracoes(app, 'aparencia', y); return; }
        if (a === 'apagar') {
          if (!(await confirmar('Apagar visual', `Apagar o visual <b>${esc(pers.nome)}</b>? Não dá para desfazer.`, { sim: 'Apagar', perigo: true }))) { abrirConfiguracoes(app, 'aparencia', y); return; }
          const mud = { temas_personalizados: (app.cfg.temas_personalizados || []).filter((t) => t.id !== pers.id) };
          for (const slot of ['tema_escuro', 'tema_claro']) if (app.cfg[slot] === valor) mud[slot] = slot === 'tema_escuro' ? 'grafite' : 'papel';
          await app.mudarConfig(mud);
          abrirConfiguracoes(app, 'aparencia', y);
          return;
        }
        salvar({ [k]: valor, tema_modo: modo });
      };
      g.append(b);
    }
    return g;
  };

  let atual = secao;
  let tipoEd = app._tipoAtual?.()?.id || null;
  let abaCmd = app.projeto && !app.projeto.somenteLeitura ? 'projeto' : 'universais';
  const desenhar = (s, rolagem = 0) => {
    atual = s;
    $$('.config-nav button', raiz).forEach((b) => b.classList.toggle('ativo', b.dataset.s === s));
    corpo.innerHTML = '';
    corpo.scrollTop = 0;
    requestAnimationFrame(() => { corpo.scrollTop = rolagem; });
    const p = (t) => corpo.append(el(`<p class="config-nota">${t}</p>`));
    const h = (t) => corpo.append(el(`<h3>${t}</h3>`));
    if (s === 'aparencia') {
      h('Modo');
      corpo.append(escolha('tema_modo', 'Claro ou escuro', 'Qual dos dois temas abaixo fica em uso. Em "Sistema", o PhysicsTEX troca sozinho junto com o tema do computador.', [['escuro', 'Escuro'], ['claro', 'Claro'], ['sistema', 'Sistema']]));
      h('Tema escuro');
      p('Cada tema muda as cores da janela e tem a sua própria paleta para o código.');
      corpo.append(temas(true, 'tema_escuro'));
      h('Tema claro');
      corpo.append(temas(false, 'tema_claro'));
      const pers = el(`<div class="opcao"><div class="txt"><b>Visual personalizado</b><span>Escolha você a cor de cada tipo de código (comandos, ambientes, matemática, comentários…).</span></div><button class="botao">${icone('mais')}Criar visual personalizado</button></div>`);
      $('button', pers).onclick = async () => { const y = corpo.scrollTop; await editarTemaPersonalizado(app, TEMAS); abrirConfiguracoes(app, 'aparencia', y); };
      corpo.append(pers);
      h('Cor de destaque');
      const cores = el(`<div class="opcao"><div class="txt"><b>Destaque</b><span>A cor dos detalhes que mostram onde você está: o cursor, o traço em cima da aba aberta, o texto selecionado, os botões ligados e o botão principal de cada janela. O primeiro círculo ("Tema") usa a cor que vem com o tema.</span></div><div class="cores-destaque"></div></div>`);
      for (const [nome, cor] of DESTAQUES) {
        const b = el(`<button class="cor-destaque${cor ? '' : ' tema'}${(app.cfg.cor_destaque || '') === cor ? ' escolhida' : ''}" title="${nome}" style="${cor ? 'background:' + cor : ''}"></button>`);
        b.onclick = () => salvar({ cor_destaque: cor });
        $('.cores-destaque', cores).append(b);
      }
      corpo.append(cores);
      h('Tamanhos');
      corpo.append(deslizante('escala_interface', 'Tamanho da interface', 'Aumenta ou diminui tudo de uma vez: barras, painéis, editor e PDF (como o zoom de um navegador).', { passo: 0.05, formato: (v) => Math.round(v * 100) + '%' }));
      corpo.append(deslizante('tamanho_botoes_janela', 'Botões da janela', 'Os botões redondos do canto de cima: mostrar a barra de ícones, minimizar, maximizar e fechar.', { formato: (v) => v + ' px' }));
      corpo.append(deslizante('tamanho_icones', 'Ícones das barras', 'Ícones e botões da barra de ícones, das abas, da barra do PDF e da barra de comandos.', { formato: (v) => v + ' px' }));
      corpo.append(deslizante('tamanho_arvore', 'Arquivos na barra lateral', 'Tamanho do texto da árvore de arquivos. Em "Automático", ele cresce junto com a largura da barra. Com a barra em foco, Ctrl+= e Ctrl+- também mudam.', { auto: { padrao: 13 }, formato: (v) => v + ' px' }));
      h('Movimento');
      corpo.append(chave('animacoes', 'Animações', 'Transições suaves ao abrir painéis, menus e janelas. Desligado, tudo aparece na hora.'));
    } else if (s === 'editor') {
      h('Texto');
      corpo.append(deslizante('tamanho_fonte', 'Tamanho da letra', 'O tamanho do código. Também muda com Ctrl+= e Ctrl+- (com o editor em foco).', { formato: (v) => v + ' px' }));
      corpo.append(deslizante('altura_linha', 'Altura da linha', 'O espaço entre uma linha e outra do código. Valores maiores deixam o texto mais arejado.', { passo: 0.1, formato: (v) => (+v).toFixed(1).replace('.', ',') }));
      corpo.append(chave('quebra_linha', 'Quebrar linhas longas', 'Uma linha maior que a tela continua embaixo, sem precisar rolar para o lado. Só muda a tela, não o arquivo.'));
      corpo.append(deslizante('largura_texto', 'Largura máxima do texto', 'Deixa o código numa coluna mais estreita, com no máximo este número de letras por linha: ao chegar no limite, a linha continua embaixo, em vez de esticar até a borda da janela. Linhas curtas cansam menos a vista em telas largas. Só muda a tela, o arquivo não. Em "Sem limite", o código usa a largura toda.', { passo: 5, zero: 'Sem limite', formato: (v) => v + ' letras' }));
      corpo.append(chave('numeros_linha', 'Números de linha', 'Mostra o número de cada linha à esquerda do código.'));
      corpo.append(chave('linha_atual', 'Realçar a linha do cursor', 'Pinta de leve o fundo da linha onde está o cursor, para achá-lo rápido.'));
      corpo.append(chave('previa_formulas', 'Prévia das fórmulas', 'Com o cursor dentro de uma fórmula ($…$, \\[ … \\], equation, align…), um balão mostra ela desenhada, com os seus \\newcommand. Um erro de chave ou de comando aparece na hora.'));
      corpo.append(chave('chaves_coloridas', 'Chaves coloridas', 'Cada nível de { } e [ ] ganha uma cor: fica fácil achar a chave que falta.'));
      h('Recuo');
      corpo.append(chave('recuar_ao_salvar', 'Arrumar o recuo ao salvar', 'A cada Ctrl+S, o .tex alterado é recuado: o conteúdo de equações, \\[ … \\], listas e outros ambientes entra um nível, e o \\end{…} volta. Só mudam os espaços do começo das linhas, então o PDF fica igual. Ctrl+Z desfaz; Ctrl+Shift+I arruma na hora.'));
      corpo.append(escolha('recuo', 'Tamanho do recuo', 'Quantos espaços cada nível tem. Ao digitar, a linha nova depois de \\begin{…} ou { já entra recuada.', [[2, '2'], [4, '4'], [8, '8']]));
      h('Cursor');
      corpo.append(escolha('cursor', 'Formato', 'O desenho do cursor de texto.', [['linha', 'Linha'], ['bloco', 'Bloco'], ['sublinhado', 'Sublinhado']]));
      corpo.append(chave('cursor_pisca', 'Cursor piscando', 'Desligado, o cursor fica parado.'));
      h('Corretor ortográfico');
      corpo.append(escolha('ortografia', 'Idioma do corretor', 'Sublinha em vermelho as palavras escritas errado no texto (comandos e fórmulas ficam de fora). Botão direito na palavra mostra as sugestões. Em "Automático", vale o idioma do documento.', [['auto', 'Automático'], ['pt_BR', 'Português'], ['en_US', 'Inglês'], ['desligado', 'Desligado']]));
      corpo.append(chave('ortografia_ingles', 'Aceitar palavras em inglês no texto em português', 'Termos como spin, loop e bulk, comuns em física, não ficam sublinhados. Desligado, só o dicionário de português vale. Termos de física (hamiltoniana, autoestado, Schrödinger…) já são aceitos de qualquer jeito.'));
      const dic = el(`<div class="opcao opcao-dicionario"><div class="txt"><b>Seu dicionário</b><span>As palavras que você adicionou pelo botão direito. Clique no × para tirar uma delas (ela volta a ser sublinhada se estiver errada).</span><div class="palavras-dic"><i>Carregando…</i></div></div></div>`);
      corpo.append(dic);
      const desenharDic = (lista) => {
        const caixa = $('.palavras-dic', dic);
        caixa.innerHTML = lista.length ? '' : '<i>Nenhuma palavra ainda.</i>';
        for (const w of lista) {
          const b = el(`<span class="palavra-dic">${esc(w)}<button class="bt-mini" title="Tirar do dicionário">×</button></span>`);
          $('button', b).onclick = async () => {
            desenharDic(await rpc('dicionario_remover', { palavra: w }));
            app.corretor.limpar();
            app.editor.reverificarOrtografia();
          };
          caixa.append(b);
        }
      };
      rpc('dicionario').then(desenharDic).catch(() => {});
    } else if (s === 'compilacao') {
      h('Quando compilar');
      corpo.append(chave('compilar_ao_salvar', 'Compilar ao salvar', 'Ctrl+S salva todos os arquivos alterados e já gera o PDF. Desligado, só salva (compile com Ctrl+Enter).'));
      corpo.append(chave('compilar_ao_abrir', 'Compilar ao abrir um projeto', 'Compila logo ao abrir um projeto que o PhysicsTEX ainda não compilou. Isso deixa pronto o clique no PDF que leva ao código.'));
      corpo.append(chave('historico', 'Histórico automático', 'A cada compilação que dá certo, o PhysicsTEX guarda uma cópia leve dos arquivos de texto do projeto (fora da pasta dele: não vai para a nuvem nem para o git). Lupa → Histórico do projeto, ou botão direito no código → Histórico deste arquivo, para ver, comparar e restaurar.'));
      h('Como compilar');
      corpo.append(lista('motor', 'Motor padrão', 'O programa que transforma o .tex em PDF. Em "Automático", um comentário % !TEX program = xelatex no arquivo principal decide, e os pacotes fontspec/unicode-math escolhem XeLaTeX; senão, pdfLaTeX.', [['auto', 'Automático'], ['pdflatex', 'pdfLaTeX'], ['xelatex', 'XeLaTeX'], ['lualatex', 'LuaLaTeX']]));
      corpo.append(chave('pdf_na_pasta', 'Guardar o PDF na pasta do projeto', 'O PDF pronto é copiado para junto do .tex. Os temporários (.aux, .log…) nunca vão para o projeto: ficam na pasta de cache do PhysicsTEX.'));
      corpo.append(chave('pdf_com_erros', 'Mostrar o PDF mesmo com erros', 'Quando a compilação tem erro, o LaTeX às vezes gera um PDF incompleto. Desligado, continua aparecendo o último PDF bom.'));
      if (app.projeto && !app.projeto.somenteLeitura) {
        const se = el(`<div class="opcao"><div class="txt"><b>Permitir -shell-escape neste projeto</b><span>Necessário para minted, svg e tikz com externalize. Só ligue em projetos em que você confia, pois permite ao LaTeX executar programas externos ao compilar.</span></div><button class="chave${app.projeto.shellEscape ? ' ligada' : ''}" role="switch" aria-checked="${!!app.projeto.shellEscape}"></button></div>`);
        const bt = $('button', se);
        bt.onclick = async () => {
          const prox = !app.projeto.shellEscape;
          try {
            app.projeto.shellEscape = await rpc('shell_escape', { ativo: prox });
            bt.classList.toggle('ligada', app.projeto.shellEscape);
            bt.setAttribute('aria-checked', String(app.projeto.shellEscape));
          } catch (e) { avisar(e.message, 'erro'); }
        };
        corpo.append(se);
      }
      h('Problemas');
      corpo.append(chave('mostrar_avisos', 'Mostrar avisos', 'Lista também os avisos (referência indefinida, citação faltando, pacote desatualizado…), não só os erros.'));
      corpo.append(chave('mostrar_caixas', 'Mostrar caixas cheias/vazias', 'Avisos de linha que passou da margem (Overfull \\hbox) ou ficou espaçada demais (Underfull). São muitos e quase sempre inofensivos.'));
      const limpar = el(`<div class="opcao"><div class="txt"><b>Limpar a compilação guardada</b><span>Apaga os temporários deste projeto e compila do zero.</span></div><button class="botao">${icone('lixeira')}Limpar</button></div>`);
      $('button', limpar).onclick = async () => { if (!app.projeto) return; await rpc('limpar', {}); avisar('Temporários apagados. Compilando do zero…', 'ok'); app.compilar(); };
      corpo.append(limpar);
    } else if (s === 'pdf') {
      h('Ir do PDF para o código');
      corpo.append(escolha('clique_pdf', 'Como ir', 'Ao clicar num trecho do PDF, o cursor vai para a linha correspondente no .tex.', [['simples', 'Um clique'], ['duplo', 'Duplo clique'], ['ctrl', 'Ctrl+clique']]));
      h('Leitura');
      corpo.append(escolha('pdf_cor', 'Cores das páginas', 'Escuro inverte as cores para ler à noite; sépia deixa o papel amarelado. Só muda a tela, nunca o arquivo. O botão da lua, na barra do PDF, alterna normal e escuro.', [['normal', 'Normal'], ['escuro', 'Escuro'], ['sepia', 'Sépia']]));
      corpo.append(escolha('pdf_zoom', 'Zoom ao abrir', 'Como o PDF aparece ao ser aberto: ocupando a largura toda ou mostrando a página inteira de uma vez.', [['largura', 'Largura da página'], ['pagina', 'Página inteira']]));
      corpo.append(escolha('pdf_barra', 'Barra do PDF (zoom, página, cores)', 'Fica no topo do PDF. Clique no PDF e use as setas, PageUp/PageDown, Home/End; as setas para os lados pulam de página; Ctrl+G digita a página.', [['sempre', 'Sempre visível'], ['mouse', 'Ao passar o mouse'], ['nunca', 'Escondida']]));
      h('Revisão');
      corpo.append(chave('revisao_ativa', 'Revisão do PDF', 'O botão Revisar, na barra do PDF, cria uma cópia fixa do PDF para ler o trabalho de uma vez marcando com caneta, marca-texto, texto e notas, e depois corrigir (sozinho ou com um agente de IA: Claude, Antigravity, Codex). Desligado, o botão, a aba da revisão e as ferramentas somem; as marcas já feitas ficam guardadas e voltam se você ligar de novo.'));
      if (app.cfg.revisao_ativa !== false) corpo.append(chave('revisao_resumo', 'Página de anotações ao salvar a revisão', 'O PDF de revisão salvo ganha no fim uma página que lista, página por página, todas as notas, textos escritos e trechos marcados. Nos leitores de PDF as notas são post-its que só mostram o comentário com um clique; modelos de IA (Claude, Codex…) e buscas de texto nem sempre leem esses post-its, mas sempre leem essa página.'));
      h('Lado a lado');
      corpo.append(escolha('pdf_lado', 'Lado do PDF', 'No modo lado a lado (Ctrl+2), de que lado da tela fica o PDF.', [['direita', 'Direita'], ['esquerda', 'Esquerda']]));
    } else if (s === 'interface') {
      if (!/Windows/i.test(navigator.userAgent)) {
        h('Barras');
        corpo.append(chave('barra_sistema', 'Usar a barra de título do sistema', 'Troca a barra fina na cor do tema (arraste para mover, duplo clique para maximizar) pela barra padrão do sistema. Nela não cabem os botões de tipo, de comandos e da barra de ícones: o tipo vai para a barra de comandos e a barra de ícones fica sempre à vista.'));
      } else {
        h('Arquivos');
      }
      corpo.append(chave('mostrar_ocultos', 'Mostrar arquivos ocultos e auxiliares', 'Mostra na árvore o que normalmente fica escondido: pastas como .git e .vscode e os temporários da compilação (.aux, .log…).'));
      h('Projetos');
      corpo.append(escolha('ao_abrir', 'Ao abrir o PhysicsTEX', 'Começar pela tela inicial (Home) ou abrir direto o último projeto em que você trabalhou.', [['inicio', 'Tela inicial'], ['ultimo', 'Último projeto']]));
      const autor = el(`<div class="opcao"><div class="txt"><b>Seu nome</b><span>Aparece na saudação da tela inicial e vai como autor nos projetos novos.</span></div><input class="entrada" style="width:240px" value="${esc(app.cfg.autor || '')}"></div>`);
      $('input', autor).onchange = (e) => mudar({ autor: e.target.value.trim(), nome_confirmado: true });
      corpo.append(autor);
    } else if (s === 'assistente') {
      secaoAgentes(app, corpo, { h, p, chave, escolha, salvar });
    } else if (s === 'nuvem') {
      secaoNuvem(app, corpo, h, p);
    } else if (s === 'dependencias') {
      corpo.append(el('<div style="color:var(--texto-3);font-size:12px;margin:2px 0 8px">Verificando…</div>'));
      rpc('dependencias', { novamente: true }).then((d) => { if (atual === 'dependencias') { corpo.innerHTML = ''; corpo.append(listaDependencias(app, d, true)); } });
    } else if (s === 'comandos') {
      // 3.8: os três grupos (universais, por assunto, deste projeto), cada um numa aba; em cima, o que aparece na barra
      const e = app.comandos;
      if (!e.tipos.some((t) => t.id === tipoEd)) tipoEd = app._tipoAtual()?.id || e.tipos[0]?.id || null;
      const temProjeto = app.projeto && !app.projeto.somenteLeitura;
      if (abaCmd === 'projeto' && !temProjeto) abaCmd = 'universais';
      const ver = app.cfg.comandos_grupos || ['comuns', 'tipo', 'projeto'];
      const det = app.comandosProjeto?.detectados || [], seus = app.comandosProjeto?.comandos || [];
      const de = (n) => `${n}`;
      h('O que aparece na barra');
      const grupos = el(`<div class="cmdc-grupos">${[['comuns', 'Universais', 'em todos os projetos'], ['tipo', 'Por assunto', `os assuntos marcados no projeto${app._tiposAtivos().length ? ` (${esc(app._tiposAtivos().map((t) => t.nome).join(', '))})` : ' (nenhum)'}`], ['projeto', 'Deste projeto', 'só no projeto aberto']]
        .map(([id, t, sub]) => `<div class="cmdp-grupo" data-g="${id}"><button class="chave${ver.includes(id) ? ' ligada' : ''}" role="switch"></button><div><b>${t}</b><span>${sub}</span></div></div>`).join('')}</div>`);
      $$('.cmdp-grupo', grupos).forEach((g) => {
        g.onclick = () => { const v = app.alternarGrupoComandos(g.dataset.g); $('.chave', g).classList.toggle('ligada', v.includes(g.dataset.g)); };
      });
      corpo.append(grupos);
      const abas = el(`<div class="segmentos cmdc-abas"><button data-a="universais">Universais <i>${de(e.comuns.length)}</i></button><button data-a="assunto">Por assunto <i>${de(e.tipos.length)}</i></button>${temProjeto ? `<button data-a="projeto">Deste projeto <i>${de(seus.length + det.length)}</i></button>` : ''}</div>`);
      $$('button', abas).forEach((b) => { b.classList.toggle('ativo', b.dataset.a === abaCmd); b.onclick = () => { abaCmd = b.dataset.a; desenhar('comandos', corpo.scrollTop); }; });
      corpo.append(abas);
      const linha = (c, gid) => {
        const it = el(`<div class="cmdc-linha${c.detectado ? ' det' : ''}"><span class="cmdc-rot">${esc(c.rotulo)}</span>
          <div class="cmdc-txt"><b>${esc(c.nome || (c.detectado ? '' : 'sem descrição'))}${c.id.startsWith('u:') || c.id.startsWith('j:') ? ' <i>seu</i>' : ''}</b><code>${esc(limparModelo(c.modelo).replace(/\n\s*/g, ' ⏎ '))}</code></div>
          <button class="cmdc-atalho${c.atalho ? ' tem' : ''}" title="${c.atalho ? 'Trocar ou tirar o atalho' : 'Definir um atalho de teclado'}">${c.atalho ? esc(mostrarAtalho(c.atalho)) : `${icone('teclado')}atalho`}</button>
          <div class="cmdc-acoes">${c.detectado ? `<button class="bt-mini" data-a="esconder" title="Esconder da barra (o \\newcommand continua no projeto)">${icone('x')}</button>`
            : `<button class="bt-mini" data-a="editar" title="Editar">${icone('lapis')}</button><button class="bt-mini" data-a="remover" title="Remover">${icone('lixeira')}</button>`}</div></div>`);
        $('.cmdc-atalho', it).onclick = async () => { await app.definirAtalho(c, gid); desenhar('comandos', corpo.scrollTop); };
        $$('.cmdc-acoes button', it).forEach((b) => {
          b.onclick = async () => {
            if (b.dataset.a === 'editar') await editarComando(app, c, gid);
            else if (b.dataset.a === 'remover') await app.removerComando(c, gid);
            else await app.esconderDetectado(c);
            desenhar('comandos', corpo.scrollTop);
          };
        });
        return it;
      };
      const lista = (cmds, gid, vazio) => {
        const l = el('<div class="cmdc-lista"></div>');
        cmds.forEach((c) => l.append(linha(c, gid)));
        if (!cmds.length) l.append(el(`<div class="cmdc-vazio">${vazio}</div>`));
        return l;
      };
      const botao = (texto, ic, fn, classe = '') => { const b = el(`<button class="botao ${classe}">${icone(ic)}${texto}</button>`); b.onclick = async () => { await fn(); desenhar('comandos', corpo.scrollTop); }; return b; };
      const barraAcoes = (...bts) => { const d = el('<div class="cmdc-acoes-topo"></div>'); d.append(...bts.filter(Boolean)); return d; };
      if (abaCmd === 'universais') {
        p('Aparecem em todos os projetos, com qualquer assunto: equações, figuras, tabelas, seções…');
        corpo.append(barraAcoes(botao('Novo comando universal', 'mais', () => editarComando(app, null, 'comuns'), 'primario')));
        corpo.append(lista(e.comuns, 'comuns', 'Nenhum comando universal.'));
      } else if (abaCmd === 'assunto') {
        p('Cada projeto marca os assuntos que quiser (ou nenhum) no botão <b>Assuntos</b>, à esquerda da barra de comandos. A barra mostra os comandos dos assuntos marcados; os atalhos de todos valem sempre.');
        const chips = el(`<div class="cmdp-tipos cmdc-tipos">${e.tipos.map((t) => `<button class="${t.id === tipoEd ? 'ativo' : ''}" data-t="${esc(t.id)}">${esc(t.nome)}<i>${t.comandos.length}</i></button>`).join('')}</div>`);
        $$('button', chips).forEach((b) => { b.onclick = () => { tipoEd = b.dataset.t; desenhar('comandos', corpo.scrollTop); }; });
        corpo.append(chips);
        const tipo = e.tipos.find((t) => t.id === tipoEd);
        if (tipo) {
          corpo.append(barraAcoes(
            botao(`Novo comando em ${tipo.nome}`, 'mais', () => editarComando(app, null, tipo.id), 'primario'),
            botao('Renomear', 'lapis', async () => {
              const nome = await perguntar('Renomear assunto', 'Nome do assunto', tipo.nome);
              if (nome && nome.trim()) { const c = app.copiaComandos(); c.tipos.find((t) => t.id === tipo.id).nome = nome.trim(); await app.salvarComandos(c); }
            }),
            botao('Remover', 'lixeira', async () => {
              const ok = await confirmar('Remover assunto?', `O assunto <b>${esc(tipo.nome)}</b> e os comandos dele saem da lista.${tipo.id.startsWith('t:') ? ' Ele volta com "Restaurar os padrões".' : ''}`, { sim: 'Remover', perigo: true });
              if (ok) { const c = app.copiaComandos(); c.tipos = c.tipos.filter((t) => t.id !== tipo.id); await app.salvarComandos(c); tipoEd = null; }
            }),
            botao('Novo assunto', 'mais', async () => { await app.novoTipo(); tipoEd = app.tipos[app.tipos.length - 1] || tipoEd; })));
          corpo.append(lista(tipo.comandos, tipo.id, 'Nenhum comando neste assunto ainda.'));
        }
      } else {
        p(`Só deste projeto (<b>${esc(app.projeto.nome)}</b>): ficam num arquivo dentro da pasta e vão junto para a nuvem e o git. Os <b>\\newcommand</b> do projeto aparecem sozinhos.`);
        corpo.append(barraAcoes(botao('Novo comando deste projeto', 'mais', () => app.novoComandoProjeto(), 'primario')));
        corpo.append(lista(seus, 'projeto', 'Nenhum comando criado neste projeto.'));
        h('Dos seus \\newcommand');
        corpo.append(lista(det, 'projeto', 'Nenhum \\newcommand encontrado nos .tex deste projeto.'));
        const escondidos = (app.comandosProjeto?.ignorados || []).filter((id) => id.startsWith('d:') && !seus.some((c) => c.id === 'j:' + id.slice(2)));
        if (escondidos.length) corpo.append(barraAcoes(botao(`Mostrar de novo os escondidos (${escondidos.length})`, 'atualizar',
          () => app.salvarComandosProjeto(seus, (app.comandosProjeto.ignorados || []).filter((id) => !escondidos.includes(id))))));
      }
      if (abaCmd !== 'projeto') {
        const bRest = el(`<button class="link cmdc-restaurar">${icone('atualizar')}Restaurar os comandos e assuntos padrão (os seus continuam)</button>`);
        bRest.onclick = async () => {
          if (!(await confirmar('Restaurar padrões?', 'Os assuntos e comandos padrão voltam ao original (inclusive os que você removeu). <b>Os que você criou continuam lá.</b>', { sim: 'Restaurar' }))) return;
          app.comandos = await rpc('comandos_restaurar');
          app.desenharComandos();
          avisar('Assuntos e comandos padrão restaurados.', 'ok');
          desenhar('comandos', corpo.scrollTop);
        };
        corpo.append(bRest);
      }
    } else if (s === 'atalhos') {
      const overrides = app.cfg.atalhos_app || {};
      const alterados = ATALHOS_PADRAO.filter((a) => atalhoDe(a.id, overrides) !== a.padrao).length;
      p('Clique em qualquer atalho do PhysicsTEX para alterar. Conflitos entre atalhos são bloqueados com opções para resolver na hora; atalhos do sistema operacional são reconhecidos e protegidos.');
      const topoAt = el(`<div class="at-topo">
        <input class="entrada at-filtro" placeholder="Filtrar atalhos…" spellcheck="false">
        <button type="button" class="botao at-restaurar-todos"${alterados ? '' : ' disabled'}>${icone('atualizar')}Restaurar padrões${alterados ? ` (${alterados})` : ''}</button>
      </div>`);
      const btRestTodos = $('.at-restaurar-todos', topoAt);
      btRestTodos.onclick = async () => {
        const y = corpo.scrollTop;
        await app.restaurarAtalhosApp();
        abrirConfiguracoes(app, 'atalhos', y);
      };
      corpo.append(topoAt);

      const wrapLista = el('<div class="at-grupos"></div>');
      corpo.append(wrapLista);

      const gruposOrdem = [...new Set(ATALHOS_PADRAO.map((a) => a.grupo))];
      const desenharListaAtalhos = (q = '') => {
        const termo = q.trim().toLowerCase();
        wrapLista.innerHTML = '';
        let achou = 0;
        for (const grupo of gruposOrdem) {
          const itens = ATALHOS_PADRAO.filter((a) => {
            if (a.grupo !== grupo) return false;
            if (!termo) return true;
            const at = atalhoDe(a.id, overrides);
            return a.nome.toLowerCase().includes(termo) || at.toLowerCase().includes(termo) || a.padrao.toLowerCase().includes(termo);
          });
          if (!itens.length) continue;
          achou += itens.length;
          wrapLista.append(el(`<h3>${esc(grupo)}</h3>`));
          const listaEl = el('<div class="lista-atalhos at-editavel"></div>');
          for (const a of itens) {
            const atualAt = atalhoDe(a.id, overrides);
            const modificado = atualAt !== a.padrao;
            const linha = el(`<div class="at-linha${modificado ? ' modificado' : ''}">
              <span class="at-nome">${esc(a.nome)}${modificado ? ` <i class="at-tag">padrão: ${esc(mostrarAtalho(a.padrao))}</i>` : ''}</span>
              <span class="at-controles">
                <button type="button" class="cmdc-atalho${atualAt ? ' tem' : ''}" title="${atualAt ? 'Clique para trocar ou tirar o atalho' : 'Clique para definir um atalho'}">${atualAt ? esc(mostrarAtalho(atualAt)) : `${icone('teclado')}sem atalho`}</button>
                ${modificado ? `<button type="button" class="bt-mini at-reset-um" title="Restaurar padrão (${esc(mostrarAtalho(a.padrao))})">${icone('atualizar')}</button>` : ''}
              </span>
            </div>`);
            $('.cmdc-atalho', linha).onclick = async () => {
              const y = corpo.scrollTop;
              await app.definirAtalhoApp(a.id);
              abrirConfiguracoes(app, 'atalhos', y);
            };
            const btUm = $('.at-reset-um', linha);
            if (btUm) {
              btUm.onclick = async () => {
                const conf = analisarConflito(a.padrao, {
                  comandos: app._todosComandos(), atalhosApp: overrides, ignorarAppId: a.id, permitirEnter: true,
                });
                if (conf) {
                  avisar(`Não foi possível restaurar ${mostrarAtalho(a.padrao)}: ${conf.mensagem}`, 'aviso', { tempo: 5000 });
                  return;
                }
                const y = corpo.scrollTop;
                await app._salvarAtalhoApp(a.id, a.padrao);
                avisar(`"${a.nome}" voltou para ${mostrarAtalho(a.padrao)}.`, 'ok', { tempo: 3000 });
                desenhar('atalhos', y);
              };
            }
            listaEl.append(linha);
          }
          wrapLista.append(listaEl);
        }
        if (!achou) wrapLista.append(el('<p class="config-nota">Nenhum atalho encontrado para esse filtro.</p>'));
      };
      desenharListaAtalhos('');
      $('.at-filtro', topoAt).addEventListener('input', (ev) => desenharListaAtalhos(ev.target.value));

      const comAtalho = app._todosComandos().filter((c) => c.atalho);
      h('Seus comandos LaTeX');
      if (comAtalho.length) {
        const listaCmd = el('<div class="lista-atalhos at-editavel"></div>');
        for (const c of comAtalho) {
          const linha = el(`<div class="at-linha">
            <span class="at-nome">${esc(c.rotulo)} <i style="color:var(--texto-3)">${esc(c.nome || '')}</i></span>
            <span class="at-controles"><button type="button" class="cmdc-atalho tem" title="Trocar ou tirar o atalho">${esc(mostrarAtalho(c.atalho))}</button></span>
          </div>`);
          $('.cmdc-atalho', linha).onclick = async () => {
            const y = corpo.scrollTop;
            await app.definirAtalho(c, app._grupoDeComando(c.id));
            abrirConfiguracoes(app, 'atalhos', y);
          };
          listaCmd.append(linha);
        }
        corpo.append(listaCmd);
      } else {
        p('Nenhum comando LaTeX com atalho ainda. Na barra de comandos, botão direito num comando → <b>Definir atalho</b>.');
      }

      const FIXOS = [
        ['Buscar no arquivo / substituir', 'Ctrl+F / Ctrl+H'],
        ['Ir para a linha', 'Ctrl+Alt+G'],
        ['Desfazer / refazer', 'Ctrl+Z / Ctrl+Y'],
        ['Copiar / colar / recortar / selecionar tudo', 'Ctrl+C / Ctrl+V / Ctrl+X / Ctrl+A'],
        ['Próxima / anterior aba', 'Ctrl+Tab / Ctrl+Shift+Tab'],
        ['Aceitar sugestão / pedir sugestões', 'Tab / Ctrl+Espaço'],
        ['Tamanho da letra do editor ou da barra lateral', 'Ctrl+= / Ctrl+- / Ctrl+0'],
        ['Zoom do PDF', 'Ctrl+roda do mouse'],
        ['Ir do PDF para o código', 'clique no PDF'],
        ['Rolar / mudar página do PDF (clique nele antes)', '↑ ↓ ← → PageUp PageDown'],
        ['Voltar depois de seguir um link do PDF', 'Alt+← (ou Backspace)'],
      ];
      h('Atalhos fixos do editor e do PDF');
      corpo.append(el(`<div class="lista-atalhos">${FIXOS.map(([a, k]) => `<span>${a}</span><span>${k.split(' ').map((pt) => /^[·/]$/.test(pt) ? pt : `<kbd>${esc(pt)}</kbd>`).join(' ')}</span>`).join('')}</div>`));

      const entradasSis = Object.entries(DO_SISTEMA).filter(([k]) => !/^Ctrl\+Alt\+F([2-9]|1[0-2])$/.test(k));
      const detSis = el(`<details class="at-sistema-detalhes">
        <summary>Atalhos do sistema operacional (${EH_WIN ? 'Windows' : 'Linux / GNOME'}) — não alteráveis (${Object.keys(DO_SISTEMA).length})</summary>
        <p class="config-nota">O sistema operacional captura estas combinações antes do PhysicsTEX, por isso o app impede que sejam atribuídas a comandos.</p>
        <div class="lista-atalhos">${entradasSis.map(([k, desc]) => `<span>${esc(desc)}</span><span><kbd>${esc(mostrarAtalho(k))}</kbd></span>`).join('')}${EH_WIN ? '' : '<span>trocar de terminal virtual TTY1–TTY12 (Linux)</span><span><kbd>Ctrl+Alt+F1</kbd> · <kbd>Ctrl+Alt+F12</kbd></span>'}</div>
      </details>`);
      corpo.append(detSis);
    } else if (s === 'sobre') {
      corpo.append(el(`<div style="display:flex;gap:20px;align-items:center;margin:10px 0 18px">${LOGO.replace('class="logo"', 'class="logo" style="width:88px;height:88px"')}<div><div style="font-size:24px;font-weight:700;letter-spacing:-.02em">PhysicsTEX ${esc(app.versao)}</div><div style="color:var(--texto-2)">Editor de LaTeX para Linux e Windows.</div></div></div>`));
      const tut = el(`<div class="opcao"><div class="txt"><b>Tutorial</b><span>O gato de Schrödinger abre cada tela e mostra como ela funciona, da tela inicial à nuvem. Ele volta para a tela inicial e fica lá por 10 minutos esperando o seu clique.</span></div><button class="botao">${icone('info')}Ver o tutorial de novo</button></div>`);
      $('button', tut).onclick = async () => {
        await app.mudarConfig({ tutorial_ate: Math.floor(Date.now() / 1000) + 600 });
        fimModal();
        app.mostrarInicio(true);
        avisar('O tutorial está na tela inicial. Se não for aberto em 10 minutos, ele some de novo.', 'ok', { tempo: 6000 });
      };
      corpo.append(tut);
      corpo.append(atualizacao.blocoConfig(app));
      corpo.append(chave('atualizacoes_auto', 'Buscar atualizações sozinho', 'Ao abrir o PhysicsTEX (e a cada 12 horas com ele aberto), procura uma versão nova no GitHub e avisa na tela inicial. Nada é instalado sem o seu clique.'));
      corpo.append(el(`<div class="sobre-texto">
        <p>Criado por <b>James Guimaraes Santos</b>.</p>
        <div class="sobre-selo">✦ Projeto 100% criado utilizando o Claude (Anthropic) e o Gemini (Google).</div>
        <p>A intenção do PhysicsTEX é ser <b>minimalista</b>. O programa incentiva o uso dos atalhos de teclado: Ctrl+S para compilar, Ctrl+P para abrir arquivos, Ctrl+B para a barra lateral, Ctrl+1/2/3
        para escolher o que fica na tela (a lista completa está em <b>Atalhos</b>).</p>
        <p>Por dentro: compila com <b>latexmk</b>, desenha o PDF com <b>pdf.js</b>, liga PDF e código com <b>SyncTeX</b> e edita
        com <b>CodeMirror</b>. O ícone é o gato de Schrödinger — vivo e fora da caixa. Licença MIT.</p></div>`));
      const bNov = el(`<button class="botao" style="margin-top:8px">${icone('info')}Ver as novidades desta versão</button>`);
      bNov.onclick = () => novidades(app);
      corpo.append(bNov);
    }
  };
  $$('.config-nav button', raiz).forEach((b) => { b.onclick = () => desenhar(b.dataset.s); });
  desenhar(secao, rolagem);
  await modal({ corpo: raiz, classe: 'largo' });
}

// LaTeX que o comando gera (sem as marcas ${…} dos lugares do Tab)
export const limparModelo = (m) => m.replace(/\$\{(\d+:)?((?:\\[{}]|[^{}])*)\}/g, '$2').replace(/\\([{}])/g, '$1');

// ---------------------------------------------------------------- novidades da versão (aparece uma vez)
// Regra da série (5.0+): mostrar sempre as novidades principais da versão inteira (ex.: na 5.1, manter o resumo
// completo da 5.0 + destaques relevantes da 5.1) e agrupar todas as correções num bloco próprio "Correções".
const NOVIDADES_SERIE = {
  serie: '5',
  principais: [
    ['trazerNuvem', 'Atualizar pelo próprio app',
      'O PhysicsTEX procura sozinho uma versão nova no GitHub e avisa na tela inicial. O botão <b>Atualizar</b> baixa tudo e reabre o app, já salvando os arquivos abertos. Para buscar na hora: <b>Configurações → Sobre</b> ou o rodapé da tela inicial.'],
    ['cartaoRevisao', 'Cartões de revisão direto do código LaTeX',
      'Na revisão de projetos, a ferramenta <b>Cartão</b> recorta uma área do PDF e traz o LaTeX de verdade do <code>.tex</code> (pelo SyncTeX). A capa você escreve ou a IA escreve em segundo plano. Os cartões ficam na aba <b>Cartões de revisão</b> da tela inicial, uma pasta por projeto, com as fórmulas desenhadas no verso.'],
    ['interrogacao', 'Ferramenta ? (pergunta rápida em post-it)',
      'Na revisão de projetos e na leitura de PDF, selecione um trecho, escolha o agente e o modelo e faça uma pergunta: a resposta curta fica num post-it azul.'],
    ['traducao', 'Traduzir na leitura + Dicionário Pessoal em PDF',
      'No modo leitura, passe a ferramenta sobre um trecho em inglês e confirme: a tradução aparece logo abaixo. O trecho vai para o seu <b>Dicionário Pessoal</b> (um PDF com vocabulário, gramática e dicas), que abre pela tela inicial.'],
    ['assistente', 'Diretrizes fixas para os agentes',
      'Em <b>Configurações → Agentes</b>, escreva as regras que você sempre repete (notação, pacotes, estilo das equações). Elas vão para o Claude, o Antigravity e o Codex em todo pedido de edição.'],
    ['teclado', 'Atalhos do app personalizáveis',
      'Em <b>Configurações → Atalhos</b>, troque qualquer atalho do PhysicsTEX ou volte ao padrão. Se a tecla já tiver dono, dá para mudar o outro, trocar os dois ou tirar do outro na hora; os atalhos do sistema ficam protegidos.'],
    ['busca', 'Busca no projeto mais completa',
      '<b>Ctrl+Shift+F</b> já começa com a palavra sob o cursor, acha todas as ocorrências de cada linha e tem filtros de <b>palavra inteira (Alt+W)</b>, <b>maiúsculas (Alt+C)</b> e <b>regex (Alt+R)</b>. <b>F4 / Shift+F4</b> andam pelos resultados e <b>Ctrl+Shift+L</b> seleciona todas as ocorrências no arquivo.'],
  ],
  correcoes: [
    'Ferramenta Texto da revisão com caixa de verdade: arraste para escrever numa área, mova e ajuste a largura; o texto quebra as linhas também no PDF salvo.',
    'Botões A− e A+ no menu do texto da revisão para mudar o tamanho da letra.',
    'Limpar chat: novo botão no painel do agente que apaga as mensagens da tela sem o agente esquecer a conversa.',
    'Sem nada selecionado, o pedido ao agente leva as linhas em volta do cursor (ele lê menos arquivo); conversas longas mostram um aviso para começar uma nova.',
    'As respostas dos agentes e os cartões de revisão desenham os comandos do pacote physics como a prévia do editor.',
    'Avisos de erro que sumiam rápido demais agora ficam o tempo certo.',
    'Os cartões de estudo do modo leitura usam a mesma tela dos cartões de revisão (virada 3D, ← →, embaralhar, Ver no PDF).',
    'A compilação não fica mais travada em "compilando" quando você salva de novo antes de a anterior terminar.',
    'Painel do agente com altura ajustável: arraste a borda de cima (duplo clique volta ao automático).',
    'As caixas da revisão (nota, ?, tradução, cartão e respostas) podem ser arrastadas e redimensionadas.',
    'Buscar e substituir redesenhado, mais compacto, com setas ↑ / ↓.',
    'Trocar de aba não perde mais o lugar: o PDF e o .tex não voltam ao topo, o código não sobe algumas linhas a cada troca e o PDF não é recarregado à toa.',
    'O PhysicsTEX abre na tela inicial (dá para mudar em Configurações → Geral).',
    'Cartões de revisão com visual limpo, virada 3D e botão de fechar, nas cores do tema.',
    'O botão de modelo diz de qual agente ele é; se o modelo não servir, o app volta ao Padrão e avisa.',
    'Marca-texto e texto clicáveis: 8 cores, comentário no marca-texto e a cor original na janela do agente.',
    'Mudanças do agente marcadas palavra por palavra; a revisão fecha sozinha depois de aceitar e fechar o agente; revisão nova abre na mesma página.',
    'Setas rolam o PDF sem travar, setas na barra de abas quando não cabe tudo e duplo toque numa seta fecha as sugestões do editor.',
  ],
};

export async function novidades(app) {
  const item = (ic, titulo, texto) => `<div class="nov-item">
    <span class="nov-ic">${icone(ic)}</span>
    <div><b>${titulo}</b><div>${texto}</div></div></div>`;
  const versao = String(app.versao || `${NOVIDADES_SERIE.serie}.0`);
  const corpo = el(`<div class="nov-corpo">
    <p class="nov-sub">Resumo das principais novidades da versão ${esc(NOVIDADES_SERIE.serie)}:</p>
    <div class="nov-lista">${NOVIDADES_SERIE.principais.map(([ic, t, d]) => item(ic, t, d)).join('')}</div>
    ${NOVIDADES_SERIE.correcoes.length ? `<details class="nov-correcoes">
      <summary>${icone('ok')}<span>Correções e ajustes</span><i>${NOVIDADES_SERIE.correcoes.length}</i></summary>
      <ul>${NOVIDADES_SERIE.correcoes.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>
    </details>` : ''}
  </div>`);
  await modal({ titulo: `Novidades do PhysicsTEX ${versao}`, corpo, classe: 'nov-modal', botoes: [{ texto: 'Entendi', classe: 'primario', valor: true }] });
  if (app.cfg.novidades_vistas !== app.versao) app.mudarConfig({ novidades_vistas: app.versao });
}

// ---------------------------------------------------------------- editar/criar comando
export async function editarComando(app, c, gid) {
  const novo = !c;
  gid = gid || app._tipoAtual()?.id || 'comuns';
  const opcoes = [...app.comandos.tipos.map((t) => [t.id, t.nome]), ['comuns', 'Comuns a todos os tipos'],
    ...(app.projeto && !app.projeto.somenteLeitura ? [['projeto', `Só deste projeto (${app.projeto.nome}): vai junto com a pasta`]] : [])];
  const corpo = el(`<div>
    <div class="campo"><label>Texto do botão</label><input type="text" id="cmd-rotulo" autofocus value="${esc(c?.rotulo || '')}" placeholder="Ex.: |ψ⟩, eq*, Figura"></div>
    <div class="campo"><label>Descrição (aparece ao passar o mouse)</label><input type="text" id="cmd-nome" value="${esc(c?.nome || '')}" placeholder="Ex.: Ket com psi"></div>
    <div class="campo"><label>Onde fica</label><select id="cmd-grupo">${opcoes.map(([v, n]) => `<option value="${esc(v)}"${v === gid ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></div>
    <div class="campo"><label>Código LaTeX</label><textarea id="cmd-modelo" spellcheck="false" placeholder="\\ket{\${\\psi}}">${esc(c?.modelo || '')}</textarea>
      <div class="ajuda-campo">Use <code>\${}</code> onde o Tab deve parar e <code>\${texto}</code> para um lugar com texto sugerido (o Tab passa por eles na ordem em que aparecem).
      Texto selecionado no editor entra no primeiro lugar. Tab nesta caixa insere um recuo.</div></div>
  </div>`);
  const area = $('#cmd-modelo', corpo);
  area.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') { e.preventDefault(); const i = area.selectionStart; area.setRangeText('\t', i, area.selectionEnd, 'end'); }
    e.stopPropagation();
  });
  const ok = await modal({
    titulo: novo ? 'Novo comando' : 'Editar comando', corpo, classe: 'editor-comando',
    botoes: [{ texto: 'Cancelar', valor: false }, {
      texto: novo ? 'Criar' : 'Salvar', classe: 'primario', acao: async (m) => {
        const rotulo = $('#cmd-rotulo', corpo).value.trim(), modelo = area.value;
        if (!rotulo || !modelo.trim()) { avisar('Preencha o texto do botão e o código.', 'aviso'); return false; }
        const destino = $('#cmd-grupo', corpo).value;
        const item = { id: c?.id || (destino === 'projeto' ? 'j:' : 'u:') + Date.now().toString(36), rotulo, nome: $('#cmd-nome', corpo).value.trim(), modelo, ...(c?.atalho ? { atalho: c.atalho } : {}) };
        const doProjeto = app.comandosProjeto?.comandos || [];
        if (destino === 'projeto' || gid === 'projeto') {
          // entra ou sai do arquivo deste projeto
          let lista = doProjeto.filter((x) => x.id !== item.id);
          if (destino === 'projeto') { const i = doProjeto.findIndex((x) => x.id === item.id); lista = [...doProjeto]; if (i >= 0) lista[i] = item; else lista.push(item); }
          await app.salvarComandosProjeto(lista);
          if (destino === 'projeto') { m._fim(true); return false; }
        }
        const e = app.copiaComandos();
        const grupoDe = (id) => (id === 'comuns' ? e.comuns : e.tipos.find((t) => t.id === id).comandos);
        const lista = grupoDe(destino);
        const i = lista.findIndex((x) => x.id === item.id);
        if (i >= 0) lista[i] = item;
        else {
          e.comuns = e.comuns.filter((x) => x.id !== item.id);
          for (const t of e.tipos) t.comandos = t.comandos.filter((x) => x.id !== item.id);
          grupoDe(destino).push(item);
        }
        await app.salvarComandos(e);
        m._fim(true);
        return false;
      },
    }],
  });
  if (ok) avisar(novo ? 'Comando criado: ele já está na barra. Botão direito nele → Definir atalho.' : 'Comando atualizado.', 'ok', { tempo: 4500 });
  return ok;
}

// ---------------------------------------------------------------- dependências
export function listaDependencias(app, d, comBotao) {
  const caixa = el('<div></div>');
  const faltam = d.itens.filter((i) => !i.ok && !i.quebrado?.length);       // os quebrados têm o seu próprio conserto
  caixa.append(el(`<p style="margin:0 0 6px">${esc(d.distribuicao)}${d.gerenciador ? ` · gerenciador de pacotes: <b>${esc(d.gerenciador)}</b>` : ''}</p>`));
  const l = el('<div class="lista-dep"></div>');
  for (const i of d.itens) {
    const q = i.quebrado?.length;
    l.append(el(`<div class="dep ${i.ok ? 'ok' : 'falta'}${i.obrigatorio || q ? '' : ' opcional'}"${q ? ` title="Falta a biblioteca ${esc(i.quebrado.join(', '))}"` : ''}>${icone(i.ok ? 'ok' : i.obrigatorio || q ? 'erro' : 'aviso')}
      <span class="rotulo">${esc(i.descricao)}</span><span class="tag">${i.ok ? 'instalado' : q ? 'instalado, mas não funciona' : i.obrigatorio ? 'falta (necessário)' : 'falta (opcional)'}</span></div>`));
  }
  caixa.append(l);
  // instalado mas sem as bibliotecas (atualização do sistema pela metade): reinstalar não adianta; atualizar o sistema sim
  if (d.quebrados?.length && comBotao) {
    const nomes = d.itens.filter((i) => i.quebrado?.length).map((i) => `${i.id} (falta ${i.quebrado.join(', ')})`).join('; ');
    const qb = el(`<div class="dep-quebrado">${icone('aviso')}<div><b>Instalado, mas não funciona: ${esc(nomes)}</b>
      <span>O sistema ficou atualizado pela metade: um programa veio numa versão nova, mas as bibliotecas dele não. Reinstalar não resolve; ${d.comando_sistema ? 'o conserto é atualizar o sistema inteiro e depois reiniciar o computador.' : 'atualize o sistema pelo gerenciador da sua distribuição.'}</span>
      ${d.comando_sistema ? `<div class="comando">${esc(d.comando_sistema.join(' '))}</div><button class="botao primario">${icone('baixar')}Atualizar o sistema</button>` : ''}</div></div>`);
    const b = $('button', qb);
    if (b) b.onclick = () => instalar(app, ['sistema'], d);
    caixa.append(qb);
  }
  if (faltam.length && comBotao) {
    if (d.comando) {
      const avisoPerm = d.sistema === 'windows' ? 'o Windows pode pedir confirmação para instalar' : 'o sistema vai pedir sua senha';
      caixa.append(el(`<p>Comando que será executado (${avisoPerm}):</p>`));
      caixa.append(el(`<div class="comando">${esc(d.comando.join(' '))}</div>`));
      const b = el(`<button class="botao primario" style="margin-top:12px">${icone('baixar')}Instalar o que falta<span class="dep-tam"></span></button>`);
      b.onclick = () => instalar(app, faltam.map((i) => i.id), d);
      caixa.append(b);
      mostrarTamanho($('.dep-tam', b), faltam.map((i) => i.id), ' (%)');
    } else if (d.sistema === 'windows') {
      caixa.append(el('<p>No Windows, instale o <b>MiKTeX</b> (miktex.org) ou <b>TeX Live</b> para LaTeX, e pacotes extras pelo <b>MiKTeX Console</b>.</p>'));
    } else {
      caixa.append(el('<p>Não reconheci o gerenciador de pacotes. Instale o TeX Live (com latexmk) pelo gerenciador da sua distribuição.</p>'));
    }
  } else if (!faltam.length) {
    caixa.append(el('<p style="color:var(--ok)">Tudo instalado.</p>'));
  }
  return caixa;
}

export async function instalar(app, ids, d) {
  const term = el('<div class="terminal"></div>');
  const avisoPerm = d?.sistema === 'windows' ? 'O Windows pode pedir confirmação de Administrador.' : 'A janela de senha do sistema vai aparecer.';
  const corpo = el(`<div><p>Instalando: <b>${esc(ids.join(', '))}</b>. ${avisoPerm}</p></div>`);
  corpo.append(term);
  const botaoFechar = { texto: 'Fechar', valor: true };
  const p = modal({ titulo: 'Instalando dependências', corpo, botoes: [botaoFechar], fecharFora: false });
  // fechar a janela não interrompe a instalação: o aviso no fim chega do mesmo jeito
  instalarPacotes(ids, (ev) => {
    term.textContent += ev.texto + (ev.texto.endsWith('\n') ? '' : '\n');
    term.scrollTop = term.scrollHeight;
    if (ev.estado === 'ok' || ev.estado === 'erro') {
      avisar(ev.estado === 'ok' ? 'Dependências instaladas: ' + ids.join(', ') + '.' : ev.texto, ev.estado === 'ok' ? 'ok' : 'erro', { tempo: 6000 });
    }
  });
  await p;
}

// "~670 MB" / "~2,7 GB" do que a instalação vai ocupar no disco (o núcleo pergunta ao gerenciador de pacotes)
const textoTamanho = (b) => b >= 1024 ** 3 ? '~' + (b / 1024 ** 3).toFixed(1).replace('.', ',') + ' GB' : '~' + Math.max(1, Math.round(b / 1024 ** 2 / 10) * 10) + ' MB';
async function mostrarTamanho(alvo, ids, molde = '%') {
  try {
    const b = await rpc('tamanho_instalacao', { ids });
    if (b) alvo.textContent = molde.replace('%', textoTamanho(b));
  } catch { /* sem o tamanho, a escolha continua valendo */ }
}

// Na primeira vez: o nome de quem usa (a saudação da tela inicial e o \author{…} dos projetos novos). Já vem escrito o
// do git, quando existe; fechar sem responder pergunta de novo na próxima vez.
export async function perguntarNome(app) {
  const corpo = el(`<div class="boas-vindas">${LOGO.replace('class="logo"', 'class="logo bv-logo"')}
    <p>Antes de começar: como você se chama?</p>
    <input class="entrada" id="bv-nome" autofocus spellcheck="false" placeholder="Seu nome" value="${esc(app.cfg.autor || '')}">
    <p class="bv-nota">O nome aparece na saudação da tela inicial e vai como autor nos projetos novos. Dá para mudar depois em Configurações → Interface.</p></div>`);
  const nome = await modal({
    titulo: 'Bem-vindo ao PhysicsTEX', corpo, classe: 'bv-modal', fecharFora: false,
    botoes: [{ texto: 'Continuar', classe: 'primario', acao: (m) => {
      const v = $('#bv-nome', m).value.trim();
      if (!v) { $('#bv-nome', m).focus(); $('#bv-nome', m).classList.add('falta'); return false; }
      m._fim(v);
      return false;
    } }],
    aoAbrir: (m, fim) => {
      const inp = $('#bv-nome', m);
      setTimeout(() => { inp.focus(); inp.select(); }, 40);
      inp.addEventListener('input', () => inp.classList.remove('falta'));
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && inp.value.trim()) { e.preventDefault(); fim(inp.value.trim()); } });
    },
  });
  if (typeof nome !== 'string' || !nome) return;
  await app.mudarConfig({ autor: nome, nome_confirmado: true });
  if (app.inicioVisivel) app.mostrarInicio(true);         // a saudação já com o nome
}

export async function avisoDependencias(app, d) {
  const necessarios = d.itens.filter((i) => !i.ok && i.obrigatorio).map((i) => i.id);
  const todos = d.itens.filter((i) => !i.ok && !i.quebrado?.length).map((i) => i.id);
  const haOpcionais = todos.length > necessarios.length;
  // primeiro a escolha (com o tamanho de cada uma), depois só o que falta: o que já está instalado não interessa aqui
  const corpo = el(`<div class="dep-aviso"><p>Para compilar, o PhysicsTEX precisa de programas que não estão instalados neste computador.
    Posso instalar agora, com a sua permissão (o sistema vai pedir sua senha).</p></div>`);
  if (d.comando_obrigatorios) {
    corpo.append(el(`<div class="dep-escolhas">
      ${haOpcionais ? `<div class="dep-escolha"><b>Instalar tudo<span class="dep-tam" data-q="tudo"></span></b>
        <span>O necessário e os opcionais abaixo: fontes dos modelos, XeLaTeX, corretor ortográfico, nuvem… Nada fica faltando depois.</span></div>` : ''}
      <div class="dep-escolha"><b>${haOpcionais ? 'Só o necessário' : 'Instalar'}<span class="dep-tam" data-q="necessario"></span></b>
        <span>${haOpcionais ? 'O que falta para compilar. Os opcionais podem ser instalados depois, em Configurações → Dependências (ou quando o app pedir).' : 'O que falta para compilar.'}</span></div>
    </div>`));
    mostrarTamanho($('[data-q=necessario]', corpo), necessarios, ' · %');
    if (haOpcionais) mostrarTamanho($('[data-q=tudo]', corpo), todos, ' · %');
  }
  const lista = el('<div class="lista-dep compacta"></div>');
  for (const i of d.itens.filter((x) => !x.ok)) {
    lista.append(el(`<div class="dep falta${i.obrigatorio ? '' : ' opcional'}">${icone(i.obrigatorio ? 'erro' : 'aviso')}
      <span class="rotulo">${esc(i.descricao)}</span><span class="tag">${i.obrigatorio ? 'necessário' : 'opcional'}</span></div>`));
  }
  corpo.append(lista);
  if (d.comando_obrigatorios) {
    corpo.append(el(`<details class="dep-comandos"><summary>Ver os comandos</summary>
      ${haOpcionais ? `<p>Tudo:</p><div class="comando">${esc(d.comando.join(' '))}</div><p>Só o necessário:</p>` : ''}
      <div class="comando">${esc(d.comando_obrigatorios.join(' '))}</div></details>`));
  }
  const escolha = await modal({
    titulo: 'Faltam programas para compilar',
    corpo,
    botoes: [{ texto: 'Agora não', valor: false }, ...(!d.comando_obrigatorios ? [] : haOpcionais ? [
      { texto: 'Só o necessário', valor: 'necessario' },
      { texto: 'Instalar tudo', icone: 'baixar', classe: 'primario', valor: 'tudo' },
    ] : [{ texto: 'Instalar', icone: 'baixar', classe: 'primario', valor: 'necessario' }])],
  });
  if (escolha) await instalar(app, escolha === 'tudo' ? todos : necessarios, d);
}

// ---------------------------------------------------------------- novo projeto
export async function novoProjeto(app) {
  const [pasta, fontes] = await Promise.all([rpc('pasta_padrao'), rpc('fontes')]);
  let modelo = 'notas', chavePrevia = null, pedidoPrevia = 0;
  const estilos = [...new Set(fontes.map((f) => f.estilo))];
  const corpo = el(`<div class="np-grade"><div class="np-form">
    <div class="linha-campo np-topo">
      <div class="campo"><label>Nome da pasta</label><input type="text" id="np-nome" autofocus placeholder="Ex.: Mecânica Quântica" spellcheck="false"></div>
      <div class="campo"><label>Onde criar</label><div class="linha-campo"><input type="text" id="np-pasta" value="${esc(pasta)}" spellcheck="false"><button class="botao" id="np-escolher">${icone('pastaAbrir')}Escolher…</button></div></div>
    </div>
    <div class="campo"><label>Modelo</label><div class="modelos">${app.modelos.map((m) => `<button class="modelo${m.id === modelo ? ' escolhido' : ''}" data-m="${m.id}" title="${esc(m.descricao)}"><b>${esc(m.nome)}</b><span>${esc(m.descricao)}</span></button>`).join('')}</div></div>
    <div class="linha-campo">
      <div class="campo"><label>Fonte do documento</label><select id="np-fonte">${estilos.map((e) => `<optgroup label="${e === 'serifa' ? 'Com serifa' : 'Sem serifa'}">${fontes.filter((f) => f.estilo === e).map((f) => `<option value="${f.id}">${esc(f.nome)}${f.disponivel ? '' : ' (instalar)'}</option>`).join('')}</optgroup>`).join('')}</select></div>
      <div class="campo"><label>Tipo de física</label><select id="np-tipo"><option value="">Adivinhar pelo nome</option>${app.comandos.tipos.map((t) => `<option value="${esc(t.id)}">${esc(t.nome)}</option>`).join('')}</select></div>
    </div>
    <div class="np-amostra" title="Um parágrafo na fonte escolhida, como sai no PDF"><img alt="" draggable="false"><span class="np-amostra-msg"></span></div>
    <div class="campo"><label>Título do documento</label><input type="text" id="np-titulo" placeholder="(igual ao nome da pasta)"></div>
    <div class="campo"><label>Autor</label><input type="text" id="np-autor" value="${esc(app.cfg.autor || '')}"></div>
    <label style="display:flex;gap:8px;align-items:center;margin-top:6px;color:var(--texto)"><input type="checkbox" id="np-git" checked> Criar repositório git (para versionar no GitHub)</label>
  </div>
  <div class="np-previa"><div class="np-previa-topo"><b>Pré-visualização</b><button class="botao" id="np-ver">${icone('soPdf')}Pré-visualizar</button></div>
    <div class="np-paginas"><div class="vazio-vista">Veja como fica o modelo com a fonte escolhida antes de criar.</div></div></div>
  </div>`);
  const paginas = $('.np-paginas', corpo);
  const fonteSel = $('#np-fonte', corpo);
  // falta um pacote do TeX: instala ali mesmo, no painel da prévia (sem fechar o formulário), e refaz a prévia
  const oferecerInstalacao = (item, explicacao, depois) => {
    chavePrevia = null;
    const pacotes = item.pacotes?.length ? ` <span class="np-pacotes">(${esc(item.pacotes.join(', '))})</span>` : '';
    const caixa = el(`<div class="vazio-vista"><p>${explicacao}</p><p class="np-item">${esc(item.descricao)}${pacotes}</p>
      <button class="botao primario">${icone('baixar')}Instalar (o sistema pede a senha)</button><div class="terminal oculto"></div></div>`);
    paginas.innerHTML = '';
    paginas.append(caixa);
    const term = $('.terminal', caixa);
    $('button', caixa).onclick = async () => {
      term.classList.remove('oculto');
      $('button', caixa).disabled = true;
      const ok = await instalarPacotes([item.id], (ev) => {
        term.textContent += ev.texto + (ev.texto.endsWith('\n') ? '' : '\n');
        term.scrollTop = term.scrollHeight;
      });
      if (ok) depois(); else $('button', caixa).disabled = false;
    };
  };
  // fonte que precisa de um pacote ainda não instalado
  const garantirFonte = async () => {
    const f = fontes.find((x) => x.id === fonteSel.value);
    if (!f || f.disponivel) return true;
    const d = await rpc('dependencias', { novamente: true });
    const item = d.itens.find((i) => i.id === f.requer);
    if (!item || item.ok) { f.disponivel = true; return true; }
    oferecerInstalacao(item, `A fonte <b>${esc(f.nome)}</b> precisa de um pacote do TeX que não está instalado.`, () => {
      for (const x of fontes) if (x.requer === f.requer) x.disponivel = true;
      mostrarAmostra();
      verPrevia();
    });
    return false;
  };
  const verPrevia = async () => {
    const n = ++pedidoPrevia;
    paginas.innerHTML = `<div class="vazio-vista"><span class="girando"></span> Compilando a prévia…</div>`;
    try {
      const r = await rpc('previa_modelo', { modelo, fonte: fonteSel.value });
      if (n !== pedidoPrevia) return;
      chavePrevia = r.chave;
      paginas.innerHTML = '';
      for (let i = 1; i <= r.paginas; i++) paginas.append(el(`<img alt="Página ${i}" src="previa?k=${encodeURIComponent(r.chave)}&p=${i}">`));
    } catch (e) {
      if (n !== pedidoPrevia) return;
      // falta um arquivo do TeX que um item das dependências traz (ex.: biblatex.sty): oferece instalar ali mesmo
      const falta = /File `([^']+)' not found/.exec(e.message || '');
      if (falta) {
        const d = await rpc('dependencias', { novamente: true }).catch(() => null);
        const item = d?.itens.find((i) => !i.ok && (i.arquivos || []).includes(falta[1]));
        if (item && n === pedidoPrevia) {
          oferecerInstalacao(item, `O modelo usa <code>${esc(falta[1])}</code>, de um pacote do TeX que não está instalado.`, () => verPrevia());
          return;
        }
      }
      paginas.innerHTML = `<div class="vazio-vista">${esc(e.message)}${falta ? '<br><br>Veja Configurações → Dependências.' : ''}</div>`;
    }
  };
  const atualizarPrevia = () => { if (chavePrevia !== null) verPrevia(); };
  // um parágrafo na fonte escolhida, logo abaixo dela (compilado de verdade; da segunda vez sai do cache)
  const amostra = $('.np-amostra', corpo), amostraImg = $('img', amostra), amostraMsg = $('.np-amostra-msg', amostra);
  let pedidoAmostra = 0;
  const mostrarAmostra = async () => {
    const n = ++pedidoAmostra, f = fontes.find((x) => x.id === fonteSel.value);
    const msg = (t) => { amostra.classList.add('sem-imagem'); amostraMsg.textContent = t; };
    if (f && !f.disponivel) { msg(`A ${f.nome} ainda não está instalada: ela vem com as fontes extras do TeX, que o app oferece instalar ao pré-visualizar.`); return; }
    amostra.classList.add('carregando');
    try {
      const r = await rpc('amostra_fonte', { fonte: fonteSel.value });
      if (n !== pedidoAmostra) return;
      amostraImg.onload = () => { if (n === pedidoAmostra) amostra.classList.remove('sem-imagem', 'carregando'); };
      amostraImg.src = `previa?k=${encodeURIComponent(r.chave)}&p=1`;
    } catch (e) { if (n === pedidoAmostra) { amostra.classList.remove('carregando'); msg(e.message); } }
  };
  mostrarAmostra();
  $$('.modelo', corpo).forEach((b) => { b.onclick = () => { modelo = b.dataset.m; $$('.modelo', corpo).forEach((x) => x.classList.toggle('escolhido', x === b)); atualizarPrevia(); }; });
  fonteSel.onchange = async () => { mostrarAmostra(); if (await garantirFonte()) atualizarPrevia(); };
  $('#np-ver', corpo).onclick = async () => { if (await garantirFonte()) verPrevia(); };
  $('#np-escolher', corpo).onclick = async () => { const p = await rpc('escolher_pasta', { titulo: 'Onde criar o projeto', inicial: $('#np-pasta', corpo).value }); if (p) $('#np-pasta', corpo).value = p; };
  const r = await modal({
    titulo: 'Novo projeto', corpo, classe: 'largo novo-projeto', fecharFora: false,
    botoes: [{ texto: 'Cancelar', valor: null }, {
      texto: 'Criar projeto', classe: 'primario', acao: async () => {
        const nome = $('#np-nome', corpo).value.trim();
        if (!nome) { avisar('Dê um nome ao projeto.', 'aviso'); $('#np-nome', corpo).focus(); return false; }
        if (!(await garantirFonte())) return false;
        try {
          const res = await rpc('criar_projeto', {
            pasta: $('#np-pasta', corpo).value, nome, modelo, titulo: $('#np-titulo', corpo).value.trim() || nome,
            autor: $('#np-autor', corpo).value.trim(), git: $('#np-git', corpo).checked,
            fonte: fonteSel.value, tipo: $('#np-tipo', corpo).value || null,
          });
          fimModal(res.caminho);
        } catch (e) { avisar(e.message, 'erro'); }
        return false;
      },
    }],
  });
  if (r) await app.abrirProjeto(r);
}

