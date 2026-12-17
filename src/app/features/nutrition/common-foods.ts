import { Food } from '../../core/models/nutrition.model';

function staple(name: string, label: string, size: number, kcal: number, protein: number,
  carbs: number, fat: number, aliases = '', basis: 'g' | 'ml' = 'g') {
  const food: Food = { name, basis, origin: 'manual', values: { kcal, protein, carbs, fat } };
  return { food, label, size, aliases };
}

// Generic estimates per 100 g (or 100 ml). Piece weights refer to the edible part.
export const commonFoods = [
  staple('Ou fiert', 'ou fără coajă', 50, 155, 12.6, 1.1, 10.6, 'ouă eggs'),
  staple('Ou crud', 'ou fără coajă', 50, 143, 12.6, 0.7, 9.5, 'ouă eggs'),
  staple('Pâine albă', 'felie', 30, 265, 9, 49, 3.2, 'bread'),
  staple('Pâine integrală', 'felie', 30, 247, 13, 41, 3.4, 'bread'),
  staple('Pâine de secară', 'felie', 35, 259, 8.5, 48, 3.3, 'bread'),
  staple('Chiflă simplă', 'chiflă', 60, 270, 9, 50, 3.5, 'chifle'),
  staple('Lapte 3,5%', 'pahar', 250, 64, 3.3, 4.8, 3.5, 'milk', 'ml'),
  staple('Lapte 1,5%', 'pahar', 250, 46, 3.3, 4.8, 1.5, 'milk', 'ml'),
  staple('Iaurt natural 2%', 'pahar mic', 125, 53, 3.8, 4.9, 2),
  staple('Chefir simplu', 'pahar', 200, 55, 3.3, 4.5, 2.5, 'kefir', 'ml'),
  staple('Telemea de vacă', 'felie', 30, 265, 16, 2, 22),
  staple('Cașcaval', 'felie', 25, 350, 25, 1.5, 27),
  staple('Brânză de vaci', 'lingură', 25, 98, 11, 3.4, 4.3),
  staple('Smântână 20%', 'lingură', 15, 204, 2.5, 3.4, 20),
  staple('Unt 82%', 'linguriță', 5, 744, 0.6, 0.6, 82),
  staple('Banană', 'banană fără coajă', 118, 89, 1.1, 22.8, 0.3, 'banane'),
  staple('Măr', 'măr mediu', 180, 52, 0.3, 13.8, 0.2, 'mere apple'),
  staple('Pară', 'pară medie', 175, 57, 0.4, 15.2, 0.1, 'pere'),
  staple('Portocală', 'portocală fără coajă', 130, 47, 0.9, 11.8, 0.1, 'portocale'),
  staple('Mandarină', 'mandarină fără coajă', 80, 53, 0.8, 13.3, 0.3, 'mandarine'),
  staple('Prună', 'prună fără sâmbure', 65, 46, 0.7, 11.4, 0.3, 'prune'),
  staple('Roșie', 'roșie medie', 120, 18, 0.9, 3.9, 0.2, 'roșii tomate'),
  staple('Castravete', 'castravete mic', 100, 15, 0.7, 3.6, 0.1, 'castraveți'),
  staple('Ardei gras', 'ardei mediu', 120, 26, 1, 6, 0.2),
  staple('Morcov', 'morcov mediu', 60, 41, 0.9, 9.6, 0.2, 'morcovi'),
  staple('Cartof fiert', 'cartof mediu', 150, 87, 1.9, 20, 0.1, 'cartofi'),
  staple('Orez fiert', 'porție', 150, 130, 2.7, 28.2, 0.3),
  staple('Paste fierte', 'porție', 180, 158, 5.8, 30.9, 0.9),
  staple('Mămăligă simplă', 'porție', 150, 70, 1.5, 15, 0.3),
  staple('Fasole boabe fiartă', 'porție', 150, 127, 8.7, 22.8, 0.5),
  staple('Fulgi de ovăz', 'porție', 40, 379, 13.2, 67.7, 6.5),
  staple('Piept de pui la grătar', 'porție', 150, 165, 31, 0, 3.6),
  staple('Ton în suc propriu, scurs', 'porție', 100, 116, 25.5, 0, 0.8),
  staple('Miere', 'linguriță', 7, 304, 0.3, 82.4, 0),
  staple('Zahăr', 'linguriță', 4, 400, 0, 100, 0),
  staple('Ulei de floarea-soarelui', 'linguriță', 5, 828, 0, 0, 92, '', 'ml'),
];

function normalize(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/,/g, '.').trim();
}

export function searchCommonFoods(query: string) {
  const words = normalize(query).split(/\s+/);
  return commonFoods.filter(({ food, aliases }) => {
    const name = normalize(food.name + ' ' + aliases);
    return words.every(word => name.includes(word));
  }).map(item => item.food);
}

export function commonPortion(food: Food) {
  if (food.barcode || food.brand || food.origin !== 'manual') return undefined;
  return commonFoods.find(item => item.food.name === food.name && item.food.basis === food.basis);
}
