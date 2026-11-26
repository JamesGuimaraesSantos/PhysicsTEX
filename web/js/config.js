// Configurações, novo projeto e instalação de dependências.
import { icone, LOGO } from './icones.js';
import { $, $$, el, esc, modal, fimModal, avisar, confirmar } from './ui.js';
import { rpc, ouvir } from './ponte.js';

export const TEMAS = {
  grafite: { nome: 'Grafite', escuro: true, cores: ['#121418', '#17191e', '#1b1d23', '#82aaff', '#c792ea', '#f0b86e', '#121317'] },
  lousa: { nome: 'Lousa', escuro: true, cores: ['#151e1a', '#1a2420', '#1e2925', '#f2d388', '#f4a6a6', '#9fd3f2', '#131b18'] },
  'meia-noite': { nome: 'Meia-noite', escuro: true, cores: ['#0c0e1a', '#111322', '#141627', '#7fb4ff', '#d38cff', '#ffcf7a', '#0b0c17'] },
  nord: { nome: 'Nord', escuro: true, cores: ['#242933', '#2a2f3a', '#2e3440', '#81a1c1', '#8fbcbb', '#ebcb8b', '#222730'] },
  dracula: { nome: 'Dracula', escuro: true, cores: ['#191a21', '#21222c', '#282a36', '#ff79c6', '#8be9fd', '#f1fa8c', '#1b1c24'] },
  gruvbox: { nome: 'Gruvbox', escuro: true, cores: ['#1d2021', '#232323', '#282828', '#83a598', '#d3869b', '#fabd2f', '#1b1b1b'] },
  catppuccin: { nome: 'Catppuccin', escuro: true, cores: ['#11111b', '#181825', '#1e1e2e', '#89b4fa', '#cba6f7', '#fab387', '#13131d'] },
  tokyo: { nome: 'Tokyo Night', escuro: true, cores: ['#111118', '#16161e', '#1a1b26', '#7aa2f7', '#bb9af7', '#e0af68', '#13131b'] },
  solarized: { nome: 'Solarized', escuro: true, cores: ['#001f27', '#00252f', '#002b36', '#268bd2', '#6c71c4', '#b58900', '#001d25'] },
  'rose-pine': { nome: 'Rosé Pine', escuro: true, cores: ['#12101a', '#16141f', '#191724', '#9ccfd8', '#c4a7e7', '#f6c177', '#110f19'] },
  claro: { nome: 'Claro', escuro: false, cores: ['#eceef2', '#f6f7f9', '#ffffff', '#0550ae', '#8250df', '#a6560f', '#e4e7ec'] },
  papel: { nome: 'Papel', escuro: false, cores: ['#ebe4d4', '#f3eee2', '#fbf8f1', '#1f5f8b', '#8a3f8f', '#a1601b', '#e3dccb'] },
  'catppuccin-latte': { nome: 'Catppuccin Latte', escuro: false, cores: ['#dce0e8', '#e6e9ef', '#eff1f5', '#1e66f5', '#8839ef', '#fe640b', '#d5d9e2'] },
  'gruvbox-claro': { nome: 'Gruvbox Claro', escuro: false, cores: ['#ebdbb2', '#f2e5bc', '#fbf1c7', '#076678', '#8f3f71', '#b57614', '#e0d0a6'] },
  'solarized-claro': { nome: 'Solarized Claro', escuro: false, cores: ['#eee8d5', '#f5efdc', '#fdf6e3', '#268bd2', '#6c71c4', '#b58900', '#e4ddc8'] },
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
  ['Próxima / anterior aba', 'Ctrl+Tab / Ctrl+Shift+Tab'], ['Aceitar sugestão', 'Tab'], ['Pedir sugestões', 'Ctrl+Espaço'],
  ['Tela inicial', 'Ctrl+Shift+H'], ['Rolar o PDF (clique nele antes)', '↑ ↓ PageUp PageDown'], ['Página anterior / próxima do PDF', '← →'],
  ['Tamanho dos arquivos (barra lateral em foco)', 'Ctrl+= / Ctrl+-'], ['Comentar linhas', 'Ctrl+/'], ['Próxima ocorrência (vários cursores)', 'Ctrl+D'], ['Ir para a linha', 'Ctrl+Alt+G'],
  ['Zoom do PDF', 'Ctrl+roda do mouse'], ['Tamanho da letra do editor', 'Ctrl+= / Ctrl+-'], ['Configurações', 'Ctrl+,'], ['Tela cheia', 'F11'],
];

