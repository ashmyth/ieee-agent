# `ieee-agent` Master Implementation Plan: Production-Grade IEEE Chapter Operations & Compliance Agent

> [!IMPORTANT]
> **Architectural Philosophy:** Instead of overloading one framework for everything, every layer of `ieee-agent` uses a **dedicated best-of-breed framework** empirically verified for zero dependency conflicts on Python 3.12 + Node 22, strict neuro-symbolic separation (zero LLM arithmetic/compliance guessing), two-tier self-evaluation, OWASP Agentic AI security hardening, and durable two-stage Human-in-the-Loop (HITL) verification.

---

## 1. Layer-by-Layer Best-of-Breed Production Stack

| Layer | Dedicated Framework | Exact Role & Why It Beats a Monolith |
|---|---|---|
| **1. LLM Gateway & Resilience** | **LiteLLM (`litellm.Router`)** | Multi-provider routing (`gemini/gemini-2.5-flash` primary $\rightarrow$ automatic 429/503 failover to vision-capable `groq/meta-llama/llama-4-scout-17b-16e-instruct`), cooldowns, token/USD cost tracking, and per-run execution budget circuit breakers. |
| **2. Multimodal Structured Extraction** | **Instructor + Pydantic v2** | Wraps `router.acompletion` directly (`instructor.from_litellm`) to enforce `AttributedField[T]` schemas with mandatory source `EvidenceSpan`s and automatic `ValidationError` re-asking—without pulling in competing agent runtimes. |
| **3. Stateful Graph & Durable HITL** | **LangGraph + `AsyncSqliteSaver`** | Used *strictly* as a typed cyclical state machine (zero legacy `langchain` chains). Drives bounded `Draft -> Self-Eval -> Revise` loops and durable `interrupt()` / `Command(resume=...)` human verification checkpoints that survive server restarts. |
| **4. Self-Evaluation & Plan Proof** | **VReAct Deterministic Gates + `rapidfuzz` + `Instructor` Judge + `pytest`** | **Tier 1 ($0, <2ms):** Schema/abstention check, `rapidfuzz` quote-anchor verification, cross-artifact date/attendance reconciliation, and closed-loop `simulate_plan()` proof. **Tier 2 (<800ms):** Batched `temperature=0.0` faithfulness judge + CI golden dataset suite. |
| **5. Privacy, Security & Guardrails** | **Microsoft Presidio (`en_core_web_sm`) + `defusedcsv` + `filetype` + `nh3` + `slowapi`** | **Zero-PII-to-LLM** local CSV aggregation; Presidio PII tokenization (`IEEE_MEMBER_ID`, `+91` phones, emails, API keys); 4-layer indirect prompt-injection firewall + CaMeL privilege separation (`tools=[]`); Pillow EXIF GPS stripping; `nh3` Rust XSS sanitization; SHA-256 + HMAC audit chain. |
| **6. Tool Interoperability Protocol** | **FastMCP v4 (`fastmcp`)** | Registers pure Python IEEE domain tools once—callable at `0ms` in-process inside LangGraph *and* mounted at `/mcp-server/mcp` (HTTP) + `stdio` CLI for Claude Desktop, Cursor, and Gemini CLI. |
| **7. Live IEEE Data & Persistence** | **FastAPI + `sse-starlette` + `SQLModel` (`aiosqlite` WAL) + Live vTools `v8` Client** | Queries real `events.vtools.ieee.org/RST/events/api/public/v8/` endpoints via DNS-pinned `SafeVToolsClient` (with write-through cache + bundled 2026 Kerala offline snapshot); streams live graph & span events over SSE. |
| **8. Observability** | **OpenTelemetry SDK + `structlog`** | W3C distributed spans across FastAPI, LangGraph nodes, LiteLLM model/fallback calls, self-eval scores, and MCP tools via `DualSinkSpanProcessor` (SQLite + live UI Telemetry Drawer—works with zero external SaaS keys, OTLP-export ready). |
| **9. Frontend Operations Console** | **React 19 + TypeScript + Vite 8 + Tailwind CSS v4 + Lucide** | Purpose-built **IEEE Chapter Operations Console** (IEEE Navy `#00629B` / CS Amber `#FFA300`): Rebate & Compliance Health Bar, Split-Pane Evidence & HITL Gate, Catch-Up Action Kit, OTel Trace Waterfall, and Live Security Red-Team Drawer. |

