## 1.4 Data Dictionary

Generated from backend/prisma/schema.prisma at commit 0b48417 (Nov 27, 2026). A Yes under Encrypted means the column is encrypted by the application before it reaches the database, so the stored value is ciphertext.

### Patient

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
| hmoValidUntil | DateTime | No |  | Date |  |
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
| updatedAt | DateTime | Yes |  | auto-updated |  |

Relations: registeredClinic (one Clinic); createdBy (one User); appointments (many Appointment); documents (many Document); images (many ClinicalImage); documentRequests (many DocumentRequest); consents (many PatientConsent); followUps (many FollowUp); outreachLogs (many OutreachLog); medications (many Medication); allergies (many Allergy); encounters (many Encounter); examFindings (many ExamFinding); labResults (many LabResult); problems (many Problem); tabletIntakeSubmissions (many TabletIntakeSubmission).

### Encounter

| Field | Type | Required | Encrypted | Key / Default | Notes |
|---|---|---|---|---|---|
| id | String | Yes |  | PK, default cuid() |  |
| patientId | String | Yes |  | FK to Patient (onDelete Restrict) |  |
| clinicId | String | Yes |  | FK to Clinic (onDelete Restrict) |  |
| appointmentId | String | No |  | unique, FK to Appointment (onDelete SetNull) | Set when the visit came from a booked appointment. One encounter per appointment. |
| attendingDoctorId | String | Yes |  | FK to User (onDelete Restrict) |  |
| type | EncounterType | Yes |  |  | Values: NEW_PATIENT, FOLLOW_UP, PROCEDURE, WALK_IN. |
| visitDate | DateTime | Yes |  | Date | Clinic-local date of the visit, used for chart lists and comparisons. |
| visitStartedAt | DateTime | Yes |  | default now() |  |
| visitEndedAt | DateTime | No |  |  | Set when the primary note is signed. |
| status | EncounterStatus | Yes |  | default OPEN | Values: OPEN, SIGNED. |
| createdById | String | Yes |  | FK to User (onDelete Restrict) |  |
| createdAt | DateTime | Yes |  | default now() |  |
| updatedAt | DateTime | Yes |  | auto-updated |  |
| walkInKey | String | No |  | unique |  |

Relations: patient (one Patient); clinic (one Clinic); appointment (optional one Appointment); attendingDoctor (one User); createdBy (one User); notes (many ClinicalNote); examFindings (many ExamFinding); labResults (many LabResult); followUps (many FollowUp); problems (many Problem); images (many ClinicalImage).

### ClinicalNote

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
| addendumReason | String | No |  | VarChar |  |
| authorId | String | Yes |  | FK to User (onDelete Restrict) |  |
| signedById | String | No |  | FK to User (onDelete Restrict) |  |
| signedAt | DateTime | No |  |  |  |
| contentHash | String | No |  | Char | SHA-256 over the plaintext content and signature at signing time, so a later change to the stored ciphertext can be detected. |
| createdAt | DateTime | Yes |  | default now() |  |
| updatedAt | DateTime | Yes |  | auto-updated |  |

Relations: encounter (one Encounter); parentNote (optional one ClinicalNote); addenda (many ClinicalNote); author (one User); signedBy (optional one User).

### ExamFinding

| Field | Type | Required | Encrypted | Key / Default | Notes |
|---|---|---|---|---|---|
| id | String | Yes |  | PK, default cuid() |  |
| patientId | String | Yes |  | FK to Patient (onDelete Restrict) |  |
| encounterId | String | Yes |  | FK to Encounter (onDelete Restrict) |  |
| clinicId | String | Yes |  | FK to Clinic (onDelete Restrict) |  |
| eye | Eye | Yes |  |  | Values: OD, OS, OU. |
| fieldName | String | Yes |  | VarChar | Comparison field key, e.g. VA, IOP (see EXAM_FIELDS in @clinic/schemas). |
| valueText | String | Yes | Yes |  |  |
| unit | String | No |  | VarChar |  |
| method | String | No |  | VarChar |  |
| measuredAt | DateTime | Yes |  |  |  |
| logmarValue | Decimal | No |  | Decimal | Derived from visual acuity so different notations can be compared. |
| lookupVersion | Int | Yes |  |  |  |
| amendsFindingId | String | No |  | unique, FK to ExamFinding (onDelete Restrict) | Unique: a finding can be corrected once; later corrections amend the latest row. |
| amendmentReason | String | No |  | VarChar |  |
| recordedById | String | Yes |  | FK to User (onDelete Restrict) |  |
| recordedAt | DateTime | Yes |  | default now() |  |

