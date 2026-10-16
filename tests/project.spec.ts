import { describe, expect, it } from 'vitest'
import { projectSegments } from '../src/project.ts'
import { splitSegments } from '../src/split.ts'
import {
  anchorMessage, assistantMessage, compactionSummary, resetSeq, requestHeader,
  systemMessage, toolCall, toolResult, userMessage,
} from './fixtures.ts'

const OPTIONS = { includeInjected: false, sourceSessionId: 'sess-1' }

function project(events: readonly unknown[], options = OPTIONS) {
  const slices = splitSegments(events as never[])
  return projectSegments(slices, options)
}

describe('projectSegments', () => {
  it('projects each role into the contract message shape', () => {
    resetSeq()
    const records = project([
      systemMessage('You are helpful.'),
      userMessage('hi'),
      assistantMessage('hello'),
    ]).map(p => p.record)
    expect(records).toHaveLength(1)
    expect(records[0]!.messages).toEqual([
      { role: 'system', content: 'You are helpful.' },
      { role: 'user', content: 'hi' },
      { role: 'assistant', content: 'hello' },
    ])
  })

  it('merges tool calls into the preceding assistant message as OpenAI tool_calls', () => {
    resetSeq()
    const [record] = project([
      systemMessage('sys'),
      userMessage('run'),
      assistantMessage('calling'),
      toolCall('c1', 'read_file', '{"path":"a.txt"}'),
      toolCall('c2', 'grep', '{"q":"x"}'),
      toolResult('c1', 'file body'),
      toolResult('c2', 'no match', { isError: true }),
    ]).map(p => p.record)
    const messages = record!.messages
    expect(messages).toHaveLength(5)
    expect(messages[2]).toEqual({
      role: 'assistant',
      content: 'calling',
      tool_calls: [
        { id: 'c1', type: 'function', function: { name: 'read_file', arguments: '{"path":"a.txt"}' } },
        { id: 'c2', type: 'function', function: { name: 'grep', arguments: '{"q":"x"}' } },
      ],
    })
    expect(messages[3]).toEqual({ role: 'tool', tool_call_id: 'c1', content: 'file body' })
    expect(messages[4]).toEqual({ role: 'tool', tool_call_id: 'c2', content: 'no match', isError: true })
  })

  it('carries raw argument strings through verbatim', () => {
    resetSeq()
    const raw = '{"a":1, "b":[1,2]}'
    const [record] = project([
      assistantMessage('go'),
      toolCall('c1', 't', raw),
    ]).map(p => p.record)
    expect(record!.messages[0]!.tool_calls![0]!.function.arguments).toBe(raw)
  })

  it('projects image and file blocks as placeholder text, never base64', () => {
    resetSeq()
    const [record] = project([
      userMessage('', { blocks: [
        { type: 'text', text: 'look' },
        { type: 'image', attachment: { attachmentId: 'att-1', mediaType: 'image/png', bytes: 3, width: 2, height: 2, name: 'cat.png' } },
        { type: 'image', attachment: { attachmentId: 'att-2', mediaType: 'image/png', bytes: 3, width: 2, height: 2 } },
        { type: 'file', attachment: { attachmentId: 'sha256:x', name: 'data.csv', bytes: 9 } },
      ] }),
    ]).map(p => p.record)
    expect(record!.messages[0]!.content).toBe('look\n[image: cat.png]\n[image: att-2]\n[file: data.csv]')
  })

  it('drops harness-injected user messages unless includeInjected is set', () => {
    resetSeq()
    const events = [
      systemMessage('sys'),
      userMessage('real question'),
      userMessage('cron woke up', { kind: 'schedule' }),
      userMessage('AGENTS.md content', { kind: 'workspace-context' }),
    ]
    const dropped = project(events).map(p => p.record)[0]!
    expect(dropped.messages.map(m => m.content)).toEqual(['sys', 'real question'])
    const kept = project(events, { ...OPTIONS, includeInjected: true }).map(p => p.record)[0]!
    expect(kept.messages.map(m => m.content)).toEqual(['sys', 'real question', 'cron woke up', 'AGENTS.md content'])
  })

  it('collects reasoning blocks into the assistant reasoning field', () => {
    resetSeq()
    const [record] = project([
      assistantMessage('answer', { reasoning: 'step 1' }),
    ]).map(p => p.record)
    expect(record!.messages[0]).toEqual({ role: 'assistant', content: 'answer', reasoning: 'step 1' })
  })

  it('opens post-compaction parts with the system snapshot then the replacement summary', () => {
    resetSeq()
    const records = project([
      systemMessage('sys prompt'),
      userMessage('task'),
      assistantMessage('work'),
      compactionSummary({ provider: 'prov', model: 'sum-model' }),
      anchorMessage('[compact] summary of the work', 1, 3),
      userMessage('continue'),
      assistantMessage('more'),
    ]).map(p => p.record)
    expect(records).toHaveLength(2)
    const second = records[1]!
    expect(second.messages[0]).toEqual({ role: 'system', content: 'sys prompt' })
    expect(second.messages[1]).toEqual({ role: 'user', content: '[compact] summary of the work' })
    expect(second.messages[2]).toEqual({ role: 'user', content: 'continue' })
    expect(second.session_id).toBe('sess-1-p2')
    expect(second.metadata.part_index).toBe(2)
    expect(second.metadata.total_parts).toBe(2)
    expect(second.metadata.source_session_id).toBe('sess-1')
    expect(second.metadata.compaction).toEqual({ provider: 'prov', model: 'sum-model' })
    expect(records[0]!.session_id).toBe('sess-1')
  })

  it('keeps the replacement anchor even with includeInjected disabled', () => {
    resetSeq()
    const events = [
      userMessage('task'),
      compactionSummary({ provider: 'p', model: 'm' }),
      anchorMessage('the summary', 0, 0),
    ]
    const [record] = project(events).map(p => p.record)
    const second = record === undefined ? undefined : project(events).map(p => p.record)[1]!
    expect(second.messages[0]!.content).toBe('the summary')
  })

  it('merges tool definitions from request headers, last seen wins by name', () => {
    resetSeq()
    const records = project([
      requestHeader('m-1', { provider: 'p', tools: [{ name: 'read' }, { name: 'grep' }] }),
      userMessage('go'),
      requestHeader('m-2', { provider: 'p', tools: [{ name: 'grep', description: 'grep v2' }, { name: 'write' }] }),
    ]).map(p => p.record)
    const tools = records[0]!.tools.map(tool => tool.name)
    expect(tools).toEqual(['read', 'grep', 'write'])
    expect(records[0]!.tools.find(tool => tool.name === 'grep')!.description).toBe('grep v2')
    expect(records[0]!.model).toBe('m-2')
    expect(records[0]!.metadata.provider).toBe('p')
    expect(records[0]!.metadata.models).toEqual(['m-1', 'm-2'])
  })

  it('lets a header-less part inherit the previous part config and tools', () => {
    resetSeq()
    const records = project([
      requestHeader('m-1', { provider: 'p1', tools: [{ name: 'read' }] }),
      userMessage('go'),
      assistantMessage('ok'),
      compactionSummary({ provider: 'p', model: 'm' }),
      anchorMessage('summary only', 1, 3),
    ]).map(p => p.record)
    const second = records[1]!
    expect(second.model).toBe('m-1')
    expect(second.metadata.provider).toBe('p1')
    expect(second.tools.map(tool => tool.name)).toEqual(['read'])
    expect(second.metadata.models).toEqual([])
  })

  it('accumulates usage across the segment assistant messages', () => {
    resetSeq()
    const [record] = project([
      assistantMessage('a', { usage: { inputTokens: 10, outputTokens: 5 } }),
      assistantMessage('b', { usage: { inputTokens: 7, outputTokens: 3 } }),
      assistantMessage('c'),
    ]).map(p => p.record)
    expect(record!.metadata.usage).toEqual({ inputTokens: 17, outputTokens: 8, totalTokens: 0, modelCalls: 2 })
  })

  it('emits an empty content string for interrupted assistant prefixes', () => {
    resetSeq()
    const [record] = project([
      assistantMessage('', { interrupted: true }),
    ]).map(p => p.record)
    expect(record!.messages).toEqual([{ role: 'assistant', content: '' }])
  })
})
