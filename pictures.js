// Pictures for things, so lists can be read at a glance in any language.
import { ART, PICKS } from './icons.js';

export const CAT_PIC = { groceries: '🛒', cleaning: '🧽', toiletries: '🧴', baby: '🍼', household: '🏠' };
export const SPEND_PIC = { groceries: '🛒', household: '🏠', transport: '🚗', baby: '🍼', medical: '💊', other: '🧾' };

// [words in English, Malay and Indonesian, picture, shopping category]. The first match wins.
const ITEMS = [
  ['susu bayi|susu formula|formula|baby milk', '🍼', 'baby'],
  ['baby wipes?|wet wipes?|wipes|tisu basah|tisu bayi', '🧻', 'baby'],
  ['diapers?|napp(y|ies)|pampers|lampin|popok', '🧷', 'baby'],
  ['baby food|makanan bayi|bubur bayi', '🥣', 'baby'],
  ['dish ?soap|dishwashing|sabun pinggan|sabun cuci pinggan|sabun cuci piring', '🫧', 'cleaning'],
  ['detergents?|laundry|softener|sabun baju|deterjen|pelembut', '🧺', 'cleaning'],
  ['air freshener|freshener|pewangi|pengharum', '🌸', 'cleaning'],
  ['(trash|garbage|bin) ?bags?|beg sampah|plastik sampah|kantong sampah', '🗑️', 'cleaning'],
  ['bleach|clorox|cleaners?|sponges?|mop|span|spons|pencuci|pembersih', '🧽', 'cleaning'],
  ['tooth ?paste|tooth ?brush|ubat gigi|berus gigi|pasta gigi|sikat gigi|odol', '🪥', 'toiletries'],
  ['shampoo|conditioner|syampu|sampo|lotion|losyen|deodorant', '🧴', 'toiletries'],
  ['toilet (paper|rolls?)|tisu tandas|tisu toilet', '🧻', 'toiletries'],
  ['sanitary|pads?|pembalut|tuala wanita', '🌸', 'toiletries'],
  ['razors?|pisau cukur', '🪒', 'toiletries'],
  ['soaps?|body wash|sabun', '🧼', 'toiletries'],
  ['tissues?|tisu|tisue|kitchen (towels?|rolls?)', '🧻', 'household'],
  ['batter(y|ies)|bateri|baterai', '🔋', 'household'],
  ['bulbs?|mentol|lampu', '💡', 'household'],
  ['candles?|lilin', '🕯️', 'household'],
  ['mosquito|nyamuk|insect|racun serangga', '🦟', 'household'],
  ['medicines?|panadol|paracetamol|ubat|obat|vitamins?|plasters?', '💊', 'household'],
  ['gas|tong gas', '🔥', 'household'],
  ['foil|cling ?film|cling ?wrap|containers?|bekas', '🥡', 'household'],
  ['ice ?cream|ais ?krim|es ?krim', '🍨', 'groceries'],
  ['coconut( milk)?|santan|kelapa', '🥥', 'groceries'],
  ['milk|susu', '🥛', 'groceries'],
  ['eggs?|telur', '🥚', 'groceries'],
  ['rice|beras', '🍚', 'groceries'],
  ['bread|roti', '🍞', 'groceries'],
  ['chicken|ayam', '🍗', 'groceries'],
  ['beef|meat|mutton|lamb|daging', '🥩', 'groceries'],
  ['fish|ikan|salmon|tuna', '🐟', 'groceries'],
  ['prawns?|shrimps?|udang', '🦐', 'groceries'],
  ['garlic|bawang putih', '🧄', 'groceries'],
  ['onions?|shallots?|bawang', '🧅', 'groceries'],
  ['chill?i(es)?|cili|cabai|cabe', '🌶️', 'groceries'],
  ['potato(es)?|kentang', '🥔', 'groceries'],
  ['tomato(es)?|tomat', '🍅', 'groceries'],
  ['carrots?|lobak( merah)?|wortel', '🥕', 'groceries'],
  ['vegetables?|veggies?|veg|sayur(-sayuran|an)?|spinach|bayam|kangkung', '🥬', 'groceries'],
  ['broccoli|brokoli|cauliflower', '🥦', 'groceries'],
  ['celery|saderi|seledri|sprouts?|taugeh|tauge|lettuce|cabbage|kobis|kol', '🥬', 'groceries'],
  ['mushrooms?|cendawan|jamur', '🍄', 'groceries'],
  ['ginger|halia|jahe', '🫚', 'groceries'],
  ['turmeric|kunyit|curry powder|serbuk kari|bubuk kari|spices?|rempah|bumbu', '🍛', 'groceries'],
  ['bananas?|pisang', '🍌', 'groceries'],
  ['oranges?|oren|jeruk(?! nipis)', '🍊', 'groceries'],
  ['lemons?|limes?|limau|jeruk nipis', '🍋', 'groceries'],
  ['apples?|epal|apel|fruits?|buah', '🍎', 'groceries'],
  ['pasta|spaghetti|spageti|macaroni|makaroni', '🍝', 'groceries'],
  ['noodles?|mee|mie|mi|bihun', '🍜', 'groceries'],
  ['cooking oil|oil|minyak', '🛢️', 'groceries'],
  ['sugar|gula', '🍬', 'groceries'],
  ['salt|garam', '🧂', 'groceries'],
  ['flour|tepung', '🌾', 'groceries'],
  ['sauces?|ketchup|kicap|kecap|sos|saus|sambal|paste|pes', '🥫', 'groceries'],
  ['coffee|kopi', '☕', 'groceries'],
  ['tea|teh|milo', '🍵', 'groceries'],
  ['juices?|jus', '🧃', 'groceries'],
  ['water|air mineral|air minum', '💧', 'groceries'],
  ['cheese|keju', '🧀', 'groceries'],
  ['butter|margarine|mentega', '🧈', 'groceries'],
  ['yogh?urt|cereals?|bijirin|sereal|oats?', '🥣', 'groceries'],
  ['biscuits?|biskut|biskuit|cookies?|snacks?|snek', '🍪', 'groceries'],
].map(([words, pic, cat]) => ({ re: new RegExp(`(^|[^a-z])(${words})($|[^a-z])`, 'i'), pic, cat }));

