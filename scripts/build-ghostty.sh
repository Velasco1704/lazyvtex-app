#!/bin/zsh
set -euo pipefail

root="${0:A:h:h}"
src="$root/ThirdParty/ghostty"
out="$root/macos/Frameworks"
cache="$root/.build/ghostty"
stamp="$out/.ghosttykit-stamp"

if [[ ! -f "$src/build.zig" ]]; then
  git -C "$root" submodule update --init --depth 1 ThirdParty/ghostty
fi

command -v zig >/dev/null || { print -u2 "zig is not installed: brew install zig"; exit 1; }

want="$(git -C "$src" rev-parse HEAD) $(zig version) $(shasum -a 256 "$0" | cut -d' ' -f1)"
if [[ -d "$out/GhosttyKit.xcframework" && -f "$stamp" && "$(<"$stamp")" == "$want" && "${1:-}" != "--force" ]]; then
  print "GhosttyKit is up to date"
  exit 0
fi

mkdir -p "$cache" "$out"
cd "$src"
ZIG_GLOBAL_CACHE_DIR="$cache/global" zig build \
  -Doptimize=ReleaseFast \
  -Demit-xcframework=true \
  -Demit-macos-app=false \
  -Dxcframework-target=native \
  -Dsentry=false \
  --cache-dir "$cache/local"

rm -rf "$out/GhosttyKit.xcframework"
cp -R "$src/macos/GhosttyKit.xcframework" "$out/GhosttyKit.xcframework"
print -r -- "$want" > "$stamp"
print "GhosttyKit built at $out/GhosttyKit.xcframework"
