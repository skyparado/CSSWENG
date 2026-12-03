// Thin fetch wrapper for the backend API. The session cookie rides along on
// every call; errors surface the server's `{ error }` message.
import type { AuthUser, DocumentRequestCreate } from '@clinic/schemas';

export type Role = AuthUser['role'];
export type User = AuthUser;

export interface ScheduleWindow {
  dayOfWeek: number;
  openTime: string;
  closeTime: string;
}

export interface Clinic {
  id: string;
  name: string;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  timezone: string;
  isActive: boolean;
  /** Walk-ins are refused unless the Doctor accepts one with a reason (SDD 5.1). */
  appointmentOnly?: boolean;
  schedules: ScheduleWindow[];
}

export interface PatientRef {
  id: string;
  firstName: string;
  lastName: string;
  email?: string | null;
}

export type AppointmentStatus = 'SCHEDULED' | 'CONFIRMED' | 'CANCELLED' | 'COMPLETED' | 'NO_SHOW';

export interface Appointment {
  id: string;
  clinicId: string;
  patientId: string;
  startsAt: string;
  endsAt: string;
  reason?: string | null;
  visitType?: string | null;
  status: AppointmentStatus;
  cancelReason?: string | null;
  walkIn: boolean;
  walkInApprovedAt?: string | null;
  patient: PatientRef;
}

export interface AppointmentEvent {
  id: string;
  action: 'BOOKED' | 'RESCHEDULED' | 'CANCELLED' | 'STATUS_CHANGED' | 'WALK_IN_APPROVED' | 'WALK_IN_OVERRIDE';
  startsAt: string;
  status: AppointmentStatus;
  reason?: string | null;
  at: string;
  actor?: { fullName: string } | null;
}

export interface ClinicHours {
  id: string;
  name: string;
  schedules: ScheduleWindow[];
}

export type FollowUpStatus = 'OPEN' | 'SCHEDULED' | 'COMPLETED' | 'DECLINED' | 'UNREACHABLE';
export type TaskType = 'FOLLOW_UP' | 'CHECK_UP' | 'LAB_TEST' | 'INJECTION' | 'PROCEDURE';
export type Priority = 'LOW' | 'NORMAL' | 'HIGH';
export type FollowUpBucket = 'overdue' | 'due' | 'booked' | 'done' | 'closed';

export interface FollowUp {
  id: string;
  reason?: string;
  dueDate: string;
  status: FollowUpStatus | string;
  patient: PatientRef & { patientNumber?: string; mobileNumber?: string };
  patientId?: string;
  clinicId?: string;
  taskType?: TaskType;
  priority?: Priority;
  appointmentId?: string | null;
  /** Active reminder consent per channel (S11 "SMS on file" column). */
  reminderConsent?: { SMS: boolean; EMAIL: boolean };
  daysOverdue?: number;
}

export interface FollowUpCounts {
  all: number;
  overdue: number;
  due: number;
  booked: number;
  done: number;
  closed: number;
}

export type OutreachChannel = 'CALL' | 'SMS' | 'EMAIL';
export type OutreachOutcome =
  | 'REACHED'
  | 'NO_ANSWER'
  | 'LEFT_MESSAGE'
  | 'WRONG_NUMBER'
  | 'DECLINED'
  | 'BOOKED'
  | 'SENT'
  | 'FAILED';

export interface OutreachLog {
  providerMessageId?: string | null;
  id: string;
  attemptNumber: number;
  attemptedAt: string;
  channel: OutreachChannel;
  outcome: OutreachOutcome;
  patientResponse?: string | null;
  deliveryStatus?: 'DELIVERED' | 'FAILED' | null;
  contactedBy?: { fullName: string } | null;
}

export interface ConsentView {
  active: boolean;
  isGranted: boolean;
  consentedAt: string;
  withdrawnAt?: string | null;
  recordedBy: { fullName: string };
}

/** GET /api/follow-ups/:id: what S12 shows. */
export interface FollowUpDetail extends FollowUp {
  channelAvailability: Record<'SMS' | 'EMAIL', boolean>;
  deliveries: { channel: string; updatedAt: string }[];
  clinic: { id: string; name: string };
  outreachLogs: OutreachLog[];
  consents: Partial<Record<'SMS' | 'EMAIL', ConsentView>>;
  failedAttempts: number;
  unreachableAfter: number;
}

