// Dirk's 3D bottles, modeled on the product renders: the 5 fl oz woozy with a ribbed red screw cap and the
// 2 fl oz Boston-round dropper. Look: thick pulpy sauce behind clear glass, lit by one big window from the
// upper left and a thin strip on the right, so the glass carries long soft vertical highlights.
// Holiday puts the felt Santa hat from the photos on, with a fluffy band and pom-pom (shell fur).
import * as THREE from 'three';
import { drawSticker } from './sticker.js';

export async function createBottle(container, { labels, label: startLabel = 'main' }) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, premultipliedAlpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.setClearColor(0x000000, 0);
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(makeStudio(), 0.015).texture;
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(17, 1, 0.1, 200);

  // the window: a soft key from the upper left. A little warm fill from the right.
  const key = new THREE.DirectionalLight(0xfff3e4, 1.6);
  key.position.set(-6, 6, 7);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xffe2c8, 0.35);
  fill.position.set(7, 2, 4);
  scene.add(fill);

  const root = new THREE.Group(); // floats / tilts; holds one stand per bottle
  scene.add(root);

  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  // ---------- materials ----------
  const pulp = makePulpTexture();
  // Thick sauce: mostly its own color (light scatters through it), a little shading from the window,
  // darker toward the silhouette where you look through more glass and sauce.
  const sauceMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, map: pulp, roughness: 0.75, envMapIntensity: 0.35,
    emissive: 0xffffff, emissiveMap: pulp, emissiveIntensity: 0.22,
  });
  sauceMat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
      float ndv = clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0);
      outgoingLight *= mix(vec3(0.62, 0.5, 0.42), vec3(1.0), smoothstep(0.0, 0.7, ndv));
      #include <opaque_fragment>`);
  };
  // Clear glass: reflections only (black diffuse, added on top), so it works over the sauce and over the
  // page behind the clear heel.
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x000000, roughness: 0.1, metalness: 0, ior: 1.5, specularIntensity: 1,
    envMapIntensity: 0.75, transparent: true, depthWrite: false,
    // add light, keep the canvas alpha (so highlights glow over the page through the clear base)
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });
  // the thick clear base: a faint grey tint
  const clearMat = new THREE.MeshPhysicalMaterial({
    color: 0xdedbd0, roughness: 0.08, transparent: true, opacity: 0.32, depthWrite: false, envMapIntensity: 0.6,
  });

  // labels: 3x3 for the 5 oz bottle, 3.5x2 for the dropper; each in the main (tan/orange) and holiday colors
  const texLoader = new THREE.TextureLoader();
  const texCache = {};
  const loadLabel = (key) => (texCache[key] ||= texLoader.loadAsync(labels[key]).then((t) => {
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = maxAniso;
    return t;
  }));
  const paper = makePaperTexture();
  // uncoated paper: matte, its printed colors kept, shaded softly as it wraps around the glass
  function makeLabelMat(map) {
    const m = new THREE.MeshStandardMaterial({
      map, roughness: 0.92, envMapIntensity: 0.55, bumpMap: paper, bumpScale: 0.25, toneMapped: false,
    });
    m.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
        vec3 Lk = normalize((viewMatrix * vec4(-0.55, 0.35, 0.75, 0.0)).xyz);
        float lam = max(dot(normalize(normal), Lk), 0.0);
        float ndv = clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0);
        outgoingLight = diffuseColor.rgb * (0.6 + 0.42 * lam) * mix(0.75, 1.0, smoothstep(0.0, 0.5, ndv))
          + outgoingLight * 0.04;
        #include <opaque_fragment>`);
    };
    return m;
  }
  const [bigTex, smallTex] = await Promise.all([loadLabel(startLabel), loadLabel(`${startLabel}Small`)]);
  const labelMat = makeLabelMat(bigTex);
  const smallLabelMat = makeLabelMat(smallTex);

  // wrap a label round the glass: arc length = the art's width, centered on the front
  function addLabel(group, radius, height, bottom, mat = labelMat, aspect = 1) {
    const theta = (height * aspect) / radius;
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, height, 200, 1, true, -theta / 2, theta), mat);
    mesh.position.y = bottom + height / 2;
    group.add(mesh);
  }

  // Glass outline as [radius, y], from the base up to the top of the finish. Base sits at y = 0.
  function addBottle(group, outline, { heel, fillTop, radialSegs = 160 }) {
    // sauce: a hair inside the glass, from just above the thick base up to the fill line
    const inner = outline.filter(([, y]) => y > heel + 0.05 && y < fillTop).map(([x, y]) => [x * 0.965, y]);
    const r0 = inner[0][0];
    const rTop = inner[inner.length - 1][0];
    const sauce = [[0, heel], [r0 * 0.94, heel], [r0, heel + 0.05], ...inner, [rTop, fillTop], [rTop * 0.6, fillTop + 0.02], [0, fillTop + 0.02]];
    group.add(new THREE.Mesh(new THREE.LatheGeometry(V(sauce), radialSegs), sauceMat));
    // the glass: reflections over everything
    const glass = new THREE.Mesh(new THREE.LatheGeometry(V([[0, 0.004], ...outline]), radialSegs), glassMat);
    glass.renderOrder = 2;
    group.add(glass);
    // the clear heel (thick base)
    const rb = outline.find(([, y]) => y >= heel)[0];
    const heelMesh = new THREE.Mesh(new THREE.LatheGeometry(V([
      [0, 0.01], [rb * 0.84, 0], [rb * 0.97, 0.025], [rb, 0.08], [rb, heel + 0.04], [0, heel + 0.04],
    ]), radialSegs), clearMat);
    heelMesh.renderOrder = 1;
    group.add(heelMesh);
  }

  // ---------- 5 fl oz woozy (traced from the render; body radius = 1) ----------
  const woozy = new THREE.Group();
  const WOOZY = [
    [0.9, 0], [0.985, 0.03], [1.0, 0.1], [1.0, 4.23],
    [0.993, 4.36], [0.966, 4.5], [0.914, 4.64], [0.846, 4.78], [0.75, 4.91],
    [0.655, 5.05], [0.595, 5.19], [0.565, 5.33], [0.545, 5.46], [0.538, 5.74],
    [0.542, 6.1], [0.54, 6.66], [0.575, 6.7], [0.575, 6.8], [0.53, 6.84],
  ];
  addBottle(woozy, WOOZY, { heel: 0.2, fillTop: 6.62 });
  const cap = makeRibbedCap({ r: 0.598, h: 0.74, ribs: 64, depth: 0.012, top: 0.04 });
  cap.material = new THREE.MeshPhysicalMaterial({
    color: 0xc4110b, roughness: 0.34, clearcoat: 0.55, clearcoatRoughness: 0.22, envMapIntensity: 0.75,
  });
  cap.position.y = 6.82;
  woozy.add(cap);
  addLabel(woozy, 1.006, 3.23, 0.72);

  // batch sticker on the back
  const stickerCanvas = document.createElement('canvas');
  stickerCanvas.width = stickerCanvas.height = 512;
  const stickerTex = new THREE.CanvasTexture(stickerCanvas);
  stickerTex.colorSpace = THREE.SRGBColorSpace;
  stickerTex.anisotropy = maxAniso;
  const ST = 1.2;
  const sticker = new THREE.Mesh(
    new THREE.CylinderGeometry(1.008, 1.008, ST, 64, 1, true, Math.PI - ST / 2 / 1.008, ST / 1.008),
    new THREE.MeshStandardMaterial({ map: stickerTex, transparent: true, alphaTest: 0.4, roughness: 0.7 })
  );
  sticker.position.y = 2.4;
  woozy.add(sticker);

  // ---------- 2 fl oz Boston round dropper ----------
  const dropper = new THREE.Group();
  const DROPPER = [
    [0.77, 0], [0.84, 0.03], [0.857, 0.1], [0.857, 2.31],
    [0.846, 2.59], [0.834, 2.72], [0.784, 2.86], [0.69, 3.0], [0.514, 3.13],
    [0.42, 3.22], [0.402, 3.3], [0.4, 3.46],
  ];
  addBottle(dropper, DROPPER, { heel: 0.17, fillTop: 3.28 });
  const collar = makeRibbedCap({ r: 0.512, h: 0.72, ribs: 56, depth: 0.018, top: 0.03 });
  collar.material = new THREE.MeshPhysicalMaterial({ color: 0x121212, roughness: 0.38, clearcoat: 0.4, clearcoatRoughness: 0.3 });
  collar.position.y = 3.42;
  dropper.add(collar);
  const bulb = new THREE.Mesh(new THREE.LatheGeometry(V([
    [0.3, 0], [0.29, 0.06], [0.258, 0.11], [0.25, 0.2], [0.246, 0.5], [0.244, 0.66],
    [0.232, 0.74], [0.2, 0.8], [0.15, 0.84], [0.08, 0.86], [0, 0.865],
  ]), 96), new THREE.MeshPhysicalMaterial({ color: 0x0b0b0b, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 1.1 }));
  bulb.position.y = 4.12;
  dropper.add(bulb);
  // the 3.5x2 label wraps most of the way round the 2 oz bottle
  addLabel(dropper, 0.862, 2.0, 0.42, smallLabelMat, 1950 / 1200);

  // ---------- stands: each bottle spins on its own axis and wears its own hat ----------
  const HAT_H = 3.6; // band bottom to pom-pom top, at hat scale 1
  function makeStand(group, { capTop, top, hatScale, offset }) {
    const stand = new THREE.Group();
    stand.add(group);
    const hat = makeSantaHat();
    hat.visible = false;
    stand.add(hat);
    stand.visible = false;
    root.add(stand);
    return { stand, group, hat, capTop, top, hatScale, offset, x: 0, tx: 0, pop: 1, on: false, hatOn: false, y: capTop, vy: 0, squash: 0, leaving: false };
  }
  const W = makeStand(woozy, { capTop: 6.78, top: 7.6, hatScale: 1, offset: 0 });
  const D = makeStand(dropper, { capTop: 3.42, top: 4.99, hatScale: 0.78, offset: 0 });
  dropper.visible = true;
  // layouts: one bottle, or the gift box pair side by side
  const LAYOUTS = {
    woozy: { stands: [[W, 0]], view: 8.7, width: 3.2, hero: W },
    dropper: { stands: [[D, 0]], view: 6.8, width: 3.2, hero: D },
    pair: { stands: [[W, -1.2], [D, 1.35]], view: 8.7, width: 5.6, hero: W },
  };
  let layout = LAYOUTS.woozy;

  // ---------- Dirk's halo, over the hero bottle ----------
  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(0.62, 0.06, 20, 96),
    new THREE.MeshStandardMaterial({ color: 0xffc21a, emissive: 0xffa800, emissiveIntensity: 0.6, roughness: 0.3, metalness: 0.3 })
  );
  halo.rotation.x = Math.PI / 2 - 0.22;
  halo.rotation.y = -0.1;
  let hatWanted = false;
  const haloTarget = () => {
    const h = layout.hero;
    return hatWanted ? h.capTop + HAT_H * h.hatScale + 0.15 : h.top + 0.55;
  };
  let haloY = haloTarget(), haloX = 0;
  root.add(halo); // on root so it doesn't spin with the bottle

  // ---------- contact shadows ----------
  const shadowTex = makeShadowTexture();
  for (const S of [W, D]) {
    const sh = new THREE.Mesh(
      new THREE.PlaneGeometry(4.6 * S.hatScale, 3.0 * S.hatScale),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, toneMapped: false })
    );
    sh.rotation.x = -Math.PI / 2;
    sh.position.set(0.35, -0.005, -0.15);
    sh.renderOrder = -1;
    S.stand.add(sh);
  }

  // ---------- sizing ----------
  const viewFor = () => layout.view + (hatWanted ? HAT_H * layout.hero.hatScale * 0.95 : 0);
  let viewH = viewFor(), viewW = layout.width;
  function resize() {
    const w = container.clientWidth || 1;
    const h = container.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    frame();
  }
  // frame the bottles (plus hats and halo) from the base up, seen from a little above like the render
  function frame() {
    const vFov = THREE.MathUtils.degToRad(camera.fov);
    let dist = viewH / 2 / Math.tan(vFov / 2);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect);
    dist = Math.max(dist, viewW / 2 / Math.tan(hFov / 2));
    const cy = -0.35 + viewH / 2;
    camera.position.set(0, cy + dist * 0.12, dist);
    camera.lookAt(0, cy, 0);
  }
  new ResizeObserver(resize).observe(container);

  // ---------- interaction: drag to spin ----------
  let rot = -0.3, vel = 0, dragging = false, lastX = 0, lastT = 0, idleFor = 0;
  const el = renderer.domElement;
  el.style.touchAction = 'pan-y';
  el.addEventListener('pointerdown', (e) => {
    dragging = true; lastX = e.clientX; lastT = performance.now(); vel = 0;
    el.setPointerCapture(e.pointerId);
    container.classList.add('is-grabbing');
  });
  el.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const now = performance.now();
    const dx = e.clientX - lastX;
    rot += dx * 0.012;
    vel = (dx * 0.012) / Math.max((now - lastT) / 1000, 0.008);
    lastX = e.clientX; lastT = now; idleFor = 0;
  });
  const end = () => { dragging = false; container.classList.remove('is-grabbing'); };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);

  // ---------- hats: drop on, fly off ----------
  function dropHat(S, delay = 0) {
    S.hat.visible = true; S.leaving = false;
    S.y = S.capTop + 7 + delay * 6; S.vy = 0;
  }
  function liftHat(S) { if (S.hat.visible) { S.leaving = true; S.vy = 9; } }
  function syncHats() {
    layout.stands.forEach(([S], i) => {
      const want = hatWanted && S.on;
      if (want && (!S.hat.visible || S.leaving)) dropHat(S, i * 0.4);
      else if (!want && S.hat.visible && !S.leaving) liftHat(S);
    });
  }
  function setHat(on) {
    if (on === hatWanted) return;
    hatWanted = on;
    for (const S of [W, D]) if (!on) liftHat(S);
    syncHats();
  }

  const HALO = {
    main: { color: 0xff6a00, emissive: 0xe04e00 },
    holiday: { color: 0xffc21a, emissive: 0xffa800 },
  };
  let labelKind = startLabel;
  function paintHalo(kind) {
    halo.material.color.setHex(HALO[kind].color);
    halo.material.emissive.setHex(HALO[kind].emissive);
  }
  paintHalo(startLabel);
  async function setLabel(kind) {
    if (kind === labelKind) return;
    labelKind = kind;
    const [big, small] = await Promise.all([loadLabel(kind), loadLabel(`${kind}Small`)]);
    if (kind !== labelKind) return; // a newer pick won
    labelMat.map = big; labelMat.needsUpdate = true;
    smallLabelMat.map = small; smallLabelMat.needsUpdate = true;
    paintHalo(kind);
  }

  // swap layouts: bottles slide into place, newcomers pop in
  function setModel(name, { instant = false } = {}) {
    const next = LAYOUTS[name];
    if (!next || (next === layout && !instant)) return;
    layout = next;
    for (const S of [W, D]) {
      const slot = layout.stands.find(([s]) => s === S);
      if (slot) {
        if (!S.on || instant) { S.x = slot[1]; S.pop = instant ? 1 : 0; }
        S.on = true; S.tx = slot[1]; S.stand.visible = true;
      } else {
        S.on = false; S.stand.visible = false;
        S.hat.visible = false; S.leaving = false;
      }
    }
    syncHats();
  }
  setModel('woozy', { instant: true });
  viewH = viewFor();
  resize();

  async function setSticker(kind) {
    await drawSticker(stickerCanvas, kind);
    stickerTex.needsUpdate = true;
  }
  await setSticker('batch');

  // ---------- loop ----------
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const timer = new THREE.Timer();
  let visible = true;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(container);

  function stepHat(S, dt, t) {
    if (!S.hat.visible) return;
    if (S.leaving) {
      S.vy += 14 * dt; S.y += S.vy * dt;
      S.hat.rotation.z += dt * 2.5;
      if (S.y > 20) { S.hat.visible = false; S.leaving = false; S.hat.rotation.z = 0; }
    } else {
      S.vy -= 38 * dt; S.y += S.vy * dt;
      if (S.y < S.capTop) {
        S.y = S.capTop;
        if (Math.abs(S.vy) > 1.2) { S.squash = Math.min(0.3, Math.abs(S.vy) * 0.018); S.vy = -S.vy * 0.3; }
        else S.vy = 0;
      }
      S.squash *= Math.pow(0.002, dt);
      S.hat.rotation.z = -0.05 + Math.sin(t * 2 + S.offset) * 0.012;
    }
    S.hat.position.y = S.y;
    const k = S.hatScale;
    S.hat.scale.set(k * (1 + S.squash), k * (1 - S.squash), k * (1 + S.squash));
  }

  const loop = () => {
    timer.update();
    const dt = Math.min(timer.getDelta(), 0.05);
    const t = timer.getElapsed();
    if (!visible) return;

    if (!dragging) {
      idleFor += dt;
      vel *= Math.pow(0.04, dt); // inertia
      rot += vel * dt;
      if (idleFor > 0.8) { // settle back to the front, swaying a little
        const home = Math.round(rot / (Math.PI * 2)) * Math.PI * 2;
        const target = home + (reduceMotion ? 0 : 0.42 * Math.sin(t * 0.5));
        rot += (target - rot) * Math.min(1, dt * 1.6) * Math.min(1, (idleFor - 0.8) / 1.2);
      }
    }
    const wantH = viewFor(), wantW = layout.width;
    if (Math.abs(wantH - viewH) > 0.002 || Math.abs(wantW - viewW) > 0.002) {
      const k = Math.min(1, dt * 3);
      viewH += (wantH - viewH) * k; viewW += (wantW - viewW) * k;
      frame();
    }
    for (const S of [W, D]) {
      if (!S.on) continue;
      S.x += (S.tx - S.x) * Math.min(1, dt * 6);
      S.stand.position.x = S.x;
      S.group.rotation.y = rot + S.offset;
      S.hat.rotation.y = rot + S.offset;
      if (S.pop < 1) {
        S.pop = Math.min(1, S.pop + dt * 3.2);
        S.group.scale.setScalar(1 + Math.sin(S.pop * Math.PI) * 0.08 * (1 - S.pop) - (1 - S.pop) * 0.12);
      }
      stepHat(S, dt, t);
    }
    if (!reduceMotion) {
      root.rotation.z = Math.sin(t * 0.7) * 0.02;
      root.position.y = Math.sin(t * 1.1) * 0.06;
    }

    haloY += (haloTarget() - haloY) * Math.min(1, dt * 4);
    haloX += (layout.hero.tx - haloX) * Math.min(1, dt * 6);
    halo.position.set(haloX, haloY + (reduceMotion ? 0 : Math.sin(t * 1.8) * 0.06), 0);
    halo.rotation.z = reduceMotion ? 0 : Math.sin(t * 0.9) * 0.08;

    renderer.render(scene, camera);
  };
  renderer.setAnimationLoop(loop);

  return {
    setHat, setSticker, setLabel, setModel,
    nudge: (v = 6) => { vel += v; idleFor = 0; },
    pause(on) { renderer.setAnimationLoop(on ? null : loop); if (!on) timer.update(); },
    pose(r = 0) { rot = r; vel = 0; idleFor = -1e9; }, // hold still at an angle (used by screenshots)
  };
}

