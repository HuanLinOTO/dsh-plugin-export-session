/**
 * Acceptance-metric statistics over projected trajectories.
 *
 * @module
 */

import type { SessionEvent } from '@deepseek-ai/dsh-session'
import type { TrajectoryProjection } from './project.ts'
import type { ExportSummary, SegmentStats } from './types.ts'

/** Punctuation/symbol-only text (no letters, digits, or other word characters). */
const PUNCTUATION_ONLY = /^[\p{P}\p{S}]+$/u

/**
 * Whether a model id matches the whitelist: containment in either direction
 * accepts prefixed and suffixed variants of a listed name.
 *
 * @param model - the model id seen in a request header.
 * @param allowedModels - configured whitelist entries.
 * @returns whether any entry matches.
 */
function modelAllowed(model: string, allowedModels: readonly string[]): boolean {
  return allowedModels.some(entry => model.includes(entry) || entry.includes(model))
}

/**
 * Rough token estimate over one trajectory's text: message content, reasoning,
 * and raw tool-call arguments, summed in characters and divided by four.
 *
 * @param projection - the trajectory to estimate.
 * @returns the estimated token count.
 */
function estimateTokens(projection: TrajectoryProjection): number {
  let chars = 0
  for (const message of projection.record.messages) {
    chars += message.content.length
    chars += message.reasoning?.length ?? 0
    for (const call of message.tool_calls ?? []) chars += call.function.arguments.length
  }
  return Math.ceil(chars / 4)
}

/** Per-segment turn counting state. */
interface TurnCounts {
  humanUserTurns: number
  scheduledUserTurns: number
  noReplyUserTurns: number
}

/**
 * Count user-turn classes inside one slice: real-human messages, scheduled
 * injections, and no-reply heuristics (empty, punctuation-only, or an exact
 * repeat of the previous human message).
 *
 * @param events - the slice's events in order.
 * @returns the three counters.
 */
function countUserTurns(events: readonly SessionEvent[]): TurnCounts {
  const counts: TurnCounts = { humanUserTurns: 0, scheduledUserTurns: 0, noReplyUserTurns: 0 }
  let previousHumanText: string | undefined
  for (const event of events) {
    if (event.type !== 'user/message') continue
    // MessageSource is merge-extensible; classify at runtime by the kind string.
    const kind: string = event.data.source.kind
    const text = event.data.content
      .filter(block => block.type === 'text')
      .map(block => block.type === 'text' ? block.text : '')
      .join('\n')
    if (kind === 'schedule') {
      counts.scheduledUserTurns += 1
      continue
    }
    if (kind !== 'user') continue
    counts.humanUserTurns += 1
    const trimmed = text.trim()
    if (trimmed === '' || PUNCTUATION_ONLY.test(trimmed) || text === previousHumanText) {
      counts.noReplyUserTurns += 1
    }
    previousHumanText = text
  }
  return counts
}

/**
 * Compute one segment's acceptance statistics.
 *
 * @param projection - the projected trajectory with its event slice.
 * @param allowedModels - configured whitelist for the compliance hint.
 * @returns the segment statistics row.
 */
function segmentStats(
  projection: TrajectoryProjection,
  allowedModels: readonly string[],
): SegmentStats {
  const { record, slice } = projection
  const turns = countUserTurns(slice.events)

  const callTurns = new Map<string, number>()
  const callNames = new Set<string>()
  const resultIds = new Set<string>()
  let maxTurn = 0
  for (const event of slice.events) {
    if (event.type === 'tool/call') {
      callTurns.set(String(event.data.callId), event.data.turn)
      callNames.add(event.data.name)
      maxTurn = Math.max(maxTurn, event.data.turn)
    } else if (event.type === 'tool/result') {
      resultIds.add(String(event.data.message.toolCallId))
      maxTurn = Math.max(maxTurn, event.data.turn)
    }
  }
  const toolCalls = callTurns.size
  let pairedToolResults = 0
  for (const id of callTurns.keys()) {
    if (resultIds.has(id)) pairedToolResults += 1
  }

  let keptCalls = 0
  let keptPaired = 0
  for (const [id, turn] of callTurns) {
    if (turn >= maxTurn) continue
    keptCalls += 1
    if (resultIds.has(id)) keptPaired += 1
  }

  const machine = turns.scheduledUserTurns + turns.noReplyUserTurns
  return {
    partIndex: slice.partIndex,
    sessionId: record.session_id,
    messageCount: record.messages.length,
    humanUserTurns: turns.humanUserTurns,
    scheduledUserTurns: turns.scheduledUserTurns,
    noReplyUserTurns: turns.noReplyUserTurns,
    machineTurnRatio: turns.humanUserTurns === 0 ? null : machine / turns.humanUserTurns,
    toolCalls,
    pairedToolResults,
    pairedRateTailDropped: keptCalls === 0 ? null : keptPaired / keptCalls,
    uniqueToolNames: [...callNames],
    toolsDefined: record.tools.length,
    firstMessageRole: record.messages[0]?.role ?? null,
    models: record.metadata.models,
    offListModels: record.metadata.models.filter(model => !modelAllowed(model, allowedModels)),
    estimatedTokens: estimateTokens(projection),
  }
}

/**
 * Compute the full export summary: per-segment rows plus aggregate totals.
 *
 * @param projections - projected trajectories in part order.
 * @param allowedModels - configured whitelist for the compliance hint.
 * @param sourceSessionId - the original session id.
 * @returns the summary written next to the JSONL export.
 */
export function computeStats(
  projections: readonly TrajectoryProjection[],
  allowedModels: readonly string[],
  sourceSessionId: string,
): ExportSummary {
  const segments = projections.map(projection => segmentStats(projection, allowedModels))
  return {
    source_session_id: sourceSessionId,
    created_at: new Date().toISOString(),
    trajectoryCount: segments.length,
    segments,
    totals: {
      humanUserTurns: segments.reduce((sum, s) => sum + s.humanUserTurns, 0),
      scheduledUserTurns: segments.reduce((sum, s) => sum + s.scheduledUserTurns, 0),
      noReplyUserTurns: segments.reduce((sum, s) => sum + s.noReplyUserTurns, 0),
      toolCalls: segments.reduce((sum, s) => sum + s.toolCalls, 0),
      pairedToolResults: segments.reduce((sum, s) => sum + s.pairedToolResults, 0),
      messages: segments.reduce((sum, s) => sum + s.messageCount, 0),
      estimatedTokens: segments.reduce((sum, s) => sum + s.estimatedTokens, 0),
    },
  }
}
