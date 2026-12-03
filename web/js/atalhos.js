// Atalhos de teclado do PhysicsTEX e dos comandos LaTeX.
// Uma combinação vira texto ("Ctrl+Alt+E"), pela tecla física (e.code): a mesma no teclado brasileiro e no americano,
// com ou sem Shift. Evita conflitos entre atalhos do app, comandos LaTeX, atalhos fixos do editor e atalhos do sistema.
import { $, el, esc, modal } from './ui.js';

const TECLAS = {
  Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'",
  Comma: ',', Period: '.', Slash: '/', Backslash: '\\', Backquote: '`',
  Enter: 'Enter', NumpadEnter: 'Enter', Escape: 'Escape', Space: 'Space', Tab: 'Tab',
  Delete: 'Delete', Backspace: 'Backspace', PrintScreen: 'PrintScreen',
  ArrowUp: 'ArrowUp', ArrowDown: 'ArrowDown', ArrowLeft: 'ArrowLeft', ArrowRight: 'ArrowRight',
};

const TECLAS_NAO_ATALHO_APP = new Set(['Escape', 'Space', 'Tab', 'Delete', 'Backspace', 'PrintScreen', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

export function combo(e) {
  if (e.getModifierState?.('AltGraph')) return null;         // AltGr (ª, º, °, ¹ no ABNT) é para escrever, não atalho
  let k = null;
  if (/^Key[A-Z]$/.test(e.code)) k = e.code.slice(3);
  else if (/^Digit\d$/.test(e.code)) k = e.code.slice(5);
  else if (/^Numpad\d$/.test(e.code)) k = e.code.slice(6);
  else if (/^F\d{1,2}$/.test(e.key)) k = e.key;
  else if (TECLAS[e.code]) k = TECLAS[e.code];
  else if (e.key === 'PrintScreen') k = 'PrintScreen';
  if (!k) return null;
  return `${e.ctrlKey || e.metaKey ? 'Ctrl+' : ''}${e.altKey ? 'Alt+' : ''}${e.shiftKey ? 'Shift+' : ''}${k}`;
}

// Atalhos padrão personalizáveis do PhysicsTEX (guardados em cfg.atalhos_app quando alterados)
export const ATALHOS_PADRAO = [
  { id: 'salvar', nome: 'Salvar e compilar', grupo: 'Arquivo e compilação', padrao: 'Ctrl+S' },
  { id: 'compilar', nome: 'Compilar sem salvar', grupo: 'Arquivo e compilação', padrao: 'Ctrl+Enter' },
  { id: 'abrir_arquivo', nome: 'Abrir arquivo do projeto', grupo: 'Arquivo e compilação', padrao: 'Ctrl+P' },
  { id: 'fechar_aba', nome: 'Fechar aba', grupo: 'Arquivo e compilação', padrao: 'Ctrl+W' },
  { id: 'inicio', nome: 'Tela inicial', grupo: 'Arquivo e compilação', padrao: 'Ctrl+Shift+H' },
  { id: 'configuracoes', nome: 'Configurações', grupo: 'Arquivo e compilação', padrao: 'Ctrl+,' },
  { id: 'fechar_app', nome: 'Fechar o PhysicsTEX', grupo: 'Arquivo e compilação', padrao: 'Ctrl+Q' },

  { id: 'paleta', nome: 'Buscar comandos, símbolos e ações', grupo: 'Busca e painéis', padrao: 'Ctrl+Shift+P' },
  { id: 'buscar_projeto', nome: 'Buscar no projeto (seleção ou palavra)', grupo: 'Busca e painéis', padrao: 'Ctrl+Shift+F' },
  { id: 'proximo_resultado', nome: 'Próximo resultado da busca no projeto', grupo: 'Busca e painéis', padrao: 'F4' },
  { id: 'resultado_anterior', nome: 'Resultado anterior da busca no projeto', grupo: 'Busca e painéis', padrao: 'Shift+F4' },
  { id: 'painel_arquivos', nome: 'Painel de arquivos', grupo: 'Busca e painéis', padrao: 'Ctrl+Shift+E' },
  { id: 'painel_problemas', nome: 'Painel de problemas', grupo: 'Busca e painéis', padrao: 'Ctrl+Shift+M' },
  { id: 'painel_projetos', nome: 'Painel de projetos', grupo: 'Busca e painéis', padrao: 'Ctrl+Shift+O' },
  { id: 'barra_lateral', nome: 'Mostrar/esconder barra lateral', grupo: 'Busca e painéis', padrao: 'Ctrl+B' },
  { id: 'barra_comandos', nome: 'Mostrar/esconder barra de comandos', grupo: 'Busca e painéis', padrao: 'Ctrl+Alt+C' },
  { id: 'assistente', nome: 'Agentes de IA', grupo: 'Busca e painéis', padrao: 'Ctrl+K' },

  { id: 'ver_codigo', nome: 'Código em tela cheia', grupo: 'Visualização e PDF', padrao: 'Ctrl+1' },
  { id: 'ver_lado', nome: 'Lado a lado (liga/desliga)', grupo: 'Visualização e PDF', padrao: 'Ctrl+2' },
  { id: 'ver_pdf', nome: 'PDF em tela cheia', grupo: 'Visualização e PDF', padrao: 'Ctrl+3' },
  { id: 'ir_pdf', nome: 'Ir do código para o PDF', grupo: 'Visualização e PDF', padrao: 'Ctrl+Alt+J' },
  { id: 'pagina_pdf', nome: 'Digitar a página do PDF', grupo: 'Visualização e PDF', padrao: 'Ctrl+G' },
  { id: 'tela_cheia', nome: 'Tela cheia', grupo: 'Visualização e PDF', padrao: 'F11' },

  { id: 'negrito', nome: 'Negrito (\\textbf)', grupo: 'Editor', padrao: 'Ctrl+Alt+B' },
  { id: 'italico', nome: 'Itálico (\\emph)', grupo: 'Editor', padrao: 'Ctrl+Alt+I' },
  { id: 'reindentar', nome: 'Refazer o recuo', grupo: 'Editor', padrao: 'Ctrl+Shift+I' },
  { id: 'comentar', nome: 'Comentar linhas', grupo: 'Editor', padrao: 'Ctrl+/' },
  { id: 'proxima_ocorrencia', nome: 'Próxima ocorrência (vários cursores)', grupo: 'Editor', padrao: 'Ctrl+D' },
  { id: 'selecionar_ocorrencias', nome: 'Selecionar todas as ocorrências no arquivo', grupo: 'Editor', padrao: 'Ctrl+Shift+L' },
];

const PADRAO_POR_ID = Object.fromEntries(ATALHOS_PADRAO.map((a) => [a.id, a]));
const COMBOS_PADRAO_APP = new Set(ATALHOS_PADRAO.map((a) => a.padrao));

export function atalhoDe(id, overrides = {}) {
  const def = PADRAO_POR_ID[id];
  if (!def) return '';
  if (overrides && Object.prototype.hasOwnProperty.call(overrides, id)) return overrides[id] || '';
  return def.padrao;
}

export function mapaAtalhosApp(overrides = {}) {
  const m = {};
  for (const a of ATALHOS_PADRAO) m[a.id] = atalhoDe(a.id, overrides);
  return m;
}

export function acaoDoCombo(c, overrides = {}) {
  if (!c) return null;
  for (const a of ATALHOS_PADRAO) {
    if (atalhoDe(a.id, overrides) === c) return a.id;
  }
  return null;
}

export function temPersonalizacao(overrides = {}) {
  if (!overrides) return false;
  return ATALHOS_PADRAO.some((a) => Object.prototype.hasOwnProperty.call(overrides, a.id) && (overrides[a.id] || '') !== a.padrao);
}

// Atalhos fixos do editor / navegador que não podem ser sobrescritos
const RESERVADOS_EDITOR = {
  'Ctrl+C': 'copiar', 'Ctrl+V': 'colar', 'Ctrl+X': 'recortar', 'Ctrl+Shift+V': 'colar sem formatação',
  'Ctrl+A': 'selecionar tudo', 'Ctrl+Z': 'desfazer', 'Ctrl+Y': 'refazer', 'Ctrl+Shift+Z': 'refazer',
  'Ctrl+F': 'buscar', 'Ctrl+H': 'substituir', 'Ctrl+Alt+G': 'ir para a linha',
  'Ctrl+=': 'aumentar tamanho/zoom', 'Ctrl+-': 'diminuir tamanho/zoom', 'Ctrl+0': 'tamanho normal',
  'Ctrl+Tab': 'próxima aba', 'Ctrl+Shift+Tab': 'aba anterior', 'Ctrl+Space': 'pedir sugestões',
};

// Atalhos do sistema operacional: o sistema intercepta antes do PhysicsTEX (não há como sobrescrever)
export const EH_WIN = /Windows/i.test(navigator.userAgent);
const TTY_LINUX = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`Ctrl+Alt+F${i + 1}`, `trocar para o terminal virtual TTY${i + 1} (Linux)`]));
export const DO_SISTEMA = EH_WIN
  ? {
    'Alt+F4': 'fechar a janela (Windows)',
    'Alt+Tab': 'trocar de janela (Windows)',
    'Alt+Shift+Tab': 'trocar de janela para trás (Windows)',
    'Alt+Space': 'menu da janela (Windows)',
    'Alt+Escape': 'alternar janelas (Windows)',
    'Ctrl+Shift+Escape': 'Gerenciador de Tarefas (Windows)',
    'Ctrl+Alt+Delete': 'tela de segurança (Windows)',
    'Ctrl+Escape': 'menu Iniciar (Windows)',
    'Ctrl+Alt+Tab': 'alternar janelas (Windows)',
    'PrintScreen': 'captura de tela (Windows)',
  }
  : {
    'Alt+F4': 'fechar a janela (sistema)',
    'Alt+Tab': 'trocar de janela (sistema)',
    'Alt+Shift+Tab': 'trocar de janela para trás (sistema)',
    'Alt+`': 'trocar janelas do mesmo aplicativo (GNOME)',
    'Alt+F1': 'visão geral de atividades (GNOME)',
    'Alt+F2': 'executar comando (GNOME)',
    'Alt+F7': 'mover a janela (sistema)',
    'Alt+F8': 'redimensionar a janela (sistema)',
    'Alt+F10': 'maximizar/restaurar a janela (sistema)',
    'Alt+Space': 'menu da janela (sistema)',
    'Ctrl+Alt+T': 'abrir o terminal (sistema)',
    'Ctrl+Alt+L': 'bloquear a tela (sistema)',
    'Ctrl+Alt+D': 'mostrar a área de trabalho (sistema)',
    'Ctrl+Alt+Delete': 'encerrar sessão / reiniciar (sistema)',
    'Ctrl+Alt+Backspace': 'reiniciar servidor gráfico (Linux)',
    'Ctrl+Alt+ArrowUp': 'trocar área de trabalho (GNOME)',
    'Ctrl+Alt+ArrowDown': 'trocar área de trabalho (GNOME)',
    'Ctrl+Alt+ArrowLeft': 'trocar área de trabalho (GNOME)',
    'Ctrl+Alt+ArrowRight': 'trocar área de trabalho (GNOME)',
    'PrintScreen': 'captura de tela (sistema)',
    ...TTY_LINUX,
  };

