// A torn parchment sheet that floats out of an opened book and "inks" its text in.
// Mesh + blank parchment texture: "Notebook & Torn Page" by FrodoUndead (CC BY 4.0).
// The text is drawn onto a canvas on top of the blank texture, inside the sheet's UV area.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// Placeholder lore, one entry per book (edit freely).
export const PAGES = [
  { title: 'The Ashen Pact', lines: ['Before the first dawn', 'the burning queen made', 'her bargain with the dark.', '', 'Seven seals she broke,', 'and seven kingdoms fell', 'to cinder and silence.'] },
  { title: 'Of Horn & Ember', lines: ['Her crown was not forged', 'but grown, from bone', 'and the ash of martyrs.', '', 'Where she walks,', 'the stone remembers fire.'] },
  { title: 'The Valkyrie Fallen', lines: ['Once she rode for light,', 'a shield among the stars.', '', 'Betrayed, she fell', 'through nine burning skies', 'and rose in crimson.'] },
  { title: 'Last Words', lines: ['Speak not her name', 'beneath an open sky,', 'for the wind carries', 'every whisper home.', '', 'She is listening.'] },
];

const TEX = 2048;              // high-res so text stays sharp when the page fills the screen
const H = 0.36;            // base page height (world units); rescaled to fit the screen slot
const SLOT_DEPTH = 0.5;    // page distance in front of the camera when reading
const PAD = 0.05;          // screen padding
const SHOW_TIME = 0.9, INK_TIME = 3.2;
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const clamp01 = (t) => Math.min(1, Math.max(0, t));

