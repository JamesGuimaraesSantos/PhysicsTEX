// Busca geral (Ctrl+Shift+P, 3.8): comandos (de todos os tipos, os comuns e os deste projeto), símbolos matemáticos
// e ações do app, numa caixa só. Para quem não lembra o nome: procura no rótulo, na descrição, no código LaTeX e em
// palavras-chave em português e inglês ("alfa", "seta", "menor ou igual", "integral dupla"). Enter insere no cursor
// (comandos e símbolos) ou faz a ação.
import { $, $$, el, esc } from './ui.js';
import * as paineis from './paineis.js';
import * as formulario from './formulario.js';
import { mostrar as mostrarAtalho } from './atalhos.js';

// [latex, palavras-chave] — a prévia é o próprio LaTeX desenhado pelo KaTeX
const SIMBOLOS = [
  // letras gregas
  ['\\alpha', 'alfa alpha grega'], ['\\beta', 'beta grega'], ['\\gamma', 'gama gamma grega'], ['\\delta', 'delta grega'],
  ['\\epsilon', 'epsilon grega'], ['\\varepsilon', 'epsilon variante varepsilon grega'], ['\\zeta', 'zeta grega'], ['\\eta', 'eta grega'],
  ['\\theta', 'teta theta angulo grega'], ['\\vartheta', 'teta variante vartheta grega'], ['\\iota', 'iota grega'], ['\\kappa', 'capa kappa grega'],
  ['\\lambda', 'lambda comprimento de onda grega'], ['\\mu', 'mi mu grega'], ['\\nu', 'ni nu frequencia grega'], ['\\xi', 'csi xi grega'],
  ['\\pi', 'pi grega'], ['\\rho', 'ro rho densidade grega'], ['\\varrho', 'ro variante varrho grega'], ['\\sigma', 'sigma grega'],
  ['\\tau', 'tau grega'], ['\\upsilon', 'upsilon grega'], ['\\phi', 'fi phi grega'], ['\\varphi', 'fi variante varphi grega'],
  ['\\chi', 'qui chi grega'], ['\\psi', 'psi funcao de onda grega'], ['\\omega', 'omega frequencia angular grega'],
  ['\\Gamma', 'gama maiusculo Gamma grega'], ['\\Delta', 'delta maiusculo Delta variacao grega'], ['\\Theta', 'teta maiusculo Theta grega'],
  ['\\Lambda', 'lambda maiusculo Lambda constante cosmologica grega'], ['\\Xi', 'csi maiusculo Xi grega'], ['\\Pi', 'pi maiusculo Pi produtorio grega'],
  ['\\Sigma', 'sigma maiusculo Sigma grega'], ['\\Phi', 'fi maiusculo Phi fluxo grega'], ['\\Psi', 'psi maiusculo Psi grega'],
  ['\\Omega', 'omega maiusculo Omega ohm grega'],
  // operadores
  ['\\sum_{i=1}^{n}', 'somatorio soma sum sigma'], ['\\prod_{i=1}^{n}', 'produtorio produto product'], ['\\int_{a}^{b}', 'integral definida integral'],
  ['\\int', 'integral indefinida'], ['\\iint', 'integral dupla double'], ['\\iiint', 'integral tripla triple'], ['\\oint', 'integral de linha fechada contorno circulacao'],
  ['\\partial', 'derivada parcial partial d'], ['\\nabla', 'nabla gradiente del'], ['\\nabla \\cdot', 'divergente divergence'], ['\\nabla \\times', 'rotacional curl rot'],
  ['\\nabla^2', 'laplaciano laplacian'], ['\\Box', 'dalembertiano dalembert box quadrado'], ['\\sqrt{x}', 'raiz quadrada square root'], ['\\sqrt[n]{x}', 'raiz enesima nth root'],
  ['\\frac{a}{b}', 'fracao divisao fraction'], ['\\pm', 'mais ou menos plus minus'], ['\\mp', 'menos ou mais minus plus'], ['\\times', 'vezes multiplicacao produto vetorial cross'],
  ['\\cdot', 'ponto produto escalar multiplicacao dot'], ['\\div', 'divisao dividido'], ['\\circ', 'composicao bola circulo'], ['\\otimes', 'produto tensorial tensor'],
  ['\\oplus', 'soma direta direct sum'], ['\\dagger', 'adaga dagger adjunto hermitiano conjugado'], ['\\ast', 'asterisco conjugado complexo'], ['\\star', 'estrela star'],
  ['\\wedge', 'produto exterior cunha wedge e logico'], ['\\vee', 'ou logico vee'], ['\\cap', 'intersecao intersection'], ['\\cup', 'uniao union'],
  ['\\lim_{x \\to 0}', 'limite limit'], ['\\infty', 'infinito infinity'], ['\\hbar', 'h cortado hbar constante de planck reduzida'], ['\\ell', 'ele cursivo ell'],
  ['\\Re', 'parte real real'], ['\\Im', 'parte imaginaria imaginary'], ['\\aleph', 'alef aleph'], ['\\emptyset', 'conjunto vazio empty'],
  ['\\mathrm{d}x', 'diferencial dx d reto'], ['\\mathrm{Tr}', 'traco trace'], ['\\det', 'determinante det'], ['\\exp', 'exponencial exp'],
  ['\\log', 'logaritmo log'], ['\\ln', 'logaritmo natural ln neperiano'], ['\\sin', 'seno sin'], ['\\cos', 'cosseno cos'], ['\\tan', 'tangente tan'],
  ['\\sinh', 'seno hiperbolico sinh'], ['\\cosh', 'cosseno hiperbolico cosh'], ['\\tanh', 'tangente hiperbolica tanh'], ['\\arctan', 'arco tangente arctan'],
  ['\\max', 'maximo max'], ['\\min', 'minimo min'], ['\\sup', 'supremo sup'], ['\\inf', 'infimo inf'],
  // relações
  ['\\leq', 'menor ou igual less equal le'], ['\\geq', 'maior ou igual greater equal ge'], ['\\neq', 'diferente nao igual not equal'],
  ['\\approx', 'aproximadamente aproximado approx quase igual'], ['\\equiv', 'equivalente identico definido equiv'], ['\\sim', 'similar til da ordem de sim'],
  ['\\simeq', 'aproximadamente igual simeq'], ['\\cong', 'congruente isomorfo cong'], ['\\propto', 'proporcional proportional'],
  ['\\ll', 'muito menor much less'], ['\\gg', 'muito maior much greater'], ['\\doteq', 'igual por definicao doteq'], ['\\coloneqq', 'definido como dois pontos igual'],
  ['\\in', 'pertence elemento de in'], ['\\notin', 'nao pertence not in'], ['\\subset', 'subconjunto contido subset'], ['\\subseteq', 'subconjunto ou igual subseteq'],
  ['\\supset', 'contem superconjunto supset'], ['\\perp', 'perpendicular ortogonal perp'], ['\\parallel', 'paralelo parallel'], ['\\forall', 'para todo qualquer forall'],
  ['\\exists', 'existe exists'], ['\\neg', 'nao logico negacao not'], ['\\mid', 'divide barra tal que mid'],
  // setas
  ['\\to', 'seta direita tende a to'], ['\\rightarrow', 'seta para a direita right arrow'], ['\\leftarrow', 'seta para a esquerda left arrow'],
  ['\\leftrightarrow', 'seta dupla ida e volta left right arrow'], ['\\Rightarrow', 'implica seta dupla direita implies'], ['\\Leftarrow', 'seta dupla esquerda'],
  ['\\Leftrightarrow', 'se e somente se equivale iff'], ['\\mapsto', 'leva em maps to mapsto'], ['\\uparrow', 'seta para cima up arrow spin'],
  ['\\downarrow', 'seta para baixo down arrow spin'], ['\\longrightarrow', 'seta longa long arrow'], ['\\rightleftharpoons', 'equilibrio reacao harpoons'],
  // acentos e decorações
  ['\\hat{x}', 'chapeu operador versor hat circunflexo'], ['\\bar{x}', 'barra media conjugado bar'], ['\\vec{v}', 'vetor seta vec'],
  ['\\dot{x}', 'ponto derivada no tempo dot'], ['\\ddot{x}', 'dois pontos segunda derivada ddot'], ['\\tilde{x}', 'til tilde'],
  ['\\overline{AB}', 'barra longa overline'], ['\\underbrace{a+b}_{n}', 'chave embaixo underbrace'], ['\\overbrace{a+b}^{n}', 'chave em cima overbrace'],
  ['\\mathbf{v}', 'negrito vetor bold'], ['\\boldsymbol{\\sigma}', 'negrito grego boldsymbol'], ['\\mathcal{L}', 'caligrafico lagrangiana cal'],
  ['\\mathscr{L}', 'script cursivo mathscr'], ['\\mathfrak{g}', 'gotico algebra de lie fraktur'], ['\\mathbb{R}', 'reais numeros reais blackboard R'],
  ['\\mathbb{C}', 'complexos numeros complexos C'], ['\\mathbb{Z}', 'inteiros numeros inteiros Z'], ['\\mathbb{N}', 'naturais numeros naturais N'],
  ['\\mathbb{Q}', 'racionais numeros racionais Q'], ['\\mathbb{1}', 'identidade um 1'],
  // delimitadores e física
  ['\\langle \\psi \\rangle', 'valor esperado media angulares bracket'], ['\\langle \\phi | \\psi \\rangle', 'braket produto interno inner product'],
  ['| \\psi \\rangle', 'ket estado'], ['\\langle \\psi |', 'bra'], ['\\left( x \\right)', 'parenteses que crescem left right'],
  ['\\left[ A, B \\right]', 'comutador colchetes commutator'], ['\\left\\{ A, B \\right\\}', 'anticomutador chaves anticommutator poisson'],
  ['\\lVert v \\rVert', 'norma norm'], ['\\lvert x \\rvert', 'modulo valor absoluto abs'], ['\\lfloor x \\rfloor', 'piso floor'], ['\\lceil x \\rceil', 'teto ceil'],
  ['\\binom{n}{k}', 'binomial combinacao'], ['^{\\circ}', 'grau graus degree'], ['\\prime', 'linha derivada prime'], ['\\ldots', 'reticencias pontos ldots'],
  ['\\cdots', 'reticencias centradas cdots'], ['\\vdots', 'reticencias verticais vdots'], ['\\ddots', 'reticencias diagonais ddots'],
  ['\\quad', 'espaco grande quad'], ['\\,', 'espaco fino thin space'], ['\\angle', 'angulo angle'], ['\\triangle', 'triangulo triangle'],
  ['\\square', 'quadrado square fim de prova'], ['\\checkmark', 'certo check'], ['\\Diamond', 'losango diamond'], ['\\flat', 'bemol flat'],
];

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function acoes(app) {
  const a = (rotulo, chaves, atalho, fazer, quando = () => true) => ({ tipo: 'acao', rotulo, chaves, atalho, fazer, quando });
  const at = (id) => mostrarAtalho(app.atalhoApp(id));
  return [
    a('Salvar e compilar', 'salvar compilar pdf gerar', at('salvar'), () => app.salvar(), () => app.projeto),
    a('Compilar do zero (verificar de novo)', 'compilar limpar refazer verificar problemas', '', () => app.compilar({ forcar: true }), () => app.projeto),
    a('Abrir arquivo do projeto', 'abrir arquivo ir para', at('abrir_arquivo'), () => paineis.abrirRapido(app), () => app.projeto),
    a('Buscar texto no projeto', 'buscar procurar texto projeto', at('buscar_projeto'), () => app.mostrarPainel('busca'), () => app.projeto),
    a('Tela inicial', 'inicio home projetos', at('inicio'), () => app.mostrarInicio(true)),
    a('Novo projeto', 'novo criar projeto modelo', '', () => app.novoProjeto()),
    a('Ler um PDF', 'ler leitura pdf livro artigo', '', () => app.lerPdf()),
    a('Código e PDF lado a lado', 'lado a lado dividir split', at('ver_lado'), () => app.alternarLado(), () => app.projeto),
    a('PDF em tela cheia', 'pdf tela cheia ver', at('ver_pdf'), () => app.pdfCheio(), () => app.projeto),
    a('Mostrar ou esconder os comandos', 'barra de comandos sigma', at('barra_comandos'), () => app.alternarComandos(), () => app.projeto),
    a('Mostrar ou esconder os arquivos', 'barra lateral arvore arquivos', at('barra_lateral'), () => app.alternarArquivos(), () => app.projeto),
    a('Agentes de IA (Claude, Antigravity, Codex)', 'agente ia claude codex antigravity gemini perguntar', at('assistente'), () => app.assistente.alternar(true), () => app.projeto || app.leitura),
    a('Problemas da compilação', 'erros avisos problemas', at('painel_problemas'), () => app.mostrarPainel('problemas'), () => app.projeto),
    a('Estrutura do documento', 'estrutura secoes capitulos sumario figuras equacoes', '', () => app.mostrarPainel('estrutura'), () => app.projeto),
    a('Projetos', 'projetos trocar', at('painel_projetos'), () => app.mostrarPainel('projetos'), () => app.projeto),
    a('Nuvem: enviar agora', 'nuvem enviar sincronizar github drive', '', () => app.nuvem.enviar(), () => app.projeto),
    a('Nuvem: contas e destinos', 'nuvem contas github drive onedrive dropbox conectar', '', () => app.nuvem.abrirTela(), () => app.projeto),
    a('Revisar o PDF', 'revisar revisao marcar caneta', '', () => app.revisar(), () => app.projeto),
    a('Preparar para enviar (.zip para arXiv ou revista)', 'enviar zip pacote arxiv revista submeter submissao orientador compactar', '', () => app.prepararEnvio(), () => app.projeto && !app.projeto.somenteLeitura),
    a('Comparar versões (PDF com diferenças / latexdiff)', 'comparar versoes diff latexdiff diferencas revisao git orientador', '', () => app.compararVersoes(), () => app.projeto && !app.projeto.somenteLeitura),
    a('Colar planilha ou CSV como tabela LaTeX', 'colar tabela csv planilha excel calc booktabs tabular dados laboratorio', '', () => app.colarComoTabela(), () => app.projeto && !app.projeto.somenteLeitura),
    a('Transcrever scan (PDF ou fotos → projeto LaTeX)', 'scan transcrever ocr foto caderno imagem pdf agente ia novo projeto', '', () => app.transcreverScan(), () => true),
    a('Estatísticas e contagem de palavras', 'estatisticas contar palavras caracteres equacoes figuras resumo congresso', '', () => app.mostrarEstatisticas(), () => app.projeto),
    a('Negrito (\\textbf)', 'negrito bold textbf formatar selecao', at('negrito'), () => app.editor.envolver('\\textbf{', '}'), () => app.projeto && app.editor.atual),
    a('Itálico (\\emph)', 'italico enfase emph formatar selecao', at('italico'), () => app.editor.envolver('\\emph{', '}'), () => app.projeto && app.editor.atual),
    a('Sumário do PDF (capítulos e seções)', 'sumario indice capitulos secoes outline pdf livro', '', () => app.visor.alternarSumario(), () => !!app.visor?._outline?.length),
    a('Buscar no PDF', 'buscar procurar localizar pdf texto', 'Ctrl+F', () => app.visor.abrirBusca(), () => !!app.visor?.paginas?.length),
    a('Revisar cartões de estudo', 'cartoes estudo revisar estudar flashcards anki memorizar duvidas leitura', '', () => app.revisarCartoes()),
    a('Minhas equações (as que você salvou)', 'minhas equacoes salvas guardadas favoritas formulas formulario', '', () => app.abrirFormulario()),
    a('Salvar a equação do cursor em Minhas equações', 'salvar guardar formula equacao minhas equacoes favorita formulario', '', () => app.guardarNoFormulario(), () => app.projeto),
    a('Histórico do projeto (versões guardadas sozinhas)', 'historico versoes antigas restaurar voltar desfazer ontem copia backup', '', () => app.abrirHistorico(), () => app.projeto),
    a('Citar por DOI, arXiv, INSPIRE ou ISBN', 'citar referencia doi arxiv inspire inspirehep isbn livro bibtex bib artigo bibliografia cite', '', () => app.citarPorIdentificador(), () => app.projeto && !app.projeto.somenteLeitura),
    a('Novo comando deste projeto', 'novo comando criar projeto macro', '', () => app.novoComandoProjeto(), () => app.projeto && !app.projeto.somenteLeitura),
    a('Configurações', 'configuracoes preferencias opcoes temas', at('configuracoes'), () => import('./config.js').then((c) => c.abrirConfiguracoes(app))),
    a('Ver o tutorial', 'tutorial ajuda gato', '', () => app.iniciarTutorial()),
  ];
}

