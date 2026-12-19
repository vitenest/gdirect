import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDriveUrl, downloadUrl, probe } from '../src/drive.js';

const ID = '15hGDLhsx8bLgLcIRD5DhYt5iBxnjNF1M';
const row = { kind: 'file', file_id: ID, resource_key: null };

test('reads every common Drive link shape', () => {
  for (const url of [
    `https://drive.google.com/file/d/${ID}/view?usp=sharing`,
    `https://drive.google.com/file/u/1/d/${ID}/view`,
    `drive.google.com/open?id=${ID}`,
    `https://drive.google.com/uc?export=download&id=${ID}`,
    `https://drive.usercontent.google.com/download?id=${ID}&export=download`,
    ` ${ID} `,
  ]) assert.deepEqual(parseDriveUrl(url), { kind: 'file', fileId: ID, resourceKey: null }, url);

  assert.equal(parseDriveUrl(`https://docs.google.com/document/d/${ID}/edit`).kind, 'document');
  assert.equal(parseDriveUrl(`https://docs.google.com/spreadsheets/d/${ID}/edit#gid=0`).kind, 'spreadsheets');
  assert.equal(parseDriveUrl(`https://drive.google.com/file/d/${ID}/view?resourcekey=0-abc_D`).resourceKey, '0-abc_D');
});

test('refuses links that are not a single Drive file', () => {
  for (const bad of ['', 'hello', 'https://example.com/file/d/' + ID, `https://drive.google.com.evil.com/file/d/${ID}`,
    `https://drive.google.com/drive/folders/${ID}`, 'https://drive.google.com/drive/my-drive']) {
    assert.throws(() => parseDriveUrl(bad), undefined, bad);
  }
});

test('builds download URLs that skip the scan page', () => {
  assert.match(downloadUrl(row), /confirm=t$/);
  assert.match(downloadUrl({ ...row, kind: 'document' }), /export\?format=docx$/);
});

const reply = (status, headers, body = '', url = '') => async () => Object.defineProperty(new Response(body, { status, headers }), 'url', { value: url });

test('reads the outcome of a probe', async () => {
  const name = Buffer.from('résumé.zip').toString('latin1');
  assert.deepEqual(await probe(row, reply(206, { 'content-disposition': `attachment; filename="${name}"`, 'content-range': 'bytes 0-0/1465602149' })),
    { status: 'ok', name: 'résumé.zip', size: 1465602149 });
  assert.equal((await probe(row, reply(200, {}, '<title>Google Drive - Quota exceeded</title>'))).status, 'quota');
  assert.equal((await probe(row, reply(404, {}))).status, 'not_found');
  assert.equal((await probe(row, reply(200, {}, 'Sign in', 'https://accounts.google.com/v3/signin'))).status, 'private');
  assert.equal((await probe(row, reply(429, {}))).status, 'unknown');
  assert.equal((await probe(row, async () => { throw new Error('offline'); })).status, 'unknown');
});
