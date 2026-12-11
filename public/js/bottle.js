// Dirk's 3D bottle — a 5 fl oz woozy with the real label wrapped around it,
// a red shrink-sealed cap, a batch sticker on the back and (holiday only) a knit beanie.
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

  const root = new THREE.Group(); // floats / tilts
  const spin = new THREE.Group(); // user + auto rotation
  root.add(spin);
  scene.add(root);
  root.position.y = -4.9;

  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  // ---------- glass ----------
  const glassProfile = [
    [0, 0], [0.82, 0], [0.96, 0.04], [1.0, 0.18], [1.0, 4.6],
    [0.98, 4.85], [0.9, 5.12], [0.72, 5.42], [0.55, 5.72], [0.44, 6.02],
    [0.405, 6.3], [0.4, 6.6], [0.4, 8.3],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const glass = new THREE.Mesh(
    new THREE.LatheGeometry(glassProfile, 96),
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff, metalness: 0, roughness: 0.04, transmission: 1,
      thickness: 0.35, ior: 1.5, envMapIntensity: 1.3, specularIntensity: 1,
      clearcoat: 1, clearcoatRoughness: 0.03,
    })
  );
  spin.add(glass);

  // ---------- sauce ----------
  const sauceProfile = [
    [0, 0.08], [0.9, 0.08], [0.95, 0.2], [0.95, 4.6], [0.93, 4.85],
    [0.85, 5.1], [0.68, 5.4], [0.51, 5.7], [0.39, 6.0], [0.36, 6.15], [0, 6.15],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const sauce = new THREE.Mesh(
    new THREE.LatheGeometry(sauceProfile, 64),
    new THREE.MeshPhysicalMaterial({ color: 0x4d1205, roughness: 0.28, clearcoat: 0.6, sheen: 0.5, sheenColor: new THREE.Color(0xa8360f) })
  );
  spin.add(sauce);

  // flecks of pepper floating in the neck (the foamy speckled bit in the photos)
  const fleckGeo = new THREE.IcosahedronGeometry(0.018, 0);
  const fleckMat = new THREE.MeshBasicMaterial({ color: 0x3a1206 });
  const flecks = new THREE.InstancedMesh(fleckGeo, fleckMat, 140);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < 140; i++) {
    const y = 6.15 + Math.random() * 0.45;
    const r = Math.random() * 0.34;
    const a = Math.random() * Math.PI * 2;
    m4.makeTranslation(Math.cos(a) * r, y, Math.sin(a) * r);
    flecks.setMatrixAt(i, m4);
  }
  spin.add(flecks);

  // ---------- red shrink seal + cap ----------
  const sealTex = makeWrinkleTexture();
  const sealProfile = [
    [0.401, 6.45], [0.43, 6.5], [0.43, 8.1], [0.445, 8.18], [0.5, 8.22],
    [0.52, 8.3], [0.52, 8.42], [0.505, 8.46], [0.52, 8.5], [0.52, 9.02],
    [0.49, 9.08], [0, 9.08],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const seal = new THREE.Mesh(
    new THREE.LatheGeometry(sealProfile, 96),
    new THREE.MeshPhysicalMaterial({
      color: 0xe0140c, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.1,
      bumpMap: sealTex, bumpScale: 1.2,
    })
  );
  spin.add(seal);

  // ---------- label ----------
  // two skins: the main orange/tan label and the Christmas-run label
  const texLoader = new THREE.TextureLoader();
  const texCache = {};
  const loadLabel = (kind) => (texCache[kind] ||= texLoader.loadAsync(labels[kind]).then((t) => {
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = maxAniso;
    return t;
  }));
  const labelTex = await loadLabel(startLabel);
  const LABEL_H = 3.9;
  const LABEL_THETA = LABEL_H / 1.012; // square art → arc length == height
  const label = new THREE.Mesh(
    new THREE.CylinderGeometry(1.012, 1.012, LABEL_H, 160, 1, true, -LABEL_THETA / 2, LABEL_THETA),
    new THREE.MeshPhysicalMaterial({ map: labelTex, alphaTest: 0.5, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.3 })
  );
  label.position.y = 0.42 + LABEL_H / 2;
  spin.add(label);

  // ---------- batch sticker (back of the bottle) ----------
  const stickerCanvas = document.createElement('canvas');
  stickerCanvas.width = stickerCanvas.height = 512;
  const stickerTex = new THREE.CanvasTexture(stickerCanvas);
  stickerTex.colorSpace = THREE.SRGBColorSpace;
  stickerTex.anisotropy = maxAniso;
  const ST = 1.35;
  const sticker = new THREE.Mesh(
    new THREE.CylinderGeometry(1.016, 1.016, ST, 64, 1, true, Math.PI - ST / 2 / 1.016, ST / 1.016),
    new THREE.MeshStandardMaterial({ map: stickerTex, transparent: true, alphaTest: 0.4, roughness: 0.5 })
  );
  sticker.position.y = 2.7;
  spin.add(sticker);

  // ---------- holiday beanie ----------
  const hat = makeBeanie();
  hat.position.y = 9.0;
  hat.visible = false;
  spin.add(hat);

  // ---------- Dirk's halo (gold, from the label) ----------
  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(0.62, 0.065, 20, 96),
    new THREE.MeshStandardMaterial({ color: 0xffc21a, emissive: 0xffa800, emissiveIntensity: 0.55, roughness: 0.3, metalness: 0.35 })
  );
  halo.rotation.x = Math.PI / 2 - 0.22;
  halo.rotation.y = -0.1;
  const HALO_Y = { bare: 9.75, hat: 11.45 };
  let haloY = HALO_Y.bare;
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
    // fit ~13.2 units of height (bottle + hat), or the bottle width on very narrow stages
    const fitH = 13.2;
    const vFov = THREE.MathUtils.degToRad(camera.fov);
    let dist = fitH / 2 / Math.tan(vFov / 2);
    const minWidth = 3.4;
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect);
    dist = Math.max(dist, minWidth / 2 / Math.tan(hFov / 2));
    camera.position.set(0, 0.9, dist);
    camera.lookAt(0, 0.6, 0);
    camera.updateProjectionMatrix();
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
  let hatWanted = false, hatY = 9.0, hatVy = 0, squash = 0, hatLeaving = false;
  function setHat(on) {
    if (on === hatWanted) return;
    hatWanted = on;
    if (on) {
      hat.visible = true; hatLeaving = false;
      hatY = 9.0 + 7; hatVy = 0;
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
    label.material.map = tex;
    label.material.needsUpdate = true;
    paintHalo(kind);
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
    if (!reduceMotion) {
      root.rotation.z = Math.sin(t * 0.7) * 0.035;
      root.position.y = -4.9 + Math.sin(t * 1.1) * 0.08;
    }

    if (hat.visible) {
      if (hatLeaving) {
        hatVy += 14 * dt; hatY += hatVy * dt;
        hat.rotation.z += dt * 2.5;
        if (hatY > 22) { hat.visible = false; hatLeaving = false; hat.rotation.z = 0; }
      } else {
        hatVy -= 38 * dt; hatY += hatVy * dt;
        if (hatY < 9.0) {
          hatY = 9.0;
          if (Math.abs(hatVy) > 1.2) { squash = Math.min(0.35, Math.abs(hatVy) * 0.02); hatVy = -hatVy * 0.32; }
          else hatVy = 0;
        }
        squash *= Math.pow(0.002, dt);
        hat.rotation.z = -0.12 + Math.sin(t * 2) * 0.015;
      }
      hat.position.y = hatY;
      hat.scale.set(1 + squash, 1 - squash, 1 + squash);
    }

    // halo floats above the cap, or above the beanie when it's on
    const haloTarget = hatWanted ? HALO_Y.hat : HALO_Y.bare;
    haloY += (haloTarget - haloY) * Math.min(1, dt * 4);
    halo.position.y = haloY + (reduceMotion ? 0 : Math.sin(t * 1.8) * 0.06);
    halo.rotation.z = reduceMotion ? 0 : Math.sin(t * 0.9) * 0.08;

    renderer.render(scene, camera);
  });

  return { setHat, setSticker, setLabel, nudge: (v = 6) => { vel += v; idleFor = 0; } };
}

