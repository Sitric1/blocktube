'use strict';
const assert = require('node:assert');
const cu = require('../src/scripts/lib/country-utils.js');

// parseBlocklistText
assert.deepStrictEqual(
  cu.parseBlocklistText('UCGs-yDFkfHDbeQcApWkTtxg\nUCSajd4i4WsFI4JxsJ_vYbTw\n'),
  ['UCGs-yDFkfHDbeQcApWkTtxg', 'UCSajd4i4WsFI4JxsJ_vYbTw'],
  'parses valid IDs');
assert.deepStrictEqual(
  cu.parseBlocklistText('# comment\n// comment\n\n  UCGs-yDFkfHDbeQcApWkTtxg  \n'),
  ['UCGs-yDFkfHDbeQcApWkTtxg'],
  'skips comments/blanks, trims');
assert.deepStrictEqual(
  cu.parseBlocklistText('UCGs-yDFkfHDbeQcApWkTtxg\nUCGs-yDFkfHDbeQcApWkTtxg'),
  ['UCGs-yDFkfHDbeQcApWkTtxg'],
  'dedupes');
assert.deepStrictEqual(
  cu.parseBlocklistText('notachannelid\nUC-tooshort\n<script>'),
  [],
  'rejects malformed IDs');
assert.deepStrictEqual(cu.parseBlocklistText(null), [], 'null -> []');

// COUNTRIES
assert.strictEqual(Object.keys(cu.COUNTRIES).length, 250, 'ISO 3166-1 plus Kosovo');

// createCountryResolver
const resolve = cu.createCountryResolver();
Object.entries(cu.COUNTRIES).forEach(([code, name]) => {
  assert.strictEqual(resolve(name), code, `${name} resolves to its own code`);
});
Object.entries(cu.COUNTRY_ALIASES).forEach(([code, names]) => {
  names.forEach(name => assert.strictEqual(resolve(name), code, `${name} is unambiguous`));
});
[
  ['  iSRAEL ', 'IL'],
  ['the netherlands', 'NL'],
  ['Turkey', 'TR'],
  ['Turkiye', 'TR'],
  ['Cote d\u2019Ivoire', 'CI'],
  ['Saint Lucia', 'LC'],
  ['Trinidad and Tobago', 'TT'],
  ['Isreal', null],
  ['Korea', null],
  ['Congo', null],
  ['Deutschland', null],
  ['???', null],
  ['', null],
  [null, null],
].forEach(([name, code]) => assert.strictEqual(resolve(name), code, `resolves ${name}`));

const resolveGerman = cu.createCountryResolver(['de-DE', 'not a locale']);
assert.strictEqual(resolveGerman('Deutschland'), 'DE', 'names in the given languages');
assert.strictEqual(resolveGerman('germany'), 'DE', 'English as well');

// migrateCountryFilter
const old = {
  title: ['spoiler'],
  country: ['// Add your country filters below', '', 'israel', 'Israel', ' RUSSIA ', 'Isreal'],
};
const migrated = cu.migrateCountryFilter(old, resolve);
assert.deepStrictEqual(migrated, {
  title: ['spoiler'], blockedCountries: ['IL', 'RU'], unmatchedCountries: ['Isreal'],
}, 'converts typed names, keeps unmatched ones and other filters, drops comments');
assert.ok(Array.isArray(old.country), 'does not modify its input');
assert.deepStrictEqual(cu.migrateCountryFilter(migrated, resolve), migrated, 'is idempotent');
assert.deepStrictEqual(
  cu.migrateCountryFilter({ ...migrated, country: ['France', 'isreal'] }, resolve),
  { ...migrated, blockedCountries: ['IL', 'RU', 'FR'] },
  'merges typed names into existing choices');
assert.deepStrictEqual(
  cu.migrateCountryFilter({ blockedCountries: ['IL', 'QQ', 'toString', 7] }, resolve),
  { blockedCountries: ['IL'], unmatchedCountries: ['QQ', 'toString'] },
  'unknown codes in a backup are kept as unmatched');
assert.deepStrictEqual(cu.migrateCountryFilter({}, resolve),
  { blockedCountries: [], unmatchedCountries: [] }, 'no country data -> empty lists');

// blockedChannelIdsByCountry
const learned = { UCaaa: 'Israel', UCbbb: 'France', UCccc: null, UCddd: 'Deutschland' };
assert.deepStrictEqual(cu.blockedChannelIdsByCountry(learned, ['IL', 'DE'], resolveGerman),
  ['UCaaa', 'UCddd'], 'matches learned names by code, ignores null and non-matches');
assert.deepStrictEqual(cu.blockedChannelIdsByCountry(learned, [], resolve), [], 'none blocked');
assert.deepStrictEqual(cu.blockedChannelIdsByCountry(learned, undefined, resolve), [],
  'data saved without a country list');

console.log('country-utils: all assertions passed');