function previaTema(id) {
  const t = TEMAS[id];
  const [trilho, painel, fundo, a, b, c, pdf] = t.cores;
  return `<div class="previa" style="background:${fundo}">
    <div class="t-trilho" style="background:${trilho}"></div><div class="t-painel" style="background:${painel}"></div>
    <div class="t-cod"><i style="width:70%;background:${a}"></i><i style="width:45%;background:${b}"></i><i style="width:80%;background:${c};opacity:.8"></i><i style="width:55%;background:${a};opacity:.7"></i><i style="width:35%;background:${b};opacity:.6"></i></div>
    <div class="t-pdf" style="background:${pdf}"><div></div></div></div>`;
}

export async function abrirConfiguracoes(app, secao = 'aparencia') {
  const cfg = app.cfg;
  const secoes = [
    ['aparencia', 'Aparência', 'lua'], ['editor', 'Editor', 'soCodigo'], ['compilacao', 'Compilação', 'compilar'],
    ['pdf', 'PDF', 'soPdf'], ['interface', 'Interface', 'lado'], ['comandos', 'Comandos', 'sigma'], ['dependencias', 'Dependências', 'baixar'],
    ['atalhos', 'Atalhos', 'teclado'], ['sobre', 'Sobre', 'info'],
  ];
  const raiz = el(`<div class="config">
    <nav class="config-nav"><h2>Configurações</h2>${secoes.map(([id, nome, ic]) => `<button data-s="${id}">${icone(ic)}${nome}</button>`).join('')}
    <div class="versao">PhysicsTEX ${esc(app.versao)}</div></nav>
    <div class="config-corpo"></div></div>`);
  const corpo = $('.config-corpo', raiz);

  const salvar = async (mud) => { await app.mudarConfig(mud); desenhar(atual); };
  const chave = (k, titulo, desc) => {
    const o = el(`<div class="opcao"><div class="txt"><b>${titulo}</b>${desc ? `<span>${desc}</span>` : ''}</div><button class="chave${app.cfg[k] ? ' ligada' : ''}" role="switch"></button></div>`);
    $('.chave', o).onclick = () => salvar({ [k]: !app.cfg[k] });
    return o;
  };
  const escolha = (k, titulo, desc, opcoes) => {
    const o = el(`<div class="opcao"><div class="txt"><b>${titulo}</b>${desc ? `<span>${desc}</span>` : ''}</div><div class="segmentos">${opcoes.map(([v, n]) => `<button data-v="${esc(v)}" class="${String(app.cfg[k]) === String(v) ? 'ativo' : ''}">${n}</button>`).join('')}</div></div>`);
    $$('button', o).forEach((b) => { b.onclick = () => salvar({ [k]: opcoes.find(([v]) => String(v) === b.dataset.v)[0] }); });
    return o;
  };
  const lista = (k, titulo, desc, opcoes) => {
    const o = el(`<div class="opcao"><div class="txt"><b>${titulo}</b>${desc ? `<span>${desc}</span>` : ''}</div><select>${opcoes.map(([v, n]) => `<option value="${esc(v)}"${String(app.cfg[k]) === String(v) ? ' selected' : ''}>${n}</option>`).join('')}</select></div>`);
    $('select', o).onchange = (e) => { const v = opcoes.find(([x]) => String(x) === e.target.value)[0]; salvar({ [k]: v }); };
    return o;
  };
  const deslizante = (k, titulo, desc, { passo = 1, formato = (v) => v, auto = null, zero = null } = {}) => {
    const [min, max] = (app.limites || {})[k] || [0, 100];
    const atual = app.cfg[k];
    const ehAuto = auto && atual === 'auto';
    const ehZero = zero && !atual;
    const v = ehAuto || ehZero ? (zero ? min : (auto?.padrao ?? min)) : +atual;
    const o = el(`<div class="opcao"><div class="txt"><b>${titulo}</b>${desc ? `<span>${desc}</span>` : ''}</div>
      <div class="deslizante">${auto || zero ? `<label class="auto"><input type="checkbox"${ehAuto || ehZero ? ' checked' : ''}>${auto ? 'Automático' : zero}</label>` : ''}
      <span class="limite">${formato(min)}</span><input type="range" min="${min}" max="${max}" step="${passo}" value="${v}"${ehAuto || ehZero ? ' disabled' : ''}>
      <span class="limite">${formato(max)}</span><span class="valor-atual">${ehAuto ? 'auto' : ehZero ? '—' : formato(v)}</span></div></div>`);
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
    $('input', o).onchange = (e) => { const v = Math.max(min, Math.min(max, +e.target.value)); salvar({ [k]: v }); };
    return o;
  };
  const temas = (escuros, k) => {
    const g = el('<div class="temas"></div>');
    for (const [id, t] of Object.entries(TEMAS)) {
      if (t.escuro !== escuros) continue;
      const b = el(`<button class="tema-cartao${app.cfg[k] === id ? ' escolhido' : ''}">${previaTema(id)}<div class="nome-tema">${t.nome}</div></button>`);
      b.onclick = () => salvar({ [k]: id, tema_modo: escuros ? (app.cfg.tema_modo === 'sistema' ? 'sistema' : 'escuro') : (app.cfg.tema_modo === 'sistema' ? 'sistema' : 'claro') });
      g.append(b);
    }
    return g;
  };

  let atual = secao;
  const desenhar = (s) => {
    atual = s;
    $$('.config-nav button', raiz).forEach((b) => b.classList.toggle('ativo', b.dataset.s === s));
    corpo.innerHTML = '';
    corpo.scrollTop = 0;
    const h = (t) => corpo.append(el(`<h3>${t}</h3>`));
    if (s === 'aparencia') {
      h('Modo');
      corpo.append(escolha('tema_modo', 'Claro ou escuro', 'Em "Sistema" o PhysicsTEX acompanha o tema do computador.', [['escuro', 'Escuro'], ['claro', 'Claro'], ['sistema', 'Sistema']]));
      h('Tema escuro');
      corpo.append(temas(true, 'tema_escuro'));
      h('Tema claro');
      corpo.append(temas(false, 'tema_claro'));
      h('Cor de destaque');
      const cores = el(`<div class="opcao"><div class="txt"><b>Destaque</b><span>Cursor, aba ativa, botões e seleção. "Tema" usa a cor do tema escolhido.</span></div><div class="cores-destaque"></div></div>`);
      for (const [nome, cor] of DESTAQUES) {
        const b = el(`<button class="cor-destaque${cor ? '' : ' tema'}${(app.cfg.cor_destaque || '') === cor ? ' escolhida' : ''}" title="${nome}" style="${cor ? 'background:' + cor : ''}"></button>`);
        b.onclick = () => salvar({ cor_destaque: cor });
        $('.cores-destaque', cores).append(b);
      }
      corpo.append(cores);
      h('Tamanhos');
      corpo.append(el('<p style="color:var(--texto-3);font-size:12px;margin:0 0 4px">Cada tamanho tem um mínimo e um máximo que não quebram a tela.</p>'));
      corpo.append(deslizante('escala_interface', 'Tamanho da interface', 'Aumenta ou diminui tudo (barras, painéis, editor e PDF).', { passo: 0.05, formato: (v) => Math.round(v * 100) + '%' }));
      corpo.append(deslizante('tamanho_botoes_janela', 'Botões da janela', 'Minimizar, maximizar e fechar, na barra fina de cima.', { formato: (v) => v + ' px' }));
      corpo.append(deslizante('tamanho_icones', 'Ícones e botões das barras', 'Barra de ícones, abas, barra do PDF e barra de comandos.', { formato: (v) => v + ' px' }));
      corpo.append(deslizante('tamanho_arvore', 'Arquivos na barra lateral', 'Em "Automático", crescem junto com a largura da barra. Com a barra lateral em foco, Ctrl+= e Ctrl+- também mudam.', { auto: { padrao: 13 }, formato: (v) => v + ' px' }));
      h('Movimento');
      corpo.append(chave('animacoes', 'Animações', 'Transições suaves ao abrir painéis, menus e diálogos.'));
    } else if (s === 'editor') {
      h('Texto');
      corpo.append(lista('fonte_editor', 'Fonte', 'A JetBrains Mono vem junto com o PhysicsTEX.', [['JetBrains Mono', 'JetBrains Mono'], ['DejaVu Sans Mono', 'DejaVu Sans Mono'], ['Adwaita Mono', 'Adwaita Mono'], ['Liberation Mono', 'Liberation Mono'], ['monospace', 'Monoespaçada do sistema']]));
      corpo.append(deslizante('tamanho_fonte', 'Tamanho da letra', 'Também com Ctrl+= e Ctrl+-.', { formato: (v) => v + ' px' }));
      corpo.append(deslizante('altura_linha', 'Altura da linha', '', { passo: 0.1, formato: (v) => (+v).toFixed(1).replace('.', ',') }));
      corpo.append(chave('quebra_linha', 'Quebrar linhas longas', 'Parágrafos inteiros ficam visíveis sem rolar para o lado.'));
      corpo.append(deslizante('largura_texto', 'Largura máxima do texto', 'Limita o comprimento das linhas, bom para ler parágrafos longos.', { passo: 5, zero: 'Sem limite', formato: (v) => v + ' col' }));
      corpo.append(chave('numeros_linha', 'Números de linha'));
      corpo.append(chave('linha_atual', 'Realçar a linha do cursor'));
      corpo.append(chave('chaves_coloridas', 'Chaves coloridas', 'Cada nível de { } e [ ] ganha uma cor: fica fácil achar a chave que falta.'));
      corpo.append(chave('mostrar_dobras', 'Setas para dobrar ambientes e seções', 'Aparecem ao lado dos números de linha quando o mouse passa.'));
      corpo.append(escolha('recuo', 'Recuo', 'Espaços por nível. O recuo é automático: depois de \\begin{…} e de { a linha nova já entra recuada, e \\end{…} volta sozinho. Ctrl+Shift+I refaz o recuo da seleção ou do arquivo.', [[2, '2'], [4, '4'], [8, '8']]));
      h('Cursor');
      corpo.append(escolha('cursor', 'Formato', '', [['linha', 'Linha'], ['bloco', 'Bloco'], ['sublinhado', 'Sublinhado']]));
      corpo.append(chave('cursor_pisca', 'Cursor piscando'));
      h('Sugestões');
      corpo.append(chave('autocompletar', 'Sugerir enquanto digito', 'Comandos depois de \\, rótulos em \\ref{, citações em \\cite{… Com isto desligado, use Ctrl+Espaço.'));
      corpo.append(chave('enter_aceita', 'Enter também aceita a sugestão', 'Desligado: só o Tab aceita, e o Enter sempre quebra a linha.'));
    } else if (s === 'compilacao') {
      h('Quando compilar');
      corpo.append(chave('compilar_ao_salvar', 'Compilar ao salvar', 'Ctrl+S salva todos os arquivos alterados e compila.'));
      corpo.append(chave('compilar_ao_abrir', 'Compilar ao abrir um projeto', 'Só quando ainda não há compilação guardada (liga o clique no PDF ao código).'));
      h('Como compilar');
      corpo.append(lista('motor', 'Motor padrão', 'Em "Automático", um comentário % !TEX program = xelatex no arquivo principal decide; fontspec/unicode-math escolhem XeLaTeX.', [['auto', 'Automático'], ['pdflatex', 'pdfLaTeX'], ['xelatex', 'XeLaTeX'], ['lualatex', 'LuaLaTeX']]));
      corpo.append(chave('pdf_na_pasta', 'Guardar o PDF na pasta do projeto', 'Os arquivos temporários ficam fora do projeto (em ~/.cache/physicstex); só o PDF vai para a pasta.'));
      corpo.append(chave('pdf_com_erros', 'Mostrar o PDF mesmo com erros', 'Desligado: com erro, continua aparecendo o último PDF bom.'));
      h('Problemas');
      corpo.append(chave('mostrar_avisos', 'Mostrar avisos', 'Referências indefinidas, pacotes etc.'));
      corpo.append(chave('mostrar_caixas', 'Mostrar caixas cheias/vazias', 'Overfull/Underfull \\hbox: linhas que passaram da margem.'));
      const limpar = el(`<div class="opcao"><div class="txt"><b>Limpar a compilação guardada</b><span>Apaga os temporários deste projeto e compila do zero.</span></div><button class="botao">${icone('lixeira')}Limpar</button></div>`);
      $('button', limpar).onclick = async () => { if (!app.projeto) return; await rpc('limpar', {}); avisar('Temporários apagados. Compilando do zero…', 'ok'); app.compilar(); };
      corpo.append(limpar);
    } else if (s === 'pdf') {
      h('Ir do PDF para o código');
      corpo.append(escolha('clique_pdf', 'Como ir', 'Ao clicar num trecho do PDF, o cursor vai para a linha correspondente no .tex.', [['simples', 'Um clique'], ['duplo', 'Duplo clique'], ['ctrl', 'Ctrl+clique']]));
      h('Leitura');
      corpo.append(escolha('pdf_cor', 'Cores das páginas', 'Só muda a tela, nunca o arquivo. Também no botão da lua na barra do PDF.', [['normal', 'Normal'], ['escuro', 'Escuro'], ['sepia', 'Sépia']]));
      corpo.append(escolha('pdf_zoom', 'Zoom ao abrir', '', [['largura', 'Largura da página'], ['pagina', 'Página inteira']]));
      corpo.append(escolha('pdf_barra', 'Barra do PDF (zoom, página, cores)', 'Fica no topo do PDF. Clique no PDF e use as setas, PageUp/PageDown, Home/End; as setas para os lados pulam de página; Ctrl+G digita a página.', [['sempre', 'Sempre visível'], ['mouse', 'Ao passar o mouse'], ['nunca', 'Escondida']]));
      corpo.append(escolha('pdf_lado', 'Lado do PDF', '', [['direita', 'Direita'], ['esquerda', 'Esquerda']]));
    } else if (s === 'interface') {
      h('Barras');
      corpo.append(chave('barra_auto', 'Esconder a barra de ícones', 'Ela aparece quando o mouse encosta na borda esquerda.'));
      corpo.append(chave('barra_sistema', 'Usar a barra de título do sistema', 'Desligado: uma barra fina na cor do tema (arraste para mover, duplo clique para maximizar).'));
      corpo.append(chave('mostrar_ocultos', 'Mostrar arquivos ocultos e auxiliares', '.git, .vscode, .aux, .log…'));
      h('Projetos');
      corpo.append(escolha('ao_abrir', 'Ao abrir o PhysicsTEX', '', [['ultimo', 'Último projeto'], ['inicio', 'Tela inicial']]));
      const autor = el(`<div class="opcao"><div class="txt"><b>Seu nome</b><span>Usado como autor nos projetos novos.</span></div><input class="entrada" style="width:240px" value="${esc(app.cfg.autor || '')}"></div>`);
      $('input', autor).onchange = (e) => salvar({ autor: e.target.value });
      corpo.append(autor);
    } else if (s === 'dependencias') {
      corpo.append(el('<div style="color:var(--texto-3);font-size:12px;margin:2px 0 8px">Verificando…</div>'));
      rpc('dependencias', { novamente: true }).then((d) => { if (atual === 'dependencias') { corpo.innerHTML = ''; corpo.append(listaDependencias(app, d, true)); } });
    } else if (s === 'comandos') {
      h('Barra de comandos');
      const ver = el(`<div class="opcao"><div class="txt"><b>Mostrar a barra de comandos</b><span>Também pelo botão "∑ Comandos" na barra de cima, ou Ctrl+Alt+C.</span></div><button class="chave${app.comandosVisiveis ? ' ligada' : ''}" role="switch"></button></div>`);
      $('.chave', ver).onclick = () => { app.alternarComandos(); desenhar('comandos'); };
      corpo.append(ver);
      h('Comandos');
      corpo.append(el('<p style="color:var(--texto-3);font-size:12px;margin:0">Clique num comando da barra para inseri-lo no cursor; com texto selecionado, ele entra no primeiro lugar do comando. Arraste os botões na barra para mudar a ordem; o botão direito edita ou remove.</p>'));
      const lista = el('<div class="lista-comandos"></div>');
      for (const c of app.comandos) {
        const item = el(`<div class="item-comando"><div class="rot">${esc(c.rotulo)}</div><div><div class="nome-cmd">${esc(c.nome || '')}${c.id.startsWith('u:') ? ' · <i>seu</i>' : ''}</div><div class="cod">${esc(limparModelo(c.modelo).replace(/\n\s*/g, ' ⏎ '))}</div></div>
          <div class="acoes-cmd"><button class="bt-mini" title="Editar">${icone('lapis')}</button><button class="bt-mini" title="Remover">${icone('lixeira')}</button></div></div>`);
        const [bEd, bRm] = $$('button', item);
        bEd.onclick = async () => { await editarComando(app, c); desenhar('comandos'); };
        bRm.onclick = async () => { await app.removerComando(c); desenhar('comandos'); };
        lista.append(item);
      }
      corpo.append(lista);
      const acoes = el(`<div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap"><button class="botao primario">${icone('mais')}Novo comando</button><button class="botao">${icone('atualizar')}Restaurar comandos padrão</button></div>`);
      const [bNovo, bRest] = $$('button', acoes);
      bNovo.onclick = async () => { await editarComando(app, null); desenhar('comandos'); };
      bRest.onclick = async () => {
        if (!(await confirmar('Restaurar comandos padrão?', 'Os comandos padrão voltam ao original (inclusive os que você removeu). <b>Os comandos que você criou continuam lá.</b>', { sim: 'Restaurar' }))) { abrirConfiguracoes(app, 'comandos'); return; }
        app.comandos = await rpc('comandos_restaurar');
        app.desenharComandos();
        avisar('Comandos padrão restaurados.', 'ok');
        abrirConfiguracoes(app, 'comandos');
      };
      corpo.append(acoes);
    } else if (s === 'atalhos') {
      h('Teclado');
      corpo.append(el(`<div class="lista-atalhos">${ATALHOS.map(([a, k]) => `<span>${a}</span><span>${k.split(' ').map((p) => /^[·/]$/.test(p) ? p : `<kbd>${esc(p)}</kbd>`).join(' ')}</span>`).join('')}</div>`));
    } else if (s === 'sobre') {
      corpo.append(el(`<div style="display:flex;gap:20px;align-items:center;margin:10px 0 18px">${LOGO.replace('class="logo"', 'class="logo" style="width:88px;height:88px"')}<div><div style="font-size:24px;font-weight:700;letter-spacing:-.02em">PhysicsTEX ${esc(app.versao)}</div><div style="color:var(--texto-2)">Editor de LaTeX com o PDF ao lado, feito para Linux.</div></div></div>`));
      corpo.append(el(`<div class="sobre-texto">
        <p>Criado por <b>James Guimaraes Santos</b>.</p>
        <div class="sobre-selo">✦ Projeto 100% criado utilizando o Claude, da Anthropic.</div>
        <p>A intenção do PhysicsTEX é ser <b>minimalista</b>. A ideia do criador era deixar na tela somente o que importa,
        o <b>código .tex</b> e o <b>PDF</b>, e todo o resto a um atalho de distância. Por isso o programa incentiva o uso
        dos atalhos de teclado: Ctrl+S para compilar, Ctrl+P para abrir arquivos, Ctrl+B para a barra lateral, Ctrl+1/2/3
        para escolher o que fica na tela (a lista completa está em <b>Atalhos</b>).</p>
        <p>Por dentro: compila com <b>latexmk</b>, desenha o PDF com <b>pdf.js</b>, liga PDF e código com <b>SyncTeX</b> e edita
        com <b>CodeMirror</b>. O ícone é o gato de Schrödinger: metade vivo, metade fantasma, dentro da caixa |ψ⟩. Licença MIT.</p></div>`));
      const bNov = el(`<button class="botao" style="margin-top:8px">${icone('info')}Ver as novidades desta versão</button>`);
      bNov.onclick = () => novidades(app);
      corpo.append(bNov);
    }
  };
  $$('.config-nav button', raiz).forEach((b) => { b.onclick = () => desenhar(b.dataset.s); });
  desenhar(secao);
  await modal({ corpo: raiz, classe: 'largo' });
}