export interface Paged<T> {
  items: T[];
  total: number;
}

export interface DocumentRow {
  id: string;
  type: 'PRESCRIPTION' | 'MEDICAL_CERTIFICATE';
  clinicId: string;
  createdAt: string;
  signedAt?: string | null;
  sentAt?: string | null;
  sentVia?: 'EMAIL' | 'PRINT' | null;
  sentToEmail?: string | null;
  patient: PatientRef;
  request: { createdAt: string };
}

export interface Delivery {
  id: string;
  via: 'EMAIL' | 'PRINT';
  toEmail?: string | null;
  sentAt: string;
  sentBy: { fullName: string };
}

export interface QueueDocument extends Omit<DocumentRow, 'patient' | 'request'> {
  version: number;
  nextVersion?: { id: string; version: number } | null;
  deliveries: Delivery[];
}

export type DocumentType = DocumentRow['type'];
export type QueueTab = 'all' | 'queue' | 'ready' | 'delivered';

/** One row of S15: a request and, once prepared, its document. */
export interface QueueRow {
  id: string;
  type: DocumentType;
  status: 'REQUESTED' | 'PENDING' | 'GENERATING' | 'READY' | 'FAILED';
  requestedVia?: 'PHONE' | 'IN_PERSON' | 'EMAIL' | null;
  notes?: string | null;
  createdAt: string;
  patient: PatientRef;
  requestedBy?: { fullName: string } | null;
  document?: QueueDocument | null;
}

/** A request with its stored payload, for prefilling the editor. */
export interface RequestDetail {
  id: string;
  type: DocumentType;
  status: QueueRow['status'];
  payload: DocumentRequestCreate['payload'] | null;
  patient: PatientRef;
  document?: { id: string; version: number } | null;
}

export interface SafetyAlert {
  type: 'ALLERGY_CONFLICT' | 'DUPLICATE_MEDICATION' | string;
  message: string;
  severity?: 'INFO' | 'WARNING' | 'CRITICAL';
  relatedId?: string;
}

export interface Allergy {
  id: string;
  allergenName: string;
  intakeSessionId?: string | null;
  reaction?: string | null;
  severity?: 'MILD' | 'MODERATE' | 'SEVERE' | null;
  recordedAt?: string;
  voidedAt?: string | null;
}

export type MedicationStatus = 'ACTIVE' | 'ON_HOLD' | 'DISCONTINUED';
export type MedicationSource = 'PRESCRIBED_HERE' | 'PATIENT_REPORTED' | 'OTHER_DOCTOR' | 'OTC';

export interface ReportedMedicine { submissionId: string; itemIndex: number; name: string; clinicId: string; reportedAt: string }
export interface MedicineReference { version: number; approved: boolean; drugs: unknown[]; classes: unknown[] }
export interface Medication {
  recordedBy?: { fullName: string };
  recordedById: string;
  id: string;
  medicationName: string;
  strength?: string | null;
  dose: string;
  frequency: string;
  route: string;
  instructions?: string | null;
  indication?: string | null;
  startDate: string;
  endDate?: string | null;
  status: MedicationStatus;
  discontinuationReason?: string | null;
  prescribingDoctor: string;
  source: MedicationSource;
  isCurrent: boolean;
  supersedesMedicationId?: string | null;
  recordedAt: string;
}

/** The body of POST /api/medications (and PATCH, where everything is optional). */
export interface MedicationInput {
  patientId?: string;
  medicationName: string;
  strength?: string;
  dose: string;
  frequency: string;
  route: string;
  instructions?: string;
  indication?: string;
  startDate: string;
  endDate?: string;
  status: MedicationStatus;
  discontinuationReason?: string;
  prescribingDoctor: string;
  source: MedicationSource;
  acknowledgedAlerts?: Array<{ type: string; relatedId: string }>;
  acknowledgementReason?: string;
}

export interface PatientDetail extends PatientRef {
  patientNumber: string;
  age?: number;
  sex?: string;
  mobileNumber?: string;
  hmoProvider?: string | null;
}

/* ---------------------------------- Reports ---------------------------------- */

export type ReportKey =
  | 'patient-volume'
  | 'follow-up-compliance'
  | 'overdue-patients'
  | 'common-diagnoses'
  | 'user-access-activity';

