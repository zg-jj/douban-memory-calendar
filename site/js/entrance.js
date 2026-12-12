export function createEntrance({documentRef = globalThis.document, windowRef = globalThis.window} = {}) {
  const root = documentRef.createElement('section');
  root.className = 'entrance';
  root.tabIndex = -1;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', '书影音正在准备');
  root.innerHTML = '<div class="entrance-progress" role="progressbar" aria-label="开场准备进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span class="entrance-progress-fill" aria-hidden="true"></span></div><button class="entrance-retry" type="button" aria-label="加载失败，刷新页面重试" hidden><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5"/><path d="M19 11a7 7 0 0 0-12-5L4 9m16 6-3 3A7 7 0 0 1 5 13"/></svg></button><span class="entrance-status" role="status" aria-live="polite"></span>';
  const bar = root.querySelector('.entrance-progress');
  const fill = root.querySelector('.entrance-progress-fill');
  const status = root.querySelector('.entrance-status');
  const retry = root.querySelector('.entrance-retry');
  const motion = windowRef.matchMedia('(prefers-reduced-motion: reduce)');
  const duration = 3800;
  let state = 'loading';
  let target = 5;
  let displayed = 0;
  let ready = false;
  let start = 0;
  let lastFrame = 0;
  let frame = 0;
  let exitTimer = 0;
  let enterCallback = () => {};

  function underlyingInert(value) {
    for (const element of documentRef.querySelectorAll('.focus-header,.focus-main')) element.inert = value;
  }
  function render(value) {
    displayed = Math.max(0, Math.min(100, value));
    fill.style.transform = `scaleX(${displayed / 100})`;
    bar.setAttribute('aria-valuenow', String(Math.round(displayed)));
  }
  function enter() {
    if (state !== 'loading' || !ready) return;
    state = 'entered';
    root.dataset.state = state;
    render(100);
    root.classList.add('is-exiting');
    exitTimer = windowRef.setTimeout(() => {
      root.remove();
      documentRef.body.classList.remove('is-entering');
      underlyingInert(false);
      if (documentRef.activeElement === documentRef.body) documentRef.querySelector('#replay-entrance')?.focus({preventScroll: true});
      enterCallback();
    }, motion.matches ? 0 : 240);
  }
  function tick(now) {
    frame = 0;
    if (state !== 'loading') return;
    const elapsed = Math.min(1, (now - start) / duration);
    const limit = motion.matches ? 100 : elapsed * elapsed * (3 - 2 * elapsed) * 100;
    const desired = Math.min(target, limit);
    const delta = Math.min(1, (now - lastFrame) / 110);
    render(motion.matches ? desired : displayed + (desired - displayed) * delta);
    lastFrame = now;
    if (ready && desired === 100 && displayed > 99.8) enter();
    else frame = windowRef.requestAnimationFrame(tick);
  }
  function mount(isReplay = false) {
    windowRef.cancelAnimationFrame(frame);
    windowRef.clearTimeout(exitTimer);
    state = 'loading';
    ready = isReplay;
    target = isReplay ? 100 : 5;
    root.dataset.state = state;
    root.classList.remove('is-exiting');
    retry.hidden = true;
    bar.hidden = false;
    status.textContent = '';
    render(0);
    documentRef.body.append(root);
    documentRef.body.classList.add('is-entering');
    underlyingInert(true);
    root.focus({preventScroll: true});
    start = lastFrame = windowRef.performance.now();
    frame = windowRef.requestAnimationFrame(tick);
  }
  retry.addEventListener('click', () => windowRef.location.reload());
  mount();
  return {
    progress(value) {
      if (state !== 'loading') return;
      target = Math.max(target, Math.min(95, Math.max(0, Number(value) || 0)));
    },
    ready() {
      if (state !== 'loading') return;
      ready = true;
      target = 100;
    },
    fail(error) {
      if (state !== 'loading') return;
      state = 'failed';
      root.dataset.state = state;
      windowRef.cancelAnimationFrame(frame);
      frame = 0;
      bar.hidden = true;
      retry.hidden = false;
      status.textContent = `加载失败：${error || '请刷新页面重试'}`;
      retry.setAttribute('title', status.textContent);
      retry.focus({preventScroll: true});
    },
    replay() { if (state === 'entered') mount(true); },
    onEnter(callback) { enterCallback = typeof callback === 'function' ? callback : () => {}; },
  };
}
