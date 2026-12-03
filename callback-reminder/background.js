// Callback Reminder – service worker
importScripts('sounds.js');
const PRE_MIN = 5;          // pre-warning minutes before the call
const ICON = 'icons/icon128.png';

// ---------- storage ----------
async function getAll() {
  const { reminders = [] } = await chrome.storage.local.get('reminders');
  return reminders;
}
async function saveAll(list) {
  list.sort((a, b) => a.time - b.time);
  await chrome.storage.local.set({ reminders: list });
  updateBadge(list);
}

// Badge = time until next open callback ("45m", "2h", "!" if overdue)
function updateBadge(list) {
  const todo = list.filter(r => r.status === 'todo');
  if (!todo.length) { chrome.action.setBadgeText({ text: '' }); return; }
  const diff = todo[0].time - Date.now();
  let text;
  if (diff <= 0) text = '!';
  else if (diff < 3600000) text = Math.ceil(diff / 60000) + 'm';
  else text = Math.floor(diff / 3600000) + 'h';
  chrome.action.setBadgeText({ text });
  chrome.action.setBadgeBackgroundColor({ color: diff <= 0 ? '#d93025' : diff <= PRE_MIN * 60000 ? '#ff8b00' : '#0052cc' });
}
async function refreshBadge() { updateBadge(await getAll()); }

// ---------- scheduling ----------
function schedule(r) {
  chrome.alarms.create('due:' + r.id, { when: r.time });
  const pre = r.time - PRE_MIN * 60000;
  if (r.pre && pre > Date.now()) chrome.alarms.create('pre:' + r.id, { when: pre });
}
async function unschedule(id) {
  await chrome.alarms.clear('due:' + id);
  await chrome.alarms.clear('pre:' + id);
  chrome.notifications.clear('due:' + id);
  chrome.notifications.clear('pre:' + id);
}
// Re-create alarms after install/browser start; fire anything missed while Brave was closed.
async function reschedule() {
  await chrome.alarms.clearAll();
  chrome.alarms.create('tick', { periodInMinutes: 1 });
  const list = await getAll();
  for (const r of list) {
    if (!r.status) r.status = 'todo';
    if (r.status !== 'todo') continue;
    if (r.time > Date.now()) schedule(r);
    else if (!r.fired) fire(r);
  }
  await saveAll(list);
}
chrome.runtime.onInstalled.addListener(async () => { await reschedule(); writeBackup(); });
chrome.runtime.onStartup.addListener(reschedule);

chrome.alarms.onAlarm.addListener(async (a) => {
  if (a.name === 'tick') return refreshBadge();
  const [kind, id] = a.name.split(':');
  const r = (await getAll()).find(x => x.id === id);
  if (!r || r.status !== 'todo') return;
  kind === 'pre' ? preWarn(r) : fire(r);
  refreshBadge();
});

// ---------- alerts ----------
function preWarn(r) {
  chrome.notifications.create('pre:' + r.id, {
    type: 'basic', iconUrl: ICON, priority: 2,
    title: `📞 In ${PRE_MIN} min: ${r.label}`,
    message: r.note || 'Callback coming up.',
    buttons: r.url ? [{ title: 'Open ticket' }] : []
  });
}

const CARD_W = 380, CARD_H = 250, MARGIN = 14;

async function fire(r) {
  const list = await getAll();
  const item = list.find(x => x.id === r.id);
  if (item) { item.fired = true; await saveAll(list); }

  await closeAlert(r.id);

  // Top-right corner of the primary screen; stack below cards already open
  let left, top;
  try {
    const displays = await chrome.system.display.getInfo();
    const wa = (displays.find(d => d.isPrimary) || displays[0]).workArea;
    const open = (await alertContexts()).length;
    left = wa.left + wa.width - CARD_W - MARGIN;
    top = wa.top + MARGIN + open * (CARD_H + 8);
  } catch (e) {}

  await chrome.windows.create({
    url: `alert.html?id=${encodeURIComponent(r.id)}`,
    type: 'popup', width: CARD_W, height: CARD_H, left, top, focused: true
  });
  startSound();
}