let doEditor = null;
function atalhosDoEditor() {
  if (doEditor) return doEditor;
  doEditor = {};
  const CM = window.CM;
  const listas = CM ? [CM.closeBracketsKeymap, CM.defaultKeymap, CM.searchKeymap, CM.historyKeymap, CM.foldKeymap, CM.lintKeymap] : [];
  for (const lista of listas) {
    for (const b of lista || []) {
      for (const tecla of [b.key, EH_WIN ? b.win : b.linux].filter(Boolean)) {
        const partes = tecla.endsWith('--') ? [...tecla.slice(0, -2).split('-'), '-'] : tecla.split('-');
        const k = partes.pop();
        const mods = new Set(partes.map((m) => (m === 'Mod' || m === 'Meta' || m === 'Cmd' ? 'Ctrl' : m)));
        if (!mods.has('Ctrl') && !mods.has('Alt')) continue;
        const nome = k.length === 1 ? k.toUpperCase() : k;
        const c = `${mods.has('Ctrl') ? 'Ctrl+' : ''}${mods.has('Alt') ? 'Alt+' : ''}${mods.has('Shift') ? 'Shift+' : ''}${nome}`;
        if (!COMBOS_PADRAO_APP.has(c)) doEditor[c] = 'um atalho reservado do editor';
      }
    }
  }
  return doEditor;
}

