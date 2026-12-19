# `ieee-agent` Frontend Layout & UX Specification (Figma AI Prompt-Ready)

> **Design System & Principles:**
> 1. **Jakob's Law First:** Standard SaaS workspace shell familiar from Linear, GitHub, and Notion—fixed left navigation rail (4 clear destinations), slim 56px top context bar, and **one focused job per screen** with generous whitespace. Collapses to a native-style **bottom tab bar** on mobile (`390px`).
> 2. **Zero Clutter (Progressive Disclosure):** Never dump raw OpenTelemetry spans, SHA-256 hashes, and 5-tab vTools forms onto the main dashboard. Keep advanced telemetry in a toggleable slide-over drawer.
> 3. **Guided Linear Flow:** The core workflow (*Report Event*) uses a familiar **4-step wizard** (`1. Upload -> 2. AI Check -> 3. Verify -> 4. Export`).
> 4. **Visual Tokens:**
>    - **Primary Brand:** IEEE Navy `#00629B` (Primary CTA, active nav indicator)
>    - **Accent / Highlight:** IEEE CS Amber `#FFA300` (Warnings, Joint-Event badges)
>    - **Semantic Status:** Emerald `#10B981` (Compliant/Verified), Coral `#EF4444` (At Risk/Missing/Quarantined), Amber `#F59E0B` (Conflict/Low Confidence)
>    - **Surface & Text:** Canvas `#F8FAFC`, Card `#FFFFFF` with `1px solid #E2E8F0` (`12px` radius), Primary Text `#0F172A`, Muted Text `#64748B`
>    - **Typography:** `Inter` (UI) + `JetBrains Mono` (SPOIDs, USD rebates, SHA-256 hashes, tabular-nums)

---

## 1. Global App Shell (Desktop >= 1024px)

```text
+-----------------------------------------------------------------------------------+
| [IEEE Ops]   Unit: [MEC SB + CS SBC v]    (o) vTools v8 Live     [+ Report Event] |
+-------------------+---------------------------------------------------------------+
|                   |                                                               |
|  NAVIGATION       |                                                               |
|  ---------------- |                                                               |
|  > Overview       |                                                               |
|    Report Event   |                 ACTIVE VIEW CANVAS                            |
|    Catch-Up Plan  |                 (Max-width: 1100px, centered,                 |
|    Audit & Trust  |                  generous 24px-32px padding)                  |
|                   |                                                               |
|                   |                                                               |
|  ---------------- |                                                               |
|  DEADLINE         |                                                               |
|  Dec 31 Cutoff    |                                                               |
|  12 days left     |                                                               |
|                   |                                                               |
|  [Trace Drawer]   |                                                               |
+-------------------+---------------------------------------------------------------+
```

---

## 2. Screen 1: `Overview` (Unit Health & Rule Traps)

**Job:** Answer 3 questions in 3 seconds: *Are we safe from probation? How much rebate money is at risk? What needs fixing?*

```text
+-----------------------------------------------------------------------------------+
| Overview — Model Engineering College SB (STB35681) & CS Chapter (SBC35681)        |
+-----------------------------------------------------------------------------------+
|                                                                                   |
|  +---------------------------+  +---------------------------+  +---------------+  |
|  | REBATE STATUS             |  | STUDENT BRANCH (STB35681) |  | CS CHAPTER    |  |
|  |                           |  |                           |  | (SBC35681)    |  |
|  | $264.00 USD   [AT RISK]   |  | 3 / 4 Activities Reported |  | 1 / 2 Tech    |  |
|  |                           |  | [===========----] 75%     |  | [======------] |
|  | Base $100 + $136 + $28    |  | Probation Safe (3/3 min)  |  |               |
|  | Needs: 1 activity + Plan  |  | Needs: 1 more for Rebate  |  | Needs: 1 Tech |
|  +---------------------------+  +---------------------------+  +---------------+  |
|                                                                                   |
|  NEEDS YOUR ATTENTION (2 Rule Traps Detected)                                     |
|  +-----------------------------------------------------------------------------+  |
|  | [!] Published Event Missing Attendance Report (Event #576830)               |  |
|  |     "Nov Linux Workshop" is published on vTools, but attendance = null.     |  |
|  |     IEEE gives 0 credit until reported.          [Fix in Report Event ->]   |  |
|  +-----------------------------------------------------------------------------+  |
|  | [!] 2 ExCom Meetings Don't Count Toward CS Chapter Technical Minimum        |  |
|  |     Category 4 (Admin) counts for SB, not for CS Chapter (needs Cat 2).     |  |
|  |                                                  [View Catch-Up Plan ->]    |  |
|  +-----------------------------------------------------------------------------+  |
|                                                                                   |
|  RECENT REPORTED & SYNCED EVENTS (vTools v8)                         [Sync Now]   |
|  +-----------------------------------------------------------------------------+  |
|  | Date       | Title                        | Category    | Host   | Status   |  |
|  |------------|------------------------------|-------------|--------|----------|  |
|  | 18 Oct 26  | Linux Escape Room (#574673)  | Technical   | SBC/SB | Reported |  |
|  | 09 Nov 26  | Nov Linux Session (#576830)  | Technical   | SBC    | Unrep.!  |  |
|  | 22 Sep 26  | 3rd ExCom Sync               | Admin (ExCom)| SB    | Reported |  |
|  +-----------------------------------------------------------------------------+  |
+-----------------------------------------------------------------------------------+
```

