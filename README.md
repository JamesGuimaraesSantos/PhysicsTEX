# PhysicsTEX

<img src="dados/icone.svg" width="96" align="right" alt="Ícone do PhysicsTEX: o gato de Schrödinger, vivo, sentado e olhando para cima">

**Editor de LaTeX para Linux, feito para estudantes que querem escrever LaTeX de um jeito rápido e eficiente, e revisar os próprios trabalhos com calma.**

Na tela ficam só o código `.tex` e o PDF. Você escreve, aperta **Ctrl+S** e o PDF se atualiza. Um clique no PDF leva ao trecho do código que o gerou. Todo o resto fica a um atalho de distância, e o programa incentiva o uso dos atalhos. Na primeira vez, o gato de Schrödinger abre cada tela e mostra como ela funciona, num tutorial de uns quatro minutos.

![O código ocupando a tela, com a barra de comandos de Mecânica Quântica aberta](docs/captura-escura.png)

## Para quem é

Para estudantes, principalmente de física e de exatas, que escrevem em LaTeX: notas de aula, listas de exercícios, relatórios, TCC, dissertação, artigo. O PhysicsTEX ajuda em duas frentes:

- **Escrever rápido.** Compila a cada Ctrl+S, tem comandos de física prontos (ket, comutador, Christoffel, Euler–Lagrange…), autocompletar com Tab, recuo automático, 12 modelos de projeto e um clique no PDF que leva ao código.
- **Revisar bem.** Uma cópia fixa do PDF em que você lê o trabalho inteiro de uma vez e marca tudo, com caneta, marca-texto, texto e notas, sem parar para editar. Só depois volta ao código para corrigir.

## O método: escrever, reorganizar, revisar

O PhysicsTEX foi pensado para um jeito de escrever em **três etapas**, cada uma com um foco só.

### 1. Escrever sem se preocupar em deixar perfeito

É o momento de deixar as ideias saírem. Não pare para acertar a vírgula, o nome da seção ou a posição da equação: escreva. O PhysicsTEX ajuda a não se distrair com a forma. O recuo se arruma sozinho ao salvar, os comandos de física estão a um clique e o PDF aparece a cada Ctrl+S.

*Por quê:* os modelos clássicos da escrita separam planejar, redigir e revisar como processos diferentes, que se interrompem quando acontecem ao mesmo tempo (Flower & Hayes, 1981). Esses processos disputam a mesma memória de trabalho, que é limitada. Corrigir enquanto ainda se está gerando as ideias divide essa capacidade (Kellogg, 2008).

*Uma dica que a pesquisa sustenta:* comece pelo esqueleto. Num experimento clássico, escrever com um esboço planejado antes melhorou a qualidade do texto, e só rascunhar livremente não melhorou (Kellogg, 1988). No LaTeX, o esboço é quase de graça: escreva primeiro os `\section{…}` e `\subsection{…}` e depois preencha cada um livremente.

### 2. Reorganizar e reescrever no `.tex`

Com as ideias no papel, mexa na estrutura: mova equações para onde elas fazem sentido, corte o que sobra e reescreva os títulos das seções. É trabalho de edição. A árvore de arquivos, as abas, o Ctrl+P (abrir arquivo), a busca no projeto (Ctrl+Shift+F) e o modo lado a lado (Ctrl+2) servem para isso.

### 3. Revisar com atenção total, e só depois corrigir

Agora leia o trabalho **inteiro, de uma vez, no PDF**, como o leitor vai ler. Marque tudo o que está **ambíguo, pouco claro ou mal justificado**, e anote ideias do que acrescentar. Deixe a parte criativa para este momento, mas não pare para corrigir. Só depois de terminar a leitura volte ao código e faça as correções e acréscimos. No PhysicsTEX: botão **Revisar** (cópia fixa do PDF, que não muda ao compilar), as ferramentas de marcação e, no fim, **Corrigir manualmente**, que leva de cada marca ao trecho no código.

*Por quê não corrigir enquanto lê:*

