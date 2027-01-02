#!/usr/bin/env bash
# Fetches the speech model behind "Your recordings" and puts it in dist/asr/, next to the built page. Run it once after
# node build.js; it is about 141 MB, so it isn't in the repository. Needs curl, npm, tar with bzip2, node.
set -euo pipefail
cd "$(dirname "$0")/.."
ORT=1.31.1
NAME=sherpa-onnx-nemo-parakeet_tdt_ctc_110m-en-36000-int8
SUM=17f945007b52ccd8b7200ffc7c5652e9e8e961dfdf479cefcabd06cf5703630b
out=dist/asr tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
mkdir -p "$out"
curl -fsSL -o "$tmp/m.tar.bz2" "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/$NAME.tar.bz2"
echo "$SUM  $tmp/m.tar.bz2" | sha256sum -c -
tar xjf "$tmp/m.tar.bz2" -C "$tmp"
(cd "$tmp" && npm pack --silent "onnxruntime-web@$ORT" && tar xzf onnxruntime-web-*.tgz)
rm -f "$out"/model-*.bin
split -b 24000000 -d -a 1 --additional-suffix=.bin "$tmp/$NAME/model.int8.onnx" "$out/model-"
cp "$tmp/$NAME/tokens.txt" "$out/tokens.txt"
cp "$tmp/package/dist/ort.wasm.bundle.min.mjs" "$out/ort.js"
cp "$tmp/package/dist/ort-wasm-simd-threaded.wasm" "$out/ort-wasm.bin"
node -e '
const fs = require("fs"), dir = process.argv[1];
const files = fs.readdirSync(dir).filter(f => /\.bin$|^tokens/.test(f)).sort().map(name => ({ name, bytes: fs.statSync(dir + "/" + name).size }));
fs.writeFileSync(dir + "/index.json", JSON.stringify({ id: process.argv[2], files }, null, 1) + "\n");
' "$out" "parakeet-ctc-110m-int8+ort-$ORT"
ls -l "$out"
