// Copyright The Trilith Authors
// SPDX-License-Identifier: MIT-0

// The secret CHECK_URL is the address to check, set with
// `trilith secrets set CHECK_URL --app <app>`. It is never logged.
export interface Env {
  CHECK_URL: string;
}

export interface CheckResult {
  // The time the check started, in ISO 8601 UTC.
  at: string;
  // The HTTP status, or null when the address could not be reached.
  status: number | null;
  ok: boolean;
  // How long the check took, in milliseconds.
  ms: number;
  // The name of the error when the address could not be reached, such as
  // TimeoutError or TypeError. Never the address itself.
  error?: string;
}

const timeoutMs = 10_000;

// The last result. It lives in memory: a restart of the Worker clears it.
let last: CheckResult | undefined;

export async function runCheck(url: string, fetcher: typeof fetch = fetch): Promise<CheckResult> {
  const started = Date.now();
  const at = new Date(started).toISOString();
  try {
    const response = await fetcher(url, { signal: AbortSignal.timeout(timeoutMs) });
    await response.body?.cancel();
    return { at, status: response.status, ok: response.ok, ms: Date.now() - started };
  } catch (err) {
    return { at, status: null, ok: false, ms: Date.now() - started, error: (err as Error).name };
  }
}

export default {
  // fetch answers with the last check. Nothing is checked here.
  async fetch(_request: Request): Promise<Response> {
    return Response.json({ last: last ?? null });
  },

  // scheduled runs every five minutes. It logs one line. When the address
  // cannot be reached it throws, so the run shows as an exception. A bad
  // status is logged, not thrown: the address answered.
  async scheduled(_controller: ScheduledController, env: Env): Promise<void> {
    if (!env.CHECK_URL) {
      throw new Error("the secret CHECK_URL is not set");
    }
    const result = await runCheck(env.CHECK_URL);
    last = result;
    console.log(JSON.stringify({ event: "check", ...result }));
    if (result.status === null) {
      throw new Error(`check failed: the address could not be reached (${result.error})`);
    }
  },
} satisfies ExportedHandler<Env>;
