/**
 * Keeps clicks and focus inside the tour tip from reaching the page.
 *
 * Many sites close a dialog or drawer when they see a press or focus
 * "outside" it (for example Radix / Medusa UI drawers listen on the
 * document). The tip lives outside the site's drawer, so without this a
 * click on Next closes the very form the tour is pointing at.
 *
 * Clicks still work inside the tip: only the press and focus events are
 * stopped at the host, and mousedown keeps focus where the page left it.
 */
const STOPPED = ["pointerdown", "mousedown", "touchstart", "focusin", "focusout"] as const;

export function isolateFromPage(host: HTMLElement): void {
  for (const type of STOPPED) {
    host.addEventListener(type, (e) => {
      e.stopPropagation();
      // Don't move focus out of the site's drawer when a tip button is pressed.
      if (type === "mousedown") e.preventDefault();
    });
  }
}
