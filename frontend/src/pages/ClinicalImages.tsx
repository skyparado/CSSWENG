import { randomId } from '../randomId';
import EyeTemplatePicker from '../EyeTemplatePicker';
import { api } from '../api';
import { clinicalApi, ENCOUNTER_LABEL, formatDate, fullName, type Encounter } from '../clinicalApi';
import { imagesPath } from '../imageApi';
import { imageWithLatestDrawing } from '../drawnImage';
import { readUpload, UPLOAD_ACCEPT } from '../uploadFile';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import PatientPicker from '../PatientPicker';
import { go } from '../session';
import { Crumbs } from './PatientParts';
import {
  IS_DRAWABLE,
  formatBytes,
  imageApi,
  type ClinicalImage,
  type ImageStatus,
} from '../imageApi';

/**
 * S09 Clinical Image Upload.
 *
 * Doctor only, the same as the endpoints behind it. JPEG and PNG can be drawn
 * on; a PDF is a referral or an outside report, so it opens for reading rather
 * than annotating.
 *
 * Nothing here deletes a file. "Remove" flips the row to DELETED and the
 * object stays in S3, because an image a diagnosis was written against has to
 * remain recoverable. Removed images are listed under their own tab.
 *
 * Which consultation the page is showing decides where new uploads and eye
 * diagrams go: opened from a consultation, they are added to it; opened from
 * the chart, the page shows every image and uploads stay unlinked until a
 * walk-in visit adopts them.
 */
const PAGE_SIZE = 100;

/** "Dec 3, 2026 · Follow-up · Signed", with a short id only when two would read the same. */
function visitLabels(visits: Encounter[]) {
  const base = (v: Encounter) => `${formatDate(v.visitDate)} · ${ENCOUNTER_LABEL[v.type]} · ${v.status === 'SIGNED' ? 'Signed' : 'Open'}`;
  const counts = new Map<string, number>();
  for (const v of visits) counts.set(base(v), (counts.get(base(v)) ?? 0) + 1);
  return new Map(visits.map(v => [v.id, (counts.get(base(v)) ?? 0) > 1 ? `${base(v)} · #${v.id.slice(-4)}` : base(v)]));
}

