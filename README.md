# PhysicsTEX

<img src="dados/icone.svg" width="96" align="right" alt="Ícone do PhysicsTEX: o gato de Schrödinger, vivo, sentado e olhando para cima">

**Editor de LaTeX (`.tex`) para Linux, rico em funcionalidades de produtividade e integrado aos principais agentes de IA por linha de comando (Claude Code, Antigravity e Codex).**

Feito para **estudantes de qualquer área**, mas pensado especialmente para **estudantes de exatas** (física, matemática, engenharia) que escrevem notas de aula, listas, relatórios, TCC, dissertações e artigos — e que também leem livros e artigos em PDF todos os dias.

![Editor no tema escuro com a barra de comandos de Mecânica Quântica aberta](docs/captura-escura.png)

---

## Como instalar no Linux

O PhysicsTEX roda nativamente em **Linux** (GTK 4 + WebKitGTK 6.0). O instalador detecta automaticamente sua distribuição e funciona em:

- **Arch Linux / Manjaro / EndeavourOS** (`pacman`)
- **Debian / Ubuntu / Linux Mint / Pop!_OS** (`apt`)
- **Fedora** (`dnf`)
- **openSUSE** (`zypper`)

### 1. Baixe o repositório

```bash
git clone https://github.com/JamesGuimaraesSantos/PhysicsTEX.git
cd PhysicsTEX
```

*(Sem `git`: clique em **Code → Download ZIP** no GitHub, extraia e abra um terminal dentro da pasta.)*

### 2. Rode o instalador

```bash
./instalar.sh
```

O instalador verifica o que falta e **sempre pergunta antes de instalar** entre duas opções:
- **Instalar tudo** (~2,7 GB no Arch): TeX Live completo, fontes científicas extras, XeLaTeX/LuaLaTeX, corretor ortográfico e ferramentas de nuvem;
- **Só o necessário para compilar** (~670 MB): o básico para começar agora — se precisar de alguma fonte, pacote ou recurso depois, o próprio app oferece instalar em um clique (*Configurações → Dependências*).

Ao terminar, ele cria o atalho **PhysicsTEX** no menu de aplicativos e o comando `physicstex` no terminal. *(Mantenha a pasta onde está, pois o atalho aponta para ela.)*

### 3. Abra

Procure **PhysicsTEX** no menu de aplicativos ou rode no terminal:

```bash
physicstex                    # abre na tela inicial
physicstex ~/meu-projeto      # abre direto um projeto
physicstex artigo.pdf         # abre direto no Modo Leitura
```

Na primeira vez, o **gato de Schrödinger** abre um tutorial que passa por cada tela, num projeto de exemplo só para olhar (dá para rever em *Configurações → Sobre*).

<details>
<summary>Pacotes usados (todos gerenciados pelo instalador)</summary>

| Recurso | Pacotes |
|---|---|
| Janela nativa | Python 3, PyGObject, GTK 4, WebKitGTK 6.0 |
| Compilação LaTeX | TeX Live com `latexmk`, `synctex` e `biblatex` |
| Fontes extras dos modelos (opcional) | `texlive-fontsextra` (Arch) / `texlive-fonts-extra` (Debian/Ubuntu) |
| Capas, prévias e PDF anotado (opcional) | `pdftoppm` (`poppler`), `qpdf` |
| Comparar versões (opcional) | `latexdiff` (`texlive-binextra` no Arch) |
| Corretor ortográfico (opcional) | `aspell-pt` / `aspell-en` ou `hunspell-pt-br` / `hunspell-en-us` |
| Nuvem (opcional) | `git`, `gh` (GitHub CLI), `rclone` (Drive, OneDrive, Dropbox) |
| Agentes de IA CLI (opcionais) | `claude` (Claude Code), `agy` (Antigravity) e/ou `codex` (Codex) — o próprio app abre o terminal para instalar e logar |

</details>

**Atualizar:** dentro da pasta do PhysicsTEX, rode `git pull && ./instalar.sh`.  
**Desinstalar:** rode `./desinstalar.sh` (e, se quiser apagar configurações e cache, remova `~/.config/physicstex` e `~/.cache/physicstex`).

---

