# Mudanças

## 5.2 — 2026-12-03

Atalhos padrão personalizáveis com resolução de conflitos, busca no projeto no padrão Code OSS, painel de IA ajustável, barra de substituir redesenhada e correção do bug de compilação infinita.

- **Atalhos padrão personalizáveis + botão Restaurar padrões + resolução de conflitos.** Em **Configurações → Atalhos**, todos os atalhos padrão do PhysicsTEX podem ser alterados ou restaurados (individualmente ou todos de uma vez). Conflitos entre atalhos do app e comandos LaTeX são bloqueados com opções diretas para **alterar o outro atalho em conflito**, **trocar os dois** ou **usar aqui e limpar o outro**. O app reconhece e protege os atalhos do sistema operacional (Linux/GNOME e Windows) e exibe a lista de referência.
- **Busca no projeto no padrão Code OSS.** `Ctrl+Shift+F` agora captura automaticamente a palavra sob o cursor quando não há seleção; o buscador encontra todas as ocorrências na mesma linha (sem parar na primeira), ganhou opção de **Palavra inteira (`Alt+W`)** além de **Maiúsculas (`Alt+C`)** e **Regex (`Alt+R`)**, navegação por `F4` / `Shift+F4` e setas/`Enter`, e seleção de todas as ocorrências no arquivo com `Ctrl+Shift+L`.
- **Painel de prompt de IA redimensionável.** Nova alça horizontal na borda superior do painel do agente de IA (`#as-divisor`) para aumentar ou diminuir a altura arrastando (duplo clique volta à altura automática).
- **Caixa de Cartão de revisão arrastável em toda área livre.** Clicar em qualquer parte sem botões, menus ou campos da caixinha do cartão de revisão muda o cursor para arrastar (`grab`/`grabbing`) e move a caixa livremente.
- **Barra de Buscar e Substituir redesenhada.** Visual mais limpo e compacto no tema do app, com botões de seta (`↑` / `↓`) para anterior e próximo e filtros em pílula.
- **Correção do bug de compilação infinita.** Serialização do ciclo de compilação em `compilacao.py` (`_run_lock`), marcação de geração em todos os eventos e descarte de eventos de gerações antigas em `app.js`, impedindo que compilações interrompidas por uma nova edição deixem o indicador travado em "compilando".

## 5.1 — 2026-12-02

Visual de fichas físicas 3D integrado ao tema, fallback automático em conflitos de modelo de IA e painel de novidades organizado por série.

- **Dicionário Pessoal abre direto para leitura dentro do app.** Removido o botão *Ver entradas* da tela inicial; clicar em **Abrir** no Dicionário Pessoal abre o PDF diretamente dentro do PhysicsTEX com todas as ferramentas de revisão (Caneta, Marca-texto, Texto, Nota, `?`, Apagar e Perguntar ao agente), ocultando a ferramenta **Traduzir**.
- **Abertura na tela inicial (Home) por padrão.** Ao abrir o PhysicsTEX normalmente, ele agora começa pela tela inicial (com acesso direto a *Projetos*, *Leituras*, *Cartões de revisão* e *Dicionário Pessoal*); quem preferir abrir direto no último projeto pode mudar em Configurações → Geral.
- **Upgrade visual dos Cartões de revisão + 100% integrado ao tema.** Na aba `Cartões de revisão` da tela inicial, cada pasta (`Cartões de revisão - <nome do projeto>`) aparece como um cartão limpo em pilha sutil (sem texto interno nem tela intermediária — basta clicar para abrir direto os cartões); ao estudar, a janela exibe cabeçalho único com botão de fechar (`×`) e virada 3D sem sobreposição no WebKitGTK entre a capa e o verso LaTeX em KaTeX, acompanhando automaticamente todas as cores do tema visual escolhido nas Configurações.
- **Seletor de modelos de IA menos ambíguo + fallback automático para o Padrão.** O botão de modelo indica explicitamente a qual agente pertence (`Claude: …`, `Antigravity: …`, `Codex: …`) e o menu exibe o cabeçalho do agente ativo. Em caso de conflito ou incompatibilidade com o modelo/esforço selecionado (no painel, `?`, `Traduzir` ou `Cartões de revisão`), o app troca automaticamente para o **Padrão** do agente, grava a correção e exibe um aviso.
- **Janela de Novidades com resumo da série inteira e correções agrupadas.** O resumo da versão mantém os destaques principais da série `5.x` inteira e agrupa ajustes e correções em um bloco recolhível **Correções e ajustes**.

## 5.0 — 2026-12-02

Cartões de revisão a partir do código LaTeX dos seus projetos.

- **Ferramenta `Cartão` na revisão de projetos LaTeX (seleção retangular → código LaTeX da fonte).** Na tela de revisão de projetos, arraste um retângulo sobre qualquer fórmula, teorema, demonstração ou parágrafo do PDF (como um recorte de tela): o PhysicsTEX mapeia a região via SyncTeX, extrai o código LaTeX real da fonte `.tex` (expandindo automaticamente ambientes como `equation`, `align`, `theorem`, `proof`, `\[...\]` e trazendo as macros do preâmbulo) e abre a caixinha para definir a frase de capa (sem resposta).
- **Capa manual ou gerada por IA em segundo plano (com escolha de agente e modelo).** Escreva a frase de capa manualmente ou clique em **Gerar título com IA** escolhendo Claude, Antigravity ou Codex (e modelo/esforço): o cartão some da tela na hora para você continuar selecionando vários trechos em sequência enquanto a IA gera a frase de resumo em segundo plano e salva automaticamente.
- **Aba `Cartões de revisão` na página inicial agrupada em pastas por projeto.** Na tela inicial, ao lado de *Projetos* e *Leituras*, a nova aba agrupa os cartões em pastas nomeadas **`Cartões de revisão - <nome do projeto>`**, com acesso rápido para **Estudar** e **Abrir**.

## 4.1 — 2026-12-02

Novas ferramentas de estudo/revisão e correções após a 4.0.

- **Rolagem do PDF pelas setas (`↑`/`↓`) sem travar nem dar saltos.** Corrigido um conflito na sincronia de rolagem do visor (`visor.js`): os `requestAnimationFrame` pendentes de uma tecla anterior não eram cancelados e puxavam a tela de volta para a posição antiga durante a repetição rápida das setas. Agora a sincronia do WebKit é cancelável e só roda quando a rolagem sossega, e o alvo do teclado respeita os limites do documento e limpa ao usar a roda do mouse ou clicar.
- **Setas na barra de abas quando há muitos arquivos abertos.** Quando a janela está estreita (por exemplo, com a tela dividida) e a lista de arquivos abertos não cabe inteira na barra de abas, aparecem setas `‹` / `›` nas pontas para rolar as abas, no mesmo estilo da barra de comandos.
- **Sair das sugestões do editor apertando qualquer seta duas vezes.** Com o menu de autocompletar aberto no código, apertar duas vezes seguidas qualquer seta (`↑`, `↓`, `←` ou `→`, em até 400 ms) fecha a recomendação e move o cursor nessa direção; toques pausados em `↑`/`↓` continuam navegando pelas sugestões.
- **Mudanças do agente destacadas só no trecho alterado (em vez do parágrafo inteiro).** Quando um agente de IA modifica um parágrafo ou linha longa, o bloco antigo e o novo continuam aparecendo lado a lado para dar contexto, mas o destaque em vermelho e verde marca **exatamente** as palavras/símbolos removidos ou acrescentados (linhas inteiramente novas ou apagadas continuam marcadas por completo).
- **Revisão encerrada automaticamente após aceitar e fechar o painel do agente.** Depois de enviar marcas de revisão para o agente de IA, assim que ele termina, você aceita as mudanças no código e fecha o painel da IA (em qualquer ordem), a aba e a cópia de revisão são fechadas automaticamente. Se você recusar alguma mudança, a revisão continua aberta.
- **Nova revisão abre na mesma página do PDF principal.** Ao criar uma revisão, o PDF de revisão abre na mesma posição de rolagem e zoom em que o PDF compilado (`main.pdf`) estava, em vez de voltar para a página 1.
- **Clicar em marca-texto ou texto escrito para trocar cor, comentar, alterar ou apagar (e mais cores).** Agora basta clicar em qualquer marcação de marca-texto ou texto escrito na revisão (com ou sem ferramenta selecionada) para abrir uma barrinha flutuante com 8 opções de cor, botão de apagar e, no marca-texto, botão para **adicionar ou editar um comentário** (que aparece como um selo discreto na marca, já vai preenchido ao enviar para o agente de IA e é salvo na anotação do PDF exportado); no texto escrito, o botão de lápis (ou duplo clique) edita direto. As paletas de caneta, marca-texto e texto passaram de 4 para 8 cores.
- **Cor original da marcação preservada em "Revisar com o agente".** Na janela de envio das marcas para a IA (e no modo leitura), cada trecho destacado e o selo `M#` exibem a cor exata usada na marcação (vermelho, verde, azul, rosa, lilás, etc.), em vez de mostrar tudo sempre em amarelo.
- **Ferramenta `?` (pergunta rápida ao agente em post-it).** Disponível tanto na revisão de projetos LaTeX quanto no modo leitura de PDF: clique em `?`, arraste para selecionar um trecho (ou selecione o texto antes e clique em `?`, ou apenas clique em um ponto), escolha o agente e o modelo/esforço direto na caixinha (Claude, Antigravity ou Codex), escreva sua dúvida e o agente responde de forma direta em um post-it azul-celeste distinto dos post-its manuais amarelos (com suporte a fórmulas LaTeX e edição/exclusão).
- **Ferramenta de Tradução (exclusiva do modo de leitura de PDF) + Dicionário Pessoal em PDF.** Na leitura de PDF, a ferramenta **Traduzir** (não exibida na revisão de projetos LaTeX) permite passar sobre um trecho em inglês com destaque visual distinto do marca-texto (tom índigo + sublinhado tracejado + ícone `文A`), escolher o agente/modelo na caixinha de confirmação e clicar em **OK** para exibir **somente a tradução** logo abaixo do trecho. Ao mesmo tempo, o trecho, a tradução, a explicação de vocabulário, a análise gramatical e dicas de leitura em inglês são salvos automaticamente no **Dicionário Pessoal** (acessível na página inicial, com arquivo PDF gerado automaticamente e janela de busca/gerenciamento).

