import { randomId } from '../randomId';
import EyeTemplatePicker from '../EyeTemplatePicker';
import ImageThumb from '../ImageThumb';
import { api } from '../api';
import { clinicalApi, ENCOUNTER_LABEL, formatDate, type Encounter } from '../clinicalApi';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import PatientPicker from '../PatientPicker';
import { go, useLoad } from '../session';
import {
  IS_DRAWABLE,
  UPLOAD_ACCEPT,
  formatBytes,
  imageApi,
  imagesPath,
  readForUpload,
  type ClinicalImage,
  type ImageStatus,
} from '../imageApi';
import { Crumbs } from './PatientParts';

/**
 * S09 Clinical Images.
 *
 * Doctor only, the same as the endpoints behind it. JPEG and PNG photos and
 * the blank eye diagrams can be drawn on; a PDF is a referral or an outside
 * report, so it opens for reading rather than drawing.
 *
 * Images belong to the patient and, usually, to one consultation. Opened from a
 * consultation, the page shows that consultation's images and new uploads join
 * it. Opened from the chart, it shows every image the patient has.
 *
 * Nothing here deletes a file. "Remove" moves the image to Removed images and
 * the object stays in storage, because an image a diagnosis was written
 * against has to remain recoverable.
 */
const PAGE_SIZE = 100;

/** "Dec 3, 2026 · Follow-up · Draft" */
export function visitLabel(v: Pick<Encounter, 'visitDate' | 'type' | 'status'>) {
  return `${formatDate(v.visitDate)} · ${ENCOUNTER_LABEL[v.type]} · ${v.status === 'SIGNED' ? 'Signed' : 'Draft'}`;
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
  const patient = useLoad(() => api.patient(patientId), [patientId]);
  const [visits, setVisits] = useState<Encounter[] | undefined>();

  useEffect(() => {
    let active = true;
    clinicalApi.encounters(patientId).then(r => { if (active) setVisits(r.items); }, e => { if (active) { setVisits([]); setError(e.message); } });
    return () => { active = false; };
  }, [patientId]);

  const selected = visits?.find(v => visitId ? v.id === visitId : appointmentId && v.appointmentId === appointmentId);
  const currentVisit = visitId || selected?.id;
  const signed = selected?.status === 'SIGNED';
  const visitById = new Map((visits ?? []).map(v => [v.id, v]));

  const load = useCallback(async () => {
    setImages(undefined);
    try {
      const res = await imageApi.list(patientId, status, currentVisit, appointmentId, page);
      setTotal(res.total);
      setImages(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load images.');
      setImages([]);
    }
  }, [patientId, status, currentVisit, appointmentId, page]);

  useEffect(() => {
    void load();
  }, [load]);

  const showStatus = (next: ImageStatus) => {
    setPage(1);
    setNotice(null);
    setStatus(next);
  };

  const name = patient.data ? `${patient.data.firstName} ${patient.data.lastName}` : 'Patient';
  const destination = currentVisit
    ? 'New files are added to this consultation.'
    : appointmentId
      ? 'New files are kept with this appointment and join its consultation when it starts.'
      : 'New files are kept in the patient’s images, not linked to a consultation.';

  return (
    <>
      <Crumbs items={[
        { label: 'Patients', href: '#/patients' },
        { label: name, href: `#/patients/${patientId}` },
        ...(currentVisit ? [{ label: 'Consultation', href: `#/patients/${patientId}/visits/${currentVisit}` }] : []),
        { label: 'Clinical Images' },
      ]} />
      <h1>Clinical Images</h1>
      <p className="muted">
        Photos, eye diagrams and outside reports. A drawing is saved as a new version on top of the
        original, which is never changed.
      </p>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}

      <section className="card image-context" aria-label="Which images">
        <div className="grow">
          <label htmlFor="image-visit">Show images from</label>
          <select id="image-visit" value={currentVisit || ''} disabled={visits === undefined}
            onChange={e => go(imagesPath(patientId, e.target.value || undefined))}>
            <option value="">{appointmentId && !currentVisit ? 'This appointment' : 'All consultations'}</option>
            {(visits ?? []).map(v => <option key={v.id} value={v.id}>Consultation · {visitLabel(v)}</option>)}
          </select>
          <p className="muted small">
            {currentVisit
              ? signed
                ? 'This consultation is signed, so its images can be viewed but not changed.'
                : 'Showing this consultation’s images only.'
              : 'Showing every image for this patient. Choose a consultation to see only its images.'}
          </p>
        </div>
        {currentVisit && (
          <a className="btn" href={`#/patients/${patientId}/visits/${currentVisit}`}>Back to consultation</a>
        )}
      </section>

      {status === 'ACTIVE' && !signed && (
        <section className="card image-add" aria-label="Add">
          <UploadForm
            visitId={currentVisit} appointmentId={currentVisit ? undefined : appointmentId}
            walkInKey={currentVisit || appointmentId ? undefined : walkInKey}
            patientId={patientId}
            destination={destination}
            onUploaded={(image) => {
              setError(null);
              setNotice(`Added ${image.fileName}.`);
              void load();
            }}
            onError={(message) => { setNotice(null); setError(message); }}
          />
          <div className="image-add-diagram">
            <h2>Draw on an eye diagram</h2>
            {selected?.status === 'OPEN' ? (
              <EyeTemplatePicker patientId={patientId} visitId={selected.id} />
            ) : (
              <p className="muted small">
                Eye diagrams belong to a consultation. Choose an open (draft) consultation above, or start one
                with “+ New Note” on the patient’s chart.
              </p>
            )}
          </div>
        </section>
      )}

      <div className="row between image-list-head">
        <h2>{status === 'ACTIVE' ? 'Images' : 'Removed images'} {images && <span className="muted small">({total})</span>}</h2>
        {status === 'DELETED' && (
          <button type="button" onClick={() => showStatus('ACTIVE')}>Back to images</button>
        )}
      </div>
      {status === 'DELETED' && (
        <p className="muted small">Removed images stay in the record and can still be opened, but not changed.</p>
      )}

      {images === undefined ? (
        <p className="muted">Loading images…</p>
      ) : images.length === 0 ? (
        <p className="muted">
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
                visit={visit}
                showVisit={!currentVisit}
                removed={status === 'DELETED'}
                locked={visit?.status === 'SIGNED'}
                onChanged={(message) => {
                  setError(null);
                  setNotice(message);
                  void load();
                }}
                onError={(message) => { setNotice(null); setError(message); }}
              />
            );
          })}
        </ul>
      )}
      {total > PAGE_SIZE && <div className="row"><button disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
        <span>Page {page} of {Math.ceil(total / PAGE_SIZE)}</span><button disabled={page * PAGE_SIZE >= total} onClick={() => setPage(page + 1)}>Next</button></div>}

      {status === 'ACTIVE' && (
        <p className="image-removed-link">
          <button type="button" className="link" onClick={() => showStatus('DELETED')}>View removed images</button>
        </p>
      )}
    </>
  );
}