// ---------------------------------------------------------------------------

const V = (pts) => pts.map(([x, y]) => new THREE.Vector2(x, y));

// knurled screw cap / dropper collar: real ribs in the geometry, rolled top edge, slightly domed top
function makeRibbedCap({ r, h, ribs, depth, top }) {
  const geo = new THREE.CylinderGeometry(r, r, h, ribs * 6, 10, false);
  const p = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const y = v.y + h / 2; // 0..h
    const rr = Math.hypot(v.x, v.z);
    if (Math.abs(rr - r) > 1e-4) { // top/bottom discs: dome the top a touch
      if (y > h / 2) p.setY(i, v.y + top * (1 - (rr / r) ** 2));
      continue;
    }
    const a = Math.atan2(v.z, v.x);
    const edge = Math.max(0, Math.min(1, y / 0.06, (h - y) / 0.09));
    const rib = Math.pow(Math.abs(Math.cos(a * ribs / 2)), 0.6);
    let k = 1 + (rib - 1) * (depth / r) * edge;
    if (h - y < 0.06) k -= ((0.06 - (h - y)) ** 2) * 9 / r; // rolled top edge
    p.setX(i, v.x * k);
    p.setZ(i, v.z * k);
  }
  geo.translate(0, h / 2, 0);
  geo.computeVertexNormals();
  return new THREE.Mesh(geo);
}

