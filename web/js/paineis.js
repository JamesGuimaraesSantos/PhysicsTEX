// Painéis laterais: projetos, problemas e busca; abrir arquivo rápido (Ctrl+P).
import { icone, iconeArquivo, iconePasta, LOGO } from './icones.js';
import { AGENTES, seletorAgente } from './assistente.js';
import { $, $$, el, esc, menu, modal, haQuanto, avisar, nomeDe, pastaDe, debounce } from './ui.js';
import { rpc, instalarPacotes } from './ponte.js';
import { gatoFrente } from './gato.js';
import * as leitura from './leitura.js';
import * as cartoesRevisao from './cartoes_revisao.js';

const casa = (c) => c.replace(/^(\/home\/[^/]+|[A-Za-z]:\\Users\\[^\\]+)/i, '~');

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
    $('.remover', item).addEventListener('click', async () => { app.projetos = await rpc('remover_projeto', { caminho: p.caminho }); desenharProjetos(app); desenharInicio(app); });
    item.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      menu(e.clientX, e.clientY, [
        { texto: 'Abrir', icone: 'pastaAbrir', acao: () => app.abrirProjeto(p.caminho) },
        { texto: 'Mostrar na pasta', icone: 'externo', acao: () => rpc('mostrar_na_pasta', { c: p.caminho }) },
        { texto: 'Copiar caminho', icone: 'copiar', acao: () => navigator.clipboard?.writeText(p.caminho) },
        '-',
        { texto: 'Tirar da lista', icone: 'fechar', acao: async () => { app.projetos = await rpc('remover_projeto', { caminho: p.caminho }); desenharProjetos(app); desenharInicio(app); } },
      ]);
    });
    lista.append(item);
  }
}

const EQUACOES = [
  ['iℏ ∂ψ/∂t = Ĥψ', 6, 8, -4], ['∇·E = ρ/ε₀', 74, 6, 3], ['G_{μν} + Λg_{μν} = 8πG T_{μν}', 52, 30, -2], ['[x̂, p̂] = iℏ', 10, 44, 2],
  ['Z = ∫ Dφ e^{iS[φ]/ℏ}', 70, 58, -3], ['∂_μ F^{μν} = j^ν', 18, 78, 3], ['ds² = −dt² + a(t)² dx²', 60, 88, -2],
  ['S = ∫ d⁴x √−g R', 82, 24, 4], ['E² = p²c² + m²c⁴', 34, 18, 1], ['⟨ψ|φ⟩', 44, 66, -5], ['β(g) = μ dg/dμ', 4, 96, 2],
];

function saudacao(app) {
  const h = new Date().getHours();
  const parte = h < 5 ? 'Boa noite' : h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
  const nome = (app.cfg.autor || '').trim().split(/\s+/)[0];
  return nome ? `${parte}, ${esc(nome)}.` : `${parte}.`;
}

function capa(p) {
  return p.tem_pdf ? `<img loading="lazy" alt="" draggable="false" src="miniatura?p=${encodeURIComponent(p.caminho)}&v=${p.pdf_mtime}">` : iconePasta(p.nome, false);
}

function menuProjeto(app, p, e) {
  e.preventDefault();
  menu(e.clientX, e.clientY, [
    { texto: 'Abrir', icone: 'pastaAbrir', acao: () => app.abrirProjeto(p.caminho) },
    { texto: 'Mostrar na pasta', icone: 'externo', acao: () => rpc('mostrar_na_pasta', { c: p.caminho }) },
    { texto: 'Copiar caminho', icone: 'copiar', acao: () => navigator.clipboard?.writeText(p.caminho) },
    '-',
    { texto: 'Tirar da lista (não apaga nada)', icone: 'fechar', acao: async () => { app.projetos = await rpc('remover_projeto', { caminho: p.caminho }); desenharProjetos(app); desenharInicio(app); } },
  ]);
}

// Leituras (modo leitura): capa da primeira página, selo PDF e quantas dúvidas faltam responder
function capaLeitura(l) {
  return `<img loading="lazy" alt="" draggable="false" src="miniatura?l=${encodeURIComponent(l.chave)}&v=${l.versao || 0}"><span class="selo-pdf">PDF</span>`;
}

function situacaoLeitura(l) {
  const abertas = l.marcas - l.respondidas;
  if (!l.marcas) return 'nenhuma marca ainda';
  const partes = [];
  if (abertas) partes.push(`${abertas} ${abertas === 1 ? 'dúvida aberta' : 'dúvidas abertas'}`);
  if (l.respondidas) partes.push(`${l.respondidas} ${l.respondidas === 1 ? 'respondida' : 'respondidas'}`);
  return partes.join(' · ');
}

function menuLeitura(app, l, e) {
  e.preventDefault();
  menu(e.clientX, e.clientY, [
    { texto: 'Abrir', icone: 'lerPdf', acao: () => app.abrirLeitura({ chave: l.chave }) },
    l.respondidas ? { texto: `Revisar os cartões deste PDF (${l.respondidas})`, icone: 'estrela', acao: () => app.revisarCartoes(l.chave, l.nome) } : null,
    l.original_existe ? { texto: 'Mostrar o PDF na pasta', icone: 'externo', acao: () => rpc('mostrar_na_pasta', { c: l.caminho }) } : null,
    '-',
    { texto: 'Esquecer esta leitura (apaga as marcas e as respostas)', icone: 'lixeira', perigo: true, acao: () => leitura.esquecer(app, l) },
  ]);
}

