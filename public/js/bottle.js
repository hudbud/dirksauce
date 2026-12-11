// Dirk's 3D bottles, traced from the product render: the 5 fl oz woozy with a red screw cap and the
// 2 fl oz dropper. Lit like the render: one big soft window from the upper left, warm room, soft fill.
// The label wraps around either bottle; holiday puts a felt Santa hat on.
import * as THREE from 'three';
import { drawSticker } from './sticker.js';

export async function createBottle(container, { labels, label: startLabel = 'main' }) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 0.92;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(makeStudio(), 0.02).texture;

  const camera = new THREE.PerspectiveCamera(20, 1, 0.1, 200);

  // a soft key from the upper left (the window in the render) and a faint warm fill from the right
  const key = new THREE.DirectionalLight(0xfff4e8, 1.25);
  key.position.set(-6, 7, 6);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xffd9b8, 0.35);
  fill.position.set(6, 2, 3);
  scene.add(fill);

  const BASE_Y = 0;
  const root = new THREE.Group(); // floats / tilts
  const spin = new THREE.Group(); // user + auto rotation
  root.add(spin);
  scene.add(root);
  root.position.y = BASE_Y;

  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  // Units: the 5 oz body radius = 1 (about 0.95"). Profiles are traced from the product render.
  const V = (pts) => pts.map(([x, y]) => new THREE.Vector2(x, y));
  const speckle = makeSpeckleTexture();
  // Sauce seen through glass: the glass is the clearcoat, the sauce is the saturated body underneath.
  const filledMat = new THREE.MeshPhysicalMaterial({
    color: 0xa8340a, map: speckle, roughness: 0.5, metalness: 0,
    clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 0.9,
    emissive: 0x7a1c00, emissiveMap: speckle, emissiveIntensity: 0.3, // light glowing through the sauce
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x6e4232, roughness: 0.06, transparent: true, opacity: 0.5,
    clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.6, depthWrite: false,
  });

  // two skins: the main orange/tan label and the Christmas-run label
  const texLoader = new THREE.TextureLoader();
  const texCache = {};
  const loadLabel = (kind) => (texCache[kind] ||= texLoader.loadAsync(labels[kind]).then((t) => {
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = maxAniso;
    return t;
  }));
  const labelTex = await loadLabel(startLabel);
  // uncoated paper label: matte with a faint grain, printed colors kept as printed
  const labelMat = new THREE.MeshStandardMaterial({
    map: labelTex, color: 0xa89884, alphaTest: 0.5, roughness: 0.8, envMapIntensity: 0.22,
    bumpMap: makePaperTexture(), bumpScale: 0.6, toneMapped: false,
  });

  function addLabel(group, radius, height, bottom) {
    const theta = height / radius; // square art → arc length == height
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, height, 160, 1, true, -theta / 2, theta), labelMat);
    mesh.position.y = bottom + height / 2;
    group.add(mesh);
  }
  // clear glass heel at the bottom, where the sauce stops above the thick base
  function addHeel(group, r, h) {
    group.add(new THREE.Mesh(new THREE.LatheGeometry(V([
      [0, 0.02], [r * 0.82, 0], [r * 0.97, 0.03], [r, 0.09], [r, h], [0, h],
    ]), 96), glassMat));
  }

  // ---------- 5 fl oz woozy ----------
  const woozy = new THREE.Group();
  const HEEL = 0.22;
  addHeel(woozy, 1.0, HEEL);
  woozy.add(new THREE.Mesh(new THREE.LatheGeometry(V([
    [0, HEEL], [0.995, HEEL], [1.0, HEEL + 0.03], [1.0, 4.23],
    [0.993, 4.36], [0.966, 4.5], [0.914, 4.64], [0.846, 4.78], [0.75, 4.91],
    [0.655, 5.05], [0.595, 5.19], [0.565, 5.33], [0.545, 5.46], [0.538, 5.74],
    [0.542, 6.1], [0.54, 6.72], [0.6, 6.76], [0.6, 6.84], [0.55, 6.86], [0, 6.86],
  ]), 128), filledMat));
  // ribbed red screw cap
  const capRibs = makeRibTexture();
  capRibs.wrapS = capRibs.wrapT = THREE.RepeatWrapping;
  capRibs.repeat.set(72, 1);
  woozy.add(new THREE.Mesh(new THREE.LatheGeometry(V([
    [0.56, 6.84], [0.585, 6.85], [0.585, 7.5], [0.575, 7.56], [0.55, 7.6], [0.5, 7.62], [0, 7.62],
  ]), 128), new THREE.MeshPhysicalMaterial({
    color: 0xb80604, roughness: 0.45, clearcoat: 0.35, clearcoatRoughness: 0.3, envMapIntensity: 0.18,
    bumpMap: capRibs, bumpScale: 1.4,
  })));
  addLabel(woozy, 1.006, 3.23, 0.74);

  // batch sticker on the back
  const stickerCanvas = document.createElement('canvas');
  stickerCanvas.width = stickerCanvas.height = 512;
  const stickerTex = new THREE.CanvasTexture(stickerCanvas);
  stickerTex.colorSpace = THREE.SRGBColorSpace;
  stickerTex.anisotropy = maxAniso;
  const ST = 1.2;
  const sticker = new THREE.Mesh(
    new THREE.CylinderGeometry(1.01, 1.01, ST, 64, 1, true, Math.PI - ST / 2 / 1.01, ST / 1.01),
    new THREE.MeshStandardMaterial({ map: stickerTex, transparent: true, alphaTest: 0.4, roughness: 0.6 })
  );
  sticker.position.y = 2.35;
  woozy.add(sticker);

  // ---------- 2 fl oz Boston round dropper ----------
  const dropper = new THREE.Group();
  addHeel(dropper, 0.857, HEEL);
  dropper.add(new THREE.Mesh(new THREE.LatheGeometry(V([
    [0, HEEL], [0.852, HEEL], [0.857, HEEL + 0.03], [0.857, 2.31],
    [0.846, 2.59], [0.834, 2.72], [0.784, 2.86], [0.69, 3.0], [0.514, 3.13],
    [0.42, 3.22], [0.402, 3.3], [0.4, 3.48], [0, 3.48],
  ]), 128), filledMat));
  const collarRibs = makeRibTexture();
  collarRibs.wrapS = collarRibs.wrapT = THREE.RepeatWrapping;
  collarRibs.repeat.set(60, 1);
  dropper.add(new THREE.Mesh(new THREE.LatheGeometry(V([
    [0.4, 3.42], [0.5, 3.44], [0.51, 3.5], [0.5, 4.12], [0.47, 4.17], [0.3, 4.2], [0, 4.2],
  ]), 128), new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.55, bumpMap: collarRibs, bumpScale: 1.6 })));
  dropper.add(new THREE.Mesh(new THREE.LatheGeometry(V([
    [0.29, 4.18], [0.28, 4.26], [0.25, 4.32], [0.247, 4.6], [0.243, 4.85],
    [0.205, 4.95], [0.164, 5.0], [0.08, 5.03], [0, 5.04],
  ]), 96), new THREE.MeshPhysicalMaterial({ color: 0x0a0a0a, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08 })));
  addLabel(dropper, 0.862, 1.93, 0.53);
  dropper.visible = false;

  spin.add(woozy, dropper);
  const MODELS = {
    // capTop: where the hat band lands; top: highest point bare; view: how much height to frame
    woozy: { group: woozy, capTop: 7.0, top: 7.62, hatScale: 1, view: 9.6 },
    dropper: { group: dropper, capTop: 4.1, top: 5.04, hatScale: 0.8, view: 7.4 },
  };
  let model = MODELS.woozy;

  // ---------- holiday Santa hat (the felt ones from the photos) ----------
  const hat = makeSantaHat();
  hat.position.y = model.capTop;
  hat.visible = false;
  spin.add(hat);

  // ---------- Dirk's halo (gold, from the label) ----------
  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(0.62, 0.065, 20, 96),
    new THREE.MeshStandardMaterial({ color: 0xffc21a, emissive: 0xffa800, emissiveIntensity: 0.55, roughness: 0.3, metalness: 0.35 })
  );
  halo.rotation.x = Math.PI / 2 - 0.22;
  halo.rotation.y = -0.1;
  const HAT_H = 2.55; // band bottom to pom-pom top
  const haloTarget = () => (hatWanted ? model.capTop + HAT_H * model.hatScale + 0.35 : model.top + 0.55);
  let hatWanted = false;
  let haloY = model.capTop + 0.75;
  halo.position.y = haloY;
  root.add(halo); // on root so it doesn't spin with the bottle

  // ---------- contact shadow ----------
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(5.4, 3.6),
    new THREE.MeshBasicMaterial({ map: makeShadowTexture(), transparent: true, depthWrite: false, opacity: 0.5 })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0.45, -0.01, -0.2);
  root.add(shadow);

  // ---------- sizing ----------
  function resize() {
    const w = container.clientWidth || 1;
    const h = container.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    frame(viewH);
  }
  // frame the bottle (plus hat and halo) from its base up; eases when the bottle or hat changes
  let viewH = 9.6;
  function frame(h) {
    const vFov = THREE.MathUtils.degToRad(camera.fov);
    let dist = h / 2 / Math.tan(vFov / 2);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect);
    dist = Math.max(dist, 3.4 / 2 / Math.tan(hFov / 2));
    const cy = BASE_Y - 0.45 + h / 2;
    camera.position.set(0, cy + 0.35, dist);
    camera.lookAt(0, cy, 0);
  }
  new ResizeObserver(resize).observe(container);
  resize();

  // ---------- interaction ----------
  let rot = -0.35, vel = 0, dragging = false, lastX = 0, lastT = 0, idleFor = 0;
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

  // ---------- hat physics ----------
  let hatY = model.capTop, hatVy = 0, squash = 0, hatLeaving = false;
  function setHat(on) {
    if (on === hatWanted) return;
    hatWanted = on;
    if (on) {
      hat.visible = true; hatLeaving = false;
      hatY = model.capTop + 7; hatVy = 0;
    } else if (hat.visible) {
      hatLeaving = true; hatVy = 9;
    }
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
    const tex = await loadLabel(kind);
    if (kind !== labelKind) return; // a newer pick won
    labelMat.map = tex;
    labelMat.needsUpdate = true;
    paintHalo(kind);
  }

  // swap bottles with a little pop
  let pop = 1;
  function setModel(name) {
    const next = MODELS[name];
    if (!next || next === model) return;
    model.group.visible = false;
    model = next;
    model.group.visible = true;
    pop = 0;
    if (hat.visible && !hatLeaving) { hatY = Math.max(hatY, model.capTop); hatVy = 0; }
  }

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

  renderer.setAnimationLoop(() => {
    timer.update();
    const dt = Math.min(timer.getDelta(), 0.05);
    const t = timer.getElapsed();
    if (!visible) return;

    if (!dragging) {
      idleFor += dt;
      vel *= Math.pow(0.04, dt); // inertia
      const auto = reduceMotion ? 0 : 0.32 * Math.min(1, idleFor / 1.5);
      rot += (vel + auto) * dt;
    }
    spin.rotation.y = rot;
    const wantH = model.view + (hatWanted ? HAT_H * model.hatScale * 0.62 : 0);
    if (Math.abs(wantH - viewH) > 0.002) { viewH += (wantH - viewH) * Math.min(1, dt * 3); frame(viewH); }
    if (pop < 1) {
      pop = Math.min(1, pop + dt * 3.2);
      const e = 1 + Math.sin(pop * Math.PI) * 0.08 * (1 - pop) - (1 - pop) * 0.12;
      model.group.scale.setScalar(e);
    }
    if (!reduceMotion) {
      root.rotation.z = Math.sin(t * 0.7) * 0.035;
      root.position.y = BASE_Y + Math.sin(t * 1.1) * 0.08;
    }

    if (hat.visible) {
      if (hatLeaving) {
        hatVy += 14 * dt; hatY += hatVy * dt;
        hat.rotation.z += dt * 2.5;
        if (hatY > 20) { hat.visible = false; hatLeaving = false; hat.rotation.z = 0; }
      } else {
        hatVy -= 38 * dt; hatY += hatVy * dt;
        if (hatY < model.capTop) {
          hatY = model.capTop;
          if (Math.abs(hatVy) > 1.2) { squash = Math.min(0.35, Math.abs(hatVy) * 0.02); hatVy = -hatVy * 0.32; }
          else hatVy = 0;
        }
        squash *= Math.pow(0.002, dt);
        hat.rotation.z = -0.12 + Math.sin(t * 2) * 0.015;
      }
      hat.position.y = hatY;
      const k = model.hatScale;
      hat.scale.set(k * (1 + squash), k * (1 - squash), k * (1 + squash));
    }

    // halo floats above the cap, or above the Santa hat when it's on
    haloY += (haloTarget() - haloY) * Math.min(1, dt * 4);
    halo.position.y = haloY + (reduceMotion ? 0 : Math.sin(t * 1.8) * 0.06);
    halo.rotation.z = reduceMotion ? 0 : Math.sin(t * 0.9) * 0.08;

    renderer.render(scene, camera);
  });

  return { setHat, setSticker, setLabel, setModel, nudge: (v = 6) => { vel += v; idleFor = 0; } };
}

