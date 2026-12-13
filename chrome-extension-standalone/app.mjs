import { parseSites, rowKey, scanSite, toCsv } from './engine.mjs';
import { TYPES, catalogEntries, matchingSites, parseDirectoryCsv } from './catalog.mjs';

const byId = id => document.getElementById(id);
const sitesInput = byId('sites');
const scanButton = byId('scan');
const stopButton = byId('stop');
const clearButton = byId('clear');
const downloadButton = byId('download');
const filter = byId('filter');
const status = byId('status');
const storageKey = 'schoolContacts';
const sitePrefix = 'schoolSite:';
const settingsKey = 'directorySettings';
const catalogFields = byId('catalog-fields');
const country = byId('country');
const type = byId('type');
const institutionFilter = byId('institution-filter');
const restartButton = byId('restart');
const regions = new Intl.DisplayNames(['en'], { type: 'region' });
const PAGE_SIZE = 50;
let rows = [];
let controller;
let busy = false;
let selectedPage = 0;
let bundled = [];
let added = [];
let directory = [];
let checkpoints = {};
let directoryRevision = 0;

function scope() {
  const criteria = { country: country.value, type: type.value, search: institutionFilter.value };
  const key = JSON.stringify([directoryRevision, criteria.country, criteria.type, criteria.search.trim().toLowerCase()]);
  return { key, criteria };
}

function showCoverage() {
  const { key, criteria } = scope();
  const count = matchingSites(directory, criteria).length;
  const done = checkpoints[key] ?? 0;
  const manual = Boolean(sitesInput.value.trim());
  const isBulk = byId('scan-size').value === 'all' && count - done > 30;
  restartButton.hidden = manual || !done;
  restartButton.disabled = busy;
  scanButton.disabled = busy || !manual && count <= done;
  byId('catalog-count').textContent = count.toLocaleString() + ' matches' +
    (done ? ' · ' + done.toLocaleString() + ' already processed' : '') +
    (isBulk ? '. Chrome asks for access to public HTTPS sites once for this scan.' : '.');
}

function updateDirectory() {
  directory = catalogEntries([...added, ...bundled]);
  const selectedCountry = country.value;
  const option = new Option('Worldwide', '');
  country.replaceChildren(option);
  const countries = [...new Set(directory.map(site => site.country))].sort((a, b) => regions.of(a).localeCompare(regions.of(b)));
  for (const code of countries) country.add(new Option(regions.of(code), code));
  if (countries.includes(selectedCountry)) country.value = selectedCountry;
  showCoverage();
}

function visibleRows() {
  const query = filter.value.trim().toLowerCase();
  return rows.filter(row => [row.school, row.country, TYPES[row.type], row.name, row.role, row.email, row.phone]
    .join(' ').toLowerCase().includes(query));
}

function render() {
  byId('total').textContent = rows.length;
  clearButton.disabled = busy || !rows.length;
  const matches = visibleRows();
  downloadButton.disabled = !matches.length;
  downloadButton.textContent = filter.value.trim() ? 'Download filtered CSV' : 'Download CSV';
  selectedPage = Math.min(selectedPage, Math.max(0, Math.ceil(matches.length / PAGE_SIZE) - 1));
  const start = selectedPage * PAGE_SIZE;
  const end = Math.min(start + PAGE_SIZE, matches.length);
  byId('empty').hidden = Boolean(matches.length);
  byId('empty').textContent = rows.length ? 'No rows match your filter.' : 'Run a scan to see your results here.';
  byId('result-tools').hidden = !rows.length;
  byId('table-scroll').hidden = !matches.length;
  byId('pager').hidden = !matches.length;
  byId('row-count').textContent = (start + 1) + '–' + end + ' of ' + matches.length;
  byId('previous').disabled = start === 0;
  byId('next').disabled = end >= matches.length;
  const fragment = document.createDocumentFragment();
  for (const row of matches.slice(start, end)) {
    const line = fragment.appendChild(document.createElement('tr'));
    const institution = line.insertCell();
    institution.textContent = row.school;
    if (row.country) institution.appendChild(document.createElement('small')).textContent = regions.of(row.country);
    const role = line.insertCell();
    if (row.name) {
      role.append(row.name);
      role.appendChild(document.createElement('small')).textContent = row.role;
    } else {
      role.textContent = row.role;
    }
    const contact = line.insertCell();
    contact.textContent = row.email || row.phone || 'Unavailable';
    if (row.email && row.phone) contact.appendChild(document.createElement('small')).textContent = row.phone;
    const evidence = line.insertCell();
    const link = evidence.appendChild(document.createElement('a'));
    link.href = row.source;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = 'Source page';
    evidence.appendChild(document.createElement('small')).textContent = row.email ? 'Mailbox unchecked' : 'Published on source';
  }
  byId('rows').replaceChildren(fragment);
}

