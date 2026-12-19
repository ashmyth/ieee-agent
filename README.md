# `ieee-agent` — Agentic AI for IEEE Chapter Operations & Compliance

Built for **Agentic AI for IEEE (Track 3: Chapter Operations)** — *IEEE Computer Society Kerala Chapter · IEEE YESS 2026*.

## The Problem
IEEE Student Branches, Technical Chapters, and Sections risk **probation**, **forfeited annual rebates (`$200–$264+ USD`)**, and **missed awards** because event evidence sits scattered across posters, WhatsApp chats, and messy Google Forms CSVs—and volunteer ExComs rotate every year without knowing MGA §3.4 / §9.7 reporting rules.

## What `ieee-agent` Does
1. **Syncs Live IEEE vTools `v8` Baseline** (`events.vtools.ieee.org/RST/events/api/public/v8/`) with automatic write-through cache + offline Kerala 2026 snapshot fallback.
2. **Enforces Zero-PII-to-LLM Privacy:** Attendance CSVs are deduplicated and tallied **100% locally in Python** (`0` attendee rows ever sent to external LLMs). Free-text WhatsApp notes pass through **Microsoft Presidio** (`en_core_web_sm` + custom 8-digit IEEE ID, Indian mobile, and API key recognizers).
3. **Quarantined Multimodal Extraction & Two-Tier Self-Evaluation (VReAct):** Extracts event details via `AsyncOpenAI` Multi-Provider Router (`Groq qwen/qwen3.8-27b` Vision $\rightarrow$ `openai/gpt-oss-120b` failover) + `Instructor`, verified by zero-cost deterministic gates (`rapidfuzz` quote anchoring, placeholder blocklist, CSV arithmetic checks) and a batched `temperature=0.0` faithfulness judge.
4. **Two-Stage Durable Human Verification (LangGraph `interrupt()`):**
   - **Checkpoint 1:** Split-pane provenance review, conflict arbitration (e.g., CSV vs. walk-in faculty), and 1-click WhatsApp/Email outreach for missing speaker email/bio (never hallucinated!).
   - **Checkpoint 2:** Mandatory IEEE Officer attestation producing a tamper-evident **SHA-256 + HMAC Audit Seal**.
5. **Proactive Catch-Up Planner + Closed-Loop `simulate_plan()`:** Proposes joint-event blueprints (e.g., 3-way co-hosted virtual DVP talk) and mathematically proves all deficits are cleared without colliding with university exam blackouts.

## Architecture & Best-of-Breed Stack
- **LLM Gateway & Failover:** Lightweight `AsyncOpenAI` multi-provider router (`Groq qwen/qwen3.8-27b` Vision $\rightarrow$ `openai/gpt-oss-120b`)
- **Structured Multimodal Extraction:** `instructor` + `Pydantic v2`
- **Stateful Graph & HITL:** `langgraph` + `AsyncSqliteSaver` (with HMAC-signed cold-start `state_token` rehydration for serverless)
- **Security & Privacy:** Pure-Python + optional `presidio-analyzer` / `spacy`, `filetype`, `defusedcsv`, `nh3`, `slowapi`, `Pillow`
- **Tool Protocol:** Optional `fastmcp` v4 (`stdio` & local FastAPI `/mcp-server/mcp`)
- **API & Observability:** `fastapi`, `sse-starlette`, `opentelemetry-sdk`, `structlog`

## Quick Start (Full Stack: FastAPI + React/Vite)
```bash
cp .env.example .env
python3 -m pip install -e ".[dev]"

# Optional: full spaCy/Presidio local NER model (pure-Python PII vault runs automatically if omitted)
python3 -m pip install -e ".[local-nlp]"
python3 -m pip install "https://github.com/explosion/spacy-models/releases/download/en_core_web_sm-3.8.0/en_core_web_sm-3.8.0-py3-none-any.whl"

# Run full test suite
python3 -m pytest tests/ -v

# Start backend server
PYTHONPATH=backend/src python3 -m uvicorn ieee_agent.main:app --reload --port 8000

# Start frontend console
cd frontend && npm ci && npm run dev
```
Open:
- **IEEE Operations Console (Frontend):** `http://localhost:5173`
- **OpenAPI Docs:** `http://localhost:8000/docs`
- **MCP Server (stdio):** `PYTHONPATH=backend/src python3 -m ieee_agent.tools.mcp_server`
