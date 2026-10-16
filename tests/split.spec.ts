import { describe, expect, it } from 'vitest'
import { splitSegments } from '../src/split.ts'
import {
  anchorMessage, assistantMessage, compactionEnd, compactionPrune, compactionStart,
  compactionSummary, endSeed, resetSeq, systemMessage, userMessage,
} from './fixtures.ts'

describe('splitSegments', () => {
  it('returns a single slice without an anchor when no compaction occurred', () => {
    resetSeq()
    const events = [systemMessage('sys'), userMessage('hi'), assistantMessage('hello')]
    const slices = splitSegments(events)
    expect(slices).toHaveLength(1)
    expect(slices[0]!.partIndex).toBe(1)
    expect(slices[0]!.events).toHaveLength(3)
    expect(slices[0]!.anchor).toBeUndefined()
    expect(slices[0]!.summaryWriter).toBeUndefined()
  })

  it('cuts at the replacement user/message immediately after compaction/summary', () => {
    resetSeq()
    const events = [
      systemMessage('sys'),
      userMessage('task'),
      compactionStart(),
      compactionSummary({ provider: 'prov', model: 'sum-model' }),
      anchorMessage('summary text', 1, 3),
      compactionEnd(),
      userMessage('continue'),
    ]
    const slices = splitSegments(events)
    expect(slices).toHaveLength(2)
    const [first, second] = slices
    expect(first!.events.map(event => event.type))
      .toEqual(['system/message', 'user/message', 'compaction/start', 'compaction/summary'])
    expect(second!.partIndex).toBe(2)
    expect(second!.events[0]).toBe(events[4])
    expect(second!.anchor).toBe(events[4])
    expect(second!.summaryWriter).toEqual({ provider: 'prov', model: 'sum-model' })
    expect(second!.events.map(event => event.type))
      .toEqual(['user/message', 'compaction/end', 'user/message'])
  })

  it('splits into N+1 slices for N compactions', () => {
    resetSeq()
    const events = [
      systemMessage('sys'),
      compactionSummary({ provider: 'p', model: 'm1' }),
      anchorMessage('summary 1', 1, 2),
      userMessage('again'),
      compactionSummary({ provider: 'p', model: 'm2' }),
      anchorMessage('summary 2', 3, 4),
      userMessage('after'),
    ]
    const slices = splitSegments(events)
    expect(slices).toHaveLength(3)
    expect(slices.map(slice => slice.partIndex)).toEqual([1, 2, 3])
    expect(slices[2]!.summaryWriter).toEqual({ provider: 'p', model: 'm2' })
    expect(slices[1]!.events[0]).toBe(events[2])
    expect(slices[2]!.events[0]).toBe(events[5])
  })

  it('drops the marker when the next user message is not a replacement', () => {
    resetSeq()
    const events = [
      systemMessage('sys'),
      userMessage('task'),
      compactionSummary({ provider: 'p', model: 'm' }),
      userMessage('interleaved ordinary message'),
      anchorMessage('late summary', 1, 3),
    ]
    const slices = splitSegments(events)
    expect(slices).toHaveLength(1)
    expect(slices[0]!.anchor).toBeUndefined()
  })

  it('cuts after compaction/prune without a summary writer', () => {
    resetSeq()
    const events = [
      systemMessage('sys'),
      userMessage('task'),
      compactionPrune(),
      anchorMessage('pruned context', 1, 2),
      userMessage('after prune'),
    ]
    const slices = splitSegments(events)
    expect(slices).toHaveLength(2)
    expect(slices[1]!.summaryWriter).toBeUndefined()
    expect(slices[1]!.anchor).toBe(events[3])
  })

  it('never cuts at session/end-seed (fork-inherited prefix)', () => {
    resetSeq()
    const events = [
      endSeed(),
      systemMessage('sys'),
      userMessage('inherited then continued'),
    ]
    const slices = splitSegments(events)
    expect(slices).toHaveLength(1)
    expect(slices[0]!.events).toHaveLength(3)
  })

  it('ignores compaction/start and compaction/end markers as cut points', () => {
    resetSeq()
    const events = [
      systemMessage('sys'),
      compactionStart(),
      userMessage('inside compaction window'),
      compactionEnd(),
    ]
    const slices = splitSegments(events)
    expect(slices).toHaveLength(1)
  })
})