async function loadRows() {
  const keys = await chrome.storage.local.getKeys();
  const data = await chrome.storage.local.get([storageKey, ...keys.filter(key => key.startsWith(sitePrefix))]);
  const saved = new Map((data[storageKey] ?? []).map(row => [rowKey(row), row]));
  for (const [key, values] of Object.entries(data)) {
    if (!key.startsWith(sitePrefix)) continue;
    for (const row of values) saved.set(rowKey(row), row);
  }
  rows = [...saved.values()];
  render();
}

function log(message) {
  const item = document.createElement('li');
  item.textContent = message;
  byId('activity').append(item);
  if (byId('activity').childElementCount > 100) byId('activity').firstElementChild.remove();
}

scanButton.addEventListener('click', async () => {
  if (busy) return;
  let sites;
  const manual = Boolean(sitesInput.value.trim());
  const { key, criteria } = scope();
  const offset = manual ? 0 : checkpoints[key] ?? 0;
  try {
    sites = manual ? parseSites(sitesInput.value) : matchingSites(directory, criteria).slice(offset);
    if (!manual && byId('scan-size').value === '30') sites = sites.slice(0, 30);
    if (!sites.length) throw new Error('No remaining websites match this search.');
  } catch (error) {
    status.textContent = error.message;
    return;
  }
  const origins = sites.length > 30 ? ['https://*/*'] : [...new Set(sites.map(site => site.url.origin + '/*'))];
  busy = true;
  catalogFields.disabled = true;
  showCoverage();
  render();
  try {
    if (!await chrome.permissions.request({ origins })) {
      status.textContent = 'Website access declined. No pages were requested.';
      return;
    }
    await navigator.locks.request('prospectx-scan', { ifAvailable: true }, async lock => {
      if (!lock) {
        status.textContent = 'A ProspectX operation is already running in another tab.';
        return;
      }
      if (!manual) {
        const state = await chrome.storage.local.get(settingsKey);
        checkpoints = state[settingsKey] ?? {};
        if ((checkpoints[key] ?? 0) !== offset) {
          status.textContent = 'Another tab updated this scan. Click Scan websites to continue.';
          return;
        }
      }
      controller = new AbortController();
      stopButton.disabled = false;
      byId('activity').replaceChildren();
      const progress = byId('progress');
      progress.max = sites.length;
      progress.value = 0;
      byId('scanned').textContent = '0';
      byId('pages').textContent = '0';
      let pages = 0;
      let processed = 0;
      await loadRows();
      for (const site of sites) {
        if (controller.signal.aborted) break;
        status.textContent = 'Checking ' + site.school;
        let result;
        try {
          result = await scanSite(site, controller.signal, url => {
            status.textContent = 'Reading ' + url.hostname + url.pathname;
          });
        } catch (error) {
          if (controller.signal.aborted) break;
          log(site.school + ' · ' + error.message);
        }
        if (result) {
          if (result.readSources.length) {
            const siteKey = sitePrefix + site.school + '|' + site.url.href;
            const existing = await chrome.storage.local.get(siteKey);
            const refreshed = new Set(result.readSources);
            const preserved = (existing[siteKey] ?? []).filter(row => !refreshed.has(row.source));
            const siteRows = new Map(preserved.map(row => [rowKey(row), row]));
            for (const row of result.rows) siteRows.set(rowKey(row), row);
            try {
              await chrome.storage.local.set({ [siteKey]: [...siteRows.values()] });
            } catch {
              const unsaved = new Map(rows.map(row => [rowKey(row), row]));
              for (const row of siteRows.values()) unsaved.set(rowKey(row), row);
              rows = [...unsaved.values()];
              render();
              status.textContent = 'Chrome could not save more rows. Download the CSV before closing this tab.';
              return;
            }
          }
          pages += result.pages;
          const note = result.failures.length ? ' · ' + [...new Set(result.failures)].join(', ') : '';
          log(site.school + ' · ' + result.pages + ' pages, ' + new Set(result.rows.map(rowKey)).size + ' rows' + note);
        }
        if (!manual) {
          const next = { ...checkpoints, [key]: offset + processed + 1 };
          await chrome.storage.local.set({ [settingsKey]: next });
          checkpoints = next;
        }
        processed++;
        progress.value = processed;
        byId('scanned').textContent = processed + ' / ' + sites.length;
        byId('pages').textContent = pages;
        if (processed % 10 === 0) await loadRows();
      }
      await loadRows();
      status.textContent = controller.signal.aborted
        ? 'Scan stopped. Completed results are saved.'
        : 'Batch finished. Download the CSV to review your saved rows.';
    });
  } catch (error) {
    status.textContent = 'Scan could not finish. ' + error.message;
  } finally {
    controller = undefined;
    busy = false;
    stopButton.disabled = true;
    catalogFields.disabled = false;
    showCoverage();
    render();
  }
});

