## 1.2 Table Summary

Generated from backend/prisma/schema.prisma by `node scripts/data-dictionary.mjs`. Do not hand-edit: run the script again. Table and column names are the names the database actually uses: the Prisma schema declares no @@map, so every table is created with its model name, quoted and case-sensitive, for example "ExamFinding". The Module column names the SDD component that owns the table.

| Table Name | Description | Module |
|---|---|---|
| Patient | Shared patient chart (data dictionary 1.4.4). | Patient Charts |
| Encounter | One patient visit at one clinic (S06 visit list, S07 header). | Patient Charts |
| ClinicalNote | Consultation note (S07) or a dated addendum to it. | Patient Charts |
| ExamFinding | One eye-specific measurement (S07 examination table, S08 comparison). | Lab/Exam Compare |
| LabResult | Laboratory or diagnostic result, usually from an outside laboratory (S08 "Add Lab Result"). | Lab/Exam Compare |
| Problem | One entry of the patient's problem list (S06 "Active Problems"). | Patient Charts |
| User | Staff account. | Access & Audit |
| Clinic | — | Clinic & Appts |
| ClinicSchedule | One operating-hours window for a clinic on a weekday (0 = Sunday … 6 = Saturday). | Clinic & Appts |
| Appointment | — | Clinic & Appts |
| AppointmentEvent | Append-only history of an appointment: the original booking is kept when it is rescheduled or cancelled. | Clinic & Appts |
| DocumentRequest | A document generation request. | Reports/PDF |
| Document | A generated, stored document (PDF in S3). | Reports/PDF |
| DocumentDelivery | Every time a signed document was emailed or printed (Document.sent* holds the latest). | Reports/PDF |
| PatientConsent | Evidence of a consent decision. | Intake/Follow-up |
| FollowUp | A follow-up visit, check-up, lab test, injection or procedure a patient is due for. | Follow-up |
| OutreachLog | One contact attempt for a follow-up. | Follow-up |
| ReminderDelivery | Persistent send tracking for automated reminders. | Follow-up |
| Medication | Versioned medication entry. | Meds & Health |
| Allergy | A recorded allergy. | Meds & Health |
| AuditLog | Append-only audit log of every meaningful action in the system. | Access & Audit |
| ClinicalImage | A clinical image uploaded by a Doctor for a patient, optionally tied to a specific appointment (visit). | Images & Drawing |
| ImageAnnotation | A versioned Konva drawing/annotation layer over a ClinicalImage. | Images & Drawing |
| TabletIntakeSession | A supervised intake handover. | Tablet Intake |
| TabletIntakeSubmission | The one-and-only form submission for a given session. | Tablet Intake |
| UserClinic | Many-to-many assignment of users to clinics. | Access & Audit |
| ReportExport | A report export prepared by a background job (SDD 5.2: large exports are rendered in the background and the user is told when the file is ready). | Reports/PDF |
| PatientRightsRequest | A patient's request to access, copy or correct their record. | Data Privacy |
| MedicationReview | The Doctor confirming, at a visit, that the patient's medication list is current (Dev 3, medication review per visit). | Meds & Health |
| ReportedMedicineDecision | A decision on one item in the immutable tablet submission. | Meds & Health |
| MedicationReference | Published versions are immutable. | Meds & Health |
| ClinicalLookup | A clinical lookup list the Doctor maintains herself, without a release (SRS 4.2). | Lab/Exam Compare |

## 1.3 Relationships

Every foreign key in the schema. Cardinality is 1 : 0..1 where the foreign key is unique and 1 : 0..* otherwise. On delete records what the database does to the child row when the parent is removed.

