#!/usr/bin/env bash
# Verifica e instala (com permissão) o que o PhysicsTEX precisa no sistema.
#   --perguntar   modo gráfico (zenity) quando não há terminal; usado pelo physicstex.py
#   --tex         também verifica o TeX Live e o resto do que o app usa (as listas vêm de physicstex/dependencias.py)
# Sem permissão do usuário, nada é instalado.
set -uo pipefail
RAIZ=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)

GRAFICO=0; TEX=0
for a in "$@"; do
  case "$a" in --perguntar) GRAFICO=1 ;; --tex) TEX=1 ;; esac
done
[ -t 0 ] && GRAFICO=0

tem_app() {
  python3 - <<'PY' 2>/dev/null
import gi
gi.require_version('Gtk', '4.0'); gi.require_version('WebKit', '6.0')
from gi.repository import Gtk, WebKit
PY
}
tem_tex() { command -v latexmk >/dev/null && command -v pdflatex >/dev/null && command -v synctex >/dev/null; }

if command -v pacman >/dev/null; then
  PM=pacman; INST=(pacman -S --needed --noconfirm)
  APP=(python python-gobject gtk4 webkitgtk-6.0)
  TEXP=(texlive-basic texlive-latex texlive-latexrecommended texlive-latexextra texlive-fontsrecommended texlive-mathscience texlive-binextra texlive-bin texlive-langportuguese texlive-bibtexextra poppler)
elif command -v apt-get >/dev/null; then
  PM=apt; INST=(sh -c 'apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y "$@"' apt)
  APP=(python3 python3-gi gir1.2-gtk-4.0 gir1.2-webkit-6.0)
  TEXP=(texlive-latex-base texlive-latex-recommended texlive-latex-extra texlive-fonts-recommended texlive-science texlive-lang-portuguese texlive-bibtex-extra latexmk texlive-binaries poppler-utils)
elif command -v dnf >/dev/null; then
  PM=dnf; INST=(dnf install -y)
  APP=(python3 python3-gobject gtk4 webkitgtk6.0)
  TEXP=(texlive-scheme-medium latexmk texlive-synctex texlive-babel-portuges texlive-hyphen-portuguese texlive-biblatex poppler-utils)
elif command -v zypper >/dev/null; then
  PM=zypper; INST=(zypper --non-interactive install)
  APP=(python3 python3-gobject typelib-1_0-Gtk-4_0 typelib-1_0-WebKit-6_0)
  TEXP=(texlive-scheme-medium texlive-latexmk texlive-synctex texlive-babel-portuges texlive-biblatex poppler-tools)
else
  PM=""
fi

FALTA=(); O_QUE=""; OPCIONAIS=()
if ! tem_app; then FALTA+=("${APP[@]}"); O_QUE="GTK 4, WebKitGTK 6 e PyGObject (a janela do app)"; fi
if [ "$TEX" = 1 ]; then
  # as listas do app (necessário e tudo); sem Python, a lista mínima daqui de cima
  NECESSARIO=""; TUDO=""; TAM_NECESSARIO=""; TAM_TUDO=""
  if LISTAS=$(cd "$RAIZ" && python3 -m physicstex.dependencias 2>/dev/null); then
    eval "$LISTAS"
  elif ! tem_tex; then
    NECESSARIO="${TEXP[*]}"; TUDO="$NECESSARIO"
  fi
  if [ -n "$NECESSARIO" ]; then
    read -r -a NEC <<< "$NECESSARIO"
    FALTA+=("${NEC[@]}")
    O_QUE="${O_QUE:+$O_QUE e }TeX Live com latexmk, SyncTeX e biblatex (para compilar)"
    # o que "tudo" tem a mais: fontes dos modelos, XeLaTeX, corretor, nuvem…
    for p in $TUDO; do [[ " $NECESSARIO " == *" $p "* ]] || OPCIONAIS+=("$p"); done
  fi
fi
[ ${#FALTA[@]} -eq 0 ] && exit 0

if [ -z "$PM" ]; then
  MSG="Faltam: $O_QUE. Não reconheci o gerenciador de pacotes; instale pelo gerenciador da sua distribuição."
  if [ "$GRAFICO" = 1 ] && command -v zenity >/dev/null; then zenity --error --title=PhysicsTEX --text="$MSG"; else echo "$MSG" >&2; fi
  exit 1
fi

MSG="O PhysicsTEX precisa de: $O_QUE.

Pacotes ($PM): ${FALTA[*]}

Instalar agora? O sistema vai pedir sua senha."
if [ "$GRAFICO" = 1 ]; then
  command -v zenity >/dev/null || { echo "$MSG" >&2; exit 1; }
  zenity --question --title="PhysicsTEX — instalar dependências" --width=460 --text="$MSG" --ok-label=Instalar --cancel-label="Agora não" || exit 1
  pkexec "${INST[@]}" "${FALTA[@]}"
elif [ ${#OPCIONAIS[@]} -gt 0 ]; then
  echo "O PhysicsTEX precisa de: $O_QUE."
  echo
  echo "  1) Instalar tudo${TAM_TUDO:+ ($TAM_TUDO)}: também as fontes dos modelos, XeLaTeX, LuaLaTeX, biber,"
  echo "     o corretor ortográfico e o que a nuvem usa (gh, rclone). Nada fica faltando depois."
  echo "  2) Só o necessário${TAM_NECESSARIO:+ ($TAM_NECESSARIO)}: o resto pode ser instalado depois, pelo app"
  echo "     (Configurações → Dependências)."
  echo "  3) Agora não"
  echo
  read -r -p "Escolha [1/2/3]: " r
  case "$r" in
    1) FALTA+=("${OPCIONAIS[@]}") ;;
    2) ;;
    *) echo "Nada foi instalado."; exit 1 ;;
  esac
  echo "Pacotes ($PM): ${FALTA[*]}"
  echo "O sistema vai pedir sua senha."
  sudo "${INST[@]}" "${FALTA[@]}"
else
  echo "$MSG"
  read -r -p "[s/N] " r
  case "$r" in s|S|sim|Sim) ;; *) echo "Nada foi instalado."; exit 1 ;; esac
  sudo "${INST[@]}" "${FALTA[@]}"
fi