stopButton.addEventListener('click', () => {
  stopButton.disabled = true;
  controller?.abort();
});

clearButton.addEventListener('click', async () => {
  if (!confirm('Clear all saved contact rows from this browser?')) return;
  try {
    await navigator.locks.request('prospectx-scan', { ifAvailable: true }, async lock => {
      if (!lock) throw new Error('Wait for the scan in the other tab to finish.');
      const keys = await chrome.storage.local.getKeys();
      await chrome.storage.local.remove([storageKey, ...keys.filter(key => key.startsWith(sitePrefix))]);
      rows = [];
      filter.value = '';
      status.textContent = 'Saved rows cleared.';
      render();
    });
  } catch (error) {
    status.textContent = error.message;
  }
});

downloadButton.addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([toCsv(visibleRows())], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'prospectx-school-contacts-' + new Date().toISOString().slice(0, 10) + '.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
});

filter.addEventListener('input', () => { selectedPage = 0; render(); });
byId('previous').addEventListener('click', () => { selectedPage--; render(); });
byId('next').addEventListener('click', () => { selectedPage++; render(); });
for (const control of [country, type, institutionFilter, byId('scan-size'), sitesInput]) {
  control.addEventListener('input', showCoverage);
}
restartButton.addEventListener('click', async () => {
  if (busy) return;
  const { key } = scope();
  const next = { ...checkpoints };
  delete next[key];
  try {
    await chrome.storage.local.set({ [settingsKey]: next });
    checkpoints = next;
    showCoverage();
  } catch (error) { status.textContent = error.message; }
});
byId('directory-file').addEventListener('change', async event => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    if (file.size > 32_000_000) throw new Error('Use a CSV smaller than 32 MB.');
    const { entries, total } = parseDirectoryCsv(await file.text());
    if (!entries.length) throw new Error('No usable public websites were found in this file.');
    const next = entries.map(site => [site.country, site.school, site.url.href, site.type]);
    const revision = Date.now();
    await chrome.storage.local.set({ importedDirectory: next, directoryRevision: revision });
    added = next;
    directoryRevision = revision;
    updateDirectory();
    status.textContent = 'Imported ' + entries.length + ' usable directory entries from ' + total + ' rows. This replaced the previous import.';
  } catch (error) { status.textContent = error.message; }
  finally { event.target.value = ''; }
});
try {
  const sources = await Promise.all(['catalog/seeds.json', 'catalog/universities.json'].map(async source => {
    const response = await fetch(source);
    if (!response.ok) throw new Error('Directory file could not be opened.');
    return response.json();
  }));
  bundled = sources.flat();
  const state = await chrome.storage.local.get([settingsKey, 'importedDirectory', 'directoryRevision']);
  checkpoints = state[settingsKey] ?? {};
  added = state.importedDirectory ?? [];
  directoryRevision = state.directoryRevision ?? 0;
  updateDirectory();
  await loadRows();
  catalogFields.disabled = false;
} catch {
  status.textContent = 'Chrome could not open the directory or saved browser data. Reopen the extension and try again.';
}