// felt Santa hat from the photos: upright cone with a seam, fluffy white band and pom-pom
function makeSantaHat() {
  const group = new THREE.Group();
  const felt = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, map: makeFeltColorTexture(), roughness: 1, sheen: 0.5, sheenRoughness: 0.9, sheenColor: new THREE.Color(0xc04030),
    bumpMap: makeFeltTexture(1.4), bumpScale: 4, envMapIntensity: 0.3, specularIntensity: 0.05,
  });
  // cone: band top to tip, a soft bulge, gentle creases and a lean, stitched seam down the front (u = 0)
  const H = 2.6, R = 0.74;
  const pts = [];
  for (let i = 0; i <= 32; i++) {
    const t = i / 32;
    pts.push(new THREE.Vector2(R * Math.pow(1 - t, 0.9) * (1 + 0.08 * Math.sin(t * Math.PI)) + 0.002, 0.45 + t * H));
  }
  const cone = new THREE.LatheGeometry(pts, 128);
  const p = cone.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const t = (y - 0.45) / H;
    const a = Math.atan2(x, z); // 0 faces the camera
    const crease = 1 + 0.035 * Math.sin(a * 3 + t * 4) * Math.sin(t * Math.PI) + 0.02 * Math.sin(a * 7 - t * 9) * t;
    const seam = 1 - 0.045 * Math.exp(-Math.pow(a * 10, 2)); // the seam pinches in a little
    const k = crease * seam;
    p.setX(i, x * k - t * t * 0.22);
    p.setZ(i, z * k + t * t * 0.05);
    p.setY(i, y - t * t * 0.06);
  }
  cone.computeVertexNormals();
  group.add(new THREE.Mesh(cone, felt));
  addFur(group, cone, { layers: 8, length: 0.04, scale: [70, 50], color: 0xb02a20, base: null });

  // fluffy band and pom-pom with shell fur
  const band = new THREE.LatheGeometry(V([
    [0.6, -0.12], [0.78, -0.1], [0.84, 0.04], [0.86, 0.28], [0.84, 0.52], [0.78, 0.62], [0.62, 0.64],
  ]), 96);
  addFur(group, band, { layers: 14, length: 0.09, scale: [20, 4] });
  const pom = new THREE.SphereGeometry(0.32, 48, 32);
  pom.translate(-0.22, 0.45 + H + 0.08, 0.05);
  addFur(group, pom, { layers: 14, length: 0.1, scale: [10, 6] });
  return group;
}