const find = (name) => ITEMS.find((x) => x.re.test(String(name)));

// The thing in the category list that a typed name means, if any. All of its names in every language count.
const EXACT = new Map(), INSIDE = [];
for (const [i, g, a, c, names, alt] of PICKS) {
  const p = { i, g, a, c };
  for (const n of [...names, ...(alt ? alt.split('|') : [])]) {
    const word = n.toLowerCase();
    if (!EXACT.has(word)) EXACT.set(word, p);
    INSIDE.push([new RegExp(`(^|[^a-z])${word.replace(/[^a-z ]/g, '.')}($|[^a-z])`), word, p]);
  }
}
INSIDE.sort((a, b) => b[1].length - a[1].length);
export function pickOf(name) {
  const said = String(name).trim().toLowerCase();
  if (EXACT.has(said)) return EXACT.get(said);
  const within = (two) => INSIDE.find(([re, word]) => word.includes(' ') === two && re.test(said))?.[2];
  return within(true) || (find(said) ? null : within(false)) || null;
}
export const guessCat = (name) => pickOf(name)?.c || find(name)?.cat || 'groceries';
export const itemPic = (name, cat) => find(name)?.pic || CAT_PIC[cat] || '🛒';

// Where to look for it in the shop. Food is split up so the list can be walked aisle by aisle.
const FRESH = new Set([...'🧄🧅🥔🍅🥕🥬🥦🍄🫚🍌🍊🍋🍎🥥', '🌶️']), MEAT = new Set([...'🍗🥩🐟🦐']);
export const AISLES = { fresh: ['🥬', 'p-green'], meat: ['🍗', 'p-rose'], groceries: ['🛒', 'p-sand'], cleaning: ['🧽', 'p-blue'], toiletries: ['🧴', 'p-lavender'], baby: ['🍼', 'p-teal'], household: ['🏠', 'p-peach'] };
export const aisleOf = (i) => { const p = pickOf(i.name); if (p && p.c === i.cat) return p.a; const pic = i.cat === 'groceries' && itemPic(i.name, i.cat); return FRESH.has(pic) ? 'fresh' : MEAT.has(pic) ? 'meat' : AISLES[i.cat] ? i.cat : 'groceries'; };
export const aisleShade = (i) => AISLES[aisleOf(i)][1];
// Line icons for the shopping list. A name we do not know gets the picture of what it is like, or of its aisle.
const LIKE = { '🍼': 'Formula tin', '🧻': 'Tissues', '🧷': 'Diapers', '🥣': 'Cereal', '🫧': 'Dish soap', '🧺': 'Laundry detergent', '🌸': 'Air freshener', '🗑️': 'Bin bags', '🧽': 'Sponge', '🪥': 'Toothbrush', '🧴': 'Shampoo',
  '🪒': 'Razor', '🧼': 'Bar soap', '🔋': 'Battery', '💡': 'Light bulb', '🕯️': 'Candle', '🦟': 'Insect repellent', '💊': 'Medicine', '🔥': 'Gas cylinder', '🥡': 'Containers', '🍨': 'Ice cream', '🥥': 'Coconut', '🥛': 'Milk', '🥚': 'Eggs', '🍚': 'Rice bag',
  '🍞': 'Bread', '🍗': 'Chicken', '🥩': 'Beef', '🐟': 'Fish', '🦐': 'Prawn', '🧄': 'Garlic', '🧅': 'Onion', '🌶️': 'Chilli', '🥔': 'Potato', '🍅': 'Tomato', '🥕': 'Carrot', '🥬': 'Leafy greens', '🥦': 'Broccoli', '🍄': 'Mushroom', '🫚': 'Ginger',
  '🍛': 'Spices', '🍌': 'Banana', '🍊': 'Orange', '🍋': 'Lemon', '🍎': 'Apple', '🍝': 'Pasta', '🍜': 'Instant noodles', '🛢️': 'Cooking oil', '🍬': 'Sugar', '🧂': 'Salt', '🌾': 'Flour', '🥫': 'Canned food', '☕': 'Coffee', '🍵': 'Tea',
  '🧃': 'Juice box', '💧': 'Water', '🧀': 'Cheese', '🧈': 'Butter', '🍪': 'Cookies' };
