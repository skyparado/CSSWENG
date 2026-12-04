import { randomId } from '../randomId';
import { eyeTemplateLabels, type EyeTemplate } from '@clinic/schemas';
import { api } from '../api';
import { clinicalApi, fullName } from '../clinicalApi';
import { Crumbs } from './PatientParts';
import { imagesPath } from '../imageApi';
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { Arrow, Ellipse, Image as KonvaImage, Layer, Line, Stage, Text } from 'react-konva';
import type Konva from 'konva';
import {
  imageApi,
  type AnnotationData,
  type ClinicalImage,
  type ImageAnnotation,
  type Shape,
} from '../imageApi';
import {
  canRedo,
  canUndo,
  clampPan,
  clampZoom,
  ellipseFromCorners,
  emptyHistory,
  historyReducer,
  markLook,
  MAX_ZOOM,
  translate,
  withIds,
  withoutIds,
  zoomAround,
  type Drawn,
} from '../annotation';

/**
 * S09 drawing over a clinical image, with Konva.
 *
 * The original image is never touched. Each save is a new annotation layer with
 * the next version number, so a drawing can be reviewed against the one before
 * it and nothing is lost by correcting a mark.
 *
 * Marks are stored in the image's own pixel coordinates, not the screen's, so a
 * drawing made on the clinic tablet lines up when it is opened on a laptop, and
 * at any zoom.
 */

/** Widest the canvas is drawn, so a 4000px fundus photo still fits a screen. */
const MAX_DISPLAY_WIDTH = 900;

/** How long after stylus contact a touch is treated as a resting palm. */
const PALM_WINDOW_MS = 800;

/** A circle smaller than this (image pixels) was a tap, not a circle. */
const MIN_CIRCLE_RADIUS = 3;

/** Finger-sized hit area, in screen pixels, for picking a thin line. */
const HIT_SIZE = 24;

const COLORS = [
  { value: '#e23b3b', label: 'Red' },
  { value: '#f5a524', label: 'Amber' },
  { value: '#2f7d32', label: 'Green' },
  { value: '#1e5fb4', label: 'Blue' },
  { value: '#111111', label: 'Black' },
  { value: '#ffffff', label: 'White' },
];

type Tool = 'pen' | 'arrow' | 'circle' | 'text' | 'move' | 'erase';

const TOOLS: { value: Tool; label: string }[] = [
  { value: 'pen', label: 'Pen' },
  { value: 'arrow', label: 'Arrow' },
  { value: 'circle', label: 'Circle' },
  { value: 'text', label: 'Label' },
  { value: 'move', label: 'Move' },
  { value: 'erase', label: 'Erase' },
];

const ZOOM_HINT = 'Pinch with two fingers, or use the zoom buttons, to look closer.';

const SAVED_NOTICE_KEY = 'annotator-saved-notice';

const UNSAVED_WARNING = 'You have marks that are not saved. Leave without saving them?';

type Point = { x: number; y: number };