## 4.0 — 2026-11-30

Suporte nativo ao Windows.

- **Versão nativa para Windows (Edge WebView2).** Janela nativa em `pywebview` + Edge WebView2 (`janela_win.py`), camada de plataforma (`plataforma.py`), entrada `physicstex.pyw`, instalador/desinstalador em PowerShell (`instalar.ps1` / `desinstalar.ps1` com `winget` e MiKTeX), ícone `.ico` do gato de Schrödinger (barra de título, barra de tarefas e Menu Iniciar), instância única via IPC sem trava do WebView2, recarga de `PATH` após instalações via `winget`, e ajuste do escopo do Google Drive (`scope=drive`) para enxergar projetos colocados manualmente em `PhysicsTEX/`.

## 3.15 — em teste

Revisão mais direta, dúvidas respondidas pelo agente e instalação dos agentes sem tropeços.

- **Marcar um texto já selecionado.** Na revisão (e no modo leitura), selecione um trecho do PDF e clique em **Marca-texto**: o trecho fica marcado na hora, sem precisar escolher a ferramenta antes.
- **"Revisar com o agente" mais legível.** Cada marca mostra o trecho marcado grande e em destaque; saíram as informações técnicas (tipo da marca, página, arquivo e linha).
- **Dúvidas e pedidos de alteração na mesma revisão.** Cada marca é um **pedido de alteração** (o agente muda o .tex) ou uma **dúvida** (ele só responde, sem mexer no código). O tipo vem do que você escreveu (uma pergunta vira dúvida) e dá para trocar na própria janela. As respostas ficam na marca: um selo **M** na margem do PDF abre o balão com a resposta, com as fórmulas desenhadas.
- **A revisão fecha sozinha** quando o agente termina: o PDF volta ao compilado, já com as correções; a aba Revisão continua lá, com as marcas e as respostas.
- **Instalar o agente no meio do caminho.** Se o agente escolhido ainda não estiver instalado ou conectado, o pedido fica guardado e segue sozinho assim que ele estiver pronto (sem clicar de novo). O terminal da instalação e do login fecha sozinho quando dá certo (e fica aberto, com o erro, quando não dá).
- **Rolagem do PDF mais confiável.** Toda rolagem feita pelo app (setas, Page Up/Down, abrir na posição salva, ir para uma página, zoom) força a tela a se atualizar; clicar no PDF com uma ferramenta da revisão dá o foco a ele. Corrige marcas da caneta e do marca-texto que caíam linhas abaixo do clique.

## 3.14 — 2026-11-29

Cartões de estudo: as dúvidas do modo leitura viram revisão espaçada.

- **Cartões de estudo.** Cada dúvida respondida no modo leitura vira um cartão: na frente, o trecho que você marcou (com o recorte do PDF) ou a sua pergunta; no verso, a resposta do agente, com as fórmulas desenhadas. Na tela inicial, **Revisar cartões** (com quantos há para hoje); também pela lupa ou com o botão direito num livro da aba Leituras (só os cartões daquele PDF). Tente lembrar, **Mostrar resposta** (Espaço) e diga como foi: **Não lembrei**, **Difícil** ou **Lembrei** (teclas 1, 2, 3). O app agenda a volta de cada cartão (repetição espaçada): o que você lembra bem volta em dias ou semanas; o que esquece volta ainda na mesma sessão e no dia seguinte. Cada botão mostra quando o cartão volta. **Ver no PDF** abre o livro na página do trecho; **Tirar dos cartões** tira só da revisão (a marca e a resposta continuam no PDF).

## 3.13 — 2026-11-29

Minhas equações e histórico automático.

- **Minhas equações.** Botão direito em cima de uma equação → **Salvar em Minhas equações…**: dê um nome e um assunto, e a equação fica salva para todos os projetos. Com um trecho selecionado (o ambiente inteiro, só o `\begin{equation}`, parte dele ou com texto em volta), o app pega só a parte que é equação: `\begin`/`\end`, `$`, `\[`, `\label` e o texto ficam de fora. Uma equação com erro (chave faltando, comando desconhecido) não pode ser salva: a janela mostra o erro na hora. A **lupa** (Ctrl+Shift+P) acha pelo nome, pelo assunto ou pelo LaTeX, com a equação desenhada, e Enter insere (dentro de uma fórmula, só o LaTeX; fora, um `equation`). Marque **Também na barra de comandos** para ela virar um comando (Universais, um assunto ou Deste projeto). Lupa → **Minhas equações** mostra todas por assunto, para inserir, pôr na barra, editar ou remover.
- **Histórico automático, sem git.** A cada compilação que dá certo, o PhysicsTEX guarda uma cópia leve dos arquivos de texto do projeto, fora da pasta dele (não vai para a nuvem nem para o git; uma versão igual à anterior não é gravada). Lupa → **Histórico do projeto**, ou botão direito no código → **Histórico deste arquivo**: as versões por dia, o que cada uma tem de diferente do arquivo de agora (vermelho e verde) e **Restaurar este arquivo** ou **Restaurar tudo desta versão**. Antes de restaurar, o estado de agora também é guardado. Fica tudo dos últimos 2 dias e, antes disso, uma versão por dia, por 120 dias. Desliga em Configurações → Compilação.
- **Botão direito no código mais certeiro.** Ele leva o cursor até onde você clicou (dentro de uma seleção, ela continua valendo). Com um trecho selecionado, o menu mostra só o que age sobre ele (recortar, copiar, comentar, buscar no projeto e, se for uma equação, salvar em Minhas equações); sem seleção, o que age no cursor (colar como tabela, citar, histórico do arquivo). "Colar como tabela" e "Citar" não aparecem mais com texto selecionado.

## 3.12 — 2026-11-28

Transcrever scans (PDF escaneado ou fotos de caderno) direto para um novo projeto LaTeX com um agente de IA.

- **Transcrever scan na tela inicial (e na lupa `Ctrl+Shift+P`).** Adicione um PDF escaneado ou um grupo de fotos (escolhendo arquivos ou arrastando para a janela), escolha o agente de IA (**Claude**, **Antigravity** ou **Codex**), o modelo LaTeX (qualquer um dos 12 modelos ou *deixar o agente escolher*) e o estilo da transcrição:
  - **Fiel ao original** (preserva texto, notação e passagens matemáticas);
  - **Fiel, conectando melhor os argumentos** (mantém a ordem das ideias melhorando transições e clareza);
  - **No estilo de outro projeto seu** (lê uma amostra de um projeto existente do PhysicsTEX para seguir linguagem, macros e notação);
  - **Reescrever em estilo didático, técnico/conciso ou explicador passo a passo**;
  - além de instruções extras opcionais.
- **Vira um projeto completo automaticamente.** As páginas do PDF são convertidas em PNG (150 DPI via `pdftoppm`) ou as fotos são organizadas em `.physicstex/scan/` dentro do novo projeto, o projeto abre no editor e o agente escolhido já começa a transcrever com as mudanças em verde/vermelho (Aceitar/Recusar).

## 3.11 — 2026-11-28

Sumário clicável do PDF, colar planilha/CSV como tabela LaTeX, estatísticas e contagem de palavras, envolver seleção com `$`/negrito/itálico e seletor de versões no `latexdiff`.

