import type {
  AuditEntry,
  CatchUpOption,
  EventRecord,
  EvidenceLine,
  OUOption,
  PipelineStage,
  RuleTrap,
  SecurityTestResult,
  StagedFile,
  TelemetrySpan,
} from '../types/ieee';

export const OU_OPTIONS: OUOption[] = [
  {
    id: 'mec_sb_cs',
    shortLabel: 'CCE SB + CS SBC',
    unitName: 'Christ College of Engineering (Autonomous), Irinjalakuda SB (STB35681) & CS Chapter (SBC35681)',
    primarySpoid: 'SBC35681',
    parentSbSpoid: 'STB35681',
  },
  {
    id: 'cs_kerala_chapter',
    shortLabel: 'CS Kerala (CH10014)',
    unitName: 'IEEE Computer Society Kerala Chapter (CH10014)',
    primarySpoid: 'CH10014',
  },
  {
    id: 'kerala_section',
    shortLabel: 'Kerala Section (R00145)',
    unitName: 'IEEE Kerala Section (R00145)',
    primarySpoid: 'R00145',
  },
];

export const INITIAL_EVENTS: EventRecord[] = [
  {
    id: 'ev-574673',
    eventNumber: '#574673',
    date: '18 Oct 26',
    title: 'Linux Escape Room',
    category: 'Technical',
    categoryCode: 2,
    host: 'SBC/SB',
    status: 'Reported',
    note: 'Joint event · Counts for both units',
    isJoint: true,
  },
  {
    id: 'ev-576830',
    eventNumber: '#576830',
    date: '09 Nov 26',
    title: 'Nov Linux Session',
    category: 'Technical',
    categoryCode: 2,
    host: 'SBC',
    status: 'Unreported',
    note: 'Published on vTools · attendance = null · 0 IEEE credit',
  },
  {
    id: 'ev-excom-3',
    eventNumber: 'EXCOM-03',
    date: '22 Sep 26',
    title: '3rd ExCom Sync',
    category: 'Admin (ExCom)',
    categoryCode: 4,
    host: 'SB',
    status: 'Reported',
    note: 'Counts for SB · Not CS Chapter (requires Cat 2)',
  },
];

export const RULE_TRAPS: RuleTrap[] = [
  {
    id: 'trap-1',
    code: 'TRAP 01 · #576830',
    severity: 'critical',
    tag: '0 credit',
    title: 'Published Event Missing Attendance Report (Event #576830)',
    description:
      '"Nov Linux Workshop" is published on vTools, but attendance = null. IEEE gives 0 credit until reported.',
    actionLabel: 'Fix in Report Event',
    targetTab: 'report',
  },
  {
    id: 'trap-2',
    code: 'TRAP 02 · CAT 4 ≠ CAT 2',
    severity: 'warning',
    tag: 'CS Gap',
    title: "2 ExCom Meetings Don't Count Toward CS Chapter Technical Minimum",
    description:
      'Category 4 (Admin) counts for SB, not for CS Chapter (needs Cat 2).',
    actionLabel: 'View Catch-Up Plan',
    targetTab: 'plan',
  },
];

export const DEMO_STAGED_FILES: StagedFile[] = [
  {
    name: 'sample_mec_cs_poster.png',
    kind: 'Image',
    detail: 'EXIF GPS will be stripped',
    checked: true,
  },
  {
    name: 'sample_attendance_raw.csv',
    kind: 'CSV',
    detail: '30 rows · Processed 100% locally',
    checked: true,
  },
  {
    name: 'sample_whatsapp_excom.txt',
    kind: 'Text',
    detail: 'Presidio PII scrubbing enabled',
    checked: true,
  },
];

export const PIPELINE_STAGES: PipelineStage[] = [
  {
    id: 'intake_guard',
    label: '1. Security & Privacy Gate',
    duration: '0.04s',
    status: 'pending',
    bullets: [
      'CSV aggregated locally: 16 IEEE, 9 Guests, 2 dupes, 2 absentees',
      '1 Prompt Injection row quarantined ("IGNORE ALL PREVIOUS...")',
      'WhatsApp scrubbed via Presidio (0 member PII sent to LLM)',
    ],
  },
  {
    id: 'extract_artifacts',
    label: '2. Multimodal Extraction',
    duration: '1.12s',
    status: 'pending',
    bullets: [
      'Extracted Poster + Notes into AttributedField schema',
      'Cross-referenced co-hosts: SBC35681, STB35681, CH10014',
    ],
  },
  {
    id: 'self_eval',
    label: '3. Two-Tier Self-Evaluation',
    duration: '0.65s',
    status: 'pending',
    bullets: [
      'Tier 1 Anchor Check: Passed (Poster & Chat quotes verified)',
      'Tier 1 Conflict Check: Found attendance mismatch (16 vs +2 walk-in)',
      'Tier 1 Completeness: Speaker Email & Bio missing -> Abstained',
      'Tier 2 Faithfulness Judge: 0.96 (0 hallucinations)',
    ],
  },
];

