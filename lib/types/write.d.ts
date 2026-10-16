/**
 * JSONL and summary file output for one export run.
 *
 * @module
 */
import type { ExportSummary, TrajectoryRecord } from './types.ts';
/** Absolute paths of the two written artifacts. */
export interface WrittenExports {
    readonly jsonlPath: string;
    readonly summaryPath: string;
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
export declare function writeExports(outDir: string, sessionId: string, records: readonly TrajectoryRecord[], summary: ExportSummary): Promise<WrittenExports>;