## Diferenciais (o que você dificilmente encontra em outros editores)

### 1. Revisar o PDF e mandar as marcações para o agente corrigir no `.tex`
Em vez de parar a leitura a cada erro para editar o código, o botão **Revisar** cria uma cópia fixa do PDF onde você lê o trabalho inteiro de uma vez e marca tudo com **caneta**, **marca-texto**, **texto** e **notas (post-its)** (com borracha inteligente e `Ctrl+Z`).

Ao terminar a revisão, você escolhe:
- **Corrigir manualmente:** cada clique em uma marca leva direto à linha exata no `.tex` via SyncTeX;
- **Revisar com o agente (Claude, Antigravity ou Codex):** o PhysicsTEX envia suas marcações (com recorte em imagem + trecho do código) para o agente corrigir tudo no `.tex`, mostrando as mudanças em verde/vermelho com **Aceitar** e **Recusar**;
- **Salvar PDF:** grava `main - revisão.pdf` com anotações reais de PDF e uma página final consolidando todas as notas.

![Revisão do PDF com caneta, marca-texto, texto e notas](docs/captura-revisao.png)

### 2. Modo Leitura: um professor particular com paciência infinita
Abra qualquer artigo ou livro em PDF (*Ler um PDF* na tela inicial, arraste o arquivo ou rode `physicstex livro.pdf`). Você lê marcando o que não entendeu — **marca-texto** pede *"explique este trecho"* e uma **nota** leva a sua pergunta específica — e envia para o **Claude**, **Antigravity** ou **Codex**:
- Cada dúvida vai com o texto **e um recorte em imagem** (para o agente enxergar fórmulas e gráficos perfeitamente), além de acesso ao PDF inteiro para entender notação e referências anteriores (`"pela eq. (2.14)..."`);
- O agente **só lê** (não modifica nenhum arquivo) e responde discutindo o conteúdo contigo como um professor paciente;
- Cada resposta fica presa à própria marca na margem (`M1`, `M2`…) em balões com **fórmulas desenhadas via KaTeX**, com botão **Perguntar mais** para aprofundar a conversa;
- Tudo fica salvo automaticamente pelo conteúdo do arquivo (reabrir o PDF traz suas marcas, respostas e página de volta) e pode ser exportado como `livro — anotado.pdf`;
- **Cartões de estudo:** cada dúvida respondida vira um cartão de revisão espaçada (frente: o trecho ou a pergunta, com o recorte do PDF; verso: a resposta). Em **Revisar cartões**, na tela inicial, você tenta lembrar, vê a resposta e diz como foi (*Não lembrei*, *Difícil*, *Lembrei*): o app agenda quando cada cartão volta, para fixar o que estudou.

![Modo leitura com dúvida respondida em balão com fórmulas KaTeX e painel do agente ao lado](docs/captura-leitura.png)

### 3. Agentes de IA CLI integrados direto no editor (`Ctrl+K`)
Use **Claude Code**, **Antigravity (Google)** e **Codex (OpenAI)** com suas próprias contas locais (sem chaves guardadas no app), presos à pasta do projeto:
- Peça edições direto abaixo do código (*"transforme esta lista em tabela"*, *"corrija a clareza deste parágrafo"*): o arquivo aberto, o cursor e a seleção vão juntos;
- Todas as edições aparecem em **diff verde/vermelho** com **Aceitar** e **Recusar**;
- No painel **Problemas**, um clique em **Resolver com…** manda erros (ou avisos) da compilação para o agente corrigir com explicação em português.

### 4. Referências automáticas por DOI, arXiv, INSPIRE-HEP ou ISBN
Cole um DOI (`10.1103/PhysRev.47.777`), número do arXiv (`1706.03762`), link do **INSPIRE-HEP** ou **ISBN** de um livro na lupa (**Ctrl+Shift+P**) ou no menu de contexto do editor: o PhysicsTEX busca o BibTeX completo, gera uma chave legível (`einstein1935`), grava no `.bib` do documento sem duplicar e insere o `\cite{…}` exatamente no cursor.