// Um atalho de comando LaTeX pode ter até 3 letras depois do Ctrl/Alt (guardado como "Ctrl+E L"). No uso, o Ctrl/Alt
// fica seguro o tempo todo; nos passos seguintes, os modificadores do primeiro não contam (Ctrl+E Ctrl+L = Ctrl+E L).
export function passoSeguinte(e, primeiro) {
  const c = combo(e);
  if (!c) return null;
  const mods = (primeiro.match(/^((?:Ctrl\+|Alt\+|Shift\+)*)/) || ['', ''])[1];
  const p = mods && c.startsWith(mods) && c.length > mods.length ? c.slice(mods.length) : c;
  if (TECLAS_NAO_ATALHO_APP.has(p) || p === 'Enter') return null;
  return p;
}

// Análise estruturada de conflito: devolve null (livre) ou { tipo, mensagem, resolvivel, acao?, comando?, combo? }
export function analisarConflito(seq, { comandos = [], atalhosApp = {}, ignorarAppId = null, ignorarCmdId = null, permitirEnter = false } = {}) {
  if (!seq) return { tipo: 'invalido', mensagem: 'Essa tecla não serve para atalho.', resolvivel: false };
  const c = seq.split(' ')[0];
  const teclaBase = c.split('+').pop();
  if (DO_SISTEMA[c]) {
    return {
      tipo: 'sistema', combo: c, nome: DO_SISTEMA[c], resolvivel: false,
      mensagem: `${mostrar(c)} é um atalho do sistema (${DO_SISTEMA[c]}). O sistema intercepta essa combinação antes do PhysicsTEX; escolha outro atalho.`,
    };
  }
  if (!/^(Ctrl|Alt)\+/.test(c) && !/^F\d{1,2}$/.test(c) && !/\+F\d{1,2}$/.test(c)) {
    return { tipo: 'invalido', mensagem: 'Comece apertando Ctrl ou Alt (ou uma tecla de função F1–F12).', resolvivel: false };
  }
  if (TECLAS_NAO_ATALHO_APP.has(teclaBase) || (!permitirEnter && teclaBase === 'Enter')) {
    return { tipo: 'invalido', mensagem: `A tecla ${teclaBase} não pode ser usada neste atalho.`, resolvivel: false };
  }
  if (RESERVADOS_EDITOR[c]) {
    return {
      tipo: 'editor', combo: c, nome: RESERVADOS_EDITOR[c], resolvivel: false,
      mensagem: `${mostrar(c)} é um atalho reservado do editor (${RESERVADOS_EDITOR[c]}).`,
    };
  }
  // Conflito com atalho padrão personalizável do PhysicsTEX
  for (const a of ATALHOS_PADRAO) {
    if (a.id === ignorarAppId) continue;
    const at = atalhoDe(a.id, atalhosApp);
    if (!at) continue;
    if (at === c || at === seq) {
      return {
        tipo: 'app',
        acao: { ...a, atalho: at },
        resolvivel: true,
        mensagem: `${mostrar(at)} já está em "${a.nome}".`,
      };
    }
  }
  // Conflito com comandos LaTeX (exato ou prefixo)
  for (const x of comandos || []) {
    if (!x.atalho || x.id === ignorarCmdId) continue;
    if (x.atalho === seq) {
      return {
        tipo: 'comando', comando: x, resolvivel: true,
        mensagem: `${mostrar(seq)} já está no comando "${x.rotulo}".`,
      };
    }
    if (x.atalho.startsWith(seq + ' ')) {
      return {
        tipo: 'comando', comando: x, resolvivel: true,
        mensagem: `${mostrar(seq)} é o começo do atalho de "${x.rotulo}" (${mostrar(x.atalho)}).`,
      };
    }
    if (seq.startsWith(x.atalho + ' ')) {
      return {
        tipo: 'comando', comando: x, resolvivel: true,
        mensagem: `${mostrar(x.atalho)} já é o atalho de "${x.rotulo}": não pode ser o começo de outro.`,
      };
    }
  }
  if (atalhosDoEditor()[c]) {
    return {
      tipo: 'editor', combo: c, nome: atalhosDoEditor()[c], resolvivel: false,
      mensagem: `${mostrar(c)} já é ${atalhosDoEditor()[c]}.`,
    };
  }
  return null;
}

