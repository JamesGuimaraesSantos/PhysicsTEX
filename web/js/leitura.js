// Modo leitura: o PhysicsTEX como leitor de PDF. Um PDF qualquer abre numa tela só com ele e as ferramentas da
// revisão (marca-texto, nota, caneta, texto). Ler marcando: marca-texto quer dizer "explique isto"; a nota é uma
// pergunta. "Perguntar ao …" mostra as marcas, a pessoa escolhe o que vai, e o agente de IA (que aqui só lê) responde
// no painel ao lado do PDF. Cada resposta fica guardada na marca (selo M3 no PDF) e entra no PDF anotado salvo.
// O núcleo guarda tudo pelo conteúdo do arquivo (physicstex/leitura.py): reabrir o mesmo PDF traz tudo de volta.
import { rpc } from './ponte.js';
import { $, el, esc, avisar, modal, confirmar } from './ui.js';
import { AGENTES, seletorAgente } from './assistente.js';
import * as paineis from './paineis.js';

const NOMES = { nota: 'Nota', texto: 'Texto escrito', marca: 'Marca-texto', caneta: 'Caneta' };
const MAX_ARQUIVO = 200 * 1024 * 1024;

// "M1, M3 e M4"
export const listaRotulos = (r) => (r.length < 2 ? r.join('') : `${r.slice(0, -1).join(', ')} e ${r.at(-1)}`);
const num = (r) => +String(r || '').slice(1) || 0;