async function startSound() {
  if (await chrome.offscreen.hasDocument()) return;
  await chrome.offscreen.createDocument({
    url: 'offscreen.html', reasons: ['AUDIO_PLAYBACK'], justification: 'Callback alarm sound'
  });
}
async function stopSound() {
  if (await chrome.offscreen.hasDocument()) await chrome.offscreen.closeDocument();
}
async function alertContexts(id) {
  const ctx = await chrome.runtime.getContexts({ contextTypes: ['TAB'] });
  return ctx.filter(c => c.documentUrl.includes('alert.html') &&
    (!id || c.documentUrl.includes('id=' + encodeURIComponent(id))));
}
async function closeAlert(id) {
  for (const c of await alertContexts(id)) chrome.windows.remove(c.windowId).catch(() => {});
}
// Stop the sound once no alert window is left open.
chrome.windows.onRemoved.addListener(async () => {
  if (!(await alertContexts()).length) stopSound();
});

// ---------- actions ----------
async function handle(msg) {
  const list = await getAll();
  const r = list.find(x => x.id === msg.id);
  switch (msg.type) {
    case 'add': {
      const n = { id: crypto.randomUUID(), status: 'todo', fired: false, ...msg.reminder };
      list.push(n);
      await saveAll(list);
      schedule(n);
      return { ok: true };
    }
    case 'done': {
      if (r) { r.status = 'done'; r.doneAt = Date.now(); await logCall(r); }
      await unschedule(msg.id);
      await saveAll(list);
      await closeAlert(msg.id);
      return { ok: true };
    }
    case 'reopen': {
      await unlogCall(msg.id);
      if (r) { r.status = 'todo'; r.fired = r.time <= Date.now(); if (r.time > Date.now()) schedule(r); }
      await saveAll(list);
      return { ok: true };
    }
    case 'delete': {
      await unschedule(msg.id);
      await saveAll(list.filter(x => x.id !== msg.id));
      await closeAlert(msg.id);
      return { ok: true };
    }
    case 'clearDone':
      await saveAll(list.filter(x => x.status !== 'done'));
      return { ok: true };
    case 'snooze': {
      if (!r) return { ok: false };
      await unschedule(r.id);
      r.time = Date.now() + msg.minutes * 60000;
      r.fired = false;
      r.pre = false;
      r.status = 'todo';
      await saveAll(list);
      schedule(r);
      await closeAlert(r.id);
      return { ok: true };
    }
    case 'stopSound':
      await stopSound();
      return { ok: true };
    case 'getSound':
      return { src: await soundSrc() };
    case 'backupNow':
      return await writeBackup();
    case 'restore':
      return await restoreBackup(msg.data);
  }
}
chrome.runtime.onMessage.addListener((msg, _s, send) => {
  if (msg && msg.type) { handle(msg).then(send); return true; }
});

chrome.notifications.onButtonClicked.addListener(async (nid, idx) => {
  const [kind, id] = nid.split(':');
  const r = (await getAll()).find(x => x.id === id);
  if (!r) return;
  if (idx === 0 && r.url) chrome.tabs.create({ url: r.url });
  if (kind === 'due' && idx === 1) handle({ type: 'snooze', id, minutes: 5 });
});
chrome.notifications.onClicked.addListener(async (nid) => {
  const [, id] = nid.split(':');
  const [c] = await alertContexts(id);
  if (c) chrome.windows.update(c.windowId, { focused: true });
});

// ---------- call log (kept even after "Clear done") ----------
async function logCall(r) {
  const { log = [] } = await chrome.storage.local.get('log');
  const entry = {
    id: r.id, label: r.label, reporter: r.reporter || null, organizations: r.organizations || [],
    phone: r.phone || null, note: r.note || null, url: r.url || null,
    scheduledFor: r.time, doneAt: Date.now()
  };
  await chrome.storage.local.set({ log: [entry, ...log.filter(x => x.id !== r.id)].slice(0, 2000) });
}
async function unlogCall(id) {
  const { log = [] } = await chrome.storage.local.get('log');
  await chrome.storage.local.set({ log: log.filter(x => x.id !== id) });
}

