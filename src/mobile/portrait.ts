// Device orientation is independent of viewport height while the keyboard is open.
export function preferPortrait() {
  const cleanup = mobileViewport();
  const phone = matchMedia('(pointer: coarse) and (max-device-width: 600px), (pointer: coarse) and (max-device-height: 600px)');
  const orientation = screen.orientation as ScreenOrientation & {
    lock?: (mode: 'portrait') => Promise<void>;
  };
  const ask = () => {
    if (phone.matches) orientation?.lock?.('portrait').catch(() => undefined);
  };
  const hint = document.createElement('dialog');
  hint.className = 'portrait-hint';
  hint.textContent = 'Turn your phone upright to continue';
  hint.addEventListener('cancel', event => event.preventDefault());
  const update = () => {
    const sideways = typeof window.orientation === 'number'
      ? Math.abs(window.orientation) === 90
      : orientation?.type?.startsWith('landscape') ?? screen.width > screen.height;
    if (phone.matches && sideways) {
      if (!hint.isConnected) document.body.append(hint);
      if (!hint.open) hint.showModal();
    } else if (hint.open) hint.close();
  };
  orientation?.addEventListener('change', update);
  window.addEventListener('orientationchange', update);
  window.addEventListener('resize', update);
  document.addEventListener('fullscreenchange', ask);
  document.addEventListener('pointerup', ask, { once: true });
  ask();
  update();
  return () => {
    orientation?.removeEventListener('change', update);
    window.removeEventListener('orientationchange', update);
    window.removeEventListener('resize', update);
    document.removeEventListener('fullscreenchange', ask);
    document.removeEventListener('pointerup', ask);
    cleanup();
    hint.remove();
  };
}

// VisualViewport also covers Safari, where the layout viewport stays tall behind the keyboard.
function mobileViewport() {
  const small = matchMedia('(max-width:900px)');
  const viewport = window.visualViewport;
  const root = document.documentElement;
  let frame = 0;
  let settled = 0;
  const adjust = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const field = document.activeElement;
      const editing = small.matches && field instanceof HTMLElement &&
        field.matches('input:not([type=checkbox],[type=radio],[type=range],[type=file]),textarea,[contenteditable=true]');
      if (!editing) {
        root.style.removeProperty('--keyboard-gap');
        root.removeAttribute('data-soft-keyboard');
        return;
      }
      const top = viewport?.offsetTop ?? 0;
      const height = viewport?.height ?? innerHeight;
      const gap = Math.max(0, innerHeight - height - top);
      root.toggleAttribute('data-soft-keyboard', gap > 0);
      root.style.setProperty('--keyboard-gap', gap + 'px');
      const box = field.getBoundingClientRect();
      if (box.bottom > top + height - 54 || box.top < top + 90) {
        field.scrollIntoView({block:'center', inline:'nearest', behavior:'instant'});
      }
    });
  };
  const focus = () => {
    if (document.activeElement?.matches("input,textarea")) adjust();
    clearTimeout(settled);
    settled = window.setTimeout(adjust, 350);
  };
  const blockGesture = (event: Event) => {
    if (small.matches && !(event.target instanceof Element && event.target.closest('.leaflet-container')) &&
      (!('touches' in event) || (event as TouchEvent).touches.length > 1)) event.preventDefault();
  };
  const controller = new AbortController();
  const signal = controller.signal;
  for (const type of ['gesturestart','gesturechange','touchmove']) {
    document.addEventListener(type, blockGesture, {signal, passive:false});
  }
  document.addEventListener('focusin', focus, {signal});
  document.addEventListener('focusout', focus, {signal});
  viewport?.addEventListener('resize', adjust, {signal});
  window.addEventListener('resize', adjust, {signal});
  return () => { controller.abort(); cancelAnimationFrame(frame); clearTimeout(settled); };
}
