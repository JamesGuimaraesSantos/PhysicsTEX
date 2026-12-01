"""Transcrever scan (imagens ou PDF escaneado) para um novo projeto LaTeX com agente de IA (3.12).

Converte páginas de PDF escaneado em PNG (via pdftoppm) ou copia as imagens escolhidas
para `.physicstex/scan/` dentro do novo projeto, e monta o prompt estruturado para o
agente (Claude, Antigravity ou Codex) transcrever segundo o modelo e estilo escolhidos.
"""
import base64
import os
import re
import shutil
import subprocess
from pathlib import Path

EXT_IMAGEM = {'.png', '.jpg', '.jpeg', '.webp', '.bmp', '.gif'}
MAX_PAGINAS = 30
MAX_BYTES_ARQ = 40 * 1024 * 1024
MAX_BYTES_TOTAL = 80 * 1024 * 1024


def _imagem_valida(cab):
    """Confere magic bytes de PNG, JPEG, GIF, BMP ou WebP."""
    return (
        cab.startswith(b'\x89PNG\r\n\x1a\n')
        or cab.startswith(b'\xff\xd8\xff')
        or cab.startswith((b'GIF87a', b'GIF89a'))
        or cab.startswith(b'BM')
        or (cab[:4] == b'RIFF' and cab[8:12] == b'WEBP')
    )


def contar_paginas_pdf(pdf_path):
    """Conta páginas de um PDF sem renderizar (via pdfinfo ou fallback rápido)."""
    pdf_path = Path(pdf_path)
    tam = pdf_path.stat().st_size
    if tam < 16:
        raise ValueError('O PDF "%s" está vazio ou corrompido.' % pdf_path.name)
    with open(pdf_path, 'rb') as f:
        if f.read(5) != b'%PDF-':
            raise ValueError('O arquivo "%s" não é um PDF válido.' % pdf_path.name)
    if shutil.which('pdfinfo'):
        from . import plataforma
        r = subprocess.run(['pdfinfo', str(pdf_path)], capture_output=True, text=True, errors='replace', timeout=15, **plataforma.run_kwargs())
        if r.returncode == 0:
            m = re.search(r'^Pages:\s*(\d+)', r.stdout, re.M)
            if m:
                return int(m.group(1))
    # fallback leve: conta ocorrências de /Type /Page (excluindo /Pages)
    try:
        dados = pdf_path.read_bytes()
        n = len(re.findall(rb'/Type\s*/Page\b(?!s)', dados))
        if n > 0:
            return n
    except OSError:
        pass
    return 1


