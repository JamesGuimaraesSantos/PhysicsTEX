// Painéis laterais: projetos, problemas e busca; abrir arquivo rápido (Ctrl+P).
import { icone, iconeArquivo, iconePasta, LOGO } from './icones.js';
import { $, $$, el, esc, menu, haQuanto, avisar, nomeDe, pastaDe, debounce } from './ui.js';
import { rpc } from './ponte.js';

const casa = (c) => c.replace(/^\/home\/[^/]+/, '~');

// ---------------------------------------------------------------- projetos
export function desenharProjetos(app) {
  const lista = $('#lista-projetos');
  lista.innerHTML = '';
  if (!app.projetos.length) {
    lista.append(el('<div class="vazio-vista">Nenhum projeto ainda. Abra uma pasta com seus arquivos .tex ou crie um projeto novo.</div>'));
  }
  for (const p of app.projetos) {
    const item = el(`<div class="item-projeto${p.caminho === app.projeto?.caminho ? ' atual' : ''}${p.existe ? '' : ' sumiu'}" title="${esc(p.caminho)}">
      <div class="mini">${p.tem_pdf ? `<img loading="lazy" alt="" src="miniatura?p=${encodeURIComponent(p.caminho)}&v=${p.pdf_mtime}">` : iconeArquivo('x.tex')}</div>
      <div class="txt"><div class="nome">${esc(p.nome)}</div><div class="caminho">${esc(casa(p.caminho))}</div></div>
      <button class="bt-mini remover" title="Tirar da lista (não apaga nada)">${icone('fechar')}</button>
    </div>`);
    item.addEventListener('click', (e) => {
      if (e.target.closest('.remover')) return;
      if (!p.existe) { avisar('A pasta não existe mais: ' + p.caminho, 'erro'); return; }
      app.abrirProjeto(p.caminho);
    });
    $('.remover', item).addEventListener('click', async () => { app.projetos = await rpc('remover_projeto', { caminho: p.caminho }); desenharProjetos(app); desenharBoasVindas(app); });
    item.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      menu(e.clientX, e.clientY, [
        { texto: 'Abrir', icone: 'pastaAbrir', acao: () => app.abrirProjeto(p.caminho) },
        { texto: 'Mostrar na pasta', icone: 'externo', acao: () => rpc('mostrar_na_pasta', { c: p.caminho }) },
        { texto: 'Copiar caminho', icone: 'copiar', acao: () => navigator.clipboard?.writeText(p.caminho) },
        '-',
        { texto: 'Tirar da lista', icone: 'fechar', acao: async () => { app.projetos = await rpc('remover_projeto', { caminho: p.caminho }); desenharProjetos(app); desenharBoasVindas(app); } },
      ]);
    });
    lista.append(item);
  }
}

export function desenharBoasVindas(app) {
  const bv = $('#boas-vindas');
  bv.classList.toggle('oculto', !!app.projeto);
  if (app.projeto) return;
  bv.innerHTML = `<div class="bv-conteudo">
    <div class="bv-topo">${LOGO}<div><h1>Lousa</h1><p>Escreva LaTeX com o PDF ao lado. Salve e veja o resultado.</p></div></div>
    <div class="bv-acoes">
      <button class="botao primario" data-a="abrir">${icone('pastaAbrir')}Abrir pasta</button>
      <button class="botao" data-a="novo">${icone('mais')}Novo projeto</button>
      <button class="botao" data-a="varios">${icone('projetos')}Adicionar pasta com vários projetos</button>
    </div>
    ${app.projetos.length ? '<h3 class="bv-titulo">Projetos</h3><div class="grade-projetos"></div>' : ''}
  </div>`;
  $('[data-a=abrir]', bv).onclick = () => app.abrirPasta();
  $('[data-a=novo]', bv).onclick = () => app.novoProjeto();
  $('[data-a=varios]', bv).onclick = () => app.adicionarVarios();
  const grade = $('.grade-projetos', bv);
  for (const p of app.projetos) {
    const c = el(`<button class="cartao-projeto" title="${esc(p.caminho)}">
      <div class="capa">${p.tem_pdf ? `<img loading="lazy" alt="" src="miniatura?p=${encodeURIComponent(p.caminho)}&v=${p.pdf_mtime}">` : iconePasta(p.nome, false)}</div>
      <div class="info"><div class="nome">${esc(p.nome)}</div><div class="quando">${p.existe ? haQuanto(p.aberto_em) : 'pasta não encontrada'}</div></div>
    </button>`);
    c.onclick = () => p.existe ? app.abrirProjeto(p.caminho) : avisar('A pasta não existe mais.', 'erro');
    grade.append(c);
  }
}

// ---------------------------------------------------------------- problemas
const filtros = { erro: true, aviso: true, caixa: true };

