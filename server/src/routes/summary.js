import { Router } from 'express';
import { pool } from '../db.js';
import { debtSnapshot, monthRange } from '../debtSnapshot.js';

const router = Router();

router.get('/daily', async (req, res) => {
  const { shop_id, date } = req.query;
  if (!date) return res.status(400).json({ error: 'date required' });

  const params = [date];
  let shopFilter = '';
  if (shop_id) {
    params.push(shop_id);
    shopFilter = `AND shop_id = $${params.length}`;
  }

  const income = await pool.query(
    `SELECT method, COALESCE(SUM(amount),0) AS total FROM daily_income WHERE date=$1 ${shopFilter} GROUP BY method`,
    params
  );
  const expense = await pool.query(
    `SELECT COALESCE(SUM(amount),0) AS total FROM daily_expense WHERE date=$1 ${shopFilter}`,
    params
  );

  const cashIncome = Number(income.rows.find((r) => r.method === 'nakit')?.total ?? 0);
  const posIncome = Number(income.rows.find((r) => r.method === 'pos')?.total ?? 0);
  const totalExpense = Number(expense.rows[0].total);

  res.json({
    cashIncome,
    posIncome,
    income: cashIncome + posIncome,
    expense: totalExpense,
    balance: cashIncome + posIncome - totalExpense
  });
});

router.get('/monthly', async (req, res) => {
  const { shop_id, year, month } = req.query;
  if (!year || !month) return res.status(400).json({ error: 'year and month required' });

  const params = [year, month];
  let shopFilter = '';
  if (shop_id) {
    params.push(shop_id);
    shopFilter = `AND shop_id = $${params.length}`;
  }

  const income = await pool.query(
    `SELECT method, COALESCE(SUM(amount),0) AS total FROM daily_income
     WHERE EXTRACT(YEAR FROM date)=$1 AND EXTRACT(MONTH FROM date)=$2 ${shopFilter} GROUP BY method`,
    params
  );
  const fixedExpense = await pool.query(
    `SELECT COALESCE(SUM(amount),0) AS total FROM monthly_expense WHERE year=$1 AND month=$2 ${shopFilter}`,
    params
  );
  const dailyExpense = await pool.query(
    `SELECT COALESCE(SUM(amount),0) AS total FROM daily_expense WHERE EXTRACT(YEAR FROM date)=$1 AND EXTRACT(MONTH FROM date)=$2 ${shopFilter}`,
    params
  );
  const byCategory = await pool.query(
    `SELECT category, COALESCE(SUM(amount),0) AS total FROM daily_expense
     WHERE EXTRACT(YEAR FROM date)=$1 AND EXTRACT(MONTH FROM date)=$2 ${shopFilter}
     GROUP BY category ORDER BY total DESC`,
    params
  );
  const byVendor = await pool.query(
    `SELECT vendor_name, COALESCE(SUM(amount),0) AS total FROM monthly_expense
     WHERE year=$1 AND month=$2 ${shopFilter}
     GROUP BY vendor_name ORDER BY total DESC`,
    params
  );
  const byDate = await pool.query(
    `SELECT to_char(date, 'YYYY-MM-DD') AS date, COALESCE(SUM(amount),0) AS total, BOOL_OR(method='nakit') AS has_cash, BOOL_OR(method='pos') AS has_pos FROM daily_income
     WHERE EXTRACT(YEAR FROM date)=$1 AND EXTRACT(MONTH FROM date)=$2 ${shopFilter}
     GROUP BY date ORDER BY date`,
    params
  );
  const otherDetails = await pool.query(
    `SELECT note, amount, to_char(date, 'YYYY-MM-DD') AS date FROM daily_expense
     WHERE EXTRACT(YEAR FROM date)=$1 AND EXTRACT(MONTH FROM date)=$2 ${shopFilter}
     AND category='Diğer' AND amount > 100
     ORDER BY amount DESC`,
    params
  );
  const allDaily = await pool.query(
    `SELECT category AS label, note, amount, to_char(date, 'YYYY-MM-DD') AS date FROM daily_expense
     WHERE EXTRACT(YEAR FROM date)=$1 AND EXTRACT(MONTH FROM date)=$2 ${shopFilter}
     ORDER BY amount DESC`,
    params
  );
  const allFixed = await pool.query(
    `SELECT vendor_name AS label, note, amount, to_char(paid_date, 'YYYY-MM-DD') AS date FROM monthly_expense
     WHERE year=$1 AND month=$2 ${shopFilter}
     ORDER BY amount DESC`,
    params
  );

  const cashIncomeTotal = Number(income.rows.find((r) => r.method === 'nakit')?.total ?? 0);
  const posTotal = Number(income.rows.find((r) => r.method === 'pos')?.total ?? 0);
  const fixedExpenseTotal = Number(fixedExpense.rows[0].total);
  const dailyExpenseTotal = Number(dailyExpense.rows[0].total);

  res.json({
    posIncome: posTotal,
    cashIncome: cashIncomeTotal,
    totalIncome: posTotal + cashIncomeTotal,
    fixedExpense: fixedExpenseTotal,
    dailyExpense: dailyExpenseTotal,
    totalExpense: fixedExpenseTotal + dailyExpenseTotal,
    balance: posTotal + cashIncomeTotal - fixedExpenseTotal - dailyExpenseTotal,
    expenseByCategory: byCategory.rows.map((r) => ({ category: r.category, total: Number(r.total) })),
    expenseByVendor: byVendor.rows.map((r) => ({ vendor: r.vendor_name, total: Number(r.total) })),
    dailyIncome: byDate.rows.map((r) => ({ date: r.date, total: Number(r.total), hasCash: r.has_cash, hasPos: r.has_pos })),
    otherExpenseDetails: otherDetails.rows.map((r) => ({ note: r.note, amount: Number(r.amount), date: r.date })),
    largeExpenses: [...allDaily.rows, ...allFixed.rows]
      .map((r) => ({ label: r.label, note: r.note, amount: Number(r.amount), date: r.date }))
      .sort((a, b) => b.amount - a.amount),
  });
});

