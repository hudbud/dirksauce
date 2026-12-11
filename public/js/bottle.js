// Dirk's 3D bottles, measured off real ones: the 5 fl oz woozy (red shrink seal, batch sticker on the back)
// and the 2 fl oz dropper. The label wraps around either; holiday puts a felt Santa hat on.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/RoomEnvironment.js';
import { drawSticker } from './sticker.js';

export async function createBottle(container, { labels, label: startLabel = 'main' }) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 100);

  const key = new THREE.DirectionalLight(0xffffff, 1.6);
  key.position.set(4, 8, 6);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xfff3c4, 1.2);
  rim.position.set(-6, 4, -4);
  scene.add(rim);

  const BASE_Y = 0;
  const root = new THREE.Group(); // floats / tilts
  const spin = new THREE.Group(); // user + auto rotation
  root.add(spin);
  scene.add(root);
  root.position.y = BASE_Y;

  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  // Units are inches (the woozy is ~2" across), measured off tape-measure photos of real bottles.
  const V = (pts) => pts.map(([x, y]) => new THREE.Vector2(x, y));
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, metalness: 0, roughness: 0.05, transmission: 1,
    thickness: 0.3, ior: 1.5, envMapIntensity: 1.25, specularIntensity: 1,
    clearcoat: 1, clearcoatRoughness: 0.04,
  });
  const sauceMat = new THREE.MeshPhysicalMaterial({
    color: 0x7a260c, map: makeSpeckleTexture(), roughness: 0.42, clearcoat: 0.35,
    sheen: 0.4, sheenColor: new THREE.Color(0xd8642a),
  });
  const fleckMat = new THREE.MeshBasicMaterial({ color: 0x4a1606 });
  const sealMat = new THREE.MeshPhysicalMaterial({
    color: 0x7c1020, roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.3, // wine-red capsule, like the real batches
    bumpMap: makeWrinkleTexture(), bumpScale: 1.2,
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
  // paper label: matte, and skip the tone curve so the printed colors stay as printed
  const labelMat = new THREE.MeshStandardMaterial({ map: labelTex, alphaTest: 0.5, roughness: 0.62, envMapIntensity: 0.55, toneMapped: false });

  function addFlecks(group, y0, y1, r) {
    const geo = new THREE.IcosahedronGeometry(0.016, 0);
    const flecks = new THREE.InstancedMesh(geo, fleckMat, 120);
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < 120; i++) {
      const a = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random()) * r;
      m4.makeTranslation(Math.cos(a) * rr, y0 + Math.random() * (y1 - y0), Math.sin(a) * rr);
      flecks.setMatrixAt(i, m4);
    }
    group.add(flecks);
  }
  function addLabel(group, radius, height, bottom) {
    const theta = height / radius; // square art → arc length == height
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, height, 160, 1, true, -theta / 2, theta), labelMat);
    mesh.position.y = bottom + height / 2;
    group.add(mesh);
  }

  // ---------- 5 fl oz woozy: 6.6" tall, 2" across, long tapering neck, red shrink seal ----------
  const woozy = new THREE.Group();
  woozy.add(new THREE.Mesh(new THREE.LatheGeometry(V([
    [0, 0.05], [0.8, 0], [0.95, 0.03], [1.0, 0.15], [1.0, 3.45],
    [0.97, 3.65], [0.9, 3.85], [0.8, 4.05], [0.7, 4.3], [0.6, 4.6],
    [0.53, 4.9], [0.5, 5.2], [0.49, 5.5], [0.49, 5.85],
  ]), 96), glassMat));
  woozy.add(new THREE.Mesh(new THREE.LatheGeometry(V([
    [0, 0.1], [0.9, 0.1], [0.95, 0.2], [0.95, 3.45], [0.92, 3.65],
    [0.85, 3.85], [0.75, 4.05], [0.65, 4.3], [0.57, 4.55], [0, 4.55],
  ]), 64), sauceMat));
  addFlecks(woozy, 4.55, 4.75, 0.5);
  woozy.add(new THREE.Mesh(new THREE.LatheGeometry(V([
    [0.545, 4.86], [0.565, 4.92], [0.545, 5.05], [0.515, 5.3], [0.51, 5.75],
    [0.53, 5.8], [0.55, 5.86], [0.55, 6.48], [0.52, 6.55], [0, 6.55],
  ]), 96), sealMat));
  // the capsule's metallic top disk
  const disk = new THREE.Mesh(new THREE.CircleGeometry(0.5, 48),
    new THREE.MeshStandardMaterial({ color: 0xc9966c, metalness: 0.7, roughness: 0.32 }));
  disk.rotation.x = -Math.PI / 2;
  disk.position.y = 6.553;
  woozy.add(disk);
  addLabel(woozy, 1.012, 3.0, 0.38); // the 3" × 3" big-bottle label

  // batch sticker on the back of the woozy
  const stickerCanvas = document.createElement('canvas');
  stickerCanvas.width = stickerCanvas.height = 512;
  const stickerTex = new THREE.CanvasTexture(stickerCanvas);
  stickerTex.colorSpace = THREE.SRGBColorSpace;
  stickerTex.anisotropy = maxAniso;
  const ST = 1.2;
  const sticker = new THREE.Mesh(
    new THREE.CylinderGeometry(1.016, 1.016, ST, 64, 1, true, Math.PI - ST / 2 / 1.016, ST / 1.016),
    new THREE.MeshStandardMaterial({ map: stickerTex, transparent: true, alphaTest: 0.4, roughness: 0.5 })
  );
  sticker.position.y = 1.95;
  woozy.add(sticker);

  // ---------- 2 fl oz Boston round with a black dropper: ~1.6" across ----------
  const dropper = new THREE.Group();
  dropper.add(new THREE.Mesh(new THREE.LatheGeometry(V([
    [0, 0.05], [0.65, 0], [0.76, 0.03], [0.8, 0.13], [0.8, 2.68],
    [0.78, 2.86], [0.72, 3.0], [0.6, 3.11], [0.47, 3.18], [0.42, 3.24], [0.41, 3.34],
  ]), 96), glassMat));
  dropper.add(new THREE.Mesh(new THREE.LatheGeometry(V([
    [0, 0.09], [0.72, 0.09], [0.76, 0.16], [0.76, 2.68], [0.74, 2.85], [0.68, 2.97], [0.56, 3.06], [0, 3.06],
  ]), 64), sauceMat));
  addFlecks(dropper, 3.0, 3.2, 0.38);
  const ribs = makeRibTexture();
  ribs.wrapS = ribs.wrapT = THREE.RepeatWrapping;
  ribs.repeat.set(56, 1);
  dropper.add(new THREE.Mesh(new THREE.LatheGeometry(V([
    [0.415, 3.22], [0.47, 3.24], [0.47, 3.9], [0.45, 3.95], [0.26, 3.97], [0, 3.97],
  ]), 96), new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.5, bumpMap: ribs, bumpScale: 2 })));
  dropper.add(new THREE.Mesh(new THREE.LatheGeometry(V([
    [0.245, 3.95], [0.25, 4.1], [0.24, 4.32], [0.21, 4.5], [0.13, 4.61], [0, 4.64],
  ]), 64), new THREE.MeshPhysicalMaterial({ color: 0x0c0c0c, roughness: 0.25, clearcoat: 0.8 })));
  addLabel(dropper, 0.812, 2.0, 0.3);
  dropper.visible = false;

  spin.add(woozy, dropper);
  const MODELS = {
    // capTop: where the hat band lands; top: highest point bare; view: how much height to frame
    woozy: { group: woozy, capTop: 6.5, top: 6.55, hatScale: 1, view: 8.9 },
    dropper: { group: dropper, capTop: 3.9, top: 4.64, hatScale: 0.82, view: 7.0 },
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
    new THREE.PlaneGeometry(4.2, 4.2),
    new THREE.MeshBasicMaterial({ map: makeShadowTexture(), transparent: true, depthWrite: false, opacity: 0.55 })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -0.01;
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
  let viewH = 8.9;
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
  // the pepper flecks you can see through the glass
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = Math.random() > 0.35 ? 'rgba(255,214,170,0.9)' : 'rgba(90,30,10,0.7)';
    const r = 0.4 + Math.random() * 1.1;
    g.beginPath(); g.arc(Math.random() * 256, Math.random() * 256, r, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 3);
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

function makeWrinkleTexture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#808080'; g.fillRect(0, 0, 512, 128);
  for (let i = 0; i < 60; i++) {
    const x = Math.random() * 512;
    g.strokeStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.35)';
    g.lineWidth = 1 + Math.random() * 3;
    g.beginPath(); g.moveTo(x, 0);
    g.bezierCurveTo(x + 8, 40, x - 8, 80, x + 4, 128);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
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