export function desenharProblemas(app) {
  const corpo = $('#lista-problemas');
  const todos = app.problemas || [];
  const n = { erro: 0, aviso: 0, caixa: 0 };
  todos.forEach((p) => n[p.tipo]++);
  const est = app.estadoCompilacao;
  const nomes = { erro: ['erro', 'erros'], aviso: ['aviso', 'avisos'], caixa: ['caixa', 'caixas'] };
  corpo.innerHTML = '';
  if (est) {
    const tempo = est.duracao != null ? ` · ${String(est.duracao).replace('.', ',')} s` : '';
    const txt = {
      iniciada: ['Compilando…', est.motor || ''], rodando: ['Compilando…', `${est.etapa || ''}${est.passagem > 1 ? ` (${est.passagem}ª passagem)` : ''}`],
      ok: ['PDF atualizado', `${est.raiz}${tempo}`], erro: ['A compilação tem erros', `${est.raiz}${tempo} · o PDF mostrado é o da última compilação boa`],
      cancelada: ['Compilação interrompida', ''],
    }[est.estado] || ['', ''];
    corpo.append(el(`<div class="estado-comp ${est.estado}">${icone(est.estado === 'ok' ? 'ok' : est.estado === 'erro' ? 'erro' : 'compilar')}
      <div><div>${txt[0]}</div><div class="sub">${esc(txt[1])}</div></div></div>`));
  }
  const chips = el('<div class="prob-resumo"></div>');
  for (const tipo of ['erro', 'aviso', 'caixa']) {
    if (!n[tipo] && tipo === 'caixa') continue;
    const ch = el(`<button class="chip ${tipo}${filtros[tipo] ? ' ligado' : ''}">${icone(tipo === 'caixa' ? 'info' : tipo)}${n[tipo]} ${nomes[tipo][n[tipo] === 1 ? 0 : 1]}</button>`);
    ch.onclick = () => { filtros[tipo] = !filtros[tipo]; desenharProblemas(app); };
    chips.append(ch);
  }
  const saida = el(`<button class="chip" title="Ver o registro (.log) completo da compilação">${icone('registro')}Registro</button>`);
  saida.onclick = () => app.abrirRegistro();
  chips.append(saida);
  corpo.append(chips);

  const visiveis = todos.filter((p) => filtros[p.tipo]);
  if (!todos.length) {
    corpo.append(el(`<div class="vazio-vista">${est ? 'Nenhum problema na última compilação.' : 'Os erros e avisos aparecem aqui depois de compilar (Ctrl+S).'}</div>`));
    return;
  }
  const grupos = new Map();
  for (const p of visiveis) {
    const k = p.arquivo || '(geral)';
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k).push(p);
  }
  for (const [arq, lista] of grupos) {
    const g = el(`<div class="prob-grupo"><div class="prob-arquivo">${arq === '(geral)' ? icone('registro') : iconeArquivo(nomeDe(arq))}<span>${esc(arq === '(geral)' ? 'Geral' : arq)}</span><span class="qtd">${lista.length}</span></div></div>`);
    for (const p of lista) {
      const trecho = p.trecho ? esc(p.trecho).replace(' ⟨aqui⟩ ', '<b>⏵</b>') : '';
      const it = el(`<div class="prob ${p.tipo}">${icone(p.tipo === 'caixa' ? 'info' : p.tipo)}<div class="corpo">
        <div class="msg">${esc(p.mensagem)}</div>
        ${p.dica ? `<div class="dica-prob">${esc(p.dica)}</div>` : ''}
        ${trecho ? `<div class="trecho">${trecho}</div>` : ''}
        ${p.linha ? `<div class="onde">${p.externo ? esc(p.arquivo) + ' · ' : ''}linha ${p.linha}</div>` : ''}
      </div></div>`);
      if (p.arquivo && !p.externo) it.onclick = () => app.irParaProblema(p);
      g.append(it);
    }
    corpo.append(g);
  }
}

