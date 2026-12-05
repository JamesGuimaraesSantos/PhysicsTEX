// Revisão, parte 3: as caixas que abrem sobre o PDF: a barrinha de uma marcação (cor, comentário, apagar), o post-it,
// a ferramenta ?, Traduzir, o Cartão de revisão e o arrastar/redimensionar de todas elas.
// Os métodos entram na classe Revisao (revisao.js) como se estivessem escritos lá.
import { $, $$, el, esc, avisar } from './ui.js';
import { rpc } from './ponte.js';
import { icone } from './icones.js';
import { AGENTES, seletorAgente, markdown } from './assistente.js';
import { CORES, TAM_NOTA, TAM_TEXTO, TAMANHOS_TEXTO, novoId } from './revisao_comum.js';

export class RevisaoCaixas {
  // ------------------------------------------------------------ menu flutuante (marca-texto e texto)
  _abrirItem(id) {
    this.respostaAberta = null;
    this._fecharNota();
    this.itemAberto = this.itemAberto === id ? null : id;
    this.desenhar();
    this.visor.focar();
  }

  _fecharItem() {
    if (!this.itemAberto) return;
    this.itemAberto = null;
    this.desenhar();
  }

  _popupItem(html, it, i, vp) {
    const [x0, y0, x1, y1] = this._caixaMarca(it);
    const [cx, cy] = this._naTela(i, (x0 + x1) / 2, y1);
    const cores = CORES[it.tipo] || [];
    const ehMarca = it.tipo === 'marca';
    const ehTexto = it.tipo === 'texto';
    const temCom = !!(it.instrucao && it.instrucao.trim());
    const bar = el(`<div class="rev-acao-popup${temCom ? ' com-nota' : ''}" style="left:${cx / vp.width * 100}%;top:${cy / vp.height * 100}%">
      <div class="rev-acao-topo">
        <span class="rev-pega-pontos" title="Arraste para mover" aria-hidden="true"></span>
        <div class="rev-acao-cores">${cores.map(([c, nome]) => `<button class="rev-cor${it.cor === c ? ' escolhida' : ''}" data-c="${c}" style="--c:${c}" title="${nome}"></button>`).join('')}</div>
        <span class="rev-acao-sep"></span>
        ${ehMarca ? `<button class="bt-mini rev-acao-comentar${temCom ? ' ligado' : ''}" title="${temCom ? 'Editar comentário' : 'Adicionar comentário'}">${icone('nota')}</button>` : ''}
        ${ehTexto ? `<div class="rev-acao-tam">
          <button class="bt-mini rev-tam-menos" title="Diminuir tamanho da letra">A−</button>
          <span class="rev-tam-val" title="Tamanho da letra (pt)">${Math.round(it.tamanho || TAM_TEXTO)}</span>
          <button class="bt-mini rev-tam-mais" title="Aumentar tamanho da letra">A+</button>
        </div><span class="rev-acao-sep"></span><button class="bt-mini rev-acao-editar" title="Alterar texto">${icone('lapis')}</button>` : ''}
        <button class="bt-mini rev-acao-apagar" title="Apagar">${icone('lixeira')}</button>
      </div>
      ${ehMarca ? `<div class="rev-acao-nota${temCom ? '' : ' oculto'}">
        <textarea class="rev-acao-comentario" rows="2" placeholder="Escreva um comentário sobre este trecho…" spellcheck="true"></textarea>
        <div class="rev-acao-nota-pe"><span class="esp"></span><button class="botao rev-acao-pronto">Pronto</button></div>
      </div>` : ''}
    </div>`);
    bar.addEventListener('pointerdown', (e) => e.stopPropagation());
    bar.addEventListener('click', (e) => e.stopPropagation());
    const ajustarPos = () => {
      if (bar.dataset.posTravada) return;
      const pg = bar.closest('.pagina')?.getBoundingClientRect(), r = bar.getBoundingClientRect();
      if (!pg) return;
      if (r.top < pg.top + 6 && !bar.classList.contains('embaixo')) {
        const [, by] = this._naTela(i, (x0 + x1) / 2, y0);
        bar.style.top = `${by / vp.height * 100}%`;
        bar.classList.add('embaixo');
      }
      bar.style.marginLeft = '';
      const r2 = bar.getBoundingClientRect();
      if (r2.right > pg.right - 6) bar.style.marginLeft = `${-(r2.right - pg.right + 8)}px`;
      else if (r2.left < pg.left + 6) bar.style.marginLeft = `${pg.left - r2.left + 8}px`;
    };
    $$('.rev-cor', bar).forEach((b) => {
      b.onclick = () => {
        const cor = b.dataset.c;
        this._mudar(() => {
          const alvo = this.itens.find((x) => x.id === it.id);
          if (alvo) alvo.cor = cor;
        });
      };
    });
    if (ehMarca) {
      const caixaNota = $('.rev-acao-nota', bar);
      const area = $('.rev-acao-comentario', bar);
      const btCom = $('.rev-acao-comentar', bar);
      area.value = it.instrucao || '';
      let antes = area.value;
      btCom.onclick = () => {
        const abrir = caixaNota.classList.contains('oculto');
        caixaNota.classList.toggle('oculto', !abrir);
        bar.classList.toggle('com-nota', abrir);
        btCom.classList.toggle('ligado', abrir || !!area.value.trim());
        if (abrir) { requestAnimationFrame(() => { ajustarPos(); area.focus(); }); }
      };
      area.addEventListener('input', () => {
        const alvo = this.itens.find((x) => x.id === it.id);
        if (alvo) alvo.instrucao = area.value.trim();
        this.persistirDepois();
        this.app.registrarAtividade();
      });
      area.addEventListener('focus', () => { antes = it.instrucao || ''; });
      area.addEventListener('blur', () => {
        const agora = area.value.trim();
        if (agora !== antes) {
          this.historico.push(JSON.stringify(this.itens.map((x) => (x.id === it.id ? { ...x, instrucao: antes } : x))));
          this._atualizarBarra();
        }
      });
      area.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
          e.preventDefault();
          area.blur();
          this._fecharItem();
        }
      });
      $('.rev-acao-pronto', bar).onclick = () => { area.blur(); this._fecharItem(); };
    }
    if (ehTexto) {
      const mudarTam = (delta) => {
        const atual = Math.round(it.tamanho || TAM_TEXTO);
        const prox = delta > 0
          ? (TAMANHOS_TEXTO.find((s) => s > atual) ?? TAMANHOS_TEXTO.at(-1))
          : ([...TAMANHOS_TEXTO].reverse().find((s) => s < atual) ?? TAMANHOS_TEXTO[0]);
        if (prox === atual) return;
        this.tamTexto = prox;
        this._geometriaCaixas.delete(`item:${it.id}`);
        this._mudar(() => {
          const alvo = this.itens.find((x) => x.id === it.id);
          if (alvo) alvo.tamanho = prox;
        });
        this._sincronizarTamanhoTexto(it.id, i);
      };
      $('.rev-tam-menos', bar).onclick = () => mudarTam(-1);
      $('.rev-tam-mais', bar).onclick = () => mudarTam(1);
    }
    const btEd = $('.rev-acao-editar', bar);
    if (btEd) {
      btEd.onclick = () => {
        this.itemAberto = null;
        this.desenhar(i);
        const p = this.visor.paginas[i];
        const t = p?.div.querySelector(`.rev-texto[data-id="${it.id}"]`);
        const alvo = this.itens.find((x) => x.id === it.id);
        if (t && alvo) this._editarTexto(t, alvo, i);
      };
    }
    $('.rev-acao-apagar', bar).onclick = () => {
      this.itemAberto = null;
      this._mudar(() => { this.itens = this.itens.filter((x) => x.id !== it.id); });
    };
    html.append(bar);
    this._tornarFlutuante(bar, { alca: $('.rev-acao-topo', bar), chave: `item:${it.id}`, minW: 260, minH: ehMarca ? 140 : 44, redimensionar: ehMarca });
    requestAnimationFrame(ajustarPos);
  }

  // ------------------------------------------------------------ notas (post-it)
  _abrirNota(id, novo = false) {
    this.respostaAberta = null;
    this.itemAberto = null;
    this.notaAberta = this.notaAberta === id && !novo ? null : id;
    this._notaNova = novo ? id : null;
    this.desenhar();
  }

  _fecharNota() {
    if (!this.notaAberta) return;
    const id = this.notaAberta;
    this.notaAberta = null;
    const it = this.itens.find((x) => x.id === id);
    if (it && !it.texto.trim()) this.itens = this.itens.filter((x) => x.id !== id);     // nota vazia não fica
    this.desenhar();
    this.persistirDepois();
  }

  _popupNota(n, it) {
    if (it.origem === 'pergunta') {
      const quem = AGENTES[it.agente]?.nome || 'agente';
      let editando = false;
      const p = el(`<div class="rev-popup rev-popup-ia">
        <div class="rev-ia-cab"><span class="rev-ia-selo">?</span><span>Resposta do ${esc(quem)}</span><span class="esp"></span>
          <button class="bt-mini rev-ia-edit" title="Editar texto do post-it">${icone('lapis')}</button></div>
        ${it.pergunta ? `<div class="rev-ia-perg">${esc(it.pergunta)}</div>` : ''}
        <div class="rev-ia-resp as-texto">${markdown(it.texto || '', { matematica: true })}</div>
        <textarea class="rev-ia-area oculto" spellcheck="true"></textarea>
        <div class="rev-popup-pe"><button class="bt-mini rev-ia-del" title="Apagar este post-it">${icone('lixeira')}</button><span class="esp"></span><button class="botao rev-ia-ok">Pronto</button></div></div>`);
      const area = $('.rev-ia-area', p);
      const respDiv = $('.rev-ia-resp', p);
      area.value = it.texto || '';
      p.addEventListener('pointerdown', (e) => e.stopPropagation());
      p.addEventListener('click', (e) => e.stopPropagation());
      p.addEventListener('wheel', (e) => { if (respDiv.scrollHeight > respDiv.clientHeight) e.stopPropagation(); }, { passive: true });
      $('.rev-ia-edit', p).onclick = () => {
        editando = !editando;
        area.classList.toggle('oculto', !editando);
        respDiv.classList.toggle('oculto', editando);
        if (editando) area.focus();
        else { respDiv.innerHTML = markdown(it.texto || '', { matematica: true }); }
      };
      area.addEventListener('input', () => { it.texto = area.value; this.persistirDepois(); n.title = area.value; this.app.registrarAtividade(); });
      area.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); this._fecharNota(); } });
      $('.rev-ia-del', p).onclick = () => { this.notaAberta = null; this._mudar(() => { this.itens = this.itens.filter((x) => x.id !== it.id); }); };
      $('.rev-ia-ok', p).onclick = () => this._fecharNota();
      n.append(p);
      this._tornarFlutuante(p, { alca: $('.rev-ia-cab', p), chave: `nota:${it.id}`, minW: 280, minH: 170 });
      requestAnimationFrame(() => {
        if (p.dataset.posTravada) return;
        const pg = n.closest('.pagina')?.getBoundingClientRect(), r = p.getBoundingClientRect();
        if (pg && r.right > pg.right + 4) p.classList.add('esquerda');
      });
      return;
    }
    const dica = this.app.leitura ? 'Escreva a sua pergunta sobre este trecho…' : 'Escreva o comentário…';
    const p = el(`<div class="rev-popup rev-popup-nota">
      <div class="rev-nota-cab" title="Arraste para mover"><span class="rev-nota-tit">${this.app.leitura ? 'Pergunta' : 'Nota'}</span><span class="esp"></span><span class="rev-pega-pontos" aria-hidden="true"></span></div>
      <textarea placeholder="${dica}" spellcheck="true"></textarea>
      <div class="rev-popup-pe"><button class="bt-mini" title="Apagar esta nota">${icone('lixeira')}</button><span class="esp"></span><button class="botao">Pronto</button></div></div>`);
    const area = $('textarea', p);
    area.value = it.texto;
    let antes = it.texto;
    area.addEventListener('input', () => { it.texto = area.value; this.persistirDepois(); n.title = area.value; this.app.registrarAtividade(); });
    area.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); this._fecharNota(); } });
    area.addEventListener('focus', () => { antes = it.texto; });
    area.addEventListener('blur', () => { if (it.texto !== antes) { this.historico.push(JSON.stringify(this.itens.map((x) => (x.id === it.id ? { ...x, texto: antes } : x)))); this._atualizarBarra(); } });
    p.addEventListener('pointerdown', (e) => e.stopPropagation());
    p.addEventListener('click', (e) => e.stopPropagation());
    $('.rev-popup-pe .bt-mini', p).onclick = () => { this.notaAberta = null; this._mudar(() => { this.itens = this.itens.filter((x) => x.id !== it.id); }); };
    $('.rev-popup-pe .botao', p).onclick = () => this._fecharNota();
    n.append(p);
    this._tornarFlutuante(p, { alca: $('.rev-nota-cab', p), chave: `nota:${it.id}`, minW: 240, minH: 150 });
    // abre para o lado que cabe na página
    requestAnimationFrame(() => {
      if (!p.dataset.posTravada) {
        const pg = n.closest('.pagina').getBoundingClientRect(), r = p.getBoundingClientRect();
        if (r.right > pg.right + 4) p.classList.add('esquerda');
      }
      if (this._notaNova === it.id || !it.texto) area.focus();
    });
  }

  // ------------------------------------------------------------ ferramenta '?' (selecionar trecho + pergunta direta → post-it)
  _abrirPerguntaRapida(i, x, y, trecho = '', quads = null) {
    this._fecharNota();
    this._fecharItem();
    this.traducaoPendente = null;
    this._geometriaCaixas.delete('perg');
    this.perguntaPendente = { pagina: i, x, y, trecho: trecho || '', quads: quads || null, enviando: false };
    this.desenhar(i);
  }

  _popupPerguntaRapida(html, pend, i, vp) {
    const [vx, vy] = this._naTela(i, pend.x + TAM_NOTA, pend.y);
    const trechoCurto = (pend.trecho || '').trim();
    const p = el(`<div class="rev-popup rev-perg-popup" style="left:${vx / vp.width * 100}%;top:${vy / vp.height * 100}%">
      <div class="rev-ia-cab"><span class="rev-ia-selo">?</span><span>Pergunta direta</span><span class="esp"></span>
        <button class="bt-mini rev-perg-fechar" title="Cancelar (Esc)">${icone('fechar')}</button></div>
      <div class="rev-perg-agente"></div>
      ${trechoCurto ? `<div class="rev-perg-trecho">“${esc(trechoCurto.slice(0, 220))}${trechoCurto.length > 220 ? '…' : ''}”</div>` : ''}
      <textarea class="rev-perg-entrada" rows="3" placeholder="Escreva sua dúvida sobre este trecho… (Enter envia)" spellcheck="true"></textarea>
      <div class="rev-popup-pe"><span class="rev-perg-st"></span><span class="esp"></span>
        <button class="botao rev-perg-cancel">Cancelar</button>
        <button class="botao primario rev-perg-ok">Perguntar</button></div></div>`);
    const agWrap = $('.rev-perg-agente', p);
    if (this.app.assistente) agWrap.append(seletorAgente(this.app, { rotulo: '', comModelo: true }));
    const area = $('.rev-perg-entrada', p);
    const btOk = $('.rev-perg-ok', p);
    const btCancel = $('.rev-perg-cancel', p);
    const st = $('.rev-perg-st', p);
    p.addEventListener('pointerdown', (e) => e.stopPropagation());
    p.addEventListener('click', (e) => e.stopPropagation());
    const fechar = () => {
      if (pend.enviando) return;
      this.perguntaPendente = null;
      this.desenhar(i);
    };
    $('.rev-perg-fechar', p).onclick = fechar;
    btCancel.onclick = fechar;
    const enviar = async () => {
      const pergunta = area.value.trim();
      if (!pergunta || pend.enviando) { area.focus(); return; }
      const agId = this.app.assistente?.agente || undefined;
      const agNome = this.app.assistente?.nome || 'agente';
      pend.enviando = true;
      area.disabled = true;
      btOk.disabled = true;
      btCancel.disabled = true;
      agWrap.classList.add('travado');
      st.textContent = `Consultando ${agNome}…`;
      try {
        const r = await rpc('revisao_perguntar_rapido', {
          pergunta, trecho: pend.trecho || '', pagina: i, agente: agId,
        });
        const it = {
          id: novoId(), tipo: 'nota', origem: 'pergunta', pagina: i,
          x: pend.x, y: pend.y, pergunta, texto: r.resposta, agente: r.agente,
        };
        this.perguntaPendente = null;
        this._mudar(() => this.itens.push(it));
        this._abrirNota(it.id, false);
      } catch (err) {
        pend.enviando = false;
        area.disabled = false;
        btOk.disabled = false;
        btCancel.disabled = false;
        agWrap.classList.remove('travado');
        st.textContent = '';
        avisar(err.message, 'erro', { tempo: 6000 });
        area.focus();
      }
    };
    btOk.onclick = enviar;
    area.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); fechar(); }
      else if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); enviar(); }
    });
    html.append(p);
    this._tornarFlutuante(p, { alca: $('.rev-ia-cab', p), chave: 'perg', minW: 310, minH: 190 });
    requestAnimationFrame(() => {
      if (!p.dataset.posTravada) {
        const pg = p.closest('.pagina')?.getBoundingClientRect(), r = p.getBoundingClientRect();
        if (pg && r.right > pg.right - 6) p.style.marginLeft = `${-(r.right - pg.right + 10)}px`;
      }
      area.focus();
    });
  }

  // ------------------------------------------------------------ ferramenta Traduzir (somente modo leitura de PDF)
  _abrirConfirmarTraducao(i, quads, texto) {
    if (!this.app.leitura || this.app.leitura.eh_dicionario) return;
    this._fecharNota();
    this._fecharItem();
    this.perguntaPendente = null;
    this._geometriaCaixas.delete('tradconf');
    this.traducaoPendente = { pagina: i, quads, texto: texto || '' };
    this.desenhar(i);
  }

  _popupConfirmarTraducao(html, pend, i, vp) {
    const xs = pend.quads.flatMap((q) => [q[0], q[2]]), ys = pend.quads.flatMap((q) => [q[1], q[3]]);
    const x0 = Math.min(...xs), y0 = Math.min(...ys);
    const [bx, by] = this._naTela(i, x0, y0);
    const box = el(`<div class="rev-trad-conf" style="left:${bx / vp.width * 100}%;top:${by / vp.height * 100}%">
      <div class="rev-trad-conf-topo"><span class="rev-trad-ic">${icone('traducao')}</span><span>Traduzir trecho</span></div>
      <div class="rev-trad-agente"></div>
      <textarea class="rev-trad-conf-txt" rows="2" placeholder="Trecho em inglês para traduzir…" spellcheck="false"></textarea>
      <div class="rev-trad-conf-pe"><span class="esp"></span>
        <button class="botao rev-trad-cancel">Cancelar</button>
        <button class="botao primario rev-trad-ok">OK</button></div></div>`);
    if (this.app.assistente) $('.rev-trad-agente', box).append(seletorAgente(this.app, { rotulo: '', comModelo: true }));
    const area = $('.rev-trad-conf-txt', box);
    area.value = pend.texto || '';
    box.addEventListener('pointerdown', (e) => e.stopPropagation());
    box.addEventListener('click', (e) => e.stopPropagation());
    const cancelar = () => { this.traducaoPendente = null; this.desenhar(i); };
    const confirmarTrad = () => {
      const trecho = area.value.replace(/\s+/g, ' ').trim();
      if (!trecho) { avisar('Selecione ou digite um trecho para traduzir.', 'aviso'); area.focus(); return; }
      const dados = { pagina: i, quads: pend.quads, texto: trecho };
      this.traducaoPendente = null;
      this._executarTraducao(dados);
    };
    $('.rev-trad-cancel', box).onclick = cancelar;
    $('.rev-trad-ok', box).onclick = confirmarTrad;
    area.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); cancelar(); }
      else if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); confirmarTrad(); }
    });
    html.append(box);
    this._tornarFlutuante(box, { alca: $('.rev-trad-conf-topo', box), chave: 'tradconf', minW: 300, minH: 165 });
    requestAnimationFrame(() => {
      if (!box.dataset.posTravada) {
        const pg = box.closest('.pagina')?.getBoundingClientRect(), r = box.getBoundingClientRect();
        if (pg && r.right > pg.right - 6) box.style.marginLeft = `${-(r.right - pg.right + 10)}px`;
      }
      $('.rev-trad-ok', box).focus();
    });
  }

  async _executarTraducao({ pagina, quads, texto }) {
    const id = novoId();
    const it = { id, tipo: 'traducao', pagina, quads, texto, traducao: '' };
    this.traduzindoIds.add(id);
    this.itens.push(it);
    this.desenhar(pagina);
    try {
      const contexto = await this._textoPerto({ tipo: 'nota', pagina, x: quads[0][0], y: quads[0][3] });
      const agId = this.app.assistente?.agente || undefined;
      const r = await rpc('leitura_traduzir', { trecho: texto, contexto, pagina, agente: agId });
      this.traduzindoIds.delete(id);
      this._mudar(() => {
        const alvo = this.itens.find((x) => x.id === id);
        if (alvo) {
          alvo.traducao = r.traducao;
          alvo.agente = r.agente;
          alvo.dic_id = r.entrada?.id || '';
        }
      });
      if (r.dicionario) this.app.dicionario = r.dicionario;
      avisar('Trecho traduzido e salvo com gramática e dicas no Dicionário Pessoal.', 'ok', { tempo: 4200 });
    } catch (err) {
      this.traduzindoIds.delete(id);
      this.itens = this.itens.filter((x) => x.id !== id);
      this.desenhar(pagina);
      avisar('Não consegui traduzir: ' + err.message, 'erro', { tempo: 6500 });
    }
  }

  _alternarTraducao(id) {
    const it = this.itens.find((x) => x.id === id && x.tipo === 'traducao');
    if (!it || this.traduzindoIds.has(id)) return;
    it.oculta = !it.oculta;
    this.desenhar(it.pagina);
    this.persistirDepois();
  }

  // ------------------------------------------------------------ ferramenta Cartão de revisão (5.0 — só revisão de projeto)
  _pontosNaCaixa(i, [x0, y0, x1, y1]) {
    const vp = this._vp(i);
    if (!vp) return [];
    const w = x1 - x0, h = y1 - y0;
    const cols = 4;
    const rows = Math.max(3, Math.min(7, Math.ceil(h / 18)));
    const pts = [];
    for (let r = 0; r < rows; r++) {
      const y = y1 - (h * (r + 0.5)) / rows;
      for (let c = 0; c < cols; c++) {
        const x = x0 + (w * (c + 0.5)) / cols;
        const [vx, vy] = vp.convertToViewportPoint(x, y);
        pts.push([i + 1, Math.round(vx * 100) / 100, Math.round(vy * 100) / 100]);
      }
    }
    return pts;
  }

  async _textoNaCaixa(i, [x0, y0, x1, y1]) {
    try {
      const itens = await this._textoDaPagina(i);
      const dentro = itens.filter((t) => {
        const ty0 = t.base - 0.25 * t.fs, ty1 = t.base + 0.85 * t.fs;
        return t.x1 >= x0 && t.x0 <= x1 && ty1 >= y0 && ty0 <= y1;
      });
      return dentro.map((t) => t.s).join(' ').replace(/\s+/g, ' ').trim();
    } catch (e) {
      return '';
    }
  }

  async _abrirCriarCartao(i, rect) {
    if (this.app.leitura) return;
    this._fecharNota();
    this._fecharItem();
    this.perguntaPendente = null;
    this.traducaoPendente = null;
    this._geometriaCaixas.delete('cartao');
    const pend = {
      pagina: i, rect, carregando: true, salvando: false,
      latex: '', arquivo: '', linha_de: 0, linha_ate: 0, macros: {}, texto_pdf: '', erro: '',
    };
    this.cartaoPendente = pend;
    this.desenhar(i);
    try {
      const [textoPdf, pontos] = [await this._textoNaCaixa(i, rect), this._pontosNaCaixa(i, rect)];
      pend.texto_pdf = textoPdf;
      const r = await rpc('cartoes_revisao_extrair_latex', { pagina: i, pontos, texto_pdf: textoPdf });
      if (this.cartaoPendente !== pend) return;
      pend.carregando = false;
      pend.latex = r.latex || textoPdf || '';
      pend.arquivo = r.arquivo || '';
      pend.linha_de = r.linha_de || 0;
      pend.linha_ate = r.linha_ate || 0;
      pend.macros = r.macros || {};
      this.desenhar(i);
    } catch (err) {
      if (this.cartaoPendente !== pend) return;
      pend.carregando = false;
      pend.erro = err.message || 'Não consegui extrair o LaTeX deste trecho.';
      pend.latex = pend.texto_pdf || '';
      this.desenhar(i);
    }
  }

  _popupCriarCartao(html, pend, i, vp) {
    const [x0, y0] = pend.rect;
    const [bx, by] = this._naTela(i, x0, y0);
    const local = pend.arquivo
      ? `${pend.arquivo}${pend.linha_de ? ` · L${pend.linha_de}${pend.linha_ate && pend.linha_ate !== pend.linha_de ? `–${pend.linha_ate}` : ''}` : ''}`
      : (pend.carregando ? 'Extraindo código LaTeX…' : 'Trecho selecionado');
    const box = el(`<div class="rev-cartao-popup" style="left:${bx / vp.width * 100}%;top:${by / vp.height * 100}%">
      <div class="rev-cartao-topo">
        <span class="rev-cartao-ic">${icone('cartaoRevisao')}</span>
        <strong>Novo cartão de revisão</strong>
        <span class="rev-cartao-loc">${esc(local)}</span>
        <span class="esp"></span>
        <button class="bt-mini rev-cartao-fechar" title="Cancelar (Esc)">${icone('fechar')}</button>
      </div>
      <div class="rev-cartao-agente"></div>
      <input class="entrada rev-cartao-titulo" placeholder="Frase da capa (resumo sem resposta) ou clique em Gerar com IA…" spellcheck="true">
      <div class="rev-cartao-prev-cab">
        <span>Código LaTeX do verso</span>
        <button type="button" class="link rev-cartao-edit-btn">Editar LaTeX</button>
      </div>
      <pre class="rev-cartao-cod">${pend.carregando ? 'Buscando trecho na fonte .tex via SyncTeX…' : esc(pend.latex || pend.erro || '(vazio)')}</pre>
      <textarea class="rev-cartao-latex oculto" rows="5" spellcheck="false"></textarea>
      <div class="rev-cartao-pe">
        <button type="button" class="botao rev-cartao-cancel">Cancelar</button>
        <span class="esp"></span>
        <button type="button" class="botao rev-cartao-ia" title="Fecha o cartão agora e a IA cria a frase de capa em segundo plano">${icone('estrela')}Gerar título com IA</button>
        <button type="button" class="botao primario rev-cartao-ok">Salvar</button>
      </div>
    </div>`);
    if (this.app.assistente) $('.rev-cartao-agente', box).append(seletorAgente(this.app, { rotulo: '', comModelo: true }));
    const inp = $('.rev-cartao-titulo', box);
    const codPre = $('.rev-cartao-cod', box);
    const areaLatex = $('.rev-cartao-latex', box);
    const btEdit = $('.rev-cartao-edit-btn', box);
    const btIa = $('.rev-cartao-ia', box);
    const btOk = $('.rev-cartao-ok', box);
    const btCancel = $('.rev-cartao-cancel', box);
    areaLatex.value = pend.latex || '';
    if (pend.carregando) { btIa.disabled = true; btOk.disabled = true; }

    box.addEventListener('pointerdown', (e) => e.stopPropagation());
    box.addEventListener('click', (e) => e.stopPropagation());
    const fechar = () => {
      this.cartaoPendente = null;
      this.desenhar(i);
    };
    $('.rev-cartao-fechar', box).onclick = fechar;
    btCancel.onclick = fechar;
    btEdit.onclick = () => {
      const editando = areaLatex.classList.contains('oculto');
      areaLatex.classList.toggle('oculto', !editando);
      codPre.classList.toggle('oculto', editando);
      btEdit.textContent = editando ? 'Ver resumo' : 'Editar LaTeX';
      if (editando) areaLatex.focus();
      else {
        pend.latex = areaLatex.value;
        codPre.textContent = pend.latex || '(vazio)';
      }
    };
    areaLatex.addEventListener('input', () => { pend.latex = areaLatex.value; });

    const obterLatex = () => (areaLatex.classList.contains('oculto') ? (pend.latex || '') : areaLatex.value).trim();

    const salvarManual = async () => {
      const titulo = inp.value.trim();
      const latex = obterLatex();
      if (!latex) { avisar('Não há código LaTeX para salvar neste cartão.', 'aviso'); return; }
      if (!titulo) { avisar('Escreva a frase da capa ou clique em "Gerar título com IA".', 'aviso'); inp.focus(); return; }
      pend.salvando = true;
      btOk.disabled = true; btIa.disabled = true;
      try {
        const r = await rpc('cartoes_revisao_criar', {
          latex, titulo, modo: 'manual', texto_pdf: pend.texto_pdf || '', macros: pend.macros || {},
          arquivo: pend.arquivo || '', linha_de: pend.linha_de || 0, linha_ate: pend.linha_ate || 0, pagina: i,
        });
        if (r.resumo) this.app.cartoesRevisao = r.resumo;
        this.cartaoPendente = null;
        this.desenhar(i);
        avisar(`Cartão salvo em "${r.cartao?.pasta_nome || 'Cartões de revisão'}".`, 'ok', { tempo: 3800 });
      } catch (err) {
        pend.salvando = false;
        btOk.disabled = false; btIa.disabled = false;
        avisar(err.message, 'erro', { tempo: 5000 });
      }
    };

    const salvarComIa = () => {
      const latex = obterLatex();
      if (!latex) { avisar('Não há código LaTeX para salvar neste cartão.', 'aviso'); return; }
      const agId = this.app.assistente?.agente || undefined;
      const agNome = this.app.assistente?.nome || 'agente';
      const payload = {
        latex, titulo: '', modo: 'ia', texto_pdf: pend.texto_pdf || '', macros: pend.macros || {},
        arquivo: pend.arquivo || '', linha_de: pend.linha_de || 0, linha_ate: pend.linha_ate || 0, pagina: i, agente: agId,
      };
      // Fecha imediatamente da vista para permitir criar vários cartões em sequência sem esperar a IA
      this.cartaoPendente = null;
      this.desenhar(i);
      avisar(`Cartão guardado! ${agNome} está criando a frase de capa em segundo plano…`, 'info', { tempo: 3400 });
      rpc('cartoes_revisao_criar', payload).then((r) => {
        if (r.resumo) this.app.cartoesRevisao = r.resumo;
      }).catch((err) => {
        avisar('Não consegui guardar o cartão: ' + err.message, 'erro', { tempo: 6000 });
      });
    };

    btOk.onclick = salvarManual;
    btIa.onclick = salvarComIa;
    inp.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); fechar(); }
      else if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); salvarManual(); }
    });
    areaLatex.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); fechar(); }
    });
    html.append(box);
    this._tornarFlutuante(box, { alca: box, chave: 'cartao', minW: 340, minH: 230 });
    requestAnimationFrame(() => {
      if (!box.dataset.posTravada) {
        const pg = box.closest('.pagina')?.getBoundingClientRect(), r = box.getBoundingClientRect();
        if (pg && r.right > pg.right - 6) box.style.marginLeft = `${-(r.right - pg.right + 10)}px`;
      }
      if (!pend.carregando) inp.focus();
    });
  }

  // ------------------------------------------------------------ arrastar e redimensionar caixas da revisão
  // Caixas da revisão (nota, ?, tradução, cartão, respostas) que a pessoa arrasta pela alça e redimensiona pelo canto.
  // A posição e o tamanho ficam guardados por `chave` enquanto a revisão está aberta.
  _tornarFlutuante(box, { alca = null, chave = '', minW = 240, minH = 120, redimensionar = true } = {}) {
    if (!box) return;
    box.classList.add('rev-caixa-flut');
    const salvarGeo = (parcial) => { if (chave) this._geometriaCaixas.set(chave, { ...this._geometriaCaixas.get(chave), ...parcial }); };
    // de posição relativa (à direita, embaixo, centralizada…) para left/top fixos, para poder mover
    const fixar = (left, top) => {
      Object.assign(box.style, { left: `${left}px`, top: `${top}px`, right: 'auto', bottom: 'auto', marginLeft: '0px', marginTop: '0px', transform: 'none' });
      box.classList.remove('esquerda', 'embaixo');
      box.dataset.posTravada = '1';
      return { left, top };
    };
    const travarPosicao = () => {
      if (box.dataset.posTravada) return { left: parseFloat(box.style.left) || 0, top: parseFloat(box.style.top) || 0 };
      const rp = box.offsetParent?.getBoundingClientRect() || { left: 0, top: 0 };
      const rb = box.getBoundingClientRect();
      return fixar(Math.round(rb.left - rp.left), Math.round(rb.top - rp.top));
    };
    const arrastar = (alvo, classe, comecar) => alvo.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const mover = comecar(e);
      if (!mover) return;
      e.preventDefault();
      e.stopPropagation();
      const x0 = e.clientX, y0 = e.clientY;
      alvo.setPointerCapture?.(e.pointerId);
      box.classList.add(classe);
      const aoMover = (ev) => mover(ev.clientX - x0, ev.clientY - y0);
      const fim = () => {
        box.classList.remove(classe);
        alvo.removeEventListener('pointermove', aoMover);
        alvo.removeEventListener('pointerup', fim);
        alvo.removeEventListener('pointercancel', fim);
      };
      alvo.addEventListener('pointermove', aoMover);
      alvo.addEventListener('pointerup', fim);
      alvo.addEventListener('pointercancel', fim);
    });

    const geo = chave ? this._geometriaCaixas.get(chave) : null;
    if (geo?.movido) fixar(geo.left, geo.top);
    if (geo?.w && geo?.h) {
      Object.assign(box.style, { width: `${geo.w}px`, height: `${geo.h}px`, maxWidth: 'none', maxHeight: 'none' });
      box.classList.add('rev-redimensionada');
    }

    if (alca) {
      alca.classList.add('rev-arrastar');
      arrastar(alca, 'rev-arrastando', (e) => {
        if (e.target.closest('button, input, textarea, select, a, label, .agente-seletor, .rev-caixa-alca, .rev-cartao-cod, [contenteditable]')) return null;
        const { left: left0, top: top0 } = travarPosicao();
        return (dx, dy) => {
          const left = Math.round(left0 + dx), top = Math.round(top0 + dy);
          box.style.left = `${left}px`;
          box.style.top = `${top}px`;
          salvarGeo({ movido: true, left, top });
        };
      });
    }

    if (redimensionar) {
      const canto = el('<div class="rev-caixa-alca" title="Arraste para redimensionar" aria-hidden="true"></div>');
      box.append(canto);
      arrastar(canto, 'rev-redimensionando', () => {
        const { left, top } = travarPosicao();
        const { width: w0, height: h0 } = box.getBoundingClientRect();
        box.classList.add('rev-redimensionada');
        Object.assign(box.style, { maxWidth: 'none', maxHeight: 'none' });
        return (dx, dy) => {
          const w = Math.round(Math.max(minW, Math.min(Math.max(minW, window.innerWidth * 0.92), w0 + dx)));
          const h = Math.round(Math.max(minH, Math.min(Math.max(minH, window.innerHeight * 0.85), h0 + dy)));
          box.style.width = `${w}px`;
          box.style.height = `${h}px`;
          salvarGeo({ movido: true, left, top, w, h });
        };
      });
    }
  }
}
