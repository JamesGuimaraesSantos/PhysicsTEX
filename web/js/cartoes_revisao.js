// Cartões de revisão LaTeX (5.0): flashcards agrupados em pastas por projeto
// ("Cartões de revisão - <nome do projeto>"). Frente: frase curta sem resposta (manual ou IA);
// Verso: código LaTeX extraído da fonte via SyncTeX, renderizado com KaTeX + macros do projeto.
import { $, el, esc, avisar, confirmar, modal, fecharModal } from './ui.js';
import { rpc, ouvir } from './ponte.js';
import { icone } from './icones.js';
import { seletorAgente } from './assistente.js';
import { quando } from './estudo.js';

const MACROS_BASE = {
  '\\abs': '\\left\\lvert #1\\right\\rvert',
  '\\norm': '\\left\\lVert #1\\right\\rVert',
  '\\expval': '\\left\\langle #1\\right\\rangle',
  '\\ev': '\\left\\langle #1\\right\\rangle',
  '\\comm': '\\left[#1,#2\\right]',
  '\\acomm': '\\left\\{#1,#2\\right\\}',
  '\\dv': '\\frac{\\mathrm{d}#1}{\\mathrm{d}#2}',
  '\\pdv': '\\frac{\\partial #1}{\\partial #2}',
  '\\fdv': '\\frac{\\delta #1}{\\delta #2}',
  '\\dd': '\\mathrm{d}',
  '\\order': '\\mathcal{O}\\left(#1\\right)',
  '\\tr': '\\operatorname{tr}',
  '\\Tr': '\\operatorname{Tr}',
  '\\vb': '\\mathbf{#1}',
  '\\grad': '\\nabla',
  '\\curl': '\\nabla\\times',
  '\\ket': '\\left|#1\\right\\rangle',
  '\\bra': '\\left\\langle #1\\right|',
  '\\braket': '\\left\\langle #1\\middle|#2\\right\\rangle',
  '\\mel': '\\left\\langle #1\\middle|#2\\middle|#3\\right\\rangle',
  '\\qq': '\\quad\\text{#1}\\quad',
  '\\qty': '\\left(#1\\right)',
  '\\R': '\\mathbb{R}',
  '\\C': '\\mathbb{C}',
  '\\N': '\\mathbb{N}',
  '\\Z': '\\mathbb{Z}',
};

const ENV_MAT = new Set([
  'equation', 'equation*', 'align', 'align*', 'aligned', 'gather', 'gather*',
  'multline', 'multline*', 'eqnarray', 'eqnarray*', 'flalign', 'flalign*', 'split', 'subequations',
]);

const ENV_BLOCO = {
  theorem: 'Teorema', teorema: 'Teorema',
  lemma: 'Lema', lema: 'Lema',
  proposition: 'Proposição', proposicao: 'Proposição',
  corollary: 'Corolário', corolario: 'Corolário',
  definition: 'Definição', definicao: 'Definição',
  remark: 'Observação', observacao: 'Observação',
  example: 'Exemplo', exemplo: 'Exemplo',
  proof: 'Demonstração', demonstracao: 'Demonstração',
};

function limparComentarios(src) {
  return String(src || '').replace(/(?<!\\)%.*$/gm, '');
}

function renderKatex(tex, display, macros) {
  const limpo = String(tex || '')
    .replace(/\\label\{[^}]*\}/g, '')
    .replace(/\\(?:nonumber|notag)\b/g, '')
    .trim();
  if (!limpo) return '';
  if (!window.katex) return `<code class="cr-mat-fb">${esc(limpo)}</code>`;
  try {
    return window.katex.renderToString(limpo, {
      displayMode: !!display,
      throwOnError: false,
      output: 'html',
      strict: 'ignore',
      trust: false,
      macros: { ...MACROS_BASE, ...(macros || {}) },
    });
  } catch (e) {
    return `<code class="cr-mat-fb">${esc(limpo)}</code>`;
  }
}

