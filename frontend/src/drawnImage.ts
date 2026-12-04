import Konva from 'konva';
import type { ImageContext } from '@clinic/schemas';
import { imageApi, type ImageAnnotation } from './imageApi';
import { markLook } from './annotation';

/**
 * The clinical image with its latest saved drawing on top, as a PNG.
 *
 * Drawings are stored as separate layers and the photo is never changed, so
 * the stored file alone shows none of the doctor's marks. This draws the
 * newest layer onto the photo at full size, using the same appearance as the
 * drawing screen (markLook). Returns null when the image has no drawing yet.
 */
export async function imageWithLatestDrawing(
  imageId: string,
  context: ImageContext,
): Promise<{ blob: Blob; version: number } | null> {
  const { items } = await imageApi.listAnnotations(imageId, context);
  const latest: ImageAnnotation | undefined = items[0];
  const shapes = Array.isArray(latest?.konvaData?.shapes) ? latest!.konvaData.shapes : [];
  if (!latest || shapes.length === 0) return null;

  const bitmap = await loadImage(imageApi.contentUrl(imageId, context));
  const stage = new Konva.Stage({
    container: document.createElement('div'),
    width: bitmap.naturalWidth,
    height: bitmap.naturalHeight,
  });
  try {
    const layer = new Konva.Layer({ listening: false });
    layer.add(new Konva.Image({ image: bitmap }));
    // Marks are saved in the photo's own pixels, so they go on unscaled.
    for (const shape of shapes) {
      const look = markLook(shape);
      layer.add(new Konva[look.node](look.attrs as never));
    }
    stage.add(layer);
    const blob = (await stage.toBlob({ mimeType: 'image/png', pixelRatio: 1 })) as Blob | null;
    if (!blob) throw new Error('Could not draw the image.');
    return { blob, version: latest.version };
  } finally {
    stage.destroy();
  }
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const el = new window.Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('The image could not be loaded from storage.'));
    el.src = url;
  });
}