// shell texturing: stacked copies pushed out along the normals, each cut by a strand mask
function addFur(group, geo, { layers, length, scale, color = 0xfbf8f3, base = 0xd9d4cc }) {
  const strands = makeStrandTexture();
  strands.repeat.set(...scale);
  geo.computeVertexNormals();
  if (base !== null) group.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: base, roughness: 1, envMapIntensity: 0.8 })));
  for (let i = 1; i <= layers; i++) {
    const f = i / layers;
    const m = new THREE.MeshStandardMaterial({
      color: new THREE.Color(color).multiplyScalar(0.8 + 0.2 * f), roughness: 1, envMapIntensity: 0.9,
      alphaMap: strands, alphaTest: 0.15 + f * 0.75, side: THREE.DoubleSide,
    });
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>',
        `vec3 transformed = position + normal * ${(length * f).toFixed(4)} + vec3(0.0, ${(-length * f * f * 0.35).toFixed(4)}, 0.0);`);
    };
    m.customProgramCacheKey = () => `fur${length}-${i}`;
    group.add(new THREE.Mesh(geo, m));
  }
}

function makeStrandTexture() {
  const S = 256, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const img = g.createImageData(S, S);
  for (let i = 0; i < S * S; i++) {
    const v = Math.random() < 0.55 ? Math.pow(Math.random(), 0.5) * 255 : 0;
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  return t;
}

// red felt: mottled, with a darker stitched seam at u = 0 (which faces front)
function makeFeltColorTexture() {
  const W = 1024, H = 512, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#b81d16'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 900; i++) {
    const x = Math.random() * W, y = Math.random() * H, r = 8 + Math.random() * 30;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, Math.random() > 0.5 ? 'rgba(220,60,44,0.18)' : 'rgba(110,8,6,0.18)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (const x0 of [0, W]) { // seam crease and stitches
    const gr = g.createLinearGradient(x0 - 14, 0, x0 + 14, 0);
    gr.addColorStop(0, 'rgba(80,4,4,0)'); gr.addColorStop(0.5, 'rgba(80,4,4,0.55)'); gr.addColorStop(1, 'rgba(80,4,4,0)');
    g.fillStyle = gr; g.fillRect(x0 - 14, 0, 28, H);
    g.strokeStyle = 'rgba(255,215,200,0.55)'; g.lineWidth = 2;
    for (let y = 6; y < H; y += 14) { g.beginPath(); g.moveTo(x0 - 6, y); g.lineTo(x0 + 6, y + 6); g.stroke(); }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeFeltTexture(rep = 3) {
  const S = 512, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = '#808080'; g.fillRect(0, 0, S, S);
  g.lineCap = 'round';
  for (let i = 0; i < 9000; i++) { // matted fibers
    const x = Math.random() * S, y = Math.random() * S, a = Math.random() * Math.PI, l = 3 + Math.random() * 9;
    g.strokeStyle = `rgba(${Math.random() > 0.5 ? '255,255,255' : '0,0,0'},${0.06 + Math.random() * 0.1})`;
    g.lineWidth = 0.6 + Math.random();
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rep, rep);
  return t;
}

// pulpy red-orange sauce: soft mottling, darker and brighter clouds, pale seed flecks and dark specks
function makePulpTexture() {
  const W = 1024, H = 1024, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#bb4114'; g.fillRect(0, 0, W, H);
  const blob = (x, y, r, col) => {
    for (const dx of [-W, 0, W]) for (const dy of [-H, 0, H]) {
      const cx = x + dx, cy = y + dy;
      if (cx + r < 0 || cx - r > W || cy + r < 0 || cy - r > H) continue;
      const gr = g.createRadialGradient(cx, cy, 0, cx, cy, r);
      gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
  };
  for (let i = 0; i < 160; i++) blob(Math.random() * W, Math.random() * H, 60 + Math.random() * 160, Math.random() > 0.5 ? 'rgba(150,42,6,0.1)' : 'rgba(226,104,26,0.1)');
  for (let i = 0; i < 2600; i++) blob(Math.random() * W, Math.random() * H, 3 + Math.random() * 9, Math.random() > 0.45 ? 'rgba(232,112,34,0.28)' : 'rgba(140,38,6,0.22)');
  // fine pulp grain
  const img = g.getImageData(0, 0, W, H), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * 22;
    d[i] = Math.max(0, Math.min(255, d[i] + n)); d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n * 0.55)); d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n * 0.2));
  }
  g.putImageData(img, 0, 0);
  for (let i = 0; i < 1400; i++) { // seed flecks and pepper bits
    const pale = Math.random() > 0.35;
    g.fillStyle = pale ? `rgba(255,${170 + Math.random() * 50},${110 + Math.random() * 60},${0.2 + Math.random() * 0.3})` : `rgba(110,24,8,${0.2 + Math.random() * 0.3})`;
    const w = 0.6 + Math.random() * 1.4;
    g.beginPath(); g.ellipse(Math.random() * W, Math.random() * H, w, w * (0.4 + Math.random() * 0.6), Math.random() * 3, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 3.5);
  t.anisotropy = 4;
  return t;
}

