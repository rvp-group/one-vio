
function project(K, x, y, z) {
  const r = Math.hypot(x, y);
  const th = Math.atan2(r, z);
  const t2 = th * th;
  const g = th * (1 + t2 * (K[4] + t2 * (K[5] + t2 * (K[6] + t2 * K[7]))));
  const s = r > 0 ? g / r : 0;
  return [K[0] * s * x + K[2], K[1] * s * y + K[3], th];
}

export function thetaMax(K) {
  const n = 20000;
  for (let i = 0; i < n; i++) {
    const th = 1e-4 + (Math.PI - 1e-4) * i / (n - 1);
    const t2 = th * th;
    const dg = 1 + t2 * (3 * K[4] + t2 * (5 * K[5] + t2 * (7 * K[6] + t2 * 9 * K[7])));
    if (dg <= 0) return th;
  }
  return Math.PI;
}

export function gridLines(K, w, h, stepDeg = 10) {
  const tmax = thetaMax(K);
  const nb = 3000;
  const b = new Float64Array(nb);
  for (let i = 0; i < nb; i++) b[i] = Math.tan((-89.5 + 179 * i / (nb - 1)) * Math.PI / 180);
  const lines = [];
  for (let deg = -90 + stepDeg; deg < 90 - 1e-9; deg += stepDeg) {
    const a = Math.tan(deg * Math.PI / 180);
    for (const vertical of [true, false]) {
      let seg = [];
      for (let i = 0; i < nb; i++) {
        const [u, v, th] = vertical ? project(K, a, b[i], 1) : project(K, b[i], a, 1);
        if (u >= 0 && u <= w && v >= 0 && v <= h && th < tmax) { seg.push(u, v); continue; }
        if (seg.length > 2) lines.push(seg);
        seg = [];
      }
      if (seg.length > 2) lines.push(seg);
    }
  }
  return lines;
}

export function drawGrid(ctx, lines, scale, style) {
  ctx.save();
  ctx.strokeStyle = style.color;
  ctx.lineWidth = style.width;
  ctx.setLineDash(style.dash || []);
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (const l of lines) {
    ctx.moveTo(l[0] * scale, l[1] * scale);
    for (let i = 2; i < l.length; i += 2) ctx.lineTo(l[i] * scale, l[i + 1] * scale);
  }
  ctx.stroke();
  ctx.restore();
}
