#!/usr/bin/env bash
# Instala o PhysicsTEX para este usuário: verifica dependências (pede permissão antes de
# instalar qualquer coisa), cria o atalho no menu, o ícone e o comando `physicstex`.
set -euo pipefail
AQUI=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
ID=io.github.jamesguimaraessantos.PhysicsTEX
APPS="$HOME/.local/share/applications"
ICONES="$HOME/.local/share/icons/hicolor"

echo "== PhysicsTEX: verificando dependências"
bash "$AQUI/ferramentas/dependencias-sistema.sh" --tex || {
  echo "Sem as dependências o PhysicsTEX não abre (ou não compila). Rode ./instalar.sh de novo quando quiser."; }

echo "== Instalando atalho e ícone"
# restos da versão 1.0, quando o app se chamava Lousa
rm -f "$APPS/io.github.jamesguimaraessantos.Lousa.desktop" "$ICONES/scalable/apps/io.github.jamesguimaraessantos.Lousa.svg"
if [ -L "$HOME/.local/bin/lousa" ]; then rm -f "$HOME/.local/bin/lousa"; fi
mkdir -p "$APPS" "$ICONES/scalable/apps" "$HOME/.local/bin"
cp "$AQUI/dados/icone.svg" "$ICONES/scalable/apps/$ID.svg"
sed "s#@LOUSA@#$AQUI/physicstex.py#g" "$AQUI/dados/$ID.desktop" > "$APPS/$ID.desktop"
chmod +x "$AQUI/physicstex.py"
ln -sf "$AQUI/physicstex.py" "$HOME/.local/bin/physicstex"
command -v gtk-update-icon-cache >/dev/null && gtk-update-icon-cache -f -t "$ICONES" >/dev/null 2>&1 || true
command -v update-desktop-database >/dev/null && update-desktop-database "$APPS" >/dev/null 2>&1 || true

echo "Pronto. Procure \"PhysicsTEX\" no menu de aplicativos, ou rode: physicstex [pasta-do-projeto]"
case ":$PATH:" in *":$HOME/.local/bin:"*) ;; *) echo "(Para o comando 'physicstex' funcionar no terminal, adicione ~/.local/bin ao PATH.)";; esac
