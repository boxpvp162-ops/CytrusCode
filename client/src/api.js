export async function api(path, options = {}) {
  const { method = 'GET', body, ...rest } = options;
  const init = {
    method,
    credentials: 'same-origin',
    headers: {},
    ...rest
  };
  if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(`/api${path}`, init);
  } catch {
    const err = new Error('Brak połączenia z serwerem. Sprawdź, czy aplikacja działa.');
    err.status = 0;
    throw err;
  }
  const text = await res.text();
  let data = null;
  if (text) {
    try { data = JSON.parse(text); } catch { data = null; }
  }
  if (!res.ok) {
    const err = new Error(data?.error || `Serwer zwrócił błąd (${res.status}).`);
    err.status = res.status;
    err.code = data?.code || null;
    err.data = data;
    throw err;
  }
  return data;
}