| Parent Table | Child Table | Cardinality | Foreign Key | Description |
|---|---|---|---|---|
| Clinic | Patient | 1 : 0..* | registeredClinicId | Clinic of first registration. On delete: Restrict. |
| User | Patient | 1 : 0..* | createdById | Staff member who created the row. On delete: Restrict. |
| Patient | Encounter | 1 : 0..* | patientId | Patient the row belongs to. On delete: Restrict. |
| Clinic | Encounter | 1 : 0..* | clinicId | Clinic the row belongs to. On delete: Restrict. |
| Appointment | Encounter | 1 : 0..1 | appointmentId | Set when the visit came from a booked appointment. One encounter per appointment. On delete: SetNull. |
| User | Encounter | 1 : 0..* | attendingDoctorId | Doctor attending the visit. On delete: Restrict. |
| User | Encounter | 1 : 0..* | createdById | Staff member who created the row. On delete: Restrict. |
| Encounter | ClinicalNote | 1 : 0..* | encounterId | Visit the row belongs to. On delete: Restrict. |
| ClinicalNote | ClinicalNote | 1 : 0..* | parentNoteId | Primary note this addendum belongs to. On delete: Restrict. |
| User | ClinicalNote | 1 : 0..* | authorId | Doctor who wrote the note. On delete: Restrict. |
| User | ClinicalNote | 1 : 0..* | signedById | Doctor who applied the electronic signature. On delete: Restrict. |
| Patient | ExamFinding | 1 : 0..* | patientId | Patient the row belongs to. On delete: Restrict. |
| Encounter | ExamFinding | 1 : 0..* | encounterId | Visit the row belongs to. On delete: Restrict. |
| Clinic | ExamFinding | 1 : 0..* | clinicId | Clinic the row belongs to. On delete: Restrict. |
| ExamFinding | ExamFinding | 1 : 0..1 | amendsFindingId | Unique: a finding can be corrected once; later corrections amend the latest row. On delete: Restrict. |
| User | ExamFinding | 1 : 0..* | recordedById | Staff member who recorded it. On delete: Restrict. |
| Patient | LabResult | 1 : 0..* | patientId | Patient the row belongs to. On delete: Restrict. |
| Encounter | LabResult | 1 : 0..* | encounterId | Optional: patients often bring results that are not tied to a visit. On delete: Restrict. |
| Clinic | LabResult | 1 : 0..* | clinicId | Clinic the row belongs to. On delete: Restrict. |
| LabResult | LabResult | 1 : 0..1 | amendsLabResultId | Unique: a result can be corrected once; later corrections amend the latest row. On delete: Restrict. |
| User | LabResult | 1 : 0..* | recordedById | Staff member who recorded it. On delete: Restrict. |
| Patient | Problem | 1 : 0..* | patientId | Patient the row belongs to. On delete: Restrict. |
| Clinic | Problem | 1 : 0..* | clinicId | Clinic of the originating visit. On delete: Restrict. |
| Encounter | Problem | 1 : 0..* | encounterId | The visit whose signed note first recorded this problem. On delete: Restrict. |
| User | Problem | 1 : 0..* | resolvedById | Doctor who resolved it. On delete: Restrict. |
| User | User | 1 : 0..* | approvedById | Doctor who approved it. On delete: SetNull. |
| Clinic | ClinicSchedule | 1 : 0..* | clinicId | Clinic the row belongs to. On delete: Cascade. |
| Clinic | Appointment | 1 : 0..* | clinicId | Clinic the row belongs to. On delete: Restrict. |
| Patient | Appointment | 1 : 0..* | patientId | Patient the row belongs to. On delete: Restrict. |
| User | Appointment | 1 : 0..* | walkInApprovedById | Doctor who approved the walk-in. On delete: Restrict. |
| Appointment | AppointmentEvent | 1 : 0..* | appointmentId | Appointment the row belongs to. On delete: Cascade. |
| User | AppointmentEvent | 1 : 0..* | actorId | User who performed the action. On delete: SetNull. |
| Clinic | DocumentRequest | 1 : 0..* | clinicId | Clinic the row belongs to. On delete: Restrict. |
| Patient | DocumentRequest | 1 : 0..* | patientId | Patient the row belongs to. On delete: Restrict. |
| User | DocumentRequest | 1 : 0..* | requestedById | Staff member who made the request. On delete: SetNull. |
| Clinic | Document | 1 : 0..* | clinicId | Clinic the row belongs to. On delete: Restrict. |
| Patient | Document | 1 : 0..* | patientId | Patient the row belongs to. On delete: Restrict. |
| DocumentRequest | Document | 1 : 0..1 | requestId | The DocumentRequest this row belongs to. On delete: Restrict. |
| User | Document | 1 : 0..* | signedById | Doctor who applied the electronic signature. On delete: Restrict. |
| User | Document | 1 : 0..* | sentById | Staff member who sent it. On delete: Restrict. |
| Document | Document | 1 : 0..1 | previousVersionId | The Document this row belongs to. On delete: Restrict. |
| Document | DocumentDelivery | 1 : 0..* | documentId | Document the row belongs to. On delete: Cascade. |
| User | DocumentDelivery | 1 : 0..* | sentById | Staff member who sent it. On delete: Restrict. |
| Patient | PatientConsent | 1 : 0..* | patientId | Patient the row belongs to. On delete: Restrict. |
| User | PatientConsent | 1 : 0..* | recordedById | Staff member who recorded it. On delete: Restrict. |
| User | PatientConsent | 1 : 0..* | withdrawnById | Staff member who recorded the withdrawal. On delete: Restrict. |
| TabletIntakeSession | PatientConsent | 1 : 0..* | intakeSessionId | Set when the consent was captured on the shared clinic tablet. On delete: Restrict. |
| Patient | FollowUp | 1 : 0..* | patientId | Patient the row belongs to. On delete: Restrict. |
| Clinic | FollowUp | 1 : 0..* | clinicId | Clinic the row belongs to. On delete: Restrict. |
| Appointment | FollowUp | 1 : 0..* | appointmentId | Appointment the row belongs to. On delete: Restrict. |
| User | FollowUp | 1 : 0..* | createdById | Staff member who created the row. On delete: Restrict. |
| User | FollowUp | 1 : 0..* | completedById | Staff member who completed the task. On delete: Restrict. |
| Encounter | FollowUp | 1 : 0..* | encounterId | The visit this task was set from (a follow-up belongs to one visit). On delete: Restrict. |
| FollowUp | OutreachLog | 1 : 0..* | followUpId | Follow-up task the row belongs to. On delete: Restrict. |
| Patient | OutreachLog | 1 : 0..* | patientId | Patient the row belongs to. On delete: Restrict. |
| Clinic | OutreachLog | 1 : 0..* | clinicId | Clinic the row belongs to. On delete: Restrict. |
| PatientConsent | OutreachLog | 1 : 0..* | consentId | Consent the message was sent under. On delete: Restrict. |
| User | OutreachLog | 1 : 0..* | contactedById | The User this row belongs to. On delete: Restrict. |
| FollowUp | ReminderDelivery | 1 : 0..* | followUpId | Follow-up task the row belongs to. On delete: Restrict. |
| PatientConsent | ReminderDelivery | 1 : 0..* | consentId | Consent the message was sent under. On delete: Restrict. |
| Patient | Medication | 1 : 0..* | patientId | Patient the row belongs to. On delete: Restrict. |
| Clinic | Medication | 1 : 0..* | clinicId | Clinic the row belongs to. On delete: Restrict. |
| Document | Medication | 1 : 0..* | documentId | Document the row belongs to. On delete: Restrict. |
| User | Medication | 1 : 0..* | recordedById | Staff member who recorded it. On delete: Restrict. |
| Medication | Medication | 1 : 0..1 | supersedesMedicationId | Earlier version of this medication record. On delete: Restrict. |
| TabletIntakeSession | Allergy | 1 : 0..* | intakeSessionId | Tablet intake session the row came from. On delete: SetNull. |
| Patient | Allergy | 1 : 0..* | patientId | Patient the row belongs to. On delete: Restrict. |
| Clinic | Allergy | 1 : 0..* | clinicId | Clinic the row belongs to. On delete: Restrict. |
| User | Allergy | 1 : 0..* | recordedById | Staff member who recorded it. On delete: Restrict. |
| Patient | ClinicalImage | 1 : 0..* | patientId | Patient the row belongs to. On delete: Cascade. |
| Appointment | ClinicalImage | 1 : 0..* | appointmentId | Appointment the row belongs to. On delete: SetNull. |
| User | ClinicalImage | 1 : 0..* | uploadedById | Staff member who uploaded the file. On delete: SetNull. |
| Encounter | ClinicalImage | 1 : 0..* | visitId, patientId | The Encounter this row belongs to. On delete: Restrict. |
| ClinicalImage | ImageAnnotation | 1 : 0..* | clinicalImageId | Image the annotation was drawn on. On delete: Cascade. |
| User | ImageAnnotation | 1 : 0..* | createdById | Staff member who created the row. On delete: SetNull. |
| Clinic | TabletIntakeSession | 1 : 0..* | clinicId | Clinic the row belongs to. On delete: Cascade. |
| User | TabletIntakeSession | 1 : 0..* | startedBySecretaryId | Secretary who started the supervised intake. On delete: SetNull. |
| TabletIntakeSession | TabletIntakeSubmission | 1 : 0..1 | sessionId | The TabletIntakeSession this row belongs to. On delete: Cascade. |
| Patient | TabletIntakeSubmission | 1 : 0..* | patientId | Patient the row belongs to. On delete: Cascade. |
| User | TabletIntakeSubmission | 1 : 0..* | reviewedById | Staff member who reviewed it. On delete: SetNull. |
| User | UserClinic | 1 : 0..* | userId | Staff account the row belongs to. On delete: Cascade. |
| Clinic | UserClinic | 1 : 0..* | clinicId | Clinic the row belongs to. On delete: Cascade. |
| User | ReportExport | 1 : 0..* | requestedById | Staff member who made the request. On delete: Restrict. |
| Patient | PatientRightsRequest | 1 : 0..* | patientId | Patient the row belongs to. On delete: Restrict. |
| Clinic | PatientRightsRequest | 1 : 0..* | clinicId | Clinic the row belongs to. On delete: Restrict. |
| User | PatientRightsRequest | 1 : 0..* | recordedById | Staff member who recorded it. On delete: Restrict. |
| User | PatientRightsRequest | 1 : 0..* | decidedById | The User this row belongs to. On delete: Restrict. |
| Patient | MedicationReview | 1 : 0..* | patientId | Patient the row belongs to. On delete: Restrict. |
| Clinic | MedicationReview | 1 : 0..* | clinicId | Clinic the row belongs to. On delete: Restrict. |
| User | MedicationReview | 1 : 0..* | reviewedById | Staff member who reviewed it. On delete: Restrict. |
| TabletIntakeSubmission | ReportedMedicineDecision | 1 : 0..* | submissionId | The TabletIntakeSubmission this row belongs to. On delete: Restrict. |
| User | ReportedMedicineDecision | 1 : 0..* | decidedById | The User this row belongs to. On delete: Restrict. |
| Medication | ReportedMedicineDecision | 1 : 0..1 | medicationId | Medication the row refers to. On delete: Restrict. |
| User | MedicationReference | 1 : 0..* | approvedById | Doctor who approved it. On delete: Restrict. |
| User | ClinicalLookup | 1 : 0..* | approvedById | Doctor who approved it. On delete: Restrict. |

