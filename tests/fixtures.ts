/**
 * Session-event fixtures shared by the split/project/stats/registration specs.
 * Seq numbers auto-increment from `resetSeq()` so specs read like real logs.
 */

// Side-effect type import: merges the compaction/* events into SessionEventMap.
import type {} from '@deepseek-ai/dsh-compaction/types'
import type { SessionEvent } from '@deepseek-ai/dsh-session'

let nextSeq = 1

/** Reset the auto-incrementing event seq (default 1). */
export function resetSeq(start = 1): void {
  nextSeq = start
}

function seq(): number {
  const value = nextSeq
  nextSeq += 1
  return value
}

/** A rendered system prompt node. */
export function systemMessage(text: string): SessionEvent<'system/message'> {
  return {
    type: 'system/message',
    seq: seq(),
    time: 0,
    data: {
      turn: 0,
      step: 0,
      message: {
        id: `sys-${nextSeq}`,
        role: 'system',
        content: text === '' ? [] : [{ type: 'text' as const, text }],
        source: { kind: 'system-prompt' as const },
      },
    },
    surfaceOp: 'append',
  } as SessionEvent<'system/message'>
}

/** Options for {@link userMessage}. */
export interface UserOptions {
  /** Message-source kind; defaults to 'user' (real human input). */
  readonly kind?: string
  /** Explicit content blocks overriding the single text block. */
  readonly blocks?: readonly unknown[]
}

/** A user-role surface message. */
export function userMessage(text: string, options: UserOptions = {}): SessionEvent<'user/message'> {
  return {
    type: 'user/message',
    seq: seq(),
    time: 0,
    data: {
      id: `user-${nextSeq}`,
      role: 'user',
      content: options.blocks ?? (text === '' ? [] : [{ type: 'text' as const, text }]),
      source: { kind: (options.kind ?? 'user') as never },
    },
    surfaceOp: 'append',
  } as SessionEvent<'user/message'>
}

/** The compaction replacement user/message (surfaceOp replace, checkpoint source). */
export function anchorMessage(text: string, startSeq: number, endSeq: number): SessionEvent<'user/message'> {
  return {
    type: 'user/message',
    seq: seq(),
    time: 0,
    data: {
      id: `anchor-${nextSeq}`,
      role: 'user',
      content: [{ type: 'text' as const, text }],
      source: { kind: 'compact-checkpoint' as const, compactionId: 'c1' as never },
    },
    surfaceOp: { op: 'replace' as const, startSeq: startSeq as never, endSeq: endSeq as never },
  } as SessionEvent<'user/message'>
}

/** Options for {@link assistantMessage}. */
export interface AssistantOptions {
  readonly reasoning?: string
  readonly provider?: string
  readonly model?: string
  readonly turn?: number
  readonly step?: number
  readonly usage?: { readonly inputTokens: number; readonly outputTokens: number }
  readonly interrupted?: boolean
}

/** An assembled assistant message event. */
export function assistantMessage(text: string, options: AssistantOptions = {}): SessionEvent<'assistant/message'> {
  const content: unknown[] = []
  if (options.reasoning !== undefined) content.push({ type: 'reasoning' as const, text: options.reasoning })
  content.push({ type: 'text' as const, text })
  return {
    type: 'assistant/message',
    seq: seq(),
    time: 0,
    data: {
      turn: options.turn ?? 0,
      step: options.step ?? 1,
      message: {
        id: `asst-${nextSeq}`,
        role: 'assistant',
        content,
        source: { kind: 'model' as const, provider: options.provider ?? 'prov', model: options.model ?? 'model-x' },
      },
      stream: [],
      ...(options.usage === undefined ? {} : { usage: options.usage }),
      ...(options.interrupted === true ? { interrupted: true as const } : {}),
    },
    surfaceOp: 'append',
  } as SessionEvent<'assistant/message'>
}

/** A model-requested tool call. */
export function toolCall(
  callId: string,
  name: string,
  args = '{}',
  options: { turn?: number; step?: number } = {},
): SessionEvent<'tool/call'> {
  return {
    type: 'tool/call',
    seq: seq(),
    time: 0,
    data: {
      turn: options.turn ?? 0,
      step: options.step ?? 1,
      callId: callId as never,
      name,
      arguments: args,
    },
  } as SessionEvent<'tool/call'>
}

