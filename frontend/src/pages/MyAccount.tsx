import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../api';
import { useSession } from '../session';

/**
 * My Account (Doctor and Secretary). Who you are signed in as, and changing
 * your own password at any time (SDD 7.2). The forced change after a doctor
 * hands over a temporary password stays on its own screen (ChangePassword).
 *
 * The server requires the current password, so a session left open on a shared
 * front-desk PC cannot be used to take the account over, and it signs out every
 * other session on the old password while keeping this one.
 */
export default function MyAccount() {
  const { user, clinic, clinics } = useSession();
  const doctor = user.role === 'DOCTOR';

  return (
    <>
      <h1>My Account</h1>
      <p className="muted">Your sign-in details and password. Only you can see this page for your account.</p>

      <div className="account-page">
        <section className="card" aria-labelledby="account-details">
          <h2 id="account-details">Your details</h2>
          <dl className="account-details">
            <dt>Name</dt>
            <dd>{user.fullName}</dd>
            <dt>Username</dt>
            <dd>{user.username}</dd>
            <dt>Email</dt>
            <dd>{user.email}</dd>
            <dt>Role</dt>
            <dd>{doctor ? 'Doctor' : 'Secretary'}</dd>
            <dt>Clinics</dt>
            <dd>
              {doctor ? 'All clinics' : clinics.map((c) => c.name).join(', ') || 'None assigned'}
              {clinic && <span className="muted"> (active: {clinic.name})</span>}
            </dd>
          </dl>
          <p className="muted small">
            {doctor
              ? 'Name, email and role are changed in User Accounts.'
              : 'To change your name, email or clinics, ask the Doctor.'}
          </p>
        </section>

        <PasswordCard />

        <section className="card" aria-labelledby="account-security">
          <h2 id="account-security">Sign-in security</h2>
          <ul className="account-notes">
            <li>Every sign-in needs your password and a 6-digit code from your authenticator app.</li>
            <li>Five wrong passwords or codes lock the account until the Doctor unlocks it.</li>
            <li>You are signed out after 30 minutes without activity.</li>
            <li>
              {doctor
                ? 'Lost the phone with your authenticator? Use your backup authenticator, or ask another Doctor account to reset it in User Accounts.'
                : 'Lost the phone with your authenticator? Ask the Doctor to reset it in User Accounts.'}
            </li>
          </ul>
        </section>
      </div>
    </>
  );
}

function PasswordCard() {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setDone(false);
    if (!currentPassword || !newPassword) {
      setError('Enter your current password and a new one.');
      return;
    }
    if (newPassword !== confirm) {
      setError('The two new passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      await api.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirm('');
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Could not change the password. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card" aria-labelledby="account-password">
      <h2 id="account-password">Change password</h2>
      <form onSubmit={submit} noValidate className="account-form">
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {done && (
          <p className="notice" role="status">
            Password changed. You are still signed in here; any other device signed in to this account has been
            signed out.
          </p>
        )}

        <label htmlFor="account-current-password">Current password</label>
        <input
          id="account-current-password"
          type="password"
          autoComplete="current-password"
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
          required
          aria-required="true"
        />

        <label htmlFor="account-new-password">New password</label>
        <input
          id="account-new-password"
          type="password"
          autoComplete="new-password"
          minLength={12}
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          required
          aria-required="true"
          aria-describedby="account-new-password-help"
        />
        <p id="account-new-password-help" className="muted small">
          At least 12 characters, with a letter, a number and a symbol. It cannot contain your name or username, and
          cannot be one of your last five passwords.
        </p>

        <label htmlFor="account-confirm-password">Confirm new password</label>
        <input
          id="account-confirm-password"
          type="password"
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          required
          aria-required="true"
        />

        <div className="row account-actions">
          <button type="submit" className="primary" disabled={busy}>
            {busy ? 'Saving...' : 'Change password'}
          </button>
        </div>
      </form>
    </section>
  );
}