## 1.4 Data Dictionary

Generated from backend/prisma/schema.prisma by `node scripts/data-dictionary.mjs`. Do not hand-edit: run the script again. Table and column names are the names the database actually uses: the Prisma schema declares no @@map, so every table is created with its model name, quoted and case-sensitive, for example "ExamFinding". A Yes under Encrypted means the column holds ciphertext, written either by prisma-field-encryption or by src/lib/fieldCrypto.ts before the value reaches the database. Encrypted columns cannot be searched, so each searchable field also has a keyed HMAC blind index, the *Idx columns.

### Patient

Shared patient chart (data dictionary 1.4.4).  Fields commented "app-encrypted" hold AES-256-GCM ciphertext written by src/lib/fieldCrypto.ts, never plaintext. Do NOT add the prisma-field-encryption tag to these fields, or they will be encrypted twice. Because ciphertext cannot be searched, each searchable field also has a keyed HMAC "blind index" (*Idx columns). Search and duplicate detection run on those indexes. Blind indexes support exact matches only (after normalisation), not partial matches.

| Field | Type | Required | Encrypted | Key / Default | Notes |
|---|---|---|---|---|---|
| id | String | Yes |  | PK, default cuid() |  |
| patientSeq | Int | Yes |  | unique, default autoincrement() | Sequential number shown as "P-00231". Never reused. |
| registeredClinicId | String | Yes |  | FK to Clinic (onDelete Restrict) |  |
| firstName | String | Yes | Yes |  |  |
| middleName | String | No | Yes |  |  |
| lastName | String | Yes | Yes |  |  |
| dateOfBirth | String | Yes | Yes |  | (ISO date "YYYY-MM-DD") |
| sex | Sex | Yes |  |  | Values: MALE, FEMALE. |
| civilStatus | String | No |  |  |  |
| occupation | String | No | Yes |  |  |
| mobileNumber | String | Yes | Yes |  |  |
| alternatePhone | String | No | Yes |  |  |
| email | String | No | Yes |  |  |
| address | String | No | Yes |  |  |
| emergencyContactName | String | No | Yes |  |  |
| emergencyContactPhone | String | No | Yes |  |  |
| hmoProvider | String | No |  |  |  |
| hmoMemberNumber | String | No | Yes |  |  |
| hmoValidUntil | DateTime | No |  |  |  |
| philhealthNumber | String | No | Yes |  |  |
| referralSource | String | No |  |  |  |
| medicalHistory | String | No | Yes |  | Doctor-only, from supervised intake. |
| ophthalmicHistory | String | No | Yes |  |  |
| firstNameIdx | String | Yes |  |  |  |
| lastNameIdx | String | Yes |  |  |  |
| dobIdx | String | Yes |  |  |  |
| mobileIdx | String | Yes |  |  |  |
| voidedAt | DateTime | No |  |  |  |
| voidReason | String | No |  |  |  |
| createdById | String | Yes |  | FK to User (onDelete Restrict) |  |
| createdAt | DateTime | Yes |  | default now() |  |
| updatedAt | DateTime | Yes |  |  |  |

### Encounter

One patient visit at one clinic (S06 visit list, S07 header). Holds at most one PRIMARY note, plus dated addenda once that note is signed.

| Field | Type | Required | Encrypted | Key / Default | Notes |
|---|---|---|---|---|---|
| id | String | Yes |  | PK, default cuid() |  |
| patientId | String | Yes |  | FK to Patient (onDelete Restrict) |  |
| clinicId | String | Yes |  | FK to Clinic (onDelete Restrict) |  |
| appointmentId | String | No |  | unique, FK to Appointment (onDelete SetNull) | Set when the visit came from a booked appointment. One encounter per appointment. |
| attendingDoctorId | String | Yes |  | FK to User (onDelete Restrict) |  |
| type | EncounterType | Yes |  |  | Values: NEW_PATIENT, FOLLOW_UP, PROCEDURE, WALK_IN. |
| visitDate | DateTime | Yes |  |  | Clinic-local date of the visit, used for chart lists and comparisons. |
| visitStartedAt | DateTime | Yes |  | default now() |  |
| visitEndedAt | DateTime | No |  |  | Set when the primary note is signed. |
| status | EncounterStatus | Yes |  | default OPEN | Values: OPEN, SIGNED. |
| createdById | String | Yes |  | FK to User (onDelete Restrict) |  |
| createdAt | DateTime | Yes |  | default now() |  |
| updatedAt | DateTime | Yes |  |  |  |
| walkInKey | String | No |  | unique |  |

### ClinicalNote

Consultation note (S07) or a dated addendum to it.  PRIMARY: one per encounter (partial unique index in the migration). Editable while DRAFT; signing sets SIGNED and locks it. ADDENDUM: points at the signed PRIMARY through parentNoteId, needs an addendumReason, and is inserted already SIGNED.  Database triggers (see the encounters migration) reject any UPDATE or DELETE of a SIGNED row, and addenda on unsigned notes.

| Field | Type | Required | Encrypted | Key / Default | Notes |
|---|---|---|---|---|---|
| id | String | Yes |  | PK, default cuid() |  |
| encounterId | String | Yes |  | FK to Encounter (onDelete Restrict) |  |
| noteType | NoteType | Yes |  | default PRIMARY | Values: PRIMARY, ADDENDUM. |
| parentNoteId | String | No |  | FK to ClinicalNote (onDelete Restrict) |  |
| status | NoteStatus | Yes |  | default DRAFT | Values: DRAFT, SIGNED. |
| version | Int | Yes |  | default 1 | Bumped on every save. Clients send it back so a stale autosave cannot overwrite newer text, and so the doctor signs exactly what they saw. |
| chiefComplaint | String | No | Yes |  |  |
| subjective | String | No | Yes |  |  |
| objective | String | No | Yes |  |  |
| assessment | String | No | Yes |  |  |
| plan | String | No | Yes |  |  |
| diagnosisItems | String | No |  |  |  |
| addendumReason | String | No |  |  |  |
| authorId | String | Yes |  | FK to User (onDelete Restrict) |  |
| signedById | String | No |  | FK to User (onDelete Restrict) |  |
| signedAt | DateTime | No |  |  |  |
| contentHash | String | No |  |  | SHA-256 over the plaintext content and signature at signing time, so a later change to the stored ciphertext can be detected. |
| createdAt | DateTime | Yes |  | default now() |  |
| updatedAt | DateTime | Yes |  |  |  |

### ExamFinding

One eye-specific measurement (S07 examination table, S08 comparison). Editable while the encounter is OPEN. Once the primary note is signed the rows are locked; a correction is a new row with amendsFindingId set.

