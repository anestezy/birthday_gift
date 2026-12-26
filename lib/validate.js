export function normalize(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[«»"'`]/g, '')
    .replace(/[.!?,;:)(]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const NUMWORDS = {
  'ноль': 0, 'один': 1, 'одна': 1, 'одно': 1, 'первый': 1, 'первом': 1, 'год': 1,
  'два': 2, 'две': 2, 'второй': 2, 'втором': 2, 'три': 3, 'третий': 3, 'третьем': 3,
  'четыре': 4, 'четвертый': 4, 'четвертом': 4, 'пять': 5, 'пятый': 5, 'пятом': 5,
  'шесть': 6, 'семь': 7, 'восемь': 8, 'девять': 9, 'десять': 10,
  'одиннадцать': 11, 'двенадцать': 12, 'тринадцать': 13, 'четырнадцать': 14,
  'пятнадцать': 15, 'шестнадцать': 16, 'семнадцать': 17, 'восемнадцать': 18,
  'девятнадцать': 19, 'двадцать': 20, 'тридцать': 30, 'сорок': 40,
  'пятьдесят': 50, 'шестьдесят': 60, 'семьдесят': 70, 'восемьдесят': 80,
  'девяносто': 90, 'сто': 100,
};

export function extractNumber(norm) {
  const digits = norm.replace(/[^\d]/g, '');
  if (digits) return parseInt(digits, 10);
  let sum = 0, found = false;
  for (const w of norm.split(/[\s-]+/)) {
    if (w in NUMWORDS) { sum += NUMWORDS[w]; found = true; }
  }
  return found ? sum : null;
}

export function isCorrect(q, raw) {
  const n = normalize(raw);
  if (!n) return false;
  const a = q.answer;
  switch (a.kind) {
    case 'any':
      return n.length > 0;
    case 'date': {
      const d = n.replace(/[^\d]/g, '');
      return d === '11122006' || d === '111206';
    }
    case 'number':
    case 'range': {
      const v = extractNumber(n);
      if (v === null) return false;
      return a.kind === 'number' ? v === a.value : v >= a.min && v <= a.max;
    }
    case 'set': {
      const vals = a.values || [];
      const stems = a.stems || [];
      const contains = a.contains || [];
      return vals.includes(n) || stems.some(s => n.startsWith(s)) || contains.some(s => n.includes(s));
    }
    case 'gift': {
      if (n.includes('креатин') || n.startsWith('слад')) return true;
      const latin = n.replace(/е/g, 'e').replace(/с/g, 'c').replace(/а/g, 'a').replace(/\s/g, '');
      return latin === 'eca';
    }
    case 'grain':
      return n === 'рис' || n.startsWith('греч');
    case 'vitamin': {
      const v = n.replace(/^витамин\s*/, '').replace(/\s/g, '');
      return ['d', 'д', 'd3', 'д3'].includes(v);
    }
    default:
      return false;
  }
}