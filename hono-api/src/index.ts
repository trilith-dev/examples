// Copyright The Trilith Authors
// SPDX-License-Identifier: MIT-0

import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { type Connect, type Db, connectPg } from "./db.ts";
import { migrations } from "./migrations.ts";

// The bindings of the app. DATABASE_URL is set by Trilith when a database is
// attached. API_TOKEN is a secret you set; without it, writes are refused.
export interface Env {
  DATABASE_URL: string;
  API_TOKEN?: string;
}

export interface AppOptions {
  // connect opens the database client. The tests pass a stub.
  connect?: Connect;
}

type AppContext = Context<{ Bindings: Env }>;

const maxBodyBytes = 16 * 1024;
const maxNoteLength = 4000;
const maxListed = 100;
const idPattern = /^[1-9][0-9]{0,18}$/;
const encoder = new TextEncoder();

type TokenCheck = "ok" | "wrong" | "unset";

// checkToken compares SHA-256 digests of the presented and the expected token.
// The digests have the same length, so the comparison takes the same time
// whatever the token is.
async function checkToken(header: string | undefined, expected: string | undefined): Promise<TokenCheck> {
  if (!expected) return "unset";
  const match = /^Bearer\s+(\S+)$/i.exec(header ?? "");
  const presented = match?.[1] ?? "";
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(presented)),
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
  ]);
  return match && crypto.subtle.timingSafeEqual(a, b) ? "ok" : "wrong";
}

export function createApp(options: AppOptions = {}) {
  const connect = options.connect ?? connectPg;
  const app = new Hono<{ Bindings: Env }>();

  // withDb gives the handler a client for this request. The client is closed
  // after the response is sent, through waitUntil, so the reply is not held up.
  async function withDb<T>(c: AppContext, run: (db: Db) => Promise<T>): Promise<T> {
    const db = connect(c.env.DATABASE_URL);
    try {
      await db.connect();
      return await run(db);
    } finally {
      c.executionCtx.waitUntil(db.end().catch(() => undefined));
    }
  }

  // writes refuses a request without the right token, and every write when
  // API_TOKEN is not set.
  async function writes(c: AppContext, next: () => Promise<void>) {
    const check = await checkToken(c.req.header("authorization"), c.env.API_TOKEN);
    if (check === "unset") {
      return c.json({ error: "writes_disabled", message: "The secret API_TOKEN is not set." }, 503);
    }
    if (check === "wrong") {
      return c.json({ error: "unauthorized" }, 401, { "www-authenticate": "Bearer" });
    }
    await next();
  }

  const limit = bodyLimit({
    maxSize: maxBodyBytes,
    onError: (c) => c.json({ error: "payload_too_large", limit_bytes: maxBodyBytes }, 413),
  });

  app.onError((err, c) => {
    // The name only: the message of a driver error can carry connection details.
    console.error(JSON.stringify({ event: "error", name: err.name }));
    return c.json({ error: "internal_error" }, 500);
  });

  app.get("/healthz", (c) => c.json({ ok: true }));

  // The app makes its own tables, since only the app can reach its database.
  app.post("/migrate", writes, async (c) => {
    await withDb(c, async (db) => {
      for (const statement of migrations) await db.query(statement, []);
    });
    return c.json({ ok: true, migrations: migrations.length });
  });

  app.get("/notes", async (c) => {
    const result = await withDb(c, (db) =>
      db.query<{ id: string; body: string; created_at: string }>(
        "SELECT id, body, created_at FROM notes ORDER BY id DESC LIMIT $1",
        [maxListed],
      ),
    );
    return c.json({ notes: result.rows });
  });

  app.post("/notes", writes, limit, async (c) => {
    const payload = await c.req.json().catch(() => undefined);
    const body: unknown = typeof payload === "object" && payload !== null ? (payload as { body?: unknown }).body : undefined;
    if (typeof body !== "string" || body.length === 0 || body.length > maxNoteLength) {
      return c.json({ error: "invalid_body", message: `Send {"body": text} with 1 to ${maxNoteLength} characters.` }, 400);
    }
    const result = await withDb(c, (db) =>
      db.query<{ id: string; body: string; created_at: string }>(
        "INSERT INTO notes (body) VALUES ($1) RETURNING id, body, created_at",
        [body],
      ),
    );
    return c.json({ note: result.rows[0] }, 201);
  });

  app.delete("/notes/:id", writes, async (c) => {
    const id = c.req.param("id") ?? "";
    if (!idPattern.test(id)) {
      return c.json({ error: "invalid_id" }, 400);
    }
    const result = await withDb(c, (db) => db.query("DELETE FROM notes WHERE id = $1", [id]));
    if (result.rowCount === 0) {
      return c.json({ error: "not_found" }, 404);
    }
    return c.body(null, 204);
  });

  return app;
}

// The Worker: Trilith runs this default export.
export default createApp();
