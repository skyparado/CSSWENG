import { useEffect, useState, type FormEvent } from 'react';
import { api } from './api';

/**
 * Signing asks the Doctor to re-enter their password (S14). Resolves when `onSign` succeeds.
 *
 * Documents carry the Doctor's signature image, and the server refuses to sign
 * without one. With `requireSignatureImage`, the dialog checks first and, when
 * none is on file, asks for it here, so the Doctor is not sent elsewhere or
 * shown the refusal after typing their password. Drafts never need one.
 */
export default function SignDialog({
  title,
  onSign,
  onClose,
  requireSignatureImage = false,
  onSignatureAdded,
}: {
  title: string;
  onSign: (password: string) => Promise<unknown>;
  onClose: () => void;
  requireSignatureImage?: boolean;
  onSignatureAdded?: () => void;
}) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [hasSignature, setHasSignature] = useState<boolean | undefined>(requireSignatureImage ? undefined : true);

  useEffect(() => {
    if (!requireSignatureImage) return;
    let active = true;
    api.signature().then(() => active && setHasSignature(true), () => active && setHasSignature(false));
    return () => { active = false; };
  }, [requireSignatureImage]);

  const addSignature = (file?: File) => {
    if (!file) return;
    setError(undefined);
    if (file.type !== 'image/png' && file.type !== 'image/jpeg') {
      setError('Choose a PNG or JPEG image of your signature.');
      return;
    }
    setBusy(true);
    api.uploadSignature(file).then(
      () => {
        setHasSignature(true);
        setBusy(false);
        onSignatureAdded?.();
      },
      (err: Error) => {
        setError(err.message);
        setBusy(false);
      },
    );
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    onSign(password).then(onClose, (err: Error) => {
      setError(err.message);
      setBusy(false);
    });
  };

  return (
    <div className="backdrop">
      <form className="card dialog" role="dialog" aria-modal="true" aria-labelledby="sign-title" onSubmit={submit}>
        <h2 id="sign-title">{title}</h2>
        {hasSignature === undefined ? (
          <p className="muted">Checking your signature image…</p>
        ) : !hasSignature ? (
          <>
            <p>
              Signed documents show your signature image, and you have not added one yet. Add it once and it is used for
              every document you sign. Saving a draft does not need it.
            </p>
            <label htmlFor="sign-signature">Add signature image (PNG or JPEG)</label>
            <input key="signature" id="sign-signature" type="file" accept="image/png,image/jpeg" disabled={busy}
              onChange={(e) => addSignature(e.target.files?.[0])} />
          </>
        ) : (
          <>
            <p className="muted">Re-enter your password to sign. A signed document is locked; changes are issued as a new version.</p>
            <label htmlFor="sign-password">Password</label>
            <input
              key="password"
              id="sign-password"
              type="password"
              autoComplete="current-password"
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="footer-bar" style={{ marginTop: 16 }}>
          <button type="button" onClick={onClose}>Cancel</button>
          <button className="primary" disabled={busy || !hasSignature || !password}>Sign</button>
        </div>
      </form>
    </div>
  );
}
