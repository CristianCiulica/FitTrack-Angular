export const sites = [
  { key: 'waist', name: 'Waist', tip: 'Halfway between the lowest rib and the hip bone. Breathe out normally.' },
  { key: 'hips', name: 'Hips', tip: 'Around the widest point of your hips and seat, feet together.' },
  { key: 'chest', name: 'Chest', tip: 'Around the fullest part of the chest, with arms relaxed.' },
  { key: 'shoulders', name: 'Shoulders', tip: 'Around both shoulders at their widest point, arms by your sides.' },
  { key: 'neck', name: 'Neck', tip: 'Around the base of the neck, looking straight ahead.' },
  ...(['Arm', 'Forearm', 'Thigh', 'Calf'] as const).flatMap(part =>
    (['left', 'right'] as const).map(side => ({
      key: (side + part) as `${typeof side}${typeof part}`,
      name: (side === 'left' ? 'Left ' : 'Right ') + part.toLowerCase(),
      tip: {Arm: 'Midway between shoulder and elbow, arm relaxed.',
        Forearm: 'Around the widest part of the forearm, hand relaxed.',
        Thigh: 'Midway between the hip crease and knee, weight evenly distributed.',
        Calf: 'At the widest point, standing with both feet flat.'}[part],
    }))),
] as const;
export type Site = typeof sites[number];
export type Key = Site['key'];
export type Values = Partial<Record<Key, number>>;
export interface Log {date: string; cm: Values; revision: number}
export type Unit = 'cm' | 'in';
export function display(cm: number, unit: Unit) {
  return Math.round(cm * 10 / (unit === 'in' ? 2.54 : 1)) / 10;
}
export function parseLength(text: string, unit: Unit) {
  const clean = text.trim().replace(',', '.');
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(clean)) return null;
  const cm = Number(clean) * (unit === 'in' ? 2.54 : 1);
  return cm >= 1 && cm <= 400 ? Math.round(cm * 10000) / 10000 : null;
}
export function series(logs: Log[], key: Key, days: number, today: string) {
  const end = Date.parse(today);
  const rows = logs.filter(log => log.cm[key] !== undefined &&
    (!days || end - Date.parse(log.date) < days * 86400000)).reverse();
  if (!rows.length) return [];
  let min = Infinity, max = -Infinity;
  for (const log of rows) {
    min = Math.min(min, log.cm[key]!);
    max = Math.max(max, log.cm[key]!);
  }
  const start = Date.parse(rows[0].date);
  const span = Date.parse(rows[rows.length-1].date) - start;
  return rows.map(log => ({
    date: log.date, value: log.cm[key]!,
    x: span ? 6 + 308 * (Date.parse(log.date) - start) / span : 160,
    y: max > min ? 88 - 76 * (log.cm[key]! - min) / (max-min) : 50,
  }));
}