| Field | Type | Required | Encrypted | Key / Default | Notes |
|---|---|---|---|---|---|
| id | String | Yes |  | PK, default cuid() |  |
| patientId | String | Yes |  | FK to Patient (onDelete Restrict) |  |
| encounterId | String | Yes |  | FK to Encounter (onDelete Restrict) |  |
| clinicId | String | Yes |  | FK to Clinic (onDelete Restrict) |  |
| eye | Eye | Yes |  |  | Values: OD, OS, OU. |
| fieldName | String | Yes |  |  | Comparison field key, e.g. VA, IOP (see EXAM_FIELDS in @clinic/schemas). |
| valueText | String | Yes | Yes |  |  |
| unit | String | No |  |  |  |
| method | String | No |  |  |  |
| measuredAt | DateTime | Yes |  |  |  |
| logmarValue | Decimal | No |  |  | Derived from visual acuity so different notations can be compared. |
| lookupVersion | Int | Yes |  |  |  |
| amendsFindingId | String | No |  | unique, FK to ExamFinding (onDelete Restrict) | Unique: a finding can be corrected once; later corrections amend the latest row. |
| amendmentReason | String | No |  |  |  |
| recordedById | String | Yes |  | FK to User (onDelete Restrict) |  |
| recordedAt | DateTime | Yes |  | default now() |  |

### LabResult

Laboratory or diagnostic result, usually from an outside laboratory (S08 "Add Lab Result"). Insert-only: a correction is a new row with amendsLabResultId set, and the original stays in the history.

| Field | Type | Required | Encrypted | Key / Default | Notes |
|---|---|---|---|---|---|
| id | String | Yes |  | PK, default cuid() |  |
| patientId | String | Yes |  | FK to Patient (onDelete Restrict) |  |
| encounterId | String | No |  | FK to Encounter (onDelete Restrict) | Optional: patients often bring results that are not tied to a visit. |
| clinicId | String | Yes |  | FK to Clinic (onDelete Restrict) |  |
| testName | String | Yes |  |  |  |
| resultValue | String | Yes | Yes |  |  |
| resultUnit | String | Yes |  |  |  |
| referenceRange | String | No |  |  |  |
| outOfRange | Boolean | Yes |  | default false | Computed from referenceRange when the value and range are numeric. |
| collectionDate | DateTime | Yes |  |  | Specimen date; never in the future. Results are ordered by this date. |
| laboratoryName | String | Yes |  |  |  |
| reportFileRef | String | No |  |  | Object key of the scanned report in the encrypted document store. |
| lookupVersion | Int | Yes |  |  |  |
| amendsLabResultId | String | No |  | unique, FK to LabResult (onDelete Restrict) | Unique: a result can be corrected once; later corrections amend the latest row. |
| amendmentReason | String | No |  |  |  |
| recordedById | String | Yes |  | FK to User (onDelete Restrict) |  |
| recordedAt | DateTime | Yes |  | default now() |  |

### Problem

One entry of the patient's problem list (S06 "Active Problems").  Rows are created when a note is SIGNED, from its diagnoses; a draft never creates one. The Doctor marks a problem resolved (resolvedDate and resolvedById are set together, enforced by a CHECK constraint). A resolved row stays as history and only leaves the active list.

| Field | Type | Required | Encrypted | Key / Default | Notes |
|---|---|---|---|---|---|
| id | String | Yes |  | PK, default cuid() |  |
| patientId | String | Yes |  | FK to Patient (onDelete Restrict) |  |
| clinicId | String | Yes |  | FK to Clinic (onDelete Restrict) | Clinic of the originating visit. |
| encounterId | String | Yes |  | FK to Encounter (onDelete Restrict) | The visit whose signed note first recorded this problem. |
| diagnosis | String | Yes | Yes |  |  |
| diagnosisCode | String | No | Yes |  | ICD-10 code, if the note had one |
| eye | Eye | No |  |  | Null when the diagnosis is not tied to one eye. Values: OD, OS, OU. |
| dateFirstRecorded | DateTime | Yes |  |  | Visit date of the signed note that first recorded it. |
| resolvedDate | DateTime | No |  |  |  |
| resolvedById | String | No |  | FK to User (onDelete Restrict) |  |
| createdAt | DateTime | Yes |  | default now() |  |
| updatedAt | DateTime | Yes |  |  |  |

### User

Staff account. Only the Doctor can approve, change, revoke accounts and the clinics each account may work in (see UserClinic).

| Field | Type | Required | Encrypted | Key / Default | Notes |
|---|---|---|---|---|---|
| id | String | Yes |  | PK, default cuid() |  |
| username | String | Yes |  | unique | What staff type to sign in (SRS, SDD and S01). Lowercased on the way in. |
| email | String | Yes |  | unique | Kept on the record for the audit trail and as a contact address. Not a credential: nothing is ever sent to it, and it is not used to sign in. |
| fullName | String | Yes |  |  |  |
| passwordHash | String | Yes |  |  |  |
| mfaSecretEnc | String | No |  |  | Base32 authenticator secret, encrypted with the application's field key. |
| mfaLastStep | Int | No |  |  |  |
| role | UserRole | Yes |  | default SECRETARY | Values: DOCTOR, SECRETARY. |
| status | UserStatus | Yes |  | default PENDING | Values: PENDING, ACTIVE, LOCKED, REVOKED, REJECTED. |
| requestedRole | UserRole | No |  |  | Values: DOCTOR, SECRETARY. |
| approvedById | String | No |  | FK to User (onDelete SetNull) |  |
| approvedAt | DateTime | No |  |  |  |
| failedLoginAttempts | Int | Yes |  | default 0 |  |
| firstFailedLoginAt | DateTime | No |  |  |  |
| lockedUntil | DateTime | No |  |  |  |
| lastLoginAt | DateTime | No |  |  |  |
| passwordHistory | String[] | Yes |  | default [] | Argon2 hashes of recent passwords, newest first, so a password cannot be reused (SDD 7.2). Capped at PASSWORD_HISTORY_SIZE; never the current one. Hashes of recent passwords, newest first, so a password cannot be reused. The empty default matches the column the migration created, so an insert that omits it still works. |
| mustResetPassword | Boolean | Yes |  | default false | Set when the doctor hands out a temporary password or forces a reset. The account can sign in but can do nothing else until it sets a new password. |
| createdAt | DateTime | Yes |  | default now() |  |
| updatedAt | DateTime | Yes |  |  |  |

### Clinic

| Field | Type | Required | Encrypted | Key / Default | Notes |
|---|---|---|---|---|---|
| id | String | Yes |  | PK, default cuid() |  |
| name | String | Yes |  |  |  |
| address | String | No |  |  |  |
| phone | String | No |  |  |  |
| email | String | No |  |  |  |
| timezone | String | Yes |  | default "Asia/Manila" |  |
| isActive | Boolean | Yes |  | default true |  |
| appointmentOnly | Boolean | Yes |  | default false | Walk-ins are refused here unless the Doctor overrides with a reason (SDD 5.1). |
| createdAt | DateTime | Yes |  | default now() |  |
| updatedAt | DateTime | Yes |  |  |  |

### ClinicSchedule

One operating-hours window for a clinic on a weekday (0 = Sunday … 6 = Saturday).