- **Trocar de tarefa custa.** Depois de alternar entre duas tarefas, ficamos mais lentos e erramos mais, mesmo quando a troca é previsível (Monsell, 2003).
- **A atenção não troca por inteiro.** Parte dela fica presa na tarefa anterior, e o desempenho na seguinte cai: é o "resíduo de atenção" (Leroy, 2009). Quem lê parando a cada problema para editar o código volta à leitura com parte da cabeça ainda na edição.
- **Interromper cansa.** Quem é interrompido no meio de um trabalho tende a compensar indo mais rápido, mas com mais estresse e frustração (Mark, Gudith & Klocke, 2008).
- **O próprio texto engana.** Conhecemos tanto o que escrevemos que lemos o que *queríamos* ter escrito. Num estudo clássico, as pessoas acharam menos erros nos próprios textos do que em textos de outros (Daneman & Stainton, 1993); uma réplica mais recente achou um efeito mais fraco (Burgoyne et al., 2023). Ler o PDF, e não o código, e ler tudo de uma vez ajudam a olhar o texto como um leitor de fora.

Separar *achar* os problemas de *corrigir* os problemas mantém cada etapa com um foco só.

<details>
<summary>Referências</summary>

- Burgoyne, A. P. et al. (2023). Revisiting the self-generation effect in proofreading. *Psychological Research*. https://doi.org/10.1007/s00426-022-01699-3
- Daneman, M., & Stainton, M. (1993). The generation effect in reading and proofreading: Is it easier or harder to detect errors in one's own writing? *Reading and Writing*, 5(3), 297–313. https://doi.org/10.1007/BF01027393
- Flower, L., & Hayes, J. R. (1981). A cognitive process theory of writing. *College Composition and Communication*, 32(4), 365–387. https://doi.org/10.2307/356600
- Kellogg, R. T. (1988). Attentional overload and writing performance: Effects of rough draft and outline strategies. *Journal of Experimental Psychology: Learning, Memory, and Cognition*, 14(2), 355–365. https://doi.org/10.1037/0278-7393.14.2.355
- Kellogg, R. T. (2008). Training writing skills: A cognitive developmental perspective. *Journal of Writing Research*, 1(1), 1–26. https://doi.org/10.17239/jowr-2008.01.01.1
- Leroy, S. (2009). Why is it so hard to do my work? The challenge of attention residue when switching between work tasks. *Organizational Behavior and Human Decision Processes*, 109(2), 168–181. https://doi.org/10.1016/j.obhdp.2009.04.002
- Mark, G., Gudith, D., & Klocke, U. (2008). The cost of interrupted work: More speed and stress. *Proceedings of CHI 2008*, 107–110. https://doi.org/10.1145/1357054.1357072
- Monsell, S. (2003). Task switching. *Trends in Cognitive Sciences*, 7(3), 134–140. https://doi.org/10.1016/S1364-6613(03)00028-7

</details>

## Instalar

O PhysicsTEX é para **Linux**. O instalador conhece `pacman` (Arch, Manjaro), `apt` (Debian, Ubuntu, Mint), `dnf` (Fedora) e `zypper` (openSUSE). Até agora ele foi testado no Arch Linux com GNOME.

**1. Baixe o PhysicsTEX.** Com o git:

```bash
git clone https://github.com/JamesGuimaraesSantos/PhysicsTEX.git
cd PhysicsTEX
```

Sem git: na página do repositório, clique em **Code → Download ZIP**, extraia e abra um terminal dentro da pasta extraída. (Se o repositório for privado, entre na sua conta do GitHub antes, ou use `gh repo clone JamesGuimaraesSantos/PhysicsTEX`.)

**2. Rode o instalador:**

```bash
./instalar.sh
```

Ele verifica o que falta e **pergunta antes de instalar qualquer coisa**: **tudo** (~2,7 GB no Arch, com as fontes dos modelos, XeLaTeX, corretor e o que a nuvem usa) ou **só o necessário para compilar** (~670 MB; o resto o app instala depois, quando você quiser). A senha é pedida pelo próprio sistema. Depois cria o atalho "PhysicsTEX" no menu de aplicativos e o comando `physicstex` no terminal. Deixe a pasta do PhysicsTEX onde está: o atalho aponta para ela.

