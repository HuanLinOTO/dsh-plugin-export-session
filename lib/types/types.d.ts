/**
 * Supplier-contract output types for /export-session: the Agent-Trajectory
 * JSONL record, the export statistics summary, the plugin configuration, and
 * the internal segment vocabulary shared by split/project/stats.
 *
 * All types here are pure declarations — no runtime code.
 *
 * @module
 */
import type { SessionEvent } from '@deepseek-ai/dsh-session';
import type { ToolSchema } from '@deepseek-ai/dsh-llm';
/** Plugin configuration resolved from cordis.patch.yml. */
export interface ExportSessionConfig {
    /**
     * Keep harness-injected user messages (schedule notices, AGENTS.md, skill
     * content, plugin injections). Default false: only real human input is
     * exported, matching the contract's real-interaction emphasis.
     */
    readonly includeInjected: boolean;
    /**
     * Default export directory override; empty string means unset. The
     * command's rawInput argument wins over this, and the session header's
     * working directory is the final fallback.
     */
    readonly outputDir: string;
    /**
     * Supplier model whitelist, matched by prefix/containment; used only in
     * the statistics summary as a compliance hint, never to block export.
     */
    readonly allowedModels: readonly string[];
}
/** OpenAI-style tool call on an assistant message (contract's recommended shape). */
export interface ToolCallRecord {
    readonly id: string;
    readonly type: 'function';
    readonly function: {
        readonly name: string;
        readonly arguments: string;
    };
}
/** One message of a trajectory, in the contract's recommended OpenAI shape. */
export interface TrajectoryMessage {
    readonly role: 'system' | 'user' | 'assistant' | 'tool';
    readonly content: string;
    /** Concatenated reasoning blocks of an assistant message, when present. */
    readonly reasoning?: string;
    readonly tool_calls?: readonly ToolCallRecord[];
    readonly tool_call_id?: string;
    /** Present when the tool execution failed. */
    readonly isError?: true;
}
/** Token-usage totals for one trajectory. */
export interface UsageSummary {
    readonly inputTokens: number;
    readonly outputTokens: number;
    readonly totalTokens: number;
    /** Number of assistant messages with reported usage. */
    readonly modelCalls: number;
}
/** Who wrote the compaction summary that opens a post-compaction trajectory. */
export interface CompactionWriter {
    readonly provider: string;
    readonly model: string;
}
/** Per-trajectory metadata block. */
export interface TrajectoryMetadata {
    readonly provider: string;
    /** Every model seen in this segment's request headers, first-seen order. */
    readonly models: readonly string[];
    /** ISO timestamp of the segment's first event. */
    readonly created_at: string;
    /** The original session id, identical across all parts. */
    readonly source_session_id: string;
    /** 1-based segment index. */
    readonly part_index: number;
    readonly total_parts: number;
    readonly usage: UsageSummary;
    /** Present on parts ≥ 2: the model that wrote the opening compaction summary. */
    readonly compaction?: CompactionWriter;
}
/** One exported trajectory = one JSONL line. */
export interface TrajectoryRecord {
    readonly session_id: string;
    readonly messages: readonly TrajectoryMessage[];
    /** The model effective at the end of this segment. */
    readonly model: string;
    /** Tool definitions merged from this segment's request headers, last-seen wins by name. */
    readonly tools: readonly ToolSchema[];
    readonly metadata: TrajectoryMetadata;
}
/**
 * One compaction-split slice of the session event log.
 *
 * Part 1 starts at the log's first event; every later part starts at the
 * replacement user/message event that follows a compaction/summary or
 * compaction/prune marker.
 */
export interface EventSlice {
    /** 1-based part index. */
    readonly partIndex: number;
    /** The slice's events in seq order. */
    readonly events: readonly SessionEvent[];
    /** Parts ≥ 2 only: the replacement user/message anchor opening this slice. */
    readonly anchor?: SessionEvent<'user/message'>;
    /** Parts ≥ 2 only: provider/model that wrote the opening summary. */
    readonly summaryWriter?: CompactionWriter;
}
/** Acceptance statistics for one trajectory segment. */
export interface SegmentStats {
    readonly partIndex: number;
    readonly sessionId: string;
    readonly messageCount: number;
    /** user/message events with source.kind === 'user' (replacement anchors excluded). */
    readonly humanUserTurns: number;
    /** user/message events with source.kind === 'schedule'. */
    readonly scheduledUserTurns: number;
    /** Human turns whose text is empty, punctuation-only, or an exact repeat of the previous human message. */
    readonly noReplyUserTurns: number;
    /** (scheduled + no-reply) / human turns; null when there are no human turns. */
    readonly machineTurnRatio: number | null;
    readonly toolCalls: number;
    /** tool calls that have a matching tool/result. */
    readonly pairedToolResults: number;
    /**
     * Paired rate over calls in every turn except the log's last one; null when
     * no call remains after dropping the last turn.
     */
    readonly pairedRateTailDropped: number | null;
    /** Distinct tool names invoked in this segment. */
    readonly uniqueToolNames: readonly string[];
    /** Size of the trajectory's merged tools array. */
    readonly toolsDefined: number;
    /** Role of the trajectory's first message; null for an empty trajectory. */
    readonly firstMessageRole: 'system' | 'user' | 'assistant' | 'tool' | null;
    /** Models seen in this segment's request headers. */
    readonly models: readonly string[];
    /** Segment models not matching the configured whitelist. */
    readonly offListModels: readonly string[];
    /** Rough token estimate: total text length / 4. */
    readonly estimatedTokens: number;
}
/** Aggregate counters over all segments. */
export interface ExportTotals {
    readonly humanUserTurns: number;
    readonly scheduledUserTurns: number;
    readonly noReplyUserTurns: number;
    readonly toolCalls: number;
    readonly pairedToolResults: number;
    readonly messages: number;
    readonly estimatedTokens: number;
}
/** Root of the export summary JSON written next to the JSONL. */
export interface ExportSummary {
    readonly source_session_id: string;
    /** ISO timestamp of the export run. */
    readonly created_at: string;
    readonly trajectoryCount: number;
    readonly segments: readonly SegmentStats[];
    readonly totals: ExportTotals;
}