function prepararEnvMat(env, corpo) {
  let c = corpo.replace(/\\label\{[^}]*\}/g, '').replace(/\\(?:nonumber|notag)\b/g, '').trim();
  if (env === 'subequations') return c;
  if (env.startsWith('align') || env.startsWith('flalign') || env.startsWith('eqnarray')) {
    if (env.startsWith('eqnarray')) c = c.replace(/&\s*=\s*&/g, '&=');
    return `\\begin{aligned}\n${c}\n\\end{aligned}`;
  }
  if (env.startsWith('gather') || env.startsWith('multline')) {
    return `\\begin{gathered}\n${c}\n\\end{gathered}`;
  }
  if (env === 'split') return `\\begin{aligned}\n${c}\n\\end{aligned}`;
  return c;
}

function formatarInline(txt, macros) {
  const formulas = [];
  let s = String(txt || '');
  // Extrai fórmulas inline \(...\) e $...$
  s = s.replace(/\\\(([\s\S]+?)\\\)|(?<![\\$])\$(?!\$)([^$\n]+?)(?<![\\$])\$/g, (_, a, b) => {
    const idx = formulas.length;
    formulas.push(renderKatex(a ?? b, false, macros));
    return `\u0001${idx}\u0001`;
  });

  // Escapa HTML restante e converte formatação básica de texto LaTeX
  s = esc(s)
    .replace(/\\textbf\{([^{}]*)\}/g, '<strong>$1</strong>')
    .replace(/\\(?:textit|emph)\{([^{}]*)\}/g, '<em>$1</em>')
    .replace(/\\texttt\{([^{}]*)\}/g, '<code>$1</code>')
    .replace(/\\underline\{([^{}]*)\}/g, '<u>$1</u>')
    .replace(/\\eqref\{([^}]*)\}/g, '<span class="cr-ref">($1)</span>')
    .replace(/\\(?:ref|cref|Cref)\{([^}]*)\}/g, '<span class="cr-ref">[$1]</span>')
    .replace(/\\cite(?:\[[^\]]*\])?\{([^}]*)\}/g, '<span class="cr-ref">[$1]</span>')
    .replace(/\\label\{[^}]*\}/g, '')
    .replace(/\\noindent\b/g, '')
    .replace(/\\\\(?:\[[^\]]*\])?/g, '<br>')
    .replace(/``/g, '“')
    .replace(/''/g, '”')
    .replace(/(?<!\\)~/g, '&nbsp;');

  return s.replace(/\u0001(\d+)\u0001/g, (_, i) => formulas[+i] || '');
}

export function renderizarLatexCartao(latex, macros = {}) {
  let src = limparComentarios(latex).trim();
  if (!src) return '<p class="cr-vazio">Sem conteúdo LaTeX.</p>';

  const blocos = [];
  const guardar = (html) => {
    const idx = blocos.length;
    blocos.push(html);
    return `\n\n\u0000${idx}\u0000\n\n`;
  };

  // 1. Ambientes de teorema/demonstração (renderiza recursivamente o interior)
  const nomesEnv = Object.keys(ENV_BLOCO).join('|');
  const rxBloco = new RegExp(`\\\\begin\\{(${nomesEnv})\\}(?:\\[([^\\]]*)\\])?([\\s\\S]*?)\\\\end\\{\\1\\}`, 'g');
  src = src.replace(rxBloco, (_, env, opt, corpo) => {
    const tit = ENV_BLOCO[env] + (opt ? ` (${esc(opt)})` : '');
    const ehDemo = env === 'proof' || env === 'demonstracao';
    return guardar(`<div class="cr-env${ehDemo ? ' cr-env-demo' : ''}"><div class="cr-env-tit">${tit}</div><div class="cr-env-corpo">${renderizarLatexCartao(corpo, macros)}</div></div>`);
  });

  // 2. Listas itemize / enumerate
  src = src.replace(/\\begin\{(itemize|enumerate)\}(?:\[[^\]]*\])?([\s\S]*?)\\end\{\1\}/g, (_, tipo, corpo) => {
    const itens = corpo.split(/\\item(?:\[[^\]]*\])?/).map((x) => x.trim()).filter(Boolean);
    const tag = tipo === 'enumerate' ? 'ol' : 'ul';
    return guardar(`<${tag} class="cr-lista">${itens.map((it) => `<li>${formatarInline(it, macros)}</li>`).join('')}</${tag}>`);
  });

  // 3. Ambientes matemáticos (equation, align, gather, multline, ...)
  const rxMatEnv = /\\begin\{(equation\*?|align\*?|aligned|gather\*?|multline\*?|eqnarray\*?|flalign\*?|split|subequations)\}([\s\S]*?)\\end\{\1\}/g;
  src = src.replace(rxMatEnv, (_, env, corpo) => {
    const tex = prepararEnvMat(env, corpo);
    return guardar(`<div class="cr-mat-bloco">${renderKatex(tex, true, macros)}</div>`);
  });

  // 4. Display math \[ ... \] e $$ ... $$
  src = src.replace(/\\\[([\s\S]+?)\\\]|\$\$([\s\S]+?)\$\$/g, (_, a, b) =>
    guardar(`<div class="cr-mat-bloco">${renderKatex(a ?? b, true, macros)}</div>`));

  // 5. Seções
  src = src.replace(/\\(section|subsection|subsubsection|paragraph)\*?\{([^{}]*)\}/g, (_, nivel, tit) => {
    const tag = nivel === 'section' ? 'h3' : nivel === 'subsection' ? 'h4' : 'h5';
    return guardar(`<${tag} class="cr-sec">${formatarInline(tit, macros)}</${tag}>`);
  });

  // 6. Parágrafos e reconstrução de blocos
  const partes = src.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const html = partes.map((par) => {
    const m = /^\u0000(\d+)\u0000$/.exec(par);
    if (m) return blocos[+m[1]];
    const comBlocos = par.replace(/\u0000(\d+)\u0000/g, (_, idx) => `</p>${blocos[+idx]}<p>`);
    return `<p>${formatarInline(comBlocos, macros)}</p>`;
  }).join('').replace(/<p>\s*<\/p>/g, '');

  return html || `<pre class="cr-cod-raw">${esc(latex)}</pre>`;
}

