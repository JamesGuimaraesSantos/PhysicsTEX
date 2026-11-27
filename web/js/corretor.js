// Corretor ortográfico, parte 3: sublinha no editor as palavras erradas do .tex e guarda as respostas do núcleo.
import { rpc } from './ponte.js';
import { extrairPalavras } from './ortografia.js';
import { avisar } from './ui.js';

const { EditorView, StateField, StateEffect, ViewPlugin, Decoration } = window.CM;

const definirErros = StateEffect.define();
export const reverificar = StateEffect.define();
const marcaErro = Decoration.mark({ class: 'cm-ort-erro' });

// as marcas ficam no estado de cada aba (andam junto com o texto enquanto a próxima conferência não chega)
export const campoOrtografia = StateField.define({
  create: () => Decoration.none,
  update(deco, tr) {
    deco = deco.map(tr.changes);
    for (const e of tr.effects) if (e.is(definirErros)) deco = e.value;
    return deco;
  },
  provide: (f) => EditorView.decorations.from(f),
});

// Respostas do núcleo: palavra -> errada?, separadas por idioma (o idioma de cada arquivo vem do babel da raiz).
export class Corretor {
  constructor(app) {
    this.app = app;
    this.cache = new Map();       // idioma -> Map(palavra -> errada)
    this.idiomaDe = new Map();    // arquivo -> idioma
    this.avisouFalta = false;
  }

  get ligado() { return this.app.cfg.ortografia !== 'desligado'; }

  limpar() { this.cache.clear(); this.idiomaDe.clear(); }
  esquecerIdiomas() { this.idiomaDe.clear(); }

  _mapa(idioma) {
    if (!this.cache.has(idioma)) this.cache.set(idioma, new Map());
    return this.cache.get(idioma);
  }

  // palavra acrescentada ao dicionário: deixa de ser erro na hora, em todos os idiomas
  aceitar(palavra) { for (const m of this.cache.values()) m.set(palavra, false); }

  async erradas(c, palavras) {
    for (let volta = 0; volta < 3; volta++) {
      const idioma = this.idiomaDe.get(c);
      const mapa = idioma ? this._mapa(idioma) : null;
      const faltam = mapa ? palavras.filter((p) => !mapa.has(p)) : palavras;
      if (mapa && !faltam.length) return new Set(palavras.filter((p) => mapa.get(p)));
      const r = await rpc('ortografia', { c, palavras: faltam.slice(0, 50000) });
      if (!r.idioma) return new Set();                         // corretor desligado
      if (r.falta?.length) this._avisarFalta(r);
      if (r.sem_dicionario) return new Set();                  // sem dicionário instalado: nada marcado (e nada guardado)
      const m = this._mapa(r.idioma);
      const erradas = new Set(r.erradas);
      for (const p of faltam.slice(0, 50000)) m.set(p, erradas.has(p));
      this.idiomaDe.set(c, r.idioma);
      if (idioma === r.idioma) return new Set(palavras.filter((p) => m.get(p)));
      // idioma novo (ou ainda desconhecido): a próxima volta confere o que faltar nele
    }
    return new Set();
  }

  _avisarFalta(r) {
    if (this.avisouFalta) return;
    this.avisouFalta = true;
    const nomes = { pt_BR: 'português', en_US: 'inglês', en_GB: 'inglês britânico' };
    const quais = r.falta.map((d) => nomes[d] || d).join(' e ');
    avisar(`Corretor ortográfico: falta o dicionário de ${quais}. Clique para instalar.`, 'aviso', {
      tempo: 9000, clique: () => import('./config.js').then((m) => m.abrirConfiguracoes(this.app, 'dependencias')),
    });
  }

  async sugestoes(c, palavra) {
    try { return await rpc('ortografia_sugestoes', { c, palavra }); } catch { return []; }
  }

  async adicionar(palavra) {
    this.aceitar(palavra);
    await rpc('dicionario_adicionar', { palavra });
  }
}

// O plugin roda pouco depois de cada mudança: separa as palavras do texto, pergunta as que ainda não conhece e
// troca as marcas. A palavra que está sendo digitada só é marcada quando o cursor sai dela.
export function extensaoOrtografia(editor) {
  const plugin = ViewPlugin.fromClass(class {
    constructor(view) { this.view = view; this.digitando = null; this.agendar(120); }

    update(u) {
      if (u.docChanged) {
        const digitou = u.transactions.some((tr) => tr.isUserEvent('input.type') || tr.isUserEvent('delete'));
        this.digitando = digitou ? u.state.selection.main.head : null;
        this.agendar(450);
      } else if (u.selectionSet && this.digitando != null) {
        this.digitando = null;
        this.agendar(60);
      }
      if (u.transactions.some((tr) => tr.effects.some((e) => e.is(reverificar)))) this.agendar(20);
    }

    agendar(ms) { clearTimeout(this.t); this.t = setTimeout(() => this.rodar(), ms); }
    destroy() { clearTimeout(this.t); this.morto = true; }

    async rodar() {
      const v = this.view, c = editor.atual;
      const corretor = editor.app.corretor;
      const limpar = () => { if (v.state.field(campoOrtografia, false)?.size) v.dispatch({ effects: definirErros.of(Decoration.none) }); };
      if (!c || !/\.(tex|ltx)$/i.test(c) || !corretor?.ligado || editor.docs.get(c)?.estado == null) { limpar(); return; }
      const doc = v.state.doc;
      if (doc.length > 3e6) { limpar(); return; }
      const palavras = extrairPalavras(doc.toString());
      let erradas;
      try { erradas = await corretor.erradas(c, [...new Set(palavras.map((p) => p.p))]); } catch { return; }
      if (this.morto || v.state.doc !== doc || editor.atual !== c) return;   // o texto mudou: outra rodada já vem
      const cur = this.digitando;
      const marcas = [];
      for (const p of palavras) {
        if (!erradas.has(p.p)) continue;
        if (cur != null && cur >= p.de && cur <= p.ate) continue;
        marcas.push(marcaErro.range(p.de, p.ate));
      }
      v.dispatch({ effects: definirErros.of(Decoration.set(marcas)) });
    }
  });
  return [campoOrtografia, plugin];
}

// A palavra errada sob a posição `pos` (para o menu do botão direito), ou null.
export function erroEm(state, pos) {
  const deco = state.field(campoOrtografia, false);
  if (!deco || pos == null) return null;
  let achou = null;
  deco.between(Math.max(0, pos - 1), Math.min(state.doc.length, pos + 1), (de, ate) => {
    if (pos >= de && pos <= ate) { achou = { de, ate, palavra: state.sliceDoc(de, ate) }; return false; }
    return undefined;
  });
  return achou;
}
