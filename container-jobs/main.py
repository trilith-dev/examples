# Copyright The Trilith Authors
# SPDX-License-Identifier: MIT-0

# The web process of the jobs example. It takes a job into the key-value store
# and answers only once the store has kept it:
#   GET  /healthz     answers {"ok": true} and does not touch the store
#   POST /jobs        takes {"id": "...", "n": 21} and answers 202
#   GET  /jobs/<id>   answers 200 with the job's state, or 404 for a job it does not hold
# POST needs the secret API_TOKEN as a bearer token. REDIS_URL is set by Trilith
# when the store is attached to the app. It has the form
# redis://user:password@host:6379, which redis-py reads as is.

import hmac
import json
import os
import re
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import redis

JOB_ID = re.compile(r"[A-Za-z0-9_-]{1,64}")
MAX_BODY = 1024


def connect() -> redis.Redis:
    url = os.environ.get("REDIS_URL", "")
    if not url:
        raise RuntimeError("REDIS_URL is not set")
    return redis.Redis.from_url(url, socket_connect_timeout=5, socket_timeout=5)


class Handler(BaseHTTPRequestHandler):
    server_version = "jobs"
    sys_version = ""
    # A client that sends nothing for this long is disconnected.
    timeout = 30

    def reply(self, status: int, body: dict) -> None:
        data = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def store_failed(self, err: Exception) -> None:
        # The message is not shown: it may name the host. Its class is logged.
        print("store error:", type(err).__name__, file=sys.stderr)
        self.reply(503, {"error": "the store did not answer"})

    def do_GET(self) -> None:
        if self.path == "/healthz":
            return self.reply(200, {"ok": True})
        if not self.path.startswith("/jobs/") or not JOB_ID.fullmatch(self.path[len("/jobs/"):]):
            return self.reply(404, {"error": "not found"})
        job = self.path[len("/jobs/"):]
        try:
            fields = connect().hgetall(f"job:{job}")
        except (redis.RedisError, RuntimeError) as err:
            return self.store_failed(err)
        if not fields:
            return self.reply(404, {"error": "not found"})
        state = fields[b"state"].decode()
        body = {"id": job, "state": state}
        if b"result" in fields:
            body["result"] = int(fields[b"result"])
        return self.reply(200, body)

    def do_POST(self) -> None:
        if self.path != "/jobs":
            return self.reply(404, {"error": "not found"})
        token = os.environ.get("API_TOKEN", "")
        if not token:
            return self.reply(503, {"error": "API_TOKEN is not set"})
        given = self.headers.get("Authorization", "").encode()
        if not hmac.compare_digest(given, f"Bearer {token}".encode()):
            return self.reply(401, {"error": "unauthorized"})
        # Digits only: a negative length would read on without a limit.
        given_length = self.headers.get("Content-Length", "")
        if not re.fullmatch(r"[0-9]{1,9}", given_length):
            return self.reply(411, {"error": "send a Content-Length"})
        length = int(given_length)
        if length > MAX_BODY:
            return self.reply(413, {"error": "the body is too large"})
        try:
            body = json.loads(self.rfile.read(length))
            job, n = body["id"], body["n"]
        except (ValueError, KeyError, TypeError):
            return self.reply(400, {"error": "send {\"id\": ..., \"n\": ...}"})
        if not isinstance(job, str) or not JOB_ID.fullmatch(job) or type(n) is not int:
            return self.reply(400, {"error": "id must be 1 to 64 letters, digits, - or _; n a whole number"})
        try:
            # One transaction: the job's state and its place in the queue are kept
            # together, and the answer 202 comes only after both are.
            pipe = connect().pipeline(transaction=True)
            pipe.hset(f"job:{job}", mapping={"state": "queued", "n": n})
            pipe.lpush("jobs", job)
            pipe.execute()
        except (redis.RedisError, RuntimeError) as err:
            return self.store_failed(err)
        return self.reply(202, {"id": job})


if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", int(os.environ.get("PORT", "8080"))), Handler).serve_forever()
