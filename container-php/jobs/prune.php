<?php
// Copyright The Trilith Authors
// SPDX-License-Identifier: MIT-0

// A scheduled command: runs once a day at 03:00 UTC (see the README).
//   php /app/jobs/prune.php
// It deletes the visits that a worker has counted and that are over 30 days old.
// The run is a Job: it is not retried, and it has 15 minutes. A failure ends with
// a non-zero exit code, which the run shows.

declare(strict_types=1);

require __DIR__ . '/database.php';

$pdo = database();
$deleted = $pdo->exec(
    "DELETE FROM visits WHERE processed_at IS NOT NULL AND seen_at < now() - interval '30 days'"
);
fwrite(STDOUT, "deleted $deleted visits\n");