---

## 2. System Architecture & LangGraph Execution Flow

```mermaid
flowchart TD
    subgraph Ingress["1. Hardened Security Ingress (0 LLM Tokens)"]
        U["Uploads: Poster PNG + Raw Attendance CSV + WhatsApp Notes"] --> IG["intake_guard_node\n• filetype magic-byte & Pillow EXIF GPS strip\n• Local Python CSV Aggregator (0 rows to LLM, HMAC email dedup)\n• Presidio PII Scrubbing + 4-Layer Prompt-Injection Quarantine"]
    end

    subgraph Sync["2. IEEE vTools v8 Baseline"]
        VT["vtools_sync_node\n• Live vTools API v8 (span/id bounded, SSRF-locked)\n• Write-through cache + Kerala 2026 Offline Snapshot"]
    end

    IG --> EXT
    VT --> COMP1["rules_engine.py (Baseline Audit & 7 Rule Traps)"]

    subgraph ExtractLoop["3. Quarantined Extraction & Two-Tier Self-Eval (Max 2 Retries)"]
        EXT["extract_artifacts_node\n• LiteLLM Router (Gemini 2.5 Flash -> Groq Llama-4-Scout)\n• Instructor AttributedField[T] (tools=[], metric-free CaMeL schema)"] --> G1["self_eval_extraction_node\n• Tier 1A: Completeness & Abstention Gate (blocks fake @example/TBD)\n• Tier 1B: rapidfuzz Evidence Anchor Check\n• Tier 1C: Cross-Artifact Date & CSV Headcount Reconciliation\n• Tier 2: Temp-0 Batched Faithfulness Judge"]
        G1 -->|"Retryable Error & attempt < 2\n(Verified ledger frozen)"| EXT
    end

    G1 -->|"Missing Mandatory Field, Conflict,\nor Ready for Review"| HITL1["HITL Checkpoint 1: human_review_extraction\n• LangGraph interrupt() (idempotent)\n• Provenance Badges + Conflict Selector\n• 1-Click WhatsApp/Email Outreach for Missing Speaker Bio/Email"]

    HITL1 -->|"Command(resume=APPROVE_OR_EDIT)\n+ Re-run Tier 1 Gate on Human Edits"| COMP2["compliance_engine_node\n• Pure Python MGA §3.4 & §9.7 Rules\n• Mode 1: SB ($100 + $2/SB + $1/SBC) + SBC (>=2 Tech)\n• Mode 2: Section Chapter ($200 + >=2 Tech)\n• Mode 3: Section (>=5 Events + NextGen +/-10%)"]

    COMP2 -->|"Deficit > 0"| PLAN
    COMP2 -->|"All Compliant"| FMT

    subgraph PlanLoop["4. Proactive Catch-Up Planner & Mathematical Proof (Max 2 Retries)"]
        PLAN["catchup_planner_node\n• Proposes Joint-Event Blueprints + Outreach Kit"] --> SIM["PlanSimulationGate: simulate_plan()\n• Proves all OU deficits cleared simultaneously\n• Verifies 0 exam blackout / deadline collisions"]
        SIM -->|"Residual Deficit or Blackout Collision\n& attempt < 2"| PLAN
    end

    SIM -->|"Mathematically Proven"| FMT["format_deliverables_node\n• vTools 5-Tab Copy-Paste + v8 JSON (Public PII Sanitized)\n• Section / Society Annual Report Markdown\n• Catch-Up Action Kit"]

    FMT --> HITL2["HITL Checkpoint 2: human_signoff_final\n• Mandatory Officer Attestation (Name, 8-digit IEEE ID, Role)\n• Human Edit Diff Summary + Simulation Proof Card"]

    HITL2 -->|"Command(resume=SIGN_OFF)"| COMMIT["commit_and_seal_node\n• nh3 XSS Sanitization & defusedcsv Formula Guard\n• Append SHA-256 + HMAC Audit Seal Block"]
```

