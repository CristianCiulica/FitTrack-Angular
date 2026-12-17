// Store a tiny outline in icon coordinates so a history page needs no GPS samples.
export function routePreview(points: number[][] = []): number[][] {
  if (!points.length) return [];
  const count = Math.min(points.length, 48);
  const longitudeScale = Math.cos((points[0][0] * Math.PI) / 180);
  const sample = Array.from(
    { length: count },
    (_, i) => points[Math.round((i * (points.length - 1)) / Math.max(1, count - 1))],
  );
  const xs = sample.map((p) => p[1] * longitudeScale);
  const ys = sample.map((p) => -p[0]);
  const left = Math.min(...xs),
    top = Math.min(...ys);
  const width = Math.max(...xs) - left,
    height = Math.max(...ys) - top;
  const scale = 36 / (Math.max(width, height) || 1);
  return sample.map((_, i) => [
    Math.round(24 + (xs[i] - left - width / 2) * scale),
    Math.round(24 + (ys[i] - top - height / 2) * scale),
  ]);
}