router.get('/weekly', async (req, res) => {
  const { shop_id, from, to } = req.query;
  if (!from || !to) return res.status(400).json({ error: 'from and to required' });

  const params = [from, to];
  let shopFilter = '';
  if (shop_id) {
    params.push(shop_id);
    shopFilter = `AND shop_id = $${params.length}`;
  }

  const income = await pool.query(
    `SELECT method, COALESCE(SUM(amount),0) AS total FROM daily_income
     WHERE date>=$1 AND date<$2 ${shopFilter} GROUP BY method`,
    params
  );
  const expense = await pool.query(
    `SELECT COALESCE(SUM(amount),0) AS total FROM daily_expense WHERE date>=$1 AND date<$2 ${shopFilter}`,
    params
  );
  const byCategory = await pool.query(
    `SELECT category, COALESCE(SUM(amount),0) AS total FROM daily_expense
     WHERE date>=$1 AND date<$2 ${shopFilter}
     GROUP BY category ORDER BY total DESC`,
    params
  );
  const byDate = await pool.query(
    `SELECT to_char(date, 'YYYY-MM-DD') AS date, COALESCE(SUM(amount),0) AS total, BOOL_OR(method='nakit') AS has_cash, BOOL_OR(method='pos') AS has_pos FROM daily_income
     WHERE date>=$1 AND date<$2 ${shopFilter}
     GROUP BY date ORDER BY date`,
    params
  );
  const largeExpenses = await pool.query(
    `SELECT category AS label, note, amount, to_char(date, 'YYYY-MM-DD') AS date FROM daily_expense
     WHERE date>=$1 AND date<$2 ${shopFilter}
     ORDER BY amount DESC`,
    params
  );

  const cashIncomeTotal = Number(income.rows.find((r) => r.method === 'nakit')?.total ?? 0);
  const posTotal = Number(income.rows.find((r) => r.method === 'pos')?.total ?? 0);
  const totalExpense = Number(expense.rows[0].total);

  res.json({
    posIncome: posTotal,
    cashIncome: cashIncomeTotal,
    totalIncome: posTotal + cashIncomeTotal,
    totalExpense,
    balance: posTotal + cashIncomeTotal - totalExpense,
    expenseByCategory: byCategory.rows.map((r) => ({ category: r.category, total: Number(r.total) })),
    dailyIncome: byDate.rows.map((r) => ({ date: r.date, total: Number(r.total), hasCash: r.has_cash, hasPos: r.has_pos })),
    largeExpenses: largeExpenses.rows.map((r) => ({ label: r.label, note: r.note, amount: Number(r.amount), date: r.date })),
  });
});

