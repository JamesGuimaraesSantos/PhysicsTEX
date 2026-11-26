# PhysicsTEX

<img src="dados/icone.svg" width="96" align="right" alt="Ícone do PhysicsTEX: o gato de Schrödinger numa caixa |ψ⟩">

Editor de LaTeX para Linux com o PDF ao lado. Você escreve, salva com **Ctrl+S** e o PDF se atualiza. Um clique no PDF leva ao trecho do código que o gerou.

**A ideia é ser minimalista:** na tela ficam só o código `.tex` e o PDF. Todo o resto está a um atalho de distância, e o programa incentiva o uso dos atalhos.

![PhysicsTEX no tema Grafite](docs/captura-escura.png)

![Tela inicial com os projetos](docs/captura-inicio.png)

![PhysicsTEX no tema Catppuccin Latte, com o PDF em sépia](docs/captura-clara.png)

## O que tem

- **Código e PDF lado a lado**, ou só o código, ou só o PDF (**Ctrl+1**, **Ctrl+2**, **Ctrl+3**). Arraste o divisor para mudar a proporção. O PDF pode ficar à direita ou à esquerda.
- **Compila a cada salvamento.** O Ctrl+S salva todos os arquivos alterados e roda o `latexmk`. Os arquivos temporários (`.aux`, `.log`…) ficam fora do projeto, em `~/.cache/physicstex`, e na pasta vai só o PDF.
- **Erros que levam ao lugar certo.** O painel Problemas mostra arquivo, linha e uma explicação em português dos erros mais comuns. Um clique abre o arquivo na linha do erro.
- **PDF ↔ código (SyncTeX).** Um clique no PDF leva o código para a linha certa, e o foco continua no PDF, então as setas rolam o PDF. **Ctrl+Alt+J** faz o caminho inverso e destaca no PDF a linha do cursor ou o ambiente selecionado (uma equação inteira, por exemplo).
- **PDF pelo teclado:** clique nele e use ↑ ↓, PageUp/PageDown, Home/End; ← e → pulam de página.
- **Árvore de arquivos** com ícone próprio para cada tipo (`.tex`, `.bib`, `.sty`, imagens, PDF…) e pastas especiais. O tamanho das letras e ícones acompanha a largura da barra lateral (ou é fixo, como preferir). Dá para criar, renomear (F2), mover arrastando e mandar para a lixeira.
- **Abas como no Code OSS:** prévia em itálico, duplo clique fixa, botão do meio fecha, arrastar reordena.
- **Autocompletar com Tab:** comandos (inclusive os seus `\newcommand`), ambientes com o `\end` automático, rótulos em `\ref`/`\eqref` (mostrando a fórmula), citações em `\cite` (com título e autor do `.bib`), arquivos e pacotes.
- **Tela limpa:** uma barra de título fina na cor do tema (arraste para mover, duplo clique para maximizar) e uma barra de ícones à esquerda, que pode se esconder sozinha.
- **Tela inicial** com os projetos (capa do PDF de cada um), "continuar de onde parei", busca e atalhos (**Ctrl+Shift+H**).
- **15 temas:** Grafite, Lousa, Meia-noite, Nord, Dracula, Gruvbox, Catppuccin, Tokyo Night, Solarized e Rosé Pine (escuros), além de Claro, Papel, Catppuccin Latte, Gruvbox Claro e Solarized Claro. Também há modo "sistema".
- **Personalização:**
  - cor de destaque;
  - tamanho da interface (80–150%) e tamanho dos arquivos;
  - fonte, tamanho e altura da linha do editor;
  - largura máxima do texto;
  - chaves coloridas por nível;
  - formato e piscar do cursor;
  - realce da linha atual;
  - setas de dobrar ambientes e seções;
  - PDF normal, escuro ou sépia;
  - barra de zoom do PDF sempre visível, ao passar o mouse ou escondida;
  - animações ligadas ou desligadas.
- **Projetos:** abrir pasta, criar a partir de modelos (notas com capítulos, artigo, apresentação, em branco, opcionalmente já com git) e adicionar de uma vez uma pasta com vários projetos. Cada projeto lembra as abas e onde você parou.
- **Instala o que falta:** se não houver TeX Live, `latexmk` ou SyncTeX, o PhysicsTEX mostra o que falta e o comando exato, e só instala se você aceitar (a senha é pedida pelo próprio sistema).

