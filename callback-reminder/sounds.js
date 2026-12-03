// Bundled alarm sounds – files live in /sounds
const BUILTIN_SOUNDS = [
  { file: 'minecraft-xp.mp3', name: 'Minecraft XP' },
];

async function getSoundChoice() {
  const { soundChoice, sound } = await chrome.storage.local.get(['soundChoice', 'sound']);
  if (soundChoice) return soundChoice;
  if (sound) return 'custom';
  const [first] = await availableBuiltins();
  return first ? 'builtin:' + first.file : 'beep';
}

// Only list bundled sounds whose file is actually there
async function availableBuiltins() {
  const ok = await Promise.all(BUILTIN_SOUNDS.map(s =>
    fetch(chrome.runtime.getURL('sounds/' + s.file), { method: 'HEAD' }).then(r => r.ok).catch(() => false)));
  return BUILTIN_SOUNDS.filter((_, i) => ok[i]);
}

async function getSoundOptions() {
  const { sound } = await chrome.storage.local.get('sound');
  const opts = (await availableBuiltins()).map(s => ({ id: 'builtin:' + s.file, name: s.name }));
  if (sound) opts.push({ id: 'custom', name: '🎵 ' + sound.name });
  opts.push({ id: 'beep', name: 'Beep' });
  return opts;
}

// Returns a playable URL, or null for the generated beep
async function soundSrc(choice) {
  if (!choice) choice = await getSoundChoice();
  if (choice.startsWith('builtin:')) return chrome.runtime.getURL('sounds/' + choice.slice(8));
  if (choice === 'custom') {
    const { sound } = await chrome.storage.local.get('sound');
    return sound ? sound.data : null;
  }
  return null;
}
