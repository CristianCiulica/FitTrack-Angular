// These standalone pages also open directly from the mobile settings screen.
(() => {
  let choice;
  try { choice = localStorage.getItem('fittrack_theme'); } catch { return; }
  const root = document.documentElement;
  if (['black', 'dark', 'olive'].includes(choice)) root.style.colorScheme = 'dark';
  if (['blue', 'light'].includes(choice)) root.style.colorScheme = 'light';
  if (choice === 'blue') root.style.setProperty('--info-canvas', '#e3efff');
  if (choice === 'black') root.style.setProperty('--info-canvas', '#000000');
})();