- **Sumário clicável do PDF (capítulos e seções).** Em livros e artigos com marcadores internos (`getOutline`), um botão discreto na barra do PDF (e na lupa `Ctrl+Shift+P`) abre o sumário com filtro de busca — clicar leva direto ao capítulo, com `Alt+←` para voltar.
- **Colar planilha ou CSV como tabela LaTeX.** Pela lupa (`Ctrl+Shift+P`) ou botão direito no editor → **Colar como tabela LaTeX…**: detecta automaticamente Tab (Calc/Excel/Google Planilhas), vírgula ou `;`, alinha colunas numéricas à direita, preserva fórmulas entre `$…$`, escapa caracteres especiais e gera `table` + `tabular` com `booktabs` (ou `\hline`) e prévia ao vivo.
- **Estatísticas e contagem de palavras.** Pela lupa (`Ctrl+Shift+P`) → **Estatísticas e contagem de palavras**: mostra palavras do texto real (ignorando comandos, comentários e fórmulas), caracteres, tempo estimado de leitura, equações, figuras, tabelas, citações e seções — tanto do arquivo aberto quanto do documento inteiro (seguindo `\input`/`\include`).
- **Envolver seleção com `$`, `(`, `[`, `{`, `"`, negrito e itálico.** Selecionar uma expressão num `.tex` e apertar `$`, `(`, `[`, `{` ou `"` envolve o trecho automaticamente em vez de apagá-lo; `Ctrl+Alt+B` envolve em `\textbf{…}` e `Ctrl+Alt+I` em `\emph{…}` (também disponíveis na lupa).
- **Escolher a versão no `latexdiff`.** Ao chamar **Comparar versões**, um seletor lista os últimos commits do Git e os outros arquivos `.tex` do projeto para escolher contra qual versão gerar `<documento>-diff.pdf`.

## 3.10 — 2026-11-28

Busca no PDF, abertura instantânea de livros grandes, prévia `physics` completa, INSPIRE-HEP/ISBN, `-shell-escape` por projeto, `latexdiff` e vigia por `inotify`.

- **Busca de texto dentro do PDF (`Ctrl+F`).** Com o PDF em foco (no editor, na Revisão ou no Modo Leitura), `Ctrl+F` abre uma barra discreta no canto superior direito do visor: busca em todas as páginas sem travar a interface, ignora acentos e maiúsculas, destaca todas as ocorrências no PDF e navega com `Enter` / `Shift+Enter` (`Esc` fecha). Se houver texto selecionado no PDF, ele já vai preenchido.
- **Abertura instantânea de PDFs grandes.** O visor carrega só a primeira página ao abrir e busca as demais sob demanda conforme você rola ou pesquisa — livros de 500–1000 páginas abrem na hora e usam menos memória.
- **Prévia de fórmulas mais completa para o pacote `physics`.** Agora entende derivadas com ordem opcional e 1, 2 ou 3 argumentos (`\dv[2]{y}{x}`, `\dv{x}`, `\pdv{f}{x}{y}`, `\fdv{F}{g}`), diferenciais `\dd[3]{x}`, além de `\braket` (1, 2 ou 3 argumentos), `\ketbra`, `\expval`/`\ev` com estado (`\expval{A}{\psi}`) e `\flatfrac`.
- **Citar também por INSPIRE-HEP e ISBN.** Além de DOI e arXiv, a lupa (`Ctrl+Shift+P`) e o menu de contexto aceitam links/IDs do **INSPIRE-HEP** (`inspirehep.net/literature/…`, `inspire:…`) e **ISBN-10 / ISBN-13** de livros (com verificação de dígito e busca via OpenLibrary), evitando duplicatas no `.bib`.
- **`-shell-escape` controlado por projeto.** Em Configurações → Compilação, cada projeto pode ligar `-shell-escape` individualmente (desligado por padrão, com aviso de segurança) — útil para `minted`, `svg` e `tikz` com `externalize`.
- **Comparar versões com `latexdiff`.** Na lupa (`Ctrl+Shift+P`), "Comparar versões (PDF com diferenças / latexdiff)" gera `<documento>-diff.pdf` comparando o `.tex` atual com o último commit do Git, com os temporários isolados em `~/.cache/physicstex/diffs/`.
- **Vigia de arquivos via `inotify` do Linux.** Substitui a varredura contínua (`os.walk`) a cada 1,5 s por eventos nativos do kernel (`physicstex/vigia.py`), mantendo ~0% de CPU em repouso e reagindo imediatamente a mudanças externas (com recuo automático se o limite de watches for atingido).
- **Pacote para envio mais completo.** Agora encontra arquivos `.bib` declarados em qualquer `.tex` incluído (como `preambulo.tex`) e no `.bcf`, não apenas no arquivo raiz.
- **Polimento visual (3.10).** Abas em formato *pill* suave com indicador discreto na base, itens da árvore lateral respirados com marcação no arquivo aberto, *fade* suave nas bordas da barra de comandos, sombras multicamada de papel nas páginas do PDF, acabamento das capas na tela inicial, vidro fosco (`backdrop-filter`) nos elementos flutuantes e barras de rolagem finas.
- **Segurança e robustez contra arquivos e pastas problemáticos.** A verificação de caminhos resolve symlinks antes de liberar leitura/escrita; links simbólicos circulares de pastas (`ln -s . loop`) não entram em recursão na árvore; pastas com milhares de itens paginam a exibição em blocos de 400; arquivos `.tex` que começam com hífen (`-nome.tex`) compilam sem ser confundidos com flags; PDFs corrompidos/truncados ou com senha mostram aviso claro em português; e há limite de tamanho para binários (250 MB) e uploads (100 MB) para evitar picos de memória.

## 3.9 — 2026-11-28

Prévia das fórmulas, nada perdido sem salvar, citar por DOI ou arXiv e o pacote para enviar.

- **Prévia da fórmula enquanto você digita.** Com o cursor dentro de uma fórmula (`$…$`, `\(…\)`, `\[ … \]`, `$$…$$` ou um ambiente como `equation`, `align`, `gather`, `multline`), um balão acima dela mostra a fórmula desenhada. Ele já entende os seus `\newcommand` e `\DeclareMathOperator` e os comandos mais usados do pacote `physics` (`\dv`, `\pdv`, `\ket`, `\expval`…). Um erro aparece na hora, em português ("Um argumento ficou sem fechar a chave"), sem precisar compilar. Dá para desligar em Configurações → Editor → Prévia das fórmulas.
- **Citar por DOI ou arXiv.** Cole o DOI (`10.1103/PhysRev.47.777`), o número do arXiv (`1706.03762`) ou o link do artigo na **lupa** (Ctrl+Shift+P) e escolha "Citar este artigo"; ou botão direito no código → **Citar por DOI ou arXiv**. O PhysicsTEX busca a referência completa no doi.org, grava no `.bib` que o documento usa (com uma chave legível, como `einstein1935`) e põe o `\cite{…}` no cursor; dentro de um `\cite{` já aberto, só acrescenta a chave. Um artigo que já está no `.bib` não é repetido. Precisa de internet, e só o identificador do artigo é enviado.
- **Pacote para enviar.** Um botão discreto na barra do PDF (ou "Preparar para enviar" na lupa) monta `<documento>-para-envio.zip` na pasta do projeto, só com o que o documento usa: os `.tex` incluídos, as figuras, os `.sty`/`.cls` do projeto, os `.bib` e o `.bbl` (a bibliografia já pronta, que o arXiv pede). Figuras que sobraram, rascunhos e arquivos temporários ficam de fora. A lista vem da própria compilação, então ela precisa ter rodado antes.
- **Tela inicial com projetos e leituras separados**, em duas abas (**Projetos** e **Leituras**, cada uma com a quantidade). A aba escolhida fica lembrada, a busca procura na aba aberta, e Continuar segue mostrando o último aberto, seja projeto ou leitura.
- **Tutorial** com os passos novos: a prévia das fórmulas e a recuperação, o botão do pacote e a lupa (com a citação por DOI).
- **Nada se perde se o app ou o computador cair.** O texto ainda não salvo é guardado sozinho numa cópia à parte, poucos segundos depois de cada mudança (o seu arquivo só muda quando você salva). Ao abrir o projeto de novo depois de uma queda, o PhysicsTEX mostra o que ficou sem salvar e oferece **Recuperar**: os arquivos abrem com as alterações, para conferir e salvar com Ctrl+S. Salvar ou descartar apaga a cópia.

## 3.8 — 2026-11-28

Atalhos e comandos.

