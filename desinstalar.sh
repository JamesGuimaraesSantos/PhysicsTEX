#!/usr/bin/env bash
# Remove o atalho, o ícone e o comando `physicstex`. Configurações e cache ficam (veja abaixo).
set -euo pipefail
ID=io.github.jamesguimaraessantos.PhysicsTEX
rm -f "$HOME/.local/share/applications/$ID.desktop" "$HOME/.local/share/icons/hicolor/scalable/apps/$ID.svg"
[ -L "$HOME/.local/bin/physicstex" ] && rm -f "$HOME/.local/bin/physicstex"
command -v update-desktop-database >/dev/null && update-desktop-database "$HOME/.local/share/applications" >/dev/null 2>&1 || true
echo "PhysicsTEX removida do menu. Para apagar também as configurações e os temporários:"
echo "  rm -rf ~/.config/physicstex ~/.cache/physicstex"
