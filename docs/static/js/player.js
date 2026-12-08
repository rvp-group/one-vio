import { gridLines, drawGrid } from './lens.js';
import { Plot, intrinsicsCurves, leverCurves } from './plots.js';

const $ = id => document.getElementById(id);
const root = $('player'), video = $('vid');
const cvP = $('cv-patches'), cvL = $('cv-lens'), ctxP = cvP.getContext('2d'), ctxL = cvL.getContext('2d');
const scrub = $('scrub');
const BASE = 'static/demo/';
const INK = { drone: '--ink-drone', 'racing drone': '--ink-drone', handheld: '--ink-handheld', 'smart glasses': '--ink-glasses', car: '--ink-car' };
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

let seqs = [], cur = -1, D = null, frame = 0, scene = null, dragging = false, rate = 1, loadId = 0;
const cache = new Map();
const lensCache = { key: '', lines: [] };

const plotK = new Plot($('plot-k'), { label: 'Mapping error of the intrinsics [px@640]', unit: 'px@640', log: true, onSeek: t => seekTime(t) });
const plotL = new Plot($('plot-l'), { label: 'Lever-arm error [cm]', unit: 'cm', log: false, onSeek: t => seekTime(t) });

function fmtS(s) { return s >= 100 ? `${Math.round(s)} s` : `${s.toFixed(1)} s`; }
function upper(arr, v) { let a = 0, b = arr.length; while (a < b) { const m = (a + b) >> 1; if (arr[m] <= v) a = m + 1; else b = m; } return a; }

async function data(folder) {
  if (!cache.has(folder)) {
    const get = (f, kind) => fetch(BASE + folder + '/' + f).then(r => { if (!r.ok) throw new Error(f + ': ' + r.status); return r[kind](); });
    cache.set(folder, Promise.all([get('timeline.json', 'json'), get('calib.json', 'json'), get('traj.json', 'json'), get('map.bin', 'arrayBuffer')])
      .then(([timeline, calib, traj, map]) => ({ timeline, calib, traj, map, folder })));
  }
  return cache.get(folder);
}

function buildMenus() {
  const tabs = $('ds-tabs');
  const datasets = [...new Set(seqs.map(s => s.dataset))];
  tabs.innerHTML = '';
  for (const ds of datasets) {
    const s = seqs.find(q => q.dataset === ds);
    const b = document.createElement('button');
    b.className = 'ds-tab'; b.type = 'button'; b.setAttribute('role', 'tab'); b.dataset.ds = ds;
    b.style.setProperty('--ink-c', `var(${INK[s.platform]})`);
    b.innerHTML = `<span class="dot"></span><span>${s.name}<small><span>${s.platform}</span> <span>${s.fov}° FOV</span></small></span>`;
    b.addEventListener('click', () => select(seqs.findIndex(q => q.dataset === ds), { play: !video.paused }));
    tabs.appendChild(b);
  }
}

function buildChips() {
  const chips = $('seq-chips'), ds = seqs[cur].dataset;
  chips.innerHTML = '';
  seqs.forEach((s, i) => {
    if (s.dataset !== ds) return;
    const b = document.createElement('button');
    b.className = 'seq-chip'; b.type = 'button';
    b.setAttribute('aria-pressed', i === cur);
    b.innerHTML = `<img src="${BASE + s.folder}/thumb.webp" alt="" width="64" height="40" loading="lazy">
      <span><b>${s.sequence.replace(/_/g, ' ')}</b><small>${fmtS(s.duration_s)}${s.held_out ? '' : ', development data'}</small></span>`;
    b.addEventListener('click', () => select(i, { play: !video.paused }));
    chips.appendChild(b);
  });
  for (const t of $('ds-tabs').children) t.setAttribute('aria-selected', t.dataset.ds === ds);
  reveal($('ds-tabs'), $('ds-tabs').querySelector('[aria-selected="true"]'));
  reveal(chips, chips.querySelector('[aria-pressed="true"]'));
}

function reveal(strip, item) {
  if (!item) return;
  const s = strip.getBoundingClientRect(), r = item.getBoundingClientRect();
  if (r.left < s.left || r.right > s.right) strip.scrollLeft += r.left + r.width / 2 - (s.left + s.width / 2);
}

