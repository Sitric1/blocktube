/* global countryUtils */

'use strict';

// Country picker on the Country tab: a searchable checklist, the chosen
// countries as removable chips, and any old typed entries that match nothing.
// `onEdit` runs when the user changes a value, but not on setValue().
// eslint-disable-next-line no-unused-vars
function createCountryPicker(onEdit) {
  const { COUNTRIES, COUNTRY_ALIASES, normalizeCountryName } = countryUtils;
  const byId = (id) => document.getElementById(id);
  const search = byId('country_search');
  const byName = (a, b) => COUNTRIES[a].localeCompare(COUNTRIES[b], 'en');

  let selected = new Set();
  let unmatched = [];

  const rows = Object.keys(COUNTRIES).sort(byName).map((code) => {
    const item = document.createElement('li');
    const label = document.createElement('label');
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.value = code;
    checkbox.addEventListener('change', () => {
      if (checkbox.checked) selected.add(code);
      else selected.delete(code);
      render();
      onEdit();
    });
    label.append(checkbox, COUNTRIES[code]);
    item.append(label);
    const names = [COUNTRIES[code], ...(COUNTRY_ALIASES[code] || [])].map(normalizeCountryName);
    return {
      code, item, checkbox, names,
    };
  });
  byId('country_list').append(...rows.map((row) => row.item));

  function chip(text, onRemove) {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = '×';
    button.title = `Remove ${text}`;
    button.setAttribute('aria-label', button.title);
    button.addEventListener('click', () => {
      onRemove();
      render();
      onEdit();
      search.focus(); // the clicked button is gone
    });
    item.append(text, button);
    return item;
  }

  function render() {
    rows.forEach((row) => { row.checkbox.checked = selected.has(row.code); });
    byId('country_selected').replaceChildren(...[...selected].sort(byName)
      .map((code) => chip(COUNTRIES[code], () => selected.delete(code))));
    byId('country_selected').hidden = selected.size === 0;
    byId('country_none').hidden = selected.size > 0;
    byId('country_unmatched_list').replaceChildren(...unmatched
      .map((name) => chip(name, () => { unmatched = unmatched.filter((v) => v !== name); })));
    byId('country_unmatched').hidden = unmatched.length === 0;
  }

  function filterRows() {
    const query = normalizeCountryName(search.value);
    let matches = 0;
    rows.forEach(({ item, names }) => {
      item.hidden = !names.some((name) => name.includes(query));
      if (!item.hidden) matches += 1;
    });
    byId('country_no_results').textContent = matches === 0 ? 'No matching country.' : '';
  }

  search.addEventListener('input', filterRows);
  // Searching is not an edit, so do not let it enable the Save button.
  search.addEventListener('change', (evt) => evt.stopPropagation());

  render();

  return {
    getValue: () => ({
      blockedCountries: [...selected].sort(),
      unmatchedCountries: [...unmatched],
    }),
    setValue({ blockedCountries, unmatchedCountries }) {
      selected = new Set(blockedCountries);
      unmatched = [...unmatchedCountries];
      render();
    },
  };
}