// ---------------------------------------------------------------- busca
export function iniciarBusca(app) {
  const inp = $('#busca-texto');
  const opc = { maiusculas: false, regex: false };
  const rodar = debounce(async () => {
    const texto = inp.value;
    const res = $('#busca-resultados');
    if (!texto || !app.projeto) { res.innerHTML = ''; return; }
    let achados;
    try { achados = await rpc('buscar', { texto, ...opc }); } catch (e) { res.innerHTML = `<div class="vazio-vista">${esc(e.message)}</div>`; return; }
    if (inp.value !== texto) return;
    res.innerHTML = '';
    const grupos = new Map();
    for (const a of achados) { if (!grupos.has(a.c)) grupos.set(a.c, []); grupos.get(a.c).push(a); }
    res.append(el(`<div class="busca-resumo">${achados.length ? `${achados.length}${achados.length >= 2000 ? '+' : ''} resultado${achados.length === 1 ? '' : 's'} em ${grupos.size} arquivo${grupos.size === 1 ? '' : 's'}` : 'Nada encontrado.'}</div>`));
    for (const [c, lista] of grupos) {
      const cab = el(`<div class="res-arquivo">${iconeArquivo(nomeDe(c))}<span>${esc(nomeDe(c))}</span><span style="color:var(--texto-3);font-weight:400;font-size:11px">${esc(pastaDe(c))}</span><span class="qtd">${lista.length}</span></div>`);
      res.append(cab);
      for (const a of lista.slice(0, 200)) {
        const ini = Math.max(0, a.col - 30);
        const linha = (ini ? '…' : '') + esc(a.texto.slice(ini, a.col)) + '<mark>' + esc(a.texto.slice(a.col, a.fim)) + '</mark>' + esc(a.texto.slice(a.fim, a.fim + 80));
        const r = el(`<div class="res"><span class="n">${a.linha}</span>${linha.replace(/^\s+/, '')}</div>`);
        r.onclick = () => app.abrirArquivo(c, { previa: true, focar: true, selecao: { linha: a.linha, de: a.col, ate: a.fim } });
        res.append(r);
      }
    }
  }, 220);
  inp.addEventListener('input', rodar);
  $('#busca-maiusculas').onclick = (e) => { opc.maiusculas = !opc.maiusculas; e.currentTarget.classList.toggle('ligado', opc.maiusculas); rodar(); };
  $('#busca-regex').onclick = (e) => { opc.regex = !opc.regex; e.currentTarget.classList.toggle('ligado', opc.regex); rodar(); };
  return { focar: (texto) => { if (texto) inp.value = texto; inp.focus(); inp.select(); rodar(); } };
}

// ---------------------------------------------------------------- abrir rápido (Ctrl+P)
function pontuar(alvo, consulta) {
  const a = alvo.toLowerCase(), q = consulta.toLowerCase();
  let i = 0, pts = 0, seguidos = 0;
  const marcas = [];
  for (let j = 0; j < a.length && i < q.length; j++) {
    if (a[j] === q[i]) { marcas.push(j); seguidos++; pts += 1 + seguidos * 2 + (j === 0 || '/_-. '.includes(a[j - 1]) ? 4 : 0); i++; } else seguidos = 0;
  }
  if (i < q.length) return null;
  const nome = a.slice(a.lastIndexOf('/') + 1);
  if (nome.includes(q)) pts += 20;
  return { pts: pts - a.length * 0.05, marcas };
}

export function abrirRapido(app) {
  const pal = $('#paleta');
  pal.innerHTML = '<div class="paleta-caixa"><input placeholder="Abrir arquivo do projeto…" spellcheck="false"><div class="paleta-lista"></div></div>';
  pal.classList.add('aberta');
  const inp = $('input', pal), lista = $('.paleta-lista', pal);
  const arquivos = app.arvore.todos();
  let itens = [], foco = 0;
  const fechar = () => { pal.classList.remove('aberta'); pal.innerHTML = ''; app.editor.focar(); };
  const desenhar = () => {
    const q = inp.value.trim();
    if (!q) itens = [...app.abas.lista.map((a) => a.c).filter((c) => !c.startsWith('::')), ...arquivos.filter((c) => !app.abas.lista.some((a) => a.c === c))].map((c) => ({ c, marcas: [] }));
    else itens = arquivos.map((c) => ({ c, ...pontuar(c, q) })).filter((x) => x.pts != null).sort((a, b) => b.pts - a.pts);
    itens = itens.slice(0, 60);
    foco = Math.min(foco, Math.max(0, itens.length - 1));
    lista.innerHTML = '';
    itens.forEach((it, k) => {
      const nome = nomeDe(it.c), base = it.c.length - nome.length;
      const marc = new Set(it.marcas);
      let html = '';
      for (let j = 0; j < nome.length; j++) html += marc.has(base + j) ? `<b>${esc(nome[j])}</b>` : esc(nome[j]);
      const linha = el(`<div class="paleta-item${k === foco ? ' foco' : ''}">${iconeArquivo(nome)}<span>${html}</span><span class="dir">${esc(pastaDe(it.c))}</span></div>`);
      linha.onmousedown = (e) => { e.preventDefault(); fechar(); app.abrirArquivo(it.c, { previa: false, focar: true }); };
      lista.append(linha);
    });
    $('.paleta-item.foco', lista)?.scrollIntoView({ block: 'nearest' });
  };
  inp.addEventListener('input', () => { foco = 0; desenhar(); });
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { foco = Math.min(itens.length - 1, foco + 1); desenhar(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { foco = Math.max(0, foco - 1); desenhar(); e.preventDefault(); }
    else if (e.key === 'Enter') { const it = itens[foco]; fechar(); if (it) app.abrirArquivo(it.c, { previa: false, focar: true }); e.preventDefault(); }
    else if (e.key === 'Escape') { fechar(); e.preventDefault(); }
    e.stopPropagation();
  });
  pal.addEventListener('mousedown', (e) => { if (e.target === pal) fechar(); });
  desenhar();
  inp.focus();
}
