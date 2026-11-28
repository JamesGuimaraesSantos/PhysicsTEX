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
  'Ctrl+Alt+J': 'código → PDF', 'Ctrl+K': 'agentes de IA', 'F11': 'tela cheia', 'Ctrl+Shift+I': 'refazer o recuo', 'Ctrl+D': 'próxima ocorrência',
  'Ctrl+/': 'comentar linhas', 'Ctrl+Alt+G': 'ir para a linha', 'Ctrl+F': 'buscar', 'Ctrl+H': 'substituir', 'Ctrl+Z': 'desfazer',
  'Ctrl+Y': 'refazer', 'Ctrl+Shift+Z': 'refazer', 'Ctrl+A': 'selecionar tudo', 'Ctrl+C': 'copiar', 'Ctrl+V': 'colar', 'Ctrl+X': 'recortar',
  'Ctrl+Shift+V': 'colar sem formatação',
};
// os do sistema: o GNOME fica com eles antes do app (nunca chegariam aqui)
const DO_SISTEMA = { 'Ctrl+Alt+T': 'abrir o terminal (GNOME)', 'Alt+F4': 'fechar a janela', 'Alt+F2': 'executar comando (GNOME)', 'Alt+F7': 'mover a janela',
  'Alt+F8': 'redimensionar a janela', 'Alt+F10': 'maximizar a janela', 'Ctrl+Alt+L': 'bloquear a tela (alguns sistemas)', 'Ctrl+Alt+D': 'mostrar a área de trabalho (alguns sistemas)' };

let doEditor = null;
function atalhosDoEditor() {
  if (doEditor) return doEditor;
  doEditor = {};
  const CM = window.CM;
  const listas = CM ? [CM.closeBracketsKeymap, CM.defaultKeymap, CM.searchKeymap, CM.historyKeymap, CM.foldKeymap, CM.lintKeymap] : [];
  for (const lista of listas) {
    for (const b of lista || []) {
      for (const tecla of [b.key, b.linux].filter(Boolean)) {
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

// por que não dá (ou null): `comandos` = todos os comandos com atalho, `id` = o que está sendo editado
export function conflito(c, comandos, id) {
  if (!c) return 'Essa tecla não serve para atalho.';
  if (!/^(Ctrl|Alt)\+/.test(c) && !/^F\d/.test(c) && !/\+F\d/.test(c)) return 'Use Ctrl ou Alt na combinação (sozinhas, as teclas escrevem no texto).';
  if (DO_SISTEMA[c]) return `${c} já é do sistema: ${DO_SISTEMA[c]}.`;
  if (DO_APP[c]) return `${c} já é do PhysicsTEX: ${DO_APP[c]}.`;
  if (atalhosDoEditor()[c]) return `${c} já é ${atalhosDoEditor()[c]}.`;
  const outro = comandos.find((x) => x.atalho === c && x.id !== id);
  if (outro) return `${c} já está no comando "${outro.rotulo}".`;
  return null;
}

// a janelinha "aperte as teclas": devolve a combinação, '' (tirar o atalho) ou null (cancelou)
export async function capturar(cmd, comandos) {
  let atual = cmd.atalho || null, valido = !!atual;
  const corpo = el(`<div class="at-cap"><p>Com o cursor num arquivo .tex, o atalho insere <b>${esc(cmd.rotulo)}</b> onde o cursor estiver.
    Aperte a combinação (com Ctrl ou Alt):</p><div class="at-teclas" tabindex="0">${atual ? esc(atual) : '…'}</div><p class="at-msg"></p></div>`);
  const caixa = $('.at-teclas', corpo), msg = $('.at-msg', corpo);
  const r = await modal({
    titulo: cmd.atalho ? 'Trocar o atalho' : 'Definir atalho', corpo, classe: 'at-modal',
    botoes: [{ texto: 'Cancelar', valor: null }, ...(cmd.atalho ? [{ texto: 'Tirar o atalho', valor: '' }] : []),
      { texto: 'Salvar', classe: 'primario', acao: (m) => { if (!valido) return false; m._fim(atual); return false; } }],
    aoAbrir: (m) => {
      const salvar = $('.modal-pe .primario', m);
      salvar.disabled = !valido;
      setTimeout(() => caixa.focus(), 30);
      caixa.addEventListener('keydown', (e) => {
        if (['Control', 'Alt', 'Shift', 'Meta', 'AltGraph'].includes(e.key)) return;
        if (e.key === 'Escape' && !e.ctrlKey && !e.altKey) return;              // o Esc fecha a janela
        e.preventDefault(); e.stopPropagation();
        const c = combo(e), erro = conflito(c, comandos, cmd.id);
        atual = c; valido = !erro;
        caixa.textContent = c || '?';
        caixa.classList.toggle('erro', !!erro);
        msg.textContent = erro || 'Livre: pode salvar.';
        msg.classList.toggle('ok', !erro);
        salvar.disabled = !valido;
      });
    },
  });
  return r === undefined ? null : r;
}
