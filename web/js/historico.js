// Histórico automático (3.13): a cada compilação que dá certo o núcleo guarda uma cópia leve dos arquivos de texto
// (fora do projeto). Esta janela lista as versões por dia, mostra o que mudou num arquivo (versão × agora) e restaura
// um arquivo ou a versão inteira. Antes de restaurar, o estado de agora vira uma versão também: nada se perde.
import { $, $$, el, esc, avisar, confirmar, modal, nomeDe } from './ui.js';
import { rpc } from './ponte.js';
import { icone } from './icones.js';

const hora = (t) => new Date(t * 1000).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
function dia(t) {
  const d = new Date(t * 1000), hoje = new Date();
  const ontem = new Date(); ontem.setDate(hoje.getDate() - 1);
  if (d.toDateString() === hoje.toDateString()) return 'Hoje';
  if (d.toDateString() === ontem.toDateString()) return 'Ontem';
  return d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
}

export async function abrir(app, arquivo = null) {
  if (!app.projeto) return;
  let versoes = await rpc('historico').catch(() => []);
  if (arquivo) versoes = versoes.filter((v) => v.primeira || v.mudados.includes(arquivo));
  const corpo = el(`<div class="hist">
    <div class="hist-lado"><div class="hist-versoes"></div></div>
    <div class="hist-detalhe"><div class="hist-vazio">Escolha uma versão à esquerda.</div></div></div>`);
  const lista = $('.hist-versoes', corpo), detalhe = $('.hist-detalhe', corpo);
  if (!versoes.length) {
    lista.innerHTML = `<div class="hist-vazio">${arquivo ? `Nenhuma versão guardada de ${esc(nomeDe(arquivo))} ainda.` : 'Nenhuma versão guardada ainda.'}<br><br>
      A cada compilação que dá certo (Ctrl+S), o PhysicsTEX guarda uma cópia dos arquivos de texto do projeto, fora da pasta dele. Elas aparecem aqui.</div>`;
    detalhe.innerHTML = '';
  }
  let ultimoDia = null;
  versoes.forEach((v, i) => {
    const d = dia(v.quando);
    if (d !== ultimoDia) { lista.append(el(`<div class="hist-dia">${esc(d)}</div>`)); ultimoDia = d; }
    const resumo = v.primeira ? `primeira cópia · ${v.n} arquivos`
      : [v.mudados.length ? `${v.mudados.length} mudou` : '', v.apagados.length ? `${v.apagados.length} apagado${v.apagados.length > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ') || 'sem mudanças';
    const nomes = (v.primeira ? [] : v.mudados).slice(0, 3).map(nomeDe).join(', ');
    const b = el(`<button class="hist-versao"><b>${hora(v.quando)}</b>${i === 0 ? '<span class="hist-selo">mais recente</span>' : ''}<span>${esc(resumo)}</span>${nomes ? `<i>${esc(nomes)}${v.mudados.length > 3 ? '…' : ''}</i>` : ''}</button>`);
    b.onclick = () => { $$('.hist-versao', lista).forEach((x) => x.classList.toggle('ativo', x === b)); mostrarVersao(v); };
    lista.append(b);
  });

  // abre já numa versão: a anterior à mais recente (a mais recente costuma ser igual ao arquivo de agora)
  const inicial = $$('.hist-versao', lista)[versoes.length > 1 ? 1 : 0];
  if (inicial) setTimeout(() => inicial.click(), 0);

  async function mostrarVersao(v) {
    // os arquivos desta versão que estão diferentes de agora (o que restaurar mudaria); o pedido vem primeiro
    const dif = await rpc('historico_diferentes', { versao: v.id }).catch(() => []);
    const arquivos = arquivo ? [arquivo] : dif.length ? dif : [v.raiz].filter(Boolean);
    detalhe.innerHTML = `<div class="hist-topo"><div><b>${esc(dia(v.quando))}, ${hora(v.quando)}</b><span>${v.n} arquivos de texto guardados</span></div>
      <button class="botao" data-a="tudo">${icone('desfazer')}Restaurar tudo desta versão</button></div>
      <div class="hist-arquivos">${arquivos.map((c) => `<button class="hist-arq" data-c="${esc(c)}">${esc(c)}</button>`).join('')}</div>
      <div class="hist-diff"></div>`;
    $('[data-a=tudo]', detalhe).onclick = () => restaurar(v, null);
    const abrirArq = async (c) => {
      $$('.hist-arq', detalhe).forEach((x) => x.classList.toggle('ativo', x.dataset.c === c));
      const caixa = $('.hist-diff', detalhe);
      caixa.innerHTML = '<div class="hist-vazio">Comparando…</div>';
      let r;
      try { r = await rpc('historico_comparar', { versao: v.id, c }); } catch (e) { caixa.innerHTML = `<div class="hist-vazio">${esc(e.message)}</div>`; return; }
      const cab = r.igual ? 'Igual ao arquivo de agora.' : !r.existia ? 'Este arquivo não existia nesta versão.' : !r.existe ? 'Este arquivo não existe mais: restaurar traz ele de volta.'
        : 'Em vermelho, o que estava nesta versão; em verde, o que está agora.';
      caixa.innerHTML = `<div class="hist-diff-topo"><span>${cab}</span>${r.existia && !r.igual ? `<button class="botao primario" data-a="um">${icone('desfazer')}Restaurar este arquivo</button>` : ''}</div>
        <pre class="hist-linhas">${r.linhas.map(([op, t]) => op === '…' ? `<div class="h-pulo">··· ${t} linhas iguais ···</div>` : `<div class="h-${op === '-' ? 'menos' : op === '+' ? 'mais' : 'igual'}"><span>${op === '=' ? ' ' : op}</span>${esc(t) || ' '}</div>`).join('')}</pre>`;
      const um = $('[data-a=um]', caixa);
      if (um) um.onclick = () => restaurar(v, [c]);
    };
    $$('.hist-arq', detalhe).forEach((b) => { b.onclick = () => abrirArq(b.dataset.c); });
    if (arquivos.length) abrirArq(arquivos[0]);
    else $('.hist-diff', detalhe).innerHTML = '<div class="hist-vazio">Nada mudou nos arquivos de texto nesta versão.</div>';
  }

  async function restaurar(v, arquivos) {
    const todos = arquivos || null;
    // um arquivo aberto com alterações não salvas: pergunta antes (a restauração sobrescreve o arquivo no disco)
    const sujos = app.editor.sujos().map((d) => d.c).filter((c) => !todos || todos.includes(c));
    const texto = todos ? `<b>${esc(todos.join(', '))}</b> volta a ficar como estava em ${esc(dia(v.quando).toLowerCase())}, às ${hora(v.quando)}.`
      : `Todos os arquivos de texto do projeto voltam a ficar como estavam em ${esc(dia(v.quando).toLowerCase())}, às ${hora(v.quando)}.`;
    const ok = await confirmar('Restaurar?', `${texto} O estado de agora é guardado no histórico antes, então dá para desfazer.${sujos.length ? `<br><br><b>Atenção:</b> ${esc(sujos.map(nomeDe).join(', '))} tem alterações não salvas, que serão perdidas.` : ''}`, { sim: 'Restaurar' });
    if (!ok) { abrir(app, arquivo); return; }
    const lista = todos || await rpc('historico_diferentes', { versao: v.id }).catch(() => []);
    let r;
    try { r = await rpc('historico_restaurar', { versao: v.id, arquivos: lista }); } catch (e) { avisar(e.message, 'erro'); return; }
    app.arvore.definir(r.arvore);
    for (const c of r.restaurados) {
      if (!app.editor.doc(c)) continue;
      const dados = await rpc('ler', { c }).catch(() => null);
      if (dados?.tipo === 'texto') app.editor.recarregar(c, dados.texto);
    }
    app.abas.render();
    avisar(r.restaurados.length === 1 ? `${nomeDe(r.restaurados[0])} restaurado. O estado anterior ficou guardado no histórico.` : `${r.restaurados.length} arquivos restaurados. O estado anterior ficou guardado no histórico.`, 'ok', { tempo: 6000 });
  }

  await modal({ titulo: arquivo ? `Histórico de ${nomeDe(arquivo)}` : 'Histórico do projeto', corpo, classe: 'hist-modal largo', botoes: [{ texto: 'Fechar', valor: true }] });
}
