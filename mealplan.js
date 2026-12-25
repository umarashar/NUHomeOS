// The sums behind meal planning: quantities, what has to be bought, and which meal each thing is for.
export const SLOTS = ['breakfast', 'lunch', 'dinner', 'snack'];
export const mealId = (day, slot) => day + '_' + slot;

// Things most kitchens already have, in the three languages: left unticked to begin with.
const PANTRY = /^(salt|sugar|oil|cooking oil|pepper|black pepper|water|soy sauce|vinegar|garam|gula|minyak|minyak masak|minyak goreng|lada|lada hitam|lada sulah|merica|air|kicap|kecap|cuka)$/i;
export const inPantry = (name) => PANTRY.test(String(name).trim());

const SCALE = { kg: ['g', 1000], g: ['g', 1], l: ['ml', 1000], ml: ['ml', 1] };
const SPLIT = /^(\d+(?:[.,]\d+)?)\s*(\p{L}.*)?$/u;
const round = (n) => String(Math.round(n * 100) / 100);
// 500 g and 1 kg become 1.5 kg; 3 and 2 become 5; anything that does not add up is written side by side.
export function addQty(list) {
  const sums = new Map(), odd = [];
  for (const q of list.map((x) => String(x || '').trim()).filter(Boolean)) {
    const m = q.match(SPLIT);
    if (!m) { if (!odd.includes(q)) odd.push(q); continue; }
    const n = Number(m[1].replace(',', '.')), unit = (m[2] || '').trim();
    const [base, times] = SCALE[unit.toLowerCase()] || [unit.toLowerCase(), 1];
    const old = sums.get(base);
    sums.set(base, { n: (old?.n || 0) + n * times, unit: old?.unit ?? unit, scaled: !!SCALE[unit.toLowerCase()] });
  }
  const out = [...sums].map(([base, s]) => {
    if (s.scaled) return s.n >= 1000 ? round(s.n / 1000) + (base === 'g' ? ' kg' : ' l') : round(s.n) + ' ' + base;
    return round(s.n) + (s.unit ? ' ' + s.unit : '');
  });
  return [...out, ...odd].join(' + ').slice(0, 40);
}

// One ingredient a line: "Chicken, 500 g", "500 g chicken" or just "Salt".
const MEASURE = 'kg|g|mg|ml|l|cups?|tbsp|tsp|cawan|sudu besar|sudu teh|sdm|sdt|gelas|bunch(?:es)?|ikat|cloves?|ulas|siung|slices?|keping|pieces?|biji|ekor|buah|lembar|helai|cans?|tins?|packs?|packets?|pek|bungkus|inch|inci|cm|handful';
const FRONT = new RegExp(`^(\\d+(?:[.,/]\\d+)?\\s*(?:(?:${MEASURE})\\b\\.?)?)\\s+(?:of\\s+)?(\\p{L}.*)$`, 'iu');
export function readIngredients(text) {
  const seen = new Set();
  return String(text || '').split(/\n/).map((line) => line.replace(/^[\s•*–—-]+/, '').trim()).filter(Boolean).map((line) => {
    const comma = line.lastIndexOf(',');
    if (comma > 0 && line.slice(comma + 1).trim()) return { name: line.slice(0, comma).trim(), qty: line.slice(comma + 1).trim() };
    const front = line.match(FRONT);
    return front ? { name: front[2].trim(), qty: front[1].trim() } : { name: line.replace(/,$/, ''), qty: '' };
  }).map((x) => ({ name: (x.name[0].toUpperCase() + x.name.slice(1)).slice(0, 60), qty: x.qty.slice(0, 30) }))
    .filter((x) => !seen.has(x.name.toLowerCase()) && seen.add(x.name.toLowerCase())).slice(0, 40);
}
export const writeIngredients = (items) => (items || []).map((x) => x.name + (x.qty ? ', ' + x.qty : '')).join('\n');

const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
export const findItem = (shopping, name) => shopping.find((i) => same(i.name, name));
const wanted = (i) => !!i && !i.gone && i.status === 'need';

// Everything these meals need, each thing once, with the meals it is for.
// state: 'listed' (on the list for all of them), 'bought', 'home' (we have it, left unticked) or 'need' (ticked).
export function ingredientsFor(meals, recipes, shopping) {
  const rows = new Map();
  for (const m of meals) {
    for (const x of recipes.find((r) => r.id === m.recipe)?.items || []) {
      const key = x.name.toLowerCase();
      const row = rows.get(key) || { key, name: x.name, parts: {} };
      row.parts[m.id] = x.qty || '';
      if (!m.have?.includes(key)) row.ask = true;
      rows.set(key, row);
    }
  }
  return [...rows.values()].map(({ ask, ...row }) => {
    const item = findItem(shopping, row.name), ids = Object.keys(row.parts);
    const known = ids.every((id) => item?.parts?.[id] !== undefined);
    const state = known && wanted(item) ? 'listed' : (known || item) && item.status === 'bought' && !item.gone ? 'bought' : !ask || inPantry(row.name) ? 'home' : 'need';
    return { ...row, qty: addQty(Object.values(row.parts)), meals: ids, state };
  });
}

// How each thing goes on the list: joined to what is there already, or put back on, or new.
export function toList(rows, shopping) {
  return rows.map((row) => {
    const item = findItem(shopping, row.name);
    if (!wanted(item)) return { item: item || null, again: !!item, name: row.name, parts: row.parts, qty: row.qty };
    const parts = { ...(item.parts || (item.qty ? { own: item.qty } : { own: '' })), ...row.parts };
    return { item, again: false, name: item.name, parts, qty: addQty(Object.values(parts)) };
  });
}
// Taking a meal off again: things only it needed leave the list, shared ones get smaller.
export function offList(id, shopping) {
  return shopping.filter((i) => wanted(i) && i.parts?.[id] !== undefined).map((item) => {
    const parts = { ...item.parts };
    delete parts[id];
    return Object.keys(parts).length ? { item, parts, qty: addQty(Object.values(parts)) } : { item, off: true };
  });
}
export const stillToBuy = (id, shopping) => shopping.filter((i) => wanted(i) && i.parts?.[id] !== undefined);