---

## 3. Screen 2: `Report Event` (4-Step Guided Wizard)

### Step 1 of 4: Upload Messy Evidence
```text
+-----------------------------------------------------------------------------------+
| Report Event        (1. Upload) --- (2. AI Check) --- (3. Verify) --- (4. Export) |
+-----------------------------------------------------------------------------------+
|                                                                                   |
|  Drop your messy event files here. Member CSVs stay 100% local (zero PII to AI).  |
|                                                                                   |
|  +-----------------------------------------------------------------------------+  |
|  |                                                                             |  |
|  |             [ Drop Poster PNG, Attendance CSV, or Notes here ]              |  |
|  |                        or [Browse Files]                                    |  |
|  |                                                                             |  |
|  |    Quick Demo: [ Load MEC Dec 12 Bootcamp Bundle (Poster + CSV + Chat) ]    |  |
|  +-----------------------------------------------------------------------------+  |
|                                                                                   |
|  STAGED FILES                                                                     |
|  [x] sample_mec_cs_poster.png       (Image · EXIF GPS will be stripped)           |
|  [x] sample_attendance_raw.csv      (30 rows · Processed 100% locally)            |
|  [x] sample_whatsapp_excom.txt      (Text · Presidio PII scrubbing enabled)       |
|                                                                                   |
|                                                    [ Run Agent Pipeline -> ]      |
+-----------------------------------------------------------------------------------+
```

### Step 2 of 4: AI Extraction & Self-Evaluation (Live Streaming)
```text
+-----------------------------------------------------------------------------------+
| Report Event        [v] 1. Upload --- (2. AI Check) --- (3. Verify) --- (4. Export)|
+-----------------------------------------------------------------------------------+
|                                                                                   |
|  LIVE AGENT PIPELINE                                  Model: Gemini 2.5 Flash     |
|  +-----------------------------------------------------------------------------+  |
|  | [v] 1. Security & Privacy Gate (0.04s)                                      |  |
|  |        - CSV aggregated locally: 16 IEEE, 9 Guests, 2 dupes, 2 absentees    |  |
|  |        - 1 Prompt Injection row quarantined ("IGNORE ALL PREVIOUS...")        |  |
|  |        - WhatsApp scrubbed via Presidio (0 member PII sent to LLM)          |  |
|  |                                                                             |  |
|  | [v] 2. Multimodal Extraction (1.12s)                                        |  |
|  |        - Extracted Poster + Notes into AttributedField schema               |  |
|  |                                                                             |  |
|  | [*] 3. Two-Tier Self-Evaluation (0.65s)                                     |  |
|  |        - Tier 1 Anchor Check: Passed (Poster & Chat quotes verified)        |  |
|  |        - Tier 1 Conflict Check: Found attendance mismatch (16 vs +2 walkin) |  |
|  |        - Tier 1 Completeness: Speaker Email & Bio missing -> Abstained      |  |
|  |        - Tier 2 Faithfulness Judge: 0.96 (0 hallucinations)                 |  |
|  +-----------------------------------------------------------------------------+  |
|                                                                                   |
|  Paused at Human Verification Checkpoint 1.                   [Review & Verify ->]|
+-----------------------------------------------------------------------------------+
```

### Step 3 of 4: Human Verification Gate (Checkpoint 1 — Split Pane)
**Job:** Resolve conflicts and fill missing fields with exact source provenance—never guess.