Relations: patient (one Patient); encounter (one Encounter); clinic (one Clinic); amends (optional one ExamFinding); amendedBy (optional one ExamFinding); recordedBy (one User).

### LabResult

| Field | Type | Required | Encrypted | Key / Default | Notes |
|---|---|---|---|---|---|
| id | String | Yes |  | PK, default cuid() |  |
| patientId | String | Yes |  | FK to Patient (onDelete Restrict) |  |
| encounterId | String | No |  | FK to Encounter (onDelete Restrict) | Optional: patients often bring results that are not tied to a visit. |
| clinicId | String | Yes |  | FK to Clinic (onDelete Restrict) |  |
| testName | String | Yes |  | VarChar |  |
| resultValue | String | Yes | Yes |  |  |
| resultUnit | String | Yes |  | VarChar |  |
| referenceRange | String | No |  | VarChar |  |
| outOfRange | Boolean | Yes |  | default false | Computed from referenceRange when the value and range are numeric. |
| collectionDate | DateTime | Yes |  | Date | Specimen date; never in the future. Results are ordered by this date. |
| laboratoryName | String | Yes |  | VarChar |  |
| reportFileRef | String | No |  | VarChar | Object key of the scanned report in the encrypted document store. |
| lookupVersion | Int | Yes |  |  |  |
| amendsLabResultId | String | No |  | unique, FK to LabResult (onDelete Restrict) | Unique: a result can be corrected once; later corrections amend the latest row. |
| amendmentReason | String | No |  | VarChar |  |
| recordedById | String | Yes |  | FK to User (onDelete Restrict) |  |
| recordedAt | DateTime | Yes |  | default now() |  |

Relations: patient (one Patient); encounter (optional one Encounter); clinic (one Clinic); amends (optional one LabResult); amendedBy (optional one LabResult); recordedBy (one User).

### Problem

| Field | Type | Required | Encrypted | Key / Default | Notes |
|---|---|---|---|---|---|
| id | String | Yes |  | PK, default cuid() |  |
| patientId | String | Yes |  | FK to Patient (onDelete Restrict) |  |
| clinicId | String | Yes |  | FK to Clinic (onDelete Restrict) | Clinic of the originating visit. |
| encounterId | String | Yes |  | FK to Encounter (onDelete Restrict) | The visit whose signed note first recorded this problem. |
| diagnosis | String | Yes | Yes |  |  |
| diagnosisCode | String | No | Yes |  | ICD-10 code, if the note had one |
| eye | Eye | No |  |  | Null when the diagnosis is not tied to one eye. Values: OD, OS, OU. |
| dateFirstRecorded | DateTime | Yes |  | Date | Visit date of the signed note that first recorded it. |
| resolvedDate | DateTime | No |  | Date |  |
| resolvedById | String | No |  | FK to User (onDelete Restrict) |  |
| createdAt | DateTime | Yes |  | default now() |  |
| updatedAt | DateTime | Yes |  | auto-updated |  |

Relations: patient (one Patient); clinic (one Clinic); encounter (one Encounter); resolvedBy (optional one User).

### User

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
| passwordHistory | String | List |  |  | Argon2 hashes of recent passwords, newest first, so a password cannot be reused (SDD 7.2). Capped at PASSWORD_HISTORY_SIZE; never the current one. |
| mustResetPassword | Boolean | Yes |  | default false | Set when the doctor hands out a temporary password or forces a reset. The account can sign in but can do nothing else until it sets a new password. |
| createdAt | DateTime | Yes |  | default now() |  |
| updatedAt | DateTime | Yes |  | auto-updated |  |