| Para | Pacotes |
|---|---|
| A janela | Python 3, PyGObject, GTK 4, WebKitGTK 6.0 |
| Compilar | TeX Live com `latexmk`, `synctex` e `biblatex` (no Arch: `texlive-basic`, `texlive-latex`, `texlive-latexextra`, `texlive-bibtexextra`…; o instalador escolhe os pacotes da sua distribuição) |
| Fontes extras dos modelos (opcional, download de ~1,8 GB) | `texlive-fontsextra` (Arch) ou `texlive-fonts-extra` (Debian/Ubuntu): Times, Palatino, Garamond, Libertinus, Fira… Só a fonte padrão (Latin Modern) vem com o TeX básico; ao escolher outra na janela de novo projeto, o app oferece instalar |
| Capas dos projetos e prévias dos modelos (opcional) | `pdftoppm` (poppler) |
| Salvar a revisão com as marcas (opcional) | `qpdf` |
| Agentes de IA no editor (opcionais) | Claude Code instalado e logado (`curl -fsSL https://claude.ai/install.sh \| bash`; o painel abre um terminal para instalar e entrar) |
| | Antigravity (`agy`, do Google) e/ou Codex (`codex`, da OpenAI): o painel abre um terminal que instala com o instalador oficial de cada um e depois pede para entrar na conta |
| Projetos na nuvem (opcional) | `git` e GitHub CLI (`gh`) para o GitHub; `rclone` para o Google Drive e outros serviços |
| Corretor ortográfico (opcional) | dicionários de português e inglês: `aspell-pt` e `aspell-en` (Arch) ou `hunspell-pt-br` e `hunspell-en-us` (Debian/Ubuntu) |

**3. Abra.** Procure "PhysicsTEX" no menu, ou rode `physicstex` (ou `physicstex ~/pasta-do-projeto`). Na primeira vez, clique no cartão **Tutorial** da tela inicial: o gato abre cada tela e mostra como ela funciona. Se faltar algum pacote do TeX, o próprio app mostra o que falta e instala com a sua permissão (Configurações → Dependências).

**Atualizar:** dentro da pasta, `git pull` e depois `./instalar.sh` de novo (ele não reinstala o que já está lá).

**Desinstalar:** `./desinstalar.sh` tira o atalho, o ícone e o comando. As configurações ficam em `~/.config/physicstex` e os temporários em `~/.cache/physicstex`: apague as duas pastas se quiser remover tudo.

**Problemas comuns:**

- *O comando `physicstex` não existe no terminal:* adicione `~/.local/bin` ao `PATH`, ou abra pelo menu.
- *A janela não abre e fala de GTK ou WebKit:* rode `./instalar.sh` de novo e aceite instalar as bibliotecas da janela.
- *O PDF não compila:* veja Configurações → Dependências; o painel Problemas (Ctrl+Shift+M) explica os erros em português.

## Tudo o que ele faz