- **Atalhos de teclado nos comandos.** Botão direito num comando da barra → **Definir atalho**: aperte a combinação (com Ctrl ou Alt) e, com o cursor num arquivo .tex, ela insere o comando ali. Uma combinação só é aceita se não for de outra coisa: dos atalhos do PhysicsTEX, do editor (lidos do próprio editor), do sistema (como Ctrl+Alt+T, do terminal do GNOME) ou de outro comando; a janela diz com quem colide. O AltGr (que escreve ª, º, ° no teclado brasileiro) nunca vira atalho. O atalho aparece no botão, no balão e em Configurações → Atalhos → Seus comandos.
- **Comandos deste projeto.** A barra tem um terceiro grupo, depois dos comuns e dos do tipo de física: os comandos só deste projeto. Eles ficam num arquivo oculto dentro da pasta (`.physicstex-comandos.json`), então vão junto para a nuvem e para o git e aparecem no outro computador. Novo: botão direito numa parte vazia da barra → Novo comando deste projeto, ou "Só deste projeto" ao editar um comando.
- **Os seus `\newcommand` viram comandos.** O app lê os `\newcommand`, `\DeclareMathOperator` e `\NewDocumentCommand` do projeto (por exemplo, do `configuracoes/comandos.tex`) e os põe no grupo do projeto, com um lugar para cada argumento; os de layout (cabeçalho, nomes) ficam de fora. "Esconder da barra" tira um deles; um atalho num deles o transforma num comando guardado.
- **Atalhos de várias letras:** depois do Ctrl ou do Alt, até 3 letras ou números. Para gravar, aperte as teclas uma de cada vez (não precisa ser junto); para usar, segure Ctrl ou Alt o tempo todo e aperte as letras na mesma ordem (soltou no meio, a letra é escrita normalmente). Um atalho não pode ser o começo de outro.
- **Vários assuntos por projeto (ou nenhum).** O botão **Assuntos** (à esquerda da barra) deixa marcar quantos tipos de física quiser, Mecânica Quântica e Física Estatística juntas, por exemplo, ou nenhum; a barra mostra os comandos de todos os marcados.
- **Os três grupos da barra, à sua escolha.** O botão de tipo (à esquerda da barra) abre um painel: liga e desliga **Universais** (todos os projetos), **Do assunto** (o tipo de física) e **Deste projeto**, em qualquer combinação, e escolhe o assunto do projeto, com quantos comandos cada um tem.
- **Configurações → Comandos refeita:** os três grupos em abas (Universais, Por assunto, Deste projeto), cada comando numa linha com o código, o atalho (um clique define ou troca) e as ações; os seus `\newcommand` aparecem separados, e os escondidos podem voltar.
- **Botão da busca:** a lupa ao lado do Σ, no canto de cima, abre a busca de comandos e símbolos.
- **Buscar e substituir (Ctrl+F / Ctrl+H)** maior e em português.
- **Revisão:** o botão "Clicável" agora se chama **Corrigir manualmente**.
- **Busca geral (Ctrl+Shift+P).** Uma caixa só para comandos (de todos os tipos, os comuns e os do projeto), mais de 170 símbolos matemáticos desenhados (letras gregas, operadores, relações, setas, acentos, conjuntos, delimitadores) e as ações do app. Procura no nome, na descrição, no código LaTeX e em palavras-chave em português e inglês, então acha mesmo sem lembrar o nome: "integral dupla", "seta", "menor ou igual", "equação numerada". Enter insere no cursor ou faz a ação.

## 3.7 — 2026-11-28

A versão da segurança dos arquivos: a nuvem sincroniza nos dois sentidos sem nunca sobrescrever o que mudou dos dois lados.

- **A nuvem continua ligada mesmo com a pasta movida ou renomeada:** os destinos e o estado da última sincronização ficam também dentro do projeto (`.physicstex/nuvem.json`, que nunca vai para a nuvem nem para o git).
- **Programa instalado, mas quebrado:** as Dependências mostram "instalado, mas não funciona" quando falta uma biblioteca (no Arch, depois de uma atualização do sistema pela metade) e oferecem atualizar o sistema, em vez de dizer que está tudo instalado.
- **Comandos: os básicos primeiro.** A barra começa pelos comuns a todos os tipos (eq + label, eq*, align, figura, tabela, seções…) e só depois vêm os do tipo de física.
- **Modo leitura: "Perguntar ao agente".** O botão não leva mais o nome de um agente fixo: o diálogo começa pela escolha (Claude, Antigravity ou Codex), e o botão final mostra quem vai responder.
- **Sincronização segura, sem perder arquivos.** O Google Drive, o OneDrive e o Dropbox passam a sincronizar como o GitHub: o app guarda como cada arquivo estava na última sincronização e sabe quem mudou o quê. O que mudou só aqui vai; o que mudou só lá vem, sozinho, inclusive ao abrir o projeto (antes, abrir um projeto desatualizado num segundo computador e salvar sobrescrevia na nuvem a versão mais nova). O que mudou **dos dois lados** não é tocado: o app avisa, o painel da nuvem mostra "Comparar e escolher", e uma tela mostra as duas versões lado a lado, linha por linha, para escolher a daqui, a de lá ou **as duas** (a de lá fica ao lado, com "(nuvem)" no nome). Nada se perde: o que é sobrescrito ou apagado lá vai para `PhysicsTEX/.versoes` no próprio serviço, e o que é substituído aqui vai para `~/.local/share/physicstex/recuperacao`. O primeiro envio também não apaga o que já estava lá. No GitHub, quando os dois computadores mexem nas mesmas linhas, a mesma tela de comparação substitui o "resolva no terminal".
- **Fechar o painel dos agentes:** um × no canto, depois de "Nova conversa" (antes, só o Esc ou o ✦ de novo).
- **Respostas dos agentes legíveis** (Claude, Codex e Antigravity): as fórmulas ($…$, $$…$$) saem desenhadas também no projeto (antes, só no modo leitura); o que está entre crases continua como código. As linhas ficam com no máximo ~80 caracteres, com mais espaço entre parágrafos e itens, e uma lista que começa no 5 continua do 5.
- **Problemas → "Verificar de novo":** compila do zero e confere de novo as dependências. Depois de instalar algo, o Ctrl+S não bastava: com os arquivos iguais, o latexmk só repetia o resultado anterior (e os avisos antigos).
- **Modelo e uso no painel dos agentes:** ao lado do nome do agente, o modelo vira um botão que troca ali mesmo (Claude: Padrão, Haiku, Sonnet, Opus, Fable; Codex e Antigravity: os modelos que o próprio programa lista). O Haiku passa a ser o modelo padrão do Claude. Ao lado, um reloginho abre um cartão com o **uso do limite**: no Claude, a sessão de 5 h e a semana (o mesmo do `/usage`), vindos da última resposta, com "Verificar agora" (um pedido mínimo ao Haiku); no Codex, o plano e os limites que ele grava nos registros; no Antigravity, que não informa a cota, a **situação** (conta e modelos).
- **Baixar da nuvem com os quatro serviços sempre à vista:** GitHub, Google Drive, OneDrive e Dropbox aparecem mesmo sem conta conectada. Num serviço ainda não conectado, a própria tela conecta a conta pelo navegador (e instala antes o programa que faltar: o `gh` ou o `rclone`); ao conectar, a lista de projetos daquele serviço aparece ali mesmo.
- **Amostra da fonte no novo projeto:** logo abaixo de "Fonte do documento", um parágrafo com texto e fórmulas na fonte escolhida, como sai no PDF (compilado de verdade e guardado; da segunda vez aparece na hora). Para caber sem rolar, o nome e o lugar do projeto dividem uma linha e a descrição de cada modelo fica numa linha só (inteira ao passar o mouse).

## 3.6 — 2026-11-28

Feita a partir de duas instalações limpas pelo README e do uso de verdade, estudando.