## Instalar

```bash
git clone https://github.com/JamesGuimaraesSantos/PhysicsTEX.git
cd PhysicsTEX
./instalar.sh
```

O `instalar.sh` verifica as dependências, pergunta antes de instalar qualquer coisa e cria o atalho "PhysicsTEX" no menu de aplicativos e o comando `physicstex` no terminal (`physicstex ~/meu-projeto`). Para remover, use `./desinstalar.sh`.

| Para | Pacotes |
|---|---|
| A janela | Python 3, PyGObject, GTK 4, WebKitGTK 6.0 |
| Compilar | TeX Live com `latexmk` e `synctex` |
| Capas dos projetos (opcional) | `pdftoppm` (poppler) |

O instalador conhece `pacman` (Arch), `apt` (Debian/Ubuntu), `dnf` (Fedora) e `zypper` (openSUSE). Até agora só foi testado no Arch Linux com GNOME.

## Atalhos

| Ação | Teclas |
|---|---|
| Salvar e compilar | Ctrl+S |
| Compilar sem salvar | Ctrl+Enter |
| Abrir arquivo do projeto | Ctrl+P |
| Buscar no projeto | Ctrl+Shift+F |
| Tela inicial | Ctrl+Shift+H |
| Barra lateral | Ctrl+B |
| Arquivos · Problemas · Projetos | Ctrl+Shift+E · M · O |
| Só código · lado a lado · só PDF | Ctrl+1 · 2 · 3 |
| Código → PDF | Ctrl+Alt+J |
| Rolar o PDF (depois de clicar nele) | ↑ ↓ PageUp PageDown · ← → página |
| Fechar aba · próxima aba | Ctrl+W · Ctrl+Tab |
| Aceitar sugestão | Tab |
| Comentar linhas | Ctrl+/ |
| Zoom do PDF | Ctrl + roda do mouse |
| Tamanho da letra do editor (ou dos arquivos, com a barra lateral em foco) | Ctrl+= · Ctrl+- |
| Configurações | Ctrl+, |

## Sobre

Criado por **James Guimaraes Santos**. Projeto **100% criado utilizando o Claude, da Anthropic**.

A intenção do PhysicsTEX é ser minimalista: o criador queria deixar na tela somente o código `.tex` e o PDF, com o resto a um atalho de distância. O ícone é o gato de Schrödinger, metade vivo e metade fantasma, dentro da caixa |ψ⟩.

## Como funciona

A janela é GTK 4 com um WebKitGTK dentro (como o Code OSS faz com o Electron, só que bem mais leve). A interface (HTML/CSS/JS, sem framework) é servida por um esquema interno `physicstex://`, então nada abre porta de rede. O núcleo em Python (`physicstex/`) cuida dos projetos, dos arquivos, da compilação (`latexmk`), da leitura do `.log` e do SyncTeX. O editor é o [CodeMirror 6](https://codemirror.net) e o PDF é desenhado pelo [pdf.js](https://mozilla.github.io/pdf.js/). Os dois vêm prontos em `web/vendor/`, junto com as fontes JetBrains Mono e Inter.

```
physicstex.py         entrada (verifica bibliotecas, abre a janela)
physicstex/           núcleo: janela GTK, rotas, compilação, log, SyncTeX, dependências, modelos
web/                  interface: index.html, css/, js/, vendor/
ferramentas/editor/   como regenerar web/vendor (npm install && npm run construir)
tests/                testes do núcleo e roteiros de interface no Chrome headless
```

## Desenvolvimento

```bash
python3 -m unittest discover -s tests            # núcleo (compila documentos de teste numa pasta temporária)
python3 physicstex.py --navegador                # mesma interface num navegador, para depurar
tests/rodar.sh roteiro.json /pasta/do/projeto    # roteiro de cliques/teclas no Chrome headless (veja tests/cdp.mjs)
```

## Licença

MIT. Bibliotecas incluídas: CodeMirror (MIT), pdf.js (Apache-2.0), JetBrains Mono e Inter (SIL OFL 1.1). Veja `web/vendor/LICENCAS.txt`.
