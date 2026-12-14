const LIMIT = 6;
const PAGE_HINT = /\b(contact|admissions?|admin(?:istration)?|leadership|faculty|staff|teachers?|directory|principal|about|management|team)\b/i;
const ROLE_INBOX = /^(?:info|enquiry|enquiries|contact|office|admin(?:istration)?|admissions?|admit|comms|communications?|registrar|principal|headteacher|reception|school|helpdesk|hr)(?:[._-][\w-]+)?@/i;
const ROLE = /\b(teacher|principal|headteacher|head of school|faculty|professor|registrar|admissions?|administrator|superintendent|dean|counsell?or|school director)\b/i;
const EMAIL = /[\w.+%-]+@(?:[\w-]+\.)+[a-z]{2,63}\b/gi;
const EMAIL_VALUE = /^[\w.+%-]+@(?:[\w-]+\.)+[a-z]{2,63}$/i;
const NAME = /^[\p{L}\p{M}.’'-]+(?:\s+[\p{L}\p{M}.’'-]+){1,6}$/u;
const STAFF_CARD = '[itemtype$="/Person"], [class*="staff-card"], [class*="staff-member"], [class*="faculty-card"], [class*="faculty-member"], [class*="teacher-card"], [class*="teacher-profile"], [class*="team-member"], [class*="team-card"], tr';

export function publicSite(value) {
  const url = new URL(value.includes('://') ? value : 'https://' + value);
  if (url.protocol !== 'https:' || url.username || url.password || url.port ||
      !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/i.test(url.hostname) ||
      /\.(?:internal|local|localhost|lan|home|test|invalid|example|onion)$/i.test(url.hostname)) {
    throw new Error('Use a public HTTPS school website.');
  }
  url.search = '';
  url.hash = '';
  return url;
}

export function parseSites(value) {
  const sites = new Map();
  for (const [index, line] of value.split(/\r?\n/).entries()) {
    if (!line.trim()) continue;
    const separator = line.lastIndexOf('|');
    const label = separator < 0 ? '' : line.slice(0, separator).trim().slice(0, 180);
    let url;
    try {
      url = publicSite(line.slice(separator + 1).trim());
    } catch {
      throw new Error('Line ' + (index + 1) + ' needs a public HTTPS website.');
    }
    sites.set(url.href, { school: label || url.hostname, url });
    if (sites.size > 30) throw new Error('Use up to 30 websites per batch.');
  }
  return [...sites.values()];
}

export function robotsPolicy(text) {
  const groups = [];
  let agents = [];
  let rules = [];
  for (const line of text.split(/\r?\n/)) {
    const fields = line.split('#', 1)[0].match(/^\s*([\w-]+)\s*:\s*(.*?)\s*$/);
    if (!fields) continue;
    const [, directive, value] = fields;
    const field = directive.toLowerCase();
    if (field === 'user-agent') {
      if (rules.length) {
        groups.push({ agents, rules });
        agents = [];
        rules = [];
      }
      agents.push(value.toLowerCase());
    } else if (agents.length && (field === 'allow' || field === 'disallow')) {
      rules.push({ allow: field === 'allow', value });
    }
  }
  groups.push({ agents, rules });
  const specific = groups.filter(group => group.agents.includes('prospectx'));
  const applicable = groups.filter(group => group.agents.includes('*')).concat(specific);
  const matchers = applicable.flatMap(group => group.rules).filter(rule => rule.value).map(rule => {
    const anchored = rule.value.endsWith('$');
    const pattern = anchored ? rule.value.slice(0, -1) : rule.value;
    const parts = pattern.split(/\*+/);
    const prefix = parts.shift();
    const suffix = anchored && parts.length ? parts.pop() : '';
    function matches(path) {
      if (!path.startsWith(prefix)) return false;
      if (!parts.length && !suffix && anchored && !pattern.includes('*')) return path === prefix;
      if (!path.endsWith(suffix)) return false;
      const end = path.length - suffix.length;
      let position = prefix.length;
      for (const part of parts) {
        const found = path.indexOf(part, position);
        if (found === -1 || found + part.length > end) return false;
        position = found + part.length;
      }
      return position <= end;
    }
    return { ...rule, length: pattern.replaceAll('*', '').length, matches };
  });
  return url => {
    let path = url.pathname + url.search;
    try { path = decodeURI(path); } catch { /* Match the original path. */ }
    const matches = matchers.filter(rule => rule.matches(path) || rule.matches(url.pathname + url.search));
    matches.sort((a, b) => b.length - a.length || Number(b.allow) - Number(a.allow));
    return matches[0]?.allow ?? true;
  };
}