- **Instalar tudo ou só o necessário.** O aviso do início ("Faltam programas para compilar") e o `instalar.sh` do terminal oferecem as duas escolhas lado a lado, com o espaço que cada uma ocupa: **Instalar tudo** (fontes dos modelos, XeLaTeX, LuaLaTeX, biber, corretor e o que a nuvem usa; ~2,7 GB no Arch) ou **Só o necessário** (~670 MB). Os dois usam a mesma lista de pacotes (a do terminal era uma cópia separada, que tinha ficado sem o `biblatex`). Em Configurações → Dependências, "Instalar o que falta" também mostra o tamanho.
- **O TeX instalado agora compila tudo.** Faltava o `biblatex` (os modelos Notas de estudo e Dissertação não compilavam) e o verificador dizia que estava tudo instalado; agora ele é necessário, e o XeLaTeX e o LuaLaTeX são conferidos pelo formato do motor. 20 das 21 fontes da janela de novo projeto (e a Libertinus) ficam nas fontes extras do TeX (~1,8 GB): aparecem com "(instalar)" e o app instala ao escolher.
- **Falta um pacote do TeX? Um botão instala.** Na prévia de um modelo e no painel Problemas, um "File `x.sty' not found" de um pacote conhecido vira "Instalar" (e compila de novo no fim).
- **Uma instalação de cada vez.** Duas instalações juntas davam "unable to lock database"; agora entram numa fila, cada janela mostra só a própria saída, o app espera outro programa que esteja instalando pacotes e desfaz uma trava velha do pacman.
- **Na primeira vez, o nome.** O app pergunta como você se chama (vai na saudação e como autor dos projetos novos), já com o nome do git escrito quando existe.
- **Tutorial novo.** O gato começa pela tela inicial (os botões, a janela de novo projeto com a prévia, Ler um PDF, os projetos, os atalhos) e vai abrindo as telas que explica: o projeto de exemplo, o lado a lado, o painel dos agentes, a estrutura, os problemas, os projetos e a nuvem. As Configurações só são citadas. São uns quatro minutos. O gato escolhe onde ficar pelo tamanho do balão e, sem espaço livre, deixa só o balão; nos painéis, o destaque abrange também o ícone de cima.
- **Ler PDFs grandes sem o app fechar.** Um livro escaneado (513 páginas, ~70 MB de imagem por página) fazia a memória passar de 3 GB ao rolar, e o sistema fechava o PhysicsTEX. Agora cada página solta a imagem assim que é desenhada, desenhos de páginas que saíram da tela são cancelados e ficam menos páginas prontas fora da tela: com o mesmo livro, ~1 GB estável.
- **Antigravity e Codex se instalam pelo app,** como o Claude: "Instalar e entrar" abre um terminal com o instalador oficial de cada um e, em seguida, o login.
- **Configurações mais simples e paradas.** Mudar uma opção não faz mais a tela andar sozinha. Deixaram de ser opções: a fonte do editor (JetBrains Mono), as setas de dobrar (sempre ligadas), as sugestões enquanto digita (sempre) e o Enter aceitar a sugestão (só o Tab aceita). Textos mais claros (largura máxima do texto, Sobre), miniaturas dos temas sem o retângulo da "página".
- **Sépia de verdade:** o papel fica amarelado e o texto continua preto (antes quase nada mudava).
- **Seletor de cores sem rastros** ao arrastar rápido: um desenho por quadro, e só a amostra e a prévia mudam.
- **Página final da revisão e da leitura:** letras gregas e símbolos nas notas (ψ, ℏ, ∂, →, ≤…) não derrubam mais a página; saem como fórmulas.

## 3.5 — 2026-11-27

- **A tela da nuvem.** O botão da nuvem abre uma tela com as contas (**GitHub**, **Google Drive**, **OneDrive** e **Dropbox**) e três passos explicados no topo: conectar uma conta, marcar "Guardar este projeto aqui", e pronto, o envio é automático. O primeiro envio mostra a lista de arquivos na própria tela. Com o projeto já guardado num serviço, o mesmo botão abre o painel lateral, agora curto (situação, destinos, Enviar agora, Trazer, envio automático e histórico, com "Contas e destinos…" para voltar à tela).
- **OneDrive e Dropbox**, além do GitHub e do Google Drive. Como no Drive, uma cópia da pasta com o PDF em `PhysicsTEX/<projeto>`, e o que é apagado aqui vai para a lixeira de lá.
- **Entrar sem terminal.** Conectar abre a página do serviço no navegador; você autoriza e o PhysicsTEX percebe sozinho. No GitHub, o código de uso único aparece na tela, com "Copiar o código e abrir o GitHub". Cancelar ou recusar não deixa nada configurado pela metade. Serviços criados pelo app podem ser desconectados; os que você configurou no rclone continuam aparecendo e podem receber projetos.
- **Erros de conexão claros:** o erro fica escrito no cartão do serviço (com “Tentar de novo”), em português para os casos conhecidos (aprovação do administrador, autorização recusada, OneDrive sem unidade). O OneDrive pede só as permissões de arquivos (sem a de ler os sites SharePoint da instituição, que contas de universidade e de empresa costumam bloquear). Quando a conta tem mais de uma unidade, o OneDrive conecta na principal (e, se uma unidade não abre, tenta a próxima). Se a conta nunca usou o OneDrive (a Microsoft só o cria quando ele é aberto), o app abre o OneDrive no navegador e continua sozinho quando ele fica pronto, sem pedir login de novo.
- **Google Drive com ID próprio.** O rclone avisa que o acesso compartilhado dele ao Google Drive está sendo desativado em 2026. A tela da nuvem mostra o aviso e um passo a passo para conectar o Drive com um ID próprio do Google.
- **Resolver os avisos com o agente:** no painel Problemas, sem erros mas com avisos, o botão vira “Resolver os avisos com o …”. O agente corrige o que for do código e só explica os avisos que dependem de você (por exemplo, a bibliografia vazia porque ainda não há citações).
- **Borracha.** O Apagar da revisão e da leitura virou uma borracha (com cursor de borracha): um toque apaga a marca inteira; passando por cima, apaga o que ela tocar, e num traço de caneta só o pedaço por onde passou. Uma passada inteira é um Ctrl+Z só.
- **PDFs escaneados no modo leitura:** livros escaneados (como o Messiah) abriam com todas as páginas pretas. O pdf.js do app não tinha os decodificadores das imagens de livros escaneados (CCITT e JBIG2) e de JPEG 2000, nem as tabelas de fontes que PDFs de editora usam; agora vêm junto (`web/vendor/pdfjs`).
- **A Estrutura não arrasta mais seções:** clicar leva ao lugar e a seta abre e fecha o bloco. O arrastar quase não servia e, quando o mouse escapava para a barra de título, deixava a linha cinza e apagada.
- **Um clique basta.** Na janela de verdade, um clique em que a mão mexia 2 ou 3 pixels virava um "arrastar" e não clicava: abrir e fechar pastas da árvore e blocos da Estrutura, trocar de aba e usar um comando da barra pediam dois cliques (no primeiro, a linha só ficava cinza). Agora um arrastar curto vale como clique.

## 3.4 — 2026-11-27

- **Ler um PDF (modo leitura).** O PhysicsTEX também é um leitor de PDF. Na tela inicial, **Ler um PDF** (ou arrastar um PDF para ela, ou `physicstex arquivo.pdf`) abre qualquer PDF numa tela só com ele e as ferramentas da revisão: caneta, marca-texto, texto e nota. Sem árvore, abas, editor nem compilação.
- **Perguntar ao agente de IA sobre o que você marcou.** Marca-texto quer dizer "explique este trecho"; uma nota leva a sua pergunta. **Perguntar ao …** mostra as marcas (recorte, página e pergunta; as sem resposta já marcadas), você escolhe o que vai, e o agente responde no painel ao lado do PDF. Cada marca vai com o texto do PDF ali e um **recorte em imagem**, porque o texto extraído embaralha as fórmulas. O agente lê o PDF inteiro (para "pela eq. (2.14)…" ou a notação definida antes), mas **só lê**: o Claude recebe só as ferramentas de leitura, o Antigravity roda com a escrita bloqueada e o Codex no sandbox só leitura.
- **A resposta fica na marca.** Cada marca ganha um selo na margem (M1, M2…; vazado sem resposta, cheio com resposta). Um clique abre a resposta num balão embaixo da marca, com **Perguntar mais** (continua a conversa citando a marca) e apagar. No painel e nos balões as **fórmulas são desenhadas** (KaTeX), e um "M3" numa resposta leva à marca.
- **A conversa é de cada PDF** e continua de uma pergunta para a outra; a página que você está lendo vai junto, e o texto selecionado no PDF também (botão direito → **Perguntar ao … sobre isto**).
- **Tudo fica guardado sozinho**, identificado pelo conteúdo do arquivo: reabrir o mesmo PDF, mesmo renomeado ou movido, traz as marcas, as respostas e o ponto onde você parou. As leituras aparecem na tela inicial junto com os projetos (capa, selo PDF, dúvidas abertas e respondidas) e no "Continuar".
- **Salvar PDF** (ou Ctrl+S) grava "nome — anotado.pdf" ao lado do original (nunca por cima), com as marcas como anotações de PDF e uma página final **Anotações e respostas**, onde as fórmulas das respostas saem como fórmulas.
- **Ajustes:** a barra da revisão fica numa linha só quando falta espaço (as ferramentas mostram só o ícone); com o PDF à esquerda, o divisor ficava na borda da janela; o "ajustar à largura" deixava aparecer uma barra de rolagem horizontal de 1 px; na tela inicial estreita, os botões passam para a linha de baixo em vez de cobrir o título.

## 3.3 — 2026-11-27