// the room the glass reflects: one tall window softbox upper left, a thin strip on the right,
// a soft ceiling, the warm beige wall and the grey counter
function makeStudio() {
  const room = new THREE.Scene();
  room.add(new THREE.Mesh(new THREE.SphereGeometry(30, 32, 16),
    new THREE.MeshBasicMaterial({ color: 0x3a332e, side: THREE.BackSide })));
  const panel = (w, h, color, k, pos, look) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(...pos); m.lookAt(...look); room.add(m);
  };
  panel(6, 18, 0xfff6ea, 6, [-9, 5, 8], [0, 3, 0]);      // the window, left front
  panel(2, 16, 0xfff6ea, 4, [-12, 5, -2], [0, 3, 0]);     // its edge, wrapping round the left
  panel(1.4, 16, 0xffffff, 2.5, [10, 4, 6], [0, 3, 0]);   // thin strip on the right
  panel(14, 6, 0xfff0e0, 1.6, [0, 17, 2], [0, 0, 0]);     // soft ceiling
  panel(40, 40, 0x8a837c, 0.7, [0, -4, 0], [0, 0, 0]);    // grey counter
  panel(30, 14, 0xeadccb, 1.0, [0, 5, -14], [0, 3, 0]);   // beige wall behind
  panel(30, 14, 0xeadccb, 0.55, [0, 5, 18], [0, 3, 0]);   // the room behind the camera
  return room;
}

function makePaperTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const img = g.createImageData(256, 256);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 128 + (Math.random() - 0.5) * 60;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(6, 6);
  return t;
}

function makeShadowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(128, 128, 4, 128, 128, 128);
  grad.addColorStop(0, 'rgba(70,24,6,0.55)');
  grad.addColorStop(0.3, 'rgba(70,24,6,0.32)');
  grad.addColorStop(0.6, 'rgba(70,24,6,0.1)');
  grad.addColorStop(1, 'rgba(70,24,6,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
