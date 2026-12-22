// Copyright The Trilith Authors
// SPDX-License-Identifier: MIT-0

import assert from "node:assert/strict";
import { timingSafeEqual } from "node:crypto";
import { test } from "node:test";
import { createApp, type Env } from "../src/index.ts";
import type { Connect, Db } from "../src/db.ts";
import { migrations } from "../src/migrations.ts";

// Workers have crypto.subtle.timingSafeEqual; Node does not. This makes the
// same call available here, so the tests run the code that Workers runs.
function bytes(value: BufferSource): Uint8Array {
  return value instanceof ArrayBuffer ? new Uint8Array(value) : new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
}
if (typeof (crypto.subtle as { timingSafeEqual?: unknown }).timingSafeEqual !== "function") {
  Object.defineProperty(crypto.subtle, "timingSafeEqual", {
    value: (a: BufferSource, b: BufferSource) => timingSafeEqual(bytes(a), bytes(b)),
  });
}

const token = "test-token-0123456789";
const note = { id: "7", body: "hello", created_at: "2026-12-22T00:00:00Z" };

interface Query {
  text: string;
  values: unknown[];
}

// stubDb is a database that records each query and answers with the reply.
function stubDb(reply: (text: string) => { rows: object[]; rowCount: number | null } = () => ({ rows: [note], rowCount: 1 })) {
  const queries: Query[] = [];
  const closed: Promise<void>[] = [];
  const connect: Connect = (): Db => ({
    connect: async () => undefined,
    query: async <Row extends object>(text: string, values: unknown[]) => {
      queries.push({ text, values });
      const answer = reply(text);
      return { rows: answer.rows as Row[], rowCount: answer.rowCount };
    },
    end: async () => {
      closed.push(Promise.resolve());
    },
  });
  return { connect, queries, closed };
}

// The execution context of a Worker: waitUntil keeps the promises it is given.
function executionContext() {
  const waits: Promise<unknown>[] = [];
  const ctx = {
    waitUntil: (promise: Promise<unknown>) => {
      waits.push(promise);
    },
    passThroughOnException: () => undefined,
  };
  return { ctx: ctx as unknown as ExecutionContext, settled: () => Promise.all(waits) };
}

function setup(env: Partial<Env> = { API_TOKEN: token }, reply?: Parameters<typeof stubDb>[0]) {
  const db = stubDb(reply);
  const app = createApp({ connect: db.connect });
  const fullEnv = { DATABASE_URL: "postgres://stub.invalid/notes", ...env } as Env;
  const { ctx, settled } = executionContext();
  const send = (path: string, init?: RequestInit) => app.request(path, init, fullEnv, ctx);
  return { db, send, settled };
}

const authorised = { authorization: `Bearer ${token}`, "content-type": "application/json" };

test("healthz answers without a database", async () => {
  const { db, send } = setup();
  const res = await send("/healthz");
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true });
  assert.equal(db.queries.length, 0);
});

test("listing notes reads with a fixed query and a limit", async () => {
  const { db, send, settled } = setup({ API_TOKEN: undefined });
  const res = await send("/notes");
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { notes: [note] });
  assert.equal(db.queries.length, 1);
  assert.match(db.queries[0].text, /^SELECT .* FROM notes ORDER BY id DESC LIMIT \$1$/);
  assert.deepEqual(db.queries[0].values, [100]);
  await settled();
  assert.equal(db.closed.length, 1, "the client is closed after the response");
});

test("migrate needs the token, and runs every migration", async () => {
  const { db, send, settled } = setup();
  assert.equal((await send("/migrate", { method: "POST" })).status, 401);
  assert.equal(db.queries.length, 0);
  const res = await send("/migrate", { method: "POST", headers: authorised });
  assert.equal(res.status, 200);
  assert.deepEqual(db.queries.map((q) => q.text), [...migrations]);
  for (const statement of migrations) assert.match(statement, /IF NOT EXISTS/, "safe to run again");
  await settled();
  assert.equal(db.closed.length, 1);
});

test("a write without a token gets 401 and touches nothing", async () => {
  const { db, send } = setup();
  const res = await send("/notes", { method: "POST", headers: { "content-type": "application/json" }, body: '{"body":"x"}' });
  assert.equal(res.status, 401);
  assert.equal(res.headers.get("www-authenticate"), "Bearer");
  assert.equal(db.queries.length, 0);
});

test("a write with the wrong token gets 401, and so does a delete", async () => {
  const { db, send } = setup();
  const headers = { authorization: "Bearer not-the-token", "content-type": "application/json" };
  const post = await send("/notes", { method: "POST", headers, body: '{"body":"x"}' });
  const del = await send("/notes/7", { method: "DELETE", headers });
  assert.equal(post.status, 401);
  assert.equal(del.status, 401);
  assert.equal(db.queries.length, 0);
});