| Field | Type | Required | Encrypted | Key / Default | Notes |
|---|---|---|---|---|---|
| id | String | Yes |  | PK, default cuid() |  |
| clinicId | String | Yes |  | FK to Clinic (onDelete Cascade) |  |
| dayOfWeek | Int | Yes |  |  | 0..6 |
| openTime | String | Yes |  |  | "HH:mm" |
| closeTime | String | Yes |  |  | "HH:mm" |
| createdAt | DateTime | Yes |  | default now() |  |

### Appointment

| Field | Type | Required | Encrypted | Key / Default | Notes |
|---|---|---|---|---|---|
| id | String | Yes |  | PK, default cuid() |  |
| clinicId | String | Yes |  | FK to Clinic (onDelete Restrict) |  |
| patientId | String | Yes |  | FK to Patient (onDelete Restrict) |  |
| startsAt | DateTime | Yes |  |  |  |
| endsAt | DateTime | Yes |  |  |  |
| reason | String | No |  |  |  |
| visitType | String | No |  |  |  |
| status | AppointmentStatus | Yes |  | default SCHEDULED | Values: SCHEDULED, CONFIRMED, CANCELLED, COMPLETED, NO_SHOW. |
| cancelReason | String | No |  |  |  |
| walkIn | Boolean | Yes |  | default false |  |
| walkInApprovedById | String | No |  | FK to User (onDelete Restrict) |  |
| walkInApprovedAt | DateTime | No |  |  |  |
| createdAt | DateTime | Yes |  | default now() |  |
| updatedAt | DateTime | Yes |  |  |  |

### AppointmentEvent

Append-only history of an appointment: the original booking is kept when it is rescheduled or cancelled.

| Field | Type | Required | Encrypted | Key / Default | Notes |
|---|---|---|---|---|---|
| id | String | Yes |  | PK, default cuid() |  |
| appointmentId | String | Yes |  | FK to Appointment (onDelete Cascade) |  |
| action | AppointmentAction | Yes |  |  | Values: BOOKED, RESCHEDULED, CANCELLED, STATUS_CHANGED, WALK_IN_APPROVED, WALK_IN_OVERRIDE. |
| startsAt | DateTime | Yes |  |  | the time slot after this event |
| endsAt | DateTime | Yes |  |  |  |
| status | AppointmentStatus | Yes |  |  | Values: SCHEDULED, CONFIRMED, CANCELLED, COMPLETED, NO_SHOW. |
| reason | String | No |  |  | cancel reason |
| actorId | String | No |  | FK to User (onDelete SetNull) |  |
| at | DateTime | Yes |  | default now() |  |

### DocumentRequest

A document generation request. Rendering is handled by the Puppeteer service; the resulting PDF is stored in S3 and linked via `Document`.

| Field | Type | Required | Encrypted | Key / Default | Notes |
|---|---|---|---|---|---|
| id | String | Yes |  | PK, default cuid() |  |
| type | DocumentType | Yes |  |  | Values: PRESCRIPTION, MEDICAL_CERTIFICATE. |
| status | DocumentRequestStatus | Yes |  | default PENDING | Values: REQUESTED // logged by staff; the Doctor has not prepared it yet, PENDING, GENERATING, READY, FAILED. |
| clinicId | String | Yes |  | FK to Clinic (onDelete Restrict) |  |
| patientId | String | Yes |  | FK to Patient (onDelete Restrict) |  |
| requestedById | String | No |  | FK to User (onDelete SetNull) |  |
| requestedVia | DocumentRequestChannel | No |  |  | Values: PHONE, IN_PERSON, EMAIL. |
| notes | String | No |  |  |  |
| payload | Json | No |  |  | null until the Doctor prepares a REQUESTED document |
| safetyAcknowledgements | Json | No |  |  |  |
| error | String | No |  |  |  |
| createdAt | DateTime | Yes |  | default now() |  |
| updatedAt | DateTime | Yes |  |  |  |

### Document

A generated, stored document (PDF in S3).

| Field | Type | Required | Encrypted | Key / Default | Notes |
|---|---|---|---|---|---|
| id | String | Yes |  | PK, default cuid() |  |
| type | DocumentType | Yes |  |  | Values: PRESCRIPTION, MEDICAL_CERTIFICATE. |
| clinicId | String | Yes |  | FK to Clinic (onDelete Restrict) |  |
| patientId | String | Yes |  | FK to Patient (onDelete Restrict) |  |
| requestId | String | Yes |  | unique, FK to DocumentRequest (onDelete Restrict) |  |
| storageKey | String | Yes |  |  | object key in the S3 bucket |
| fileName | String | Yes |  |  |  |
| mimeType | String | Yes |  | default "application/pdf" |  |
| sizeBytes | Int | Yes |  |  |  |
| version | Int | Yes |  | default 1 |  |
| previousVersionId | String | No |  | unique, FK to Document (onDelete Restrict) |  |
| createdAt | DateTime | Yes |  | default now() |  |
| signedById | String | No |  | FK to User (onDelete Restrict) |  |
| signedAt | DateTime | No |  |  |  |
| sentById | String | No |  | FK to User (onDelete Restrict) |  |
| sentAt | DateTime | No |  |  |  |
| sentVia | DocumentSendChannel | No |  |  | Values: EMAIL, PRINT. |
| sentToEmail | String | No |  |  |  |

### DocumentDelivery

Every time a signed document was emailed or printed (Document.sent* holds the latest).

| Field | Type | Required | Encrypted | Key / Default | Notes |
|---|---|---|---|---|---|
| id | String | Yes |  | PK, default cuid() |  |
| documentId | String | Yes |  | FK to Document (onDelete Cascade) |  |
| via | DocumentSendChannel | Yes |  |  | Values: EMAIL, PRINT. |
| toEmail | String | No |  |  |  |
| messageId | String | No |  |  | the mail server's id for an email |
| sentById | String | Yes |  | FK to User (onDelete Restrict) |  |
| sentAt | DateTime | Yes |  | default now() |  |

### PatientConsent

Evidence of a consent decision. Reminder consent is per channel; a consent is "active" when granted and `withdrawnAt` is null.

| Field | Type | Required | Encrypted | Key / Default | Notes |
|---|---|---|---|---|---|
| id | String | Yes |  | PK, default cuid() |  |
| patientId | String | Yes |  | FK to Patient (onDelete Restrict) |  |
| consentType | ConsentType | Yes |  |  | Values: DATA_PROCESSING, TREATMENT, CLINICAL_PHOTOGRAPHY, REMINDER. |
| channel | ReminderChannel | No |  |  | REMINDER consent only Values: SMS, EMAIL. |
| isGranted | Boolean | Yes |  |  |  |
| captureMethod | ConsentCaptureMethod | Yes |  |  | Values: TABLET, IN_PERSON, STAFF_ENTRY. |
| consentedAt | DateTime | Yes |  | default now() |  |
| recordedById | String | Yes |  | FK to User (onDelete Restrict) |  |
| withdrawnAt | DateTime | No |  |  |  |
| withdrawnById | String | No |  | FK to User (onDelete Restrict) |  |
| consentVersion | String | No |  |  |  |
| intakeSessionId | String | No |  | FK to TabletIntakeSession (onDelete Restrict) | Set when the consent was captured on the shared clinic tablet. |

