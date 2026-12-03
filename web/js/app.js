// PhysicsTEX — orquestra a interface: projeto, abas, editor, PDF, compilação e painéis.
import { rpc, ouvir, escutar } from './ponte.js';
import { icone, LOGO } from './icones.js';
import { $, $$, el, esc, debounce, avisar, modal, confirmar, menu, menuDe, fecharMenu, nomeDe, modalAberto, fecharModal, cancelarModal, perguntar, cliqueSemArrasto } from './ui.js';
import { Editor } from './editor.js';
import { Arvore } from './arvore.js';
import { Visor } from './visor.js';
import { Abas, ROTULOS_ESPECIAIS } from './abas.js';
import { definirDados, definirPacotes } from './latex.js';
import * as paineis from './paineis.js';
import * as config from './config.js';
import { PAPEIS } from './cores.js';
import { Revisao } from './revisao.js';
import { Tutorial } from './tutorial.js';
import { Corretor, erroEm } from './corretor.js';
import { Assistente } from './assistente.js';
import { Nuvem, baixarDaNuvem } from './nuvem.js';
import { Estrutura } from './estrutura.js';
import * as leitura from './leitura.js';
import * as atalhos from './atalhos.js';
import * as busca from './busca.js';
import { abrirTabela } from './tabela.js';
import { abrirScan } from './scan.js';
import * as formulario from './formulario.js';
import * as historico from './historico.js';
import * as cartoesRevisao from './cartoes_revisao.js';
import * as estudo from './estudo.js';

class App {
  constructor() {
    this.cfg = {};
    this.projeto = null;
    this.projetos = [];
    this.problemas = [];
    this.estadoCompilacao = null;
    this.raizAtiva = null;
    this.raizes = new Map();
    this.layout = 'abas';        // 'abas': código e PDF em abas (cada um ocupa tudo) | 'lado': lado a lado
    this.verPdf = false;          // no modo abas: a aba do PDF está à frente
    this.fontePdf = 'compilado';  // o que o lado do PDF mostra: o PDF compilado ou a cópia de revisão
    this.comandos = [];
    this.painel = 'arquivos';
    this.painelAberto = true;
    this.larguraPainel = 268;
    this.proporcao = 0.5;
    this.janelaNativa = false;
    this.temaSistema = null;
    this.inicioVisivel = false;
    this.leitura = null;          // modo leitura: { chave, nome, caminho } do PDF aberto (sem projeto)
    this.leituras = [];           // os PDFs já lidos, para a tela inicial
    this.salvarSessaoDepois = debounce(() => this.salvarSessao(), 900);
    this._tempo = { ultimaAlt: Date.now(), tick: Date.now(), pendente: 0, provisorio: 0 };
  }

  // ------------------------------------------------------------------ início
  async iniciar() {
    cliqueSemArrasto();           // WebKitGTK: o clique que mexe 2 px virava um arrastar (dois cliques para abrir uma pasta)
    this._icones();
    this.corretor = new Corretor(this);
    this.editor = new Editor(this);
    this.arvore = new Arvore(this);
    this.visor = new Visor(this);
    this.revisao = new Revisao(this);
    this.abas = new Abas(this);
    this.assistente = new Assistente(this);
    this.nuvem = new Nuvem(this);
    this.estrutura = new Estrutura(this);
    this.busca = paineis.iniciarBusca(this);
    this._eventosInterface();
    this._eventosNucleo();

    const ini = await rpc('iniciar');
    this.versao = ini.versao;
    this.cfg = ini.cfg;
    this.projetos = ini.projetos;
    this.leituras = ini.leituras || [];
    formulario.carregar(this);                // Minhas equações (3.13), para a lupa
    this.atualizarCartoes();                  // cartões de estudo (3.14), para a tela inicial
    this.atualizarDicionario();               // dicionário pessoal em PDF (4.1)
    this.atualizarCartoesRevisao();           // cartões de revisão LaTeX por projeto (5.0)
    this.modelos = ini.modelos;
    this.comandos = ini.comandos || { tipos: [], comuns: [] };
    this.limites = ini.limites || {};
    this.janelaNativa = ini.janela_nativa || new URLSearchParams(location.search).has('nativa');
    this.temaSistema = ini.tema_sistema;
    this.aplicarConfig();
    this.desenharComandos();
    this.quebrarComandos(!!this.cfg.comandos_quebra, false);
    this.mostrarComandos(!!this.cfg.comandos_visiveis, false);
    escutar(ini.seq);
    paineis.desenharProjetos(this);
    paineis.desenharProblemas(this);
    if (ini.abrir?.leitura) await leitura.abrir(this, { caminho: ini.abrir.leitura });
    else if (ini.abrir) await this.abrirProjeto(ini.abrir.projeto, ini.abrir.arquivo, { silencioso: true });
    if (!this.projeto && !this.leitura) { this.mostrarPainel('arquivos', false); this.mostrarInicio(true); }
    document.body.classList.add('pronto');
    // na primeira vez, o nome; depois, o que falta instalar (ou as novidades da versão)
    setTimeout(async () => {
      if (!this.cfg.nome_confirmado && !location.hash) await config.perguntarNome(this);
      if (ini.dependencias?.falta_obrigatorio) config.avisoDependencias(this, ini.dependencias);
      else if ((ini.cfg.projetos || []).length && this.cfg.novidades_vistas !== this.versao) config.novidades(this);
    }, 400);
    rpc('pacotes').then(definirPacotes).catch(() => {});
    setInterval(() => this._tempoTick(), 10000);
    window.dispatchEvent(new Event('ptex-pronta'));
    // testes: index.html#tutorial-N abre o tutorial direto no passo N
    const m = /^#tutorial(?:-(\d+))?$/.exec(location.hash);
    if (m) this.iniciarTutorial(+(m[1] || 0));
  }

  _icones() {
    const pares = {
      '#bt-inicio': 'inicio', '[data-painel=arquivos]': 'arquivos', '[data-painel=problemas]': 'problemas',
      '[data-painel=projetos]': 'projetos', '[data-painel=nuvem]': 'nuvem', '[data-painel=estrutura]': 'estrutura', '#bt-compilar': 'compilar', '#bt-config': 'config',
      '#bt-novo-arquivo': 'novoArquivo', '#bt-nova-pasta': 'novaPasta', '#bt-recolher': 'recolher',
      '#busca-maiusculas': 'maiusculas', '#busca-palavra': 'palavra', '#busca-regex': 'regex',
      '#bt-painel': 'painel', '#bt-lado': 'lado', '#bt-comandos-abas': 'sigma', '#bt-pdf-pacote': 'enviar', '#bt-buscar-cmd': 'busca', '#bt-pdf-duas': 'duasPaginas',
      '#bt-comandos-ant': 'setaEsq', '#bt-comandos-prox': 'setaDir', '#bt-comandos-quebra': 'quebra', '#bt-comandos-gerenciar': 'config',
      '#bt-abas-ant': 'setaEsq', '#bt-abas-prox': 'setaDir',
      '#bt-zoom-menos': 'menos', '#bt-zoom-mais': 'mais', '#bt-zoom-largura': 'largura', '#bt-zoom-pagina': 'pagina',
      '#bt-pdf-escuro': 'lua', '#bt-pdf-revisao': 'revisao', '#pdf-voltar': 'setaEsq', '#bt-assistente': 'assistente',
          };
    for (const [s, n] of Object.entries(pares)) for (const b of $$(s)) b.insertAdjacentHTML('afterbegin', icone(n));
    $('#bt-proj-novo').innerHTML = icone('mais') + 'Novo projeto';
    $('#bt-proj-abrir').innerHTML = icone('pastaAbrir') + 'Adicionar projeto';
    $('#bt-proj-varios').innerHTML = icone('projetos') + 'Adicionar vários projetos';
    $('#vazio-editor').innerHTML = `<div><div class="vazio-logo">${LOGO}</div><div class="atalhos-vazio">
      <span>Abrir arquivo</span><span><kbd>Ctrl</kbd> <kbd>P</kbd></span>
      <span>Salvar e compilar</span><span><kbd>Ctrl</kbd> <kbd>S</kbd></span>
      <span>Buscar no projeto</span><span><kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>F</kbd></span>
      <span>Barra lateral</span><span><kbd>Ctrl</kbd> <kbd>B</kbd></span>
      <span>Configurações</span><span><kbd>Ctrl</kbd> <kbd>,</kbd></span></div></div>`;
  }

  // ------------------------------------------------------------------ configuração e tema
  async mudarConfig(mud) {
    const antes = { ...this.cfg };
    this.cfg = await rpc('config', { valores: mud });
    this.aplicarConfig();
    if ('mostrar_ocultos' in mud && antes.mostrar_ocultos !== this.cfg.mostrar_ocultos && this.projeto) {
      this.arvore.definir(await rpc('arvore'));
    }
    if (['mostrar_avisos', 'mostrar_caixas', 'motor'].some((k) => k in mud) && this.projeto) this.compilar();
    if (['ortografia', 'ortografia_ingles'].some((k) => k in mud)) { this.corretor.limpar(); this.editor.reverificarOrtografia(); }
  }

  aplicarTema() {
    const modo = this.cfg.tema_modo || 'escuro';
    const sistema = this.temaSistema || (matchMedia('(prefers-color-scheme: dark)').matches ? 'escuro' : 'claro');
    const escuro = modo === 'escuro' || (modo === 'sistema' && sistema === 'escuro');
    const raiz = document.documentElement;
    let tema = escuro ? (this.cfg.tema_escuro || 'grafite') : (this.cfg.tema_claro || 'papel');
    // tema personalizado: o tema base cuida da janela; as cores escolhidas entram por cima, uma variável por tipo de código
    for (const [v] of PAPEIS) raiz.style.removeProperty(v);
    if (tema.startsWith('p:') || tema === 'personalizado') {
      const lista = this.cfg.temas_personalizados || [];
      const pers = lista.find((t) => 'p:' + t.id === tema) || (tema === 'personalizado' ? lista[0] : null);
      tema = pers?.base || (escuro ? 'grafite' : 'papel');
      for (const [v, c] of Object.entries(pers?.cores || {})) if (PAPEIS.some(([x]) => x === v) && /^#[0-9a-f]{6}$/i.test(c)) raiz.style.setProperty(v, c);
    }
    raiz.dataset.tema = tema;
    // cor de destaque escolhida pelo usuário (vazia = a do tema)
    const c = this.cfg.cor_destaque;
    for (const k of ['--destaque', '--destaque-suave', '--selecao', '--destaque-texto']) raiz.style.removeProperty(k);
    if (c) {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255);
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      raiz.style.setProperty('--destaque', c);
      raiz.style.setProperty('--destaque-suave', `color-mix(in srgb, ${c} 15%, transparent)`);
      raiz.style.setProperty('--selecao', `color-mix(in srgb, ${c} 26%, transparent)`);
      raiz.style.setProperty('--destaque-texto', lum > 0.55 ? '#10131a' : '#ffffff');
    }
    if (this.janelaNativa) {
      const v = getComputedStyle(raiz);
      const cor = (k) => v.getPropertyValue(k).trim();
      rpc('janela', { acao: 'cores', dados: { fundo: cor('--fundo-3'), borda: cor('--borda'), texto: cor('--texto-2'), destaque: cor('--destaque'),
        escuro, botoes: this.cfg.tamanho_botoes_janela || 22 } }).catch(() => {});
    }
  }

  aplicarConfig() {
    this.aplicarTema();
    this.editor.aplicarConfig();
    this.visor.aplicarConfig();
    // a barra de ícones só se oculta pelo botão da barra de cima (antes do minimizar); sem essa barra, fica sempre à vista
    const podeOcultar = this.janelaNativa && !this.cfg.barra_sistema;
    const oculta = !!this.cfg.barra_auto && podeOcultar;
    $('#app').classList.toggle('barra-auto', oculta);
    if (podeOcultar) rpc('janela', { acao: 'trilho', dados: !oculta }).catch(() => {});
    $('#principal').classList.toggle('pdf-esquerda', this.cfg.pdf_lado === 'esquerda' || !!this.leitura);   // na leitura, o PDF à esquerda
    $('#app').classList.toggle('sem-revisao', this.cfg.revisao_ativa === false);
    this.assistente?._desenharTopo();
    if (this.cfg.revisao_ativa === false && this.fontePdf === 'revisao') this.mostrarFonte('compilado');
    this.abas?.render();
    document.body.classList.toggle('sem-animacoes', this.cfg.animacoes === false);
    $('#app').style.setProperty('--ic-tam', (this.cfg.tamanho_icones || 20) + 'px');
    // as margens laterais da página acompanham as 8 px da barra de cima (que não sofre o zoom da página)
    $('#app').style.setProperty('--margem-x', (this.janelaNativa && !this.cfg.barra_sistema ? 8 / (this.cfg.escala_interface || 1) : 8).toFixed(2) + 'px');
    $('#bt-comandos-abas').classList.toggle('oculto', this.janelaNativa && !this.cfg.barra_sistema);
    requestAnimationFrame(() => this._altComandos());
    this.arvore.definirTamanho(this.cfg.tamanho_arvore, this.larguraPainel);
    if (this.inicioVisivel) paineis.desenharInicio(this);
  }

  alternarTrilho() { this.mudarConfig({ barra_auto: !this.cfg.barra_auto }); }

  // ------------------------------------------------------------------ tempo dedicado ao projeto
  // Conta só com o projeto na tela (não na tela inicial) e enquanto há atividade: editar, salvar, marcar a revisão,
  // rolar o código ou o PDF (abrir o projeto ou voltar a ele também começa a contar). Uma pausa de até 2 minutos
  // entra na conta (pensar, ler a página); passados 2 minutos parado, a tela está só aberta, e esse tempo parado
  // não entra: o que corre desde a última atividade fica provisório até a próxima.
  registrarAtividade() {
    const t = this._tempo;
    t.pendente += t.provisorio;
    t.provisorio = 0;
    t.ultimaAlt = Date.now();
  }

  _tempoTick() {
    const t = this._tempo, agora = Date.now();
    const dt = Math.min(agora - t.tick, 20000);          // computador suspenso não vira horas de trabalho
    t.tick = agora;
    if (!this.projeto || this.projeto.somenteLeitura || this.inicioVisivel) return;
    if (agora - t.ultimaAlt > 2 * 60000) { t.provisorio = 0; return; }
    t.provisorio += dt;
    if (t.pendente >= 60000) this._tempoEnviar();
  }