// ------------------------------------------------------------------ abrir e sair
// origem: { caminho } (diálogo do sistema), { chave } (cartão da tela inicial) ou { arquivo } (File arrastado)
export async function abrir(app, origem = {}) {
  if (app.projeto) {
    if (!(await app._confirmarSujos('Abrir o PDF'))) return false;
    await app.salvarSessao();
  }
  if (app.leitura) await salvarPosicao(app);
  let r;
  try {
    if (origem.dicionario) r = await rpc('dicionario_abrir_leitura');
    else if (origem.chave) r = await rpc('leitura_abrir_chave', { chave: origem.chave });
    else if (origem.arquivo) {
      const f = origem.arquivo;
      if (f.size > MAX_ARQUIVO) throw new Error('O PDF passa de 200 MB: abra pelo botão "Ler um PDF".');
      avisar(`Abrindo ${f.name}…`, 'info', { tempo: 1500 });
      const dados = await new Promise((ok, falha) => {
        const leitor = new FileReader();
        leitor.onload = () => ok(leitor.result);
        leitor.onerror = () => falha(new Error('Não consegui ler o arquivo arrastado.'));
        leitor.readAsDataURL(f);
      });
      r = await rpc('leitura_abrir', { dados, nome: f.name });
    } else r = await rpc('leitura_abrir', { caminho: origem.caminho });
  } catch (e) { avisar(e.message, 'erro', { tempo: 6000 }); return false; }

  if (app.projeto) app._limparProjeto();          // o núcleo já fechou o projeto
  app.leitura = { chave: r.chave, nome: r.nome, caminho: r.caminho, eh_dicionario: !!r.eh_dicionario };
  $('#app').classList.add('modo-leitura');
  $('#app').classList.toggle('modo-dicionario', !!r.eh_dicionario);
  $('#app').classList.remove('sem-projeto');
  if (r.eh_dicionario && app.revisao.ferramenta === 'traduzir') app.revisao.escolher(null);
  rpc('janela', { acao: 'titulo', dados: `${r.nome} — PhysicsTEX` }).catch(() => {});
  app.revisao.esperando.clear();
  app.revisao.respostaAberta = null;
  await app.revisao.carregarInfo();
  app.fontePdf = 'revisao';
  app.visor.limpar();
  app.visor.posicoes = r.posicao ? { '::revisao': r.posicao } : {};
  app.aplicarLayout();
  app.mostrarInicio(false);
  await app.visor.carregar('::revisao', app.revisao.info.versao, { forcar: true });
  if (app.assistente.visivel) app.assistente.carregar();      // a conversa é de cada PDF
  app.visor.focar();
  // testes (janela real): #agente abre o painel; #marca-M1 vai até a marca e abre a resposta dela
  if (/#agente\b/.test(location.hash)) app.assistente.alternar(true);
  const m = /#marca-(M\d+)/.exec(location.hash);
  if (m) setTimeout(() => irParaMarca(app, m[1]), 900);
  return true;
}

// sai do modo leitura (outro projeto vai abrir, ou outra leitura): a página volta ao normal
export function limpar(app) {
  if (!app.leitura) return;
  app.leitura = null;
  $('#app').classList.remove('modo-leitura', 'modo-dicionario');
  if (app.assistente.visivel) app.assistente.alternar(false);
  app.revisao.esperando.clear();
  app.revisao.respostaAberta = null;
  app.revisao.info = { existe: false };
  app.revisao.itens = [];
  app.fontePdf = 'compilado';
  app.visor.limpar();
  app.visor.posicoes = {};
  rpc('janela', { acao: 'titulo', dados: 'PhysicsTEX' }).catch(() => {});
  app.aplicarConfig();
  app.aplicarLayout();
}

export async function salvarPosicao(app) {
  if (!app.leitura || app.visor.raiz !== '::revisao') return;
  await rpc('leitura_posicao', { posicao: app.visor.posicao() }).catch(() => {});
}

// botão "Ler um PDF" da tela inicial: o diálogo do sistema, só com PDFs
export async function escolher(app) {
  let caminho;
  try { caminho = await rpc('escolher_pdf'); } catch (e) { avisar(e.message, 'erro'); return; }
  if (caminho) await abrir(app, { caminho });
}

// arrastar um PDF para a tela inicial
export function aceitarArraste(app, alvo) {
  const temArquivo = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  let profundidade = 0;
  alvo.addEventListener('dragenter', (e) => { if (!temArquivo(e)) return; profundidade++; alvo.classList.add('soltar-pdf'); });
  alvo.addEventListener('dragleave', () => { if (--profundidade <= 0) { profundidade = 0; alvo.classList.remove('soltar-pdf'); } });
  alvo.addEventListener('dragover', (e) => { if (temArquivo(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
  alvo.addEventListener('drop', (e) => {
    profundidade = 0;
    alvo.classList.remove('soltar-pdf');
    const f = [...(e.dataTransfer?.files || [])].find((x) => /\.pdf$/i.test(x.name) || x.type === 'application/pdf');
    if (!temArquivo(e)) return;
    e.preventDefault();
    if (!f) { avisar('Solte um arquivo PDF.', 'aviso'); return; }
    abrir(app, { arquivo: f });
  });
}

export async function esquecer(app, l) {
  const ok = await confirmar('Esquecer esta leitura?', `As marcas, as perguntas e as respostas de <b>${esc(l.nome)}</b> são apagadas. O PDF original e os PDFs anotados que você salvou continuam onde estão.`, { sim: 'Esquecer', perigo: true });
  if (!ok) return;
  if (app.leitura?.chave === l.chave) { limpar(app); app.mostrarInicio(true); }
  await rpc('leitura_esquecer', { chave: l.chave }).catch((e) => avisar(e.message, 'erro'));
  app.leituras = await rpc('leituras').catch(() => []);
  if (app.inicioVisivel) paineis.desenharInicio(app);
}

// ------------------------------------------------------------------ marcas: ordem, rótulo, ir até uma
function ordenadas(rev) {
  return rev.itens.filter((it) => it.tipo !== 'traducao').sort((a, b) => a.pagina - b.pagina || rev._caixaMarca(b)[3] - rev._caixaMarca(a)[3] || rev._caixaMarca(a)[0] - rev._caixaMarca(b)[0]);
}

// cada marca ganha um rótulo fixo (M1, M2…), na ordem de leitura; o número não muda depois (a conversa cita "a M3")
function rotular(rev) {
  let n = Math.max(0, ...rev.itens.map((it) => num(it.rotulo)));
  let mudou = false;
  for (const it of ordenadas(rev)) if (!it.rotulo) { it.rotulo = 'M' + (++n); mudou = true; }
  if (mudou) { rev.desenhar(); rev.persistirDepois(); }
}

export async function irParaMarca(app, rotulo, { abrirResposta = true } = {}) {
  const rev = app.revisao;
  const it = rev.itens.find((x) => x.rotulo === rotulo);
  if (!it) return;
  const pag = await app.visor.garantirPagina(it.pagina);
  if (!pag) return;
  const vp = pag.getViewport({ scale: 1 });
  const [x0, y0, x1, y1] = rev._caixaMarca(it);
  const a = vp.convertToViewportPoint(x0, y1), b = vp.convertToViewportPoint(x1, y0);
  app.visor.destacar([{ pagina: it.pagina + 1, x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(b[0] - a[0]), h: Math.abs(b[1] - a[1]) }]);
  if (abrirResposta && it.resposta) rev.abrirResposta(it.id);
}

// ------------------------------------------------------------------ "Perguntar ao …"
export async function perguntar(app, { so = null } = {}) {
  const rev = app.revisao, ag = app.assistente;
  if (!rev.itens.some((it) => it.tipo !== 'traducao')) {
    avisar('Marque primeiro o que quer perguntar: marca-texto pede "explique este trecho"; uma nota leva a sua pergunta.', 'aviso', { tempo: 6500 });
    return;
  }
  if (ag.rodando) { avisar(`O ${ag.nomeDe(ag._rodandoCom)} ainda está respondendo o pedido anterior.`, 'aviso'); return; }
  rev.escolher(null);
  rotular(rev);
  const marcas = ordenadas(rev);
  const corpo = el(`<div class="rc rl">
    <p>Escolha o que vai para o <span class="rc-agente"></span>. As marcas sem resposta já estão marcadas. Sem pergunta escrita, ele explica o trecho.</p>
    <div class="rc-lista"></div>
    <div class="campo"><label>Para todas (opcional)</label><input class="entrada" id="rl-geral" placeholder="Ex.: explique no nível de graduação, com um exemplo"></div></div>`);
  const lista = $('.rc-lista', corpo);
  const linhas = [];
  const contar = () => {
    const n = linhas.filter((x) => x.caixa.checked).length;
    const b = $('.modal-pe .primario');
    if (b) { b.textContent = n ? `Perguntar ao ${ag.nome} (${n})` : 'Nenhuma marca escolhida'; b.disabled = !n; }
    $('.rc-agente', corpo).textContent = ag.nome;
  };
  for (const it of marcas) {
    const escrita = it.tipo === 'nota' || it.tipo === 'texto' ? it.texto : '';
    const respondida = !!it.resposta;
    const marcada = so ? so.includes(it.id) : !respondida;
    const corStyle = it.cor ? ` style="--marca-cor:${esc(it.cor)}"` : '';
    const cartao = el(`<div class="rc-cartao${respondida ? ' rc-feita' : ''}"${corStyle}>
      <label class="rc-marcar"><input type="checkbox"${marcada ? ' checked' : ''}></label>
      <div class="rc-recorte"></div>
      <div class="rc-info">
        <div class="rc-cab"><b>${it.cor ? '<span class="rc-cor-ponto" style="display:inline-block;vertical-align:-1px;margin-right:5px"></span>' : ''}${it.rotulo}</b> · ${NOMES[it.tipo]} · p. ${it.pagina + 1}${respondida ? ` · <span class="rc-ok">respondida pelo ${esc(AGENTES[it.agente]?.nome || 'agente')} ✓</span>` : ''}</div>
        ${escrita ? `<div class="rc-pedido">“${esc(escrita)}”</div>` : ''}
        ${it.tipo === 'marca' && it.texto ? `<div class="rc-trecho">Trecho: ${esc(it.texto.slice(0, 220))}</div>` : ''}
        <input class="entrada rc-instrucao" placeholder="${escrita ? 'Algo a mais? (opcional)' : 'Sua pergunta (vazio: explique este trecho)'}" value="${esc(it.instrucao || '')}">
      </div></div>`);
    const caixa = $('input[type=checkbox]', cartao), instr = $('.rc-instrucao', cartao);
    instr.addEventListener('input', () => { if (instr.value.trim()) caixa.checked = true; contar(); });
    instr.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); $('.modal-pe .primario')?.click(); } });
    caixa.addEventListener('change', contar);
    lista.append(cartao);
    linhas.push({ it, caixa, instr, escrita });
    rev._recorte(it).then((cv) => { if (cv) $('.rc-recorte', cartao).append(cv); });
  }
  // primeiro, qual agente responde (o que estiver escolhido fica como padrão da próxima vez)
  const sel = seletorAgente(app, { rotulo: 'Agente:' });
  sel.classList.add('rc-agentes', 'rc-agentes-topo');
  corpo.prepend(sel);
  const aoTrocar = () => contar();
  ag.aoTrocar.add(aoTrocar);
  const ok = await modal({ titulo: 'Perguntar ao agente', corpo, classe: 'rc-modal largo', fecharFora: false,
    aoAbrir: () => setTimeout(() => { contar(); (linhas.find((x) => x.caixa.checked) || linhas[0])?.instr.focus(); }, 0),
    botoes: [{ texto: 'Cancelar', valor: false }, { texto: `Perguntar ao ${ag.nome}`, classe: 'primario', valor: true }] });
  ag.aoTrocar.delete(aoTrocar);
  // o que foi escrito fica guardado na marca, mesmo cancelando
  rev._mudar(() => { for (const x of linhas) x.it.instrucao = x.instr.value.trim(); });
  if (!ok) return;
  const escolhidas = linhas.filter((x) => x.caixa.checked);
  if (!escolhidas.length) return;
  await enviar(app, escolhidas.map((x) => x.it), $('#rl-geral', corpo).value.trim());
}

async function enviar(app, itens, geral = '') {
  const rev = app.revisao, ag = app.assistente;
  avisar('Preparando os recortes das marcas…', 'info', { tempo: 1500 });
  // o recorte de cada marca (as fórmulas como aparecem no PDF) vai para a pasta da leitura: marcas/M3.png
  const imagens = {};
  for (const it of itens) {
    const cv = await rev._recorte(it, { mx: 170, my: 40, largura: 980 });
    if (cv) imagens[it.rotulo] = cv.toDataURL('image/png');
  }
  let arquivos = [];
  try { arquivos = await rpc('leitura_recortes', { imagens }); } catch (e) { avisar('Os recortes não foram: ' + e.message, 'aviso'); }
  const tem = new Set(arquivos);
  const blocos = [];
  for (const it of itens) {
    const perto = await rev._textoPerto(it);
    const partes = [`${it.rotulo} · ${NOMES[it.tipo].toLowerCase()} na página ${it.pagina + 1}`];
    if (perto) partes.push(`${it.tipo === 'marca' ? 'Texto marcado' : 'Texto do PDF perto da marca'}: "${perto}"`);
    if (tem.has(`marcas/${it.rotulo}.png`)) partes.push(`Recorte em imagem: marcas/${it.rotulo}.png`);
    const escrita = it.tipo === 'nota' || it.tipo === 'texto' ? it.texto : '';
    const perguntas = [escrita, it.instrucao].filter((x) => x && x.trim());
    partes.push(`Pergunta: ${perguntas.length ? perguntas.map((x) => `"${x}"`).join(' / ') : '(nenhuma: explique este trecho)'}`);
    blocos.push(partes.join('\n'));
  }
  const rotulos = itens.map((it) => it.rotulo);
  const total = app.visor.paginas.length;
  const contexto = `[Dúvidas de leitura, enviadas pelo PhysicsTEX]
A pessoa está lendo "${app.leitura.nome}" (documento.pdf nesta pasta${total ? `, ${total} página${total > 1 ? 's' : ''}` : ''}) e marcou trechos com dúvidas. Para cada marca vão a página, o texto do PDF ali (as fórmulas costumam sair embaralhadas no texto extraído) e um recorte em imagem com a marca desenhada por cima: olhe a imagem para ler as fórmulas como estão no PDF. Marca sem pergunta quer dizer "explique este trecho". Se precisar, consulte outras partes de documento.pdf (equações citadas, notação definida antes).${geral ? `\nPara todas: ${geral}` : ''}

${blocos.join('\n\n')}

Responda cada marca numa seção própria, na ordem, começando com uma linha só com o rótulo, assim:
### ${rotulos[0]}
(a resposta)`;
  const ids = new Map(itens.map((it) => [it.rotulo, it.id]));
  for (const it of itens) rev.esperando.add(it.id);
  rev.desenhar();
  const foi = await ag.pedir({
    pedido: `Dúvida${itens.length > 1 ? 's' : ''} ${listaRotulos(rotulos)}`, contexto, chip: `${itens.length} marca${itens.length > 1 ? 's' : ''} do PDF`,
    imagens: arquivos, aoTerminar: (fim) => respostas(app, ids, fim),
  });
  if (!foi) { rev.esperando.clear(); rev.desenhar(); }
}

// A resposta do agente: uma seção "### M3" por marca. Cada seção vira a resposta guardada naquela marca.
export function separar(texto, rotulos) {
  const t = String(texto || '');
  const achar = (rx) => [...t.matchAll(rx)].filter((m) => rotulos.includes('M' + m[1]));
  let cabecas = achar(/^[ \t]*#{1,6}[ \t]*(?:\*\*)?[ \t]*M(\d{1,4})\b(?:\*\*)?[ \t]*[:.—–-]?[ \t]*(.*)$/gm);
  if (!cabecas.length) cabecas = achar(/^[ \t]*\*\*[ \t]*M(\d{1,4})[ \t]*[:.—–-]?[ \t]*\*\*[ \t]*[:.—–-]?[ \t]*(.*)$/gm);
  const saida = new Map();
  cabecas.forEach((m, k) => {
    const fim = k + 1 < cabecas.length ? cabecas[k + 1].index : t.length;
    let corpo = t.slice(m.index + m[0].length, fim).trim();
    const titulo = (m[2] || '').replace(/\*+$/, '').trim();
    if (titulo) corpo = `**${titulo}**${corpo ? '\n\n' + corpo : ''}`;
    // o que vem depois da última seção e não é dela ("Se quiser, posso…") fica só no painel
    corpo = corpo.replace(/\n+-{3,}\s*$/, '').trim();
    if (corpo) saida.set('M' + m[1], corpo);
  });
  if (!saida.size && rotulos.length === 1 && t.trim()) saida.set(rotulos[0], t.trim());
  return saida;
}

function respostas(app, ids, fim) {
  const rev = app.revisao;
  rev.esperando.clear();
  const partes = fim.ok ? separar(fim.texto, [...ids.keys()]) : new Map();
  if (!partes.size) {
    rev.desenhar();
    if (fim.ok) avisar(`O ${app.assistente.nomeDe(fim.agente)} respondeu no painel, mas sem separar por marca: a resposta ficou só na conversa.`, 'aviso', { tempo: 7000 });
    return;
  }
  rev._mudar(() => {
    for (const [rotulo, id] of ids) {
      const it = rev.itens.find((x) => x.id === id), r = partes.get(rotulo);
      if (!it || !r) continue;
      Object.assign(it, { resposta: r, agente: fim.agente, estado: 'respondida' });
    }
  });
  const n = partes.size, faltam = ids.size - n;
  avisar(`${n === 1 ? 'A resposta ficou guardada na marca' : `As ${n} respostas ficaram guardadas nas marcas`}: clique no selo ${listaRotulos([...partes.keys()].slice(0, 3))}${n > 3 ? '…' : ''} no PDF para ler de novo.${faltam ? ` ${faltam} marca${faltam > 1 ? 's ficaram' : ' ficou'} sem resposta.` : ''}`, faltam ? 'aviso' : 'ok', { tempo: 7000 });
}

// "Perguntar mais" no balão de uma resposta: o painel abre com a marca citada
export function perguntarMais(app, it) {
  const ag = app.assistente;
  if (!ag.visivel) ag.alternar(true);
  const e = ag.entrada;
  e.value = `Sobre a ${it.rotulo}: `;
  e.focus();
  e.setSelectionRange(e.value.length, e.value.length);
  ag._altura();
}

