import { useEffect, useState } from 'react';
import { api } from './api';
import VoiceEntry from './VoiceEntry';
import ReceiptExpense from './ReceiptExpense';
import ShopSwitcher from './ShopSwitcher';
import { useLiveRefresh } from './useLiveRefresh';
import { getDefaultShop } from './auth';
import { splitCardsByUsage } from './bankColors';

function formatYMD(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
function today() { return formatYMD(new Date()); }
function daysAgo(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return formatYMD(d);
}
const FREE_EDIT_DAYS = 3;
const FREE_EDIT_DATES = Array.from({ length: FREE_EDIT_DAYS }, (_, i) => daysAgo(i));
const isToday = (isoDate) => isoDate.slice(0, 10) === today();
const isFreeEditDate = (isoDate) => FREE_EDIT_DATES.includes(isoDate.slice(0, 10));
const DAYS_PER_PAGE = 2;
const EXPENSE_CATEGORIES = ['Yemek', 'Temizlik', 'Kişisel Giderler', 'Ekstra Giderler', 'Ürün Alımı', 'Mutfak', 'Ekipman', 'Pazar Alışverişi', 'Kredi Kartı Ödemesi', 'Diğer'];
const CARD_PAYMENT_CATEGORY = 'Kredi Kartı Ödemesi';
const PERSONAL_EXPENSE_CATEGORY = 'Kişisel Giderler';
const CARD_OWNER_SHOP = { Tamer: 'Çıtır Tatlı', Ramazan: 'Hacıoğulları' };
const WASTE_CATEGORIES = ['Sıcak Tatlı', 'Cevizli Baklava-Kadayıf', 'Fıstıklı Baklava-Kadayıf', 'Diğer'];

const dateFormatter = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
const formatDate = (isoDate) => dateFormatter.format(new Date(isoDate));

function AmountEditor({ item, onSave }) {
  const [editing, setEditing] = useState(false);
  const [amount, setAmount] = useState(item.amount);
  const [pw, setPw] = useState('');
  const [err, setErr] = useState(null);
  const needsPassword = !isFreeEditDate(item.date);

  if (!editing) {
    return <button className="edit-link" onClick={() => setEditing(true)}>Düzenle</button>;
  }

  const save = async () => {
    setErr(null);
    try {
      await onSave(amount, needsPassword ? pw : undefined);
      setEditing(false);
    } catch (e) {
      setErr(e.message);
    }
  };

  return (
    <span className="edit-inline">
      <input type="number" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
      {needsPassword && (
        <input type="password" placeholder="Yönetici şifresi" value={pw} onChange={(e) => setPw(e.target.value)} />
      )}
      <button type="button" onClick={save}>Kaydet</button>
      <button type="button" onClick={() => setEditing(false)}>Vazgeç</button>
      {err && <span className="bad"> {err}</span>}
    </span>
  );
}

function formatDateRangeLabel(dayGroups) {
  if (dayGroups.length === 0) return null;
  const dates = dayGroups.map((g) => formatYMD(new Date(g.date))).sort();
  const first = dates[0];
  const last = dates[dates.length - 1];
  if (first === last) return formatDate(first);
  return `${formatDate(first)} - ${formatDate(last)} arası`;
}

function Pager({ page, totalPages, onChange, rangeLabel }) {
  if (!rangeLabel && totalPages <= 1) return null;
  return (
    <div className="pager">
      {rangeLabel && <span className="pager-range">{rangeLabel}</span>}
      {totalPages > 1 && (
        <>
          <button type="button" disabled={page === 0} onClick={() => onChange(page - 1)}>◀ Yeni</button>
          <span>Sayfa {page + 1} / {totalPages}</span>
          <button type="button" disabled={page >= totalPages - 1} onClick={() => onChange(page + 1)}>Eski ▶</button>
        </>
      )}
    </div>
  );
}

function BudgetPanel({ shopId, date, isBackdated, adminPassword }) {
  const [budget, setBudget] = useState(null);
  const [topupAmount, setTopupAmount] = useState('');
  const [topupNote, setTopupNote] = useState('');
  const [showTopup, setShowTopup] = useState(false);
  const [error, setError] = useState(null);

  const reload = async () => {
    if (!shopId) return;
    const b = await api.budgetGet(shopId);
    setBudget(b);
  };

  useEffect(() => { reload(); }, [shopId]);
  useLiveRefresh(reload);

  const topup = async (e) => {
    e.preventDefault();
    if (!topupAmount) return;
    setError(null);
    try {
      await api.budgetTopup({ shop_id: shopId, amount: topupAmount, note: topupNote, date, admin_password: isBackdated ? adminPassword : undefined });
      setTopupAmount('');
      setTopupNote('');
      setShowTopup(false);
      reload();
    } catch (err) {
      setError(err.message);
    }
  };

  if (!budget) return null;

  return (
    <section className="budget-panel">
      <div className="budget-header">
        <h3>Var Olan Bütçe</h3>
        <span className={budget.balance >= 0 ? 'ok' : 'bad'}>{budget.balance.toFixed(2)} ₺</span>
        <button type="button" className="file-btn" onClick={() => setShowTopup((v) => !v)}>{showTopup ? 'Vazgeç' : '+ Bütçeye Ekle'}</button>
      </div>
      {showTopup && (
        <form onSubmit={topup} className="budget-topup-form">
          <input type="number" step="0.01" placeholder="Tutar" value={topupAmount} onChange={(e) => setTopupAmount(e.target.value)} required />
          <input type="text" placeholder="Not (opsiyonel)" value={topupNote} onChange={(e) => setTopupNote(e.target.value)} />
          <button type="submit">Ekle</button>
        </form>
      )}
      {error && <p className="bad">{error}</p>}
    </section>
  );
}

function WastePanel({ shopId, date, isBackdated, adminPassword }) {
  const [category, setCategory] = useState(WASTE_CATEGORIES[0]);
  const [kg, setKg] = useState('');
  const [note, setNote] = useState('');
  const [entries, setEntries] = useState([]);
  const [error, setError] = useState(null);

  const reload = async () => {
    if (!shopId) return;
    setEntries(await api.wasteLogList({ shop_id: shopId, from: date, to: date }));
  };

  useEffect(() => { reload(); }, [shopId, date]);
  useLiveRefresh(reload);

  const add = async (e) => {
    e.preventDefault();
    if (!kg) return;
    setError(null);
    try {
      await api.wasteLogCreate({ shop_id: shopId, date, category, amount_kg: kg, note, admin_password: isBackdated ? adminPassword : undefined });
      setKg('');
      setNote('');
      reload();
    } catch (err) {
      setError(err.message);
    }
  };

  const editable = isToday(date);
  const total = entries.reduce((s, e) => s + Number(e.amount_kg), 0);

  return (
    <section>
      <h3>İmha (Fire) Takibi</h3>
      <p className="hint">Gün sonunda atılan/imha edilen ürünü kg olarak kaydet — aylık ve haftalık toplamlar Aylık sekmesinde görünür.</p>
      <form onSubmit={add}>
        <select value={category} onChange={(e) => setCategory(e.target.value)}>
          {WASTE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <input type="number" step="0.1" placeholder="Kg" value={kg} onChange={(e) => setKg(e.target.value)} required />
        <input type="text" placeholder="Not (opsiyonel)" value={note} onChange={(e) => setNote(e.target.value)} />
        <button type="submit">Ekle</button>
      </form>
      {error && <p className="bad">{error}</p>}
      {entries.length > 0 && (
        <ul>
          {entries.map((w) => (
            <li key={w.id}>
              {w.category}: {Number(w.amount_kg).toLocaleString('tr-TR')} kg {w.note ? `— ${w.note}` : ''}
              {editable && <button onClick={() => api.wasteLogDelete(w.id).then(reload)}>Sil</button>}
            </li>
          ))}
          <li><strong>Toplam: {total.toLocaleString('tr-TR')} kg</strong></li>
        </ul>
      )}
    </section>
  );
}

function groupByDate(entries) {
  const days = {};
  for (const e of entries) {
    (days[e.date] ??= []).push(e);
  }
  return Object.entries(days)
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .map(([date, items]) => ({
      date,
      items,
      total: items.reduce((s, i) => s + Number(i.amount), 0),
    }));
}

export default function DailyTab({ shops, defaultShopName }) {
  const initialShop = shops.find((s) => s.name === defaultShopName) ?? shops[0];
  const [shopId, setShopId] = useState(initialShop?.id ?? '');
  const [date, setDate] = useState(today());
  const [adminPassword, setAdminPassword] = useState('');
  const [incomeMethod, setIncomeMethod] = useState('nakit');
  const [incomeAmount, setIncomeAmount] = useState('');
  const [incomeNote, setIncomeNote] = useState('');
  const [expenseCategory, setExpenseCategory] = useState(EXPENSE_CATEGORIES[0]);
  const [expenseAmount, setExpenseAmount] = useState('');
  const [expenseNote, setExpenseNote] = useState('');
  const [expenseCardId, setExpenseCardId] = useState('');
  const [cashSource, setCashSource] = useState('');
  const [expensePerson, setExpensePerson] = useState('');
  const [allIncomes, setAllIncomes] = useState([]);
  const [allExpenses, setAllExpenses] = useState([]);
  const [cards, setCards] = useState([]);
  const [error, setError] = useState(null);
  const [incomePage, setIncomePage] = useState(0);
  const [expensePage, setExpensePage] = useState(0);

  const isTrustedAdmin = getDefaultShop() === 'Hacıoğulları';
  const isBackdated = !isFreeEditDate(date) && !isTrustedAdmin;

  const reload = async () => {
    if (!shopId) return;
    const [inc, exp, cardList] = await Promise.all([
      api.dailyIncomeList({ shop_id: shopId }),
      // expenses are shared between the two shops, so list all of them
      api.dailyExpenseList({}),
      api.creditCardsList(),
    ]);
    setAllIncomes(inc);
    setAllExpenses(exp);
    setCards(cardList);
  };

  useEffect(() => { reload(); }, [shopId]);
  useEffect(() => { setIncomePage(0); setExpensePage(0); }, [shopId]);
  useLiveRefresh(reload);

  const addIncome = async (e) => {
    e.preventDefault();
    if (!incomeAmount) return;
    setError(null);
    try {
      await api.dailyIncomeCreate({ shop_id: shopId, date, method: incomeMethod, amount: incomeAmount, note: incomeNote, admin_password: isBackdated ? adminPassword : undefined });
      setIncomeAmount('');
      setIncomeNote('');
      reload();
    } catch (err) {
      setError(err.message);
    }
  };

  const addExpense = async (e) => {
    e.preventDefault();
    if (!expenseAmount) return;
    if (expenseCategory === CARD_PAYMENT_CATEGORY && !expenseCardId) {
      setError('Kredi kartı ödemesi için kart seçmelisin');
      return;
    }
    const needsCashSource = !expenseCardId || expenseCategory === CARD_PAYMENT_CATEGORY;
    if (needsCashSource && !cashSource) {
      setError('Kaynak seç: Günlük Gelirden mi, Var Olan Bütçeden mi?');
      return;
    }
    if (expenseCategory === PERSONAL_EXPENSE_CATEGORY && !expensePerson) {
      setError('Kişisel gider için Tamer mi Ramazan mı seçmelisin');
      return;
    }
    setError(null);
    let effectiveShopId = shopId;
    if (expenseCategory === CARD_PAYMENT_CATEGORY && expenseCardId) {
      const card = cards.find((c) => c.id === Number(expenseCardId));
      const targetShopName = card ? CARD_OWNER_SHOP[card.owner] : null;
      const targetShop = targetShopName ? shops.find((s) => s.name === targetShopName) : null;
      if (targetShop) effectiveShopId = targetShop.id;
    }
    try {
      await api.dailyExpenseCreate({
        shop_id: effectiveShopId,
        date,
        category: expenseCategory,
        amount: expenseAmount,
        note: expenseNote,
        credit_card_id: expenseCardId || null,
        cash_source: needsCashSource ? cashSource : null,
        person: expenseCategory === PERSONAL_EXPENSE_CATEGORY ? expensePerson : null,
        admin_password: isBackdated ? adminPassword : undefined,
      });
      setExpenseAmount('');
      setExpenseNote('');
      setExpenseCardId('');
      setCashSource('');
      setExpensePerson('');
      if (effectiveShopId !== shopId) {
        const targetShop = shops.find((s) => s.id === effectiveShopId);
        alert(`Ödeme ${targetShop?.name ?? 'ilgili dükkana'} kaydedildi (kart sahibine göre otomatik)`);
      }
      reload();
    } catch (err) {
      setError(err.message);
    }
  };

  const incomeDays = groupByDate(allIncomes);
  const expenseDays = groupByDate(allExpenses);
  const cashExpenseByDate = {};
  for (const x of allExpenses) {
    if (x.shop_id !== shopId) continue;
    const countsAsCash = x.cash_source === 'gunluk_gelir' || (!x.credit_card_id && !x.cash_source);
    if (countsAsCash) {
      const key = x.date.slice(0, 10);
      cashExpenseByDate[key] = (cashExpenseByDate[key] || 0) + Number(x.amount);
    }
  }
  const incomeTotalPages = Math.max(1, Math.ceil(incomeDays.length / DAYS_PER_PAGE));
  const expenseTotalPages = Math.max(1, Math.ceil(expenseDays.length / DAYS_PER_PAGE));
  const incomePageClamped = Math.min(incomePage, incomeTotalPages - 1);
  const expensePageClamped = Math.min(expensePage, expenseTotalPages - 1);
  const incomeDaysPage = incomeDays.slice(incomePageClamped * DAYS_PER_PAGE, (incomePageClamped + 1) * DAYS_PER_PAGE);
  const expenseDaysPage = expenseDays.slice(expensePageClamped * DAYS_PER_PAGE, (expensePageClamped + 1) * DAYS_PER_PAGE);

  return (
    <div>
      <ShopSwitcher shops={shops} shopId={shopId} onChange={setShopId} />

      <div className="filters">
        <input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} />
        <span className="hint">{formatDate(date)}{isBackdated && ' — geçmişe dönük'}</span>
      </div>

      {isBackdated && (
        <div className="admin-gate">
          <input
            type="password"
            placeholder={`Yönetici şifresi (son ${FREE_EDIT_DAYS} günden eski tarih için gerekli)`}
            value={adminPassword}
            onChange={(e) => setAdminPassword(e.target.value)}
          />
        </div>
      )}
      {error && <p className="bad">{error}</p>}

      <BudgetPanel shopId={shopId} date={date} isBackdated={isBackdated} adminPassword={adminPassword} />

      <div className="grid">
        <section className="section-income">
          <h3>Gelir Ekle</h3>
          <form onSubmit={addIncome}>
            <select value={incomeMethod} onChange={(e) => setIncomeMethod(e.target.value)}>
              <option value="nakit">Nakit</option>
              <option value="pos">POS</option>
            </select>
            <input type="number" step="0.01" placeholder="Tutar" value={incomeAmount} onChange={(e) => setIncomeAmount(e.target.value)} required />
            <input type="text" placeholder="Not (opsiyonel)" value={incomeNote} onChange={(e) => setIncomeNote(e.target.value)} />
            <button type="submit">Ekle</button>
          </form>
        </section>

        <section className="section-expense">
          <h3>Gider Ekle (ortak)</h3>
          <p className="hint">Giderler iki dükkan için ortak — hangi dükkan seçili olursa olsun aynı listeye yazılır.</p>
          <form onSubmit={addExpense}>
            <select value={expenseCategory} onChange={(e) => setExpenseCategory(e.target.value)}>
              {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <input type="number" step="0.01" placeholder="Tutar" value={expenseAmount} onChange={(e) => setExpenseAmount(e.target.value)} required />
            <input type="text" placeholder="Not (opsiyonel)" value={expenseNote} onChange={(e) => setExpenseNote(e.target.value)} />
            {expenseCategory === PERSONAL_EXPENSE_CATEGORY && (
              <select value={expensePerson} onChange={(e) => setExpensePerson(e.target.value)} required>
                <option value="">Kime ait?</option>
                <option value="Tamer">Tamer</option>
                <option value="Ramazan">Ramazan</option>
              </select>
            )}
            <select
              value={expenseCardId}
              onChange={(e) => { setExpenseCardId(e.target.value); if (e.target.value && expenseCategory !== CARD_PAYMENT_CATEGORY) setCashSource(''); }}
              required={expenseCategory === CARD_PAYMENT_CATEGORY}
            >
              <option value="">{expenseCategory === CARD_PAYMENT_CATEGORY ? 'Kart seç' : 'Ödeme kartı yok (nakit/pos)'}</option>
              {(() => {
                const option = (c) => {
                  const label = `${c.name} ${c.owner} — ${c.type}${c.last4 ? ` ••••${c.last4}` : ''}`;
                  return (
                    <option key={c.id} value={c.id}>
                      {expenseCategory === CARD_PAYMENT_CATEGORY ? `${label} borcuna öde` : `${label} ile ödendi`}
                    </option>
                  );
                };
                const { frequent, others } = splitCardsByUsage(cards);
                if (frequent.length === 0) return others.map(option);
                return (
                  <>
                    <optgroup label="En çok kullanılan">{frequent.map(option)}</optgroup>
                    <optgroup label="Diğer kartlar">{others.map(option)}</optgroup>
                  </>
                );
              })()}
            </select>
            {(!expenseCardId || expenseCategory === CARD_PAYMENT_CATEGORY) && (
              <select value={cashSource} onChange={(e) => setCashSource(e.target.value)} required>
                <option value="">
                  {expenseCategory === CARD_PAYMENT_CATEGORY ? 'Ödeme kaynağı seç' : 'Nakit kaynağı seç'}
                </option>
                <option value="gunluk_gelir">Günlük Gelirden</option>
                <option value="butce">Var Olan Bütçeden</option>
              </select>
            )}
            <button type="submit">Ekle</button>
          </form>
          <ReceiptExpense shopId={shopId} date={date} adminPassword={isBackdated ? adminPassword : undefined} onSaved={reload} />
        </section>
      </div>

      <section className="voice-section">
        <h3>Sesle Gelir/Gider Ekle</h3>
        <p className="hint">Mikrofona bas, konuş (örn: "500 lira nakit geldi, 200 lira pos geldi, 50 lira temizlik gideri oldu"), çıkan işlemleri kontrol edip onayla.</p>
        <VoiceEntry shopId={shopId} date={date} adminPassword={isBackdated ? adminPassword : undefined} onSaved={reload} />
      </section>

      {shops.find((s) => s.id === shopId)?.name === 'Hacıoğulları' && (
        <WastePanel shopId={shopId} date={date} isBackdated={isBackdated} adminPassword={adminPassword} />
      )}

      <div className="grid history-grid">
        <section>
          <h3>Gelir Geçmişi</h3>
          <Pager page={incomePageClamped} totalPages={incomeTotalPages} onChange={setIncomePage} rangeLabel={formatDateRangeLabel(incomeDaysPage)} />
          {incomeDays.length === 0 && <p className="hint">Henüz kayıt yok.</p>}
          {incomeDaysPage.map((d) => {
            const editable = isToday(d.date);
            const nakitTotal = d.items.filter((i) => i.method === 'nakit').reduce((s, i) => s + Number(i.amount), 0);
            const cashExpense = cashExpenseByDate[d.date.slice(0, 10)] || 0;
            return (
              <div className={`day-card${editable ? '' : ' backdated'}`} key={d.date}>
                <div className="day-card-header">
                  <strong>{formatDate(d.date)}</strong>
                  {!editable && <span className="backdated-flag">Kilitli</span>}
                  <span className="ok">Toplam: {d.total.toFixed(2)} ₺</span>
                </div>
                {cashExpense > 0 && (
                  <p className="hint">Nakit Gider: {cashExpense.toFixed(2)} ₺ — Net Nakit: {(nakitTotal - cashExpense).toFixed(2)} ₺</p>
                )}
                <ul>
                  {d.items.map((i) => (
                    <li key={i.id}>
                      <span className={i.method === 'pos' ? 'tag-pos' : 'tag-nakit'}>{i.method === 'pos' ? 'POS' : 'Nakit'}</span>
                      {Number(i.amount).toFixed(2)} ₺ {i.note ? `— ${i.note}` : ''}
                      <AmountEditor
                        item={i}
                        onSave={(amount, admin_password) => api.dailyIncomeUpdate(i.id, {
                          shop_id: i.shop_id, date: i.date.slice(0, 10), method: i.method, amount, note: i.note, admin_password,
                        }).then(reload)}
                      />
                      {editable && <button onClick={() => api.dailyIncomeDelete(i.id).then(reload)}>Sil</button>}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </section>

        <section>
          <h3>Gider Geçmişi (ortak)</h3>
          <Pager page={expensePageClamped} totalPages={expenseTotalPages} onChange={setExpensePage} rangeLabel={formatDateRangeLabel(expenseDaysPage)} />
          {expenseDays.length === 0 && <p className="hint">Henüz kayıt yok.</p>}
          {expenseDaysPage.map((d) => {
            const editable = isToday(d.date);
            return (
              <div className={`day-card${editable ? '' : ' backdated'}`} key={d.date}>
                <div className="day-card-header">
                  <strong>{formatDate(d.date)}</strong>
                  {!editable && <span className="backdated-flag">Kilitli</span>}
                  <span className="bad">Toplam: {d.total.toFixed(2)} ₺</span>
                </div>
                <ul>
                  {d.items.map((x) => {
                    const card = cards.find((c) => c.id === x.credit_card_id);
                    return (
                      <li key={x.id}>
                        {x.category}: {Number(x.amount).toFixed(2)} ₺ {x.note ? `— ${x.note}` : ''} {card ? <span className="tag-pos">{card.name} {card.owner}{card.last4 ? ` ••••${card.last4}` : ''}</span> : ''} {x.person ? <span className="tag-pos">{x.person}</span> : ''} {x.cash_source === 'butce' ? <span className="tag-butce">Bütçe</span> : ''}
                        <AmountEditor
                          item={x}
                          onSave={(amount, admin_password) => api.dailyExpenseUpdate(x.id, {
                            shop_id: x.shop_id, date: x.date.slice(0, 10), category: x.category, amount, note: x.note, credit_card_id: x.credit_card_id, cash_source: x.cash_source, person: x.person, admin_password,
                          }).then(reload)}
                        />
                        {editable && <button onClick={() => api.dailyExpenseDelete(x.id).then(reload)}>Sil</button>}
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </section>
      </div>
    </div>
  );
}
