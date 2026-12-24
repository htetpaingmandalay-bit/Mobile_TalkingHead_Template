#!/usr/bin/env bash
# =============================================================================
# Antigravity Remote Agents (Linux Cloud Sandbox) one-shot environment setup.
# Triggered automatically by .agents/environment.json on every new remote chat.
# Idempotent: safe to re-run. Never prints or stores secrets.
# =============================================================================
set -uo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

log() { printf '\n\033[1;36m[cloud_setup]\033[0m %s\n' "$*"; }
SUDO=""
if [ "$(id -u)" -ne 0 ] && command -v sudo >/dev/null 2>&1; then SUDO="sudo"; fi

# ---------------------------------------------------------------------------
# 1. System packages: ffmpeg + Chromium runtime libs for Remotion headless render
# ---------------------------------------------------------------------------
if command -v apt-get >/dev/null 2>&1; then
  NEED_APT=0
  command -v ffmpeg >/dev/null 2>&1 || NEED_APT=1
  [ -f /usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf ] || NEED_APT=1
  if [ "$NEED_APT" -eq 1 ]; then
    log "Installing ffmpeg + Chromium shared libraries via apt..."
    $SUDO apt-get update -y -qq || true
    DEBIAN_FRONTEND=noninteractive $SUDO apt-get install -y -qq --no-install-recommends \
      ffmpeg fonts-dejavu-core ca-certificates curl \
      libnss3 libatk1.0-0 libatk-bridge2.0-0 libcups2 libdrm2 libxkbcommon0 \
      libxcomposite1 libxdamage1 libxfixes3 libxrandr2 libgbm1 libasound2 \
      libpango-1.0-0 libcairo2 libx11-xcb1 libxshmfence1 >/dev/null 2>&1 \
      || DEBIAN_FRONTEND=noninteractive $SUDO apt-get install -y -qq ffmpeg fonts-dejavu-core libnss3 libgbm1 || true
  fi
fi
command -v ffmpeg >/dev/null 2>&1 && log "ffmpeg: $(ffmpeg -version | head -n1)" || log "WARNING: ffmpeg not installed"

# ---------------------------------------------------------------------------
# 2. Node.js (>= 18) for Remotion
# ---------------------------------------------------------------------------
NODE_MAJOR=0
if command -v node >/dev/null 2>&1; then NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"; fi
if [ "$NODE_MAJOR" -lt 18 ] && command -v apt-get >/dev/null 2>&1; then
  log "Installing Node.js 20 LTS..."
  curl -fsSL https://deb.nodesource.com/setup_20.x | $SUDO -E bash - >/dev/null 2>&1 || true
  $SUDO apt-get install -y -qq nodejs >/dev/null 2>&1 || true
fi
command -v node >/dev/null 2>&1 && log "node: $(node -v)" || log "WARNING: Node.js not installed"

# ---------------------------------------------------------------------------
# 3. Python deps — CPU-only torch first (small wheels, no CUDA, no OOM on install)
# ---------------------------------------------------------------------------
PY_BIN="$(command -v python3 || command -v python || true)"
if [ -n "$PY_BIN" ]; then
  if [ ! -d "$ROOT_DIR/.venv" ]; then
    "$PY_BIN" -m venv "$ROOT_DIR/.venv" >/dev/null 2>&1 || true
  fi
  if [ -x "$ROOT_DIR/.venv/bin/python" ]; then PY_BIN="$ROOT_DIR/.venv/bin/python"; fi
  log "Python: $("$PY_BIN" --version)"
  "$PY_BIN" -m pip install -q --upgrade pip >/dev/null 2>&1 || true
  if ! "$PY_BIN" -c "import torch" >/dev/null 2>&1; then
    if command -v nvidia-smi >/dev/null 2>&1; then
      log "NVIDIA GPU detected -> installing default torch/torchaudio"
      "$PY_BIN" -m pip install -q torch torchaudio || true
    else
      log "CPU-only sandbox -> installing CPU torch/torchaudio wheels"
      "$PY_BIN" -m pip install -q torch torchaudio --index-url https://download.pytorch.org/whl/cpu || true
    fi
  fi
  "$PY_BIN" -m pip install -q -r "$ROOT_DIR/requirements.txt" || log "WARNING: some optional Python packages failed (pipeline falls back gracefully)"
else
  log "WARNING: python3 not found"
fi

# ---------------------------------------------------------------------------
# 4. Remotion (npm install inside remotion/) + headless Chromium shell
# ---------------------------------------------------------------------------
if command -v npm >/dev/null 2>&1; then
  log "Installing Remotion dependencies..."
  (cd "$ROOT_DIR/remotion" && (npm ci --no-audit --no-fund --loglevel=error || npm install --no-audit --no-fund --loglevel=error)) || log "WARNING: npm install failed"
  (cd "$ROOT_DIR/remotion" && npx --yes remotion browser ensure >/dev/null 2>&1) || true
fi

# ---------------------------------------------------------------------------
# 5. Working folders + bundled catalog refresh (zero API cost)
# ---------------------------------------------------------------------------
mkdir -p "$ROOT_DIR/input/music" "$ROOT_DIR/input/thumbnail" "$ROOT_DIR/work" \
         "$ROOT_DIR/output/preview" "$ROOT_DIR/output/v1" "$ROOT_DIR/output/archive" \
         "$ROOT_DIR/drive_inbox" "$ROOT_DIR/custom_assets"
if [ -n "${PY_BIN:-}" ]; then
  "$PY_BIN" "$ROOT_DIR/scripts/drive_assets.py" plan >/dev/null 2>&1 || true
fi

log "Setup finished. Next: python scripts/check_setup.py  (then say 'edit my video')"
exit 0
