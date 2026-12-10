// Screen-shape rules shared by the camera framing (main.ts), the books (books.ts) and the page
// (scroll.ts). Keeping them in one place means the page and the camera always agree.

/** Phones held upright: books in a row below her, page as a sheet over the lower screen. */
export const isPortrait = (): boolean => innerWidth / innerHeight < 0.9;

/** Short landscape screens (a phone on its side): wider page, slimmer buttons. */
export const isShortLandscape = (): boolean => innerHeight < 500;

/** Width of the reading page as a fraction of the screen width (non-portrait layouts). */
export function pageWidthFraction(): number {
  const short = isShortLandscape();
  const aspect = innerWidth / innerHeight;
  // the page is 90% of the screen height tall, with a parchment-like aspect, capped by width
  return Math.min((0.9 * (short ? 1.0 : 0.717)) / aspect, short ? 0.48 : 0.42);
}
