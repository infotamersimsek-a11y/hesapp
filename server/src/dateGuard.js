function formatDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function todayStr() {
  return formatDate(new Date());
}

export function daysAgoStr(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return formatDate(d);
}

export function yesterdayStr() {
  return daysAgoStr(1);
}

export function assertDateAllowed(date) {
  const today = todayStr();
  if (date > today) {
    const err = new Error('Gelecek tarihe kayıt girilemez');
    err.status = 400;
    throw err;
  }
}
