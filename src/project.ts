/**
 * Event-slice projection into supplier-contract trajectory messages.
 *
 * @module
 */

import type { ContentBlock, ToolSchema } from '@deepseek-ai/dsh-llm'
import type {
  EventSlice, ToolCallRecord, TrajectoryMessage, TrajectoryRecord, UsageSummary,
} from './types.ts'

/** Options for {@link projectSegments}. */
export interface ProjectOptions {
  /** Keep harness-injected user messages (anything whose source is not a real human). */
  readonly includeInjected: boolean
  /** The original session id stamped into every record's metadata. */
  readonly sourceSessionId: string
}

/** One projected segment: the JSONL record plus its originating slice. */
export interface TrajectoryProjection {
  readonly record: TrajectoryRecord
  readonly slice: EventSlice
}

/** Mutable builder shape of {@link TrajectoryMessage}. */
interface MutableMessage {
  role: TrajectoryMessage['role']
  content: string
  reasoning?: string
  tool_calls?: ToolCallRecord[]
  tool_call_id?: string
  isError?: true
}

/**
 * Plain-text projection of content blocks: text joins with newlines, image and
 * file references become placeholder text (never base64), everything else
 * (reasoning, tool-call, tool-change, plugin blocks) contributes nothing.
 *
 * @param blocks - message content blocks.
 * @returns the projected text.
 */
function blocksText(blocks: readonly ContentBlock[]): string {
  const parts: string[] = []
  for (const block of blocks) {
    switch (block.type) {
      case 'text':
        parts.push(block.text)
        break
      case 'image':
        parts.push(`[image: ${block.attachment.name ?? String(block.attachment.attachmentId)}]`)
        break
      case 'file':
        parts.push(`[file: ${block.attachment.name}]`)
        break
      default:
        break
    }
  }
  return parts.filter(part => part !== '').join('\n')
}

/**
 * Concatenated reasoning text of an assistant message's reasoning blocks.
 *
 * @param blocks - assistant content blocks.
 * @returns the joined reasoning text ('' when none).
 */
function blocksReasoning(blocks: readonly ContentBlock[]): string {
  const parts: string[] = []
  for (const block of blocks) {
    if (block.type === 'reasoning') parts.push(block.text)
  }
  return parts.join('\n')
}

/** Frozen message list builder for one segment. */
class MessageList {
  private readonly messages: MutableMessage[] = []

  /** Append one message and return it for later mutation (tool_calls attach). */
  push(message: MutableMessage): MutableMessage {
    this.messages.push(message)
    return message
  }

  /** Freeze every accumulated message into the contract shape. */
  freeze(): readonly TrajectoryMessage[] {
    return this.messages.map(message => ({
      role: message.role,
      content: message.content,
      ...message.reasoning === undefined ? {} : { reasoning: message.reasoning },
      ...message.tool_calls === undefined ? {} : { tool_calls: message.tool_calls },
      ...message.tool_call_id === undefined ? {} : { tool_call_id: message.tool_call_id },
      ...message.isError === undefined ? {} : { isError: message.isError },
    }))
  }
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
export function projectSegments(
  slices: readonly EventSlice[],
  options: ProjectOptions,
): readonly TrajectoryProjection[] {
  const totalParts = slices.length
  let systemText = ''
  let lastConfig: { provider: string; model: string } = { provider: '', model: '' }
  let inheritedTools = new Map<string, ToolSchema>()
  const projections: TrajectoryProjection[] = []

  for (const slice of slices) {
    const messages = new MessageList()
    const segmentTools = new Map(inheritedTools)
    const segmentModels: string[] = []
    let usageIn = 0
    let usageOut = 0
    let usageTotal = 0
    let usageCalls = 0
    let currentAssistant: MutableMessage | undefined

    if (slice.partIndex > 1 && systemText !== '') {
      messages.push({ role: 'system', content: systemText })
    }

    for (const event of slice.events) {
      switch (event.type) {
        case 'system/message': {
          const text = blocksText(event.data.message.content)
          systemText = text
          if (text !== '') messages.push({ role: 'system', content: text })
          break
        }
        case 'user/message': {
          const isAnchor = slice.anchor !== undefined && event.seq === slice.anchor.seq
          const kind = event.data.source.kind
          if (!isAnchor && kind !== 'user' && !options.includeInjected) break
          messages.push({ role: 'user', content: blocksText(event.data.content) })
          break
        }
        case 'assistant/message': {
          const reasoning = blocksReasoning(event.data.message.content)
          currentAssistant = messages.push({
            role: 'assistant',
            content: blocksText(event.data.message.content),
            ...reasoning === '' ? {} : { reasoning },
          })
          if (event.data.usage !== undefined) {
            usageIn += event.data.usage.inputTokens
            usageOut += event.data.usage.outputTokens
            usageTotal += event.data.usage.totalTokens ?? 0
            usageCalls += 1
          }
          break
        }
        case 'tool/call': {
          if (currentAssistant === undefined) {
            currentAssistant = messages.push({ role: 'assistant', content: '' })
          }
          const calls = currentAssistant.tool_calls ?? []
          calls.push({
            id: String(event.data.callId),
            type: 'function',
            function: { name: event.data.name, arguments: event.data.arguments },
          })
          currentAssistant.tool_calls = calls
          break
        }
        case 'tool/result': {
          const message = event.data.message
          messages.push({
            role: 'tool',
            content: blocksText(message.content),
            tool_call_id: String(message.toolCallId),
            ...message.isError === true ? { isError: true } : {},
          })
          break
        }
        case 'request/header': {
          lastConfig = {
            provider: event.data.header.config.provider,
            model: event.data.header.config.model,
          }
          if (!segmentModels.includes(lastConfig.model)) segmentModels.push(lastConfig.model)
          for (const tool of event.data.header.tools ?? []) segmentTools.set(tool.name, tool)
          break
        }
        default:
          break
      }
    }

    inheritedTools = segmentTools
    const usage: UsageSummary = {
      inputTokens: usageIn,
      outputTokens: usageOut,
      totalTokens: usageTotal,
      modelCalls: usageCalls,
    }
    const firstTime = slice.events[0]?.time
    const createdAt = new Date(firstTime ?? Date.now()).toISOString()
    const sessionId = slice.partIndex === 1
      ? options.sourceSessionId
      : `${options.sourceSessionId}-p${slice.partIndex}`
    projections.push({
      slice,
      record: {
        session_id: sessionId,
        messages: messages.freeze(),
        model: lastConfig.model,
        tools: [...segmentTools.values()],
        metadata: {
          provider: lastConfig.provider,
          models: segmentModels,
          created_at: createdAt,
          source_session_id: options.sourceSessionId,
          part_index: slice.partIndex,
          total_parts: totalParts,
          usage,
          ...slice.summaryWriter === undefined ? {} : { compaction: slice.summaryWriter },
        },
      },
    })
  }
  return projections
}
