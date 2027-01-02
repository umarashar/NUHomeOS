// Every version must come with its patch note.
import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { VERSION } from './version.js';

test('CHANGELOG.md has a section for this version, at the top', () => {
  const first = /^## v(\d+) \(/m.exec(readFileSync(new URL('./CHANGELOG.md', import.meta.url), 'utf8'));
  assert.equal(Number(first?.[1]), VERSION, `add "## v${VERSION} (date)" to the top of CHANGELOG.md`);
});
