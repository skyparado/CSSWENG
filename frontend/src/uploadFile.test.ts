import { describe, expect, it } from 'vitest';
import { kindOf, readUpload, unsupportedMessage } from './uploadFile';

const bytes = (...b: number[]) => new Uint8Array(b);
const PNG = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13);
const JPEG = bytes(0xff, 0xd8, 0xff, 0xe0);
const PDF = new TextEncoder().encode('%PDF-1.7\n%âãÏÓ\n');

describe('kindOf', () => {
  it('reads the real type from the first bytes', () => {
    expect(kindOf(PNG)).toBe('image/png');
    expect(kindOf(JPEG)).toBe('image/jpeg');
    expect(kindOf(PDF)).toBe('application/pdf');
  });

  it('finds a PDF header after a few stray bytes', () => {
    expect(kindOf(new Uint8Array([0x0d, 0x0a, ...PDF]))).toBe('application/pdf');
  });

  it('returns null for other files', () => {
    expect(kindOf(new TextEncoder().encode('GIF89a'))).toBeNull();
    expect(kindOf(new Uint8Array())).toBeNull();
  });
});

describe('unsupportedMessage', () => {
  it('tells an iPad user how to avoid HEIC', () => {
    expect(unsupportedMessage('IMG_0001.HEIC', '')).toMatch(/Most Compatible/);
  });

  it('names the allowed types for anything else', () => {
    expect(unsupportedMessage('scan.gif', 'image/gif')).toBe('scan.gif cannot be uploaded. Choose a JPEG or PNG photo, or a PDF.');
  });
});

describe('readUpload', () => {
  it('sends an untyped PDF with its real type', async () => {
    const result = await readUpload(new File([PDF], 'referral.pdf', { type: 'application/octet-stream' }));
    expect(result.ok && result.kind).toBe('application/pdf');
    expect(result.ok && result.blob.type).toBe('application/pdf');
  });

  it('refuses an empty file with advice about cloud storage', async () => {
    const result = await readUpload(new File([], 'report.pdf', { type: 'application/pdf' }));
    expect(!result.ok && result.message).toMatch(/download it to the device/);
  });

  it('refuses a file it cannot read', async () => {
    const broken = new File([PDF], 'report.pdf');
    Object.defineProperty(broken, 'arrayBuffer', { value: () => Promise.reject(new Error('NotReadableError')) });
    const result = await readUpload(broken);
    expect(!result.ok && result.message).toMatch(/could not read report.pdf/);
  });

  it('refuses a file over 20 MB before reading it', async () => {
    const big = new File([PNG], 'fundus.png');
    Object.defineProperty(big, 'size', { value: 21 * 1024 * 1024 });
    const result = await readUpload(big);
    expect(!result.ok && result.message).toBe('fundus.png is 21.0 MB. The limit is 20 MB.');
  });
});