export async function resumo() {
  return rpc('cartoes_revisao_resumo').catch(() => ({ total: 0, hoje: 0, gerando: 0, pastas: [] }));
}

function embaralharLista(lista) {
  const a = lista.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

async function abrirNoProjeto(app, c) {
  if (!c.projeto) return;
  fecharModal();
  if (!app.projeto || app.projeto.caminho !== c.projeto) {
    await app.abrirProjeto(c.projeto);
  } else {
    app.mostrarInicio?.(false);
  }
  if (c.arquivo) {
    setTimeout(() => {
      app.abrirArquivo?.(c.arquivo, { previa: false, focar: true, linha: c.linha_de || 1 });
    }, 350);
  }
}

export async function editarCartao(app, cartao) {
  const corpo = el(`<div class="cr-edit-modal">
    <div class="campo"><label>Capa do cartão (frase de resumo, sem resposta)</label>
      <input class="entrada cr-ed-tit" value="${esc(cartao.titulo || '')}" spellcheck="true"></div>
    <div class="campo"><label>Verso (código LaTeX da fonte)</label>
      <textarea class="entrada cr-ed-tex" rows="9" spellcheck="false"></textarea></div>
  </div>`);
  const inp = $('.cr-ed-tit', corpo);
  const area = $('.cr-ed-tex', corpo);
  area.value = cartao.latex || '';
  let salvo = null;
  await modal({
    titulo: 'Editar cartão de revisão',
    corpo,
    classe: 'cr-modal-edit',
    botoes: [
      { texto: 'Cancelar', valor: false },
      {
        texto: 'Salvar alterações', classe: 'primario',
        acao: async (m) => {
          const titulo = inp.value.trim(), latex = area.value.trim();
          if (!titulo) { avisar('Escreva a frase da capa.', 'aviso'); inp.focus(); return false; }
          if (!latex) { avisar('O código LaTeX do verso não pode ficar vazio.', 'aviso'); area.focus(); return false; }
          try {
            const r = await rpc('cartoes_revisao_atualizar', { id: cartao.id, titulo, latex });
            salvo = r.cartao;
            if (r.resumo) app.cartoesRevisao = r.resumo;
            m._fim(true);
          } catch (err) { avisar(err.message, 'erro'); return false; }
          return false;
        },
      },
    ],
  });
  return salvo;
}

// ---------------------------------------------------------------- estudo / revisão de cartões (virar frente ↔ verso)
export async function estudarPasta(app, { projeto = null, nome = 'Cartões de revisão', inicioId = null, embaralhar = false } = {}) {
  let dados;
  try {
    dados = await rpc('cartoes_revisao_listar', { projeto });
  } catch (e) { avisar(e.message, 'erro'); return; }
  let lista = dados.cartoes || [];
  if (!lista.length) {
    avisar('Ainda não há cartões de revisão nesta pasta. Abra a Revisão de um projeto LaTeX e use a ferramenta Cartão.', 'info', { tempo: 6000 });
    return;
  }
  if (embaralhar) lista = embaralharLista(lista);
  let i = inicioId ? Math.max(0, lista.findIndex((c) => c.id === inicioId)) : 0;
  let virado = false, verCodigo = false, virando = false, feitos = 0, errados = 0;

  const corpo = el(`<div class="cr-estudo">
    <div class="cr-est-cab">
      <div class="cr-est-tit">
        <strong>${esc(nome)}</strong>
        <span class="cr-est-conta"></span>
      </div>
      <div class="cr-est-acoes">
        <button type="button" class="bt-mini cr-ac-shuf" title="Embaralhar cartões">${icone('atualizar')}</button>
        <button type="button" class="bt-mini cr-ac-tex" title="Abrir este trecho no .tex">${icone('externo')}</button>
        <button type="button" class="bt-mini cr-ac-edit" title="Editar capa e código LaTeX">${icone('lapis')}</button>
        <button type="button" class="bt-mini cr-ac-del" title="Apagar cartão">${icone('lixeira')}</button>
        <span class="cr-est-sep"></span>
        <button type="button" class="bt-mini cr-ac-fechar" title="Fechar (Esc)">${icone('fechar')}</button>
      </div>
    </div>
    <div class="cr-prog"><i></i></div>
    <div class="cr-deck"></div>
    <div class="cr-est-extra"></div>
    <div class="cr-est-pe"></div>
  </div>`);
  const deck = $('.cr-deck', corpo);
  const extra = $('.cr-est-extra', corpo);
  const pe = $('.cr-est-pe', corpo);

  $('.cr-ac-fechar', corpo).onclick = () => fecharModal();

  const montarFaceHtml = (c) => {
    const loc = c.arquivo ? `${c.arquivo.split('/').pop()}${c.linha_de ? ` · L${c.linha_de}${c.linha_ate && c.linha_ate !== c.linha_de ? `–${c.linha_ate}` : ''}` : ''}` : '';
    const gerando = c.titulo_estado === 'gerando';
    if (!virado) {
      return `<div class="cr-carta cr-lado-frente" title="Clique ou aperte Espaço para virar">
        <div class="cr-carta-meta">
          <span class="cr-face-rot">Capa</span>
          ${loc ? `<span class="cr-carta-loc" title="${esc(c.arquivo)}">${esc(loc)}</span>` : ''}
        </div>
        <div class="cr-frente-centro">
          <div class="cr-titulo-frente${gerando ? ' gerando' : ''}">${esc(c.titulo || 'Sem título')}</div>
        </div>
      </div>`;
    }
    return `<div class="cr-carta cr-lado-verso">
      <div class="cr-carta-meta">
        <span class="cr-face-rot verso">Verso</span>
        <span class="esp"></span>
        <button type="button" class="link cr-toggle-cod">${verCodigo ? 'Ver renderizado' : 'Código LaTeX'}</button>
        <button type="button" class="link cr-voltar-capa">↺ Capa</button>
      </div>
      <div class="cr-verso-corpo">
        ${verCodigo
          ? `<pre class="cr-cod-raw">${esc(c.latex || '')}</pre>`
          : `<div class="cr-latex-render">${renderizarLatexCartao(c.latex, c.macros)}</div>`}
      </div>
    </div>`;
  };

  const ligarEventosCarta = (c) => {
    if (!virado) {
      $('.cr-carta', deck)?.addEventListener('click', () => alternarVirada(true));
    } else {
      $('.cr-toggle-cod', deck)?.addEventListener('click', (e) => {
        e.stopPropagation();
        verCodigo = !verCodigo;
        renderizarCarta(c);
      });
      $('.cr-voltar-capa', deck)?.addEventListener('click', (e) => {
        e.stopPropagation();
        alternarVirada(false);
      });
    }
  };

  const renderizarCarta = (c) => {
    deck.innerHTML = `<div class="cr-palco">${montarFaceHtml(c)}</div>`;
    ligarEventosCarta(c);
  };

  // Virada 3D em duas metades (sem backface-visibility sobreposto: 100% imune ao bug do WebKitGTK)
  const alternarVirada = (paraVerso) => {
    const c = lista[i];
    if (!c || virando) return;
    const novo = typeof paraVerso === 'boolean' ? paraVerso : !virado;
    if (novo === virado) return;
    virando = true;
    const carta = $('.cr-carta', deck);
    if (!carta) { virado = novo; virando = false; desenhar(); return; }
    carta.classList.add('virando-sai');
    setTimeout(() => {
      virado = novo;
      renderizarCarta(c);
      desenharControles(c);
      const nova = $('.cr-carta', deck);
      if (nova) {
        nova.classList.add('virando-entra');
        requestAnimationFrame(() => requestAnimationFrame(() => nova.classList.remove('virando-entra')));
      }
      setTimeout(() => { virando = false; }, 170);
    }, 130);
  };

  const desenharControles = (c) => {
    if (!virado) {
      pe.innerHTML = `<div class="cr-nav-row">
        <button type="button" class="botao cr-ant" ${i === 0 ? 'disabled' : ''} title="Cartão anterior (←)">←</button>
        <button type="button" class="botao primario cr-virar">Virar cartão <span class="cr-atalho">Espaço</span></button>
        <button type="button" class="botao cr-prox" ${i >= lista.length - 1 ? 'disabled' : ''} title="Próximo cartão (→)">→</button>
      </div>`;
      $('.cr-virar', pe).onclick = () => alternarVirada(true);
      $('.cr-ant', pe).onclick = () => { if (i > 0) { i--; virado = false; verCodigo = false; desenhar(); } };
      $('.cr-prox', pe).onclick = () => { if (i < lista.length - 1) { i++; virado = false; verCodigo = false; desenhar(); } };
    } else {
      const [p0, p1, p2] = c.previsoes || [600, 86400, 86400];
      pe.innerHTML = `<div class="cr-notas-row">
        <button type="button" class="botao est-r0" data-n="0"><b>Não lembrei</b><span>${quando(p0)}</span></button>
        <button type="button" class="botao est-r1" data-n="1"><b>Difícil</b><span>${quando(p1)}</span></button>
        <button type="button" class="botao est-r2" data-n="2"><b>Lembrei</b><span>${quando(p2)}</span></button>
      </div>`;
      pe.querySelectorAll('[data-n]').forEach((b) => { b.onclick = () => responder(+b.dataset.n); });
    }
  };

  const desenhar = () => {
    extra.innerHTML = '';
    const c = lista[i];
    if (!c) { fim(); return; }
    $('.cr-est-conta', corpo).textContent = `${i + 1} / ${lista.length}`;
    $('.cr-prog i', corpo).style.width = `${((i + (virado ? 0.5 : 0)) / Math.max(1, lista.length)) * 100}%`;
    $('.cr-ac-tex', corpo).classList.toggle('oculto', !c.arquivo);
    $('.cr-ac-shuf', corpo).classList.toggle('oculto', lista.length < 2);
    $('.cr-ac-edit', corpo).classList.remove('oculto');
    $('.cr-ac-del', corpo).classList.remove('oculto');
    renderizarCarta(c);
    desenharControles(c);
  };

  $('.cr-ac-tex', corpo).onclick = () => {
    const c = lista[i];
    if (!c) return;
    removeEventListener('keydown', teclas, true);
    abrirNoProjeto(app, c);
  };

  $('.cr-ac-edit', corpo).onclick = () => {
    const c = lista[i];
    if (!c) return;
    if (extra.querySelector('.cr-inline-edit')) { extra.innerHTML = ''; return; }
    extra.innerHTML = '';
    const box = el(`<div class="cr-inline-edit">
      <input class="entrada cr-ie-tit" value="${esc(c.titulo || '')}" placeholder="Capa do cartão">
      <textarea class="entrada cr-ie-tex" rows="5" spellcheck="false"></textarea>
      <div class="cr-ie-pe"><button type="button" class="botao">Cancelar</button><button type="button" class="botao primario">Salvar</button></div>
    </div>`);
    $('.cr-ie-tex', box).value = c.latex || '';
    const [btCan, btSal] = box.querySelectorAll('button');
    btCan.onclick = () => { extra.innerHTML = ''; };
    btSal.onclick = async () => {
      const nt = $('.cr-ie-tit', box).value.trim(), nl = $('.cr-ie-tex', box).value.trim();
      if (!nt || !nl) { avisar('Preencha capa e LaTeX.', 'aviso'); return; }
      try {
        const r = await rpc('cartoes_revisao_atualizar', { id: c.id, titulo: nt, latex: nl });
        lista[i] = r.cartao;
        if (r.resumo) app.cartoesRevisao = r.resumo;
        desenhar();
      } catch (err) { avisar(err.message, 'erro'); }
    };
    extra.append(box);
    $('.cr-ie-tit', box).focus();
  };

  $('.cr-ac-del', corpo).onclick = () => {
    const c = lista[i];
    if (!c) return;
    extra.innerHTML = '';
    const box = el('<div class="est-confirma"><b>Apagar este cartão?</b><span>O código .tex do projeto não é alterado.</span><div><button type="button" class="botao">Cancelar</button><button type="button" class="botao perigo">Apagar</button></div></div>');
    const [nao, sim] = box.querySelectorAll('button');
    nao.onclick = () => { extra.innerHTML = ''; };
    sim.onclick = async () => {
      extra.innerHTML = '';
      const r = await rpc('cartoes_revisao_excluir', { id: c.id }).catch(() => null);
      if (r?.resumo) app.cartoesRevisao = r.resumo;
      lista.splice(i, 1);
      if (i >= lista.length) i = Math.max(0, lista.length - 1);
      virado = false; verCodigo = false;
      if (!lista.length) fim(); else desenhar();
    };
    extra.append(box);
  };

  const responder = async (nota) => {
    const c = lista[i];
    const r = await rpc('cartoes_revisao_responder', { id: c.id, nota }).catch(() => null);
    if (r?.resumo) app.cartoesRevisao = r.resumo;
    feitos++;
    if (nota === 0) { errados++; lista.push({ ...c, previsoes: [600, 86400, 86400] }); }
    i++;
    virado = false;
    verCodigo = false;
    desenhar();
  };

  const fim = () => {
    removeEventListener('keydown', teclas, true);
    $('.cr-prog i', corpo).style.width = '100%';
    $('.cr-est-conta', corpo).textContent = 'Concluído';
    $('.cr-ac-tex', corpo).classList.add('oculto');
    $('.cr-ac-edit', corpo).classList.add('oculto');
    $('.cr-ac-del', corpo).classList.add('oculto');
    extra.innerHTML = '';
    deck.innerHTML = `<div class="cr-fim">${icone('ok')}<h3>Sessão concluída!</h3>
      <p>${feitos ? `${feitos} cartão${feitos === 1 ? '' : 'ões'} revisado${feitos === 1 ? '' : 's'}${errados ? ` (${errados} reforçado${errados === 1 ? '' : 's'})` : ''}.` : 'Todos os cartões da pasta foram percorridos.'}</p></div>`;
    pe.innerHTML = '<div class="cr-nav-row"><button type="button" class="botao cr-repetir">Estudar de novo</button><button type="button" class="botao primario cr-fechar">Fechar</button></div>';
    $('.cr-repetir', pe).onclick = () => { i = 0; feitos = 0; errados = 0; virado = false; verCodigo = false; addEventListener('keydown', teclas, true); desenhar(); };
    $('.cr-fechar', pe).onclick = () => fecharModal();
  };

  $('.cr-ac-shuf', corpo).onclick = () => {
    lista = embaralharLista(lista);
    i = 0; virado = false; verCodigo = false;
    avisar('Cartões embaralhados.', 'info', 2000);
    desenhar();
  };

  const teclas = (e) => {
    if (!document.body.contains(corpo) || e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.target.closest?.('input, textarea')) return;
    if (!virado && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); e.stopPropagation(); if (lista[i]) alternarVirada(true); return; }
    if (virado && e.key === ' ') { e.preventDefault(); e.stopPropagation(); alternarVirada(false); return; }
    if (!virado && e.key === 'ArrowLeft' && i > 0) { e.preventDefault(); i--; verCodigo = false; desenhar(); return; }
    if (!virado && e.key === 'ArrowRight' && i < lista.length - 1) { e.preventDefault(); i++; verCodigo = false; desenhar(); return; }
    if (virado && ['1', '2', '3'].includes(e.key)) { e.preventDefault(); e.stopPropagation(); responder(+e.key - 1); }
  };
  addEventListener('keydown', teclas, true);
  desenhar();
  await modal({ titulo: '', corpo, classe: 'cr-estudo-modal', fecharFora: true });
  removeEventListener('keydown', teclas, true);
  app.atualizarCartoesRevisao?.();
}

