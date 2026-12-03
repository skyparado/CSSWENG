import { useEffect, useRef, useState } from 'react';
import { IS_DRAWABLE, imageApi, type AnnotationData, type ClinicalImage, type Shape } from './imageApi';
import { outlineFor } from './annotation';

/**
 * A small preview of a clinical image with its latest drawing on top.
 *
 * The stored file is the untouched original (for an eye diagram, the blank
 * template), so showing it alone made a saved drawing look lost. The marks are
 * replayed here as SVG from the latest saved version, in the image's own pixel
 * coordinates, so the preview matches what the drawing screen shows.
 *
 * The drawing is fetched only once the preview scrolls into view.
 */
export default function ImageThumb({ image, patientId }: { image: ClinicalImage; patientId: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [drawing, setDrawing] = useState<AnnotationData | null>(null);
  const [broken, setBroken] = useState(false);
  const context = { patientId, visitId: image.visitId || undefined };
  const drawable = IS_DRAWABLE(image.mimeType);
  const hasDrawing = drawable && image.status === 'ACTIVE' && (image.drawingVersions ?? 1) > 0;

  useEffect(() => {
    const element = box.current;
    if (!element || visible) return;
    if (typeof IntersectionObserver === 'undefined') return setVisible(true);
    const observer = new IntersectionObserver(([entry]) => { if (entry?.isIntersecting) setVisible(true); }, { rootMargin: '200px' });
    observer.observe(element);
    return () => observer.disconnect();
  }, [visible]);

  useEffect(() => {
    if (!visible || !hasDrawing) return;
    let active = true;
    imageApi.latestAnnotation(image.id, context).then(
      (layer) => { if (active) setDrawing(layer?.konvaData ?? null); },
      () => undefined, // the preview just shows the original
    );
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, hasDrawing, image.id, image.drawingVersions]);

  if (!drawable) {
    return <div ref={box} className="thumb thumb-file" aria-hidden><span>PDF</span></div>;
  }
  return (
    <div ref={box} className="thumb" aria-hidden>
      {visible && !broken && <img src={imageApi.contentUrl(image.id, context)} alt="" loading="lazy" onError={() => setBroken(true)} />}
      {broken && <span className="muted small">No preview</span>}
      {drawing && Array.isArray(drawing.shapes) && drawing.width > 0 && drawing.height > 0 && (
        <svg viewBox={`0 0 ${drawing.width} ${drawing.height}`} preserveAspectRatio="xMidYMid meet">
          {drawing.shapes.map((shape, i) => <ShapeSvg key={i} shape={shape} />)}
        </svg>
      )}
    </div>
  );
}

function ShapeSvg({ shape }: { shape: Shape }) {
  if (shape.kind === 'pen') {
    return <polyline points={shape.points.join(' ')} fill="none" stroke={shape.color} strokeWidth={shape.width} strokeLinecap="round" strokeLinejoin="round" />;
  }
  if (shape.kind === 'arrow') {
    const [x1 = 0, y1 = 0, x2 = 0, y2 = 0] = shape.points;
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const size = shape.width * 3;
    const head = [
      [x2, y2],
      [x2 - size * Math.cos(angle - Math.PI / 6), y2 - size * Math.sin(angle - Math.PI / 6)],
      [x2 - size * Math.cos(angle + Math.PI / 6), y2 - size * Math.sin(angle + Math.PI / 6)],
    ].map((p) => p.join(',')).join(' ');
    return (
      <g stroke={shape.color} fill={shape.color} strokeWidth={shape.width}>
        <line x1={x1} y1={y1} x2={x2} y2={y2} />
        <polygon points={head} />
      </g>
    );
  }
  if (shape.kind === 'circle') {
    return <ellipse cx={shape.x} cy={shape.y} rx={shape.radiusX} ry={shape.radiusY} fill="none" stroke={shape.color} strokeWidth={shape.width} />;
  }
  return (
    <text x={shape.x} y={shape.y} dominantBaseline="hanging" fontSize={shape.fontSize} fontWeight="bold" fill={shape.color}
      stroke={outlineFor(shape.color)} strokeWidth={Math.max(1, shape.fontSize / 10)} paintOrder="stroke">
      {shape.text}
    </text>
  );
}