- **Código e PDF em abas:** o código ocupa todo o espaço e o PDF é a primeira aba (**Ctrl+3** alterna). Se precisar, **lado a lado** (**Ctrl+2**, ou o botão de duas colunas no canto das abas); arraste o divisor para mudar a proporção. O PDF pode ficar à direita ou à esquerda.
- **Prévia da fórmula enquanto digita.** Com o cursor dentro de uma fórmula (`$…$`, `\[ … \]`, `equation`, `align`…), um balão acima dela mostra a fórmula desenhada, já com os seus `\newcommand` e os comandos do pacote `physics`. Um erro de chave ou de comando aparece na hora, em português.
- **Citar por DOI, arXiv, INSPIRE-HEP ou ISBN.** Cole o DOI, o número do arXiv, um link do INSPIRE-HEP ou o ISBN de um livro na lupa (Ctrl+Shift+P) ou use o botão direito no código → Citar…: a referência completa vai para o `.bib` do documento (chave como `einstein1935`, sem repetir obras) e o `\cite{…}` entra no cursor. Precisa de internet.
- **Pacote para enviar e comparação de versões.** Um botão na barra do PDF monta `<documento>-para-envio.zip` só com o que o documento usa: `.tex`, figuras, `.sty`, `.bib` (inclusive de preâmbulos incluídos) e o `.bbl` (a bibliografia pronta que o arXiv pede). Pela lupa (`Ctrl+Shift+P`), **Comparar versões** gera `<documento>-diff.pdf` via `latexdiff` contra o último commit do Git.
- **Nada se perde sem salvar.** O texto ainda não salvo vai sozinho para uma cópia à parte, poucos segundos depois de cada mudança. Se o app ou o computador cair, ao abrir o projeto de novo o PhysicsTEX oferece recuperar. O seu arquivo só muda quando você salva.
- **Compila a cada salvamento.** O Ctrl+S salva todos os arquivos alterados e roda o `latexmk`. Os arquivos temporários (`.aux`, `.log`…) ficam fora do projeto, em `~/.cache/physicstex`, e na pasta vai só o PDF.
- **Erros que levam ao lugar certo.** O painel Problemas mostra arquivo, linha e uma explicação em português dos erros mais comuns. Um clique abre o arquivo na linha do erro, e o botão **Resolver com…** manda todos os erros para o agente de IA escolhido (Claude, Antigravity ou Codex) corrigir. Sem erros, mas com avisos, o botão vira **Resolver os avisos com…**: o agente corrige o que for do código e explica os que dependem de você (como a bibliografia vazia porque ainda não há citações).
- **PDF ↔ código (SyncTeX).** Um clique no PDF leva o código para a linha certa, e o foco continua no PDF, então as setas rolam o PDF. **Ctrl+Alt+J** faz o caminho inverso e destaca no PDF a linha do cursor ou o ambiente selecionado (uma equação inteira, por exemplo).
- **Estrutura do documento:** um painel com o documento inteiro na ordem do PDF (capítulos, seções, figuras, tabelas e equações com rótulo, com número e página). Um clique leva ao lugar, e a seta abre e fecha cada bloco. Mostra também referências quebradas, rótulos repetidos e figuras não citadas.
- **Colar imagem vira figura:** Ctrl+V com um print (ou arrastar uma imagem para o código) salva a imagem na pasta de imagens do projeto e insere o ambiente `figure` com legenda e rótulo.
- **Ver as imagens sem sair do app:** um clique numa imagem da árvore (PNG, JPG, SVG, PDF ou EPS) abre numa aba; no código, o mouse sobre um `\includegraphics{…}` mostra a figura (um clique nela abre). Clicar no PDF compilado leva à aba do PDF.
- **Projetos na nuvem: GitHub, Google Drive, OneDrive e Dropbox.** O botão da **nuvem**, na barra de ícones, abre a tela da nuvem, que funciona em três passos:
  1. **Conecte uma conta**, uma vez só: o navegador abre na página do serviço, você autoriza e o PhysicsTEX percebe sozinho, sem terminal. No GitHub, o código de uso único aparece na tela, com um botão que copia e abre a página.
  2. **Marque "Guardar este projeto aqui"** no serviço. O primeiro envio mostra antes a lista de arquivos. O **GitHub** guarda cada versão (usa o repositório que o projeto já tem ou cria um privado). **Drive, OneDrive e Dropbox** guardam uma cópia da pasta, com o PDF, em `PhysicsTEX/<projeto>`; o que você apaga aqui vai para a lixeira de lá.
  3. **Pronto:** o envio é automático, 2 minutos depois do último Ctrl+S, ao trocar de projeto e ao fechar (dá para desligar por projeto). Com o projeto já guardado, o botão da nuvem abre um painel lateral curto: situação, **Enviar agora**, **Trazer**, envio automático e histórico.

  Em outro computador, **Baixar da nuvem** (tela inicial) traz o projeto e já o abre; no GitHub, ao abrir, o PhysicsTEX traz sozinho o que mudou no outro computador. Por baixo, o PhysicsTEX usa o GitHub CLI (`gh`) e o `rclone` deste computador e não guarda senha. O Google está desativando o acesso compartilhado do rclone ao Drive em 2026; a tela da nuvem avisa e ensina a usar um ID próprio do Google.
