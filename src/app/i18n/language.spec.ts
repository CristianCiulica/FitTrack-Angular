import { describe, expect, it, afterEach } from 'vitest';

describe('FitTrack language', () => {
  afterEach(() => {
    localStorage.removeItem('fittrack_language');
  });

  it('localizes live UI, accessible names and titles without translating user data', async () => {
    localStorage.setItem('fittrack_language','ro');
    const { observeLanguage, translate, preference } = await import('./language');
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
      expect(translate('10 sets completed', preference())).toBe('10 serii finalizate');
    } finally { observer?.disconnect(); }
  });

  it('preserves explicit English', async () => {
    localStorage.setItem('fittrack_language','en');
    const { translate, chooseLanguage, preference } = await import('./language');
    expect(translate('Settings', preference())).toBe('Settings');
    expect(chooseLanguage('fr')).toBe(false);
    expect(localStorage.getItem('fittrack_language')).toBe('en');
  });
});

it('translates interpolated dashboard and nutrition labels', async () => {
  const { translate } = await import('./language');
  for (const [source, expected] of [
    ['0,00 km recorded','0,00 km parcurși'],
    ['View diary ›','Vezi jurnalul ›'],
    ['Total time','Timp total'],
    ['sâm., 2 ian. · 1 entry','sâm., 2 ian. · 1 înregistrare'],
    ['29% of energy','29% din energie'],
    ['Protein 17,5 g','Proteine 17,5 g'],
    ['Energy split · 29% protein · 33% carbs · 38% fat','Distribuția caloriilor · 29% proteine · 33% carbohidrați · 38% grăsimi'],
  ]) {
    expect(translate(source,'ro')).toBe(expected);
    expect(translate(expected,'ro')).toBe(expected);
    expect(translate(source,'en')).toBe(source);
  }
});
