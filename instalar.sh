#!/usr/bin/env bash
# Instala a Lousa para este usuário: verifica dependências (pede permissão antes de
# instalar qualquer coisa), cria o atalho no menu, o ícone e o comando `lousa`.
set -euo pipefail
AQUI=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
ID=io.github.jamesguimaraessantos.Lousa
APPS="$HOME/.local/share/applications"
ICONES="$HOME/.local/share/icons/hicolor"

echo "== Lousa: verificando dependências"
bash "$AQUI/ferramentas/dependencias-sistema.sh" --tex || {
  echo "Sem as dependências a Lousa não abre (ou não compila). Rode ./instalar.sh de novo quando quiser."; }

echo "== Instalando atalho e ícone"
mkdir -p "$APPS" "$ICONES/scalable/apps" "$HOME/.local/bin"
cp "$AQUI/dados/icone.svg" "$ICONES/scalable/apps/$ID.svg"
sed "s#@LOUSA@#$AQUI/lousa.py#g" "$AQUI/dados/$ID.desktop" > "$APPS/$ID.desktop"
chmod +x "$AQUI/lousa.py"
ln -sf "$AQUI/lousa.py" "$HOME/.local/bin/lousa"
command -v gtk-update-icon-cache >/dev/null && gtk-update-icon-cache -f -t "$ICONES" >/dev/null 2>&1 || true
command -v update-desktop-database >/dev/null && update-desktop-database "$APPS" >/dev/null 2>&1 || true

echo "Pronto. Procure \"Lousa\" no menu de aplicativos, ou rode: lousa [pasta-do-projeto]"
case ":$PATH:" in *":$HOME/.local/bin:"*) ;; *) echo "(Para o comando 'lousa' funcionar no terminal, adicione ~/.local/bin ao PATH.)";; esac