- **Agentes de IA dentro do editor (Claude, Antigravity e Codex):** o botão **✦** no canto das abas mostra os três; escolha um e, embaixo do código, peça mudanças nos arquivos do projeto: *corrija a gramática do parágrafo selecionado*, *transforme esta lista em uma tabela*… (**Ctrl+K** abre direto com o agente atual). O arquivo aberto, a linha do cursor e o trecho selecionado vão junto. Cada um usa o próprio programa, instalado e logado neste computador (`claude`, `agy` ou `codex`), e só lê e edita arquivos dentro da pasta do projeto. As mudanças aparecem em verde (o novo) e vermelho (como era), com **Aceitar** e **Recusar**. O agente padrão, a conta e o modelo de cada um ficam em Configurações → Agentes de IA; nos Problemas (**Resolver com…**) e na Revisão (**Corrigir com…**) dá para trocar de agente na hora.
- **Links do PDF:** um clique num `\ref`, `\eqref`, `\cite` ou numa linha do sumário leva ao destino, com uma faixa mostrando onde você chegou; endereços (`\url`, `\href`) abrem no navegador. O botão **Voltar à p. N**, na barra do PDF ao lado de "Página inteira" (some sozinho depois de 1 minuto), ou **Alt+←** devolvem ao ponto onde você estava.
- **Texto do PDF selecionável e busca (`Ctrl+F`):** arraste para selecionar e **Ctrl+C** copia (ligaduras como "fi" e palavras hifenizadas no fim da linha saem inteiras). Com o PDF em foco (inclusive na Revisão e no Modo Leitura), **Ctrl+F** busca no texto do PDF inteiro destacando as ocorrências. O botão direito também oferece **Buscar no projeto**, para achar no `.tex` o trecho selecionado. Um clique simples continua indo para o código; o clique que só desfaz uma seleção, não.
- **Corretor ortográfico:** sublinha em vermelho as palavras escritas errado, **só no texto**: comandos, fórmulas, rótulos, citações, código, desenhos TikZ, a bibliografia e o preâmbulo ficam de fora. O idioma vem do `babel`/`polyglossia` do arquivo principal (sem nada, português), e no texto em português palavras em inglês também valem (dá para desligar). Vem com uma lista de termos de física que os dicionários comuns não conhecem (hamiltoniana, autoestado, contratermo, brana, Schrödinger, Virasoro…). O botão direito na palavra mostra sugestões e **Adicionar ao dicionário**; Configurações → Editor tem o idioma e a lista das suas palavras.
- **Revisão do PDF:** o botão **Revisar** (barra do PDF) cria uma cópia fixa do PDF, que não muda quando você compila. A ideia é ler o trabalho inteiro de uma vez, sem parar para editar (o que divide o foco), e marcar tudo o que precisa mudar:
  - **caneta** (à mão, com o mouse);
  - **marca-texto** (arraste sobre o trecho; ele gruda nas palavras);
  - **texto** escrito em cima;
  - **nota** (post-it: o comentário aparece ao clicar).

  O **Apagar** é uma borracha: um toque apaga a marca inteira; passando por cima, apaga o que ela tocar (num traço de caneta, só o pedaço por onde passou). Ctrl+Z desfaz. Quem não usa a revisão pode desligá-la em Configurações → PDF. A revisão é uma segunda aba de PDF, cor de âmbar, que ocupa a tela toda; o botão de lado a lado a divide com o código. Terminada a leitura, **Corrigir manualmente** faz um clique na revisão levar ao trecho no código (antes disso o clique não faz nada). **Salvar PDF** grava `main - revisão.pdf` com anotações de PDF de verdade, que qualquer leitor mostra e deixa apagar. No fim vai uma página **Anotações da revisão** com tudo, página por página: modelos de IA e buscas de texto nem sempre leem post-its, mas leem essa página.
