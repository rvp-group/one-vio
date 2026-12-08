import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';

const EL = 30 * Math.PI / 180;
const VFOV = 40;
const FRUSTUM = 0.026;
const css = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const upper = (arr, v) => { let a = 0, b = arr.length; while (a < b) { const m = (a + b) >> 1; if (arr[m] <= v) a = m + 1; else b = m; } return a; };

const POINTS_VS = `
  attribute float aTime, aGrey, aFirst, aLast;
  uniform float uLocalStart, uSize, uNow, uShowObs;
  varying float vLocal, vGrey, vObs;
  void main() {
    vLocal = aTime >= uLocalStart ? 1.0 : 0.0;
    vObs = (uShowObs > 0.5 && aFirst <= uNow && uNow <= aLast) ? 1.0 : 0.0;
    vGrey = aGrey;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = uSize * (1.0 + 0.3 * vLocal + 0.4 * vObs);
  }`;
const POINTS_FS = `
  uniform vec3 uOld, uLocal, uObs; uniform float uShowOld, uShowLocal, uGrey;
  varying float vLocal, vGrey, vObs;
  void main() {
    vec2 d = gl_PointCoord - 0.5;
    if (dot(d, d) > 0.25) discard;
    if (vObs > 0.5) { gl_FragColor = vec4(uObs, 1.0); return; }
    bool local = vLocal > 0.5 && uShowLocal > 0.5;
    if (!local && uShowOld < 0.5) discard;
    vec3 c = local ? uLocal : uOld;
    if (uGrey > 0.5) c = vec3(vGrey) * (local ? 1.0 : 0.8);
    gl_FragColor = vec4(c, 1.0);
  }`;