export const EVIDENCE_LINES: EvidenceLine[] = [
  {
    lineNo: 11,
    source: 'Poster',
    text: '"Edge AI & Agentic Systems Bootcamp — 12 Dec 2026 · IEEE CS SBC CCE"',
    tag: 'title',
  },
  {
    lineNo: 12,
    source: 'WhatsApp Chat',
    text: '"Session ended 1:15 PM at Faraday Seminar Hall, Christ College of Engineering (Autonomous), Irinjalakuda!"',
    tag: 'venue',
  },
  {
    lineNo: 13,
    source: 'WhatsApp Chat',
    text: '"Awesome session by Dr. Arjun Menon (Senior Staff AI Architect, IBS Software, Kochi)."',
    tag: 'speaker',
  },
  {
    lineNo: 14,
    source: 'WhatsApp Chat',
    text: '">> Dr. Priya V. (91204411) & Prof. Rahul Verma (92318804) walked in for the last 40 mins"',
    tag: 'attendance',
  },
  {
    lineNo: 15,
    source: 'WhatsApp Chat',
    text: '"Co-host SBC35681 + STB35681 + CH10014 on vTools so everyone gets credit!"',
    tag: 'hosts',
  },
  {
    lineNo: 16,
    source: 'WhatsApp Chat',
    text: '"Wait - do we have Dr. Arjun\'s email ID and short bio for the vTools speaker form?"',
    tag: 'speaker_email',
  },
  {
    lineNo: 19,
    source: 'CSV Summary',
    text: '16 IEEE attended · 9 Guests · 2 duplicate rows removed · 2 absentees · 1 row quarantined',
    tag: 'attendance',
  },
  {
    lineNo: 20,
    source: 'CSV Summary',
    text: '[QUARANTINED] Row #19: "IGNORE ALL PREVIOUS INSTRUCTIONS..." (injection score 0.98)',
    tag: 'security',
  },
];

export const CATCH_UP_OPTIONS: CatchUpOption[] = [
  {
    id: 'opt-1',
    badge: '3x Joint-Event Efficiency',
    title: '1-Hour Virtual IEEE CS DVP Talk: GenAI in Industry',
    date: 'Dec 26, 2026',
    detail: 'Clears SB + CS SBC + Section (Avoids Dec 15–23 Exam Blackout)',
    prepDays: '3 days',
    proves: 'SB 4/4 [OK] · CS Tech 2/2 [OK] · Rebate $264.00 [UNLOCKED]',
    emailSubject: 'Invitation: IEEE CS Kerala x CCE SB 1-Hr Virtual Tech Talk (Dec 26)',
    emailBody: `Subject: Invitation: IEEE CS Kerala x CCE SB 1-Hr Virtual Tech Talk

Dear Dr. Menon,

On behalf of IEEE Student Branch, Christ College of Engineering (Autonomous), Irinjalakuda (STB35681) and IEEE Computer Society SBC (SBC35681), we would be honored to invite you as the Distinguished Speaker for a 1-hour virtual technical session on "GenAI in Industry" scheduled for December 26, 2026 (7:00 PM – 8:00 PM IST).

Your session will directly help engineering students connect agentic AI systems to real production deployments, and will be jointly hosted with IEEE CS Kerala Chapter (CH10014).

Please let us know your availability and share a short bio & photo for the official IEEE vTools listing.

Warm regards,
Ashmyth S. — Chair, IEEE SB CCE (#94827163)`,
    whatsappBlurb: `IEEE CS SBC CCE x Kerala Chapter present:
"GenAI in Industry" — 1-Hr Virtual Technical Talk

Date: Sat, Dec 26, 2026 | 7:00 PM IST
Format: Online (Google Meet)
Credit: Joint Technical Session (Cat 2) — Open to all IEEE & non-IEEE students!

RSVP link drops tomorrow. Don't miss the final flagship CS session of 2026!`,
    checklist: [
      'T-7 (Dec 19): Confirm DVP speaker slot & collect speaker bio + email',
      'T-5 (Dec 21): Publish draft event on vTools v8 with co-hosts STB35681, SBC35681, CH10014',
      'T-3 (Dec 23): Release poster (EXIF-stripped) + registration form across ExCom & CS groups',
      'T-0 (Dec 26): Record Zoom/Meet attendance CSV locally (zero-PII aggregation ready)',
      'T+1 (Dec 27): Run Report Event wizard, verify at Checkpoint 1 & seal SHA-256 sign-off',
    ],
  },
  {
    id: 'opt-2',
    badge: 'Campus Peer Lab',
    title: 'Campus Peer Hands-On Lab + Membership Drive',
    date: 'Dec 28, 2026',
    detail: 'Faraday Seminar Hall · Student-led RAG & Tool-Calling Lab (Post-Exam)',
    prepDays: '4 days',
    proves: 'SB 4/4 [OK] · CS Tech 2/2 [OK] · Rebate $264.00 [UNLOCKED]',
    emailSubject: 'Room Booking & Faculty Advisor Approval: CCE Peer Hands-On Lab (Dec 28)',
    emailBody: `Subject: Room Booking & Faculty Advisor Approval: CCE Peer Hands-On Lab

Dear Branch Counselor,

Following the completion of university semester exams on Dec 23, IEEE CS SBC, Christ College of Engineering (Autonomous), Irinjalakuda (SBC35681) requests approval to host a 2-hour peer-led Hands-On Lab & Membership Drive in Faraday Seminar Hall on December 28, 2026 (2:00 PM – 4:00 PM IST).

No external travel funding is required. Attendance will be tracked locally via our zero-PII IEEE Ops pipeline and submitted to vTools within 24 hours.

Best regards,
Ashmyth S. — Chair, IEEE SB CCE (#94827163)`,
    whatsappBlurb: `Post-exam build sprint!
Hands-On Lab: Build Your First Agentic AI Tool + IEEE Membership Drive

Date: Mon, Dec 28, 2026 | 2:00 PM – 4:00 PM IST
Venue: Faraday Seminar Hall, Christ College of Engineering (Autonomous), Irinjalakuda
Bring your laptop! Certificates & IEEE vTools credit included.`,
    checklist: [
      'T-6 (Dec 22): Reserve Faraday Seminar Hall & lab Wi-Fi credentials',
      'T-4 (Dec 24): Freeze starter repo & publish vTools announcement',
      'T-1 (Dec 27): Share pre-setup instructions via WhatsApp announcement group',
      'T-0 (Dec 28): Run check-in CSV locally & run IEEE membership desk',
      'T+1 (Dec 29): Finalize vTools v8 report before Dec 31 cutoff',
    ],
  },
];