export interface ReportResult {
  report: ReportKey;
  title: string;
  from: string;
  to: string;
  clinicId: string | null;
  clinicName: string;
  summary: Array<{ key: string; label: string; value: number | string; tone?: 'bad' | 'warn' }>;
  columns: Array<{ key: string; label: string }>;
  rows: Array<Record<string, string | number>>;
  note?: string;
}

export interface ReportExportView {
  id: string;
  report: ReportKey;
  format: 'PDF' | 'CSV';
  status: 'QUEUED' | 'RETRYING' | 'RUNNING' | 'READY' | 'FAILED' | 'EXPIRED';
  fileName: string | null;
  sizeBytes: number | null;
  error: string | null;
  createdAt: string;
  completedAt: string | null;
}

/** An API failure; `details` carries e.g. `suggestions` (nearest free times) from a refused booking. */
export class ApiError extends Error {
  constructor(
    message: string,
    public details?: { suggestions?: string[]; alerts?: SafetyAlert[] } | null,
    /**
     * How many sign-in attempts are left before the account locks. Only set
     * on a 401 from /api/auth/login, and only when the server recognised the
     * username. Null on the unknown-account and non-active paths, so the UI
     * never reveals whether an account exists (S01, QA 1).
     */
    public attemptsRemaining: number | null = null,
  ) {
    super(message);
  }
}

/**
 * Listeners told about every successful API call. The session idle timeout is
 * rolling on the server, refreshed by each request, so the only honest way for
 * the UI to know how much idle time is left is to watch actual requests.
 * Mouse movement does not touch the server and so does not extend anything.
 */
type ActivityListener = () => void;
const activityListeners = new Set<ActivityListener>();

/** Subscribe to API activity. Returns an unsubscribe function. */
export function onApiActivity(listener: ActivityListener): () => void {
  activityListeners.add(listener);
  return () => activityListeners.delete(listener);
}

/**
 * Tell the idle-timeout watcher a request just succeeded. Exported so the
 * other API modules (clinicalApi, adminApi) feed the same clock; a screen
 * whose calls bypass this would look idle while it is actually in use.
 */
export function notifyApiActivity(): void {
  for (const listener of activityListeners) {
    try {
      listener();
    } catch {
      // A broken listener must not break the request that triggered it.
    }
  }
}

export type RightsRequestType = 'ACCESS' | 'COPY' | 'CORRECTION';
export type RightsRequestChannel = 'IN_PERSON' | 'PHONE' | 'EMAIL' | 'WRITTEN';
export type RightsRequestStatus = 'PENDING' | 'COMPLETED' | 'DENIED';

/** A patient's request to access, copy or correct their record (SDD 7.4). */
export interface RightsRequest {
  id: string;
  patientId: string;
  clinicId: string;
  requestType: RightsRequestType;
  receivedVia: RightsRequestChannel;
  details?: string | null;
  status: RightsRequestStatus;
  receivedAt: string;
  decidedAt?: string | null;
  decisionNote?: string | null;
  patient: PatientRef & { patientNumber?: string };
  recordedBy: { fullName: string };
  decidedBy?: { fullName: string } | null;
}

/** The Doctor confirming the medication list is current at a visit. */
export interface MedicationReview {
  id: string;
  patientId: string;
  activeCount: number;
  note?: string | null;
  reviewedAt: string;
  reviewedBy: { fullName: string };
}

/** Shown when a request never reached the server (no Wi-Fi, server waking up, dropped upload). */
export const NETWORK_ERROR =
  'Could not reach the server. Check the internet connection and try again. If the site was idle, it can take up to a minute to wake up.';

/**
 * fetch, but a request that never gets an answer throws a sentence a person
 * can act on. Browsers report that case as a bare "Failed to fetch" (Chrome,
 * Android) or "Load failed" (Safari, iPad), which says nothing about what to do.
 */
export async function apiFetch(path: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(path, init);
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new Error(typeof navigator !== 'undefined' && navigator.onLine === false
      ? 'This device is offline. Reconnect to the internet and try again.'
      : NETWORK_ERROR);
  }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const isBlob = body instanceof Blob;
  const res = await apiFetch(path, {
    method,
    credentials: 'include',
    headers: body === undefined ? undefined : { 'Content-Type': isBlob ? body.type : 'application/json' },
    body: body === undefined ? undefined : isBlob ? body : JSON.stringify(body),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new ApiError(
      data?.error ?? `${res.status} ${res.statusText}`,
      data?.details,
      typeof data?.attemptsRemaining === 'number' ? data.attemptsRemaining : null,
    );
  }
  notifyApiActivity();
  if (res.status === 204) return undefined as T;
  return (res.headers.get('Content-Type')?.includes('json') ? res.json() : res.blob()) as Promise<T>;
}

