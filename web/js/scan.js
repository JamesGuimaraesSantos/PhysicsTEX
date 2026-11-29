// Transcrever scan (PDF escaneado ou fotos de anotações) para um novo projeto LaTeX com agente de IA (3.12).
import { $, $$, el, esc, modal, avisar, nomeDe } from './ui.js';
import { icone } from './icones.js';
import { rpc } from './ponte.js';
import { seletorAgente } from './assistente.js';

const ESTILOS = [
  ['fiel', 'Fiel ao original', 'Transcreve o mais fiel possível ao texto, notação e equações do scan.'],
  ['conectado', 'Fiel, conectando melhor os argumentos', 'Mantém a ordem exata das ideias e argumentos, melhorando transições e clareza.'],
  ['projeto', 'No estilo de outro projeto seu', 'Ajusta linguagem, notação e convenções com base num projeto já existente.'],
  ['didatico', 'Reescrever: didático', 'Explica conceitos, define símbolos e deixa o texto fluido para estudo.'],
  ['tecnico', 'Reescrever: técnico e conciso', 'Prosa enxuta e rigorosa, estilo artigo ou apostila avançada.'],
  ['explicador', 'Reescrever: explicador (passo a passo)', 'Detalha passagens intermediárias e intuição física/matemática como uma aula.'],
];

const lerDataUrl = (arq) => new Promise((ok, err) => {
  const r = new FileReader();
  r.onload = () => ok(r.result);
  r.onerror = () => err(new Error('Não consegui ler ' + arq.name));
  r.readAsDataURL(arq);
});

const nomeLimpo = (nome) => nome.replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N}\s_-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'transcricao-scan';

