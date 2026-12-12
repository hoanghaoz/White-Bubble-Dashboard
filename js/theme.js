(() => {
  const root = document.documentElement;
  const browserTint = document.querySelector('meta[name="theme-color"]');
  const storageKey = 'glass-sales-dashboard:theme';
  const themeColor = theme => theme === 'dark' ? '#111110' : '#e1e5e2';

  function applyTheme(theme) {
    root.dataset.theme = theme;
    browserTint.content = themeColor(theme);
  }

  let theme = 'light';
  try {
    if (localStorage.getItem(storageKey) === 'dark') theme = 'dark';
  } catch {
    // The toggle still works for the current page when storage is unavailable.
  }
  applyTheme(theme);

  document.addEventListener('DOMContentLoaded', () => {
    const toggles = document.querySelectorAll('.theme-toggle');
    const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const reduceMotion = () => motionPreference.matches || root.dataset.motion === 'reduced';
    let cancelMotion = null;

    function updateButtons() {
      const dark = theme === 'dark';
      for (const toggle of toggles) {
        toggle.setAttribute('aria-pressed', String(dark));
        toggle.title = dark ? 'Switch to light theme' : 'Switch to dark theme';
      }
    }

    function renderTheme() {
      applyTheme(theme);
      updateButtons();
    }

    function settleTheme() {
      if (!cancelMotion) return false;
      cancelMotion();
      cancelMotion = null;
      renderTheme();
      return true;
    }

    function crossfade(toggle) {
      root.setAttribute('data-theme-transition', '');
      toggle.dataset.iconMotion = 'crossfade';
      const clearStyle = () => {
        root.removeAttribute('data-theme-transition');
        delete toggle.dataset.iconMotion;
      };
      const transition = document.startViewTransition(() => {
        if (cancelMotion === cancel) renderTheme();
      });
      const cancel = () => {
        transition.skipTransition();
        clearStyle();
      };
      cancelMotion = cancel;
      const clear = () => {
        if (cancelMotion !== cancel) return;
        cancelMotion = null;
        clearStyle();
      };
      // A skipped capture can reject ready while the theme update still succeeds.
      transition.ready.catch(() => {});
      transition.finished.then(clear, clear);
    }

    async function fadeThrough(toggle) {
      const body = document.body;
      const fadeOut = 90, fadeIn = 160;
      const background = root.animate([
        { backgroundColor: themeColor(root.dataset.theme) },
        { backgroundColor: themeColor(theme) },
      ], { duration: fadeOut + fadeIn, easing: 'ease-in-out' });
      let fade = body.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: fadeOut, easing: 'ease-in', fill: 'forwards',
      });
      toggle.dataset.iconMotion = 'out';
      const cancel = () => {
        fade.cancel();
        background.cancel();
        delete toggle.dataset.iconMotion;
      };
      cancelMotion = cancel;
      try {
        await fade.finished;
        if (cancelMotion !== cancel) return;
        renderTheme();
        toggle.dataset.iconMotion = 'in';
        fade.cancel();
        fade = body.animate([{ opacity: 0 }, { opacity: 1 }], { duration: fadeIn, easing: 'ease-out' });
        await fade.finished;
      } catch (error) {
        if (error.name !== 'AbortError') throw error;
      } finally {
        if (cancelMotion === cancel) {
          cancelMotion = null;
          cancel();
        }
      }
    }

    const skipMotionIfReduced = () => { if (reduceMotion()) settleTheme(); };
    motionPreference.addEventListener('change', skipMotionIfReduced);
    window.addEventListener('glass:preferences', skipMotionIfReduced);
    document.addEventListener('visibilitychange', () => { if (document.hidden) settleTheme(); });

    function switchTheme(event) {
      const toggle = event.currentTarget;
      theme = theme === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem(storageKey, theme);
      } catch {
        // An unavailable storage area does not interrupt the theme change.
      }
      if (settleTheme()) return;
      if (reduceMotion() || document.hidden) renderTheme();
      else if (typeof document.startViewTransition === 'function') crossfade(toggle);
      else if (typeof root.animate === 'function') void fadeThrough(toggle);
      else renderTheme();
    }

    updateButtons();
    for (const toggle of toggles) toggle.addEventListener('click', switchTheme);
  }, { once: true });
})();
