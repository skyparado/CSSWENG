# Secretary User Guide

Web-Based Electronic Medical Record System

This guide covers everything the Secretary account can do. Some screens are reserved for the Doctor; section 9 lists them so you know what to expect rather than wondering whether something is broken.

## 1. Signing in

### 1.1 Your first sign-in

You will be given a username and a temporary password. You need a phone with an authenticator app: Google Authenticator, Microsoft Authenticator and 1Password all work.

1. Open the clinic site and enter your username and temporary password.
2. The screen shows a setup key. In your authenticator app choose "enter a setup key", select time-based, and type the key in.
3. Enter the six-digit code the app shows.
4. The system asks you to set a new password. Enter the temporary password, then a password only you know.

Never share your account. Every action is recorded against the person signed in, so work done under your account is recorded as yours.

### 1.2 Every sign-in after that

Enter your username and password, then a fresh six-digit code. Codes change every thirty seconds and each works once. If you re-use the code you just used you will see "Invalid or already used verification code"; wait for the next one.

Five wrong passwords or codes lock the account. Ask the Doctor to unlock it in User Accounts. It does not unlock itself after a wait.

### 1.3 Being signed out

After thirty minutes without activity you are signed out. Sign in again. This matters at a front desk where the screen can be seen by whoever is standing there.

### 1.4 My Account and changing your password

Click your name at the top right, or **My Account** in the menu. The page shows your name, username, email, role and the clinics you are assigned to. Ask the Doctor to change any of those.

To change your password at any time, fill in **Change password**: your current password, then the new one twice, and click **Change password**. It must be at least twelve characters with a letter, a number and a symbol, must not contain your name or username, and must not be one of your last five passwords. You stay signed in on that screen, and any other computer signed in to your account is signed out. Change it straight away if you think someone at the front desk has seen it.

## 2. Choosing your clinic

After signing in, choose the clinic you are working at today. You can only choose clinics the Doctor has assigned to you.

Everything you do afterwards belongs to that clinic: the patients you see, the appointments you book, the follow-ups you work. To work at another clinic, change the active clinic rather than looking for the patient in the current one.

## 3. Patients

### 3.1 Finding a patient

**Patients** lists the patients of your active clinic. Search by name, patient number or mobile number.

Search matches whole values, not parts, because the stored details are encrypted. "Juan" finds Juan; "Jua" does not. If you cannot find someone, try the patient number or the full mobile number.

### 3.2 Registering a patient

**Register** creates a new patient record: name, date of birth, sex, contact numbers, address, emergency contact and HMO or PhilHealth details.

If the details closely match an existing patient, the system warns you before creating a second record. Check whether it is the same person. Duplicate charts split a patient's history in two and are troublesome to merge later.

### 3.3 What you see on a chart

Opening a patient shows the administrative record plus their allergies. You will not see the consultation notes, examination measurements, the pressure trend or the medical history. Allergies are shown to everyone on purpose, as a safety measure.

## 4. Appointments

**Appointments** shows the calendar for your active clinic, by week or by day.

To book: choose the patient, the date, then one of the offered times. Only times inside the clinic's operating hours, when the Doctor is at that clinic, are offered. If the time you want is not offered, the clinic is closed then or the Doctor is elsewhere.

If a booking is refused, the screen offers the nearest free times.

**Reschedule** and **Cancel Appointment** are in the Selected Appointment panel. Canceling asks for a reason. The original booking is kept in the history; it is not erased.

### 4.1 Walk-ins

A walk-in can be booked outside the schedule, for a patient who arrives without an appointment.

A walk-in you book waits for the Doctor's approval and shows as awaiting approval until she approves it. This is expected, not an error.

Some clinics do not take walk-ins at all. Happy Eyes is one of them. There the booking is refused and the screen offers the nearest free times instead; book one of those. Only the Doctor can accept a walk-in at such a clinic, and she has to give a reason, so ask her rather than trying again.

## 5. Follow-ups and contacting patients

**Follow-Ups** lists the patients due for a check-up, laboratory test, injection or procedure.

The Doctor decides what each patient needs and when. You work the list: contact the patient, record what happened, book the appointment, and close the task.

Each row shows the patient, the task type, when it is due, whether they have agreed to reminders, and the current status. Filter by task type, priority or patient.

