// Plays the custom alarm sound (looped) or a fallback beep, until closed (max 3 min).
const MAX_MS = 180000;

function beepLoop() {
  const ctx = new AudioContext();
  const beep = (t, f) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'square'; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    o.connect(g).connect(ctx.destination);
    o.start(t); o.stop(t + 0.3);
  };
  const ring = () => { const t = ctx.currentTime + 0.05; beep(t, 880); beep(t + 0.35, 880); beep(t + 0.7, 1175); };
  ring();
  const iv = setInterval(ring, 2000);
  setTimeout(() => clearInterval(iv), MAX_MS);
}

chrome.runtime.sendMessage({ type: 'getSound' }).then(async (res) => {
  if (res && res.src) {
    const audio = new Audio(res.src);
    audio.loop = true;
    audio.volume = 1;
    try { await audio.play(); } catch { beepLoop(); }
  } else {
    beepLoop();
  }
  setTimeout(() => chrome.runtime.sendMessage({ type: 'stopSound' }), MAX_MS);
});
