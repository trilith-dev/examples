# Copyright The Trilith Authors
# SPDX-License-Identifier: MIT-0

# The worker of the jobs example: takes jobs from the key-value store, doubles n
# and keeps the result. Trilith runs it as a process of its own, with no port:
#   python /app/worker.py
#
# A job moves from "jobs" to "processing" when it is taken, and leaves
# "processing" in the same transaction that keeps its result. A job that an
# earlier copy left in "processing" is put back in "jobs" when this worker starts,
# and after a store error. So a job can run twice: doubling gives the same
# result each time, which is what makes the work safe to repeat.

import json
import os
import sys
import time

import redis


def connect() -> redis.Redis:
    return redis.Redis.from_url(os.environ["REDIS_URL"], socket_connect_timeout=5, socket_timeout=10)


def requeue(store: redis.Redis) -> None:
    while store.lmove("processing", "jobs", "RIGHT", "LEFT") is not None:
        pass


def run_once(store: redis.Redis) -> None:
    raw = store.blmove("jobs", "processing", 5, "RIGHT", "LEFT")
    if raw is None:
        return
    job = raw.decode()
    key = f"job:{job}"
    fields = store.hgetall(key)
    pipe = store.pipeline(transaction=True)
    if fields:
        pipe.hset(key, mapping={"state": "done", "result": 2 * int(fields[b"n"])})
    pipe.lrem("processing", 1, job)
    pipe.execute()
    print(json.dumps({"event": "job", "id": job, "done": bool(fields)}), flush=True)


def main() -> None:
    store = connect()
    # Jobs that an earlier copy left in "processing" go back first, and again after
    # every store error, until the store answers.
    pending = True
    while True:
        try:
            if pending:
                requeue(store)
                pending = False
            run_once(store)
        except redis.RedisError as err:
            # The class only: the message may name the host.
            print("store error:", type(err).__name__, file=sys.stderr, flush=True)
            pending = True
            time.sleep(2)


if __name__ == "__main__":
    main()