### 5. Transcrever cadernos e PDFs escaneados para LaTeX
Na tela inicial, **Transcrever scan** aceita um grupo de fotos (caderno, quadro) ou um PDF escaneado e transforma tudo em um projeto LaTeX completo usando **Claude**, **Antigravity** ou **Codex**:
- Escolha qualquer um dos 12 modelos prontos ou deixe o agente decidir a melhor estrutura;
- Escolha o estilo da transcrição: **fiel ao original**, **fiel conectando melhor os argumentos** (mantendo a ordem das ideias), **no estilo de outro projeto seu** (seguindo sua notação e macros) ou **reescrito** em estilo *didático*, *técnico* ou *explicador passo a passo*.

---

## Produtividade no dia a dia (especialmente para exatas)

- **Prévia da fórmula enquanto digita:** com o cursor dentro de `$…$`, `\[…\]`, `equation`, `align`, etc., um balão acima mostra a fórmula renderizada em tempo real via KaTeX — já entendendo seus `\newcommand` e comandos do pacote `physics` (`\dv[2]{y}{x}`, `\pdv{f}{x}{y}`, `\ket`, `\braket`, `\expval`…), com erros apontados na hora em português.
- **131 comandos prontos por área da física + seus `\newcommand`:** Mecânica Newtoniana, Relatividade Geral, Mecânica Quântica, Física Estatística e Teoria Quântica de Campos, além de leitura automática dos seus `\newcommand`, comandos **só deste projeto** (que viajam com a pasta pela nuvem e pelo git) e **atalhos personalizados** (Ctrl ou Alt + até 3 letras, sem conflito com os atalhos existentes). Cada projeto marca **quantos assuntos quiser** (ou nenhum), e você escolhe quais grupos aparecem na barra: universais, por assunto e deste projeto.
- **Colar planilha/CSV como tabela LaTeX:** copie dados do Calc, Excel, Google Planilhas ou CSV e converta na hora em `table` + `tabular` formatado com `booktabs`, alinhamento automático de números e prévia ao vivo.
- **Colar print vira `figure`:** `Ctrl+V` com uma imagem (ou arrastar para o editor) salva na pasta de figuras e insere o ambiente `figure` completo; passar o mouse sobre `\includegraphics{…}` mostra a prévia da imagem (PNG, JPG, SVG, PDF e EPS).
- **Escrita fluida:** envolver seleção automaticamente com `$`, `(`, `[`, `{`, `"`, negrito (`Ctrl+Alt+B`) e itálico (`Ctrl+Alt+I`); autocompletar inteligente com `Tab` (comandos, `\ref`/`\eqref` mostrando a fórmula, `\cite` com título/autor); recuo automático ao salvar; e corretor ortográfico que ignora fórmulas e comandos (com dicionário extra de termos de física).
- **Leitor de PDF rápido e completo:** abertura instantânea mesmo em livros de 500–1000 páginas, busca no PDF (**Ctrl+F**), **sumário clicável** (capítulos/seções do PDF), duas páginas lado a lado, modo escuro/sépia, seleção de texto limpa e histórico de navegação de links (`Alt+←`).
- **Pacote para envio e `latexdiff`:** um clique gera `<doc>-para-envio.zip` contendo apenas o que o documento realmente usa (incluindo `.bib` de preâmbulos e `.bbl` pronto para arXiv/revista). Pela lupa, **Comparar versões** gera `<doc>-diff.pdf` contra qualquer commit do Git ou outro `.tex`.
- **Estatísticas e contagem de palavras:** conta palavras reais (ignorando comandos, comentários e fórmulas), equações, figuras, tabelas e citações — ideal para resumos de congresso e relatórios com limite.
- **Nuvem segura nos dois sentidos:** sincronize com **GitHub, Google Drive, OneDrive e Dropbox** automaticamente, sem nunca sobrescrever alterações feitas em outro computador (com tela visual de comparação e resolução de conflitos).
- **Nada se perde sem salvar:** rascunhos automáticos recuperam qualquer texto não salvo em caso de queda, e o vigia de arquivos via `inotify` reage na hora a mudanças externas gastando ~0% de CPU em repouso.
- **Minhas equações:** botão direito em cima de uma equação → Salvar em Minhas equações. As equações que você reusa ficam salvas para todos os projetos, com nome e assunto; com um trecho selecionado, o app pega só a parte que é equação, e equações com erro não são salvas. A lupa (`Ctrl+Shift+P`) acha e insere, e cada uma pode virar um comando da barra.
- **Histórico automático, mesmo sem git:** a cada compilação que dá certo, uma cópia leve dos arquivos de texto fica guardada fora do projeto. Compare qualquer versão com o arquivo de agora (vermelho e verde) e restaure um arquivo ou a versão inteira; o estado de antes também fica guardado.
- **Tela inicial organizada:** projetos e leituras em abas separadas, com a capa do PDF, e o último aberto em destaque em *Continuar*.
- **`-shell-escape` por projeto:** para pacotes como `minted`, ligue só no projeto que precisa (*Configurações → Compilação*); fica desligado por padrão, por segurança.
- **Modelos, fontes e temas:** 12 modelos prontos com prévia, 20 fontes científicas, 15 temas (escuros e claros) e editor visual de temas personalizados.

