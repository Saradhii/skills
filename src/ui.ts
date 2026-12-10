// Plain DOM bits outside the 3D scene: the "SUMMONING" loader and the credits dialog.

const byId = (id: string): HTMLElement => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing #${id}`);
  return el;
};

/** Show the loader title once its carved font is ready (or after 1.2 s), so it never flashes in a fallback font. */
export function showLoaderTitle(): void {
  void Promise.race([document.fonts.load('400 20px "Cinzel"'), new Promise((r) => setTimeout(r, 1200))])
    .finally(() => byId('loader').classList.add('fonts'));
}

/** Fade the loader out after `delayMs`, once the next frame has rendered. */
export function hideLoader(delayMs: number): void {
  setTimeout(() => requestAnimationFrame(() => byId('loader').classList.add('done')), delayMs);
}

export function setupCredits(): void {
  const dialog = byId('credits');
  const open = () => dialog.classList.add('open');
  const close = () => dialog.classList.remove('open');
  byId('credits-link').addEventListener('click', open);
  dialog.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (t === dialog || t.classList.contains('close')) close();
  });
  addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
}
