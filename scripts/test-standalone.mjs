import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseSites, publicSite, robotsPolicy, toCsv, isStaffRole, standalonePhone } from '../chrome-extension-standalone/engine.mjs';
import { catalogEntries, matchingSites, parseDirectoryCsv } from '../chrome-extension-standalone/catalog.mjs';

test('accepts official HTTPS targets and rejects local addresses and embedded credentials', () => {
  const sites = parseSites('School A | school.edu/contact#map\nhttps://college.edu/');
  assert.equal(sites[0].school, 'School A');
  assert.equal(sites[0].url.href, 'https://school.edu/contact');
  for (const location of ['http://school.edu', 'https://localhost', 'https://127.1',
    'https://[::1]', 'https://intranet.local', 'https://school.edu:8443', 'https://user@school.edu']) {
    assert.throws(() => publicSite(location));
  }
});

test('robots policy applies path rules, exceptions, and wildcard end anchors', () => {
  const rules = robotsPolicy([
    'User-agent: *', 'Disallow: /directory', 'Allow: /directory/public',
    'Disallow: /*/hidden$', 'Disallow: /inside', 'Allow: /inside',
    'User-agent: ProspectX', 'Disallow: /teacher-portal', 'User-agent: OtherBot', 'Disallow: /'
  ].join('\n'));
  const allows = path => rules(new URL(path, 'https://school.edu/'));
  assert.equal(allows('/directory/staff'), false);
  assert.equal(allows('/directory/public'), true);
  assert.equal(allows('/staff/hidden'), false);
  assert.equal(allows('/staff/hidden/'), true);
  assert.equal(allows('/inside'), true);
  assert.equal(allows('/teacher-portal'), false);
  assert.equal(allows('/faculty'), true);
});

test('CSV quotes embedded text and neutralizes spreadsheet formulas', () => {
  const csv = toCsv([{ school: 'A, "School"', name: '  =1+1', phone: '+91 1234567890' }]);
  assert.equal(csv.charCodeAt(0), 0xfeff);
  assert.match(csv, /"A, ""School""","","","'  =1\+1","[\s\S]*"'\+91 1234567890"/);
  assert.match(csv, /"Verification","Checked on \(UTC\)"\r\n/);
});

test('bundled directory filters by country, institution type, and name', async () => {
  const source = await readFile(new URL('../chrome-extension-standalone/catalog/universities.json', import.meta.url), 'utf8');
  const sites = catalogEntries(JSON.parse(source));
  assert.ok(sites.length > 10000);
  assert.ok(new Set(sites.map(site => site.country)).size > 190);
  const matches = matchingSites(sites, { country: 'IN', type: 'college', search: 'Delhi' });
  assert.ok(matches.length > 1 && matches.every(site => site.country === 'IN' && site.type === 'college'));
});

test('imports quoted school names, rejects local URLs, and skips closed GIAS entries', () => {
  const general = parseDirectoryCsv('Institution,Website,Country,Type\n"School, Main",https://school.edu,IN,school\nLocal,https://localhost,IN,school');
  assert.equal(general.entries[0].school, 'School, Main');
  assert.equal(general.entries.length, 1);
  const gias = parseDirectoryCsv('EstablishmentName,SchoolWebsite,EstablishmentStatus (name)\nOpen school,http://school.uk,Open\nClosed school,https://closed.uk,Closed');
  assert.equal(gias.entries[0].country, 'GB');
  assert.equal(gias.entries[0].url.protocol, 'https:');
  assert.equal(gias.entries.length, 1);
});

test('admissions instructions are not staff roles', () => {
  assert.equal(isStaffRole('Verification of all submitted documents for shortlisted candidates is mandatory before final admission is granted.'), false);
  assert.equal(isStaffRole('Applicants will appear for a written Admission Test including English and Mathematics.'), false);
  assert.equal(isStaffRole('Head of Admissions'), true);
  assert.equal(isStaffRole('Senior Teacher, Mathematics'), true);
});

test('parses standalone formatted office phones, not dates or identifiers', () => {
  assert.equal(standalonePhone('(+44) 01753 370 100'), '(+44) 01753 370 100');
  assert.equal(standalonePhone('+61 3 9865 7555'), '+61 3 9865 7555');
  assert.equal(standalonePhone('2026-12-13'), '');
  assert.equal(standalonePhone('123456789'), '');
});
