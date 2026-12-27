import { animate, inView } from 'motion';

/**
 * Gentle scroll reveals. Elements marked `data-reveal` start hidden (see global.css, only when
 * JS is on and reduced motion is off) and rise into place once they enter the viewport.
 * `data-reveal-delay` (seconds) offsets an element.
 */
export function initReveals() {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const targets = document.querySelectorAll<HTMLElement>('[data-reveal]');

  if (reduced) {
    targets.forEach((el) => {
      el.style.opacity = '1';
      el.style.transform = 'none';
    });
    return;
  }

  const seen = new WeakSet<Element>();
  targets.forEach((el) => {
    if (seen.has(el)) return;
    seen.add(el);
    const delay = Number(el.dataset.revealDelay ?? 0);
    inView(
      el,
      () => {
        animate(el, { opacity: 1, transform: 'translateY(0px)' }, { duration: 0.8, delay, ease: [0.25, 1, 0.5, 1] });
      },
      { amount: 0.15 },
    );
  });
}

