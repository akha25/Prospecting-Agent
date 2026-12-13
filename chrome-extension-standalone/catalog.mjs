import { publicSite } from './engine.mjs';

export const TYPES = {
  school: 'Schools',
  college: 'Colleges and universities',
  administration: 'Education administrations'
};

export function catalogEntries(entries) {
  const unique = new Map();
  for (const [country, school, website, type] of entries) {
    if (!/^[A-Z]{2}$/.test(country) || !school?.trim() || !Object.hasOwn(TYPES, type)) continue;
    try {
      const url = publicSite(website.trim());
      const key = JSON.stringify([country, type, school.trim(), url.href]);
      unique.set(key, { school: school.trim().slice(0, 240), url, country, type });
    } catch {
      // Outdated directories can contain entries without a usable public website.
    }
  }
  return [...unique.values()];
}

export function matchingSites(entries, { country, type, search }) {
  const words = search.trim().toLowerCase().split(/\s+/);
  return entries.filter(site => (!country || site.country === country) &&
    (!type || site.type === type) &&
    words.every(word => (site.school + ' ' + site.url.hostname).toLowerCase().includes(word)));
}

export function parseDirectoryCsv(text) {
  const table = [];
  let fields = [];
  let value = '';
  let quoted = false;
  const source = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n') + '\n';
  for (let index = 0; index < source.length; index++) {
    const character = source[index];
    if (quoted) {
      if (character !== '"') value += character;
      else if (source[index + 1] === '"') { value += '"'; index++; }
      else quoted = false;
    } else if (character === '"' && value === '') {
      quoted = true;
    } else if (character === ',' || character === '\n') {
      fields.push(value.trim());
      value = '';
      if (character === '\n') {
        if (fields.some(Boolean)) table.push(fields);
        fields = [];
      }
    } else value += character;
  }
  if (quoted) throw new Error('The CSV contains an unclosed quoted field.');
  const headers = table.shift()?.map(header => header.toLowerCase()) ?? [];
  const institution = headers.indexOf('institution');
  const gias = institution < 0 && headers.includes('establishmentname') && headers.includes('schoolwebsite');
  const school = gias ? headers.indexOf('establishmentname') : institution;
  const website = headers.indexOf(gias ? 'schoolwebsite' : 'website');
  const country = headers.indexOf('country');
  const type = headers.indexOf('type');
  const giasStatus = headers.indexOf('establishmentstatus (name)');
  if (school < 0 || website < 0 || !gias && (country < 0 || type < 0)) {
    throw new Error('Use Institution, Website, Country, Type columns or an English GIAS establishments export.');
  }
  const candidates = table.filter(row => giasStatus < 0 || /^open$/i.test(row[giasStatus]));
  const parsed = candidates.map(row => [gias ? 'GB' : (row[country] || '').toUpperCase(),
    row[school], row[website]?.replace(/^http:\/\//i, 'https://'), gias ? 'school' : (row[type] || '').toLowerCase()]);
  return { entries: catalogEntries(parsed), total: candidates.length };
}
