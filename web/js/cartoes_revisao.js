// Cartões de revisão LaTeX (5.0): flashcards agrupados em pastas por projeto
// ("Cartões de revisão - <nome do projeto>"). Frente: frase curta sem resposta (manual ou IA);
// Verso: código LaTeX extraído da fonte via SyncTeX, renderizado com KaTeX + macros do projeto.
import { $, el, esc, avisar, fecharModal } from './ui.js';
import { rpc } from './ponte.js';
import { katexHtml } from './previa.js';
import { estudar } from './sessao_cartoes.js';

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
  const limpo = String(tex || '').replace(/\\label\{[^}]*\}/g, '').replace(/\\(?:nonumber|notag)\b/g, '').trim();
  return limpo ? katexHtml(limpo, { display, macros }) : '';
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

// ---------------------------------------------------------------- estudar uma pasta (a sessão fica em sessao_cartoes.js)
export async function estudarPasta(app, { projeto = null, nome = 'Cartões de revisão', inicioId = null, embaralhar = false } = {}) {
  let dados;
  try {
    dados = await rpc('cartoes_revisao_listar', { projeto });
  } catch (e) { avisar(e.message, 'erro'); return; }
  const guardarResumo = (r) => { if (r?.resumo) app.cartoesRevisao = r.resumo; };
  const linhas = (c) => (c.linha_de ? ` · L${c.linha_de}${c.linha_ate && c.linha_ate !== c.linha_de ? `–${c.linha_ate}` : ''}` : '');
  await estudar(app, {
    titulo: nome,
    cartoes: dados.cartoes || [],
    embaralhar,
    inicioId,
    vazio: 'Ainda não há cartões de revisão nesta pasta. Abra a Revisão de um projeto LaTeX e use a ferramenta Cartão.',
    meta: (c) => (c.arquivo ? `<span class="cr-carta-loc" title="${esc(c.arquivo)}">${esc(c.arquivo.split('/').pop() + linhas(c))}</span>` : ''),
    frente: (c) => `<div class="cr-titulo-frente${c.titulo_estado === 'gerando' ? ' gerando' : ''}">${esc(c.titulo || 'Sem título')}</div>`,
    verso: (c) => renderizarLatexCartao(c.latex, c.macros),
    codigo: (c) => c.latex,
    textoFim: ({ feitos, errados }) => (feitos
      ? `${feitos} ${feitos === 1 ? 'cartão revisado' : 'cartões revisados'}${errados ? ` (${errados} reforçado${errados === 1 ? '' : 's'})` : ''}.`
      : 'Todos os cartões da pasta foram percorridos.'),
    responder: async (c, nota) => guardarResumo(await rpc('cartoes_revisao_responder', { id: c.id, nota }).catch(() => null)),
    acoes: [
      { id: 'tex', icone: 'externo', titulo: 'Abrir este trecho no .tex', mostrar: (c) => !!c.arquivo, acao: (c) => abrirNoProjeto(app, c) },
      {
        id: 'editar', icone: 'lapis', titulo: 'Editar capa e código LaTeX',
        acao: (c, sessao) => {
          const caixa = el(`<div class="cr-inline-edit">
            <input class="entrada cr-ie-tit" value="${esc(c.titulo || '')}" placeholder="Capa do cartão">
            <textarea class="entrada cr-ie-tex" rows="5" spellcheck="false"></textarea>
            <div class="cr-ie-pe"><button type="button" class="botao">Cancelar</button><button type="button" class="botao primario">Salvar</button></div>
          </div>`);
          $('.cr-ie-tex', caixa).value = c.latex || '';
          const [cancelar, salvar] = caixa.querySelectorAll('button');
          cancelar.onclick = () => caixa.remove();
          salvar.onclick = async () => {
            const titulo = $('.cr-ie-tit', caixa).value.trim(), latex = $('.cr-ie-tex', caixa).value.trim();
            if (!titulo || !latex) { avisar('Preencha a capa e o LaTeX.', 'aviso'); return; }
            try {
              const r = await rpc('cartoes_revisao_atualizar', { id: c.id, titulo, latex });
              guardarResumo(r);
              sessao.trocar(r.cartao);
            } catch (err) { avisar(err.message, 'erro'); }
          };
          if (sessao.editar(caixa)) $('.cr-ie-tit', caixa).focus();
        },
      },
      {
        id: 'apagar', icone: 'lixeira', titulo: 'Apagar cartão',
        acao: async (c, sessao) => {
          if (!(await sessao.confirmar('Apagar este cartão?', 'O código .tex do projeto não é alterado.', 'Apagar'))) return;
          guardarResumo(await rpc('cartoes_revisao_excluir', { id: c.id }).catch(() => null));
          sessao.tirar();
        },
      },
    ],
  });
  app.atualizarCartoesRevisao?.();
}