export function abrir(app) {
  const pal = $('#paleta');
  pal.innerHTML = '<div class="paleta-caixa busca-geral"><input placeholder="Buscar comando, símbolo ou ação… (ex.: integral, seta, alfa, figura, eq label)" spellcheck="false"><div class="paleta-lista"></div></div>';
  pal.classList.add('aberta');
  const inp = $('input', pal), lista = $('.paleta-lista', pal);
  const ativos = app._tiposAtivos();
  // tudo o que dá para achar
  const todos = [];
  for (const c of app.comandos?.comuns || []) todos.push({ tipo: 'comando', c, grupo: 'Comuns', ordem: 0 });
  for (const c of app._comandosProjeto()) todos.push({ tipo: 'comando', c, grupo: c.detectado ? 'Seu \\newcommand' : 'Deste projeto', ordem: 0 });
  for (const t of app.comandos?.tipos || []) for (const c of t.comandos) todos.push({ tipo: 'comando', c, grupo: t.nome, ordem: ativos.includes(t) ? 0 : 2 });
  for (const f of app.formulario || []) todos.push({ tipo: 'formula', f, ordem: 0 });         // Minhas equações (3.13)
  for (const [latex, chaves] of SIMBOLOS) todos.push({ tipo: 'simbolo', latex, chaves, ordem: 1 });
  for (const a of acoes(app)) if (a.quando()) todos.push({ ...a, ordem: 3 });
  for (const it of todos) {
    it.texto = norm(it.tipo === 'comando' ? `${it.c.rotulo} ${it.c.nome} ${it.c.modelo} ${it.grupo}` : it.tipo === 'formula' ? `${it.f.nome} ${it.f.assunto} ${it.f.latex} formulario equacao` : it.tipo === 'simbolo' ? `${it.latex} ${it.chaves} simbolo` : `${it.rotulo} ${it.chaves} acao`);
    it.palavras = it.texto.split(/[^a-z0-9\\]+/).filter(Boolean);
    it.titulo = norm(it.tipo === 'comando' ? `${it.c.rotulo} ${it.c.nome}` : it.tipo === 'formula' ? it.f.nome : it.tipo === 'simbolo' ? it.chaves.split(' ').slice(0, 3).join(' ') : it.rotulo);
  }
  let itens = [], foco = 0;
  const pontos = (it, termos, q) => {
    let p = 0;
    for (const t of termos) {
      if (it.palavras.some((w) => w === t)) p += 5;
      else if (it.palavras.some((w) => w.startsWith(t))) p += 3;
      else if (it.texto.includes(t)) p += 1;
      else return null;
    }
    if (it.titulo.startsWith(q)) p += 6;
    else if (it.titulo.includes(q)) p += 3;
    return p - it.ordem * 0.5;
  };
  const previa = (it) => {
    if (it.tipo === 'simbolo') {
      try { return window.katex.renderToString(it.latex, { throwOnError: false, output: 'html' }); } catch { return esc(it.latex); }
    }
    if (it.tipo === 'comando') return esc(it.c.rotulo);
    if (it.tipo === 'formula') return formulario.desenhar(it.f.latex, false);
    return '›';
  };
  const desenhar = () => {
    const q = norm(inp.value.trim()), termos = q.split(/\s+/).filter(Boolean);
    if (!termos.length) itens = todos.filter((it) => it.tipo === 'comando' && it.ordem === 0).slice(0, 40);
    else itens = todos.map((it) => ({ it, p: pontos(it, termos, q) })).filter((x) => x.p != null).sort((a, b) => b.p - a.p).map((x) => x.it).slice(0, 80);
    // colou um DOI, arXiv, INSPIRE-HEP ou ISBN: a primeira opção é citar a obra
    const bruto = inp.value.trim();
    if (app.projeto && !app.projeto.somenteLeitura && (/10\.\d{4,9}\/\S+/.test(bruto) || /^(arxiv:\s*)?\d{4}\.\d{4,5}(v\d+)?$/i.test(bruto) || /arxiv\.org\/(abs|pdf)\//i.test(bruto) || /^[a-z-]+(\.[A-Z]{2})?\/\d{7}$/.test(bruto) || /inspirehep\.net\/(literature|record)\/\d+/i.test(bruto) || /^inspire(hep)?:\s*\d{4,10}$/i.test(bruto) || /^(isbn(?:-?1[03])?[:\s]*)?(97[89][-\s]?[0-9-\s]{10,14}|[0-9][-\s0-9]{8,12}[0-9Xx])$/i.test(bruto))) {
      itens = [{ tipo: 'acao', rotulo: 'Citar esta obra: buscar a referência, pôr no .bib e inserir o \\cite aqui', chaves: '', atalho: '', fazer: () => app.citarPorIdentificador(bruto) }, ...itens];
    }
    foco = Math.min(foco, Math.max(0, itens.length - 1));
    lista.innerHTML = itens.length ? '' : '<div class="busca-vazio">Nada encontrado. Tente outra palavra (em português ou inglês), parte do código LaTeX ou o nome do símbolo.</div>';
    itens.forEach((it, k) => {
      const nome = it.tipo === 'comando' ? (it.c.nome || it.c.rotulo) : it.tipo === 'formula' ? it.f.nome : it.tipo === 'simbolo' ? it.chaves.split(' ').slice(0, 4).join(' ') : it.rotulo;
      const detalhe = it.tipo === 'simbolo' ? it.latex : it.tipo === 'comando' ? it.grupo : it.tipo === 'formula' ? `Minhas equações${it.f.assunto ? ' · ' + it.f.assunto : ''}` : 'Ação';
      const atalho = it.tipo === 'comando' ? mostrarAtalho(it.c.atalho) : it.atalho;
      const linha = el(`<div class="paleta-item busca-item${k === foco ? ' foco' : ''}"><span class="busca-previa ${it.tipo}">${previa(it)}</span>
        <span class="busca-nome">${esc(nome)}</span><span class="busca-detalhe">${esc(detalhe)}</span>${atalho ? `<kbd>${esc(atalho)}</kbd>` : ''}</div>`);
      linha.onmousedown = (e) => { e.preventDefault(); usar(it); };
      // o item sob o mouse vira o selecionado (o Enter usa o mesmo que está destacado)
      linha.onmousemove = () => {
        if (foco === k) return;
        foco = k;
        $$('.paleta-item', lista).forEach((x, j) => x.classList.toggle('foco', j === k));
      };
      lista.append(linha);
    });
    $('.paleta-item.foco', lista)?.scrollIntoView({ block: 'nearest' });
  };
  const fechar = () => { pal.classList.remove('aberta'); pal.innerHTML = ''; };
  const usar = (it) => {
    fechar();
    if (!it) return;
    if (it.tipo === 'acao') { it.fazer(); return; }
    app.editor.focar();
    if (it.tipo === 'comando') app.usarComando(it.c);
    else if (!app.projeto) avisarSemProjeto(app);
    else if (it.tipo === 'formula') formulario.inserir(app, it.f.latex);
    else app.usarComando({ modelo: it.latex });
  };
  inp.addEventListener('input', () => { foco = 0; desenhar(); });
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { foco = Math.min(itens.length - 1, foco + 1); desenhar(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { foco = Math.max(0, foco - 1); desenhar(); e.preventDefault(); }
    else if (e.key === 'Enter') { usar(itens[foco]); e.preventDefault(); }
    else if (e.key === 'Escape') { fechar(); app.editor.focar(); e.preventDefault(); }
    e.stopPropagation();
  });
  pal.addEventListener('mousedown', (e) => { if (e.target === pal) { fechar(); app.editor.focar(); } });
  desenhar();
  inp.focus();
}

function avisarSemProjeto(app) { import('./ui.js').then((u) => u.avisar('Abra um projeto para inserir.', 'aviso')); }
