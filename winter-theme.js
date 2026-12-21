/* A time-limited visual theme; no server jobs, personal data, or stored preference. */
(() => {
  const start = Date.parse('2026-12-21T00:00:00-05:00');
  const end = Date.parse('2026-12-27T00:00:00-05:00');
  let timer;
  function refresh() {
    clearTimeout(timer);
    const now = Date.now();
    if (now >= start && now < end) document.documentElement.dataset.season = 'winter';
    else delete document.documentElement.dataset.season;
    const next = now < start ? start : now < end ? end : null;
    if (next !== null) timer = setTimeout(refresh, Math.min(next - now + 10, 2147483647));
  }
  refresh();
  window.addEventListener('pageshow', refresh);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
})();
