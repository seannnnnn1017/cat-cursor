#!/bin/sh
# 編譯並包成「貓咪游標.app」。用法：./build.sh [輸出資料夾]
set -e
cd "$(dirname "$0")"; OUT="${1:-dist}"; BUILD="${CARGO_TARGET_DIR:-target}"; APP="$OUT/貓咪游標.app"; SET="$BUILD/icon.iconset"
cargo build --release --quiet
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources" "$SET"
for s in 16 32 128 256 512; do
  sips -z $s $s ui/icon.png --out "$SET/icon_${s}x${s}.png" >/dev/null &
  sips -z $((s*2)) $((s*2)) ui/icon.png --out "$SET/icon_${s}x${s}@2x.png" >/dev/null &
done; wait
iconutil -c icns "$SET" -o "$APP/Contents/Resources/icon.icns"
cp Info.plist "$APP/Contents/Info.plist"; cp "$BUILD/release/cat-cursor" "$APP/Contents/MacOS/cat-cursor"
codesign --force --sign - "$APP"
echo "$APP"
