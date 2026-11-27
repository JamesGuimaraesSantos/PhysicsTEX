# PhysicsTEX

<img src="dados/icone.svg" width="96" align="right" alt="Ícone do PhysicsTEX: o gato de Schrödinger, vivo, sentado e olhando para cima">

Editor de LaTeX para Linux com o PDF ao lado. Você escreve, salva com **Ctrl+S** e o PDF se atualiza. Um clique no PDF leva ao trecho do código que o gerou.

**A ideia é ser minimalista:** na tela ficam só o código `.tex` e o PDF. Todo o resto está a um atalho de distância, e o programa incentiva o uso dos atalhos.

![O código ocupando a tela, com a barra de comandos de Mecânica Quântica aberta](docs/captura-escura.png)

![A aba do PDF em duas páginas, com a barra de zoom e página no topo](docs/captura-pdf.png)

![Lado a lado, no tema Catppuccin Latte com o PDF em sépia](docs/captura-clara.png)

![Tela inicial com os projetos](docs/captura-inicio.png)

![Novo projeto: 12 modelos, 20 fontes e pré-visualização](docs/captura-novo-projeto.png)

![Revisão: cópia fixa do PDF com caneta, marca-texto, texto e nota](docs/captura-revisao.png)

![Tema personalizado: a cor de cada tipo de código num seletor de cores](docs/captura-tema.png)

## O que tem

- **Código e PDF em abas:** o código ocupa todo o espaço e o PDF é a primeira aba (**Ctrl+3** alterna). Se precisar, **lado a lado** (**Ctrl+2**, ou o botão de duas colunas no canto das abas); arraste o divisor para mudar a proporção. O PDF pode ficar à direita ou à esquerda.
- **Compila a cada salvamento.** O Ctrl+S salva todos os arquivos alterados e roda o `latexmk`. Os arquivos temporários (`.aux`, `.log`…) ficam fora do projeto, em `~/.cache/physicstex`, e na pasta vai só o PDF.
- **Erros que levam ao lugar certo.** O painel Problemas mostra arquivo, linha e uma explicação em português dos erros mais comuns. Um clique abre o arquivo na linha do erro.
- **PDF ↔ código (SyncTeX).** Um clique no PDF leva o código para a linha certa, e o foco continua no PDF, então as setas rolam o PDF. **Ctrl+Alt+J** faz o caminho inverso e destaca no PDF a linha do cursor ou o ambiente selecionado (uma equação inteira, por exemplo).
- **Revisão do PDF:** o botão **Revisar** (barra do PDF) cria uma cópia fixa do PDF, que não muda quando você compila. A ideia é ler o trabalho inteiro de uma vez, sem parar para editar (o que divide o foco), e marcar tudo o que precisa mudar:
  - **caneta** (à mão, com o mouse);
  - **marca-texto** (arraste sobre o trecho; ele gruda nas palavras);
  - **texto** escrito em cima;
  - **nota** (post-it: o comentário aparece ao clicar).

  Dá para apagar cada marca e desfazer (Ctrl+Z). A revisão é uma segunda aba de PDF, cor de âmbar, que ocupa a tela toda; o botão de lado a lado a divide com o código. Terminada a leitura, **Clicável** faz um clique na revisão levar ao trecho no código (antes disso o clique não faz nada). **Salvar PDF** grava `main - revisão.pdf` com anotações de PDF de verdade, que qualquer leitor mostra e deixa apagar. No fim vai uma página **Anotações da revisão** com tudo, página por página: modelos de IA e buscas de texto nem sempre leem post-its, mas leem essa página.
