const $ = (id) => document.getElementById(id);
let ticketUrl = null;
let ticketKey = null;
let jira = null;          // { reporter, participants, organizations }
let reminders = [];
let sourceTabId = null;   // the browser tab the ticket came from
const params = new URLSearchParams(location.search);
const DETACHED = params.has('detached');

// ---------- runs inside the Jira tab (same origin → uses your Jira session) ----------
async function jiraLookup(key) {
  try {
    let base = location.origin;
    if (!location.hostname.endsWith('.atlassian.net')) {
      const m = location.pathname.match(/^(.*?)\/(browse|servicedesk|projects|secure|issues)\//);
      if (m) base += m[1];
    }
    const get = async (p) => {
      const r = await fetch(base + p, { credentials: 'include', headers: { Accept: 'application/json' } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    };
    const fields = await get('/rest/api/2/field');
    const find = (type, names) =>
      fields.find(f => f.schema && f.schema.custom === type)?.id ||
      fields.find(f => names.includes((f.name || '').toLowerCase()))?.id || null;
    const pId = find('com.atlassian.servicedesk:sd-request-participants', ['request participants', 'anfrageteilnehmer']);
    const oId = find('com.atlassian.servicedesk:sd-customer-organizations', ['organizations', 'organisationen', 'organization']);

    const phoneIds = fields.filter(f => f.custom && /phone|telefon|tel\.|mobile|handy|natel|rufnummer/i.test(f.name || '')).map(f => f.id);
    const want = ['summary', 'reporter', pId, oId, ...phoneIds].filter(Boolean).join(',');
    const f = (await get(`/rest/api/2/issue/${encodeURIComponent(key)}?fields=${want}`)).fields || {};
    const user = (u) => u && (u.displayName || u.name || u.emailAddress);
    const arr = (v) => Array.isArray(v) ? v : v ? [v] : [];
    return {
      ok: true, base,
      summary: f.summary || null,
      reporter: user(f.reporter) || null,
      participants: arr(pId && f[pId]).map(user).filter(Boolean),
      organizations: arr(oId && f[oId]).map(o => o.name || o.value || String(o)).filter(Boolean),
      phone: phoneIds.map(id => f[id]).map(v => v && typeof v === 'object' ? (v.value || v.name || '') : v).find(v => v && String(v).trim()) || null
    };
  } catch (e) {
    return { ok: false, error: String(e.message || e) };
  }
}

let lastDetails = null;
function showDetails(d) {
  if (d) lastDetails = d;
  $('details').hidden = false;
  if (!d) { $('dReporter').textContent = 'Loading…'; return; }
  if (!d.ok) {
    $('dReporter').textContent = 'Couldn’t load (' + d.error + ')';
    $('dParticipants').textContent = '–';
    $('dOrgs').textContent = '–';
    return;
  }
  $('dReporter').textContent = d.reporter || '–';
  $('dParticipants').textContent = d.participants.join(', ') || '–';
  $('dOrgs').textContent = d.organizations.join(', ') || '–';
}

// ---------- prefill from a Jira tab ----------
const KEY_RE = /\b([A-Z][A-Z0-9_]+-\d+)\b/;

function ticketKeyOf(tab) {
  return (tab.url || '').match(KEY_RE)?.[1] || (tab.title || '').match(KEY_RE)?.[1] || null;
}

async function prefill(tab) {
  if (!tab) return;
  const key = ticketKeyOf(tab);
  if (!key || !tab.url) return;
  const summary = (tab.title || '')
    .replace(/\s*[-–|]\s*(Jira|Service\s*(Desk|Management)).*$/i, '')
    .replace(/^\[?[A-Z][A-Z0-9_]+-\d+\]?\s*[:\-–]?\s*/, '')
    .trim();
  $('label').value = summary ? `${key} – ${summary}` : key;
  ticketKey = key;
  ticketUrl = `${new URL(tab.url).origin}/browse/${key}`;
  sourceTabId = tab.id;
  jira = null;

  showDetails(null);
  try {
    const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: jiraLookup, args: [key] });
    const d = res && res.result;
    if (ticketKey !== key) return;          // user switched ticket meanwhile
    if (d && d.ok) {
      jira = { reporter: d.reporter, participants: d.participants, organizations: d.organizations };
      if (d.phone && !$('phone').value) $('phone').value = String(d.phone).trim();
      ticketUrl = `${d.base}/browse/${key}`;
      if (d.summary && $('label').value.startsWith(key)) $('label').value = `${key} – ${d.summary}`;
    }
    showDetails(d || { ok: false, error: 'no result' });
  } catch (e) {
    showDetails({ ok: false, error: e.message });
  }
  saveDraft();
}

async function currentTab() {
  if (DETACHED) {
    const id = +params.get('tab');
    try { return await chrome.tabs.get(id); } catch (e) { return null; }
  }
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

// ---------- draft: keeps what you typed when the popup closes ----------
function formIsClean() {
  return !$('time').value.trim() && !$('note').value.trim() && !$('phone').value.trim() && !$('date').value;
}

let draftTimer = null;
function saveDraftNow() {
  clearTimeout(draftTimer);
  if (formIsClean()) return chrome.storage.session.remove('draft');
  return chrome.storage.session.set({ draft: {
    label: $('label').value, time: $('time').value, note: $('note').value, phone: $('phone').value,
    date: $('date').value, pre: $('pre').checked,
    ticketKey, ticketUrl, sourceTabId, jira, details: lastDetails, t: Date.now()
  } });
}
function saveDraft() {
  clearTimeout(draftTimer);
  draftTimer = setTimeout(saveDraftNow, 150);
}

async function restoreDraft() {
  const { draft } = await chrome.storage.session.get('draft');
  if (!draft || Date.now() - draft.t > 4 * 3600000) return false;
  $('label').value = draft.label; $('time').value = draft.time; $('note').value = draft.note;
  $('phone').value = draft.phone; $('date').value = draft.date; $('pre').checked = draft.pre;
  ({ ticketKey, ticketUrl, sourceTabId, jira } = draft);
  if (draft.details) showDetails(draft.details);
  $('draftBar').hidden = DETACHED;
  return true;
}

function clearForm() {
  for (const id of ['label', 'time', 'note', 'phone', 'date']) $(id).value = '';
  $('pre').checked = true;
  ticketKey = ticketUrl = jira = null;
  $('details').hidden = true;
  lastDetails = null;
  chrome.storage.session.remove('draft');
  $('draftBar').hidden = true;
  updateDateBtn(); updatePreview();
}

// ---------- pop-out window that stays open ----------
async function popOut() {
  const ctx = await chrome.runtime.getContexts({ contextTypes: ['TAB'] });
  const open = ctx.find(c => c.documentUrl.includes('popup.html') && c.documentUrl.includes('detached'));
  if (open) { chrome.windows.update(open.windowId, { focused: true }); window.close(); return; }
  await saveDraftNow();
  const tab = await currentTab();
  await chrome.windows.create({
    url: `popup.html?detached=1&tab=${tab ? tab.id : ''}`,
    type: 'popup', width: 470, height: 760, focused: true
  });
  window.close();
}

// In the pop-out window: follow the Jira ticket in the browser (needs permission for your Jira site)
async function jiraOrigin() {
  if (ticketUrl) return new URL(ticketUrl).origin;
  const tab = await currentTab();
  return tab && tab.url ? new URL(tab.url).origin : null;
}

async function setupFollow() {
  const origin = await jiraOrigin();
  if (!origin) return;
  const has = await chrome.permissions.contains({ origins: [origin + '/*'] });
  $('permBar').hidden = has;
  $('permAllow').onclick = async () => {
    const ok = await chrome.permissions.request({ origins: [origin + '/*'] });
    $('permBar').hidden = ok;
  };

  const follow = async (tab) => {
    if (!tab || !tab.active || !tab.url || !formIsClean()) return;
    try { if ((await chrome.windows.get(tab.windowId)).type !== 'normal') return; } catch (e) { return; }
    const key = ticketKeyOf(tab);
    if (key && key !== ticketKey) prefill(tab);
  };
  chrome.tabs.onActivated.addListener(async ({ tabId }) => follow(await chrome.tabs.get(tabId).catch(() => null)));
  chrome.tabs.onUpdated.addListener((_id, info, tab) => { if (info.url || info.title || info.status === 'complete') follow(tab); });
}

// ---------- time preview ----------
function pickedDate() { return $('date').value; }

function updatePreview() { renderPreview(); saveDraft(); }

function renderPreview() {
  const v = $('time').value, p = $('preview');
  if (!v.trim()) {
    p.className = 'preview';
    p.textContent = pickedDate() ? `→ ${dayLabel(dateFromStr(pickedDate()).getTime())}, enter a time` : '';
    return;
  }
  const ts = parseTime(v, Date.now(), pickedDate());
  if (!ts) { p.textContent = 'Invalid time'; p.className = 'preview bad'; return; }
  if (ts <= Date.now()) { p.textContent = `${fmtTime(ts).hm} on that day is already past`; p.className = 'preview bad'; return; }
  const { hm, day } = fmtTime(ts);
  p.textContent = `→ ${day} ${hm}`;
  p.className = 'preview';
}

function updateDateBtn() {
  const v = pickedDate();
  $('dateLabel').textContent = v ? dayLabel(dateFromStr(v).getTime()).replace(/^./, c => c.toUpperCase()) : 'Calendar';
  $('dateBtn').classList.toggle('set', !!v);
}

// +15 / +30 / +1h add to what is already in the field
function addMinutes(x) {
  const v = $('time').value.trim();
  const rel = relMinutes(v);
  if (!v) {
    $('time').value = '+' + x;
  } else if (rel !== null) {
    $('time').value = '+' + (rel + x);
  } else {
    const ts = parseTime(v, Date.now(), pickedDate());
    if (!ts) {
      $('time').value = '+' + x;
    } else {
      const d = new Date(ts + x * 60000);
      $('time').value = hmStr(d);
      $('date').value = dateToStr(d);     // keeps the right day, also across midnight
      updateDateBtn();
    }
  }
  updatePreview();
  $('time').focus();
}

// ---------- countdown ----------
function fmtCountdown(ms) {
  const neg = ms < 0;
  let s = Math.floor(Math.abs(ms) / 1000);
  const h = Math.floor(s / 3600); s %= 3600;
  const m = Math.floor(s / 60); s %= 60;
  const pad = (n) => String(n).padStart(2, '0');
  return (neg ? '+' : '') + (h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`);
}
function fmtIn(ms) {
  const min = Math.round(ms / 60000);
  if (min < 1) return 'now';
  if (min < 60) return `in ${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return `in ${h} h${m ? ' ' + m + ' min' : ''}`;
}
function stateOf(r) {
  if (r.status === 'done') return 'done';
  const diff = r.time - Date.now();
  if (diff <= 0) return 'overdue';
  if (diff <= 5 * 60000) return 'soon';
  return 'todo';
}
const PILL = { todo: 'TO DO', soon: 'TO DO', overdue: 'OVERDUE', done: 'DONE' };

function tick() {
  for (const r of reminders) {
    const li = document.querySelector(`[data-id="${r.id}"]`);
    if (!li) continue;
    const st = stateOf(r);
    li.className = 'card ' + st;
    li.querySelector('.pill').textContent = PILL[st];
    li.querySelector('.countdown').textContent = st === 'done' ? 'Done' : fmtCountdown(r.time - Date.now());
  }
  // header summary
  const open = reminders.filter(r => r.status !== 'done');
  const next = $('next');
  next.textContent = '';
  if (!open.length) { next.textContent = 'Nothing scheduled'; return; }
  const overdue = open.filter(r => r.time <= Date.now()).length;
  const up = open.find(r => r.time > Date.now());
  if (overdue) {
    const b = document.createElement('b');
    b.style.color = 'var(--danger)';
    b.textContent = `${overdue} overdue`;
    next.append(b);
    if (up) next.append(` · next ${fmtTime(up.time).hm}`);
  } else {
    const b = document.createElement('b');
    b.textContent = fmtTime(up.time).hm;
    next.append('Next call ', b, ' · ' + fmtIn(up.time - Date.now()));
  }
}

// ---------- list ----------
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
function metaItem(ic, text, strong) {
  const s = el('span', strong ? 'strong' : null);
  const t = el('em', null, text);
  t.title = text;
  s.append(icon(ic), t);
  return s;
}

async function render() {
  ({ reminders = [] } = await chrome.storage.local.get('reminders'));
  reminders.forEach(r => r.status ||= 'todo');
  reminders.sort((a, b) => (a.status === 'done') - (b.status === 'done') || a.time - b.time);
  const open = reminders.filter(r => r.status !== 'done').length;
  $('count').textContent = open || '';
  $('clearDone').hidden = !reminders.some(r => r.status === 'done');

  const ul = $('list');
  ul.innerHTML = '';
  if (!reminders.length) {
    const li = el('li', 'empty', 'No callbacks yet. Open a ticket and set a time.');
    const a = el('a', 'restore-link', 'Lost your callbacks? Restore from backup');
    a.href = '#';
    a.onclick = (e) => { e.preventDefault(); chrome.tabs.create({ url: chrome.runtime.getURL('options.html#backup') }); };
    li.append(el('br'), a);
    ul.append(li); tick(); return;
  }

  for (const r of reminders) {
    const { hm, day } = fmtTime(r.time);
    const li = el('li');
    li.dataset.id = r.id;

    const main = el('div', 'main');
    const line1 = el('div', 'line1');
    const title = el(r.url ? 'a' : 'span', 'title', r.label);
    title.title = r.label;
    if (r.url) { title.href = r.url; title.target = '_blank'; }
    line1.append(el('span', 'pill'), title);
    main.append(line1);

    const meta = el('div', 'meta');
    meta.append(metaItem('clock', `${hm} · ${day}`));
    if (r.reporter) meta.append(metaItem('user', r.reporter, true));
    if (r.organizations?.length) meta.append(metaItem('building', r.organizations.join(', ')));
    main.append(meta);
    if (r.participants?.length || r.note || r.phone) {
      const meta2 = el('div', 'meta');
      if (r.phone) meta2.append(metaItem('phone', r.phone, true));
      if (r.participants?.length) meta2.append(metaItem('users', r.participants.join(', ')));
      if (r.note) meta2.append(metaItem('note', r.note));
      main.append(meta2);
    }

    const side = el('div', 'side');
    const actions = el('div', 'actions');
    const btn = (ic, tip, cls, msg) => {
      const b = el('button', 'icon-btn ' + cls);
      b.title = tip;
      b.append(icon(ic));
      b.onclick = async () => { await chrome.runtime.sendMessage({ ...msg, id: r.id }); render(); };
      return b;
    };
    if (r.status === 'done') actions.append(btn('undo', 'Back to TO DO', 'ok', { type: 'reopen' }), btn('trash', 'Delete', 'del', { type: 'delete' }));
    else actions.append(btn('check', 'Mark done', 'ok', { type: 'done' }), btn('trash', 'Delete', 'del', { type: 'delete' }));
    side.append(el('div', 'countdown'), actions);

    li.append(main, side);
    ul.append(li);
  }
  tick();
}

// ---------- form ----------
$('time').addEventListener('input', updatePreview);
document.querySelectorAll('[data-add]').forEach(b => b.onclick = () => addMinutes(+b.dataset.add.replace('+', '')));

$('date').min = dateToStr(new Date());
$('dateBtn').onclick = () => {
  try { $('date').showPicker(); } catch (e) { $('date').focus(); }
};
$('date').addEventListener('change', () => {
  // switching day while a relative time like "+30" is typed: turn it into a clock time
  const rel = relMinutes($('time').value);
  if (rel !== null && $('date').value) $('time').value = hmStr(new Date(Date.now() + rel * 60000));
  updateDateBtn();
  updatePreview();
  $('time').focus();
});

$('form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const ts = parseTime($('time').value, Date.now(), pickedDate());
  if (!ts || ts <= Date.now()) { updatePreview(); $('time').focus(); return; }
  const label = $('label').value.trim();
  const sameTicket = ticketKey && label.includes(ticketKey);
  await chrome.runtime.sendMessage({
    type: 'add',
    reminder: {
      label, note: $('note').value.trim(), phone: $('phone').value.trim(), time: ts, pre: $('pre').checked,
      url: sameTicket ? ticketUrl : null,
      ...(sameTicket && jira ? jira : {})
    }
  });
  $('time').value = ''; $('note').value = ''; $('phone').value = ''; $('date').value = '';
  chrome.storage.session.remove('draft');
  $('draftBar').hidden = true;
  updateDateBtn(); updatePreview();
  render();
});

$('clearDone').onclick = async () => { await chrome.runtime.sendMessage({ type: 'clearDone' }); render(); };

// ---------- sound switcher ----------
async function fillSounds() {
  const sel = $('soundSelect');
  const [opts, cur] = await Promise.all([getSoundOptions(), getSoundChoice()]);
  sel.innerHTML = '';
  for (const o of opts) sel.append(new Option(o.name, o.id, false, o.id === cur));
}
$('soundSelect').onchange = () => chrome.storage.local.set({ soundChoice: $('soundSelect').value });
$('openSettings').onclick = () => chrome.runtime.openOptionsPage();

// ---------- init ----------
hydrateIcons();
$('themeToggle').onclick = toggleTheme;
if (DETACHED) { document.body.classList.add('detached'); document.title = 'Callbacks'; }
$('popOut').onclick = popOut;
$('draftDiscard').onclick = async () => { clearForm(); await prefill(await currentTab()); $('label').focus(); };
document.querySelectorAll('#form input').forEach(el => el.addEventListener('input', saveDraft));
$('pre').addEventListener('change', saveDraft);
$('date').addEventListener('change', saveDraft);

(async () => {
  const restored = await restoreDraft();
  if (restored) { updateDateBtn(); updatePreview(); }
  else await prefill(await currentTab());
  if (DETACHED) setupFollow();
  ($('label').value ? $('time') : $('label')).focus();
})();
render();
fillSounds();
setInterval(tick, 1000);
chrome.storage.onChanged.addListener((c) => { if (c.reminders) render(); });
