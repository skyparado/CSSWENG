import { ALLOWED_IMAGE_MIME_TYPES, type AllowedImageMimeType } from '@clinic/schemas';
import { badRequest } from '../http.js';

/**
 * Decide what an uploaded file really is.
 *
 * Tablets do not always label a file the way a laptop does. Android's file
 * picker can hand over a PDF from Drive or Downloads as
 * `application/octet-stream`, and some scanner apps send `application/x-pdf`.
 * Refusing those by label alone made a good PDF fail, so a generic label is
 * settled by the file name and the file's own first bytes instead.
 *
 * A specific label for another format (WebP, GIF, SVG, HEIC, Word) is still
 * refused, and prepareUpload still checks that the bytes really are the
 * format chosen here.
 */
export const UNSUPPORTED_FILE = 'This file type can’t be added. Use a JPEG or PNG photo, or a PDF.';

const GENERIC = new Set(['', 'application/octet-stream', 'binary/octet-stream', 'application/x-download', 'application/download']);
const ALIASES: Record<string, AllowedImageMimeType> = {
  'image/jpg': 'image/jpeg',
  'image/pjpeg': 'image/jpeg',
  'application/x-pdf': 'application/pdf',
  'application/acrobat': 'application/pdf',
  'text/pdf': 'application/pdf',
};
const BY_EXTENSION: Record<string, AllowedImageMimeType> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  pdf: 'application/pdf',
};

/** The format the first bytes belong to, if it is one we keep. */
export function sniff(bytes: Buffer): AllowedImageMimeType | 'image/heic' | undefined {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'image/png';
  if (bytes.toString('ascii', 0, 5) === '%PDF-') return 'application/pdf';
  // iPhone and iPad camera photos: an ISO box starting "ftyp" with a HEIF brand.
  if (bytes.toString('ascii', 4, 8) === 'ftyp' && /^(heic|heix|hevc|heim|heis|mif1|msf1)$/.test(bytes.toString('ascii', 8, 12))) return 'image/heic';
  return undefined;
}

export function resolveFileType(declared: string, fileName: string, bytes: Buffer): AllowedImageMimeType {
  const label = (declared || '').toLowerCase().split(';')[0]!.trim();
  const content = sniff(bytes);
  if (content === 'image/heic' || label === 'image/heic' || label === 'image/heif') {
    throw badRequest('HEIC photos can’t be added. Save or export the photo as JPEG, then upload it again.');
  }
  const named = ALIASES[label] ?? ((ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(label) ? label as AllowedImageMimeType : undefined);
  if (named) return named;
  if (!GENERIC.has(label)) throw badRequest(UNSUPPORTED_FILE);
  // A generic label: the name and the contents have to agree.
  // A name with no extension at all (some Android providers) goes by contents.
  const dot = fileName.lastIndexOf('.');
  const byName = dot < 0 ? content : BY_EXTENSION[fileName.slice(dot + 1).toLowerCase()];
  if (!byName || content !== byName) throw badRequest(UNSUPPORTED_FILE);
  return byName;
}