- **Antigravity e Codex, além do Claude.** O painel dos agentes de IA (embaixo do código) usa também o **Antigravity** do Google (comando `agy`, modelos Gemini) e o **Codex** da OpenAI (comando `codex`), já instalados e logados no computador, sem chave nem senha guardada no PhysicsTEX. Tudo o que havia para o Claude vale para os três: os passos que ele vai dando, as mudanças em verde e vermelho com Aceitar e Recusar, a conversa que continua de um pedido para o outro, compilar depois e a opção de internet.
- **Um menu no botão ✦** com os três agentes, mostrando se cada um está instalado e conectado; o nome no topo do painel abre o mesmo menu. **Ctrl+K** abre o painel com o agente atual.
- **Trocar de agente onde ele é usado:** embaixo de "Resolver com…" (painel Problemas) e na janela de "Corrigir com…" (Revisão) há um seletor com os três. O nome do agente aparece em cada resposta; ao trocar no meio da conversa, o novo agente recebe um resumo das últimas mensagens (cada um guarda a própria conversa).
- **Configurações → Agentes de IA:** o agente padrão; para cada um, a conta (instalar, entrar, trocar de conta) e o modelo (os do Antigravity e do Codex vêm do próprio programa).
- **Travas de cada agente** (só ler e editar dentro da pasta do projeto): o Claude recebe só as ferramentas de arquivo; o Antigravity roda no modo "aceitar edições" com terminal, conectores e páginas da internet bloqueados e sem acesso fora da pasta; o Codex roda no sandbox dele (escrever só na pasta do projeto, sem rede), sem plugins, apps e navegador.
- O que um agente mudou é achado comparando os arquivos com o disco (o Codex edita por comandos), e os links para arquivos nas respostas viram o nome clicável.

## 3.2 — 2026-11-27

- **Imagens dentro do app.** PNG, JPG, SVG, GIF, WebP e BMP já abriam numa aba; agora também **PDF** (as figuras em PDF, como as do matplotlib, desenhadas pelo pdf.js, todas as páginas) e **EPS** (desenhado pelo Ghostscript, guardado no cache até o arquivo mudar). No código, o mouse sobre um `\includegraphics{…}` mostra a figura num balão (procurada a partir da pasta do arquivo principal, no `\graphicspath` e com ou sem extensão); um clique nela abre numa aba.
- **Clicar no PDF compilado** (o `main.pdf` ao lado do `main.tex`) leva à aba fixa do PDF; se o projeto tiver outro documento, ele passa a ser o principal. PDFs de figuras (inclusive de um `standalone`) abrem como imagem.
- **Resolver com o Claude**, no painel Problemas, quando a compilação tem erros: o Claude recebe cada erro com o arquivo, a linha, o trecho onde o LaTeX parou e a dica, corrige só o necessário (ou diz qual pacote falta instalar) e responde erro por erro. As mudanças aparecem com Aceitar e Recusar, como sempre.
- **Uma engrenagem só.** A da barra de comandos (que leva a Configurações → Comandos) só aparece quando a barra de ícones, que tem a engrenagem das Configurações, está escondida.
- **Configurações:** a fonte do editor é escolhida em cartões, cada um escrito na própria fonte (todas as monoespaçadas instaladas); as caixas de seleção usam as cores do tema; "Automático" e "Sem limite" ficam embaixo da barra de tamanho; textos mais curtos (corretor, tamanhos, visual personalizado); a seção "Claude" virou **Agentes de IA** e a revisão fala em corrigir "com um agente de IA (Claude, Antigravity, Codex)".
- **Comandos comuns:** entram **subseção** e **subsubseção** (com `\label`); derivada parcial, integral definida e somatório saem dos comuns e passam para cada tipo de física.
- **Tela inicial:** "Abrir pasta" virou **Adicionar projeto**, e o "Adicionar vários" saiu dela (continua no painel Projetos).
- **Textos das configurações selecionáveis**, com "Copiar" no botão direito.

## 3.1 — 2026-11-27

- **Estrutura do documento.** Painel novo (ícone na barra, abaixo de Arquivos) com o documento inteiro na ordem do PDF, seguindo os `\input`/`\include`: partes, capítulos, seções, quadros do beamer, figuras e tabelas (com legenda) e equações com rótulo, cada um com número e página da última compilação (lidos do `.aux`). Filtros por tipo, seções recolhíveis e a seção do cursor marcada. Um clique leva ao lugar (e ao PDF, no lado a lado). **Arrastar uma seção** move o texto dela, com tudo o que tem dentro, para antes ou depois de outra, inclusive para outro arquivo; um aviso oferece desfazer. Embaixo: referências quebradas, rótulos repetidos, figuras e tabelas não citadas e rótulos sem uso, cada um levando à linha.
- **Corrigir a revisão com o Claude.** Na barra da revisão, um botão abre a lista de todas as marcas: o recorte do PDF com a marca, o tipo, a página e o arquivo e as linhas no código (pela ligação PDF→código da cópia de revisão), o pedido escrito e um campo para dizer o que fazer nas marcas sem nota. Só vai o que estiver marcado (as sem pedido começam desmarcadas). O Claude recebe também o trecho do PDF em volta de cada marca e responde marca por marca: as corrigidas ficam apagadas na revisão e as que ele não conseguiu, em destaque, com o motivo na próxima vez.
- **Aceitar ou recusar cada mudança do Claude.** Cada trecho mudado tem uma faixa com "Aceitar" e "Recusar" (recusar volta ao texto antigo e salva o arquivo); no painel do Claude, "Aceitar tudo" e "Recusar tudo". Um arquivo que ele mudou e não estava aberto abre sozinho com as mudanças marcadas (o PhysicsTEX guarda como os arquivos estavam antes de cada pedido).
- **Colar imagem vira figura.** Ctrl+V com uma imagem (ou arrastar um arquivo de imagem para o código) abre uma janela com a prévia, o nome do arquivo (sem acentos nem espaços), a legenda, o rótulo, a largura e a escolha entre figura com legenda ou só o `\includegraphics`. A imagem vai para a pasta de imagens do projeto (a que já existir, ou `imagens/`), GIF, WebP e SVG viram PNG, e o `\usepackage{graphicx}` é acrescentado ao preâmbulo se faltar.
- **Configurações → PDF:** opção para desligar a revisão (o botão, a aba e as ferramentas somem; as marcas ficam guardadas).

## 3.0 — 2026-11-27

- **Projetos na nuvem.** Um botão novo na barra de ícones (a nuvem) abre o painel em que cada projeto escolhe para onde vai:
  - **GitHub**, pelo git: usa o repositório que o projeto já tem ou cria um privado na sua conta (pelo GitHub CLI), com um `.gitignore` de LaTeX (o PDF compilado fica de fora, a não ser que você marque). Cada envio vira uma versão ("PhysicsTEX: data · arquivos"). Se o GitHub tiver mudanças de outro computador em outras linhas, elas são trazidas e as daqui reaplicadas por cima; se mexerem nas mesmas linhas, o envio para sem perder nada e explica.
  - **Google Drive** e qualquer outro serviço do rclone (OneDrive, Dropbox, Nextcloud…): uma cópia da pasta (com o PDF, sem os temporários do LaTeX) em `PhysicsTEX/<projeto>`. No Drive, o que você apagar aqui vai para a lixeira de lá; nos outros serviços nada é apagado lá.
  - Nada sai do computador antes de você escolher: o primeiro envio mostra a lista de arquivos (o que mudou, o que é novo).
  - **Envio automático** 2 minutos depois do último Ctrl+S, ao trocar de projeto e ao fechar o PhysicsTEX (este num processo à parte, que termina mesmo com a janela fechada); dá para desligar por projeto. Uma bolinha no botão mostra o estado (enviado, esperando, enviando, erro), e o painel mostra a contagem regressiva e o histórico.
  - **Trazer da nuvem**: traz o que mudou em outro computador. No GitHub isso acontece sozinho ao abrir o projeto, se não houver mudanças daqui por enviar (o PDF compilado não conta); se houver, ele avisa.
  - **Baixar da nuvem**, na tela inicial: lista os seus repositórios do GitHub e os projetos guardados no Drive, baixa numa pasta à sua escolha e abre, já com a nuvem ligada.
  - Configurações → Nuvem: a conta do GitHub (entrar ou trocar) e os serviços do rclone (conectar o Google Drive ou outro). Os logins são os do `gh` e do `rclone`; o PhysicsTEX não guarda senha.
  - Dependências: git, GitHub CLI e rclone (opcionais).
- **PDF:** as páginas não ficam mais brancas "do nada" (o desenho saiu da placa de vídeo, que podia descartá-lo, e uma página visível que perder o desenho é refeita sozinha); os links (\ref, \cite, sumário) respondem sempre, mesmo logo depois de rolar ou compilar; o "Voltar à p. N" fica na barra do PDF, ao lado de "Página inteira", e some depois de 1 minuto (Alt+← continua valendo).
- **Tutorial:** um passo novo mostra o botão da nuvem.

