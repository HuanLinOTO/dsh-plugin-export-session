/**
 * Acceptance-metric statistics over projected trajectories.
 *
 * @module
 */
import type { TrajectoryProjection } from './project.ts';
import type { ExportSummary } from './types.ts';
/**
 * Compute the full export summary: per-segment rows plus aggregate totals.
 *
 * @param projections - projected trajectories in part order.
 * @param allowedModels - configured whitelist for the compliance hint.
 * @param sourceSessionId - the original session id.
 * @returns the summary written next to the JSONL export.
 */
export declare function computeStats(projections: readonly TrajectoryProjection[], allowedModels: readonly string[], sourceSessionId: string): ExportSummary;
