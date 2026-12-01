// Atalhos de teclado dos comandos (3.8). Uma combinação vira texto ("Ctrl+Alt+E"), pela tecla física (e.code): a
// mesma no teclado brasileiro e no americano, com ou sem Shift. Uma combinação nova só é aceita se não colidir com:
// os atalhos do PhysicsTEX, os do editor (lidos do próprio CodeMirror), os do sistema (GNOME) e os de outros comandos.
import { $, el, esc, modal } from './ui.js';

const TECLAS = { Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Comma: ',', Period: '.',
  Slash: '/', Backslash: '\\', Backquote: '`' };

export function combo(e) {
  if (e.getModifierState?.('AltGraph')) return null;         // AltGr (ª, º, °, ¹ no ABNT) é para escrever, não atalho
  let k = null;
  if (/^Key[A-Z]$/.test(e.code)) k = e.code.slice(3);
  else if (/^Digit\d$/.test(e.code)) k = e.code.slice(5);
  else if (/^Numpad\d$/.test(e.code)) k = e.code.slice(6);
  else if (/^F\d{1,2}$/.test(e.key)) k = e.key;
  else if (TECLAS[e.code]) k = TECLAS[e.code];
  if (!k) return null;
  return `${e.ctrlKey || e.metaKey ? 'Ctrl+' : ''}${e.altKey ? 'Alt+' : ''}${e.shiftKey ? 'Shift+' : ''}${k}`;
}

// os do PhysicsTEX (o que o app.js trata) e os do editor que não vêm do CodeMirror
const DO_APP = {
  'Ctrl+S': 'salvar e compilar', 'Ctrl+P': 'abrir arquivo', 'Ctrl+Shift+P': 'buscar comandos e símbolos', 'Ctrl+Shift+F': 'buscar no projeto',
  'Ctrl+Shift+E': 'arquivos', 'Ctrl+Shift+M': 'problemas', 'Ctrl+Shift+O': 'projetos', 'Ctrl+Shift+H': 'tela inicial', 'Ctrl+B': 'barra lateral',
  'Ctrl+W': 'fechar aba', 'Ctrl+1': 'código', 'Ctrl+2': 'lado a lado', 'Ctrl+3': 'PDF', 'Ctrl+Alt+C': 'barra de comandos', 'Ctrl+G': 'página do PDF',
  'Ctrl+,': 'configurações', 'Ctrl+Q': 'fechar o PhysicsTEX', 'Ctrl+=': 'aumentar', 'Ctrl+-': 'diminuir', 'Ctrl+0': 'tamanho normal',
  'Ctrl+Alt+J': 'código → PDF', 'Ctrl+Alt+B': 'negrito (\\textbf)', 'Ctrl+Alt+I': 'itálico (\\emph)', 'Ctrl+K': 'agentes de IA', 'F11': 'tela cheia', 'Ctrl+Shift+I': 'refazer o recuo', 'Ctrl+D': 'próxima ocorrência',
  'Ctrl+/': 'comentar linhas', 'Ctrl+Alt+G': 'ir para a linha', 'Ctrl+F': 'buscar', 'Ctrl+H': 'substituir', 'Ctrl+Z': 'desfazer',
  'Ctrl+Y': 'refazer', 'Ctrl+Shift+Z': 'refazer', 'Ctrl+A': 'selecionar tudo', 'Ctrl+C': 'copiar', 'Ctrl+V': 'colar', 'Ctrl+X': 'recortar',
  'Ctrl+Shift+V': 'colar sem formatação',
};
// os do sistema: o sistema fica com eles antes do app (nunca chegariam aqui)
const EH_WIN = /Windows/i.test(navigator.userAgent);
const DO_SISTEMA = EH_WIN
  ? { 'Alt+F4': 'fechar a janela', 'Ctrl+Shift+Escape': 'gerenciador de tarefas (Windows)', 'Alt+Tab': 'trocar de janela' }
  : { 'Ctrl+Alt+T': 'abrir o terminal (GNOME)', 'Alt+F4': 'fechar a janela', 'Alt+F2': 'executar comando (GNOME)', 'Alt+F7': 'mover a janela',
      'Alt+F8': 'redimensionar a janela', 'Alt+F10': 'maximizar a janela', 'Ctrl+Alt+L': 'bloquear a tela (alguns sistemas)', 'Ctrl+Alt+D': 'mostrar a área de trabalho (alguns sistemas)' };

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
        doEditor[`${mods.has('Ctrl') ? 'Ctrl+' : ''}${mods.has('Alt') ? 'Alt+' : ''}${mods.has('Shift') ? 'Shift+' : ''}${nome}`] = 'um atalho do editor';
      }
    }
  }
  return doEditor;
}

