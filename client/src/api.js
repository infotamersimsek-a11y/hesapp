import { getToken, clearToken } from './auth';

const BASE = '/api';

async function request(path, options = {}) {
  const isForm = options.body instanceof FormData;
  const token = getToken();
  const headers = {
    ...(isForm ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  };
  const res = await fetch(`${BASE}${path}`, { ...options, headers });

  if (res.status === 401) {
    clearToken();
    window.location.reload();
    throw new Error('Oturum sona erdi, tekrar giriş yapılıyor');
  }

  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.error || `${res.status} ${res.statusText}`);
  }
  if (res.status === 204) return null;
  return res.json();
}

export const api = {
  shops: () => request('/shops'),

  dailyIncomeList: (params) => request(`/daily-income?${new URLSearchParams(params)}`),
  dailyIncomeCreate: (body) => request('/daily-income', { method: 'POST', body: JSON.stringify(body) }),
  dailyIncomeUpdate: (id, body) => request(`/daily-income/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  dailyIncomeDelete: (id) => request(`/daily-income/${id}`, { method: 'DELETE' }),

  dailyExpenseList: (params) => request(`/daily-expense?${new URLSearchParams(params)}`),
  dailyExpensePersonalSummary: (params) => request(`/daily-expense/personal-summary?${new URLSearchParams(params)}`),
  dailyExpenseCreate: (body) => request('/daily-expense', { method: 'POST', body: JSON.stringify(body) }),
  dailyExpenseUpdate: (id, body) => request(`/daily-expense/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  dailyExpenseDelete: (id) => request(`/daily-expense/${id}`, { method: 'DELETE' }),

  monthlyExpenseList: (params) => request(`/monthly-expense?${new URLSearchParams(params)}`),
  monthlyExpenseCreate: (body) => request('/monthly-expense', { method: 'POST', body: JSON.stringify(body) }),
  monthlyExpenseDelete: (id) => request(`/monthly-expense/${id}`, { method: 'DELETE' }),
  monthlyExpenseSetPaid: (id, paid_date) => request(`/monthly-expense/${id}/paid`, { method: 'PATCH', body: JSON.stringify({ paid_date }) }),

  dailySummary: (params) => request(`/summary/daily?${new URLSearchParams(params)}`),
  monthlySummary: (params) => request(`/summary/monthly?${new URLSearchParams(params)}`),
  weeklySummary: (params) => request(`/summary/weekly?${new URLSearchParams(params)}`),
  debtSnapshot: (params) => request(`/summary/debt-snapshot?${new URLSearchParams(params)}`),
  monthCompare: (params) => request(`/summary/compare?${new URLSearchParams(params)}`),

  voiceEntry: (formData) => request('/ai/voice-entry', { method: 'POST', body: formData }),
  receiptExpense: (formData) => request('/ai/receipt-expense', { method: 'POST', body: formData }),
  cardBalance: (formData) => request('/ai/card-balance', { method: 'POST', body: formData }),
  cardDetails: (formData) => request('/ai/card-details', { method: 'POST', body: formData }),
  debtChat: (messages) => request('/ai/debt-chat', { method: 'POST', body: JSON.stringify({ messages }) }),

  creditCardsList: () => request('/credit-cards'),
  creditCardsDebtPaid: (params) => request(`/credit-cards/debt-paid?${new URLSearchParams(params)}`),
  creditCardCreate: (body) => request('/credit-cards', { method: 'POST', body: JSON.stringify(body) }),
  creditCardUpdate: (id, body) => request(`/credit-cards/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  creditCardDelete: (id) => request(`/credit-cards/${id}`, { method: 'DELETE' }),
  creditCardDefer: (id, deferred) => request(`/credit-cards/${id}/defer`, { method: 'PUT', body: JSON.stringify({ deferred }) }),

  budgetGet: (shop_id) => request(`/budget?shop_id=${shop_id}`),
  budgetTopup: (body) => request('/budget/topup', { method: 'POST', body: JSON.stringify(body) }),

  vendorDebtList: () => request('/vendor-debt'),
  vendorDebtUpdate: (vendorName, debt_amount) => request(`/vendor-debt/${encodeURIComponent(vendorName)}`, { method: 'PUT', body: JSON.stringify({ debt_amount }) }),
  vendorDebtDelete: (vendorName) => request(`/vendor-debt/${encodeURIComponent(vendorName)}`, { method: 'DELETE' }),
  vendorDebtPaid: (params) => request(`/vendor-debt/debt-paid?${new URLSearchParams(params)}`),

  wasteLogList: (params) => request(`/waste-log?${new URLSearchParams(params)}`),
  wasteLogCreate: (body) => request('/waste-log', { method: 'POST', body: JSON.stringify(body) }),
  wasteLogDelete: (id) => request(`/waste-log/${id}`, { method: 'DELETE' }),
};
