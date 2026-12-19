export type NavTab = 'overview' | 'report' | 'plan' | 'trust';

export type WizardStep = 1 | 2 | 3 | 4;

export interface OUOption {
  id: string;
  shortLabel: string;
  unitName: string;
  primarySpoid: string;
  parentSbSpoid?: string;
}

export interface EventRecord {
  id: string;
  eventNumber: string;
  date: string;
  title: string;
  category: string;
  categoryCode: number;
  host: string;
  status: 'Reported' | 'Unreported';
  note: string;
  isJoint?: boolean;
}

export interface RuleTrap {
  id: string;
  code: string;
  severity: 'critical' | 'warning';
  tag: string;
  title: string;
  description: string;
  actionLabel: string;
  targetTab: NavTab;
}

export interface StagedFile {
  name: string;
  kind: 'Image' | 'CSV' | 'Text';
  detail: string;
  checked: boolean;
}

export interface PipelineStage {
  id: string;
  label: string;
  duration: string;
  status: 'pending' | 'running' | 'done' | 'paused';
  bullets: string[];
}

export interface EvidenceLine {
  lineNo: number;
  source: 'Poster' | 'WhatsApp Chat' | 'CSV Summary';
  text: string;
  tag?: string;
}

export interface CatchUpOption {
  id: string;
  badge: string;
  title: string;
  date: string;
  detail: string;
  prepDays: string;
  proves: string;
  emailSubject: string;
  emailBody: string;
  whatsappBlurb: string;
  checklist: string[];
}

export interface SecurityTestResult {
  id: string;
  name: string;
  summary: string;
  status: 'PASS' | 'FAIL' | 'PENDING';
  badge?: string;
}

export interface AuditEntry {
  block: number;
  time: string;
  event: 'SIGN_OFF' | 'INJECT' | 'REDACT' | 'SYNC' | 'INIT';
  detail: string;
  actor: string;
  hash: string;
  tampered?: boolean;
}

export interface TelemetrySpan {
  name: string;
  durationMs: number;
  status: 'OK' | 'PAUSED' | 'WARN';
  meta?: string;
}