- **Barra do PDF no topo:** zoom, **duas páginas lado a lado**, PDF escuro (um clique liga, outro desliga) e **Página [ ] de N**, onde você digita a página e aperta Enter (**Ctrl+G**).
- **PDF pelo teclado:** clique nele e use ↑ ↓, PageUp/PageDown, Home/End; ← e → pulam de página.
- **Comandos por tipo de física.** Na barra de cima, antes de **∑ Comandos**, você escolhe o tipo do projeto: **Mecânica Newtoniana, Relatividade Geral, Mecânica Quântica, Física Estatística ou Teoria Quântica de Campos**. São 131 comandos prontos, de Euler–Lagrange e Christoffel a Schrödinger, partição de Boltzmann e Yang–Mills. Cada projeto lembra o seu tipo, adivinhado pelo nome na primeira vez. Depois de um traço vêm os comuns a todos: equação com `\label` ou sem número, `align`, figura, tabela, matriz… Um clique insere no cursor, e texto selecionado entra no lugar certo. As setas percorrem a lista, e a quebra de linha mostra tudo. Dá para criar tipos e comandos, editar, remover, reordenar e **restaurar os padrões** sem perder os seus.
- **Recuo automático ao salvar:** a cada Ctrl+S o `.tex` alterado é arrumado. O conteúdo de equações, `\[ … \]`, listas e outros ambientes entra um nível, e o `\end{…}` volta. Só os espaços do começo das linhas mudam: o PDF fica idêntico (conferido compilando projetos reais antes e depois). `verbatim`, `lstlisting` e `minted` ficam intactos. Ctrl+Z desfaz, **Ctrl+Shift+I** arruma na hora, e ao digitar a linha nova já entra recuada. Uma linha longa quebrada na tela continua alinhada com o recuo dela, como no Python.
- **Árvore de arquivos** (botão no canto direito das abas ou **Ctrl+B** para esconder) com ícone próprio para cada tipo (`.tex`, `.bib`, `.sty`, imagens, PDF…) e pastas especiais. O tamanho das letras e ícones acompanha a largura da barra lateral (ou é fixo, como preferir). Dá para criar, renomear (F2), mover arrastando e mandar para a lixeira.
- **Abas como no Code OSS:** prévia em itálico, duplo clique fixa, botão do meio fecha, arrastar reordena.
- **Autocompletar com Tab:** comandos (inclusive os seus `\newcommand`), ambientes com o `\end` automático, rótulos em `\ref`/`\eqref` (mostrando a fórmula), citações em `\cite` (com título e autor do `.bib`), arquivos e pacotes.
- **Tela limpa, um botão por função:** a janela abre maximizada, com uma barra de título fina na cor do tema (arraste para mover, duplo clique para maximizar). Logo abaixo fica uma faixa horizontal de ícones (início, arquivos, problemas, projetos, compilar, configurações), longe da árvore de arquivos e das barras de rolagem. O botão redondo com a seta, antes do minimizar, mostra e oculta essa faixa. O tipo de física e o **∑ Comandos** só aparecem com um projeto aberto.
- **Tela inicial** com os projetos (capa do PDF de cada um), "continuar de onde parei", busca e atalhos (**Ctrl+Shift+H**).
- **15 temas, cada um com a sua paleta de código:** Grafite, Lousa, Meia-noite, Nord, Dracula, Gruvbox, Catppuccin, Tokyo Night, Solarized e Rosé Pine (escuros), além de Claro, Papel, Catppuccin Latte, Gruvbox Claro e Solarized Claro. Também há modo "sistema".
- **Tema personalizado:** escolha a cor de cada tipo de código (comandos, ambientes, matemática, rótulos, títulos, comentários, números, símbolos, chaves, texto e fundo) num seletor de cores em **quadrado**, **triângulo** ou **disco**, arrastando para variar o tom, com prévia ao vivo.
- **Personalização:**
  - cor de destaque (cursor, aba aberta, seleção e botões ligados);
  - tamanhos com mínimo e máximo, para não quebrar a tela: interface (80–150%, padrão 125%), botões da janela (16–32 px, padrão 26), ícones das barras (16–26 px, padrão 22), arquivos da barra lateral (11–22 px ou automático, padrão 18), letra do editor (10–28 px);
  - fonte, tamanho e altura da linha do editor;
  - largura máxima do texto;
  - chaves coloridas por nível;
  - formato e piscar do cursor;
  - realce da linha atual;
  - setas de dobrar ambientes e seções;
  - PDF normal, escuro ou sépia;
  - barra de zoom do PDF sempre visível, ao passar o mouse ou escondida;
  - animações ligadas ou desligadas.
- **Projetos:** abrir pasta e adicionar de uma vez uma pasta com vários projetos. Para criar um projeto há **12 modelos**:
  - notas de estudo, notas de aula e livro;
  - artigo, artigo em duas colunas e resumo para congresso;
  - dissertação/tese;
  - lista de exercícios e relatório de laboratório;
  - apresentação, pôster e em branco.

  Há também **20 fontes científicas** (Latin Modern, Libertinus, Times, Palatino, Charter, Garamond, STIX Two, Kp Fonts, Utopia…), o tipo de física e uma **pré-visualização** do resultado antes de criar. Cada projeto lembra as abas e onde você parou.
- **Instala o que falta:** se não houver TeX Live, `latexmk`, SyncTeX ou `qpdf` (para salvar a revisão), o PhysicsTEX mostra o que falta e o comando exato, e só instala se você aceitar (a senha é pedida pelo próprio sistema).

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
| Buscar no projeto (sem botão) | Ctrl+Shift+F |
| Tela inicial | Ctrl+Shift+H |
| Barra lateral | Ctrl+B |
| Arquivos · Problemas · Projetos | Ctrl+Shift+E · M · O |
| Código em tela cheia · lado a lado · PDF em tela cheia | Ctrl+1 · Ctrl+2 · Ctrl+3 |
| Digitar a página do PDF | Ctrl+G |
| Barra de comandos | Ctrl+Alt+C |
| Refazer o recuo | Ctrl+Shift+I |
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

A intenção do PhysicsTEX é ser minimalista: o criador queria deixar na tela somente o código `.tex` e o PDF, com o resto a um atalho de distância, e nunca dois botões fazendo a mesma coisa. O ícone é o gato de Schrödinger — vivo e fora da caixa, sentado, olhando para cima e esticando a pata.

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
