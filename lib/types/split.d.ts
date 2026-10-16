/**
 * Compaction-boundary segmentation of a session event log.
 *
 * @module
 */
import type { SessionEvent } from '@deepseek-ai/dsh-session';
import type { EventSlice } from './types.ts';
/**
 * Split a session's committed events into compaction-delimited slices.
 *
 * A cut lands at the replacement user/message immediately following a
 * `compaction/summary` or `compaction/prune` event; that adjacency is
 * contractual. When the next user/message after such a marker is not a
 * replacement, the marker is dropped instead of cutting later at an unrelated
 * message — a misaligned cut would corrupt both neighbouring trajectories.
 * `session/end-seed` (fork-inherited prefix) never cuts: only compaction does.
 *
 * @param events - the full committed event log in seq order.
 * @returns one slice per trajectory: 1 + the number of completed compactions.
 */
export declare function splitSegments(events: readonly SessionEvent[]): EventSlice[];
