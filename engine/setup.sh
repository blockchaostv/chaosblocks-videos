#!/usr/bin/env bash
# One-time setup in a fresh workspace: Python packages + Kokoro voice model (~350 MB, from GitHub releases).
set -e
cd "$(dirname "$0")"
pip install -q --break-system-packages kokoro-onnx soundfile cairocffi numpy 2>&1 | grep -v -i warning || true
mkdir -p models
for f in kokoro-v1.0.onnx voices-v1.0.bin; do
  [ -s "models/$f" ] || curl -sSL -o "models/$f" "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/$f"
done
fc-list | grep -q "Inter Display" || echo "WARNING: font 'Inter Display' missing; text falls back to a default font"
(cd three && npm install --silent --no-audit --no-fund >/dev/null 2>&1) || { echo "npm install failed in engine/three"; exit 1; }
echo "setup ok"
