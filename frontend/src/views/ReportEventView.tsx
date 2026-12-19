import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Loader2,
  MessageSquare,
  ShieldCheck,
  Sparkles,
  Trash2,
  TriangleAlert,
  Upload,
} from 'lucide-react';
import { useAgentStream } from '../hooks/useAgentStream';
import type {
  ComplianceReport,
  ImmutableAuditSeal,
  NormalizedVToolsEvent,
  OUPreset,
  TelemetrySpan,
  WizardStep,
} from '../types/ieee';
import { CheckSticker, SparkSticker } from '../components/Stickers';

interface ReportEventViewProps {
  selectedOu: OUPreset | null;
  forceOffline: boolean;
  linkedEvent: NormalizedVToolsEvent | null;
  onClearLinkedEvent: () => void;
  onSealed: (seal: ImmutableAuditSeal, projected: ComplianceReport | null) => void;
  onSpansUpdated?: (spans: TelemetrySpan[]) => void;
}

const STEPS: { num: WizardStep; label: string }[] = [
  { num: 1, label: '1. Upload' },
  { num: 2, label: '2. AI Check' },
  { num: 3, label: '3. Verify' },
  { num: 4, label: '4. Export' },
];

const OFFICER_ROLES = [
  'SB_CHAIR',
  'SB_SECRETARY',
  'SB_COUNSELOR',
  'CHAPTER_CHAIR',
  'CHAPTER_ADVISOR',
  'SECTION_OFFICER',
] as const;

