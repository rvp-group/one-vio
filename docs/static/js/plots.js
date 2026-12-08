const NS = 'http://www.w3.org/2000/svg';
const H = 170, M = { l: 40, r: 10, t: 22, b: 30 };

function el(tag, attrs, parent) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
}

function niceStep(span, n) {
  const raw = span / n, p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].map(m => m * p).find(s => s >= raw);
}

export function intrinsicsCurves(c) {
  const tsw = c.info.t_switch, T = c.info.duration_s;
  const s1 = c.solves.length ? c.solves[0][0] : tsw;
  const held = c.solves.length ? c.solves[c.solves.length - 1][1] : c.er0;
  return {
    startup: [[0, c.er0], [s1, c.er0], ...c.solves, [tsw, held]],
    dots: [[0, c.er0], ...c.solves],
    joint: [[tsw, held], ...c.track],
    start: [0, c.er0], T,
  };
}
export function leverCurves(c) {
  const tsw = c.info.t_switch, T = c.info.duration_s;
  return { startup: [[0, c.lev0], [tsw, c.lev0]], dots: [[0, c.lev0]], joint: [[tsw, c.lev0], ...c.lever],
           start: [0, c.lev0], T };
}

function valueAt(cv, t) {
  const pick = t < cv.joint[0][0] ? cv.startup : cv.joint;
  let v = pick[0][1];
  for (const [tt, vv] of pick) { if (tt <= t) v = vv; else break; }
  return v;
}

export class Plot {
  constructor(host, { label, unit, log, onSeek }) {
    this.host = host; this.log = log; this.unit = unit; this.onSeek = onSeek;
    host.innerHTML = '';
    this.W = 520;
    this.svg = el('svg', { viewBox: `0 0 ${this.W} ${H}`, role: 'img', 'aria-label': label }, host);
    this.tip = document.createElement('div');
    this.tip.className = 'tip';
    host.appendChild(this.tip);
    this.label = label;
    const id = 'clip' + Math.random().toString(36).slice(2);
    const defs = el('defs', {}, this.svg);
    this.clipRect = el('rect', { x: M.l, y: 0, width: 0, height: H }, el('clipPath', { id }, defs));
    this.gAxes = el('g', {}, this.svg);
    this.gGhost = el('g', { opacity: 0.22 }, this.svg);
    this.gNow = el('g', { 'clip-path': `url(#${id})` }, this.svg);
    this.cursor = el('line', { y1: M.t, y2: H - M.b, stroke: 'var(--ink)', 'stroke-opacity': 0.5, 'stroke-width': 1 }, this.svg);
    this.svg.addEventListener('pointermove', e => this.hover(e));
    this.svg.addEventListener('pointerleave', () => { this.tip.style.display = 'none'; });
    this.svg.addEventListener('click', e => { if (this.cv) this.onSeek(this.timeAt(e)); });
    new ResizeObserver(([e]) => {
      const w = Math.round(e.contentRect.width);
      if (!w || w === this.W) return;
      this.W = w; this.svg.setAttribute('viewBox', `0 0 ${w} ${H}`);
      if (this.cv) { const t = this.t; this.set(...this.args); this.cursorAt(t); }
    }).observe(this.svg);
  }

  x(t) { return M.l + (this.W - M.l - M.r) * t / this.T; }
  y(v) {
    const [a, b] = this.yr, f = this.log ? (Math.log10(Math.max(v, a)) - Math.log10(a)) / (Math.log10(b) - Math.log10(a))
                                         : (v - a) / (b - a);
    return H - M.b - (H - M.t - M.b) * Math.min(Math.max(f, 0), 1);
  }
  path(pts) { return pts.map((p, i) => `${i ? 'L' : 'M'}${this.x(p[0]).toFixed(1)},${this.y(p[1]).toFixed(1)}`).join(''); }

  set(cv, yr, ticks, tickLabels) {
    this.args = [cv, yr, ticks, tickLabels];
    this.cv = cv; this.T = cv.T; this.yr = yr;
    for (const g of [this.gAxes, this.gGhost, this.gNow]) g.innerHTML = '';
    const a = this.gAxes, tsw = cv.joint[0][0];
    el('rect', { x: M.l, y: M.t, width: this.x(tsw) - M.l, height: H - M.t - M.b, fill: 'var(--startup)', opacity: 0.12 }, a);
    for (let i = 0; i < ticks.length; i++) {
      const yy = this.y(ticks[i]);
      el('line', { x1: M.l, x2: this.W - M.r, y1: yy, y2: yy, stroke: 'var(--line)', 'stroke-width': 1 }, a);
      el('text', { x: M.l - 6, y: yy + 4, 'text-anchor': 'end', fill: 'var(--muted)' }, a).textContent = tickLabels[i];
    }
    const st = niceStep(this.T, 5);
    for (let t = 0; t <= this.T + 1e-9; t += st) {
      el('text', { x: this.x(t), y: H - M.b + 16, 'text-anchor': 'middle', fill: 'var(--muted)' }, a).textContent = +t.toFixed(3);
    }
    el('text', { x: this.W - M.r, y: H - 2, 'text-anchor': 'end', fill: 'var(--muted)' }, a).textContent = 'time [s]';
    el('text', { x: M.l, y: 13, fill: 'var(--ink)', 'font-weight': 500, 'font-size': 12.5 }, a).textContent = this.label;
    el('line', { x1: this.x(tsw), x2: this.x(tsw), y1: M.t, y2: H - M.b, stroke: 'var(--muted)', 'stroke-dasharray': '4 3', 'stroke-width': 1.2 }, a);
    for (const g of [this.gGhost, this.gNow]) {
      el('path', { d: this.path(cv.startup), fill: 'none', stroke: 'var(--startup)', 'stroke-opacity': 0.75, 'stroke-width': 2, 'stroke-linejoin': 'round' }, g);
      el('path', { d: this.path(cv.joint), fill: 'none', stroke: 'var(--primary)', 'stroke-width': 2, 'stroke-linejoin': 'round' }, g);
      for (const [t, v] of cv.dots) el('circle', { cx: this.x(t), cy: this.y(v), r: 3, fill: 'var(--startup)', 'fill-opacity': 0.8 }, g);
    }
    el('circle', { cx: this.x(cv.start[0]), cy: this.y(cv.start[1]), r: 4, fill: 'var(--startup)', stroke: 'var(--bg)', 'stroke-width': 1.5 }, this.gAxes);
    this.cursorAt(0);
  }

  cursorAt(t) {
    if (!this.cv) return;
    this.t = t;
    const x = this.x(Math.min(Math.max(t, 0), this.T));
    this.clipRect.setAttribute('width', Math.max(x - M.l, 0) + 3);
    this.cursor.setAttribute('x1', x); this.cursor.setAttribute('x2', x);
  }

  timeAt(e) {
    const r = this.svg.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width * this.W;
    return Math.min(Math.max((x - M.l) / (this.W - M.l - M.r), 0), 1) * this.T;
  }

  hover(e) {
    if (!this.cv) return;
    const t = this.timeAt(e), v = valueAt(this.cv, t);
    const r = this.svg.getBoundingClientRect(), hr = this.host.getBoundingClientRect();
    this.tip.innerHTML = `${t.toFixed(1)} s: <b>${v < 10 ? v.toFixed(2) : v.toFixed(1)} ${this.unit}</b> <small>this run</small>`;
    this.tip.style.left = `${(this.x(t) / this.W) * r.width + r.left - hr.left}px`;
    this.tip.style.top = `${(this.y(v) / H) * r.height + r.top - hr.top}px`;
    this.tip.style.display = 'block';
  }
}