// Um atalho pode ter até 3 letras depois do Ctrl/Alt (guardado como "Ctrl+E L"). No uso, o Ctrl/Alt fica seguro o
// tempo todo; nos passos seguintes, os modificadores do primeiro não contam (Ctrl+E Ctrl+L é o mesmo que Ctrl+E L).
export function passoSeguinte(e, primeiro) {
  const c = combo(e);
  if (!c) return null;
  const mods = (primeiro.match(/^((?:Ctrl\+|Alt\+|Shift\+)*)/) || ['', ''])[1];
  return mods && c.startsWith(mods) && c.length > mods.length ? c.slice(mods.length) : c;
}

// por que não dá (ou null): `comandos` = todos os comandos com atalho, `id` = o que está sendo editado
export function conflito(seq, comandos, id) {
  if (!seq) return 'Essa tecla não serve para atalho.';
  const c = seq.split(' ')[0];
  if (!/^(Ctrl|Alt)\+/.test(c) && !/^F\d/.test(c) && !/\+F\d/.test(c)) return 'Comece apertando Ctrl ou Alt (sozinhas, as teclas escrevem no texto).';
  if (DO_SISTEMA[c]) return `${c} já é do sistema: ${DO_SISTEMA[c]}.`;
  if (DO_APP[c]) return `${c} já é do PhysicsTEX: ${DO_APP[c]}.`;
  if (atalhosDoEditor()[c]) return `${c} já é ${atalhosDoEditor()[c]}.`;
  for (const x of comandos) {
    if (!x.atalho || x.id === id) continue;
    if (x.atalho === seq) return `${mostrar(seq)} já está no comando "${x.rotulo}".`;
    // um é o começo do outro: depois do primeiro, o app não saberia se espera a próxima tecla ou já insere
    if (x.atalho.startsWith(seq + ' ')) return `${mostrar(seq)} é o começo do atalho de "${x.rotulo}" (${mostrar(x.atalho)}).`;
    if (seq.startsWith(x.atalho + ' ')) return `${mostrar(x.atalho)} já é o atalho de "${x.rotulo}": não pode ser o começo de outro.`;
  }
  return null;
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

// a janelinha "aperte as teclas": devolve a combinação, '' (tirar o atalho) ou null (cancelou)
// Como o atalho aparece para a pessoa: "Ctrl+E L" (guardado assim) vira "Ctrl+E+L"
export function mostrar(atalho) { return String(atalho || '').replace(/ /g, '+'); }

const ORDEM_MODS = ['Ctrl', 'Alt', 'Shift'];

// A janela de gravar: as teclas são apertadas uma de cada vez (não precisa ser junto). Primeiro Ctrl ou Alt (pode
// apertar e soltar), depois até 3 letras ou números. Backspace apaga a última; "Começar de novo" limpa.
export async function capturar(cmd, comandos) {
  let atual = cmd.atalho || null, valido = !!atual;
  const corpo = el(`<div class="at-cap"><p>Com o cursor num arquivo .tex, o atalho insere <b>${esc(cmd.rotulo)}</b> onde o cursor estiver.</p>
    <p>Aperte as teclas <b>uma de cada vez</b>: primeiro <b>Ctrl</b> ou <b>Alt</b>, depois até 3 letras ou números.
    Para usar, <b>segure Ctrl (ou Alt) o tempo todo</b> e aperte as letras na mesma ordem.</p>
    <div class="at-teclas" tabindex="0">${atual ? esc(mostrar(atual)) : '…'}</div><p class="at-msg"></p>
    <button class="link at-limpar">Começar de novo</button></div>`);
  const caixa = $('.at-teclas', corpo), msg = $('.at-msg', corpo);
  const r = await modal({
    titulo: cmd.atalho ? 'Trocar o atalho' : 'Definir atalho', corpo, classe: 'at-modal',
    botoes: [{ texto: 'Cancelar', valor: null }, ...(cmd.atalho ? [{ texto: 'Tirar o atalho', valor: '' }] : []),
      { texto: 'Salvar', classe: 'primario', acao: (m) => { if (!valido) return false; m._fim(atual); return false; } }],
    aoAbrir: (m) => {
      const salvar = $('.modal-pe .primario', m);
      salvar.disabled = !valido;
      setTimeout(() => caixa.focus(), 30);
      let mods = [], passos = [];
      const aviso = (texto, erro = false) => { msg.textContent = texto; msg.classList.toggle('ok', false); caixa.classList.toggle('erro', erro); };
      const desenhar = () => {
        valido = false; salvar.disabled = true;
        if (!passos.length) {
          caixa.textContent = mods.length ? mods.join('+') + '+…' : '…';
          caixa.classList.remove('erro');
          aviso(mods.some((x) => x !== 'Shift') ? 'Agora a primeira letra.' : mods.length ? 'Falta Ctrl ou Alt.' : '');
          return;
        }
        atual = passos.join(' ');
        const erro = conflito(atual, comandos, cmd.id);
        valido = !erro; salvar.disabled = !valido;
        caixa.textContent = mostrar(atual) + (passos.length < 3 && !erro ? '…' : '');
        caixa.classList.toggle('erro', !!erro);
        msg.textContent = erro || (passos.length < 3 ? 'Livre: pode salvar (ou aperte mais uma letra).' : 'Livre: pode salvar.');
        msg.classList.toggle('ok', !erro);
      };
      const limpar = () => { mods = []; passos = []; atual = null; desenhar(); };
      $('.at-limpar', corpo).onclick = () => { limpar(); caixa.focus(); };
      caixa.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !e.ctrlKey && !e.altKey) return;              // o Esc fecha a janela
        e.preventDefault(); e.stopPropagation();
        if (e.repeat) return;
        const mod = { Control: 'Ctrl', Meta: 'Ctrl', Alt: 'Alt', Shift: 'Shift' }[e.key];
        if (mod || e.key === 'AltGraph') {                                       // um modificador sozinho
          if (mod && !passos.length && !mods.includes(mod)) { mods.push(mod); mods.sort((a, b) => ORDEM_MODS.indexOf(a) - ORDEM_MODS.indexOf(b)); }
          desenhar();
          return;
        }
        if (e.key === 'Backspace' && !e.ctrlKey && !e.altKey) {                // apaga a última tecla
          if (passos.length) passos.pop(); else mods = [];
          if (!passos.length) atual = null;
          desenhar();
          return;
        }
        if (passos.length >= 3) { aviso('São no máximo 3 letras. Backspace apaga a última.', true); return; }
        if (!passos.length) {
          const c = combo(e);
          if (!c) { aviso('Essa tecla não serve para atalho.', true); return; }
          // junta os modificadores apertados antes (soltos) com os que estão seguros agora
          const partes = c.split('+'), tecla = partes.pop();
          const todos = ORDEM_MODS.filter((x) => mods.includes(x) || partes.includes(x));
          if (!todos.includes('Ctrl') && !todos.includes('Alt') && !/^F\d/.test(tecla)) { aviso('Comece apertando Ctrl ou Alt.', true); return; }
          passos = [[...todos, tecla].join('+')];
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