// ---------------------------------------------------------------------------

function makeSantaHat() {
  // felt cone with a fuzzy white band and pom-pom; band sits at y=0, tip leans over a little
  const group = new THREE.Group();
  const fuzz = (geo, amt) => {
    const p = geo.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const n = Math.sin(v.x * 53.1 + v.y * 19.7) * Math.cos(v.z * 47.3 - v.y * 31.9) + (Math.random() - 0.5);
      p.setXYZ(i, v.x * (1 + n * amt), v.y + n * amt * 0.3, v.z * (1 + n * amt));
    }
    geo.computeVertexNormals();
    return geo;
  };
  const fur = new THREE.MeshStandardMaterial({ color: 0xfbf8f2, roughness: 1 });
  const felt = new THREE.MeshPhysicalMaterial({ color: 0xb8121a, roughness: 1, sheen: 0.8, sheenRoughness: 0.7, sheenColor: new THREE.Color(0xff5a48) });

  const band = new THREE.LatheGeometry([
    [0.56, -0.12], [0.7, -0.1], [0.74, 0.05], [0.74, 0.36], [0.7, 0.48], [0.58, 0.5],
  ].map(([x, y]) => new THREE.Vector2(x, y)), 72);
  group.add(new THREE.Mesh(fuzz(band, 0.03), fur));

  // cone, then bend it so the tip flops to one side
  const H = 2.0;
  const cone = new THREE.LatheGeometry([
    [0.64, 0.4], [0.62, 0.75], [0.53, 1.15], [0.4, 1.6], [0.25, 2.0], [0.11, 2.25], [0, H + 0.4],
  ].map(([x, y]) => new THREE.Vector2(x, y)), 64, 0, Math.PI * 2);
  const p = cone.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), t = Math.max(0, (y - 0.4) / H);
    p.setX(i, p.getX(i) + t * t * 0.5);
    p.setY(i, y - t * t * 0.15);
  }
  cone.computeVertexNormals();
  group.add(new THREE.Mesh(cone, felt));

  const pom = new THREE.Mesh(fuzz(new THREE.IcosahedronGeometry(0.22, 4), 0.09), fur);
  pom.position.set(0.5, H + 0.4 - 0.15 + 0.04, 0);
  group.add(pom);
  return group;
}