export default function ClinicalImages({ patientId, visitId, appointmentId }: { patientId: string; visitId?: string; appointmentId?: string }) {
  const [images, setImages] = useState<ClinicalImage[] | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Removed images are kept, not destroyed, so they stay reachable here rather
  // than disappearing with no trace.
  const [status, setStatus] = useState<ImageStatus>('ACTIVE');

  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [walkInKey] = useState(() => randomId());
  const [patientName, setPatientName] = useState<string>();
  const [visits, setVisits] = useState<Encounter[] | undefined>();

  /** One message at a time, so an old error does not sit above a new success. */
  const say = useCallback((message: string) => { setError(null); setNotice(message); }, []);
  const fail = useCallback((message: string) => { setNotice(null); setError(message); }, []);

  useEffect(() => {
    let active = true;
    api.patient(patientId).then(p => { if (active) setPatientName(fullName(p)); }, () => undefined);
    clinicalApi.encounters(patientId).then(
      r => { if (active) setVisits(r.items); },
      e => { if (active) { setVisits([]); fail(e instanceof Error ? e.message : 'Could not load the visits.'); } },
    );
    return () => { active = false; };
  }, [patientId, fail]);

  const selected = visits?.find(v => visitId ? v.id === visitId : appointmentId && v.appointmentId === appointmentId);
  const currentVisit = visitId || selected?.id;
  const labels = visitLabels(visits ?? []);
  const visitById = new Map((visits ?? []).map(v => [v.id, v]));
  const signed = selected?.status === 'SIGNED';
  // Until the visits load, the page does not know whether this one is signed,
  // so it waits before offering to add to it.
  const known = !currentVisit || visits !== undefined;

  const load = useCallback(async () => {
    try {
      const res = await imageApi.list(patientId, status, currentVisit, appointmentId, page);
      setTotal(res.total);
      setImages(res.items);
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Could not load images.');
      setImages([]);
    }
  }, [patientId, status, currentVisit, appointmentId, page, fail]);

  useEffect(() => {
    void load();
  }, [load]);

  const showTab = (next: ImageStatus) => {
    setPage(1);
    setImages(undefined);
    setStatus(next);
  };

  const scope = currentVisit
    ? signed
      ? 'This consultation is signed, so its images can be opened but not changed.'
      : 'New photos and eye diagrams are added to this consultation.'
    : appointmentId
      ? 'New photos are added to this appointment’s consultation.'
      : 'Showing every image for this patient. Photos uploaded here are not linked to a consultation; to add images to one, choose it above.';

  return (
    <>
      <Crumbs
        items={[
          { label: 'Patients', href: '#/patients' },
          { label: patientName ?? 'Patient', href: `#/patients/${patientId}` },
          ...(currentVisit ? [{ label: 'Consultation', href: `#/patients/${patientId}/visits/${currentVisit}` }] : []),
          { label: 'Clinical Images' },
        ]}
      />
      <h1>Clinical Images{patientName ? <span className="muted h1-sub"> · {patientName}</span> : null}</h1>
      <p className="muted">
        Photos, eye diagrams and outside reports (PDF). Drawings are saved as
        versions on top, so the original file is never changed.
      </p>

      {error && (
        <p className="error-box" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}

      <section className="card image-context">
        <div className="grow">
          <label htmlFor="image-visit" className="first">Show images from</label>
          <select id="image-visit" value={currentVisit || ''} onChange={e => go(imagesPath(patientId, e.target.value || undefined))}>
            <option value="">{appointmentId ? 'This appointment' : 'All visits'}</option>
            {(visits ?? []).map(v => <option key={v.id} value={v.id}>{labels.get(v.id)}</option>)}
          </select>
          <p className="muted small hint">{scope}</p>
        </div>
        {currentVisit && (
          <a className="btn" href={`#/patients/${patientId}/visits/${currentVisit}`}>
            Back to consultation
          </a>
        )}
      </section>

      {known && !signed && (
        <div className={selected?.status === 'OPEN' ? 'image-add two' : 'image-add'}>
          <UploadForm
            visitId={currentVisit} appointmentId={currentVisit ? undefined : appointmentId}
            walkInKey={currentVisit || appointmentId ? undefined : walkInKey}
            patientId={patientId}
            onUploaded={(image) => {
              say(`Uploaded ${image.fileName}.`);
              if (status !== 'ACTIVE') showTab('ACTIVE');
              else void load();
            }}
            onError={fail}
          />
          {selected?.status === 'OPEN' && (
            <section className="card">
              <h2>Draw on an eye diagram</h2>
              <p className="muted small">A blank diagram opens for drawing. It is added to this consultation when you save.</p>
              <EyeTemplatePicker patientId={patientId} visitId={selected.id} />
            </section>
          )}
        </div>
      )}

      <div className="tabs" role="tablist" aria-label="Which images to show">
        <button type="button" role="tab" aria-selected={status === 'ACTIVE'} onClick={() => showTab('ACTIVE')}>
          Current images
        </button>
        <button type="button" role="tab" aria-selected={status === 'DELETED'} onClick={() => showTab('DELETED')}>
          Removed images
        </button>
      </div>
      {status === 'DELETED' && (
        <p className="muted small">Removed images stay in the record and can still be opened. They cannot be drawn on or changed.</p>
      )}

      {images === undefined ? (
        <p className="muted">Loading images...</p>
      ) : images.length === 0 ? (
        <p className="muted empty">
          {status === 'ACTIVE'
            ? currentVisit ? 'No images for this consultation yet.' : 'No images for this patient yet.'
            : 'Nothing has been removed.'}
        </p>
      ) : (
        <ul className="image-list">
          {images.map((image) => {
            const visit = image.visitId ? visitById.get(image.visitId) : undefined;
            return (
              <ImageRow
                key={image.id}
                image={image}
                patientId={patientId}
                removed={status === 'DELETED'}
                signedVisit={visit?.status === 'SIGNED'}
                // Which consultation it belongs to only needs saying when
                // the page shows more than one.
                where={currentVisit ? undefined : visit ? `Consultation ${formatDate(visit.visitDate)}` : image.visitId ? 'Consultation' : 'Not linked to a consultation'}
                onChanged={(message) => {
                  say(message);
                  void load();
                }}
                onError={fail}
              />
            );
          })}
        </ul>
      )}
      {total > PAGE_SIZE && (
        <div className="row pager">
          <button type="button" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
          <span>Page {page} of {Math.ceil(total / PAGE_SIZE)}</span>
          <button type="button" disabled={page * PAGE_SIZE >= total} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      )}
    </>
  );
}

/* ------------------------------- Upload ---------------------------------- */

function UploadForm({
  patientId, visitId, appointmentId, walkInKey,
  onUploaded,
  onError,
}: {
  patientId: string;
  visitId?: string; appointmentId?: string; walkInKey?: string;
  onUploaded: (image: ClinicalImage) => void;
  onError: (message: string) => void;
}) {
  const [caption, setCaption] = useState('');
  const [busy, setBusy] = useState(false);
  const [chosen, setChosen] = useState<File>();
  const fileRef = useRef<HTMLInputElement>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const file = fileRef.current?.files?.[0];
    if (!file) {
      onError('Choose a photo or PDF to upload.');
      return;
    }

    setBusy(true);
    try {
      // Read on the device first: catches a cloud file the tablet cannot
      // reach, an unsupported type or a file over 20 MB with a clear message,
      // before anything is sent.
      const checked = await readUpload(file);
      if (!checked.ok) {
        onError(checked.message);
        return;
      }
      const image = await imageApi.upload({
        patientId, visitId, appointmentId, walkInKey,
        file: checked.blob,
        fileName: file.name,
        caption: caption.trim() || undefined,
      });
      setCaption('');
      setChosen(undefined);
      if (fileRef.current) fileRef.current.value = '';
      onUploaded(image);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Upload failed. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card image-upload" onSubmit={submit}>
      <h2>Add a photo or PDF</h2>

      <label htmlFor="image-file" className="first">File</label>
      <input id="image-file" type="file" accept={UPLOAD_ACCEPT} ref={fileRef} required
        onChange={e => setChosen(e.target.files?.[0])} />
      <p className="muted small hint">
        {chosen
          ? `${chosen.name} · ${formatBytes(chosen.size)}`
          : 'JPEG or PNG photos can be drawn on. PDFs (referrals, reports) open for reading. Up to 20 MB.'}
      </p>

      <label htmlFor="image-caption">Caption <span className="muted small">(optional)</span></label>
      <input
        id="image-caption"
        value={caption}
        onChange={(e) => setCaption(e.target.value)}
        maxLength={200}
        placeholder="e.g. Fundus OD, baseline"
      />

      <div className="row end">
        <button type="submit" className="primary" disabled={busy}>
          {busy ? 'Uploading...' : 'Upload'}
        </button>
      </div>
    </form>
  );
}

/* ------------------------------- One row --------------------------------- */

function ImageRow({
  image,
  patientId,
  removed,
  signedVisit,
  where,
  onChanged,
  onError,
}: {
  image: ClinicalImage;
  patientId: string;
  removed: boolean;
  signedVisit: boolean;
  where?: string;
  onChanged: (message: string) => void;
  onError: (message: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [caption, setCaption] = useState(image.caption ?? '');
  const [busy, setBusy] = useState(false);
  // Two steps rather than one, because an image a diagnosis was written
  // against should not leave the list on a stray tap.
  const [confirming, setConfirming] = useState(false);

  const context = { patientId, visitId: image.visitId || undefined };
  const drawable = IS_DRAWABLE(image.mimeType);
  const diagram = !!image.templateType;
  // A signed consultation's images, and removed ones, are read-only.
  const readOnly = removed || signedVisit;

  /**
   * A photo or diagram opens on the drawing screen, which shows the latest
   * saved drawing (and only lets it be changed while that is allowed). A PDF
   * opens in a new tab for reading. A removed image cannot be loaded on the
   * drawing screen, so it opens in a new tab with its latest drawing on top.
   */
  async function open() {
    if (!drawable) {
      window.open(imageApi.contentUrl(image.id, context), '_blank', 'noopener,noreferrer');
      return;
    }
    if (!removed) {
      go(imagesPath(patientId, image.visitId ?? undefined, image.id));
      return;
    }
    // Opened at the click, before the drawing is rendered, so it is not
    // blocked as a pop-up.
    const tab = window.open('', '_blank');
    try {
      const drawn = await imageWithLatestDrawing(image.id, context);
      const url = drawn ? URL.createObjectURL(drawn.blob) : imageApi.contentUrl(image.id, context);
      if (tab) {
        tab.opener = null;
        tab.location.href = url;
      } else {
        window.open(url, '_blank', 'noopener,noreferrer');
      }
      // The new tab has loaded it by then; free the memory.
      if (drawn) setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      tab?.close();
      onError(err instanceof Error ? err.message : 'Could not open the image.');
    }
  }

  async function saveCaption(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await imageApi.setCaption(image.id, context, caption.trim() || null);
      setEditing(false);
      onChanged('Caption saved.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not save the caption.');
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    try {
      await imageApi.remove(image.id, context);
      onChanged(`Removed ${image.caption || image.fileName}. It is still under Removed images.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not remove the image.');
      setConfirming(false);
    } finally {
      setBusy(false);
    }
  }

  async function startWalkIn() {
    setBusy(true);
    try {
      const visit = await clinicalApi.startVisit({ patientId, type: 'WALK_IN', walkInKey: image.walkInKey! });
      go(`/patients/${patientId}/visits/${visit.id}`);
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Could not start the walk-in visit.');
      setBusy(false);
    }
  }

  const kind = diagram ? 'Eye diagram' : drawable ? 'Photo' : 'PDF';
  const meta = [
    kind,
    // A diagram's file name and size are the system's, not the doctor's;
    // an uncaptioned file already shows its name as the title.
    diagram || !image.caption ? null : image.fileName,
    diagram ? null : formatBytes(image.sizeBytes),
    new Date(image.createdAt).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' }),
    where,
  ].filter(Boolean).join(' · ');

  return (
    <li className="card image-row">
      <div className="image-row-main">
        <strong>{image.caption || image.fileName}</strong>
        <p className="muted small">{meta}</p>
      </div>

      {editing ? (
        <form className="row image-row-actions" onSubmit={saveCaption}>
          <input
            aria-label={`Caption for ${image.fileName}`}
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            maxLength={200}
            autoFocus
          />
          <button type="submit" className="primary" disabled={busy}>
            Save
          </button>
          <button type="button" onClick={() => { setCaption(image.caption ?? ''); setEditing(false); }} disabled={busy}>
            Cancel
          </button>
        </form>
      ) : confirming ? (
        <div className="row image-row-actions" role="group" aria-label="Confirm removal">
          <span className="small">Remove this image? It moves to Removed images and stays in the record.</span>
          <button type="button" className="danger" onClick={() => void remove()} disabled={busy}>
            {busy ? 'Removing...' : 'Yes, remove'}
          </button>
          <button type="button" onClick={() => setConfirming(false)} disabled={busy}>
            Cancel
          </button>
        </div>
      ) : (
        <div className="row image-row-actions">
          {removed && <span className="badge">Removed</span>}
          {!removed && signedVisit && <span className="badge ok">Signed visit</span>}
          {!readOnly && !image.visitId && image.walkInKey && (
            <button type="button" disabled={busy} onClick={() => void startWalkIn()}
              title="Start a walk-in consultation with the photos uploaded together with this one">
              Start walk-in visit
            </button>
          )}
          <button type="button" className={readOnly ? undefined : 'primary'} onClick={() => void open()}
            title={drawable ? (readOnly ? 'View with the latest drawing' : 'View and draw') : 'Open the PDF in a new tab'}>
            {drawable && !readOnly ? 'Open and draw' : 'Open'}
          </button>
          {!readOnly && (
            <>
              <button type="button" onClick={() => setEditing(true)}>
                Edit caption
              </button>
              <button type="button" className="danger" onClick={() => setConfirming(true)}>
                Remove
              </button>
            </>
          )}
        </div>
      )}
    </li>
  );
}

/**
 * Reached from the sidebar, where no patient is chosen yet. Mirrors
 * MedicationsLanding: pick a patient and go straight to their images.
 */
export function ClinicalImagesLanding() {
  return (
    <>
      <h1>Clinical Images</h1>
      <p className="muted">Choose a patient to see their images and drawings.</p>
      <section className="card" style={{ maxWidth: 520 }}>
        <label htmlFor="image-patient">Patient</label>
        <PatientPicker id="image-patient" onChange={(p) => p && go(`/patients/${p.id}/images`)} />
      </section>
    </>
  );
}
