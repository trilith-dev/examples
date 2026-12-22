// Copyright The Trilith Authors
// SPDX-License-Identifier: MIT-0

// The migrations, oldest first. POST /migrate runs all of them each time, so
// each one must be safe to run again. Never edit one that has run: add another.
export const migrations: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS notes (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    body       text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
];
