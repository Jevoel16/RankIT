// Applies a saved light or dark choice before React renders, so there's no flash. System needs nothing.
(function () {
  try {
    var saved = localStorage.getItem('rankit_theme');
    if (saved === 'light' || saved === 'dark') document.documentElement.setAttribute('data-theme', saved);
  } catch (e) {
    /* storage unavailable: follow the system */
  }
})();
