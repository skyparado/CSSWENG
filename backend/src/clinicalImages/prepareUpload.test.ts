import { describe, expect, it } from 'vitest';
import { PDFDocument } from '@cantoo/pdf-lib';
import { detectType, uploadType } from './prepareUpload.js';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16]);
const pdf = async () => Buffer.from(await (await PDFDocument.create()).save());

describe('detectType', () => {
  it('reads JPEG, PNG and PDF from their first bytes', async () => {
    expect(detectType(JPEG)).toBe('image/jpeg');
    expect(detectType(PNG)).toBe('image/png');
    expect(detectType(await pdf())).toBe('application/pdf');
  });

  it('finds a PDF header behind a few stray bytes, as readers do', async () => {
    expect(detectType(Buffer.concat([Buffer.from('\r\n'), await pdf()]))).toBe('application/pdf');
  });

  it('returns null for anything else', () => {
    expect(detectType(Buffer.from('GIF89a'))).toBeNull();
    expect(detectType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
    expect(detectType(Buffer.alloc(0))).toBeNull();
  });
});

describe('uploadType', () => {
  it('takes the type from the bytes when the tablet sent none', async () => {
    // Android file pickers send PDFs from Downloads or Drive untyped.
    expect(uploadType('application/octet-stream', await pdf())).toBe('application/pdf');
    expect(uploadType('', PNG)).toBe('image/png');
  });

  it('stores the real type when the label is a different allowed type', () => {
    expect(uploadType('image/jpeg', PNG)).toBe('image/png');
  });

  it('refuses a type the record does not take, whatever the bytes', () => {
    for (const label of ['image/gif', 'image/webp', 'image/svg+xml', 'text/plain']) {
      expect(() => uploadType(label, PNG)).toThrow(/unsupported image type/i);
    }
  });

  it('explains how to avoid HEIC on an iPad', () => {
    expect(() => uploadType('image/heic', PNG)).toThrow(/Most Compatible/);
  });

  it('refuses an untyped file that is not a JPEG, PNG or PDF', () => {
    expect(() => uploadType('application/octet-stream', Buffer.from('MZ program'))).toThrow(/unsupported image type/i);
  });
});