const qs = (params: Record<string, string | number | undefined>) =>
  new URLSearchParams(
    Object.entries(params).filter(([, v]) => v !== undefined) as [string, string][],
  ).toString();

/** One examination row as the Doctor maintains it. */
export interface ExamFieldRow {
  key: string;
  label: string;
  units: string[];
  numeric: boolean;
  allowsOU: boolean;
}

export const api = {
  me: () => call<{ user: User }>('GET', '/api/auth/me'),
  login: (username: string, password: string) =>
    call<{ mfaRequired: true; setupKey?: string; canResetAuthenticator?: boolean }>('POST', '/api/auth/login', { username, password }),
  /** Demo only: start enrolling a new authenticator in place of the current one. */
  resetOwnAuthenticator: () => call<{ mfaRequired: true; setupKey: string }>('POST', '/api/auth/mfa/reset'),
  verifyMfa: (code: string) => call<{ user: User }>('POST', '/api/auth/mfa', { code }),

  /** Set your own password. Clears a pending forced reset. */
  changePassword: (currentPassword: string, newPassword: string) =>
    call<void>('POST', '/api/auth/change-password', { currentPassword, newPassword }),
  logout: () => call<void>('POST', '/api/auth/logout'),
  setActiveClinic: (clinicId: string) => call<void>('POST', '/api/auth/select-clinic', { clinicId }),

  listClinics: () => call<Paged<Clinic>>('GET', '/api/clinics?page=1&pageSize=100'),
  clinicHours: () => call<{ items: ClinicHours[] }>('GET', '/api/clinics/schedules'),

  searchPatients: (q: string) => call<{ items: PatientRef[] }>('GET', `/api/patients?${qs({ q })}`),
  patient: (id: string) => call<PatientDetail>('GET', `/api/patients/${id}`),
  allergies: (patientId: string) => call<{ items: Allergy[] }>('GET', `/api/allergies?${qs({ patientId })}`),
  addAllergy: (body: { patientId: string; allergenName: string; reaction?: string; severity?: Allergy['severity'] }) =>
    call<{ allergy: Allergy; alerts: SafetyAlert[] }>('POST', '/api/allergies', body),
  voidAllergy: (id: string, reason: string) => call<Allergy>('POST', `/api/allergies/${id}/void`, { reason }),

  reportedMedicines: (patientId: string) => call<{ items: ReportedMedicine[] }>('GET', `/api/medications/reported?${qs({ patientId })}`),
  dismissMedicine: (patientId: string, item: ReportedMedicine) => call<void>('POST', '/api/medications/reported/dismiss', { patientId, submissionId: item.submissionId, itemIndex: item.itemIndex }),
  medicineReference: () => call<MedicineReference>('GET', '/api/medications/reference'),
  approveReference: (body: { drugs: unknown[]; classes: unknown[]; expectedVersion: number }) => call<MedicineReference>('POST', '/api/medications/reference', body),
  medicationList: (patientId: string, includeHistory = false) =>
    call<{ items: Medication[] }>('GET', `/api/medications?${qs({ patientId, includeHistory: String(includeHistory) })}`),
  addMedication: (body: MedicationInput & { patientId: string; clinicId?: string; reportedItem?: { submissionId: string; itemIndex: number } }) => call<Medication>('POST', '/api/medications', body),
  updateMedication: (id: string, body: Partial<MedicationInput>) => call<Medication>('PATCH', `/api/medications/${id}`, body),

  followUps: (params: {
    clinicId?: string;
    bucket?: FollowUpBucket;
    patientId?: string;
    taskType?: TaskType;
    priority?: Priority;
    reason?: string;
    page?: number;
    pageSize?: number;
  }) => call<Paged<FollowUp>>('GET', `/api/follow-ups?${qs(params)}`),
  followUpSummary: (clinicId?: string) => call<FollowUpCounts>('GET', `/api/follow-ups/summary?${qs({ clinicId })}`),
  followUp: (id: string) => call<FollowUpDetail>('GET', `/api/follow-ups/${id}`),
  createFollowUp: (body: {
    clinicId?: string;
    recallIntervalDays?: number;
    patientId: string;
    taskType: TaskType;
    reason: string;
    dueDate: string;
    priority: Priority;
  }) => call<FollowUp>('POST', '/api/follow-ups', body),
  completeFollowUp: (id: string, closureNote?: string) =>
    call<FollowUp>('POST', `/api/follow-ups/${id}/complete`, { closureNote }),
  declineFollowUp: (id: string, closureNote: string) =>
    call<FollowUp>('POST', `/api/follow-ups/${id}/decline`, { closureNote }),
  scheduleFollowUp: (id: string, appointmentId: string) =>
    call<FollowUp>('POST', `/api/follow-ups/${id}/schedule`, { appointmentId }),
  remindFollowUp: (id: string, channel: 'SMS' | 'EMAIL') =>
    call<{ queued: boolean; jobId?: string }>('POST', `/api/follow-ups/${id}/remind`, { channel }),
  logCall: (body: { followUpId: string; outcome: OutreachOutcome; patientResponse?: string }) =>
    call<OutreachLog>('POST', '/api/outreach-logs', body),

  rightsRequests: (params: { status?: RightsRequestStatus; patientId?: string; clinicId?: string } = {}) =>
    call<{ items: RightsRequest[] }>('GET', `/api/rights-requests?${qs(params)}`),
  recordRightsRequest: (body: {
    patientId: string;
    requestType: RightsRequestType;
    receivedVia: RightsRequestChannel;
    details?: string;
  }) => call<RightsRequest>('POST', '/api/rights-requests', body),
  decideRightsRequest: (id: string, status: 'COMPLETED' | 'DENIED', decisionNote: string) =>
    call<RightsRequest>('POST', `/api/rights-requests/${id}/decision`, { status, decisionNote }),

  /** Doctor only: run the nightly jobs now (the free hosting plan sleeps through their schedule). */
  runBackupNow: () => call<{ queued: boolean; jobId?: string }>('POST', '/api/maintenance/backup'),
  runReminderScanNow: () => call<{ queued: boolean; jobId?: string }>('POST', '/api/maintenance/reminder-scan'),
  runRetentionPurgeNow: () => call<{ queued: boolean; jobId?: string }>('POST', '/api/maintenance/purge'),
  /** The examination field list in force, used to draw the S07 rows. */
  examFields: () =>
    call<{ version: number; published: boolean; rows: ExamFieldRow[] }>(
      'GET',
      '/api/clinical-lookups/exam-fields',
    ),

  /** Doctor only: publish an edited list as the next version. */
  publishExamFields: (rows: ExamFieldRow[]) =>
    call<{ version: number; published: boolean; rows: ExamFieldRow[] }>(
      'POST',
      '/api/clinical-lookups/exam-fields',
      { rows },
    ),

  examFieldHistory: () =>
    call<{
      items: Array<{ version: number; approvedAt: string; approvedBy: { id: string; fullName: string } | null }>;
    }>('GET', '/api/clinical-lookups/exam-fields/history'),

  backupHistory: () =>
    call<{
      items: Array<{ id: string; action: string; resourceId: string | null; metadata: Record<string, unknown> | null; createdAt: string }>;
    }>('GET', '/api/maintenance/backups'),

  medicationReviews: (patientId: string) =>
    call<{ items: MedicationReview[] }>('GET', `/api/medication-reviews?${qs({ patientId })}`),
  reviewMedicationList: (patientId: string, note?: string) =>
    call<MedicationReview>('POST', '/api/medication-reviews', { patientId, note }),

  report: (report: ReportKey, params: { from: string; to: string; clinicId?: string }) =>
    call<ReportResult>('GET', `/api/reports/${report}?${qs(params)}`),
  requestExport: (body: { report: ReportKey; format: 'PDF' | 'CSV'; from: string; to: string; clinicId?: string }) =>
    call<ReportExportView>('POST', '/api/reports/exports', body),
  exportStatus: (id: string) => call<ReportExportView>('GET', `/api/reports/exports/${id}`),

  appointments: (clinicId: string, from: Date, to: Date) =>
    call<{ items: Appointment[] }>(
      'GET',
      `/api/appointments?${qs({ clinicId, from: from.toISOString(), to: to.toISOString() })}`,
    ),
  book: (body: {
    clinicId: string;
    patientId: string;
    startsAt: string;
    endsAt: string;
    reason?: string;
    visitType?: string;
  }) => call<Appointment>('POST', '/api/appointments', body),
  walkIn: (body: { clinicId: string; patientId: string; reason?: string; overrideReason?: string }) =>
    call<Appointment>('POST', '/api/appointments/walk-in', body),
  setAppointmentOnly: (clinicId: string, appointmentOnly: boolean) =>
    call<Clinic>('PATCH', `/api/clinics/${clinicId}`, { appointmentOnly }),
  approveWalkIn: (id: string) => call<Appointment>('POST', `/api/appointments/${id}/approve-walk-in`),
  reschedule: (id: string, startsAt: string, endsAt: string) =>
    call<Appointment>('PATCH', `/api/appointments/${id}`, { startsAt, endsAt }),
  cancel: (id: string, reason: string) => call<Appointment>('DELETE', `/api/appointments/${id}`, { reason }),
  appointmentHistory: (id: string) => call<{ items: AppointmentEvent[] }>('GET', `/api/appointments/${id}/history`),

  dueFollowUps: (clinicId: string, withinDays: number) =>
    call<Paged<FollowUp>>('GET', `/api/follow-ups/due?${qs({ clinicId, withinDays, pageSize: 100 })}`),
  overdueFollowUps: (clinicId: string) =>
    call<Paged<FollowUp>>('GET', `/api/follow-ups/overdue?${qs({ clinicId, pageSize: 100 })}`),

  documentQueue: (clinicId: string, tab: QueueTab, page = 1, pageSize = 10) =>
    call<Paged<QueueRow> & { counts: Record<QueueTab, number> }>(
      'GET',
      `/api/documents/requests?${qs({ clinicId, tab, page, pageSize })}`,
    ),
  documentRequest: (id: string) => call<RequestDetail>('GET', `/api/documents/requests/${id}`),
  logRequest: (body: {
    clinicId: string;
    patientId: string;
    type: DocumentType;
    requestedVia: 'PHONE' | 'IN_PERSON' | 'EMAIL';
    notes?: string;
  }) => call<QueueRow>('POST', '/api/documents/requests/intake', body),
  previewDocument: (body: DocumentRequestCreate) => call<Blob>('POST', '/api/documents/preview', body),
  createDocument: (body: DocumentRequestCreate) =>
    call<{ document: DocumentRow }>('POST', '/api/documents/requests', body),
  signDocument: (id: string, password: string) => call<DocumentRow>('POST', `/api/documents/${id}/sign`, { password }),
  sendDocument: (id: string, via: 'EMAIL' | 'PRINT', email?: string) =>
    call<{ document: DocumentRow; passcode?: string }>('POST', `/api/documents/${id}/send`, { via, email }),
  checkMedication: (patientId: string, medicationName: string) =>
    call<{ alerts: SafetyAlert[] }>('POST', '/api/medications/check', { patientId, medicationName }),
  medications: (patientId: string) =>
    call<{ items: Array<{ id: string; medicationName: string }> }>('GET', `/api/medications?${qs({ patientId })}`),
  signature: () => call<Blob>('GET', '/api/documents/signature'),
  uploadSignature: (image: Blob) => call<void>('PUT', '/api/documents/signature', image),
};

export const patientName = (p: PatientRef) => `${p.firstName} ${p.lastName}`;

/** Hash link that carries a chosen patient to another screen (e.g. dashboard search → booking). */
export const withPatient = (path: string, p: PatientRef) =>
  `${path}?${new URLSearchParams({ patientId: p.id, first: p.firstName, last: p.lastName })}`;

/** Hash link to book an appointment for a follow-up task; the booking is linked to the task afterwards. */
export const bookForFollowUp = (p: PatientRef, followUpId: string) =>
  `${withPatient('/appointments', p)}&${new URLSearchParams({ followUpId })}`;

/** The follow-up a booking is being made for, if any (see `bookForFollowUp`). */
export const followUpIdFromRoute = (route: string) =>
  new URLSearchParams(route.split('?')[1] ?? '').get('followUpId') ?? undefined;

/** The patient carried by `withPatient`, if any. */
export function patientFromRoute(route: string): PatientRef | undefined {
  const q = new URLSearchParams(route.split('?')[1] ?? '');
  const id = q.get('patientId');
  return id ? { id, firstName: q.get('first') ?? '', lastName: q.get('last') ?? '' } : undefined;
}
