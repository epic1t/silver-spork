// Parses "14", "14:30", "14.30", "1430", "930", "+15", "+90", "+1h" into a timestamp.
// dateStr ("YYYY-MM-DD", optional) = day picked in the calendar.
// Without a picked day, clock times already passed today roll over to tomorrow.
function parseTime(input, now = Date.now(), dateStr = '') {
  const s = String(input).trim().toLowerCase().replace(/\s+/g, '');
  let m = s.match(/^\+(\d+)(m|min|h)?$/);
  if (m) {
    const n = +m[1];
    if (!n) return null;
    return now + (m[2] === 'h' ? n * 3600000 : n * 60000);
  }
  m = s.match(/^(\d{1,2})(?:[:.]?(\d{2}))?$/);
  if (m) {
    const h = +m[1], min = +(m[2] || 0);
    if (h > 23 || min > 59) return null;
    const d = dateStr ? dateFromStr(dateStr) : new Date(now);
    d.setHours(h, min, 0, 0);
    if (!dateStr && d.getTime() <= now) d.setDate(d.getDate() + 1);
    return d.getTime();
  }
  return null;
}

// "+30" → 30, "+1h" → 60, anything else → null
function relMinutes(input) {
  const m = String(input).trim().toLowerCase().match(/^\+(\d+)(m|min|h)?$/);
  if (!m) return null;
  return m[2] === 'h' ? +m[1] * 60 : +m[1];
}

function dateFromStr(str) {
  const [y, mo, d] = str.split('-').map(Number);
  return new Date(y, mo - 1, d);
}

function dateToStr(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function hmStr(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
}

function dayLabel(ts, now = Date.now()) {
  const d = new Date(ts).toDateString();
  if (d === new Date(now).toDateString()) return 'today';
  const t = new Date(now); t.setDate(t.getDate() + 1);
  if (d === t.toDateString()) return 'tomorrow';
  return new Date(ts).toLocaleDateString([], { weekday: 'short', day: '2-digit', month: '2-digit' });
}

function fmtTime(ts, now = Date.now()) {
  const hm = new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return { hm, day: dayLabel(ts, now) };
}

if (typeof module !== 'undefined') module.exports = { parseTime, relMinutes, dateFromStr, dateToStr, hmStr, dayLabel, fmtTime };