You will not see the clinical reason for the recall, and you cannot search by it. That text is part of the consultation note. Everything you need to do the task, the patient, the due date and the contact history, is shown.

### 5.1 Logging a contact attempt

**Log Call** records an attempt: the channel, what happened, and what the patient said. Log every attempt, including the ones where nobody answered, because the count of failed attempts is what eventually marks a patient unreachable.

If the patient declines, record it as a decline with a note. That closes the task properly rather than leaving it to go overdue.

### 5.2 Reminders

**Send SMS Reminder** and the email equivalent work only if the patient has agreed to that channel. Without consent the button is disabled and the screen says why. That is a legal requirement, not a setting to work around. Consent is recorded during registration or patient intake.

### 5.3 Booking from a task

**Book** opens the calendar with the patient already filled in. Once booked, the task shows as booked. When the appointment is completed the task closes by itself.

A laboratory test or procedure stays open until someone records that it was done. You can record that, for instance when the patient brings the result in. Entering the result itself is the Doctor's.

Some tasks repeat. When the Doctor gives a check-up, laboratory test, injection or procedure a repeat interval, closing one makes the next appear by itself, due a set number of days later. A patient on monthly injections keeps coming back onto your list without anyone adding the task again.

## 6. Patient intake on the tablet

**Patient Intake** is where you start and watch intake sessions. The separate one-page guide covers handing the tablet to a patient; this section covers the review queue.

Start a session for the patient, open its one-time address on the tablet, and hand it over. When they submit, the session appears in **Recent sessions**.

### 6.1 "Please see the secretary"

If the tablet shows this, the details the patient typed closely match an existing chart and the system will not guess.

1. Check the patient's ID, away from the tablet.
2. Refresh **Recent sessions** and open the one waiting.
3. Look at the suggested chart.
4. Choose **Use verified chart** if it is the same person, or **Register separately** if it is not.

Until you decide, nothing from that form is written to any chart.

## 7. Documents

**Documents** shows prescriptions and certificates the Doctor has signed, and requests from patients for copies.

You can record a request and send or print a signed document. You cannot create or sign one; that is the Doctor's.

Every send is recorded, with who sent it, when, and by which channel.

## 8. Reports

**Reports** covers visit counts, follow-up compliance and document activity for your clinic. Choose a date range and export.

Some views are available only to the Doctor and cannot be exported from your account.

## 9. What you will not see

These are deliberate, not faults. If you need something here, ask the Doctor.

| Not available | Why |
| --- | --- |
| Medications and allergies screen | Prescribing and allergy records are the Doctor's. Allergies still appear on the chart as a safety warning. |
| Clinical Images and drawings | Clinical findings. |
| Consultation notes, examination measurements, pressure trend, medical history | Clinical content. |
| The clinical reason on a follow-up task | Part of the consultation note. You see the patient, the due date and the contact history. |
| Creating or editing a follow-up task, or setting a due date | The Doctor decides the clinical plan. You work the list. |
| Approving a walk-in | The Doctor approves. |
| Accepting a walk-in at a clinic that is by appointment only | The Doctor accepts it with a reason. Book an offered time instead. |
| Creating or signing a document | The Doctor signs. You can send and print. |
| User Accounts, Examination List, Audit Log | Doctor only. |
| Clinics other than the ones assigned to you | Change your active clinic if you work at more than one. |

## 10. If something goes wrong

| What you see | What to do |
| --- | --- |
| "Invalid or already used verification code" | Wait for the next code. Each code works once. |
| Account locked after five attempts | Ask the Doctor to unlock it in User Accounts. |
| Signed out unexpectedly | Thirty minutes of inactivity. Sign in again. |
| A patient search finds nothing | Search matches whole values, not parts. Try the patient number or the full mobile number. |
| The time you want is not offered | The clinic is closed then, or the Doctor is at another clinic. |
| The reminder button is disabled | The patient has not agreed to that channel. |
| A walk-in is refused as "by appointment only" | That clinic does not take walk-ins. Book one of the offered times, or ask the Doctor. |
| The tablet says "Please see the secretary" | Check ID, then resolve the match in Recent sessions. See section 6.1. |
| "Only the Doctor can..." | That screen is reserved. See section 9. |
| A patient is not in your list | They may be registered at another clinic. Change your active clinic. |
