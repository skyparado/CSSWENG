/**
 * Checks a clinical image upload on the device, before it is sent.
 *
 * Tablets were the trouble here. An Android or iPad file picker can hand over
 * a PDF from Drive or iCloud that is not on the device yet, or label a file
 * application/octet-stream, and the browser then fails the whole request with
 * a bare "Failed to fetch". Reading the file first turns that into a message
 * that says what to do, and the upload is sent with its real type.
 */

export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

/** For the file input. Extensions too, for pickers that only know the name. */
export const UPLOAD_ACCEPT = 'image/jpeg,image/png,application/pdf,.jpg,.jpeg,.png,.pdf';

export type UploadKind = 'image/jpeg' | 'image/png' | 'application/pdf';

/** The file's real type from its first bytes, or null. Mirrors the server's check. */
export function kindOf(bytes: Uint8Array): UploadKind | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (png.every((b, i) => bytes[i] === b)) return 'image/png';
  // "%PDF-" within the first kilobyte, where PDF readers look for it.
  const head = bytes.subarray(0, 1024);
  for (let i = 0; i + 4 < head.length; i++) {
    if (head[i] === 0x25 && head[i + 1] === 0x50 && head[i + 2] === 0x44 && head[i + 3] === 0x46 && head[i + 4] === 0x2d) {
      return 'application/pdf';
    }
  }
  return null;
}

/** Why a file of this name and declared type cannot be uploaded. */
export function unsupportedMessage(name: string, type: string): string {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  if (type === 'image/heic' || type === 'image/heif' || ext === 'heic' || ext === 'heif') {
    return `${name} is a HEIC photo, which cannot be uploaded. On iPad, set Settings › Camera › Formats to "Most Compatible", or share the photo as a JPEG.`;
  }
  return `${name} cannot be uploaded. Choose a JPEG or PNG photo, or a PDF.`;
}

export function formatMB(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Reads the chosen file and returns it ready to send, or a message for the
 * doctor. Never throws.
 */
export async function readUpload(file: File): Promise<{ ok: true; blob: Blob; kind: UploadKind } | { ok: false; message: string }> {
  if (file.size > MAX_UPLOAD_BYTES) {
    return { ok: false, message: `${file.name} is ${formatMB(file.size)}. The limit is 20 MB.` };
  }
  let buffer: ArrayBuffer;
  try {
    buffer = await file.arrayBuffer();
  } catch {
    return {
      ok: false,
      message: `The tablet could not read ${file.name}. If it is stored in Google Drive or iCloud, download it to the device first, then choose it again.`,
    };
  }
  const bytes = new Uint8Array(buffer);
  if (bytes.length === 0) {
    return { ok: false, message: `${file.name} is empty. If it is stored in Google Drive or iCloud, download it to the device first.` };
  }
  const kind = kindOf(bytes);
  if (!kind) return { ok: false, message: unsupportedMessage(file.name, file.type) };
  // Sent from memory with its real type, so the request no longer depends on
  // the picker still being able to reach the original file.
  return { ok: true, blob: new Blob([buffer], { type: kind }), kind };
}
