import { findUsdaFoods } from './usda-catalog';
import { barcodeSchema } from '../validation/nutrition';

interface CatalogProduct {
  code?: unknown;
  [field: string]: unknown;
  brands?: unknown;
  countries?: string[];
  nutrition_data_per?: unknown;
  product_quantity_unit?: unknown;
  nutriments?: Record<string, unknown>;
}

const titles = [
  'product_name_ro',
  'product_name',
  'product_name_en',
  'product_name_de',
  'product_name_fr',
  'product_name_it',
  'product_name_es',
  'product_name_hu',
  'generic_name_ro',
  'generic_name',
];
const fields = ['code', ...titles, 'brands', 'product_quantity_unit', 'nutriments'].join(',');
const origin = 'https://world.openfoodfacts.org';
const cache = new Map<
  string,
  {
    expires: number;
    foods: (
      | NonNullable<ReturnType<typeof mapProduct>>
      | ReturnType<typeof findUsdaFoods>[number]
    )[];
  }
>();

export function mapProduct(product: CatalogProduct) {
  const title = titles
    .map((key) => product[key])
    .find((name): name is string => typeof name === 'string' && !!name.trim());
  const barcode = barcodeSchema.safeParse(
    typeof product.code === 'number' && Number.isSafeInteger(product.code)
      ? String(product.code)
      : product.code,
  );
  if (!title || !barcode.success) return null;
  const basis = ['ml', 'cl', 'dl', 'l'].includes(
    String(product.product_quantity_unit).trim().toLowerCase(),
  )
    ? 'ml'
    : 'g';
  const value = (key: string, max: number) => {
    const raw = product.nutriments?.[`${key}_100g`];
    if (typeof raw !== 'number' && (typeof raw !== 'string' || !raw.trim())) return null;
    const amount = Number(raw);
    return Number.isFinite(amount) && amount >= 0 && amount <= max ? amount : null;
  };
  const brand =
    typeof product.brands === 'string'
      ? product.brands
      : Array.isArray(product.brands)
        ? product.brands
            .filter((part): part is string => typeof part === 'string')
            .map((part) => part.replace(/^\w{2}:/, '').replaceAll('-', ' '))
            .join(', ')
        : '';
  const kcal = value('energy-kcal', 1000);
  const kj = value('energy-kj', 4200) ?? value('energy', 4200);
  return {
    name: title.trim().slice(0, 160),
    brand: brand.slice(0, 120),
    barcode: barcode.data,
    basis,
    origin: 'open-food-facts' as const,
    values: {
      kcal: kcal ?? (kj === null ? null : kj / 4.184),
      protein: value('proteins', 100),
      carbs: value('carbohydrates', 100),
      fat: value('fat', 100),
    },
  };
}

// A UPC-A can be returned as EAN-13, or padded to GTIN-14 by a scanner.
// Keep EAN-8 and nonzero packaging indicators distinct.
function variants(code: string) {
  const codes = new Set([code]);
  const ean = code.length === 14 && code.startsWith('0') ? code.slice(1) : code;
  codes.add(ean);
  if (ean.length === 12) codes.add('0' + ean);
  if (ean.length === 13 && ean.startsWith('0')) codes.add(ean.slice(1));
  return [...codes];
}

const pending = new Map<string, ReturnType<typeof lookup>>();

export async function findFoods(query: string, exactCode: boolean) {
  const key = `${exactCode}:${query.toLocaleLowerCase('ro')}`;
  const cached = cache.get(key);
  if (cached && cached.expires > Date.now()) return cached.foods;
  const current = pending.get(key);
  if (current) return current;
  const request = lookup(query, exactCode, key);
  pending.set(key, request);
  try {
    return await request;
  } finally {
    pending.delete(key);
  }
}

async function lookup(query: string, exactCode: boolean, key: string) {
  const params = new URLSearchParams({ fields });
  if (!exactCode) {
    params.set('fields', fields + ',countries');
    params.set(
      'q',
      query
        .toLocaleLowerCase('ro')
        .replace(/[^\p{L}\p{N}\s]/gu, ' ')
        .trim(),
    );
    params.set('langs', 'ro,en');
    params.set('page_size', '30');
    if (!params.get('q')) return [];
  }
  const generic = exactCode ? [] : findUsdaFoods(query);
  const unavailable = () =>
    Object.assign(new Error('The food catalog is temporarily unavailable.'), { status: 503 });
  let products: CatalogProduct[] = [];
  const signal = AbortSignal.timeout(5500);
  try {
    for (const code of exactCode ? variants(query) : [query]) {
      const endpoint = exactCode
        ? `${origin}/api/v2/product/${code}`
        : 'https://search.openfoodfacts.org/search';
      const response = await fetch(`${endpoint}?${params}`, {
        headers: { 'User-Agent': 'FitTrack/1.0 (https://fittrack-angular-7ca07.web.app)' },
        signal,
      });
      if (exactCode && response.status === 404) {
        await response.body?.cancel();
        continue;
      }
      if (!response.ok) throw unavailable();
      const json = (await response.json()) as { product?: CatalogProduct; hits?: CatalogProduct[] };
      if (!exactCode) {
        products = json.hits ?? [];
        break;
      }
      const product = json.product;
      if (!product || !mapProduct(product)) continue;
      const returned = String(product.code);
      if (
        returned !== query &&
        (returned.length === 8 ||
          query.length === 8 ||
          returned.padStart(14, '0') !== query.padStart(14, '0'))
      )
        continue;
      products = [{ ...product, code: query }];
      break;
    }
  } catch {
    if (generic.length) return generic;
    throw unavailable();
  }
  const soldInRomania = (product: CatalogProduct) =>
    Number(product.countries?.includes('en:romania') ?? false);
  if (!exactCode) products.sort((a, b) => soldInRomania(b) - soldInRomania(a));
  const packaged = products
    .map(mapProduct)
    .filter((food) => food !== null)
    .filter((food) => exactCode || food.values.kcal !== null)
    .slice(0, 15);
  const foods = [...packaged, ...generic];
  if (cache.size >= 250) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  cache.set(key, { expires: Date.now() + (foods.length ? 600_000 : 60_000), foods });
  return foods;
}
