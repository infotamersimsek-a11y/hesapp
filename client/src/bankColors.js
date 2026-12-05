const BANKS = [
  { name: 'Ziraat Bankası', match: /ziraat/i, color: '#00693C' },
  { name: 'Türkiye İş Bankası', match: /i[şs] ?bankas[ıi]|isbank/i, color: '#002856' },
  { name: 'Garanti BBVA', match: /garanti/i, color: '#009B8D' },
  { name: 'Yapı Kredi', match: /yap[ıi] ?kredi/i, color: '#003882' },
  { name: 'Akbank', match: /akbank/i, color: '#EC1C24' },
  { name: 'Halkbank', match: /halkbank/i, color: '#004990' },
  { name: 'VakıfBank', match: /vak[ıi]f ?bank/i, color: '#FFC72C' },
  { name: 'QNB Finansbank', match: /qnb|finansbank/i, color: '#6E2585' },
  { name: 'DenizBank', match: /deniz ?bank/i, color: '#0046AD' },
  { name: 'TEB', match: /\bteb\b/i, color: '#00A651' },
  { name: 'Kuveyt Türk', match: /kuveyt ?t[üu]rk/i, color: '#00558C' },
  { name: 'Albaraka', match: /albaraka/i, color: '#7A1F2B' },
];

export const TURKISH_BANKS = BANKS.map((b) => b.name);

export function getBankColor(name) {
  const found = BANKS.find((b) => b.match.test(name));
  return found ? found.color : '#9e9e9e';
}

export const SABIT_GIDER_FIRMALARI = ['Kira', 'Elektrik', 'Su', 'Doğalgaz', 'Ev Kirası', 'Ambalaj', 'Lale Gıda', 'Örgün Gıda', 'Coca-Cola', 'Alpedo', 'Fıstıkçı', 'Tüpçü', 'Taş Kadayıfçı', 'Kadayıfçı', 'Personel'];

export const SUPPLIER_COLORS = {
  'Lale Gıda': '#2E7D32',
  'Örgün Gıda': '#EF6C00',
  'Ambalaj': '#5D4037',
  'Coca-Cola': '#E30613',
  'Alpedo': '#0277BD',
};

export function getSupplierColor(name) {
  return SUPPLIER_COLORS[name] || '#616161';
}

export function getContrastText(hex) {
  const c = hex.replace('#', '');
  const r = parseInt(c.substring(0, 2), 16);
  const g = parseInt(c.substring(2, 4), 16);
  const b = parseInt(c.substring(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.6 ? '#1a1a1a' : '#ffffff';
}

// top 3 most used cards first (for card pickers), the rest in their usual order
export function splitCardsByUsage(cards, top = 3) {
  const used = cards.filter((c) => c.usage_count > 0).sort((a, b) => b.usage_count - a.usage_count).slice(0, top);
  const usedIds = new Set(used.map((c) => c.id));
  return { frequent: used, others: cards.filter((c) => !usedIds.has(c.id)) };
}