---

## 3. Deep-Dive Specifications per Subsystem

### 3.1 Verified IEEE Domain Rules & Live vTools `v8` Integration
- **Authentic Live Kerala SPOIDs & Endpoints (`/RST/events/api/public/v8/events/list.json`):**
  - Bounded strictly with `span=` or `id=` (`timeout=4.0s`) and filtered across `primary-host` + `cohosts` so virtual Kerala events (where vTools sets `state_id=null`) are never missed.
  - Pre-configured authentic Kerala OUs: **MEC Kochi SB (`STB35681`) + MEC Computer Society SBC (`SBC35681`)**, **IEEE Computer Society Kerala Chapter (`CH10014`)**, and **IEEE Kerala Section (`R00145`, Region `"R0"`)**.
  - **3-Tier Resilience:** Live vTools `v8` API $\rightarrow$ write-through disk cache $\rightarrow$ bundled `vtools_kerala_2026_snapshot.json` (with a 1-click **"Simulate Venue Wi-Fi Drop"** toggle in the UI header).
- **7 Real-World IEEE Rule Traps Caught in Plain Python (`rules_engine.py`):**
  1. `TRAP_ADMIN_NOT_TECHNICAL`: `Category 4 (Administrative/ExCom)` & `Category 3 (Social)` count toward SB activity totals, *never* toward SBC/Chapter `>= 2 Technical (Category 2)` minimums.
  2. `TRAP_PUBLISHED_NOT_REPORTED`: Event is `publish: true` on vTools and in the past, yet `report_submitted == null` / `ieee-attending == null` (0 MGA credit—caught on real 2026 Kerala vTools data!).
  3. `TRAP_LOCAL_UNREPORTED_DRAFT`: Reconciles local evidence against vTools and computes exact `$ USD` unlocked (`$264.00` for demo SB; `$200.00` for Section Chapter).
  4. `TRAP_MISSING_COHOST_ATTRIBUTION`: Flags missing parent SB or Section Chapter co-host tags and recommends 3-way co-hosting (`SBC35681 + STB35681 + CH10014`).
  5. `TRAP_PUBLIC_VTOOLS_PII_LEAK`: Blocks phone numbers, emails, and member IDs from public `description` and `virtual-info` HTML before vTools export.
  6. `TRAP_CSV_ATTENDANCE_INFLATION`: Removes duplicate form submissions, filters `Checked_In=No` absentees, and downgrades malformed 7-digit member IDs to unverified guests.
  7. `TRAP_DEADLINE_URGENCY_CASCADE`: Tracks exact countdowns to `Dec 31` activity cutoff, `Feb 1` SB Annual Plan (`sbr.vtools.ieee.org`), `Feb 20` NextGen `+10%` early bonus, and `Mar 15` `-10%` penalty.