// LaTeX que o comando gera (sem as marcas ${…} dos lugares do Tab)
export const limparModelo = (m) => m.replace(/\$\{(\d+:)?((?:\\[{}]|[^{}])*)\}/g, '$2').replace(/\\([{}])/g, '$1');

// ---------------------------------------------------------------- novidades da versão (aparece uma vez)
export async function novidades(app) {
  const item = (ic, titulo, texto) => `<div style="display:flex;gap:12px;margin:12px 0;align-items:flex-start">
    <span style="flex:none;width:32px;height:32px;border-radius:9px;display:grid;place-items:center;background:var(--destaque-suave);color:var(--destaque)">${icone(ic)}</span>
    <div><b style="color:var(--texto)">${titulo}</b><div>${texto}</div></div></div>`;
  const corpo = el(`<div>
    <p>Onde fica cada coisa nova:</p>
    ${item('soPdf', 'O PDF virou uma aba', 'O código ocupa a tela toda. O PDF é a primeira aba (<b>main.pdf</b>); <kbd>Ctrl</kbd>+<kbd>3</kbd> alterna entre PDF e código. Para lado a lado: botão de duas colunas no canto direito das abas, ou <kbd>Ctrl</kbd>+<kbd>2</kbd>.')}
    ${item('pagina', 'Barra do PDF no topo', 'Zoom, cores e <b>Página [ ] de N</b>: digite o número e aperte Enter (ou <kbd>Ctrl</kbd>+<kbd>G</kbd>).')}
    ${item('painel', 'Esconder os arquivos', 'Botão no começo da linha das abas, ou <kbd>Ctrl</kbd>+<kbd>B</kbd>.')}
    ${item('sigma', 'Barra de comandos', 'Botão <b>∑ Comandos</b> na barra de cima (ou <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>C</kbd>). Clique insere no cursor; botão direito edita ou remove; em Configurações → Comandos dá para criar e restaurar os padrões.')}
    ${item('recuo', 'Recuo automático', 'Depois de \\begin{…} a linha nova já entra recuada. <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>I</kbd> refaz o recuo da seleção ou do arquivo.')}
    ${item('config', 'Tamanhos com mínimo e máximo', 'Configurações → Aparência: botões da janela, ícones, interface e arquivos.')}
    <p style="color:var(--texto-3);font-size:12px">Todos os atalhos: Configurações → Atalhos. Esta janela aparece de novo em Configurações → Sobre.</p>
  </div>`);
  await modal({ titulo: `Novidades do PhysicsTEX ${app.versao}`, corpo, botoes: [{ texto: 'Entendi', classe: 'primario', valor: true }] });
  if (app.cfg.novidades_vistas !== app.versao) app.mudarConfig({ novidades_vistas: app.versao });
}

