#!/usr/bin/env bash
# Remove o atalho, o ícone e o comando `lousa`. Configurações e cache ficam (veja abaixo).
set -euo pipefail
ID=io.github.jamesguimaraessantos.Lousa
rm -f "$HOME/.local/share/applications/$ID.desktop" "$HOME/.local/share/icons/hicolor/scalable/apps/$ID.svg"
[ -L "$HOME/.local/bin/lousa" ] && rm -f "$HOME/.local/bin/lousa"
command -v update-desktop-database >/dev/null && update-desktop-database "$HOME/.local/share/applications" >/dev/null 2>&1 || true
echo "Lousa removida do menu. Para apagar também as configurações e os temporários:"
echo "  rm -rf ~/.config/lousa ~/.cache/lousa"