---

## Telas

![Lado a lado no tema Catppuccin Latte com PDF em sépia](docs/captura-clara.png)

![Aba do PDF em duas páginas com barra de zoom, sumário e página no topo](docs/captura-pdf.png)

![Tela inicial com projetos e acesso rápido](docs/captura-inicio.png)

![Novo projeto com 12 modelos, 20 fontes científicas e pré-visualização](docs/captura-novo-projeto.png)

![Tela da nuvem com GitHub, Google Drive, OneDrive e Dropbox](docs/captura-nuvem.png)

---

## Atalhos principais

| Ação | Teclas |
|---|---|
| Salvar e compilar | `Ctrl+S` |
| Compilar sem salvar | `Ctrl+Enter` |
| Busca geral (comandos, 170+ símbolos, ações, DOI/arXiv/INSPIRE/ISBN) | `Ctrl+Shift+P` |
| Abrir arquivo do projeto | `Ctrl+P` |
| Buscar no projeto | `Ctrl+Shift+F` |
| Buscar no código ou no PDF (conforme o foco) | `Ctrl+F` |
| Código em tela cheia · lado a lado · PDF em tela cheia | `Ctrl+1` · `Ctrl+2` · `Ctrl+3` |
| Código → PDF (SyncTeX) | `Ctrl+Alt+J` |
| Pedir ao agente de IA (Claude, Antigravity ou Codex) | `Ctrl+K` |
| Salvar a equação em Minhas equações · Histórico do arquivo | botão direito no código |
| Barra de comandos de física | `Ctrl+Alt+C` |
| Envolver seleção em `\textbf{…}` · `\emph{…}` | `Ctrl+Alt+B` · `Ctrl+Alt+I` |
| Digitar página do PDF · Voltar de link no PDF | `Ctrl+G` · `Alt+←` |
| Barra lateral · Tela inicial · Configurações | `Ctrl+B` · `Ctrl+Shift+H` · `Ctrl+,` |

---

## Sobre

Criado por **James Guimaraes Santos**. Projeto **100% criado utilizando o Claude (Anthropic) e o Gemini (Google)**.

Achou um problema ou tem uma sugestão? Na tela inicial, **Feedback / Relatar bug** (no rodapé) abre uma *issue* no GitHub.

A janela é GTK 4 + WebKitGTK servida por um esquema interno `physicstex://` (nenhuma porta de rede é aberta). O núcleo em Python (`physicstex/`) cuida da compilação (`latexmk`), SyncTeX, estatísticas, referências, nuvem e agentes CLI; a interface usa CodeMirror 6, pdf.js e KaTeX empacotados localmente em `web/vendor/`.

## Desenvolvimento

```bash
python3 -m unittest discover -s tests            # suíte de testes do núcleo
python3 physicstex.py --navegador                # abre a interface no navegador para depurar
tests/rodar.sh roteiro.json /pasta/do/projeto    # testes de interface no Chrome headless
```

## Licença

MIT. Bibliotecas incluídas: CodeMirror (MIT), pdf.js (Apache-2.0), KaTeX (MIT), JetBrains Mono e Inter (SIL OFL 1.1). Veja `web/vendor/LICENCAS.txt`.
