/** GET/POST JSON with a hard timeout; throws on a non-2xx status. */
export async function fetchJson<T = unknown>(
  url: string,
  timeoutMs: number,
  init: RequestInit = {},
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok)
    throw new Error(`${init.method ?? "GET"} ${url} failed with ${res.status}`);
  return (await res.json()) as T;
}
