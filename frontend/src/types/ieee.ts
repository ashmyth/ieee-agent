export type NavTab = 'overview' | 'report' | 'plan' | 'trust';

export type WizardStep = 1 | 2 | 3 | 4;

export type VToolsSource = 'LIVE_V8' | 'DISK_CACHE' | 'OFFLINE_SNAPSHOT';

export interface OUPreset {
  id: string;
  mode: 'SB_AND_SBC' | 'SECTION_CHAPTER' | 'SECTION';
  short_label: string;
  unit_name: string;
  primary_spoid: string;
  parent_sb_spoid?: string | null;
  default_city: string;
  default_contact_email: string;
  blackout_windows: [string, string, string][];
}

export interface RebateComponent {
  label: string;
  amount_usd: number;
  color: string;
}

export interface RuleTrapAlert {
  trap_code: string;
  severity: 'CRITICAL' | 'WARNING' | 'INFO';
  title: string;
  detail: string;
  event_id?: string | null;
}

export interface ComplianceReport {
  mode: 'SB_AND_SBC' | 'SECTION_CHAPTER' | 'SECTION';
  unit_name: string;
  primary_spoid: string;
  parent_sb_spoid?: string | null;
  reporting_year: number;
  days_to_dec31: number;
  urgency: string;
  sb_probation_safe?: boolean | null;
  sb_activities_reported: number;
  sb_activities_required: number;
  tech_meetings_reported: number;
  tech_meetings_required: number;
  section_meetings_reported: number;
  section_meetings_required: number;
  potential_rebate_usd: number;
  unlocked_rebate_usd: number;
  rebate_breakdown: RebateComponent[];
  rebate_status: 'QUALIFIED' | 'AT_RISK' | 'INELIGIBLE';
  deficits: Record<string, string>;
  traps: RuleTrapAlert[];
  all_compliant: boolean;
}

export interface NormalizedVToolsEvent {
  event_id: string;
  title: string;
  category_id: number;
  category_name: string;
  primary_host_spoid: string;
  cohost_spoids: string[];
  start_date: string;
  end_date: string;
  published: boolean;
  cancelled: boolean;
  is_reported: boolean;
  ieee_attending: number | null;
  guests_attending: number | null;
  link: string;
}

export interface BaselineResponse {
  vtools_source: VToolsSource;
  profile: {
    mode: string;
    short_label: string;
    unit_name: string;
    primary_spoid: string;
    parent_sb_spoid?: string | null;
    sb_members: number;
    sbc_members: number;
    chapter_members: number;
    officers_reported: boolean;
    annual_plan_submitted: boolean;
    nextgen_financial_submitted_date?: string | null;
  };
  compliance: ComplianceReport;
  events: NormalizedVToolsEvent[];
}

export interface EvidenceSpan {
  source: string;
  artifact_id: string;
  quote: string;
  locator: string;
  anchor_match_ratio: number;
}

export interface ConflictCandidate {
  source: string;
  candidate_value: unknown;
  evidence: EvidenceSpan;
}

export interface AttributedField<T = unknown> {
  field_path: string;
  value: T | null;
  status: 'GROUNDED' | 'ABSTAINED_MISSING' | 'CONFLICT' | 'LOW_CONFIDENCE' | 'HUMAN_VERIFIED';
  required_for_vtools: boolean;
  evidence: EvidenceSpan[];
  conflict_candidates: ConflictCandidate[];
  faithfulness_score?: number | null;
  confidence_score?: number | null;
}

export interface SpeakerDraft {
  full_name: AttributedField<string>;
  organization: AttributedField<string>;
  email: AttributedField<string>;
  biography: AttributedField<string>;
  topic: AttributedField<string>;
  is_dlp_dvp: boolean;
}

export interface VToolsEventReportDraft {
  title: AttributedField<string>;
  category_id: AttributedField<number>;
  subcategory_id: AttributedField<number>;
  primary_host_spoid: AttributedField<string>;
  cohost_spoids: AttributedField<string[]>;
  start_datetime_ist: AttributedField<string>;
  end_datetime_ist: AttributedField<string>;
  delivery_mode: AttributedField<string>;
  venue_name_or_url: AttributedField<string>;
  city: AttributedField<string>;
  description: AttributedField<string>;
  tags: AttributedField<string[]>;
  contact_email: AttributedField<string>;
  ieee_members_attended: AttributedField<number>;
  guests_attended: AttributedField<number>;
  speakers: SpeakerDraft[];
}

export interface AttendanceSummary {
  total_raw_rows: number;
  total_unique_checked_in: number;
  ieee_member_count: number;
  cs_member_count: number;
  guest_count: number;
  interested_in_joining_count: number;
  duplicate_rows_removed: number;
  absentees_filtered: number;
  invalid_member_ids_flagged: string[];
  quarantined_injection_rows: number;
  csv_sha256_digest: string;
}