### FollowUp

A follow-up visit, check-up, lab test, injection or procedure a patient is due for. `dueDate` is a clinic-local calendar date.

| Field | Type | Required | Encrypted | Key / Default | Notes |
|---|---|---|---|---|---|
| id | String | Yes |  | PK, default cuid() |  |
| patientId | String | Yes |  | FK to Patient (onDelete Restrict) |  |
| clinicId | String | Yes |  | FK to Clinic (onDelete Restrict) |  |
| appointmentId | String | No |  | FK to Appointment (onDelete Restrict) |  |
| encounterId | String | No |  | FK to Encounter (onDelete Restrict) | The visit this task was set from (a follow-up belongs to one visit). |
| taskType | FollowUpTaskType | Yes |  |  | Values: FOLLOW_UP, CHECK_UP, LAB_TEST, INJECTION, PROCEDURE. |
| reason | String | Yes | Yes |  |  |
| dueDate | DateTime | Yes |  |  |  |
| priority | FollowUpPriority | Yes |  | default NORMAL | Values: LOW, NORMAL, HIGH. |
| status | FollowUpStatus | Yes |  | default OPEN | Values: OPEN, SCHEDULED, COMPLETED, DECLINED, UNREACHABLE. |
| recallIntervalDays | Int | No |  |  |  |
| recallOfId | String | No |  | unique |  |
| reminderCycle | Int | Yes |  | default 0 |  |
| recallRule | String | No |  |  |  |
| closureNote | String | No |  |  |  |
| createdById | String | No |  | FK to User (onDelete Restrict) | null when generated by a recall rule |
| completedById | String | No |  | FK to User (onDelete Restrict) |  |
| completedAt | DateTime | No |  |  |  |
| createdAt | DateTime | Yes |  | default now() |  |
| updatedAt | DateTime | Yes |  |  |  |

### OutreachLog

One contact attempt for a follow-up. Append-only: rows are never deleted and only `deliveryStatus` may change (when the SMS/email service reports back).

| Field | Type | Required | Encrypted | Key / Default | Notes |
|---|---|---|---|---|---|
| id | String | Yes |  | PK, default cuid() |  |
| followUpId | String | Yes |  | FK to FollowUp (onDelete Restrict) |  |
| patientId | String | Yes |  | FK to Patient (onDelete Restrict) |  |
| clinicId | String | Yes |  | FK to Clinic (onDelete Restrict) |  |
| consentId | String | No |  | FK to PatientConsent (onDelete Restrict) | required for SMS and EMAIL |
| channel | OutreachChannel | Yes |  |  | Values: CALL, SMS, EMAIL. |
| attemptNumber | Int | Yes |  |  |  |
| attemptedAt | DateTime | Yes |  | default now() |  |
| outcome | OutreachOutcome | Yes |  |  | Values: REACHED, NO_ANSWER, LEFT_MESSAGE, WRONG_NUMBER, DECLINED, BOOKED, SENT, FAILED. |
| patientResponse | String | No | Yes |  |  |
| responseIsAdministrative | Boolean | Yes |  | default false |  |
| providerMessageId | String | No |  |  |  |
| deliveryStatus | DeliveryStatus | No |  |  | Values: DELIVERED, FAILED. |
| contactedById | String | No |  | FK to User (onDelete Restrict) | null for automated reminders |

### ReminderDelivery

Persistent send tracking for automated reminders. One row per reminder job (`idempotencyKey`), written BEFORE the provider is called and updated with the provider's message id right after. A retry that finds a SENT row never sends again, so "sent, then the database failed" cannot double-send. The key is also handed to the SMS/email provider as its idempotency key.

| Field | Type | Required | Encrypted | Key / Default | Notes |
|---|---|---|---|---|---|
| id | String | Yes |  | PK, default cuid() |  |
| idempotencyKey | String | Yes |  | unique |  |
| followUpId | String | Yes |  | FK to FollowUp (onDelete Restrict) |  |
| channel | ReminderChannel | Yes |  |  | Values: SMS, EMAIL. |
| consentId | String | No |  | FK to PatientConsent (onDelete Restrict) | the reminder consent that allowed this send |
| status | ReminderDeliveryStatus | Yes |  | default PENDING | Values: DISPATCHING // provider may have accepted; never blindly replay, UNCERTAIN, PENDING // claimed; the provider may or may not have been called yet, SENT // the provider accepted the message, FAILED // gave up (final attempt failed), CANCELLED // consent withdrawn or task closed before the message went out. |
| providerMessageId | String | No |  |  |  |
| cycle | Int | Yes |  | default 0 |  |
| deliveryStatus | DeliveryStatus | No |  |  | Values: DELIVERED, FAILED. |
| sentAt | DateTime | No |  |  |  |
| createdAt | DateTime | Yes |  | default now() |  |
| updatedAt | DateTime | Yes |  |  |  |

### Medication

Versioned medication entry. A change inserts a new row that supersedes the earlier one (`isCurrent` flips to false); rows are never edited or deleted.

| Field | Type | Required | Encrypted | Key / Default | Notes |
|---|---|---|---|---|---|
| id | String | Yes |  | PK, default cuid() |  |
| patientId | String | Yes |  | FK to Patient (onDelete Restrict) |  |
| clinicId | String | Yes |  | FK to Clinic (onDelete Restrict) |  |
| documentId | String | No |  | FK to Document (onDelete Restrict) |  |
| medicationName | String | Yes |  |  |  |
| strength | String | No |  |  |  |
| dose | String | Yes |  |  |  |
| frequency | String | Yes |  |  |  |
| route | String | Yes |  |  |  |
| instructions | String | No | Yes |  |  |
| indication | String | No | Yes |  |  |
| startDate | DateTime | Yes |  |  |  |
| endDate | DateTime | No |  |  |  |
| status | MedicationStatus | Yes |  | default ACTIVE | Values: ACTIVE, ON_HOLD, DISCONTINUED. |
| discontinuationReason | String | No |  |  |  |
| prescribingDoctor | String | Yes |  |  |  |
| source | MedicationSource | Yes |  | default PRESCRIBED_HERE | Values: PRESCRIBED_HERE, PATIENT_REPORTED, OTHER_DOCTOR, OTC. |
| lookupVersion | Int | No |  |  |  |
| safetyAcknowledgements | Json | No |  |  |  |
| isCurrent | Boolean | Yes |  | default true |  |
| supersedesMedicationId | String | No |  | unique, FK to Medication (onDelete Restrict) |  |
| recordedById | String | Yes |  | FK to User (onDelete Restrict) |  |
| recordedAt | DateTime | Yes |  | default now() |  |

### Allergy

A recorded allergy. Never hard-deleted: a removed entry is voided with a reason.

| Field | Type | Required | Encrypted | Key / Default | Notes |
|---|---|---|---|---|---|
| id | String | Yes |  | PK, default cuid() |  |
| patientId | String | Yes |  | FK to Patient (onDelete Restrict) |  |
| clinicId | String | Yes |  | FK to Clinic (onDelete Restrict) |  |
| allergenName | String | Yes | Yes |  |  |
| intakeSessionId | String | No |  | FK to TabletIntakeSession (onDelete SetNull) |  |
| reaction | String | No | Yes |  |  |
| severity | AllergySeverity | No |  |  | Values: MILD, MODERATE, SEVERE. |
| lookupVersion | Int | No |  |  |  |
| recordedById | String | Yes |  | FK to User (onDelete Restrict) |  |
| recordedAt | DateTime | Yes |  | default now() |  |
| voidedAt | DateTime | No |  |  |  |
| voidReason | String | No |  |  |  |