async function select(i, { play = false, t = 0, link = true } = {}) {
  if (i < 0 || i >= seqs.length) return;
  const id = ++loadId;
  cur = i;
  const s = seqs[i];
  video.pause();
  buildChips();
  const ink = `var(${INK[s.platform]})`;
  $('seq-title').innerHTML = `<span class="ds" style="--ink-c:${ink}">${s.name}</span> &nbsp;${s.sequence.replace(/_/g, ' ')}`;
  $('seq-meta').textContent = `${s.platform}, ${s.fov}° FOV, ${fmtS(s.duration_s)}${s.held_out ? ', held out' : ', development data'}`;
  $('caveat').classList.toggle('on', s.dataset === '4seasons');
  $('prev').disabled = i === 0; $('next').disabled = i === seqs.length - 1;
  root.querySelectorAll('.panel').forEach(p => p.classList.add('loading'));
  if (link) history.replaceState(null, '', `#demo=${s.dataset}/${s.sequence}`);

  const [pw, ph] = s.panel_wh, dpr = Math.min(window.devicePixelRatio || 1, 2);
  for (const c of [cvP, cvL]) { c.width = Math.round(pw * dpr); c.height = Math.round(ph * dpr); }
  const poster = new Image();
  poster.onload = () => { if (id === loadId && video.readyState < 2) { draw(ctxP, poster, 0); draw(ctxL, poster, 1); } };
  poster.src = BASE + s.folder + '/poster.webp';
  video.src = BASE + s.folder + '/images.mp4';
  video.playbackRate = rate;

  let d;
  try { d = await data(s.folder); } catch (e) { $('phase').textContent = 'Could not load this sequence.'; return; }
  if (id !== loadId) return;
  D = d;
  const tl = d.timeline, c = d.calib;
  tl.tArr = Float64Array.from(tl.t);
  scrub.max = tl.n - 1;
  const fr = tt => upper(tl.tArr, tt) - 1, pct = f => `${100 * Math.max(f, 0) / (tl.n - 1)}%`;
  const fsw = upper(tl.tArr, c.info.t_switch - 1e-9);
  $('tl-band').style.width = pct(fsw);
  $('tl-handover').style.left = pct(fsw);
  $('tl-ticks').innerHTML = [...new Set(c.solves.map(q => fr(q[0])))].map(f => `<i style="left:${pct(f)}"></i>`).join('');
  d.fsw = fsw;
  d.solveT = Float64Array.from(new Set(c.solves.map(q => q[0])));
  plotK.set(intrinsicsCurves(c), [0.1, 100], [0.1, 1, 10, 100], ['0.1', '1', '10', '100']);
  plotL.set(leverCurves(c), [0, c.lev_top], [0, c.lev_top / 2, c.lev_top], ['0', `${c.lev_top / 2}`, `${c.lev_top}`]);
  const e = c.end;
  $('endcard').innerHTML = `<span class="t">At the end of this run:</span>
    <span>mapping error <b>${e.mapping_error_px.toFixed(2)} px@640</b></span>
    <span>lever-arm error <b>${e.lever_arm_error_cm.toFixed(1)} cm</b></span>
    <span>trajectory error <b>${e.trajectory_error_m.toFixed(2)} m</b></span>
    <span class="tag">initial errors ${c.er0.toFixed(1)} px@640 and ${c.lev0.toFixed(1)} cm</span>`;
  if (scene) scene.load(d.traj, d.map);
  lensCache.key = '';
  d.offLines = gridLines(c.K_true, ...c.info.image_wh, 10);
  d.initLines = gridLines(c.K0, ...c.info.image_wh, 10);
  $('k-gt').hidden = !d.traj.gt.length;
  root.querySelectorAll('.panel').forEach(p => p.classList.remove('loading'));
  frame = Math.min(Math.max(upper(tl.tArr, t) - 1, 0), tl.n - 1);
  update(frame);
  seek(frame);
  if (play) video.play().catch(() => {});
}

