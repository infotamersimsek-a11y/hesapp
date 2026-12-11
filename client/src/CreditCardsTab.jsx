import { useEffect, useState } from 'react';
import { api } from './api';
import { useLiveRefresh } from './useLiveRefresh';
import { formatMoney } from './format';
import { getBankColor, getContrastText, TURKISH_BANKS, SUPPLIER_COLORS, getSupplierColor } from './bankColors';
import { getDefaultShop } from './auth';

const dateFormatter = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
const formatDate = (isoDate) => dateFormatter.format(new Date(isoDate));

const OWNERS = ['Tamer', 'Ramazan'];
const CARD_TYPES = ['Kredi Kartı', 'Esnek Hesap', 'İhtiyaç Kredisi', 'Cari Hesap', 'Diğer'];
const SUPPLIER_COMPANIES = Object.keys(SUPPLIER_COLORS);
const getEntityColor = (name) => SUPPLIER_COLORS[name] || getBankColor(name);

function groupCards(cards) {
  const map = new Map();
  for (const c of cards) {
    const key = `${c.name}||${c.owner}`;
    if (!map.has(key)) map.set(key, { name: c.name, owner: c.owner, items: [] });
    map.get(key).items.push(c);
  }
  return Array.from(map.values());
}

function BalancePhoto({ onRead }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const onFile = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.append('image', file);
      const result = await api.cardBalance(form);
      onRead(String(result.draft.amount ?? ''));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="balance-photo">
      <label className="file-btn small">
        {busy ? '...' : '📷'}
        <input type="file" accept="image/*" onChange={onFile} disabled={busy} hidden />
      </label>
      {error && <span className="bad"> {error}</span>}
    </span>
  );
}

function CardDetailsPhoto({ onRead }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const onFile = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.append('image', file);
      const result = await api.cardDetails(form);
      onRead(result.draft);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <span>
      <label className="file-btn">
        {busy ? 'Okunuyor...' : '📷 Fotoğraftan Doldur'}
        <input type="file" accept="image/*" onChange={onFile} disabled={busy} hidden />
      </label>
      {error && <p className="bad">{error}</p>}
    </span>
  );
}