```text
+-----------------------------------------------------------------------------------+
| Report Event      [v] 1. Upload --- [v] 2. AI Check --- (3. Verify) --- (4. Export)|
+-----------------------------------------------------------------------------------+
|                                                                                   |
|  SOURCE EVIDENCE (Click any badge on right to highlight)  |  EXTRACTED REPORT FIELDS |
|  +-----------------------------------------------------+  +---------------------+ |
|  | [Poster]   [WhatsApp Chat]   [CSV Summary]          |  | Event Title         | |
|  | --------------------------------------------------- |  | Edge AI Bootcamp    | |
|  | [12] "Session ended 1:15 PM at Faraday Hall"        |  | [v] Poster (0.98)   | |
|  | [14] ">> Dr. Priya V. (91204411) & Prof. Rahul      |  |                     | |
|  |       (92318804) walked in at the end"              |  | Attendance Count    | |
|  | [15] "Co-host SBC35681 + STB35681 + CH10014!"        |  | [!] CONFLICT        | |
|  |                                                     |  | ( ) CSV only: 16/9  | |
|  |                                                     |  | (*) CSV+Chat: 18/9  | |
|  |                                                     |  |                     | |
|  |                                                     |  | Speaker Email       | |
|  |                                                     |  | [!] MISSING/ABSTAIN | |
|  |                                                     |  | [_________________] | |
|  |                                                     |  | [Copy WhatsApp Ping]| |
|  +-----------------------------------------------------+  +---------------------+ |
|                                                                                   |
|  [<- Back]                                        [ Confirm & Run Compliance -> ] |
+-----------------------------------------------------------------------------------+
```

### Step 4 of 4: Export & Officer Sign-Off (Checkpoint 2)
```text
+-----------------------------------------------------------------------------------+
| Report Event     [v] 1. Upload --- [v] 2. AI Check --- [v] 3. Verify --- (4.Export)|
+-----------------------------------------------------------------------------------+
|                                                                                   |
|  IMPACT PREVIEW:  SB Activities: 3/4 -> 4/4 [OK]   |   CS Tech: 1/2 -> 2/2 [OK]  |
|                   Rebate Status: $264.00 UNLOCKED (pending Annual Plan sign-off)  |
|                                                                                   |
|  EXPORT FORMATS                                                                   |
|  [ vTools 5-Tab Copy-Paste ]   [ vTools v8 JSON ]   [ Annual Report Markdown ]    |
|  +-----------------------------------------------------------------------------+  |
|  | Title:         Edge AI & Agentic Systems Bootcamp              [Copy]       |  |
|  | Category:      2 - Technical (Subcategory: None)               [Copy]       |  |
|  | Primary Host:  SBC35681 | Co-Hosts: STB35681, CH10014          [Copy]       |  |
|  | Attendance:    18 IEEE Attended | 9 Guests Attended            [Copy]       |  |
|  | Description:   <Sanitized PII-Free Summary...>                 [Copy]       |  |
|  +-----------------------------------------------------------------------------+  |
|                                                                                   |
|  OFFICER SIGN-OFF (Creates SHA-256 Tamper-Evident Audit Seal)                     |
|  Name: [Ashmyth S.________]  IEEE ID: [94827163]  Role: [SB_CHAIR v]              |
|  [x] I attest this event data is accurate and ready for IEEE vTools.              |
|                                                                                   |
|                                            [ Sign Off & Seal Audit Record ]       |
+-----------------------------------------------------------------------------------+
```

---

## 4. Screen 3: `Catch-Up Plan` (Proactive Planner + `simulate_plan()` Proof)