### 3.2 Two-Tier Self-Evaluation & Closed-Loop Verification
- **Structured Grounding (`AttributedField[T]`):** Every LLM-extracted field carries `value`, `status` (`GROUNDED`, `ABSTAINED_MISSING`, `CONFLICT`, `LOW_CONFIDENCE`, `HUMAN_VERIFIED`), `evidence: list[EvidenceSpan]`, and `faithfulness_score`.
- **Zero-Hallucination Abstention:** Missing mandatory vTools fields (such as Speaker Email or 50+ char Speaker Bio) are marked `ABSTAINED_MISSING` rather than retried into hallucination, automatically generating a 1-click WhatsApp/Email request draft for Checkpoint 1.
- **Closed-Loop `simulate_plan()` Gate:** Proposed Catch-Up events are fed back into `rules_engine.simulate_plan()` to verify simultaneous multi-OU deficit resolution and zero overlap with exam blackout dates before reaching the user.
- **Loop Safety:** `MAX_RETRIES = 2`, frozen `verified_fields_ledger` (so verified fields never regress on retry), SHA-256 duplicate-draft hash circuit breaker, and fail-closed abstention sanitizer.

### 3.3 Security, Privacy & Tamper-Evident Governance
- **Zero-PII-to-LLM Attendance Pipeline:** Raw CSV rows never enter any LLM prompt. `process_attendance_csv_locally()` computes `AttendanceSummary` locally using ephemeral `HMAC-SHA256` email deduplication and 8-digit IEEE Member ID validation.
- **Presidio Free-Text Vault:** WhatsApp chat notes pass through `PresidioTextVault` (`en_core_web_sm` + custom `IEEE_MEMBER_ID`, Indian `+91` phone, and `API_SECRET_TOKEN` recognizers) with `speaker_allowlist` so public speaker credits remain intact while student PII becomes `<PERSON_1>`, `<PHONE_1>`, `<IEEE_ID_1>`.
- **CaMeL Privilege Separation & Prompt-Injection Quarantine:** Untrusted artifacts are scanned for unicode smuggling and heuristic injection patterns (`score >= 0.60` $\rightarrow$ quarantined and logged), wrapped in random-nonce XML tags, and processed with `tools=[]` into metric-free schemas so prompt injections cannot alter attendance counts or rebate amounts.
- **1-Click Judge Showcase ("Red-Team Shield"):** Interactive drawer running 4 live proofs in `<2s`: (1) Outbound LLM Wire Inspector (`0` PII bytes), (2) Prompt-Injection & `$5,000` Rebate Hijack Quarantine, (3) CSV Formula / Polyglot / EXIF GPS Neutralization, and (4) Live SHA-256 Audit Chain Tamper Detection toggle.

### 3.4 Two-Stage Durable Human Verification (HITL)
- **Idempotent LangGraph `interrupt()` Nodes:** Zero side effects or LLM calls occur inside `human_review_extraction` or `human_signoff_final` prior to `interrupt()`.
- **Checkpoint 1 (Evidence & Conflict Gate):** Side-by-side source viewer (`Poster`, `WhatsApp`, `CSV`), provenance badges, radio-button conflict resolver (e.g., CSV `16 IEEE` vs. WhatsApp `+2 faculty walk-ins = 18 IEEE`), inline field editor with `FieldEditDiff` tracking, and 1-click speaker outreach draft. Post-edit deterministic validation catches human typos before advancing.
- **Checkpoint 2 (Officer Sign-Off & Cryptographic Seal):** Requires Officer Name, 8-digit IEEE Member ID, Role (`SB_CHAIR`, `SB_SECRETARY`, `SB_COUNSELOR`, `CHAPTER_CHAIR`), and attestation checkbox, producing a downloadable `ImmutableAuditSeal` receipt chained via `SHA-256` + `HMAC`.

---

## 4. Planned Repository Structure (`/home/antigravity/ashmyth/ieee-agent`)

