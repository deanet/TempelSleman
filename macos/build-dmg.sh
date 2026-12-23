#!/bin/bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SWIFT_SRC="$ROOT_DIR/macos/main.swift"
ICON_PNG="$ROOT_DIR/public/assets/aistudio/image_9c4e6f26.png"
OUT_DIR="$ROOT_DIR/dist-mac"
OUTPUT_DMG="$OUT_DIR/TempelSleman.dmg"
APP_VERSION="${APP_VERSION:-1.1.0}"
BUILD_NUMBER="${BUILD_NUMBER:-2}"

echo "================================================="
echo "  TempelSleman v${APP_VERSION} — Builder macOS (.dmg)"
echo "================================================="
echo ""

if [ ! -f "$SWIFT_SRC" ]; then
  echo "Error: $SWIFT_SRC tidak ditemukan."
  exit 1
fi

if ! command -v swiftc >/dev/null 2>&1; then
  echo "Command Line Tools belum terpasang. Jalankan: xcode-select --install"
  exit 1
fi

WORK_DIR="$(mktemp -d)"
trap 'rm -rf "$WORK_DIR"' EXIT

APP_BUNDLE="$WORK_DIR/TempelSleman.app"
DMG_ROOT="$WORK_DIR/dmg_root"

mkdir -p "$APP_BUNDLE/Contents/MacOS" "$APP_BUNDLE/Contents/Resources" "$DMG_ROOT" "$OUT_DIR"

PLIST_ICON_BLOCK=""
if [ -f "$ICON_PNG" ]; then
  echo "1/4 Membuat ikon aplikasi TempelSleman (AppIcon.icns)..."
  ICONSET="$WORK_DIR/AppIcon.iconset"
  mkdir -p "$ICONSET"
  for sz in 16 32 128 256 512; do
    sips -z "$sz" "$sz" "$ICON_PNG" --out "$ICONSET/icon_${sz}x${sz}.png" >/dev/null
    sz2=$((sz * 2))
    sips -z "$sz2" "$sz2" "$ICON_PNG" --out "$ICONSET/icon_${sz}x${sz}@2x.png" >/dev/null
  done
  iconutil -c icns "$ICONSET" -o "$APP_BUNDLE/Contents/Resources/AppIcon.icns"
  PLIST_ICON_BLOCK="  <key>CFBundleIconFile</key>
  <string>AppIcon</string>
"
else
  echo "1/4 Melewati ikon khusus (PNG tidak ditemukan)..."
fi

cat <<PLIST_EOF > "$APP_BUNDLE/Contents/Info.plist"
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>id</string>
  <key>CFBundleExecutable</key>
  <string>TempelSleman</string>
${PLIST_ICON_BLOCK}  <key>CFBundleIdentifier</key>
  <string>com.dgprasetya.tempelsleman</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>TempelSleman</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>${APP_VERSION}</string>
  <key>CFBundleVersion</key>
  <string>${BUILD_NUMBER}</string>
  <key>LSMinimumSystemVersion</key>
  <string>14.0</string>
  <key>LSUIElement</key>
  <true/>
  <key>NSHighResolutionCapable</key>
  <true/>
</dict>
</plist>
PLIST_EOF

echo "2/4 Mengompilasi binary native macOS (Swift + AppKit + SQLite3)..."
BIN_ARM64="$WORK_DIR/TempelSleman-arm64"
BIN_X86="$WORK_DIR/TempelSleman-x86_64"
FINAL_BIN="$APP_BUNDLE/Contents/MacOS/TempelSleman"

if swiftc -O -target arm64-apple-macos14.0 -lsqlite3 -framework Cocoa -framework SwiftUI -framework Carbon "$SWIFT_SRC" -o "$BIN_ARM64" \
  && swiftc -O -target x86_64-apple-macos14.0 -lsqlite3 -framework Cocoa -framework SwiftUI -framework Carbon "$SWIFT_SRC" -o "$BIN_X86"; then
  lipo -create "$BIN_ARM64" "$BIN_X86" -output "$FINAL_BIN"
  echo "    Berhasil membuat Universal Binary (Apple Silicon + Intel)."
else
  echo "    Menggunakan kompilasi arsitektur host..."
  swiftc -O -lsqlite3 -framework Cocoa -framework SwiftUI -framework Carbon "$SWIFT_SRC" -o "$FINAL_BIN"
fi

echo "3/4 Menandatangani aplikasi lokal (ad-hoc codesign)..."
touch "$APP_BUNDLE"
codesign --force --deep --sign - "$APP_BUNDLE" >/dev/null 2>&1 || true

echo "4/4 Membuat file installer TempelSleman.dmg..."
cp -R "$APP_BUNDLE" "$DMG_ROOT/TempelSleman.app"
ln -s /Applications "$DMG_ROOT/Applications"
rm -f "$OUTPUT_DMG"
hdiutil create -volname "TempelSleman" -srcfolder "$DMG_ROOT" -ov -format UDZO "$OUTPUT_DMG" >/dev/null

shasum -a 256 "$OUTPUT_DMG" > "$OUT_DIR/TempelSleman.dmg.sha256"

echo ""
echo "Selesai! Installer dibuat di:"
echo "  $OUTPUT_DMG"
cat "$OUT_DIR/TempelSleman.dmg.sha256"