// ---------- automatic backup file: Downloads\CallbackReminder\callbacks-backup.json ----------
const BACKUP_FILE = 'CallbackReminder/callbacks-backup.json';
const BACKED_UP_KEYS = ['reminders', 'log', 'soundChoice', 'theme'];
let backupTimer = null;

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !BACKED_UP_KEYS.some(k => k in changes)) return;
  clearTimeout(backupTimer);
  backupTimer = setTimeout(writeBackup, 2000);
});

function waitForDownload(id) {
  return new Promise((resolve) => {
    const done = (ok) => { chrome.downloads.onChanged.removeListener(l); clearTimeout(t); resolve(ok); };
    const l = (d) => {
      if (d.id !== id || !d.state) return;
      if (d.state.current === 'complete') done(true);
      if (d.state.current === 'interrupted') done(false);
    };
    const t = setTimeout(() => done(false), 15000);
    chrome.downloads.onChanged.addListener(l);
  });
}

async function writeBackup() {
  try {
    const data = await chrome.storage.local.get(BACKED_UP_KEYS);
    const payload = { app: 'callback-reminder', version: chrome.runtime.getManifest().version, savedAt: Date.now(), ...data };
    const bytes = new TextEncoder().encode(JSON.stringify(payload, null, 1));
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));

    // hide the download bubble while writing the backup
    try { chrome.downloads.setUiOptions({ enabled: false }); } catch (e) {}
    const id = await chrome.downloads.download({
      url: 'data:application/json;base64,' + btoa(bin),
      filename: BACKUP_FILE, conflictAction: 'overwrite', saveAs: false
    });
    const ok = await waitForDownload(id);
    try { chrome.downloads.setUiOptions({ enabled: true }); } catch (e) {}

    // keep only the newest backup in the download list (the file itself is overwritten)
    const { backupId } = await chrome.storage.local.get('backupId');
    if (backupId && backupId !== id) chrome.downloads.erase({ id: backupId }).catch(() => {});
    const [item] = await chrome.downloads.search({ id });
    const status = { ok, at: payload.savedAt, path: item ? item.filename : null, error: ok ? null : (item && item.error) || 'failed' };
    await chrome.storage.local.set({ backupId: id, lastBackup: status });
    return status;
  } catch (e) {
    try { chrome.downloads.setUiOptions({ enabled: true }); } catch (_) {}
    const status = { ok: false, at: Date.now(), error: String(e.message || e) };
    await chrome.storage.local.set({ lastBackup: status });
    return status;
  }
}

// Merge a backup into what is there now (nothing existing gets deleted)
async function restoreBackup(data) {
  if (!data || data.app !== 'callback-reminder') return { ok: false, error: 'Not a Callback Reminder backup file.' };
  const cur = await chrome.storage.local.get(['reminders', 'log', 'soundChoice', 'theme']);
  const byId = (arr) => new Map((arr || []).map(x => [x.id, x]));

  const rem = byId(data.reminders);
  for (const r of cur.reminders || []) rem.set(r.id, r);                   // local wins on conflicts
  const reminders = [...rem.values()];
  for (const r of reminders) if (r.status === 'todo' && r.time <= Date.now()) r.fired = true;  // show as overdue, no pop-up storm

  const lg = byId(data.log);
  for (const l of cur.log || []) lg.set(l.id, l);
  const log = [...lg.values()].sort((a, b) => b.doneAt - a.doneAt);

  const set = { reminders, log };
  if (!cur.soundChoice && data.soundChoice) set.soundChoice = data.soundChoice;
  if (!cur.theme && data.theme) set.theme = data.theme;
  await chrome.storage.local.set(set);
  await reschedule();
  return { ok: true, reminders: reminders.length, log: log.length };
}
