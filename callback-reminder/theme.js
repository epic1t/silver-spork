// Loaded in <head> so the right theme is applied before first paint (no flash).
(function () {
  let t = null;
  try { t = localStorage.getItem('theme'); } catch (e) {}
  if (!t) t = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  document.documentElement.dataset.theme = t;
  // chrome.storage is the source of truth (survives in the backup); localStorage only avoids a flash
  try {
    chrome.storage.local.get('theme').then(({ theme }) => {
      if (theme && theme !== document.documentElement.dataset.theme) {
        document.documentElement.dataset.theme = theme;
        try { localStorage.setItem('theme', theme); } catch (e) {}
      }
    });
  } catch (e) {}
})();

function toggleTheme() {
  const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem('theme', t); } catch (e) {}
  try { chrome.storage.local.set({ theme: t }); } catch (e) {}
}