- **Ler um PDF e tirar dúvidas com um agente de IA (modo leitura):** na tela inicial, **Ler um PDF** (ou arraste o PDF para ela, ou `physicstex artigo.pdf` no terminal) abre qualquer PDF, um artigo ou um livro, numa tela só com ele e as ferramentas da revisão. Leia marcando o que não entendeu: o **marca-texto** quer dizer *explique este trecho*, e uma **nota** leva a sua pergunta. Depois, **Perguntar ao …** mostra as marcas, você escolhe as que vão, e o agente (Claude, Antigravity ou Codex) responde no painel ao lado do PDF.
  - Cada marca vai com o texto do PDF e um **recorte em imagem**, porque o texto extraído de um PDF embaralha as fórmulas; o agente também lê o PDF inteiro, para entender "pela eq. (2.14)…" ou a notação definida antes. Ele **só lê**: não cria nem muda arquivo nenhum.
  - **A resposta fica na marca:** um selo na margem (M1, M2…) abre a resposta num balão logo embaixo do trecho, com as **fórmulas desenhadas**. **Perguntar mais** continua a conversa sobre aquela marca, e um M3 citado numa resposta leva até ela.
  - **Tudo fica guardado sozinho**, pelo conteúdo do arquivo: reabrir o mesmo PDF, mesmo renomeado ou movido, traz as marcas, as respostas e a página onde você parou. As leituras aparecem na tela inicial junto com os projetos.
  - **Salvar PDF** (ou Ctrl+S) grava `artigo — anotado.pdf` ao lado do original, que nunca é alterado: as marcas viram anotações de PDF, e uma página final **Anotações e respostas** traz cada pergunta com a resposta (as fórmulas saem como fórmulas). Dá para salvar sem perguntar nada.
