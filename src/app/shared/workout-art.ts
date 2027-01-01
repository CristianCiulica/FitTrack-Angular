// Prefer the main training split over secondary muscle names in a longer title.
const categories: [RegExp, string][] = [
  [/full[ -]?body|total body|whole body|push.pull.leg|\bppl\b/, 'full'],
  [/\bpush\b|bench press|impins/, 'push'],
  [/\bpull\b|pull.?ups?|pulldown|tractiuni/, 'pull'],
  [/\bupper\b/, 'upper'],
  [/lower back|back|\blats?\b|spate|rowing/, 'back'],
  [/\blower\b|squat|deadlift|genuflex/, 'lower'],
  [/glute|fesier|hip thrust/, 'glutes'],
  [/calves|calf|gambe/, 'calves'],
  [/leg|quad|hamstring|picioare|thigh/, 'legs'],
  [/arms?|bicep|tricep|curl|brate/, 'arms'],
  [/chest|pectoral|piept|flys?\b/, 'chest'],
  [/shoulder|deltoid|umeri|overhead press/, 'shoulders'],
  [/\babs\b|core|abdom|plank/, 'core'],
  [/cardio|run|walk|hiit|sprint|treadmill|cycling|alerg/, 'cardio'],
  [/yoga|stretch|mobility|recovery|pilates|warm.up/, 'mobility'],
];
export function workoutArt(title = '') {
  const name = title.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return 'images/training/' + (categories.find(([pattern]) => pattern.test(name))?.[1] ?? 'strength') + '.webp';
}