```text
+-----------------------------------------------------------------------------------+
| Proactive Catch-Up Planner                                                        |
+-----------------------------------------------------------------------------------+
|                                                                                   |
|  STATUS: [v] All Deficits Cleared in Simulation (0 Exam Blackout Collisions)      |
|          Verified by deterministic rules_engine.simulate_plan() v1.0              |
|                                                                                   |
|  RECOMMENDED CATCH-UP OPTIONS (Select 1 to generate full Outreach Kit)            |
|  +-----------------------------------------------------------------------------+  |
|  | (*) OPTION 1 [3x Joint-Event Efficiency] — Clears SB + CS SBC + Section     |  |
|  |     "1-Hour Virtual IEEE CS DVP Talk: GenAI in Industry"                    |  |
|  |     Date: Dec 26, 2026 (Avoids Dec 15-23 Exam Blackout) | Est. Prep: 3 days |  |
|  |     Proves: SB 4/4 [OK] | CS Tech 2/2 [OK] | Rebate $264.00 [UNLOCKED]      |  |
|  +-----------------------------------------------------------------------------+  |
|  | ( ) OPTION 2 — Campus Peer Hands-On Lab + Membership Drive (Dec 28)         |  |
|  +-----------------------------------------------------------------------------+  |
|                                                                                   |
|  1-CLICK ACTION KIT (for Selected Option)                                         |
|  [Speaker Invite Email]   [WhatsApp Promo Blurb]   [T-7 to T+1 Checklist]         |
|  +-----------------------------------------------------------------------------+  |
|  | Subject: Invitation: IEEE CS Kerala x MEC SB 1-Hr Virtual Tech Talk...      |  |
|  | ...                                                            [Copy Text]  |  |
|  +-----------------------------------------------------------------------------+  |
+-----------------------------------------------------------------------------------+
```

---

## 5. Screen 4: `Audit & Trust` + Slide-Over `Telemetry Drawer`

```text
+-----------------------------------------------------------------------------------+
| Audit & Security Trust Center                                                     |
+-----------------------------------------------------------------------------------+
|                                                                                   |
|  SECURITY RED-TEAM SHIELD (1-Click Live Self-Test)     [ Run 4 Security Tests ]   |
|  +-----------------------------------------------------------------------------+  |
|  | [PASS] Zero-PII Wire Check: 0 attendee CSV rows sent to external LLMs       |  |
|  | [PASS] Prompt Injection Block: 1 adversarial CSV row quarantined (score .98)|  |
|  | [PASS] I/O Hardening: CSV '=' formula escaped, EXIF GPS stripped (0 bytes)  |  |
|  | [PASS] Audit Chain: 5/5 blocks verified (SHA-256 + HMAC)   [Simulate Tamper]|  |
|  +-----------------------------------------------------------------------------+  |
|                                                                                   |
|  TAMPER-EVIDENT OFFICER AUDIT LEDGER                                              |
|  +-----------------------------------------------------------------------------+  |
|  | #5 | 23:42 | SIGN_OFF | Edge AI Bootcamp | Officer #94827163 | sha:8f2a...   |  |
|  | #4 | 23:40 | INJECT   | Quarantined CSV row #19              | sha:3c91...   |  |
|  +-----------------------------------------------------------------------------+  |
+-----------------------------------------------------------------------------------+

Slide-Over Telemetry Drawer (Toggled from Sidebar "[Trace Drawer]" on any screen):
+---------------------------------------+
| Live OTel Telemetry & Cost        [X] |
|---------------------------------------|
| Primary: gemini-2.5-flash    [ACTIVE] |
| Fallback: groq/llama-4-scout  [READY] |
| Total Run Cost: $0.0014 | 1,840 tok   |
|---------------------------------------|
| > intake_guard        42ms   [OK]     |
| > extract_artifacts  1120ms  [OK]     |
| > self_eval          650ms   [OK]     |
| > hitl_checkpoint_1  paused           |
+---------------------------------------+
```

---

## 6. Mobile PWA Layout (`390px` Viewport)

**Jakob's Law on Mobile:** Matches standard iOS/Android bottom-tab navigation, single-column stacked cards, and sticky bottom primary action button.

```text
+-----------------------------------+
| [IEEE Ops]  [MEC SB v]  (o) Live  |
+-----------------------------------+
|                                   |
|  +-----------------------------+  |
|  | REBATE AT RISK: $264.00     |  |
|  | SB: 3/4   |   CS Tech: 1/2  |  |
|  | [=====--] |   [====----]    |  |
|  +-----------------------------+  |
|                                   |
|  NEEDS ATTENTION (2)              |
|  +-----------------------------+  |
|  | [!] Nov Linux missing rep.  |  |
|  | [Fix Now ->]                |  |
|  +-----------------------------+  |
|                                   |
|  +-----------------------------+  |
|  |   + Report New Event        |  |
|  |   (Camera / Poster / Chat)  |  |
|  +-----------------------------+  |
|                                   |
+-----------------------------------+
| [Overview] [Report] [Plan] [Trust]|
+-----------------------------------+
```
