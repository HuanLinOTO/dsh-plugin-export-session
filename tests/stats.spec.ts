import { describe, expect, it } from 'vitest'
import { computeStats } from '../src/stats.ts'
import { projectSegments } from '../src/project.ts'
import { splitSegments } from '../src/split.ts'
import {
  anchorMessage, assistantMessage, compactionSummary, resetSeq, requestHeader,
  systemMessage, toolCall, toolResult, userMessage,
} from './fixtures.ts'

function statsOf(events: readonly unknown[], allowedModels: string[] = ['model-x']) {
  const slices = splitSegments(events as never[])
  const projections = projectSegments(slices, { includeInjected: false, sourceSessionId: 'sess-1' })
  return computeStats(projections, allowedModels, 'sess-1')
}

describe('computeStats', () => {
  it('counts human, scheduled, and injected turns separately', () => {
    resetSeq()
    const summary = statsOf([
      systemMessage('sys'),
      userMessage('real 1'),
      userMessage('cron', { kind: 'schedule' }),
      userMessage('plugin note', { kind: 'plugin' }),
      userMessage('real 2'),
    ])
    const segment = summary.segments[0]!
    expect(segment.humanUserTurns).toBe(2)
    expect(segment.scheduledUserTurns).toBe(1)
    expect(segment.noReplyUserTurns).toBe(0)
  })

  it('flags empty, punctuation-only, and repeated human messages as no-reply', () => {
    resetSeq()
    const summary = statsOf([
      userMessage('do the thing'),
      userMessage('do the thing'),
      userMessage('...'),
      userMessage('   '),
    ])
    const segment = summary.segments[0]!
    expect(segment.humanUserTurns).toBe(4)
    expect(segment.noReplyUserTurns).toBe(3)
    expect(segment.machineTurnRatio).toBe(3 / 4)
  })

  it('reports null machine-turn ratio without human turns', () => {
    resetSeq()
    const summary = statsOf([systemMessage('sys'), assistantMessage('hi')])
    expect(summary.segments[0]!.machineTurnRatio).toBeNull()
  })

  it('pairs calls with results and drops the last turn before the paired rate', () => {
    resetSeq()
    const summary = statsOf([
      userMessage('go'),
      assistantMessage('a'),
      toolCall('c1', 'read', '{}', { turn: 0 }),
      toolResult('c1', 'ok', { turn: 0 }),
      assistantMessage('b'),
      toolCall('c2', 'read', '{}', { turn: 1 }),
    ])
    const segment = summary.segments[0]!
    expect(segment.toolCalls).toBe(2)
    expect(segment.pairedToolResults).toBe(1)
    // turn 1 (the last) is dropped, leaving the paired turn-0 call only
    expect(segment.pairedRateTailDropped).toBe(1)
    expect(segment.uniqueToolNames).toEqual(['read'])
  })

  it('returns null paired rate when every call is in the last turn', () => {
    resetSeq()
    const summary = statsOf([
      assistantMessage('a'),
      toolCall('c1', 'read', '{}', { turn: 0 }),
    ])
    expect(summary.segments[0]!.pairedRateTailDropped).toBeNull()
  })

  it('checks models against the whitelist by containment', () => {
    resetSeq()
    const summary = statsOf(
      [requestHeader('model-x'), requestHeader('gpt-5.5-turbo'), requestHeader('weird-7b')],
      ['model-x', 'gpt-5.5'],
    )
    const segment = summary.segments[0]!
    expect(segment.models).toEqual(['model-x', 'gpt-5.5-turbo', 'weird-7b'])
    expect(segment.offListModels).toEqual(['weird-7b'])
  })

  it('reports the first message role and null for an empty trajectory', () => {
    resetSeq()
    const withSystem = statsOf([systemMessage('sys')])
    expect(withSystem.segments[0]!.firstMessageRole).toBe('system')
    resetSeq()
    const empty = statsOf([requestHeader('model-x')])
    expect(empty.segments[0]!.firstMessageRole).toBeNull()
  })

  it('aggregates totals across compaction parts', () => {
    resetSeq()
    const summary = statsOf([
      requestHeader('model-x', { tools: [{ name: 'read' }] }),
      userMessage('task'),
      assistantMessage('work'),
      toolCall('c1', 'read', '{}'),
      toolResult('c1', 'out'),
      compactionSummary({ provider: 'p', model: 'm' }),
      anchorMessage('summary', 1, 4),
      userMessage('more'),
      assistantMessage('done'),
    ])
    expect(summary.trajectoryCount).toBe(2)
    expect(summary.source_session_id).toBe('sess-1')
    expect(summary.totals.humanUserTurns).toBe(2)
    expect(summary.totals.toolCalls).toBe(1)
    expect(summary.totals.pairedToolResults).toBe(1)
    expect(summary.totals.messages).toBe(
      summary.segments[0]!.messageCount + summary.segments[1]!.messageCount,
    )
    expect(summary.segments[1]!.toolsDefined).toBe(1)
  })

  it('estimates tokens from message text only', () => {
    resetSeq()
    const summary = statsOf([
      userMessage('abcd'.repeat(4)), // 16 chars
      assistantMessage('x'.repeat(12), { reasoning: 'r'.repeat(8) }),
    ])
    // (16 + 12 + 8) / 4 = 9
    expect(summary.segments[0]!.estimatedTokens).toBe(9)
  })
})