// Compatibilidade: devolve a mensagem de erro (ou null)
export function conflito(seq, comandos, id, atalhosApp = {}) {
  const r = analisarConflito(seq, { comandos, atalhosApp, ignorarCmdId: id });
  return r ? r.mensagem : null;
}

// No editor: acompanha a sequência em andamento. Devolve o comando a inserir, 'espera' (a tecla começou ou continuou
// um atalho: não escrever nada) ou null (não é atalho).
export class Sequencia {
  constructor() { this.passos = []; this.ate = 0; }
  tecla(e, comandos) {
    if (['Control', 'Alt', 'Shift', 'Meta', 'AltGraph'].includes(e.key)) return null;
    const comAtalho = comandos.filter((x) => x.atalho);
    // no uso, Ctrl/Alt ficam seguros do começo ao fim: soltou, o atalho acabou e a tecla escreve normalmente
    const seguros = (p0) => (!/(^|\+)Ctrl\+/.test(p0) || e.ctrlKey || e.metaKey) && (!/(^|\+)Alt\+/.test(p0) || e.altKey);
    if (this.passos.length && Date.now() < this.ate && seguros(this.passos[0])) {
      const p = passoSeguinte(e, this.passos[0]);
      const seq = [...this.passos, p].join(' ');
      const exato = comAtalho.find((x) => x.atalho === seq);
      if (exato) { this.passos = []; return exato; }
      if (comAtalho.some((x) => x.atalho.startsWith(seq + ' '))) { this.passos.push(p); this.ate = Date.now() + 1500; return 'espera'; }
      this.passos = [];
      return 'espera';                        // a sequência não existe: a tecla é engolida (não escreve no meio do atalho)
    }
    this.passos = [];
    if (!(e.ctrlKey || e.metaKey || e.altKey) && !/^F\d/.test(e.key)) return null;
    const c = combo(e);
    if (!c) return null;
    const exato = comAtalho.find((x) => x.atalho === c);
    if (exato) return exato;
    if (comAtalho.some((x) => x.atalho.startsWith(c + ' '))) { this.passos = [c]; this.ate = Date.now() + 1500; return 'espera'; }
    return null;
  }
}