function DebtItem({ c, onDone, onDelete, onDefer }) {
  const [showDetail, setShowDetail] = useState(false);
  const limitPct = c.credit_limit ? Math.min(100, Math.max(0, Math.round((Number(c.debt_amount) / Number(c.credit_limit)) * 100))) : null;
  const hasHistory = c.recent_charges.length > 0;

  return (
    <div className="debt-item">
      <div className="debt-item-top">
        <span className="debt-item-type">{c.type}{c.last4 ? ` •••• ${c.last4}` : ''}</span>
        <div className="debt-item-flags">
          {c.due_soon && <span className="backdated-flag">{c.days_until_due} gün</span>}
          {c.is_deferred_this_month && <span className="deferred-flag">Ertelendi</span>}
          <button className="delete-link" onClick={() => onDelete(c)}>Sil</button>
        </div>
      </div>

      <div className="debt-hero">
        <span className="debt-hero-label">Borç</span>
        <span className="debt-hero-value">{formatMoney(c.debt_amount)}</span>
      </div>

      {c.credit_limit != null && (
        <div className="limit-bar-wrap">
          <div className="limit-bar-track">
            <div className="limit-bar-fill" style={{ width: `${limitPct}%` }} />
          </div>
          <span className="limit-bar-caption">Kullanılabilir {formatMoney(c.available_limit)} / {formatMoney(c.credit_limit)}</span>
        </div>
      )}

      {(c.statement_day || c.due_day) && (
        <div className="date-chip-row">
          {c.statement_day && <span className="date-chip">Kesim {c.statement_day} · {formatDate(c.next_statement_date)}</span>}
          {c.due_day && <span className="date-chip">Ödeme {c.due_day} · {formatDate(c.next_due_date)}</span>}
        </div>
      )}

      <label className="hint defer-toggle">
        <input type="checkbox" checked={!!c.is_deferred_this_month} onChange={(e) => onDefer(c.id, e.target.checked)} />
        Bu ay ödemeyi ertele
      </label>

      {c.note && <p className="debt-note">{c.note}</p>}

      {hasHistory && (
        <>
          <button type="button" className="detail-toggle" onClick={() => setShowDetail((v) => !v)}>
            {showDetail ? 'Geçmişi gizle ▲' : 'Geçmişi göster ▼'}
          </button>
          {showDetail && c.recent_charges.length > 0 && (
            <div className="debt-history">
              <div className="recent-charges">
                <span className="hint">Son 3 gün bu karttan yapılan harcamalar:</span>
                {c.recent_charges.map((r, i) => (
                  <span key={i} className="hint">
                    {formatMoney(r.amount)} — {r.label}{r.note ? ` (${r.note})` : ''} — {formatDate(r.date)}
                  </span>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {getDefaultShop() === 'Çıtır Tatlı' && <DebtActions card={c} onDone={onDone} />}
    </div>
  );
}

function DebtActions({ card, onDone }) {
  const [amount, setAmount] = useState(card.debt_amount);

  const save = async (newDebt) => {
    await api.creditCardUpdate(card.id, {
      name: card.name,
      owner: card.owner,
      type: card.type,
      last4: card.last4,
      credit_limit: card.credit_limit,
      debt_amount: newDebt,
      statement_day: card.statement_day,
      due_day: card.due_day,
      note: card.note,
    });
    onDone();
  };

  const setNewTotal = async (e) => {
    e.preventDefault();
    if (amount === '') return;
    await save(amount);
  };

  return (
    <form className="inline-update" onSubmit={setNewTotal}>
      <input type="number" step="0.01" placeholder="Tutar" value={amount} onChange={(e) => setAmount(e.target.value)} />
      <button type="submit" className="debt-update-btn">Borcu Güncelle</button>
      <BalancePhoto onRead={setAmount} />
    </form>
  );
}

function CardGroup({ g, onDone, onDelete, onDefer }) {
  const bankColor = getEntityColor(g.name);
  const textColor = getContrastText(bankColor);
  const isDark = textColor === '#ffffff';
  const overlayWeak = isDark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.07)';
  const overlayStrong = isDark ? 'rgba(255,255,255,0.30)' : 'rgba(0,0,0,0.16)';
  const anyDueSoon = g.items.some((c) => c.due_soon);
  return (
    <div
      className={`credit-card${anyDueSoon ? ' due-soon' : ''}`}
      style={{ background: bankColor, color: textColor, '--overlay-weak': overlayWeak, '--overlay-strong': overlayStrong }}
    >
      <div className="credit-card-header">
        <strong className="bank-name">{g.name}</strong>
        <span className="owner-chip">{g.owner}</span>
      </div>

      {g.items.map((c) => (
        <DebtItem key={c.id} c={c} onDone={onDone} onDelete={onDelete} onDefer={onDefer} />
      ))}
    </div>
  );
}

function buildSuggestedQuestions(cards) {
  const active = cards.filter((c) => !c.is_deferred_this_month && Number(c.debt_amount) > 0);
  const critical = active
    .filter((c) => c.days_until_due !== null)
    .sort((a, b) => a.days_until_due - b.days_until_due)[0];
  const qs = ['Hangi kartı önce ödemeliyim?', 'Bu ay nakit durumum borcuma yeter mi?'];
  if (critical) qs.push(`${critical.name} ${critical.owner} için ne kadar ayırmalıyım?`);
  qs.push('Aylık 10.000 TL fazladan ödersem borç ne zaman biter?');
  return qs;
}

function DebtAdvisor({ cards, vendors }) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const totalDebt = cards.reduce((s, c) => s + Number(c.debt_amount), 0) + vendors.reduce((s, v) => s + Number(v.debt_amount), 0);
  const active = cards.filter((c) => !c.is_deferred_this_month && Number(c.debt_amount) > 0);
  const nearestDue = active
    .filter((c) => c.days_until_due !== null)
    .sort((a, b) => a.days_until_due - b.days_until_due)[0];
  const deferredCount = cards.filter((c) => c.is_deferred_this_month).length;
  const suggestions = buildSuggestedQuestions(cards);

  const sendText = async (text) => {
    if (!text || busy) return;
    const newMessages = [...messages, { role: 'user', content: text }];
    setMessages(newMessages);
    setInput('');
    setBusy(true);
    setError(null);
    try {
      const result = await api.debtChat(newMessages);
      setMessages([...newMessages, { role: 'assistant', content: result.reply }]);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const send = (e) => {
    e.preventDefault();
    sendText(input.trim());
  };

  return (
    <section className="ai-entry">
      <h3>Yapay Zeka Borç Asistanı</h3>
      <p className="hint">Kartların, ödeme tarihlerin ve bu ayki nakit durumun hakkında soru sor — geçmişi hatırlayarak cevap verir. Asgari ödeme tutarları tahminidir, gerçek banka tutarı değildir.</p>

      {cards.length > 0 && (
        <div className="ai-quick-stats">
          <div className="ai-quick-stat">
            <span className="ai-quick-stat-label">Toplam Borç</span>
            <span className="ai-quick-stat-value bad">{formatMoney(totalDebt)}</span>
          </div>
          {nearestDue && (
            <div className="ai-quick-stat">
              <span className="ai-quick-stat-label">En Yakın Ödeme</span>
              <span className="ai-quick-stat-value">{nearestDue.name} {nearestDue.owner} — {nearestDue.days_until_due} gün</span>
            </div>
          )}
          {deferredCount > 0 && (
            <div className="ai-quick-stat">
              <span className="ai-quick-stat-label">Ertelenen Kart</span>
              <span className="ai-quick-stat-value">{deferredCount}</span>
            </div>
          )}
        </div>
      )}

      {messages.length > 0 && (
        <div className="chat-log">
          {messages.map((m, i) => (
            <div key={i} className={`chat-msg chat-${m.role}`}>
              <strong>{m.role === 'user' ? 'Sen' : 'Asistan'}:</strong> {m.content}
            </div>
          ))}
        </div>
      )}
      {busy && <p className="hint">Yazıyor...</p>}
      {error && <p className="bad">{error}</p>}

      {messages.length === 0 && !busy && (
        <div className="chat-chips">
          {suggestions.map((q) => (
            <button key={q} type="button" className="chat-chip" onClick={() => sendText(q)}>{q}</button>
          ))}
        </div>
      )}

      <form onSubmit={send} className="chat-input-row">
        <input
          type="text"
          placeholder="Örn: Hangi kartı önce ödemeliyim?"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={busy}
        />
        <button type="submit" disabled={busy || !input.trim()}>Gönder</button>
      </form>
    </section>
  );
}

function VendorCard({ v, onDone }) {
  const [showDetail, setShowDetail] = useState(false);
  const [amount, setAmount] = useState(v.debt_amount);
  const color = getSupplierColor(v.vendor_name);
  const textColor = getContrastText(color);
  const isDark = textColor === '#ffffff';
  const overlayWeak = isDark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.07)';
  const overlayStrong = isDark ? 'rgba(255,255,255,0.30)' : 'rgba(0,0,0,0.16)';
  const hasHistory = v.history.some((h) => h.delta != null);

  const save = async (e) => {
    e.preventDefault();
    if (amount === '') return;
    await api.vendorDebtUpdate(v.vendor_name, amount);
    onDone();
  };

  const remove = async () => {
    if (!window.confirm(`${v.vendor_name} silinsin mi? Borç kapandıysa ve bu firmayla işin bittiyse silebilirsin.`)) return;
    await api.vendorDebtDelete(v.vendor_name);
    onDone();
  };

  return (
    <div className="credit-card" style={{ background: color, color: textColor, '--overlay-weak': overlayWeak, '--overlay-strong': overlayStrong }}>
      <div className="credit-card-header">
        <strong className="bank-name">{v.vendor_name}</strong>
        <button className="delete-link" onClick={remove}>Sil</button>
      </div>
      <div className="debt-item">
        <div className="debt-hero">
          <span className="debt-hero-label">Borç</span>
          <span className="debt-hero-value">{formatMoney(v.debt_amount)}</span>
        </div>
        {hasHistory && (
          <>
            <button type="button" className="detail-toggle" onClick={() => setShowDetail((s) => !s)}>
              {showDetail ? 'Geçmişi gizle ▲' : 'Geçmişi göster ▼'}
            </button>
            {showDetail && (
              <div className="debt-history">
                {v.history.filter((h) => h.delta != null).slice(0, 5).map((h, i) => (
                  <span key={i} className="hint">
                    {h.delta > 0 ? `Ödeme: ${formatMoney(h.delta)}` : `Borç artışı: ${formatMoney(-h.delta)}`} — {formatDate(h.recorded_at)}
                  </span>
                ))}
              </div>
            )}
          </>
        )}
        <form className="inline-update" onSubmit={save}>
          <input type="number" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
          <button type="submit">Borcu Güncelle</button>
        </form>
      </div>
    </div>
  );
}

function VendorCards({ vendors, onDone }) {
  if (vendors.length === 0) return null;
  return (
    <div>
      <h3>Firma Borçları</h3>
      <p className="hint">Sabit Gider (Aylık sekmesi) üzerinden kart seçilmeden eklenen ödemeler, ilgili firmanın borcunu otomatik artırır.</p>
      <div className="card-list">
        {vendors.map((v) => <VendorCard key={v.vendor_name} v={v} onDone={onDone} />)}
      </div>
    </div>
  );
}

const personalExpenseMonthFormatter = new Intl.DateTimeFormat('tr-TR', { month: 'long', year: 'numeric' });
const historyDayFormatter = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
const historyMoveFormatter = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const signedMoney = (v) => (v > 0 ? `+${formatMoney(v)}` : formatMoney(v));

function HistoryRow({ label, item }) {
  const [open, setOpen] = useState(false);
  const change = (item.endDebt ?? 0) - (item.startDebt ?? 0);
  const hasDetail = item.moves.length > 0 || item.expenses?.length > 0;
  return (
    <>
      <tr onClick={() => hasDetail && setOpen((v) => !v)} style={hasDetail ? { cursor: 'pointer' } : undefined}>
        <td>{label}{hasDetail ? (open ? ' ▲' : ' ▼') : ''}</td>
        <td className="num">{item.startDebt === null ? '—' : formatMoney(item.startDebt)}</td>
        <td className="num">{item.endDebt === null ? '—' : formatMoney(item.endDebt)}</td>
        <td className={`num ${change > 0 ? 'bad' : change < 0 ? 'ok' : ''}`}>{change ? signedMoney(change) : '='}</td>
      </tr>
      {open && (
        <tr>
          <td colSpan={4}>
            {item.moves.length > 0 && (
              <ul className="history-moves">
                {item.moves.map((m, i) => (
                  <li key={i}>
                    {historyMoveFormatter.format(new Date(m.at))}: {m.delta === null ? 'ilk kayıt' : signedMoney(m.delta)} → borç {formatMoney(m.balance)}
                  </li>
                ))}
              </ul>
            )}
            {item.expenses?.length > 0 && (
              <>
                <p className="hint">Bu karta yazılan harcamalar:</p>
                <ul className="history-moves">
                  {item.expenses.map((e, i) => (
                    <li key={i}>{historyDayFormatter.format(new Date(`${e.date}T00:00:00`))}: {e.label}{e.note ? ` — ${e.note}` : ''} — {formatMoney(e.amount)}</li>
                  ))}
                </ul>
              </>
            )}
          </td>
        </tr>
      )}
    </>
  );
}

// read-only debt view between two chosen days, rebuilt from debt logs
function DebtHistory() {
  const today = new Date();
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState(ymd(new Date(today.getFullYear(), today.getMonth(), 1)));
  const [to, setTo] = useState(ymd(today));
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!open || !from || !to || from > to) return;
    setError(null);
    api.debtSnapshot({ from, to }).then(setData).catch((err) => setError(err.message));
  }, [open, from, to]);

  const quickMonths = Array.from({ length: 4 }, (_, i) => new Date(today.getFullYear(), today.getMonth() - i, 1));
  const pickMonth = (d) => {
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    setFrom(ymd(d));
    setTo(ymd(last < today ? last : today));
  };
  const total = (list, key) => list.reduce((s, x) => s + (x[key] ?? 0), 0);

  return (
    <section className="report-box">
      <button type="button" className="chart-collapse-toggle" onClick={() => setOpen((v) => !v)}>
        <h4>Borç Geçmişi — tarih seç</h4>
        <span className="hint">Geçmiş aylar {open ? '▲' : '▼'}</span>
      </button>
      {open && (
        <>
          <div className="report-mode-toggle">
            {quickMonths.map((d) => (
              <button type="button" key={d.getMonth()} onClick={() => pickMonth(d)}>{personalExpenseMonthFormatter.format(d)}</button>
            ))}
          </div>
          <div className="history-range">
            <label className="inline-label">Başlangıç günü<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
            <label className="inline-label">Bitiş günü<input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
          </div>
          {from > to && <p className="bad">Başlangıç günü bitişten sonra olamaz.</p>}
          {error && <p className="bad">{error}</p>}
          {data && data.from === from && data.to === to && (
            <>
              <p className="hint">
                {historyDayFormatter.format(new Date(`${from}T00:00:00`))} sabahı → {historyDayFormatter.format(new Date(`${to}T00:00:00`))} akşamı
                {data.isLive ? ' (bitiş = şu anki borç)' : ''}. Satıra dokununca o aralıktaki hareketler açılır.
              </p>
              <div className="summary">
                <span>Kart: {formatMoney(total(data.cards, 'startDebt'))} → {formatMoney(total(data.cards, 'endDebt'))}</span>
                <span>Firma: {formatMoney(total(data.vendors, 'startDebt'))} → {formatMoney(total(data.vendors, 'endDebt'))}</span>
                <span className="bad">Toplam: {formatMoney(total(data.cards, 'startDebt') + total(data.vendors, 'startDebt'))} → {formatMoney(total(data.cards, 'endDebt') + total(data.vendors, 'endDebt'))}</span>
              </div>
              <div className="table-scroll">
                <table className="compare-table">
                  <thead>
                    <tr><th /><th>Başta</th><th>Sonda</th><th>Değişim</th></tr>
                  </thead>
                  <tbody>
                    <tr className="compare-section"><td colSpan={4}>Kartlar</td></tr>
                    {data.cards.map((c) => (
                      <HistoryRow key={c.id} label={`${c.name} ${c.owner}${c.last4 ? ` ••••${c.last4}` : ''}`} item={c} />
                    ))}
                    <tr className="compare-section"><td colSpan={4}>Firmalar</td></tr>
                    {data.vendors.length === 0 && <tr><td colSpan={4} className="hint">Kayıt yok</td></tr>}
                    {data.vendors.map((v) => <HistoryRow key={v.vendor_name} label={v.vendor_name} item={v} />)}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}

function PersonalExpenseBoxes({ personalExpense }) {
  const monthLabel = personalExpenseMonthFormatter.format(new Date());
  const totalFor = (owner) => personalExpense.find((p) => p.person === owner)?.total ?? 0;
  return (
    <div>
      <h3>Kişisel Giderler ({monthLabel})</h3>
      <div className="card-list">
        {OWNERS.map((owner) => (
          <div key={owner} className="credit-card" style={{ background: '#455A64', color: '#ffffff', '--overlay-weak': 'rgba(255,255,255,0.14)', '--overlay-strong': 'rgba(255,255,255,0.3)' }}>
            <div className="credit-card-header">
              <strong className="bank-name">{owner}</strong>
            </div>
            <div className="debt-item">
              <div className="debt-hero">
                <span className="debt-hero-label">Bu Ay Toplam</span>
                <span className="debt-hero-value">{formatMoney(totalFor(owner))}</span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function CreditCardsTab() {
  const [cards, setCards] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [personalExpense, setPersonalExpense] = useState([]);
  const [bankChoice, setBankChoice] = useState(TURKISH_BANKS[0]);
  const [bankCustom, setBankCustom] = useState('');
  const [owner, setOwner] = useState(OWNERS[0]);
  const [type, setType] = useState(CARD_TYPES[0]);
  const [typeCustom, setTypeCustom] = useState('');
  const [last4, setLast4] = useState('');
  const [creditLimit, setCreditLimit] = useState('');
  const [debtAmount, setDebtAmount] = useState('');
  const [statementDay, setStatementDay] = useState('');
  const [dueDay, setDueDay] = useState('');
  const [note, setNote] = useState('');
  const [showDetails, setShowDetails] = useState(false);

  const reload = async () => {
    setCards(await api.creditCardsList());
    setVendors(await api.vendorDebtList());
    const now = new Date();
    setPersonalExpense(await api.dailyExpensePersonalSummary({ year: now.getFullYear(), month: now.getMonth() + 1 }));
  };

  useEffect(() => { reload(); }, []);
  useLiveRefresh(reload);

  const addCard = async (e) => {
    e.preventDefault();
    const bankName = bankChoice === 'Diğer' ? bankCustom : bankChoice;
    const typeName = type === 'Diğer' ? typeCustom : type;
    if (!bankName || !typeName) return;
    await api.creditCardCreate({
      name: bankName,
      owner,
      type: typeName,
      last4: last4 || null,
      credit_limit: creditLimit || null,
      debt_amount: debtAmount || 0,
      statement_day: statementDay || null,
      due_day: dueDay || null,
      note,
    });
    setBankChoice(TURKISH_BANKS[0]);
    setBankCustom('');
    setOwner(OWNERS[0]);
    setType(CARD_TYPES[0]);
    setTypeCustom('');
    setLast4('');
    setCreditLimit('');
    setDebtAmount('');
    setStatementDay('');
    setDueDay('');
    setNote('');
    setShowDetails(false);
    reload();
  };

  const deleteCard = async (card) => {
    const debt = Number(card.debt_amount);
    const debtLine = debt > 0
      ? `\n\nKalan borç ${formatMoney(debt)} "Var Olan Bütçeden" Kredi Kartı Ödemesi olarak bugüne yazılacak ve bakiyeden düşecek.`
      : '';
    if (!window.confirm(`${card.name} — ${card.type} silinsin mi?${debtLine}\n\nKart listeden kalkar, borç geçmişi saklanır.`)) return;
    try {
      const result = await api.creditCardDelete(card.id);
      if (result?.payment) alert(`Kart kapatıldı. ${formatMoney(result.payment.amount)} kart ödemesi olarak yazıldı.`);
      reload();
    } catch (err) {
      alert(err.message);
    }
  };

  const deferCard = async (id, deferred) => {
    await api.creditCardDefer(id, deferred);
    reload();
  };

  const cardDebt = cards.reduce((s, c) => s + Number(c.debt_amount), 0);
  const vendorDebt = vendors.reduce((s, v) => s + Number(v.debt_amount), 0);
  const totalDebt = cardDebt + vendorDebt;
  const groups = groupCards(cards);

  return (
    <div>
      <div className="summary">
        <span>Kart sayısı: {cards.length}</span>
        <span>Kart Borcu: {formatMoney(cardDebt)}</span>
        {vendorDebt > 0 && <span>Firma Borcu: {formatMoney(vendorDebt)}</span>}
        <span className="bad">Genel Toplam: {formatMoney(totalDebt)}</span>
      </div>

      <DebtHistory />

      <section>
        <h3>Kart Ekle</h3>
        <form onSubmit={addCard}>
          <label className="inline-label">
            Banka / Firma
            <select value={bankChoice} onChange={(e) => setBankChoice(e.target.value)}>
              <optgroup label="Banka">
                {TURKISH_BANKS.map((b) => <option key={b} value={b}>{b}</option>)}
              </optgroup>
              <optgroup label="Firma">
                {SUPPLIER_COMPANIES.map((f) => <option key={f} value={f}>{f}</option>)}
              </optgroup>
              <option value="Diğer">Diğer</option>
            </select>
          </label>
          {bankChoice === 'Diğer' && (
            <input type="text" placeholder="Banka / firma adı" value={bankCustom} onChange={(e) => setBankCustom(e.target.value)} required />
          )}

          <label className="inline-label">
            Kime ait
            <select value={owner} onChange={(e) => setOwner(e.target.value)}>
              {OWNERS.map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          </label>

          <label className="inline-label">
            Tür
            <select
              value={type}
              onChange={(e) => {
                const v = e.target.value;
                setType(v);
                if (v !== 'Kredi Kartı' && v !== 'Diğer') {
                  setLast4('');
                  setStatementDay('');
                }
              }}
            >
              {CARD_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
          {type === 'Diğer' && (
            <input type="text" placeholder="Tür adı" value={typeCustom} onChange={(e) => setTypeCustom(e.target.value)} required />
          )}

          <CardDetailsPhoto onRead={(draft) => {
            if (draft.last4) setLast4(String(draft.last4).replace(/\D/g, '').slice(0, 4));
            if (draft.credit_limit != null) setCreditLimit(String(draft.credit_limit));
            if (draft.debt_amount != null) setDebtAmount(String(draft.debt_amount));
            if (draft.statement_day != null) setStatementDay(String(draft.statement_day));
            if (draft.due_day != null) setDueDay(String(draft.due_day));
            if (draft.note) setNote(draft.note);
            setShowDetails(true);
          }} />

          {!showDetails && (
            <button type="button" className="edit-link" onClick={() => setShowDetails(true)}>Elle doldur</button>
          )}

          {showDetails && (
            <>
              {(type === 'Kredi Kartı' || type === 'Diğer') && (
                <input type="text" placeholder="Kartın son 4 hanesi (opsiyonel)" maxLength={4} value={last4} onChange={(e) => setLast4(e.target.value.replace(/\D/g, ''))} />
              )}
              <input type="number" step="0.01" placeholder="Toplam limit (opsiyonel)" value={creditLimit} onChange={(e) => setCreditLimit(e.target.value)} />
              <input type="number" step="0.01" placeholder="Güncel borç" value={debtAmount} onChange={(e) => setDebtAmount(e.target.value)} />

              {(type === 'Kredi Kartı' || type === 'Diğer') && (
                <label className="inline-label">
                  Hesap kesim günü (opsiyonel, 1-31)
                  <input type="number" min="1" max="31" value={statementDay} onChange={(e) => setStatementDay(e.target.value)} />
                </label>
              )}
              <label className="inline-label">
                Son ödeme günü (opsiyonel, 1-31)
                <input type="number" min="1" max="31" value={dueDay} onChange={(e) => setDueDay(e.target.value)} />
              </label>
              <input type="text" placeholder="Not (opsiyonel)" value={note} onChange={(e) => setNote(e.target.value)} />
            </>
          )}
          <button type="submit">Ekle</button>
        </form>
      </section>

      {OWNERS.map((ownerName) => {
        const ownerGroups = groups.filter((g) => g.owner === ownerName);
        return (
          <div key={ownerName}>
            <h3>{ownerName}</h3>
            <div className="card-list">
              {ownerGroups.length === 0 && <p className="hint">{ownerName}'e ait kart yok.</p>}
              {ownerGroups.map((g) => (
                <CardGroup key={`${g.name}||${g.owner}`} g={g} onDone={reload} onDelete={deleteCard} onDefer={deferCard} />
              ))}
            </div>
          </div>
        );
      })}

      <VendorCards vendors={vendors} onDone={reload} />

      <PersonalExpenseBoxes personalExpense={personalExpense} />

      <DebtAdvisor cards={cards} vendors={vendors} />
    </div>
  );
}