// ---------------------------------------------------------------------------

function makeBeanie() {
  const group = new THREE.Group();
  const ribTex = makeRibTexture();
  ribTex.wrapS = ribTex.wrapT = THREE.RepeatWrapping;
  const knit = (repeat) => {
    const t = ribTex.clone(); t.needsUpdate = true; t.repeat.set(repeat, 1);
    return new THREE.MeshStandardMaterial({ color: 0xd8181c, roughness: 0.95, map: t, bumpMap: t, bumpScale: 3 });
  };

  const cuff = new THREE.LatheGeometry([
    [0.5, -0.42], [0.6, -0.42], [0.66, -0.36], [0.68, -0.15], [0.68, 0.18], [0.66, 0.32], [0.6, 0.36],
  ].map(([x, y]) => new THREE.Vector2(x, y)), 72);
  group.add(new THREE.Mesh(cuff, knit(36)));

  const body = new THREE.LatheGeometry([
    [0.6, 0.3], [0.63, 0.5], [0.62, 0.72], [0.57, 0.92], [0.47, 1.1], [0.33, 1.24], [0.17, 1.32], [0, 1.35],
  ].map(([x, y]) => new THREE.Vector2(x, y)), 72);
  group.add(new THREE.Mesh(body, knit(28)));

  // pom-pom: fuzzy displaced sphere
  const pomGeo = new THREE.IcosahedronGeometry(0.34, 5);
  const p = pomGeo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = Math.sin(v.x * 41.3 + v.y * 17.1) * Math.cos(v.z * 37.7 - v.y * 23.9) + (Math.random() - 0.5) * 0.9;
    v.multiplyScalar(1 + n * 0.07);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  pomGeo.computeVertexNormals();
  const pom = new THREE.Mesh(pomGeo, new THREE.MeshStandardMaterial({ color: 0xfbf7ef, roughness: 1 }));
  pom.position.y = 1.55;
  group.add(pom);
  return group;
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