/** A completed tool result. */
export function toolResult(
  callId: string,
  text: string,
  options: { isError?: boolean; turn?: number; step?: number } = {},
): SessionEvent<'tool/result'> {
  return {
    type: 'tool/result',
    seq: seq(),
    time: 0,
    data: {
      turn: options.turn ?? 0,
      step: options.step ?? 1,
      message: {
        id: `tool-${nextSeq}`,
        role: 'tool',
        content: text === '' ? [] : [{ type: 'text' as const, text }],
        source: { kind: 'tool' as const, callId: callId as never },
        toolCallId: callId as never,
        ...(options.isError === true ? { isError: true as const } : {}),
      },
    },
    surfaceOp: 'append',
  } as SessionEvent<'tool/result'>
}

/** Options for {@link requestHeader}. */
export interface HeaderOptions {
  readonly provider?: string
  readonly tools?: readonly { readonly name: string; readonly description?: string }[]
}

/** A logged request header snapshot (call config plus tool declarations). */
export function requestHeader(model: string, options: HeaderOptions = {}): SessionEvent<'request/header'> {
  return {
    type: 'request/header',
    seq: seq(),
    time: 0,
    data: {
      header: {
        config: { provider: options.provider ?? 'prov', model },
        tools: options.tools === undefined ? undefined : options.tools.map(tool => ({
          name: tool.name,
          description: tool.description ?? `${tool.name} tool`,
          parameters: { type: 'object' as const },
        })),
      },
      reason: 'initial',
    },
  } as SessionEvent<'request/header'>
}

/** A compaction lock opening marker. */
export function compactionStart(): SessionEvent<'compaction/start'> {
  return {
    type: 'compaction/start',
    seq: seq(),
    time: 0,
    data: { compactionId: 'c1' as never, turn: null },
  } as SessionEvent<'compaction/start'>
}

/** A completed compaction summary marker. */
export function compactionSummary(writer: { provider: string; model: string }): SessionEvent<'compaction/summary'> {
  return {
    type: 'compaction/summary',
    seq: seq(),
    time: 0,
    data: {
      compactionId: 'c1' as never,
      summary: [{ type: 'text' as const, text: 'summary' }],
      rawOutput: [{ type: 'text' as const, text: 'raw' }],
      llmStreamCall: true,
      shadowedRange: { start: 1 as never, end: 2 as never },
      shadowedSeqs: [1 as never, 2 as never],
      shadowedTokenCount: 10,
      provider: writer.provider,
      model: writer.model,
    },
  } as SessionEvent<'compaction/summary'>
}

/** A compaction lock release marker. */
export function compactionEnd(): SessionEvent<'compaction/end'> {
  return {
    type: 'compaction/end',
    seq: seq(),
    time: 0,
    data: { compactionId: 'c1' as never, turn: null },
  } as SessionEvent<'compaction/end'>
}

/** A model-free prune shadow-price marker. */
export function compactionPrune(): SessionEvent<'compaction/prune'> {
  return {
    type: 'compaction/prune',
    seq: seq(),
    time: 0,
    data: {
      shadowedRange: { start: 1 as never, end: 2 as never },
      shadowedSeqs: [1 as never, 2 as never],
      shadowedTokenCount: 5,
    },
  } as SessionEvent<'compaction/prune'>
}

/** A fork-inherited prefix marker. */
export function endSeed(): SessionEvent<'session/end-seed'> {
  return {
    type: 'session/end-seed',
    seq: seq(),
    time: 0,
    data: { inherited: true },
  } as SessionEvent<'session/end-seed'>
}

/** A turn closer. */
export function turnEnd(turn: number): SessionEvent<'turn/end'> {
  return {
    type: 'turn/end',
    seq: seq(),
    time: 0,
    data: { turn, reason: { kind: 'completed' as const } },
  } as SessionEvent<'turn/end'>
}
