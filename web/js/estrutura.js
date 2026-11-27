// Estrutura do documento (painel lateral): o sumário vivo do projeto inteiro, na ordem do PDF. Clique leva ao
// lugar; arrastar uma seção move o texto dela (com tudo o que tem dentro) para antes ou depois de outra, inclusive
// para outro arquivo. Embaixo, os problemas de rótulos e referências.
import { rpc } from './ponte.js';
import { $, $$, el, esc, avisar, debounce, nomeDe } from './ui.js';
import { icone } from './icones.js';

const FILTROS = [['secao', 'Seções'], ['figura', 'Figuras'], ['tabela', 'Tabelas'], ['equacao', 'Equações']];
const ROTULO_COMANDO = { part: 'Parte', chapter: 'Capítulo', section: 'Seção', subsection: 'Subseção', subsubsection: 'Subsubseção', paragraph: 'Parágrafo', subparagraph: 'Subparágrafo' };

export class Estrutura {
  constructor(app) {
    this.app = app;
    this.corpo = $('#estrutura-corpo');
    this.dados = null;
    this.recolhidos = new Set();
    try { this.filtros = { secao: true, figura: true, tabela: true, equacao: false, ...JSON.parse(localStorage.getItem('ptex-estrutura-filtros') || '{}') }; }
    catch { this.filtros = { secao: true, figura: true, tabela: true, equacao: false }; }
    this.atualizarDepois = debounce(() => { if (this.visivel()) this.atualizar(); }, 700);
  }

  visivel() { return this.app.painelAberto && this.app.painel === 'estrutura'; }

  async atualizar() {
    if (!this.app.projeto) { this.dados = null; this.desenhar(); return; }
    const ativa = this.app.abas.ativa && !this.app.abas.ativa.startsWith('::') && /\.(tex|ltx)$/i.test(this.app.abas.ativa) ? this.app.abas.ativa : null;
    try { this.dados = await rpc('estrutura', { c: ativa }); } catch (e) { this.dados = { erro: e.message }; }
    this.desenhar();
  }

  // ------------------------------------------------------------ desenho
  desenhar() {
    const c = this.corpo;
    if (!c) return;
    c.innerHTML = '';
    const d = this.dados;
    if (!this.app.projeto) { c.append(el('<div class="es-vazio">Abra um projeto para ver a estrutura do documento.</div>')); return; }
    if (!d) { c.append(el('<div class="es-vazio"><i class="as-girando"></i> Lendo o documento…</div>')); return; }
    if (d.erro) { c.append(el(`<div class="es-vazio">${esc(d.erro)}</div>`)); return; }
    const filtros = el(`<div class="es-filtros">${FILTROS.map(([t, n]) => `<button data-t="${t}" class="${this.filtros[t] ? 'ligado' : ''}">${n}</button>`).join('')}</div>`);
    $$('button', filtros).forEach((b) => { b.onclick = () => { this.filtros[b.dataset.t] = !this.filtros[b.dataset.t]; localStorage.setItem('ptex-estrutura-filtros', JSON.stringify(this.filtros)); this.desenhar(); }; });
    c.append(filtros);
    if (!d.compilado) c.append(el('<div class="es-nota">Compile (Ctrl+S) para ver os números e as páginas.</div>'));
    const nos = d.nos;
    const secoes = nos.filter((n) => n.tipo === 'secao' || n.tipo === 'quadro');
    if (!nos.length) c.append(el('<div class="es-vazio">Nenhuma seção, figura ou equação com rótulo ainda.</div>'));
    const minimo = Math.min(...secoes.map((n) => n.nivel), 9);
    const lista = el('<div class="es-lista"></div>');
    let nivelAtual = minimo - 1, oculto = null;
    this._linhas = [];
    nos.forEach((n, i) => {
      const ehSecao = n.tipo === 'secao' || n.tipo === 'quadro';
      if (ehSecao) {
        nivelAtual = n.nivel;
        if (oculto != null && n.nivel <= oculto) oculto = null;
      }
      if (oculto != null) return;
      const filtro = ehSecao ? 'secao' : n.tipo;
      const chave = n.c + ':' + n.linha;
      const recolhido = ehSecao && this.recolhidos.has(chave);
      if (recolhido) oculto = n.nivel;
      if (!this.filtros[filtro]) return;
      const nivel = ehSecao ? n.nivel - minimo : Math.max(0, nivelAtual - minimo + 1);
      let temFilhos = false;
      if (ehSecao) {
        for (let k = i + 1; k < nos.length; k++) {
          const x = nos[k], sec = x.tipo === 'secao' || x.tipo === 'quadro';
          if (sec && x.nivel <= n.nivel) break;
          if (sec || this.filtros[x.tipo]) { temFilhos = true; break; }
        }
      }
      const linha = el(`<div class="es-no es-${n.tipo}${n.estrela ? ' es-estrela' : ''}" style="--nivel:${nivel}" title="${esc(this._dica(n))}">
        <span class="es-seta">${temFilhos ? (recolhido ? '›' : '⌄') : ''}</span>${this._icone(n)}
        <span class="es-num">${esc(this._numero(n))}</span><span class="es-titulo">${esc(this._titulo(n))}</span>
        <span class="es-pag">${n.pagina ? 'p. ' + esc(n.pagina) : ''}</span></div>`);
      linha.dataset.i = i;
      if (ehSecao && !this.app.projeto.somenteLeitura) this._arrastavel(linha, n);
      $('.es-seta', linha).onclick = (e) => {
        if (!temFilhos) return;
        e.stopPropagation();
        if (this.recolhidos.has(chave)) this.recolhidos.delete(chave); else this.recolhidos.add(chave);
        this.desenhar();
      };
      linha.onclick = () => this.ir(n.c, n.linha);
      lista.append(linha);
      this._linhas.push([linha, n]);
    });
    c.append(lista);
    this._problemas(c, d.problemas || {});
    this.marcarAtual();
  }

