// HTML parchment scroll shown beside an opened book. Same slot as the old 3D page: 90% of the
// screen height, 5% padding, on the book's side, capped at 42% of the width (books.js frames the
// camera around that width). Torn parchment page. Shows a red "ancient" line (voice on click), then an excerpt of the skill, plus
// Copy markdown / Download .md buttons that give the complete skill file with its MIT notice.
import { marked } from 'https://unpkg.com/marked@12.0.2/lib/marked.esm.js';
import { SKILLS } from './skills/skills.js';
import * as voice from './voice.js';

const FLY = 900;          // ms: the torn page flies out of the book (matches CSS --fly)
const BOOK_ARRIVE = 650;  // ms: let the opened book reach its reading spot first

// Ragged torn-paper outline as an SVG mask (new random tears each load).
function tornMask() {
  const r = (a) => (Math.random() * a).toFixed(2), pts = [];
  const edge = (n, f) => { for (let i = 0; i <= n; i++) pts.push(f(i / n)); };
  const bite = () => (Math.random() < 0.12 ? 1.6 + Math.random() * 1.4 : Math.random() * 1.1);
  edge(40, (t) => `${(t * 100).toFixed(2)},${bite().toFixed(2)}`);            // top
  edge(56, (t) => `${(100 - bite()).toFixed(2)},${(t * 140).toFixed(2)}`);     // right
  edge(40, (t) => `${(100 - t * 100).toFixed(2)},${(140 - bite()).toFixed(2)}`); // bottom
  edge(56, (t) => `${bite().toFixed(2)},${(140 - t * 140).toFixed(2)}`);       // left
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 140' preserveAspectRatio='none'><polygon fill='black' points='${pts.join(' ')}'/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}
const VOICE_ICON = `<svg viewBox='0 0 24 24' aria-hidden='true'><path d='M4 9v6h4l5 4V5L8 9H4z' fill='currentColor'/><path class='wave w1' d='M16 9.5a3.5 3.5 0 0 1 0 5' /><path class='wave w2' d='M18.5 7a7 7 0 0 1 0 10' /></svg>`;

const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
marked.use({ renderer: { html: (h) => esc(typeof h === 'string' ? h : h.text) } }); // never inject raw HTML from skill files

function splitFrontmatter(md) {
  const m = md.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!m) return { meta: {}, body: md };
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    const k = line.match(/^([\w-]+):\s*(.*)$/);
    if (k) meta[k[1]] = k[2].replace(/^["']|["']$/g, '').replace(/\\"/g, '"');
  }
  return { meta, body: md.slice(m[0].length) };
}

// Pick whole sections (heading + everything until the next heading of the same or higher level).
function pickSections(body, names) {
  const lines = body.split(/\r?\n/), out = [];
  for (const name of names) {
    const start = lines.findIndex((l) => /^#{1,6}\s/.test(l) && l.replace(/^#+\s*/, '').trim() === name);
    if (start < 0) continue;
    const level = lines[start].match(/^#+/)[0].length;
    let end = lines.length;
    for (let i = start + 1; i < lines.length; i++) {
      const h = lines[i].match(/^(#+)\s/);
      if (h && h[1].length <= level && !/^```/.test(lines[i])) { end = i; break; }
    }
    out.push(lines.slice(start, end).join('\n'));
  }
  return out.join('\n\n');
}
function outline(body, re) {
  const items = body.split(/\r?\n/).filter((l) => re.test(l)).map((l) => '- ' + l.replace(/^#+\s*/, ''));
  return items.length ? '## Steps\n\n' + items.join('\n') : '';
}

async function loadSkill(s) {
  const texts = await Promise.all(s.files.map((f) => fetch(f.path).then((r) => r.text())));
  const license = await fetch(s.license).then((r) => r.text());
  const parts = texts.map(splitFrontmatter);
  const meta = parts[0].meta;
  const main = parts[parts.length - 1].body; // for grill-me the real content lives in `grilling`
  let shown;
  if (s.excerpt.full) shown = main;
  else shown = [s.excerpt.outline ? outline(main, s.excerpt.outline) : '', pickSections(main, s.excerpt.sections || [])].filter(Boolean).join('\n\n');
  // complete file(s) for Copy / Download, with source + MIT notice as the license requires
  const full = s.files.map((f, i) => `<!-- Source: ${f.source} -->\n\n${texts[i].trim()}\n`).join('\n\n---\n\n')
    + `\n\n---\n\n<!--\n${s.title} skill by ${s.author} (${s.repo}).\n${s.copyright}. Licensed under the MIT License:\n\n${license.trim()}\n-->\n`;
  return { ...s, description: meta.description || '', html: marked.parse(shown), full, partial: !s.excerpt.full };
}

export async function createScroll() {
  const loaded = await Promise.all(SKILLS.map(loadSkill));
  const el = document.createElement('div');
  el.className = 'scroll';
  el.innerHTML = `
    <div class="sheet"><div class="content"></div>
    <div class="actions">
      <button class="copy" type="button">Copy markdown</button>
      <button class="download" type="button">Download .md</button>
    </div></div>`;
  el.querySelector('.sheet').style.setProperty('--torn', tornMask());
  document.body.appendChild(el);
  const content = el.querySelector('.content');
  const copyBtn = el.querySelector('.copy'), dlBtn = el.querySelector('.download');
  let current = null, hideTimer = 0, showId = 0;
  const durations = new Map(); // skill id -> voice length (s), for syncing the ink

  function layout(side) {
    el.dataset.side = side < 0 ? 'left' : 'right';
    if (innerWidth / innerHeight < 0.9) {
      // phone held upright: a wide sheet over the lower part of the screen, under the open book
      Object.assign(el.style, { width: `${innerWidth * 0.92}px`, height: `${innerHeight * 0.58}px`, top: `${innerHeight * 0.39}px`, left: `${innerWidth * 0.04}px`, right: '' });
      el.style.setProperty('--rot', '0deg');
      el.classList.add('tall');
      return;
    }
    el.classList.remove('tall');
    // short landscape screens (phone on its side) get a wider page; books.js uses the same numbers
    const short = innerHeight < 500;
    el.classList.toggle('short', short);
    const h = innerHeight * 0.9;
    const w = Math.min(h * (short ? 1.0 : 0.717), innerWidth * (short ? 0.48 : 0.42));
    Object.assign(el.style, { width: `${w}px`, height: `${h}px`, top: `${innerHeight * 0.05}px`, left: side < 0 ? `${innerWidth * 0.05}px` : '', right: side > 0 ? `${innerWidth * 0.05}px` : '' });
    el.style.setProperty('--rot', `${side < 0 ? -35 : 35}deg`);
  }

  // spread the red letters across the spoken line so the ink keeps pace with her voice
  // start: seconds before the first letter; dur: voice length (0 = quick default pace)
  function syncLetters(start, dur) {
    const spans = content.querySelectorAll('.ancient .w span');
    const span = dur ? dur * 0.88 : spans.length * 0.032;
    spans.forEach((sp, i) => sp.style.setProperty('--d', `${(start + (i / spans.length) * span).toFixed(3)}s`));
  }
  function setVoiceUi(on) {
    const b = content.querySelector('.voice'); if (!b) return;
    b.classList.toggle('playing', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.querySelector('.label').textContent = on ? 'Silence' : 'Hear the whisper';
  }
  async function toggleVoice() {
    if (!current) return;
    const b = content.querySelector('.voice');
    if (b.classList.contains('playing')) { voice.stop(); setVoiceUi(false); return; }
    const skill = current, id = showId;
    setVoiceUi(true);
    const dur = durations.get(skill.id) ?? await voice.prepare(skill.id).catch(() => 0);
    durations.set(skill.id, dur);
    if (id !== showId) return;
    // re-ink the red line in step with her voice
    const p = content.querySelector('.ancient'); p.classList.add('replay'); void p.offsetWidth;
    syncLetters(0.05, dur); p.classList.remove('replay');
    voice.play(skill.id, () => { if (id === showId) setVoiceUi(false); }).catch(() => setVoiceUi(false));
  }

  function render(s) {
    // letters animate one by one, but each word stays together so lines never break mid-word
    let i = 0;
    const letters = s.ancient.split(' ').map((word) =>
      `<span class="w">${[...word].map((c) => `<span style="--i:${i++}">${esc(c)}</span>`).join('')}</span>`).join(' ');
    content.innerHTML = `
      <button class="voice" type="button" aria-pressed="false" title="Play the voice">${VOICE_ICON}<span class="label">Hear the whisper</span></button>
      <p class="ancient" aria-label="${esc(s.ancient)}">${letters}</p>
      <h1>${esc(s.title)}</h1>
      <p class="byline">${esc(s.author)} · <a href="https://github.com/${s.repo}" target="_blank" rel="noopener">${esc(s.repo)}</a></p>
      ${s.description ? `<p class="desc">${esc(s.description)}</p>` : ''}
      <div class="skill">${s.html}</div>
      <p class="foot">${s.partial ? `Excerpt. The full skill is in <b>Copy markdown</b> / <b>Download .md</b>, or on <a href="${s.files[0].source}" target="_blank" rel="noopener">GitHub</a>.<br>` : ''}${esc(s.copyright)}. MIT License.</p>`;
    content.parentElement.scrollTop = 0;
    content.querySelector('.voice').onclick = toggleVoice;
  }

  copyBtn.onclick = async () => {
    if (!current) return;
    try { await navigator.clipboard.writeText(current.full); copyBtn.textContent = 'Copied ✓'; }
    catch { copyBtn.textContent = 'Copy failed'; }
    setTimeout(() => (copyBtn.textContent = 'Copy markdown'), 1600);
  };
  dlBtn.onclick = () => {
    if (!current) return;
    const url = URL.createObjectURL(new Blob([current.full], { type: 'text/markdown' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `${current.id}-SKILL.md` });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  addEventListener('resize', () => { if (current) layout(el.dataset.side === 'left' ? -1 : 1); });

  return {
    // origin: where the open book sits on screen (0..1 fractions), so the page grows out of it
    show(_bookGroup, index, side = -1, origin = null) {
      clearTimeout(hideTimer);
      voice.stop(0.1);
      const id = ++showId;
      current = loaded[index % loaded.length];
      layout(side); render(current);
      // start the fly-out from the book's centre: offset from the page's own centre to the book
      const w = parseFloat(el.style.width), h = parseFloat(el.style.height);
      const left = el.style.left ? parseFloat(el.style.left) : innerWidth - parseFloat(el.style.right) - w;
      const top = parseFloat(el.style.top);
      const ox = (origin ? origin.x : 0.5) * innerWidth, oy = (origin ? origin.y : 0.5) * innerHeight;
      el.style.setProperty('--fromX', `${ox - (left + w / 2)}px`);
      el.style.setProperty('--fromY', `${oy - (top + h / 2)}px`);
      el.classList.remove('open', 'shown');
      void el.offsetWidth;                        // restart the CSS animations
      el.classList.add('shown');
      syncLetters(FLY / 1000, 0);                 // red line inks in silently; the voice is opt-in
      // wait until the book has flown into place, then the page grows out of it
      setTimeout(() => { if (id === showId) el.classList.add('open'); }, BOOK_ARRIVE);
    },
    hide() {
      showId++; voice.stop();
      el.classList.remove('open');                // fly back into the book…
      hideTimer = setTimeout(() => el.classList.remove('shown'), FLY); // …then hide
      current = null;
    },
    update() {},
  };
}