export function ReportEventView({
  selectedOu,
  forceOffline,
  linkedEvent,
  onClearLinkedEvent,
  onSealed,
  onSpansUpdated,
}: ReportEventViewProps) {
  const [step, setStep] = useState<WizardStep>(1);

  // Step 1: Real Upload State
  const [posterFile, setPosterFile] = useState<File | null>(null);
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [whatsappText, setWhatsappText] = useState(() =>
    linkedEvent
      ? `Reporting attendance for vTools event #${linkedEvent.event_id}: "${linkedEvent.title}" on ${linkedEvent.start_date}. Primary host: ${linkedEvent.primary_host_spoid}${
          linkedEvent.cohost_spoids.length > 0
            ? `. Co-hosts: ${linkedEvent.cohost_spoids.join(', ')}`
            : ''
        }.`
      : ''
  );
  const [dragging, setDragging] = useState(false);
  const posterInputRef = useRef<HTMLInputElement>(null);
  const csvInputRef = useRef<HTMLInputElement>(null);
  const notesInputRef = useRef<HTMLInputElement>(null);

  // Step 3: Checkpoint 1 Editable State (populated from backend event_draft)
  const [activeEvidenceFilter, setActiveEvidenceFilter] = useState<
    'All' | 'Poster' | 'WhatsApp Chat' | 'CSV Summary'
  >('All');
  const [highlightedSource, setHighlightedSource] = useState<string>('ALL');
  const emptyFields = {
    title: '',
    category_id: '2',
    primary_host_spoid: '',
    cohost_spoids: '',
    start_datetime_ist: '',
    end_datetime_ist: '',
    delivery_mode: 'physical',
    venue_name_or_url: '',
    city: '',
    description: '',
    ieee_members_attended: '0',
    guests_attended: '0',
    speaker_name: '',
    speaker_org: '',
    speaker_email: '',
    speaker_bio: '',
  };
  const [formFields, setFormFields] = useState(emptyFields);
  const [initialFields, setInitialFields] = useState(emptyFields);
  const [reviewerName, setReviewerName] = useState('');
  const [cp1Error, setCp1Error] = useState<string | null>(null);
  const [copiedPing, setCopiedPing] = useState(false);

  // Step 4: Checkpoint 2 Export & Officer Sign-Off State
  const [exportTab, setExportTab] = useState<'form' | 'json' | 'md'>('form');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [officerName, setOfficerName] = useState('');
  const [officerId, setOfficerId] = useState('');
  const [officerRole, setOfficerRole] = useState<(typeof OFFICER_ROLES)[number]>('SB_CHAIR');
  const [attested, setAttested] = useState(false);
  const [cp2Error, setCp2Error] = useState<string | null>(null);

  const stream = useAgentStream({
    onInterrupt: (intr) => {
      if (intr.checkpoint === 'CHECKPOINT_1_EXTRACTION' && intr.event_draft) {
        const d = intr.event_draft;
        const sp = d.speakers?.[0];
        const hydrated = {
          title: d.title.value ?? '',
          category_id: String(d.category_id.value ?? 2),
          primary_host_spoid: d.primary_host_spoid.value ?? selectedOu?.primary_spoid ?? '',
          cohost_spoids: (d.cohost_spoids.value ?? []).join(', '),
          start_datetime_ist: d.start_datetime_ist.value ?? '',
          end_datetime_ist: d.end_datetime_ist.value ?? '',
          delivery_mode: d.delivery_mode.value ?? 'physical',
          venue_name_or_url: d.venue_name_or_url.value ?? '',
          city: d.city.value ?? '',
          description: d.description.value ?? '',
          ieee_members_attended: String(d.ieee_members_attended.value ?? 0),
          guests_attended: String(d.guests_attended.value ?? 0),
          speaker_name: sp?.full_name.value ?? '',
          speaker_org: sp?.organization.value ?? '',
          speaker_email: sp?.email.value ?? '',
          speaker_bio: sp?.biography.value ?? '',
        };
        setFormFields(hydrated);
        setInitialFields(hydrated);
        setCp1Error(null);
      } else if (intr.checkpoint === 'CHECKPOINT_2_SIGNOFF') {
        setStep(4);
      }
    },
  });

  useEffect(() => {
    if (stream.auditSeal) {
      onSealed(stream.auditSeal, stream.projectedCompliance);
    }
  }, [stream.auditSeal, stream.projectedCompliance, onSealed]);

  useEffect(() => {
    if (onSpansUpdated && stream.sessionSpans.length > 0) {
      onSpansUpdated(stream.sessionSpans);
    }
  }, [stream.sessionSpans, onSpansUpdated]);

  const acceptFiles = async (fileList: FileList | File[]) => {
    for (const file of Array.from(fileList)) {
      const lower = file.name.toLowerCase();
      if (file.type.startsWith('image/') || /\.(png|jpe?g|webp)$/.test(lower)) {
        setPosterFile(file);
      } else if (lower.endsWith('.csv') || file.type === 'text/csv') {
        setCsvFile(file);
      } else if (lower.endsWith('.txt') || file.type === 'text/plain') {
        const txt = await file.text();
        setWhatsappText((prev) => (prev.trim() ? `${prev.trim()}\n${txt}` : txt));
      }
    }
  };

  const handleRunPipeline = async () => {
    if (!selectedOu) return;
    setStep(2);
    await stream.startRun({
      ouPreset: selectedOu.id,
      forceOffline,
      whatsappText,
      posterFile,
      csvFile,
      linkedEventId: linkedEvent?.event_id ?? null,
    });
  };

  const handleSubmitCp1 = async () => {
    setCp1Error(null);
    const ieeeNum = Number(formFields.ieee_members_attended);
    const guestNum = Number(formFields.guests_attended);
    if (!Number.isFinite(ieeeNum) || ieeeNum < 0 || !Number.isFinite(guestNum) || guestNum < 0) {
      setCp1Error('Attendance counts must be non-negative numbers.');
      return;
    }

    // Send ONLY fields that were actually changed by the officer (keeps human_edits_diff accurate!)
    const overrides: Record<string, unknown> = {};
    const stringMappings: [keyof typeof formFields, string][] = [
      ['title', 'title'],
      ['primary_host_spoid', 'primary_host_spoid'],
      ['cohost_spoids', 'cohost_spoids'],
      ['start_datetime_ist', 'start_datetime_ist'],
      ['end_datetime_ist', 'end_datetime_ist'],
      ['delivery_mode', 'delivery_mode'],
      ['venue_name_or_url', 'venue_name_or_url'],
      ['city', 'city'],
      ['description', 'description'],
      ['speaker_name', 'speakers[0].full_name'],
      ['speaker_org', 'speakers[0].organization'],
      ['speaker_email', 'speakers[0].email'],
      ['speaker_bio', 'speakers[0].biography'],
    ];
    for (const [localKey, apiPath] of stringMappings) {
      if (formFields[localKey] !== initialFields[localKey]) {
        overrides[apiPath] = formFields[localKey];
      }
    }
    if (formFields.category_id !== initialFields.category_id) {
      overrides['category_id'] = Number(formFields.category_id);
    }
    if (formFields.guests_attended !== initialFields.guests_attended) {
      overrides['guests_attended'] = guestNum;
    }

    const isConflict = stream.activeInterrupt?.event_draft?.ieee_members_attended.status === 'CONFLICT';
    const conflictResolutions: Record<string, unknown> = {};
    if (isConflict) {
      conflictResolutions['ieee_members_attended'] = ieeeNum;
    } else if (formFields.ieee_members_attended !== initialFields.ieee_members_attended) {
      overrides['ieee_members_attended'] = ieeeNum;
    }

    const res = await stream.resumeCheckpoint('CHECKPOINT_1_EXTRACTION', {
      action: 'APPROVE_OR_EDIT',
      reviewer_name: reviewerName.trim() || 'IEEE Officer',
      conflict_resolutions: conflictResolutions,
      field_overrides: overrides,
    });
    if (!res.ok) {
      setCp1Error(res.error ?? 'Failed to resume workflow');
    }
  };

  const handleParkRun = async () => {
    setCp1Error(null);
    const res = await stream.resumeCheckpoint('CHECKPOINT_1_EXTRACTION', {
      action: 'PARK_AWAITING_SPEAKER',
      reviewer_name: reviewerName.trim() || 'IEEE Officer',
    });
    if (!res.ok) setCp1Error(res.error ?? 'Failed to park run');
  };

  const handleRejectRun = async () => {
    setCp2Error(null);
    const res = await stream.resumeCheckpoint('CHECKPOINT_2_SIGNOFF', {
      action: 'REJECT_ARCHIVE',
      approved_by_name: officerName.trim() || 'IEEE Officer',
      approved_by_ieee_member_id: /^\d{8,9}$/.test(officerId.trim()) ? officerId.trim() : '00000000',
      officer_role: officerRole,
      attestation_checked: false,
    });
    if (!res.ok) setCp2Error(res.error ?? 'Failed to archive run');
  };

  const handleResetWizard = () => {
    stream.resetRun();
    setPosterFile(null);
    setCsvFile(null);
    setWhatsappText('');
    setOfficerName('');
    setOfficerId('');
    setAttested(false);
    setCp1Error(null);
    setCp2Error(null);
    onClearLinkedEvent();
    setStep(1);
  };

  const handleSealRecord = async () => {
    setCp2Error(null);
    if (!/^\d{8,9}$/.test(officerId.trim())) {
      setCp2Error('IEEE Member ID must be 8 or 9 digits.');
      return;
    }
    const res = await stream.resumeCheckpoint('CHECKPOINT_2_SIGNOFF', {
      action: 'SIGN_OFF_AND_FINALIZE',
      approved_by_name: officerName.trim(),
      approved_by_ieee_member_id: officerId.trim(),
      officer_role: officerRole,
      attestation_checked: attested,
    });
    if (!res.ok) {
      setCp2Error(res.error ?? 'Officer sign-off failed');
    }
  };

  const handleCopy = (key: string, value: string) => {
    void navigator.clipboard?.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  const cp1 = stream.activeInterrupt?.checkpoint === 'CHECKPOINT_1_EXTRACTION' ? stream.activeInterrupt : null;
  const cp2 = stream.activeInterrupt?.checkpoint === 'CHECKPOINT_2_SIGNOFF' ? stream.activeInterrupt : null;
  const draft = cp1?.event_draft ?? cp2?.event_draft ?? null;
  const csvSum = cp1?.raw_evidence_preview?.csv_summary ?? null;
  const chatLines = (cp1?.raw_evidence_preview?.whatsapp_scrubbed ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const posterPreviewUrl = cp1?.raw_evidence_preview?.poster_data_url ?? null;

  const canGoStep2 = Boolean(stream.threadId || stream.running);
  const canGoStep3 = Boolean(cp1);
  const canGoStep4 = Boolean(cp2 || stream.auditSeal);

  const exportObj = (stream.vtoolsExport ?? {}) as Record<string, unknown>;
  const basic = (exportObj.basic_info ?? {}) as Record<string, unknown>;
  const sched = (exportObj.schedule_and_venue ?? {}) as Record<string, unknown>;
  const attRep = (exportObj.attendance_report ?? {}) as Record<string, unknown>;
  const speakersList = Array.isArray(exportObj.speakers)
    ? (exportObj.speakers as Record<string, unknown>[])
    : [];

  const exportFields = [
    { key: 'title', label: 'Title', value: String(basic.title ?? formFields.title) },
    { key: 'cat', label: 'Category', value: `Category ${String(basic.category_id ?? formFields.category_id)}` },
    {
      key: 'hosts',
      label: 'Primary Host',
      value: `${String(basic.primary_host_spoid ?? '')} | Co-Hosts: ${
        Array.isArray(basic.cohost_spoids) ? basic.cohost_spoids.join(', ') : ''
      }`,
    },
    {
      key: 'schedule',
      label: 'Schedule',
      value: `${String(sched.start_datetime_ist ?? '')} to ${String(sched.end_datetime_ist ?? '')} (${String(sched.delivery_mode ?? '')})`,
    },
    {
      key: 'venue',
      label: 'Venue / City',
      value: `${String(sched.venue_name_or_url ?? '')}${sched.city ? ` · ${String(sched.city)}` : ''}`,
    },
    {
      key: 'speakers',
      label: 'Speaker(s)',
      value:
        speakersList.length > 0
          ? speakersList
              .map(
                (s) =>
                  `${String(s.full_name ?? '')} (${String(s.organization ?? '')}) · ${String(
                    s.email_private ?? ''
                  )}`
              )
              .join('; ')
          : 'None',
    },
    {
      key: 'att',
      label: 'Attendance',
      value: `${String(attRep.ieee_attended ?? 0)} IEEE Attended | ${String(attRep.guests_attended ?? 0)} Guests Attended`,
    },
    {
      key: 'desc',
      label: 'Description HTML',
      value: String(exportObj.description_html ?? ''),
    },
  ];

  const vtoolsJson = JSON.stringify(stream.vtoolsExport ?? {}, null, 2);
  const deltaBefore = cp2?.compliance_delta?.before;
  const deltaAfter = cp2?.compliance_delta?.after ?? stream.projectedCompliance;

  return (
    <div className="w-full min-h-[calc(100vh-110px)] bg-[#dceeff]">
      <div className="max-w-[1160px] mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
        {/* Header + 4-Step Stepper */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="flex items-center gap-3">
            <div>
              <p className="font-ui text-[11px] font-bold uppercase tracking-[0.06em] text-black/65 mb-1">
                Guided Linear Flow · {selectedOu?.short_label ?? ''}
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
              const enabled =
                s.num === 1 ||
                (s.num === 2 && canGoStep2) ||
                (s.num === 3 && canGoStep3) ||
                (s.num === 4 && canGoStep4);
              return (
                <button
                  key={s.num}
                  type="button"
                  disabled={!enabled}
                  onClick={() => enabled && setStep(s.num)}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-black font-ui text-[12px] font-bold tracking-[0.02em] transition-colors ${
                    !enabled
                      ? 'bg-white/50 text-black/40 cursor-not-allowed'
                      : current
                      ? 'bg-black text-white cursor-pointer'
                      : done
                      ? 'bg-[#55db9c] text-black cursor-pointer'
                      : 'bg-white text-black hover:bg-[#e9e9e9] cursor-pointer'
                  }`}
                >
                  {done && <Check className="w-3.5 h-3.5" strokeWidth={2.6} />}
                  {s.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* STEP 1: Upload Real Messy Evidence */}
        {step === 1 && (
          <div className="space-y-6">
            {linkedEvent && (
              <div className="rounded-[20px] bg-[#ffd731] border border-black p-4 flex flex-wrap items-center justify-between gap-3">
                <p className="font-ui text-[13px] font-extrabold text-black">
                  Linking Report to Unreported vTools Event #{linkedEvent.event_id}: {linkedEvent.title}
                </p>
                <button
                  type="button"
                  onClick={onClearLinkedEvent}
                  className="btn-slush-outline px-3 py-1 text-[11px]"
                >
                  Unlink
                </button>
              </div>
            )}

            <div className="sticker-card-lg p-6 sm:p-10 bg-white space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="font-ui text-[15px] font-bold text-black max-w-[60ch]">
                  Drop your event poster, Google Form attendance CSV, and ExCom notes. Member CSVs stay 100% local (zero PII to AI).
                </p>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#55db9c] border border-black font-mono-tab text-[11px] font-bold">
                  <ShieldCheck className="w-3.5 h-3.5" strokeWidth={2.4} />
                  Zero-PII Local Gate
                </span>
              </div>

              {/* Real Dropzone + File Inputs */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  if (e.dataTransfer.files?.length) {
                    void acceptFiles(e.dataTransfer.files);
                  }
                }}
                className={`rounded-[24px] border-2 border-dashed border-black p-8 sm:p-10 flex flex-col items-center text-center gap-5 transition-colors ${
                  dragging ? 'bg-[#ffd731]' : 'bg-[#dceeff]'
                }`}
              >
                <div className="w-16 h-16 rounded-[20px] bg-[#ffd731] border border-black flex items-center justify-center">
                  <Upload className="w-8 h-8 text-black" strokeWidth={2.2} />
                </div>
                <div className="space-y-1.5">
                  <p className="font-ui text-[18px] font-extrabold text-black">
                    Drag &amp; Drop Poster Image, Attendance CSV, or Notes (.txt)
                  </p>
                  <p className="font-ui text-[13px] font-medium text-black/75">
                    EXIF GPS stripped automatically · Attendance rows aggregated locally before any LLM call
                  </p>
                </div>

                <input
                  ref={posterInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files) void acceptFiles(e.target.files);
                    e.target.value = '';
                  }}
                />
                <input
                  ref={csvInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files) void acceptFiles(e.target.files);
                    e.target.value = '';
                  }}
                />
                <input
                  ref={notesInputRef}
                  type="file"
                  accept=".txt,text/plain"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files) void acceptFiles(e.target.files);
                    e.target.value = '';
                  }}
                />

                <div className="flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => posterInputRef.current?.click()}
                    className="btn-slush-outline inline-flex items-center gap-2 px-4 py-2.5 text-[12px]"
                  >
                    <ImageIcon className="w-4 h-4" strokeWidth={2.2} />
                    {posterFile ? 'Replace Poster' : 'Select Poster (PNG/JPG)'}
                  </button>
                  <button
                    type="button"
                    onClick={() => csvInputRef.current?.click()}
                    className="btn-slush-outline inline-flex items-center gap-2 px-4 py-2.5 text-[12px]"
                  >
                    <FileSpreadsheet className="w-4 h-4" strokeWidth={2.2} />
                    {csvFile ? 'Replace CSV' : 'Select Attendance CSV'}
                  </button>
                  <button
                    type="button"
                    onClick={() => notesInputRef.current?.click()}
                    className="btn-slush-outline inline-flex items-center gap-2 px-4 py-2.5 text-[12px]"
                  >
                    <FileText className="w-4 h-4" strokeWidth={2.2} />
                    Import Notes (.txt)
                  </button>
                </div>
              </div>

              {/* Staged Files Summary */}
              {(posterFile || csvFile) && (
                <div className="space-y-3">
                  <p className="font-ui text-[11px] font-bold uppercase tracking-[0.06em] text-black/60">
                    Staged Uploads
                  </p>
                  <div className="divide-y divide-black border border-black rounded-[20px] overflow-hidden">
                    {posterFile && (
                      <div className="flex items-center justify-between gap-3 px-5 py-3.5 bg-white">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-[12px] bg-[#4da2ff] border border-black flex items-center justify-center shrink-0">
                            <ImageIcon className="w-4 h-4 text-black" strokeWidth={2.2} />
                          </div>
                          <div className="min-w-0">
                            <p className="font-mono-tab text-[13px] font-bold text-black truncate">
                              {posterFile.name}
                            </p>
                            <p className="font-ui text-[11px] font-semibold text-black/65">
                              {(posterFile.size / 1024).toFixed(1)} KB · EXIF GPS will be stripped
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPosterFile(null)}
                          className="p-2 rounded-full hover:bg-[#e9e9e9] cursor-pointer"
                          aria-label="Remove poster"
                        >
                          <Trash2 className="w-4 h-4 text-black" />
                        </button>
                      </div>
                    )}
                    {csvFile && (
                      <div className="flex items-center justify-between gap-3 px-5 py-3.5 bg-white">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-[12px] bg-[#55db9c] border border-black flex items-center justify-center shrink-0">
                            <FileSpreadsheet className="w-4 h-4 text-black" strokeWidth={2.2} />
                          </div>
                          <div className="min-w-0">
                            <p className="font-mono-tab text-[13px] font-bold text-black truncate">
                              {csvFile.name}
                            </p>
                            <p className="font-ui text-[11px] font-semibold text-black/65">
                              {(csvFile.size / 1024).toFixed(1)} KB · Processed 100% locally in Python
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setCsvFile(null)}
                          className="p-2 rounded-full hover:bg-[#e9e9e9] cursor-pointer"
                          aria-label="Remove CSV"
                        >
                          <Trash2 className="w-4 h-4 text-black" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* WhatsApp / ExCom Notes Textarea */}
              <div className="space-y-2">
                <label className="block font-ui text-[11px] font-bold uppercase tracking-[0.06em] text-black/65">
                  ExCom / WhatsApp Notes (PII Scrubbed Before Extraction)
                </label>
                <textarea
                  rows={5}
                  value={whatsappText}
                  onChange={(e) => setWhatsappText(e.target.value)}
                  placeholder="Paste WhatsApp ExCom chat, walk-in IEEE member notes, speaker details, venue, date/time, or co-host SPOIDs..."
                  className="w-full p-4 rounded-[20px] border border-black font-mono-tab text-[12px] text-black bg-white focus:outline-none"
                />
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  disabled={!posterFile && !csvFile && !whatsappText.trim()}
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

        {/* STEP 2: Real Streaming AI Extraction & Self-Evaluation */}
        {step === 2 && (
          <div className="sticker-card-lg p-6 sm:p-8 bg-white space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-black">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-[14px] bg-[#e9ccff] border border-black flex items-center justify-center">
                  <Sparkles className="w-5 h-5 text-black" strokeWidth={2.2} />
                </div>
                <div>
                  <h2 className="font-ui text-[16px] font-extrabold uppercase tracking-[0.02em]">
                    Live Agent Pipeline {stream.threadId ? `(${stream.threadId})` : ''}
                  </h2>
                  <p className="font-mono-tab text-[11px] font-semibold text-black/65">
                    LangGraph SSE · Status: {stream.workflowStatus}
                  </p>
                </div>
              </div>
              <span className="px-3.5 py-1.5 rounded-full bg-[#ffd731] border border-black font-mono-tab text-[11px] font-bold">
                Extractor: {stream.modelName}
              </span>
            </div>

            {stream.error && (
              <div className="rounded-[20px] bg-[#fb4903] text-white border border-black p-4 font-ui text-[13px] font-bold">
                Pipeline Error: {stream.error}
              </div>
            )}

            <div className="space-y-4">
              {stream.stages.map((stage) => {
                const bg =
                  stage.status === 'done'
                    ? '#55db9c'
                    : stage.status === 'paused'
                    ? '#ffd731'
                    : stage.status === 'running'
                    ? '#e9ccff'
                    : stage.status === 'error'
                    ? '#fb4903'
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
                          ) : stage.status === 'paused' || stage.status === 'error' ? (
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
                        {stage.durationMs > 0 ? `${(stage.durationMs / 1000).toFixed(2)}s` : '—'}
                      </span>
                    </div>

                    {stage.bullets.length > 0 && (
                      <ul className="space-y-1.5 pl-11">
                        {stage.bullets.map((b, i) => (
                          <li key={i} className="font-ui text-[13px] font-medium text-black/85">
                            — {b}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-3 border-t border-black">
              <p className="font-ui text-[13px] font-bold text-black">
                {stream.running
                  ? 'Streaming live LangGraph verification...'
                  : cp1
                  ? 'Paused at Human Verification Checkpoint 1.'
                  : stream.error
                  ? 'Pipeline halted on error. Adjust inputs or server LLM keys and retry.'
                  : 'Ready.'}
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
                  disabled={stream.running || !cp1}
                  className="btn-slush-primary inline-flex items-center gap-2 px-6 py-2.5 text-[13px]"
                >
                  Review &amp; Verify
                  <ArrowRight className="w-4 h-4" strokeWidth={2.5} />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Terminal Status Banner if Parked or Rejected */}
        {(stream.workflowStatus === 'PARKED_AWAITING_SPEAKER' ||
          stream.workflowStatus === 'REJECTED_BY_OFFICER') && (
          <div className="sticker-card-lg bg-[#ffd731] p-6 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="font-ui text-[15px] font-extrabold text-black">
                {stream.workflowStatus === 'PARKED_AWAITING_SPEAKER'
                  ? 'Run Parked Awaiting Speaker Details'
                  : 'Event Report Archived / Rejected by Officer'}
              </p>
              <p className="font-mono-tab text-[12px] text-black/80">
                Thread: {stream.threadId} · No vTools audit seal was issued.
              </p>
            </div>
            <button
              type="button"
              onClick={handleResetWizard}
              className="btn-slush-primary px-5 py-2.5 text-[12px]"
            >
              Start New Report
            </button>
          </div>
        )}

        {/* STEP 3: Human Verification Gate (Checkpoint 1 — Real Split Pane) */}
        {step === 3 && cp1 && draft && (
          <div className="space-y-6">
            {cp1Error && (
              <div className="rounded-[20px] bg-[#fb4903] text-white border border-black p-4 font-ui text-[13px] font-bold">
                {cp1Error}
              </div>
            )}

            {cp1.issues.length > 0 && (
              <div className="rounded-[20px] bg-[#ffd731] border border-black p-4 space-y-1.5">
                <p className="font-ui text-[12px] font-extrabold uppercase text-black">
                  Verification Gate Flags ({cp1.issues.length})
                </p>
                {cp1.issues.map((iss, idx) => (
                  <p key={idx} className="font-mono-tab text-[12px] font-semibold text-black">
                    [{iss.severity}] {iss.field_path}: {iss.message}
                  </p>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Left Pane: Real Source Evidence */}
              <div className="lg:col-span-6 sticker-card p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="font-ui text-[12px] font-bold uppercase tracking-[0.05em] text-black">
                    Source Evidence ({highlightedSource})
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

                {(activeEvidenceFilter === 'All' || activeEvidenceFilter === 'Poster') && posterPreviewUrl && (
                  <div className="rounded-[16px] border border-black overflow-hidden bg-[#e9e9e9] p-3 space-y-2">
                    <span className="inline-block px-2 py-0.5 rounded-full bg-[#ffd731] border border-black font-mono-tab text-[10px] font-bold uppercase">
                      Sanitized Poster (EXIF GPS Stripped)
                    </span>
                    <img
                      src={posterPreviewUrl}
                      alt="Uploaded event poster"
                      className="w-full max-h-[260px] object-contain rounded-[10px] border border-black bg-white"
                    />
                  </div>
                )}

                {(activeEvidenceFilter === 'All' || activeEvidenceFilter === 'WhatsApp Chat') && (
                  <div className="divide-y divide-black/15 border border-black rounded-[16px] overflow-hidden">
                    {chatLines.length === 0 ? (
                      <div className="p-4 bg-white font-ui text-[12px] text-black/65">
                        No WhatsApp/ExCom notes provided.
                      </div>
                    ) : (
                      chatLines.map((line, idx) => (
                        <div
                          key={idx}
                          className={`p-3 flex gap-3 ${
                            highlightedSource === 'WHATSAPP' ? 'bg-[#ffd731]' : 'bg-white'
                          }`}
                        >
                          <span className="font-mono-tab text-[11px] font-bold text-black/60 shrink-0 w-8">
                            [{idx + 1}]
                          </span>
                          <p className="font-mono-tab text-[12px] font-medium text-black leading-relaxed break-words">
                            {line}
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {(activeEvidenceFilter === 'All' || activeEvidenceFilter === 'CSV Summary') && csvSum && (
                  <div
                    className={`rounded-[16px] border border-black p-4 space-y-2 ${
                      highlightedSource === 'CSV' ? 'bg-[#ffd731]' : 'bg-[#e9ccff]'
                    }`}
                  >
                    <p className="font-ui text-[11px] font-bold uppercase text-black">
                      Local CSV Summary (0 Attendee Rows Sent to LLM)
                    </p>
                    <p className="font-mono-tab text-[12px] font-bold text-black">
                      {csvSum.ieee_member_count} IEEE · {csvSum.guest_count} Guests ·{' '}
                      {csvSum.duplicate_rows_removed} Dupes Removed · {csvSum.absentees_filtered} Absentees ·{' '}
                      {csvSum.quarantined_injection_rows} Quarantined
                    </p>
                    {csvSum.invalid_member_ids_flagged.length > 0 && (
                      <p className="font-mono-tab text-[11px] font-semibold text-[#fb4903]">
                        Flagged Malformed IDs: {csvSum.invalid_member_ids_flagged.join(', ')}
                      </p>
                    )}
                  </div>
                )}

                {/* Gate Issues & 1-Click Outreach */}
                {cp1.outreach_drafts.length > 0 && (
                  <div className="rounded-[16px] border border-black p-4 bg-[#fff4b8] space-y-3">
                    <p className="font-ui text-[11px] font-bold uppercase text-black">
                      1-Click Missing Field Outreach ({cp1.outreach_drafts[0].recipient_label})
                    </p>
                    <p className="font-mono-tab text-[12px] text-black/85">
                      {cp1.outreach_drafts[0].whatsapp_text}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(cp1.outreach_drafts[0].whatsapp_text);
                          setCopiedPing(true);
                          setTimeout(() => setCopiedPing(false), 1800);
                        }}
                        className="btn-slush-outline inline-flex items-center gap-1.5 px-4 py-1.5 text-[11px]"
                      >
                        <MessageSquare className="w-3.5 h-3.5" strokeWidth={2.2} />
                        {copiedPing ? 'Copied WhatsApp Ping!' : 'Copy WhatsApp Ping'}
                      </button>
                      <a
                        href={cp1.outreach_drafts[0].whatsapp_deep_link}
                        target="_blank"
                        rel="noreferrer"
                        className="btn-slush-outline inline-flex items-center gap-1.5 px-4 py-1.5 text-[11px]"
                      >
                        Open WhatsApp <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                )}
              </div>

              {/* Right Pane: Real Editable Attributed Fields */}
              <div className="lg:col-span-6 sticker-card p-6 space-y-4">
                <p className="font-ui text-[12px] font-bold uppercase tracking-[0.05em] text-black">
                  Extracted Report Fields (Provenance &amp; Overrides)
                </p>

                {/* Title */}
                <div
                  onFocus={() => setHighlightedSource(draft.title.evidence[0]?.source ?? 'ALL')}
                  className="rounded-[16px] border border-black p-4 bg-white space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-ui text-[11px] font-bold uppercase text-black/65">
                      Event Title *
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-[#55db9c] border border-black font-mono-tab text-[10px] font-bold">
                      {draft.title.status}
                    </span>
                  </div>
                  <input
                    value={formFields.title}
                    onChange={(e) => setFormFields((f) => ({ ...f, title: e.target.value }))}
                    placeholder="Enter event title..."
                    className="w-full px-3.5 py-2 rounded-full border border-black font-ui text-[13px] font-bold bg-white"
                  />
                </div>

                {/* Attendance Conflict / Counts */}
                <div
                  onFocus={() => setHighlightedSource('CSV')}
                  className={`rounded-[16px] border border-black p-4 space-y-3 ${
                    draft.ieee_members_attended.status === 'CONFLICT' ? 'bg-[#fff4b8]' : 'bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-ui text-[11px] font-bold uppercase text-black">
                      Attendance Count (IEEE &amp; Guests)
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full border border-black font-mono-tab text-[10px] font-bold uppercase ${
                        draft.ieee_members_attended.status === 'CONFLICT'
                          ? 'bg-[#fb4903] text-white'
                          : 'bg-[#55db9c] text-black'
                      }`}
                    >
                      {draft.ieee_members_attended.status}
                    </span>
                  </div>

                  {draft.ieee_members_attended.conflict_candidates.map((cand, idx) => (
                    <label
                      key={idx}
                      className="flex items-center gap-2.5 font-mono-tab text-[12px] font-bold cursor-pointer"
                    >
                      <input
                        type="radio"
                        name="ieee_conflict"
                        checked={formFields.ieee_members_attended === String(cand.candidate_value)}
                        onChange={() =>
                          setFormFields((f) => ({
                            ...f,
                            ieee_members_attended: String(cand.candidate_value),
                          }))
                        }
                        className="accent-black"
                      />
                      {cand.evidence.quote}
                    </label>
                  ))}

                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <label className="space-y-1">
                      <span className="font-ui text-[10px] font-bold uppercase text-black/65">
                        IEEE Attended
                      </span>
                      <input
                        type="number"
                        min={0}
                        value={formFields.ieee_members_attended}
                        onChange={(e) =>
                          setFormFields((f) => ({ ...f, ieee_members_attended: e.target.value }))
                        }
                        className="w-full px-3 py-2 rounded-full border border-black font-mono-tab text-[12px] font-bold bg-white"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-ui text-[10px] font-bold uppercase text-black/65">
                        Guests Attended
                      </span>
                      <input
                        type="number"
                        min={0}
                        value={formFields.guests_attended}
                        onChange={(e) =>
                          setFormFields((f) => ({ ...f, guests_attended: e.target.value }))
                        }
                        className="w-full px-3 py-2 rounded-full border border-black font-mono-tab text-[12px] font-bold bg-white"
                      />
                    </label>
                  </div>
                </div>

                {/* Category, Hosts, Dates & Venue */}
                <div className="rounded-[16px] border border-black p-4 bg-white space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <label className="space-y-1">
                      <span className="font-ui text-[10px] font-bold uppercase text-black/65">
                        Category
                      </span>
                      <select
                        value={formFields.category_id}
                        onChange={(e) => setFormFields((f) => ({ ...f, category_id: e.target.value }))}
                        className="w-full px-3 py-2 rounded-full border border-black font-mono-tab text-[12px] font-bold bg-[#e9ccff]"
                      >
                        <option value="1">1 - Professional</option>
                        <option value="2">2 - Technical</option>
                        <option value="3">3 - Nontechnical</option>
                        <option value="4">4 - Administrative</option>
                        <option value="5">5 - Humanitarian</option>
                        <option value="6">6 - Pre-U STEM</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="font-ui text-[10px] font-bold uppercase text-black/65">
                        Delivery Mode
                      </span>
                      <select
                        value={formFields.delivery_mode}
                        onChange={(e) => setFormFields((f) => ({ ...f, delivery_mode: e.target.value }))}
                        className="w-full px-3 py-2 rounded-full border border-black font-mono-tab text-[12px] font-bold bg-white"
                      >
                        <option value="physical">physical</option>
                        <option value="virtual">virtual</option>
                        <option value="hybrid">hybrid</option>
                      </select>
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="space-y-1">
                      <span className="font-ui text-[10px] font-bold uppercase text-black/65">
                        Primary Host SPOID
                      </span>
                      <input
                        value={formFields.primary_host_spoid}
                        onChange={(e) =>
                          setFormFields((f) => ({ ...f, primary_host_spoid: e.target.value }))
                        }
                        className="w-full px-3 py-2 rounded-full border border-black font-mono-tab text-[12px] font-bold bg-white"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-ui text-[10px] font-bold uppercase text-black/65">
                        Co-Hosts (comma-separated)
                      </span>
                      <input
                        value={formFields.cohost_spoids}
                        onChange={(e) => setFormFields((f) => ({ ...f, cohost_spoids: e.target.value }))}
                        className="w-full px-3 py-2 rounded-full border border-black font-mono-tab text-[12px] font-bold bg-white"
                      />
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="space-y-1">
                      <span className="font-ui text-[10px] font-bold uppercase text-black/65">
                        Start (IST ISO-8601)
                      </span>
                      <input
                        value={formFields.start_datetime_ist}
                        onChange={(e) =>
                          setFormFields((f) => ({ ...f, start_datetime_ist: e.target.value }))
                        }
                        placeholder="2026-12-12T10:00:00+05:30"
                        className="w-full px-3 py-2 rounded-full border border-black font-mono-tab text-[11px] font-bold bg-white"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-ui text-[10px] font-bold uppercase text-black/65">
                        End (IST ISO-8601)
                      </span>
                      <input
                        value={formFields.end_datetime_ist}
                        onChange={(e) =>
                          setFormFields((f) => ({ ...f, end_datetime_ist: e.target.value }))
                        }
                        placeholder="2026-12-12T13:15:00+05:30"
                        className="w-full px-3 py-2 rounded-full border border-black font-mono-tab text-[11px] font-bold bg-white"
                      />
                    </label>
                  </div>
                  <label className="block space-y-1">
                    <span className="font-ui text-[10px] font-bold uppercase text-black/65">
                      Venue / Virtual URL
                    </span>
                    <input
                      value={formFields.venue_name_or_url}
                      onChange={(e) =>
                        setFormFields((f) => ({ ...f, venue_name_or_url: e.target.value }))
                      }
                      className="w-full px-3 py-2 rounded-full border border-black font-ui text-[12px] font-bold bg-white"
                    />
                  </label>
                </div>

                {/* Speaker Info & Abstained Mandatory Fields */}
                <div className="rounded-[16px] border border-black p-4 bg-[#e9ccff] space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-ui text-[11px] font-bold uppercase text-black">
                      Speaker Details (Email &amp; 30+ Char Bio Required for vTools)
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full border border-black font-mono-tab text-[10px] font-bold uppercase ${
                        formFields.speaker_email && formFields.speaker_bio.length >= 30
                          ? 'bg-[#55db9c] text-black'
                          : 'bg-[#fb4903] text-white'
                      }`}
                    >
                      {formFields.speaker_email && formFields.speaker_bio.length >= 30
                        ? 'Ready'
                        : 'Missing / Abstain'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      value={formFields.speaker_name}
                      onChange={(e) => setFormFields((f) => ({ ...f, speaker_name: e.target.value }))}
                      placeholder="Speaker Full Name"
                      className="px-3.5 py-2 rounded-full bg-white border border-black font-ui text-[12px] font-bold"
                    />
                    <input
                      value={formFields.speaker_org}
                      onChange={(e) => setFormFields((f) => ({ ...f, speaker_org: e.target.value }))}
                      placeholder="Speaker Organization"
                      className="px-3.5 py-2 rounded-full bg-white border border-black font-ui text-[12px] font-bold"
                    />
                  </div>
                  <input
                    type="email"
                    value={formFields.speaker_email}
                    onChange={(e) => setFormFields((f) => ({ ...f, speaker_email: e.target.value }))}
                    placeholder="Enter speaker's verified email..."
                    className="w-full px-3.5 py-2.5 rounded-full bg-white border border-black font-mono-tab text-[12px] text-black"
                  />
                  <textarea
                    rows={2}
                    value={formFields.speaker_bio}
                    onChange={(e) => setFormFields((f) => ({ ...f, speaker_bio: e.target.value }))}
                    placeholder="Enter verified speaker bio (minimum 30 characters)..."
                    className="w-full p-3 rounded-[14px] bg-white border border-black font-ui text-[12px] text-black"
                  />
                  <input
                    value={reviewerName}
                    onChange={(e) => setReviewerName(e.target.value)}
                    placeholder="Your Reviewer Name (recorded in FieldEditDiff)..."
                    className="w-full px-3.5 py-2 rounded-full bg-white border border-black font-ui text-[12px] font-bold"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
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
                  disabled={stream.running}
                  onClick={handleParkRun}
                  className="btn-slush-outline inline-flex items-center gap-2 px-4 py-2.5 text-[12px]"
                >
                  Park Awaiting Speaker
                </button>
              </div>
              <button
                type="button"
                disabled={stream.running}
                onClick={handleSubmitCp1}
                className="btn-slush-primary inline-flex items-center gap-2 px-6 py-3 text-[13px]"
              >
                {stream.running ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <ArrowRight className="w-4 h-4" strokeWidth={2.5} />
                )}
                {stream.running ? 'Running Compliance & Planner...' : 'Confirm & Run Compliance'}
              </button>
            </div>
          </div>
        )}

        {/* STEP 4: Export & Officer Sign-Off (Checkpoint 2) */}
        {step === 4 && (
          <div className="space-y-6">
            {/* Impact Preview Band */}
            <div className="rounded-[24px] bg-[#55db9c] border border-black p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <CheckSticker className="hidden sm:inline-flex" />
                <div className="space-y-1">
                  <p className="font-ui text-[11px] font-bold uppercase tracking-[0.05em] text-black/80">
                    Impact Preview (Deterministic MGA Compliance Delta)
                  </p>
                  <p className="font-mono-tab text-[14px] sm:text-[15px] font-bold text-black">
                    {deltaBefore && deltaAfter
                      ? deltaAfter.mode === 'SB_AND_SBC'
                        ? `SB Activities: ${deltaBefore.sb_activities_reported}/${deltaBefore.sb_activities_required} → ${deltaAfter.sb_activities_reported}/${deltaAfter.sb_activities_required} · Tech: ${deltaBefore.tech_meetings_reported}/${deltaBefore.tech_meetings_required} → ${deltaAfter.tech_meetings_reported}/${deltaAfter.tech_meetings_required}`
                        : deltaAfter.mode === 'SECTION_CHAPTER'
                        ? `Chapter Tech: ${deltaBefore.tech_meetings_reported}/${deltaBefore.tech_meetings_required} → ${deltaAfter.tech_meetings_reported}/${deltaAfter.tech_meetings_required}`
                        : `Section Events: ${deltaBefore.section_meetings_reported}/${deltaBefore.section_meetings_required} → ${deltaAfter.section_meetings_reported}/${deltaAfter.section_meetings_required}`
                      : 'Compliance projection computed'}
                  </p>
                  {deltaAfter && (
                    <p className="font-ui text-[13px] font-bold text-black">
                      Rebate Potential: ${deltaAfter.potential_rebate_usd.toFixed(2)} USD · Status:{' '}
                      {deltaAfter.rebate_status}
                    </p>
                  )}
                </div>
              </div>
              <span className="px-4 py-1.5 rounded-full bg-black text-white font-mono-tab text-[11px] font-bold uppercase shrink-0">
                {stream.auditSeal ? 'Sealed' : 'Checkpoint 2'}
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
                        <span className="font-mono-tab text-[11px] font-bold uppercase text-black/60 w-32 shrink-0">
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
                    {stream.annualReportMarkdown}
                  </pre>
                  <button
                    type="button"
                    onClick={() => handleCopy('md', stream.annualReportMarkdown)}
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
                  Officer Sign-Off (Creates Cryptographic SHA-256 + HMAC Audit Seal)
                </h2>
                {cp2?.canonical_payload_sha256 && (
                  <p className="font-mono-tab text-[11px] font-semibold text-black/65 mt-1">
                    Canonical Payload SHA-256: {cp2.canonical_payload_sha256}
                  </p>
                )}
              </div>

              {cp2Error && (
                <div className="rounded-[16px] bg-[#fb4903] text-white border border-black p-3 font-ui text-[12px] font-bold">
                  {cp2Error}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <label className="space-y-1.5">
                  <span className="font-ui text-[11px] font-bold uppercase text-black/65">
                    Officer Name *
                  </span>
                  <input
                    value={officerName}
                    onChange={(e) => setOfficerName(e.target.value)}
                    placeholder="Full Name"
                    className="w-full px-4 py-2.5 rounded-full border border-black font-ui text-[13px] font-bold bg-white"
                  />
                </label>
                <label className="space-y-1.5">
                  <span className="font-ui text-[11px] font-bold uppercase text-black/65">
                    IEEE Member ID (8-9 digits) *
                  </span>
                  <input
                    value={officerId}
                    onChange={(e) => setOfficerId(e.target.value)}
                    placeholder="e.g. 94827163"
                    className="w-full px-4 py-2.5 rounded-full border border-black font-mono-tab text-[13px] font-bold bg-white"
                  />
                </label>
                <label className="space-y-1.5">
                  <span className="font-ui text-[11px] font-bold uppercase text-black/65">
                    Officer Role *
                  </span>
                  <select
                    value={officerRole}
                    onChange={(e) =>
                      setOfficerRole(e.target.value as (typeof OFFICER_ROLES)[number])
                    }
                    className="w-full px-4 py-2.5 rounded-full border border-black font-mono-tab text-[13px] font-bold bg-[#e9ccff]"
                  >
                    {OFFICER_ROLES.map((role) => (
                      <option key={role} value={role}>
                        {role}
                      </option>
                    ))}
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

              {stream.auditSeal ? (
                <div className="rounded-[18px] bg-[#5c4ade] text-white border border-black p-5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <CheckCircle2 className="w-6 h-6 text-[#55db9c] shrink-0" strokeWidth={2.4} />
                    <div className="min-w-0 space-y-1">
                      <p className="font-ui text-[14px] font-bold">
                        Audit Record Sealed ({stream.auditSeal.audit_id})
                      </p>
                      <p className="font-mono-tab text-[11px] text-white/90 break-all">
                        SHA-256: {stream.auditSeal.audit_seal_sha256}
                      </p>
                      <p className="font-mono-tab text-[11px] text-white/80 break-all">
                        HMAC: {stream.auditSeal.hmac_signature}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleResetWizard}
                    className="btn-slush-outline px-4 py-2 text-[12px] bg-white text-black shrink-0"
                  >
                    Report Another Event
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setStep(3)}
                      className="btn-slush-outline px-5 py-2.5 text-[13px]"
                    >
                      Back
                    </button>
                    <button
                      type="button"
                      disabled={stream.running}
                      onClick={handleRejectRun}
                      className="btn-slush-outline px-4 py-2.5 text-[12px]"
                    >
                      Reject / Archive
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={
                      stream.running || !attested || !officerName.trim() || !officerId.trim()
                    }
                    onClick={handleSealRecord}
                    className="btn-slush-primary inline-flex items-center gap-2 px-7 py-3 text-[13px]"
                  >
                    {stream.running ? (
                      <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2.4} />
                    ) : (
                      <ShieldCheck className="w-4 h-4" strokeWidth={2.4} />
                    )}
                    {stream.running ? 'Sealing...' : 'Sign Off & Seal Audit Record'}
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
