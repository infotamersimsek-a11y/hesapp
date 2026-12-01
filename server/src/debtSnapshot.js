import { pool } from './db.js';

function toDateStr(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function nextDay(dateStr) {
  const d = new Date(`${dateStr}T00:00:00`);
  d.setDate(d.getDate() + 1);
  return toDateStr(d);
}

export function monthRange(year, month) {
  const y = Number(year);
  const m = Number(month);
  const from = `${y}-${String(m).padStart(2, '0')}-01`;
  const to = toDateStr(new Date(y, m, 0));
  return { from, to };
}

// Card + vendor debts on `from` (start of day) and `to` (end of day, inclusive),
// rebuilt from the debt logs (each log row stores the balance after the change),
// plus every movement and card-linked expense in between. If `to` is today or
// later the end value is the live balance.
export async function debtSnapshot(from, to) {
  const end = nextDay(to);
  const live = to >= toDateStr(new Date());

  const cards = await pool.query('SELECT id, name, owner, type, last4, debt_amount FROM credit_cards ORDER BY id');
  const cardAt = async (before) => new Map((await pool.query(
    `SELECT DISTINCT ON (credit_card_id) credit_card_id, amount FROM credit_card_debt_log
     WHERE recorded_at < $1 ORDER BY credit_card_id, recorded_at DESC, id DESC`,
    [before]
  )).rows.map((r) => [r.credit_card_id, Number(r.amount)]));
  const [cardStart, cardEnd] = await Promise.all([cardAt(from), cardAt(end)]);
  const cardMoves = (await pool.query(
    `SELECT credit_card_id, amount, recorded_at FROM credit_card_debt_log
     WHERE recorded_at >= $1 AND recorded_at < $2 ORDER BY recorded_at, id`,
    [from, end]
  )).rows;
  const cardExpenses = (await pool.query(
    `SELECT credit_card_id, to_char(date, 'YYYY-MM-DD') AS date, category AS label, note, amount FROM daily_expense
     WHERE credit_card_id IS NOT NULL AND date >= $1 AND date < $2
     UNION ALL
     SELECT credit_card_id, to_char(COALESCE(paid_date, make_date(year, month, 1)), 'YYYY-MM-DD'), vendor_name, note, amount FROM monthly_expense
     WHERE credit_card_id IS NOT NULL AND COALESCE(paid_date, make_date(year, month, 1)) >= $1 AND COALESCE(paid_date, make_date(year, month, 1)) < $2
     ORDER BY 2`,
    [from, end]
  )).rows;

  const vendors = await pool.query(
    'SELECT vendor_name FROM vendor_debt UNION SELECT DISTINCT vendor_name FROM vendor_debt_log ORDER BY vendor_name'
  );
  const liveVendors = new Map((await pool.query('SELECT vendor_name, debt_amount FROM vendor_debt')).rows.map((r) => [r.vendor_name, Number(r.debt_amount)]));
  const vendorAt = async (before) => new Map((await pool.query(
    `SELECT DISTINCT ON (vendor_name) vendor_name, amount FROM vendor_debt_log
     WHERE recorded_at < $1 ORDER BY vendor_name, recorded_at DESC, id DESC`,
    [before]
  )).rows.map((r) => [r.vendor_name, Number(r.amount)]));
  const [vendorStart, vendorEnd] = await Promise.all([vendorAt(from), vendorAt(end)]);
  const vendorMoves = (await pool.query(
    `SELECT vendor_name, amount, recorded_at FROM vendor_debt_log
     WHERE recorded_at >= $1 AND recorded_at < $2 ORDER BY recorded_at, id`,
    [from, end]
  )).rows;

  // balance-after rows → [{ at, balance, delta }]
  const withDelta = (rows, startDebt) => {
    let prev = startDebt;
    return rows.map((r) => {
      const balance = Number(r.amount);
      const delta = prev === null ? null : Number((balance - prev).toFixed(2));
      prev = balance;
      return { at: r.recorded_at, balance, delta };
    });
  };

  return {
    from,
    to,
    isLive: live,
    cards: cards.rows
      .map((c) => {
        const startDebt = cardStart.get(c.id) ?? null;
        return {
          id: c.id,
          name: c.name,
          owner: c.owner,
          type: c.type,
          last4: c.last4,
          startDebt,
          endDebt: live ? Number(c.debt_amount) : (cardEnd.get(c.id) ?? null),
          moves: withDelta(cardMoves.filter((m) => m.credit_card_id === c.id), startDebt),
          expenses: cardExpenses
            .filter((e) => e.credit_card_id === c.id)
            .map((e) => ({ date: e.date, label: e.label, note: e.note, amount: Number(e.amount) })),
        };
      })
      .filter((c) => c.startDebt !== null || c.endDebt !== null),
    vendors: vendors.rows
      .map((v) => {
        const startDebt = vendorStart.get(v.vendor_name) ?? null;
        return {
          vendor_name: v.vendor_name,
          startDebt,
          endDebt: live ? (liveVendors.get(v.vendor_name) ?? null) : (vendorEnd.get(v.vendor_name) ?? null),
          moves: withDelta(vendorMoves.filter((m) => m.vendor_name === v.vendor_name), startDebt),
        };
      })
      .filter((v) => v.startDebt !== null || v.endDebt !== null),
  };
}
