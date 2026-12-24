<?php
// Copyright The Trilith Authors
// SPDX-License-Identifier: MIT-0

// The release command. Trilith runs it once per deploy, after the image is
// stored and before the new version starts:
//   php /app/jobs/migrate.php
// It may run again, so every statement checks first. It only adds: the version
// before this one still runs while the new one rolls out, and a rollback runs
// that version again on this schema. So a column is added as nullable, and
// nothing is renamed or dropped here.

declare(strict_types=1);

require __DIR__ . '/database.php';

$pdo = database();
$pdo->exec('CREATE TABLE IF NOT EXISTS visits (
    id bigserial PRIMARY KEY,
    seen_at timestamptz NOT NULL DEFAULT now()
)');
$pdo->exec('ALTER TABLE visits ADD COLUMN IF NOT EXISTS processed_at timestamptz');
$pdo->exec('CREATE INDEX IF NOT EXISTS visits_unprocessed ON visits (id) WHERE processed_at IS NULL');

fwrite(STDOUT, "schema is up to date\n");