// "2 h 15 min dedicados ao projeto"
function tempoDedicado(seg) {
  const m = Math.floor((seg || 0) / 60), h = Math.floor(m / 60), r = m % 60;
  if (m < 1) return 'menos de 1 min dedicado ao projeto';
  const t = h ? `${h} h${r ? ` ${r} min` : ''}` : `${m} min`;
  return `${t} ${m === 1 ? 'dedicado' : 'dedicados'} ao projeto`;
}

export function desenharInicio(app) {
  const ini = $('#inicio');
  const atual = app.projeto?.caminho, lendo = app.leitura?.chave;
  const projetos = app.projetos.filter((p) => p.existe);
  const leituras = app.leituras || [];
  const pastasCartoes = app.cartoesRevisao?.pastas || [];
  // "Continuar": o que foi aberto por último, projeto ou leitura
  const ultimaLeitura = leituras.find((l) => l.aberto_em) || null;
  let destaque = projetos.find((p) => p.aberto_em) || null;
  let destaqueLeitura = null;
  if (ultimaLeitura && (lendo === ultimaLeitura.chave || !destaque || (ultimaLeitura.aberto_em || 0) > (destaque.aberto_em || 0)) && !(atual && destaque?.caminho === atual)) {
    destaqueLeitura = ultimaLeitura;
    destaque = null;
  }
  ini.innerHTML = `<div class="ini-fundo">${EQUACOES.map(([t, x, y, r]) => `<span style="left:${x}%;top:${y}%;transform:rotate(${r}deg)">${esc(t)}</span>`).join('')}</div>
  <div class="ini-conteudo">
    <div class="ini-topo">${LOGO}<div><h1>Physics<b>TEX</b></h1><p class="saudacao">${saudacao(app)}</p></div>
      <div class="acoes">
        <button class="botao" data-a="nuvem">${icone('trazerNuvem')}Baixar da nuvem</button>
        <button class="botao" data-a="abrir" title="Escolher a pasta de um projeto que já existe neste computador">${icone('pastaAbrir')}Adicionar projeto</button>
        <button class="botao" data-a="ler" title="Abrir um PDF qualquer para ler, marcar e tirar dúvidas com um agente de IA (ou arraste o PDF para esta tela)">${icone('lerPdf')}Ler um PDF</button>
        <button class="botao" data-a="scan" title="Transcrever um PDF escaneado ou fotos de anotações para um novo projeto LaTeX com um agente de IA">${icone('estrela')}Transcrever scan</button>
        <button class="botao primario" data-a="novo">${icone('mais')}Novo projeto</button>
      </div>
    </div>
    ${destaque ? `<div class="ini-secao"><h3>Continuar</h3><span class="linha"></span></div>
    <button class="continuar" data-c="${esc(destaque.caminho)}"><div class="capa">${capa(destaque)}</div>
      <div class="info"><span class="rotulo">${destaque.caminho === atual ? 'Aberto agora' : 'Último projeto'}</span><span class="nome">${esc(destaque.nome)}</span>
      <span class="quando">Aberto ${haQuanto(destaque.aberto_em)}; ${tempoDedicado(destaque.tempo)}</span>
      <span class="botao primario">${icone('compilar')}${destaque.caminho === atual ? 'Voltar a escrever' : 'Abrir'}</span></div></button>` : ''}
    ${destaqueLeitura ? `<div class="ini-secao"><h3>Continuar</h3><span class="linha"></span></div>
    <button class="continuar continuar-leitura"><div class="capa">${capaLeitura(destaqueLeitura)}</div>
      <div class="info"><span class="rotulo">${destaqueLeitura.chave === lendo ? 'Aberto agora' : 'Última leitura'}</span><span class="nome">${esc(destaqueLeitura.nome)}</span>
      <span class="quando">Aberto ${haQuanto(destaqueLeitura.aberto_em)}; ${situacaoLeitura(destaqueLeitura)}</span>
      <span class="botao primario">${icone('lerPdf')}${destaqueLeitura.chave === lendo ? 'Voltar a ler' : 'Continuar lendo'}</span></div></button>` : ''}
    <div class="ini-secao ini-abas"><div class="ini-aba-botoes" role="tablist">
        <button role="tab" data-aba="projetos">${icone('projetos')}Projetos <i>${projetos.length}</i></button>
        <button role="tab" data-aba="leituras">${icone('lerPdf')}Leituras <i>${leituras.length}</i></button>
        <button role="tab" data-aba="cartoes">${icone('cartoesAba')}Cartões de revisão <i>${app.cartoesRevisao?.total || 0}</i></button></div><span class="linha"></span>
      ${app.cartoes?.total ? `<button class="ini-cartoes${app.cartoes.hoje ? ' tem' : ''}" title="Cartões de estudo: as dúvidas respondidas no modo leitura, para revisar e fixar">${icone('estrela')}${app.cartoes.hoje ? `Revisar cartões <i>${app.cartoes.hoje}</i>` : 'Cartões em dia'}</button>` : ''}
      <input class="ini-busca" placeholder="Buscar…" spellcheck="false"></div>
    <div class="grade-projetos"></div>
    <div class="ini-secao"><h3>Dicionário Pessoal (Inglês)</h3><span class="linha"></span></div>
    <div class="ini-dicionario">
      <div class="ini-dic-ic">${icone('dicionario')}</div>
      <div class="ini-dic-info">
        <div class="ini-dic-titulo">
          <strong>Dicionário Pessoal · PDF</strong>
          <span class="ini-dic-cont">${(app.dicionario?.total || 0) === 1 ? '1 trecho traduzido' : `${app.dicionario?.total || 0} trechos traduzidos`}</span>
        </div>
        <p class="ini-dic-sub">${app.dicionario?.total
          ? `Último: “${esc(app.dicionario.ultimas?.[0]?.trecho || '')}” → ${esc(app.dicionario.ultimas?.[0]?.traducao || '')}`
          : 'Use a ferramenta Traduzir no modo de leitura de PDF: cada trecho gera tradução, explicação, gramática e dicas neste PDF.'}</p>
      </div>
      <div class="ini-dic-acoes">
        <button class="botao primario" data-a="dic-abrir" title="Abrir o Dicionário Pessoal para leitura dentro do PhysicsTEX">${icone('lerPdf')}Abrir</button>
      </div>
    </div>
    <div class="ini-secao"><h3>Atalhos</h3><span class="linha"></span></div>
    <div class="ini-atalhos">
      <span><kbd>Ctrl</kbd><kbd>S</kbd> salvar e compilar</span><span><kbd>Ctrl</kbd><kbd>P</kbd> abrir arquivo</span>
      <span><kbd>Ctrl</kbd><kbd>B</kbd> barra lateral</span><span><kbd>Ctrl</kbd><kbd>1</kbd><kbd>2</kbd><kbd>3</kbd> código · lado a lado · PDF</span>
      <span><kbd>Ctrl</kbd><kbd>Alt</kbd><kbd>J</kbd> código → PDF</span><span><kbd>Ctrl</kbd><kbd>Shift</kbd><kbd>H</kbd> tela inicial</span>
      <span><kbd>Ctrl</kbd><kbd>,</kbd> configurações</span><span><kbd>Ctrl</kbd><kbd>Shift</kbd><kbd>P</kbd> buscar comandos e símbolos</span>
    </div>
    <div class="ini-rodape"><span>PhysicsTEX ${esc(app.versao || '')}</span><span>·</span><button type="button" class="link" data-a="feedback" title="Relatar um bug ou enviar uma sugestão pelo GitHub">Feedback / Relatar bug</button></div>
  </div>`;
  const grade = $('.grade-projetos', ini);
  // o tutorial é um "projeto padrão": aparece na primeira vez e, pedido nas configurações, por 10 minutos
  clearTimeout(app._tTutorial);
  if ((app.cfg.tutorial_ate || 0) > Date.now() / 1000) {
    app._tTutorial = setTimeout(() => { if (app.inicioVisivel) desenharInicio(app); }, (app.cfg.tutorial_ate - Date.now() / 1000) * 1000 + 500);
  }
  // projetos, leituras e cartões de revisão em abas separadas (3.9 / 5.0); a escolhida fica lembrada
  let aba = ['projetos', 'leituras', 'cartoes'].includes(app.cfg.inicio_aba) ? app.cfg.inicio_aba : 'projetos';
  const desenharGrade = (filtro = '') => {
    grade.innerHTML = '';
    grade.classList.toggle('grade-cartoes', aba === 'cartoes');
    const f = filtro.toLowerCase();
    $$('.ini-aba-botoes button', ini).forEach((b) => b.classList.toggle('ativo', b.dataset.aba === aba));
    const busca = $('.ini-busca', ini);
    busca.placeholder = aba === 'leituras' ? 'Buscar nas leituras…' : aba === 'cartoes' ? 'Buscar nas pastas de cartões…' : 'Buscar nos projetos…';
    const qtdAba = aba === 'leituras' ? leituras.length : aba === 'cartoes' ? pastasCartoes.length : projetos.length;
    busca.classList.toggle('oculto', qtdAba <= 4);
    if (aba === 'cartoes') {
      const lista = pastasCartoes.filter((p) => !f || p.nome.toLowerCase().includes(f) || p.projeto_nome.toLowerCase().includes(f) || (p.previa || '').toLowerCase().includes(f));
      if (!lista.length) {
        grade.append(el(`<div class="cr-vazio-home">
          <div class="cr-vazio-ic">${icone('cartoesAba')}</div>
          <strong>${f ? 'Nenhuma pasta encontrada' : 'Nenhum cartão de revisão ainda'}</strong>
          <p>${f ? 'Tente buscar por outro nome de projeto ou frase.' : 'Abra um projeto LaTeX → clique em <b>Revisão</b> → selecione qualquer fórmula ou demonstração com a ferramenta <b>Cartão</b>.'}</p>
        </div>`));
        return;
      }
      for (const p of lista) {
        const qtd = `${p.total} ${p.total === 1 ? 'cartão' : 'cartões'}`;
        const meta = [
          p.hoje ? `${p.hoje} para revisar` : 'em dia',
          p.atualizado_em ? haQuanto(p.atualizado_em) : '',
        ].filter(Boolean).join(' · ');
        const c = el(`<div class="cr-pasta-deck" role="button" tabindex="0" title="${esc(p.nome)}">
          <div class="cr-deck-cartao">
            <div class="cr-deck-topo">
              <span class="cr-deck-ic">${icone('cartoesAba')}</span>
              <span class="esp"></span>
              ${p.gerando ? '<span class="cr-deck-gerando">IA…</span>' : ''}
              <span class="cr-deck-cont">${esc(qtd)}</span>
            </div>
            <div class="cr-deck-corpo">
              <div class="cr-deck-nome">${esc(p.nome)}</div>
            </div>
            <div class="cr-deck-pe">
              <span class="cr-deck-meta">${esc(meta)}</span>
            </div>
          </div>
        </div>`);
        const abrirDeck = () => cartoesRevisao.estudarPasta(app, { projeto: p.projeto, nome: p.nome });
        c.onclick = abrirDeck;
        c.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrirDeck(); } };
        c.oncontextmenu = (e) => {
          e.preventDefault();
          menu(e.clientX, e.clientY, [
            { texto: 'Estudar', icone: 'estrela', acao: abrirDeck },
            { texto: 'Embaralhar e estudar', icone: 'atualizar', acao: () => cartoesRevisao.estudarPasta(app, { projeto: p.projeto, nome: p.nome, embaralhar: true }) },
            '-',
            {
              texto: 'Apagar pasta', icone: 'lixeira', perigo: true,
              acao: async () => {
                const { confirmar } = await import('./ui.js');
                const ok = await confirmar(`Apagar "${p.nome}"?`, `Todos os ${p.total} cartões desta pasta serão removidos (os arquivos .tex do projeto não mudam).`, { sim: 'Apagar pasta', perigo: true });
                if (!ok) return;
                const r = await rpc('cartoes_revisao_excluir_pasta', { projeto: p.projeto }).catch(() => null);
                if (r?.resumo) { app.cartoesRevisao = r.resumo; desenharInicio(app); }
                avisar('Pasta de cartões apagada.', 'ok', 2800);
              },
            },
          ]);
        };
        grade.append(c);
      }
      return;
    }
    if (aba === 'leituras') {
      const lista = leituras.filter((x) => !f || x.nome.toLowerCase().includes(f) || (x.caminho || '').toLowerCase().includes(f));
      for (const l of lista) {
        const c = el(`<button class="cartao-projeto cartao-leitura" title="${esc(l.caminho || l.nome)}">${l.chave === lendo ? '<span class="selo-atual">aberto</span>' : ''}
          <div class="capa">${capaLeitura(l)}</div><div class="info"><div class="nome">${esc(l.nome)}</div><div class="quando">${haQuanto(l.aberto_em)} · ${situacaoLeitura(l)}</div></div></button>`);
        c.onclick = () => (l.chave === lendo ? app.mostrarInicio(false) : app.abrirLeitura({ chave: l.chave }));
        c.oncontextmenu = (e) => menuLeitura(app, l, e);
        grade.append(c);
      }
      if (!lista.length) {
        const v = el(`<button class="cartao-projeto cartao-vazio"><div class="capa">${icone('lerPdf')}</div><div class="info"><div class="nome">${f ? 'Nenhuma leitura com esse nome' : 'Ler um PDF'}</div>
          <div class="quando">${f ? 'Tente outra palavra' : 'Um livro ou artigo para estudar (ou arraste o PDF para esta tela)'}</div></div></button>`);
        if (!f) v.onclick = () => app.lerPdf();
        grade.append(v);
      }
      return;
    }
    if (app.tutorialVisivel() && !f) {
      const t = el(`<button class="cartao-projeto cartao-tutorial" title="O gato de Schrödinger abre cada tela e mostra como ela funciona"><span class="selo-atual">comece aqui</span>
        <div class="capa">${gatoFrente()}</div><div class="info"><div class="nome">Tutorial</div><div class="quando">O gato mostra cada tela · 4 min</div></div></button>`);
      t.onclick = () => app.iniciarTutorial();
      grade.append(t);
    }
    // do aberto mais recentemente para o mais antigo
    const lista = projetos.filter((x) => !f || x.nome.toLowerCase().includes(f) || x.caminho.toLowerCase().includes(f))
      .sort((a, b) => (b.aberto_em || 0) - (a.aberto_em || 0));
    if (!lista.length && f) grade.append(el('<div class="cartao-projeto cartao-vazio"><div class="capa"></div><div class="info"><div class="nome">Nenhum projeto com esse nome</div><div class="quando">Tente outra palavra</div></div></div>'));
    for (const p of lista) {
      const c = el(`<button class="cartao-projeto" title="${esc(p.caminho)}">${p.caminho === atual ? '<span class="selo-atual">aberto</span>' : ''}
        <div class="capa">${capa(p)}</div><div class="info"><div class="nome">${esc(p.nome)}</div><div class="quando">${haQuanto(p.aberto_em)}</div></div></button>`);
      c.onclick = () => app.abrirProjeto(p.caminho);
      c.oncontextmenu = (e) => menuProjeto(app, p, e);
      grade.append(c);
    }
  };
  desenharGrade();
  $('.ini-busca', ini).addEventListener('input', (e) => desenharGrade(e.target.value));
  $$('.ini-aba-botoes button', ini).forEach((b) => {
    b.onclick = () => {
      if (aba === b.dataset.aba) return;
      aba = b.dataset.aba;
      $('.ini-busca', ini).value = '';
      desenharGrade();
      app.mudarConfig({ inicio_aba: aba });
    };
  });
  $('[data-a=abrir]', ini).onclick = () => app.abrirPasta();
  $('[data-a=nuvem]', ini).onclick = () => app.baixarDaNuvem();
  $('[data-a=novo]', ini).onclick = () => app.novoProjeto();
  $('[data-a=ler]', ini).onclick = () => app.lerPdf();
  const bCartoes = $('.ini-cartoes', ini);
  if (bCartoes) bCartoes.onclick = () => app.revisarCartoes();
  $('[data-a=scan]', ini).onclick = () => app.transcreverScan();
  $('[data-a=dic-abrir]', ini).onclick = () => app.abrirDicionarioLeitura();
  $('[data-a=feedback]', ini).onclick = () => abrirFeedback(app);
  if (!ini._arraste) { ini._arraste = true; leitura.aceitarArraste(app, ini); }      // arrastar um PDF para a tela inicial abre
  const contL = $('.continuar-leitura', ini);
  if (contL) {
    contL.onclick = () => (destaqueLeitura.chave === lendo ? app.mostrarInicio(false) : app.abrirLeitura({ chave: destaqueLeitura.chave }));
    contL.oncontextmenu = (e) => menuLeitura(app, destaqueLeitura, e);
  }
  const cont = $('.continuar:not(.continuar-leitura)', ini);
  if (cont) {
    cont.onclick = () => app.abrirProjeto(destaque.caminho);
    cont.oncontextmenu = (e) => menuProjeto(app, destaque, e);
  }
}

