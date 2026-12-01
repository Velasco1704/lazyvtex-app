#!/bin/zsh
set -euo pipefail

root="${0:A:h:h}"
config="${1:-release}"
out="$root/build/LazyVtex.app"

"$root/scripts/build-ghostty.sh"
(cd "$root" && npm run build)
swift build --package-path "$root/macos" -c "$config"
bin="$(swift build --package-path "$root/macos" -c "$config" --show-bin-path)"

rm -rf "$out"
mkdir -p "$out/Contents/MacOS" "$out/Contents/Resources"
cp "$bin/LazyVtex" "$out/Contents/MacOS/LazyVtex"
cp "$root/macos/Resources/Info.plist" "$out/Contents/Info.plist"
cp "$root/dist/index.html" "$out/Contents/Resources/index.html"
cp "$root/macos/Sources/LazyVtex/Web/bridge.js" "$out/Contents/Resources/bridge.js"
cp "$root/macos/Resources/LICENSE-ghostty" "$out/Contents/Resources/LICENSE-ghostty"
if [[ -d "$bin/LazyVtex_LazyVtex.bundle" ]]; then
  cp -R "$bin/LazyVtex_LazyVtex.bundle" "$out/Contents/Resources/"
fi
themes="$root/ThirdParty/ghostty/zig-out/share/ghostty/themes"
if [[ -d "$themes" ]]; then
  cp -R "$themes" "$out/Contents/Resources/themes"
fi
iconplist="$(mktemp -t lazyvtex-icon)"
xcrun actool "$root/macos/Resources/AppIcon.icon" --compile "$out/Contents/Resources" --platform macosx --minimum-deployment-target 13.0 --app-icon AppIcon --output-partial-info-plist "$iconplist" --output-format human-readable-text --notices --warnings --errors >/dev/null
rm -f "$iconplist"
[[ -f "$out/Contents/Resources/Assets.car" && -f "$out/Contents/Resources/AppIcon.icns" ]] || { print -u2 "actool did not produce the app icon"; exit 1; }

identity="${LAZYVTEX_SIGN_IDENTITY:--}"
codesign --force --deep --options runtime --entitlements "$root/macos/Resources/LazyVtex.entitlements" --sign "$identity" "$out"
codesign --verify --deep --strict "$out"
print "Built $out"
