CREATE TABLE IF NOT EXISTS shops (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);

INSERT INTO shops (name) VALUES ('Hacıoğulları'), ('Çıtır Tatlı')
  ON CONFLICT (name) DO NOTHING;

CREATE TABLE IF NOT EXISTS daily_income (
  id SERIAL PRIMARY KEY,
  shop_id INTEGER NOT NULL REFERENCES shops(id),
  date DATE NOT NULL,
  method TEXT NOT NULL DEFAULT 'nakit' CHECK (method IN ('nakit', 'pos')),
  amount NUMERIC(12,2) NOT NULL,
  note TEXT
);

CREATE TABLE IF NOT EXISTS credit_cards (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  owner TEXT NOT NULL DEFAULT 'Tamer',
  type TEXT NOT NULL DEFAULT 'Kredi Kartı',
  last4 TEXT,
  credit_limit NUMERIC(12,2),
  debt_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  statement_day INTEGER CHECK (statement_day BETWEEN 1 AND 31),
  due_day INTEGER CHECK (due_day BETWEEN 1 AND 31),
  note TEXT,
  deferred_month TEXT
);

CREATE TABLE IF NOT EXISTS credit_card_debt_log (
  id SERIAL PRIMARY KEY,
  credit_card_id INTEGER NOT NULL REFERENCES credit_cards(id) ON DELETE CASCADE,
  amount NUMERIC(12,2) NOT NULL,
  recorded_at TIMESTAMP NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS daily_expense (
  id SERIAL PRIMARY KEY,
  shop_id INTEGER NOT NULL REFERENCES shops(id),
  date DATE NOT NULL,
  category TEXT NOT NULL,
  amount NUMERIC(12,2) NOT NULL,
  note TEXT,
  credit_card_id INTEGER REFERENCES credit_cards(id) ON DELETE SET NULL,
  cash_source TEXT CHECK (cash_source IN ('gunluk_gelir', 'butce')),
  person TEXT CHECK (person IN ('Tamer', 'Ramazan'))
);

CREATE TABLE IF NOT EXISTS budget_transaction (
  id SERIAL PRIMARY KEY,
  shop_id INTEGER NOT NULL REFERENCES shops(id),
  amount NUMERIC(12,2) NOT NULL,
  note TEXT,
  date DATE NOT NULL DEFAULT CURRENT_DATE,
  daily_expense_id INTEGER REFERENCES daily_expense(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS monthly_expense (
  id SERIAL PRIMARY KEY,
  shop_id INTEGER NOT NULL REFERENCES shops(id),
  year INTEGER NOT NULL,
  month INTEGER NOT NULL CHECK (month BETWEEN 1 AND 12),
  vendor_name TEXT NOT NULL,
  category TEXT,
  amount NUMERIC(12,2) NOT NULL,
  note TEXT,
  credit_card_id INTEGER REFERENCES credit_cards(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS vendor_debt (
  vendor_name TEXT PRIMARY KEY,
  debt_amount NUMERIC(12,2) NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS vendor_debt_log (
  id SERIAL PRIMARY KEY,
  vendor_name TEXT NOT NULL,
  amount NUMERIC(12,2) NOT NULL,
  recorded_at TIMESTAMP NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS waste_log (
  id SERIAL PRIMARY KEY,
  shop_id INTEGER NOT NULL REFERENCES shops(id),
  date DATE NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('Sıcak Tatlı', 'Cevizli Baklava-Kadayıf', 'Fıstıklı Baklava-Kadayıf', 'Diğer')),
  amount_kg NUMERIC(10,2) NOT NULL,
  note TEXT
);

-- entry time for fixed expenses (old rows stay NULL = unknown)
ALTER TABLE monthly_expense ADD COLUMN IF NOT EXISTS created_at TIMESTAMP;
ALTER TABLE monthly_expense ALTER COLUMN created_at SET DEFAULT now();
-- deleted cards are archived (hidden from lists) so their debt history stays
ALTER TABLE credit_cards ADD COLUMN IF NOT EXISTS archived_at TIMESTAMP;

-- payment date for fixed expenses (NULL = not paid yet)
ALTER TABLE monthly_expense ADD COLUMN IF NOT EXISTS paid_date DATE;

CREATE INDEX IF NOT EXISTS idx_daily_income_date ON daily_income(shop_id, date);
CREATE INDEX IF NOT EXISTS idx_daily_expense_date ON daily_expense(shop_id, date);
CREATE INDEX IF NOT EXISTS idx_monthly_expense_ym ON monthly_expense(shop_id, year, month);
CREATE INDEX IF NOT EXISTS idx_debt_log_card ON credit_card_debt_log(credit_card_id, recorded_at);
CREATE INDEX IF NOT EXISTS idx_budget_transaction_shop ON budget_transaction(shop_id);
CREATE INDEX IF NOT EXISTS idx_vendor_debt_log ON vendor_debt_log(vendor_name, recorded_at);
CREATE INDEX IF NOT EXISTS idx_waste_log_date ON waste_log(shop_id, date);
