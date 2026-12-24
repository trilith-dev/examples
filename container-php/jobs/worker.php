<?php
// Copyright The Trilith Authors
// SPDX-License-Identifier: MIT-0

// A worker: counts the visits that no worker has counted yet. Trilith runs it
// as a process of its own, with no port, and stops it with SIGTERM:
//   php /app/jobs/worker.php
//
// Each batch is one transaction. The rows are taken with FOR UPDATE SKIP LOCKED,
// so two copies of this worker never take the same row, and a row that another
// copy has taken is skipped. A batch that is stopped half way is rolled back by
// the database when its connection ends, so its rows are taken again later. The
// work is safe to run twice, which can happen during a deploy.

declare(strict_types=1);

require __DIR__ . '/database.php';

const BATCH = 10;

function takeBatch(PDO $pdo): int
{
    $pdo->beginTransaction();
    try {
        $rows = $pdo->query(
            'SELECT id FROM visits WHERE processed_at IS NULL ORDER BY id LIMIT '
            . BATCH . ' FOR UPDATE SKIP LOCKED'
        )->fetchAll(PDO::FETCH_COLUMN);
        if ($rows === []) {
            $pdo->commit();
            return 0;
        }
        $mark = $pdo->prepare('UPDATE visits SET processed_at = now() WHERE id = ?');
        foreach ($rows as $id) {
            $mark->execute([$id]);
        }
        $pdo->commit();
        fwrite(STDOUT, 'counted ' . count($rows) . " visits\n");
        return count($rows);
    } catch (Throwable $e) {
        $pdo->rollBack();
        // The class and the code only: the message may name the host.
        error_log('batch failed: ' . $e::class . ' ' . $e->getCode());
        sleep(5);
        return 0;
    }
}

$pdo = database();
while (true) {
    if (takeBatch($pdo) === 0) {
        sleep(2);
    }
}
