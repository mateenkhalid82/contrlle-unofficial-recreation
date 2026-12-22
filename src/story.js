import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const ss = (p, a, b) => smoothstep(p, a, b);
const NAVY = '#31465e', CORAL = '#e26578', BLUE = '#0098ff', PALE = '#ddedf5';
const SIZES = ['#2f9e7f', '#e0566c', '#804e8e'];

// Every scene is a function of p (0-1 through the story), so scrolling back plays it in reverse.
const CAPS = [[-1, .085], [.14, .265], [.325, .455], [.525, .735], [.765, .87], [.93, 2]];
const STILLS = [0, .23, .42, .713, .79, .85, 1];

const story = document.getElementById('story');
const stage = story.querySelector('.story__stage');
const canvas = story.querySelector('canvas');
const caps = [...story.querySelectorAll('.cap')];
const marks = [...document.querySelectorAll('#marks li')];
const sizes = [...document.querySelectorAll('#sizes li')];
const modes = [...document.querySelectorAll('#modes li')];
const facts = [...story.querySelectorAll('.fact')];
const secsEl = document.getElementById('secs');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

const scrollP = () => clamp((scrollY - story.offsetTop) / (story.offsetHeight - stage.offsetHeight), 0, 1);
const targetP = () => (reduced.matches ? STILLS[Math.round(scrollP() * (STILLS.length - 1))] : scrollP());

function showCaptions(p) {
  caps.forEach((el, i) => {
    const [a, b] = CAPS[i];
    const o = Math.min(ss(p, a, a + .02), 1 - ss(p, b - .02, b));
    el.style.opacity = o;
    el.style.visibility = o > .01 ? 'visible' : 'hidden';
  });
  const light = Math.max(1 - ss(p, .07, .13), ss(p, .295, .33) * (1 - ss(p, .735, .765)), ss(p, .9, .93));
  stage.style.setProperty('--veil', light);
  stage.style.setProperty('--dusk', ss(p, .1, .16) * (1 - ss(p, .25, .272)));
  secsEl.textContent = Math.round(ss(p, .335, .43) * 30);
  modes.forEach((el, i) => el.classList.toggle('on', p > .62 + i * .016));
  facts.forEach((el, i) => el.classList.toggle('on', i ? p > .82 : p > .765 && p <= .82));
}

let seed = 11;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const rr = (a, b) => a + rnd() * (b - a);
const V = (...a) => new THREE.Vector3(...a);

function tex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const HEAD = 'CoHeadlineW08Bold, Inter, sans-serif', LIGHT = 'CoHeadlineLight, Inter, sans-serif', MED = 'CoHeadline, Inter, sans-serif';

