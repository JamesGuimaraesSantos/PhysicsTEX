# Mudanças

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