  _icone(n) {
    const ic = { figura: 'imagem', tabela: 'tabela', equacao: 'sigma', quadro: 'tela' }[n.tipo];
    return ic ? `<span class="es-ic">${icone(ic)}</span>` : '';
  }

  _numero(n) {
    if (n.tipo === 'equacao') return n.numero ? `(${n.numero})` : '';
    if (n.tipo === 'figura') return 'Figura' + (n.numero ? ' ' + n.numero : '');
    if (n.tipo === 'tabela') return 'Tabela' + (n.numero ? ' ' + n.numero : '');
    return n.numero || '';
  }

  _titulo(n) {
    if (n.tipo === 'equacao') return n.rotulo;
    if (n.tipo === 'figura' || n.tipo === 'tabela') return n.legenda || n.rotulo || '(sem legenda)';
    return n.titulo || '(sem título)';
  }

  _dica(n) {
    const onde = `${n.c}, linha ${n.linha}`;
    if (n.tipo === 'secao') return `${ROTULO_COMANDO[n.comando] || n.comando}${n.estrela ? ' sem número' : ''} · ${onde} · arraste para mudar a ordem`;
    if (n.tipo === 'quadro') return `Quadro · ${onde} · arraste para mudar a ordem`;
    return `${n.rotulo ? n.rotulo + ' · ' : ''}${onde}`;
  }

  _problemas(c, p) {
    const grupos = [
      ['quebradas', 'Referências quebradas', 'erro', 'Um \\ref aponta para um rótulo que não existe.', (x) => `\\ref{${x.nome}}`],
      ['repetidos', 'Rótulos repetidos', 'erro', 'O mesmo \\label em mais de um lugar: o \\ref vai para um só.', (x) => `${x.nome} (${x.vezes} vezes)`],
      ['sem_citacao', 'Figuras e tabelas não citadas', 'aviso', 'Têm rótulo, mas nenhum \\ref no texto.', (x) => `${x.tipo === 'tabela' ? 'Tabela' : 'Figura'}: ${x.legenda || x.rotulo}`],
      ['sem_uso', 'Rótulos sem uso', 'info', 'Rótulos que nenhum \\ref usa (seções e equações).', (x) => x.nome],
    ];
    const caixa = el('<div class="es-problemas"></div>');
    for (const [k, titulo, nivel, dica, texto] of grupos) {
      const itens = p[k] || [];
      if (!itens.length) continue;
      const aberto = k !== 'sem_uso' && this._abertos?.[k] !== false || this._abertos?.[k] === true;
      const g = el(`<div class="es-grupo es-${nivel}${aberto ? ' aberto' : ''}"><button class="es-grupo-cab" title="${esc(dica)}"><span class="es-seta">${aberto ? '⌄' : '›'}</span>${esc(titulo)}<span class="es-conta">${itens.length}</span></button></div>`);
      $('.es-grupo-cab', g).onclick = () => { this._abertos = { ...(this._abertos || {}), [k]: !aberto }; this.desenhar(); };
      if (aberto) {
        for (const x of itens.slice(0, 200)) {
          const b = el(`<button class="es-prob" title="${esc(x.c)}, linha ${x.linha}"><span>${esc(texto(x))}</span><i>${esc(nomeDe(x.c))}:${x.linha}</i></button>`);
          b.onclick = () => this.ir(x.c, x.linha);
          g.append(b);
        }
      }
      caixa.append(g);
    }
    if (caixa.children.length) { c.append(el('<h4 class="es-sub">Problemas</h4>')); c.append(caixa); }
    else if (this.dados?.nos?.length) c.append(el('<div class="es-ok">Nenhuma referência quebrada nem rótulo repetido.</div>'));
  }

