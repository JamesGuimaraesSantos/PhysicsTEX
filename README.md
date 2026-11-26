# Lousa

Editor de LaTeX para Linux com o PDF ao lado. Você escreve, salva com **Ctrl+S** e o PDF se atualiza. Um clique no PDF leva ao trecho do código que o gerou.

![Lousa no tema Grafite](docs/captura-escura.png)

![Lousa no tema Papel, com o autocompletar de ambientes](docs/captura-clara.png)

## O que tem na versão 1.0

- **Código e PDF lado a lado**, ou só o código, ou só o PDF (**Ctrl+1**, **Ctrl+2**, **Ctrl+3**). Arraste o divisor para mudar a proporção. O PDF pode ficar à direita ou à esquerda.
- **Compila a cada salvamento.** O Ctrl+S salva todos os arquivos alterados e roda o `latexmk`. Os arquivos temporários (`.aux`, `.log`, …) ficam fora do projeto, em `~/.cache/lousa`; na pasta vai só o PDF.
- **Erros que levam ao lugar certo.** O painel Problemas lista erros e avisos com arquivo e linha, e explica em português os erros mais comuns. Um clique abre o arquivo na linha do erro, que também aparece sublinhada no editor.
- **PDF → código.** Clique num trecho do PDF e o cursor vai para a linha correspondente (SyncTeX). No sentido contrário, **Ctrl+Alt+J** mostra no PDF a linha onde está o cursor.
- **Árvore de arquivos** com ícone próprio para cada tipo (`.tex`, `.bib`, `.sty`, imagens, PDF…) e pastas especiais (imagens, capítulos, configurações). Dá para criar, renomear (F2), mover arrastando e mandar para a lixeira.
- **Abas como no Code OSS:** um clique abre em prévia (itálico), duplo clique fixa, o botão do meio fecha, dá para arrastar para reordenar e há um ponto nas abas com alterações não salvas.
- **Autocompletar com Tab:** comandos (inclusive os que você definiu com `\newcommand`), ambientes com o `\end` automático, rótulos em `\ref`/`\eqref` (mostrando a fórmula), citações em `\cite` (com título e autor do `.bib`), arquivos em `\input` e pacotes em `\usepackage`.
- **Visual limpo:** sem barra superior. Uma barra fina de ícones à esquerda (que pode se esconder sozinha), o botão de **projetos** e o de **configurações**.
- **Temas:** Grafite, Lousa e Meia-noite (escuros), Claro e Papel (claros), ou acompanhar o sistema. O PDF pode ficar escuro para ler à noite.
- **Projetos:** abrir pasta, criar projeto a partir de modelos (notas com capítulos, artigo, apresentação, em branco), adicionar de uma vez uma pasta com vários projetos. Cada projeto lembra as abas e a posição em que foi deixado.
- **Instala o que falta:** se o computador não tiver o TeX Live, o `latexmk` ou o SyncTeX, a Lousa mostra o que falta, o comando exato, e só instala se você aceitar (a senha é pedida pelo próprio sistema).
- Também: buscar no projeto (**Ctrl+Shift+F**), abrir arquivo pelo nome (**Ctrl+P**), buscar e substituir (**Ctrl+F**), dobrar ambientes e seções, vários cursores (**Ctrl+D**) e o registro completo da compilação.

## Instalar

```bash
git clone https://github.com/JamesGuimaraesSantos/lousa.git
cd lousa
./instalar.sh
```

O `instalar.sh` verifica as dependências, pergunta antes de instalar qualquer coisa e cria o atalho "Lousa" no menu de aplicativos e o comando `lousa` no terminal (`lousa ~/meu-projeto`).

Para remover: `./desinstalar.sh`.

### O que a Lousa usa

| Para | Pacotes |
|---|---|
| A janela | Python 3, PyGObject, GTK 4, WebKitGTK 6.0 |
| Compilar | TeX Live com `latexmk` e `synctex` |
| Capas dos projetos (opcional) | `pdftoppm` (poppler) |

O instalador conhece `pacman` (Arch), `apt` (Debian/Ubuntu), `dnf` (Fedora) e `zypper` (openSUSE). Até agora foi testado só no Arch Linux com GNOME.

## Atalhos

| Ação | Teclas |
|---|---|
| Salvar e compilar | Ctrl+S |
| Compilar sem salvar | Ctrl+Enter |
| Abrir arquivo do projeto | Ctrl+P |
| Buscar no projeto | Ctrl+Shift+F |
| Barra lateral | Ctrl+B |
| Arquivos · Problemas · Projetos | Ctrl+Shift+E · M · O |
| Só código · lado a lado · só PDF | Ctrl+1 · 2 · 3 |
| Código → PDF | Ctrl+Alt+J |
| Fechar aba · próxima aba | Ctrl+W · Ctrl+Tab |
| Aceitar sugestão | Tab |
| Comentar linhas | Ctrl+/ |
| Zoom do PDF | Ctrl + roda do mouse |
| Configurações | Ctrl+, |

## Como funciona

A janela é GTK 4 com um WebKitGTK dentro. A interface (HTML/CSS/JS, sem framework) é servida por um esquema interno `lousa://`, então nada abre porta de rede. O núcleo em Python (`lousa/`) cuida dos projetos, dos arquivos, da compilação (`latexmk`), da leitura do `.log` e do SyncTeX. O editor é o [CodeMirror 6](https://codemirror.net) e o PDF é desenhado pelo [pdf.js](https://mozilla.github.io/pdf.js/). Os dois vêm prontos em `web/vendor/`, assim como as fontes JetBrains Mono e Inter.

```
lousa.py              entrada (verifica bibliotecas, abre a janela)
lousa/                núcleo: janela GTK, rotas, compilação, log, SyncTeX, dependências, modelos
web/                  interface: index.html, css/, js/, vendor/
ferramentas/editor/   como regenerar web/vendor (npm install && npm run construir)
tests/                testes do núcleo e roteiros de interface no Chrome headless
```

## Desenvolvimento

```bash
python3 -m unittest discover -s tests      # núcleo (compila documentos de teste numa pasta temporária)
python3 lousa.py --navegador               # mesma interface num navegador, para depurar
tests/rodar.sh roteiro.json /pasta/projeto # roteiro de cliques/teclas no Chrome headless (veja tests/cdp.mjs)
```

## Licença

MIT. Bibliotecas incluídas: CodeMirror (MIT), pdf.js (Apache-2.0), JetBrains Mono e Inter (SIL OFL 1.1). Veja `web/vendor/LICENCAS.txt`.