### AuditLog

Append-only audit log of every meaningful action in the system. Rows are hash-chained for tamper-evidence (entryHash includes previousHash + content). A Postgres trigger blocks UPDATE and DELETE at the DB level — even direct SQL cannot rewrite history. User fields are snapshotted strings (not foreign keys) so that deleting a user never removes their audit trail.

| Field | Type | Required | Encrypted | Key / Default | Notes |
|---|---|---|---|---|---|
| id | String | Yes |  | PK, default cuid() |  |
| userId | String | No |  |  |  |
| userEmail | String | No |  |  |  |
| userRole | String | No |  |  |  |
| action | String | Yes |  |  |  |
| resourceType | String | No |  |  |  |
| resourceId | String | No |  |  |  |
| method | String | No |  |  |  |
| path | String | No |  |  |  |
| statusCode | Int | No |  |  |  |
| ipAddress | String | No |  |  |  |
| userAgent | String | No |  |  |  |
| metadata | Json | No |  |  |  |
| createdAt | DateTime | Yes |  | default now() |  |
| previousHash | String | Yes |  |  |  |
| entryHash | String | Yes |  | unique |  |

### ClinicalImage

A clinical image uploaded by a Doctor for a patient, optionally tied to a specific appointment (visit). The bytes live in S3-compatible storage under `storageKey`; only the Doctor's object-storage client ever sees them in the clear (server-side encryption is applied on upload).

| Field | Type | Required | Encrypted | Key / Default | Notes |
|---|---|---|---|---|---|
| id | String | Yes |  | PK, default cuid() |  |
| patientId | String | Yes |  | FK to Patient (onDelete Cascade) |  |
| appointmentId | String | No |  | FK to Appointment (onDelete SetNull) |  |
| visitId | String | No |  |  |  |
| walkInKey | String | No |  |  |  |
| clinicId | String | No |  |  |  |
| templateType | String | No |  |  |  |
| commitKey | String | No |  | unique |  |
| uploadedById | String | No |  | FK to User (onDelete SetNull) |  |
| storageKey | String | Yes |  | unique |  |
| fileName | String | Yes | Yes |  |  |
| mimeType | String | Yes |  |  |  |
| sizeBytes | Int | Yes |  |  |  |
| caption | String | No | Yes |  |  |
| status | ImageStatus | Yes |  | default ACTIVE | Values: ACTIVE, DELETED. |
| createdAt | DateTime | Yes |  | default now() |  |
| updatedAt | DateTime | Yes |  |  |  |

### ImageAnnotation

A versioned Konva drawing/annotation layer over a ClinicalImage. Saves are append-only: a new save creates a new row with the next `version` number, so the previous layer stays in the DB and can be audited or restored.

| Field | Type | Required | Encrypted | Key / Default | Notes |
|---|---|---|---|---|---|
| id | String | Yes |  | PK, default cuid() |  |
| clinicalImageId | String | Yes |  | FK to ClinicalImage (onDelete Cascade) |  |
| createdById | String | No |  | FK to User (onDelete SetNull) |  |
| version | Int | Yes |  | default 1 |  |
| konvaData | Json | Yes |  |  |  |
| createdAt | DateTime | Yes |  | default now() |  |

### TabletIntakeSession

A supervised intake handover. The Secretary starts it on a tablet, hands the tablet to the patient, and the patient fills the form. The token is a random opaque string the tablet sends on each request so the patient never signs in.

| Field | Type | Required | Encrypted | Key / Default | Notes |
|---|---|---|---|---|---|
| id | String | Yes |  | PK, default cuid() |  |
| clinicId | String | Yes |  | FK to Clinic (onDelete Cascade) |  |
| startedBySecretaryId | String | No |  | FK to User (onDelete SetNull) |  |
| matchPatientId | String | No |  |  |  |
| matchDecision | String | No |  |  |  |
| token | String | Yes |  | unique |  |
| status | TabletIntakeStatus | Yes |  | default ACTIVE | Values: ACTIVE, SUBMITTED, CANCELLED, EXPIRED. |
| expiresAt | DateTime | Yes |  |  |  |
| createdAt | DateTime | Yes |  | default now() |  |
| submittedAt | DateTime | No |  |  |  |
| cancelledAt | DateTime | No |  |  |  |

### TabletIntakeSubmission

The one-and-only form submission for a given session. Linked to the Patient the session resolved to (either dedup-matched or newly created on submit).

| Field | Type | Required | Encrypted | Key / Default | Notes |
|---|---|---|---|---|---|
| id | String | Yes |  | PK, default cuid() |  |
| sessionId | String | Yes |  | unique, FK to TabletIntakeSession (onDelete Cascade) |  |
| patientId | String | Yes |  | FK to Patient (onDelete Cascade) |  |
| rawPayload | Json | Yes |  |  |  |
| createdAt | DateTime | Yes |  | default now() |  |
| reviewStatus | IntakeReviewStatus | Yes |  | default PENDING_REVIEW | Values: PENDING_REVIEW, ACCEPTED, CORRECTED. |
| reviewedById | String | No |  | FK to User (onDelete SetNull) |  |
| reviewedAt | DateTime | No |  |  |  |
| reviewNotes | String | No | Yes |  |  |

### UserClinic

Many-to-many assignment of users to clinics. A user can only act on data scoped to a clinic they are assigned to (QA 3). The Doctor is typically assigned to all clinics they own; Secretaries are assigned to one or more clinics they staff.

| Field | Type | Required | Encrypted | Key / Default | Notes |
|---|---|---|---|---|---|
| userId | String | Yes |  | FK to User (onDelete Cascade) |  |
| clinicId | String | Yes |  | FK to Clinic (onDelete Cascade) |  |
| assignedAt | DateTime | Yes |  | default now() |  |

### ReportExport

A report export prepared by a background job (SDD 5.2: large exports are rendered in the background and the user is told when the file is ready). The file lives in the encrypted document store under `objectKey`.

| Field | Type | Required | Encrypted | Key / Default | Notes |
|---|---|---|---|---|---|
| id | String | Yes |  | PK, default cuid() |  |
| requestedById | String | Yes |  | FK to User (onDelete Restrict) |  |
| report | String | Yes |  |  | Which of the five reports (see @clinic/schemas reportKeySchema). |
| format | ExportFormat | Yes |  |  | Values: PDF, CSV. |
| params | Json | Yes |  |  | { from, to, clinicId } as validated when the export was requested. |
| status | ExportStatus | Yes |  | default QUEUED | Values: RETRYING, QUEUED, RUNNING, READY, FAILED, EXPIRED // the file was removed by the retention purge. |
| objectKey | String | No |  |  |  |
| fileName | String | No |  |  |  |
| sizeBytes | Int | No |  |  |  |
| error | String | No |  |  |  |
| createdAt | DateTime | Yes |  | default now() |  |
| completedAt | DateTime | No |  |  |  |

### PatientRightsRequest