async function fetchPage(url, signal, robots = false) {
  const response = await fetch(url, {
    credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
    signal: AbortSignal.any([signal, AbortSignal.timeout(12000)])
  });
  if (robots && [404, 410].includes(response.status)) {
    await response.body?.cancel();
    return '';
  }
  const type = response.headers.get('Content-Type') || '';
  const allowedType = robots ? /^text\/plain\b/i : /^(?:text\/html|application\/xhtml\+xml)\b/i;
  if (!response.ok || !response.body || !allowedType.test(type)) {
    await response.body?.cancel();
    throw new Error('Page unavailable (HTTP ' + response.status + ' or unsupported format).');
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const maxBytes = robots ? 512_000 : 2_000_000;
  let bytes = 0;
  let body = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return body + decoder.decode();
      bytes += value.length;
      if (bytes > maxBytes) throw new Error('Page exceeds the size limit.');
      body += decoder.decode(value, { stream: true });
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

const clean = value => value?.replace(/\s+/g, ' ').trim().slice(0, 240) || '';
const elementText = (root, selector) => clean(root.querySelector(selector)?.textContent);

function contacts(root, contactPage = false) {
  const emails = new Set();
  const phones = new Set();
  for (const link of root.querySelectorAll('a[href]')) {
    const href = link.getAttribute('href').trim();
    if (/^mailto:/i.test(href)) {
      let address = href.slice(7).split('?')[0];
      try { address = decodeURIComponent(address); } catch { continue; }
      if (EMAIL_VALUE.test(address)) emails.add(address.toLowerCase());
    } else if (/^tel:/i.test(href)) {
      const phone = phoneValue(href.slice(4));
      if (phone) phones.add(phone);
    }
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const words = [];
  while (walker.nextNode()) words.push(walker.currentNode.textContent);
  const content = words.join(' ');
  for (const address of content.match(EMAIL) || []) emails.add(address.toLowerCase());
  for (const result of content.matchAll(/\b(?:phone|telephone|tel|office number|contact number)\s*[:.]\s*(\+?\d[\d ().-]{5,22}\d)/gi)) {
    const phone = phoneValue(result[1]);
    if (phone) phones.add(phone);
  }
  if (contactPage) {
    for (const node of root.querySelectorAll('p, li, [itemprop="telephone"]')) {
      const phone = standalonePhone(node.textContent);
      if (phone && ![...phones].some(value => value.replace(/\D/g, '') === phone.replace(/\D/g, ''))) phones.add(phone);
    }
  }
  return { emails: [...emails], phones: [...phones] };
}

function phoneValue(value) {
  const text = clean(value);
  const digits = text.replace(/\D/g, '').length;
  return /^[+\d(). -]+$/.test(text) && digits >= 7 && digits <= 15 ? text : '';
}

export function standalonePhone(value) {
  const text = clean(value);
  if (/^(?:\d{4}[- .]\d{1,2}[- .]\d{1,2}|\d{1,2}[- .]\d{1,2}[- .]\d{4})$/.test(text)) return '';
  if (!/^(?:(?:\(\+\d{1,3}\)|\+\d{1,3})[ .-]+)?(?:\(\d{1,5}\)|\d{1,5})(?:[ .-]+\d{2,6}){2,5}$/.test(text)) return '';
  return phoneValue(text);
}

export function isStaffRole(role) {
  // A department keyword inside a sentence is not evidence of a staff role.
  return Boolean(ROLE.test(role) && /^[\p{L}\p{M}\s&/(),.'’–-]{2,75}$/u.test(role)
    && role.split(/\s+/).length <= 10 && !/[.!?]$/.test(role)
    && !/\b(?:applicants?|applications?|documents?|tests?|verification|syllabus|mandatory)\b/i.test(role));
}

function inertPage(html) {
  const template = document.createElement('template');
  template.innerHTML = html;
  const page = template.content;
  for (const node of page.querySelectorAll('script, style, noscript, template, iframe, [hidden], [aria-hidden="true"]')) node.remove();
  return page;
}

function extract(page, school, url) {
  const rows = [];
  function record(name, role, email = '', phone = '') {
    if (rows.length >= 150) return;
    rows.push({ school, name, role, email, phone, source: url.href,
      status: email ? 'Published on source; mailbox unchecked' : 'Published on source',
      checked: new Date().toISOString().slice(0, 10) });
  }
  const org = contacts(page, /\bcontacts?\b/i.test(url.pathname.replace(/[_-]/g, ' ')));
  const staffPhones = new Set();
  for (const email of org.emails.filter(address => ROLE_INBOX.test(address)).slice(0, 15)) record('', 'Institutional inbox', email);
  for (const card of page.querySelectorAll(STAFF_CARD)) {
    const name = elementText(card, '[itemprop="name"], .name, [class$="-name"], h2, h3, h4, h5, th, td:first-child');
    const role = elementText(card, '[itemprop="jobTitle"], .role, .position, [class$="-role"], td:nth-child(2)');
    if (!NAME.test(name) || !isStaffRole(role) || name === role) continue;
    const details = contacts(card);
    const emails = details.emails.filter(address => !ROLE_INBOX.test(address)).slice(0, 3);
    const phones = details.phones.slice(0, 3);
    for (const phone of phones) staffPhones.add(phone.replace(/\D/g, ''));
    if (emails.length <= 1 && phones.length <= 1) {
      record(name, role, emails[0], phones[0]);
      continue;
    }
    for (const email of emails) record(name, role, email);
    for (const phone of phones) record(name, role, '', phone);
  }
  for (const phone of org.phones.filter(number => !staffPhones.has(number.replace(/\D/g, ''))).slice(0, 15)) {
    record('', 'Published phone', '', phone);
  }
  return rows;
}

function relatedPages(page, url) {
  const matches = new Map();
  for (const link of page.querySelectorAll('a[href]')) {
    const raw = link.getAttribute('href').trim();
    if (!raw || raw.startsWith('#') || raw.startsWith('?')) continue;
    let next;
    try { next = new URL(raw, url); } catch { continue; }
    if (next.origin !== url.origin || next.username || next.password || /\.[a-z\d]{2,5}$/i.test(next.pathname) && !/\.(?:html?|php|aspx?)$/i.test(next.pathname)) continue;
    next.hash = '';
    if (!PAGE_HINT.test(clean(link.textContent) + ' ' + next.pathname.replace(/[_-]/g, ' '))) continue;
    if (!matches.has(next.href)) matches.set(next.href, next);
    if (matches.size >= 60) break;
  }
  const priority = url => {
    const path = url.pathname.replace(/[_-]/g, ' ');
    if (/\bcontacts?\b/i.test(path)) return 0;
    if (/faculty|staff|teacher|leadership|directory|principal/i.test(path)) return 1;
    return /admission/i.test(path) ? 2 : 3;
  };
  return [...matches.values()].sort((a, b) => priority(a) - priority(b));
}

export async function scanSite(site, signal, onPage) {
  let policy;
  try {
    policy = robotsPolicy(await fetchPage(new URL('/robots.txt', site.url), signal, true));
  } catch (error) {
    signal.throwIfAborted();
    throw new Error('Could not read robots.txt. Check the final HTTPS website address.');
  }
  const queue = [site.url];
  const seen = new Set();
  const rows = [];
  const failures = [];
  const readSources = [];
  for (const url of queue) {
    signal.throwIfAborted();
    if (seen.size >= LIMIT) break;
    if (seen.has(url.href)) continue;
    seen.add(url.href);
    if (!policy(url)) {
      failures.push('Blocked by robots.txt');
      continue;
    }
    onPage(url);
    await new Promise(resolve => setTimeout(resolve, 700));
    try {
      const page = inertPage(await fetchPage(url, signal));
      readSources.push(url.href);
      rows.push(...extract(page, site.school, url));
      queue.push(...relatedPages(page, url));
    } catch (error) {
      signal.throwIfAborted();
      failures.push('Page unavailable or redirected');
    }
  }
  return { rows: rows.map(row => ({ ...row, country: site.country ?? '', type: site.type ?? '' })), pages: readSources.length, readSources, failures };
}

const COLUMNS = [
  ['school', 'Institution'], ['country', 'Country code'], ['type', 'Institution type'], ['name', 'Contact name'], ['role', 'Role'],
  ['email', 'Email'], ['phone', 'Phone'], ['source', 'Source URL'],
  ['status', 'Verification'], ['checked', 'Checked on (UTC)']
];
export const rowKey = row => JSON.stringify([row.school, row.source, row.name, row.role, row.email, row.phone]);
export function toCsv(rows) {
  function cell(field) {
    let value = String(field ?? '');
    if (/^[\s\uFEFF]*[=+\-@＝＋－＠]|^[\r\n\t]/u.test(value)) value = "'" + value;
    return '"' + value.replaceAll('"', '""') + '"';
  }
  return '\uFEFF' + [COLUMNS.map(([, label]) => cell(label)).join(','),
    ...rows.map(row => COLUMNS.map(([key]) => cell(row[key])).join(','))].join('\r\n') + '\r\n';
}