function draw(ctx, src, half) {
  const s = seqs[cur], [pw, ph] = s.panel_wh;
  ctx.drawImage(src, half * pw, 0, pw, ph, 0, 0, ctx.canvas.width, ctx.canvas.height);
}

function drawImages() {
  if (video.readyState < 2) return;
  draw(ctxP, video, 0);
  draw(ctxL, video, 1);
  drawLens();
}

function drawLens() {
  if (!D) return;
  const c = D.calib, K = D.timeline.camera[frame], [w] = c.info.image_wh;
  const key = K.join(',');
  if (key !== lensCache.key) { lensCache.key = key; lensCache.lines = gridLines(K, ...c.info.image_wh, 10); }
  const sc = cvL.width / w, dpr = cvL.width / seqs[cur].panel_wh[0];
  if ($('t-init').checked) drawGrid(ctxL, D.initLines, sc, { color: '#F28B82', width: 1.4 * dpr });
  if ($('t-off').checked) drawGrid(ctxL, D.offLines, sc, { color: '#000000', width: 1.1 * dpr, dash: [3 * dpr, 2.5 * dpr] });
  if ($('t-est').checked) drawGrid(ctxL, lensCache.lines, sc, { color: '#E53935', width: 1.4 * dpr });
}

function update(f) {
  if (!D) return;
  frame = f;
  const tl = D.timeline, c = D.calib, t = tl.t[f], tsw = c.info.t_switch, joint = t >= tsw;
  const done = upper(D.solveT, t);
  const ph = $('phase');
  ph.textContent = joint ? 'Joint visual-inertial optimization' : `Start-up: ${done ? `global solve ${done} of ${D.solveT.length}` : 'initial intrinsics'}`;
  ph.classList.toggle('joint', joint);
  $('clock').innerHTML = `<b>${fmtS(t)}</b> / ${fmtS(c.info.duration_s)}`;
  const sp = tl.speed[f] * rate;
  $('speed').textContent = `${+sp.toFixed(1)}× real time`;
  if (!dragging) scrub.value = f;
  $('tl-fill').style.left = `${100 * D.fsw / (tl.n - 1)}%`;
  $('tl-fill').style.width = `${100 * Math.max(f - D.fsw, 0) / (tl.n - 1)}%`;
  scrub.setAttribute('aria-valuetext', `${fmtS(t)} of ${fmtS(c.info.duration_s)}`);
  plotK.cursorAt(t); plotL.cursorAt(t);
  $('gridnote').textContent = joint ? `grid ${D.traj.step} m` : '';
  if (scene) scene.setFrame({ t, image: tl.image[f], localT: tl.local_t[f], cam: tl.cam_xyz[f], q: tl.cam_q[f], body: tl.body[f],
                              centre: tl.centre[f], radius: tl.radius[f], joint });
}

const fps = () => D.timeline.fps;
function frameOfTime(time) { return Math.min(Math.max(Math.round(time * fps()), 0), D.timeline.n - 1); }
function seek(f) { video.currentTime = (f + 0.1) / fps(); }
function seekTime(t) { const f = Math.max(upper(D.timeline.tArr, t) - 1, 0); update(f); seek(f); }

function onFrame(now, meta) {
  if (D) { update(frameOfTime(meta.mediaTime)); drawImages(); }
  video.requestVideoFrameCallback(onFrame);
}
if ('requestVideoFrameCallback' in HTMLVideoElement.prototype) video.requestVideoFrameCallback(onFrame);
else video.addEventListener('timeupdate', () => { if (D) { update(frameOfTime(video.currentTime)); drawImages(); } });
video.addEventListener('seeked', () => { if (D) { if (!dragging) update(frameOfTime(video.currentTime)); drawImages(); } });
video.addEventListener('loadeddata', () => { if (D) drawImages(); });
video.addEventListener('play', () => setPlayIcon(true));
video.addEventListener('pause', () => setPlayIcon(false));
video.addEventListener('ended', () => setPlayIcon(false));

function setPlayIcon(playing) {
  const b = $('play');
  b.innerHTML = `<svg><use href="#i-${playing ? 'pause' : 'play'}"/></svg>`;
  b.setAttribute('aria-label', playing ? 'Pause' : 'Play');
}
function toggle() {
  if (!D) return;
  if (video.paused) { if (frame >= D.timeline.n - 1) seek(0); video.play().catch(() => {}); } else video.pause();
}