export async function abrirDicionario(app) {
  let dados;
  try { dados = await rpc('dicionario_listar'); } catch (e) { avisar(e.message, 'erro'); return; }
  let entradas = dados.entradas || [];
  const corpo = el(`<div class="dic-modal">
    <div class="dic-topo">
      <input class="entrada dic-busca" placeholder="Buscar trecho, tradução ou gramática…" spellcheck="false">
      <button class="botao" id="bt-dic-pasta" title="Mostrar o arquivo PDF do dicionário na pasta">${icone('pastaAbrir')}Pasta</button>
      <button class="botao primario" id="bt-dic-abrir-pdf" title="Abrir o PDF do Dicionário Pessoal">${icone('externo')}Abrir PDF</button>
    </div>
    <div class="dic-lista"></div>
  </div>`);
  const lista = $('.dic-lista', corpo);
  const busca = $('.dic-busca', corpo);

  const desenhar = (q = '') => {
    const f = q.trim().toLowerCase();
    const vis = entradas.filter((e) => !f || [e.trecho, e.traducao, e.explicacao, e.gramatica, e.dicas, e.livro].some((s) => (s || '').toLowerCase().includes(f)));
    lista.innerHTML = '';
    if (!vis.length) {
      lista.append(el(`<div class="dic-vazio">${entradas.length ? 'Nenhuma entrada encontrada para essa busca.' : 'Nenhum trecho traduzido ainda. Abra um PDF no modo Leitura e use a ferramenta <b>Traduzir</b>.'}</div>`));
      return;
    }
    for (const e of vis) {
      const dataStr = e.criado_em ? new Date(e.criado_em * 1000).toLocaleDateString('pt-BR') : '';
      const meta = [e.livro, e.livro ? `p. ${(e.pagina || 0) + 1}` : '', dataStr].filter(Boolean).join(' · ');
      const card = el(`<div class="dic-item">
        <div class="dic-item-cab"><span class="dic-meta">${esc(meta)}</span><span class="esp"></span>
          <button class="bt-mini dic-del" title="Remover do dicionário (atualiza o PDF)">${icone('lixeira')}</button></div>
        <div class="dic-en">“${esc(e.trecho)}”</div>
        <div class="dic-pt"><b>Tradução:</b> ${esc(e.traducao)}</div>
        ${e.explicacao ? `<div class="dic-bloco"><b>Vocabulário e explicação:</b> ${esc(e.explicacao)}</div>` : ''}
        ${e.gramatica ? `<div class="dic-bloco"><b>Gramática:</b> ${esc(e.gramatica)}</div>` : ''}
        ${e.dicas ? `<div class="dic-bloco dic-dica"><b>Dica de leitura:</b> ${esc(e.dicas)}</div>` : ''}
      </div>`);
      $('.dic-del', card).onclick = async () => {
        try {
          const r = await rpc('dicionario_excluir', { id: e.id });
          entradas = entradas.filter((x) => x.id !== e.id);
          if (r.resumo) app.dicionario = r.resumo;
          if (app.inicioVisivel) desenharInicio(app);
          desenhar(busca.value);
          avisar('Entrada removida e PDF do dicionário atualizado.', 'ok', 2800);
        } catch (err) { avisar(err.message, 'erro'); }
      };
      lista.append(card);
    }
  };
  desenhar();
  busca.addEventListener('input', () => desenhar(busca.value));
  $('#bt-dic-abrir-pdf', corpo).onclick = () => app.abrirDicionarioPdf();
  $('#bt-dic-pasta', corpo).onclick = () => rpc('dicionario_mostrar_pasta').catch((e) => avisar(e.message, 'erro'));
  await modal({
    titulo: `Dicionário Pessoal de Inglês (${entradas.length})`,
    corpo,
    classe: 'largo',
    botoes: [{ texto: 'Fechar', valor: true, classe: 'primario' }],
  });
}

