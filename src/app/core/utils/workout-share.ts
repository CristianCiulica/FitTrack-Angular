import { romanian, translate } from '../../i18n/language';
export async function createWorkoutSummaryImage(summary: {
  name: string;
  date: string;
  durationSeconds: number;
  sets: number;
  exercises: number;
  hasTimedCardio?: boolean;
  calories: number;
  volume: number | null;
  volumeChange: number | null;
  unit: string;
}): Promise<string> {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Image export unavailable');
  const root = document.documentElement;
  const dark = root.dataset['theme'] === 'dark';
  const theme = getComputedStyle(root);
  const color = (key: string, light: string, night: string) =>
    theme.getPropertyValue('--' + key).trim() || (dark ? night : light);
  const ink = color('ink', '#191c20', '#f2f3f5');
  const muted = color('ink-secondary', '#44474e', '#c4c6cf');
  const accent = color('accent', '#0b57d0', '#a8c7fa');
  const blue = color('mint', '#d3e3fd', '#0842a0');
  const deep = color('deep', '#062e6f', '#d3e3fd');
  const draw = (value: string, x: number, y: number, size: number, paint = ink, width = 320) => {
    ctx.font = '500 ' + size + 'px "Fit Roboto", Roboto, system-ui, sans-serif';
    ctx.fillStyle = paint;
    ctx.fillText(translate(value), x, y, width);
  };
  const rect = (x: number, y: number, width: number, height: number, radius: number, paint: string) => {
    ctx.fillStyle = paint;
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, radius);
    ctx.fill();
  };
  ctx.scale(3, 3);
  ctx.fillStyle = color('page-canvas', '#fff', '#000');
  ctx.fillRect(0, 0, 360, 450);
  const logo = new Image();
  logo.src = new URL('icons/icon-192x192.png', document.baseURI).href;
  await logo.decode();
  ctx.drawImage(logo, 16, 16, 42, 42);
  draw('FitTrack', 62, 43, 18, accent);
  ctx.textAlign = 'right';
  draw(new Date(summary.date.slice(0, 10) + 'T12:00:00').toLocaleDateString(romanian ? 'ro-RO' : 'en-GB', {
    day: 'numeric', month: 'short', year: 'numeric',
  }), 340, 42, 13, muted, 145);
  ctx.textAlign = 'left';

  // Allow long custom titles to wrap without colliding with the statistics.
  const title = translate(summary.name.trim());
  ctx.font = '500 29px "Fit Roboto", Roboto, system-ui, sans-serif';
  let split = title.length;
  if (ctx.measureText(title).width > 320) {
    const center = Math.floor(title.length / 2);
    const left = title.lastIndexOf(' ', center);
    const right = title.indexOf(' ', center);
    const nearest = left > 0 && (right < 0 || center - left < right - center) ? left : right;
    split = nearest > title.length / 4 && nearest < title.length * .75 ? nearest : center;
    if (/^[\uDC00-\uDFFF]/.test(title.slice(split))) split++;
  }
  draw(title.slice(0, split).trim(), 20, split < title.length ? 95 : 112, 29);
  if (split < title.length) draw(title.slice(split).trim(), 20, 127, 29);
  draw(summary.sets + (summary.hasTimedCardio ? ' steps' : ' sets') + ' completed', 20, 153, 14, muted);
  const tile = (x: number, y: number, label: string, value: string, fill: string, text: string) => {
    rect(x, y, 155, 94, 20, fill);
    draw(label, x + 14, y + 29, 13, text, 127);
    draw(value, x + 14, y + 70, 26, text, 127);
  };
  const minutes = Math.floor(summary.durationSeconds / 60);
  const clock = minutes + 'm ' + (summary.durationSeconds % 60) + 's';
  const format = (load: number) => load.toLocaleString(romanian ? 'ro-RO' : 'en-GB', { maximumFractionDigits: 1 }) + ' ' + summary.unit;
  tile(20, 175, 'Duration', clock, blue, deep);
  tile(185, 175, 'Est. energy', summary.calories + ' kcal', color('peach', '#ffe1c5', '#492e1c'), color('rust', '#924b17', '#ffcda0'));
  tile(20, 279, summary.volume === null ? 'Steps' : 'Volume',
    summary.volume === null ? String(summary.sets) : format(summary.volume),
    color('lav', '#e7dfff', '#372e4d'), color('violet', '#5c4691', '#d9c7ff'));
  tile(185, 279, 'Exercises', String(summary.exercises), color('lime', '#e4f4ac', '#32431b'), color('olive', '#405412', '#e4f4ac'));
  const delta = summary.volumeChange;
  const caption = summary.volume === null || delta === null
    ? 'Workout completed'
    : (delta > 0 ? '+' : '') + format(delta) + ' vs previous session';
  rect(20, 389, 320, 42, 21, color('surface', '#f0f4f9', '#15171b'));
  draw(caption, 36, 415, 14, accent, 288);
  return canvas.toDataURL('image/png');
}
