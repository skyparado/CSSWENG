# MFA recovery: status and scope note

## What the requirements say

- **SDD 8.5** (Security and Access Control During Deployment) asks for "unique user accounts, strong passwords, and multi-factor authentication". It says nothing about recovering a lost authenticator.
- **SDD 7.2** covers password reset by the Doctor, forced reset and lockout with Doctor unlock. It has no MFA reset.
- The SDD's own review notes record that the SRS has no MFA requirement.

So recovering a lost authenticator is **not an approved requirement**. Building it would expand the scope and needs the team's (and the client's) agreement first.

## What the system does today

- Every staff account enrolls a time-based authenticator at its first sign-in, and every later sign-in needs a fresh code. A used code cannot be replayed.
- A second first-time sign-in can never replace an authenticator that is already enrolled.
- There is **no** screen or API that clears an enrolled authenticator, and no recovery codes. This is deliberate: a reset path is also a way around MFA, so it must not be added casually.

Consequence: if a person loses the phone holding their authenticator, their account cannot sign in again without someone editing the database.

## For the demonstration (no code change)

1. **Second authenticator, same person.** At first sign-in the setup key is shown once. The holder can add it to two authenticator apps they control (for example their phone and a password manager with TOTP support). Both produce the same codes. Do this only at enrollment, under the holder's own control; never store the key in a shared place.
2. **If the secretary loses her authenticator:** the doctor revokes that account in S18 and creates a new secretary account there (new username, temporary password). The new account enrolls on first sign-in. Assign her clinics with **Clinics**.
3. **If the doctor loses hers:** provision a new demo pair with new usernames (DEV4-DEMO.md, "Demo accounts", step 3B). Provisioning only creates accounts when neither username nor email exists, so it cannot touch the old ones. The new doctor then revokes the old doctor and secretary in S18. Patient data is unaffected.

Clearing `mfaSecretEnc` directly in the production database also works but bypasses the audit trail. Do it only with the team's explicit approval, and record it.

## If the team approves a recovery feature later

A proposal, not implemented:

- **Doctor-initiated MFA reset in S18** for another account: clears the enrolled authenticator and forces a password reset in one transaction, writes an `MFA_RESET` audit entry (who, whom, when), ends that account's sessions, and requires re-enrollment at the next sign-in. The Doctor re-enters her password to confirm, as for signing.
- **For the Doctor's own account**, which has nobody above it: single-use recovery codes shown once at enrollment (stored hashed), or a second Doctor account. Each use is audited and forces re-enrollment.
- Tests: reset by a Secretary refused, replay of old codes refused after reset, audit entry written, sessions ended.