```text
/home/antigravity/ashmyth/ieee-agent/
├── LICENSE                                  # MIT License (per Hackathon Guide)
├── README.md                                # Problem, Architecture, Setup, MCP config, Security & Eval docs
├── .gitignore                               # Protects .env, runtime SQLite DBs, raw private CSVs
├── .env.example                             # GEMINI_API_KEY, GROQ_API_KEY, AUDIT_HMAC_SECRET, budget caps
├── pyproject.toml                           # Verified zero-conflict Python 3.12 dependencies + pytest markers
├── data/
│   ├── snapshots/
│   │   └── vtools_kerala_2026_snapshot.json # Authentic vTools v8 Kerala baseline + categories snapshot
│   ├── demo_evidence/
│   │   ├── sample_mec_cs_poster.png         # Generated MEC x CS SBC x CS Kerala Bootcamp poster
│   │   ├── sample_attendance_raw.csv        # 30 realistic messy rows (dupes, absentees, typo ID, 1 injection row)
│   │   └── sample_whatsapp_excom.txt        # ExCom chat (+2 faculty walk-ins, co-host note, missing speaker bio)
│   └── runtime/                             # Git-ignored WAL SQLite: app.db & checkpoints.db
├── backend/
│   └── src/ieee_agent/
│       ├── config.py                        # pydantic-settings with SecretStr & execution budgets
│       ├── main.py                          # FastAPI lifespan, CORS, slowapi, OTel, /mcp-server mount
│       ├── schemas/                         # Pydantic v2 models: OU, events, AttributedField, HITL, SSE, audit
│       ├── security/
│       │   ├── privacy_pipeline.py          # Zero-PII CSV aggregator + PresidioTextVault (IEEE ID / +91 / keys)
│       │   ├── injection_guard.py           # Unicode strip, heuristic quarantine, random-nonce spotlighting
│       │   ├── io_hardening.py              # filetype magic bytes, Pillow EXIF strip, defusedcsv, nh3, SafeVToolsClient
│       │   ├── audit_ledger.py              # Append-only SHA-256 + HMAC chain writer, verifier & tamper simulator
│       │   └── redteam_selftest.py          # 4-vector live security showcase runner
│       ├── domain/
│       │   ├── policy_packs.py              # Mode 1 (SB+SBC), Mode 2 (Section Chapter), Mode 3 (Section) rules
│       │   ├── rules_engine.py              # Pure Python MGA §3.4/§9.7 calculator, 7 traps & simulate_plan()
│       │   ├── vtools_client.py             # 3-tier vTools v8 live API + cache + offline snapshot client
│       │   └── exporters.py                 # vTools 5-tab & v8 JSON exporter, Annual Report MD, Catch-Up Kit
│       ├── gateway/
│       │   ├── router.py                    # LiteLLM Router (Gemini 2.5 Flash -> Groq Llama-4-Scout) + budget guard
│       │   └── structured.py                # Instructor multimodal wrapper + OTel span & cost capture
│       ├── evaluation/
│       │   ├── gates.py                     # Tier 1A/1B/1C/1D deterministic VReAct gates (rapidfuzz + simulate_plan)
│       │   └── judge.py                     # Tier 2 batched temp-0 SemanticFaithfulnessJudge
│       ├── tools/
│       │   └── mcp_server.py                # FastMCP v4 ("ieee-ops-tools") for stdio & Streamable HTTP /mcp
│       ├── graph/
│       │   ├── state.py                     # IEEEAgentGraphState & ledger reducers
│       │   ├── nodes.py                     # Intake, vTools Sync, Extract, Self-Eval, HITL 1, Rules, Plan+Sim, HITL 2, Commit
│       │   └── builder.py                   # StateGraph compilation with AsyncSqliteSaver
│       ├── observability/
│       │   └── tracing.py                   # OTel DualSinkSpanProcessor + structlog PII/key redactor
│       ├── db/                              # SQLModel async engine & tables (runs, spans, audit_chain)
│       └── api/                             # /runs (POST + SSE stream), /verify (HITL resume), /vtools, /security
├── frontend/
│   ├── package.json                         # React 19, TypeScript, Vite 8, Tailwind v4, Lucide
│   └── src/
│       ├── types/                           # Strict TS interfaces matching backend Pydantic schemas
│       ├── hooks/useAgentStream.ts          # SSE consumer + HITL Checkpoint 1 & 2 state reducer
│       └── components/
│           ├── TopMissionBar.tsx            # OU Mode Switcher, Live/Offline vTools toggle, Rebate & Deadline Meter
│           ├── ComplianceTrapBoard.tsx      # Multi-OU progress cards + 7 Rule Traps inspector
│           ├── EvidenceIngestWorkspace.tsx  # 1-click Demo Bundle loader + drag-drop Poster/CSV/WhatsApp
│           ├── ExecutionTracePanel.tsx      # Live LangGraph node stepper + Self-Eval Rubric & Retry badges
│           ├── HitlExtractionGate.tsx       # Checkpoint 1: Provenance viewer, conflict radio, 1-click outreach, inline edit
│           ├── CatchUpPlannerView.tsx       # simulate_plan() verified Joint-Event cards + Speaker/WhatsApp kit
│           ├── DeliverablesAndSignOff.tsx   # Checkpoint 2: vTools 5-tab copy/JSON, Annual Report, Officer SHA-256 Sign-Off
│           └── SecurityTelemetryDrawer.tsx  # OTel trace waterfall, model/fallback/cost meter & Live Red-Team Self-Test
└── tests/
    ├── test_rules_and_traps.py              # 100% deterministic coverage of MGA §3.4, §9.7, 7 traps & simulate_plan()
    ├── test_security_guardrails.py          # Zero-PII CSV, Presidio recognizers, prompt injection, CSV formula, SHA-256 tamper
    ├── test_self_eval_and_hitl.py           # VReAct gates, abstention invariant, LangGraph interrupt/resume cycle
    └── evals/test_golden_scenarios.py       # 6-scenario golden evaluation suite (fast deterministic + optional live LLM)
```

