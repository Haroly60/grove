#!/usr/bin/env bash
# Ставит Grove в профиль текущего пользователя Linux (без sudo):
# бинарник в ~/.local/opt/grove, ярлык в меню приложений, иконки в hicolor.
# Повторный запуск обновляет. --no-build — взять уже собранный release.
# Удалить: scripts/install-local.sh --uninstall
set -euo pipefail

cd "$(dirname "$0")/.."
DATA="${XDG_DATA_HOME:-$HOME/.local/share}"
OPT="$HOME/.local/opt/grove"
BIN="$HOME/.local/bin"
APPS="$DATA/applications"
ICONS="$DATA/icons/hicolor"

refresh() {
  command -v update-desktop-database >/dev/null && update-desktop-database -q "$APPS" || true
  command -v gtk-update-icon-cache >/dev/null && gtk-update-icon-cache -q -t -f "$ICONS" || true
}

if [[ "${1:-}" == "--uninstall" ]]; then
  rm -f "$APPS/grove.desktop" "$BIN/grove"
  rm -f "$ICONS"/{32x32,64x64,128x128,256x256,512x512}/apps/grove.png "$ICONS/scalable/apps/grove.svg"
  rm -rf "$OPT"
  refresh
  echo "Grove убран из меню. Данные остались в $DATA/org.grove.desktop"
  exit 0
fi

if [[ "${1:-}" != "--no-build" ]]; then
  npx tauri build --no-bundle
fi
SRC=src-tauri/target/release/grove
[[ -x "$SRC" ]] || { echo "Нет $SRC — соберите: npx tauri build --no-bundle" >&2; exit 1; }

mkdir -p "$OPT" "$BIN" "$APPS"
# Через временный файл: запущенный Grove не мешает замене бинарника.
install -m 755 "$SRC" "$OPT/grove.new" && mv -f "$OPT/grove.new" "$OPT/grove"
ln -sfn "$OPT/grove" "$BIN/grove"

I=src-tauri/icons
install -Dm644 "$I/32x32.png"         "$ICONS/32x32/apps/grove.png"
install -Dm644 "$I/64x64.png"         "$ICONS/64x64/apps/grove.png"
install -Dm644 "$I/128x128.png"       "$ICONS/128x128/apps/grove.png"
install -Dm644 "$I/128x128@2x.png"    "$ICONS/256x256/apps/grove.png"
install -Dm644 "$I/icon.png"          "$ICONS/512x512/apps/grove.png"
install -Dm644 docs/icon/grove-icon.svg "$ICONS/scalable/apps/grove.svg"

# StartupWMClass = app id окна на Wayland («grove»): иконка и у открытого окна.
cat > "$APPS/grove.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Grove
GenericName=Правила и дела
Comment=Правила, дела и наблюдения за собой — в виде дерева
Exec=$OPT/grove
Icon=grove
Terminal=false
Categories=Office;
Keywords=habits;rules;tasks;привычки;правила;дела;дерево;
StartupWMClass=grove
StartupNotify=true
Actions=capture;

[Desktop Action capture]
Name=Новая запись
Exec=$OPT/grove --capture
EOF
chmod 644 "$APPS/grove.desktop"
command -v desktop-file-validate >/dev/null && desktop-file-validate "$APPS/grove.desktop"
refresh
echo "Готово: Grove в меню приложений ($APPS/grove.desktop), запуск из терминала — grove"
# Запущенный Grove (в т.ч. свёрнутый в трей) продолжает старую версию, а запуск из меню
# только показывает его окно — новая видна после «Выйти» в трее.
if pgrep -f "^$OPT/grove" >/dev/null; then
  echo "Внимание: Grove уже запущен (старая версия). Выйдите через трей → «Выйти» и запустите снова."
fi
