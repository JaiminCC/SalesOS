import { type Page } from '@playwright/test';

export type Row = Record<string, unknown>;

type PostResult = { status: number; data: unknown; error: unknown };

export async function call(page: Page, path: string, body: unknown = {}): Promise<Row> {
  const result = await post(page, path, body);
  if (result.status < 200 || result.status >= 300) throw new Error(`${path} ${result.status} ${JSON.stringify(result.error)}`);
  return (result.data ?? {}) as Row;
}

export function first(data: unknown, predicate: (row: Row) => boolean): Row {
  const found = itemsOf(data).find(predicate);
  if (!found) throw new Error(`Record was not found in ${JSON.stringify(data).slice(0, 400)}`);
  return found;
}

export function itemsOf(data: unknown): Row[] {
  if (Array.isArray(data)) return data as Row[];
  const record = data as { items?: Row[]; rows?: Row[] };
  return record.items ?? record.rows ?? [];
}

export async function post(page: Page, path: string, body: unknown): Promise<PostResult> {
  return page.evaluate(async ({ path: requestPath, body: requestBody }) => {
    const response = await fetch(`/backend/api/v1/management/${requestPath}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json', 'x-salesos-csrf': '1' },
      body: JSON.stringify(requestBody),
    });
    const payload = await response.json().catch(() => ({})) as { data?: unknown; error?: unknown };
    return { status: response.status, data: payload.data ?? null, error: payload.error ?? payload };
  }, { path, body });
}
