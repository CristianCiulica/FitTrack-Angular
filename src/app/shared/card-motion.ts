import { Router, ViewTransitionInfo } from '@angular/router';
import { inject } from '@angular/core';
import { motion } from './motion';

let origin: { box: DOMRect; from: string; to: string } | undefined;
const cards = new Map<string, DOMRect>();
export function captureCard(e: MouseEvent) {
  origin = undefined;
  if (!motion() || e.metaKey || e.ctrlKey || e.shiftKey) return;
  const link = (e.target as Element)?.closest?.('a');
  const card = link?.closest('.dash-card,.start-cta,.dashboard-account,.measurement-link,section');
  if (!link || !card || link.closest('aside') || !link.closest('ft-navigation')) return;
  const box = card.getBoundingClientRect();
  origin = { box, from: location.pathname, to: link.pathname };
}
export function expandCard({ transition }: ViewTransitionInfo) {
  const router = inject(Router);
  const nav = router.currentNavigation();
  const next = nav?.finalUrl?.toString().split(/[?#]/)[0];
  const previous = router.url.split(/[?#]/)[0];
  const reverse = nav?.trigger === 'popstate';
  const key = reverse ? next + '>' + previous : previous + '>' + next;
  const box = reverse
    ? cards.get(key)
    : origin && next && origin.to.endsWith(next) && origin.from.endsWith(previous)
      ? origin.box
      : undefined;
  origin = undefined;
  if (!box || !motion() || box.bottom <= 0 || box.top >= innerHeight) {
    transition.skipTransition();
    return;
  }
  if (!reverse) cards.set(key, box);
  else cards.delete(key);
  const clip =
    'inset(' +
    [box.top, innerWidth - box.right, innerHeight - box.bottom, box.left]
      .map((v) => Math.max(0, v) + 'px')
      .join(' ') +
    ' round 26px)';
  transition.ready
    .then(() => {
      const root = document.documentElement;
      const options = {
        duration: 440,
        easing: 'cubic-bezier(.22,.82,.22,1)',
        fill: 'both' as const,
      };
      root.animate([{ clipPath: clip }, { clipPath: 'inset(0px 0px 0px 0px round 0px)' }], {
        ...options,
        direction: reverse ? 'reverse' : 'normal',
        pseudoElement: reverse ? '::view-transition-old(root)' : '::view-transition-new(root)',
      });
      if (reverse)
        root.animate(
          [
            { opacity: 1, zIndex: 2 },
            { opacity: 1, zIndex: 2 },
          ],
          { ...options, pseudoElement: '::view-transition-old(root)' },
        );
    })
    .catch(() => {});
}
