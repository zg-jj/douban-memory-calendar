// Optional display preferences belong to a work, never to its viewing history.
export const MAX_POSTER_CHARACTERS = 180000;
export const PRESENTATION_FIELDS = ['audioUrl', 'audioTitle', 'quote', 'quoteSource', 'videoUrl', 'videoPoster', 'videoTitle'];

export function parseBilibili(value = '') {
  if (typeof value !== 'string' || value.length > 3000) throw new Error('B站链接无效');
  const input = value.trim().replace(/\\([.:/])/g, '$1');
  if (!input) return null;
  let bvid, page = 1;
  if (/^BV[0-9A-Za-z]{10}$/.test(input)) bvid = input;
  else {
    const match = input.match(/https:\/\/[^\s<>【】]+/);
    if (!match) throw new Error('请粘贴包含 BV 号的完整 B站视频链接');
    let url;
    try { url = new URL(match[0]); } catch { throw new Error('B站链接格式不正确'); }
    if (!['www.bilibili.com', 'bilibili.com', 'm.bilibili.com'].includes(url.hostname) || url.username || url.password || url.port) throw new Error('请使用 bilibili.com 的 HTTPS 视频链接');
    bvid = url.pathname.match(/^\/video\/(BV[0-9A-Za-z]{10})\/?$/)?.[1];
    if (!bvid) throw new Error('请使用 /video/BV… 形式的视频链接，短链接请先打开后复制');
    if (url.searchParams.has('p')) page = Number(url.searchParams.get('p'));
    if (!Number.isInteger(page) || page < 1 || page > 1000) throw new Error('视频分P编号无效');
  }
  return {bvid, page, url: `https://www.bilibili.com/video/${bvid}/${page > 1 ? `?p=${page}` : ''}`};
}

export function videoPlayerUrl(value, autoplay = false) {
  const video = parseBilibili(value);
  return video ? `https://player.bilibili.com/player.html?bvid=${video.bvid}&page=${video.page}&autoplay=${autoplay ? 1 : 0}&danmaku=0` : '';
}

export function presentationResource(value, {poster = false} = {}) {
  if (typeof value !== 'string') throw new Error('媒体地址无效');
  const normalized = value.trim();
  if (!normalized) return '';
  if (poster && /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(normalized)) {
    if (normalized.length > MAX_POSTER_CHARACTERS) throw new Error('封面图片过大，请重新选择较小的图片');
    return normalized;
  }
  if (normalized.length > 2048) throw new Error('媒体地址过长');
  if (/^assets\/[a-zA-Z0-9_./-]+\.(?:png|jpe?g|webp|mp3|m4a|aac|ogg|wav)$/i.test(normalized) && !normalized.split('/').includes('..')) {
    const image = /\.(?:png|jpe?g|webp)$/i.test(normalized);
    if (poster !== image) throw new Error(poster ? '请使用图片地址' : '请使用音频地址');
    return normalized;
  }
  let url;
  try { url = new URL(normalized); } catch { throw new Error('媒体地址须为 HTTPS 网址或项目 assets 文件'); }
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('媒体地址须使用 HTTPS');
  return url.href;
}

export function normalizePresentation(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('作品展示设置无效');
  const fields = Object.fromEntries(PRESENTATION_FIELDS.map(key => [key, value[key] ?? '']));
  for (const key of PRESENTATION_FIELDS) {
    const limit = key === 'videoPoster' ? MAX_POSTER_CHARACTERS : key.endsWith('Url') ? 3000 : key === 'quote' ? 1000 : 300;
    if (typeof fields[key] !== 'string' || fields[key].length > limit) throw new Error('作品展示字段无效或过长');
    fields[key] = fields[key].trim();
  }
  fields.audioUrl = presentationResource(fields.audioUrl);
  fields.videoPoster = presentationResource(fields.videoPoster, {poster: true});
  fields.videoUrl = parseBilibili(fields.videoUrl)?.url || '';
  return Object.freeze(fields);
}

const letterVideo = {
  videoUrl: 'https://www.bilibili.com/video/BV1N6LJ6rEQv/',
  videoPoster: 'assets/video/letter-to-grandma.jpg',
  videoTitle: '没想到一群素人演绎出了今年最动人最真挚的情感……原来不是大家不爱去电影院了'
};

export function resolvePresentation(item) {
  if (item.presentation) return item.presentation;
  const preset = item.type === 'movie' && ['给阿嬷的情书', '给阿嫲的情书'].includes(item.title.trim()) ? letterVideo : {};
  return normalizePresentation(preset);
}

export function monthlyWorks(selection) {
  const grouped = new Map();
  for (const {item, event} of selection.dated) {
    if (!grouped.has(item.id)) grouped.set(item.id, {item, events: []});
    grouped.get(item.id).events.push(event);
  }
  return [...grouped.values()];
}

/** Stable, non-overlapping photo footprints. All works live on one canvas. */
export function floatingLayout(count, width = 1100, height = 580) {
  if (!Number.isInteger(count) || count < 0 || count > 10000) throw new Error('作品数量无效');
  if (!count) return {width, height, photos: []};
  const padding = 32;
  const aspect = Math.max(.35, width / height);
  let columns = 1, best = Infinity;
  for (let candidate = 1; candidate <= Math.min(count, 60); candidate++) {
    const rows = Math.ceil(count / candidate);
    const score = Math.abs(Math.log((candidate * 200 + padding * 2) / (rows * 285 + 32) / aspect)) + (rows * candidate - count) / count * .12;
    if (score < best) { best = score; columns = candidate; }
  }
  width = Math.max(width, columns * 200 + padding * 2);
  const rows = Math.ceil(count / columns);
  const cellWidth = (width - padding * 2) / columns, cellHeight = Math.max(285, height / rows);
  const canvasHeight = Math.max(height, rows * cellHeight + 32);
  return {width, height: canvasHeight, photos: Array.from({length: count}, (_, i) => {
    const col = i % columns, row = Math.floor(i / columns);
    const lastCount = count - row * columns, rowOffset = lastCount < columns ? (columns - lastCount) * cellWidth / 2 : 0;
    return {x: padding + rowOffset + col * cellWidth + cellWidth / 2 + Math.sin(i * 5.31) * 21,
      y: row * cellHeight + cellHeight / 2 + Math.cos(i * 4.13) * 16 + 12,
      width: Math.min(135 + Math.cos(i * 3.14) * 9, cellWidth - 36), rotation: Math.sin(i * 2.4 + .4) * 7,
      delay: -(i % 9) * .7, duration: 6 + i % 4};
  })};
}
