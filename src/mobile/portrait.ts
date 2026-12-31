// Device orientation is independent of viewport height while the keyboard is open.
export function preferPortrait() {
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
    hint.remove();
  };
}
