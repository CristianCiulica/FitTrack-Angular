import { ro } from './ro';

export type Language = 'en' | 'ro';
const key = 'fittrack_language';

export function preference(): Language {
  try {
    const saved = localStorage.getItem(key);
    if (saved === 'en' || saved === 'ro') return saved;
  } catch { /* Private browsing may disable device storage. */ }
  return typeof navigator !== 'undefined' && /^ro(-|$)/i.test(navigator.language) ? 'ro' : 'en';
}

export const language = preference();
export const romanian = language === 'ro';

export function chooseLanguage(value: string): boolean {
  if (value !== 'ro' && value !== 'en') return false;
  try {
    localStorage.setItem(key, value);
  } catch { return false; }
  // Angular pipes, date adapters and overlays capture their locale at bootstrap.
  if (value !== language) location.reload();
  return true;
}

const meals: Record<string,string> = {
  breakfast:'micul dejun', lunch:'prânzul', dinner:'cina', snacks:'gustările', snack:'gustarea'
};

function lookup(s: string): string {
  if (Object.hasOwn(ro, s)) return ro[s];
  if (s.endsWith(' · FitTrack')) return lookup(s.slice(0,-11)) + ' · FitTrack';
  if (s === 'Total time') return 'Timp total';
  if (s === 'Logged time') return 'Timp înregistrat';
  if (s === 'View diary ›') return 'Vezi jurnalul ›';
  if (s === 'Upper Body Hypertrophy · Chest, Shoulders and Triceps') return 'Hipertrofie pentru partea superioară · piept, umeri și triceps';
  if (/^[\d.,]+ (km|mi) recorded$/.test(s)) return s.replace(' recorded',' parcurși');
  if (/^\d+% (of|din) energy$/.test(s)) return s.replace(/ (of|din) energy$/, ' din energie');
  if (/^(Protein|Carbs|Fat) [\d.,—]+ ?g$/.test(s)) return s.replace(/^\w+/, k=>lookup(k));
  if (/^(Energy split|\d+% (protein|carbs|fat))/.test(s)) {
    return s.replace(/^Energy split/,'Distribuția caloriilor').replace(/% protein/g,'% proteine')
      .replace(/% carbs/g,'% carbohidrați').replace(/% fat/g,'% grăsimi');
  }
  if (/(?:^|· )\d+ entr(?:y|ies)$/.test(s)) return s.replace(/ entry$/,' înregistrare').replace(/ entries$/,' înregistrări');
  const meal = s.match(/^(See your|Hide|Scan for) (breakfast|lunch|dinner|snacks?)$/i);
  if (meal) return lookup(meal[1]) + ' ' + meals[meal[2].toLowerCase()];
  if (/^(\d+) steps · not added to workouts$/.test(s)) return s.replace(/ steps .+$/, ' pași · neadăugați la antrenamente');
  if (/^\d+ more exercises$/.test(s)) return s.replace(' more exercises', ' exerciții în plus');
  if (/^\d+ active days out of/.test(s)) return s.replace(/^(\d+) active days out of (\d+)\. Peak of (\d+) activities in a day\.$/,'$1 zile active din $2. Maximum $3 activități într-o zi.');
  if (/^[\d.,+%~−/ :·×–\-]+(?:workouts|sets|exercises|reps|sessions|days|minutes|steps|activities|of|active days|seconds remaining)\b/.test(s) || / · \d+ exercises?$/.test(s)) {
    return s.replace(/\b(active days|seconds remaining|days logged|workouts|sets|exercises?|reps|sessions|days|minutes|steps|activities|of|left|logged|recorded|completed)\b/g,
      k => k === 'active days' ? 'zile active' : k === 'seconds remaining' ? 'secunde rămase' : k === 'days logged' ? 'zile completate' : lookup(k));
  }
  return s
    .replace(/^You have (\d+) unsaved sets?\. Finish and save to keep them, or discard the workout\.$/,'Serii nesalvate: $1. Încheie și salvează pentru a le păstra sau renunță la antrenament.')
    .replace(/^Remove the entry for (.+)\?$/, 'Ștergi înregistrarea din $1?')
    .replace(/^Remove all measurements for (.+)\?$/, 'Ștergi toate măsurătorile din $1?')
    .replace(/^Weak GPS signal \(~(\d+)m\)\. Waiting for a better fix\.$/,'Semnal GPS slab (~$1 m). Se așteaptă o poziție mai precisă.')
    .replace(/^(GPS stable|GPS ready|Calibrating GPS|Run tracking active)\. Accuracy (?:is )?~(\d+)m\.$/,(_,k,n)=>lookup(k)+'. Precizie ~'+n+' m.')
    .replace(/^Tracking started with a weak signal \(~(\d+)m\)\.$/,'Înregistrare pornită cu semnal slab (~$1 m).')
    .replace(/^Calibrating GPS\. Keep still for (\d+)s\.$/,'Se calibrează GPS-ul. Stai pe loc $1 s.')
    .replace(/^Weight in (kg|lb)$/, 'Greutate în $1')
    .replace(/^of ([\d.,]+) kcal$/, 'din $1 kcal')
    .replace(/^(\d+) (?:kcal\/day)$/, '$1 kcal/zi')
    .replace(/^· Set (\d+) of (\d+)$/, '· Seria $1 din $2')
    .replace(/, (activity recorded|workout recorded)$/, (_,k)=>', '+lookup(k))
    .replace(/^Barcode detected · (\d+) · Finding product…$/, 'Cod detectat · $1 · Se caută produsul…')
    .replace(/^Values per 100 (g|ml)$/, 'Valori la 100 $1')
    .replace(/^(\d+) sets completed$/, '$1 serii finalizate')
    .replace(/^(\d+) steps completed$/, '$1 pași înregistrați')
    .replace(/^(.+ (?:kg|lb)) vs (?:last|previous) session$/, '$1 față de sesiunea anterioară')
    .replace(/^(\d+) min active prep · (Low|Medium|High) cost$/, (_,n,c)=> n+' min de pregătire · cost '+lookup(c).toLowerCase())
    .replace(/^(\d+) (sets|reps|sessions|days|workouts|steps|minutes|weigh-ins|day|activities|activity|exercise|set|workout)\b/, (_,n,k)=>n+' '+lookup(k))
    .replace(/^(\d+) of (\d+)/,'$1 din $2')
    .replace(/^(Exercise|EXERCISE|Set|Day|Session|Page|Use set|Set 1 of) (\d+)(?: (of|OF) (\d+))?/, (_,k,n,of,total)=>lookup(k)+' '+n+(of?' din '+total:''))
    .replace(/^(Chest|Right|Left|Weight|Height|Age|Protein|Fat|Carbs|Energy|Calories|Volume|Exercise|Duration|Distance|Time|Goal|Steps|Pace|Today|History|Settings|Workout saved|Personal best|Set details|Weight history|This month|Duration|Previous duration|Latest|Recorded|Food|Calories left)(?= [·(›/]|:)/, k=>lookup(k))
    .replace(/^(\d+) (saved|logged|recorded|completed|left today|of 7 days logged)$/, (_,n,k)=>n+' '+lookup(k))
    .replace(/^(\d+ (?:of |din )?[\d., ]*kcal) (left|logged)$/, (_,n,k)=>n+' '+lookup(k))
    .replace(/^(Scan for|Delete|Remove|Swap|Alternatives for|Edit weight for|Delete weight for|Add) (.+)$/, (_,k,n)=>lookup(k)+' '+n);
}

export function translate(value: string, locale: Language = language): string {
  if (locale !== 'ro' || !/[a-z]/i.test(value)) return value;
  const core = value.trim();
  const normalized = core.replace(/\s+/g,' ');
  const translated = lookup(normalized);
  return translated === normalized ? value : value.replace(core, ()=>translated);
}

// Angular renders both inline and lazy templates, including CDK overlays outside app-root.
// Process only changed text and accessible labels. Never write HTML or form values.
const attributes = ['aria-label','aria-description','aria-valuetext','title','placeholder','alt'];
const excluded = 'script,style,textarea,code,pre,[contenteditable=true],[translate=no],.leaflet-control-attribution';
function localize(node: Node) {
  if (node.nodeType === Node.TEXT_NODE) {
    if (!node.parentElement || node.parentElement.closest(excluded)) return;
    if (node.parentElement.classList.contains('desktop-history') && node.nodeValue?.trim() === 'Activity') {
      node.nodeValue = '';
      return;
    }
    const before = node.nodeValue || '';
    const after = translate(before, 'ro');
    if (before !== after) node.nodeValue = after;
  } else if (node instanceof Element && !node.closest(excluded)) {
    for (const attr of attributes) {
      const before = node.getAttribute(attr);
      if (!before) continue;
      const after = translate(before, 'ro');
      if (before !== after) node.setAttribute(attr,after);
    }
  }
}

export function observeLanguage(doc: Document, locale: Language = preference()) {
  doc.documentElement.lang = locale;
  if (locale !== 'ro') return;
  const visit = (root: Node) => {
    localize(root);
    const walker = doc.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) localize(walker.currentNode);
  };
  visit(doc.body);
  const observer = new MutationObserver(records=>{
    for (const record of records) {
      if (record.type === 'childList') record.addedNodes.forEach(visit);
      else localize(record.target);
    }
  });
  observer.observe(doc.body,{childList:true,subtree:true,characterData:true,attributeFilter:attributes});
  const title = doc.querySelector('title');
  if (title) {
    visit(title);
    observer.observe(title,{childList:true,subtree:true,characterData:true});
  }
  return observer;
}
