#!/usr/bin/env python3
"""
Pre-flight BYOK + toolchain check (run before every `edit my video` / `sync assets`).

1. Reads GEMINI_API_KEY from environment variables (Antigravity Settings -> Environments).
   Laptop users may optionally keep a git-ignored `.env` file (loaded as a fallback).
2. If missing: stops gracefully (exit code 2) and prints clear Burmese + English 3-step
   instructions. The key itself is NEVER printed, logged, or written to disk.
3. Checks ffmpeg / ffprobe / node / Remotion node_modules / Python packages and prints
   the auto-tuned platform profile (CPU vs GPU, Remotion concurrency).

Usage:
  python scripts/check_setup.py           # full check
  python scripts/check_setup.py --key-only
  python scripts/check_setup.py --ping    # also verifies the key with one tiny API call
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT_DIR / "scripts"))

PLACEHOLDER = "your_free_google_ai_studio_key_here"

MISSING_KEY_MESSAGE = """
==========================================================================
  GEMINI_API_KEY မတွေ့ပါ  /  GEMINI_API_KEY is missing
==========================================================================

[မြန်မာ] အခမဲ့ Key ကို ၃ ဆင့်ဖြင့် ထည့်ပါ —
  ၁။ https://aistudio.google.com/apikey ကိုဖွင့်ပြီး Google အကောင့်ဖြင့် ဝင်ပါ။
      "Create API key" ကိုနှိပ်ပြီး Key ကို Copy ကူးပါ (အခမဲ့)။
  ၂။ Antigravity (Mobile / Web) မှာ  Settings -> Environments (Environment)
      -> "+ Add variable" ကိုနှိပ်ပါ။
  ၃။ Name = GEMINI_API_KEY ၊ Value = ကူးထားသော Key ကိုထည့်ပြီး Save လုပ်ပါ။
      ပြီးရင် Chat အသစ်ဖွင့်ပြီး "edit my video" လို့ ထပ်ရိုက်ပါ။
  (Key ကို Chat ထဲ သို့မဟုတ် GitHub ထဲ ဘယ်တော့မှ မထည့်ပါနဲ့။)

[English] Add your free key in 3 steps —
  1. Open https://aistudio.google.com/apikey , sign in, click "Create API key",
     and copy it (free tier).
  2. In Antigravity (Mobile / Web) open  Settings -> Environments (Environment)
     -> "+ Add variable".
  3. Set Name = GEMINI_API_KEY and Value = your key, then Save.
     Start a NEW chat and say "edit my video" again.
  (Never paste the key into chat or commit it to GitHub.)
==========================================================================
"""


def load_optional_dotenv() -> None:
    """Laptop-only convenience: load git-ignored .env without overriding real env vars."""
    env_path = ROOT_DIR / ".env"
    if not env_path.exists():
        return
    for raw in env_path.read_text(encoding="utf-8", errors="replace").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        k, v = k.strip(), v.strip().strip('"').strip("'")
        if k and k not in os.environ:
            os.environ[k] = v


def get_api_key() -> str | None:
    load_optional_dotenv()
    key = (os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY") or "").strip()
    if not key or key == PLACEHOLDER or len(key) < 20:
        return None
    return key


def mask(key: str) -> str:
    return f"{key[:4]}…{key[-2:]} ({len(key)} chars)"


def ping_key(key: str) -> tuple[bool, str]:
    url = "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1"
    req = urllib.request.Request(url, headers={"x-goog-api-key": key})
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            return resp.status == 200, f"HTTP {resp.status}"
    except urllib.error.HTTPError as err:
        return False, f"HTTP {err.code} (key rejected or quota issue)"
    except Exception as err:  # network blocked etc.
        return False, f"network error: {err}"


def check_tools() -> list[tuple[str, bool, str]]:
    rows: list[tuple[str, bool, str]] = []
    for tool in ("ffmpeg", "ffprobe", "node", "npm"):
        path = shutil.which(tool)
        rows.append((tool, path is not None, path or "not found"))
    nm = ROOT_DIR / "remotion" / "node_modules" / "remotion"
    rows.append(("remotion/node_modules", nm.exists(), "installed" if nm.exists() else "run: cd remotion && npm install"))
    for mod in ("numpy", "fontTools", "torch", "torchaudio", "uroman"):
        try:
            __import__(mod)
            rows.append((f"python:{mod}", True, "ok"))
        except Exception:
            optional = mod in ("torch", "torchaudio", "uroman")
            rows.append((f"python:{mod}", False, "optional (alignment falls back safely)" if optional else "pip install -r requirements.txt"))
    return rows


def main() -> None:
    ap = argparse.ArgumentParser(description="BYOK GEMINI_API_KEY + toolchain pre-flight check")
    ap.add_argument("--key-only", action="store_true")
    ap.add_argument("--ping", action="store_true", help="Verify the key with one tiny models.list call")
    args = ap.parse_args()

    key = get_api_key()
    if not key:
        print(MISSING_KEY_MESSAGE)
        sys.exit(2)
    print(f"[OK] GEMINI_API_KEY detected from environment: {mask(key)}")

    if args.ping:
        ok, info = ping_key(key)
        print(f"[{'OK' if ok else 'WARN'}] Gemini API ping: {info}")

    if args.key_only:
        return

    print("\n=== Toolchain ===")
    hard_fail = False
    for name, ok, info in check_tools():
        flag = "OK " if ok else ("-- " if "optional" in info else "ERR")
        if not ok and "optional" not in info and name in ("ffmpeg", "ffprobe", "node", "npm"):
            hard_fail = True
        print(f"  [{flag}] {name:<24} {info}")

    try:
        import platform_profile as pp

        print("\n=== Platform profile (auto-tuned) ===")
        print(json.dumps(pp.summary(), indent=2))
    except Exception as err:
        print(f"[WARN] platform profile unavailable: {err}")

    if hard_fail:
        print("\n[ERR] Missing system tools. On Remote Agents run: bash scripts/cloud_setup.sh")
        sys.exit(3)
    print("\n[READY] Pre-flight passed. Next: python scripts/drive_assets.py plan  ->  sync Drive  ->  Gate 1")


if __name__ == "__main__":
    main()
