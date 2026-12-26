'use strict';

// Builds every platform package in a temporary copy of the repo (so a local
// dist/ is left alone) and checks that each one is complete.
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

const ROOT = path.join(__dirname, '..');
const INPUTS = ['src', 'assets', 'platform', 'tools', 'LICENSE', 'VERSION'];

function referencedFiles(manifest) {
  const background = manifest.background || {};
  return [
    ...manifest.content_scripts.flatMap(entry => entry.js),
    ...(background.scripts || []),
    ...(background.service_worker ? [background.service_worker] : []),
    ...Object.values(manifest.icons || {}),
    ...Object.values(manifest.action.default_icon),
    manifest.action.default_popup,
    manifest.options_ui.page,
  ];
}

['chrome', 'firefox', 'firefox_selfhosted'].forEach((browser) => {
  test(`${browser} package is complete`, (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blocktube-build-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    INPUTS.forEach((name) => {
      fs.cpSync(path.join(ROOT, name), path.join(dir, name), { recursive: true });
    });

    execFileSync('./tools/build.sh', [browser], { cwd: dir });

    const version = fs.readFileSync(path.join(ROOT, 'VERSION'), 'utf8').trim();
    const dist = path.join(dir, 'dist', browser);
    const manifest = JSON.parse(fs.readFileSync(path.join(dist, 'manifest.json'), 'utf8'));
    assert.strictEqual(manifest.version, version);

    const options = fs.readFileSync(path.join(dist, 'src/ui/options.html'), 'utf8');
    assert.ok(!options.includes('{EXT_VERSION}'), 'options page version is substituted');

    referencedFiles(manifest).forEach((file) => {
      assert.ok(fs.existsSync(path.join(dist, file)), `missing file: ${file}`);
    });

    const zip = path.join(dist, `blocktube_${browser}_v${version}.zip`);
    assert.ok(fs.statSync(zip).size > 0, 'zip is not empty');
  });
});
