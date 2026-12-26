'use strict';

// The self-hosted Firefox build must only ever update to this fork's releases.
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

const ROOT = path.join(__dirname, '..');
const MANIFEST = 'platform/firefox_selfhosted/manifest.json';
const FEED = '.updates/ff/updates.json';
const TOOL = 'tools/build_ff_update_manifest.py';
const RELEASES = 'https://github.com/Sitric1/blocktube/releases/download/';

const readJson = (root, file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const { gecko } = readJson(ROOT, MANIFEST).browser_specific_settings;

test('self-hosted build has its own ID and update feed', () => {
  assert.notStrictEqual(gecko.id, 'blocktube@git', 'must not share the upstream ID');
  assert.strictEqual(
    gecko.update_url,
    `https://raw.githubusercontent.com/Sitric1/blocktube/master/${FEED}`);
});

test('update feed only offers builds of this fork', () => {
  const { addons } = readJson(ROOT, FEED);
  assert.deepStrictEqual(Object.keys(addons), [gecko.id]);
  addons[gecko.id].updates.forEach((update) => {
    assert.ok(update.update_link.startsWith(RELEASES), update.update_link);
  });
});

test('release tool adds new versions under the manifest ID', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blocktube-feed-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  [MANIFEST, FEED, TOOL].forEach((file) => {
    fs.cpSync(path.join(ROOT, file), path.join(dir, file));
  });

  const link = `${RELEASES}v99.0.0/blocktube_firefox_selfhosted.xpi`;
  execFileSync(`./${TOOL}`, ['v99.0.0', link, 'sha512:abc'], { cwd: dir });

  const { addons } = readJson(dir, FEED);
  assert.deepStrictEqual(Object.keys(addons), [gecko.id]);
  assert.deepStrictEqual(addons[gecko.id].updates[0], {
    version: '99.0.0', update_link: link, update_hash: 'sha512:abc',
  });
});
