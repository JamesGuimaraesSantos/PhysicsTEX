// Meu formulário (3.13): as equações que a pessoa guarda para reusar em todos os projetos. Botão direito numa
// fórmula → "Guardar no formulário…"; a lupa (Ctrl+Shift+P) acha pelo nome, pelo assunto ou pelo LaTeX; e cada uma
// pode também virar um comando da barra (Universais, um assunto ou Deste projeto).
import { $, $$, el, esc, avisar, confirmar, modal } from './ui.js';
import { rpc } from './ponte.js';
import { icone } from './icones.js';
import { acharFormula, fonteDe, expandirPhysics, macrosDe } from './previa.js';

export function desenhar(latex, bloco = true) {
  try { return window.katex.renderToString(expandirPhysics(latex), { displayMode: bloco, throwOnError: false, output: 'html', strict: 'ignore', trust: false, macros: macrosDe() }); }
  catch { return `<code>${esc(latex)}</code>`; }
}

export async function carregar(app) {
  app.formulario = await rpc('formulario').catch(() => []);
  return app.formulario;
}

// a fórmula em volta do cursor (ou o texto selecionado), pronta para guardar
export function formulaNoCursor(app) {
  const v = app.editor?.view;
  if (!v || !/\.(tex|sty|cls|ltx)$/i.test(app.editor.atual || '')) return null;
  const sel = v.state.selection.main;
  if (!sel.empty) {
    // um trecho selecionado só vale se for uma fórmula: com os delimitadores ($…$, \[…\]) ou dentro de uma
    const bruto = v.state.sliceDoc(sel.from, sel.to).trim();
    const delimitada = /^(\$\$?|\\\[|\\\()[\s\S]+(\$\$?|\\\]|\\\))$/.test(bruto);
    const i0 = Math.max(0, sel.from - 6000);
    const f = delimitada ? null : acharFormula(v.state.doc.sliceString(i0, Math.min(v.state.doc.length, sel.to + 6000)), sel.from - i0);
    const dentro = f && !f.aberta && f.ini + i0 <= sel.from && f.fim + i0 >= sel.to;
    if (!delimitada && !dentro) return null;
    const t = bruto.replace(/^\$+|\$+$/g, '').replace(/^\\[\[(]|\\[\])]$/g, '').trim();
    return t || null;
  }
  const ini = Math.max(0, sel.head - 6000);
  const f = acharFormula(v.state.doc.sliceString(ini, Math.min(v.state.doc.length, sel.head + 6000)), sel.head - ini);
  return f && !f.aberta ? fonteDe(f) || null : null;
}

// dentro de uma fórmula entra só o LaTeX; fora dela, um ambiente equation
export function inserir(app, latex) {
  const v = app.editor?.view;
  if (!v || !app.projeto) { avisar('Abra um arquivo .tex para inserir a equação.', 'aviso'); return; }
  const pos = v.state.selection.main.head, ini = Math.max(0, pos - 6000);
  const dentro = acharFormula(v.state.doc.sliceString(ini, Math.min(v.state.doc.length, pos + 6000)), pos - ini);
  app.editor.focar();
  app.usarComando({ modelo: dentro ? latex : modeloEquacao(latex) });
}

const modeloEquacao = (latex) => `\\begin{equation}\n\t${latex.replace(/\$\{/g, '\\${')}\n\\end{equation}`;

function assuntos(app) {
  const s = new Set([...(app.comandos?.tipos || []).map((t) => t.nome), ...(app.formulario || []).map((f) => f.assunto).filter(Boolean)]);
  return [...s].sort((a, b) => a.localeCompare(b, 'pt'));
}

// a janela de guardar/editar: nome, assunto, LaTeX com prévia e "também na barra de comandos"
export async function guardar(app, item = null, { barra = false } = {}) {
  const latex = item?.latex ?? formulaNoCursor(app);
  if (!latex && !item) { avisar('Ponha o cursor dentro de uma fórmula (ou selecione uma) para guardar no formulário.', 'aviso', { tempo: 5000 }); return; }
  const tipoAtual = app._tipoAtual?.()?.nome || '';
  const grupos = [['comuns', 'Universais (todos os projetos)'], ...(app.comandos?.tipos || []).map((t) => [t.id, `Assunto: ${t.nome}`]),
    ...(app.projeto && !app.projeto.somenteLeitura ? [['projeto', `Deste projeto (${app.projeto.nome})`]] : [])];
  const corpo = el(`<div class="form-guardar">
    <div class="form-previa"></div>
    <label>Nome<input id="fg-nome" placeholder="Ex.: Equação de Schrödinger dependente do tempo" spellcheck="false" value="${esc(item?.nome || '')}"></label>
    <label>Assunto<input id="fg-assunto" list="fg-assuntos" placeholder="Ex.: Mecânica Quântica" value="${esc(item?.assunto ?? tipoAtual)}"><datalist id="fg-assuntos">${assuntos(app).map((a) => `<option value="${esc(a)}">`).join('')}</datalist></label>
    <label>LaTeX<textarea id="fg-latex" rows="3" spellcheck="false">${esc(latex || '')}</textarea></label>
    <label class="form-barra"><input type="checkbox" id="fg-barra"${barra ? ' checked' : ''}> Também na barra de comandos, em
      <select id="fg-grupo">${grupos.map(([id, nome]) => `<option value="${esc(id)}"${id === (app._tipoAtual?.()?.id || 'comuns') ? ' selected' : ''}>${esc(nome)}</option>`).join('')}</select></label>
  </div>`);
  const prev = () => { $('.form-previa', corpo).innerHTML = desenhar($('#fg-latex', corpo).value.trim() || '\\square'); };
  prev();
  $('#fg-latex', corpo).addEventListener('input', prev);
  const ok = await modal({
    titulo: item ? 'Editar equação do formulário' : 'Guardar no formulário', corpo, classe: 'form-modal',
    aoAbrir: () => setTimeout(() => $('#fg-nome', corpo).focus(), 30),
    botoes: [{ texto: 'Cancelar', valor: false }, { texto: 'Guardar', classe: 'primario', valor: true }],
  });
  if (!ok) return;
  const novo = { id: item?.id, nome: $('#fg-nome', corpo).value.trim(), assunto: $('#fg-assunto', corpo).value.trim(), latex: $('#fg-latex', corpo).value.trim() };
  if (!novo.latex) return;
  if (!novo.nome) novo.nome = novo.latex.length > 40 ? novo.latex.slice(0, 40) + '…' : novo.latex;
  try { app.formulario = await rpc('formulario_salvar', { item: novo }); } catch (e) { avisar(e.message, 'erro'); return; }
  if ($('#fg-barra', corpo).checked) await naBarra(app, novo, $('#fg-grupo', corpo).value);
  avisar(`"${novo.nome}" guardada no formulário${$('#fg-barra', corpo).checked ? ' e na barra de comandos' : ''}. A lupa (Ctrl+Shift+P) acha pelo nome.`, 'ok', { tempo: 5000 });
}