  async ir(c, linha) {
    await this.app.abrirArquivo(c, { previa: true, focar: true, linha });
    if (this.app.layout === 'lado') this.app.sincronizarParaPdf();
  }

  // a seção onde está o cursor fica marcada
  marcarAtual() {
    if (!this._linhas?.length) return;
    const cur = this.app.editor.cursor();
    let atual = null;
    if (cur) for (const [linha, n] of this._linhas) if ((n.tipo === 'secao' || n.tipo === 'quadro') && n.c === cur.c && n.linha <= cur.linha) atual = linha;
    for (const [linha] of this._linhas) linha.classList.toggle('atual', linha === atual);
  }

  // ------------------------------------------------------------ arrastar para reorganizar
  _arrastavel(linha, n) {
    linha.draggable = true;
    linha.addEventListener('dragstart', (e) => {
      this._origem = n;
      this._destino = null;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/x-ptex-secao', String(linha.dataset.i));
      linha.classList.add('arrastando');
    });
    linha.addEventListener('dragend', () => { linha.classList.remove('arrastando'); this._limparAlvo(); this._origem = null; });
    linha.addEventListener('dragover', (e) => {
      const o = this._origem;
      if (!o || o === n) return;
      const r = linha.getBoundingClientRect();
      const depois = e.clientY > r.top + r.height / 2;
      const destino = depois ? { c: n.c, linha: n.fim } : { c: n.c, linha: n.linha };
      if (destino.c === o.c && destino.linha >= o.linha && destino.linha <= o.fim) { this._limparAlvo(); this._destino = null; return; }   // dentro dela mesma
      e.preventDefault();
      this._limparAlvo();
      linha.classList.add(depois ? 'alvo-depois' : 'alvo-antes');
      this._destino = destino;
    });
    linha.addEventListener('dragleave', () => linha.classList.remove('alvo-antes', 'alvo-depois'));
    linha.addEventListener('drop', (e) => {
      e.preventDefault();
      const valido = linha.classList.contains('alvo-antes') || linha.classList.contains('alvo-depois');
      const o = this._origem, d = this._destino;
      this._limparAlvo();
      this._destino = null;
      if (o && d && valido) this.mover(o, d);
    });
  }

  _limparAlvo() { $$('.es-no.alvo-antes, .es-no.alvo-depois', this.corpo).forEach((x) => x.classList.remove('alvo-antes', 'alvo-depois')); }

  async mover(origem, destino) {
    if (this.app.editor.sujos().length) await this.app.salvar({ compilar: false });
    let arquivos;
    try {
      arquivos = await rpc('estrutura_mover', { origem: { c: origem.c, linha: origem.linha, fim: origem.fim, titulo: origem.titulo }, destino });
    } catch (e) { avisar(e.message, 'erro', { tempo: 8000 }); this.atualizar(); return; }
    if (!arquivos.length) return;
    await this._recarregar(arquivos);
    avisar(`"${origem.titulo || 'Seção'}" mudou de lugar${arquivos.length > 1 ? ' (de um arquivo para outro)' : ''}. Clique aqui para desfazer.`, 'ok', {
      tempo: 10000, clique: async () => { const a = await rpc('estrutura_desfazer').catch(() => []); await this._recarregar(a); this.app.compilar(); this.atualizar(); },
    });
    this.app.compilar();
    this.atualizar();
  }

  async _recarregar(arquivos) {
    for (const c of arquivos) {
      if (!this.app.editor.tem(c)) continue;
      const dados = await rpc('ler', { c }).catch(() => null);
      if (dados?.tipo === 'texto') this.app.editor.recarregar(c, dados.texto);
    }
    this.app.abas.render();
  }
}