/* ---------- geometry ---------- */
// A closed tube with its own width and thickness at every step along the curve
function sweep(curve, n, m, size) {
  const pos = [], idx = [];
  const z = V(0, 0, 1);
  for (let i = 0; i <= n; i++) {
    const s = i / n, c = curve.getPointAt(s), t = curve.getTangentAt(s), nrm = V().crossVectors(z, t).normalize();
    const [thick, wide] = size(s);
    for (let j = 0; j <= m; j++) {
      const a = j / m * Math.PI * 2, x = Math.cos(a), y = Math.sin(a);
      const k = v => Math.sign(v) * Math.abs(v) ** .72;
      const q = c.clone().addScaledVector(nrm, k(x) * thick).addScaledVector(z, k(y) * wide);
      pos.push(q.x, q.y, q.z);
      if (i < n && j < m) { const p = i * (m + 1) + j; idx.push(p, p + 1, p + m + 1, p + 1, p + m + 2, p + m + 1); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
const path = pts => new THREE.CatmullRomCurve3(pts.map(p => V(...p)));

const foamGeo = sweep(path([[-.26, -.6, 0], [-.4, -.22, 0], [-.35, .2, 0], [0, .44, 0], [.35, .2, 0], [.4, -.22, 0], [.26, -.6, 0]]), 90, 36, s => {
  const end = Math.max(.02, Math.sqrt(1 - (2 * Math.abs(s - .5)) ** 7)), mid = Math.abs(s - .5) * 2;
  return [(.105 + .055 * Math.sin(mid * Math.PI)) * end, (.27 + .12 * ss(mid, 0, .7)) * end];
});
const stringGeo = [-1, 1].map(s => new THREE.TubeGeometry(path([[s * .27, -.58, .02], [s * .22, -.95, .03], [s * .1, -1.35, .02], [s * .05, -1.8, 0]]), 30, .013, 6));

/* ---------- build ---------- */
async function start() {
  const small = innerWidth < 768;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.NoToneMapping;
  // a missing font must not stop the 3D
  await Promise.all(['CoHeadlineW08Bold', 'CoHeadline', 'CoHeadlineLight'].map(f => document.fonts.load(`40px ${f}`).catch(() => {})));

  const scene = new THREE.Scene();
  const bg = scene.background = new THREE.Color();
  scene.fog = new THREE.Fog(PALE, 9, 34);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), .04).texture;
  pmrem.dispose();
  const cam = new THREE.PerspectiveCamera(35, 1, .1, 120);

  const sun = new THREE.DirectionalLight('#fff0e0', 1.8);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(small ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 30 });
  sun.shadow.bias = -.0006; sun.shadow.normalBias = .03;
  scene.add(sun, sun.target);

  const M = o => new THREE.MeshStandardMaterial({ roughness: .8, envMapIntensity: .6, ...o });
  const mesh = (g, m, parent, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent.add(o); return o; };
  const set = () => { const g = new THREE.Group(); scene.add(g); return g; };
  const hill = set(), tap = set(), body = set();
  const d = new THREE.Object3D(), c = new THREE.Color(), v3 = V();

  /* ----- 1, 2 and 6: the hill path ----- */
  const groundY = (x, z) => .1 * Math.sin(x * .6 + 1) + .06 * Math.sin(x * 1.5 + z * .8) - .008 * x * x + (z < -2 ? -.03 * (z + 2) ** 2 : 0);
  const pathX = z => .1 + .6 * Math.sin(z * .38 - .2);
  const ground = new THREE.PlaneGeometry(40, 20, 200, 100); ground.rotateX(-Math.PI / 2); ground.translate(0, 0, -2);
  const col = new Float32Array(ground.attributes.position.count * 3);
  const cGrass = new THREE.Color('#a9d6b4'), cPath = new THREE.Color('#f3dfc8');
  for (let i = 0, a = ground.attributes.position; i < a.count; i++) {
    const x = a.getX(i), z = a.getZ(i), k = 1 - ss(Math.abs(x - pathX(z)), 1.15, 1.45);
    a.setY(i, groundY(x, z) - k * .035);
    c.copy(cGrass).lerp(cPath, k).toArray(col, i * 3);
  }
  ground.setAttribute('color', new THREE.BufferAttribute(col, 3)); ground.computeVertexNormals();
  mesh(ground, M({ vertexColors: true, roughness: 1 }), hill);
  const ball = new THREE.SphereGeometry(1, 48, 32);
  for (const [x, y, z, sx, sy, k] of [[-9, -3.2, -14, 11, 5, '#8fcab2'], [8, -3.4, -16, 13, 6, '#9fd0c4'], [-2, -3.6, -22, 17, 7.6, '#a9c9dc'], [15, -3.2, -26, 14, 9.5, '#b9cfe2']]) {
    const h = mesh(ball, M({ color: k, roughness: 1 }), hill, x, y, z); h.scale.set(sx, sy, 5); h.castShadow = false;
  }
  const flat = o => new THREE.MeshBasicMaterial({ fog: false, ...o });
  const skyMat = flat({ map: tex(16, 512, (g, w, h) => {
    const s = g.createLinearGradient(0, 0, 0, h);
    s.addColorStop(0, '#bfe0f2'); s.addColorStop(.55, '#ffeaee'); s.addColorStop(.75, '#ffe3d2'); s.addColorStop(1, '#ffe3d2');
    g.fillStyle = s; g.fillRect(0, 0, w, h);
  }) });
  const sky = mesh(new THREE.PlaneGeometry(150, 40), skyMat, hill, 0, 7, -34); sky.castShadow = sky.receiveShadow = false;
  const sunMat = flat({ color: '#fff3cf', transparent: true });
  const disc = mesh(new THREE.CircleGeometry(2.5, 64), sunMat, hill, 6.5, 4.4, -33); disc.castShadow = false;
  const cloudMat = flat({ color: '#fff', transparent: true, opacity: .8 });
  const clouds = Array.from({ length: 6 }, (_, i) => {
    const g = new THREE.Group();
    for (let k = 0; k < 4; k++) { const b = mesh(ball, cloudMat, g, (k - 1.5) * 1.1, Math.sin(k * 2.2) * .15, k * .01); b.scale.set(rr(.8, 1.4), rr(.35, .6), .2); b.castShadow = b.receiveShadow = false; }
    g.position.set(-13 + i * 5.6, rr(6, 9.5), -31); hill.add(g); g.userData.x = g.position.x; return g;
  });

  const time = { value: 0 };
  const blade = new THREE.ConeGeometry(.03, 1, 4, 3); blade.translate(0, .5, 0);
  const grassMat = M({ color: '#fff', roughness: 1 });
  grassMat.onBeforeCompile = s => {
    s.uniforms.uT = time;
    s.vertexShader = 'uniform float uT;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      transformed.x += sin(uT * 1.5 + instanceMatrix[3].x * 1.3 + instanceMatrix[3].z) * .22 * position.y * position.y;`);
  };
  const NG = small ? 2200 : 5200, grass = new THREE.InstancedMesh(blade, grassMat, NG);
  for (let i = 0; i < NG; i++) {
    let x, z; do { x = rr(-9, 9); z = rr(-8, 5); } while (Math.abs(x - pathX(z)) < 1.3);
    d.position.set(x, groundY(x, z) - .02, z); d.rotation.set(rr(-.25, .25), rr(0, 6), rr(-.3, .3)); d.scale.set(1, rr(.1, .3), 1);
    d.updateMatrix(); grass.setMatrixAt(i, d.matrix); grass.setColorAt(i, c.setHSL(rr(.36, .42), rr(.3, .42), rr(.55, .74)));
  }
  grass.receiveShadow = true; grass.frustumCulled = false; hill.add(grass);

  /* running shoe: rings along its length, heel at 0, toe at 1 */
  const L = 1.5;
  const halfW = t => (.19 + .055 * ss(t, .4, .74) - .02 * Math.exp(-(((t - .4) / .16) ** 2))) * Math.sqrt(Math.max(0, 1 - (Math.max(0, .15 - t) / .15) ** 2)) * Math.sqrt(Math.max(0, 1 - (Math.max(0, t - .76) / .24) ** 2));
  const TOP = [[0, .5], [.07, .6], [.2, .53], [.34, .6], [.45, .5], [.62, .33], [.82, .24], [.94, .19], [1, .1]];
  const topH = t => { let i = 0; while (i < TOP.length - 2 && t > TOP[i + 1][0]) i++; return lerp(TOP[i][1], TOP[i + 1][1], ss(t, TOP[i][0], TOP[i + 1][0])); };
  const spring = t => .13 * ss(t, .68, 1) ** 1.6 + .03 * (1 - ss(t, 0, .15));
  const rings = f => {
    const n = 70, m = 32, pos = [], idx = [];
    for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
      const t = .5 - .5 * Math.cos(i / n * Math.PI), [y, z] = f(t, j / m); pos.push((t - .5) * L, y + spring(t), z);
      if (i < n && j < m) { const p = i * (m + 1) + j; idx.push(p, p + m + 1, p + 1, p + 1, p + m + 1, p + m + 2); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
  };
  const pw = (v, k) => Math.sign(v) * Math.abs(v) ** k;
  const soleGeo = rings((t, u) => { const a = u * Math.PI * 2; return [.09 + pw(Math.sin(a), .45) * .085, -pw(Math.cos(a), .5) * halfW(t) * 1.13]; });
  const upperAt = (t, a) => { const s = Math.sin(a); return [.14 + topH(t) * Math.max(0, s) ** .75, -pw(Math.cos(a), .6) * halfW(t) * lerp(1.02, .7, s)]; };
  const upperGeo = rings((t, u) => upperAt(t, u * Math.PI));
  const both = { side: THREE.DoubleSide };
  const mUpper = M({ color: BLUE, roughness: .65, ...both }), mSole = M({ color: '#fff', roughness: .5, ...both }), mCoral = M({ color: CORAL, roughness: .6 }), mDark = M({ color: '#1f2f46', ...both }), mWhite = M({ color: '#fff', roughness: .6 });
  const shoe = side => {
    const g = new THREE.Group();
    mesh(soleGeo, mSole, g); mesh(upperGeo, mUpper, g);
    const collar = mesh(new THREE.TorusGeometry(1, .16, 12, 40), mCoral, g, -.35, .715, 0); collar.rotation.set(Math.PI / 2, .1, 0); collar.scale.set(.25, .135, .3);
    const hole = mesh(new THREE.CircleGeometry(1, 32), mDark, g, -.35, .722, 0); hole.rotation.set(-Math.PI / 2, -.1, 0); hole.scale.set(.25, .13, 1);
    const tongue = mesh(new THREE.CapsuleGeometry(.1, .16, 6, 14), mWhite, g, -.09, .78, 0); tongue.rotation.z = .55; tongue.scale.z = 1.05; tongue.scale.x = .35;
    for (let k = 0; k < 5; k++) {
      const t = .43 + k * .055, pts = [];
      for (let q = 0; q <= 8; q++) { const [y, z] = upperAt(t + (k % 2 ? 1 : -1) * (q / 8 - .5) * .025, lerp(.95, Math.PI - .95, q / 8)); pts.push([(t - .5) * L, y + .018, z]); }
      mesh(new THREE.TubeGeometry(path(pts), 20, .019, 7), mWhite, g);
    }
    for (const z of [-1, 1]) {
      const pts = []; for (let q = 0; q <= 10; q++) { const t = lerp(.2, .64, q / 10), [y, w] = upperAt(t, lerp(.3, .5, q / 10)); pts.push([(t - .5) * L, y + .005, -w * z * -1.02]); }
      mesh(new THREE.TubeGeometry(path(pts), 30, .026, 8), mCoral, g);
    }
    g.scale.z = side; return g;
  };
  const shoes = [shoe(1), shoe(-1)]; hill.add(...shoes);

  /* trail post with the tutu on it */
  const post = new THREE.Group(); hill.add(post);
  const wood = M({ color: '#c99b74' });
  mesh(new THREE.CylinderGeometry(.075, .09, 2.9, 14), wood, post, 0, 1.4, 0);
  const plank = new THREE.Shape([[-.72, -.2], [.62, -.2], [.86, 0], [.62, .2], [-.72, .2]].map(a => new THREE.Vector2(...a)));
  mesh(new THREE.ExtrudeGeometry(plank, { depth: .08, bevelSize: .02, bevelThickness: .02, bevelSegments: 3 }), wood, post, .1, 2.5, .06);
  const words = mesh(new THREE.PlaneGeometry(1.2, .3), M({ transparent: true, map: tex(768, 192, g => { g.fillStyle = '#fff'; g.font = `120px ${HEAD}`; g.textAlign = 'center'; g.fillText('9 miles', 384, 138); }) }), post, .08, 2.5, .185); words.castShadow = false;
  const tutu = new THREE.Group(); tutu.position.y = 1.72; post.add(tutu);
  const tulle = ['#f7b3be', '#ee8d9d', '#f4a3b1', '#e8798b', '#f7b3be'].map(k => M({ color: k, side: THREE.DoubleSide, transparent: true, opacity: .8, roughness: 1, depthWrite: true }));
  tulle.forEach((m, k) => {
    const g = new THREE.RingGeometry(.17, 1, 260, 14), a = g.attributes.position;
    for (let i = 0; i < a.count; i++) {
      const x = a.getX(i), y = a.getY(i), r = Math.hypot(x, y), an = Math.atan2(y, x), q = (r - .17) / .83;
      const R = .17 + q * (.62 + k * .05), wave = Math.sin(an * (19 + k * 2) + k) * .07 * q + Math.sin(an * 7 + k * 2) * .04 * q;
      a.setXYZ(i, Math.cos(an) * R, -.12 * k - q * q * (.22 + k * .1) + wave, Math.sin(an) * R);
    }
    g.computeVertexNormals(); mesh(g, m, tutu);
  });
  const band = mesh(new THREE.TorusGeometry(.17, .05, 12, 40), mCoral, tutu, 0, .02, 0); band.rotation.x = Math.PI / 2; band.scale.z = 1.6;

  /* pads */
  const padShape = (w, h) => { const s = new THREE.Shape(); s.moveTo(-w, 0); s.bezierCurveTo(-w, h * 1.5, -w * .45, h * .8, 0, h * .72); s.bezierCurveTo(w * .45, h * .8, w, h * 1.5, w, 0); s.bezierCurveTo(w, -h * 1.5, w * .45, -h * .8, 0, -h * .72); s.bezierCurveTo(-w * .45, -h * .8, -w, -h * 1.5, -w, 0); return s; };
  const ex = (s, depth, b) => { const g = new THREE.ExtrudeGeometry(s, { depth, bevelSize: b, bevelThickness: b, bevelSegments: 5, curveSegments: 24 }); g.rotateX(-Math.PI / 2); return g; };
  const padGeo = ex(padShape(.56, .2), .03, .03), coreGeo = ex(padShape(.44, .11), .02, .012), mPad = M({ color: '#fff', roughness: .9 }), mCore = M({ color: '#cfe3f0', roughness: .9 });
  const pads = Array.from({ length: small ? 22 : 34 }, (_, i) => {
    const n = small ? 22 : 34, g = new THREE.Group(); mesh(padGeo, mPad, g); mesh(coreGeo, mCore, g, 0, .06, 0);
    const layer = Math.floor((i / n) * 6), a = i * 2.4, r = (1.55 - layer * .22) * Math.sqrt(rr(.25, 1));
    g.userData = { x: .15 + Math.cos(a) * r, z: 1.05 + Math.sin(a) * r * .55, y: .05 + layer * .15 + rr(0, .05), ry: rr(0, 6), rx: rr(-.22, .22), rz: rr(-.22, .22), lag: i / n, spin: rr(-5, 5) };
    hill.add(g); return g;
  });

  /* sizing kit */
  const kit = new THREE.Group(); hill.add(kit);
  const BW = 1.25, BH = 1.2, BD = .62;
  const stripes = (g, x0, x1, y, h, W) => ['SIZE 1', 'SIZE 2', 'SIZE 3'].forEach((t, i) => {
    g.fillStyle = SIZES[i]; g.beginPath(); g.moveTo(x0, y + i * h); g.lineTo(x1 - i * W, y + i * h); g.lineTo(x1 - (i + 1) * W, y + (i + 1) * h); g.lineTo(x0, y + (i + 1) * h); g.fill();
    g.fillStyle = '#fff'; g.font = `600 ${h * .62}px Inter, sans-serif`; g.textAlign = 'left'; g.fillText(t, x0 + 40, y + (i + .72) * h);
  });
  const blueBand = (g, w, y, h) => { const s = g.createLinearGradient(0, y, w, y + h); s.addColorStop(0, '#0a6fb8'); s.addColorStop(.6, '#2b97d3'); s.addColorStop(1, '#0a6fb8'); g.fillStyle = s; g.fillRect(0, y, w, h); };
  const front = tex(1024, 984, (g, w, h) => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); blueBand(g, w, 0, 110); blueBand(g, w, h - 320, 320);
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = `44px ${MED}`; g.fillText('Your first step to confidence', w / 2, 70);
    g.fillStyle = '#3c3c5a'; g.font = `124px ${LIGHT}`; g.fillText('Contrelle', w / 2 - 14, 262); g.font = `40px ${LIGHT}`; g.fillText('®', w / 2 + 272, 210);
    g.font = `84px ${MED}`; g.fillText('Activgard', w / 2, 358);
    g.fillStyle = '#0a6fb8'; g.font = `40px ${MED}`; g.fillText('Bladder support for women', w / 2, 440); g.font = `82px ${MED}`; g.fillText('SIZING KIT', w / 2, 560);
    stripes(g, 0, 500, h - 270, 72, 40);
  });
  const side = tex(512, 984, (g, w, h) => { g.fillStyle = '#eef6fb'; g.fillRect(0, 0, w, h); blueBand(g, w, 0, 110); blueBand(g, w, h - 320, 320); stripes(g, 0, 420, h - 270, 72, 40); });
  const card = o => M({ roughness: .45, side: THREE.DoubleSide, ...o });
  const wallF = new THREE.PlaneGeometry(BW, BH), wallS = new THREE.PlaneGeometry(BD, BH), mBack = card({ color: '#f4f9fc' });
  mesh(wallF, card({ map: front }), kit, 0, BH / 2, BD / 2); mesh(wallF, mBack, kit, 0, BH / 2, -BD / 2);
  for (const s of [-1, 1]) mesh(wallS, card({ map: side }), kit, s * BW / 2, BH / 2, 0).rotation.y = s * Math.PI / 2;
  const lid = new THREE.Group(); lid.position.set(0, BH, -BD / 2); kit.add(lid);
  const lidTop = mesh(new THREE.BoxGeometry(BW, .02, BD), card({ color: '#1b7fc4' }), lid, 0, 0, BD / 2); lidTop.castShadow = true;

  /* ----- the device ----- */
  const foamBump = tex(512, 512, (g, w, h) => {
    g.fillStyle = '#999'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${rnd() > .5 ? '255,255,255' : '40,40,40'},${rr(.05, .35)})`; g.beginPath(); g.arc(rnd() * w, rnd() * h, rr(.8, 3), 0, 7); g.fill(); }
  }, false);
  // sweep() has no uvs, so the foam grain is placed by position
  for (const g of [foamGeo]) { const a = g.attributes.position, uv = new Float32Array(a.count * 2); for (let i = 0; i < a.count; i++) { uv[i * 2] = a.getX(i) + a.getZ(i); uv[i * 2 + 1] = a.getY(i) + a.getZ(i) * .5; } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); }
  foamBump.wrapS = foamBump.wrapT = THREE.RepeatWrapping;
  const mFoam = new THREE.MeshPhysicalMaterial({ color: '#fbfaf7', roughness: .75, bumpMap: foamBump, bumpScale: 1, envMapIntensity: .75, sheen: .4, sheenColor: '#cfe6f5', side: THREE.DoubleSide, fog: false });
  const mString = M({ color: '#fff', fog: false });
  const device = () => { const g = new THREE.Group(), f = mesh(foamGeo, mFoam, g); stringGeo.forEach(s => mesh(s, mString, g)); g.userData.foam = f; return g; };
  const dev = device(); scene.add(dev);
  const trio = [.86, 1, 1.14].map(s => { const g = device(); g.userData.s = s * .52; hill.add(g); return g; });

  /* ----- 3: under the tap ----- */
  const WY = -30;
  const hoop = mesh(new THREE.TorusGeometry(1.55, .17, 24, 90), M({ color: CORAL, fog: false }), tap, 0, WY, -.9); hoop.castShadow = false;
  const rod = mesh(new THREE.CapsuleGeometry(.075, 3.2, 8, 20), M({ color: '#fff', roughness: .35, fog: false }), scene, 0, WY - 1.5, 0);
  const waterMat = (o = {}) => new THREE.ShaderMaterial({
    uniforms: { uT: time, uO: { value: 1 }, uC: { value: new THREE.Color('#5fb9ea') } }, transparent: true, depthWrite: false,
    vertexShader: 'varying vec3 vN, vE; varying vec2 vUv; void main(){ vUv = uv; vec4 m = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * normal); vE = normalize(-m.xyz); gl_Position = projectionMatrix * m; }',
    fragmentShader: `varying vec3 vN, vE; varying vec2 vUv; uniform float uT, uO; uniform vec3 uC;
      void main(){ float f = pow(1. - abs(dot(normalize(vN), vE)), 1.6);
        float s = sin(vUv.x * 38. + sin(vUv.y * 9. + uT * 5.) * 1.4) * .5 + .5; s *= sin(vUv.y * 26. + uT * 16. + vUv.x * 12.) * .5 + .5;
        gl_FragColor = vec4(mix(uC, vec3(1.), s * .7), uO * (.22 + f * .55 + s * .22));
        #include <colorspace_fragment>
      }`, ...o });
  const streamGeo = new THREE.CylinderGeometry(.2, .27, 4.2, 40, 60, true); streamGeo.translate(0, 2.1, 0);
  const streamBase = streamGeo.attributes.position.array.slice();
  const stream = mesh(streamGeo, waterMat(), tap); stream.castShadow = stream.receiveShadow = false;
  const ND = small ? 70 : 150, mDrop = new THREE.MeshPhysicalMaterial({ color: '#8fd0f5', roughness: .08, clearcoat: 1, transparent: true, opacity: .85, envMapIntensity: 1.2, fog: false });
  const spray = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 10), mDrop, ND); spray.frustumCulled = false; tap.add(spray);
  const sprayData = Array.from({ length: ND }, () => ({ o: rnd(), a: rr(0, 6.28), r: rr(.3, 1), s: rr(.018, .055), v: rr(.6, 1.1) }));

  /* ----- 4: simple side view ----- */
  const BY = -60, K = 1.12;
  body.position.y = BY; body.scale.setScalar(K);
  const glassU = { value: 1 };
  const glass = (color, base) => new THREE.ShaderMaterial({
    uniforms: { uO: glassU, uC: { value: new THREE.Color(color) }, uB: { value: base } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: 'varying vec3 vN, vE; void main(){ vec4 m = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * normal); vE = normalize(-m.xyz); gl_Position = projectionMatrix * m; }',
    fragmentShader: `varying vec3 vN, vE; uniform float uO, uB; uniform vec3 uC;
      void main(){ vec3 n = normalize(vN); float f = pow(1. - abs(dot(n, vE)), 1.7), h = pow(max(dot(n, normalize(vec3(-.5, .7, .6))), 0.), 40.);
        gl_FragColor = vec4(mix(uC, vec3(1.), h * .8), uO * clamp(uB + f * .8 + h * .5, 0., 1.));
        #include <colorspace_fragment>
      }` });
  const soft = (g, m, parent, x, y, z, order) => { const o = mesh(g, m, parent, x, y, z); o.castShadow = o.receiveShadow = false; o.renderOrder = order; return o; };
  const sil = new THREE.Shape();
  sil.moveTo(-1.75, 4.4); sil.bezierCurveTo(-2.5, 2.4, -2.45, .8, -1.75, -.55); sil.bezierCurveTo(-1.5, -1.4, -1.5, -2.6, -1.4, -4.6);
  sil.lineTo(1.35, -4.6); sil.bezierCurveTo(1.45, -3.2, 1.35, -2.6, 1.5, -1.95); sil.bezierCurveTo(2.9, -1.6, 3.0, .4, 2.15, 1.5); sil.bezierCurveTo(1.6, 2.3, 1.7, 3.4, 1.95, 4.4);
  const mSil = flat({ color: '#f8d3cb', transparent: true }), mEdge = flat({ color: '#eeb3a9', transparent: true });
  soft(new THREE.ShapeGeometry(sil, 40), mSil, body, 0, 0, -1.2, 1);
  const edge = sil.getPoints(40).map(p => [p.x, p.y, -1.18]);
  soft(new THREE.TubeGeometry(path(edge.slice(0, 82)), 160, .03, 6), mEdge, body, 0, 0, 0, 1);
  soft(new THREE.TubeGeometry(path(edge.slice(82)), 160, .03, 6), mEdge, body, 0, 0, 0, 1);

  const bladder = new THREE.Group(); body.add(bladder);
  const prof = [[0, 1.02], [.3, .98], [.62, .82], [.84, .52], [.88, .2], [.74, -.16], [.46, -.5], [.22, -.78], [.125, -1], [.1, -1.2]].map(a => new THREE.Vector2(...a));
  const smooth = k => new THREE.LatheGeometry(new THREE.SplineCurve(prof.map(p => p.clone().multiplyScalar(k))).getPoints(60), 64);
  const sac = soft(smooth(1), glass('#e8798b', .2), bladder, 0, 0, 0, 6);
  const fluidPts = new THREE.SplineCurve(prof.map(p => new THREE.Vector2(p.x * .9, p.y * .93))).getPoints(60).filter(p => p.y < .42);
  const fluid = soft(new THREE.LatheGeometry([new THREE.Vector2(0, .42), ...fluidPts], 64), new THREE.MeshBasicMaterial({ color: '#8ccbf0', transparent: true, opacity: .75, depthWrite: false, fog: false }), bladder, 0, 0, 0, 5);
  const urethra = soft(new THREE.TubeGeometry(path([[-.27, -.02, 0], [-.3, -.5, 0], [-.36, -1, 0], [-.42, -1.55, 0]]), 40, .1, 20, false), glass('#e8798b', .2), body, 0, 0, 0, 6);
  const canal = soft(sweep(path([[.86, 1.0, 0], [.7, .55, 0], [.44, -.1, 0], [.2, -.8, 0], [.02, -1.5, 0]]), 70, 36, q => { const w = lerp(.34, .2, ss(q, .55, 1)) * Math.sqrt(1 - (1 - Math.min(1, q / .16)) ** 2 + .0001); return [w, w * 1.25]; }), glass('#c2607a', .05), body, 0, 0, 0, 8);
  soft(sweep(path([[-1.25, -.72, 0], [-.7, -1.08, 0], [0, -1.24, 0], [.8, -1.08, 0], [1.5, -.55, 0]]), 60, 24, q => { const w = Math.sqrt(Math.sin(Math.PI * clamp(q, .004, .996))); return [.1 * w, .3 * w]; }), glass('#d4536a', .3), body, 0, 0, -.3, 4);
  const bone = mesh(ball, M({ color: '#fff7ee', fog: false, transparent: true }), body, -1.3, -.42, -.1); bone.scale.set(.16, .32, .16); bone.rotation.z = .45; bone.castShadow = false;
  const waves = [0, 1, 2].map(() => soft(new THREE.TorusGeometry(1, .02, 8, 60), flat({ color: CORAL, transparent: true, depthWrite: false }), body, -.35, 1.05, .5, 9));
  const leaks = Array.from({ length: 7 }, (_, i) => { const o = mesh(ball, mDrop, body); o.userData.o = i / 7; o.castShadow = false; o.renderOrder = 9; return o; });
  const SPOT = V(.4, -.1, 0), anchors = [V(-.21, -.02, .3), V(-.8, .72, .3), V(-.33, -.62, .3), V(-.6, 1.55, .3), V(.28, 1.1, .3)];

  /* ----- 5: proof in dots ----- */
  const NP = small ? 620 : 1000;
  function dotText(word) {
    const w = 900, h = 400, cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const g = cv.getContext('2d', { willReadFrequently: true }); g.font = `330px ${HEAD}`; g.textAlign = 'center'; g.fillText(word, w / 2, 318);
    const px = g.getImageData(0, 0, w, h).data;
    for (let s = 8; ; s++) {
      const out = [];
      for (let y = 0, r = 0; y < h; y += s * .87, r++) for (let x = r % 2 * s / 2; x < w; x += s) if (px[(Math.floor(y) * w + Math.floor(x)) * 4 + 3] > 128) out.push(V((x - w / 2) / w * 4, (h / 2 - y) / w * 4, 0));
      if (out.length < NP * .72) return { pts: out, r: s / w * 4 * .43 };
    }
  }
  const mix = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const words2 = ['95%', '96%'].map(w => {
    const { pts, r } = dotText(w), out = mix(pts).map(p => ({ p, r, ink: 1 })), rest = NP - out.length;
    for (let i = 0; i < rest; i++) { const ring = i % 3, a = (Math.floor(i / 3) + ring / 3) / Math.ceil(rest / 3) * Math.PI * 2; out.push({ p: V(Math.cos(a) * (2.05 + ring * .14), Math.sin(a) * (2.05 + ring * .14), -.1), r: .032 - ring * .006, ink: 0 }); }
    return mix(out);
  });
  const dots = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), M({ color: '#fff', roughness: .4, envMapIntensity: .9, fog: false }), NP);
  dots.frustumCulled = false; dots.castShadow = false; scene.add(dots);
  const dotData = Array.from({ length: NP }, () => ({ lag: rnd(), from: V(rr(-1, 1), rr(-1, 1), rr(-1, 1)).normalize().multiplyScalar(rr(.05, .3)), swirl: rr(-1, 1), out: V(rr(-1, 1), rr(-1, 1), rr(.2, 1)).normalize() }));
  const cA = new THREE.Color('#ff9fb0'), cB = new THREE.Color('#7cc9f7'), cRing = new THREE.Color('#7f97b3'), tint = new THREE.Color();
  dots.setColorAt(0, cA);

  /* a drop that opens across the screen to hide each change of place */
  const wipeU = { uA: { value: 0 }, uB: { value: 0 }, uAsp: { value: 1 }, uAt: { value: new THREE.Vector2(.5, .5) }, uC: { value: new THREE.Color() } };
  const wipe = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: wipeU, transparent: true, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `varying vec2 vUv; uniform float uA, uB, uAsp; uniform vec2 uAt; uniform vec3 uC;
      void main(){ vec2 q = (vUv - uAt) * vec2(uAsp, 1.); float r = length(q) / length(vec2(uAsp, 1.)), a = atan(q.y, q.x), w = 1. + .03 * sin(a * 5. + uA * 9.) + .02 * sin(a * 9. - uB * 7.);
        float i = 1. - smoothstep(uA * 1.15 - .004, uA * 1.15, r * w), o = smoothstep(uB * 1.15 - .004, uB * 1.15, r * w);
        gl_FragColor = vec4(uC, i * o * step(.001, uA));
        #include <colorspace_fragment>
      }` }));
  wipe.frustumCulled = false; wipe.renderOrder = 99; scene.add(wipe);
  const WIPES = [[.27, .295, .33, '#8fcdf0'], [.868, .895, .93, '#ffe3d2']];

  /* ---------- camera ---------- p, position, look-at, how far the subject moves off centre */
  const KEYS = [
    [0, [0, 1.75, 7.6], [0, 1.4, 0], 1],
    [.1, [0, 1.7, 7.2], [0, 1.3, 0], 1],
    [.24, [.1, 2.3, 7.3], [.1, 1.25, .3], 1],
    [.295, [.1, 2.2, 6.8], [.1, 1.2, .3], 1],
    [.2951, [0, WY + .2, 7.4], [0, WY + .1, 0], 1],
    [.45, [0, WY + .1, 6.7], [0, WY, 0], 1],
    [.525, [0, BY + .3, 8.4], [0, BY + .1, 0], 1],
    [.60, [0, BY + .2, 7.6], [0, BY + .05, 0], 1],
    [.73, [0, BY + .15, 7.2], [0, BY + .05, 0], 1],
    [.78, [0, BY, 8.4], [0, BY, 0], 1],
    [.895, [0, BY, 7.6], [0, BY, 0], 1],
    [.8951, [0, 2.3, 7.4], [0, 1.45, .6], 1],
    [1, [0, 1.95, 6.7], [0, 1.4, .6], 1],
  ];
  const at = V();
  let W = 1, H = 1;
  function placeCamera(p) {
    let i = 0; while (i < KEYS.length - 2 && p > KEYS[i + 1][0]) i++;
    const [a, b] = [KEYS[i], KEYS[i + 1]], t = ss(p, a[0], b[0]), tall = W / H < 1;
    const v = (k, n) => lerp(a[k][n], b[k][n], t);
    at.set(v(2, 0), v(2, 1), v(2, 2));
    cam.position.set(v(1, 0), v(1, 1), v(1, 2)).sub(at).multiplyScalar(tall ? 1.75 : clamp(1.6 / (W / H), 1, 1.4)).add(at);
    cam.lookAt(at);
    cam.setViewOffset(W, H, tall ? 0 : -W * .21, tall ? -H * .23 : 0, W, H);
    cam.updateMatrixWorld(); // the labels are placed before the frame is drawn
  }
  const pin = (el, pos, show) => {
    v3.copy(pos).project(cam);
    el.style.opacity = show;
    el.style.transform = `translate(${(v3.x * .5 + .5) * W}px,${(-v3.y * .5 + .5) * H}px) translate(-50%,-50%)`;
  };

  const BG = [[0, PALE], [.2949, NAVY], [.295, '#d3ebf7'], [.45, '#d3ebf7'], [.52, '#fff3f1'], [.73, '#fff3f1'], [.77, '#26384e'], [.8949, '#26384e'], [.895, PALE], [1, PALE]].map(([q, h]) => [q, new THREE.Color(h)]);
  const dayFog = new THREE.Color('#e8eef0'), duskFog = new THREE.Color('#2b3d54'), white = new THREE.Color('#fff'), dusk = new THREE.Color('#3a4f6b'), duskSun = new THREE.Color('#93a9c4'), daySun = new THREE.Color('#fff0e0');
  const spot = V(), p3 = V(), q3 = V();

  function draw(p, t) {
    time.value = t;
    placeCamera(p);
    const tall = W / H < 1;
    let i = 0; while (i < BG.length - 2 && p > BG[i + 1][0]) i++;
    bg.lerpColors(BG[i][1], BG[i + 1][1], ss(p, BG[i][0], BG[i + 1][0]));
    const end = p > .895;
    hill.visible = p <= .295 || end; tap.visible = p > .295 && p < .53; body.visible = p > .44 && p < .79; dots.visible = p > .735 && !end;

    const dim = end ? 0 : ss(p, .09, .2) * (p <= .295 ? 1 : 0);
    sun.color.lerpColors(daySun, duskSun, dim); sun.intensity = lerp(1.45, .7, dim); scene.environmentIntensity = lerp(.6, .38, dim);
    scene.fog.color.lerpColors(dayFog, duskFog, dim); skyMat.color.lerpColors(white, dusk, dim); cloudMat.color.copy(skyMat.color); sunMat.opacity = 1 - dim;
    const cy = hill.visible ? .8 : p < .49 ? WY : BY;
    sun.target.position.set(0, cy, 0); sun.position.set(-4, cy + 7, 8);

    sizes.forEach(el => { el.style.opacity = 0; });
    if (hill.visible) {
      clouds.forEach((g, k) => { g.position.x = g.userData.x + Math.sin(t * .05 + k) * .8; });
      post.position.set(end ? -1.5 : .55, groundY(end ? -1.5 : .55, end ? -7 : -.7), end ? -7 : -.7);
      tutu.rotation.y = Math.sin(t * .6) * .12; tutu.rotation.z = Math.sin(t * .9) * .03; tutu.scale.setScalar(1.25 + Math.sin(t * 1.1) * .012);
      const jog = end ? 1 - ss(p, .95, .985) : 0;
      shoes.forEach((s, k) => {
        const hop = Math.max(0, Math.sin(p * 420 + k * Math.PI)) * jog;
        if (end) s.position.set((tall ? .75 : 1.3) - jog * 1.2 + k * .16, 0, -.9 - k * .55); else s.position.set(-.62 + k * .22, 0, 1.25 - k * .62);
        s.position.y = groundY(s.position.x, s.position.z) - .03 + hop * .4; s.rotation.set(0, end ? -.5 : [-.42, -.2][k], hop * -.35);
      });
      pads.forEach(g => {
        const u = g.userData, f = clamp((p - .09 - u.lag * .09) / .03, 0, 1), rest = f * f;
        g.visible = !end && f > 0;
        g.position.set(u.x, groundY(u.x, u.z) + lerp(6.5, u.y, rest), u.z);
        g.rotation.set(u.rx + (1 - rest) * u.spin, u.ry, u.rz + (1 - rest) * u.spin * .6);
      });
      kit.visible = end; trio.forEach(g => { g.visible = end; });
      if (end) {
        const kx = tall ? -.05 : -.1, kz = 1.2, ky = groundY(kx, kz) - .02, land = 1 - (1 - clamp((p - .9) / .025, 0, 1)) ** 3;
        kit.position.set(kx, ky + (1 - land) * 4, kz); kit.rotation.y = -.32; lid.rotation.x = -ss(p, .93, .95) * 2.1;
        trio.forEach((g, k) => {
          const up = ss(p, .94 + k * .008, .97 + k * .008), s = g.userData.s, wide = tall ? .72 : .92;
          g.position.set(kx + (k - 1) * lerp(.25, wide, up), ky + (1 - land) * 4 + lerp(.55, 2.05, up) + Math.sin(t * 1.2 + k) * .025 * up, kz + up * .1);
          g.rotation.y = -.35 + Math.sin(t * .5 + k) * .2; g.scale.setScalar(s * lerp(.75, 1, up)); g.visible = land > .9;
          spot.copy(g.position); spot.y += .52; pin(sizes[k], spot, ss(up, .75, 1));
        });
      }
    }

    // the device: soaks and swells, then travels down into the side view
    const soak = ss(p, .335, .43), go = ss(p, .455, .525), place = ss(p, .575, .62), gone = ss(p, .745, .765);
    dev.visible = p > .295 && p < .77;
    if (dev.visible) {
      const squeeze = soak > 0 && soak < 1 ? Math.max(0, Math.sin(soak * Math.PI * 10)) * .16 : 0;
      p3.set(0, WY, 0); q3.set(.06, -3.1, 0).multiplyScalar(K); q3.y += BY; p3.lerp(q3, go);
      spot.copy(SPOT).multiplyScalar(K); spot.y += BY; p3.lerp(spot, place);
      dev.position.copy(p3); if (!go) dev.position.y += Math.sin(t * .9) * .02;
      dev.rotation.set(0, (1 - go) * (.35 + Math.sin(t * .4) * .25), -.3 * ss(p, .52, .6));
      const s = lerp(lerp(1.15, 1.62, soak), .74 * K, go) * (1 - gone);
      dev.scale.set(s * (1 - squeeze), s * (1 + squeeze * .25), s * (1 - squeeze * .6));
      mFoam.bumpScale = lerp(7, 1.2, soak);
    }
    rod.visible = tap.visible; rod.position.y = WY - 1.2 - ss(p, .45, .485) * 6;

    if (tap.visible) {
      hoop.scale.setScalar(1 + soak * .06);
      const flow = ss(p, .33, .345) * (1 - ss(p, .43, .45));
      const topY = WY + .5 * lerp(1.15, 1.62, soak);
      stream.visible = flow > .01; stream.position.set(0, topY + (1 - ss(p, .33, .345)) * 4, 0); stream.material.uniforms.uO.value = flow;
      const a = streamGeo.attributes.position;
      for (let k = 0; k < a.count; k++) { const y = streamBase[k * 3 + 1], w = 1 + .07 * Math.sin(y * 4 + t * 9) + (y < .35 ? (.35 - y) * 2.6 : 0); a.setX(k, streamBase[k * 3] * w); a.setZ(k, streamBase[k * 3 + 2] * w); }
      a.needsUpdate = true;
      sprayData.forEach((u, k) => {
        const f = (u.o + t * .75 * u.v + p * 12) % 1, r = .25 + u.r * f * 1.25;
        d.position.set(Math.cos(u.a) * r, topY + u.r * 1.5 * f - 4.4 * f * f, Math.sin(u.a) * r * .8); d.rotation.set(0, 0, 0);
        const s = u.s * flow * (1 - f * .4); d.scale.set(s, s * (1 + f), s); d.updateMatrix(); spray.setMatrixAt(k, d.matrix);
      });
      spray.instanceMatrix.needsUpdate = true; spray.visible = flow > .01;
    }

    // side view: a cough leaks at first; once the device is in place the bladder neck is held and it stays dry
    if (body.visible) {
      const fade = 1 - ss(p, .735, .765), show = ss(p, .46, .5) * fade;
      glassU.value = show; mSil.opacity = mEdge.opacity = bone.material.opacity = show; fluid.material.opacity = .75 * show;
      const shake = q => Math.sin(clamp((p - q) / .03, 0, 1) * Math.PI), cough = Math.max(shake(.53), shake(.55), shake(.685)), held = place;
      const lean = lerp(.2, .05, held) + cough * lerp(.07, .01, held) * Math.sin(p * 900), tallness = .92 - cough * .05;
      const nx = -.27 + held * .06, ny = -.08 + held * .1 - cough * lerp(.1, .02, held), reach = 1.16 * tallness;
      // hang the bladder from its neck so it always meets the tube below
      bladder.position.set(nx - Math.sin(lean) * reach, ny + Math.cos(lean) * reach, 0);
      bladder.rotation.z = lean; bladder.scale.set(1 + cough * .05, tallness, 1);
      urethra.position.set(held * .06, ny + .02, 0);
      waves.forEach((w, k) => { const f = clamp(cough * 1.3 - k * .25, 0, 1); w.position.copy(bladder.position); w.scale.setScalar(1.02 + k * .13 + f * .1); w.material.opacity = f * .5 * show; w.visible = f > 0; });
      const drip = ss(p, .53, .545) * (1 - ss(p, .585, .61)) * show;
      leaks.forEach(o => { const f = (o.userData.o + t * .55 + p * 14) % 1; o.position.set(-.43 - f * .03, ny - 1.6 - f * f * 1.6, .1); o.scale.set(.055, .075 + f * .03, .055).multiplyScalar(Math.max(.001, drip * ss(f, 0, .12))); o.visible = drip > .02; });
      marks.forEach((el, k) => { spot.copy(anchors[k]).multiplyScalar(K); spot.y += BY; pin(el, spot, ss(p, .62 + k * .016, .632 + k * .016) * fade); });
    } else marks.forEach(el => { el.style.opacity = 0; });

    if (dots.visible) {
      const k2 = tall ? .72 : 1, burst = ss(p, .862, .9);
      dotData.forEach((u, k) => {
        const A = words2[0][k], B = words2[1][k], f = ss(p, .745 + u.lag * .015, .775 + u.lag * .015), g = ss(p, .81 + u.lag * .015, .828 + u.lag * .012);
        spot.set(SPOT.x * K + u.from.x, SPOT.y * K + u.from.y, u.from.z);
        p3.copy(A.p).lerp(B.p, g).multiplyScalar(k2);
        spot.lerp(p3, f);
        const arc = Math.sin(f * Math.PI) + Math.sin(g * Math.PI) * .45;
        spot.x += Math.sin(u.swirl * 6) * arc * .7; spot.y += Math.cos(u.swirl * 5) * arc * .7; spot.z += arc * u.swirl;
        spot.addScaledVector(u.out, burst * 6);
        d.position.set(spot.x, spot.y + BY + Math.sin(t * 1.4 + k) * .006, spot.z); d.rotation.set(0, 0, 0);
        d.scale.setScalar(lerp(A.r, B.r, g) * k2 * ss(p, .738, .75)); d.updateMatrix(); dots.setMatrixAt(k, d.matrix);
        tint.copy(A.ink ? cA : cRing).lerp(B.ink ? cB : cRing, g); dots.setColorAt(k, tint);
      });
      dots.instanceMatrix.needsUpdate = true; dots.instanceColor.needsUpdate = true;
    }

    const w = WIPES.find(([a, , b]) => p > a && p < b);
    wipe.visible = !!w;
    if (w) {
      wipeU.uA.value = ss(p, w[0], w[1] - .002); wipeU.uB.value = ss(p, w[1] + .002, w[2]); wipeU.uC.value.set(w[3]);
      wipeU.uAsp.value = W / H; wipeU.uAt.value.set(tall ? .5 : .71, tall ? .27 : .5);
    }
    renderer.render(scene, cam);
  }

  /* ---------- loop ---------- */
  let cur = targetP(), dirty = true, near = true, prev = 0, clockT = 0, slow = 0;
  let ratio = Math.min(devicePixelRatio, small ? 1.5 : 1.75);
  function resize() {
    W = stage.clientWidth; H = stage.clientHeight;
    renderer.setPixelRatio(ratio);
    renderer.setSize(W, H, false);
    cam.aspect = W / H; cam.updateProjectionMatrix(); dirty = true;
  }
  new ResizeObserver(resize).observe(stage); resize();
  new IntersectionObserver(e => { near = e[0].isIntersecting; }).observe(story);
  reduced.addEventListener('change', () => { dirty = true; });

  renderer.setAnimationLoop(now => {
    const dt = Math.min((now - prev) / 1000, .25); prev = now;
    if (!near) { slow = 0; return; }
    // below ~35 fps for a while: draw fewer pixels (gaps over .2s are a hidden tab, not a slow computer)
    slow = dt > .2 ? 0 : dt > .028 ? slow + 1 : Math.max(0, slow - 2);
    if (slow > 45 && ratio > .75) { ratio = Math.max(.75, ratio * .8); slow = 0; resize(); }
    const want = targetP();
    if (reduced.matches) {
      if (want === cur && !dirty) return;
      cur = want; clockT = 4;
    } else {
      clockT += dt;
      cur += (want - cur) * (1 - Math.exp(-dt * 7));
      if (Math.abs(want - cur) < .00005) cur = want;
    }
    dirty = false;
    showCaptions(cur); draw(cur, clockT);
  });
}

start().catch(err => {
  console.error('3D story unavailable, showing the photo version.', err);
  document.documentElement.classList.add('no-3d');
  const plain = () => showCaptions(targetP());
  addEventListener('scroll', plain, { passive: true }); plain();
});