export async function abrirScan(app) {
  const pastaPadrao = await rpc('pasta_padrao').catch(() => '');
  const modelosLista = app.modelos || [];
  const projetos = (app.projetos || []).filter((p) => p.caminho && p.nome);
  const arquivos = []; // { nome, caminho?, dados? }
  let pasta = pastaPadrao || '';
  let nomeEditado = false;

  const opcoesModelos = [
    '<option value="auto">Deixar o agente escolher (automático)</option>',
    ...(modelosLista || []).map((m) => `<option value="${esc(m.id)}">${esc(m.nome)}</option>`),
  ].join('');

  const opcoesProjetos = projetos.length
    ? projetos.map((p) => `<option value="${esc(p.caminho)}">${esc(p.nome)}</option>`).join('')
    : '<option value="">Nenhum outro projeto cadastrado</option>';

  const corpo = el(`<div class="scan-modal">
    <div class="scan-zona" tabindex="0">
      <div class="scan-zona-topo">
        <div><b>PDF escaneado ou imagens do caderno</b><span>Arraste aqui ou escolha arquivos (PNG, JPG, WebP ou PDF, até 30 páginas)</span></div>
        <button type="button" class="botao" id="scan-escolher">${icone('pastaAbrir')}Escolher arquivos…</button>
        <input type="file" id="scan-file" multiple accept="image/*,.pdf" style="display:none">
      </div>
      <div class="scan-lista"></div>
    </div>

    <div class="scan-linha2">
      <label class="scan-campo"><span>Nome do projeto</span><input class="entrada" id="scan-nome" placeholder="ex.: Notas de Mecânica" spellcheck="false"></label>
      <label class="scan-campo"><span>Pasta</span><div class="scan-pasta"><input class="entrada" id="scan-pasta" value="${esc(pasta)}" readonly><button type="button" class="botao" id="scan-mudar-pasta">Alterar…</button></div></label>
    </div>

    <div class="scan-linha2">
      <div class="scan-campo"><span>Agente de IA</span><div id="scan-agente"></div></div>
      <label class="scan-campo"><span>Modelo LaTeX</span><select class="entrada" id="scan-modelo">${opcoesModelos}</select></label>
    </div>

    <div class="scan-campo">
      <span>Estilo da transcrição</span>
      <div class="scan-estilos">${ESTILOS.map(([id, tit, desc], idx) =>
        `<label class="scan-est${idx === 0 ? ' ativo' : ''}"><input type="radio" name="scan-estilo" value="${id}"${idx === 0 ? ' checked' : ''}><div><b>${esc(tit)}</b><span>${esc(desc)}</span></div></label>`
      ).join('')}</div>
    </div>

    <label class="scan-campo oculto" id="scan-ref-box">
      <span>Projeto de referência (linguagem e notação)</span>
      <select class="entrada" id="scan-ref">${opcoesProjetos}</select>
    </label>

    <label class="scan-campo">
      <span>Instruções extras (opcional)</span>
      <input class="entrada" id="scan-extra" placeholder="Ex.: use o pacote physics, traduza títulos para português, desenhe figuras em TikZ…">
    </label>
  </div>`);

  $('#scan-agente', corpo).append(seletorAgente(app, { rotulo: '' }));

  const inpNome = $('#scan-nome', corpo);
  const inpPasta = $('#scan-pasta', corpo);
  const listaEl = $('.scan-lista', corpo);
  const zona = $('.scan-zona', corpo);
  const inpFile = $('#scan-file', corpo);
  const refBox = $('#scan-ref-box', corpo);

  inpNome.oninput = () => { nomeEditado = !!inpNome.value.trim(); };

  const atualizarLista = () => {
    listaEl.innerHTML = '';
    if (!arquivos.length) {
      listaEl.innerHTML = '<div class="scan-vazio">Nenhum arquivo adicionado ainda.</div>';
      return;
    }
    if (!nomeEditado && !inpNome.value.trim()) inpNome.value = nomeLimpo(arquivos[0].nome);
    arquivos.forEach((a, idx) => {
      const chip = el(`<div class="scan-chip"><span>${idx + 1}. ${esc(a.nome)}</span><button type="button" class="bt-mini" title="Remover">${icone('fechar')}</button></div>`);
      $('button', chip).onclick = () => { arquivos.splice(idx, 1); atualizarLista(); };
      listaEl.append(chip);
    });
  };
  atualizarLista();

  const adicionarFiles = async (fileList) => {
    for (const f of Array.from(fileList || [])) {
      if (!/(\.pdf$|^image\/)/i.test(f.type || f.name)) continue;
      try {
        const dados = await lerDataUrl(f);
        arquivos.push({ nome: f.name, dados });
      } catch (e) { avisar(e.message, 'erro'); }
    }
    atualizarLista();
  };

  $('#scan-escolher', corpo).onclick = async () => {
    const caminhos = await rpc('escolher_scan').catch(() => []);
    if (caminhos && caminhos.length) {
      for (const c of caminhos) arquivos.push({ nome: nomeDe(c), caminho: c });
      atualizarLista();
    } else {
      inpFile.click(); // modo navegador ou cancelou: permite escolher pelo input nativo
    }
  };
  inpFile.onchange = () => { adicionarFiles(inpFile.files); inpFile.value = ''; };

  zona.ondragover = (e) => { e.preventDefault(); zona.classList.add('arraste'); };
  zona.ondragleave = () => zona.classList.remove('arraste');
  zona.ondrop = (e) => {
    e.preventDefault();
    zona.classList.remove('arraste');
    adicionarFiles(e.dataTransfer?.files);
  };

  $('#scan-mudar-pasta', corpo).onclick = async () => {
    const p = await rpc('escolher_pasta', { titulo: 'Onde criar o projeto', inicial: pasta || null }).catch(() => null);
    if (p) { pasta = p; inpPasta.value = p; }
  };

  $$('input[name="scan-estilo"]', corpo).forEach((rad) => {
    rad.onchange = () => {
      $$('.scan-est', corpo).forEach((l) => l.classList.toggle('ativo', $('input', l).checked));
      refBox.classList.toggle('oculto', rad.value !== 'projeto');
    };
  });

  const ok = await modal('Transcrever scan para LaTeX', corpo, {
    ok: 'Criar projeto e transcrever', cancelar: 'Cancelar', largura: 760,
  });
  if (!ok) return;

  if (!arquivos.length) { avisar('Adicione pelo menos uma imagem ou um PDF escaneado.', 'aviso'); return; }
  const nome = inpNome.value.trim() || nomeLimpo(arquivos[0].nome);
  const estilo = ($('input[name="scan-estilo"]:checked', corpo)?.value) || 'fiel';
  const modelo = $('#scan-modelo', corpo).value || 'auto';
  const projeto_ref = estilo === 'projeto' ? ($('#scan-ref', corpo).value || null) : null;
  const instrucoes = $('#scan-extra', corpo).value.trim();

  if (estilo === 'projeto' && !projeto_ref) {
    avisar('Escolha um projeto de referência para seguir o estilo dele.', 'aviso');
    return;
  }

  const sair = avisar('Preparando páginas do scan e criando o projeto…', 'info', { tempo: 60000 });
  let r;
  try {
    r = await rpc('criar_de_scan', {
      pasta, nome, entradas: arquivos, modelo, estilo, projeto_ref, instrucoes,
    });
  } catch (e) {
    sair();
    avisar(e.message, 'erro', { tempo: 9000 });
    return;
  }
  sair();

  await app.abrirProjeto(r.caminho);
  avisar(`Projeto "${nome}" criado com ${r.paginas} página${r.paginas > 1 ? 's' : ''} de scan. Enviando ao ${app.assistente.nome}…`, 'ok', { tempo: 5000 });
  await app.assistente.pedir(r.prompt);
}
