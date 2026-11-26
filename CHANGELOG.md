# Mudanças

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