async function abrirFeedback(app) {
  const info = await rpc('info_sistema').catch(() => ({ versao: app.versao || '', distro: 'Linux', python: '', sessao: '' }));
  const corpo = el(`<div class="fb-modal">
    <p class="fb-dica">O envio abre o GitHub Issues já preenchido na sua conta (sem spam e sem enviar nenhum arquivo seu).</p>
    <div class="scan-dest-modo" role="radiogroup" aria-label="Tipo de feedback">
      <label class="ativo"><input type="radio" name="fb-tipo" value="bug" checked> Relatar um bug</label>
      <label><input type="radio" name="fb-tipo" value="enhancement"> Sugestão de melhoria</label>
    </div>
    <label class="scan-campo"><span>Título</span><input class="entrada" id="fb-titulo" placeholder="Resumo curto do problema ou da ideia" maxlength="140"></label>
    <label class="scan-campo"><span>Descrição</span><textarea class="tab-entrada" id="fb-desc" rows="6" placeholder="O que aconteceu? Quais passos levaram ao problema?"></textarea></label>
    <label class="fb-sys"><input type="checkbox" id="fb-info" checked> Incluir dados do sistema (PhysicsTEX ${esc(info.versao)}, ${esc(info.distro)}${info.sessao ? ', ' + esc(info.sessao) : ''})</label>
  </div>`);
  const desc = $('#fb-desc', corpo);
  $$('input[name="fb-tipo"]', corpo).forEach((rad) => {
    rad.onchange = () => {
      $$('.scan-dest-modo label', corpo).forEach((l) => l.classList.toggle('ativo', $('input', l).checked));
      desc.placeholder = rad.value === 'bug'
        ? 'O que aconteceu? Quais passos levaram ao problema?'
        : 'Conte a sua ideia e como ela ajudaria no seu dia a dia.';
    };
  });
  const ok = await modal({
    titulo: 'Feedback / Relatar bug', corpo, classe: 'modal-feedback', fecharFora: false,
    botoes: [
      { texto: 'Cancelar', valor: false },
      { texto: 'Abrir no GitHub', valor: true, classe: 'primario', acao: () => {
        if (!$('#fb-titulo', corpo).value.trim()) { avisar('Escreva um título curto antes de enviar.', 'aviso'); $('#fb-titulo', corpo).focus(); return false; }
        return true;
      } },
    ],
    aoAbrir: () => $('#fb-titulo', corpo).focus(),
  });
  if (!ok) return;
  const tipo = $('input[name="fb-tipo"]:checked', corpo)?.value || 'bug';
  const titulo = $('#fb-titulo', corpo).value.trim();
  const texto = desc.value.trim();
  const partes = [texto || '(sem descrição adicional)'];
  if ($('#fb-info', corpo).checked) {
    partes.push(
      '---\n**Ambiente**\n'
      + `- PhysicsTEX: ${info.versao || '?'}\n`
      + `- Sistema: ${info.distro || 'Linux'}${info.sessao ? ` (${info.sessao})` : ''}\n`
      + (info.python ? `- Python: ${info.python}` : ''),
    );
  }
  const params = new URLSearchParams({
    title: (tipo === 'bug' ? '[Bug] ' : '[Sugestão] ') + titulo,
    body: partes.join('\n\n').slice(0, 4000),
    labels: tipo,
  });
  const url = 'https://github.com/JamesGuimaraesSantos/PhysicsTEX/issues/new?' + params.toString();
  await rpc('abrir_url', { url }).catch(() => {});
  avisar('Abrindo o relato preenchido no GitHub…', 'ok', { tempo: 5000 });
}