export default function ImageAnnotator({
  patientId,
  imageId, visitId, templateType,
}: {
  patientId: string;
  imageId: string;
  visitId?: string;
  templateType?: EyeTemplate;
}) {
  const [image, setImage] = useState<ClinicalImage | undefined>();
  const [bitmap, setBitmap] = useState<HTMLImageElement | null>(null);
  const [layers, setLayers] = useState<ImageAnnotation[]>([]);
  const [error, setError] = useState<string | null>(null);
  // A new diagram's first save reopens this screen under the image's own
  // address, so its confirmation is handed over through sessionStorage.
  const [notice, setNotice] = useState<string | null>(() => sessionStorage.getItem(SAVED_NOTICE_KEY));
  // Removed after render, not in the initializer, which React may run twice.
  useEffect(() => sessionStorage.removeItem(SAVED_NOTICE_KEY), []);
  const [busy, setBusy] = useState(false);
  const [patientName, setPatientName] = useState<string>();
  // A signed consultation's drawings can be looked at, not changed; the
  // server refuses the save, so the screen does not offer it.
  const [visitSigned, setVisitSigned] = useState(false);
  const readOnly = visitSigned;
  const [showMarks, setShowMarks] = useState(true);
  const canDraw = !readOnly && showMarks;

  const [tool, setTool] = useState<Tool>('pen');
  const [color, setColor] = useState(COLORS[0]!.value);
  const [strokeWidth, setStrokeWidth] = useState(4);
  const [fontSize, setFontSize] = useState(24);
  const [label, setLabel] = useState('');

  // Every change goes through here so it can be undone and redone.
  const [history, dispatch] = useReducer(historyReducer, emptyHistory);
  const shapes = history.present;
  // What is saved (or was opened). Anything else on the canvas is unsaved.
  const [baseline, setBaseline] = useState<Drawn[]>(emptyHistory.present);
  const dirty = shapes !== baseline;

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = shapes.find(shape => shape.id === selectedId);

  const [zoom, setZoom] = useState(1);
  const [rawPan, setPan] = useState<Point>({ x: 0, y: 0 });

  // Which saved layer the canvas was seeded from. Null means a blank layer on
  // top of whatever is saved.
  const [basedOn, setBasedOn] = useState<number | null>(null);

  const drawing = useRef(false);
  // The one pointer drawing the current stroke, so a second finger or a resting
  // palm cannot add points to it or start a stroke of its own.
  const activePointer = useRef<{ id: number; type: string } | null>(null);
  // Last time an Apple Pencil or other stylus touched the canvas.
  const lastPenAt = useRef(0);
  // Where the current circle's drag began, in image pixels.
  const circleStart = useRef<[number, number]>([0, 0]);
  // Whether this eraser pass has removed anything yet (its first removal is
  // the undo step; the rest join it).
  const erased = useRef(false);
  // Fingers on the canvas, and the pinch they are making, for zooming.
  const touches = useRef(new Map<number, Point>());
  const pinch = useRef<{ distance: number; mid: Point; zoom: number; pan: Point } | null>(null);
  // Whether editing the selected label's text has made its undo step yet.
  const editingLabel = useRef(false);

  const saving = useRef(false);
  const saveTouch = useRef<{ id: number; x: number; y: number } | null>(null);
  const savedOnTouch = useRef(false);
  const [commitKey] = useState(() => randomId());
  const container = useRef<HTMLDivElement>(null);
  const [availableWidth, setAvailableWidth] = useState(0);
  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setAvailableWidth(entry!.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  /* ----------------------------- Loading ---------------------------------- */

  /** Put these shapes on the canvas as the new saved starting point. */
  const open = useCallback((saved: readonly Shape[]) => {
    const drawn = withIds(saved, randomId);
    dispatch({ type: 'reset', shapes: drawn });
    setBaseline(drawn);
    setSelectedId(null);
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const context = { patientId, visitId };
        let url: string;
        if (templateType && visitId && imageId === 'new') {
          url = imageApi.templateUrl(templateType, context);
        } else {
          const [meta, saved] = await Promise.all([imageApi.get(imageId, context), imageApi.listAnnotations(imageId, context)]);
          if (cancelled) return;
          setImage(meta);
          setLayers(saved.items);
          const latest = saved.items[0];
          if (latest) {
            open(Array.isArray(latest.konvaData?.shapes) ? latest.konvaData.shapes : []);
            setBasedOn(latest.version);
          }
          url = imageApi.contentUrl(imageId, context);
        }
        const el = new window.Image();
        el.onload = () => {
          if (!cancelled) setBitmap(el);
        };
        el.onerror = () => {
          if (!cancelled) setError('The image could not be loaded from storage.');
        };
        el.src = url;
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not open this image.');
        }
      }
    }

    void load();
    api.patient(patientId).then(p => { if (!cancelled) setPatientName(fullName(p)); }, () => undefined);
    if (visitId) {
      clinicalApi.encounter(visitId).then(v => { if (!cancelled) setVisitSigned(v.status === 'SIGNED'); }, () => undefined);
    }
    return () => {
      cancelled = true;
    };
  }, [imageId, patientId, visitId, templateType, open]);

  /* --------------------------- Unsaved changes ---------------------------- */

  useEffect(() => {
    if (!dirty) return;
    // Closing the tab or reloading.
    const beforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    // Following an in-app link (the app routes by hash, which beforeunload
    // does not see).
    const linkClick = (e: MouseEvent) => {
      const link = (e.target as Element | null)?.closest?.('a[href^="#"]');
      if (link && !window.confirm(UNSAVED_WARNING)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('beforeunload', beforeUnload);
    document.addEventListener('click', linkClick, true);
    return () => {
      window.removeEventListener('beforeunload', beforeUnload);
      document.removeEventListener('click', linkClick, true);
    };
  }, [dirty]);

  /* ----------------------------- Geometry --------------------------------- */

  // `scale` fits the whole image on screen; `zoom` magnifies past that.
  const scale = bitmap ? Math.min(1, Math.min(MAX_DISPLAY_WIDTH, availableWidth) / bitmap.naturalWidth, 1200 / bitmap.naturalHeight) : 1;
  const view = {
    width: bitmap ? bitmap.naturalWidth * scale : 0,
    height: bitmap ? bitmap.naturalHeight * scale : 0,
  };
  const pan = clampPan(rawPan, view, zoom);
  const drawScale = scale * zoom;

  /** Pointer position in the image's own pixels, at any zoom. */
  function pointIn(stage: Konva.Stage | null): [number, number] | null {
    const pos = stage?.getRelativePointerPosition();
    if (!pos) return null;
    return [pos.x, pos.y];
  }

  /** Where a pointer is on the canvas, in screen pixels. */
  function canvasPoint(stage: Konva.Stage | null, evt: PointerEvent): Point {
    const box = stage?.container().getBoundingClientRect();
    return { x: evt.clientX - (box?.left ?? 0), y: evt.clientY - (box?.top ?? 0) };
  }

  function zoomTo(next: number, anchor: Point = { x: view.width / 2, y: view.height / 2 }) {
    const z = clampZoom(next);
    setPan(clampPan(zoomAround(pan, anchor, zoom, z), view, z));
    setZoom(z);
  }

  /* ----------------------------- Editing ---------------------------------- */

  function commit(next: (present: Drawn[]) => Drawn[]) {
    dispatch({ type: 'commit', shapes: next });
  }

  function remove(id: string) {
    commit(list => list.filter(shape => shape.id !== id));
    if (selectedId === id) setSelectedId(null);
  }

  /** Remove a mark under the eraser; one pass over many marks is one undo. */
  function eraseAt(id: string) {
    const without = (list: Drawn[]) => list.filter(shape => shape.id !== id);
    if (!erased.current) {
      erased.current = true;
      commit(without);
    } else {
      dispatch({ type: 'live', update: without });
    }
  }

  function editSelectedText(text: string) {
    const update = (list: Drawn[]) => list.map(shape => (shape.id === selectedId && shape.kind === 'text' ? { ...shape, text } : shape));
    if (!editingLabel.current) {
      editingLabel.current = true;
      commit(update);
    } else {
      dispatch({ type: 'live', update });
    }
  }

  useEffect(() => {
    editingLabel.current = false;
  }, [selectedId]);

  /* ----------------------------- Drawing ---------------------------------- */

  /** The mark a pointer landed on, if any. */
  function hitId(e: Konva.KonvaEventObject<PointerEvent>): string | null {
    const target = e.target;
    if (target === target.getStage()) return null;
    return target.id() || null;
  }

  function startPinch(stage: Konva.Stage | null) {
    const [a, b] = [...touches.current.values()];
    if (!a || !b) return;
    // Two fingers zoom; they do not also drag the view or a mark.
    if (stage?.isDragging()) stage.stopDrag();
    pinch.current = {
      distance: Math.hypot(a.x - b.x, a.y - b.y) || 1,
      mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      zoom,
      pan,
    };
  }

  function start(e: Konva.KonvaEventObject<PointerEvent>) {
    const evt = e.evt;
    const stage = e.target.getStage();
    const pen = evt.pointerType === 'pen';
    if (pen) {
      lastPenAt.current = Date.now();
      // A stylus always draws; it ends any pinch the hand had started.
      pinch.current = null;
    }
    // Palm rejection: a hand resting on the screen while writing with a stylus
    // arrives as touch. Ignore touch shortly after stylus use.
    else if (evt.pointerType === 'touch' && Date.now() - lastPenAt.current < PALM_WINDOW_MS) return;

    if (evt.pointerType === 'touch') {
      touches.current.set(evt.pointerId, canvasPoint(stage, evt));
      // A second finger means pinch to zoom, not a second mark. Drop the mark
      // the first finger just began.
      if (touches.current.size === 2 && !pinch.current) {
        if (drawing.current && activePointer.current?.type === 'touch') {
          if (tool !== 'erase') dispatch({ type: 'cancel' });
          drawing.current = false;
          activePointer.current = null;
        }
        startPinch(stage);
        return;
      }
      if (pinch.current) return;
    }

    // Looking only: a signed record, or the drawing hidden to see the photo.
    // Pinch zoom above still works.
    if (!canDraw) return;

    // Already drawing. A stylus taking over from a stroke that a palm started
    // replaces that stroke; any other second pointer is ignored.
    let replacePalmStroke = false;
    if (drawing.current && activePointer.current) {
      if (!(pen && activePointer.current.type === 'touch')) return;
      replacePalmStroke = true;
    }

    const at = pointIn(stage);
    if (!at) return;
    const hit = hitId(e);

    if (tool === 'move') {
      setSelectedId(hit);
      return;
    }

    if (tool === 'erase') {
      erased.current = false;
      drawing.current = true;
      activePointer.current = { id: evt.pointerId, type: evt.pointerType };
      if (hit) eraseAt(hit);
      return;
    }

    if (tool === 'text') {
      // Tapping a label picks it up, to edit or drag it.
      const hitShape = hit ? shapes.find(shape => shape.id === hit) : undefined;
      if (hitShape?.kind === 'text') {
        setSelectedId(hitShape.id);
        return;
      }
      const text = label.trim();
      if (!text) {
        setError('Type the label first, then tap where it goes.');
        return;
      }
      setError(null);
      const placed: Drawn = { id: randomId(), kind: 'text', x: at[0], y: at[1], text, color, fontSize };
      commit(list => [...list, placed]);
      setSelectedId(placed.id);
      return;
    }

    setSelectedId(null);
    drawing.current = true;
    activePointer.current = { id: evt.pointerId, type: evt.pointerType };
    circleStart.current = at;
    const id = randomId();
    const shape: Drawn =
      tool === 'pen'
        ? { id, kind: 'pen', points: [at[0], at[1], at[0], at[1]], color, width: strokeWidth }
        : tool === 'arrow'
          ? { id, kind: 'arrow', points: [at[0], at[1], at[0], at[1]], color, width: strokeWidth }
          : { id, kind: 'circle', x: at[0], y: at[1], radiusX: 0, radiusY: 0, color, width: strokeWidth };
    if (replacePalmStroke) dispatch({ type: 'live', update: prev => [...prev.slice(0, -1), shape] });
    else commit(list => [...list, shape]);
  }

  function move(e: Konva.KonvaEventObject<PointerEvent>) {
    const evt = e.evt;
    const stage = e.target.getStage();
    if (evt.pointerType === 'touch' && touches.current.has(evt.pointerId)) {
      touches.current.set(evt.pointerId, canvasPoint(stage, evt));
      const p = pinch.current;
      if (p) {
        const [a, b] = [...touches.current.values()];
        if (!a || !b) return;
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const z = clampZoom(p.zoom * (Math.hypot(a.x - b.x, a.y - b.y) / p.distance));
        const anchored = zoomAround(p.pan, p.mid, p.zoom, z);
        setZoom(z);
        setPan(clampPan({ x: anchored.x + mid.x - p.mid.x, y: anchored.y + mid.y - p.mid.y }, view, z));
        return;
      }
    }

    if (!drawing.current || evt.pointerId !== activePointer.current?.id) return;
    if (evt.pointerType === 'pen') lastPenAt.current = Date.now();

    if (tool === 'erase') {
      const pos = stage?.getPointerPosition();
      const id = pos ? stage?.getIntersection(pos)?.id() : undefined;
      if (id && shapes.some(shape => shape.id === id)) eraseAt(id);
      return;
    }

    const at = pointIn(stage);
    if (!at) return;
    // Read now: the update below may run after the next pointerdown moves it.
    const from = circleStart.current;

    dispatch({
      type: 'live',
      update: prev => {
        const last = prev[prev.length - 1];
        if (!last) return prev;
        const rest = prev.slice(0, -1);
        if (last.kind === 'pen') {
          return [...rest, { ...last, points: [...last.points, at[0], at[1]] }];
        }
        if (last.kind === 'arrow') {
          // An arrow is only ever start and end, so replace the end point.
          return [...rest, { ...last, points: [last.points[0]!, last.points[1]!, at[0], at[1]] }];
        }
        if (last.kind === 'circle') {
          return [...rest, { ...last, ...ellipseFromCorners(from, at) }];
        }
        return prev;
      },
    });
  }

  function end(e: Konva.KonvaEventObject<PointerEvent>) {
    const evt = e.evt;
    if (touches.current.delete(evt.pointerId) && pinch.current) {
      if (touches.current.size < 2) pinch.current = null;
      return;
    }
    // Lifting a palm or a second finger must not end the stylus stroke.
    if (activePointer.current && evt.pointerId !== activePointer.current.id) return;
    if (evt.pointerType === 'pen') lastPenAt.current = Date.now();
    if (drawing.current && tool === 'circle') {
      // A tap with the circle tool draws nothing.
      dispatch({
        type: 'cancel',
        when: list => {
          const last = list[list.length - 1];
          return last?.kind === 'circle' && Math.max(last.radiusX, last.radiusY) < MIN_CIRCLE_RADIUS;
        },
      });
    }
    drawing.current = false;
    activePointer.current = null;
  }

  function wheel(e: Konva.KonvaEventObject<WheelEvent>) {
    // Ctrl + wheel, which is also how a trackpad pinch arrives. A plain wheel
    // still scrolls the page.
    if (!e.evt.ctrlKey) return;
    e.evt.preventDefault();
    const anchor = e.target.getStage()?.getPointerPosition() ?? undefined;
    zoomTo(zoom * (e.evt.deltaY < 0 ? 1.15 : 1 / 1.15), anchor);
  }

  /* ----------------------------- Moving ----------------------------------- */

  function dragStart(e: Konva.KonvaEventObject<DragEvent>, id: string) {
    const evt = e.evt as unknown as PointerEvent | undefined;
    // A palm, or a finger during a pinch, must not drag a mark.
    if (
      (evt?.pointerType === 'touch' && Date.now() - lastPenAt.current < PALM_WINDOW_MS) ||
      pinch.current
    ) {
      e.target.stopDrag();
      return;
    }
    setSelectedId(id);
  }

  function dragEnd(e: Konva.KonvaEventObject<DragEvent>, shape: Drawn) {
    const node = e.target;
    // Lines are drawn from their points, so their node starts at 0,0; the
    // others are placed by x and y.
    const lineLike = shape.kind === 'pen' || shape.kind === 'arrow';
    const dx = node.x() - (lineLike ? 0 : shape.x);
    const dy = node.y() - (lineLike ? 0 : shape.y);
    if (lineLike) node.position({ x: 0, y: 0 });
    if (dx === 0 && dy === 0) return;
    commit(list => list.map(s => (s.id === shape.id ? translate(s, dx, dy) : s)));
  }

  /* ----------------------------- Actions ---------------------------------- */

  function undo() {
    dispatch({ type: 'undo' });
  }

  function redo() {
    dispatch({ type: 'redo' });
  }

  function clear() {
    commit(() => []);
    setSelectedId(null);
    setNotice('Cleared the canvas. Undo brings the marks back. Saving adds a new, empty version; earlier versions stay.');
  }

  /** Open a saved layer as the starting point. Saving still makes a new one. */
  function loadLayer(layer: ImageAnnotation) {
    if (dirty && !window.confirm(UNSAVED_WARNING)) return;
    const data = layer.konvaData;
    open(Array.isArray(data?.shapes) ? data.shapes : []);
    setBasedOn(layer.version);
    setNotice(readOnly ? `Showing version ${layer.version}.` : `Showing version ${layer.version}. Saving will add a new version.`);
  }

  async function save() {
    if (!bitmap || saving.current) return;
    if (!templateType && !layers.length && shapes.length === 0) {
      setError('Nothing drawn yet.');
      return;
    }
    saving.current = true;
    setBusy(true);
    setError(null);
    try {
      const saved = shapes;
      const data: AnnotationData = {
        schema: 1,
        width: bitmap.naturalWidth,
        height: bitmap.naturalHeight,
        // A label whose text was deleted is not a mark.
        shapes: withoutIds(saved).filter(shape => shape.kind !== 'text' || shape.text.trim() !== ''),
      };
      const context = { patientId, visitId };
      if (templateType) {
        const created = await imageApi.commit({ ...context, templateType, commitKey, konvaData: data });
        setBaseline(saved);
        sessionStorage.setItem(SAVED_NOTICE_KEY, 'Saved as version 1. The diagram is now in this consultation’s images.');
        window.location.replace('#' + imagesPath(patientId, visitId, created.id));
        return;
      }
      const layer = await imageApi.saveAnnotation(imageId, context, data);
      setLayers(previous => [layer, ...previous]);
      setBasedOn(layer.version);
      setBaseline(saved);
      setError(null);
      setNotice(`Saved as version ${layer.version}. The image itself is unchanged.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the drawing.');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  /* --------------------------- Keyboard ----------------------------------- */

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      // Typing in a text box keeps the browser's own undo and delete.
      if (target?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      // Nothing to undo or delete while the drawing is view-only or hidden.
      if (!canDraw) return;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (mod && key === 'z') {
        e.preventDefault();
        dispatch({ type: e.shiftKey ? 'redo' : 'undo' });
      } else if (mod && key === 'y') {
        e.preventDefault();
        dispatch({ type: 'redo' });
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
        e.preventDefault();
        dispatch({ type: 'commit', shapes: list => list.filter(shape => shape.id !== selectedId) });
        setSelectedId(null);
      } else if (e.key === 'Escape') {
        setSelectedId(null);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedId, canDraw]);

  /* ----------------------------- Render ----------------------------------- */

  const picking = tool === 'move' || tool === 'erase' || tool === 'text';
  const hitWidth = (width: number) => Math.max(width, HIT_SIZE / drawScale);
  const draggable = (shape: Drawn) => canDraw && (tool === 'move' || (tool === 'text' && shape.kind === 'text'));
  const highlight = (shape: Drawn) =>
    shape.id === selectedId
      ? {
          shadowEnabled: true, shadowColor: '#00b4ff', shadowBlur: 12, shadowOpacity: 1,
          // A shadow on both fill and stroke (labels, arrows) makes Konva draw
          // through a buffer canvas that fails here; glowing the fill is enough.
          shadowForStrokeEnabled: shape.kind === 'pen' || shape.kind === 'circle',
        }
      : { shadowEnabled: false };

  const hint =
    tool === 'move'
      ? 'Tap a mark to select it, then drag it or delete it.' + (zoom > 1 ? ' Drag the empty image to look around.' : '')
      : tool === 'erase'
        ? 'Tap or rub over a mark to remove it.'
        : tool === 'text'
          ? 'Type the text, then tap the image to place it. Tap a label to edit it, or drag it.'
          : tool === 'circle'
            ? 'Drag across the area to circle it.'
            : ZOOM_HINT;

  const title = templateType ? eyeTemplateLabels[templateType] : image?.caption || image?.fileName || 'Image';
  const consultation = visitId ? `#/patients/${patientId}/visits/${visitId}` : undefined;

  return (
    <>
      <Crumbs
        items={[
          { label: 'Patients', href: '#/patients' },
          { label: patientName ?? 'Patient', href: `#/patients/${patientId}` },
          ...(consultation ? [{ label: 'Consultation', href: consultation }] : []),
          { label: 'Clinical Images', href: '#' + imagesPath(patientId, visitId) },
          { label: readOnly ? 'View' : 'Draw' },
        ]}
      />

      <div className="row between annotate-head">
        <h1>{title}</h1>
        {consultation && (
          <a className="btn" href={consultation}>
            Back to consultation
          </a>
        )}
      </div>
      <p className="muted">
        {readOnly
          ? 'This consultation is signed, so the drawing can be viewed but not changed.'
          : 'Each save keeps a new version of the drawing. The original image is never changed.'}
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

      <div className="annotate-toolbar card">
        {!readOnly && <>
        <fieldset className="plain">
          <legend className="label">Tool</legend>
          <div className="seg" role="radiogroup" aria-label="Tool">
            {TOOLS.map((t) => (
              <button
                key={t.value}
                type="button"
                role="radio"
                aria-checked={tool === t.value}
                onClick={() => {
                  setTool(t.value);
                  if (t.value !== 'move' && t.value !== 'text') setSelectedId(null);
                }}
              >
                {t.label}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="plain">
          <legend className="label">Color</legend>
          <div className="pills" role="radiogroup" aria-label="Color">
            {COLORS.map((c) => (
              <button
                key={c.value}
                type="button"
                role="radio"
                aria-checked={color === c.value}
                aria-label={c.label}
                className="swatch"
                style={{ background: c.value }}
                onClick={() => setColor(c.value)}
              />
            ))}
          </div>
        </fieldset>

        {tool === 'text' ? (
          <fieldset className="plain">
            <legend className="label">
              Label size <span className="muted small">({fontSize})</span>
            </legend>
            <input
              type="range"
              min={12}
              max={120}
              step={2}
              value={fontSize}
              aria-label="Label size"
              onChange={(e) => setFontSize(Number(e.target.value))}
            />
          </fieldset>
        ) : (
          <fieldset className="plain">
            <legend className="label">
              Size <span className="muted small">({strokeWidth})</span>
            </legend>
            <input
              type="range"
              min={2}
              max={14}
              value={strokeWidth}
              aria-label="Stroke size"
              onChange={(e) => setStrokeWidth(Number(e.target.value))}
            />
          </fieldset>
        )}

        {tool === 'text' && (
          <fieldset className="plain grow">
            <legend className="label">New label text</legend>
            <input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              maxLength={60}
              placeholder="Type, then tap the image"
              aria-label="Label text"
            />
          </fieldset>
        )}

        {selected && (
          <fieldset className="plain grow">
            <legend className="label">Selected {selected.kind === 'text' ? 'label' : 'mark'}</legend>
            <div className="row">
              {selected.kind === 'text' && (
                <input
                  value={selected.text}
                  onChange={(e) => editSelectedText(e.target.value)}
                  onBlur={() => { editingLabel.current = false; }}
                  maxLength={60}
                  aria-label="Edit selected label"
                />
              )}
              <button type="button" onClick={() => remove(selected.id)}>
                Delete
              </button>
            </div>
          </fieldset>
        )}
        </>}

        <fieldset className="plain">
          <legend className="label">
            Zoom <span className="muted small">({Math.round(zoom * 100)}%)</span>
          </legend>
          <div className="row">
            <button type="button" aria-label="Zoom out" onClick={() => zoomTo(zoom / 1.5)} disabled={zoom <= 1}>
              −
            </button>
            <button type="button" aria-label="Zoom in" onClick={() => zoomTo(zoom * 1.5)} disabled={zoom >= MAX_ZOOM}>
              +
            </button>
            <button type="button" onClick={() => zoomTo(1)} disabled={zoom === 1}>
              Fit
            </button>
          </div>
        </fieldset>

        <fieldset className="plain">
          <legend className="label">View</legend>
          <label className="check toggle">
            <input type="checkbox" checked={showMarks} onChange={e => { setShowMarks(e.target.checked); setSelectedId(null); }} />
            Show drawing
          </label>
        </fieldset>

        {!readOnly && <div className="row end grow">
          <button type="button" onClick={undo} disabled={!canUndo(history)} title="Ctrl+Z">
            Undo
          </button>
          <button type="button" onClick={redo} disabled={!canRedo(history)} title="Ctrl+Shift+Z">
            Redo
          </button>
          <button type="button" onClick={clear} disabled={shapes.length === 0}>
            Clear
          </button>
          <button type="button" className="primary" disabled={busy || !bitmap}
            onPointerDown={e => {
              savedOnTouch.current = false;
              // Finger or stylus (Apple Pencil reports 'pen'); a mouse uses the click below.
              saveTouch.current = e.pointerType !== 'mouse' ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null;
            }}
            onPointerCancel={() => { saveTouch.current = null; }}
            onPointerUp={e => {
              const start = saveTouch.current;
              saveTouch.current = null;
              if (!start || start.id !== e.pointerId || Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) return;
              // Mobile Chrome can suppress the compatibility click immediately
              // after a canvas drag. Commit a stationary touch release once.
              savedOnTouch.current = true;
              void save();
            }}
            onClick={e => { if (e.detail === 0 || !savedOnTouch.current) void save(); }}
          >
            {busy ? 'Saving...' : 'Save drawing'}
          </button>
        </div>}
        <p className="muted small annotate-hint">
          {readOnly ? ZOOM_HINT : !showMarks ? 'The drawing is hidden. Turn on Show drawing to see or change it.' : hint}
          {dirty && <strong> Unsaved changes.</strong>}
        </p>
      </div>

      <div ref={container} className="drawing-area">
      {bitmap === null ? (
        <p className="muted">Loading image...</p>
      ) : (
        // touchAction none so drawing on the tablet does not scroll the page.
        // The annotate-canvas CSS also stops iPad Safari's long-press callout and text selection.
        <div className={'annotate-canvas tool-' + tool} style={{ touchAction: 'none' }}>
          <Stage
            width={view.width}
            height={view.height}
            scaleX={drawScale}
            scaleY={drawScale}
            x={pan.x}
            y={pan.y}
            draggable={(tool === 'move' || !canDraw) && zoom > 1}
            dragBoundFunc={pos => clampPan(pos, view, zoom)}
            onDragMove={e => { if (e.target === e.target.getStage()) setPan(e.target.position()); }}
            onDragEnd={e => { if (e.target === e.target.getStage()) setPan(e.target.position()); }}
            onPointerDown={start}
            onPointerMove={move}
            onPointerUp={end}
            onPointerLeave={end}
            onPointerCancel={end}
            onWheel={wheel}
          >
            <Layer listening={false}>
              <KonvaImage image={bitmap} />
            </Layer>
            <Layer listening={picking && canDraw} visible={showMarks}>
              {shapes.map((shape) => {
                const common = {
                  id: shape.id,
                  draggable: draggable(shape),
                  onDragStart: (e: Konva.KonvaEventObject<DragEvent>) => dragStart(e, shape.id),
                  onDragEnd: (e: Konva.KonvaEventObject<DragEvent>) => dragEnd(e, shape),
                  ...highlight(shape),
                };
                // How the mark looks comes from markLook, shared with the
                // Clinical Images "Open" view; hit areas are for picking it here.
                const look = markLook(shape);
                if (look.node === 'Line') {
                  return <Line key={shape.id} {...common} {...look.attrs} hitStrokeWidth={hitWidth(look.attrs.strokeWidth)} />;
                }
                if (look.node === 'Arrow') {
                  return <Arrow key={shape.id} {...common} {...look.attrs} hitStrokeWidth={hitWidth(look.attrs.strokeWidth)} />;
                }
                if (look.node === 'Ellipse') {
                  // Only the ring picks the mark, so a circle around a label
                  // does not hide the label from a tap.
                  return <Ellipse key={shape.id} {...common} {...look.attrs} hitStrokeWidth={hitWidth(look.attrs.strokeWidth)} />;
                }
                return <Text key={shape.id} {...common} {...look.attrs} />;
              })}
            </Layer>
          </Stage>
        </div>
      )}

      </div>
      <section className="card">
        <h2>Saved versions</h2>
        {layers.length === 0 ? (
          <p className="muted">No drawings saved for this image yet.</p>
        ) : (
          <ul className="layer-strip">
            {layers.map((layer) => (
              <li key={layer.id}>
                <button
                  type="button"
                  aria-pressed={basedOn === layer.version}
                  onClick={() => loadLayer(layer)}
                >
                  Version {layer.version}
                  <small className="muted">
                    {new Date(layer.createdAt).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' })}
                  </small>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
