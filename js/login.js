(() => {
  const root = document.documentElement;
  const sessionKey = 'glass-sales-dashboard:demo-session';
  function hasSession(area) {
    try {
      return window[area].getItem(sessionKey) === 'active';
    } catch {
      return false;
    }
  }

  const restoreSession = () => hasSession('sessionStorage') || hasSession('localStorage');
  let signedIn = restoreSession();
  root.dataset.session = signedIn ? 'signed-in' : 'signed-out';

  function writeSession(area, active) {
    try {
      const storage = window[area];
      if (active) storage.setItem(sessionKey, 'active');
      else storage.removeItem(sessionKey);
      return true;
    } catch {
      return false;
    }
  }

  function rememberSession(next, remember) {
    signedIn = next;
    const savedInBrowser = next && remember && writeSession('localStorage', true);
    writeSession('sessionStorage', next && !savedInBrowser);
    if (!next) writeSession('localStorage', false);
  }

  const centerOf = rect => ({ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 });
  const sessionEase = 'cubic-bezier(.22, .78, .22, 1)';

  function surfaceFrame(center, width, height, radius) {
    return {
      width: `${width}px`,
      height: `${height}px`,
      borderRadius: `${radius}px`,
      transform: `translate3d(${center.x}px, ${center.y}px, 0) translate(-50%, -50%)`,
    };
  }

  function trackSessionAnimations(signal, reverse = false) {
    const animations = [];

    function play(element, frames, options) {
      const animation = element.animate(frames, {
        fill: 'both',
        easing: sessionEase,
        direction: reverse ? 'reverse' : 'normal',
        ...options,
      });
      animations.push(animation);
      animation.finished.catch(() => {});
      return animation;
    }

    function cancel() {
      for (const animation of animations) animation.cancel();
    }

    signal.addEventListener('abort', cancel, { once: true });
    return {
      play,
      stop() {
        signal.removeEventListener('abort', cancel);
        cancel();
      },
    };
  }

  function revealWorkspace(workspace, play, horizontal, landing) {
    const crossAxis = 'calc(100% + 72px)';
    const fullSweep = 'calc(150% + 104px)';
    const sweepSize = length => horizontal ? `${crossAxis} ${length}` : `${length} ${crossAxis}`;
    const finish = 400;
    workspace.dataset.loginSweep = horizontal ? 'bottom' : 'left';
    const frame = play(workspace, [
      { opacity: 0, maskSize: sweepSize('0px') },
      { opacity: 1, maskSize: sweepSize(fullSweep) },
    ], { delay: Math.max(0, landing - 80), duration: 180 });
    frame.finished.then(() => { delete workspace.dataset.loginSweep; }, () => {});
    const steps = [frame.finished];

    const offset = horizontal ? '0px 10px' : '-16px 0px';
    const easing = 'cubic-bezier(.32, .1, .28, 1)';
    function reveal(elements, delay, duration) {
      for (const element of elements) {
        steps.push(play(element, [
          { opacity: 0, translate: offset },
          { opacity: 1, translate: '0px 0px' },
        ], { delay: landing + delay, duration, easing }).finished);
      }
    }

    const page = workspace.querySelector('#page-content');
    const sections = [...page.children];
    const chrome = workspace.querySelectorAll(':scope > :is(.page-title, .global-search, .account-menu, .mobile-submenu-toggle, .sub-menu)');
    const filters = '.toolbar, .view-tabs';
    const metrics = page.querySelector(':scope > :is(.overview-kpis, .metric-grid)');

    reveal(chrome, 24, 152);
    reveal(sections.filter(section => section.matches('.page-head')), 24, 152);
    reveal(sections.filter(section => section.matches(filters)), 106, 166);
    if (metrics) {
      const groupSize = metrics.matches('.overview-kpis') ? 1 : 2;
      [...metrics.children].forEach((group, index) => {
        const delay = 106 + Math.min(Math.floor(index / groupSize), 1) * 42;
        reveal([group], delay, 168);
      });
    }
    const panels = sections.filter(section => section !== metrics && !section.matches(`.page-head, ${filters}`));
    panels.forEach((panel, index) => {
      const delay = (metrics ? 206 : 176) + Math.min(index, 2) * 20;
      reveal([panel], delay, finish - delay);
    });
    window.GlassMotion?.animateDetails?.(page, {
      numbersAt: landing + 120,
      chartsAt: landing + (metrics ? 224 : 196),
      rowsAt: landing + (metrics ? 248 : 196),
    });
    return steps;
  }

  async function revealWorkspaceAfterLayout(workspace, signal) {
    const { play, stop } = trackSessionAnimations(signal);
    root.dataset.session = 'entering';
    root.dataset.loginStage = 'content';
    try {
      window.GlassMotion?.finish();
      const horizontal = window.matchMedia('(max-width: 650px)').matches;
      await Promise.all(revealWorkspace(workspace, play, horizontal, 0));
    } finally {
      stop();
      delete workspace.dataset.loginSweep;
      delete root.dataset.loginStage;
    }
  }

  async function animateSession({ card, content, shape, workspace, reverse, signal }) {
    const nav = window.GlassNavigation;
    const dock = document.querySelector('.dock');
    const outline = dock.querySelector('.dock-outline');
    const indicator = dock.querySelector('.active-indicator');
    const selected = dock.querySelector('[aria-selected="true"]');
    const { play, stop } = trackSessionAnimations(signal, reverse);
    let notchFrame = 0;
    const stopNotch = () => cancelAnimationFrame(notchFrame);

    signal.addEventListener('abort', stopNotch, { once: true });
    try {
      root.dataset.session = reverse ? 'leaving' : 'entering';
      root.dataset.loginStage = reverse ? 'panel' : 'shape';

      const cardBox = card.getBoundingClientRect();
      const cardCenter = centerOf(cardBox);
      const start = surfaceFrame(cardCenter, cardBox.width, cardBox.height, parseFloat(getComputedStyle(card).borderTopLeftRadius));
      const diameter = Math.min(264, Math.min(cardBox.width, cardBox.height) * .65) * .94;
      const restingCircle = surfaceFrame(cardCenter, diameter, diameter, diameter / 2);

      // Match the painted capsule, excluding the blank space reserved for the active tab.
      nav.setDockNotch(0);
      const outlineBox = outline.getBoundingClientRect();
      const outlineScale = outlineBox.width / outline.viewBox.baseVal.width;
      const bounds = outline.querySelector('#dock-fill').getBBox();
      if (reverse) nav.setDockNotch(1);
      const boundsCenter = centerOf(bounds);
      const dockCenter = { x: outlineBox.left + boundsCenter.x * outlineScale, y: outlineBox.top + boundsCenter.y * outlineScale };
      const dockWidth = bounds.width * outlineScale;
      const dockHeight = bounds.height * outlineScale;
      const horizontal = dockWidth > dockHeight;
      const thickness = Math.min(dockWidth, dockHeight);
      const smallCircle = surfaceFrame(dockCenter, thickness, thickness, thickness / 2);
      const capsule = surfaceFrame(dockCenter, dockWidth, dockHeight, thickness / 2);

      const buttons = [...dock.querySelectorAll('.nav-button, .theme-toggle')];
      let blooms = [];

      async function reshapeForm() {
        const duration = 340;
        const fade = 150;
        shape.hidden = false;
        play(content, [
          { opacity: 1, transform: 'translateY(0)' },
          { opacity: 0, transform: 'translateY(-4px)' },
        ], { duration: fade, delay: reverse ? duration - fade : 0 });
        await play(shape, [start, restingCircle], { duration, easing: 'ease-in-out' }).finished;
        if (reverse) return;

        // Quarter turns keep the rotation continuous and bring the face back to the dock angle.
        const turn = [0, 90, 180, 270, 360].map(angle => ({
          transform: `${restingCircle.transform} perspective(760px) rotate3d(.32, .5, 1, ${angle}deg)`,
        }));
        shape.dataset.spinning = '';
        try {
          await play(shape, turn, { duration: 1000, easing: 'cubic-bezier(.35, .08, .65, .92)' }).finished;
        } finally {
          delete shape.dataset.spinning;
        }
      }

      async function handOffDock() {
        root.dataset.loginStage = 'dock';
        shape.hidden = false;
        const dockFade = play(outline, [{ opacity: 0 }, { opacity: 1 }], { duration: 115 });
        const shapeFade = play(shape, [
          { ...capsule, opacity: 1 },
          { ...capsule, opacity: 0 },
        ], { duration: 115 });
        await Promise.all([dockFade.finished, shapeFade.finished]);
        shape.hidden = !reverse;
        if (reverse) root.dataset.loginStage = 'shape';
      }

      async function animateTabs() {
        const order = reverse ? [...buttons].reverse() : buttons;
        blooms = order.map((button, index) => play(button, [
          { opacity: 0, scale: .18, rotate: '-11deg' },
          { opacity: 1, scale: 1.09, rotate: '3deg', offset: .72 },
          { opacity: 1, scale: 1, rotate: '0deg' },
        ], { duration: 280, delay: index * 49 }));
        await Promise.all(blooms.map(animation => animation.finished));
      }

      async function moveSelection() {
        root.dataset.loginStage = 'dock';
        const origin = selected.getBoundingClientRect();
        const originCenter = centerOf(origin);
        const buttonShadow = getComputedStyle(selected).boxShadow;
        root.dataset.loginStage = reverse ? 'attaching' : 'detaching';
        for (const animation of blooms) animation.cancel();

        const indicatorBox = indicator.getBoundingClientRect();
        const destination = centerOf(indicatorBox);
        const iconCenter = centerOf(selected.getBoundingClientRect());
        const offsetFrom = end => [
          (originCenter.x - end.x) / outlineScale,
          (originCenter.y - end.y) / outlineScale,
        ];
        const [circleX, circleY] = offsetFrom(destination);
        const [iconX, iconY] = offsetFrom(iconCenter);
        const dockTransform = getComputedStyle(indicator).transform;
        const circleTransform = (amount, scaleX, scaleY = scaleX) =>
          `translate3d(${circleX * amount}px, ${circleY * amount}px, 0) ${dockTransform} scale(${scaleX}, ${scaleY})`;
        const travel = { duration: 460, easing: 'cubic-bezier(.32, .08, .24, 1)' };
        const stretch = horizontal ? [.88, 1.12] : [1.12, .88];
        const moveIndicator = play(indicator, [
          { transform: circleTransform(1, origin.width / indicatorBox.width), boxShadow: buttonShadow },
          { transform: circleTransform(.29, ...stretch), offset: .69 },
          { transform: circleTransform(0, 1), boxShadow: 'var(--frame-shadow)' },
        ], travel);
        const moveIcon = play(selected, [
          { translate: `${iconX}px ${iconY}px`, color: 'var(--icon-color)' },
          { translate: `${iconX * .29}px ${iconY * .29}px`, color: 'var(--accent)', offset: .69 },
          { translate: '0px 0px', color: 'var(--accent)' },
        ], travel);

        // The notch follows the same playhead as the circle in either direction.
        function followCircle() {
          const progress = moveIndicator.effect.getComputedTiming().progress ?? (reverse ? 1 : 0);
          nav.setDockNotch(Math.max(0, (progress - .1) / .9));
          notchFrame = requestAnimationFrame(followCircle);
        }
        notchFrame = requestAnimationFrame(followCircle);
        const panelArrival = reverse ? [] : revealWorkspace(workspace, play, horizontal, travel.duration);
        const selectionArrival = Promise.all([moveIndicator.finished, moveIcon.finished]).then(() => {
          stopNotch();
          nav.setDockNotch(reverse ? 0 : 1);
          if (reverse) {
            root.dataset.loginStage = 'dock';
            moveIndicator.cancel();
            moveIcon.cancel();
          } else {
            root.dataset.loginStage = 'content';
          }
        });
        await Promise.all([selectionArrival, ...panelArrival]);
      }

      const phases = [
        reshapeForm,
        () => play(shape, [restingCircle, smallCircle], { duration: 490 }).finished,
        () => play(shape, [smallCircle, capsule], { duration: 365 }).finished,
        handOffDock,
        animateTabs,
        moveSelection,
      ];
      if (reverse) {
        phases.reverse();
        phases.unshift(() => play(workspace, [{ opacity: 0 }, { opacity: 1 }], { duration: 330 }).finished);
      }
      for (const phase of phases) await phase();
    } finally {
      signal.removeEventListener('abort', stopNotch);
      stopNotch();
      stop();
      nav.setDockNotch(1);
      shape.hidden = true;
      delete workspace.dataset.loginSweep;
      delete root.dataset.loginStage;
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    const shell = document.querySelector('.dashboard-shell');
    const workspace = document.getElementById('workspace');
    const pageTitle = document.getElementById('page-title');
    const loginTitle = document.getElementById('login-title');
    const card = document.querySelector('.login-card');
    const content = document.querySelector('.login-content');
    const shape = document.querySelector('.login-shape');
    const form = document.getElementById('login-form');
    const email = document.getElementById('login-email');
    const password = document.getElementById('login-password');
    const passwordToggle = document.getElementById('login-password-toggle');
    const submit = document.getElementById('login-submit');
    const remember = document.getElementById('login-remember');
    const error = document.getElementById('login-error');
    const status = document.getElementById('login-status');
    const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const reducedMotion = () => motionPreference.matches || root.dataset.motion === 'reduced';
    let transition = null;

    function renderSession() {
      root.dataset.session = signedIn ? 'signed-in' : 'signed-out';
      shell.inert = !signedIn;
      const title = signedIn ? pageTitle.title || pageTitle.textContent.trim() : 'Sign in';
      document.title = `${title} · Daymark Supply`;
    }

    function showPassword(visible) {
      password.type = visible ? 'text' : 'password';
      passwordToggle.textContent = visible ? 'Hide' : 'Show';
      passwordToggle.setAttribute('aria-label', visible ? 'Hide password' : 'Show password');
    }

    function clearError() {
      error.hidden = true;
      error.textContent = '';
      for (const field of [email, password]) {
        field.removeAttribute('aria-invalid');
        field.removeAttribute('aria-describedby');
      }
    }

    function resetForm() {
      form.reset();
      showPassword(false);
      clearError();
      status.textContent = '';
      content.inert = false;
    }

    function finishSession() {
      if (!signedIn) window.GlassMotion?.finish();
      resetForm();
      renderSession();
      (signedIn ? pageTitle : loginTitle).focus({ preventScroll: signedIn });
    }

    async function changeSession(next, rememberBrowser = false) {
      if (signedIn === next) return;
      rememberSession(next, rememberBrowser);
      if (transition) {
        transition.abort();
        return;
      }
      if (reducedMotion() || document.hidden || !card.animate || !window.GlassNavigation?.setDockNotch) {
        finishSession();
        return;
      }

      const run = new AbortController();
      transition = run;
      if (!next) resetForm();
      status.textContent = next ? 'Opening workspace.' : 'Signing out.';
      shell.inert = true;
      content.inert = true;
      try {
        await animateSession({ card, content, shape, workspace, reverse: !next, signal: run.signal });
      } catch (error) {
        if (!run.signal.aborted) console.error('The session transition ended early.', error);
        if (next && signedIn && !reducedMotion() && !document.hidden
          && (!run.signal.aborted || run.signal.reason === 'layout')) {
          const recovery = new AbortController();
          transition = recovery;
          try {
            await revealWorkspaceAfterLayout(workspace, recovery.signal);
          } catch (error) {
            if (!recovery.signal.aborted) console.error('The workspace reveal ended early.', error);
          }
        }
      } finally {
        transition = null;
        finishSession();
      }
    }

    passwordToggle.addEventListener('click', () => showPassword(password.type === 'password'));
    form.addEventListener('input', clearError);

    form.addEventListener('submit', event => {
      event.preventDefault();
      const invalid = [email, password].find(field => !field.validity.valid);
      if (!invalid) {
        void changeSession(true, remember.checked);
        return;
      }
      clearError();
      error.hidden = false;
      error.textContent = invalid === email ? 'Enter a valid email address.'
        : 'Enter a password with at least one non-space character.';
      invalid.setAttribute('aria-invalid', 'true');
      invalid.setAttribute('aria-describedby', error.id);
      invalid.focus();
    });

    window.addEventListener('account:logout', () => void changeSession(false));
    window.addEventListener('storage', event => {
      if (event.key !== sessionKey && event.key !== null) return;
      const next = restoreSession();
      if (signedIn === next) return;
      signedIn = next;
      if (transition) transition.abort();
      else finishSession();
    });
    window.addEventListener('resize', () => {
      if (root.dataset.loginStage === 'content') delete workspace.dataset.loginSweep;
      else transition?.abort('layout');
    });
    workspace.addEventListener('viewchange', () => transition?.abort('layout'));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) transition?.abort();
    });
    const checkMotion = () => { if (reducedMotion()) transition?.abort(); };
    motionPreference.addEventListener('change', checkMotion);
    window.addEventListener('glass:preferences', checkMotion);

    renderSession();
    submit.disabled = false;
  }, { once: true });
})();