// ---------------------------------------------------------------- problemas
const filtros = { erro: true, aviso: true, caixa: true };

let ouvindoAgente = false;
// tipo 'erro': os erros da compilação (o PDF não atualiza); tipo 'aviso': só avisos (o PDF saiu, mas algo pode estar errado)
export function resolverComAgente(app, tipo = 'erro', aoTerminar = null) {
  const erros = (app.problemas || []).filter((p) => p.tipo === tipo);
  if (!erros.length) return;
  const est = app.estadoCompilacao || {};
  const L = tipo === 'erro' ? 'E' : 'A';
  const linhas = erros.slice(0, 40).map((p, i) => [
    `${L}${i + 1} · ${p.arquivo || '(sem arquivo)'}${p.externo ? ' (arquivo de um pacote, fora do projeto)' : ''}${p.linha ? `, linha ${p.linha}` : ''} — ${p.mensagem}`,
    p.trecho ? `  Trecho: ${p.trecho.replace(' ⟨aqui⟩ ', ' ⟨aqui⟩ ')}` : '',
    p.detalhe && p.detalhe !== p.mensagem ? `  No registro: ${p.detalhe}` : '',
    p.dica ? `  Dica: ${p.dica}` : '',
  ].filter(Boolean).join('\n'));
  const n = erros.length, motor = est.motor ? ` (${est.motor})` : '';
  const contexto = tipo === 'erro' ? `[Erros da compilação no PhysicsTEX]
A compilação de ${est.raiz || 'main.tex'}${motor} terminou com ${n} erro${n > 1 ? 's' : ''}. Corrija no código para a compilação passar, mudando só o necessário. Se um erro vier de um pacote que falta no sistema (e não do código), não invente: diga qual pacote instalar. "⟨aqui⟩" marca onde o LaTeX parou.

${linhas.join('\n\n')}

No fim, diga em uma linha por erro o que fez (E1: …).` : `[Avisos da compilação no PhysicsTEX]
A compilação de ${est.raiz || 'main.tex'}${motor} deu certo (o PDF saiu), mas com ${n} aviso${n > 1 ? 's' : ''}. Veja cada um e corrija no código do projeto o que for do código, mudando só o necessário (opções de pacote no preâmbulo, rótulos, referências…). Avisos que vêm de arquivos de pacotes do sistema costumam ser resolvidos por uma opção no preâmbulo do projeto; nunca mexa fora da pasta do projeto. Se um aviso depender de uma decisão do autor ou do conteúdo que ainda vai ser escrito (por exemplo, bibliografia vazia porque ainda não há citações), não invente nada: não mude o código e explique em uma frase o que o aviso significa e o que fazer. Se faltar um programa ou pacote no sistema, diga qual instalar.

${linhas.join('\n\n')}

No fim, uma linha por aviso: "A1: corrigido — o que mudou" ou "A1: não mudei — o que significa e o que fazer".`;
  app.assistente.pedir({ pedido: tipo === 'erro' ? `Resolver ${n} erro${n > 1 ? 's' : ''} da compilação` : `Resolver ${n} aviso${n > 1 ? 's' : ''} da compilação`,
    contexto, chip: tipo === 'erro' ? 'erros da compilação' : 'avisos da compilação', aoTerminar });
}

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
  // compila do zero (o Ctrl+S, sem arquivo mudado, só repetiria o resultado anterior): para conferir se um problema
  // foi resolvido depois de instalar algo
  const verificar = el(`<button class="chip" title="Compila do zero para conferir se os problemas foram resolvidos (por exemplo, depois de instalar um pacote)">${icone('atualizar')}Verificar de novo</button>`);
  verificar.onclick = () => { verificar.disabled = true; app.compilar({ forcar: true }); };
  chips.append(verificar);
  corpo.append(chips);
  // falta um pacote do TeX que o app sabe instalar (ex.: libertinus.sty → fontes extras): instala ali mesmo e compila
  const faltas = [...new Map(todos.filter((p) => p.instalar).map((p) => [p.instalar.id, p.instalar])).values()];
  if (faltas.length && app.projeto && !app.projeto.somenteLeitura) {
    const caixa = el(`<div class="prob-instalar"><p>A compilação precisa de um pacote do TeX que não está instalado:</p>
      ${faltas.map((f) => `<p class="np-item">${esc(f.descricao)} <span class="np-pacotes">(${esc(f.pacotes.join(', '))})</span></p>`).join('')}
      <button class="botao primario">${icone('baixar')}Instalar e compilar de novo</button><div class="terminal oculto"></div></div>`);
    const bt = $('button', caixa), term = $('.terminal', caixa);
    bt.title = 'O sistema pede a senha';
    bt.onclick = async () => {
      bt.disabled = true;
      term.classList.remove('oculto');
      const ok = await instalarPacotes(faltas.map((f) => f.id), (ev) => {
        term.textContent += ev.texto + (ev.texto.endsWith('\n') ? '' : '\n');
        term.scrollTop = term.scrollHeight;
      });
      if (ok) { avisar('Instalado. Compilando de novo…', 'ok', { tempo: 3000 }); app.compilar(); } else bt.disabled = false;
    };
    corpo.append(caixa);
  }
  // os erros (ou, sem erros, os avisos) vão para o agente de IA, com o arquivo, a linha, o trecho e a dica de cada um;
  // embaixo, a troca de agente
  const qual = n.erro ? 'erro' : n.aviso ? 'aviso' : null;
  if (qual && app.projeto && !app.projeto.somenteLeitura) {
    const a = AGENTES[app.assistente.agente];
    const dica = qual === 'erro'
      ? `O ${a.nome} lê os erros, corrige o código e o PhysicsTEX compila de novo (as mudanças aparecem em verde, com Aceitar e Recusar)`
      : `O ${a.nome} lê os avisos: corrige o que for do código (com Aceitar e Recusar) e explica os que dependem de você`;
    const bt = el(`<button class="botao prob-claude" title="${esc(dica)}">${icone(a.icone)}${qual === 'erro' ? 'Resolver' : 'Resolver os avisos'} com o ${a.nome}</button>`);
    bt.onclick = () => resolverComAgente(app, qual);
    corpo.append(bt);
    const sel = seletorAgente(app, { rotulo: '' });
    sel.title = 'Trocar de agente de IA';
    sel.classList.add('prob-agente');
    corpo.append(sel);
    if (!ouvindoAgente) { ouvindoAgente = true; app.assistente.aoTrocar.add(() => { if (app.painel === 'problemas') desenharProblemas(app); }); }
  }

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
  const opc = { maiusculas: false, palavra: false, regex: false };
  let itens = [];
  let indice = -1;

  const abrirIndice = (i, { focarEditor = true } = {}) => {
    if (!itens.length) return;
    indice = ((i % itens.length) + itens.length) % itens.length;
    itens.forEach((it, idx) => it.el.classList.toggle('ativo', idx === indice));
    const alvo = itens[indice];
    alvo.el.scrollIntoView({ block: 'nearest' });
    app.abrirArquivo(alvo.c, { previa: true, focar: focarEditor, selecao: { linha: alvo.linha, de: alvo.col, ate: alvo.fim } });
  };

  const executar = async () => {
    const texto = inp.value;
    const res = $('#busca-resultados');
    if (!texto || !app.projeto) { res.innerHTML = ''; itens = []; indice = -1; return; }
    let achados;
    try { achados = await rpc('buscar', { texto, ...opc }); } catch (e) { res.innerHTML = `<div class="vazio-vista">${esc(e.message)}</div>`; itens = []; indice = -1; return; }
    if (inp.value !== texto) return;
    res.innerHTML = '';
    itens = [];
    indice = -1;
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
        const idx = itens.length;
        itens.push({ el: r, c, linha: a.linha, col: a.col, fim: a.fim });
        r.onclick = () => abrirIndice(idx, { focarEditor: true });
        res.append(r);
      }
    }
  };
  const rodar = debounce(executar, 180);
  const alternarOpc = (chave, sel) => {
    opc[chave] = !opc[chave];
    $(sel)?.classList.toggle('ligado', opc[chave]);
    executar();
  };

  inp.addEventListener('input', rodar);
  const fechar = () => { app.mostrarPainel('arquivos', false); app.editor.focar(); };
  const btFechar = $('#bt-busca-fechar');
  if (btFechar) { btFechar.innerHTML = icone('fechar'); btFechar.onclick = fechar; }
  $('.vista[data-vista="busca"]')?.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fechar(); return; }
    if (e.altKey && !e.ctrlKey && !e.metaKey) {
      const k = e.key.toLowerCase();
      if (k === 'c') { e.preventDefault(); e.stopPropagation(); alternarOpc('maiusculas', '#busca-maiusculas'); return; }
      if (k === 'w') { e.preventDefault(); e.stopPropagation(); alternarOpc('palavra', '#busca-palavra'); return; }
      if (k === 'r') { e.preventDefault(); e.stopPropagation(); alternarOpc('regex', '#busca-regex'); return; }
    }
    if (e.key === 'ArrowDown' && itens.length) { e.preventDefault(); abrirIndice(indice + 1, { focarEditor: false }); return; }
    if (e.key === 'ArrowUp' && itens.length) { e.preventDefault(); abrirIndice(indice <= 0 ? itens.length - 1 : indice - 1, { focarEditor: false }); return; }
    if (e.key === 'Enter' && itens.length) {
      e.preventDefault();
      abrirIndice(e.shiftKey ? (indice <= 0 ? itens.length - 1 : indice - 1) : (indice < 0 ? 0 : indice + 1), { focarEditor: !e.shiftKey && indice >= 0 });
    }
  });
  $('#busca-maiusculas').onclick = () => alternarOpc('maiusculas', '#busca-maiusculas');
  $('#busca-palavra').onclick = () => alternarOpc('palavra', '#busca-palavra');
  $('#busca-regex').onclick = () => alternarOpc('regex', '#busca-regex');
  return {
    focar: (texto) => { if (texto) inp.value = texto; inp.focus(); inp.select(); executar(); },
    proximo: () => { if (itens.length) abrirIndice(indice + 1, { focarEditor: true }); },
    anterior: () => { if (itens.length) abrirIndice(indice <= 0 ? itens.length - 1 : indice - 1, { focarEditor: true }); },
  };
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
