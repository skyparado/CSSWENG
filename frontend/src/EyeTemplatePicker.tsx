import { useEffect, useState } from 'react';
import { eyeTemplateLabels, eyeTemplateTypes, type EyeTemplate } from '@clinic/schemas';
import { imageApi, imagesPath, type ClinicalImage } from './imageApi';
import { go } from './session';

/**
 * Pick one of the four blank eye diagrams to draw on, within an open visit.
 *
 * A diagram that already has a saved drawing in this visit reopens that
 * drawing. Choosing the same diagram used to start a fresh blank copy every
 * time, which looked as if the saved drawing had been lost. "Start another"
 * is still there for a second drawing of the same eye.
 *
 * beforeOpen: save the S07 draft first; returns false to stay put when the save failed.
 */
export default function EyeTemplatePicker({ patientId, visitId, beforeOpen }: { patientId: string; visitId: string; beforeOpen?: () => Promise<boolean> }) {
  const [type, setType] = useState<EyeTemplate>('anterior-od');
  const [saved, setSaved] = useState<Partial<Record<EyeTemplate, ClinicalImage>>>({});

  useEffect(() => {
    let active = true;
    imageApi.list(patientId, 'ACTIVE', visitId).then((res) => {
      if (!active) return;
      const latest: Partial<Record<EyeTemplate, ClinicalImage>> = {};
      // Newest first, so the first of each type is the one to reopen.
      for (const image of res.items) if (image.templateType && !latest[image.templateType]) latest[image.templateType] = image;
      setSaved(latest);
    }, () => undefined); // without the list, every choice simply opens a blank diagram
    return () => { active = false; };
  }, [patientId, visitId]);

  const existing = saved[type];
  const open = async (path: string) => {
    if (!beforeOpen || await beforeOpen()) go(path);
  };

  return <div className="row eye-template-picker">
    <label>Eye diagram
      <select value={type} onChange={e => setType(e.target.value as EyeTemplate)}>
        {eyeTemplateTypes.map(t => <option key={t} value={t}>{eyeTemplateLabels[t]}{saved[t] ? ' (drawing saved)' : ''}</option>)}
      </select>
    </label>
    {existing ? (
      <>
        <button type="button" className="primary" onClick={() => void open(imagesPath(patientId, visitId, existing.id))}>Open saved drawing</button>
        <button type="button" onClick={() => void open(imagesPath(patientId, visitId, 'new', type))}>Start another</button>
      </>
    ) : (
      <button type="button" className="primary" onClick={() => void open(imagesPath(patientId, visitId, 'new', type))}>Draw on diagram</button>
    )}
  </div>;
}
