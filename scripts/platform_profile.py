#!/usr/bin/env python3
"""
Cross-platform runtime profile (Linux Cloud Sandbox vs. local Windows/macOS GPU laptop).

Used by render_and_mix.py, acoustic_force_align.py, and check_setup.py so every
script auto-tunes without manual flags:
  - Remotion concurrency: 2 on Linux Cloud Sandbox / CPU-only, 8 on local GPU Windows.
  - Chromium GL backend: 'angle' on Windows/macOS, 'swangle' on headless Linux.
  - Forced-alignment device: cuda if torch.cuda.is_available() else cpu.

Overrides (environment variables): RENDER_CONCURRENCY, REMOTION_GL, ALIGN_DEVICE.
"""

from __future__ import annotations

import os
import platform
import re
import shutil
import subprocess
import sys
from functools import lru_cache
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent


def is_windows() -> bool:
    return os.name == "nt"


def is_cloud_sandbox() -> bool:
    """Heuristic: Linux container without a display, or Antigravity remote home dir."""
    if platform.system() != "Linux":
        return False
    markers = [
        Path("/home/antigravity").exists(),
        bool(os.environ.get("ANTIGRAVITY_REMOTE")),
        Path("/.dockerenv").exists(),
        not os.environ.get("DISPLAY"),
    ]
    return any(markers)


def has_nvidia_gpu() -> bool:
    return shutil.which("nvidia-smi") is not None


def total_ram_gb() -> float:
    try:
        import psutil  # type: ignore

        return psutil.virtual_memory().total / (1024 ** 3)
    except Exception:
        pass
    try:
        with open("/proc/meminfo", encoding="utf-8") as f:
            for line in f:
                if line.startswith("MemTotal:"):
                    return int(line.split()[1]) / (1024 ** 2)
    except Exception:
        pass
    return 8.0


def available_ram_gb() -> float:
    try:
        import psutil  # type: ignore

        return psutil.virtual_memory().available / (1024 ** 3)
    except Exception:
        pass
    try:
        with open("/proc/meminfo", encoding="utf-8") as f:
            for line in f:
                if line.startswith("MemAvailable:"):
                    return int(line.split()[1]) / (1024 ** 2)
    except Exception:
        pass
    return total_ram_gb() * 0.5


def remotion_concurrency() -> int:
    env = os.environ.get("RENDER_CONCURRENCY", "").strip()
    if env.isdigit() and int(env) > 0:
        return int(env)
    cpus = os.cpu_count() or 2
    if is_cloud_sandbox() or (platform.system() == "Linux" and not has_nvidia_gpu()):
        return 2
    if is_windows():
        return max(2, min(8, cpus))
    return max(2, min(6, cpus // 2))


def remotion_gl() -> str:
    env = os.environ.get("REMOTION_GL", "").strip()
    if env:
        return env
    if platform.system() == "Linux":
        return "swangle"
    return "angle"


def npx_bin() -> str:
    return "npx.cmd" if is_windows() else "npx"


def python_bin() -> str:
    return sys.executable or ("python" if is_windows() else "python3")


@lru_cache(maxsize=1)
def ffmpeg_major_version() -> int | None:
    """Return the installed FFmpeg major version (e.g. 4, 6, 7, 8), or None if unknown."""
    try:
        proc = subprocess.run(
            ["ffmpeg", "-version"],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            errors="replace",
            check=False,
        )
    except OSError:
        return None

    output = proc.stdout or proc.stderr or ""
    first_line = output.splitlines()[0] if output else ""
    m = re.search(r"ffmpeg\s+version\s+n?(\d+)\.(\d+)", first_line, re.IGNORECASE)
    if m:
        return int(m.group(1))
    m_date = re.search(r"ffmpeg\s+version\s+(20\d{2})-(\d{2})-", first_line, re.IGNORECASE)
    if m_date:
        year, month = int(m_date.group(1)), int(m_date.group(2))
        return 7 if (year > 2024 or (year == 2024 and month >= 4)) else 6
    m_rev = re.search(r"ffmpeg\s+version\s+N-(\d+)", first_line)
    if m_rev:
        return 7 if int(m_rev.group(1)) >= 114000 else 6
    return None


@lru_cache(maxsize=1)
def ffmpeg_filter_complex_script_flag() -> str:
    """Return '-/filter_complex' on FFmpeg 7+ and '-filter_complex_script' on FFmpeg < 7.

    FFmpeg 7.0 deprecated '-filter_complex_script' in favor of '-/filter_complex'
    (and FFmpeg 8+ removed '-filter_complex_script'), while Ubuntu/Colab Linux
    ships FFmpeg 4.4 / 6.x which only supports '-filter_complex_script'.
    """
    major = ffmpeg_major_version()
    if major is not None:
        return "-/filter_complex" if major >= 7 else "-filter_complex_script"

    try:
        proc = subprocess.run(
            ["ffmpeg", "-hide_banner", "-h", "long"],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            errors="replace",
            check=False,
        )
        help_text = (proc.stdout or "") + "\n" + (proc.stderr or "")
        if "-filter_complex_script" in help_text:
            return "-filter_complex_script"
        if proc.returncode == 0 and help_text.strip():
            return "-/filter_complex"
    except OSError:
        pass
    return "-filter_complex_script"


def align_device() -> str:
    env = os.environ.get("ALIGN_DEVICE", "").strip().lower()
    if env in ("cpu", "cuda"):
        return env
    try:
        import torch  # type: ignore

        return "cuda" if torch.cuda.is_available() else "cpu"
    except Exception:
        return "cpu"


def summary() -> dict:
    return {
        "os": platform.system(),
        "cloud_sandbox": is_cloud_sandbox(),
        "nvidia_gpu": has_nvidia_gpu(),
        "cpus": os.cpu_count(),
        "ram_gb": round(total_ram_gb(), 1),
        "remotion_concurrency": remotion_concurrency(),
        "remotion_gl": remotion_gl(),
        "align_device": align_device(),
    }


if __name__ == "__main__":
    import json

    print(json.dumps(summary(), indent=2))