$('play').addEventListener('click', toggle);
$('jump').addEventListener('click', () => { if (D) { update(D.fsw); seek(D.fsw); } });
$('prev').addEventListener('click', () => select(cur - 1, { play: !video.paused }));
$('next').addEventListener('click', () => select(cur + 1, { play: !video.paused }));
scrub.addEventListener('input', () => { dragging = true; const f = +scrub.value; update(f); seek(f); });
scrub.addEventListener('change', () => { dragging = false; });
for (const b of $('rate').children) b.addEventListener('click', () => {
  rate = +b.dataset.rate; video.playbackRate = rate;
  for (const o of $('rate').children) o.setAttribute('aria-pressed', o === b);
  if (D) update(frame);
});
for (const id of ['t-init', 't-est', 't-off']) $(id).addEventListener('change', () => drawImages());
const layers = () => scene && scene.layers({ map: $('t-map').checked, local: $('t-local').checked, obs: $('t-obs').checked,
                                             grey: $('t-grey').checked, gt: $('t-gt').checked });
for (const id of ['t-map', 't-local', 't-obs', 't-grey', 't-gt']) $(id).addEventListener('change', layers);
const viewBtns = root.querySelectorAll('.viewbar button');
for (const b of viewBtns) b.addEventListener('click', () => scene && scene.setView(b.dataset.view));
root.addEventListener('keydown', e => {
  if (!D || e.altKey || e.ctrlKey || e.metaKey) return;
  const tag = e.target.tagName, onButton = tag === 'BUTTON' || (tag === 'INPUT' && e.target.type === 'checkbox');
  if (e.key === ' ' && !onButton) { e.preventDefault(); toggle(); }
  else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && e.target !== scrub) {
    e.preventDefault();
    const f = Math.min(Math.max(frame + (e.key === 'ArrowRight' ? 1 : -1) * fps(), 0), D.timeline.n - 1);
    update(f); seek(f);
  }
  else if (e.key === '[') select(cur - 1, { play: !video.paused });
  else if (e.key === ']') select(cur + 1, { play: !video.paused });
});
document.addEventListener('themechange', () => { if (scene) scene.theme(); });

async function start() {
  try { seqs = (await (await fetch(BASE + 'index.json')).json()).sequences; } catch (e) { $('phase').textContent = 'Could not load the demo.'; return; }
  buildMenus();
  try {
    const { Scene3D } = await import('./scene3d.js');
    scene = new Scene3D($('cv-3d'), $('scene-box'));
    scene.onView = v => { for (const b of viewBtns) b.setAttribute('aria-pressed', b.dataset.view === v); };
    layers();
  } catch (e) {
    $('scene-box').insertAdjacentHTML('beforeend', '<div class="no-webgl">The 3D view needs WebGL, which this browser does not provide.</div>');
  }
  const m = /demo=([^/&]+)\/([^&]+)(?:&t=([\d.]+))?/.exec(location.hash);
  let i = m ? seqs.findIndex(s => s.dataset === m[1] && s.sequence === m[2]) : -1;
  if (i < 0) i = seqs.findIndex(s => s.dataset === 'euroc' && s.sequence === 'MH_03_medium');
  if (m) $('demo').scrollIntoView();
  await select(Math.max(i, 0), { t: m && m[3] ? +m[3] : 0, link: false });
  if (!reduced && !(m && m[3])) { if (visible) video.play().catch(() => {}); else resume = true; }
}

let visible = false, resume = false;
new IntersectionObserver(([e]) => {
  visible = e.isIntersecting;
  if (visible && resume) { resume = false; video.play().catch(() => {}); }
  else if (!visible && !video.paused) { resume = true; video.pause(); }
}, { rootMargin: '-35% 0px -35% 0px' }).observe(root);

if (/demo=/.test(location.hash)) start();
else new IntersectionObserver((es, ob) => { if (es.some(e => e.isIntersecting)) { ob.disconnect(); start(); } }, { rootMargin: '300px' }).observe(root);
