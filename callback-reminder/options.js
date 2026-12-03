const $ = (id) => document.getElementById(id);
let audio = null, playing = null;

function msg(text, bad) { $('msg').textContent = text; $('msg').className = bad ? 'bad' : 'good'; }
function stop() { if (audio) audio.pause(); audio = null; playing = null; render(); }

async function play(id) {
  if (playing === id) return stop();
  if (audio) audio.pause();
  playing = id;
  const src = await soundSrc(id);
  if (src) {
    audio = new Audio(src);
    audio.onended = stop;
    audio.play();
  } else {
    const ctx = new AudioContext();
    [0, 0.35, 0.7].forEach((d, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'square'; o.frequency.value = i === 2 ? 1175 : 880;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + d);
      g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + d + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + d + 0.25);
      o.connect(g).connect(ctx.destination); o.start(ctx.currentTime + d); o.stop(ctx.currentTime + d + 0.3);
    });
    setTimeout(stop, 1200);
  }
  render();
}

async function render() {
  const [opts, cur] = await Promise.all([getSoundOptions(), getSoundChoice()]);
  const list = $('list');
  list.innerHTML = '';
  for (const o of opts) {
    const row = document.createElement('div');
    row.className = 'opt' + (o.id === cur ? ' sel' : '');
    const radio = document.createElement('span');
    radio.className = 'radio';
    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = o.name;
    const b = document.createElement('button');
    b.className = 'btn';
    b.append(icon(playing === o.id ? 'stop' : 'play'), playing === o.id ? 'Stop' : 'Test');
    b.onclick = (e) => { e.stopPropagation(); play(o.id); };
    row.onclick = async () => { await chrome.storage.local.set({ soundChoice: o.id }); render(); msg('Saved ✓'); };
    row.append(radio, name, b);
    list.append(row);
  }
  const { sound } = await chrome.storage.local.get('sound');
  $('removeCustom').hidden = !sound;
}

$('file').onchange = () => {
  const f = $('file').files[0];
  if (!f) return;
  if (f.size > 20 * 1024 * 1024) return msg('File too big (max 20 MB).', true);
  const rd = new FileReader();
  rd.onload = () => {
    const probe = new Audio(rd.result);
    probe.onerror = () => msg('This file can’t be played. Try an MP3.', true);
    probe.oncanplay = async () => {
      probe.oncanplay = null;
      await chrome.storage.local.set({ sound: { name: f.name, data: rd.result }, soundChoice: 'custom' });
      stop(); msg('Uploaded and selected ✓');
    };
  };
  rd.readAsDataURL(f);
};

$('removeCustom').onclick = async () => {
  const cur = await getSoundChoice();
  await chrome.storage.local.remove('sound');
  if (cur === 'custom') await chrome.storage.local.remove('soundChoice');
  stop(); msg('Own sound removed.');
};

render();

hydrateIcons();
$('themeToggle').onclick = toggleTheme;

