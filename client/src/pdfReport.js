import { api } from './api';
import { formatMoney } from './format';
import { analyzeMonthDays } from './monthDays';
import { buildCompareSections, rowChange, monthLabel, paidText } from './compare';

const monthYearFormatter = new Intl.DateTimeFormat('tr-TR', { month: 'long', year: 'numeric' });
const dateFormatter = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short' });
const generatedFormatter = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'long', timeStyle: 'short' });

const BRAND = [14, 107, 92];

async function loadPdfLibs() {
  const [{ jsPDF }, { default: autoTable }, { arialRegularBase64 }, { arialBoldBase64 }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
    import('./fonts/arialRegularBase64.js'),
    import('./fonts/arialBoldBase64.js'),
  ]);
  const doc = new jsPDF();
  doc.addFileToVFS('Arial.ttf', arialRegularBase64);
  doc.addFont('Arial.ttf', 'Arial', 'normal');
  doc.addFileToVFS('Arial-Bold.ttf', arialBoldBase64);
  doc.addFont('Arial-Bold.ttf', 'Arial', 'bold');
  doc.setFont('Arial', 'normal');
  return { doc, autoTable };
}

async function renderReportPdf({
  titleLine2,
  filename,
  combined,
  perShop,
  shops,
  waste,
  debtPaid,
  vendorDebtPaid,
  debtPeriodLabel,
  missingByShop,
  includeVendorExpenseSection,
  reconciliationFlags,
  endDebtLabel = 'Şimdiki Borç',
  compareMonths,
  fixedPaidByVendor,
}) {
  const { doc, autoTable } = await loadPdfLibs();

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  let y = 20;

  const ensureSpace = (needed) => {
    if (y + needed > pageHeight - 16) {
      doc.addPage();
      y = 20;
    }
  };

  const sectionTitle = (text) => {
    ensureSpace(14);
    doc.setFont('Arial', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(30, 30, 30);
    doc.text(text, margin, y);
    y += 6;
  };

  const tableDefaults = {
    margin: { left: margin, right: margin },
    styles: { font: 'Arial', fontSize: 10, textColor: [40, 40, 40] },
    headStyles: { fillColor: BRAND, textColor: 255, font: 'Arial', fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [247, 246, 242] },
    theme: 'grid',
  };

  // Header
  doc.setFont('Arial', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(...BRAND);
  doc.text('Gelir Gider Takip', margin, y);
  y += 8;
  doc.setFontSize(13);
  doc.setTextColor(30, 30, 30);
  doc.text(titleLine2, margin, y);
  y += 7;
  doc.setFont('Arial', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(130, 130, 130);
  doc.text(`Oluşturulma: ${generatedFormatter.format(new Date())}`, margin, y);
  y += 6;
  doc.setDrawColor(220, 220, 220);
  doc.line(margin, y, pageWidth - margin, y);
  y += 10;

  // Genel Özet
  sectionTitle('Genel Özet');
  autoTable(doc, {
    ...tableDefaults,
    startY: y,
    head: [['', 'Toplam Gelir', 'Toplam Gider', 'Bakiye']],
    body: [
      ['İki Dükkan Toplamı', formatMoney(combined.totalIncome), formatMoney(combined.totalExpense), formatMoney(combined.balance)],
      // expenses are shared, so shops only show their income
      ...perShop.map((s, i) => [`${shops[i].name} (gelir)`, formatMoney(s.totalIncome), '—', '—']),
    ],
    columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' } },
  });
  y = doc.lastAutoTable.finalY + 10;

  // Son 3 ay karşılaştırma (ne değişti)
  if (compareMonths?.length > 1) {
    sectionTitle('Son 3 Ay Karşılaştırma');
    const body = [];
    for (const sec of buildCompareSections(compareMonths)) {
      body.push([{ content: sec.title, colSpan: compareMonths.length + 2, styles: { fontStyle: 'bold', fillColor: [232, 240, 238] } }]);
      for (const r of sec.rows) {
        const change = rowChange(r);
        body.push([
          r.label,
          ...r.values.map((v, j) => {
            const paid = r.extras?.[j] ? `\n${paidText(r.extras[j])}` : '';
            return v === null ? '—' : formatMoney(v) + paid;
          }),
          change ? `${change > 0 ? '+' : ''}${formatMoney(change)}` : '=',
        ]);
      }
    }
    autoTable(doc, {
      ...tableDefaults,
      startY: y,
      head: [['', ...compareMonths.map(monthLabel), 'Değişim']],
      body,
      columnStyles: Object.fromEntries(Array.from({ length: compareMonths.length + 1 }, (_, i) => [i + 1, { halign: 'right' }])),
      styles: { ...tableDefaults.styles, fontSize: 8 },
    });
    y = doc.lastAutoTable.finalY + 4;
    doc.setFont('Arial', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(150, 150, 150);
    doc.text('* Borçlar her ayın son günündeki halidir (içinde bulunulan ay için bugünkü borç).', margin, y);
    y += 10;
  }

  // Kart Borcu — Dönem Başı / Şimdi (ne kadar ödendi)
  if (debtPaid.byCard.length > 0) {
    sectionTitle(`Kredi Kartı Borcu — ${debtPeriodLabel} (Toplam Ödenen: ${formatMoney(debtPaid.totalPaid)})`);
    const hasFallback = debtPaid.byCard.some((c) => !c.isMonthStart);
    autoTable(doc, {
      ...tableDefaults,
      startY: y,
      head: [['Kart', 'Başlangıç Borcu', endDebtLabel, 'Ödenen']],
      body: debtPaid.byCard.map((c) => [
        `${c.name} ${c.owner} — ${c.type}${c.last4 ? ` ••••${c.last4}` : ''}`,
        c.isMonthStart ? formatMoney(c.startDebt) : `${formatMoney(c.startDebt)} (${dateFormatter.format(new Date(c.startDate))} itibarıyla)`,
        formatMoney(c.currentDebt),
        formatMoney(c.paid),
      ]),
      columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' } },
      styles: { ...tableDefaults.styles, fontSize: hasFallback ? 9 : 10 },
    });
    y = doc.lastAutoTable.finalY + 4;
    if (hasFallback) {
      doc.setFont('Arial', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(150, 150, 150);
      doc.text('* Bazı kartlar için dönem başından önce kayıt yok, o kartın sistemdeki ilk kayıt tarihi baz alındı.', margin, y);
      y += 6;
    }
    y += 6;
  }

  // Kart Tutarsızlıkları (sadece güncel ay raporunda — reconciliation her zaman "bu ay" baz alınarak hesaplanıyor)
  if (reconciliationFlags && reconciliationFlags.length > 0) {
    sectionTitle('Kart Tutarsızlıkları — Dikkat');
    autoTable(doc, {
      ...tableDefaults,
      startY: y,
      head: [['Kart', 'Ay Başından Beri Borç Değişimi', 'Kayıtlı İşlem Toplamı', 'Fark']],
      body: reconciliationFlags.map((c) => [
        `${c.name} ${c.owner} — ${c.type}${c.last4 ? ` ••••${c.last4}` : ''}`,
        formatMoney(c.reconciliation.card_spend_estimate),
        formatMoney(c.reconciliation.recorded_expense_this_month),
        formatMoney(c.reconciliation.discrepancy),
      ]),
      columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' } },
      styles: { ...tableDefaults.styles, fontSize: 9 },
    });
    y = doc.lastAutoTable.finalY + 4;
    doc.setFont('Arial', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(150, 150, 150);
    doc.text('* Borç değişimi kayıtlı harcama/ödemelerle eşleşmiyor — elle düzeltme veya açıklanamayan fark olabilir.', margin, y);
    y += 12;
  }

  // Firma Borcu — Dönem Başı / Şimdi (ne kadar ödendi)
  if (vendorDebtPaid.byVendor.length > 0) {
    sectionTitle(`Firma Borcu — ${debtPeriodLabel} (Toplam Ödenen: ${formatMoney(vendorDebtPaid.totalPaid)})`);
    const vendorHasFallback = vendorDebtPaid.byVendor.some((v) => !v.isMonthStart);
    autoTable(doc, {
      ...tableDefaults,
      startY: y,
      head: [['Firma', 'Başlangıç Borcu', endDebtLabel, 'Ödenen']],
      body: vendorDebtPaid.byVendor.map((v) => [
        v.vendor_name,
        v.isMonthStart ? formatMoney(v.startDebt) : `${formatMoney(v.startDebt)} (${dateFormatter.format(new Date(v.startDate))} itibarıyla)`,
        formatMoney(v.currentDebt),
        formatMoney(v.paid),
      ]),
      columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' } },
      styles: { ...tableDefaults.styles, fontSize: vendorHasFallback ? 9 : 10 },
    });
    y = doc.lastAutoTable.finalY + 4;
    if (vendorHasFallback) {
      doc.setFont('Arial', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(150, 150, 150);
      doc.text('* Bazı firmalar için dönem başından önce kayıt yok, o firmanın sistemdeki ilk kayıt tarihi baz alındı.', margin, y);
      y += 6;
    }
    y += 6;
  }

  // Veri Girilmeyen Günler (dükkan bazlı eksik gün tespiti)
  if (missingByShop.some((m) => m.missingDates.length > 0)) {
    sectionTitle('Veri Girilmeyen Günler');
    autoTable(doc, {
      ...tableDefaults,
      startY: y,
      head: [['Dükkan', 'Eksik Gün Sayısı', 'Tarihler']],
      body: missingByShop
        .filter((m) => m.missingDates.length > 0)
        .map((m) => [m.shop, String(m.missingDates.length), m.missingDates.map((d) => dateFormatter.format(new Date(d))).join(', ')]),
      columnStyles: { 1: { halign: 'center', cellWidth: 28 } },
      styles: { ...tableDefaults.styles, fontSize: 9 },
    });
    y = doc.lastAutoTable.finalY + 10;
  }

  // Kategori Bazlı Giderler
  if (combined.expenseByCategory.length > 0) {
    sectionTitle('Kategori Bazlı Giderler (İki Dükkan)');
    autoTable(doc, {
      ...tableDefaults,
      startY: y,
      head: [['Kategori', 'Tutar']],
      body: combined.expenseByCategory.map((r) => [r.category, formatMoney(r.total)]),
      columnStyles: { 1: { halign: 'right' } },
    });
    y = doc.lastAutoTable.finalY + 10;
  }

  // Sabit Gider — Firma Bazlı (sadece aylık raporda; sabit giderler haftalık değil)
  if (includeVendorExpenseSection && combined.expenseByVendor?.length > 0) {
    sectionTitle('Sabit Gider — Firma Bazlı');
    autoTable(doc, {
      ...tableDefaults,
      startY: y,
      head: [['Firma', 'Tutar', 'Ödeme']],
      body: combined.expenseByVendor.map((r) => [r.vendor, formatMoney(r.total), paidText(fixedPaidByVendor?.get(r.vendor)) || '—']),
      columnStyles: { 1: { halign: 'right' } },
    });
    y = doc.lastAutoTable.finalY + 10;
  }

  // Tüm Harcama Detayı (her kalem, tutarı büyükten küçüğe)
  if (combined.largeExpenses.length > 0) {
    sectionTitle(`Harcama Detayı (${combined.largeExpenses.length} kalem)`);
    autoTable(doc, {
      ...tableDefaults,
      startY: y,
      head: [['Tarih', 'Açıklama', 'Tutar']],
      body: combined.largeExpenses.map((r) => [
        r.date ? dateFormatter.format(new Date(r.date)) : '—',
        `${r.label}${r.note ? ' — ' + r.note : ''}`,
        formatMoney(r.amount),
      ]),
      columnStyles: { 0: { cellWidth: 22 }, 2: { halign: 'right', cellWidth: 30 } },
      styles: { ...tableDefaults.styles, fontSize: 9 },
    });
    y = doc.lastAutoTable.finalY + 10;
  }

  // İmha (Fire) — Hacıoğulları
  if (waste.length > 0) {
    const byCategory = new Map();
    let totalKg = 0;
    for (const w of waste) {
      byCategory.set(w.category, (byCategory.get(w.category) || 0) + Number(w.amount_kg));
      totalKg += Number(w.amount_kg);
    }
    sectionTitle('İmha (Fire) — Hacıoğulları');
    autoTable(doc, {
      ...tableDefaults,
      startY: y,
      head: [['Kategori', 'Toplam']],
      body: [
        ...Array.from(byCategory.entries()).map(([c, t]) => [c, `${t.toLocaleString('tr-TR', { maximumFractionDigits: 1 })} kg`]),
        ['Toplam', `${totalKg.toLocaleString('tr-TR', { maximumFractionDigits: 1 })} kg`],
      ],
      columnStyles: { 1: { halign: 'right' } },
    });
    y = doc.lastAutoTable.finalY + 10;
  }

  const pageCount = doc.internal.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFont('Arial', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(150, 150, 150);
    doc.text(`Sayfa ${i} / ${pageCount}`, pageWidth - margin, pageHeight - 8, { align: 'right' });
  }

  doc.save(filename);
}

export async function generateMonthlyReportPdf({ year, month, shops }) {
  const hacId = shops.find((s) => s.name === 'Hacıoğulları')?.id;

  const [combined, ...perShop] = await Promise.all([
    api.monthlySummary({ year, month }),
    ...shops.map((s) => api.monthlySummary({ shop_id: s.id, year, month })),
  ]);

  let waste = [];
  if (hacId) {
    const daysInMonth = new Date(year, month, 0).getDate();
    const monthStr = String(month).padStart(2, '0');
    waste = await api.wasteLogList({ shop_id: hacId, from: `${year}-${monthStr}-01`, to: `${year}-${monthStr}-${String(daysInMonth).padStart(2, '0')}` });
  }

  // debts at month start / month end (past months use the month-end balance, not today's)
  const [snap, compare] = await Promise.all([
    api.debtSnapshot({ year, month }),
    api.monthCompare({ year, month, count: 3 }),
  ]);
  const toPaid = (item, name) => {
    const first = item.moves[0];
    const isMonthStart = item.startDebt !== null;
    const startDebt = isMonthStart ? item.startDebt : first.balance;
    const endDebt = item.endDebt ?? 0;
    return { ...name, startDebt, startDate: isMonthStart ? snap.from : first.at, isMonthStart, currentDebt: endDebt, paid: Number((startDebt - endDebt).toFixed(2)) };
  };
  const byCard = snap.cards.filter((c) => c.startDebt !== null || c.moves.length).map((c) => toPaid(c, { name: c.name, owner: c.owner, type: c.type, last4: c.last4 }));
  const byVendor = snap.vendors.filter((v) => v.startDebt !== null || v.moves.length).map((v) => toPaid(v, { vendor_name: v.vendor_name }));
  const sumPaid = (list) => Number(list.reduce((t, x) => t + x.paid, 0).toFixed(2));
  const debtPaid = { byCard, totalPaid: sumPaid(byCard) };
  const vendorDebtPaid = { byVendor, totalPaid: sumPaid(byVendor) };
  const thisMonth = compare.months[compare.months.length - 1];
  const fixedPaidByVendor = new Map(thisMonth.fixed.map((f) => [f.vendor, { paid: f.paid, paidDate: f.paidDate }]));

  const missingByShop = shops.map((s, i) => {
    const { missingDates } = analyzeMonthDays(perShop[i].dailyIncome, year, month, s.name === 'Hacıoğulları');
    return { shop: s.name, missingDates };
  });

  const now = new Date();
  let reconciliationFlags = null;
  if (Number(year) === now.getFullYear() && Number(month) === now.getMonth() + 1) {
    const cards = await api.creditCardsList();
    reconciliationFlags = cards.filter((c) => c.reconciliation?.flagged);
  }

  await renderReportPdf({
    titleLine2: `Aylık Özet Raporu — ${monthYearFormatter.format(new Date(year, month - 1, 1))}`,
    filename: `ozet-rapor-${year}-${String(month).padStart(2, '0')}.pdf`,
    combined,
    perShop,
    shops,
    waste,
    reconciliationFlags,
    debtPaid,
    vendorDebtPaid,
    debtPeriodLabel: snap.isLive ? 'Ay Başı / Şimdi' : 'Ay Başı / Ay Sonu',
    endDebtLabel: snap.isLive ? 'Şimdiki Borç' : 'Ay Sonu Borç',
    compareMonths: compare.months,
    fixedPaidByVendor,
    missingByShop,
    includeVendorExpenseSection: true,
  });
}

export async function generateWeeklyReportPdf({ weekStart, shops }) {
  const hacId = shops.find((s) => s.name === 'Hacıoğulları')?.id;
  const start = new Date(weekStart + 'T00:00:00');
  const end = new Date(start);
  end.setDate(end.getDate() + 7);
  const toStr = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const from = toStr(start);
  const to = toStr(end);
  const lastDay = new Date(end);
  lastDay.setDate(lastDay.getDate() - 1);

  const [combined, ...perShop] = await Promise.all([
    api.weeklySummary({ from, to }),
    ...shops.map((s) => api.weeklySummary({ shop_id: s.id, from, to })),
  ]);

  let waste = [];
  if (hacId) {
    waste = await api.wasteLogList({ shop_id: hacId, from, to });
  }

  const debtPaid = await api.creditCardsDebtPaid({ since: from });
  const vendorDebtPaid = await api.vendorDebtPaid({ since: from });

  const missingByShop = shops.map((s, i) => {
    const byDate = new Map(perShop[i].dailyIncome.map((r) => [r.date, r.total]));
    const missingDates = [];
    for (let d = new Date(start); d < end; d.setDate(d.getDate() + 1)) {
      const isHac = s.name === 'Hacıoğulları';
      const isSunday = d.getDay() === 0;
      if (isHac && isSunday) continue;
      const ds = toStr(d);
      if (!byDate.has(ds) || Number(byDate.get(ds)) === 0) missingDates.push(ds);
    }
    return { shop: s.name, missingDates };
  });

  await renderReportPdf({
    titleLine2: `Haftalık Özet Raporu — ${dateFormatter.format(start)} - ${dateFormatter.format(lastDay)}`,
    filename: `ozet-rapor-hafta-${from}.pdf`,
    combined,
    perShop,
    shops,
    waste,
    debtPaid,
    vendorDebtPaid,
    debtPeriodLabel: 'Hafta Başı / Şimdi',
    missingByShop,
    includeVendorExpenseSection: false,
  });
}