// ---------------------------------------------------------------- navegador da pasta "Cartões de revisão - <Projeto>"
export async function abrirPasta(app, pasta) {
  let dados;
  try {
    dados = await rpc('cartoes_revisao_listar', { projeto: pasta.projeto });
  } catch (e) { avisar(e.message, 'erro'); return; }
  let cartoes = dados.cartoes || [];
  let filtro = '';

  const corpo = el(`<div class="cr-pasta-modal">
    <div class="cr-pasta-topo">
      <input class="entrada cr-pasta-busca" placeholder="Buscar por capa ou código LaTeX…" spellcheck="false">
      <button type="button" class="botao" data-a="embaralhar" title="Estudar os cartões em ordem aleatória">${icone('atualizar')}Embaralhar</button>
      <button type="button" class="botao primario" data-a="estudar">${icone('estrela')}Estudar pasta</button>
    </div>
    <div class="cr-pasta-ag"></div>
    <div class="cr-pasta-lista"></div>
    <div class="cr-pasta-pe">
      <span class="cr-pasta-cont"></span>
      <span class="esp"></span>
      <button type="button" class="link perigo" data-a="apagar-pasta">${icone('lixeira')}Apagar toda esta pasta</button>
    </div>
  </div>`);
  if (app.assistente) $('.cr-pasta-ag', corpo).append(seletorAgente(app, { rotulo: 'IA para títulos:', comModelo: true }));
  const listaEl = $('.cr-pasta-lista', corpo);
  const contEl = $('.cr-pasta-cont', corpo);

  const desenhar = () => {
    const f = filtro.trim().toLowerCase();
    const vis = cartoes.filter((c) => !f || [c.titulo, c.latex, c.arquivo].some((s) => (s || '').toLowerCase().includes(f)));
    contEl.textContent = `${cartoes.length} ${cartoes.length === 1 ? 'cartão' : 'cartões'} nesta pasta`;
    $('[data-a=estudar]', corpo).disabled = !cartoes.length;
    $('[data-a=embaralhar]', corpo).disabled = !cartoes.length;
    listaEl.innerHTML = '';
    if (!vis.length) {
      listaEl.append(el(`<div class="dic-vazio">${cartoes.length ? 'Nenhum cartão encontrado para essa busca.' : 'Esta pasta está vazia.'}</div>`));
      return;
    }
    for (const c of vis) {
      const loc = c.arquivo ? `${c.arquivo}${c.linha_de ? ` · L${c.linha_de}${c.linha_ate && c.linha_ate !== c.linha_de ? `–${c.linha_ate}` : ''}` : ''}` : '';
      const gerando = c.titulo_estado === 'gerando';
      const item = el(`<div class="cr-item" data-id="${c.id}">
        <div class="cr-item-cab">
          <div class="cr-item-tit${gerando ? ' gerando' : ''}">${gerando ? '<span class="as-girando"></span>' : ''}${esc(c.titulo || 'Sem título')}</div>
          <div class="cr-item-acoes">
            <button type="button" class="bt-mini cr-it-estudar" title="Estudar a partir deste cartão">${icone('estrela')}</button>
            <button type="button" class="bt-mini cr-it-ia" title="Regenerar frase da capa com a IA escolhida acima">${icone('assistente')}</button>
            <button type="button" class="bt-mini cr-it-edit" title="Editar capa e código LaTeX">${icone('lapis')}</button>
            ${c.arquivo ? `<button type="button" class="bt-mini cr-it-tex" title="Abrir este trecho no código .tex">${icone('externo')}</button>` : ''}
            <button type="button" class="bt-mini cr-it-del" title="Apagar cartão">${icone('lixeira')}</button>
          </div>
        </div>
        ${loc ? `<div class="cr-item-meta">${esc(loc)}</div>` : ''}
        <details class="cr-item-verso">
          <summary>Ver verso (trecho marcado)</summary>
          <div class="cr-latex-render cr-item-render">${renderizarLatexCartao(c.latex, c.macros)}</div>
        </details>
      </div>`);
      $('.cr-it-estudar', item).onclick = () => {
        fecharModal();
        estudarPasta(app, { projeto: pasta.projeto, nome: pasta.nome, inicioId: c.id });
      };
      $('.cr-it-ia', item).onclick = async () => {
        const agId = app.assistente?.agente || undefined;
        try {
          const r = await rpc('cartoes_revisao_regenerar_titulo', { id: c.id, agente: agId });
          const idx = cartoes.findIndex((x) => x.id === c.id);
          if (idx >= 0) cartoes[idx] = r.cartao;
          desenhar();
          avisar(`Regenerando frase da capa com ${app.assistente?.nome || 'IA'}…`, 'info', 2800);
        } catch (err) { avisar(err.message, 'erro'); }
      };
      $('.cr-it-edit', item).onclick = async () => {
        fecharModal();
        await editarCartao(app, c);
        abrirPasta(app, pasta);
      };
      $('.cr-it-tex', item)?.addEventListener('click', () => abrirNoProjeto(app, c));
      $('.cr-it-del', item).onclick = async () => {
        try {
          const r = await rpc('cartoes_revisao_excluir', { id: c.id });
          cartoes = cartoes.filter((x) => x.id !== c.id);
          if (r.resumo) app.cartoesRevisao = r.resumo;
          desenhar();
          avisar('Cartão apagado.', 'ok', 2200);
        } catch (err) { avisar(err.message, 'erro'); }
      };
      listaEl.append(item);
    }
  };

  $('.cr-pasta-busca', corpo).addEventListener('input', (e) => { filtro = e.target.value; desenhar(); });
  $('[data-a=estudar]', corpo).onclick = () => { fecharModal(); estudarPasta(app, { projeto: pasta.projeto, nome: pasta.nome }); };
  $('[data-a=embaralhar]', corpo).onclick = () => { fecharModal(); estudarPasta(app, { projeto: pasta.projeto, nome: pasta.nome, embaralhar: true }); };
  $('[data-a=apagar-pasta]', corpo).onclick = async () => {
    const ok = await confirmar(`Apagar "${pasta.nome}"?`, `Todos os ${cartoes.length} cartões desta pasta serão removidos (os arquivos .tex do projeto não mudam).`, { sim: 'Apagar pasta', perigo: true });
    if (!ok) return;
    try {
      const r = await rpc('cartoes_revisao_excluir_pasta', { projeto: pasta.projeto });
      if (r.resumo) app.cartoesRevisao = r.resumo;
      avisar('Pasta de cartões apagada.', 'ok', 2800);
      app.atualizarCartoesRevisao?.();
    } catch (err) { avisar(err.message, 'erro'); }
  };

  // Atualiza ao vivo se algum título em segundo plano terminar enquanto a pasta está aberta
  let ativo = true;
  ouvir('cartoes_revisao', (ev) => {
    if (!ativo || !document.body.contains(corpo)) return;
    if (ev.cartao && ev.cartao.projeto === pasta.projeto) {
      const idx = cartoes.findIndex((x) => x.id === ev.cartao.id);
      if (idx >= 0) cartoes[idx] = ev.cartao;
      else cartoes.unshift(ev.cartao);
      desenhar();
    }
  });

  desenhar();
  await modal({ titulo: pasta.nome, corpo, classe: 'cr-pasta-dialog', botoes: [{ texto: 'Fechar', valor: true }] });
  ativo = false;
  app.atualizarCartoesRevisao?.();
}