export interface VerificationIssue {
  gate_name: string;
  code: string;
  field_path: string;
  severity: 'RETRYABLE_ERROR' | 'MISSING_MANDATORY' | 'SOURCE_CONFLICT' | 'LOW_CONFIDENCE';
  message: string;
}

export interface SelfEvalVerdict {
  passed: boolean;
  overall_score: number;
  criteria: { criterion: string; score: number; passed: boolean; rationale: string }[];
  issues: VerificationIssue[];
  revision_instructions: string;
  requires_hitl: boolean;
}

export interface OutreachDraft {
  missing_fields: string[];
  recipient_label: string;
  whatsapp_text: string;
  whatsapp_deep_link: string;
  email_subject: string;
  email_body: string;
}

export interface PlanSimulationProof {
  engine_version: string;
  all_deficits_cleared: boolean;
  blackout_collisions: string[];
  deadline_violations: string[];
  spacing_violations: string[];
  projected_ou_compliance: Record<string, Record<string, unknown>>;
  residual_deficits: Record<string, string>;
}

export interface HumanReviewRequest {
  checkpoint: 'CHECKPOINT_1_EXTRACTION' | 'CHECKPOINT_2_SIGNOFF';
  thread_id: string;
  summary: string;
  event_draft: VToolsEventReportDraft | null;
  issues: VerificationIssue[];
  outreach_drafts: OutreachDraft[];
  raw_evidence_preview: {
    whatsapp_scrubbed?: string;
    csv_summary?: AttendanceSummary | null;
    poster_ocr_text?: string;
    has_poster?: boolean;
    poster_data_url?: string;
  };
  plan_simulation_proof?: PlanSimulationProof | null;
  compliance_delta?: {
    before?: ComplianceReport | null;
    after?: ComplianceReport | null;
  };
  human_edits_diff: {
    field_path: string;
    old_value: unknown;
    new_value: unknown;
    edited_by: string;
    reason?: string;
  }[];
  canonical_payload_sha256?: string | null;
  state_token?: string | null;
}

export interface ImmutableAuditSeal {
  audit_id: string;
  workflow_thread_id: string;
  action_type: string;
  approved_by_name: string;
  approved_by_ieee_member_id: string;
  officer_role: string;
  approved_at_utc: string;
  canonical_payload_sha256: string;
  previous_seal_sha256: string;
  audit_seal_sha256: string;
  hmac_signature: string;
}

export interface PipelineStage {
  id: string;
  label: string;
  durationMs: number;
  status: 'pending' | 'running' | 'done' | 'paused' | 'error';
  bullets: string[];
}

export interface PlannedCatchUpEvent {
  title: string;
  category_id: number;
  primary_host_spoid: string;
  cohost_spoids: string[];
  proposed_date: string;
  estimated_prep_days: number;
  delivery_mode: string;
  joint_efficiency_tag: string;
  rationale: string;
}

export interface CatchUpOptionItem {
  id: string;
  event: PlannedCatchUpEvent;
  bundle_events?: PlannedCatchUpEvent[];
  simulation_proof: PlanSimulationProof;
  action_kit: {
    speaker_invite_email: string;
    whatsapp_promo: string;
    checklist: string;
  };
}

export interface CatchUpPlanResponse {
  vtools_source: VToolsSource;
  profile: BaselineResponse['profile'];
  baseline_compliance: ComplianceReport;
  options: CatchUpOptionItem[];
}

export interface SecurityTestResult {
  id: string;
  name: string;
  summary: string;
  status: 'PASS' | 'FAIL' | 'PENDING';
  scrubbed_preview?: string;
}

export interface AuditLedgerResponse {
  valid: boolean;
  blocks: number;
  broken_at: number | null;
  message: string;
  entries: ImmutableAuditSeal[];
}

export interface TamperSimulationResult {
  valid: boolean;
  broken_at: number | null;
  tampered_block_number: number;
  tampered_audit_id: string;
  original_payload_sha256: string;
  message: string;
  ephemeral_probe: boolean;
}

export interface TelemetrySpan {
  name: string;
  durationMs: number;
  status: 'OK' | 'PAUSED' | 'ERROR' | 'UNSET';
  meta?: string;
  timestampUtc?: string;
}

export interface TelemetrySummaryResponse {
  span_count: number;
  spans: TelemetrySpan[];
  router: {
    primary_model: string;
    fallback_model: string;
    live_llm_configured: boolean;
    active_model: string;
    fallback_triggered: boolean;
  };
  totals: {
    total_cost_usd: number;
    total_input_tokens: number;
    total_output_tokens: number;
    total_calls: number;
  };
}