  async _tempoEnviar() {
    const s = Math.round(this._tempo.pendente / 1000);
    this._tempo.pendente = 0;
    if (s >= 1 && this.projeto && !this.projeto.somenteLeitura) await rpc('tempo', { segundos: s }).catch(() => {});
  }

  // ------------------------------------------------------------------ tutorial
  // Aparece na tela inicial na primeira vez (ou por 10 minutos depois de pedido nas configurações).
  tutorialVisivel() {
    return this.cfg.tutorial_estado === 'pendente' || (this.cfg.tutorial_ate || 0) > Date.now() / 1000;
  }

  async iniciarTutorial(passo = 0) {
    if (this.tutorial?.ativo) return;
    let r;
    try { r = await rpc('tutorial_preparar'); } catch (e) { avisar(e.message, 'erro'); return; }
    this._projetoAntesDoTutorial = this.projeto && !this.projeto.somenteLeitura ? this.projeto.caminho : null;
    await this.abrirProjeto(r.caminho);
    if (!this.projeto?.somenteLeitura) return;
    // começa sempre do mesmo jeito: código na frente, árvore aberta, barra de ícones à vista
    this._trilhoAntes = this.cfg.barra_auto;
    $('#app').classList.remove('barra-auto');
    this.definirLayout('abas');
    this.mostrarPainel('arquivos', true);
    this.mostrarComandos(false, false);
    this.mostrarCodigo();
    // o tutorial começa pela tela inicial (o projeto de exemplo fica aberto por trás; os passos do PDF esperam ele ficar pronto)
    this.mostrarInicio(true);
    this.tutorial = new Tutorial(this);
    this.tutorial.iniciar(passo);
  }

  async fimTutorial(concluido) {
    await this.mudarConfig({ tutorial_estado: 'feito', tutorial_ate: 0 });
    if (this._trilhoAntes) $('#app').classList.add('barra-auto');
    const voltar = this._projetoAntesDoTutorial;
    await this.fecharProjeto();
    if (voltar) { await this.abrirProjeto(voltar, null, { silencioso: true }); this.mostrarInicio(true); }   // volta para onde estava: a tela inicial
    if (concluido) avisar('Tutorial concluído. Para ver de novo: Configurações → Sobre.', 'ok', { tempo: 5000 });
  }

  // fecha o projeto atual e volta para a tela inicial
  async fecharProjeto() {
    if (!this.projeto) return;
    await this.salvarSessao();
    await rpc('fechar_projeto').catch(() => {});
    this._limparProjeto();
    $('#app').classList.add('sem-projeto');
    rpc('janela', { acao: 'titulo', dados: 'PhysicsTEX' }).catch(() => {});
    this.mostrarInicio(true);
  }

  // tira o projeto da página (o núcleo já o fechou)
  _limparProjeto() {
    for (const c of [...this.editor.docs.keys()]) this.editor.fechar(c);
    this.editor.esvaziar();
    this.abas.lista = [];
    this.abas.ativa = null;
    this.raizes.clear();
    this.problemas = [];
    this.estadoCompilacao = null;
    this.editor.definirProblemas([]);
    this.visor.limpar();
    this.projeto = null;
    if (this.assistente.visivel) this.assistente.alternar(false);
    this.raizAtiva = null;
    this.fontePdf = 'compilado';
    this.revisao.info = { existe: false };
    this.revisao.itens = [];
    this.abas.render();
    this.atualizarSelo();
    paineis.desenharProblemas(this);
    this.desenharComandos();
  }

  // ------------------------------------------------------------------ modo leitura (PDF sem projeto)
  lerPdf() { return leitura.escolher(this); }
  abrirLeitura(origem) { return leitura.abrir(this, origem); }
  irParaMarca(rotulo) { leitura.irParaMarca(this, rotulo); }

  // ------------------------------------------------------------------ tela inicial
  mostrarInicio(ver = true) {
    if (!this.projeto && !this.leitura) ver = true;     // sem projeto nem PDF, a tela inicial é a única tela
    this.inicioVisivel = ver;
    $('#inicio').classList.toggle('oculto', !ver);
    $('#app').classList.toggle('no-inicio', ver);
    $('#bt-inicio').classList.toggle('ativo', ver);
    this._botoesComandos();
    requestAnimationFrame(() => this._altComandos());
    this.registrarAtividade();                  // ir e voltar da tela inicial é uma ação (e fecha a conta do que corria)
    if (ver) {
      this.atualizarCartoes();           // dúvidas respondidas desde a última vez viram cartões
      this.atualizarDicionario();        // trechos traduzidos no modo leitura alimentam o Dicionário Pessoal (PDF)
      this.atualizarCartoesRevisao();    // cartões de revisão LaTeX por projeto (5.0)
    }
    if (ver) {
      if (this.leitura) leitura.salvarPosicao(this);
      paineis.desenharInicio(this);
      this._tempoEnviar().then(() => Promise.all([rpc('projetos'), rpc('leituras')])).then(([p, l]) => {
        this.projetos = p; this.leituras = l;
        if (this.inicioVisivel) paineis.desenharInicio(this);
      }).catch(() => {});
    } else if (this.leitura) this.visor.focar();
    else this.editor.focar();
  }

  // ------------------------------------------------------------------ projetos
  async abrirProjeto(caminho, arquivo = null, { silencioso = false } = {}) {
    if (this.projeto && this.projeto.caminho === caminho && !arquivo) { this.mostrarInicio(false); return; }
    if (this.projeto && this.projeto.caminho !== caminho) {
      if (!(await this._confirmarSujos('Trocar de projeto'))) return;
      await this.salvarSessao();
    }
    if (this.leitura) await leitura.salvarPosicao(this);
    let r;
    try { r = await rpc('abrir_projeto', { caminho }); } catch (e) {
      if (!silencioso) avisar(e.message, 'erro');
      return;
    }
    leitura.limpar(this);
    for (const c of [...this.editor.docs.keys()]) this.editor.fechar(c);
    this.editor.esvaziar();
    this.abas.lista = [];
    this.abas.ativa = null;
    this.raizes.clear();
    this.problemas = [];
    this.estadoCompilacao = null;
    this.editor.definirProblemas([]);
    this.visor.limpar();
    this.visor.posicoes = {};
    this.projeto = { caminho: r.caminho, nome: r.nome, principal: r.principal, shellEscape: !!r.shell_escape, somenteLeitura: !!r.somente_leitura };
    this.comandosProjeto = { comandos: [], detectados: [], ignorados: [] };
    this.carregarComandosProjeto();
    if (this.assistente.visivel) this.assistente.carregar();     // a conversa é de cada projeto
    this.nuvem.atualizar();
    if (this.estrutura.visivel()) this.estrutura.atualizar();
    this._tempo.pendente = 0;
    this._tempo.provisorio = 0;                 // o que corria era do projeto anterior
    this.registrarAtividade();
    $('#app').classList.remove('sem-projeto');
    $('#titulo-projeto').textContent = r.nome;
    rpc('janela', { acao: 'titulo', dados: `${r.nome} — PhysicsTEX` }).catch(() => {});
    const s = r.sessao || {};
    this.arvore.expandidas = new Set(s.expandidas || []);
    this.arvore.marcas = new Map();
    this.arvore.definir(r.arvore, r.principal);
    // sessões anteriores à 1.2 não tinham o modo abas: começam nele (código ocupando tudo)
    this.layout = s.v === 2 && s.layout === 'lado' ? 'lado' : 'abas';
    this.verPdf = s.v === 2 && this.layout === 'abas' && !!s.verPdf;
    await this.revisao.carregarInfo();
    this.fontePdf = s.fontePdf === 'revisao' && this.revisao.disponivel ? 'revisao' : 'compilado';
    this.painel = s.painel || 'arquivos';
    this.painelAberto = s.painelAberto ?? true;
    this.larguraPainel = s.larguraPainel || this.larguraPainel;
    this.proporcao = s.proporcao || this.proporcao;
    this._posicoes = s.posicoes || {};
    for (const [raiz, pos] of Object.entries(s.pdf || {})) this.visor.restaurar(raiz, pos);
    this.aplicarLayout();
    this.mostrarPainel(this.painel, this.painelAberto);
    this.mostrarInicio(false);
    paineis.desenharProblemas(this);
    this.atualizarSelo();
    this.projetos = await rpc('projetos');
    paineis.desenharProjetos(this);

    const abas = (s.abas || []).filter((a) => this.arvore.existe(a.c));
    for (const a of abas) this.abas.lista.push({ c: a.c, previa: false });
    let ativa = arquivo && this.arvore.existe(arquivo) ? arquivo : (abas.some((a) => a.c === s.ativa) ? s.ativa : null);
    if (!ativa && !abas.length && r.principal) ativa = r.principal;
    if (ativa) await this.abrirArquivo(ativa, { previa: false, focar: true });
    else if (abas.length) await this.ativarAba(abas[0].c);
    else this.abas.render();
    if (!this.raizAtiva || !ativa) await this.definirRaiz(s.raiz && this.arvore.existe(s.raiz) ? s.raiz : r.principal);
    if (this.fontePdf === 'revisao') { await this.visor.carregar('::revisao', this.revisao.info.versao); this.abas.render(); }
    this.atualizarDadosCompletar();
    this.tipos = (await rpc('tipos').catch(() => null)) || [];
    this.desenharComandos();
    this._rascunhos = new Map();
    this._oferecerRascunhos();
  }

  async abrirPasta() {
    const p = await rpc('escolher_pasta', { titulo: 'Adicionar projeto: escolha a pasta dele' });
    if (p) { await rpc('adicionar_projeto', { caminho: p }); await this.abrirProjeto(p); }
  }

  async adicionarVarios() {
    const p = await rpc('escolher_pasta', { titulo: 'Pasta que contém vários projetos' });
    if (!p) return;
    const r = await rpc('adicionar_pasta', { caminho: p });
    this.projetos = r.projetos;
    paineis.desenharProjetos(this);
    if (this.inicioVisivel) paineis.desenharInicio(this);
    avisar(r.adicionados ? `${r.adicionados} projeto${r.adicionados === 1 ? '' : 's'} adicionado${r.adicionados === 1 ? '' : 's'}.` : 'Não achei documentos LaTeX nas subpastas.', r.adicionados ? 'ok' : 'aviso');
    if (!this.projeto && !this.inicioVisivel) this.mostrarPainel('projetos');
  }

  novoProjeto() { return config.novoProjeto(this); }
  transcreverScan() { return abrirScan(this); }

  async definirPrincipal(c) {
    try {
      const p = await rpc('principal', { c });
      this.projeto.principal = p;
      this.raizes.clear();
      this.arvore.definir(this.arvore.dados, p);
      this.abas.render();
      avisar(`${nomeDe(p)} agora é o arquivo principal.`, 'ok');
      await this.definirRaiz(await this._raizDe(this.abas.ativa));
    } catch (e) { avisar(e.message, 'erro'); }
  }