export async function createPage(scene) {
  await Promise.all([document.fonts.load('64px "Cinzel Decorative"'), document.fonts.load('40px "IM Fell English"')]).catch(() => {});
  const gltf = await new GLTFLoader().loadAsync('page/torn/scene.gltf');
  gltf.scene.updateMatrixWorld(true);
  let src; gltf.scene.traverse((o) => { if (o.isMesh && o.name === 'Object_10') src = o; });
  const geo = src.geometry.clone().applyMatrix4(src.matrixWorld);
  geo.computeBoundingBox(); const bb = geo.boundingBox, c = bb.getCenter(new THREE.Vector3());
  geo.translate(-c.x, -c.y, -c.z);
  geo.rotateX(Math.PI / 2);                       // lay flat sheet upright, facing +z
  const size = bb.getSize(new THREE.Vector3());
  const ASPECT = size.x / size.y; // ≈ 0.717
  const scale = H / size.y; // after rotateX the sheet height is along y

  // UV rectangle of the sheet inside the texture atlas (where the text goes)
  const uv = geo.attributes.uv; let u0 = 1, v0 = 1, u1 = 0, v1 = 0;
  for (let i = 0; i < uv.count; i++) { u0 = Math.min(u0, uv.getX(i)); u1 = Math.max(u1, uv.getX(i)); v0 = Math.min(v0, uv.getY(i)); v1 = Math.max(v1, uv.getY(i)); }

  const base = src.material.map.image;
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = TEX;
  const g = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;

  const mat = src.material.clone();
  mat.map = tex; mat.transparent = true; mat.opacity = 0; mat.side = THREE.DoubleSide;
  mat.emissive = new THREE.Color(0x2a1406); mat.emissiveIntensity = 1;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.scale.setScalar(scale);
  const group = new THREE.Group(); group.add(mesh); group.visible = false; scene.add(group);
  const light = new THREE.PointLight(0xffa860, 0, 0.9, 2); light.position.set(0, 0, 0.25); group.add(light);

  // ---- text layout inside the sheet's UV rect (canvas y = v because flipY = false)
  const rx = u0 * TEX, ry = v0 * TEX, rw = (u1 - u0) * TEX, rh = (v1 - v0) * TEX;
  let entry = PAGES[0];
  function draw(progress) {
    g.drawImage(base, 0, 0, TEX, TEX);
    g.save();
    g.beginPath(); g.rect(rx, ry, rw, rh); g.clip();
    // the sheet's UVs run bottom-to-top, so mirror vertically inside its rect
    g.translate(0, 2 * ry + rh); g.scale(1, -1);
    const cx = rx + rw / 2, pad = rw * 0.12;
    const total = entry.title.length + entry.lines.join('').length;
    let budget = progress * total * 1.08; // chars revealed so far
    const ink = (text, x, y, font, color, alignCenter) => {
      g.font = font; g.textAlign = alignCenter ? 'center' : 'left'; g.textBaseline = 'alphabetic';
      if (budget <= 0) return;
      const n = Math.min(text.length, Math.floor(budget)); const frac = budget - n; budget -= text.length;
      const shown = text.slice(0, n), next = text[n] || '';
      const startX = alignCenter ? x - g.measureText(text).width / 2 : x;
      g.textAlign = 'left';
      g.fillStyle = color; g.shadowColor = 'rgba(60,15,0,0.35)'; g.shadowBlur = 2;
      g.fillText(shown, startX, y);
      if (next && frac > 0) { g.globalAlpha = frac; g.fillText(next, startX + g.measureText(shown).width, y); g.globalAlpha = 1; }
    };
    // title + ornament
    let titleSize = Math.round(rw * 0.085);           // shrink long titles to fit 80% of the page width
    g.font = `700 ${titleSize}px "Cinzel Decorative", serif`;
    const tw = g.measureText(entry.title).width;
    if (tw > rw * 0.8) titleSize = Math.floor(titleSize * (rw * 0.8) / tw);
    ink(entry.title, cx, ry + rh * 0.17, `700 ${titleSize}px "Cinzel Decorative", serif`, '#5a0d06', true);
    g.globalAlpha = clamp01(progress * 4); g.strokeStyle = 'rgba(90,13,6,0.7)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(cx - rw * 0.28, ry + rh * 0.205); g.lineTo(cx + rw * 0.28, ry + rh * 0.205); g.stroke();
    g.beginPath(); g.arc(cx, ry + rh * 0.205, 5, 0, Math.PI * 2); g.fillStyle = 'rgba(90,13,6,0.8)'; g.fill(); g.globalAlpha = 1;
    // body lines
    const bodySize = Math.round(rw * 0.062), lh = bodySize * 1.45;
    entry.lines.forEach((line, i) => ink(line, rx + pad, ry + rh * 0.3 + i * lh, `${bodySize}px "IM Fell English", serif`, '#2b1608', false));
    g.restore();
    tex.needsUpdate = true;
  }
  draw(0);

  // ---- show / hide animation
  const st = { visible: false, t: 0, ink: 0, book: null, time: 0, side: -1 };
  const slotPos = new THREE.Vector3(), from = new THREE.Vector3(), q = new THREE.Quaternion();
  function show(bookGroup, index, side = -1) {   // side: -1 = page on screen left, +1 = right
    st.side = side < 0 ? -1 : 1;
    entry = PAGES[index % PAGES.length];
    st.book = bookGroup;                                     // flies out of this book
    st.visible = true; st.t = 0; st.ink = 0; draw(0);
    group.visible = true;
  }
  // Screen slot on the chosen side: 90% of screen height (5% padding), 5% from the left edge,
  // limited to 42% of the width on narrow windows. Returns the page scale for that slot.
  function slot(camera) {
    const viewH = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * SLOT_DEPTH, viewW = viewH * camera.aspect;
    let h = viewH * (1 - 2 * PAD), w = h * ASPECT;
    if (w > viewW * 0.42) { w = viewW * 0.42; h = w / ASPECT; }
    slotPos.set(st.side * (viewW / 2 - viewW * PAD - w / 2), 0, -SLOT_DEPTH).applyMatrix4(camera.matrixWorld);
    return h / H;
  }
  function hide() { st.visible = false; }
  function update(dt, camera) {
    st.time += dt;
    if (!group.visible) return;
    st.t = clamp01(st.t + (st.visible ? dt : -dt * 1.6) / SHOW_TIME);
    const k = ease(st.t);
    camera.updateMatrixWorld();
    const fit = slot(camera);
    st.book.getWorldPosition(from);
    group.position.lerpVectors(from, slotPos, k);
    // turn from the book's direction to face the camera squarely, with a faint drift
    q.copy(camera.quaternion).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(
      Math.sin(st.time * 0.8) * 0.01 * k, -st.side * (1 - k) * 1.2 + Math.sin(st.time * 0.5) * 0.012 * k, st.side * (1 - k) * 0.4)));
    group.quaternion.copy(q);
    group.scale.setScalar(fit * (0.12 + 0.88 * easeOut(st.t)));
    mat.opacity = clamp01(st.t * 1.6);
    light.intensity = 0.2 * k;
    if (st.visible && st.t > 0.7 && st.ink < 1) { st.ink = Math.min(1, st.ink + dt / INK_TIME); draw(st.ink); }
    if (!st.visible && st.t === 0) group.visible = false;
  }
  return { show, hide, update };
}
