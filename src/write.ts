/**
 * JSONL and summary file output for one export run.
 *
 * @module
 */

import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ExportSummary, TrajectoryRecord } from './types.ts'

/** Absolute paths of the two written artifacts. */
export interface WrittenExports {
  readonly jsonlPath: string
  readonly summaryPath: string
}

/**
 * Neutralize an untrusted session id into one safe path segment.
 *
 * @param id - the raw session id.
 * @returns a filename-safe segment.
 */
function safeSegment(id: string): string {
  return id.replace(/[^A-Za-z0-9_-]/gu, '_')
}

/**
 * Write the export artifacts: one JSONL line per trajectory (UTF-8, valid
 * JSON) and the statistics summary next to it, creating the directory when
 * missing.
 *
 * @param outDir - destination directory (created when absent).
 * @param sessionId - the original session id (filename-safe sanitized).
 * @param records - trajectory records in part order.
 * @param summary - acceptance statistics.
 * @returns absolute paths of the JSONL and summary files.
 */
export async function writeExports(
  outDir: string,
  sessionId: string,
  records: readonly TrajectoryRecord[],
  summary: ExportSummary,
): Promise<WrittenExports> {
  await mkdir(outDir, { recursive: true })
  const segment = safeSegment(sessionId)
  const jsonlPath = resolve(outDir, `export-${segment}.jsonl`)
  const summaryPath = resolve(outDir, `export-${segment}.summary.json`)
  const lines = records.map(record => JSON.stringify(record))
  await writeFile(jsonlPath, `${lines.join('\n')}\n`, 'utf8')
  await writeFile(summaryPath, `${JSON.stringify(summary, null, 2)}\n`, 'utf8')
  return { jsonlPath, summaryPath }
}
