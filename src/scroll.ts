// The torn parchment page that flies out of an opened book. It shows the skill's red "ancient"
// line (voiced on request), an excerpt of the skill, and Copy markdown / Download .md buttons
// that give the complete skill file with its MIT notice.
//
// Layout: on wide screens it takes 90% of the screen height on the book's side, capped at 42% of
// the width (books.ts frames the camera around the same numbers). On phones held upright it is a
// sheet over the lower part of the screen.
import { SKILLS } from './skills';
import { escapeHtml as esc, loadSkill, type LoadedSkill } from './skill-loader';
import { isPortrait, isShortLandscape, pageWidthFraction } from './layout';
import * as voice from './voice';

const FLY_MS = 900;          // the page flies out of the book (matches CSS --fly)
const BOOK_ARRIVE_MS = 650;  // let the opened book reach its reading spot first

export type PageSide = -1 | 1;

export interface Scroll {
  /**
   * Show the page for book `index`. `origin` is where the open book will sit on screen
   * (0..1 fractions), so the page grows out of it.
   */
  show(index: number, side: PageSide, origin: { x: number; y: number }): void;
  hide(): void;
}

/** A ragged torn-paper outline as an SVG mask (new random tears on each load). */
function tornMask(): string {
  const pts: string[] = [];
  const edge = (n: number, f: (t: number) => string) => { for (let i = 0; i <= n; i++) pts.push(f(i / n)); };
  const bite = () => (Math.random() < 0.12 ? 1.6 + Math.random() * 1.4 : Math.random() * 1.1).toFixed(2);
  const f = (x: number) => x.toFixed(2);
  edge(40, (t) => `${f(t * 100)},${bite()}`);                     // top
  edge(56, (t) => `${f(100 - +bite())},${f(t * 140)}`);           // right
  edge(40, (t) => `${f(100 - t * 100)},${f(140 - +bite())}`);     // bottom
  edge(56, (t) => `${bite()},${f(140 - t * 140)}`);               // left
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 140' preserveAspectRatio='none'><polygon fill='black' points='${pts.join(' ')}'/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

const VOICE_ICON = `<svg viewBox='0 0 24 24' aria-hidden='true'><path d='M4 9v6h4l5 4V5L8 9H4z' fill='currentColor'/><path class='wave w1' d='M16 9.5a3.5 3.5 0 0 1 0 5' /><path class='wave w2' d='M18.5 7a7 7 0 0 1 0 10' /></svg>`;

const $ = <T extends Element>(root: ParentNode, sel: string): T => {
  const el = root.querySelector<T>(sel);
  if (!el) throw new Error(`missing element ${sel}`);
  return el;
};

export async function createScroll(): Promise<Scroll> {
  const skills = await Promise.all(SKILLS.map(loadSkill));
  const el = document.createElement('div');
  el.className = 'scroll';
  el.innerHTML = `
    <div class="sheet"><div class="content"></div>
    <div class="actions">
      <button class="copy" type="button">Copy markdown</button>
      <button class="download" type="button">Download .md</button>
    </div></div>`;
  const sheet = $<HTMLElement>(el, '.sheet');
  sheet.style.setProperty('--torn', tornMask());
  document.body.appendChild(el);
  const content = $<HTMLElement>(el, '.content');
  const copyBtn = $<HTMLButtonElement>(el, '.copy');
  const dlBtn = $<HTMLButtonElement>(el, '.download');
  let current: LoadedSkill | null = null;
  let side: PageSide = -1;
  let hideTimer = 0;
  let showId = 0; // bumps on every show/hide so stale async work can tell it is outdated
  const durations = new Map<string, number>(); // skill id -> voice length (s), for syncing the ink

  function layout(): void {
    el.dataset.side = side < 0 ? 'left' : 'right';
    const W = innerWidth, H = innerHeight;
    if (isPortrait()) {
      Object.assign(el.style, { width: `${W * 0.92}px`, height: `${H * 0.58}px`, top: `${H * 0.39}px`, left: `${W * 0.04}px`, right: '' });
      el.style.setProperty('--rot', '0deg');
      el.classList.add('tall');
      el.classList.remove('short');
      return;
    }
    el.classList.remove('tall');
    el.classList.toggle('short', isShortLandscape());
    const h = H * 0.9, w = pageWidthFraction() * W;
    Object.assign(el.style, {
      width: `${w}px`, height: `${h}px`, top: `${H * 0.05}px`,
      left: side < 0 ? `${W * 0.05}px` : '', right: side > 0 ? `${W * 0.05}px` : '',
    });
    el.style.setProperty('--rot', `${side < 0 ? -35 : 35}deg`);
  }

  /**
   * Spread the red letters across the spoken line so the ink keeps pace with her voice.
   * start: seconds before the first letter; dur: voice length (0 = quick default pace).
   */
  function syncLetters(start: number, dur: number): void {
    const spans = content.querySelectorAll<HTMLElement>('.ancient .w span');
    const span = dur ? dur * 0.88 : spans.length * 0.032;
    spans.forEach((sp, i) => sp.style.setProperty('--d', `${(start + (i / spans.length) * span).toFixed(3)}s`));
  }

  function setVoiceUi(on: boolean): void {
    const b = content.querySelector<HTMLButtonElement>('.voice');
    if (!b) return;
    b.classList.toggle('playing', on);
    b.setAttribute('aria-pressed', String(on));
    $(b, '.label').textContent = on ? 'Silence' : 'Hear the whisper';
  }

  async function toggleVoice(): Promise<void> {
    if (!current) return;
    if ($(content, '.voice').classList.contains('playing')) { voice.stop(); setVoiceUi(false); return; }
    const skill = current, id = showId;
    setVoiceUi(true);
    const dur = durations.get(skill.id) ?? (await voice.prepare(skill.id).catch(() => 0));
    durations.set(skill.id, dur);
    if (id !== showId) return;
    // re-ink the red line in step with her voice
    const line = $<HTMLElement>(content, '.ancient');
    line.classList.add('replay');
    void line.offsetWidth;
    syncLetters(0.05, dur);
    line.classList.remove('replay');
    voice.play(skill.id, () => { if (id === showId) setVoiceUi(false); }).catch(() => setVoiceUi(false));
  }

  function render(s: LoadedSkill): void {
    // letters animate one by one, but each word stays together so lines never break mid-word
    let i = 0;
    const letters = s.ancient.split(' ').map((word) =>
      `<span class="w">${[...word].map((c) => `<span style="--i:${i++}">${esc(c)}</span>`).join('')}</span>`).join(' ');
    const excerptNote = s.partial
      ? `Excerpt. The full skill is in <b>Copy markdown</b> / <b>Download .md</b>, or on <a href="${s.files[0]!.source}" target="_blank" rel="noopener">GitHub</a>.<br>`
      : '';
    content.innerHTML = `
      <button class="voice" type="button" aria-pressed="false" title="Play the voice">${VOICE_ICON}<span class="label">Hear the whisper</span></button>
      <p class="ancient" aria-label="${esc(s.ancient)}">${letters}</p>
      <h1>${esc(s.title)}</h1>
      <p class="byline">${esc(s.author)} · <a href="https://github.com/${s.repo}" target="_blank" rel="noopener">${esc(s.repo)}</a></p>
      ${s.description ? `<p class="desc">${esc(s.description)}</p>` : ''}
      <div class="skill">${s.html}</div>
      <p class="foot">${excerptNote}${esc(s.copyright)}. MIT License.</p>`;
    $<HTMLButtonElement>(content, '.voice').onclick = () => void toggleVoice();
  }

  copyBtn.onclick = async () => {
    if (!current) return;
    try {
      await navigator.clipboard.writeText(current.full);
      copyBtn.textContent = 'Copied ✓';
    } catch {
      copyBtn.textContent = 'Copy failed';
    }
    setTimeout(() => (copyBtn.textContent = 'Copy markdown'), 1600);
  };
  dlBtn.onclick = () => {
    if (!current) return;
    const url = URL.createObjectURL(new Blob([current.full], { type: 'text/markdown' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `${current.id}-SKILL.md` });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  addEventListener('resize', () => { if (current) layout(); });

  return {
    show(index, pageSide, origin) {
      clearTimeout(hideTimer);
      voice.stop(0.1);
      const id = ++showId;
      current = skills[index % skills.length]!;
      side = pageSide;
      layout();
      render(current);
      // start the fly-out from the book's centre: offset from the page's own centre to the book
      const w = parseFloat(el.style.width), h = parseFloat(el.style.height);
      const left = el.style.left ? parseFloat(el.style.left) : innerWidth - parseFloat(el.style.right) - w;
      const top = parseFloat(el.style.top);
      el.style.setProperty('--fromX', `${origin.x * innerWidth - (left + w / 2)}px`);
      el.style.setProperty('--fromY', `${origin.y * innerHeight - (top + h / 2)}px`);
      el.classList.remove('open', 'shown');
      void el.offsetWidth; // restart the CSS animations
      el.classList.add('shown');
      sheet.scrollTop = 0; // only works once the page is displayed again
      syncLetters(FLY_MS / 1000, 0); // the red line inks in silently; the voice is opt-in
      // wait until the book has flown into place, then the page grows out of it
      setTimeout(() => { if (id === showId) el.classList.add('open'); }, BOOK_ARRIVE_MS);
    },
    hide() {
      showId++;
      voice.stop();
      el.classList.remove('open');                                       // fly back into the book…
      hideTimer = window.setTimeout(() => el.classList.remove('shown'), FLY_MS); // …then hide
      current = null;
    },
  };
}