## 2.3 — 2026-11-27

- **Visuais personalizados com nome.** "Criar visual personalizado" (Configurações → Aparência) abre o seletor de cores; ao salvar, uma janela pede o nome (com a sugestão "Visual personalizado #N" já escrita e selecionada) e o modo, **escuro** ou **claro**, explicando onde ele vai aparecer (e avisando se o tema de base é do outro modo, porque as barras seguem a base). Dá para ter vários: cada um vira um cartão na lista do seu modo, com lápis (editar cores, nome e modo) e lixeira. "Voltar às cores" volta ao seletor sem perder nada. O tema personalizado único das versões anteriores vira o "Visual personalizado #1", no mesmo lugar.
- **Claude: a versão antiga em vermelho.** O trecho que o Claude mudou aparece como num diff: as linhas antigas em vermelho logo acima das novas em verde. O vermelho não é editável, não tem número de linha e não vai para o arquivo; a comparação é com o texto de antes da primeira mudança dele (várias edições seguidas no mesmo lugar mostram um diff só). Digitar, apagar, colar ou Ctrl+Z apaga as marcas.
- **Esc** fecha qualquer janela como "Cancelar" (antes algumas ficavam esperando uma resposta que não vinha).

## 2.2 — 2026-11-27

- **Claude dentro do editor.** O botão ✦ no canto das abas (ou Ctrl+K) abre, embaixo do código, um campo para pedir mudanças nos arquivos do projeto. O arquivo aberto, a linha do cursor e o trecho selecionado (no código ou no PDF) vão junto. Quem trabalha é o Claude Code instalado no computador, com a conta do usuário: o PhysicsTEX não tem login próprio nem guarda chave; sem conta, o painel abre um terminal com `claude auth login` (e, sem o Claude Code, com o instalador oficial).
  - O painel mostra ao vivo o que ele lê e edita e a resposta enquanto ela chega; o botão de enviar vira **Parar**.
  - Enquanto ele trabalha, o editor fica só para leitura (os arquivos são salvos antes). Cada arquivo editado é recarregado trocando só o trecho mudado (o cursor e a rolagem ficam), as linhas mudadas ficam em destaque até você digitar, **Ctrl+Z** desfaz, e o PDF é compilado de novo.
  - "Mudou: arquivo:linha" leva direto à mudança. A conversa de cada projeto continua entre um pedido e outro e fica guardada; "Nova conversa" começa do zero. Se a conversa antiga não existir mais no Claude Code, uma nova começa sozinha.
  - Segurança: só as ferramentas de arquivo (ler, procurar, editar, criar), só dentro da pasta do projeto; nada de terminal nem de conectores; o que pediria permissão é negado (e o painel avisa). No projeto do tutorial ele fica desligado.
  - Configurações → Claude: conta, modelo (padrão, Haiku, Sonnet, Opus, Fable), compilar depois e pesquisar na internet.
- **Tutorial:** um passo novo mostra o botão do Claude (14 passos).

## 2.1 — 2026-11-27

- **Corretor ortográfico.** Palavras escritas errado ficam sublinhadas em vermelho, só no texto do `.tex`: comandos, fórmulas, rótulos, citações, opções entre colchetes, código, TikZ, a bibliografia e o preâmbulo (menos o título) ficam de fora, assim como siglas, identificadores (`eq:gibbs`, `colback=red`) e linhas geradas por programa. O idioma vem do `babel`/`polyglossia` do arquivo principal; no texto em português, palavras em inglês também valem (opção). Uma lista de termos de física vem junto (português, inglês e nomes de físicos), e palavras com hífen valem se cada parte valer (Levi-Civita, mundo-brana, obtemo-las). Botão direito: sugestões e "Adicionar ao dicionário"; Configurações → Editor: idioma, inglês e a lista das suas palavras. Conferido em 185 arquivos `.tex` reais: sobraram só erros de digitação de verdade, nomes próprios e palavras em alemão. A libenchant roda num processo separado: uma falha nela não derruba o editor.
- **Links do PDF.** `\ref`, `\eqref`, `\cite`, o sumário e os endereços do PDF funcionam: um clique leva ao destino (com uma faixa mostrando onde) ou abre o navegador. O botão "Voltar à página N" e o Alt+← (ou Backspace) devolvem ao ponto de antes. Com o mouse em cima, o link diz para onde vai.
- **Texto do PDF selecionável.** Arraste para selecionar e Ctrl+C copia (ligaduras e palavras hifenizadas no fim da linha saem inteiras); o botão direito tem "Copiar" e "Buscar no projeto". Um clique simples continua levando ao código, e o clique que só desfaz uma seleção não leva.
- **Tempo dedicado ao projeto:** rolar o código ou o PDF também conta como atividade; depois de 2 minutos sem nada (antes eram 5), a conta para e esses minutos parados não entram.
- **Dependências:** item "Corretor ortográfico" (no Arch, `aspell-pt` e `aspell-en`).

## 2.0 — 2026-11-27

- **Tutorial guiado pelo gato.** Na primeira vez (e para quem atualiza, uma vez), a tela inicial mostra o cartão "Tutorial". Ele abre um projeto de exemplo que não deixa editar (fica no cache e recomeça sempre do original). A tela fica travada e apagada, menos o que está sendo explicado. O gato fala num balão, com o texto aparecendo aos poucos e a boca mexendo; ao terminar, vira de costas e aponta a pata para o botão, inclusive os da barra de cima, que são do GTK. Botões: Voltar, Próximo e Encerrar tutorial; teclado: →, ← e Esc; um clique no balão termina a fala. São 13 passos (14 com a barra fina do GTK). Concluído ou encerrado, o cartão some; em Configurações → Sobre, "Ver o tutorial de novo" o traz de volta à tela inicial por 10 minutos.
- **README novo:** para quem é, o método das três etapas (escrever, reorganizar, revisar) com as pesquisas que o sustentam, e instalação passo a passo (git ou ZIP, instalador, atualizar, desinstalar, problemas comuns).
- Núcleo: `fechar_projeto` e um modo só leitura (o projeto do tutorial recusa salvar, criar, renomear e excluir).
- **Tutorial marca o que explica:** cada ícone mencionado fica com o efeito de hover (e um contorno leve) na hora em que o gato fala dele, inclusive os botões da barra de cima do GTK; ao avançar, as marcas saem.
- **Hover em tudo que se clica:** botões ligados (árvore aberta, lado a lado, duas páginas, PDF escuro, ferramenta da revisão), itens já selecionados (arquivo, aba, seção, opção, tema, modelo), opções e interruptores das configurações, cartões de tema, cores, campo de página e avisos clicáveis. Conferido passando o mouse em cada um dos 107 elementos clicáveis de cinco telas.
- **Tempo dedicado ao projeto:** o "Continuar" mostra "Aberto há …; 2 h 15 min dedicados ao projeto". Conta só com o projeto na tela (não na tela inicial) e enquanto houve alguma alteração nos últimos 5 minutos (editar, salvar, marcar a revisão). Fica guardado junto da lista de projetos.
- **Tela inicial mais limpa:** os botões que ali não fazem nada (arquivos, problemas, projetos, compilar e, sem projeto, início) ficam ocultos.

## 1.5 — 2026-11-27

- **Revisão do PDF.** O botão "Revisar" cria uma cópia fixa do PDF (não muda ao compilar), aberta numa segunda aba de PDF cor de âmbar, para ler o trabalho de uma vez e marcar tudo:
  - **caneta**, **marca-texto** (gruda nas palavras e guarda o trecho), **texto** e **nota** (post-it com comentário);
  - apagar e desfazer;
  - **Clicável**: só depois de revisar, um clique na revisão leva ao código (passa a lado a lado; usa o SyncTeX da própria cópia, e o Ctrl+Alt+J também);
  - **Salvar PDF**: grava `<nome> - revisão.pdf` com anotações de PDF de verdade (Ink, Highlight, FreeText e Text com post-it, todas com aparência própria, via `qpdf`) e uma página final "Anotações da revisão" com o texto de tudo, para quem lê só o texto (IAs, busca).

  A revisão fica em `.physicstex/revisao/` no projeto, ignorada pelo git.
- **Quebra de linha com recuo:** uma linha longa quebrada na tela continua alinhada com o recuo dela (o conteúdo de uma equação fica todo alinhado; ambientes dentro de ambientes somam o recuo).
- **Alinhamento:** o traço do ícone do arquivo na aba e o da casa começam na mesma borda do botão de tipo da barra de cima; os botões da direita da barra do PDF ficam na mesma coluna dos de cima.
- **Dependências:** `qpdf` (opcional, para salvar a revisão).

## 1.4 — 2026-11-27

