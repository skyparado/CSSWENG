import { describe, expect, it } from 'vitest';
import { resolveFileType, sniff } from './fileType.js';

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]);
const PDF = Buffer.from('%PDF-1.7\n');
const HEIC = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic'), Buffer.alloc(8)]);

describe('sniff', () => {
  it.each([[PNG, 'image/png'], [JPEG, 'image/jpeg'], [PDF, 'application/pdf'], [HEIC, 'image/heic']])('recognises %#', (bytes, type) => {
    expect(sniff(bytes)).toBe(type);
  });
  it('returns undefined for anything else', () => {
    expect(sniff(Buffer.from('PK\u0003\u0004'))).toBeUndefined();
  });
});

describe('resolveFileType', () => {
  it('keeps a specific supported label', () => {
    expect(resolveFileType('application/pdf', 'a.pdf', PDF)).toBe('application/pdf');
    expect(resolveFileType('image/jpg', 'a.jpg', JPEG)).toBe('image/jpeg');
    expect(resolveFileType('application/x-pdf', 'a.pdf', PDF)).toBe('application/pdf');
  });
  it('settles a generic label by the name and the contents', () => {
    expect(resolveFileType('application/octet-stream', 'referral.PDF', PDF)).toBe('application/pdf');
    expect(resolveFileType('', 'fundus.png', PNG)).toBe('image/png');
    expect(resolveFileType('application/octet-stream', 'scan', PDF)).toBe('application/pdf');
  });
  it('refuses a generic label when the name and contents disagree', () => {
    expect(() => resolveFileType('application/octet-stream', 'x.exe', PNG)).toThrow(/JPEG or PNG/);
    expect(() => resolveFileType('application/octet-stream', 'a.pdf', PNG)).toThrow(/JPEG or PNG/);
    expect(() => resolveFileType('application/octet-stream', 'notes.docx', Buffer.from('PK'))).toThrow(/JPEG or PNG/);
  });
  it('refuses other specific formats and explains HEIC', () => {
    expect(() => resolveFileType('image/webp', 'a.webp', PNG)).toThrow(/JPEG or PNG/);
    expect(() => resolveFileType('image/heic', 'a.heic', HEIC)).toThrow(/HEIC/);
    expect(() => resolveFileType('application/octet-stream', 'a.jpg', HEIC)).toThrow(/HEIC/);
  });
});