Relations: approvedBy (optional one User); accountsApproved (many User); documentRequests (many DocumentRequest); clinics (many UserClinic); medicineDecisions (many ReportedMedicineDecision); approvedReferences (many MedicationReference); appointmentEvents (many AppointmentEvent); walkInsApproved (many Appointment); documentDeliveries (many DocumentDelivery); uploadedImages (many ClinicalImage); createdAnnotations (many ImageAnnotation); documentsSigned (many Document); documentsSent (many Document); consentsRecorded (many PatientConsent); consentsWithdrawn (many PatientConsent); followUpsCreated (many FollowUp); followUpsCompleted (many FollowUp); outreachLogs (many OutreachLog); medicationsRecorded (many Medication); allergiesRecorded (many Allergy); patientsCreated (many Patient); encountersCreated (many Encounter); notesAuthored (many ClinicalNote); notesSigned (many ClinicalNote); encountersAttended (many Encounter); findingsRecorded (many ExamFinding); labResultsRecorded (many LabResult); problemsResolved (many Problem); startedTabletSessions (many TabletIntakeSession); reportExports (many ReportExport); reviewedIntakeForms (many TabletIntakeSubmission).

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
| createdAt | DateTime | Yes |  | default now() |  |
| updatedAt | DateTime | Yes |  | auto-updated |  |

Relations: schedules (many ClinicSchedule); staff (many UserClinic); appointments (many Appointment); documents (many Document); documentRequests (many DocumentRequest); followUps (many FollowUp); outreachLogs (many OutreachLog); medications (many Medication); allergies (many Allergy); patientsRegistered (many Patient); encounters (many Encounter); examFindings (many ExamFinding); labResults (many LabResult); problems (many Problem); tabletSessions (many TabletIntakeSession).

### ClinicSchedule

| Field | Type | Required | Encrypted | Key / Default | Notes |
|---|---|---|---|---|---|
| id | String | Yes |  | PK, default cuid() |  |
| clinicId | String | Yes |  | FK to Clinic (onDelete Cascade) |  |
| dayOfWeek | Int | Yes |  |  | 0..6 |
| openTime | String | Yes |  |  | "HH:mm" |
| closeTime | String | Yes |  |  | "HH:mm" |
| createdAt | DateTime | Yes |  | default now() |  |

Relations: clinic (one Clinic).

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
| updatedAt | DateTime | Yes |  | auto-updated |  |

Relations: clinic (one Clinic); patient (one Patient); walkInApprovedBy (optional one User); followUps (many FollowUp); events (many AppointmentEvent); images (many ClinicalImage); encounter (optional one Encounter).

### AppointmentEvent

| Field | Type | Required | Encrypted | Key / Default | Notes |
|---|---|---|---|---|---|
| id | String | Yes |  | PK, default cuid() |  |
| appointmentId | String | Yes |  | FK to Appointment (onDelete Cascade) |  |
| action | AppointmentAction | Yes |  |  | Values: BOOKED, RESCHEDULED, CANCELLED, STATUS_CHANGED, WALK_IN_APPROVED. |
| startsAt | DateTime | Yes |  |  | the time slot after this event |
| endsAt | DateTime | Yes |  |  |  |
| status | AppointmentStatus | Yes |  |  | Values: SCHEDULED, CONFIRMED, CANCELLED, COMPLETED, NO_SHOW. |
| reason | String | No |  |  | cancel reason |
| actorId | String | No |  | FK to User (onDelete SetNull) |  |
| at | DateTime | Yes |  | default now() |  |

Relations: appointment (one Appointment); actor (optional one User).

### DocumentRequest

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
| updatedAt | DateTime | Yes |  | auto-updated |  |

Relations: clinic (one Clinic); patient (one Patient); requestedBy (optional one User); document (optional one Document).

### Document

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

Relations: clinic (one Clinic); patient (one Patient); request (one DocumentRequest); signedBy (optional one User); sentBy (optional one User); previousVersion (optional one Document); nextVersion (optional one Document); deliveries (many DocumentDelivery); medications (many Medication).

### DocumentDelivery

| Field | Type | Required | Encrypted | Key / Default | Notes |
|---|---|---|---|---|---|
| id | String | Yes |  | PK, default cuid() |  |
| documentId | String | Yes |  | FK to Document (onDelete Cascade) |  |
| via | DocumentSendChannel | Yes |  |  | Values: EMAIL, PRINT. |
| toEmail | String | No |  |  |  |
| messageId | String | No |  |  | the mail server's id for an email |
| sentById | String | Yes |  | FK to User (onDelete Restrict) |  |
| sentAt | DateTime | Yes |  | default now() |  |