function makeSpeckleTexture() {
  // pulpy sauce: soft mottling plus tiny pale seed flecks, near white so it only modulates the color
  const S = 512, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = '#e8e0dc'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 700; i++) {
    const x = Math.random() * S, y = Math.random() * S, r = 6 + Math.random() * 22;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    const light = Math.random() > 0.5;
    grad.addColorStop(0, light ? 'rgba(255,250,240,0.22)' : 'rgba(150,110,100,0.16)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = Math.random() > 0.3 ? 'rgba(255,236,200,0.75)' : 'rgba(120,60,40,0.55)';
    const w = 0.6 + Math.random() * 1.4;
    g.fillRect(Math.random() * S, Math.random() * S, w, w * (0.6 + Math.random()));
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(4, 4);
  return t;
}

function makeRibTexture() {
  const c = document.createElement('canvas');
  c.width = 32; c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 32, 0);
  grad.addColorStop(0, '#7a7a7a');
  grad.addColorStop(0.5, '#ffffff');
  grad.addColorStop(1, '#7a7a7a');
  g.fillStyle = grad; g.fillRect(0, 0, 32, 64);
  // little knit "v" stitches
  g.globalAlpha = 0.25; g.strokeStyle = '#000'; g.lineWidth = 2;
  for (let y = 0; y < 64; y += 8) { g.beginPath(); g.moveTo(4, y); g.lineTo(16, y + 6); g.lineTo(28, y); g.stroke(); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeStudio() {
  // a warm room with one big window softbox (upper left), a thin strip on the right, and a warm floor bounce
  const room = new THREE.Scene();
  const walls = new THREE.Mesh(new THREE.SphereGeometry(30, 32, 16),
    new THREE.MeshBasicMaterial({ color: 0x5a4a40, side: THREE.BackSide }));
  room.add(walls);
  const panel = (w, h, color, k, pos, look) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(...pos); m.lookAt(...look); room.add(m);
  };
  panel(6, 16, 0xfff3e6, 26, [-9, 5, 11], [0, 3, 0]);    // the window
  panel(1.0, 14, 0xffffff, 14, [11, 4, 7], [0, 3, 0]);   // thin strip highlight on the right
  panel(16, 6, 0xfff0e0, 1.4, [0, 16, 2], [0, 0, 0]);    // soft ceiling
  panel(30, 30, 0x9a8a80, 0.9, [0, -6, 0], [0, 0, 0]);   // grey counter bounce
  panel(18, 10, 0xf3e3d3, 1.1, [0, 5, -14], [0, 3, 0]);  // beige wall behind
  return room;
}

function makePaperTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const img = g.createImageData(256, 256);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 128 + (Math.random() - 0.5) * 70;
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
  const grad = g.createRadialGradient(128, 128, 10, 128, 128, 128);
  grad.addColorStop(0, 'rgba(60,10,0,0.85)');
  grad.addColorStop(0.35, 'rgba(60,10,0,0.35)');
  grad.addColorStop(1, 'rgba(60,10,0,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