// ---------------------------------------------------------------- editar/criar comando
export async function editarComando(app, c) {
  const novo = !c;
  const corpo = el(`<div>
    <div class="campo"><label>Texto do botão</label><input type="text" id="cmd-rotulo" autofocus value="${esc(c?.rotulo || '')}" placeholder="Ex.: |ψ⟩, eq*, Figura"></div>
    <div class="campo"><label>Descrição (aparece ao passar o mouse)</label><input type="text" id="cmd-nome" value="${esc(c?.nome || '')}" placeholder="Ex.: Ket com psi"></div>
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
    titulo: novo ? 'Novo comando' : 'Editar comando', corpo,
    botoes: [{ texto: 'Cancelar', valor: false }, {
      texto: novo ? 'Criar' : 'Salvar', classe: 'primario', acao: async (m) => {
        const rotulo = $('#cmd-rotulo', corpo).value.trim(), modelo = area.value;
        if (!rotulo || !modelo.trim()) { avisar('Preencha o texto do botão e o código.', 'aviso'); return false; }
        const item = { id: c?.id || 'u:' + Date.now().toString(36), rotulo, nome: $('#cmd-nome', corpo).value.trim(), modelo };
        const lista = novo ? [...app.comandos, item] : app.comandos.map((x) => (x === c ? item : x));
        await app.salvarComandos(lista);
        m._fim(true);
        return false;
      },
    }],
  });
  if (ok) avisar(novo ? 'Comando criado: ele já está na barra.' : 'Comando atualizado.', 'ok');
  return ok;
}

// ---------------------------------------------------------------- dependências
export function listaDependencias(app, d, comBotao) {
  const caixa = el('<div></div>');
  const faltam = d.itens.filter((i) => !i.ok);
  caixa.append(el(`<p style="margin:0 0 6px">${esc(d.distribuicao)}${d.gerenciador ? ` · gerenciador de pacotes: <b>${esc(d.gerenciador)}</b>` : ''}</p>`));
  const l = el('<div class="lista-dep"></div>');
  for (const i of d.itens) {
    l.append(el(`<div class="dep ${i.ok ? 'ok' : 'falta'}${i.obrigatorio ? '' : ' opcional'}">${icone(i.ok ? 'ok' : i.obrigatorio ? 'erro' : 'aviso')}
      <span class="rotulo">${esc(i.descricao)}</span><span class="tag">${i.ok ? 'instalado' : i.obrigatorio ? 'falta (necessário)' : 'falta (opcional)'}</span></div>`));
  }
  caixa.append(l);
  if (faltam.length && comBotao) {
    if (d.comando) {
      caixa.append(el(`<p>Comando que será executado (o sistema vai pedir sua senha):</p>`));
      caixa.append(el(`<div class="comando">${esc(d.comando.join(' '))}</div>`));
      const b = el(`<button class="botao primario" style="margin-top:12px">${icone('baixar')}Instalar o que falta</button>`);
      b.onclick = () => instalar(app, faltam.map((i) => i.id), d);
      caixa.append(b);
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
  const corpo = el(`<div><p>Instalando: <b>${esc(ids.join(', '))}</b>. A janela de senha do sistema vai aparecer.</p></div>`);
  corpo.append(term);
  let terminou = false;
  const botaoFechar = { texto: 'Fechar', valor: true };
  const p = modal({ titulo: 'Instalando dependências', corpo, botoes: [botaoFechar], fecharFora: false });
  await rpc('instalar', { ids });
  const ouvinte = (ev) => {
    if (terminou) return;
    term.textContent += ev.texto + (ev.texto.endsWith('\n') ? '' : '\n');
    term.scrollTop = term.scrollHeight;
    if (ev.estado === 'ok' || ev.estado === 'erro') {
      terminou = true;
      avisar(ev.estado === 'ok' ? 'Dependências instaladas.' : ev.texto, ev.estado === 'ok' ? 'ok' : 'erro', { tempo: 6000 });
    }
  };
  app._ouvinteInstalacao = ouvinte;
  await p;
  app._ouvinteInstalacao = null;
}

export async function avisoDependencias(app, d) {
  const corpo = el(`<div><p>Para compilar, o PhysicsTEX precisa de alguns programas que não estão instalados neste computador.
  Posso instalar agora, com a sua permissão.</p></div>`);
  corpo.append(listaDependencias(app, d, false));
  const cmd = d.comando_obrigatorios;
  if (cmd) {
    corpo.append(el('<p>Vou instalar só o necessário (os opcionais ficam em Configurações → Dependências). Comando — o sistema vai pedir sua senha:</p>'));
    corpo.append(el(`<div class="comando">${esc(cmd.join(' '))}</div>`));
  }
  const ok = await modal({
    titulo: 'Faltam programas para compilar',
    corpo,
    botoes: [{ texto: 'Agora não', valor: false }, ...(cmd ? [{ texto: 'Instalar', icone: 'baixar', classe: 'primario', valor: true }] : [])],
  });
  if (ok) await instalar(app, d.itens.filter((i) => !i.ok && i.obrigatorio).map((i) => i.id), d);
}

// ---------------------------------------------------------------- novo projeto
export async function novoProjeto(app) {
  const pasta = await rpc('pasta_padrao');
  let modelo = 'notas';
  const corpo = el(`<div>
    <div class="campo"><label>Nome da pasta</label><input type="text" id="np-nome" autofocus placeholder="Ex.: Mecânica Quântica" spellcheck="false"></div>
    <div class="campo"><label>Onde criar</label><div class="linha-campo"><input type="text" id="np-pasta" value="${esc(pasta)}" spellcheck="false"><button class="botao" id="np-escolher">${icone('pastaAbrir')}Escolher…</button></div></div>
    <div class="campo"><label>Modelo</label><div class="modelos">${app.modelos.map((m) => `<button class="modelo${m.id === modelo ? ' escolhido' : ''}" data-m="${m.id}"><b>${esc(m.nome)}</b><span>${esc(m.descricao)}</span></button>`).join('')}</div></div>
    <div class="campo"><label>Título do documento</label><input type="text" id="np-titulo" placeholder="(igual ao nome da pasta)"></div>
    <div class="campo"><label>Autor</label><input type="text" id="np-autor" value="${esc(app.cfg.autor || '')}"></div>
    <label style="display:flex;gap:8px;align-items:center;margin-top:6px;color:var(--texto)"><input type="checkbox" id="np-git" checked> Criar repositório git (para versionar no GitHub)</label>
  </div>`);
  $$('.modelo', corpo).forEach((b) => { b.onclick = () => { modelo = b.dataset.m; $$('.modelo', corpo).forEach((x) => x.classList.toggle('escolhido', x === b)); }; });
  $('#np-escolher', corpo).onclick = async () => { const p = await rpc('escolher_pasta', { titulo: 'Onde criar o projeto', inicial: $('#np-pasta', corpo).value }); if (p) $('#np-pasta', corpo).value = p; };
  const r = await modal({
    titulo: 'Novo projeto', corpo,
    botoes: [{ texto: 'Cancelar', valor: null }, {
      texto: 'Criar projeto', classe: 'primario', acao: async () => {
        const nome = $('#np-nome', corpo).value.trim();
        if (!nome) { avisar('Dê um nome ao projeto.', 'aviso'); $('#np-nome', corpo).focus(); return false; }
        try {
          const res = await rpc('criar_projeto', {
            pasta: $('#np-pasta', corpo).value, nome, modelo, titulo: $('#np-titulo', corpo).value.trim() || nome,
            autor: $('#np-autor', corpo).value.trim(), git: $('#np-git', corpo).checked,
          });
          fimModal(res.caminho);
        } catch (e) { avisar(e.message, 'erro'); }
        return false;
      },
    }],
  });
  if (r) await app.abrirProjeto(r);
}

ouvir('instalacao', (ev) => { const app = window.ptex; if (app?._ouvinteInstalacao) app._ouvinteInstalacao(ev); });