const GRID_VS = `varying vec2 vXY; void main() { vXY = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const GRID_FS = `uniform vec4 uBox; uniform vec3 uColor; varying vec2 vXY;
  void main() { if (vXY.x < uBox.x || vXY.y < uBox.y || vXY.x > uBox.z || vXY.y > uBox.w) discard; gl_FragColor = vec4(uColor, 1.0); }`;

export class Scene3D {
  constructor(canvas, box) {
    this.canvas = canvas; this.box = box;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(VFOV, 1, 0.01, 1000);
    this.camera.up.set(0, 0, 1);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.addEventListener('start', () => { if (this.view !== 'free') this.setView('free'); });
    this.controls.addEventListener('change', () => this.dirty = true);
    this.view = 'auto';
    this.orbit = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.onView = () => {};
    this.mats = [];
    this.showGt = true;
    new ResizeObserver(() => this.resize()).observe(box);
    this.resize();
    const loop = () => {
      if (this.controls.update() || this.dirty || this.follow) {
        this.step();
        if (this.frustum) this.frustum.scale.setScalar(FRUSTUM * this.camera.position.distanceTo(this.frustum.position));
        this.renderer.render(this.scene, this.camera); this.dirty = false;
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  resize() {
    const w = this.box.clientWidth, h = this.box.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    for (const m of this.mats) m.resolution.set(w, h);
    if (this.pointsMat) this.pointsMat.uniforms.uSize.value = 2.2 * this.renderer.getPixelRatio();
    this.dirty = true;
  }

  lineMat(color, width, opacity = 1) {
    const m = new LineMaterial({ color, linewidth: width, transparent: opacity < 1, opacity, depthTest: false, depthWrite: false });
    m.resolution.set(this.box.clientWidth, this.box.clientHeight);
    this.mats.push(m);
    return m;
  }

  load(traj, map) {
    this.clear();
    this.setView('auto');
    const xyz = traj.xyz;
    const lo = [0, 1, 2].map(c => Math.min(...xyz.map(p => p[c]))), hi = [0, 1, 2].map(c => Math.max(...xyz.map(p => p[c])));
    this.origin = lo.map((v, c) => (v + hi[c]) / 2);
    const o = this.origin, T = traj.T, rel = p => [p[0] - o[0], p[1] - o[1], p[2] - o[2]];
    this.traj = traj;
    this.pathT = Float64Array.from(traj.t);
    this.pathP = xyz.map(rel);

    const m = traj.map, N = m.n;
    const q = new Int16Array(map, 0, 3 * N), qt = new Uint16Array(map, 6 * N, N), qf = new Uint16Array(map, 8 * N, N),
          ql = new Uint16Array(map, 10 * N, N), qg = new Uint8Array(map, 12 * N, N);
    const pos = new Float32Array(3 * N), time = new Float32Array(N), grey = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      for (let c = 0; c < 3; c++) pos[3 * i + c] = m.lo[c] + (q[3 * i + c] + 32768) / 65535 * (m.hi[c] - m.lo[c]) - o[c];
      time[i] = qt[i] / 65535 * T;
      grey[i] = qg[i] / 255;
    }
    this.pointT = time;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aTime', new THREE.BufferAttribute(time, 1));
    g.setAttribute('aGrey', new THREE.BufferAttribute(grey, 1));
    g.setAttribute('aFirst', new THREE.BufferAttribute(Float32Array.from(qf), 1));
    g.setAttribute('aLast', new THREE.BufferAttribute(Float32Array.from(ql), 1));
    this.pointsMat = new THREE.ShaderMaterial({
      vertexShader: POINTS_VS, fragmentShader: POINTS_FS,
      uniforms: { uLocalStart: { value: 0 }, uSize: { value: 2.2 * this.renderer.getPixelRatio() }, uNow: { value: -1 },
                  uOld: { value: new THREE.Color() }, uLocal: { value: new THREE.Color() }, uObs: { value: new THREE.Color() },
                  uShowOld: { value: 1 }, uShowLocal: { value: 1 }, uShowObs: { value: 1 }, uGrey: { value: 0 } } });
    this.points = new THREE.Points(g, this.pointsMat);
    this.points.frustumCulled = false;
    this.scene.add(this.points);

    const ns = upper(this.pathT, traj.t_switch), flat = a => a.flat();
    this.matSu = this.lineMat(0xffffff, 3, 0.65);
    this.matJ = this.lineMat(0xffffff, 3);
    this.lineSu = this.makeLine(flat(this.pathP.slice(0, Math.max(ns, 2))), this.matSu);
    this.lineJ = this.makeLine(flat(this.pathP.slice(Math.max(ns - 1, 0))), this.matJ);
    this.nsu = ns;
    this.tail = this.makeLine([0, 0, 0, 0, 0, 0], this.lineMat(0xffffff, 3));

    const gs = [], gT = [];
    for (const part of traj.gt) for (let i = 1; i < part.t.length; i++) { gs.push(...rel(part.xyz[i - 1]), ...rel(part.xyz[i])); gT.push(part.t[i]); }
    this.gtT = Float64Array.from(gT);
    if (gs.length) {
      const gg = new LineSegmentsGeometry(); gg.setPositions(gs);
      this.matGt = this.lineMat(0xffffff, 1.6);
      this.matGt.dashed = true; this.matGt.dashSize = traj.step / 2; this.matGt.gapSize = traj.step / 3;
      this.gt = new LineSegments2(gg, this.matGt);
      this.gt.computeLineDistances();
      this.gt.frustumCulled = false;
      this.gt.renderOrder = 3;
      this.scene.add(this.gt);
    }

    const c = [[-4, -3, 4], [4, -3, 4], [4, 3, 4], [-4, 3, 4]].map(p => p.map(v => v / 4));
    const seg = [];
    for (let i = 0; i < 4; i++) seg.push(...c[i], ...c[(i + 1) % 4], 0, 0, 0, ...c[i]);
    const fg = new LineSegmentsGeometry(); fg.setPositions(seg);
    this.frustum = new LineSegments2(fg, this.lineMat(0xffffff, 2.2));
    this.frustum.frustumCulled = false;
    this.frustum.renderOrder = 4;
    this.scene.add(this.frustum);

    const st = traj.step, z = traj.ground - o[2];
    const gx0 = Math.floor((lo[0] - o[0]) / st - 1) * st, gx1 = Math.ceil((hi[0] - o[0]) / st + 1) * st;
    const gy0 = Math.floor((lo[1] - o[1]) / st - 1) * st, gy1 = Math.ceil((hi[1] - o[1]) / st + 1) * st;
    const gp = [];
    for (let x = gx0; x <= gx1 + st / 2; x += st) gp.push(x, gy0, z, x, gy1, z);
    for (let y = gy0; y <= gy1 + st / 2; y += st) gp.push(gx0, y, z, gx1, y, z);
    const gridG = new THREE.BufferGeometry();
    gridG.setAttribute('position', new THREE.BufferAttribute(new Float32Array(gp), 3));
    this.gridMat = new THREE.ShaderMaterial({ vertexShader: GRID_VS, fragmentShader: GRID_FS,
      uniforms: { uBox: { value: new THREE.Vector4() }, uColor: { value: new THREE.Color() } } });
    this.grid = new THREE.LineSegments(gridG, this.gridMat);
    this.grid.frustumCulled = false;
    this.grid.renderOrder = -1;
    this.scene.add(this.grid);
    this.cmin = []; this.cmax = [];
    let a = [Infinity, Infinity], b = [-Infinity, -Infinity];
    for (const p of this.pathP) { a = [Math.min(a[0], p[0]), Math.min(a[1], p[1])]; b = [Math.max(b[0], p[0]), Math.max(b[1], p[1])]; this.cmin.push(a); this.cmax.push(b); }
    this.theme();
  }

  makeLine(flatPositions, mat) {
    const g = new LineGeometry();
    g.setPositions(flatPositions);
    const l = new Line2(g, mat);
    l.frustumCulled = false;
    l.renderOrder = 2;
    this.scene.add(l);
    return l;
  }

  clear() {
    for (const o of [this.points, this.lineSu, this.lineJ, this.tail, this.gt, this.frustum, this.grid]) {
      if (!o) continue;
      this.scene.remove(o); o.geometry.dispose(); o.material.dispose();
    }
    this.gt = null;
    this.mats = [];
  }

  theme() {
    if (!this.points) return;
    this.scene.background = new THREE.Color(css('--scene-bg'));
    this.pointsMat.uniforms.uOld.value.set(css('--map'));
    this.pointsMat.uniforms.uLocal.value.set(css('--map-local'));
    this.pointsMat.uniforms.uObs.value.set(css('--camera'));
    this.gridMat.uniforms.uColor.value.set(css('--grid3d'));
    this.matSu.color.set(css('--startup'));
    this.matJ.color.set(css('--primary'));
    if (this.gt) this.matGt.color.set(css('--ink'));
    this.dirty = true;
  }

  layers({ map, local, obs, grey, gt }) {
    if (!this.points) return;
    const u = this.pointsMat.uniforms;
    u.uShowOld.value = map ? 1 : 0; u.uShowLocal.value = local ? 1 : 0; u.uShowObs.value = obs ? 1 : 0; u.uGrey.value = grey ? 1 : 0;
    this.showGt = gt;
    if (this.gt) this.gt.visible = gt;
    this.dirty = true;
  }

  setView(v) {
    this.view = v;
    if (v === 'free') this.controls.target.copy(this.lookAt || this.controls.target);
    this.onView(v);
    this.dirty = true;
  }

  setFrame(f) {
    if (!this.points) return;
    const o = this.origin;
    this.points.geometry.setDrawRange(0, upper(this.pointT, f.t));
    this.pointsMat.uniforms.uLocalStart.value = f.localT;
    this.pointsMat.uniforms.uNow.value = f.image;
    const k = upper(this.pathT, f.t);
    this.lineSu.geometry.instanceCount = Math.max(Math.min(k, this.nsu) - 1, 0);
    this.lineJ.geometry.instanceCount = Math.max(k - this.nsu, 0);
    if (this.gt) { this.gt.geometry.instanceCount = upper(this.gtT, f.t); this.gt.visible = this.showGt; }
    const cam = [f.cam[0] - o[0], f.cam[1] - o[1], f.cam[2] - o[2]];
    const body = [f.body[0] - o[0], f.body[1] - o[1], f.body[2] - o[2]];
    const ib = this.tail.geometry.attributes.instanceStart.data;
    ib.array.set([...(k ? this.pathP[k - 1] : body), ...body]); ib.needsUpdate = true;
    const col = f.joint ? css('--primary') : css('--startup-ink');
    this.tail.material.color.set(col);
    this.frustum.material.color.set(col);
    this.frustum.position.set(...cam);
    this.frustum.quaternion.set(...f.q);
    const kb = Math.max(k - 1, 0), st = this.traj.step;
    this.gridMat.uniforms.uBox.value.set(this.cmin[kb][0] - st, this.cmin[kb][1] - st, this.cmax[kb][0] + st, this.cmax[kb][1] + st);
    this.grid.visible = f.joint;
    this.f = { ...f, camL: cam, centreL: [f.centre[0] - o[0], f.centre[1] - o[1], f.centre[2] - o[2]] };
    this.camera.near = f.radius * 0.005; this.camera.far = f.radius * 200; this.camera.updateProjectionMatrix();
    this.dirty = true;
  }

  step() {
    const f = this.f;
    if (!f || this.view === 'free') { this.follow = false; return; }
    let eye, at;
    if (this.view === 'auto') {
      const half = Math.min(VFOV / 2, Math.atan(Math.tan(VFOV / 2 * Math.PI / 180) * this.camera.aspect) * 180 / Math.PI) * Math.PI / 180;
      const az = this.traj.az0 + (this.orbit ? 2 * Math.PI * f.t / this.traj.T : 0);
      const d = f.radius / Math.sin(half) * 1.05;
      at = new THREE.Vector3(...f.centreL);
      eye = at.clone().add(new THREE.Vector3(Math.cos(EL) * Math.cos(az), Math.cos(EL) * Math.sin(az), Math.sin(EL)).multiplyScalar(d));
      this.follow = false;
    } else {
      const R = 3 * this.traj.scene;
      const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(new THREE.Quaternion(...f.q));
      fwd.z = 0; if (fwd.lengthSq() < 1e-9) fwd.set(1, 0, 0); fwd.normalize();
      const c = new THREE.Vector3(...f.camL);
      at = c.clone().addScaledVector(fwd, 0.5 * R);
      const goal = c.clone().addScaledVector(fwd, -R).add(new THREE.Vector3(0, 0, 0.7 * R));
      eye = this.camera.position.distanceTo(goal) > 50 * R ? goal : this.camera.position.clone().lerp(goal, 0.15);
      this.follow = this.camera.position.distanceTo(goal) > 1e-3 * R;
    }
    this.camera.position.copy(eye);
    this.camera.lookAt(at);
    this.controls.target.copy(at);
    this.lookAt = at;
  }
}
