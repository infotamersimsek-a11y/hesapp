const monthShortFormatter = new Intl.DateTimeFormat('tr-TR', { month: 'short', year: 'numeric' });
const dayFormatter = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short' });

export const monthLabel = (m) => monthShortFormatter.format(new Date(m.year, m.month - 1, 1));

const cardLabel = (c) => `${c.name} ${c.owner}${c.last4 ? ` ••••${c.last4}` : ''}`;

// union of keys across months, ordered by the latest month's value (largest first)
function unionRows(months, pick) {
  const map = new Map();
  months.forEach((m, i) => {
    for (const { key, label, value, extra } of pick(m)) {
      if (!map.has(key)) map.set(key, { label, values: months.map(() => null), extras: months.map(() => null) });
      const row = map.get(key);
      row.values[i] = (row.values[i] ?? 0) + value;
      row.extras[i] = extra ?? null;
    }
  });
  const last = months.length - 1;
  return [...map.values()].sort((a, b) => (b.values[last] ?? -1) - (a.values[last] ?? -1));
}

const sumRow = (label, rows, n) => ({
  label,
  total: true,
  values: Array.from({ length: n }, (_, i) => (rows.some((r) => r.values[i] !== null) ? rows.reduce((s, r) => s + (r.values[i] ?? 0), 0) : null)),
});

export function paidText(p) {
  if (!p) return '';
  return p.paid ? `✓ ödendi ${p.paidDate ? dayFormatter.format(new Date(p.paidDate)) : ''}`.trim() : '✗ ödenmedi';
}

// Month-over-month table: sections of rows, each row has one value per month.
// The last two months' difference is the "change" column.
export function buildCompareSections(months) {
  const n = months.length;
  const income = months.map((m) => m.cashIncome + m.posIncome);
  const totalExpense = months.map((m) => m.dailyExpense + m.fixedExpense);

  const categories = unionRows(months, (m) => m.expenseByCategory.map((c) => ({ key: c.category, label: c.category, value: c.total })));
  const fixed = unionRows(months, (m) => m.fixed.map((f) => ({ key: f.vendor, label: f.vendor, value: f.amount, extra: { paid: f.paid, paidDate: f.paidDate } })));
  const cards = unionRows(months, (m) => m.cards.filter((c) => c.endDebt !== null).map((c) => ({ key: c.id, label: cardLabel(c), value: c.endDebt })));
  const vendors = unionRows(months, (m) => m.vendors.filter((v) => v.endDebt !== null).map((v) => ({ key: v.vendor_name, label: v.vendor_name, value: v.endDebt })));
  const cardTotal = sumRow('Toplam Kart Borcu', cards, n);
  const vendorTotal = sumRow('Toplam Firma Borcu', vendors, n);

  return [
    {
      title: 'Gelir',
      rows: [
        { label: 'Nakit', goodUp: true, values: months.map((m) => m.cashIncome) },
        { label: 'POS', goodUp: true, values: months.map((m) => m.posIncome) },
        { label: 'Toplam Gelir', total: true, goodUp: true, values: income },
      ],
    },
    { title: 'Günlük Giderler', rows: [...categories, sumRow('Toplam Günlük Gider', categories, n)] },
    { title: 'Sabit Giderler (kira, personel, firma)', rows: [...fixed, sumRow('Toplam Sabit Gider', fixed, n)] },
    {
      title: 'Ay Özeti',
      rows: [
        { label: 'Toplam Gider', total: true, values: totalExpense },
        { label: 'Bakiye (Gelir − Gider)', total: true, goodUp: true, values: income.map((v, i) => v - totalExpense[i]) },
      ],
    },
    { title: 'Kart Borçları (ay sonu)', rows: [...cards, cardTotal] },
    { title: 'Firma Borçları (ay sonu)', rows: [...vendors, vendorTotal] },
    {
      title: 'Toplam Borç',
      rows: [{ label: 'Kart + Firma (ay sonu)', total: true, values: cardTotal.values.map((v, i) => (v ?? 0) + (vendorTotal.values[i] ?? 0)) }],
    },
  ];
}

export function rowChange(row) {
  const n = row.values.length;
  if (n < 2) return null;
  const a = row.values[n - 2] ?? 0;
  const b = row.values[n - 1] ?? 0;
  return Number((b - a).toFixed(2));
}
