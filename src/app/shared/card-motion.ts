import { Router, ViewTransitionInfo } from '@angular/router';
import { inject } from '@angular/core';
import { motion } from './motion';

let origin: { box: DOMRect; from: string; to: string } | undefined;

export function captureCard(e: MouseEvent) {
  origin = undefined;
  if (window.matchMedia?.('(max-width:900px)').matches || !motion() || e.metaKey || e.ctrlKey || e.shiftKey) return;
  const link = (e.target as Element)?.closest?.('a');
  const card = link?.closest('.dash-card,.start-cta,.dashboard-account,.measurement-link,section');
  if (
    link?.matches('.dashboard-account, [data-window="back"], [aria-label^="Back"]') ||
    !link ||
    !card ||
    link.closest('aside') ||
    !link.closest('ft-navigation')
  )
    return;
  const box = card.getBoundingClientRect();
  origin = { box, from: location.pathname, to: link.pathname };
}
export function expandCard({ transition }: ViewTransitionInfo) {
  const router = inject(Router);
  const nav = router.currentNavigation();
  const next = nav?.finalUrl?.toString().split(/[?#]/)[0];
  const previous = router.url.split(/[?#]/)[0];
  const box =
    nav?.trigger === 'imperative' &&
    origin &&
    next &&
    origin.to.endsWith(next) &&
    origin.from.endsWith(previous)
      ? origin.box
      : undefined;
  origin = undefined;
  if (!box || !motion() || box.bottom <= 0 || box.top >= innerHeight) {
    transition.skipTransition();
    return;
  }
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
        pseudoElement: '::view-transition-new(root)',
      });
    })
    .catch(() => {});
}
