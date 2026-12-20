import { display, parseLength, series, sites, Log } from './measurements';

describe('Body measurements', () => {
  it('accepts localized decimals, keeps inches accurate and rejects invalid input', () => {
    expect(parseLength('32,75','in')).toBeCloseTo(83.185);
    expect(display(83.82,'in')).toBe(33);
    for (const bad of ['', '-2', '1e2', '0', '401', '1.234', 'NaN']) {
      expect(parseLength(bad,'cm')).toBeNull();
    }
  });
  it('keeps left and right distinct and charts sparse logs in calendar order', () => {
    expect(new Set(sites.map(s => s.key)).size).toBe(13);
    const logs: Log[] = [
      {date:'2026-03-31', cm:{leftArm:32},revision:1},
      {date:'2026-03-30', cm:{rightArm:34},revision:1},
      {date:'2026-03-02', cm:{leftArm:32},revision:2},
      {date:'2026-03-01', cm:{leftArm:31},revision:1},
    ];
    const line = series(logs,'leftArm',30,'2026-03-31');
    expect(line.map(p => p.date)).toEqual(['2026-03-02','2026-03-31']);
    expect(line.map(p => p.y)).toEqual([50,50]);
    expect(series(logs,'rightArm',0,'2026-03-31')[0].value).toBe(34);
    expect(series(logs,'hips',0,'2026-03-31')).toEqual([]);
  });
});
