/**
 * Event-slice projection into supplier-contract trajectory messages.
 *
 * @module
 */
import type { EventSlice, TrajectoryRecord } from './types.ts';
/** Options for {@link projectSegments}. */
export interface ProjectOptions {
    /** Keep harness-injected user messages (anything whose source is not a real human). */
    readonly includeInjected: boolean;
    /** The original session id stamped into every record's metadata. */
    readonly sourceSessionId: string;
}
/** One projected segment: the JSONL record plus its originating slice. */
export interface TrajectoryProjection {
    readonly record: TrajectoryRecord;
    readonly slice: EventSlice;
}
/**
 * Project compaction-split event slices into supplier-contract trajectory
 * records.
 *
 * Segment 1 replays the original event stream (shadowed tool calls/results
 * appear verbatim in the part that produced them); every part ≥ 2 opens with
 * the effective system prompt snapshot followed by the compaction replacement
 * user message, so the first message role is always system or user. State
 * that legitimately spans a cut (effective system text, request config,
 * accumulated tool definitions) carries over so a summary-only segment still
 * reports the conversation's provider/model.
 *
 * @param slices - compaction-split event slices in part order.
 * @param options - projection options.
 * @returns one projection per slice.
 */
export declare function projectSegments(slices: readonly EventSlice[], options: ProjectOptions): readonly TrajectoryProjection[];
