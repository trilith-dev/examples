<?php
// Copyright The Trilith Authors
// SPDX-License-Identifier: MIT-0

// The router of the built-in server: every request comes here.
//   GET /healthz  answers {"ok":true} and does not touch the database.
//   GET /         writes one row to PostgreSQL and shows the last ten.
// DATABASE_URL is set by Trilith when a database is attached to the app. It has
// the form postgres://user:password@host:port/name.

declare(strict_types=1);

// The pages of this app write nothing to disk: no sessions, no uploads, no logs
// in files. Errors go to standard error, which Trilith collects.
ini_set('display_errors', '0');
ini_set('log_errors', '1');

function database(): PDO
{
    $raw = getenv('DATABASE_URL');
    $url = is_string($raw) ? parse_url($raw) : false;
    if ($url === false || !isset($url['host'], $url['path'])) {
        throw new RuntimeException('DATABASE_URL is not set or is not a postgres:// URL');
    }
    $dsn = sprintf(
        'pgsql:host=%s;port=%d;dbname=%s',
        $url['host'],
        $url['port'] ?? 5432,
        rawurldecode(ltrim($url['path'], '/'))
    );
    return new PDO($dsn, rawurldecode($url['user'] ?? ''), rawurldecode($url['pass'] ?? ''), [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_TIMEOUT => 5,
        // Apps reach the database through a pooler, where a statement that PHP
        // names and later removes by that name is not found. Without names, the
        // values still travel apart from the SQL.
        PDO::PGSQL_ATTR_DISABLE_PREPARES => true,
    ]);
}

function page(): void
{
    try {
        $pdo = database();
        $pdo->exec('CREATE TABLE IF NOT EXISTS visits (
            id bigserial PRIMARY KEY,
            seen_at timestamptz NOT NULL DEFAULT now()
        )');
        $pdo->exec('INSERT INTO visits DEFAULT VALUES');
        $rows = $pdo->query('SELECT id, seen_at FROM visits ORDER BY id DESC LIMIT 10')
            ->fetchAll(PDO::FETCH_ASSOC);
    } catch (Throwable $e) {
        // The message is not shown: it may name the host. Its class is logged.
        error_log('database error: ' . $e::class);
        http_response_code(503);
        header('Content-Type: text/plain; charset=utf-8');
        echo "the database did not answer\n";
        return;
    }

    header('Content-Type: text/html; charset=utf-8');
    echo "<!doctype html>\n<title>Visits</title>\n<h1>Visits</h1>\n";
    echo "<p>This visit was just recorded. Newest first:</p>\n<ol>\n";
    foreach ($rows as $row) {
        printf(
            "<li>#%s at %s</li>\n",
            htmlspecialchars((string) $row['id'], ENT_QUOTES),
            htmlspecialchars((string) $row['seen_at'], ENT_QUOTES)
        );
    }
    echo "</ol>\n";
}

$path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);

if ($path === '/healthz') {
    header('Content-Type: application/json');
    echo json_encode(['ok' => true]);
} elseif ($path === '/') {
    page();
} else {
    http_response_code(404);
    header('Content-Type: text/plain; charset=utf-8');
    echo "not found\n";
}