/* ------------------------------- Upload ---------------------------------- */

function UploadForm({
  patientId, visitId, appointmentId, walkInKey, destination,
  onUploaded,
  onError,
}: {
  patientId: string;
  visitId?: string; appointmentId?: string; walkInKey?: string;
  destination: string;
  onUploaded: (image: ClinicalImage) => void;
  onError: (message: string) => void;
}) {
  const [caption, setCaption] = useState('');
  const [chosen, setChosen] = useState<File | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  async function choose(file: File | undefined) {
    setProblem(null);
    setChosen(file ?? null);
    if (!file) return;
    // Check on the device first, so a wrong or unreadable file is explained
    // before anything is sent.
    try {
      await readForUpload(file);
    } catch (err) {
      setProblem(err instanceof Error ? err.message : 'This file can’t be added.');
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!chosen) {
      setProblem('Choose a file first.');
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const image = await imageApi.upload({
        patientId, visitId, appointmentId, walkInKey,
        file: chosen,
        caption: caption.trim() || undefined,
      });
      setCaption('');
      setChosen(null);
      if (fileRef.current) fileRef.current.value = '';
      onUploaded(image);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Upload failed.';
      setProblem(message);
      onError(`Could not add the file. ${message}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="image-upload" onSubmit={submit} noValidate>
      <h2>Add a photo or PDF</h2>
      <p className="muted small">{destination}</p>

      <label htmlFor="image-file">File</label>
      <input id="image-file" type="file" accept={UPLOAD_ACCEPT} ref={fileRef}
        aria-describedby="image-file-help" aria-invalid={Boolean(problem)}
        onChange={(e) => void choose(e.target.files?.[0])} />
      <p id="image-file-help" className={problem ? 'error small' : 'muted small'} role={problem ? 'alert' : undefined}>
        {problem ?? (chosen
          ? `${chosen.name} · ${formatBytes(chosen.size)}`
          : 'JPEG or PNG photo, or a PDF report. Up to 20 MB.')}
      </p>

      <label htmlFor="image-caption">Caption <span className="muted small">(optional)</span></label>
      <input
        id="image-caption"
        value={caption}
        onChange={(e) => setCaption(e.target.value)}
        maxLength={200}
        placeholder="e.g. Fundus OD, baseline"
      />

      <div className="row">
        <button type="submit" className="primary" disabled={busy || !chosen || Boolean(problem)}>
          {busy ? 'Uploading…' : 'Upload'}
        </button>
      </div>
    </form>
  );
}

/* ------------------------------- One row --------------------------------- */

function ImageRow({
  image,
  patientId,
  visit,
  showVisit,
  removed,
  locked,
  onChanged,
  onError,
}: {
  image: ClinicalImage;
  patientId: string;
  visit?: Encounter;
  showVisit: boolean;
  removed: boolean;
  locked: boolean;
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
  const canChange = !removed && !locked;
  const versions = image.drawingVersions ?? 0;

  function openPdf() {
    window.open(imageApi.contentUrl(image.id, context), '_blank', 'noopener,noreferrer');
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
      onChanged(`Removed ${image.caption || image.fileName}. It is kept under “View removed images”.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not remove the image.');
      setBusy(false);
    }
  }

  async function startWalkIn() {
    setBusy(true);
    try {
      const started = await clinicalApi.startVisit({ patientId, type: 'WALK_IN', walkInKey: image.walkInKey! });
      go(`/patients/${patientId}/visits/${started.id}`);
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Could not start the walk-in visit.');
      setBusy(false);
    }
  }

  const kind = image.templateType ? 'Eye diagram' : drawable ? 'Photo' : 'PDF report';
  const details = [
    kind,
    drawable && versions > 0 ? `Drawing saved (version ${versions})` : drawable && image.templateType ? 'No drawing yet' : null,
    image.templateType ? null : formatBytes(image.sizeBytes),
    `Added ${new Date(image.createdAt).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' })}`,
  ].filter(Boolean).join(' · ');
  const title = image.caption || image.fileName;
  const openLabel = locked ? 'View drawing' : versions > 0 ? 'Open drawing' : 'Open and draw';

  return (
    <li className="card image-row">
      <ImageThumb image={image} patientId={patientId} />
      <div className="image-row-main">
        <strong className="image-title">{title}</strong>
        <p className="muted small">{details}</p>
        <p className="image-tags">
          {showVisit && (visit
            ? <span className="badge">Consultation · {visitLabel(visit)}</span>
            : <span className="badge">{image.appointmentId ? 'Appointment, before the visit' : 'Not linked to a consultation'}</span>)}
          {removed && <span className="badge bad">Removed</span>}
          {!removed && locked && <span className="badge ok">Signed · view only</span>}
        </p>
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
            Save caption
          </button>
          <button type="button" onClick={() => { setCaption(image.caption ?? ''); setEditing(false); }} disabled={busy}>
            Cancel
          </button>
        </form>
      ) : confirming ? (
        <div className="image-row-actions image-confirm" role="group" aria-label="Confirm removal">
          <p className="small">
            Remove <strong>{title}</strong>? It moves to Removed images and stays in the record, but can no longer be changed.
          </p>
          <div className="row">
            <button type="button" className="danger" onClick={() => void remove()} disabled={busy}>
              {busy ? 'Removing…' : 'Yes, remove'}
            </button>
            <button type="button" onClick={() => setConfirming(false)} disabled={busy}>
              Keep it
            </button>
          </div>
        </div>
      ) : (
        <div className="row image-row-actions">
          {drawable && !removed ? (
            <button
              type="button"
              className="primary"
              onClick={() => go(imagesPath(patientId, image.visitId ?? undefined, image.id))}
            >
              {openLabel}
            </button>
          ) : (
            // A removed image keeps its file, but its drawings are no longer
            // shown or changed, so only the original opens.
            <button type="button" className="primary" onClick={openPdf}>
              {drawable ? 'View original' : 'Open PDF'}
            </button>
          )}
          {canChange && (
            <>
              <button type="button" onClick={() => setEditing(true)}>
                Edit caption
              </button>
              <button type="button" className="danger" onClick={() => setConfirming(true)}>
                Remove
              </button>
            </>
          )}
          {canChange && !image.visitId && !image.appointmentId && image.walkInKey && (
            <button type="button" disabled={busy} onClick={() => void startWalkIn()}>
              Start walk-in visit with this
            </button>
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