  // Citar por DOI ou arXiv (3.9): o núcleo busca a referência no doi.org e grava no .bib; aqui entra o \cite no cursor
  async citarPorIdentificador(texto = null) {
    if (!this.projeto || this.projeto.somenteLeitura) return;
    const c = this.editor.atual, v = this.editor.view;
    const pos = c && /\.tex$/i.test(c) ? v.state.selection.main.head : null;
    if (!texto) {
      texto = await perguntar('Citar por DOI, arXiv, INSPIRE ou ISBN', 'Cole o DOI (10.1103/…), arXiv (1706.03762), link do INSPIRE-HEP ou ISBN de um livro', '');
      if (!texto || !texto.trim()) return;
    }
    const sair = avisar('Buscando a referência na internet…', 'info', { tempo: 0 });
    let r;
    try { r = await rpc('referencia', { texto: texto.trim(), raiz: this.raizAtiva }); } catch (e) { sair(); avisar(e.message, 'erro', { tempo: 8000 }); return; }
    sair();
    // dentro de um \cite{…} já aberto, só a chave; senão o \cite inteiro
    if (pos != null && this.editor.atual === c) {
      const antes = v.state.sliceDoc(Math.max(0, pos - 200), pos);
      const aberto = /\\[a-zA-Z]*cite[a-zA-Z]*\*?(\[[^\]]*\])*\{([^}]*)$/.exec(antes);
      const ins = aberto ? (aberto[2] && !/,\s*$/.test(aberto[2]) ? ',' : '') + r.chave : `\\cite{${r.chave}}`;
      v.dispatch({ changes: { from: pos, insert: ins }, selection: { anchor: pos + ins.length }, userEvent: 'input' });
      v.focus();
    }
    const quem = [r.autor, r.ano].filter(Boolean).join(', ');
    avisar(r.nova ? `${r.chave} entrou em ${r.bib}${r.titulo ? `: ${r.titulo}` : ''}${quem ? ` (${quem})` : ''}.${r.aviso ? ' ' + r.aviso : ''}`
      : `Esse artigo já estava em ${r.bib}, como ${r.chave}.`, r.aviso ? 'aviso' : 'ok', { tempo: r.aviso ? 14000 : 7000 });
    if (r.nova) { this.arvore.definir(await rpc('arvore')); this.atualizarDadosCompletar(); }
  }

  // Pacote para enviar (3.9): .zip com só o que o documento usa, na pasta do projeto
  async prepararEnvio() {
    if (!this.projeto || this.projeto.somenteLeitura) return;
    if (this.editor.sujos().length) await this.salvar({ compilar: false });
    let r;
    try { r = await rpc('pacote_envio', { raiz: this.raizAtiva }); } catch (e) { avisar(e.message, 'erro', { tempo: 8000 }); return; }
    const kb = Math.max(1, Math.round(r.tamanho / 1024));
    this.arvore.definir(await rpc('arvore'));
    avisar(`${r.zip} pronto: ${r.arquivos.length} arquivos, ${kb} KB (só o que o documento usa, com a bibliografia já pronta). Clique para ver na pasta.`, 'ok',
      { tempo: 10000, clique: () => rpc('mostrar_na_pasta', { c: r.zip }) });
  }

  // Comparar versões com latexdiff (3.10 / 3.11): escolhe commit do Git ou outro .tex e gera <doc>-diff.pdf
  async compararVersoes() {
    if (!this.projeto || this.projeto.somenteLeitura) return;
    if (this.editor.sujos().length) await this.salvar({ compilar: false });
    let origens;
    try { origens = await rpc('comparar_origens', { raiz: this.raizAtiva }); } catch (e) { avisar(e.message, 'erro', { tempo: 8000 }); return; }
    const commits = origens.commits || [], arquivos = origens.arquivos || [];
    if (!commits.length && !arquivos.length) {
      avisar('Não encontrei commits no Git nem outro arquivo .tex neste projeto para comparar.', 'aviso', { tempo: 8000 });
      return;
    }
    const opcoes = [
      ...commits.map((c, idx) => `<option value="git:${esc(c.hash)}">${idx === 0 ? 'Último commit — ' : ''}${esc(c.hash)} (${esc(c.quando)}): ${esc(c.msg.slice(0, 70))}</option>`),
      ...arquivos.map((a) => `<option value="arq:${esc(a)}">Arquivo: ${esc(a)}</option>`),
    ].join('');
    const corpo = el(`<div class="diff-modal">
      <p>Escolha a versão anterior para comparar com o documento atual:</p>
      <select class="entrada" id="diff-origem" style="width:100%;margin-top:8px">${opcoes}</select>
    </div>`);
    const ok = await modal({
      titulo: 'Comparar versões (latexdiff)', corpo,
      botoes: [{ texto: 'Cancelar', valor: false }, { texto: 'Gerar PDF de diferenças', valor: true, classe: 'primario' }],
    });
    if (!ok) return;
    const escVal = $('#diff-origem', corpo).value || '';
    const args = { raiz: this.raizAtiva };
    if (escVal.startsWith('git:')) args.ref_git = escVal.slice(4);
    else if (escVal.startsWith('arq:')) args.arquivo_antigo = escVal.slice(4);
    const sair = avisar('Gerando PDF com as diferenças (latexdiff)…', 'info', { tempo: 60000 });
    let r;
    try { r = await rpc('comparar_versoes', args); } catch (e) { sair(); avisar(e.message, 'erro', { tempo: 9000 }); return; }
    sair();
    this.arvore.definir(await rpc('arvore'));
    avisar(`${r.pdf} pronto (comparado com ${r.origem}). Clique para abrir.`, 'ok',
      { tempo: 10000, clique: () => this.abrirArquivo(r.pdf) });
  }

  // Colar planilha / CSV como tabela LaTeX (3.11)
  colarComoTabela() {
    if (!this.projeto || this.projeto.somenteLeitura) return;
    abrirTabela(this);
  }

  // Estatísticas e contagem de palavras do documento (3.11)
  async mostrarEstatisticas() {
    if (!this.projeto) return;
    if (this.editor.sujos().length) await this.salvar({ compilar: false });
    let r;
    try { r = await rpc('estatisticas', { c: this.editor.atual, raiz: this.raizAtiva }); } catch (e) { avisar(e.message, 'erro'); return; }
    const bloco = (titulo, st) => !st ? '' : `<div class="est-bloco">
      <h4>${esc(titulo)}${st.arquivos > 1 ? ` <span>(${st.arquivos} arquivos .tex)</span>` : ''}</h4>
      <div class="est-grade">
        <div><b>${st.palavras.toLocaleString('pt-BR')}</b><span>palavras</span></div>
        <div><b>${st.caracteres.toLocaleString('pt-BR')}</b><span>caracteres</span></div>
        <div><b>${st.minutos ? `~${st.minutos} min` : '0 min'}</b><span>leitura</span></div>
        <div><b>${st.equacoes}</b><span>equações</span></div>
        <div><b>${st.figuras}</b><span>figuras</span></div>
        <div><b>${st.tabelas}</b><span>tabelas</span></div>
        <div><b>${st.citacoes}</b><span>citações</span></div>
        <div><b>${st.secoes}</b><span>seções</span></div>
      </div>
    </div>`;
    const mesmo = r.arquivo && r.documento && r.arquivo.nome === r.documento.nome && (r.documento.arquivos || 1) === 1;
    const html = (r.documento ? bloco(`Documento inteiro (${r.documento.nome})`, r.documento) : '')
      + (r.arquivo && !mesmo ? bloco(`Arquivo aberto (${r.arquivo.nome})`, r.arquivo) : '');
    if (!html) { avisar('Abra um arquivo .tex para ver as estatísticas.', 'aviso'); return; }
    const corpo = el(`<div class="est-modal">${html}<p class="est-nota">A contagem considera apenas palavras do texto real (comandos, comentários e fórmulas ficam de fora).</p></div>`);
    await modal({
      titulo: 'Estatísticas do documento', corpo,
      botoes: [{ texto: 'Fechar', valor: true, classe: 'primario' }],
    });
  }

  // cartões de estudo (3.14): as dúvidas respondidas no modo leitura, em revisão espaçada
  revisarCartoes(leitura = null, nome = '') { return estudo.revisar(this, leitura, nome); }
  async atualizarCartoes() {
    const r = await estudo.resumo();
    const mudou = JSON.stringify(r) !== JSON.stringify(this.cartoes);
    this.cartoes = r;
    if (mudou && this.inicioVisivel) paineis.desenharInicio(this);
  }

  // dicionário pessoal de inglês (4.1): trechos traduzidos no modo leitura → PDF com explicação, gramática e dicas
  async atualizarDicionario() {
    const r = await rpc('dicionario_resumo').catch(() => ({ total: 0, tem_pdf: false, ultimas: [] }));
    const mudou = JSON.stringify(r) !== JSON.stringify(this.dicionario);
    this.dicionario = r;
    if (mudou && this.inicioVisivel) paineis.desenharInicio(this);
  }
  async abrirDicionarioPdf() {
    try {
      await rpc('dicionario_abrir_pdf');
      this.atualizarDicionario();
    } catch (e) { avisar('Não consegui abrir o PDF do dicionário: ' + e.message, 'erro'); }
  }
  abrirDicionarioLeitura() { return leitura.abrir(this, { dicionario: true }); }
  abrirDicionario() { return paineis.abrirDicionario(this); }

  // cartões de revisão LaTeX (5.0): trechos selecionados na revisão de projetos, agrupados em pastas por projeto
  async atualizarCartoesRevisao() {
    const r = await cartoesRevisao.resumo();
    const mudou = JSON.stringify(r) !== JSON.stringify(this.cartoesRevisao);
    this.cartoesRevisao = r;
    if (mudou && this.inicioVisivel) paineis.desenharInicio(this);
  }
  abrirPastaCartoesRevisao(pasta) { return cartoesRevisao.abrirPasta(this, pasta); }
  estudarCartoesRevisao(opts) { return cartoesRevisao.estudarPasta(this, opts); }

  abrirFormulario() { return formulario.abrir(this); }
  abrirHistorico(c = null) { return historico.abrir(this, c); }
  guardarNoFormulario() { return formulario.guardar(this); }

  async atualizarDadosCompletar() {
    if (!this.projeto) return;
    try { definirDados(await rpc('completar')); } catch (e) { /* sem autocompletar do projeto */ }
  }

  // ------------------------------------------------------------------ arquivos e abas
  async abrirArquivo(c, { previa = false, focar = true, linha = null, coluna = 0, selecao = null } = {}) {
    if (!this.editor.tem(c)) {
      let dados;
      try { dados = await rpc('ler', { c }); } catch (e) { avisar(e.message, 'erro'); return false; }
      if (dados.tipo === 'pdf' && dados.compilado_de) {
        // o PDF compilado: a aba fixa do PDF (com a raiz certa, se o projeto tiver mais de um documento)
        if (dados.compilado_de !== this.raizAtiva) await this.definirRaiz(dados.compilado_de);
        this.mostrarPdf();
        return false;
      }
      if (dados.tipo === 'pdf' || dados.tipo === 'binario' || dados.tipo === 'grande') {
        const ok = await confirmar(nomeDe(c), dados.tipo === 'grande' ? 'O arquivo é grande demais para o editor. Abrir com outro programa?' : 'Este arquivo não é de texto. Abrir com o programa padrão do sistema?', { sim: 'Abrir' });
        if (ok) rpc('abrir_externo', { c });
        return false;
      }
      this.editor.criar(c, dados);
      this.editor.restaurarPosicao(c, this._posicoes?.[c]);
    }
    this.abas.abrir(c, { previa });
    this._mostrar(c);
    if (linha) this.editor.irPara(linha, coluna, { foco: focar });
    else if (selecao) this.editor.selecionar(selecao.linha, selecao.de, selecao.ate);
    else if (focar) this.editor.focar();
    this.salvarSessaoDepois();
    this._avisarAbertos();
    return true;
  }

  async ativarAba(c) {
    if (c === '::pdf') { this.mostrarPdf(); return; }
    if (c === '::revisao') { this.mostrarRevisao(); return; }
    if (!this.editor.tem(c)) return this.abrirArquivo(c, { previa: false });
    this.abas.ativa = c;
    this.abas.render();
    this._mostrar(c);
    this.editor.focar();
    this.salvarSessaoDepois();
  }

  _mostrar(c) {
    if (this.layout === 'abas' && this.verPdf) { this.verPdf = false; this.aplicarLayout(); }
    this.editor.mostrar(c);
    $('#vazio-editor').classList.add('oculto');
    this.arvore.selecionado = c;
    if (!c.startsWith('::')) this.arvore.revelar(c);
    // mesma raiz e PDF já aberto: nada a recarregar (a compilação já traz o PDF novo). Antes, a versão da compilação
    // ("n-hora") nunca batia com a do pdf_info (data do arquivo) e cada troca de aba relia o PDF inteiro, escondido.
    if (!c.startsWith('::')) this._raizDe(c).then((r) => { if (r && this.abas.ativa === c) this.definirRaiz(r, { carregar: !this.visor.doc }); });
  }

  async fecharAba(c) {
    const d = this.editor.doc(c);
    if (d?.sujo) {
      const r = await modal({
        titulo: 'Salvar alterações?', corpo: `<p><b>${esc(nomeDe(c))}</b> tem alterações que não foram salvas.</p>`,
        botoes: [{ texto: 'Cancelar', valor: 'c' }, { texto: 'Descartar', valor: 'd' }, { texto: 'Salvar', valor: 's', classe: 'primario' }],
      });
      if (r === 's') await this.salvar({ apenas: [c] });
      else if (r !== 'd') return;
      else this._descartarRascunhos([c]);
    }
    const proxima = this.abas.remover(c);
    this.editor.fechar(c);
    if (proxima) await this.ativarAba(proxima);
    else { this.editor.esvaziar(); $('#vazio-editor').classList.toggle('oculto', !this.projeto); }
    this.salvarSessaoDepois();
    this._avisarAbertos();
  }

  async fecharVarias(lista) {
    const sujos = lista.filter((c) => this.editor.doc(c)?.sujo);
    if (sujos.length) {
      const r = await modal({
        titulo: 'Salvar alterações?', corpo: `<p>${sujos.length} arquivo${sujos.length > 1 ? 's têm' : ' tem'} alterações não salvas: ${sujos.map((c) => `<b>${esc(nomeDe(c))}</b>`).join(', ')}.</p>`,
        botoes: [{ texto: 'Cancelar', valor: 'c' }, { texto: 'Descartar', valor: 'd' }, { texto: 'Salvar', valor: 's', classe: 'primario' }],
      });
      if (r === 's') await this.salvar({ apenas: sujos });
      else if (r !== 'd') return;
      else this._descartarRascunhos(sujos);
    }
    for (const c of lista) { this.abas.remover(c); this.editor.fechar(c); }
    if (this.abas.ativa) await this.ativarAba(this.abas.ativa);
    else { this.editor.esvaziar(); $('#vazio-editor').classList.toggle('oculto', !this.projeto); }
    this.salvarSessaoDepois();
    this._avisarAbertos();
  }

  aoMudarSujo(c, sujo) {
    if (sujo) this.abas.fixar(c);
    else if (this._rascunhos?.has(c)) { this._rascunhos.delete(c); rpc('rascunho', { c }).catch(() => {}); }   // salvo: a cópia sai
    this.abas.render();
  }
  aoEditar() { this.registrarAtividade(); this._agendarRascunhos(); }

  // ------------------------------------------------------------------ rascunhos (3.9)
  // o texto não salvo vai para uma cópia fora do projeto 2,5 s depois da última mudança; se o app ou o computador
  // cair, ao abrir o projeto de novo o app oferece recuperar (_oferecerRascunhos)
  _agendarRascunhos() {
    clearTimeout(this._tRascunhos);
    this._tRascunhos = setTimeout(() => this._gravarRascunhos(), 2500);
  }

  async _gravarRascunhos() {
    if (!this.projeto || this.projeto.somenteLeitura) return;
    this._rascunhos ||= new Map();
    for (const d of this.editor.sujos()) {
      const texto = this.editor.texto(d.c);
      if (texto == null || this._rascunhos.get(d.c) === texto) continue;
      this._rascunhos.set(d.c, texto);
      await rpc('rascunho', { c: d.c, texto }).catch(() => this._rascunhos.delete(d.c));
    }
  }

  _descartarRascunhos(lista) {
    for (const c of lista) { this._rascunhos?.delete(c); rpc('rascunho', { c }).catch(() => {}); }
  }

  async _oferecerRascunhos() {
    const lista = await rpc('rascunhos').catch(() => []);
    if (!lista.length || !this.projeto) return;
    const quando = (t) => new Date(t * 1000).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    const r = await modal({
      titulo: 'Recuperar o que não foi salvo?',
      corpo: `<p>O PhysicsTEX fechou sem salvar ${lista.length === 1 ? 'um arquivo' : `${lista.length} arquivos`} deste projeto. As alterações ficaram guardadas:</p>
        <ul class="rasc-lista">${lista.map((x) => `<li><b>${esc(x.c)}</b> <span>alterado em ${quando(x.quando)}${x.existe ? '' : ' · o arquivo não existe mais'}</span></li>`).join('')}</ul>
        <p class="rasc-nota">Recuperar abre cada arquivo com as alterações, ainda sem salvar: confira e aperte Ctrl+S. Descartar apaga as cópias.</p>`,
      botoes: [{ texto: 'Descartar', valor: 'd', classe: 'perigo' }, { texto: 'Recuperar', valor: 'r', classe: 'primario' }],
    });
    if (r === 'd') { this._descartarRascunhos(lista.map((x) => x.c)); return; }
    if (r !== 'r') return;                       // fechou a janela: pergunta de novo da próxima vez
    this._rascunhos ||= new Map();
    for (const x of lista) {
      if (!x.existe) {                           // o arquivo sumiu: volta com o texto guardado
        await rpc('salvar', { arquivos: [{ c: x.c, texto: x.texto }] }).catch((e) => avisar(e.message, 'erro'));
        this.arvore.definir(await rpc('arvore'));
      }
      await this.abrirArquivo(x.c, { previa: false });
      const v = this.editor.view;
      if (this.editor.atual === x.c && v.state.doc.toString() !== x.texto) v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: x.texto } });
      this._rascunhos.set(x.c, x.texto);
    }
    avisar(lista.length === 1 ? 'Alterações recuperadas. Confira e salve com Ctrl+S.' : `${lista.length} arquivos recuperados. Confira e salve com Ctrl+S.`, 'ok', { tempo: 7000 });
  }
  aoMoverCursor() { this.salvarSessaoDepois(); this.assistente?.atualizarContexto(); if (this.estrutura?.visivel()) this.estrutura.marcarAtual(); }

  aoMudarAbas() {
    $('#vazio-editor').classList.toggle('oculto', !this.projeto || this.abas.lista.length > 0);
    if (!this.abas.lista.length) $('#imagem-vista').classList.add('oculto');
  }

  aoRenomear(de, para) {
    for (const c of [...this.editor.docs.keys()]) {
      if (c === de) this.editor.renomear(c, para);
      else if (c.startsWith(de + '/')) this.editor.renomear(c, para + c.slice(de.length));
    }
    this.abas.renomear(de, para);
    this.raizes.clear();
    if (this.projeto.principal === de) this.projeto.principal = para;
    this._avisarAbertos();
    this.atualizarDadosCompletar();
  }

  async aoExcluir(c) {
    const fechar = this.abas.lista.map((a) => a.c).filter((x) => x === c || x.startsWith(c + '/'));
    for (const x of fechar) { this.abas.remover(x); this.editor.fechar(x); }
    if (this.abas.ativa) await this.ativarAba(this.abas.ativa); else this.editor.esvaziar();
    this._avisarAbertos();
  }

  _avisarAbertos() {
    rpc('abertos', { lista: this.abas.lista.map((a) => a.c).filter((c) => !c.startsWith('::')) }).catch(() => {});
  }

  async _confirmarSujos(acao) {
    const sujos = this.editor.sujos();
    if (!sujos.length) return true;
    const r = await modal({
      titulo: 'Salvar alterações?', corpo: `<p>${sujos.map((d) => `<b>${esc(nomeDe(d.c))}</b>`).join(', ')} ${sujos.length > 1 ? 'têm' : 'tem'} alterações não salvas.</p>`,
      botoes: [{ texto: 'Cancelar', valor: 'c' }, { texto: 'Descartar', valor: 'd' }, { texto: `Salvar e ${acao.toLowerCase()}`, valor: 's', classe: 'primario' }],
    });
    if (r === 's') { await this.salvar({ compilar: false }); return true; }
    if (r === 'd') this._descartarRascunhos(sujos.map((d) => d.c));
    return r === 'd';
  }

  // ------------------------------------------------------------------ salvar e compilar
  async salvar({ apenas = null, compilar = true, recuar = true } = {}) {
    if (!this.projeto) return;
    // recuo automático: cada .tex alterado é arrumado (ambientes, equações, chaves) antes de ir para o disco
    if (recuar && this.cfg.recuar_ao_salvar !== false) {
      for (const d of this.editor.sujos()) if (d.tipo === 'texto' && /\.tex$/i.test(d.c) && (!apenas || apenas.includes(d.c))) this.editor.recuarDoc(d.c);
    }
    const docs = this.editor.sujos().filter((d) => d.tipo === 'texto' && (!apenas || apenas.includes(d.c)));
    const arquivos = docs.map((d) => ({ c: d.c, texto: this.editor.texto(d.c), codificacao: d.codificacao, crlf: d.crlf }));
    const ativo = this.abas.ativa && !this.abas.ativa.startsWith('::') && this.editor.doc(this.abas.ativa)?.tipo === 'texto' ? this.abas.ativa : (this.projeto.principal || null);
    try {
      const r = await rpc('salvar', { arquivos, compilar: compilar ? (ativo || '') : null });
      for (const a of arquivos) this.editor.marcarSalvo(a.c, a.texto);
      for (const a of arquivos) this.raizes.delete(a.c);
      this.abas.render();
      if (r.raiz) await this.definirRaiz(r.raiz, { carregar: false });
      if (arquivos.length) this.atualizarDadosCompletar();
      if (arquivos.length) { this.corretor.esquecerIdiomas(); this.editor.reverificarOrtografia(); }   // o babel pode ter mudado
      if (arquivos.length) this.estrutura.atualizarDepois();
      if (arquivos.some((c) => /\.(tex|sty)$/.test(c))) this.carregarComandosProjeto();     // um \\newcommand novo aparece na barra
      this.registrarAtividade();
    } catch (e) {
      avisar('Não consegui salvar: ' + e.message, 'erro', { tempo: 8000 });
    }
  }

  async compilar({ forcar = false } = {}) {
    if (!this.projeto) return;
    try {
      const ativo = this.abas.ativa && !this.abas.ativa.startsWith('::') ? this.abas.ativa : null;
      const raiz = await rpc('compilar', { c: ativo, forcar });
      await this.definirRaiz(raiz, { carregar: false });
    } catch (e) { avisar(e.message, 'erro'); }
  }

  async _raizDe(c) {
    if (!c || c.startsWith('::')) return this.raizAtiva || this.projeto?.principal;
    if (!this.raizes.has(c)) this.raizes.set(c, await rpc('raiz', { c }).catch(() => null));
    return this.raizes.get(c);
  }

  async definirRaiz(raiz, { carregar = true } = {}) {
    if (!raiz) return;
    const mudou = raiz !== this.raizAtiva;
    this.raizAtiva = raiz;
    if (this.fontePdf === 'revisao') { this._pdfDesatualizado(); return; }   // a revisão fica fixa na tela
    if (mudou || carregar) {
      const info = await rpc('pdf_info', { raiz }).catch(() => ({ existe: false }));
      if (this.raizAtiva !== raiz) return;
      if (info.existe) await this.visor.carregar(raiz, info.versao);
      else if (mudou) { this.visor.limpar(raiz); }
    }
    this._pdfDesatualizado();
  }

  _pdfDesatualizado() {
    const e = this.estadoCompilacao;
    $('#pdf-desatualizado').classList.toggle('oculto', !(this.fontePdf !== 'revisao' && e && e.estado === 'erro' && e.raiz === this.raizAtiva && this.visor.doc && !this.cfg.pdf_com_erros));
  }

  atualizarSelo() {
    const n = this.problemas.filter((p) => p.tipo === 'erro').length;
    const a = this.problemas.filter((p) => p.tipo === 'aviso').length;
    const selo = $('[data-painel=problemas] .selo');
    selo.classList.toggle('oculto', !n && !a);
    selo.classList.toggle('aviso', !n);
    selo.textContent = n || a;
  }

  _aoCompilar(ev) {
    if (ev.geracao && this._geracaoCompilacao && ev.geracao < this._geracaoCompilacao) return;
    if (ev.geracao) this._geracaoCompilacao = ev.geracao;
    this.estadoCompilacao = ev;
    if (ev.estado === 'ok' || ev.estado === 'erro') this.estrutura?.atualizarDepois();     // números e páginas novos
    const bt = $('#bt-compilar');
    const rodando = ev.estado === 'iniciada' || ev.estado === 'rodando';
    bt.classList.toggle('rodando', rodando);
    $('#pdf-progresso').classList.toggle('ativo', rodando);
    if (rodando) {
      bt.classList.remove('ok', 'erro');
      bt.title = 'Compilando… (clique para parar)';
      if (this.painel === 'problemas') paineis.desenharProblemas(this);
      return;
    }
    bt.title = 'Compilar (Ctrl+S salva e compila)';
    bt.classList.toggle('ok', ev.estado === 'ok');
    bt.classList.toggle('erro', ev.estado === 'erro');
    clearTimeout(this._tOk);
    if (ev.estado === 'ok') this._tOk = setTimeout(() => bt.classList.remove('ok'), 2500);
    if (ev.estado === 'cancelada') { paineis.desenharProblemas(this); return; }
    this.problemas = ev.problemas || [];
    this.editor.definirProblemas(this.problemas);
    this.arvore.definirMarcas(this.problemas);
    this.abas.render();
    paineis.desenharProblemas(this);
    this.atualizarSelo();
    if (ev.pdf && ev.raiz === this.raizAtiva && this.fontePdf !== 'revisao') this.visor.carregar(ev.raiz, `${ev.versao}-${Date.now()}`, { forcar: true }).then(() => this._pdfDesatualizado());
    else if (ev.pdf && !this.visor.doc) this.definirRaiz(ev.raiz);
    this._pdfDesatualizado();
    if (ev.estado === 'erro') {
      const n = this.problemas.filter((p) => p.tipo === 'erro').length;
      const painelVisivel = this.painelAberto && this.painel === 'problemas';
      if (ev.falta === 'latexmk') rpc('dependencias', { novamente: true }).then((d) => config.avisoDependencias(this, d));
      else if (!painelVisivel) avisar(`A compilação tem ${n || 'alguns'} erro${n === 1 ? '' : 's'} — clique para ver`, 'erro', { tempo: 5000, clique: () => this.mostrarPainel('problemas') });
    } else if (ev.estado === 'ok') {
      this.atualizarDadosCompletar();
    }
  }

  irParaProblema(p) {
    if (!p.arquivo) return;
    this.abrirArquivo(p.arquivo, { previa: true, focar: true, linha: p.linha || 1 });
  }

  async abrirRegistro() {
    if (!this.projeto) return;
    const texto = await rpc('saida', { raiz: this.raizAtiva }).catch(() => '');
    if (this.editor.tem('::registro')) { this.abas.remover('::registro'); this.editor.fechar('::registro'); }
    this.editor.criar('::registro', { tipo: 'registro', texto: texto || '(ainda não há registro: compile primeiro)' });
    this.abas.abrir('::registro');
    this._mostrar('::registro');
    const linhas = this.editor.view.state.doc.lines;
    this.editor.irPara(linhas, 0, { piscar: false, foco: false });
  }

  // ------------------------------------------------------------------ SyncTeX
  async sincronizarParaCodigo(raiz, pagina, x, y) {
    try {
      const r = await rpc('synctex_editar', { raiz, pagina, x, y });
      if (this.layout === 'abas') {
        // em abas, o código toma o lugar do PDF e recebe o foco
        await this.abrirArquivo(r.c, { previa: true, focar: true, linha: r.linha, coluna: r.coluna });
      } else {
        // lado a lado: o código vai para a linha, mas o foco fica no PDF (as setas continuam rolando o PDF)
        await this.abrirArquivo(r.c, { previa: true, focar: false, linha: r.linha, coluna: r.coluna });
        this.visor.focar();
      }
    } catch (e) { avisar(e.message, 'aviso'); }
  }

  async sincronizarParaPdf() {
    const cur = this.editor.cursor();
    if (!cur || cur.c.startsWith('::') || !this.raizAtiva) return;
    // Linhas que de fato viram algo no PDF: \begin{...}, \end{...} e \label sozinhos não contam
    // (o SyncTeX os associa ao parágrafo de cima). Com seleção, usa as linhas selecionadas.
    const est = this.editor.view.state, doc = est.doc, sel = est.selection.main;
    const estrutural = (t) => /^\s*((\\(begin|end)\{[^}]*\}(\[[^\]]*\])?|\\label\{[^}]*\}|\\centering|\\nonumber)\s*)*(%.*)?$/.test(t);
    const l1 = doc.lineAt(sel.from).number, l2 = doc.lineAt(sel.to).number;
    let linhas = [];
    for (let n = l1; n <= l2 && linhas.length < 200; n++) if (!estrutural(doc.line(n).text)) linhas.push(n);
    if (!linhas.length) {
      const t = doc.line(l1).text;
      const passo = /\\end\{/.test(t) && !/\\begin\{/.test(t) ? -1 : 1;
      for (let n = l1 + passo, k = 0; n >= 1 && n <= doc.lines && k < 40; n += passo, k++) if (!estrutural(doc.line(n).text)) { linhas = [n]; break; }
      if (!linhas.length) linhas = [l1];
    }
    const escolha = linhas.length <= 3 ? linhas : [linhas[0], linhas[Math.floor(linhas.length / 2)], linhas[linhas.length - 1]];
    try {
      const naRevisao = this.fontePdf === 'revisao';
      const resultados = await Promise.all(escolha.map((linha) => (naRevisao ? rpc('revisao_ver', { c: cur.c, linha, coluna: 0 }) : rpc('synctex_ver', { raiz: this.raizAtiva, c: cur.c, linha, coluna: 0 })).catch(() => [])));
      const caixas = resultados.flat();
      if (!caixas.length) throw new Error('Esta linha não aparece no PDF.');
      const pagina = caixas[0].pagina;
      if (this.layout === 'abas' && !this.verPdf) { this.verPdf = true; this.aplicarLayout(); await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))); }
      this.visor.garantirLayout();
      this.visor.destacar(caixas.filter((c) => c.pagina === pagina));
    } catch (e) { avisar(e.message, 'aviso'); }
  }

  // ------------------------------------------------------------------ layout e painéis
  definirLayout(l) {
    this.layout = l === 'lado' ? 'lado' : 'abas';
    if (this.layout === 'lado') this.verPdf = false;
    this.aplicarLayout();
    this.salvarSessaoDepois();
  }

  alternarLado() { this.definirLayout(this.layout === 'lado' ? 'abas' : 'lado'); this.layout === 'lado' ? this.editor.focar() : null; }

  mostrarCodigo() {
    if (this.layout === 'abas' && this.verPdf) { this.verPdf = false; this.aplicarLayout(); this.salvarSessaoDepois(); }
    this.editor.focar();
  }

  mostrarPdf() {
    if (this.fontePdf !== 'compilado') this.mostrarFonte('compilado');
    if (this.layout === 'abas' && !this.verPdf) { this.verPdf = true; this.aplicarLayout(); this.salvarSessaoDepois(); }
    this.visor.focar();
  }

  // ------------------------------------------------------------------ revisão (cópia fixa do PDF)
  // Troca o que o lado do PDF mostra: o PDF compilado (muda a cada compilação) ou a cópia de revisão (fixa).
  async mostrarFonte(f, { recarregar = false } = {}) {
    if (f === 'revisao' && !this.revisao.disponivel) f = 'compilado';
    const mudou = f !== this.fontePdf;
    this.fontePdf = f;
    if (f === 'revisao') {
      if (mudou || recarregar || this.visor.raiz !== '::revisao') await this.visor.carregar('::revisao', this.revisao.info.versao, { forcar: recarregar });
    } else if (this.visor.raiz === '::revisao' || mudou) {
      await this.definirRaiz(this.raizAtiva || this.projeto?.principal, { carregar: true });
    }
    this.abas.render();
    this._pdfDesatualizado();
    this.salvarSessaoDepois();
  }

  async mostrarRevisao({ recarregar = false } = {}) {
    if (!this.revisao.disponivel) return;
    if (this.layout === 'abas' && !this.verPdf) { this.verPdf = true; this.aplicarLayout(); }
    await this.mostrarFonte('revisao', { recarregar });
    this.visor.focar();
  }

  // botão da barra do PDF: cria a cópia de revisão (ou abre a que já existe)
  async revisar() {
    if (!this.projeto || !this.revisao.ligada) return;
    const nova = !this.revisao.info.existe;
    if (nova && !(await this.revisao.criar())) return;
    await this.mostrarRevisao({ recarregar: nova });
    this.abas.render();
  }

  async sincronizarRevisao(pagina, x, y) {
    try {
      const r = await rpc('revisao_editar', { pagina, x, y });
      const lado = this.layout === 'lado';
      await this.abrirArquivo(r.c, { previa: true, focar: !lado, linha: r.linha, coluna: r.coluna });
      if (lado) this.visor.focar();
    } catch (e) { avisar(e.message, 'aviso'); }
  }

  // PDF ocupando todo o espaço: no lado a lado vira aba; em abas, alterna entre PDF e código
  pdfCheio() {
    if (this.layout === 'lado') { this.layout = 'abas'; this.verPdf = true; this.aplicarLayout(); this.visor.focar(); this.salvarSessaoDepois(); }
    else if (this.verPdf) this.mostrarCodigo();
    else { this.verPdf = true; this.aplicarLayout(); this.visor.focar(); this.salvarSessaoDepois(); }   // o PDF que estiver escolhido (compilado ou revisão)
  }

  aplicarLayout() {
    if (this.leitura) { this._layoutLeitura(); return; }
    this.arvore?.definirTamanho(this.cfg.tamanho_arvore, this.larguraPainel);
    const p = $('#principal');
    const abas = this.layout === 'abas';
    p.classList.toggle('modo-abas', abas);
    p.classList.toggle('modo-lado', !abas);
    p.classList.toggle('ver-pdf', abas && this.verPdf);
    $('#bt-lado').classList.toggle('ligado', !abas);
    $('#bt-lado').title = abas ? 'Código e PDF lado a lado (Ctrl+2)' : 'Voltar ao modo abas: código e PDF ocupando todo o espaço (Ctrl+2)';
    $('#lado-codigo').style.flex = `${this.proporcao} 1 0`;
    $('#lado-pdf').style.flex = `${1 - this.proporcao} 1 0`;
    $('#app').style.setProperty('--l-painel', this.painelAberto ? this.larguraPainel + 'px' : '0px');
    $('#app').classList.toggle('painel-fechado', !this.painelAberto);
    $('#bt-painel').classList.toggle('ligado', this.painelAberto);
    const chave = this.layout + (this.verPdf ? '+pdf' : '');
    if (chave !== this._layoutDesenhado) {
      this._layoutDesenhado = chave;
      this.abas?.render();
      requestAnimationFrame(() => { this.editor?.view.requestMeasure(); this.visor?.garantirLayout(); });
    }
  }

  _layoutLeitura() {
    const p = $('#principal'), com = !!this.assistente?.visivel;
    p.classList.toggle('modo-abas', !com);
    p.classList.toggle('modo-lado', com);
    p.classList.toggle('ver-pdf', !com);
    p.classList.add('pdf-esquerda');
    const f = this.cfg.leitura_painel || 0.4;
    $('#lado-codigo').style.flex = `${f} 1 0`;
    $('#lado-pdf').style.flex = `${1 - f} 1 0`;
    const chave = 'leitura' + (com ? '+agente' : '');
    if (chave !== this._layoutDesenhado) {
      this._layoutDesenhado = chave;
      requestAnimationFrame(() => this.visor?.garantirLayout());
    }
  }

  mostrarPainel(nome, aberto = true) {
    this.painel = nome;
    this.painelAberto = aberto;
    $$('.vista').forEach((v) => v.classList.toggle('ativa', v.dataset.vista === nome));
    $$('[data-painel]').forEach((b) => b.classList.toggle('ativo', aberto && b.dataset.painel === nome));
    if (nome === 'problemas') paineis.desenharProblemas(this);
    if (nome === 'projetos') paineis.desenharProjetos(this);
    if (nome === 'nuvem' && aberto) { this.nuvem.desenhar(); this.nuvem.atualizar(); }
    if (nome === 'estrutura' && aberto) { this.estrutura.desenhar(); this.estrutura.atualizar(); }
    this.aplicarLayout();
    this.salvarSessaoDepois();
  }

  // botão de arquivos e Ctrl+B: sempre a árvore de arquivos (não a última vista aberta)
  alternarArquivos() { this.alternarPainel('arquivos'); }

  alternarPainel(nome = this.painel) {
    if (this.painelAberto && this.painel === nome) this.mostrarPainel(nome, false);
    else this.mostrarPainel(nome, true);
  }

  // ------------------------------------------------------------------ comandos personalizados (por tipo)
  // os assuntos (tipos de física) escolhidos para este projeto: quantos quiser, ou nenhum
  _tiposAtivos() {
    const ids = this.tipos || [];
    return (this.comandos?.tipos || []).filter((t) => ids.includes(t.id));
  }

  _tipoAtual() { return this._tiposAtivos()[0] || null; }

  // o texto do botão de assuntos (à esquerda da barra de comandos)
  _rotuloAssuntos() {
    const a = this._tiposAtivos();
    if (!a.length) return 'Assuntos: nenhum';
    return `Assunto${a.length > 1 ? 's' : ''}: ${a[0].nome}${a.length > 1 ? ` +${a.length - 1}` : ''}`;
  }

  _grupo(estrutura, gid) {
    return gid === 'comuns' ? estrutura.comuns : (estrutura.tipos.find((t) => t.id === gid) || {}).comandos;
  }

  desenharComandos() {
    const lista = $('.comandos-lista');
    lista.innerHTML = '';
    const bt = $('#bt-tipo-barra');
    bt.textContent = this._rotuloAssuntos();
    bt.title = 'Escolher os assuntos e o que aparece na barra de comandos';
    bt.classList.toggle('oculto', !this.projeto || (this.janelaNativa && !this.cfg.barra_sistema));
    this._botoesComandos();
    // primeiro os básicos, comuns a todos os tipos (eq + label, align, figura, tabela, seção…); depois os do tipo de física;
    // por fim os deste projeto (os criados nele e os \newcommand dele)
    const ver = this.cfg.comandos_grupos || ['comuns', 'tipo', 'projeto'];     // o que a pessoa escolheu mostrar
    const grupos = [[ver.includes('comuns') ? this.comandos?.comuns || [] : [], 'comuns', 'os universais'],
      ...(ver.includes('tipo') ? this._tiposAtivos().map((t) => [t.comandos, t.id, t.nome]) : []),
      [ver.includes('projeto') && this.projeto ? this._comandosProjeto() : [], 'projeto', 'deste projeto']];
    if (!ver.length) lista.append(el('<span class="comandos-vazio">Nenhum grupo escolhido: clique no tipo (à esquerda) para escolher o que aparece aqui.</span>'));
    let antes = false;
    grupos.forEach(([cmds, gid, nome]) => {
      if (!cmds.length) return;
      if (antes) lista.append(el(`<span class="comandos-sep" title="Daqui em diante: ${esc(nome)}"></span>`));
      antes = true;
      cmds.forEach((c, k) => lista.append(this._botaoComando(c, gid, k, cmds.length)));
    });
    requestAnimationFrame(() => this._setasComandos());
  }

  // tipo e "∑ Comandos" (barra de cima) só aparecem com um projeto aberto no editor, nunca na tela inicial
  _botoesComandos() {
    if (!this.janelaNativa) return;
    const nome = this.projeto && !this.inicioVisivel ? this._rotuloAssuntos() : '';
    if (nome === this._tipoNaBarra) return;
    this._tipoNaBarra = nome;
    rpc('janela', { acao: 'tipo', dados: nome }).catch(() => {});
  }

  _botaoComando(c, gid, i, total) {
    const mat = /[\u0370-\u03FF\u2070-\u209F\u2100-\u22FF\u27E8\u27E9\u1D00-\u1DBF]/.test(c.rotulo);
    const detectado = !!c.detectado, movel = !detectado && (gid !== 'projeto' || i < this.comandosProjeto.comandos.length);
    const b = el(`<button class="comando${mat ? ' mat' : ''}${detectado ? ' detectado' : ''}${gid === 'projeto' ? ' do-projeto' : ''}" draggable="${movel}" data-id="${esc(c.id)}" data-grupo="${esc(gid)}"
      title="${esc(c.nome || c.rotulo)}${c.atalho ? `\nAtalho: ${esc(atalhos.mostrar(c.atalho))}` : ''}\n${esc(config.limparModelo(c.modelo))}">${esc(c.rotulo)}${c.atalho ? `<span class="cmd-atalho">${esc(atalhos.mostrar(c.atalho))}</span>` : ''}</button>`);
    b.onmousedown = (e) => { if (e.button === 0) e.preventDefault(); };   // não tira o foco do editor
    b.onclick = () => this.usarComando(c);
    b.oncontextmenu = (e) => {
      e.preventDefault();
      const so = this.projeto && !this.projeto.somenteLeitura;
      menu(e.clientX, e.clientY, [
        { texto: 'Inserir', icone: 'mais', acao: () => this.usarComando(c) },
        so ? { texto: c.atalho ? `Trocar o atalho (${atalhos.mostrar(c.atalho)})…` : 'Definir atalho…', icone: 'teclado', acao: () => this.definirAtalho(c, gid) } : null,
        detectado ? null : { texto: 'Editar…', icone: 'lapis', acao: () => config.editarComando(this, c, gid) },
        movel && i > 0 ? { texto: 'Mover para a esquerda', acao: () => this.moverComando(gid, i, i - 1) } : null,
        movel && i < (gid === 'projeto' ? this.comandosProjeto.comandos.length : total) - 1 ? { texto: 'Mover para a direita', acao: () => this.moverComando(gid, i, i + 1) } : null,
        '-',
        detectado ? { texto: 'Esconder da barra', icone: 'x', acao: () => this.esconderDetectado(c) }
          : { texto: 'Remover', icone: 'lixeira', perigo: true, acao: () => this.removerComando(c, gid) },
      ]);
    };
    return b;
  }

  // ------------------------------------------------------------------ comandos deste projeto (3.8)
  _comandosProjeto() { return [...(this.comandosProjeto?.comandos || []), ...(this.comandosProjeto?.detectados || [])]; }

  _todosComandos() {
    return [...(this.comandos?.comuns || []), ...(this.comandos?.tipos || []).flatMap((t) => t.comandos), ...this._comandosProjeto()];
  }

  async carregarComandosProjeto() {
    if (!this.projeto) return;
    const caminho = this.projeto.caminho;
    const r = await rpc('comandos_projeto').catch(() => null);
    if (!r || this.projeto?.caminho !== caminho) return;
    this.comandosProjeto = r;
    this.desenharComandos();
  }

  async salvarComandosProjeto(comandos, ignorados = this.comandosProjeto.ignorados) {
    this.comandosProjeto = await rpc('comandos_projeto_salvar', { comandos_projeto: comandos, ignorados });
    this.desenharComandos();
  }

  novoComandoProjeto() { return config.editarComando(this, null, 'projeto'); }

  async esconderDetectado(c) {
    await this.salvarComandosProjeto(this.comandosProjeto.comandos, [...this.comandosProjeto.ignorados, c.id]);
    avisar(`"${c.rotulo}" não aparece mais na barra (o \\newcommand continua no projeto).`, 'info', { tempo: 4000 });
  }

  // o atalho de teclado de um comando ou ação padrão: sem conflito com o app, o editor, o sistema e outros comandos
  atalhoApp(id) { return atalhos.atalhoDe(id, this.cfg?.atalhos_app); }

  _grupoDeComando(cmdId) {
    if (this._comandosProjeto().some((x) => x.id === cmdId)) return 'projeto';
    if ((this.comandos?.comuns || []).some((x) => x.id === cmdId)) return 'comuns';
    const t = (this.comandos?.tipos || []).find((tp) => tp.comandos.some((x) => x.id === cmdId));
    return t ? t.id : 'comuns';
  }

  async _salvarAtalhoComando(c, gid, novoAtalho) {
    const r = novoAtalho || '';
    if (gid === 'projeto') {
      const lista = this.comandosProjeto.comandos.map((x) => ({ ...x }));
      let ign = this.comandosProjeto.ignorados;
      const i = lista.findIndex((x) => x.id === c.id);
      if (i >= 0) lista[i].atalho = r || undefined;
      else {                                  // um \newcommand detectado vira um comando guardado (com o atalho)
        lista.push({ id: 'j:' + c.id.slice(2), rotulo: c.rotulo, nome: c.nome, modelo: c.modelo, atalho: r || undefined });
        ign = [...ign, c.id];
      }
      await this.salvarComandosProjeto(lista, ign);
    } else {
      const e = this.copiaComandos();
      for (const x of [...e.comuns, ...e.tipos.flatMap((t) => t.comandos)]) if (x.id === c.id) { if (r) x.atalho = r; else delete x.atalho; }
      await this.salvarComandos(e);
    }
  }

  async _salvarAtalhoApp(id, novoAtalho) {
    const def = atalhos.ATALHOS_PADRAO.find((a) => a.id === id);
    if (!def) return;
    const mapa = { ...(this.cfg.atalhos_app || {}) };
    if (novoAtalho === def.padrao) delete mapa[id];
    else mapa[id] = novoAtalho || '';
    await this.mudarConfig({ atalhos_app: mapa });
  }

  async _resolverConflito(alvo, r) {
    const conf = r.conflito;
    if (r.acao === 'editar_outro') {
      if (conf.tipo === 'app') await this.definirAtalhoApp(conf.acao.id, false);
      else if (conf.tipo === 'comando') await this.definirAtalho(conf.comando, this._grupoDeComando(conf.comando.id), false);
      // Volta automaticamente para o atalho original para concluir a edição
      if (alvo.tipo === 'app') return this.definirAtalhoApp(alvo.id, false);
      return this.definirAtalho(alvo.cmd, alvo.gid, false);
    }
    if (r.acao === 'trocar' || r.acao === 'substituir') {
      const valorOutro = r.acao === 'trocar' ? (alvo.atalho || '') : '';
      if (conf.tipo === 'app') await this._salvarAtalhoApp(conf.acao.id, valorOutro);
      else if (conf.tipo === 'comando') await this._salvarAtalhoComando(conf.comando, this._grupoDeComando(conf.comando.id), valorOutro);
      if (alvo.tipo === 'app') await this._salvarAtalhoApp(alvo.id, r.valor);
      else await this._salvarAtalhoComando(alvo.cmd, alvo.gid, r.valor);
      const nomeAlvo = alvo.tipo === 'app' ? alvo.nome : alvo.cmd.rotulo;
      const nomeOutro = conf.tipo === 'app' ? conf.acao.nome : conf.comando.rotulo;
      avisar(r.acao === 'trocar'
        ? `Atalhos trocados entre "${nomeAlvo}" (${atalhos.mostrar(r.valor)}) e "${nomeOutro}" (${atalhos.mostrar(valorOutro)}).`
        : `${atalhos.mostrar(r.valor)} passou para "${nomeAlvo}" (removido de "${nomeOutro}").`, 'ok', { tempo: 4500 });
      return true;
    }
    return false;
  }

  async definirAtalhoApp(id, permitirRetorno = true) {
    const def = atalhos.ATALHOS_PADRAO.find((a) => a.id === id);
    if (!def) return false;
    const atalhoAtual = this.atalhoApp(id);
    const r = await atalhos.capturarAtalho(
      { tipo: 'app', id: def.id, nome: def.nome, atalho: atalhoAtual, padrao: def.padrao },
      { comandos: this._todosComandos(), atalhosApp: this.cfg.atalhos_app || {} }
    );
    if (!r) return false;
    if (r.acao === 'restaurar') {
      const conf = atalhos.analisarConflito(def.padrao, {
        comandos: this._todosComandos(), atalhosApp: this.cfg.atalhos_app || {}, ignorarAppId: id, permitirEnter: true,
      });
      if (conf) {
        avisar(`Não foi possível restaurar ${atalhos.mostrar(def.padrao)}: ${conf.mensagem}`, 'aviso', { tempo: 5000 });
        return false;
      }
      await this._salvarAtalhoApp(id, def.padrao);
      avisar(`"${def.nome}" voltou para o padrão (${atalhos.mostrar(def.padrao)}).`, 'ok', { tempo: 3500 });
      return true;
    }
    if (r.acao === 'salvar') {
      await this._salvarAtalhoApp(id, r.valor);
      avisar(r.valor ? `${atalhos.mostrar(r.valor)} definido para "${def.nome}".` : `Atalho de "${def.nome}" removido.`, 'ok', { tempo: 3500 });
      return true;
    }
    if (r.acao === 'editar_outro' && !permitirRetorno) {
      const conf = r.conflito;
      if (conf.tipo === 'app') return this.definirAtalhoApp(conf.acao.id, false);
      if (conf.tipo === 'comando') return this.definirAtalho(conf.comando, this._grupoDeComando(conf.comando.id), false);
      return false;
    }
    return this._resolverConflito({ tipo: 'app', id: def.id, nome: def.nome, atalho: atalhoAtual }, r);
  }

  async restaurarAtalhosApp() {
    const padroes = new Set(atalhos.ATALHOS_PADRAO.map((a) => a.padrao));
    const emConflito = this._todosComandos().filter((c) => c.atalho && padroes.has(c.atalho.split(' ')[0]));
    const avisoExtra = emConflito.length
      ? `<br><br>Atenção: ${emConflito.length} comando(s) LaTeX usam atalhos que pertencem aos padrões (${emConflito.map((c) => `<b>${esc(c.rotulo)}</b>`).join(', ')}) e terão seus atalhos limpos para evitar conflitos.`
      : '';
    if (!(await confirmar('Restaurar atalhos padrão?', `Todos os atalhos padrão do PhysicsTEX voltam às teclas originais.${avisoExtra}`, { sim: 'Restaurar padrões' }))) return false;
    for (const c of emConflito) await this._salvarAtalhoComando(c, this._grupoDeComando(c.id), '');
    await this.mudarConfig({ atalhos_app: {} });
    avisar('Atalhos padrão restaurados.', 'ok', { tempo: 3500 });
    return true;
  }

  async definirAtalho(c, gid, permitirRetorno = true) {
    const r = await atalhos.capturar(c, this._todosComandos(), this.cfg.atalhos_app || {});
    if (!r) return false;
    if (r.acao === 'salvar') {
      await this._salvarAtalhoComando(c, gid, r.valor);
      avisar(r.valor ? `${atalhos.mostrar(r.valor)} insere "${c.rotulo}" (com o cursor num arquivo .tex).` : `Atalho de "${c.rotulo}" tirado.`, 'ok', { tempo: 4000 });
      return true;
    }
    if (r.acao === 'editar_outro' && !permitirRetorno) {
      const conf = r.conflito;
      if (conf.tipo === 'app') return this.definirAtalhoApp(conf.acao.id, false);
      if (conf.tipo === 'comando') return this.definirAtalho(conf.comando, this._grupoDeComando(conf.comando.id), false);
      return false;
    }
    return this._resolverConflito({ tipo: 'comando', cmd: c, gid, atalho: c.atalho || '' }, r);
  }

  _comandoDoAtalho(cb) { return cb ? this._todosComandos().find((c) => c.atalho === cb) : null; }

  usarComando(c) {
    if (!this.projeto) { avisar('Abra um projeto para inserir comandos.', 'aviso'); return; }
    if (this.layout === 'abas' && this.verPdf) this.mostrarCodigo();
    if (!this.editor.inserirModelo(c.modelo)) avisar('Abra um arquivo .tex para inserir o comando.', 'aviso');
  }

  copiaComandos() { return JSON.parse(JSON.stringify(this.comandos)); }

  async salvarComandos(estrutura) {
    this.comandos = await rpc('comandos_salvar', { estrutura });
    this.desenharComandos();
  }

  moverComando(gid, de, para) {
    if (gid === 'projeto') {
      const lista = [...this.comandosProjeto.comandos];
      const [item] = lista.splice(de, 1);
      lista.splice(para, 0, item);
      this.salvarComandosProjeto(lista);
      return;
    }
    const e = this.copiaComandos();
    const g = this._grupo(e, gid);
    if (!g) return;
    const [item] = g.splice(de, 1);
    g.splice(para, 0, item);
    this.salvarComandos(e);
  }

  async removerComando(c, gid) {
    if (gid === 'projeto') {
      await this.salvarComandosProjeto(this.comandosProjeto.comandos.filter((x) => x.id !== c.id));
      avisar(`"${c.rotulo}" removido deste projeto.`, 'info');
      return;
    }
    const e = this.copiaComandos();
    e.comuns = e.comuns.filter((x) => x.id !== c.id);
    for (const t of e.tipos) t.comandos = t.comandos.filter((x) => x.id !== c.id);
    await this.salvarComandos(e);
    avisar(`"${c.rotulo}" removido.${c.id.startsWith('p:') ? ' Dá para trazer de volta em Configurações → Comandos (restaurar).' : ''}`, 'info');
  }

  // chamado pela janela (clique na barra de cima, fora da página): fecha o painel de assuntos e os menus
  fecharFlutuantes() {
    this._fecharAssuntos?.();
    fecharMenu();
  }

  // liga/desliga um dos três grupos da barra: muda na hora (cliques rápidos não se atropelam) e depois grava
  alternarGrupoComandos(g) {
    const atual = new Set(this.cfg.comandos_grupos || ['comuns', 'tipo', 'projeto']);
    atual.has(g) ? atual.delete(g) : atual.add(g);
    const v = ['comuns', 'tipo', 'projeto'].filter((x) => atual.has(x));
    this.cfg = { ...this.cfg, comandos_grupos: v };
    this.desenharComandos();
    clearTimeout(this._tGrupos);
    this._tGrupos = setTimeout(() => this.mudarConfig({ comandos_grupos: this.cfg.comandos_grupos }), 250);
    return v;
  }

  // O painel do botão de tipo (3.8): quais dos três grupos aparecem na barra (universais, do assunto, deste projeto:
  // um, dois ou os três) e o assunto (tipo de física) deste projeto.
  menuTipos(x = 8, y = 4) {
    if (!this.projeto) { avisar('Abra um projeto para escolher o tipo.', 'aviso'); return; }
    const velho = document.querySelector('.cmdp-caixa');
    if (velho) { velho.remove(); return; }                 // clicar de novo no botão recolhe o painel
    const caixa = el('<div class="cmdp-caixa"></div>');
    document.body.append(caixa);
    // fecha com clique fora (na página, num quadro dentro dela ou na barra da janela: fecharFlutuantes), Esc ou
    // quando a janela perde o foco
    const fechar = (e) => {
      if (e?.target && e.target !== window && (caixa.contains(e.target) || e.target.closest?.('#bt-tipo-barra'))) return;
      caixa.remove(); this._fecharAssuntos = null;
      for (const ev of ['pointerdown', 'mousedown']) removeEventListener(ev, fechar, true);
      removeEventListener('keydown', esc_, true); removeEventListener('blur', fechar);
    };
    const esc_ = (e) => { if (e.key === 'Escape') { e.stopPropagation(); fechar(); } };
    for (const ev of ['pointerdown', 'mousedown']) addEventListener(ev, fechar, true);
    addEventListener('keydown', esc_, true);
    addEventListener('blur', fechar);
    this._fecharAssuntos = fechar;
    const desenhar = () => {
      const ver = this.cfg.comandos_grupos || ['comuns', 'tipo', 'projeto'], ativos = this._tiposAtivos();
      const det = (this.comandosProjeto?.detectados || []).length, seus = (this.comandosProjeto?.comandos || []).length;
      const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
      const grupo = (id, titulo, sub) => `<div class="cmdp-grupo" data-g="${id}"><button class="chave${ver.includes(id) ? ' ligada' : ''}" role="switch"></button><div><b>${titulo}</b><span>${sub}</span></div></div>`;
      caixa.innerHTML = `<div class="cmdp-tit">O que aparece na barra</div>
        ${grupo('comuns', 'Universais', `${plural((this.comandos?.comuns || []).length, 'comando', 'comandos')} · em todos os projetos`)}
        ${grupo('tipo', 'Por assunto', ativos.length ? `${plural(ativos.length, 'assunto', 'assuntos')} · ${plural(ativos.reduce((n, t) => n + t.comandos.length, 0), 'comando', 'comandos')}` : 'nenhum assunto marcado abaixo')}
        ${grupo('projeto', 'Deste projeto', `${plural(seus, 'seu', 'seus')}${det ? ` + ${plural(det, '\\newcommand', '\\newcommand')} do projeto` : ''} · só aqui`)}
        <div class="cmdp-tit">Assuntos deste projeto <span>marque quantos quiser</span></div>
        <div class="cmdp-tipos">${(this.comandos?.tipos || []).map((t) => `<button class="${ativos.includes(t) ? 'ativo' : ''}" data-t="${esc(t.id)}"><span class="marca">${icone('ok')}</span>${esc(t.nome)}<i>${t.comandos.length}</i></button>`).join('')}</div>
        <div class="cmdp-pe"><button class="link" data-a="novo-tipo">${icone('mais')}Novo assunto</button><button class="link" data-a="novo-projeto">${icone('mais')}Comando deste projeto</button>
          <button class="link" data-a="editar">${icone('config')}Editar comandos</button></div>`;
      $$('.cmdp-grupo', caixa).forEach((g) => { g.onclick = () => { this.alternarGrupoComandos(g.dataset.g); desenhar(); }; });
      $$('.cmdp-tipos button', caixa).forEach((b) => { b.onclick = () => { this.alternarTipo(b.dataset.t); desenhar(); }; });
      $$('.cmdp-pe [data-a]', caixa).forEach((b) => {
        b.onclick = () => {
          fechar();
          if (b.dataset.a === 'novo-tipo') this.novoTipo();
          else if (b.dataset.a === 'novo-projeto') this.novoComandoProjeto();
          else config.abrirConfiguracoes(this, 'comandos');
        };
      });
      const w = caixa.offsetWidth, h = caixa.offsetHeight;
      caixa.style.left = Math.max(8, Math.min(innerWidth - w - 8, x)) + 'px';
      caixa.style.top = Math.max(8, Math.min(innerHeight - h - 8, y)) + 'px';
    };
    desenhar();
  }

  // marca ou desmarca um assunto do projeto (vários ao mesmo tempo, ou nenhum)
  alternarTipo(id, ligar) {
    const atual = new Set(this.tipos || []);
    if (ligar ?? !atual.has(id)) atual.add(id); else atual.delete(id);
    // na ordem da lista de assuntos
    this.tipos = (this.comandos?.tipos || []).map((t) => t.id).filter((x) => atual.has(x));
    this.desenharComandos();
    if (!this.comandosVisiveis) this.mostrarComandos(true);
    clearTimeout(this._tTipos);
    this._tTipos = setTimeout(() => rpc('tipos', { tipos: this.tipos }).catch(() => {}), 250);
  }

  async novoTipo() {
    const nome = await perguntar('Novo assunto', 'Nome do assunto (ex.: Eletromagnetismo, Cosmologia)', '');
    if (!nome || !nome.trim()) return;
    const e = this.copiaComandos();
    const id = 'u:t' + Date.now().toString(36);
    e.tipos.push({ id, nome: nome.trim(), comandos: [] });
    await this.salvarComandos(e);
    this.alternarTipo(id, true);
    avisar('Assunto criado e marcado neste projeto. Botão direito na barra de comandos → "Novo comando" para preenchê-lo.', 'ok', { tempo: 6000 });
  }

  _arrastarComandos() {
    const lista = $('.comandos-lista');
    let origem = null;
    lista.addEventListener('dragstart', (e) => { const b = e.target.closest('.comando'); if (!b) return; origem = b; b.classList.add('arrastado'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', b.dataset.id); });
    lista.addEventListener('dragover', (e) => {
      if (!origem) return;
      const b = e.target.closest('.comando');
      $$('.solta-antes', lista).forEach((x) => x.classList.remove('solta-antes'));
      if (b && b !== origem && b.dataset.grupo === origem.dataset.grupo) { e.preventDefault(); b.classList.add('solta-antes'); }
    });
    lista.addEventListener('drop', (e) => {
      e.preventDefault();
      const alvo = e.target.closest('.comando');
      if (!origem || !alvo || alvo.dataset.grupo !== origem.dataset.grupo) { origem = null; return; }
      const g = this._grupo(this.comandos, origem.dataset.grupo) || [];
      const de = g.findIndex((c) => c.id === origem.dataset.id);
      let para = g.findIndex((c) => c.id === alvo.dataset.id);
      origem = null;
      if (de < 0 || para < 0 || de === para) { this.desenharComandos(); return; }
      if (para > de) para--;
      this.moverComando(alvo.dataset.grupo, de, para);
    });
    lista.addEventListener('dragend', () => { origem = null; this.desenharComandos(); });
  }

  mostrarComandos(ver, salvar = true) {
    this.comandosVisiveis = ver;
    $('#barra-comandos').classList.toggle('oculto', !ver);
    $('#bt-comandos-abas').classList.toggle('ligado', ver);
    if (this.janelaNativa) rpc('janela', { acao: 'comandos', dados: ver }).catch(() => {});
    if (salvar) rpc('config', { valores: { comandos_visiveis: ver } }).then((c) => { this.cfg = c; }).catch(() => {});
    requestAnimationFrame(() => this._altComandos());
  }

  alternarComandos() { this.mostrarComandos(!this.comandosVisiveis); }

  // Lista inteira em várias linhas (liga/desliga) ou numa linha só, percorrida pelas setas
  quebrarComandos(quebrar, salvar = true) {
    $('#barra-comandos').classList.toggle('quebrada', quebrar);
    $('#bt-comandos-quebra').classList.toggle('ligado', quebrar);
    $('#bt-comandos-quebra').title = quebrar ? 'Voltar a uma linha só' : 'Mostrar todos os comandos (quebrar a lista em linhas)';
    if (salvar) this.mudarConfig({ comandos_quebra: quebrar });
    requestAnimationFrame(() => { this._setasComandos(); this._altComandos(); });
  }

  _rolarComandos(dir) {
    const l = $('.comandos-lista');
    l.scrollBy({ left: dir * Math.max(120, l.clientWidth * 0.85), behavior: 'smooth' });
  }

  _setasComandos() {
    const l = $('.comandos-lista');
    const quebrada = $('#barra-comandos').classList.contains('quebrada');
    const sobra = l.scrollWidth - l.clientWidth > 2;
    $('#bt-comandos-ant').classList.toggle('oculto', quebrada || !sobra);
    $('#bt-comandos-prox').classList.toggle('oculto', quebrada || !sobra);
    $('#bt-comandos-ant').disabled = l.scrollLeft <= 1;
    $('#bt-comandos-prox').disabled = l.scrollLeft >= l.scrollWidth - l.clientWidth - 1;
  }

  _altComandos() {
    const b = $('#barra-comandos');
    $('#app').style.setProperty('--alt-comandos', (b.classList.contains('oculto') || this.inicioVisivel ? 0 : b.offsetHeight) + 'px');
  }

  // ------------------------------------------------------------------ sessão
  async salvarSessao() {
    if (this.leitura) { await leitura.salvarPosicao(this); return; }
    if (!this.projeto) return;
    await this._tempoEnviar();
    const pdf = { ...this.visor.posicoes };
    if (this.visor.raiz) pdf[this.visor.raiz] = this.visor.posicao();
    const estado = {
      abas: this.abas.lista.filter((a) => !a.c.startsWith('::')).map((a) => ({ c: a.c })),
      v: 2, verPdf: this.verPdf, fontePdf: this.fontePdf,
      ativa: this.abas.ativa, expandidas: [...this.arvore.expandidas], layout: this.layout, painel: this.painel,
      painelAberto: this.painelAberto, larguraPainel: this.larguraPainel, proporcao: this.proporcao,
      posicoes: { ...(this._posicoes || {}), ...this.editor.posicoes() }, pdf, raiz: this.raizAtiva,
    };
    await rpc('sessao', { estado }).catch(() => {});
  }

  // o Claude editou `c` no disco: se estiver aberto, o editor troca só o trecho mudado e destaca as linhas
  async aplicarDoClaude(c) {
    let d = this.editor.doc(c);
    const dados = await rpc('ler', { c }).catch(() => null);
    if (!dados || dados.tipo !== 'texto') return;
    if (!d) {
      // arquivo que não estava aberto: abre numa aba e mostra o que mudou (a versão de antes vem da foto que o
      // núcleo tirou dos arquivos antes do pedido; arquivo novo não tem versão de antes e não abre sozinho)
      const base = await rpc('assistente_base', { c }).catch(() => null);
      if (base == null) return;
      await this.abrirArquivo(c, { previa: true, focar: false });
      d = this.editor.doc(c);
      if (!d) return;
      this.editor.aplicarExterno(c, dados.texto, { base, rolar: true });
    } else this.editor.aplicarExterno(c, dados.texto, { rolar: this.abas.ativa === c });
    this.abas.render();
  }

  baixarDaNuvem() { return baixarDaNuvem(this); }

  // uma linha no fim do preâmbulo do .tex principal (antes do \begin{document}); aberto no editor, a mudança
  // vai pelo editor (Ctrl+Z desfaz) e é salva; fechado, o núcleo grava direto no arquivo
  async inserirNoPreambulo(linha, raiz = this.raizAtiva || this.projeto?.principal) {
    if (!raiz) return;
    const d = this.editor.doc(raiz);
    if (d?.estado) {
      const st = raiz === this.editor.atual ? this.editor.view.state : d.estado;
      const m = /\\begin\s*\{document\}/.exec(st.doc.toString());
      if (!m) return;
      const pos = st.doc.lineAt(m.index).from;
      this.editor._aplicarEm(raiz, { changes: { from: pos, insert: linha + '\n' }, userEvent: 'input' });
      await this.salvar({ apenas: [raiz], compilar: false });
    } else {
      await rpc('inserir_no_preambulo', { c: raiz, linha }).catch((e) => avisar(e.message, 'erro'));
    }
  }

  buscarNoProjeto(texto) { this.mostrarPainel('busca'); this.busca.focar(texto); }

  // ------------------------------------------------------------------ menu do editor
  async menuEditor(e) {
    e.preventDefault();
    const v = this.editor.view;
    // o botão direito leva o cursor até onde clicou (menos dentro de uma seleção, que continua valendo): assim as
    // opções do menu (salvar a equação em Minhas equações, citar, histórico…) valem para o que está sob o mouse
    {
      const sel = v.state.selection.main, pos = v.posAtCoords({ x: e.clientX, y: e.clientY });
      if (pos != null && (sel.empty || pos < sel.from || pos > sel.to)) v.dispatch({ selection: { anchor: pos } });
    }
    const temSel = !v.state.selection.main.empty;
    const cm = window.CM;
    const x = e.clientX, y = e.clientY;
    // palavra sublinhada pelo corretor: as sugestões vêm primeiro no menu
    const c = this.editor.atual;
    const erro = erroEm(v.state, v.posAtCoords({ x, y }));
    let ortografia = [];
    if (erro && c) {
      const sugestoes = await this.corretor.sugestoes(c, erro.palavra);
      const trocar = (s) => {
        if (v.state.sliceDoc(erro.de, erro.ate) !== erro.palavra) return;     // o texto mudou enquanto o menu estava aberto
        v.dispatch({ changes: { from: erro.de, to: erro.ate, insert: s }, selection: { anchor: erro.de + s.length }, userEvent: 'input.spell' });
        v.focus();
      };
      ortografia = [
        ...(sugestoes.length ? sugestoes.slice(0, 6).map((s) => ({ texto: s, classe: 'sugestao', acao: () => trocar(s) }))
          : [{ texto: 'Nenhuma sugestão', classe: 'apagado' }]),
        { texto: `Adicionar "${erro.palavra}" ao dicionário`, icone: 'mais', acao: async () => {
          await this.corretor.adicionar(erro.palavra);
          this.editor.reverificarOrtografia();
          avisar(`"${erro.palavra}" entrou no seu dicionário (Configurações → Editor para tirar).`, 'ok', { tempo: 3500 });
        } },
        '-',
      ];
    }
    // com um trecho selecionado, só o que age sobre ele; sem seleção, só o que age no cursor ou no arquivo (3.14)
    const editavel = this.projeto && !this.projeto.somenteLeitura;
    const ehFormula = !!formulario.formulaNoCursor(this);
    const colar = { texto: 'Colar', atalho: 'Ctrl+V', acao: async () => {
      v.focus();
      try { const t = await navigator.clipboard.readText(); v.dispatch(v.state.replaceSelection(t)); } catch { document.execCommand('paste'); }
    } };
    const guardar = ehFormula ? { texto: 'Salvar em Minhas equações…', icone: 'estrela', acao: () => formulario.guardar(this) } : null;
    const selecionarTudo = { texto: 'Selecionar tudo', atalho: 'Ctrl+A', acao: () => { v.dispatch({ selection: { anchor: 0, head: v.state.doc.length } }); v.focus(); } };
    const itens = temSel ? [
      { texto: 'Recortar', atalho: 'Ctrl+X', acao: () => { v.focus(); document.execCommand('cut'); } },
      { texto: 'Copiar', icone: 'copiar', atalho: 'Ctrl+C', acao: () => { v.focus(); document.execCommand('copy'); } },
      colar,
      '-',
      { texto: 'Ir para o PDF', icone: 'sincronizar', atalho: 'Ctrl+Alt+J', acao: () => this.sincronizarParaPdf() },
      guardar,
      { texto: 'Comentar / descomentar', atalho: 'Ctrl+/', acao: () => cm.toggleComment(v) },
      '-',
      { texto: 'Buscar no projeto', icone: 'busca', atalho: 'Ctrl+Shift+F', acao: () => { this.mostrarPainel('busca'); this.busca.focar(v.state.sliceDoc(v.state.selection.main.from, v.state.selection.main.to)); } },
      { texto: 'Buscar e substituir', icone: 'busca', atalho: 'Ctrl+F', acao: () => cm.openSearchPanel(v) },
      selecionarTudo,
    ] : [
      colar,
      editavel ? { texto: 'Colar como tabela LaTeX…', icone: 'quebra', acao: () => this.colarComoTabela() } : null,
      '-',
      { texto: 'Ir para o PDF', icone: 'sincronizar', atalho: 'Ctrl+Alt+J', acao: () => this.sincronizarParaPdf() },
      guardar,
      editavel ? { texto: 'Citar por DOI, arXiv, INSPIRE ou ISBN…', icone: 'registro', acao: () => this.citarPorIdentificador() } : null,
      { texto: 'Comentar / descomentar', atalho: 'Ctrl+/', acao: () => cm.toggleComment(v) },
      '-',
      { texto: 'Buscar e substituir', icone: 'busca', atalho: 'Ctrl+F', acao: () => cm.openSearchPanel(v) },
      this.projeto ? { texto: 'Histórico deste arquivo…', icone: 'relogio', acao: () => historico.abrir(this, this.editor.atual) } : null,
      selecionarTudo,
    ];
    menu(x, y, [...ortografia, ...itens]);
  }

  // ------------------------------------------------------------------ eventos da interface
  _eventosInterface() {
    $$('[data-painel]').forEach((b) => { b.onclick = () => this.alternarPainel(b.dataset.painel); });
    $('[data-painel=nuvem]').onclick = () => this.nuvem.botao();     // sem destino: a tela da nuvem; com destino: o painel
    $('#bt-lado').onclick = () => this.alternarLado();
    $('#bt-assistente').onclick = (e) => { e.stopPropagation(); if (!menuDe('agentes')) this.assistente.menu($('#bt-assistente')); };   // menu: Claude, Antigravity ou Codex
    $('#bt-pdf-revisao').onclick = () => this.revisar();
    $('#bt-pdf-pacote').onclick = () => this.prepararEnvio();
    $('#bt-tipo-barra').onclick = (e) => { const r = e.currentTarget.getBoundingClientRect(); this.menuTipos(r.left, r.bottom + 4); };
    $('.comandos-lista').addEventListener('contextmenu', (e) => {
      if (e.target.closest('.comando')) return;
      e.preventDefault();
      const tipo = this._tipoAtual();
      menu(e.clientX, e.clientY, [
        tipo ? { texto: `Novo comando em "${tipo.nome}"…`, icone: 'mais', acao: () => config.editarComando(this, null, tipo.id) } : null,
        { texto: 'Novo comando comum (todos os tipos)…', icone: 'mais', acao: () => config.editarComando(this, null, 'comuns') },
        this.projeto && !this.projeto.somenteLeitura ? { texto: 'Novo comando deste projeto…', icone: 'mais', acao: () => this.novoComandoProjeto() } : null,
        '-',
        { texto: 'Buscar comandos e símbolos…', icone: 'busca', atalho: 'Ctrl+Shift+P', acao: () => busca.abrir(this) },
      ]);
    });    $('#bt-painel').onclick = () => this.alternarArquivos();
    $('#bt-comandos-abas').onclick = () => this.alternarComandos();
    $('#bt-buscar-cmd').onclick = () => busca.abrir(this);
    $('#bt-comandos-gerenciar').onclick = () => config.abrirConfiguracoes(this, 'comandos');
    $('#bt-comandos-ant').onclick = () => this._rolarComandos(-1);
    $('#bt-comandos-prox').onclick = () => this._rolarComandos(1);
    $('#bt-comandos-quebra').onclick = () => this.quebrarComandos(!this.cfg.comandos_quebra);
    $('.comandos-lista').addEventListener('scroll', () => this._setasComandos(), { passive: true });
    new ResizeObserver(() => requestAnimationFrame(() => { this._setasComandos(); this._altComandos(); })).observe($('.comandos-lista'));
    $('.comandos-lista').addEventListener('wheel', (e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { e.currentTarget.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
    this._arrastarComandos();
    $('#bt-config').onclick = () => config.abrirConfiguracoes(this);
    $('#bt-inicio').onclick = () => this.mostrarInicio(!this.inicioVisivel);
    $('#bt-compilar').onclick = () => {
      if (!this.projeto) return;
      const e = this.estadoCompilacao;
      if (e && (e.estado === 'iniciada' || e.estado === 'rodando')) rpc('parar');
      else this.salvar();
    };
    $('#bt-novo-arquivo').onclick = () => this.arvore.novo(this._pastaSelecionada(), false);
    $('#bt-nova-pasta').onclick = () => this.arvore.novo(this._pastaSelecionada(), true);
    $('#bt-recolher').onclick = () => this.arvore.recolherTudo();
    $('#bt-proj-novo').onclick = () => this.novoProjeto();
    $('#bt-proj-abrir').onclick = () => this.abrirPasta();
    $('#bt-proj-varios').onclick = () => this.adicionarVarios();

    // divisores
    this._divisor($('#divisor-pdf'), (x) => {
      const r = $('#principal').getBoundingClientRect();
      let p = (x - r.left) / r.width;   // r: área principal
      if (this.leitura) {               // leitura: PDF à esquerda, painel do agente à direita
        this.cfg.leitura_painel = Math.max(0.18, Math.min(0.82, 1 - p));
        this.aplicarLayout();
        return;
      }
      if (this.cfg.pdf_lado === 'esquerda') p = 1 - p;
      this.proporcao = Math.max(0.18, Math.min(0.82, p));
      this.aplicarLayout();
    });
    this._divisor($('#divisor-painel'), (x) => {
      const base = $('#painel').getBoundingClientRect().left;
      this.larguraPainel = Math.max(180, Math.min(600, Math.round(x - base)));
      this.aplicarLayout();
    });

    addEventListener('keydown', (e) => this._teclas(e), true);
    // botão direito: o editor e o PDF têm o seu menu; no resto, com texto selecionado (descrições das
    // configurações, mensagens da nuvem…), aparece "Copiar"
    document.addEventListener('contextmenu', (e) => {
      if (e.defaultPrevented || e.target.closest('input, textarea')) return;
      e.preventDefault();
      const sel = window.getSelection();
      const texto = sel && !sel.isCollapsed ? sel.toString().trim() : '';
      if (!texto) return;
      menu(e.clientX, e.clientY, [{ texto: 'Copiar', icone: 'copiar', atalho: 'Ctrl+C', acao: async () => {
        try { await navigator.clipboard.writeText(texto); } catch { document.execCommand('copy'); }
      } }]);
    });
    document.addEventListener('dragover', (e) => e.preventDefault());
    document.addEventListener('drop', (e) => e.preventDefault());
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => this.aplicarTema());
  }

  _pastaSelecionada() {
    const s = this.arvore.selecionado;
    if (!s) return '';
    const no = document.querySelector(`.no[data-c="${CSS.escape(s)}"]`);
    return no?.dataset.pasta === '1' ? s : (s.includes('/') ? s.slice(0, s.lastIndexOf('/')) : '');
  }

  _divisor(alca, mover) {
    alca.addEventListener('mousedown', (e) => {
      e.preventDefault();
      alca.classList.add('ativo');
      $('#app').classList.add('arrastando');
      document.body.style.cursor = 'col-resize';
      const mv = (ev) => mover(ev.clientX);
      const up = () => {
        alca.classList.remove('ativo');
        $('#app').classList.remove('arrastando');
        document.body.style.cursor = '';
        removeEventListener('mousemove', mv);
        removeEventListener('mouseup', up);
        if (this.leitura) rpc('config', { valores: { leitura_painel: this.cfg.leitura_painel } }).catch(() => {});
        this.salvarSessaoDepois();
      };
      addEventListener('mousemove', mv);
      addEventListener('mouseup', up);
    });
  }

  _teclas(e) {
    const ctrl = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    const c = atalhos.combo(e);
    const acao = atalhos.acaoDoCombo(c, this.cfg?.atalhos_app);
    if (e.key === 'Escape' && modalAberto()) { cancelarModal(); e.preventDefault(); return; }
    if (e.key === 'Escape' && this.inicioVisivel && (this.projeto || this.leitura) && !$('#paleta').classList.contains('aberta')) { this.mostrarInicio(false); e.preventDefault(); return; }
    if (modalAberto()) {
      if (acao === 'configuracoes') e.preventDefault();
      return;
    }
    const pare = () => { e.preventDefault(); e.stopPropagation(); };
    // atalho de um comando LaTeX, com o cursor no editor: insere o comando ali (3.8); pode ter várias letras depois do Ctrl/Alt
    if (this.projeto && this.editor.view.contentDOM.contains(document.activeElement)) {
      this._sequencia ||= new atalhos.Sequencia();
      const r = this._sequencia.tecla(e, this._todosComandos());
      if (r === 'espera') { pare(); return; }
      if (r) { pare(); this.usarComando(r); return; }
    }
    if (acao === 'tela_cheia') { pare(); rpc('janela', { acao: 'tela_cheia' }).catch(() => {}); return; }
    if (acao === 'paleta') { pare(); busca.abrir(this); return; }
    if (this.leitura && !this.inicioVisivel && acao) {
      if (acao === 'salvar') { pare(); this.revisao.salvarPdf(); return; }
      if (acao === 'assistente') {
        pare();
        if (this.assistente.visivel && document.activeElement !== $('#as-texto')) $('#as-texto').focus();
        else this.assistente.alternar();
        return;
      }
      if (['abrir_arquivo', 'barra_lateral', 'fechar_aba', 'ver_codigo', 'ver_lado', 'ver_pdf', 'compilar',
        'buscar_projeto', 'painel_arquivos', 'painel_problemas', 'painel_projetos'].includes(acao)) { pare(); return; }
    }
    if (acao) {
      if (acao === 'salvar') { pare(); this.salvar(); return; }
      if (acao === 'compilar') { pare(); this.compilar(); return; }
      if (acao === 'abrir_arquivo' && this.projeto) { pare(); paineis.abrirRapido(this); return; }
      if (acao === 'buscar_projeto') {
        pare();
        const termo = this.editor.view.hasFocus ? this.editor.palavraNoCursor() : '';
        this.mostrarPainel('busca');
        this.busca.focar(termo);
        return;
      }
      if (acao === 'proximo_resultado' && this.projeto) { pare(); this.busca.proximo(); return; }
      if (acao === 'resultado_anterior' && this.projeto) { pare(); this.busca.anterior(); return; }
      if (acao === 'painel_arquivos') { pare(); this.mostrarPainel('arquivos'); $('#arvore').focus(); return; }
      if (acao === 'painel_problemas') { pare(); this.mostrarPainel('problemas'); return; }
      if (acao === 'painel_projetos') { pare(); this.mostrarPainel('projetos'); return; }
      if (acao === 'barra_lateral') { pare(); this.alternarArquivos(); return; }
      if (acao === 'fechar_aba') { pare(); if (this.abas.ativa) this.fecharAba(this.abas.ativa); return; }
      if (acao === 'ver_codigo') { pare(); if (this.layout === 'lado') this.definirLayout('abas'); this.mostrarCodigo(); return; }
      if (acao === 'ver_lado') { pare(); this.alternarLado(); return; }
      if (acao === 'ver_pdf') { pare(); this.pdfCheio(); return; }
      if (acao === 'barra_comandos') { pare(); this.alternarComandos(); return; }
      if (acao === 'pagina_pdf' && ($('#lado-pdf').contains(document.activeElement) || (this.layout === 'abas' && this.verPdf))) { pare(); this.visor.focarPagina(); return; }
      if (acao === 'configuracoes') { pare(); config.abrirConfiguracoes(this); return; }
      if (acao === 'fechar_app') { pare(); rpc('janela', { acao: 'fechar' }).catch(() => {}); return; }
      if (acao === 'inicio') { pare(); this.mostrarInicio(!this.inicioVisivel); return; }
      if (acao === 'ir_pdf') { pare(); this.sincronizarParaPdf(); return; }
      if (acao === 'assistente' && this.projeto) {
        pare();
        if (this.assistente.visivel && document.activeElement !== $('#as-texto')) $('#as-texto').focus();
        else this.assistente.alternar();
        return;
      }
      if (['negrito', 'italico', 'reindentar', 'comentar', 'proxima_ocorrencia', 'selecionar_ocorrencias'].includes(acao) && this.projeto && this.editor.view.hasFocus) {
        pare();
        this.editor.executarAcao(acao);
        return;
      }
    }
    if (!ctrl) return;
    if (this.leitura && !this.inicioVisivel && !e.altKey && ['tab', 'pagedown', 'pageup'].includes(k)) { pare(); return; }
    if (k === 'f' && !e.shiftKey && !e.altKey && (this.leitura || $('#lado-pdf').contains(document.activeElement) || (this.layout === 'abas' && this.verPdf))) {
      pare(); this.visor.abrirBusca();
    }
    else if (k === 'tab' || k === 'pagedown' || k === 'pageup') {
      pare();
      const passo = (k === 'tab' && e.shiftKey) || k === 'pageup' ? -1 : 1;
      const prox = this.abas.vizinha(passo);
      if (prox) this.ativarAba(prox);
    }
    else if ((k === '=' || k === '+' || k === '-' || k === '0') && $('#painel').contains(document.activeElement)) {
      pare();
      const atual = this.arvore.fonte;
      this.mudarConfig({ tamanho_arvore: k === '0' ? 'auto' : Math.max(11, Math.min(24, atual + (k === '-' ? -1 : 1))) });
    }
    else if (k === '=' || k === '+' || k === '-' || k === '0') {
      pare();
      const sobrePdf = $('#lado-pdf').matches(':hover') || $('#lado-pdf').contains(document.activeElement);
      if (sobrePdf) this.visor.definirZoom(k === '0' ? 'largura' : this.visor.escala * (k === '-' ? 1 / 1.15 : 1.15));
      else this.mudarConfig({ tamanho_fonte: k === '0' ? 14 : Math.max(10, Math.min(28, this.cfg.tamanho_fonte + (k === '-' ? -1 : 1))) });
    }
  }

  // ------------------------------------------------------------------ eventos do núcleo
  _eventosNucleo() {
    ouvir('compilacao', (ev) => this._aoCompilar(ev));
    ouvir('arvore', (ev) => {
      this.arvore.definir(ev.arvore, ev.principal);
      this.estrutura?.atualizarDepois();
      if (this.projeto && ev.principal) this.projeto.principal = ev.principal;
      this.atualizarDadosCompletar();
    });
    ouvir('externo', (ev) => this._mudouFora(ev));
    ouvir('abrir', (ev) => ev && (ev.leitura ? leitura.abrir(this, { caminho: ev.leitura }) : this.abrirProjeto(ev.projeto, ev.arquivo)));
    ouvir('tema_sistema', (t) => { this.temaSistema = t; this.aplicarTema(); });
    ouvir('dependencias', () => {});
    ouvir('pedido_fechar', () => this._pedidoFechar());
    ouvir('cartoes_revisao', (ev) => {
      if (ev?.resumo) {
        this.cartoesRevisao = ev.resumo;
        if (this.inicioVisivel) paineis.desenharInicio(this);
      }
      if (ev?.acao === 'titulo_pronto' && ev.cartao?.titulo) {
        avisar(`Capa do cartão pronta: “${ev.cartao.titulo}”`, 'ok', { tempo: 4500 });
      } else if (ev?.acao === 'titulo_erro') {
        avisar(`Não consegui gerar a capa com IA (${ev.erro || 'erro'}) — o cartão foi salvo e você pode editar a capa na pasta.`, 'aviso', { tempo: 6500 });
      }
    });
    ouvir('modelo_fallback', (ev) => {
      if (ev?.cfg) this.cfg = ev.cfg;
      this.assistente?._desenharModelo();
      if (ev?.mensagem) avisar(ev.mensagem, 'aviso', { tempo: 7500 });
    });
    window.ptex = this;
    this.alternarComandos = this.alternarComandos.bind(this);
    this.alternarTrilho = this.alternarTrilho.bind(this);
    this.pinca = (x, y, f) => { const r = $('#lado-pdf').getBoundingClientRect(); if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) this.visor.zoomEm(f, x, y); };
  }

  async _mudouFora({ c, existe }) {
    const d = this.editor.doc(c);
    if (!d) return;
    if (!existe) { avisar(`${nomeDe(c)} foi apagado ou movido fora do PhysicsTEX.`, 'aviso', { tempo: 6000 }); return; }
    if (d.tipo === 'imagem' || d.tipo === 'pdfimagem') { d.versao = Date.now(); if (this.abas.ativa === c) this.editor.mostrar(c); return; }
    const dados = await rpc('ler', { c }).catch(() => null);
    if (!dados || dados.tipo !== 'texto') return;
    if (this.editor.texto(c) === dados.texto) { this.editor.marcarSalvo(c, dados.texto); return; }
    if (!d.sujo && this.assistente?.mexeuEm(c)) { this.editor.aplicarExterno(c, dados.texto); this.abas.render(); return; }   // foi o Claude
    if (!d.sujo) { this.editor.recarregar(c, dados.texto); this.abas.render(); avisar(`${nomeDe(c)} foi atualizado (mudou no disco).`, 'info', { tempo: 2500 }); return; }
    const r = await modal({
      titulo: 'O arquivo mudou no disco', corpo: `<p><b>${esc(c)}</b> foi alterado por outro programa, e você também tem alterações não salvas.</p>`,
      botoes: [{ texto: 'Manter a minha versão', valor: 'm' }, { texto: 'Usar a do disco', valor: 'd', classe: 'primario' }],
    });
    if (r === 'd') { this.editor.recarregar(c, dados.texto); this.abas.render(); }
  }

  async _pedidoFechar() {
    this.registrarAtividade();                  // fechar é uma ação: a pausa curta antes dela conta
    rpc('nuvem_fechar').catch(() => {});        // o envio automático que estava esperando sai agora
    const sujos = this.editor.sujos();
    if (!sujos.length) {
      await this.salvarSessao();
      rpc('janela', { acao: 'fechar_confirmado' });
      return;
    }
    rpc('janela', { acao: 'fechar_aguarde' });
    const r = await modal({
      titulo: 'Sair do PhysicsTEX?', corpo: `<p>${sujos.map((d) => `<b>${esc(nomeDe(d.c))}</b>`).join(', ')} ${sujos.length > 1 ? 'têm' : 'tem'} alterações não salvas.</p>`,
      botoes: [{ texto: 'Cancelar', valor: 'c' }, { texto: 'Sair sem salvar', valor: 'd' }, { texto: 'Salvar e sair', valor: 's', classe: 'primario' }],
    });
    if (r === 's') await this.salvar({ compilar: false });
    if (r === 's' || r === 'd') { await this.salvarSessao(); rpc('janela', { acao: 'fechar_confirmado' }); }
  }
}

const app = new App();
app.iniciar().catch((e) => {
  console.error(e);
  document.body.insertAdjacentHTML('beforeend', `<div style="position:fixed;inset:auto 20px 20px 20px;padding:14px;border-radius:10px;background:#3a1416;color:#fff;font:13px monospace;z-index:999">Erro ao iniciar o PhysicsTEX: ${esc(e.message)}</div>`);
});
