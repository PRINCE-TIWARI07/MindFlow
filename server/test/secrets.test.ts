/**
 * Secrets never reach the frontend.
 *
 * The provider credentials live on the backend only. This test scans the
 * frontend sources — and the production bundle when one has been built — for
 * anything that would leak them.
 */

import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '../..');
const WEB_SRC = path.join(ROOT, 'web/src');
const WEB_DIST = path.join(ROOT, 'web/dist');

const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.css', '.html', '.json']);
const BUNDLE_EXTENSIONS = new Set(['.js', '.css', '.html']);

/** Names that must never appear in frontend code or a frontend bundle. */
const FORBIDDEN = [
  'SPOTIFY_CLIENT_SECRET',
  'SPOTIFY_CLIENT_ID',
  'client_secret',
  'MOODFLOW_DATA_DIR',
  'process.env',
];

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry.startsWith('.')) continue;
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

function scan(dir: string, extensions: Set<string>): { file: string; needle: string }[] {
  const findings: { file: string; needle: string }[] = [];
  for (const file of walk(dir)) {
    if (!extensions.has(path.extname(file))) continue;
    const text = readFileSync(file, 'utf8');
    for (const needle of FORBIDDEN) {
      if (text.includes(needle)) {
        findings.push({ file: path.relative(ROOT, file), needle });
      }
    }
  }
  return findings;
}

describe('frontend secrets', () => {
  it('never references provider credentials in the frontend sources', () => {
    const findings = scan(WEB_SRC, SOURCE_EXTENSIONS);
    assert.deepEqual(
      findings,
      [],
      `Credentials leaked into the frontend:\n${findings
        .map((f) => `  ${f.file} contains ${f.needle}`)
        .join('\n')}`,
    );
  });

  it('never references provider credentials in the production bundle', () => {
    // The bundle only exists after `npm run build`; skip until then.
    if (!existsSync(WEB_DIST)) return;
    const findings = scan(WEB_DIST, BUNDLE_EXTENSIONS);
    assert.deepEqual(
      findings,
      [],
      `Credentials leaked into the bundle:\n${findings
        .map((f) => `  ${f.file} contains ${f.needle}`)
        .join('\n')}`,
    );
  });
});