test("a token that only starts with the right one is refused", async () => {
  const { send } = setup();
  const res = await send("/notes", {
    method: "POST",
    headers: { authorization: `Bearer ${token}x`, "content-type": "application/json" },
    body: '{"body":"x"}',
  });
  assert.equal(res.status, 401);
});

test("writes are refused when API_TOKEN is not set, even with a bearer token", async () => {
  const { db, send } = setup({ API_TOKEN: undefined });
  const post = await send("/notes", { method: "POST", headers: authorised, body: '{"body":"x"}' });
  const del = await send("/notes/7", { method: "DELETE", headers: authorised });
  assert.equal(post.status, 503);
  assert.equal(del.status, 503);
  assert.equal((await post.json() as { error: string }).error, "writes_disabled");
  assert.equal(db.queries.length, 0);
});

test("a body over 16 KB gets 413 before the database is used", async () => {
  const { db, send } = setup();
  const big = JSON.stringify({ body: "a".repeat(20 * 1024) });
  const res = await send("/notes", { method: "POST", headers: authorised, body: big });
  assert.equal(res.status, 413);
  assert.equal(db.queries.length, 0);
});

test("a body over 16 KB without a Content-Length is also refused", async () => {
  const { db, send } = setup();
  const chunk = new TextEncoder().encode(`{"body":"${"a".repeat(20 * 1024)}"}`);
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(chunk);
      controller.close();
    },
  });
  const res = await send("/notes", {
    method: "POST",
    headers: authorised,
    body: stream,
    duplex: "half",
  } as RequestInit);
  assert.equal(res.status, 413);
  assert.equal(db.queries.length, 0);
});

test("a note is stored as plain text, through a parameter", async () => {
  const injected = "'); DROP TABLE notes; --";
  const { db, send, settled } = setup();
  const res = await send("/notes", {
    method: "POST",
    headers: authorised,
    body: JSON.stringify({ body: injected }),
  });
  assert.equal(res.status, 201);
  assert.equal((await res.json() as { note: { body: string } }).note.body, "hello");
  assert.equal(db.queries.length, 1);
  assert.ok(!db.queries[0].text.includes("DROP"), "the text of the statement is fixed");
  assert.deepEqual(db.queries[0].values, [injected]);
  await settled();
  assert.equal(db.closed.length, 1);
});

test("a note must be a string of 1 to 4000 characters", async () => {
  const { db, send } = setup();
  const cases = ['{"body":""}', '{"body":42}', '{"text":"x"}', "[]", "not json", `{"body":"${"x".repeat(4001)}"}`];
  for (const body of cases) {
    const res = await send("/notes", { method: "POST", headers: authorised, body });
    assert.equal(res.status, 400, body.slice(0, 40));
  }
  assert.equal(db.queries.length, 0);
});

test("delete checks the id, then reports a missing note", async () => {
  const missing = stubDb(() => ({ rows: [], rowCount: 0 }));
  const app = createApp({ connect: missing.connect });
  const env = { DATABASE_URL: "postgres://stub.invalid/notes", API_TOKEN: token } as Env;
  const { ctx } = executionContext();

  const bad = await app.request("/notes/0", { method: "DELETE", headers: authorised }, env, ctx);
  assert.equal(bad.status, 400);
  const nope = await app.request("/notes/abc", { method: "DELETE", headers: authorised }, env, ctx);
  assert.equal(nope.status, 400);
  assert.equal(missing.queries.length, 0);

  const gone = await app.request("/notes/9", { method: "DELETE", headers: authorised }, env, ctx);
  assert.equal(gone.status, 404);
  assert.deepEqual(missing.queries[0], { text: "DELETE FROM notes WHERE id = $1", values: ["9"] });
});

test("delete of an existing note gets 204", async () => {
  const { db, send } = setup();
  const res = await send("/notes/7", { method: "DELETE", headers: authorised });
  assert.equal(res.status, 204);
  assert.deepEqual(db.queries[0].values, ["7"]);
});

test("a database failure gets 500 without the driver's message", async () => {
  const failing: Connect = () => ({
    connect: async () => {
      throw Object.assign(new Error("password authentication failed for user secret-user"), { name: "DatabaseError" });
    },
    query: async () => {
      throw new Error("unreachable");
    },
    end: async () => undefined,
  });
  const app = createApp({ connect: failing });
  const { ctx } = executionContext();
  const res = await app.request("/notes", undefined, { DATABASE_URL: "postgres://stub.invalid/notes" } as Env, ctx);
  assert.equal(res.status, 500);
  const text = await res.text();
  assert.ok(!text.includes("secret-user"));
});
