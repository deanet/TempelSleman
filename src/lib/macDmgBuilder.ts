/**
 * Generates a self-contained macOS native Swift + AppKit/SwiftUI Menu Bar app
 * from the canonical `/macos/main.swift` source so the web builder script
 * and GitHub Actions `.dmg` workflow always stay 100% in sync.
 */

import nativeSwiftSource from '../../macos/main.swift?raw';

export const KLIP_APP_ICON_URL = '/assets/aistudio/image_9c4e6f26.png';
export const KLIP_QRIS_URL = '/assets/aistudio/Kode_a7e40cd8.png';
export const KLIP_PAYPAL_URL = 'https://paypal.me/dgprasetya';
export const KLIP_PAYPAL_USERNAME = 'dgprasetya';
export const KLIP_AUTHOR_URL = 'https://dgprasetya.com';
export const KLIP_GITHUB_RELEASES_URL =
  'https://github.com/dgprasetya/tempelsleman/releases/latest';
export const KLIP_GITHUB_DMG_DIRECT_URL =
  'https://github.com/dgprasetya/tempelsleman/releases/latest/download/TempelSleman.dmg';

export const NATIVE_MAC_SWIFT_SOURCE = nativeSwiftSource;

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  const b64 = btoa(binary);
  // Wrap at 76 chars for POSIX-safe shell heredoc compatibility
  return b64.replace(/.{1,76}/g, '$&\n').trim();
}

async function fetchIconBase64(): Promise<string | null> {
  try {
    const res = await fetch(KLIP_APP_ICON_URL);
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    return arrayBufferToBase64(buf);
  } catch {
    return null;
  }
}

export function generateMacDmgScript(iconBase64: string | null): string {
  const iconBuildBlock = iconBase64
    ? `echo "1/4 Membuat ikon aplikasi TempelSleman (AppIcon.icns)..."
cat <<'ICON_B64_EOF' > "$WORK_DIR/icon.b64"
${iconBase64}
ICON_B64_EOF

(base64 -D < "$WORK_DIR/icon.b64" > "$WORK_DIR/icon.png" 2>/dev/null || base64 -d < "$WORK_DIR/icon.b64" > "$WORK_DIR/icon.png")

ICONSET="$WORK_DIR/AppIcon.iconset"
mkdir -p "$ICONSET"
for sz in 16 32 128 256 512; do
  sips -z "$sz" "$sz" "$WORK_DIR/icon.png" --out "$ICONSET/icon_\${sz}x\${sz}.png" >/dev/null
  sz2=$((sz * 2))
  sips -z "$sz2" "$sz2" "$WORK_DIR/icon.png" --out "$ICONSET/icon_\${sz}x\${sz}@2x.png" >/dev/null
done
iconutil -c icns "$ICONSET" -o "$APP_BUNDLE/Contents/Resources/AppIcon.icns"`
    : `echo "1/4 Melewati ikon khusus (PNG tidak tersedia)..."`;

  const plistIconBlock = iconBase64
    ? `  <key>CFBundleIconFile</key>
  <string>AppIcon</string>
`
    : '';

  return `#!/bin/bash
set -euo pipefail

echo "================================================="
echo "  TempelSleman — Builder Aplikasi Menu Bar macOS"
echo "================================================="
echo ""

if ! command -v swiftc >/dev/null 2>&1; then
  echo "Command Line Tools belum terpasang."
  echo "Jalankan: xcode-select --install"
  echo "Lalu ulangi skrip ini."
  exit 1
fi

WORK_DIR="$(mktemp -d)"
APP_BUNDLE="$WORK_DIR/TempelSleman.app"
DMG_ROOT="$WORK_DIR/dmg_root"
OUTPUT_DMG="$HOME/Desktop/TempelSleman.dmg"

mkdir -p "$APP_BUNDLE/Contents/MacOS" "$APP_BUNDLE/Contents/Resources" "$DMG_ROOT"

cat <<'SWIFT_EOF' > "$WORK_DIR/main.swift"
${NATIVE_MAC_SWIFT_SOURCE}
SWIFT_EOF

cat <<'PLIST_EOF' > "$APP_BUNDLE/Contents/Info.plist"
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>id</string>
  <key>CFBundleExecutable</key>
  <string>TempelSleman</string>
${plistIconBlock}  <key>CFBundleIdentifier</key>
  <string>com.dgprasetya.tempelsleman</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>TempelSleman</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>1.1.0</string>
  <key>CFBundleVersion</key>
  <string>2</string>
  <key>LSMinimumSystemVersion</key>
  <string>14.0</string>
  <key>LSUIElement</key>
  <true/>
  <key>NSHighResolutionCapable</key>
  <true/>
</dict>
</plist>
PLIST_EOF

${iconBuildBlock}

echo "2/4 Mengompilasi binary native macOS (Swift + AppKit + SQLite3)..."
swiftc -O \\
  -lsqlite3 \\
  -framework Cocoa \\
  -framework SwiftUI \\
  -framework Carbon \\
  "$WORK_DIR/main.swift" \\
  -o "$APP_BUNDLE/Contents/MacOS/TempelSleman"

echo "3/4 Menandatangani aplikasi lokal (ad-hoc codesign)..."
touch "$APP_BUNDLE"
codesign --force --deep --sign - "$APP_BUNDLE" >/dev/null 2>&1 || true

echo "4/4 Membuat file installer TempelSleman.dmg di Desktop..."
cp -R "$APP_BUNDLE" "$DMG_ROOT/TempelSleman.app"
ln -s /Applications "$DMG_ROOT/Applications"
rm -f "$OUTPUT_DMG"
hdiutil create -volname "TempelSleman" -srcfolder "$DMG_ROOT" -ov -format UDZO "$OUTPUT_DMG" >/dev/null

rm -rf "$WORK_DIR"

echo ""
echo "Selesai! Installer TempelSleman v1.1 (ikon + Mode Gelap/Terang + Impor Maccy) dibuat di:"
echo "  $OUTPUT_DMG"
echo ""
echo "Tutup aplikasi lama (jika aktif), buka TempelSleman.dmg, lalu seret TempelSleman ke Applications."
echo "Di dalam TempelSleman, klik 'Impor Maccy' di pojok kiri bawah untuk menyalin semua sematan & riwayat Maccy."
open -R "$OUTPUT_DMG"
`;
}

export async function downloadMacDmgBuilderScript(): Promise<void> {
  const iconBase64 = await fetchIconBase64();
  const script = generateMacDmgScript(iconBase64);
  const blob = new Blob([script], { type: 'text/x-shellscript;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'build-tempelsleman-dmg.sh';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