// Como o atalho aparece para a pessoa: "Ctrl+E L" vira "Ctrl+E+L"
export function mostrar(atalho) { return String(atalho || '').replace(/ /g, '+'); }

const ORDEM_MODS = ['Ctrl', 'Alt', 'Shift'];

function podeTrocar(alvo, conf, atalhoAtual) {
  if (!atalhoAtual || !conf?.resolvivel) return false;
  // Atalhos do app só aceitam 1 passo (sem espaços); comandos LaTeX não aceitam Enter
  if (conf.tipo === 'app' && atalhoAtual.includes(' ')) return false;
  if (conf.tipo === 'comando' && atalhoAtual.endsWith('+Enter')) return false;
  return true;
}

// Modal unificado de captura de atalho com detecção e resolução de conflitos.
// `alvo`: { tipo: 'app', id, nome, atalho, padrao } ou { tipo: 'comando', id, rotulo, atalho }
// Retorna: null (cancelou), { acao: 'salvar', valor }, { acao: 'restaurar' },
//          { acao: 'editar_outro', conflito }, { acao: 'trocar', valor, conflito }, { acao: 'substituir', valor, conflito }.
export async function capturarAtalho(alvo, { comandos = [], atalhosApp = {} } = {}) {
  const ehApp = alvo.tipo === 'app';
  const atalhoOriginal = alvo.atalho || '';
  let atual = atalhoOriginal || null;
  let valido = !!atual;
  let confAtual = null;

  const tituloAlvo = ehApp ? alvo.nome : alvo.rotulo;
  const instrucao = ehApp
    ? `Aperte a nova combinação para <b>${esc(tituloAlvo)}</b> (por exemplo, <b>Ctrl+Shift+K</b> ou <b>F9</b>). Você pode apertar <b>Ctrl</b> ou <b>Alt</b> antes e a tecla depois.`
    : `Com o cursor num arquivo .tex, o atalho insere <b>${esc(tituloAlvo)}</b>. Aperte as teclas <b>uma de cada vez</b>: primeiro <b>Ctrl</b> ou <b>Alt</b>, depois até 3 letras ou números.`;

  const corpo = el(`<div class="at-cap">
    <p>${instrucao}</p>
    ${ehApp && alvo.padrao ? `<p class="at-padrao-nota">Padrão do PhysicsTEX: <kbd>${esc(mostrar(alvo.padrao))}</kbd></p>` : ''}
    <div class="at-teclas" tabindex="0">${atual ? esc(mostrar(atual)) : '…'}</div>
    <p class="at-msg"></p>
    <div class="at-conflito oculto"></div>
    <button type="button" class="link at-limpar">Começar de novo</button>
  </div>`);
  const caixa = $('.at-teclas', corpo), msg = $('.at-msg', corpo), boxConf = $('.at-conflito', corpo);

  const botoes = [
    { texto: 'Cancelar', valor: null },
    ...(ehApp && atalhoOriginal !== alvo.padrao ? [{ texto: 'Restaurar padrão', valor: { acao: 'restaurar' } }] : []),
    ...(atalhoOriginal ? [{ texto: 'Tirar o atalho', valor: { acao: 'salvar', valor: '' } }] : []),
    { texto: 'Salvar', classe: 'primario', acao: (m) => { if (!valido) return false; m._fim({ acao: 'salvar', valor: atual }); return false; } },
  ];

  const r = await modal({
    titulo: atalhoOriginal ? `Trocar atalho · ${tituloAlvo}` : `Definir atalho · ${tituloAlvo}`,
    corpo, classe: 'at-modal', botoes,
    aoAbrir: (m) => {
      const salvar = $('.modal-pe .primario', m);
      salvar.disabled = !valido;
      setTimeout(() => caixa.focus(), 30);
      let mods = [], passos = [];

      const esconderConflito = () => {
        confAtual = null;
        boxConf.classList.add('oculto');
        boxConf.innerHTML = '';
      };

      const mostrarConflito = (conf) => {
        confAtual = conf;
        boxConf.innerHTML = '';
        if (!conf || !conf.resolvivel) {
          boxConf.classList.add('oculto');
          return;
        }
        const nomeOutro = conf.tipo === 'app' ? conf.acao.nome : conf.comando.rotulo;
        const btAlterar = el(`<button type="button" class="botao primario">Alterar “${esc(nomeOutro)}”</button>`);
        btAlterar.onclick = () => m._fim({ acao: 'editar_outro', conflito: conf });

        const acoes = el('<div class="at-conflito-acoes"></div>');
        acoes.append(btAlterar);

        if (podeTrocar(alvo, conf, atalhoOriginal)) {
          const btTrocar = el(`<button type="button" class="botao">Trocar atalhos</button>`);
          btTrocar.title = `Passa ${mostrar(atalhoOriginal)} para "${nomeOutro}" e usa ${mostrar(atual)} aqui`;
          btTrocar.onclick = () => m._fim({ acao: 'trocar', valor: atual, conflito: conf });
          acoes.append(btTrocar);
        }

        const btSub = el(`<button type="button" class="botao">Usar aqui e limpar o outro</button>`);
        btSub.onclick = () => m._fim({ acao: 'substituir', valor: atual, conflito: conf });
        acoes.append(btSub);

        boxConf.append(el(`<div class="at-conflito-tit">Como resolver este conflito:</div>`), acoes);
        boxConf.classList.remove('oculto');
      };

      const aviso = (texto, erro = false, tipo = '') => {
        msg.textContent = texto;
        msg.classList.toggle('ok', !erro && !!texto && tipo === 'ok');
        msg.classList.toggle('sistema', tipo === 'sistema');
        caixa.classList.toggle('erro', erro);
      };

      const desenhar = () => {
        valido = false; salvar.disabled = true;
        esconderConflito();
        if (!passos.length) {
          caixa.textContent = mods.length ? mods.join('+') + '+…' : '…';
          caixa.classList.remove('erro');
          aviso(mods.some((x) => x !== 'Shift') ? 'Agora aperte a tecla.' : mods.length ? 'Falta Ctrl ou Alt.' : '');
          return;
        }
        atual = passos.join(' ');
        const conf = analisarConflito(atual, {
          comandos,
          atalhosApp,
          ignorarAppId: ehApp ? alvo.id : null,
          ignorarCmdId: ehApp ? null : alvo.id,
          permitirEnter: ehApp,
        });
        valido = !conf;
        salvar.disabled = !valido;
        caixa.textContent = mostrar(atual) + (!ehApp && passos.length < 3 && !conf ? '…' : '');
        caixa.classList.toggle('erro', !!conf);
        if (conf) {
          aviso(conf.mensagem, true, conf.tipo === 'sistema' ? 'sistema' : '');
          mostrarConflito(conf);
        } else {
          aviso(!ehApp && passos.length < 3 ? 'Livre: pode salvar (ou aperte mais uma letra).' : 'Livre: pode salvar.', false, 'ok');
        }
      };

      const limpar = () => { mods = []; passos = []; atual = null; desenhar(); };
      $('.at-limpar', corpo).onclick = () => { limpar(); caixa.focus(); };

      caixa.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !e.ctrlKey && !e.altKey && !e.shiftKey) return;   // Esc fecha o modal
        e.preventDefault(); e.stopPropagation();
        if (e.repeat) return;
        const mod = { Control: 'Ctrl', Meta: 'Ctrl', Alt: 'Alt', Shift: 'Shift' }[e.key];
        if (mod || e.key === 'AltGraph') {
          if (mod && !passos.length && !mods.includes(mod)) {
            mods.push(mod);
            mods.sort((a, b) => ORDEM_MODS.indexOf(a) - ORDEM_MODS.indexOf(b));
          }
          desenhar();
          return;
        }
        if (e.key === 'Backspace' && !e.ctrlKey && !e.altKey) {
          if (passos.length) passos.pop(); else mods = [];
          if (!passos.length) atual = null;
          desenhar();
          return;
        }
        if (ehApp && passos.length >= 1) {
          // Para atalhos do app (combinação única), apertar outra combinação substitui diretamente
          passos = [];
        }
        if (!ehApp && passos.length >= 3) {
          aviso('São no máximo 3 letras. Backspace apaga a última.', true);
          return;
        }
        if (!passos.length) {
          const c = combo(e);
          if (!c) { aviso('Essa tecla não serve para atalho.', true); return; }
          const partes = c.split('+'), tecla = partes.pop();
          const todos = ORDEM_MODS.filter((x) => mods.includes(x) || partes.includes(x));
          const completo = [...todos, tecla].join('+');
          if (DO_SISTEMA[completo]) {
            passos = [completo];
            mods = [];
            desenhar();
            return;
          }
          if (!todos.includes('Ctrl') && !todos.includes('Alt') && !/^F\d{1,2}$/.test(tecla)) {
            aviso('Comece apertando Ctrl ou Alt (ou uma tecla F1–F12).', true);
            return;
          }
          passos = [completo];
          mods = [];
        } else {
          const p = passoSeguinte(e, passos[0]);
          if (!p) { aviso('Essa tecla não serve para atalho.', true); return; }
          passos.push(p);
        }
        desenhar();
      });
    },
  });
  return r === undefined ? null : r;
}

// Wrapper de compatibilidade para capturar atalho de comando LaTeX
export async function capturar(cmd, comandos, atalhosApp = {}) {
  return capturarAtalho({ tipo: 'comando', id: cmd.id, rotulo: cmd.rotulo, atalho: cmd.atalho || '' }, { comandos, atalhosApp });
}
