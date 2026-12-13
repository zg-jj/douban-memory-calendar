import {MediaItem} from './domain.js';
import {escapeHtml as h, typeName} from './views.js';
import {resolvePresentation, normalizePresentation, parseBilibili, videoPlayerUrl, monthlyWorks, floatingLayout, MAX_POSTER_CHARACTERS} from './presentation.js';
import {createPreviewAudio} from './preview-audio.js';

const typeLabel = {book: '书籍', movie: '影视', music: '音乐'};
const stars = rating => rating ? '★'.repeat(rating) + '☆'.repeat(5 - rating) : '未评分';

export function installMonthlyUI(app) {
  document.body.insertAdjacentHTML('beforeend', `
    <dialog id="monthly-dialog" class="monthly-dialog" aria-labelledby="monthly-title">
      <header class="mm-header"><div><h2 id="monthly-title">本月回忆</h2><p id="monthly-description"></p></div>
        <div class="mm-actions"><button type="button" id="monthly-sound" aria-pressed="false" aria-label="开启声音" title="开启声音"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"/><path class="mm-sound-on" d="M15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/><path class="mm-sound-off" d="m16 9 5 6m0-6-5 6"/></svg></button><button type="button" id="monthly-close" class="mm-primary">查看月历 <span aria-hidden="true">↗</span></button></div></header>
      <div class="mm-toolbar"><div class="mm-month-controls"><button type="button" id="monthly-prev" aria-label="回顾上个月">‹</button><span id="monthly-month"></span><button type="button" id="monthly-next" aria-label="回顾下个月">›</button></div>
        <div class="mm-type-filters" role="group" aria-label="月度回忆类型"><button type="button" data-mm-type="book" aria-pressed="true">书籍</button><button type="button" data-mm-type="movie" aria-pressed="true">影视</button><button type="button" data-mm-type="music" aria-pressed="true">音乐</button></div>
        <div class="mm-zoom"><button type="button" id="monthly-zoom-out" aria-label="缩小封面画布">−</button><button type="button" id="monthly-fit">全部入镜</button><button type="button" id="monthly-zoom-in" aria-label="放大封面画布">＋</button></div></div>
      <div class="mm-stage"><div id="monthly-viewport" class="mm-viewport" tabindex="0" aria-label="本月封面画布，可滚动浏览，或用方向键移动"><div id="monthly-spacer"><div id="monthly-world" class="mm-world"></div></div></div>
      <section id="monthly-preview" class="mm-preview" aria-label="作品预览" hidden><div class="mm-preview-heading"><p id="monthly-preview-title"></p><button type="button" id="monthly-open-memory">查看回忆 ↗</button><button type="button" id="monthly-clear-preview" aria-label="关闭作品预览">×</button></div><blockquote id="monthly-quote" hidden></blockquote><p id="monthly-preview-copy" hidden></p></section></div>
      <span id="monthly-audio-status" class="sr-only" role="status"></span>
    </dialog>
    <dialog id="memory-dialog" class="memory-dialog" aria-labelledby="memory-title"><button type="button" id="memory-close" class="mm-close" aria-label="关闭回忆">×</button><div id="memory-content"></div></dialog>
    <dialog id="media-settings-dialog" class="media-settings-dialog" aria-labelledby="media-settings-title">
      <button type="button" id="media-settings-close" class="mm-close" aria-label="关闭作品设置">×</button><h2 id="media-settings-title">作品设置</h2>
      <form id="media-settings-form"><fieldset><legend>关联视频</legend>
        <label>B站链接<input id="media-video-url" type="text" maxlength="3000" placeholder="链接或 BV 号"></label>
        <details id="media-video-details" class="compact-details"><summary>封面与标题</summary><label>标题<input id="media-video-title" maxlength="300"></label>
        <label>封面地址<input id="media-video-poster" type="url" placeholder="https://…"></label>
        <div class="media-upload-row"><label class="mm-upload">上传封面<input id="media-poster-file" type="file" accept="image/jpeg,image/png,image/webp" hidden></label><button type="button" id="media-poster-remove">移除封面</button><span id="media-poster-status"></span></div>
        <img id="media-poster-preview" class="media-poster-preview" alt="关联视频封面预览" hidden></details>
        <button type="button" id="media-video-preview">预览视频</button><div id="media-settings-player" class="mm-video-player" hidden></div>
      </fieldset><fieldset><legend>配乐</legend>
        <label>候选<select id="media-audio-candidate"><option value="">自行填写</option></select></label>
        <label>音频地址<input id="media-audio-url" type="text" placeholder="HTTPS 音频链接"></label><details id="media-audio-details" class="compact-details"><summary>曲名与来源</summary><label>曲名与演奏者<input id="media-audio-title" maxlength="300"></label>
        <p id="media-audio-source" class="media-source"></p></details><div class="media-inline-actions"><button type="button" id="media-audio-preview">试听</button><button type="button" id="media-audio-stop">停止</button></div><p id="media-audio-feedback" class="media-source" role="status"></p>
      </fieldset><fieldset><legend>摘句</legend>
        <label>候选<select id="media-quote-candidate"><option value="">自行填写</option></select></label>
        <label>句子<textarea id="media-quote-text" maxlength="1000" rows="3"></textarea></label><details id="media-quote-details" class="compact-details"><summary>出处与版本</summary><label>出处<input id="media-quote-source" maxlength="300"></label></details>
      </fieldset><p id="media-settings-error" class="error" role="alert"></p><div class="mm-settings-bottom"><button type="button" id="media-settings-cancel">取消</button><button type="submit" id="media-settings-save" class="mm-primary">保存</button></div></form>
    </dialog>`);

  const $ = selector => document.querySelector(selector);
  const gallery = $('#monthly-dialog'), memory = $('#memory-dialog'), settings = $('#media-settings-dialog');
  const viewport = $('#monthly-viewport'), world = $('#monthly-world'), spacer = $('#monthly-spacer');
  const motion = matchMedia('(prefers-reduced-motion: reduce)'), coarse = matchMedia('(hover: none)');
  const audio = createPreviewAudio({onStatus: text => {
    $('#monthly-audio-status').textContent = text;
    if (settings.open) $('#media-audio-feedback').textContent = text;
    if (/不可用|未能/.test(text) && selectedItemId) { $('#monthly-preview-copy').textContent = '试听暂不可用'; $('#monthly-preview-copy').hidden = false; }
  }});
  let groups = [], selectedItemId = null, eventId = null, origin = null, settingsItemId = null;
  let snapshot = app.store.snapshot(), gallerySignature = '', detailSignature = '', scale = 1, fitScale = 1, fitMode = true;
  let layout = {width: 1100, height: 580, photos: []}, hoverTimer = 0, previewGeneration = 0, closingMemory = false, editing = false;
  let imageValue = '', imageBusy = false, imageGeneration = 0, candidates = [], disposed = false, drag = null;

  const coverHtml = (item, className = '') => `<span class="mm-cover-fallback ${className}"><span>${h(item.title)}</span>${item.cover ? `<img src="${h(item.cover)}" alt="${h(item.title)}封面" draggable="false">` : ''}</span>`;
  const animate = (element, frames, duration = 260) => {
    if (motion.matches || !element?.animate) return Promise.resolve();
    return element.animate(frames, {duration, easing: 'cubic-bezier(.2,.75,.25,1)'}).finished.catch(() => {});
  };
  const unloadPlayer = container => { container?.querySelectorAll('iframe').forEach(frame => { frame.src = 'about:blank'; frame.remove(); }); };
  const stopPreview = (immediate = false) => { clearTimeout(hoverTimer); previewGeneration++; audio.stop(immediate); };
  const soundButton = () => {
    $('#monthly-sound').setAttribute('aria-label', audio.enabled ? '关闭声音' : '开启声音');
    $('#monthly-sound').title = audio.enabled ? '关闭声音' : '开启声音';
    $('#monthly-sound').setAttribute('aria-pressed', String(audio.enabled));
    if (!audio.enabled) $('#monthly-audio-status').textContent = '声音已关闭';
  };

  function setScale(value, center = true) {
    scale = Math.max(.04, Math.min(1.7, value));
    world.style.transform = `scale(${scale})`;
    spacer.style.width = `${Math.max(viewport.clientWidth, layout.width * scale)}px`;
    spacer.style.height = `${Math.max(viewport.clientHeight, layout.height * scale)}px`;
    world.style.left = `${Math.max(0, (viewport.clientWidth - layout.width * scale) / 2)}px`;
    world.style.top = `${Math.max(0, (viewport.clientHeight - layout.height * scale) / 2)}px`;
    if (center) { viewport.scrollLeft = Math.max(0, (layout.width * scale - viewport.clientWidth) / 2); viewport.scrollTop = 0; }
  }
  function fit() {
    fitScale = Math.min(1, Math.max(.04, (viewport.clientWidth - 12) / layout.width), Math.max(.04, (viewport.clientHeight - 12) / layout.height));
    fitMode = true; setScale(fitScale);
  }
  function clearSelection() {
    stopPreview(); selectedItemId = null;
    world.querySelectorAll('.is-selected').forEach(node => node.classList.remove('is-selected'));
    $('#monthly-preview').hidden = true;
    $('#monthly-preview-title').textContent = '';
    $('#monthly-preview-copy').textContent = ''; $('#monthly-preview-copy').hidden = true;
    $('#monthly-quote').hidden = true; $('#monthly-open-memory').hidden = true;
  }
  function renderGallery(force = false) {
    if (!gallery.open) return;
    groups = monthlyWorks(app.calendar.selection);
    const signature = JSON.stringify([app.calendar.year, app.calendar.month, [...app.calendar.types], app.calendar.query, groups]);
    $('#monthly-title').textContent = '本月回忆';
    $('#monthly-description').textContent = `${groups.length} 部作品 · ${groups.reduce((sum, group) => sum + group.events.length, 0)} 次体验${app.calendar.query ? ` · “${app.calendar.query}”` : ''}${snapshot.events.some(event => event.memory.startsWith('示例｜')) ? ' · 示例记录' : ''}`;
    $('#monthly-month').textContent = `${app.calendar.year} 年 ${app.calendar.month} 月`;
    $('#monthly-prev').disabled = app.calendar.year === 1 && app.calendar.month === 1;
    $('#monthly-next').disabled = app.calendar.year === 9999 && app.calendar.month === 12;
    gallery.querySelectorAll('[data-mm-type]').forEach(button => button.setAttribute('aria-pressed', String(app.calendar.types.has(button.dataset.mmType))));
    if (!force && signature === gallerySignature) return;
    const changed = gallerySignature !== signature;
    gallerySignature = signature;
    const oldSelected = selectedItemId; stopPreview();
    layout = floatingLayout(groups.length, Math.max(350,viewport.clientWidth-20), Math.max(250,viewport.clientHeight-20));
    world.style.width = `${layout.width}px`; world.style.height = `${layout.height}px`;
    world.innerHTML = groups.length ? groups.map(({item, events}, index) => {
      const p = layout.photos[index];
      return `<div class="mm-photo-anchor" style="left:${p.x}px;top:${p.y}px;width:${p.width}px;--tilt:${p.rotation}deg;--drift-delay:${p.delay}s;--drift-duration:${p.duration}s"><button type="button" class="mm-photo" data-mm-item="${h(item.id)}" title="${h(item.title)} · ${events.length}次体验" aria-label="${h(item.title)}，${events.length}次体验，查看回忆">${coverHtml(item)}<span class="mm-photo-caption"><span>${h(item.title)}</span><small>${typeLabel[item.type]}${events.length > 1 ? ` · ${events.length} 次` : ''}</small></span></button></div>`;
    }).join('') : `<div class="mm-empty"><p class="mm-empty-mark" aria-hidden="true">✧</p><h3>${app.calendar.types.size ? '本月暂无记录' : '请选择作品类型'}</h3>${app.calendar.types.size ? '<button type="button" data-mm-add>＋ 添加记录</button>' : '<button type="button" data-mm-all>显示全部</button>'}</div>`;
    clearSelection();
    if (changed || fitMode) requestAnimationFrame(() => { if (gallery.open) fit(); });
    else setScale(scale);
    if (oldSelected && groups.some(group => group.item.id === oldSelected)) previewItem(oldSelected, false);
  }
  function previewItem(itemId, canPlay = true) {
    const group = groups.find(group => group.item.id === itemId); if (!group) return;
    stopPreview(); const generation = previewGeneration;
    selectedItemId = itemId;
    world.querySelectorAll('[data-mm-item]').forEach(button => button.classList.toggle('is-selected', button.dataset.mmItem === itemId));
    const {item, events} = group, prefs = resolvePresentation(item);
    $('#monthly-preview').hidden = false;
    $('#monthly-preview-title').textContent = `${item.title} · ${events.length} 次体验`;
    $('#monthly-open-memory').hidden = false;
    const quote = $('#monthly-quote');
    quote.replaceChildren(); quote.hidden = !prefs.quote || item.type !== 'book';
    if (prefs.quote && item.type === 'book') {
      const text = document.createElement('p'); text.textContent = prefs.quote; quote.append(text);
      if (prefs.quoteSource) { const cite = document.createElement('cite'); cite.textContent = prefs.quoteSource; quote.append(cite); }
      animate(quote, [{opacity: 0, transform: 'translateY(7px)'}, {opacity: 1, transform: 'translateY(0)'}]);
    }
    $('#monthly-preview-copy').textContent = item.type !== 'book' && prefs.audioUrl ? prefs.audioTitle : '';
    $('#monthly-preview-copy').hidden = !$('#monthly-preview-copy').textContent;
    if (canPlay && !memory.open && !settings.open) hoverTimer = setTimeout(() => {
      if (generation !== previewGeneration || selectedItemId !== itemId || !gallery.open) return;
      if (item.type !== 'book' && prefs.audioUrl) audio.play(prefs.audioUrl, prefs.audioTitle);
    }, 240);
  }

  function openGallery() {
    if (disposed || app.view !== 'calendar') return;
    stopPreview(true); gallerySignature = ''; fitMode = true;
    if (!gallery.open) gallery.showModal();
    document.body.classList.add('monthly-open'); renderGallery(true);
    $('#monthly-close').focus({preventScroll: true});
    animate(gallery, [{opacity: 0, transform: 'translateY(12px) scale(.985)'}, {opacity: 1, transform: 'none'}]);
  }
  function closeGallery() {
    stopPreview(true); if (memory.open) closeMemory(true);
    if (settings.open) settings.close();
    if (gallery.open) gallery.close();
    document.body.classList.remove('monthly-open');
  }
  function flyCover(from, to, reverse = false) {
    if (motion.matches || !from?.isConnected || !to?.isConnected) return Promise.resolve();
    const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
    if (!a.width || !b.width) return Promise.resolve();
    return animate(to, reverse
      ? [{transform: 'none', opacity: 1}, {transform: `translate(${a.left-b.left}px,${a.top-b.top}px) scale(${a.width/b.width},${a.height/b.height})`, opacity: .2}]
      : [{transform: `translate(${a.left-b.left}px,${a.top-b.top}px) scale(${a.width/b.width},${a.height/b.height})`, opacity: .2}, {transform: 'none', opacity: 1}], reverse ? 180 : 320);
  }
  function renderMemory(force = false) {
    const event = app.store.getEvent(eventId), item = snapshot.items.find(value => value.id === event?.itemId);
    if (!event || !item) { if (memory.open) closeMemory(true); return; }
    const events = snapshot.events.filter(value => value.itemId === item.id).sort((a,b) => a.experiencedAt.localeCompare(b.experiencedAt));
    const prefs = resolvePresentation(item), signature = JSON.stringify([item, event, events]);
    if (!force && signature === detailSignature) return;
    detailSignature = signature; unloadPlayer($('#memory-content'));
    $('#memory-content').innerHTML = `<div class="memory-layout"><div class="memory-cover-column">${coverHtml(item, 'memory-cover')}<p>${h(typeName(item))}${item.creator ? ` · ${h(item.creator)}` : ''}</p></div><section class="memory-copy"><h2 id="memory-title">${h(item.title)}</h2><p class="memory-date">${h(event.experiencedAt || '日期待补充')}<span>${h(stars(event.rating))}</span></p>
      ${events.length > 1 ? `<label class="memory-switch-label">体验记录<select id="memory-event-switch">${events.map(value => `<option value="${h(value.id)}"${value.id === eventId ? ' selected' : ''}>${h(value.experiencedAt || '日期待补充')} · ${h(stars(value.rating))}</option>`).join('')}</select></label>` : ''}
      ${event.comment || event.memory ? `<div class="memory-written">${event.comment ? `<h3>短评</h3><p>${h(event.comment)}</p>` : ''}${event.memory ? `<h3>记忆</h3><p class="memory-own-note">${h(event.memory)}</p>` : ''}</div>` : ''}
      ${prefs.quote ? `<blockquote class="memory-quote"><p>${h(prefs.quote)}</p>${prefs.quoteSource ? `<cite>${h(prefs.quoteSource)}</cite>` : ''}</blockquote>` : ''}
      ${(event.originalExperiencedAt || event.dateNote) ? `<details class="memory-date-source"><summary>原始日期与说明</summary><p>${h(event.originalExperiencedAt || '')} ${h(event.dateNote)}</p></details>` : ''}
      <div class="memory-actions"><button type="button" data-memory-edit class="mm-primary">编辑记录</button><button type="button" data-memory-settings>作品设置</button></div>
    </section></div>
    ${prefs.videoUrl ? `<section class="memory-video"><div class="memory-video-heading"><h3>关联视频</h3><a href="${h(prefs.videoUrl)}" target="_blank" rel="noopener noreferrer">在B站打开 ↗</a></div><div id="memory-video-slot"><button type="button" class="mm-video-poster" data-memory-play aria-label="播放${h(prefs.videoTitle || item.title)}"><img src="${h(prefs.videoPoster || item.cover)}" alt="${h(prefs.videoPoster ? '视频封面' : '作品封面占位')}" referrerpolicy="no-referrer"><span class="mm-video-play" aria-hidden="true">▶</span><span class="mm-video-caption">${h(prefs.videoTitle || '关联视频')}${prefs.videoPoster ? '' : ' · 作品封面占位'}</span></button></div></section>` : ''}`;
  }
  function openMemory(id, source = null) {
    const event = app.store.getEvent(id); if (!event) return;
    stopPreview(true); eventId = id; origin = source || document.activeElement;
    closingMemory = false; renderMemory(true);
    if (!memory.open) memory.showModal();
    $('#memory-close').focus({preventScroll: true});
    flyCover(origin, memory.querySelector('.memory-cover'));
  }
  async function closeMemory(immediate = false) {
    if (closingMemory || !memory.open) return;
    closingMemory = true; stopPreview(true); unloadPlayer($('#memory-content'));
    if (!immediate) await flyCover(origin, memory.querySelector('.memory-cover'), true);
    if (memory.open) memory.close(); closingMemory = false;
    if (!editing && !settings.open) {
      const fallback = gallery.open
        ? [...world.querySelectorAll('[data-mm-item]')].find(node => node.dataset.mmItem === app.store.getEvent(eventId)?.itemId)
        : [...app.calendar.element.querySelectorAll('[data-calendar-event]')].find(node => node.dataset.calendarEvent === eventId);
      (origin?.isConnected ? origin : fallback || $('#open-monthly'))?.focus({preventScroll:true});
    }
  }

  function insertPlayer(container, url, autoplay) {
    stopPreview(true); unloadPlayer(container); container.replaceChildren(); container.hidden = false;
    const iframe = document.createElement('iframe');
    iframe.src = videoPlayerUrl(url, autoplay); iframe.title = '哔哩哔哩关联视频播放器';
    iframe.allow = 'autoplay; fullscreen; picture-in-picture'; iframe.allowFullscreen = true;
    iframe.referrerPolicy = 'strict-origin-when-cross-origin';
    container.classList.add('mm-video-player'); container.append(iframe);
  }
  function loadCandidateOptions(item) {
    const entry = candidates.find(value => value.type === item.type && value.titles.includes(item.title));
    $('#media-audio-candidate').innerHTML = '<option value="">自行填写</option>' + (entry?.audio || []).map((value,index) => `<option value="${index}">${h(value.title)} · ${h(value.artist || '')}</option>`).join('');
    $('#media-quote-candidate').innerHTML = '<option value="">自行填写</option>' + (entry?.quotes || []).map((value,index) => `<option value="${index}">${h(value.text)}</option>`).join('');
    return entry;
  }
  function showPoster() {
    const value = $('#media-video-poster').value.trim() || imageValue;
    const preview = $('#media-poster-preview'); preview.hidden = !value;
    if (value) { preview.src = value; preview.referrerPolicy = 'no-referrer'; } else preview.removeAttribute('src');
    $('#media-poster-status').textContent = imageBusy ? '压缩中…' : value.startsWith('data:') ? '已上传' : value ? '已设置' : '';
  }
  function openSettings(itemId) {
    const item = snapshot.items.find(value => value.id === itemId); if (!item) return;
    stopPreview(true); unloadPlayer($('#memory-content')); settingsItemId = itemId; imageGeneration++;
    const prefs = resolvePresentation(item); imageValue = prefs.videoPoster; imageBusy = false;
    $('#media-settings-title').textContent = `${item.title} · 作品设置`;
    $('#media-video-url').value = prefs.videoUrl; $('#media-video-title').value = prefs.videoTitle;
    $('#media-video-poster').value = prefs.videoPoster.startsWith('https://') ? prefs.videoPoster : '';
    $('#media-audio-url').value = prefs.audioUrl;
    $('#media-audio-title').value = prefs.audioTitle; $('#media-quote-text').value = prefs.quote; $('#media-quote-source').value = prefs.quoteSource;
    $('#media-settings-error').textContent = ''; $('#media-audio-source').textContent = ''; $('#media-audio-feedback').textContent = '';
    $('#media-settings-player').hidden = true; $('#media-settings-save').disabled = false;
    $('#media-video-details').open = Boolean(prefs.videoTitle || prefs.videoPoster);
    $('#media-audio-details').open = Boolean(prefs.audioTitle);
    $('#media-quote-details').open = Boolean(prefs.quoteSource);
    loadCandidateOptions(item); showPoster();
    if (!settings.open) settings.showModal();
    $('#media-video-url').focus({preventScroll: true});
  }

  gallery.addEventListener('cancel', event => { event.preventDefault(); closeGallery(); });
  gallery.addEventListener('close', () => { stopPreview(true); document.body.classList.remove('monthly-open'); });
  $('#monthly-close').addEventListener('click', closeGallery);
  gallery.querySelector('.mm-actions').insertAdjacentHTML('afterbegin','<button type="button" id="monthly-data" aria-label="我的资料" title="我的资料">⋯</button>');
  $('#monthly-data').addEventListener('click', () => { closeGallery(); $('#open-data-tools').click(); });
  $('#monthly-sound').addEventListener('click', () => {
    if (audio.enabled) audio.disable(); else audio.enable(); soundButton();
    if (selectedItemId) previewItem(selectedItemId);
  });
  $('#monthly-prev').addEventListener('click', () => { stopPreview(); app.calendar.stepMonth(-1); });
  $('#monthly-next').addEventListener('click', () => { stopPreview(); app.calendar.stepMonth(1); });
  gallery.querySelectorAll('[data-mm-type]').forEach(button => button.addEventListener('click', () => {
    const type = button.dataset.mmType;
    app.calendar.types.has(type) ? app.calendar.types.delete(type) : app.calendar.types.add(type);
    app.calendar.render();
  }));
  $('#monthly-fit').addEventListener('click', fit);
  $('#monthly-zoom-in').addEventListener('click', () => { fitMode = false; setScale(scale * 1.2, false); });
  $('#monthly-zoom-out').addEventListener('click', () => { fitMode = false; setScale(scale / 1.2, false); });
  $('#monthly-open-memory').addEventListener('click', () => {
    const group = groups.find(value => value.item.id === selectedItemId);
    if (group) openMemory(group.events[0].id, world.querySelector('.is-selected'));
  });
  $('#monthly-clear-preview').addEventListener('click', () => { clearSelection(); viewport.focus({preventScroll:true}); });
  world.addEventListener('pointerover', event => {
    if (coarse.matches) return;
    const button = event.target.closest('[data-mm-item]');
    if (button && !button.contains(event.relatedTarget)) previewItem(button.dataset.mmItem);
  });
  world.addEventListener('pointerout', event => {
    const button = event.target.closest('[data-mm-item]');
    if (button && !button.contains(event.relatedTarget)) stopPreview();
  });
  world.addEventListener('focusin', event => {
    const button = event.target.closest('[data-mm-item]'); if (button) previewItem(button.dataset.mmItem);
  });
  world.addEventListener('focusout', event => {
    if (!world.contains(event.relatedTarget)) {
      stopPreview();
      if (!event.relatedTarget?.closest('#monthly-preview')) clearSelection();
    }
  });
  world.addEventListener('click', event => {
    if (event.target.closest('[data-mm-add]')) { closeGallery(); app.openExperience(); return; }
    if (event.target.closest('[data-mm-all]')) { app.calendar.types = new Set(['book','movie','music']); app.calendar.render(); return; }
    const button = event.target.closest('[data-mm-item]'); if (!button) return;
    if (coarse.matches && event.detail !== 0) { previewItem(button.dataset.mmItem); return; }
    const group = groups.find(value => value.item.id === button.dataset.mmItem);
    if (group) openMemory(group.events[0].id, button);
  });
  viewport.addEventListener('pointerdown', event => {
    if (event.button !== 0 || event.target.closest('button') || event.pointerType === 'touch') return;
    drag = {id: event.pointerId, x: event.clientX, y: event.clientY, left: viewport.scrollLeft, top: viewport.scrollTop};
    viewport.setPointerCapture(event.pointerId); viewport.classList.add('is-panning');
  });
  viewport.addEventListener('click', event => { if (!event.target.closest('button')) clearSelection(); });
  viewport.addEventListener('pointermove', event => {
    if (!drag || drag.id !== event.pointerId) return;
    viewport.scrollLeft = drag.left - event.clientX + drag.x; viewport.scrollTop = drag.top - event.clientY + drag.y;
  });
  const stopDrag = () => { drag = null; viewport.classList.remove('is-panning'); };
  viewport.addEventListener('pointerup', stopDrag); viewport.addEventListener('pointercancel', stopDrag);
  viewport.addEventListener('lostpointercapture', stopDrag);
  viewport.addEventListener('wheel', event => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault(); fitMode = false; setScale(scale * (event.deltaY < 0 ? 1.1 : 1 / 1.1), false);
  }, {passive: false});

  memory.addEventListener('cancel', event => { event.preventDefault(); closeMemory(); });
  memory.addEventListener('close', () => { unloadPlayer($('#memory-content')); stopPreview(true); });
  $('#memory-close').addEventListener('click', () => closeMemory());
  $('#memory-content').addEventListener('click', event => {
    if (event.target.closest('[data-memory-play]')) {
      const item = snapshot.items.find(value => value.id === app.store.getEvent(eventId)?.itemId);
      if (item) insertPlayer($('#memory-video-slot'), resolvePresentation(item).videoUrl, true);
    } else if (event.target.closest('[data-memory-settings]')) {
      const itemId = app.store.getEvent(eventId)?.itemId; if (itemId) openSettings(itemId);
    } else if (event.target.closest('[data-memory-edit]')) {
      editing = true; stopPreview(true); unloadPlayer($('#memory-content')); memory.close(); app.openExperience(eventId);
    }
  });
  $('#memory-content').addEventListener('change', event => {
    if (event.target.id === 'memory-event-switch') { eventId = event.target.value; stopPreview(true); renderMemory(true); }
  });
  $('#experience-dialog').addEventListener('close', () => {
    if (!editing) return;
    editing = false; snapshot = app.store.snapshot();
    if (app.store.getEvent(eventId)) { renderMemory(true); memory.showModal(); }
    else if (gallery.open) renderGallery(true);
  });

  const closeSettings = () => settings.close();
  const revealSetting = field => {
    const element = $(field);
    element.closest('details')?.setAttribute('open','');
    element.focus({preventScroll:true}); element.scrollIntoView({block:'nearest'});
  };
  $('#media-settings-form').addEventListener('invalid', event => { event.target.closest('details')?.setAttribute('open',''); }, true);
  $('#media-settings-close').addEventListener('click', closeSettings); $('#media-settings-cancel').addEventListener('click', closeSettings);
  settings.addEventListener('close', () => {
    imageGeneration++; imageBusy = false; stopPreview(true); unloadPlayer($('#media-settings-player'));
    if (memory.open) renderMemory(true);
  });
  $('#media-video-poster').addEventListener('input', () => { if ($('#media-video-poster').value.trim()) imageValue = ''; showPoster(); });
  $('#media-video-url').addEventListener('change', () => {
    try { const value = parseBilibili($('#media-video-url').value); $('#media-video-url').value = value?.url || ''; $('#media-settings-error').textContent = ''; }
    catch (error) { $('#media-settings-error').textContent = error.message; }
  });
  $('#media-poster-remove').addEventListener('click', () => { imageGeneration++; imageBusy = false; imageValue = ''; $('#media-video-poster').value = ''; $('#media-settings-save').disabled = false; showPoster(); });
  $('#media-poster-file').addEventListener('change', async event => {
    const file = event.target.files[0]; event.target.value = ''; if (!file) return;
    const token = ++imageGeneration; imageBusy = true; $('#media-settings-save').disabled = true; showPoster();
    let blobUrl;
    try {
      if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024) throw new Error('请选择8MB以内的 JPG、PNG 或 WebP 图片');
      blobUrl = URL.createObjectURL(file); const image = new Image();
      image.src = blobUrl; await image.decode();
      if (token !== imageGeneration || !settings.open) return;
      const canvas = document.createElement('canvas'), ratio = Math.min(1, 960 / image.width, 640 / image.height);
      canvas.width = Math.max(1, Math.round(image.width * ratio)); canvas.height = Math.max(1, Math.round(image.height * ratio));
      const ctx = canvas.getContext('2d'); ctx.fillStyle = '#f5f0e6'; ctx.fillRect(0,0,canvas.width,canvas.height); ctx.drawImage(image,0,0,canvas.width,canvas.height);
      let quality = .82, data = canvas.toDataURL('image/jpeg', quality);
      while (data.length > MAX_POSTER_CHARACTERS && quality > .3) { quality -= .12; data = canvas.toDataURL('image/jpeg',quality); }
      if (data.length > MAX_POSTER_CHARACTERS) throw new Error('图片压缩后仍过大，请裁剪后重试');
      imageValue = data; $('#media-video-poster').value = ''; $('#media-settings-error').textContent = '';
    } catch (error) { if (token === imageGeneration) $('#media-settings-error').textContent = error.message || '无法读取图片'; }
    finally {
      if (blobUrl) URL.revokeObjectURL(blobUrl);
      if (token === imageGeneration) { imageBusy = false; $('#media-settings-save').disabled = false; showPoster(); }
    }
  });
  $('#media-video-preview').addEventListener('click', () => {
    try {
      const video = parseBilibili($('#media-video-url').value); if (!video) throw new Error('请先粘贴B站视频链接');
      insertPlayer($('#media-settings-player'), video.url, false); $('#media-settings-error').textContent = '';
    } catch (error) { $('#media-settings-error').textContent = error.message; }
  });
  $('#media-audio-candidate').addEventListener('change', event => {
    const item = snapshot.items.find(value => value.id === settingsItemId);
    const entry = candidates.find(value => value.type === item?.type && value.titles.includes(item.title));
    const value = event.target.value === '' ? null : entry?.audio?.[Number(event.target.value)]; if (!value) return;
    $('#media-audio-url').value = value.url; $('#media-audio-title').value = `${value.title} · ${value.artist}`;
    $('#media-audio-source').textContent = value.sourceLabel || '音源候选，保存后用于悬停试听';
  });
  $('#media-quote-candidate').addEventListener('change', event => {
    const item = snapshot.items.find(value => value.id === settingsItemId);
    const entry = candidates.find(value => value.type === item?.type && value.titles.includes(item.title));
    const value = event.target.value === '' ? null : entry?.quotes?.[Number(event.target.value)]; if (!value) return;
    $('#media-quote-text').value = value.text; $('#media-quote-source').value = value.source;
  });
  $('#media-audio-preview').addEventListener('click', () => {
    try { const prefs = normalizePresentation({audioUrl: $('#media-audio-url').value, audioTitle: $('#media-audio-title').value});
      if (!prefs.audioUrl) throw new Error('请先选择候选或填写可播放的音频地址');
      unloadPlayer($('#media-settings-player')); $('#media-settings-player').hidden = true;
      audio.enable(); soundButton(); audio.play(prefs.audioUrl, prefs.audioTitle); $('#media-settings-error').textContent = '';
    } catch (error) { $('#media-settings-error').textContent = error.message; }
  });
  $('#media-audio-stop').addEventListener('click', () => { stopPreview(); $('#media-audio-feedback').textContent = '试听已停止'; });
  $('#media-settings-form').addEventListener('submit', event => {
    event.preventDefault(); if (imageBusy) return;
    try {
      const item = snapshot.items.find(value => value.id === settingsItemId); if (!item) throw new Error('作品已不存在');
      const rawPresentation = {videoUrl: $('#media-video-url').value, videoTitle: $('#media-video-title').value,
        videoPoster: $('#media-video-poster').value.trim() || imageValue, audioUrl: $('#media-audio-url').value,
        audioTitle: $('#media-audio-title').value, quote: $('#media-quote-text').value, quoteSource: $('#media-quote-source').value};
      const fields = {videoUrl:'#media-video-url',videoTitle:'#media-video-title',videoPoster:'#media-video-poster',audioUrl:'#media-audio-url',audioTitle:'#media-audio-title',quote:'#media-quote-text',quoteSource:'#media-quote-source'};
      for (const [key, selector] of Object.entries(fields)) {
        try { normalizePresentation({[key]:rawPresentation[key]}); }
        catch (error) { revealSetting(selector); throw error; }
      }
      const presentation = normalizePresentation(rawPresentation);
      // Check the exact backup size before publishing a new snapshot.
      const proposed = {...snapshot, items: snapshot.items.map(value => value.id === item.id ? new MediaItem({...value,presentation}) : value)};
      app.repository.serialize(proposed);
      app.store.setPresentation(item.id,presentation); settings.close();
      app.toast(app.storageError ? '作品设置已更新，但本地保存失败，请导出备份' : '已保存');
    } catch (error) { $('#media-settings-error').textContent = error.message; }
  });

  for (const dialog of [gallery, memory, settings]) dialog.addEventListener('error', event => {
    if (event.target instanceof HTMLImageElement) { event.target.hidden = true; event.target.dataset.failed = 'true'; }
  }, true);
  const hidden = () => {
    if (document.hidden) { stopPreview(true); unloadPlayer($('#memory-content')); unloadPlayer($('#media-settings-player')); }
    else if (memory.open && !settings.open) renderMemory(true);
  };
  document.addEventListener('visibilitychange', hidden);
  window.addEventListener('pagehide', () => { stopPreview(true); unloadPlayer($('#memory-content')); unloadPlayer($('#media-settings-player')); });
  const resize = () => { if (gallery.open && fitMode) fit(); };
  window.addEventListener('resize', resize);
  motion.addEventListener?.('change', () => { if (motion.matches) gallery.getAnimations?.({subtree:true}).forEach(animation => animation.cancel()); });
  app.calendar.onSelectionChange = () => renderGallery();
  app.openMemory = openMemory;
  const originalOpenRecord = app.openRecord.bind(app);
  app.openRecord = id => { stopPreview(true); originalOpenRecord(id); };
  const recordDetail = $('#detail');
  if (recordDetail) {
    recordDetail.insertAdjacentHTML('afterend','<button type="button" id="record-media-settings" class="record-media-settings">作品设置</button>');
    $('#record-media-settings').addEventListener('click', () => { if (app.currentItem) openSettings(app.currentItem.id); });
  }
  app.calendar.element.querySelector('.calendar-actions').insertAdjacentHTML('afterbegin','<button type="button" id="open-monthly" class="calendar-action">本月回忆</button>');
  $('#open-monthly').addEventListener('click', openGallery);

  fetch('assets/presentation-candidates.json').then(response => response.ok ? response.json() : []).then(data => {
    if (Array.isArray(data)) { candidates = data; if (settings.open) loadCandidateOptions(snapshot.items.find(item=>item.id===settingsItemId)); }
  }).catch(() => {});
  return {
    open: openGallery, close: closeGallery, openMemory, openSettings,
    update(value) {
      snapshot = value;
      if (settings.open && !snapshot.items.some(item => item.id === settingsItemId)) settings.close();
      renderGallery(); if (memory.open && !settings.open) renderMemory();
    },
    leave() { closeGallery(); if (memory.open) closeMemory(true); if (settings.open) settings.close(); stopPreview(true); },
    destroy() { disposed = true; this.leave(); audio.destroy(); window.removeEventListener('resize', resize); document.removeEventListener('visibilitychange', hidden); }
  };
}
