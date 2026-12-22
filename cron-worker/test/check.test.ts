// Copyright The Trilith Authors
// SPDX-License-Identifier: MIT-0

import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test, type TestContext } from "node:test";
import worker, { type CheckResult, type Env } from "../src/index.ts";

// A server that answers every request with the given status.
function serve(status: number): Promise<Server> {
  return new Promise((resolve) => {
    const server = createServer((_req, res) => {
      res.writeHead(status, { "content-type": "text/plain" });
      res.end("answer");
    });
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
}

// An address with nothing listening on it: a port that was open and is closed.
function closedAddress(): Promise<string> {
  return new Promise((resolve) => {
    const server = createServer();
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as AddressInfo;
      server.close(() => resolve(`http://127.0.0.1:${port}/health`));
    });
  });
}

const scheduledEvent = { cron: "*/5 * * * *", scheduledTime: Date.now(), noRetry() {} };

// run calls the scheduled handler and returns the one line it logged.
type LogLine = CheckResult & { event: string };

async function run(t: TestContext, env: Env): Promise<{ error?: unknown; line: LogLine | undefined; raw: string[] }> {
  const logs = t.mock.method(console, "log", () => undefined);
  let error: unknown;
  try {
    await worker.scheduled(scheduledEvent as ScheduledController, env);
  } catch (err) {
    error = err;
  }
  const raw = logs.mock.calls.map((call) => String(call.arguments[0]));
  const line = raw.length === 1 ? (JSON.parse(raw[0]) as LogLine) : undefined;
  return { error, line, raw };
}

async function lastResult(): Promise<{ last: CheckResult | null }> {
  const res = await worker.fetch(new Request("https://worker.invalid/"));
  return (await res.json()) as { last: CheckResult | null };
}

let good: Server;
let bad: Server;
let unreachable: string;

before(async () => {
  good = await serve(200);
  bad = await serve(503);
  unreachable = await closedAddress();
});

after(() => {
  good.close();
  bad.close();
});

test("a good address logs its status and time, and does not throw", async (t) => {
  const url = `http://127.0.0.1:${(good.address() as AddressInfo).port}/health`;
  const { error, line, raw } = await run(t, { CHECK_URL: url });
  assert.equal(error, undefined);
  assert.equal(raw.length, 1, "one line");
  assert.equal(line?.event, "check");
  assert.equal(line?.status, 200);
  assert.equal(line?.ok, true);
  assert.ok(!Number.isNaN(Date.parse(line?.at ?? "")), "the time is ISO 8601");
  assert.ok(!raw[0].includes(url), "the address is not logged");
  assert.deepEqual(await lastResult(), { last: { at: line?.at, status: 200, ok: true, ms: line?.ms } });
});

test("a bad status is logged and does not throw", async (t) => {
  const url = `http://127.0.0.1:${(bad.address() as AddressInfo).port}/health`;
  const { error, line } = await run(t, { CHECK_URL: url });
  assert.equal(error, undefined);
  assert.equal(line?.status, 503);
  assert.equal(line?.ok, false);
  assert.equal((await lastResult()).last?.status, 503);
});

test("an unreachable address throws, after its line is logged", async (t) => {
  const { error, line, raw } = await run(t, { CHECK_URL: unreachable });
  assert.ok(error instanceof Error, "the run throws");
  assert.match((error as Error).message, /could not be reached/);
  assert.ok(!(error as Error).message.includes(unreachable), "the error names no address");
  assert.equal(raw.length, 1);
  assert.equal(line?.status, null);
  assert.equal(line?.ok, false);
  assert.ok(typeof line?.error === "string" && line.error.length > 0);
  assert.equal((await lastResult()).last?.status, null);
});

test("a missing CHECK_URL throws before any request", async (t) => {
  const { error, raw } = await run(t, { CHECK_URL: "" });
  assert.ok(error instanceof Error);
  assert.match((error as Error).message, /CHECK_URL is not set/);
  assert.equal(raw.length, 0);
});
