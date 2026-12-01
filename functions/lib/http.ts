import type { D1Database, Request, Response as WorkerResponse } from '@cloudflare/workers-types';

export type Env = {
  RESERVATIONS_DB: D1Database;
  ADMIN_PASSWORD?: string;
  TURNSTILE_SECRET_KEY?: string;
  RESERVATION_SIGNING_SECRET?: string;
  RESEND_API_KEY?: string;
  RESERVATION_FROM_EMAIL?: string;
  ADMIN_NOTIFY_EMAIL?: string;
};

export function json(data: unknown, status = 200, extraHeaders?: HeadersInit) {
  const headers = new Headers(extraHeaders);
  headers.set('Cache-Control', 'private, no-store');
  headers.set('X-Robots-Tag', 'noindex, nofollow');
  return Response.json(data, { status, headers }) as unknown as WorkerResponse;
}

export function sameOrigin(request: Request) {
  return request.headers.get('Origin') === new URL(request.url).origin;
}

export async function readJson(request: Request, limit: number): Promise<unknown> {
  if (request.headers.get('Content-Type')?.split(';')[0].trim() !== 'application/json' || !request.body) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let length = 0;
  let text = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return JSON.parse(text + decoder.decode());
      length += value.length;
      if (length > limit) {
        await reader.cancel();
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}
