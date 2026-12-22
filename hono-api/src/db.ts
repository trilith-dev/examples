// Copyright The Trilith Authors
// SPDX-License-Identifier: MIT-0

import pg from "pg";

// Db is the part of a PostgreSQL client that the API uses. The tests replace
// it with a stub, so they need no database.
export interface Db {
  connect(): Promise<void>;
  query<Row extends object>(text: string, values: unknown[]): Promise<{ rows: Row[]; rowCount: number | null }>;
  end(): Promise<void>;
}

// Connect opens a client for one request. It does not connect yet.
export type Connect = (connectionString: string) => Db;

// connectPg is the real client. Each request makes its own client from
// DATABASE_URL, because a Worker cannot keep a connection between requests.
export const connectPg: Connect = (connectionString) => {
  const client = new pg.Client({ connectionString });
  return {
    connect: async () => {
      await client.connect();
    },
    query: async <Row extends object>(text: string, values: unknown[]) => {
      const result = await client.query<Row & pg.QueryResultRow>(text, values);
      return { rows: result.rows, rowCount: result.rowCount };
    },
    end: () => client.end(),
  };
};
