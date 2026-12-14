let cachedTokenPromise: Promise<string | null> | null = null;
let cachedToken: string | null = null;
let cachedIssuedAt = 0;

const TOKEN_MAX_AGE_MS = 60 * 60 * 1000;

export async function obtainFormToken(forceRefresh = false): Promise<string | null> {
  const isFresh =
    Boolean(cachedToken) && Date.now() - cachedIssuedAt < TOKEN_MAX_AGE_MS && !forceRefresh;
  if (isFresh && cachedToken) {
    return cachedToken;
  }

  if (!forceRefresh && cachedTokenPromise) {
    return cachedTokenPromise;
  }

  const loader = (async () => {
    try {
      const response = await fetch('/api/form-token', {
        method: 'GET',
        cache: 'no-store',
        credentials: 'same-origin',
      });
      if (!response.ok) return null;
      const payload = (await response.json()) as { token?: string };
      if (typeof payload.token === 'string' && payload.token.length > 0) {
        cachedToken = payload.token;
        cachedIssuedAt = Date.now();
        return cachedToken;
      }
      return null;
    } catch {
      return null;
    } finally {
      cachedTokenPromise = null;
    }
  })();

  cachedTokenPromise = loader;
  return loader;
}

export function clearFormToken(): void {
  cachedToken = null;
  cachedIssuedAt = 0;
  cachedTokenPromise = null;
}

export async function postProtectedFormJson<TResponse = unknown>(
  endpoint: string,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; status: number; data: TResponse | null }> {
  let token = await obtainFormToken(false);
  if (!token) {
    token = await obtainFormToken(true);
  }

  const ensureDwellWindow = async () => {
    const elapsed = Date.now() - cachedIssuedAt;
    if (cachedIssuedAt > 0 && elapsed < 700) {
      await new Promise((resolve) => setTimeout(resolve, 700 - elapsed));
    }
  };

  const sendRequest = async (tok: string | null) => {
    await ensureDwellWindow();
    const response = await fetch(endpoint, {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        ...(tok ? { 'X-Form-Token': tok } : {}),
      },
      body: JSON.stringify({
        ...payload,
        ...(tok ? { _formToken: tok } : {}),
      }),
    });
    const data = (await response.json().catch(() => null)) as TResponse | null;
    return { response, data };
  };

  let attempt = await sendRequest(token);

  // Single-use nonce may have expired, been consumed, or predated a server restart; refresh and wait dwell window before retrying
  if (attempt.response.status === 403) {
    clearFormToken();
    const freshToken = await obtainFormToken(true);
    if (freshToken) {
      attempt = await sendRequest(freshToken);
    }
  }

  if (attempt.response.ok) {
    clearFormToken();
  }

  return {
    ok: attempt.response.ok,
    status: attempt.response.status,
    data: attempt.data,
  };
}
