import { DestroyRef, NgZone, inject } from '@angular/core';

// Move the routed page only. Navigation and overlays stay fixed.
export function installEdgeScroll() {
  const destroy = inject(DestroyRef);
  inject(NgZone).runOutsideAngular(() => {
    const controller = new AbortController();
    const options = { passive: true, signal: controller.signal };
    let page: HTMLElement | null = null;
    let x = 0, y = 0, pull = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let spring: Animation | undefined;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)');

    function target(event: Event) {
      if (window.innerWidth <= 900 || reduced?.matches || !(event.target instanceof Element) ||
          event.target.closest('dialog, input, textarea, select, [contenteditable], .map, .run-layout, .workout-live, .cdk-overlay-container')) return null;
      const root = event.target.closest<HTMLElement>('ft-navigation > router-outlet + *');
      if (!root || root.offsetHeight === 0) return null;
      for (let node = event.target; node && node !== root; node = node.parentElement!) {
        if (node.scrollHeight > node.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(node).overflowY)) return null;
      }
      return root;
    }

    function release() {
      clearTimeout(timer);
      if (page && pull) {
        const offset = page.style.translate;
        page.style.removeProperty('translate');
        if (!reduced?.matches && page.animate) {
          spring = page.animate([{translate:offset},{translate:'0 0px'}],
            { duration:370, easing:'cubic-bezier(.18,.94,.33,1.14)' });
        }
      }
      page = null;
      pull = 0;
    }

    function move(delta: number) {
      if (!page) return;
      const bottom = document.documentElement.scrollHeight - innerHeight;
      if (!pull && !((delta > 0 && scrollY <= 0) || (delta < 0 && scrollY >= bottom - 1))) return;
      if (pull && (pull + delta) * pull <= 0) return release();
      spring?.cancel();
      pull = Math.max(-320, Math.min(320, pull + delta));
      const distance = Math.sign(pull) * 55 * (1 - Math.exp(-Math.abs(pull) / 135));
      page.style.translate = '0 ' + distance + 'px';
    }

    document.addEventListener('touchstart', event => {
      release();
      if (event.touches.length !== 1) return;
      page = target(event);
      x = event.touches[0].clientX;
      y = event.touches[0].clientY;
    }, options);
    document.addEventListener('touchmove', event => {
      if (!page) return;
      const finger = event.touches[0];
      if (event.touches.length !== 1 || Math.abs(finger.clientX - x) > Math.abs(finger.clientY - y) + 6) return release();
      move(finger.clientY - y);
      x = finger.clientX;
      y = finger.clientY;
    }, options);
    for (const name of ['touchend','touchcancel']) document.addEventListener(name, release, options);
    document.addEventListener('wheel', event => {
      if (event.ctrlKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
      const root = target(event);
      if (root !== page) release();
      if (!root) return;
      page = root;
      move(-Math.sign(event.deltaY) * Math.min(48, Math.abs(event.deltaY) * .55));
      clearTimeout(timer);
      timer = setTimeout(release, 85);
    }, options);
    destroy.onDestroy(() => { controller.abort(); release(); spring?.cancel(); });
  });
}