A patient's request to access, copy or correct their record. Either staff role records it; only the Doctor completes or denies it. Free text is app-encrypted because it can hold personal or clinical detail.

| Field | Type | Required | Encrypted | Key / Default | Notes |
|---|---|---|---|---|---|
| id | String | Yes |  | PK, default cuid() |  |
| patientId | String | Yes |  | FK to Patient (onDelete Restrict) |  |
| clinicId | String | Yes |  | FK to Clinic (onDelete Restrict) |  |
| requestType | RightsRequestType | Yes |  |  | Values: ACCESS, COPY, CORRECTION. |
| receivedVia | RightsRequestChannel | Yes |  |  | Values: IN_PERSON, PHONE, EMAIL, WRITTEN. |
| details | String | No | Yes |  | : what the patient asked for |
| status | RightsRequestStatus | Yes |  | default PENDING | Values: PENDING, COMPLETED, DENIED. |
| receivedAt | DateTime | Yes |  | default now() |  |
| recordedById | String | Yes |  | FK to User (onDelete Restrict) |  |
| decidedById | String | No |  | FK to User (onDelete Restrict) |  |
| decidedAt | DateTime | No |  |  |  |
| decisionNote | String | No | Yes |  | : what was done, or why it was denied |

### MedicationReview

The Doctor confirming, at a visit, that the patient's medication list is current (Dev 3, medication review per visit). Append-only: one row per review.

| Field | Type | Required | Encrypted | Key / Default | Notes |
|---|---|---|---|---|---|
| id | String | Yes |  | PK, default cuid() |  |
| patientId | String | Yes |  | FK to Patient (onDelete Restrict) |  |
| clinicId | String | Yes |  | FK to Clinic (onDelete Restrict) |  |
| activeCount | Int | Yes |  |  | How many current medications were on the list when it was reviewed. |
| note | String | No | Yes |  |  |
| reviewedById | String | Yes |  | FK to User (onDelete Restrict) |  |
| reviewedAt | DateTime | Yes |  | default now() |  |

### ReportedMedicineDecision

A decision on one item in the immutable tablet submission.

| Field | Type | Required | Encrypted | Key / Default | Notes |
|---|---|---|---|---|---|
| submissionId | String | Yes |  | FK to TabletIntakeSubmission (onDelete Restrict) |  |
| itemIndex | Int | Yes |  |  |  |
| decidedById | String | Yes |  | FK to User (onDelete Restrict) |  |
| decidedAt | DateTime | Yes |  | default now() |  |
| medicationId | String | No |  | unique, FK to Medication (onDelete Restrict) | null for a dismissed item |

### MedicationReference

Published versions are immutable. The bundled reference stays unapproved.

| Field | Type | Required | Encrypted | Key / Default | Notes |
|---|---|---|---|---|---|
| version | Int | Yes |  | PK |  |
| data | Json | Yes |  |  |  |
| approvedAt | DateTime | Yes |  | default now() |  |
| approvedById | String | Yes |  | FK to User (onDelete Restrict) |  |

### ClinicalLookup

A clinical lookup list the Doctor maintains herself, without a release (SRS 4.2). Versions are immutable: publishing an edit writes the next version rather than changing a row, so a finding recorded under version 2 still resolves the units and rules that were in force when it was taken. Version 1 is the list bundled in @clinic/schemas, so an empty table behaves exactly as the hardcoded list did.

| Field | Type | Required | Encrypted | Key / Default | Notes |
|---|---|---|---|---|---|
| kind | LookupKind | Yes |  |  | Values: EXAM_FIELD, LAB_TEST. |
| version | Int | Yes |  |  |  |
| data | Json | Yes |  |  | The list itself. Shape depends on kind; validated by @clinic/schemas before it is written, never trusted on read. |
| approvedAt | DateTime | Yes |  | default now() |  |
| approvedById | String | Yes |  | FK to User (onDelete Restrict) |  |

### Enumerated types

| Enum | Values |
|---|---|
| Sex | MALE, FEMALE |
| EncounterType | NEW_PATIENT, FOLLOW_UP, PROCEDURE, WALK_IN |
| EncounterStatus | OPEN, SIGNED |
| NoteType | PRIMARY, ADDENDUM |
| NoteStatus | DRAFT, SIGNED |
| Eye | OD, OS, OU |
| UserRole | DOCTOR, SECRETARY |
| UserStatus | PENDING, ACTIVE, LOCKED, REVOKED, REJECTED |
| AppointmentStatus | SCHEDULED, CONFIRMED, CANCELLED, COMPLETED, NO_SHOW |
| AppointmentAction | BOOKED, RESCHEDULED, CANCELLED, STATUS_CHANGED, WALK_IN_APPROVED, WALK_IN_OVERRIDE |
| DocumentType | PRESCRIPTION, MEDICAL_CERTIFICATE |
| DocumentRequestStatus | REQUESTED // logged by staff; the Doctor has not prepared it yet, PENDING, GENERATING, READY, FAILED |
| DocumentRequestChannel | PHONE, IN_PERSON, EMAIL |
| DocumentSendChannel | EMAIL, PRINT |
| ConsentType | DATA_PROCESSING, TREATMENT, CLINICAL_PHOTOGRAPHY, REMINDER |
| ReminderChannel | SMS, EMAIL |
| ConsentCaptureMethod | TABLET, IN_PERSON, STAFF_ENTRY |
| FollowUpTaskType | FOLLOW_UP, CHECK_UP, LAB_TEST, INJECTION, PROCEDURE |
| FollowUpPriority | LOW, NORMAL, HIGH |
| FollowUpStatus | OPEN, SCHEDULED, COMPLETED, DECLINED, UNREACHABLE |
| OutreachChannel | CALL, SMS, EMAIL |
| OutreachOutcome | REACHED, NO_ANSWER, LEFT_MESSAGE, WRONG_NUMBER, DECLINED, BOOKED, SENT, FAILED |
| DeliveryStatus | DELIVERED, FAILED |
| ReminderDeliveryStatus | DISPATCHING // provider may have accepted; never blindly replay, UNCERTAIN, PENDING // claimed; the provider may or may not have been called yet, SENT // the provider accepted the message, FAILED // gave up (final attempt failed), CANCELLED // consent withdrawn or task closed before the message went out |
| MedicationStatus | ACTIVE, ON_HOLD, DISCONTINUED |
| MedicationSource | PRESCRIBED_HERE, PATIENT_REPORTED, OTHER_DOCTOR, OTC |
| AllergySeverity | MILD, MODERATE, SEVERE |
| ImageStatus | ACTIVE, DELETED |
| TabletIntakeStatus | ACTIVE, SUBMITTED, CANCELLED, EXPIRED |
| IntakeReviewStatus | PENDING_REVIEW, ACCEPTED, CORRECTED |
| ExportFormat | PDF, CSV |
| ExportStatus | RETRYING, QUEUED, RUNNING, READY, FAILED, EXPIRED // the file was removed by the retention purge |
| RightsRequestType | ACCESS, COPY, CORRECTION |
| RightsRequestChannel | IN_PERSON, PHONE, EMAIL, WRITTEN |
| RightsRequestStatus | PENDING, COMPLETED, DENIED |
| LookupKind | EXAM_FIELD, LAB_TEST |
