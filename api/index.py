"""Vercel Python Serverless entrypoint exporting the FastAPI application."""

import sys
from pathlib import Path

_BACKEND_SRC = str(Path(__file__).resolve().parents[1] / "backend" / "src")
if _BACKEND_SRC not in sys.path:
    sys.path.insert(0, _BACKEND_SRC)

from ieee_agent.main import app  # noqa: E402, F401
