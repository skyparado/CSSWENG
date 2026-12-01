# MFA recovery: resetting an authenticator

## What the requirements say

- **SDD 8.5** (Security and Access Control During Deployment) asks for "unique user accounts, strong passwords, and multi-factor authentication". It says nothing about recovering a lost authenticator.
- **SDD 7.2** covers password reset by the Doctor, forced reset and lockout with Doctor unlock. It has no MFA reset.

The reset below extends the Doctor's existing account-administration duties (SDD 7.1, 7.2) to the second factor.

**Status: approved by the team for demo purposes only.** It exists so demo accounts can be handed to different people during the demonstration. It is not an approved requirement for the clinic's production use; that would need the client's agreement first.

## How sign-in works

- Every staff account enrolls a time-based authenticator at its first sign-in, and every later sign-in needs a fresh code. A used code cannot be replayed.
- A second first-time sign-in can never replace an authenticator that is already enrolled.
- Each signed-in session is tied to the authenticator it was verified with. Clearing that authenticator ends the session on its next request.

## Reset authenticator (S18, Doctor only)

Use it when a staff member loses the phone with their authenticator, or when the account is handed to a different person who needs their own authenticator.

1. The doctor opens **User Accounts**, finds the account, and clicks **Reset authenticator**.
2. She types a temporary password for the account, then her own password to confirm.
3. In one update the server:
   - clears the enrolled authenticator and its replay counter,
   - replaces the password with the temporary one and turns on **must change password**,
   - clears lockout counters (and unlocks a locked account),
   - writes an `MFA_RESET` audit entry: who reset it, whose account, when. Never the passwords or the key.
4. Anyone signed in to that account is signed out on their next request. The old password and the old authenticator's codes stop working.
5. The doctor gives the temporary password to the person in person. At their next sign-in the page shows a setup key with step-by-step instructions for adding it to an authenticator app. They then set their own password.

Refused:

- by a Secretary (the whole `/api/users` router is Doctor-only),
- with a wrong doctor password,
- on the doctor's own account: anyone at an unlocked desk could otherwise replace her second factor,
- on a PENDING, REVOKED or REJECTED account (approve or reinstate it first).

API: `POST /api/users/:id/reset-authenticator` with `{ doctorPassword, password }`. Tests: `backend/src/users/mfaReset.test.ts`.

## Set up a new authenticator from the sign-in page (demo only)

Turned on only when `DEMO_SELF_AUTHENTICATOR_RESET=true` (set in `render.yaml` for the demo site; off by default everywhere else).

1. Sign in with the username and password as usual.
2. On the verification screen, click **Set up a new authenticator**.
3. Add the setup key shown to the authenticator app on the new phone, and type its 6-digit code.

Until that code is entered nothing changes, and the old authenticator keeps working. Once it is entered, the new authenticator replaces the old one, the old holder is signed out, and an `MFA_RESET` audit entry is written with `selfService: true, demoOnly: true`. This works for the doctor too, which covers the case below on the demo site.

**Why it is demo only:** with it on, the password alone is enough to replace an account's authenticator, so MFA no longer protects against a stolen password. Remove the setting (or set it to `false`) for a real clinic.

API: `POST /api/auth/mfa/reset`, only after a correct password. Tests: `backend/src/auth/demoSelfMfaReset.test.ts`.

## If the doctor loses her own authenticator

Nobody is above the Doctor, so the app does not reset her authenticator. Options:

1. **Backup at enrollment.** At first sign-in the setup key is shown once. The holder can add it to two authenticator apps they control (for example their phone and a password manager with TOTP support). Both produce the same codes. Never store the key in a shared place.
2. **A second Doctor account.** If a second Doctor account exists, it can reset the first one in S18.
3. **Demo only:** provision a new demo pair with new usernames (DEV4-DEMO.md, "Demo accounts", step 3B). The new doctor then revokes the old accounts in S18. Patient data is unaffected.

Clearing `mfaSecretEnc` directly in the production database also works but bypasses the audit trail. Do it only with the team's explicit approval, and record it.

## Not built yet

- Single-use recovery codes for the Doctor, shown once at enrollment and stored hashed.