Relations: document (one Document); sentBy (one User).

### PatientConsent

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

Relations: patient (one Patient); recordedBy (one User); withdrawnBy (optional one User); outreachLogs (many OutreachLog); deliveries (many ReminderDelivery); intakeSession (optional one TabletIntakeSession).

### FollowUp

| Field | Type | Required | Encrypted | Key / Default | Notes |
|---|---|---|---|---|---|
| id | String | Yes |  | PK, default cuid() |  |
| patientId | String | Yes |  | FK to Patient (onDelete Restrict) |  |
| clinicId | String | Yes |  | FK to Clinic (onDelete Restrict) |  |
| appointmentId | String | No |  | FK to Appointment (onDelete Restrict) |  |
| encounterId | String | No |  | FK to Encounter (onDelete Restrict) | The visit this task was set from (a follow-up belongs to one visit). |
| taskType | FollowUpTaskType | Yes |  |  | Values: FOLLOW_UP, CHECK_UP, LAB_TEST, INJECTION, PROCEDURE. |
| reason | String | Yes | Yes |  |  |
| dueDate | DateTime | Yes |  | Date |  |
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
| updatedAt | DateTime | Yes |  | auto-updated |  |

Relations: patient (one Patient); clinic (one Clinic); appointment (optional one Appointment); createdBy (optional one User); completedBy (optional one User); outreachLogs (many OutreachLog); deliveries (many ReminderDelivery); encounter (optional one Encounter).

### OutreachLog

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

Relations: followUp (one FollowUp); patient (one Patient); clinic (one Clinic); consent (optional one PatientConsent); contactedBy (optional one User).

### ReminderDelivery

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
| updatedAt | DateTime | Yes |  | auto-updated |  |

Relations: followUp (one FollowUp); consent (optional one PatientConsent).

### Medication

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
| startDate | DateTime | Yes |  | Date |  |
| endDate | DateTime | No |  | Date |  |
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

Relations: intakeDecision (optional one ReportedMedicineDecision); patient (one Patient); clinic (one Clinic); document (optional one Document); recordedBy (one User); supersedes (optional one Medication); supersededBy (optional one Medication).

### Allergy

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

Relations: intakeSession (optional one TabletIntakeSession); patient (one Patient); clinic (one Clinic); recordedBy (one User).

### AuditLog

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

| Field | Type | Required | Encrypted | Key / Default | Notes |
|---|---|---|---|---|---|
| id | String | Yes |  | PK, default cuid() |  |
| patientId | String | Yes |  | FK to Encounter (onDelete Restrict) |  |
| appointmentId | String | No |  | FK to Appointment (onDelete SetNull) |  |
| visitId | String | No |  | FK to Encounter (onDelete Restrict) |  |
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
| updatedAt | DateTime | Yes |  | auto-updated |  |

Relations: patient (one Patient); appointment (optional one Appointment); uploadedBy (optional one User); annotations (many ImageAnnotation); visit (optional one Encounter).

### ImageAnnotation

| Field | Type | Required | Encrypted | Key / Default | Notes |
|---|---|---|---|---|---|
| id | String | Yes |  | PK, default cuid() |  |
| clinicalImageId | String | Yes |  | FK to ClinicalImage (onDelete Cascade) |  |
| createdById | String | No |  | FK to User (onDelete SetNull) |  |
| version | Int | Yes |  | default 1 |  |
| konvaData | Json | Yes |  |  |  |
| createdAt | DateTime | Yes |  | default now() |  |

Relations: clinicalImage (one ClinicalImage); createdBy (optional one User).

### TabletIntakeSession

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

Relations: clinic (one Clinic); startedBySecretary (optional one User); submission (optional one TabletIntakeSubmission); consents (many PatientConsent); reportedAllergies (many Allergy).

### TabletIntakeSubmission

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

Relations: medicineDecisions (many ReportedMedicineDecision); session (one TabletIntakeSession); patient (one Patient); reviewedBy (optional one User).

### UserClinic

| Field | Type | Required | Encrypted | Key / Default | Notes |
|---|---|---|---|---|---|
| userId | String | Yes |  | FK to User (onDelete Cascade) |  |
| clinicId | String | Yes |  | FK to Clinic (onDelete Cascade) |  |
| assignedAt | DateTime | Yes |  | default now() |  |