const AISLE_ICON = { fresh: 'Leafy greens', meat: 'Fish', groceries: 'Groceries', cleaning: 'Spray cleaner', toiletries: 'Shampoo', baby: 'Baby bottle', household: 'Home' };
export function lineIcon(key) {
  const [d, x, y] = ART[key] || ART.Groceries;
  return `<svg class="li" viewBox="${x} ${y} 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
}
export const itemIcon = (name, cat) => lineIcon(pickOf(name)?.i || LIKE[find(name)?.pic] || AISLE_ICON[cat] || 'Groceries');
export const aisleIcon = (aisle) => lineIcon(AISLE_ICON[aisle]);

// The list as [aisle, items], in the order a shop is walked, leaving out empty ones.
export const byAisle = (items) => Object.keys(AISLES).map((a) => [a, items.filter((i) => aisleOf(i) === a)]).filter(([, list]) => list.length);

const TASKS = [
  ['air[- ]?con(d)?|aircond|a/c', '❄️'],
  ['electric(ity)?|tnb|listrik|elektrik', '💡'],
  ['water bill|bil air|tagihan air|pdam', '🚿'],
  ['internet|wi-?fi|unifi|indihome', '🌐'],
  ['laundry|basuh baju|cuci baju|jemur', '🧺'],
  ['iron(ing)?|gosok baju|seterika|setrika', '👔'],
  ['dish(es)?|pinggan|cuci piring', '🚰'],
  ['plants?|garden|pokok|bunga|tanaman', '🪴'],
  ['rubbish|trash|garbage|sampah', '🗑️'],
  ['bed ?time|sleep|tidur', '🌙'],
  ['beds?|sheets?|katil|cadar|sprei|seprai|pillow', '🛏️'],
  ['dress(ed)?|clothes|pakai baju|baju', '👕'],
  ['present|gift|hadiah|kado', '🎁'],
  ['toilets?|bathroom|tandas|bilik air|kamar mandi', '🚽'],
  ['teeth|gigi', '🪥'],
  ['pyjamas?|pajamas?|pijama|piyama|baju tidur', '👕'],
  ['story|stories|storybooks?|cerita|dongeng', '📖'],
  ['milk|susu', '🥛'],
  ['shower', '🚿'],
  ['bath|mandi', '🛁'],
  ['shoes?|kasut|sepatu', '👟'],
  ['wash hands?|cuci tangan|basuh tangan', '🧼'],
  ['sweep|mop|vacuum|clean|sapu|lap|kemas|bersih(kan)?|tidy', '🧹'],
  ['cook|dinner|lunch|breakfast|masak|makan', '🍳'],
  ['fridge|freezer|peti sejuk|kulkas', '🧊'],
  ['toys?|play area|mainan', '🧸'],
  ['books?|read(ing)?|buku|baca', '📚'],
  ['car|kereta|mobil|motor', '🚗'],
  ['cat|kucing', '🐈'],
  ['fish|ikan', '🐟'],
  ['shop(ping)?|buy|beli', '🛒'],
  ['bill|bil|pay|bayar|tagihan', '🧾'],
  ['service|repair|fix|baiki|servis', '🔧'],
  ['school|sekolah', '🎒'],
  ['doctor|clinic|vaccine|klinik|dokter|doktor', '🩺'],
].map(([words, pic]) => ({ re: new RegExp(`(^|[^a-z])(${words})($|[^a-z])`, 'i'), pic }));
export const taskPic = (title) => TASKS.find((x) => x.re.test(String(title)))?.pic || '📌';

// Calendar pictures, chosen from the wording in any of the three languages.
const EVENTS = [
  [/swim|berenang|renang/i, '🏊'],
  [/football|soccer|futsal|bola/i, '⚽'],
  [/cycling|bicycle|bike|berbasikal|basikal|bersepeda|sepeda/i, '🚴'],
  [/badminton|tennis|sports? day|hari sukan|sukan|olahraga/i, '🏅'],
  [/ballet|dance|dancing|menari|tarian|balet/i, '🩰'],
  [/\b(art|arts|painting|drawing)\b|melukis|lukisan|seni/i, '🎨'],
  [/plumber|electrician|repair|service|technician|air[- ]?con|baiki|tukang|servis/i, '🔧'],
  [/groceries|shopping|supermarket|market|beli-belah|pasar|belanja/i, '🛒'],
  [/laundry|basuh baju|cuci baju/i, '🧺'],
  [/museum|zoo|aquarium|\bpark\b|picnic|taman|kebun binatang/i, '🌳'],
  [/movie|cinema|wayang|filem|bioskop|film/i, '🍿'],
  [/story|book|library|perpustakaan|cerita/i, '📚'],
  [/masjid|mosque|surau|quran|mengaji|solat|tahfiz/i, '🕌'],
  [/packing|kemas beg|beres-beres/i, '🧳'],
  [/\bcar\b|car ?wash|kereta|mobil/i, '🚗'],
  [/birthday|hari jadi|ulang tahun|hari lahir/i, '🎂'],
  [/dinner|lunch|breakfast|makan|buka puasa|iftar/i, '🍽️'],
  [/appointment|doctor|clinic|hospital|dentist|temu ?janji|janji temu|doktor|dokter|klinik/i, '🏥'],
  [/working late|overtime|work|meeting|balik lewat|lembur|kerja|mesyuarat|rapat/i, '💼'],
  [/travel|flight|trip|holiday|melancong|bercuti|bepergian|liburan|balik kampung/i, '✈️'],
  [/school|class|sekolah|kelas|tadika/i, '🏫'],
  [/party|kenduri|majlis|wedding|kahwin|hajatan|acara|raya/i, '🎉'],
];
export const eventPic = (title) => EVENTS.find(([words]) => words.test(title))?.[1] || '📅';

// Pictures for dishes. The first match wins, so the dish comes before what is in it.
const DISHES = [
  ['eating out|makan luar|makan di luar|restaurant|restoran', '🍴'], ['leftovers?|baki|sisa', '🥡'],
  ['pizza|piza', '🍕'], ['burgers?', '🍔'], ['tacos?|burritos?', '🌮'], ['sushi', '🍣'], ['satay|sate', '🍢'], ['pancakes?|lempeng|waffles?', '🥞'],
  ['roti canai|roti|naan|capati|chapati|tosai|dosa', '🫓'], ['sandwich(es)?|toast|sandwic', '🥪'], ['porridge|bubur|oats?|cereals?|granola', '🥣'],
  ['spaghetti|spageti|pasta|macaroni|makaroni|lasagn[ae]|carbonara|bolognese', '🍝'], ['laksa|noodles?|mee|mie|mi|bihun|kuey ?teow|kwetiau|ramen|udon|soto', '🍜'],
  ['tom ?yam|prawns?|shrimps?|udang', '🍤'], ['curry|kari|rendang|gulai|nasi|biryani|briyani|fried rice', '🍛'], ['soups?|sup|sop|stew|asam pedas|singgang', '🍲'],
  ['fish|ikan|salmon|tuna', '🐟'], ['chicken|ayam', '🍗'], ['beef|steak|daging|lamb|mutton|kambing', '🥩'], ['pies?|pai', '🥧'], ['salads?', '🥗'],
  ['vegetables?|veggies|sayur|broccoli|brokoli', '🥦'], ['eggs?|omelett?es?|telur|dadar', '🍳'], ['popcorn', '🍿'], ['ice ?cream|ais ?krim|es ?krim', '🍨'], ['cakes?|kek|kue', '🍰'],
  ['cookies?|biscuits?|biskut|biskuit', '🍪'], ['fruits?|buah|apples?|epal|apel', '🍎'], ['yogh?urt', '🥣'], ['rice|bento', '🍱'],
].map(([words, pic]) => ({ re: new RegExp(`(^|[^a-z])(${words})($|[^a-z])`, 'i'), pic }));
export const dishPic = (name) => DISHES.find((x) => x.re.test(String(name)))?.pic || '🍽️';

export const GRID = '<svg class="li" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z"/></svg>';
