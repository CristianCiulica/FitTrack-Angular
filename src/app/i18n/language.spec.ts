import { describe, expect, it, vi, afterEach } from 'vitest';

describe('FitTrack language', () => {
  afterEach(() => {
    localStorage.removeItem('fittrack_language');
    vi.resetModules();
  });

  it('localizes live UI, accessible names and titles without translating user data', async () => {
    localStorage.setItem('fittrack_language','ro');
    const { observeLanguage, translate } = await import('./language');
    const doc = document.implementation.createHTMLDocument('Settings · FitTrack');
    doc.body.innerHTML = '<button aria-label="Close">Settings</button><div translate="no">Home</div>';
    const observer = observeLanguage(doc);
    try {
      expect(doc.documentElement.lang).toBe('ro');
      expect(doc.querySelector('button')?.textContent).toBe('Setări');
      expect(doc.querySelector('button')?.getAttribute('aria-label')).toBe('Închide');
      expect(doc.querySelector('div')?.textContent).toBe('Home');
      doc.querySelector('button')!.textContent = 'See your breakfast';
      doc.title = 'Home · FitTrack';
      await Promise.resolve();
      expect(doc.title).toBe('Acasă · FitTrack');
      expect(doc.querySelector('button')?.textContent).toBe('Vezi micul dejun');
      expect(translate('10 sets completed')).toBe('10 serii finalizate');
    } finally { observer?.disconnect(); }
  });

  it('preserves explicit English', async () => {
    localStorage.setItem('fittrack_language','en');
    const { translate, chooseLanguage } = await import('./language');
    expect(translate('Settings')).toBe('Settings');
    expect(chooseLanguage('fr')).toBe(false);
    expect(localStorage.getItem('fittrack_language')).toBe('en');
  });
});