- **Recuo automático ao salvar.** A cada Ctrl+S o `.tex` alterado é recuado: conteúdo de equações, `\[ … \]`, listas e outros ambientes entra um nível, `\end{…}` volta. Só os espaços do começo das linhas mudam: conferido em 185 arquivos de projetos reais (conteúdo idêntico) e compilando um projeto de 83 páginas antes e depois (mesmo PDF). `verbatim`/`lstlisting`/`minted` ficam intactos; uma chave esquecida não empurra o arquivo todo. Ctrl+Z desfaz; dá para desligar em Configurações → Editor.
- **Cores:** cada um dos 15 temas ganhou uma paleta de código própria. Novo **tema personalizado**: a cor de cada tipo de código num seletor de cores (quadrado, triângulo ou disco), com prévia ao vivo.
- **"equation" com uma cor só:** o nome do ambiente saía com a cor de matemática no `\begin` e com a de ambiente no `\end`.
- **Barra de ícones:** o botão de fixar saiu; quem mostra e oculta a barra é um botão redondo com seta, antes do minimizar. Oculta, ela não volta mais com o mouse.
- **Barra de cima:** o tipo de física e o ∑ Comandos só aparecem com um projeto aberto no editor (na tela inicial somem, junto com a barra de comandos). Clicar de novo no botão do tipo recolhe o menu.
- **Comandos:** saiu o "|ψ⟩ sem pacote". A janela de criar/editar comando ficou maior, com letra maior.
- **Janela:** abre maximizada. Padrões novos: interface 125%, botões da janela 26 px, ícones 22 px, arquivos 18 px.
- **Alinhamento:** os botões da direita das três barras (comandos, ícones e abas) ficam na mesma coluna; o código começa mais perto da borda esquerda.
- **Barras de rolagem** com o dobro da grossura, e o triplo com o mouse em cima.
- **Configurações:** todas as opções têm explicação; a cor de destaque explica o que pinta; mudar uma opção não faz mais a tela pular para o topo.
- **Tela inicial:** letras maiores, sem a frase de efeito; o "Continuar" mostra há quanto tempo o projeto foi aberto, sem caminho nem arquivo.
- **Ícone novo:** só o gato (sem o ψ), sentado de perfil, olhando para cima e esticando a pata.

## 1.3 — 2026-11-26

- **Comandos por tipo de física.** Um seletor na barra de cima, antes de "∑ Comandos", escolhe o tipo do projeto: Mecânica Newtoniana, Relatividade Geral, Mecânica Quântica, Física Estatística ou Teoria Quântica de Campos. São 132 comandos ao todo, cada tipo com os seus, mais os comuns a todos. Cada projeto lembra o tipo (adivinhado pelo nome na primeira vez). Dá para criar tipos, mover comandos entre tipos e restaurar os padrões sem perder os seus. Os botões do tipo e de Comandos ficaram retangulares.
- **Barra de comandos:** setas para percorrer a lista e botão para quebrá-la em linhas (mostra todos).
- **Novo projeto:**
  - 12 modelos (novos: artigo em duas colunas, dissertação/tese, notas de aula, lista de exercícios, relatório de laboratório, resumo para congresso, livro e pôster);
  - 20 fontes científicas;
  - escolha do tipo de física;
  - pré-visualização antes de criar.

  As 50 combinações testadas (12 modelos + 19 fontes no artigo e na apresentação) compilam sem erro nem aviso.
- **PDF:** duas páginas lado a lado. O botão escuro/claro alterna com um clique (antes eram três, passando pelo sépia).
- **Barra de ícones à direita**, longe da árvore, com botão para ocultar. Oculta, ela aparece ao passar o mouse na borda; por padrão fica visível.
- **Um botão por função:**
  - saíram o "PDF em tela cheia" (o lado a lado já alterna), o "buscar no projeto" (a busca continua no Ctrl+Shift+F) e o "×" e o "+" da barra de comandos;
  - saíram o cartão "Novo projeto" e o "Voltar ao projeto" da tela inicial, e o "100%" clicável do PDF;
  - o botão de esconder os arquivos foi para a direita.
- **Ícone novo:** o gato de Schrödinger vivo, de corpo inteiro e fora da caixa.
- **Dependências:** item "Fontes científicas extras" (pacote `texlive-plaingeneric` no Arch), instalado com permissão quando uma fonte pede.

## 1.2 — 2026-11-26

- **O PDF virou uma aba.** O padrão agora é o código ocupando todo o espaço, com o PDF como primeira aba (Ctrl+3 alterna). O lado a lado ficou opcional (Ctrl+2 ou o botão no canto das abas). Há também um botão para o PDF ocupar todo o espaço.
- **Barra do PDF no topo**, sempre visível: zoom, cores, lado a lado e um campo **Página [ ] de N** para digitar a página (Ctrl+G).
- Botão para esconder/mostrar os arquivos no começo da linha das abas.
- **Barra de comandos para físicos**, aberta pelo botão "∑ Comandos" na barra de cima (ou Ctrl+Alt+C). São 35 comandos prontos: Dirac, derivadas, integrais, tensores, equação com `\label` e sem número, `align`, figura, tabela, matriz… Dá para criar, editar, remover e reordenar, e restaurar os padrões sem perder os seus.
- **Recuo automático** (`\begin…\end`, chaves, `\[ \]`) e Ctrl+Shift+I para refazer o recuo.
- Botões da janela maiores e configuráveis. Todos os tamanhos agora têm mínimo e máximo (controles deslizantes) e o núcleo também respeita esses limites.
- Janela de novidades (uma vez por versão) dizendo onde fica cada coisa nova.
- Correção: o autocompletar de `\begin{…}` deixava o cursor depois do `\end` em vez de dentro do ambiente.
- A numeração de versões passa a ter dois números (1.2, 1.3…).

## 1.1.0 — 2026-11-26

- O app passou a se chamar **PhysicsTEX** (antes: Lousa). A configuração antiga é migrada sozinha.
- Ícone novo: o gato de Schrödinger, metade vivo, metade fantasma, numa caixa |ψ⟩.
- Barra de título fina, na cor do tema, com os botões minimizar/maximizar/fechar. Arraste para mover e dê duplo clique para maximizar. Os botões não ficam mais por cima do PDF.
- PDF pelo teclado: clicar no PDF dá o foco a ele (↑ ↓, PageUp/PageDown, Home/End; ← → mudam de página). Ir do PDF para o código não tira o foco do PDF.
- Ctrl+Alt+J com `\begin{…}`/`\end{…}` ou um ambiente inteiro selecionado agora destaca o ambiente (antes ia para o texto de cima).
- Tela inicial redesenhada, com capas dos projetos, "continuar", busca e atalhos, e o botão Início na barra (Ctrl+Shift+H).
- Árvore de arquivos com tamanho ajustável, que acompanha a largura da barra lateral no modo automático.
- 10 temas novos (Nord, Dracula, Gruvbox, Catppuccin, Tokyo Night, Solarized, Rosé Pine, Catppuccin Latte, Gruvbox Claro, Solarized Claro).
- Mais personalização:
  - cor de destaque;
  - tamanho da interface;
  - chaves coloridas;
  - formato e piscar do cursor;
  - largura máxima do texto;
  - realce da linha atual;
  - setas de dobrar;
  - PDF normal, escuro ou sépia;
  - barra do PDF;
  - zoom inicial;
  - animações;
  - abrir na tela inicial ou no último projeto.
- "Sobre" com o autor, o propósito minimalista e o crédito: 100% criado com o Claude, da Anthropic.

## 1.0.0 — 2026-11-26

Primeira versão (com o nome Lousa).

- Código e PDF lado a lado (ou só um dos dois), divisor arrastável, PDF à direita ou à esquerda.
- Compilação com latexmk a cada Ctrl+S, temporários fora do projeto, PDF ao lado do `.tex`.
- Painel de problemas com arquivo, linha, trecho e explicação em português; sublinhado no editor.
- SyncTeX nos dois sentidos (clique no PDF; Ctrl+Alt+J).
- Árvore de arquivos com ícones por tipo, criar/renomear/mover/lixeira.
- Abas no estilo do Code OSS (prévia, fixar, reordenar, fechar com o botão do meio).
- Autocompletar com Tab: comandos, ambientes, rótulos, citações, arquivos e pacotes.
- Cinco temas (Grafite, PhysicsTEX, Meia-noite, Claro, Papel) e modo "sistema"; PDF escuro.
- Projetos: abrir, criar a partir de modelos, adicionar vários de uma vez; sessão lembrada por projeto.
- Verificação e instalação (com permissão) de TeX Live, latexmk, SyncTeX e bibliotecas da janela.
- Buscar no projeto, abrir arquivo pelo nome, buscar e substituir, dobras, vários cursores.
