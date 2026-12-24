# Copyright The Trilith Authors
# SPDX-License-Identifier: MIT-0

# A small FastAPI app: it writes one row to PostgreSQL and shows the last ten.
#   GET /healthz  answers {"ok": true} and does not touch the database.
#   GET /         writes one row and shows the newest rows.
# DATABASE_URL is set by Trilith when a database is attached to the app. It has
# the form postgres://user:password@host:port/name, which psycopg reads as is.

import os
import sys
from html import escape

import psycopg
import uvicorn
from fastapi import FastAPI, HTTPException
from fastapi.responses import HTMLResponse

app = FastAPI()


def connect() -> psycopg.Connection:
    url = os.environ.get("DATABASE_URL", "")
    if not url:
        raise HTTPException(status_code=503, detail="DATABASE_URL is not set")
    return psycopg.connect(url, connect_timeout=5)


@app.get("/healthz")
def healthz() -> dict:
    return {"ok": True}


@app.get("/", response_class=HTMLResponse)
def page() -> str:
    try:
        with connect() as conn, conn.cursor() as cur:
            cur.execute(
                "CREATE TABLE IF NOT EXISTS visits ("
                " id bigserial PRIMARY KEY,"
                " seen_at timestamptz NOT NULL DEFAULT now())"
            )
            cur.execute("INSERT INTO visits DEFAULT VALUES")
            cur.execute("SELECT id, seen_at FROM visits ORDER BY id DESC LIMIT 10")
            rows = cur.fetchall()
    except (psycopg.Error, OSError) as err:
        # The message is not shown: it may name the host. Its class is logged.
        print("database error:", type(err).__name__, file=sys.stderr)
        raise HTTPException(status_code=503, detail="the database did not answer")

    items = "".join(f"<li>#{escape(str(i))} at {escape(str(t))}</li>" for i, t in rows)
    return (
        "<!doctype html>\n<title>Visits</title>\n<h1>Visits</h1>\n"
        "<p>This visit was just recorded. Newest first:</p>\n"
        f"<ol>\n{items}\n</ol>\n"
    )


if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=int(os.environ.get("PORT", "8080")))