router.get('/debt-snapshot', async (req, res) => {
  const { from, to, year, month } = req.query;
  if (from && to) return res.json(await debtSnapshot(from, to));
  if (!year || !month) return res.status(400).json({ error: 'from/to or year/month required' });
  const r = monthRange(year, month);
  res.json(await debtSnapshot(r.from, r.to));
});

// last N months side by side (both shops combined) for month-over-month comparison
router.get('/compare', async (req, res) => {
  const { year, month } = req.query;
  if (!year || !month) return res.status(400).json({ error: 'year and month required' });
  const count = Math.min(Math.max(Number(req.query.count) || 3, 1), 12);
  const periods = Array.from({ length: count }, (_, i) => {
    const idx = Number(year) * 12 + Number(month) - 1 - (count - 1 - i);
    return { year: Math.floor(idx / 12), month: (idx % 12) + 1 };
  });

  const months = await Promise.all(periods.map(async ({ year: y, month: m }) => {
    const params = [y, m];
    const [income, byCategory, fixedItems, debts] = await Promise.all([
      pool.query(
        `SELECT method, COALESCE(SUM(amount),0) AS total FROM daily_income
         WHERE EXTRACT(YEAR FROM date)=$1 AND EXTRACT(MONTH FROM date)=$2 GROUP BY method`,
        params
      ),
      pool.query(
        `SELECT category, COALESCE(SUM(amount),0) AS total FROM daily_expense
         WHERE EXTRACT(YEAR FROM date)=$1 AND EXTRACT(MONTH FROM date)=$2 GROUP BY category`,
        params
      ),
      pool.query(
        `SELECT vendor_name, SUM(amount) AS amount, BOOL_AND(paid_date IS NOT NULL) AS paid,
                to_char(MAX(paid_date), 'YYYY-MM-DD') AS paid_date
         FROM monthly_expense WHERE year=$1 AND month=$2 GROUP BY vendor_name`,
        params
      ),
      debtSnapshot(monthRange(y, m).from, monthRange(y, m).to),
    ]);
    const cashIncome = Number(income.rows.find((r) => r.method === 'nakit')?.total ?? 0);
    const posIncome = Number(income.rows.find((r) => r.method === 'pos')?.total ?? 0);
    const expenseByCategory = byCategory.rows.map((r) => ({ category: r.category, total: Number(r.total) }));
    const fixed = fixedItems.rows.map((r) => ({ vendor: r.vendor_name, amount: Number(r.amount), paid: r.paid, paidDate: r.paid_date }));
    const dailyExpense = expenseByCategory.reduce((a, r) => a + r.total, 0);
    const fixedExpense = fixed.reduce((a, r) => a + r.amount, 0);
    return {
      year: y,
      month: m,
      cashIncome,
      posIncome,
      dailyExpense,
      fixedExpense,
      expenseByCategory,
      fixed,
      cards: debts.cards,
      vendors: debts.vendors,
      isLive: debts.isLive,
    };
  }));
  res.json({ months });
});

export default router;
