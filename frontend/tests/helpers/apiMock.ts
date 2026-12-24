import { vi } from "vitest";

export const API_ORIGIN = "http://localhost:8000";

export type RecordedCall = {
  readonly url: string;
  readonly path: string;
  readonly method: string;
  readonly credentials: RequestCredentials | undefined;
  readonly contentType: string | null;
  readonly body: string | undefined;
};

/** Response를 돌려주거나, Error면 fetch가 거부된다(네트워크 단절). */
type Reply = Response | Error | Promise<Response>;
type ReplyFactory = () => Reply;

export function jsonResponse(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers },
  });
}

export function emptyResponse(status = 204): Response {
  return new Response(null, { status });
}

export function networkError(): Error {
  return new TypeError("Failed to fetch");
}

export function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

/**
 * fetch를 대체하는 가짜 API. 경로마다 응답을 차례로 소비하고
 * 마지막 응답은 이후 호출에도 반복한다. 등록하지 않은 경로는 네트워크 오류다.
 */
export function installApiMock() {
  const calls: RecordedCall[] = [];
  const queues = new Map<string, ReplyFactory[]>();

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    const path = url.startsWith(API_ORIGIN) ? url.slice(API_ORIGIN.length) : url;
    const headers = new Headers(init?.headers);
    calls.push({
      url,
      path,
      method,
      credentials: init?.credentials,
      contentType: headers.get("Content-Type"),
      body: typeof init?.body === "string" ? init.body : undefined,
    });
    const queue = queues.get(`${method} ${path}`) ?? [];
    const factory = queue.length > 1 ? queue.shift() : queue[0];
    const reply = factory ? factory() : networkError();
    if (reply instanceof Error) throw reply;
    return reply;
  });
  vi.stubGlobal("fetch", fetchMock);

  const on = (method: string, path: string, ...replies: ReplyFactory[]) => {
    queues.set(`${method} /api/v1/auth${path}`, [...(queues.get(`${method} /api/v1/auth${path}`) ?? []), ...replies]);
  };
  const reset = (method: string, path: string, ...replies: ReplyFactory[]) => {
    queues.set(`${method} /api/v1/auth${path}`, replies);
  };
  const callsTo = (method: string, path: string) =>
    calls.filter((call) => call.method === method && call.path === `/api/v1/auth${path}`);

  return { calls, fetchMock, on, reset, callsTo };
}