Relations: user (one User); clinic (one Clinic).

### ReportExport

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

Relations: requestedBy (one User).

### ReportedMedicineDecision

| Field | Type | Required | Encrypted | Key / Default | Notes |
|---|---|---|---|---|---|
| submissionId | String | Yes |  | FK to TabletIntakeSubmission (onDelete Restrict) |  |
| itemIndex | Int | Yes |  |  |  |
| decidedById | String | Yes |  | FK to User (onDelete Restrict) |  |
| decidedAt | DateTime | Yes |  | default now() |  |
| medicationId | String | No |  | unique, FK to Medication (onDelete Restrict) | null for a dismissed item |

Relations: submission (one TabletIntakeSubmission); decidedBy (one User); medication (optional one Medication).

### MedicationReference

| Field | Type | Required | Encrypted | Key / Default | Notes |
|---|---|---|---|---|---|
| version | Int | Yes |  | PK |  |
| data | Json | Yes |  |  |  |
| approvedAt | DateTime | Yes |  | default now() |  |
| approvedById | String | Yes |  | FK to User (onDelete Restrict) |  |

Relations: approvedBy (one User).

### Enumerated types

| Enum | Values |
|---|---|
| AllergySeverity | MILD, MODERATE, SEVERE |
| AppointmentAction | BOOKED, RESCHEDULED, CANCELLED, STATUS_CHANGED, WALK_IN_APPROVED |
| AppointmentStatus | SCHEDULED, CONFIRMED, CANCELLED, COMPLETED, NO_SHOW |
| ConsentCaptureMethod | TABLET, IN_PERSON, STAFF_ENTRY |
| ConsentType | DATA_PROCESSING, TREATMENT, CLINICAL_PHOTOGRAPHY, REMINDER |
| DeliveryStatus | DELIVERED, FAILED |
| DocumentRequestChannel | PHONE, IN_PERSON, EMAIL |
| DocumentRequestStatus | REQUESTED // logged by staff; the Doctor has not prepared it yet, PENDING, GENERATING, READY, FAILED |
| DocumentSendChannel | EMAIL, PRINT |
| DocumentType | PRESCRIPTION, MEDICAL_CERTIFICATE |
| EncounterStatus | OPEN, SIGNED |
| EncounterType | NEW_PATIENT, FOLLOW_UP, PROCEDURE, WALK_IN |
| ExportFormat | PDF, CSV |
| ExportStatus | RETRYING, QUEUED, RUNNING, READY, FAILED, EXPIRED // the file was removed by the retention purge |
| Eye | OD, OS, OU |
| FollowUpPriority | LOW, NORMAL, HIGH |
| FollowUpStatus | OPEN, SCHEDULED, COMPLETED, DECLINED, UNREACHABLE |
| FollowUpTaskType | FOLLOW_UP, CHECK_UP, LAB_TEST, INJECTION, PROCEDURE |
| ImageStatus | ACTIVE, DELETED |
| IntakeReviewStatus | PENDING_REVIEW, ACCEPTED, CORRECTED |
| MedicationSource | PRESCRIBED_HERE, PATIENT_REPORTED, OTHER_DOCTOR, OTC |
| MedicationStatus | ACTIVE, ON_HOLD, DISCONTINUED |
| NoteStatus | DRAFT, SIGNED |
| NoteType | PRIMARY, ADDENDUM |
| OutreachChannel | CALL, SMS, EMAIL |
| OutreachOutcome | REACHED, NO_ANSWER, LEFT_MESSAGE, WRONG_NUMBER, DECLINED, BOOKED, SENT, FAILED |
| ReminderChannel | SMS, EMAIL |
| ReminderDeliveryStatus | DISPATCHING // provider may have accepted; never blindly replay, UNCERTAIN, PENDING // claimed; the provider may or may not have been called yet, SENT // the provider accepted the message, FAILED // gave up (final attempt failed), CANCELLED // consent withdrawn or task closed before the message went out |
| Sex | MALE, FEMALE |
| TabletIntakeStatus | ACTIVE, SUBMITTED, CANCELLED, EXPIRED |
| UserRole | DOCTOR, SECRETARY |
| UserStatus | PENDING, ACTIVE, LOCKED, REVOKED, REJECTED |
