<?php
// Copyright The Trilith Authors
// SPDX-License-Identifier: MIT-0

// The connection of the jobs: the release command, the worker and the schedule.
// They run the same image as the web page, with the same DATABASE_URL, which
// Trilith sets when a database is attached to the app. It has the form
// postgres://user:password@host:port/name.

declare(strict_types=1);

// The jobs write nothing to disk. Errors go to standard error, which Trilith
// collects, and the message of a database error is not printed: it may name
// the host.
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