// a equação vira um comando da barra (um clique insere o ambiente equation com ela)
export async function naBarra(app, f, grupo) {
  const rotulo = f.nome.length > 22 ? f.nome.slice(0, 21) + '…' : f.nome;
  const cmd = { id: (grupo === 'projeto' ? 'j:' : 'u:') + Date.now().toString(36), rotulo, nome: `${f.nome} (do formulário)`, modelo: modeloEquacao(f.latex) };
  if (grupo === 'projeto') { await app.salvarComandosProjeto([...(app.comandosProjeto?.comandos || []), cmd]); return; }
  const e = app.copiaComandos();
  const lista = grupo === 'comuns' ? e.comuns : e.tipos.find((t) => t.id === grupo)?.comandos;
  if (!lista) return;
  lista.push(cmd);
  await app.salvarComandos(e);
  // um comando de um assunto que não está marcado não apareceria: avisa onde ele está
  if (grupo !== 'comuns' && !(app.tipos || []).includes(grupo)) {
    avisar('O comando entrou num assunto que não está marcado neste projeto: marque-o no botão Assuntos para vê-lo na barra.', 'info', { tempo: 7000 });
  }
}

// a janela "Meu formulário": tudo o que foi guardado, por assunto, com inserir, pôr na barra, editar e remover
export async function abrir(app) {
  await carregar(app);
  const corpo = el('<div class="form-lista"><input class="form-busca" placeholder="Buscar no formulário…" spellcheck="false"><div class="form-grupos"></div></div>');
  const desenharLista = () => {
    const q = $('.form-busca', corpo).value.trim().toLowerCase();
    const caixa = $('.form-grupos', corpo);
    const itens = (app.formulario || []).filter((f) => !q || `${f.nome} ${f.assunto} ${f.latex}`.toLowerCase().includes(q));
    if (!itens.length) {
      caixa.innerHTML = `<div class="form-vazio">${(app.formulario || []).length ? 'Nada com essa palavra.' : 'Ainda vazio. No código, botão direito dentro de uma fórmula → <b>Guardar no formulário…</b>'}</div>`;
      return;
    }
    const porAssunto = new Map();
    for (const f of itens.sort((a, b) => a.nome.localeCompare(b.nome, 'pt'))) {
      const k = f.assunto || 'Sem assunto';
      if (!porAssunto.has(k)) porAssunto.set(k, []);
      porAssunto.get(k).push(f);
    }
    caixa.innerHTML = '';
    for (const [assunto, lista] of [...porAssunto].sort((a, b) => a[0].localeCompare(b[0], 'pt'))) {
      caixa.append(el(`<div class="form-assunto">${esc(assunto)} <i>${lista.length}</i></div>`));
      for (const f of lista) {
        const linha = el(`<div class="form-item"><div class="form-eq">${desenhar(f.latex)}</div><div class="form-nome">${esc(f.nome)}</div>
          <div class="form-acoes"><button class="bt-mini" data-a="inserir" title="Inserir no cursor">${icone('mais')}</button>
          <button class="bt-mini" data-a="barra" title="Pôr na barra de comandos">${icone('sigma')}</button>
          <button class="bt-mini" data-a="editar" title="Editar">${icone('lapis')}</button>
          <button class="bt-mini" data-a="remover" title="Remover do formulário">${icone('lixeira')}</button></div></div>`);
        $$('button', linha).forEach((b) => {
          b.onclick = async () => {
            const a = b.dataset.a;
            if (a === 'inserir') { $('#camada-modal .modal-pe button')?.click(); inserir(app, f.latex); return; }
            if (a === 'editar') { await guardar(app, f); abrir(app); return; }
            if (a === 'barra') { await guardar(app, f, { barra: true }); abrir(app); return; }
            if (await confirmar('Remover do formulário?', `<b>${esc(f.nome)}</b> sai do formulário (os comandos da barra feitos com ela continuam).`, { sim: 'Remover', perigo: true })) {
              app.formulario = await rpc('formulario_remover', { id: f.id });
            }
            abrir(app);
          };
        });
        caixa.append(linha);
      }
    }
  };
  desenharLista();
  $('.form-busca', corpo).addEventListener('input', desenharLista);
  await modal({ titulo: 'Meu formulário', corpo, classe: 'form-modal', botoes: [{ texto: 'Fechar', valor: true }],
    aoAbrir: () => setTimeout(() => $('.form-busca', corpo).focus(), 30) });
}
