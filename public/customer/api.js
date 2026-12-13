import { addForms } from '../forms.js';

// JSON over fetch for the customer screens. Resolves with the answer; rejects with an Error
// that carries .status (0 when there is no connection), .offline, and the answer's fields
// (for example attemptsLeft) so a screen can choose its own words.
export async function api(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(path, {
      method,
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
      cache: 'no-store',
    });
  } catch {
    throw Object.assign(new Error('offline'), { status: 0, offline: true });
  }
  let data = null;
  try { data = await res.json(); } catch { /* not JSON */ }
  if (data?.forms) addForms(data.forms);
  if (!res.ok) {
    const err = Object.assign(new Error(data?.error || `HTTP ${res.status}`), data || {}, { status: res.status });
    const ra = Number(res.headers.get('retry-after'));
    if (ra) err.retryAfter = ra;
    throw err;
  }
  return data;
}
