/** One audio element, cancellable fades, and stale play-promise protection. */
export function createPreviewAudio({createAudio = () => new Audio(), raf = requestAnimationFrame, cancelRaf = cancelAnimationFrame,
  now = () => performance.now(), onStatus = () => {}} = {}) {
  let audio = null, frame = 0, generation = 0, enabled = false, activeUrl = '';
  const fade = (target, after = () => {}) => {
    cancelRaf(frame);
    if (!audio) { after(); return; }
    const start = audio.volume, started = now(), token = generation;
    const tick = () => {
      if (token !== generation || !audio) return;
      const fraction = Math.min(1, (now() - started) / 280);
      audio.volume = Math.max(0, Math.min(1, start + (target - start) * fraction));
      if (fraction < 1) frame = raf(tick); else { frame = 0; after(); }
    };
    frame = raf(tick);
  };
  const stop = (immediate = false) => {
    generation++; cancelRaf(frame); frame = 0;
    if (!audio) return;
    const finish = () => { audio.pause(); audio.removeAttribute('src'); audio.load(); activeUrl = ''; };
    if (immediate) finish(); else fade(0, finish);
  };
  const unlock = () => {
    enabled = true;
    if (!audio) {
      audio = createAudio(); audio.preload = 'none';
      audio.addEventListener('error', () => onStatus('试听暂时不可用，可在作品设置中更换音源'));
      audio.addEventListener('ended', () => { if (activeUrl) onStatus('试听结束'); activeUrl = ''; });
    }
    // A silent, tiny local buffer played in the click handler unlocks mobile audio.
    audio.src = 'assets/audio/unlock.wav';
    audio.volume = 0;
    const pending = audio.play();
    pending?.catch(() => {});
    return true;
  };
  return {
    get enabled() { return enabled; }, get activeUrl() { return activeUrl; },
    enable() { if (!enabled) unlock(); },
    disable() { enabled = false; stop(true); },
    stop,
    async play(url, title = '') {
      if (!enabled || !url) { stop(); return; }
      if (url === activeUrl && audio && !audio.paused) { generation++; fade(.28); return; }
      stop(true); const token = ++generation;
      if (!audio) return;
      audio.src = url; audio.volume = 0; activeUrl = url;
      try {
        await audio.play();
        if (token !== generation) return;
        fade(.28); onStatus(title ? `正在试听 · ${title}` : '正在试听');
      } catch {
        if (token !== generation) return;
        activeUrl = ''; onStatus('未能开始试听，请再次点击开启声音或更换音源');
      }
    },
    destroy() { stop(true); enabled = false; audio = null; }
  };
}