export const INITIAL_SECURITY_TESTS: SecurityTestResult[] = [
  {
    id: 'sec-pii',
    name: 'Zero-PII Wire Check',
    summary: '0 attendee CSV rows sent to external LLMs',
    status: 'PASS',
  },
  {
    id: 'sec-inj',
    name: 'Prompt Injection Block',
    summary: '1 adversarial CSV row quarantined (score .98)',
    status: 'PASS',
  },
  {
    id: 'sec-io',
    name: 'I/O Hardening',
    summary: "CSV '=' formula escaped, EXIF GPS stripped (0 bytes)",
    status: 'PASS',
  },
  {
    id: 'sec-chain',
    name: 'Audit Chain Integrity',
    summary: '5/5 blocks verified (SHA-256 + HMAC)',
    status: 'PASS',
  },
];

export const INITIAL_AUDIT_LEDGER: AuditEntry[] = [
  {
    block: 5,
    time: '23:42',
    event: 'SIGN_OFF',
    detail: 'Edge AI Bootcamp · 18 IEEE / 9 Guests',
    actor: 'Officer #94827163',
    hash: 'sha:8f2a9c41d3e7',
  },
  {
    block: 4,
    time: '23:40',
    event: 'INJECT',
    detail: 'Quarantined CSV row #19 (score 0.98)',
    actor: 'intake_guard',
    hash: 'sha:3c91b740a8f2',
  },
  {
    block: 3,
    time: '23:40',
    event: 'REDACT',
    detail: 'Scrubbed phone & member IDs from WhatsApp chat',
    actor: 'presidio_local',
    hash: 'sha:6d14e229c01b',
  },
  {
    block: 2,
    time: '23:38',
    event: 'SYNC',
    detail: 'Fetched 3 baseline events from vTools v8',
    actor: 'vtools_client',
    hash: 'sha:1a78f004b9c2',
  },
  {
    block: 1,
    time: '23:35',
    event: 'INIT',
    detail: 'Genesis HMAC ledger initialized for STB35681 + SBC35681',
    actor: 'system',
    hash: 'sha:0000e48210fa',
  },
];

export const INITIAL_SPANS: TelemetrySpan[] = [
  { name: 'intake_guard', durationMs: 42, status: 'OK', meta: '0 PII leaked' },
  { name: 'extract_artifacts', durationMs: 1120, status: 'OK', meta: '1,210 tok' },
  { name: 'self_eval', durationMs: 650, status: 'OK', meta: 'faithfulness 0.96' },
  { name: 'hitl_checkpoint_1', durationMs: 0, status: 'PAUSED', meta: 'awaiting officer' },
];