---

## 5. Phased Build & Verification Plan

1. **Phase 1 — Foundation, Security Core & Deterministic IEEE Domain Engine:**
   - Initialize repo (`MIT` license, `.gitignore`, `.env.example`, `pyproject.toml`), install verified Python 3.12 packages + `en_core_web_sm`.
   - Build `security/` (`privacy_pipeline.py`, `injection_guard.py`, `io_hardening.py`, `audit_ledger.py`, `redteam_selftest.py`) and `domain/` (`policy_packs.py`, `rules_engine.py`, `vtools_client.py`, `exporters.py`) + realistic Kerala demo assets (`sample_mec_cs_poster.png`, `sample_attendance_raw.csv`, `sample_whatsapp_excom.txt`, `vtools_kerala_2026_snapshot.json`).
   - Verify immediately with `pytest tests/test_rules_and_traps.py tests/test_security_guardrails.py`.
2. **Phase 2 — Best-of-Breed Agent Core (`LiteLLM` + `Instructor` + `VReAct` Self-Eval + `LangGraph` HITL + `FastMCP`):**
   - Implement `gateway/` (with graceful mock/demo fallback mode if no API key is set yet, plus live Gemini $\rightarrow$ Groq failover when keys are configured), `evaluation/` (Tier 1A–1D gates + Tier 2 faithfulness judge), `tools/mcp_server.py`, and `graph/` (full `StateGraph` with `AsyncSqliteSaver` and Checkpoints 1 & 2).
   - Verify full graph pause/edit/resume and golden eval scenarios via `pytest`.
3. **Phase 3 — FastAPI SSE Backend + OpenTelemetry Dual-Sink Tracing:**
   - Wire `/api/v1/runs`, SSE `/stream`, HITL `/verify`, `/vtools/baseline`, `/security/redteam-selftest`, `/audit/verify`, and `/mcp-server`.
   - Run end-to-end API & SSE integration tests.
4. **Phase 4 — React 19 IEEE Operations Console & End-to-End Polish:**
   - Build the responsive multi-pane React 19 + Tailwind v4 console, verify build (`npm run build`), start daemon preview, test the complete 2-minute live demo workflow end-to-end in the browser, and finalize `README.md`.
