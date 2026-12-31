import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

/**
 * Contract tests for media upload validation (src/lib/media-validation.ts):
 * 1. MAX_UPLOAD_BYTES is strictly 2 MB (2 * 1024 * 1024).
 * 2. detectImageFormat checks magic bytes for JPEG, PNG, and WebP.
 * 3. Rejects disguised SVG/HTML, truncated buffers (< 12 bytes), and arbitrary binary bytes.
 * 4. isSafeImageUrl accepts empty string and https:// URLs <= 500 chars, rejecting http://, javascript:, data:, and > 500 chars.
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sourcePath = path.resolve(__dirname, '../src/lib/media-validation.ts');
const sourceCode = fs.readFileSync(sourcePath, 'utf8');
const transpiled = ts.transpileModule(sourceCode, {
  compilerOptions: {
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText;

const dataUrl = `data:text/javascript;base64,${Buffer.from(transpiled, 'utf8').toString('base64')}`;
const { MAX_UPLOAD_BYTES, detectImageFormat, isSafeImageUrl } = await import(dataUrl);

// 1. Upload size limit
assert.equal(MAX_UPLOAD_BYTES, 2 * 1024 * 1024);

// 2. Valid magic-byte signatures
const validJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
assert.deepEqual(detectImageFormat(validJpeg), { mime: 'image/jpeg', ext: 'jpg' });

const validPng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
assert.deepEqual(detectImageFormat(validPng), { mime: 'image/png', ext: 'png' });

const validWebp = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, // RIFF
  0x24, 0x00, 0x00, 0x00, // size placeholder
  0x57, 0x45, 0x42, 0x50, // WEBP
]);
assert.deepEqual(detectImageFormat(validWebp), { mime: 'image/webp', ext: 'webp' });

// 3. Reject disguised / invalid payloads
const encoder = new TextEncoder();
const svgPayload = encoder.encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
assert.equal(detectImageFormat(svgPayload), null);

const htmlPayload = encoder.encode('<!DOCTYPE html><html><body>not an image</body></html>');
assert.equal(detectImageFormat(htmlPayload), null);

const shortBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
assert.equal(detectImageFormat(shortBytes), null);

const randomRiff = new Uint8Array([
  0x52, 0x49, 0x46, 0x46,
  0x24, 0x00, 0x00, 0x00,
  0x57, 0x41, 0x56, 0x45, // WAVE (not WEBP)
]);
assert.equal(detectImageFormat(randomRiff), null);

// 4. URL safety checks
assert.equal(isSafeImageUrl(''), true);
assert.equal(isSafeImageUrl('   '), true);
assert.equal(
  isSafeImageUrl('https://rtkcqbdtkjzmkloqaucc.supabase.co/storage/v1/object/public/rapuneo-media/products/u/a.webp'),
  true
);
assert.equal(isSafeImageUrl('http://example.com/photo.png'), false);
assert.equal(isSafeImageUrl('javascript:alert(1)'), false);
assert.equal(isSafeImageUrl('data:image/svg+xml;base64,PHN2Zz4='), false);
assert.equal(isSafeImageUrl('https://example.com/' + 'a'.repeat(500)), false);
assert.equal(isSafeImageUrl('not-a-url'), false);
assert.equal(isSafeImageUrl(null), false);
assert.equal(isSafeImageUrl(123), false);

console.log('ALL_MEDIA_VALIDATION_TESTS_PASSED');
