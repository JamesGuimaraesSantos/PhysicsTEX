# PhysicsTEX

<img src="dados/icone.svg" width="96" align="right" alt="Ícone do PhysicsTEX: o gato de Schrödinger, vivo, sentado e olhando para cima">

**Editor de LaTeX (`.tex`) nativo para Linux e Windows, pensado para escrever, estudar e revisar — com recursos de produtividade raros de encontrar em outros editores e integração direta com agentes de IA de terminal (Claude Code, Antigravity e Codex).**

Feito para **estudantes e pesquisadores de qualquer área**, e especialmente lapidado para **exatas** (física, matemática, engenharia): notas de aula, listas, relatórios, TCC, dissertações, artigos — e também para ler e estudar livros e artigos em PDF todos os dias.

![Editor no tema escuro com a barra de comandos de Mecânica Quântica aberta](docs/captura-escura.png)

> **Navegação rápida:** [Instalação (Linux)](#como-instalar-no-linux) · [Instalação (Windows)](#como-instalar-no-windows) · [Primeiros passos](#primeiros-passos-como-usar-no-dia-a-dia) · [Funcionalidades raras](#o-que-você-dificilmente-encontra-em-outros-editores) · [Produtividade](#produtividade-para-escrever-sem-atrito) · [Atalhos](#atalhos-principais) · [Telas](#telas)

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

O instalador verifica o que falta e **sempre pergunta antes de instalar**, oferecendo duas opções:
- **Instalar tudo** (~2,7 GB no Arch): TeX Live completo, fontes científicas extras, XeLaTeX/LuaLaTeX, corretor ortográfico e ferramentas de nuvem;
- **Só o necessário para compilar** (~670 MB): o básico para começar agora — se precisar de alguma fonte, pacote ou recurso depois, o próprio app oferece instalar em um clique (*Configurações → Dependências* ou direto no painel *Problemas*).

Ao terminar, ele cria o atalho **PhysicsTEX** no menu de aplicativos e o comando `physicstex` no terminal. *(Mantenha a pasta onde está, pois o atalho aponta para ela.)*

### 3. Abra o app

Procure **PhysicsTEX** no menu de aplicativos ou rode no terminal:

```bash
physicstex                    # abre na tela inicial
physicstex ~/meu-projeto      # abre direto um projeto
physicstex artigo.pdf         # abre direto no Modo Leitura
```

Na primeira vez, o **gato de Schrödinger** guia um tutorial interativo (~4 minutos) num projeto de exemplo só para leitura, passando por cada tela do app. Você pode rever esse tutorial quando quiser em *Configurações → Sobre*.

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

**Atualizar:** a partir da 5.4, o próprio app avisa quando há versão nova e atualiza com um clique (**Configurações → Sobre → Buscar atualizações**). Pelo terminal: dentro da pasta do PhysicsTEX, rode `git pull && ./instalar.sh`.  
**Desinstalar:** rode `./desinstalar.sh` (para apagar também configurações e cache, remova `~/.config/physicstex` e `~/.cache/physicstex`).

---

## Como instalar no Windows

No **Windows 10/11**, o PhysicsTEX usa janela nativa **Microsoft Edge WebView2** (via `pywebview`) e suporta **MiKTeX** ou **TeX Live** para compilação LaTeX, além do corretor ortográfico nativo do Windows.

### 1. Baixe o repositório

```powershell
git clone https://github.com/JamesGuimaraesSantos/PhysicsTEX.git
cd PhysicsTEX
```

*(Sem `git`: clique em **Code → Download ZIP** no GitHub, extraia e abra o PowerShell dentro da pasta.)*

### 2. Rode o instalador

Abra o **PowerShell** dentro da pasta do PhysicsTEX e rode:

```powershell
powershell -ExecutionPolicy Bypass -File .\instalar.ps1
```

O instalador verifica e instala automaticamente o que faltar (sempre perguntando antes):
- **Python 3.12** (via `winget`, se ainda não estiver instalado) e **`pywebview`** (via `pip`, para a janela nativa em Edge WebView2);
- **LaTeX** (`MiKTeX` ou `TeX Live`): se `pdflatex`/`latexmk` não estiverem no `PATH`, oferece instalar o **MiKTeX** via `winget`.

Ao terminar, ele cria o atalho **PhysicsTEX** no **Menu Iniciar** e adiciona o comando `physicstex` ao seu terminal. *(Mantenha a pasta onde está, pois o atalho aponta para ela.)*

### 3. Abra o app

Procure **PhysicsTEX** no **Menu Iniciar**, dê clique duplo em `physicstex.pyw`, ou rode em uma nova janela do PowerShell/Prompt:

```powershell
physicstex                    # abre na tela inicial
physicstex C:\meu-projeto     # abre direto um projeto
physicstex artigo.pdf         # abre direto no Modo Leitura
```

<details>
<summary>Pacotes usados no Windows (gerenciados pelo instalador ou via winget)</summary>

| Recurso | Pacotes / Componentes |
|---|---|
| Janela nativa | Python 3.10+, `pywebview`, Microsoft Edge WebView2 (já incluso no Windows 10/11) |
| Compilação LaTeX | **MiKTeX** (`winget install MiKTeX.MiKTeX`) ou **TeX Live** com `latexmk`, `synctex` e `biblatex` |
| Capas, prévias e PDF anotado (opcional) | `pdftoppm` (já incluso no MiKTeX), `qpdf` (`winget install QPDF.QPDF`) |
| Comparar versões (opcional) | `latexdiff` (MiKTeX / TeX Live) |
| Corretor ortográfico | API nativa de ortografia do Windows (usa os idiomas instalados em *Configurações → Hora e idioma*) |
| Nuvem (opcional) | `git` (`Git.Git`), `gh` (`GitHub.cli`), `rclone` (`Rclone.Rclone`) |
| Figuras EPS (opcional) | Ghostscript (`ArtifexSoftware.GhostScript`) |
| Agentes de IA CLI (opcionais) | `claude` (Claude Code), `agy` (Antigravity) e/ou `codex` (Codex) — o próprio app abre o PowerShell para instalar e logar |

</details>

**Atualizar no Windows:** a partir da 5.4, pelo botão **Atualizar** do próprio app (tela inicial ou **Configurações → Sobre**). Pelo terminal: dentro da pasta do PhysicsTEX, rode `git pull` e depois `powershell -ExecutionPolicy Bypass -File .\instalar.ps1`.  
**Desinstalar no Windows:** rode `powershell -ExecutionPolicy Bypass -File .\desinstalar.ps1` (para apagar também configurações e cache, remova `%APPDATA%\physicstex` e `%LOCALAPPDATA%\physicstex`).

---

## Primeiros passos: como usar no dia a dia

Se você acabou de instalar, este é o básico para sair usando em 2 minutos:

1. **Criar ou abrir um projeto:** na tela inicial, clique em **Novo projeto** para escolher entre **12 modelos prontos** (artigo, notas de aula, lista, relatório, TCC/dissertação, apresentação Beamer…) e **20 fontes científicas** com prévia real antes de criar. Se já tem uma pasta `.tex`, clique em **Adicionar projeto** (ou **Baixar da nuvem** para puxar do GitHub/Drive/OneDrive/Dropbox).
2. **Escrever e compilar:** aperte **`Ctrl+S`** para salvar e compilar (ou **`Ctrl+Enter`** para compilar sem salvar). Os arquivos temporários do LaTeX ficam isolados no cache — sua pasta continua limpa, só com o seu `.tex` e o `.pdf`.
3. **Alternar visualização:**
   - **`Ctrl+1`** → só código
   - **`Ctrl+2`** → código e PDF lado a lado
   - **`Ctrl+3`** → só PDF
4. **Ir do PDF ao código e vice-versa (SyncTeX):** clique em qualquer linha do PDF para saltar para a linha exata no `.tex`; no código, aperte **`Ctrl+Alt+J`** para destacar o trecho correspondente no PDF.
5. **A Lupa (`Ctrl+Shift+P`) é a central de tudo:** esqueceu onde fica um botão, quer inserir um símbolo matemático, colar um DOI para citar ou abrir o histórico? Aperte `Ctrl+Shift+P` e digite em português ou inglês (ex.: *"integral dupla"*, *"estatísticas"*, *"comparar versões"* ou cole um DOI/arXiv).

---

## O que você dificilmente encontra em outros editores

### 1. Revisar o PDF inteiro de uma vez — e mandar a IA corrigir ou tirar dúvidas

Em editores comuns, você lê o PDF, acha um erro, para a leitura, vai no `.tex`, corrige, compila de novo e perde o fio da meada. No PhysicsTEX, você separa **ler/revisar** de **editar**:

![Revisão do PDF com caneta, marca-texto, texto e notas](docs/captura-revisao.png)

**Como usar:**
1. Na barra do PDF, clique em **Revisar**. O app cria uma cópia fixa do PDF para você ler o documento inteiro sem interrupções.
2. Marque tudo o que quiser usando **caneta**, **marca-texto**, **texto** e **notas (post-its)** — tem borracha inteligente (apaga um pedaço do traço ou a marca inteira) e `Ctrl+Z`.
   - *Dica:* você pode selecionar um trecho de texto no PDF primeiro e clicar em **Marca-texto** para marcar na hora.
3. Quando terminar a leitura, escolha o que fazer com as marcas:
   - **Corrigir manualmente:** clique em qualquer marca para pular direto à linha exata no `.tex` via SyncTeX.
   - **Revisar com o agente (Claude, Antigravity ou Codex):** o PhysicsTEX envia suas marcações (com o trecho do PDF, recorte em imagem e a localização no código) para o agente.
     - **Pedidos de alteração** (*"troque a notação para $\hbar$"*, *"corrija o sinal"*) são editados direto no `.tex`, aparecendo em **diff verde/vermelho** com botões **Aceitar** e **Recusar**.
     - **Dúvidas** (perguntas como *"essa passagem vale para $T \to 0$?"*) são respondidas sem mexer no código, ficando presas à marca na margem do PDF com um selo **`M`** e fórmulas renderizadas em KaTeX. Você pode trocar manualmente se cada marca é *Alterar o `.tex`* ou *Dúvida* antes de enviar.
     - Quando o agente termina, a revisão fecha sozinha e o PDF volta compilado já com as correções.
   - **Salvar PDF:** exporta `<documento> - revisão.pdf` com anotações reais de PDF e uma página final consolidando todas as notas.

**Duas ferramentas a mais na revisão:**
- **`?` (pergunta rápida):** selecione um trecho, escreva a dúvida e escolha o agente; a resposta curta fica num post-it azul ao lado.
- **Cartão:** arraste um retângulo sobre uma fórmula, teorema ou demonstração. O app acha o trecho no `.tex` pelo SyncTeX, completa o ambiente inteiro e cria um **cartão de revisão** (a capa você escreve ou a IA escreve). Os cartões ficam na aba **Cartões de revisão** da tela inicial, uma pasta por projeto.

---

### 2. Modo Leitura + Cartões de Estudo (um professor particular para seus PDFs)

O PhysicsTEX também é um leitor de estudos para qualquer livro ou artigo em PDF — sem editor, sem árvore de arquivos e sem compilação.

![Modo leitura com dúvida respondida em balão com fórmulas KaTeX e painel do agente ao lado](docs/captura-leitura.png)

**Como usar para estudar um livro ou artigo:**
1. Na tela inicial, clique em **Ler um PDF** (ou arraste um PDF para a janela, ou rode `physicstex livro.pdf`).
2. Enquanto lê, use **marca-texto** no que não entendeu (o app entende automaticamente como *"explique este trecho"*) ou adicione uma **nota** com sua pergunta específica. Você também pode selecionar um trecho e usar *botão direito → Perguntar ao agente sobre isto*.
3. Clique em **Perguntar ao agente** e escolha **Claude**, **Antigravity** ou **Codex**:
   - Cada dúvida vai com o texto **e um recorte em imagem** (para o agente enxergar fórmulas, índices e gráficos sem distorção), além de acesso ao PDF inteiro para entender notação e referências anteriores (*"usando a eq. (2.14)..."*).
   - O agente roda estritamente em modo **somente leitura** e explica passo a passo como um professor paciente.
   - As respostas ficam presas às marcas na margem (`M1`, `M2`…) em balões com **fórmulas desenhadas via KaTeX**, com botão **Perguntar mais** para continuar a conversa sobre aquela marca.
4. Tudo fica salvo automaticamente pelo conteúdo do arquivo (mesmo se você mover ou renomear o PDF, suas marcas, respostas e página voltam). Se quiser compartilhar ou guardar fora do app, **Salvar PDF** (`Ctrl+S`) gera `livro — anotado.pdf`.

**Cartões de estudo (repetição espaçada):**
- Cada dúvida respondida no Modo Leitura vira automaticamente um **cartão de revisão**: na frente, o trecho marcado (com o recorte do PDF) ou a sua pergunta; no verso, a resposta do agente com as fórmulas.
- Na tela inicial, clique em **Revisar cartões** (ou botão direito em um livro na aba *Leituras* para revisar só os cartões daquele livro).
- Tente lembrar, aperte **`Espaço`** para virar o cartão e avalie com **`1` (Não lembrei)**, **`2` (Difícil)** ou **`3` (Lembrei)**. O app agenda quando cada cartão volta para fixar o conteúdo na memória; o que você não lembrou volta no fim da sessão. **`←` `→`** passam de cartão, e os botões do topo embaralham, abrem a página no PDF ou tiram o cartão da revisão. É a mesma tela dos cartões de revisão de projetos.

**Traduzir + Dicionário Pessoal:** no modo leitura, a ferramenta **Traduzir** mostra a tradução de um trecho em inglês logo abaixo dele e guarda o trecho no seu **Dicionário Pessoal**, um PDF com vocabulário, gramática e dicas de leitura que abre pela tela inicial.

---

### 3. Agentes de IA CLI direto no editor (`Ctrl+K`)

Use **Claude Code**, **Antigravity (Google)** e **Codex (OpenAI)** com suas próprias contas locais — o PhysicsTEX não pede nem guarda chaves de API, e os agentes ficam presos à pasta do projeto.

**Como usar:**
- **No código (`Ctrl+K` ou botão `✦`):** abre o painel do agente embaixo do editor. O arquivo aberto, a posição do cursor e o texto selecionado vão juntos automaticamente. Peça coisas como *"transforme esta lista em tabela com booktabs"*, *"revise a clareza desta seção"* ou *"derive a próxima passagem"*.
- **Controle total sobre as edições:** toda mudança aparece destacada no editor em **vermelho (antes) e verde (depois)** com botões **Aceitar** e **Recusar** por trecho (ou *Aceitar tudo* / *Recusar tudo*).
- **Resolver erros de compilação em 1 clique:** deu erro (ou aviso) ao compilar? Abra o painel **Problemas** (`Ctrl+Shift+M`) e clique em **Resolver com…**. O agente recebe o erro, a linha e o contexto, corrige o necessário e explica em português.
- **Sem complicação para instalar:** se o agente escolhido ainda não estiver instalado ou conectado, o app abre o terminal com o instalador oficial e o login — e, se você estava no meio de um pedido, ele envia sozinho assim que o login termina.
- **Diretrizes fixas:** em **Configurações → Agentes**, escreva as regras que você sempre repete (notação, pacotes, estilo das equações). Elas vão junto em todo pedido de edição, para os três agentes.
- **Limpar chat** apaga as mensagens da tela sem o agente esquecer a conversa; **Nova conversa** começa do zero.
- **Trocar modelo e acompanhar uso:** direto no topo do painel do agente, você alterna entre Claude, Antigravity e Codex, troca o modelo (ex.: Haiku, Sonnet, Opus, Gemini…) e clica no reloginho para ver seu uso/limite atual.

---

### 4. Transcrever fotos de caderno, quadro e PDFs escaneados para LaTeX

Tem anotações à mão, fotos do quadro da aula ou uma lista escaneada?

**Como usar:**
1. Na tela inicial (ou na lupa `Ctrl+Shift+P`), clique em **Transcrever scan**.
2. Arraste um **PDF escaneado** ou um **grupo de fotos** (caderno, lousa).
3. Escolha o agente (**Claude**, **Antigravity** ou **Codex**), um dos **12 modelos LaTeX** (ou deixe o agente escolher) e o **estilo da transcrição**:
   - **Fiel ao original:** preserva texto, notação e passagens matemáticas;
   - **Fiel, conectando melhor os argumentos:** mantém a ordem das ideias melhorando transições e clareza;
   - **No estilo de outro projeto seu:** lê um projeto existente seu para seguir sua linguagem, macros e notação;
   - **Reescrito:** em estilo *didático*, *técnico/conciso* ou *explicador passo a passo*.
4. O PhysicsTEX organiza as imagens, cria o projeto, abre no editor e o agente já transcreve tudo com as mudanças em verde/vermelho para você revisar.

---

### 5. Citar artigos e livros colando DOI, arXiv, INSPIRE-HEP ou ISBN

Chega de abrir site, copiar BibTeX na mão, colar no `.bib` e lembrar a chave.

**Como usar:**
- Copie um **DOI** (`10.1103/PhysRev.47.777`), um ID/link do **arXiv** (`1706.03762`), um link do **INSPIRE-HEP** ou o **ISBN** de um livro.
- Aperte **`Ctrl+Shift+P`** e cole na lupa (ou clique com o *botão direito no editor → Citar…*).
- O PhysicsTEX busca o BibTeX completo, cria uma chave legível (ex.: `einstein1935`), grava no `.bib` do documento sem duplicar e insere `\cite{einstein1935}` exatamente onde está o cursor (se o cursor já estiver dentro de `\cite{...}`, ele só adiciona a chave).

---

### 6. Minhas equações + Barra de comandos de física com atalhos em sequência

Para quem escreve fórmulas todo dia, digitar as mesmas expressões ou comandos longos atrasa muito.

**Minhas equações (sua biblioteca pessoal de fórmulas):**
- Clique com o **botão direito em cima de uma equação** (ou selecione um trecho) → **Salvar em Minhas equações…**.
- Dê um nome e um assunto. O app limpa automaticamente `\begin`/`\end`/`\label` e impede salvar equações com erro de sintaxe.
- Para reutilizar em qualquer projeto, procure pelo nome/assunto na lupa (**`Ctrl+Shift+P`**) e dê `Enter` (fora de fórmula, insere um `equation`; dentro de uma fórmula, insere só o LaTeX). Você também pode marcar **Também na barra de comandos** para deixá-la a um clique.

**Barra de comandos inteligente (`Ctrl+Alt+C`):**
- Traz **131 comandos prontos** divididos por área (**Mecânica Newtoniana**, **Relatividade Geral**, **Mecânica Quântica**, **Física Estatística** e **Teoria Quântica de Campos**), além dos comandos comuns. No botão **Assuntos** (à esquerda da barra), marque quantas áreas quiser para aquele projeto.
- **Lê seus `\newcommand` automaticamente:** definiu macros no projeto (`\newcommand`, `\DeclareMathOperator`, `\NewDocumentCommand`)? Elas aparecem sozinhas no grupo **Deste projeto** com campos navegáveis por `Tab`. Comandos criados só para o projeto viajam junto na pasta (Git/nuvem).
- **Atalhos personalizados em sequência:** clique com o *botão direito em qualquer comando da barra → Definir atalho*. Você pode usar `Ctrl` ou `Alt` + até 3 teclas (ex.: `Ctrl+E+L`). O app verifica automaticamente para não conflitar com atalhos do sistema, do editor ou de outros comandos.

---

### 7. Nuvem segura nos dois sentidos + Histórico automático (mesmo sem Git)

![Tela da nuvem com GitHub, Google Drive, OneDrive e Dropbox](docs/captura-nuvem.png)

**Nuvem sem perder trabalho (GitHub, Google Drive, OneDrive e Dropbox):**
- Clique no ícone da **nuvem** na barra lateral para conectar sua conta pelo navegador (sem digitar comandos no terminal) e ativar **Guardar este projeto aqui**.
- O envio é automático (2 minutos após salvar, ao trocar de projeto e ao fechar o app), e você pode sincronizar nos dois sentidos entre vários computadores.
- **Nunca sobrescreve mudanças de outro computador:** se o mesmo arquivo mudou nos dois lugares, o app para e abre uma **tela visual de comparação lado a lado** para você escolher a versão daqui, a de lá ou manter as duas. Versões antigas ainda ficam guardadas em pasta de recuperação.

**Histórico automático (mesmo sem usar Git):**
- A cada compilação que dá certo, o PhysicsTEX guarda uma cópia leve dos arquivos de texto fora da pasta do projeto (não polui seu Git nem sua nuvem).
- Precisa voltar atrás? Use *botão direito no código → Histórico deste arquivo* (ou na lupa: **Histórico do projeto**), compare as diferenças em vermelho/verde e restaure um arquivo ou a versão inteira.
- Além disso, **rascunhos automáticos** salvam o que você digitou poucos segundos após cada edição: se faltar luz ou o PC reiniciar, o app oferece recuperar tudo ao abrir.

---

## Produtividade para escrever sem atrito

### Fórmulas e escrita
- **Prévia da fórmula enquanto digita:** coloque o cursor dentro de `$…$`, `\[…\]`, `equation` ou `align` e um balão mostra a fórmula renderizada em tempo real (KaTeX) — entendendo seus `\newcommand` e o pacote `physics` (`\dv[2]{y}{x}`, `\pdv{f}{x}{y}`, `\ket`, `\braket`, `\expval`…) e apontando erros na hora em português.
- **Envolver seleção:** selecione um trecho e aperte `$`, `(`, `[`, `{` ou `"` para envolver automaticamente; use **`Ctrl+Alt+B`** para `\textbf{…}` e **`Ctrl+Alt+I`** para `\emph{…}`.
- **Autocompletar com `Tab`:** sugere comandos, `\ref`/`\eqref` (mostrando a fórmula do rótulo!) e `\cite` (mostrando título e autor).
- **Corretor ortográfico que entende LaTeX:** sublinha erros só no texto real (ignora fórmulas, comandos, código, TikZ e citações), já traz um dicionário de termos de física e nomes de físicos, e aceita termos em inglês dentro de textos em português.

### Figuras e tabelas
- **Colar planilha/CSV vira tabela LaTeX:** copie células do Calc, Excel ou Google Planilhas (ou um CSV), clique com o *botão direito no editor → Colar como tabela LaTeX…* (ou pela lupa) e o app gera `table` + `tabular` com `booktabs`, alinhamento numérico automático e prévia ao vivo.
- **Colar print vira `figure`:** aperte `Ctrl+V` com uma imagem copiada (ou arraste uma imagem para o código) — o app salva na pasta de figuras do projeto, adiciona `\usepackage{graphicx}` se faltar e insere o ambiente `figure` configurado.
- **Prévia de imagens no código:** passe o mouse sobre `\includegraphics{…}` para ver a figura na hora (suporta PNG, JPG, SVG, PDF e EPS); clique para abrir numa aba.

### Leitor de PDF rápido
- **Abre livros de 500–1000 páginas na hora** (carregamento sob demanda com baixo uso de memória, incluindo livros escaneados).
- **Busca no PDF (`Ctrl+F`)** que ignora acentos e maiúsculas, **sumário clicável** (capítulos e seções), **duas páginas lado a lado**, **modo escuro e sépia**, seleção limpa de texto e histórico de links (`Alt+←` volta de onde você clicou num `\ref` ou sumário).

### Organização, revisão final e envio
- **Painel Estrutura:** mostra o documento inteiro na ordem do PDF (seguindo `\input`/`\include`) — capítulos, seções, figuras, tabelas e equações com número e página, além de alertar referências quebradas, rótulos duplicados ou figuras não citadas.
- **Pacote pronto para envio (arXiv / revista):** um botão na barra do PDF (ou *Preparar para enviar* na lupa) gera `<doc>-para-envio.zip` contendo só o que o documento realmente usa (`.tex`, figuras, `.sty`/`.cls`, `.bib` e `.bbl` pronto).
- **Comparar versões (`latexdiff`):** na lupa, **Comparar versões** gera `<doc>-diff.pdf` destacando em cores o que mudou contra qualquer commit do Git ou outro arquivo `.tex`.
- **Estatísticas e contagem de palavras:** pela lupa, conta palavras reais (ignorando comandos, comentários e fórmulas), tempo de leitura, equações, figuras, tabelas e citações — ótimo para resumos com limite.
- **`-shell-escape` por projeto:** precisa de `minted` ou `svg`? Ligue só no projeto necessário em *Configurações → Compilação* (fica desligado por padrão por segurança).
- **15 temas + editor visual de cores:** temas escuros e claros prontos e criador de temas personalizados.

---

## Atalhos principais

| Ação | Teclas |
|---|---|
| Salvar e compilar | `Ctrl+S` |
| Compilar sem salvar | `Ctrl+Enter` |
| **Lupa** (comandos, 170+ símbolos, ações, Minhas equações, DOI/arXiv/INSPIRE/ISBN) | `Ctrl+Shift+P` |
| Abrir arquivo do projeto | `Ctrl+P` |
| Buscar no projeto | `Ctrl+Shift+F` |
| Buscar no código ou no PDF (conforme o foco) | `Ctrl+F` |
| Substituir no código | `Ctrl+H` |
| Código em tela cheia · Lado a lado · PDF em tela cheia | `Ctrl+1` · `Ctrl+2` · `Ctrl+3` |
| Código → PDF (SyncTeX) | `Ctrl+Alt+J` |
| Pedir ao agente de IA (Claude, Antigravity ou Codex) | `Ctrl+K` |
| Barra de comandos de física | `Ctrl+Alt+C` |
| Envolver seleção em `\textbf{…}` · `\emph{…}` | `Ctrl+Alt+B` · `Ctrl+Alt+I` |
| Comentar / descomentar linhas | `Ctrl+/` |
| Ir para página do PDF · Voltar de um link no PDF | `Ctrl+G` · `Alt+←` |
| Salvar em Minhas equações · Colar como tabela · Histórico do arquivo | Botão direito no código |
| Barra lateral · Painel Problemas · Tela inicial · Configurações | `Ctrl+B` · `Ctrl+Shift+M` · `Ctrl+Shift+H` · `Ctrl+,` |

Os atalhos de teclado do app podem ser trocados em **Configurações → Atalhos** (com aviso quando a tecla já é de outro atalho).

---

## Telas

![Lado a lado no tema Catppuccin Latte com PDF em sépia](docs/captura-clara.png)

![Aba do PDF em duas páginas com barra de zoom, sumário e página no topo](docs/captura-pdf.png)

![Tela inicial com projetos e acesso rápido](docs/captura-inicio.png)

![Novo projeto com 12 modelos, 20 fontes científicas e pré-visualização](docs/captura-novo-projeto.png)

---

## Sobre

Criado por **James Guimaraes Santos**. Projeto **100% criado utilizando o Claude (Anthropic) e o Gemini (Google)**.

Achou um problema ou tem uma sugestão? Na tela inicial do app, **Feedback / Relatar bug** (no rodapé) abre direto uma *issue* no GitHub.

A janela é GTK 4 + WebKitGTK servida por um esquema interno `physicstex://` (nenhuma porta de rede é aberta). O núcleo em Python (`physicstex/`) cuida da compilação (`latexmk`), SyncTeX, estatísticas, referências, nuvem, histórico, cartões de estudo e agentes CLI; a interface usa CodeMirror 6, pdf.js e KaTeX empacotados localmente em `web/vendor/`.

## Desenvolvimento

```bash
python3 -m unittest discover -s tests            # suíte de testes do núcleo
python3 physicstex.py --navegador                # abre a interface no navegador para depurar
tests/rodar.sh roteiro.json /pasta/do/projeto    # testes de interface no Chrome headless
```

## Licença

MIT. Bibliotecas incluídas: CodeMirror (MIT), pdf.js (Apache-2.0), KaTeX (MIT), JetBrains Mono e Inter (SIL OFL 1.1). Veja `web/vendor/LICENCAS.txt`.
