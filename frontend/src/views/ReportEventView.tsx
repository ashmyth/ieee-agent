import { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Loader2,
  MessageSquare,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
  Upload,
} from 'lucide-react';
import {
  DEMO_STAGED_FILES,
  EVIDENCE_LINES,
  PIPELINE_STAGES,
} from '../data/mockData';
import type { PipelineStage, StagedFile, WizardStep } from '../types/ieee';
import { startDemoRunBackend } from '../services/api';
import { CheckSticker, SparkSticker } from '../components/Stickers';

interface ReportEventViewProps {
  onSealed: (officerName: string, officerId: string) => void;
}

const STEPS: { num: WizardStep; label: string }[] = [
  { num: 1, label: '1. Upload' },
  { num: 2, label: '2. AI Check' },
  { num: 3, label: '3. Verify' },
  { num: 4, label: '4. Export' },
];

export function ReportEventView({ onSealed }: ReportEventViewProps) {
  const [step, setStep] = useState<WizardStep>(1);
  const [files, setFiles] = useState<StagedFile[]>(DEMO_STAGED_FILES);
  const [stages, setStages] = useState<PipelineStage[]>(PIPELINE_STAGES);
  const [running, setRunning] = useState(false);

  // Checkpoint 1 state
  const [activeEvidenceFilter, setActiveEvidenceFilter] = useState<
    'Poster' | 'WhatsApp Chat' | 'CSV Summary' | 'All'
  >('All');
  const [highlightedTag, setHighlightedTag] = useState<string>('attendance');
  const [attendanceChoice, setAttendanceChoice] = useState<'csv' | 'merged'>('merged');
  const [speakerEmail, setSpeakerEmail] = useState('');
  const [copiedPing, setCopiedPing] = useState(false);

  // Checkpoint 2 state
  const [exportTab, setExportTab] = useState<'form' | 'json' | 'md'>('form');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [officerName, setOfficerName] = useState('Ashmyth S.');
  const [officerId, setOfficerId] = useState('94827163');
  const [officerRole, setOfficerRole] = useState('SB_CHAIR');
  const [attested, setAttested] = useState(true);
  const [sealedHash, setSealedHash] = useState<string | null>(null);

  const toggleFile = (name: string) => {
    setFiles((prev) =>
      prev.map((f) => (f.name === name ? { ...f, checked: !f.checked } : f))
    );
  };

  const handleLoadDemo = () => {
    setFiles(DEMO_STAGED_FILES.map((f) => ({ ...f, checked: true })));
  };

  const handleRunPipeline = async () => {
    setStep(2);
    setRunning(true);
    setStages(PIPELINE_STAGES.map((s) => ({ ...s, status: 'pending' })));

    // Try triggering real backend demo run gracefully (non-blocking visual progression)
    void startDemoRunBackend('mec_sb_cs');

    for (let i = 0; i < PIPELINE_STAGES.length; i++) {
      setStages((prev) =>
        prev.map((s, idx) =>
          idx === i ? { ...s, status: 'running' } : s
        )
      );
      await new Promise((r) => setTimeout(r, 650));
      setStages((prev) =>
        prev.map((s, idx) =>
          idx === i ? { ...s, status: idx === PIPELINE_STAGES.length - 1 ? 'paused' : 'done' } : s
        )
      );
    }
    setRunning(false);
  };

  const handleCopy = (key: string, value: string) => {
    void navigator.clipboard?.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  const handleSealRecord = () => {
    const hash = 'sha256:8f2a9c41d3e7b50819c4fa70d2e189ab';
    setSealedHash(hash);
    onSealed(officerName, officerId);
  };

  const filteredEvidence = EVIDENCE_LINES.filter((line) =>
    activeEvidenceFilter === 'All' ? true : line.source === activeEvidenceFilter
  );

  const exportFields = [
    { key: 'title', label: 'Title', value: 'Edge AI & Agentic Systems Bootcamp' },
    { key: 'cat', label: 'Category', value: '2 - Technical (Subcategory: None)' },
    { key: 'hosts', label: 'Primary Host', value: 'SBC35681 | Co-Hosts: STB35681, CH10014' },
    {
      key: 'att',
      label: 'Attendance',
      value:
        attendanceChoice === 'merged'
          ? '18 IEEE Attended | 9 Guests Attended'
          : '16 IEEE Attended | 9 Guests Attended',
    },
    {
      key: 'desc',
      label: 'Description',
      value:
        'Hands-on technical bootcamp on Edge AI and agentic architectures hosted at Faraday Seminar Hall, Christ College of Engineering (Autonomous), Irinjalakuda. Zero attendee PII included.',
    },
  ];

  const vtoolsJson = JSON.stringify(
    {
      title: 'Edge AI & Agentic Systems Bootcamp',
      category: 2,
      primary_host: 'SBC35681',
      co_hosts: ['STB35681', 'CH10014'],
      ieee_attended: attendanceChoice === 'merged' ? 18 : 16,
      guests_attended: 9,
      speaker_email: speakerEmail || null,
      location: 'Faraday Seminar Hall, Christ College of Engineering (Autonomous), Irinjalakuda',
      pii_scrubbed: true,
    },
    null,
    2
  );

  const annualMd = `## Edge AI & Agentic Systems Bootcamp (12 Dec 2026)
- **Category:** 2 — Technical
- **Hosts:** SBC35681 (Primary), STB35681, CH10014
- **Attendance:** ${attendanceChoice === 'merged' ? 18 : 16} IEEE Members, 9 Guests
- **Venue:** Faraday Seminar Hall, Christ College of Engineering (Autonomous), Irinjalakuda
- **Verification:** Faithfulness Judge 0.96 · Local Zero-PII Aggregation`;

  return (
    <div className="w-full min-h-[calc(100vh-110px)] bg-[#dceeff]">
      <div className="max-w-[1160px] mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
        {/* Header + 4-Step Stepper */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="flex items-center gap-3">
            <div>
              <p className="font-ui text-[11px] font-bold uppercase tracking-[0.06em] text-black/65 mb-1">
                Guided Linear Flow
              </p>
              <h1 className="font-display text-[56px] sm:text-[78px] text-black leading-[0.82]">
                REPORT EVENT
              </h1>
            </div>
            <SparkSticker className="hidden sm:inline-flex" />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {STEPS.map((s) => {
              const done = s.num < step;
              const current = s.num === step;
              return (
                <button
                  key={s.num}
                  type="button"
                  onClick={() => setStep(s.num)}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-black font-ui text-[12px] font-bold tracking-[0.02em] cursor-pointer transition-colors ${
                    current
                      ? 'bg-black text-white'
                      : done
                      ? 'bg-[#55db9c] text-black'
                      : 'bg-white text-black hover:bg-[#e9e9e9]'
                  }`}
                >
                  {done && <Check className="w-3.5 h-3.5" strokeWidth={2.6} />}
                  {s.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* STEP 1: Upload Messy Evidence */}
        {step === 1 && (
          <div className="space-y-6">
            <div className="sticker-card-lg p-6 sm:p-10 bg-white space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="font-ui text-[15px] font-bold text-black max-w-[60ch]">
                  Drop your messy event files here. Member CSVs stay 100% local (zero PII to AI).
                </p>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#55db9c] border border-black font-mono-tab text-[11px] font-bold">
                  <ShieldCheck className="w-3.5 h-3.5" strokeWidth={2.4} />
                  Zero-PII Local Gate
                </span>
              </div>

              <div className="rounded-[24px] border-2 border-dashed border-black bg-[#dceeff] p-8 sm:p-12 flex flex-col items-center text-center gap-5">
                <div className="w-16 h-16 rounded-[20px] bg-[#ffd731] border border-black flex items-center justify-center">
                  <Upload className="w-8 h-8 text-black" strokeWidth={2.2} />
                </div>
                <div className="space-y-1.5">
                  <p className="font-ui text-[18px] font-extrabold text-black">
                    Drop Poster PNG, Attendance CSV, or Notes here
                  </p>
                  <p className="font-ui text-[13px] font-medium text-black/75">
                    EXIF GPS stripped automatically · Presidio scrubs WhatsApp chats before LLM calls
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={handleLoadDemo}
                    className="btn-slush-outline px-5 py-2.5 text-[13px]"
                  >
                    Browse Files
                  </button>
                  <button
                    type="button"
                    onClick={handleLoadDemo}
                    className="px-5 py-2.5 rounded-full bg-[#e9ccff] border border-black font-ui text-[13px] font-bold text-black cursor-pointer hover:bg-[#ffd731] transition-colors"
                  >
                    Load CCE Dec 12 Bootcamp Bundle
                  </button>
                </div>
              </div>

              {/* Staged Files */}
              <div className="space-y-3">
                <p className="font-ui text-[11px] font-bold uppercase tracking-[0.06em] text-black/60">
                  Staged Files
                </p>
                <div className="divide-y divide-black border border-black rounded-[20px] overflow-hidden">
                  {files.map((file) => {
                    const Icon =
                      file.kind === 'Image'
                        ? ImageIcon
                        : file.kind === 'CSV'
                        ? FileSpreadsheet
                        : FileText;
                    return (
                      <label
                        key={file.name}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4 bg-white hover:bg-[#e9e9e9] cursor-pointer transition-colors"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={file.checked}
                            onChange={() => toggleFile(file.name)}
                            className="w-4 h-4 accent-black cursor-pointer shrink-0"
                          />
                          <div className="w-9 h-9 rounded-[12px] bg-[#4da2ff] border border-black flex items-center justify-center shrink-0">
                            <Icon className="w-4 h-4 text-black" strokeWidth={2.2} />
                          </div>
                          <span className="font-mono-tab text-[13px] font-bold text-black truncate">
                            {file.name}
                          </span>
                        </div>
                        <span className="font-ui text-[12px] font-semibold text-black/75 sm:text-right">
                          {file.kind} · {file.detail}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={handleRunPipeline}
                  className="btn-slush-primary inline-flex items-center gap-2 px-7 py-3.5 text-[14px]"
                >
                  Run Agent Pipeline
                  <ArrowRight className="w-4 h-4" strokeWidth={2.5} />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* STEP 2: AI Extraction & Self-Evaluation */}
        {step === 2 && (
          <div className="sticker-card-lg p-6 sm:p-8 bg-white space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-black">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-[14px] bg-[#e9ccff] border border-black flex items-center justify-center">
                  <Sparkles className="w-5 h-5 text-black" strokeWidth={2.2} />
                </div>
                <div>
                  <h2 className="font-ui text-[16px] font-extrabold uppercase tracking-[0.02em]">
                    Live Agent Pipeline
                  </h2>
                  <p className="font-mono-tab text-[11px] font-semibold text-black/65">
                    LangGraph SSE · Checkpointer SQLite
                  </p>
                </div>
              </div>
              <span className="px-3.5 py-1.5 rounded-full bg-[#ffd731] border border-black font-mono-tab text-[11px] font-bold">
                Model: Gemini 2.5 Flash
              </span>
            </div>

            <div className="space-y-4">
              {stages.map((stage) => {
                const bg =
                  stage.status === 'done'
                    ? '#55db9c'
                    : stage.status === 'paused'
                    ? '#ffd731'
                    : stage.status === 'running'
                    ? '#e9ccff'
                    : '#e9e9e9';
                return (
                  <div
                    key={stage.id}
                    className="rounded-[20px] border border-black p-5 bg-white space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <span
                          className="w-8 h-8 rounded-full border border-black flex items-center justify-center shrink-0"
                          style={{ backgroundColor: bg }}
                        >
                          {stage.status === 'done' ? (
                            <Check className="w-4 h-4 text-black" strokeWidth={2.6} />
                          ) : stage.status === 'running' ? (
                            <Loader2 className="w-4 h-4 text-black animate-spin" strokeWidth={2.4} />
                          ) : stage.status === 'paused' ? (
                            <TriangleAlert className="w-4 h-4 text-black" strokeWidth={2.4} />
                          ) : (
                            <span className="w-2 h-2 rounded-full bg-black/40" />
                          )}
                        </span>
                        <p className="font-ui text-[15px] font-extrabold text-black">
                          {stage.label}
                        </p>
                      </div>
                      <span className="font-mono-tab text-[12px] font-bold text-black/75">
                        {stage.duration}
                      </span>
                    </div>

                    <ul className="space-y-1.5 pl-11">
                      {stage.bullets.map((b, i) => (
                        <li key={i} className="font-ui text-[13px] font-medium text-black/85">
                          — {b}
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-3 border-t border-black">
              <p className="font-ui text-[13px] font-bold text-black">
                {running
                  ? 'Streaming extraction & faithfulness evaluation...'
                  : 'Paused at Human Verification Checkpoint 1.'}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="btn-slush-outline px-5 py-2.5 text-[13px]"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  disabled={running}
                  className="btn-slush-primary inline-flex items-center gap-2 px-6 py-2.5 text-[13px]"
                >
                  Review &amp; Verify
                  <ArrowRight className="w-4 h-4" strokeWidth={2.5} />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* STEP 3: Human Verification Gate (Split Pane) */}
        {step === 3 && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Left Pane: Source Evidence */}
              <div className="lg:col-span-7 sticker-card p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="font-ui text-[12px] font-bold uppercase tracking-[0.05em] text-black">
                    Source Evidence
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {(['All', 'Poster', 'WhatsApp Chat', 'CSV Summary'] as const).map((src) => (
                      <button
                        key={src}
                        type="button"
                        onClick={() => setActiveEvidenceFilter(src)}
                        className={`px-3 py-1 rounded-full border border-black font-ui text-[11px] font-bold cursor-pointer ${
                          activeEvidenceFilter === src
                            ? 'bg-black text-white'
                            : 'bg-white text-black hover:bg-[#e9e9e9]'
                        }`}
                      >
                        {src}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="divide-y divide-black/15 border border-black rounded-[16px] overflow-hidden">
                  {filteredEvidence.map((line) => {
                    const isActive = line.tag === highlightedTag;
                    return (
                      <div
                        key={line.lineNo}
                        className={`p-3.5 flex gap-3 transition-colors ${
                          isActive ? 'bg-[#ffd731]' : 'bg-white'
                        }`}
                      >
                        <span className="font-mono-tab text-[11px] font-bold text-black/60 shrink-0 w-9">
                          [{line.lineNo}]
                        </span>
                        <div className="space-y-1 min-w-0">
                          <span className="inline-block px-2 py-0.5 rounded-full bg-[#e9ccff] border border-black font-mono-tab text-[10px] font-bold uppercase">
                            {line.source}
                          </span>
                          <p className="font-mono-tab text-[12px] font-medium text-black leading-relaxed break-words">
                            {line.text}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Right Pane: Extracted Fields */}
              <div className="lg:col-span-5 sticker-card p-6 space-y-5">
                <p className="font-ui text-[12px] font-bold uppercase tracking-[0.05em] text-black">
                  Extracted Report Fields
                </p>

                {/* Event Title */}
                <button
                  type="button"
                  onClick={() => setHighlightedTag('title')}
                  className="w-full text-left rounded-[16px] border border-black p-4 bg-white hover:bg-[#e9e9e9] cursor-pointer space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-ui text-[11px] font-bold uppercase text-black/65">
                      Event Title
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-[#55db9c] border border-black font-mono-tab text-[10px] font-bold">
                      Poster (0.98)
                    </span>
                  </div>
                  <p className="font-ui text-[15px] font-extrabold text-black">
                    Edge AI &amp; Agentic Systems Bootcamp
                  </p>
                </button>

                {/* Attendance Conflict */}
                <div
                  onClick={() => setHighlightedTag('attendance')}
                  className="rounded-[16px] border border-black p-4 bg-[#fff4b8] space-y-3 cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-ui text-[11px] font-bold uppercase text-black">
                      Attendance Count
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-[#fb4903] text-white border border-black font-mono-tab text-[10px] font-bold uppercase">
                      Conflict
                    </span>
                  </div>
                  <label className="flex items-center gap-2.5 font-mono-tab text-[12px] font-bold cursor-pointer">
                    <input
                      type="radio"
                      name="attendance"
                      checked={attendanceChoice === 'csv'}
                      onChange={() => setAttendanceChoice('csv')}
                      className="accent-black"
                    />
                    CSV only: 16 IEEE / 9 Guests
                  </label>
                  <label className="flex items-center gap-2.5 font-mono-tab text-[12px] font-bold cursor-pointer">
                    <input
                      type="radio"
                      name="attendance"
                      checked={attendanceChoice === 'merged'}
                      onChange={() => setAttendanceChoice('merged')}
                      className="accent-black"
                    />
                    CSV + Walk-ins: 18 IEEE / 9 Guests
                  </label>
                </div>

                {/* Missing Speaker Email */}
                <div
                  onClick={() => setHighlightedTag('speaker_email')}
                  className="rounded-[16px] border border-black p-4 bg-[#e9ccff] space-y-3 cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-ui text-[11px] font-bold uppercase text-black">
                      Speaker Email
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-[#fb4903] text-white border border-black font-mono-tab text-[10px] font-bold uppercase">
                      Missing / Abstain
                    </span>
                  </div>
                  <input
                    type="email"
                    value={speakerEmail}
                    onChange={(e) => setSpeakerEmail(e.target.value)}
                    placeholder="Enter Dr. Arjun's verified email..."
                    className="w-full px-3.5 py-2.5 rounded-full bg-white border border-black font-mono-tab text-[12px] text-black focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(
                        'Hi Dr. Arjun, could you share your email ID & a 2-line bio for the IEEE vTools event report?'
                      );
                      setCopiedPing(true);
                      setTimeout(() => setCopiedPing(false), 1800);
                    }}
                    className="btn-slush-outline inline-flex items-center gap-1.5 px-4 py-1.5 text-[11px]"
                  >
                    <MessageSquare className="w-3.5 h-3.5" strokeWidth={2.2} />
                    {copiedPing ? 'Copied WhatsApp Ping!' : 'Copy WhatsApp Ping'}
                  </button>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="btn-slush-outline inline-flex items-center gap-2 px-5 py-2.5 text-[13px]"
              >
                <ArrowLeft className="w-4 h-4" strokeWidth={2.4} />
                Back
              </button>
              <button
                type="button"
                onClick={() => setStep(4)}
                className="btn-slush-primary inline-flex items-center gap-2 px-6 py-3 text-[13px]"
              >
                Confirm &amp; Run Compliance
                <ArrowRight className="w-4 h-4" strokeWidth={2.5} />
              </button>
            </div>
          </div>
        )}

        {/* STEP 4: Export & Officer Sign-Off */}
        {step === 4 && (
          <div className="space-y-6">
            {/* Impact Preview Band */}
            <div className="rounded-[24px] bg-[#55db9c] border border-black p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <CheckSticker className="hidden sm:inline-flex" />
                <div className="space-y-1">
                  <p className="font-ui text-[11px] font-bold uppercase tracking-[0.05em] text-black/80">
                    Impact Preview
                  </p>
                  <p className="font-mono-tab text-[14px] sm:text-[15px] font-bold text-black">
                    SB Activities: 3/4 → 4/4 [OK] · CS Tech: 1/2 → 2/2 [OK]
                  </p>
                  <p className="font-ui text-[13px] font-bold text-black">
                    Rebate Status: $264.00 UNLOCKED (pending Annual Plan sign-off)
                  </p>
                </div>
              </div>
              <span className="px-4 py-1.5 rounded-full bg-black text-white font-mono-tab text-[11px] font-bold uppercase shrink-0">
                Checkpoint 2
              </span>
            </div>

            {/* Export Formats */}
            <div className="sticker-card-lg p-6 bg-white space-y-5">
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { id: 'form', label: 'vTools 5-Tab Copy-Paste' },
                    { id: 'json', label: 'vTools v8 JSON' },
                    { id: 'md', label: 'Annual Report Markdown' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setExportTab(t.id)}
                    className={`px-4 py-2 rounded-full border border-black font-ui text-[12px] font-bold cursor-pointer ${
                      exportTab === t.id
                        ? 'bg-black text-white'
                        : 'bg-white text-black hover:bg-[#e9e9e9]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {exportTab === 'form' && (
                <div className="divide-y divide-black/20 border border-black rounded-[18px] overflow-hidden">
                  {exportFields.map((f) => (
                    <div
                      key={f.key}
                      className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-4 min-w-0">
                        <span className="font-mono-tab text-[11px] font-bold uppercase text-black/60 w-28 shrink-0">
                          {f.label}:
                        </span>
                        <span className="font-ui text-[13px] font-semibold text-black break-words">
                          {f.value}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopy(f.key, f.value)}
                        className="btn-slush-outline inline-flex items-center gap-1.5 px-3 py-1 text-[11px] shrink-0 self-start sm:self-center"
                      >
                        <Copy className="w-3 h-3" strokeWidth={2.3} />
                        {copiedKey === f.key ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {exportTab === 'json' && (
                <div className="relative">
                  <pre className="p-5 rounded-[18px] bg-black text-white border border-black font-mono-tab text-[12px] overflow-x-auto">
                    {vtoolsJson}
                  </pre>
                  <button
                    type="button"
                    onClick={() => handleCopy('json', vtoolsJson)}
                    className="btn-slush-outline absolute top-3 right-3 px-3 py-1 text-[11px]"
                  >
                    {copiedKey === 'json' ? 'Copied' : 'Copy JSON'}
                  </button>
                </div>
              )}

              {exportTab === 'md' && (
                <div className="relative">
                  <pre className="p-5 rounded-[18px] bg-[#e9e9e9] text-black border border-black font-mono-tab text-[12px] overflow-x-auto whitespace-pre-wrap">
                    {annualMd}
                  </pre>
                  <button
                    type="button"
                    onClick={() => handleCopy('md', annualMd)}
                    className="btn-slush-outline absolute top-3 right-3 px-3 py-1 text-[11px]"
                  >
                    {copiedKey === 'md' ? 'Copied' : 'Copy MD'}
                  </button>
                </div>
              )}
            </div>

            {/* Officer Sign-Off */}
            <div className="sticker-card-lg p-6 bg-white space-y-5">
              <div>
                <h2 className="font-ui text-[15px] font-extrabold uppercase tracking-[0.03em] text-black">
                  Officer Sign-Off (Creates SHA-256 Tamper-Evident Audit Seal)
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <label className="space-y-1.5">
                  <span className="font-ui text-[11px] font-bold uppercase text-black/65">
                    Name
                  </span>
                  <input
                    value={officerName}
                    onChange={(e) => setOfficerName(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-full border border-black font-ui text-[13px] font-bold bg-white"
                  />
                </label>
                <label className="space-y-1.5">
                  <span className="font-ui text-[11px] font-bold uppercase text-black/65">
                    IEEE ID
                  </span>
                  <input
                    value={officerId}
                    onChange={(e) => setOfficerId(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-full border border-black font-mono-tab text-[13px] font-bold bg-white"
                  />
                </label>
                <label className="space-y-1.5">
                  <span className="font-ui text-[11px] font-bold uppercase text-black/65">
                    Role
                  </span>
                  <select
                    value={officerRole}
                    onChange={(e) => setOfficerRole(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-full border border-black font-mono-tab text-[13px] font-bold bg-[#e9ccff]"
                  >
                    <option value="SB_CHAIR">SB_CHAIR</option>
                    <option value="CS_SBC_CHAIR">CS_SBC_CHAIR</option>
                    <option value="SB_SECRETARY">SB_SECRETARY</option>
                    <option value="BRANCH_COUNSELOR">BRANCH_COUNSELOR</option>
                  </select>
                </label>
              </div>

              <label className="flex items-center gap-3 font-ui text-[13px] font-semibold text-black cursor-pointer">
                <input
                  type="checkbox"
                  checked={attested}
                  onChange={(e) => setAttested(e.target.checked)}
                  className="w-4 h-4 accent-black"
                />
                I attest this event data is accurate and ready for IEEE vTools.
              </label>

              {sealedHash ? (
                <div className="rounded-[18px] bg-[#5c4ade] text-white border border-black p-5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <CheckCircle2 className="w-6 h-6 text-[#55db9c]" strokeWidth={2.4} />
                    <div>
                      <p className="font-ui text-[14px] font-bold">
                        Audit Record Sealed &amp; Overview Updated
                      </p>
                      <p className="font-mono-tab text-[12px] text-white/90">
                        {sealedHash}
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setStep(3)}
                    className="btn-slush-outline px-5 py-2.5 text-[13px]"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={!attested || !officerName.trim() || !officerId.trim()}
                    onClick={handleSealRecord}
                    className="btn-slush-primary inline-flex items-center gap-2 px-7 py-3 text-[13px]"
                  >
                    <ShieldCheck className="w-4 h-4" strokeWidth={2.4} />
                    Sign Off &amp; Seal Audit Record
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

