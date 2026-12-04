import { useState } from 'react';
import { eyeTemplateLabels, eyeTemplateTypes, type EyeTemplate } from '@clinic/schemas';
import { imagesPath } from './imageApi';
import { go } from './session';

/**
 * Pick a blank eye diagram and open it for drawing. Nothing is stored until
 * the drawing is saved, so trying a diagram and backing out leaves no trace.
 *
 * beforeOpen: save the S07 draft first; returns false to stay put when the save failed.
 */
export default function EyeTemplatePicker({ patientId, visitId, beforeOpen }: { patientId: string; visitId: string; beforeOpen?: () => Promise<boolean> }) {
  const [type, setType] = useState<EyeTemplate>('anterior-od');
  const [opening, setOpening] = useState(false);
  return <div className="row eye-template-picker">
    <label>Eye diagram
      <select value={type} onChange={e => setType(e.target.value as EyeTemplate)}>
        {eyeTemplateTypes.map(t => <option key={t} value={t}>{eyeTemplateLabels[t]}</option>)}
      </select>
    </label>
    <button type="button" disabled={opening} onClick={async () => {
      setOpening(true);
      if (!beforeOpen || await beforeOpen()) go(imagesPath(patientId, visitId, 'new', type));
      else setOpening(false);
    }}>Draw on diagram</button>
  </div>;
}
