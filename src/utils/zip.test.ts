import test from 'node:test';
import assert from 'node:assert/strict';
import { buildZipBytes, createZipBlob, crc32, dataUrlToBytes } from './zip.ts';

test('createZipBlob preserves the exact ZIP bytes without a contiguous archive buffer', async () => {
  const date = new Date('2026-12-13T12:00:00.000Z');
  const entries = [
    { name: 'обложка.png', data: new Uint8Array([0, 1, 2, 3, 255]) },
    { name: 'project.json', data: new TextEncoder().encode('{"ok":true}') },
  ];
  const expected = buildZipBytes(entries, date);
  const blob = createZipBlob(entries, date);
  const actual = new Uint8Array(await blob.arrayBuffer());
  assert.equal(blob.type, 'application/zip');
  assert.equal(blob.size, expected.length);
  assert.deepEqual(actual, expected);
  assert.equal(new DataView(actual.buffer).getUint32(0, true), 0x04034b50);
});

test('ZIP creation supports empty archives and stable CRC32', async () => {
  const date = new Date('2026-12-13T12:00:00.000Z');
  const blob = createZipBlob([], date);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  assert.equal(blob.size, 22);
  assert.equal(new DataView(bytes.buffer).getUint32(0, true), 0x06054b50);
  assert.equal(crc32(new Uint8Array([49, 50, 51, 52, 53, 54, 55, 56, 57])), 0xcbf43926);
});

test('dataUrlToBytes decodes valid Base64 payloads and rejects missing payloads', () => {
  assert.deepEqual(dataUrlToBytes('data:application/octet-stream;base64,AQID'), new Uint8Array([1, 2, 3]));
  assert.equal(dataUrlToBytes('not-a-data-url').length, 0);
  assert.equal(dataUrlToBytes('data:image/png;base64,').length, 0);
});
