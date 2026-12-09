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

const TEX = 1024;
const H = 0.36;            // page height in world units when shown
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
    const titleSize = Math.round(rw * 0.085);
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
  const st = { visible: false, t: 0, ink: 0, from: new THREE.Vector3(), to: new THREE.Vector3(), time: 0 };
  function show(bookPos, index) {
    entry = PAGES[index % PAGES.length];
    st.from.copy(bookPos);                                   // starts inside the book
    st.to.copy(bookPos).add(new THREE.Vector3(-0.36, 0.02, 0.04)); // floats to the empty space on the left
    st.visible = true; st.t = 0; st.ink = 0; draw(0);
    group.visible = true;
  }
  function hide() { st.visible = false; }
  function update(dt) {
    st.time += dt;
    if (!group.visible) return;
    st.t = clamp01(st.t + (st.visible ? dt : -dt * 1.6) / SHOW_TIME);
    const k = ease(st.t);
    group.position.lerpVectors(st.from, st.to, k);
    group.position.y += Math.sin(st.time * 1.2) * 0.006 * k;
    group.rotation.set(-0.05 * k + Math.sin(st.time * 0.8) * 0.02 * k, (1 - k) * 1.2 + 0.18 * k, (1 - k) * -0.4 + Math.sin(st.time * 0.6) * 0.015);
    group.scale.setScalar(0.25 + 0.75 * easeOut(st.t));
    mat.opacity = clamp01(st.t * 1.6);
    light.intensity = 0.35 * k;
    if (st.visible && st.t > 0.7 && st.ink < 1) { st.ink = Math.min(1, st.ink + dt / INK_TIME); draw(st.ink); }
    if (!st.visible && st.t === 0) group.visible = false;
  }
  return { show, hide, update };
}
