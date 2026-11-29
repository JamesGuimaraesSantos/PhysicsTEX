// Transcrever scan (PDF escaneado ou fotos de anotações) para um novo projeto LaTeX com agente de IA (3.12).
import { $, $$, el, esc, modal, avisar, nomeDe } from './ui.js';
import { icone } from './icones.js';
import { rpc, ouvir } from './ponte.js';
import { seletorAgente } from './assistente.js';
import { resolverComAgente } from './paineis.js';

const MAX_PAGINAS = 30;
const MAX_BYTES_ARQ = 40 * 1024 * 1024;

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
  const arquivos = []; // { nome, caminho?, dados?, paginas? }
  let pasta = pastaPadrao || '';
  let nomeEditado = false;

  const opcoesModelos = [
    '<option value="auto">Deixar o agente escolher (automático)</option>',
    ...(modelosLista || []).map((m) => `<option value="${esc(m.id)}">${esc(m.nome)}</option>`),
  ].join('');

  const opcoesProjetos = projetos.length
    ? projetos.map((p) => `<option value="${esc(p.caminho)}"${p.caminho === app.projeto?.caminho ? ' selected' : ''}>${esc(p.nome)}</option>`).join('')
    : '<option value="">Nenhum projeto cadastrado</option>';

  const corpo = el(`<div class="scan-modal">
    <div class="scan-zona" tabindex="0">
      <div class="scan-zona-topo">
        <div><b>PDF escaneado ou imagens do caderno</b><span>Arraste aqui ou escolha arquivos (PNG, JPG, WebP ou PDF, até 30 páginas)</span></div>
        <button type="button" class="botao" id="scan-escolher">${icone('pastaAbrir')}Escolher arquivos…</button>
        <input type="file" id="scan-file" multiple accept="image/*,.pdf" style="display:none">
      </div>
      <div class="scan-lista"></div>
    </div>

    <div class="scan-dest-modo" role="radiogroup" aria-label="Destino do scan">
      <label class="ativo"><input type="radio" name="scan-dest" value="novo" checked> Criar novo projeto</label>
      <label${projetos.length ? '' : ' class="desabilitado"'}><input type="radio" name="scan-dest" value="existente"${projetos.length ? '' : ' disabled'}> Incorporar em projeto existente</label>
    </div>

    <div class="scan-bloco-novo">
      <div class="scan-linha2">
        <label class="scan-campo"><span>Nome do projeto</span><input class="entrada" id="scan-nome" placeholder="ex.: Notas de Mecânica" spellcheck="false"></label>
        <label class="scan-campo"><span>Pasta</span><div class="scan-pasta"><input class="entrada" id="scan-pasta" value="${esc(pasta)}" readonly><button type="button" class="botao" id="scan-mudar-pasta">Alterar…</button></div></label>
      </div>
    </div>

    <label class="scan-campo oculto" id="scan-proj-alvo-box">
      <span>Projeto onde incorporar o scan</span>
      <select class="entrada" id="scan-proj-alvo">${opcoesProjetos}</select>
    </label>

    <div class="scan-linha2">
      <div class="scan-campo"><span>Agente de IA</span><div id="scan-agente"></div></div>
      <label class="scan-campo" id="scan-modelo-box"><span>Modelo LaTeX</span><select class="entrada" id="scan-modelo">${opcoesModelos}</select></label>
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

  const totalPaginas = () => arquivos.reduce((s, a) => s + (a.paginas || 1), 0);

  const atualizarLista = () => {
    listaEl.innerHTML = '';
    if (!arquivos.length) {
      listaEl.innerHTML = '<div class="scan-vazio">Nenhum arquivo adicionado ainda.</div>';
      return;
    }
    if (!nomeEditado && !inpNome.value.trim()) inpNome.value = nomeLimpo(arquivos[0].nome);
    arquivos.forEach((a, idx) => {
      const infoPag = a.paginas > 1 ? ` · ${a.paginas} págs.` : '';
      const chip = el(`<div class="scan-chip"><span>${idx + 1}. ${esc(a.nome)}${infoPag}</span><button type="button" class="bt-mini" title="Remover">${icone('fechar')}</button></div>`);
      $('button', chip).onclick = () => { arquivos.splice(idx, 1); atualizarLista(); };
      listaEl.append(chip);
    });
    const tot = totalPaginas();
    listaEl.append(el(`<div class="scan-vazio" style="width:100%;margin-top:2px">${tot} de ${MAX_PAGINAS} páginas</div>`));
  };
  atualizarLista();

  const adicionarFiles = async (fileList) => {
    for (const f of Array.from(fileList || [])) {
      if (!/(\.pdf$|^image\/)/i.test(f.type || f.name)) {
        avisar(`"${f.name}" não é PDF nem imagem.`, 'aviso');
        continue;
      }
      if (f.size > MAX_BYTES_ARQ) {
        avisar(`"${f.name}" é grande demais (limite: 40 MB por arquivo).`, 'aviso', { tempo: 7000 });
        continue;
      }
      if (totalPaginas() >= MAX_PAGINAS) {
        avisar(`Limite de ${MAX_PAGINAS} páginas atingido. Para livros inteiros, use "Ler um PDF".`, 'aviso', { tempo: 7000 });
        break;
      }
      try {
        const dados = await lerDataUrl(f);
        arquivos.push({ nome: f.name, dados, paginas: 1 });
      } catch (e) { avisar(e.message, 'erro'); }
    }
    atualizarLista();
  };

  $('#scan-escolher', corpo).onclick = async () => {
    const caminhos = await rpc('escolher_scan').catch(() => []);
    if (caminhos && caminhos.length) {
      const res = await rpc('inspecionar_scan', { caminhos }).catch((e) => ({ aceitos: [], avisos: [e.message] }));
      for (const msg of (res.avisos || [])) avisar(msg, 'aviso', { tempo: 9000 });
      for (const a of (res.aceitos || [])) {
        if (totalPaginas() + (a.paginas || 1) > MAX_PAGINAS) {
          avisar(`"${a.nome}" passaria do limite de ${MAX_PAGINAS} páginas. Para livros inteiros, use "Ler um PDF".`, 'aviso', { tempo: 9000 });
          continue;
        }
        arquivos.push(a);
      }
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

  const blocoNovo = $('.scan-bloco-novo', corpo);
  const projAlvoBox = $('#scan-proj-alvo-box', corpo);
  const modeloBox = $('#scan-modelo-box', corpo);
  $$('input[name="scan-dest"]', corpo).forEach((rad) => {
    rad.onchange = () => {
      const ex = rad.value === 'existente';
      $$('.scan-dest-modo label', corpo).forEach((l) => l.classList.toggle('ativo', $('input', l).checked));
      blocoNovo.classList.toggle('oculto', ex);
      modeloBox.classList.toggle('oculto', ex);
      projAlvoBox.classList.toggle('oculto', !ex);
    };
  });

  $$('input[name="scan-estilo"]', corpo).forEach((rad) => {
    rad.onchange = () => {
      $$('.scan-est', corpo).forEach((l) => l.classList.toggle('ativo', $('input', l).checked));
      refBox.classList.toggle('oculto', rad.value !== 'projeto');
    };
  });

  const ok = await modal({
    titulo: 'Transcrever scan para LaTeX', corpo, classe: 'modal-scan', fecharFora: false, fecharEsc: false,
    botoes: [{ texto: 'Cancelar', valor: false }, { texto: 'Transcrever', valor: true, classe: 'primario' }],
  });
  if (!ok) return;

  if (!arquivos.length) { avisar('Adicione pelo menos uma imagem ou um PDF escaneado.', 'aviso'); return; }
  const destinoModo = ($('input[name="scan-dest"]:checked', corpo)?.value) || 'novo';
  const estilo = ($('input[name="scan-estilo"]:checked', corpo)?.value) || 'fiel';
  const projeto_ref = estilo === 'projeto' ? ($('#scan-ref', corpo).value || null) : null;
  const instrucoes = $('#scan-extra', corpo).value.trim();

  if (estilo === 'projeto' && !projeto_ref) {
    avisar('Escolha um projeto de referência para seguir o estilo dele.', 'aviso');
    return;
  }

  const sair = avisar(destinoModo === 'existente' ? 'Preparando páginas do scan…' : 'Preparando páginas do scan e criando o projeto…', 'info', { tempo: 60000 });
  let r;
  try {
    if (destinoModo === 'existente') {
      const alvo = $('#scan-proj-alvo', corpo).value;
      if (!alvo) throw new Error('Escolha o projeto onde incorporar o scan.');
      r = await rpc('incorporar_scan', { projeto: alvo, entradas: arquivos, estilo, projeto_ref, instrucoes });
    } else {
      const nome = inpNome.value.trim() || nomeLimpo(arquivos[0].nome);
      const modelo = $('#scan-modelo', corpo).value || 'auto';
      r = await rpc('criar_de_scan', { pasta, nome, entradas: arquivos, modelo, estilo, projeto_ref, instrucoes });
    }
  } catch (e) {
    sair();
    avisar(e.message, 'erro', { tempo: 9000 });
    return;
  }
  sair();

  if (app.projeto?.caminho !== r.caminho) await app.abrirProjeto(r.caminho);
  else app.mostrarInicio(false);
  avisar(`${r.paginas} página${r.paginas > 1 ? 's' : ''} de scan pronta${r.paginas > 1 ? 's' : ''}. Enviando ao ${app.assistente.nome}…`, 'ok', { tempo: 5000 });
  const projetoAlvo = r.caminho;
  const verificarECorrigir = (restantes = 2) => {
    if (app.projeto?.caminho !== projetoAlvo) return;
    let ativo = true;
    ouvir('compilacao', (ev) => {
      if (!ativo || (ev.estado !== 'ok' && ev.estado !== 'erro' && ev.estado !== 'cancelada')) return;
      ativo = false;
      if (app.projeto?.caminho !== projetoAlvo) return;
      if (ev.estado === 'ok') {
        avisar('Transcrição compilada sem erros!', 'ok', { tempo: 6000 });
        return;
      }
      if (ev.estado === 'erro' && restantes > 0 && (ev.problemas || []).some((p) => p.tipo === 'erro')) {
        setTimeout(() => {
          if (app.projeto?.caminho !== projetoAlvo || app.assistente.rodando) return;
          avisar(`A compilação teve erros — pedindo ao ${app.assistente.nome} para corrigir automaticamente…`, 'info', { tempo: 7000 });
          resolverComAgente(app, 'erro', (fim) => {
            if (!fim?.erro && !fim?.parado) verificarECorrigir(restantes - 1);
          });
        }, 200);
      }
    });
    app.compilar({ forcar: true });
  };
  await app.assistente.pedir({
    ...r.prompt,
    aoTerminar: (fim) => {
      if (!fim?.erro && !fim?.parado) verificarECorrigir(2);
    },
  });
}