- **Barra do PDF no topo:** zoom, **duas páginas lado a lado**, PDF escuro (um clique liga, outro desliga) e **Página [ ] de N**, onde você digita a página e aperta Enter (**Ctrl+G**).
- **PDF pelo teclado:** clique nele e use ↑ ↓, PageUp/PageDown, Home/End; ← e → pulam de página.
- **Comandos por tipo de física.** Na barra de cima, antes de **∑ Comandos**, você escolhe o tipo do projeto: **Mecânica Newtoniana, Relatividade Geral, Mecânica Quântica, Física Estatística ou Teoria Quântica de Campos**. São 131 comandos prontos, de Euler–Lagrange e Christoffel a Schrödinger, partição de Boltzmann e Yang–Mills. Cada projeto lembra o seu tipo, adivinhado pelo nome na primeira vez. A barra começa pelos comuns a todos (equação com `\label` ou sem número, `align`, figura, tabela, matriz…), depois vêm os do tipo e, por fim, os **deste projeto**: os que você cria só para ele (eles vão junto com a pasta, para a nuvem e o git) e os `\newcommand` do próprio projeto, lidos sozinhos. Um clique insere no cursor, e texto selecionado entra no lugar certo. Qualquer comando pode ganhar um **atalho de teclado** (botão direito → Definir atalho); o app recusa combinações que já são do PhysicsTEX, do editor ou do sistema.
- **Busca geral (Ctrl+Shift+P).** Comandos de todos os tipos, mais de 170 símbolos matemáticos (com nomes em português e inglês: alfa, seta, menor ou igual, integral dupla…) e as ações do app, numa caixa só. Enter insere no cursor. As setas percorrem a lista, e a quebra de linha mostra tudo. Dá para criar tipos e comandos, editar, remover, reordenar e **restaurar os padrões** sem perder os seus.
- **Recuo automático ao salvar:** a cada Ctrl+S o `.tex` alterado é arrumado. O conteúdo de equações, `\[ … \]`, listas e outros ambientes entra um nível, e o `\end{…}` volta. Só os espaços do começo das linhas mudam: o PDF fica idêntico (conferido compilando projetos reais antes e depois). `verbatim`, `lstlisting` e `minted` ficam intactos. Ctrl+Z desfaz, **Ctrl+Shift+I** arruma na hora, e ao digitar a linha nova já entra recuada. Uma linha longa quebrada na tela continua alinhada com o recuo dela, como no Python.
- **Árvore de arquivos** (botão no canto direito das abas ou **Ctrl+B** para esconder) com ícone próprio para cada tipo (`.tex`, `.bib`, `.sty`, imagens, PDF…) e pastas especiais. O tamanho das letras e ícones acompanha a largura da barra lateral (ou é fixo, como preferir). Dá para criar, renomear (F2), mover arrastando e mandar para a lixeira.
- **Abas como no Code OSS:** prévia em itálico, duplo clique fixa, botão do meio fecha, arrastar reordena.
- **Autocompletar com Tab:** comandos (inclusive os seus `\newcommand`), ambientes com o `\end` automático, rótulos em `\ref`/`\eqref` (mostrando a fórmula), citações em `\cite` (com título e autor do `.bib`), arquivos e pacotes.
- **Tela limpa, um botão por função:** a janela abre maximizada, com uma barra de título fina na cor do tema (arraste para mover, duplo clique para maximizar). Logo abaixo fica uma faixa horizontal de ícones (início, arquivos, problemas, projetos, compilar, configurações), longe da árvore de arquivos e das barras de rolagem. O botão redondo com a seta, antes do minimizar, mostra e oculta essa faixa. O tipo de física e o **∑ Comandos** só aparecem com um projeto aberto.
- **Tutorial guiado pelo gato** na primeira vez: começa pela tela inicial e vai abrindo as telas (novo projeto, o projeto de exemplo, que é só para olhar, os painéis, os agentes de IA, a nuvem), com a tela apagada menos o que está sendo explicado e o gato falando num balão e apontando. Pode ser visto de novo em Configurações → Sobre.
- **Tela inicial** com os projetos e as leituras (capa do PDF de cada um), "continuar de onde parei", busca e atalhos (**Ctrl+Shift+H**).
- **15 temas, cada um com a sua paleta de código:** Grafite, Lousa, Meia-noite, Nord, Dracula, Gruvbox, Catppuccin, Tokyo Night, Solarized e Rosé Pine (escuros), além de Claro, Papel, Catppuccin Latte, Gruvbox Claro e Solarized Claro. Também há modo "sistema".
- **Visuais personalizados:** escolha a cor de cada tipo de código (comandos, ambientes, matemática, rótulos, títulos, comentários, números, símbolos, chaves, texto e fundo) num seletor de cores em **quadrado**, **triângulo** ou **disco**, arrastando para variar o tom, com prévia ao vivo. Ao salvar, dê um nome (vem sugerido "Visual personalizado #1", #2…) e diga se ele é **escuro** ou **claro**: ele entra na lista daquele modo. Dá para ter vários; cada cartão tem um lápis para editar e uma lixeira para apagar.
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
- **Projetos:** adicionar um projeto (a pasta dele) e, no painel Projetos, adicionar de uma vez uma pasta com vários projetos. Para criar um projeto há **12 modelos**:
  - notas de estudo, notas de aula e livro;
  - artigo, artigo em duas colunas e resumo para congresso;
  - dissertação/tese;
  - lista de exercícios e relatório de laboratório;
  - apresentação, pôster e em branco.

  Há também **20 fontes científicas** (Latin Modern, Libertinus, Times, Palatino, Charter, Garamond, STIX Two, Kp Fonts, Utopia…), o tipo de física e uma **pré-visualização** do resultado antes de criar. Cada projeto lembra as abas e onde você parou.
- **Instala o que falta:** se não houver TeX Live, `latexmk`, SyncTeX, `qpdf` (para salvar a revisão) ou os dicionários do corretor, o PhysicsTEX mostra o que falta e o comando exato, e só instala se você aceitar (a senha é pedida pelo próprio sistema).

## Telas

![A aba do PDF em duas páginas, com a barra de zoom e página no topo](docs/captura-pdf.png)

![O tutorial: o gato começa pela tela inicial e aponta para o que está explicando](docs/captura-tutorial.png)

![Revisão: cópia fixa do PDF com caneta, marca-texto, texto e nota](docs/captura-revisao.png)

![Modo leitura: uma nota respondida pelo agente, com as fórmulas desenhadas no balão, e o painel do agente ao lado](docs/captura-leitura.png)

![A tela da nuvem: GitHub, Google Drive, OneDrive e Dropbox, cada um com a conta e "Guardar este projeto aqui"](docs/captura-nuvem.png)

![Lado a lado, no tema Catppuccin Latte com o PDF em sépia](docs/captura-clara.png)

![Tela inicial com os projetos](docs/captura-inicio.png)

![Novo projeto: 12 modelos, 20 fontes com um parágrafo de amostra e a pré-visualização](docs/captura-novo-projeto.png)

![Tema personalizado: a cor de cada tipo de código num seletor de cores](docs/captura-tema.png)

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
| Voltar depois de seguir um link do PDF | Alt+← |
| Copiar texto do PDF | arrastar + Ctrl+C |
| Sugestões do corretor | botão direito na palavra sublinhada |
| Pedir ao agente de IA (painel embaixo do código; na leitura, ao lado do PDF) | Ctrl+K |
| Na leitura: salvar o PDF anotado | Ctrl+S |
| Fechar aba · próxima aba | Ctrl+W · Ctrl+Tab |
| Aceitar sugestão | Tab |
| Comentar linhas | Ctrl+/ |
| Zoom do PDF | Ctrl + roda do mouse |
| Tamanho da letra do editor (ou dos arquivos, com a barra lateral em foco) | Ctrl+= · Ctrl+- |
| Configurações | Ctrl+, |

## Sobre

Criado por **James Guimaraes Santos**. Projeto **100% criado utilizando o Claude (Anthropic) e o Gemini (Google)**.

A intenção do PhysicsTEX é ser minimalista: o criador queria deixar na tela somente o código `.tex` e o PDF, com o resto a um atalho de distância, e nunca dois botões fazendo a mesma coisa. O ícone é o gato de Schrödinger — vivo e fora da caixa, sentado, olhando para cima e esticando a pata.

## Como funciona

A janela é GTK 4 com um WebKitGTK dentro (como o Code OSS faz com o Electron, só que bem mais leve). A interface (HTML/CSS/JS, sem framework) é servida por um esquema interno `physicstex://`, então nada abre porta de rede. O núcleo em Python (`physicstex/`) cuida dos projetos, dos arquivos, da compilação (`latexmk`), da leitura do `.log` e do SyncTeX. O corretor ortográfico usa a libenchant (a mesma que o WebKitGTK usa) num processo separado. O painel do Claude roda o Claude Code sem tela (`claude -p --output-format stream-json`) na pasta do projeto, só com as ferramentas de arquivo, e repassa à página o que ele faz. O editor é o [CodeMirror 6](https://codemirror.net), o PDF é desenhado pelo [pdf.js](https://mozilla.github.io/pdf.js/) e as fórmulas das respostas na leitura pelo [KaTeX](https://katex.org). Os três vêm prontos em `web/vendor/`, junto com as fontes JetBrains Mono e Inter. No modo leitura, cada PDF lido ganha uma pasta em `~/.config/physicstex/leituras/`, com o nome tirado do conteúdo do arquivo; é nela que o agente trabalha, só lendo.

```
physicstex.py         entrada (verifica bibliotecas, abre a janela)
physicstex/           núcleo: janela GTK, rotas, compilação, log, SyncTeX, dependências, modelos, corretor, agentes de IA, nuvem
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
