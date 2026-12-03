const id = new URLSearchParams(location.search).get('id');
const $ = (x) => document.getElementById(x);
hydrateIcons();

(async () => {
  const { reminders = [] } = await chrome.storage.local.get('reminders');
  const r = reminders.find(x => x.id === id);
  if (!r) { window.close(); return; }

  const key = (r.label.match(/\b[A-Z][A-Z0-9_]+-\d+\b/) || [r.label])[0];
  $('key').textContent = key;
  $('key').title = r.label;
  if (r.url) { $('key').href = r.url; $('key').onclick = (e) => { e.preventDefault(); chrome.tabs.create({ url: r.url }); }; }

  $('who').textContent = r.reporter || r.label.replace(key, '').replace(/^\s*[–-]\s*/, '') || 'Callback';
  $('org').textContent = (r.organizations || []).join(', ');
  if (!$('org').textContent) $('org').hidden = true;

  if (r.phone) {
    $('phone').textContent = r.phone;
    $('copy').onclick = async () => {
      await navigator.clipboard.writeText(r.phone.replace(/[^\d+]/g, ''));
      $('copy').textContent = 'Copied';
      setTimeout(() => ($('copy').textContent = 'Copy'), 1500);
    };
  } else {
    $('phoneBox').classList.add('none');
    $('phone').textContent = r.note || 'No number saved';
    $('copy').hidden = true;
  }

  document.title = `Call ${$('who').textContent} · ${key}`;
  const { hm } = fmtTime(r.time);
  const upd = () => {
    const late = Math.floor((Date.now() - r.time) / 60000);
    $('when').textContent = `Callback · ${hm}`;
    $('lateBy').textContent = late >= 1 ? `${late} min late` : 'now';
    document.body.classList.toggle('late', late >= 1);
  };
  upd();
  setInterval(upd, 15000);
})();

$('done').onclick = () => chrome.runtime.sendMessage({ type: 'done', id });
$('mute').onclick = () => chrome.runtime.sendMessage({ type: 'stopSound' });
document.querySelectorAll('[data-snooze]').forEach(b =>
  b.onclick = () => chrome.runtime.sendMessage({ type: 'snooze', id, minutes: +b.dataset.snooze }));