// ---------------------------------------------------------------- backup
function fmtStamp(ts) {
  const d = new Date(ts);
  return d.toLocaleDateString([], { day: '2-digit', month: '2-digit', year: 'numeric' }) + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

async function showBackupStatus() {
  const { lastBackup } = await chrome.storage.local.get('lastBackup');
  const box = $('backupStatus');
  box.className = 'status' + (lastBackup && !lastBackup.ok ? ' bad' : '');
  const txt = box.querySelector('div');
  txt.textContent = '';
  if (!lastBackup) { txt.textContent = 'No backup yet – click “Back up now”.'; return; }
  const line = document.createElement('div');
  line.textContent = lastBackup.ok ? `Last backup: ${fmtStamp(lastBackup.at)}` : `Backup failed (${lastBackup.error}) – ${fmtStamp(lastBackup.at)}`;
  txt.append(line);
  if (lastBackup.path) { const c = document.createElement('code'); c.textContent = lastBackup.path; txt.append(c); }
}

$('backupNow').onclick = async () => {
  $('backupNow').disabled = true;
  await chrome.runtime.sendMessage({ type: 'backupNow' });
  $('backupNow').disabled = false;
  showBackupStatus();
};

$('showBackup').onclick = async () => {
  const { backupId } = await chrome.storage.local.get('backupId');
  if (backupId) chrome.downloads.show(backupId);
  else $('restoreMsg').textContent = 'No backup file yet.';
};

$('restoreFile').onchange = () => {
  const f = $('restoreFile').files[0];
  if (!f) return;
  const rd = new FileReader();
  rd.onload = async () => {
    let data;
    try { data = JSON.parse(rd.result); } catch (e) { data = null; }
    const res = await chrome.runtime.sendMessage({ type: 'restore', data });
    const m = $('restoreMsg');
    if (res && res.ok) {
      m.className = ''; m.textContent = `Restored ✓  ${res.reminders} callbacks, ${res.log} log entries.`;
      renderLog(); render();
    } else {
      m.className = 'bad'; m.textContent = (res && res.error) || 'Could not read this file.';
    }
    $('restoreFile').value = '';
  };
  rd.readAsText(f);
};

// ---------------------------------------------------------------- call log
async function renderLog() {
  const { log = [] } = await chrome.storage.local.get('log');
  const wrap = $('logTable');
  wrap.innerHTML = '';
  if (!log.length) { wrap.innerHTML = '<div class="empty-log">No completed calls yet.</div>'; return; }
  const table = document.createElement('table');
  table.innerHTML = '<thead><tr><th>Done</th><th>Ticket</th><th>Reporter</th><th>Organisation</th><th>Phone</th></tr></thead>';
  const tb = document.createElement('tbody');
  for (const l of log.slice(0, 200)) {
    const tr = document.createElement('tr');
    const cell = (text, cls) => { const td = document.createElement('td'); if (cls) td.className = cls; td.textContent = text || '–'; tr.append(td); return td; };
    cell(fmtStamp(l.doneAt), 'num');
    const key = (l.label.match(/\b[A-Z][A-Z0-9_]+-\d+\b/) || [l.label])[0];
    const td = cell('');
    td.textContent = '';
    const a = document.createElement(l.url ? 'a' : 'span');
    a.textContent = key; a.title = l.label;
    if (l.url) { a.href = l.url; a.target = '_blank'; }
    td.append(a);
    cell(l.reporter); cell((l.organizations || []).join(', ')); cell(l.phone, 'num');
    tb.append(tr);
  }
  table.append(tb);
  wrap.append(table);
  if (log.length > 200) { const m = document.createElement('div'); m.className = 'empty-log'; m.textContent = `Showing 200 of ${log.length}. Export CSV for all.`; wrap.append(m); }
}

$('exportCsv').onclick = async () => {
  const { log = [] } = await chrome.storage.local.get('log');
  if (!log.length) { $('logMsg').textContent = 'Nothing to export yet.'; return; }
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [['Done', 'Scheduled for', 'Ticket', 'Reporter', 'Organisation', 'Phone', 'Note', 'Link']]
    .concat(log.map(l => [fmtStamp(l.doneAt), fmtStamp(l.scheduledFor), l.label, l.reporter, (l.organizations || []).join(', '), l.phone, l.note, l.url]));
  const csv = '﻿' + rows.map(r => r.map(q).join(';')).join('\r\n');   // ; + BOM = opens correctly in Swiss/German Excel
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `call-log-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};

$('clearLog').onclick = async () => {
  if (!confirm('Delete the whole call log? The backup file is updated too, so this can’t be undone.')) return;
  await chrome.storage.local.set({ log: [] });
  renderLog();
};

chrome.storage.onChanged.addListener((c, area) => {
  if (area !== 'local') return;
  if (c.lastBackup) showBackupStatus();
  if (c.log) renderLog();
});

showBackupStatus();
renderLog();
if (location.hash) {
  const target = document.querySelector(location.hash);
  if (target) { target.scrollIntoView(); const btn = $('restoreBtn'); if (location.hash === '#backup') btn.classList.add('highlight'); }
}