def inspecionar_arquivo(caminho):
    """Valida um arquivo local antes de adicionar ao scan. Devolve {nome, caminho, paginas, bytes}."""
    p = Path(caminho).expanduser().resolve()
    if not p.is_file():
        raise FileNotFoundError('Arquivo não encontrado: %s' % caminho)
    tam = p.stat().st_size
    if tam > MAX_BYTES_ARQ:
        raise ValueError('"%s" é grande demais (%d MB; limite: 40 MB por arquivo).' % (p.name, tam // (1024 * 1024)))
    ext = p.suffix.lower()
    if ext == '.pdf':
        pags = contar_paginas_pdf(p)
        if pags > MAX_PAGINAS:
            raise ValueError(
                '"%s" tem %d páginas (o limite para transcrever scan é %d páginas). '
                'Para estudar um livro inteiro, use "Ler um PDF"; para transcrever um capítulo, separe só as páginas que precisa.'
                % (p.name, pags, MAX_PAGINAS)
            )
        return {'nome': p.name, 'caminho': str(p), 'paginas': pags, 'bytes': tam}
    if ext in EXT_IMAGEM:
        with open(p, 'rb') as f:
            if not _imagem_valida(f.read(16)):
                raise ValueError('"%s" não parece ser uma imagem válida.' % p.name)
        return {'nome': p.name, 'caminho': str(p), 'paginas': 1, 'bytes': tam}
    raise ValueError('Formato não suportado para scan: %s (use PDF ou imagens PNG/JPG/WebP).' % p.name)

ESTILOS = {
    'fiel': (
        'Fiel ao original',
        'Transcreva o conteúdo o mais fielmente possível ao que está no scan: preserve a estrutura, '
        'as frases, a notação, os símbolos e todas as passagens matemáticas exatamente como aparecem, '
        'corrigindo apenas erros óbvios de leitura/ortografia sem inventar nem omitir conteúdo.',
    ),
    'conectado': (
        'Fiel, conectando melhor os argumentos',
        'Mantenha rigorosamente a ordem dos argumentos, das ideias e das equações apresentadas no scan, '
        'mas conecte melhor as frases, transições e justificativas entre os passos para que o texto '
        'fique fluido e bem amarrado, sem mudar a linha de raciocínio original.',
    ),
    'projeto': (
        'No estilo de outro projeto seu',
        'Adapte a linguagem, o tom, a organização, os macros/pacotes e as convenções de notação para '
        'ficarem consistentes com o projeto de referência fornecido abaixo, preservando todo o conteúdo '
        'matemático e conceitual do scan.',
    ),
    'didatico': (
        'Reescrever em estilo didático',
        'Reescreva o conteúdo do scan em um estilo didático e acolhedor para estudantes: explique a '
        'motivação de cada conceito, defina os símbolos usados e deixe o texto claro e bem estruturado '
        'com seções e destaques quando ajudar a compreensão.',
    ),
    'tecnico': (
        'Reescrever em estilo técnico e conciso',
        'Reescreva o conteúdo do scan em prosa técnica, rigorosa e enxuta (estilo artigo científico ou '
        'apostila avançada), eliminando redundâncias e organizando definições, teoremas/proposições e '
        'derivações de forma limpa e direta.',
    ),
    'explicador': (
        'Reescrever como explicação passo a passo',
        'Reescreva o conteúdo do scan como um professor explicando com calma passo a passo: detalhe '
        'passagens algébricas intermediárias que estejam resumidas no manuscrito, explicite hipóteses '
        'e acrescente observações curtas destacando a intuição física ou matemática.',
    ),
}


def _salvar_base64(dados, destino):
    bruto = str(dados or '').split(',')[-1]
    b = base64.b64decode(bruto)
    if len(b) > MAX_BYTES_ARQ:
        raise ValueError('Arquivo grande demais para transcrever (limite: 100 MB).')
    destino.write_bytes(b)


def _renderizar_pdf(pdf_path, pasta_dest, inicio_idx, limite):
    """Renderiza páginas de um PDF escaneado em PNGs (150 DPI) via pdftoppm."""
    if not shutil.which('pdftoppm'):
        raise LookupError('O pdftoppm (poppler) não está instalado; ele é necessário para converter páginas de PDF em imagens.')
    pags = contar_paginas_pdf(pdf_path)
    if pags > MAX_PAGINAS:
        raise ValueError(
            '"%s" tem %d páginas (o limite para transcrever scan é %d páginas). '
            'Para estudar um livro inteiro, use "Ler um PDF"; para transcrever um capítulo, separe só as páginas que precisa.'
            % (Path(pdf_path).name, pags, MAX_PAGINAS)
        )
    if pags > limite:
        raise ValueError('O total de páginas do scan passou do limite de %d páginas.' % MAX_PAGINAS)
    pref = pasta_dest / ('_pdf_%d' % inicio_idx)
    from . import plataforma
    r = subprocess.run(
        ['pdftoppm', '-png', '-r', '150', '-f', '1', '-l', str(limite), str(pdf_path), str(pref)],
        capture_output=True, text=True, errors='replace', timeout=180, **plataforma.run_kwargs(),
    )
    if r.returncode != 0:
        raise RuntimeError('Não consegui ler as páginas do PDF "%s": %s' % (Path(pdf_path).name, (r.stderr or '').strip()[:200]))
    geradas = sorted(pasta_dest.glob(pref.name + '-*.png'))
    if not geradas:
        raise ValueError('Nenhuma página foi extraída do PDF "%s".' % Path(pdf_path).name)
    finais = []
    idx = inicio_idx
    for g in geradas:
        alvo = pasta_dest / ('pagina-%02d.png' % idx)
        g.replace(alvo)
        finais.append(alvo)
        idx += 1
    return finais


def preparar(projeto, entradas, max_paginas=MAX_PAGINAS):
    """Copia imagens ou renderiza páginas de PDFs em `.physicstex/scan/`. Devolve lista de caminhos relativos."""
    if not entradas:
        raise ValueError('Escolha pelo menos uma imagem ou um PDF escaneado.')
    projeto = Path(projeto).resolve()
    pasta = projeto / '.physicstex' / 'scan'
    shutil.rmtree(pasta, ignore_errors=True)
    pasta.mkdir(parents=True, exist_ok=True)

    salvas = []
    bytes_total = 0
    for item in entradas:
        if len(salvas) >= max_paginas:
            raise ValueError('O scan passou do limite de %d páginas. Selecione menos imagens ou um PDF menor.' % max_paginas)
        restantes = max_paginas - len(salvas)
        caminho = item.get('caminho') if isinstance(item, dict) else str(item)
        nome = (item.get('nome') if isinstance(item, dict) else '') or (Path(caminho).name if caminho else 'scan.png')
        ext = Path(nome).suffix.lower()

        if caminho:
            info = inspecionar_arquivo(caminho)
            bytes_total += info['bytes']
            if bytes_total > MAX_BYTES_TOTAL:
                raise ValueError('Os arquivos do scan juntos passam de 80 MB. Envie menos páginas por vez.')
            origem = Path(info['caminho'])
            ext = origem.suffix.lower()
            if ext == '.pdf':
                salvas.extend(_renderizar_pdf(origem, pasta, len(salvas) + 1, restantes))
            else:
                alvo = pasta / ('pagina-%02d%s' % (len(salvas) + 1, ext))
                shutil.copyfile(origem, alvo)
                salvas.append(alvo)
        elif isinstance(item, dict) and item.get('dados'):
            if ext == '.pdf' or str(item['dados']).startswith('data:application/pdf'):
                tmp_pdf = pasta / ('_upload_%d.pdf' % (len(salvas) + 1))
                _salvar_base64(item['dados'], tmp_pdf)
                bytes_total += tmp_pdf.stat().st_size
                if bytes_total > MAX_BYTES_TOTAL:
                    tmp_pdf.unlink(missing_ok=True)
                    raise ValueError('Os arquivos do scan juntos passam de 80 MB. Envie menos páginas por vez.')
                try:
                    salvas.extend(_renderizar_pdf(tmp_pdf, pasta, len(salvas) + 1, restantes))
                finally:
                    tmp_pdf.unlink(missing_ok=True)
            else:
                ext_img = ext if ext in EXT_IMAGEM else '.png'
                alvo = pasta / ('pagina-%02d%s' % (len(salvas) + 1, ext_img))
                _salvar_base64(item['dados'], alvo)
                bytes_total += alvo.stat().st_size
                if bytes_total > MAX_BYTES_TOTAL:
                    raise ValueError('Os arquivos do scan juntos passam de 80 MB. Envie menos páginas por vez.')
                with open(alvo, 'rb') as f:
                    if not _imagem_valida(f.read(16)):
                        raise ValueError('"%s" não parece ser uma imagem válida.' % nome)
                salvas.append(alvo)

    if not salvas:
        raise ValueError('Nenhuma imagem válida encontrada no scan.')
    return [os.path.relpath(p, projeto).replace(os.sep, '/') for p in salvas]


def amostra_projeto(caminho_projeto, limite=8000):
    """Lê uma amostra dos .tex de um projeto de referência para o agente imitar estilo e notação."""
    pasta = Path(caminho_projeto).expanduser().resolve()
    if not pasta.is_dir():
        return ''
    candidatos = []
    main = pasta / 'main.tex'
    if main.is_file():
        candidatos.append(main)
    for p in sorted(pasta.rglob('*.tex')):
        if any(part.startswith('.') for part in p.relative_to(pasta).parts):
            continue
        if p not in candidatos:
            candidatos.append(p)
        if len(candidatos) >= 6:
            break
    partes, total = [], 0
    for p in candidatos:
        try:
            txt = p.read_text(encoding='utf-8', errors='replace')
        except OSError:
            continue
        pedaco = txt[:max(0, limite - total)]
        if not pedaco:
            break
        rel = os.path.relpath(p, pasta).replace(os.sep, '/')
        partes.append(f'--- {rel} ---\n{pedaco}')
        total += len(pedaco)
        if total >= limite:
            break
    return '\n\n'.join(partes)


def montar_prompt(imagens, modelo='auto', estilo='fiel', projeto_ref_nome=None, amostra_ref='', instrucoes='', incorporar=False):
    """Monta {pedido, contexto, chip, imagens} para enviar ao agente de IA assim que o projeto abrir."""
    rotulo_estilo, desc_estilo = ESTILOS.get(estilo, ESTILOS['fiel'])
    n = len(imagens)
    lista_imgs = '\n'.join(f'- {img}' for img in imagens)
    if incorporar:
        bloco_modelo = (
            'Você está INCORPORANDO este scan em um projeto LaTeX já existente. '
            'Leia primeiro o `main.tex` e a estrutura de arquivos do projeto para respeitar os pacotes, '
            'macros, convenções e organização atuais. Adicione o conteúdo transcrito no lugar mais '
            'apropriado (por exemplo, um novo capítulo/seção ou novo arquivo incluído via `\\input`), '
            'SEM apagar nem estragar o conteúdo que já existe no projeto.'
        )
    elif modelo == 'auto':
        bloco_modelo = (
            'O usuário deixou você escolher o melhor formato/estrutura LaTeX para este material '
            '(notas de estudo, lista de exercícios, artigo, relatório, etc.): ajuste o `\\documentclass`, '
            'pacotes e seções do projeto como fizer mais sentido para o conteúdo do scan.'
        )
    else:
        bloco_modelo = (
            f'O projeto já foi criado com o modelo `{modelo}`. Preserve a estrutura, os pacotes e o '
            'estilo visual desse modelo, preenchendo os arquivos `.tex` com o conteúdo transcrito.'
        )

    partes_ctx = [
        f'Você recebeu {n} página(s) de um scan (imagens em ordem) dentro deste projeto:\n{lista_imgs}',
        'Leia TODAS as imagens na ordem acima usando sua ferramenta de leitura de arquivos/imagens.',
        bloco_modelo,
        f'Estilo de transcrição escolhido ({rotulo_estilo}):\n{desc_estilo}',
    ]
    if estilo == 'projeto' and amostra_ref:
        nome_ref = projeto_ref_nome or 'projeto de referência'
        partes_ctx.append(f'Amostra do projeto de referência ("{nome_ref}") para seguir linguagem, macros e notação:\n\n{amostra_ref}')
    if (instrucoes or '').strip():
        partes_ctx.append('Instruções adicionais do usuário:\n' + instrucoes.strip())
    partes_ctx.append(
        'Orientações técnicas:\n'
        '- Edite diretamente o `main.tex` (e arquivos incluídos, se o modelo usar capítulos separados) com o conteúdo completo transcrito.\n'
        '- Transcreva todas as equações, símbolos e derivações em LaTeX válido (use `amsmath`/`amssymb` e ambientes como `equation`, `align`).\n'
        '- Se houver figuras/diagramas simples desenhados à mão, reproduza em TikZ quando for claro e limpo, ou insira um comentário `% TODO: figura ...` explicando o que havia ali.\n'
        '- Não inclua as imagens de `.physicstex/scan/` no documento final.\n'
        '- Evite fórmulas `$...$` diretamente dentro de `\\chapter{}` / `\\section{}` / `\\subsection{}` sem `\\texorpdfstring{$...$}{texto}`, para evitar avisos do `hyperref`.\n'
        '- Garanta que o documento compile sem erros.'
    )

    acao = 'Incorpore o scan' if incorporar else 'Transcreva o scan'
    pedido = f'{acao} ({n} página{"s" if n > 1 else ""}) em LaTeX — estilo: {rotulo_estilo.lower()}.'
    chip = f'Scan ({n} pág.) · {rotulo_estilo}'
    return {
        'pedido': pedido,
        'contexto': '\n\n'.join(partes_ctx),
        'chip': chip,
        'imagens': list(imagens),
    }
