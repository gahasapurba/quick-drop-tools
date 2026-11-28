// Pasang tema sebelum render agar tidak berkedip (sama dengan src/lib/theme.ts).
// Berkas terpisah (bukan skrip inline) agar Content-Security-Policy cukup `script-src 'self'`.
(function () {
  var t = null;
  try { t = localStorage.getItem('qd_theme_choice'); } catch (e) {}
  if (t !== 'light' && t !== 'dark') t = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  document.documentElement.dataset.theme = t;
})();
