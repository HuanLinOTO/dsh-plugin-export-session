import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import * as plugin from '../src/index.ts'
import { apply } from '../src/index.ts'
import {
  anchorMessage, assistantMessage, compactionSummary, resetSeq, requestHeader,
  systemMessage, toolCall, toolResult, userMessage,
} from './fixtures.ts'

interface RegisteredCommand {
  readonly name: string
  readonly description: string
  readonly handler: (invocation: Invocation) => Promise<{ kind: string; text?: string }>
}

interface Invocation {
  readonly agent: { readonly session: { readonly id: string } }
  readonly rawInput: string
  readonly signal: AbortSignal
}

interface MockServices {
  sessions?: unknown
  sessionPersistence?: unknown
}

function makeCtx(services: MockServices = {}) {
  const registrations: RegisteredCommand[] = []
  const ctx = {
    commands: {
      register(definition: RegisteredCommand): () => Promise<void> {
        registrations.push(definition)
        return async () => {}
      },
    },
    effect(execute: () => unknown): unknown {
      return execute()
    },
    get(service: string): unknown {
      return (services as Record<string, unknown>)[service]
    },
  }
  return { ctx, registrations }
}

function makePersistence(events: readonly unknown[], header: Record<string, unknown> | undefined) {
  const openSignals: (AbortSignal | undefined)[] = []
  return {
    openSignals,
    persistence: {
      async open(_id: string, _access: 'read', options?: { signal?: AbortSignal }) {
        openSignals.push(options?.signal)
        if (header === undefined) {
          const error = new Error('session not found')
          error.name = 'SessionPersistenceNotFoundError'
          throw error
        }
        return {
          header,
          async read(): Promise<{ events: readonly unknown[] }> {
            return { events }
          },
          async close(): Promise<void> {},
        }
      },
    },
  }
}

const CONFIG = {
  includeInjected: false,
  outputDir: '',
  allowedModels: ['model-x'],
}

function fullLog(): unknown[] {
  resetSeq()
  return [
    systemMessage('sys prompt'),
    requestHeader('model-x', { provider: 'p', tools: [{ name: 'read' }] }),
    userMessage('do the task'),
    assistantMessage('working'),
    toolCall('c1', 'read', '{}'),
    toolResult('c1', 'file text'),
    compactionSummary({ provider: 'p', model: 'sum-model' }),
    anchorMessage('summary of work', 1, 5),
    userMessage('continue'),
    assistantMessage('done'),
  ]
}

const HEADER = { id: 'sess-42', cwd: undefined, isSeeded: false }

function invocation(overrides: Partial<Invocation> = {}): Invocation {
  return {
    agent: { session: { id: 'sess-42' } },
    rawInput: '',
    signal: new AbortController().signal,
    ...overrides,
  }
}

async function runHandler(
  log: unknown[],
  rawInput: string,
  config: Record<string, unknown> = CONFIG,
  header: Record<string, unknown> | null = HEADER,
): Promise<{ result: { kind: string; text?: string }; registrations: RegisteredCommand[] }> {
  const { persistence } = makePersistence(log, header === null ? undefined : header)
  const { ctx, registrations } = makeCtx({ sessionPersistence: persistence })
  apply(ctx as Context, config as never)
  const command = registrations[0]!
  const result = await command.handler(invocation({ rawInput }))
  return { result, registrations }
}

describe('plugin registration', () => {
  it('exports the function-plugin shape without a default export', () => {
    expect(plugin.name).toBe('export-session-plugin')
    expect(plugin.inject).toEqual(['commands'])
    expect('default' in plugin).toBe(false)
    expect(plugin.Config).toBeDefined()
  })

  it('registers the /export-session command', () => {
    const { ctx, registrations } = makeCtx()
    apply(ctx as Context, CONFIG)
    expect(registrations).toHaveLength(1)
    expect(registrations[0]!.name).toBe('export-session')
    expect(registrations[0]!.description).toContain('Agent-Trajectory')
  })

  it('runs the full pipeline and writes parseable JSONL plus a summary', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'export-session-'))
    const { result } = await runHandler(fullLog(), dir)
    expect(result.kind).toBe('success')
    expect(result.text).toContain('Exported 2 trajectory(ies)')

    const jsonl = await readFile(join(dir, 'export-sess-42.jsonl'), 'utf8')
    const lines = jsonl.trim().split('\n')
    expect(lines).toHaveLength(2)
    const records = lines.map(line => JSON.parse(line) as { session_id: string; messages: unknown[] })
    expect(records[0]!.session_id).toBe('sess-42')
    expect(records[1]!.session_id).toBe('sess-42-p2')
    expect(records[0]!.messages[0]).toEqual({ role: 'system', content: 'sys prompt' })
    expect(records[1]!.messages[0]).toEqual({ role: 'system', content: 'sys prompt' })
    expect(records[1]!.messages[1]).toEqual({ role: 'user', content: 'summary of work' })

    const summary = JSON.parse(await readFile(join(dir, 'export-sess-42.summary.json'), 'utf8')) as {
      trajectoryCount: number
      totals: { toolCalls: number }
    }
    expect(summary.trajectoryCount).toBe(2)
    expect(summary.totals.toolCalls).toBe(1)
  })

  it('prefers rawInput, then config.outputDir, then the session cwd', async () => {
    const dirA = await mkdtemp(join(tmpdir(), 'a-'))
    const dirB = await mkdtemp(join(tmpdir(), 'b-'))
    const dirC = await mkdtemp(join(tmpdir(), 'c-'))

    const raw = await runHandler(fullLog(), dirA)
    expect(raw.result.kind).toBe('success')

    const configured = await runHandler(fullLog(), '', { ...CONFIG, outputDir: dirB })
    expect(configured.result.kind).toBe('success')

    const cwdHeader = { ...HEADER, cwd: dirC }
    const fallback = await runHandler(fullLog(), '', CONFIG, cwdHeader)
    expect(fallback.result.kind).toBe('success')

    for (const dir of [dirA, dirB, dirC]) {
      const summary = JSON.parse(await readFile(join(dir, 'export-sess-42.summary.json'), 'utf8')) as { trajectoryCount: number }
      expect(summary.trajectoryCount).toBe(2)
    }
  })

  it('fails with an error result when the session has no stored log', async () => {
    const { result } = await runHandler([], '', CONFIG, null)
    expect(result.kind).toBe('error')
    expect(result.text).toContain('no stored log')
  })

  it('fails loud when the persistence service is missing', async () => {
    const { ctx, registrations } = makeCtx({})
    apply(ctx as Context, CONFIG)
    const result = await registrations[0]!.handler(invocation())
    expect(result.kind).toBe('error')
    expect(result.text).toContain('session-persistence service is not mounted')
  })

  it('forwards the invocation signal to the persistence open', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'sig-'))
    const mock = makePersistence(fullLog(), HEADER)
    const { ctx, registrations } = makeCtx({ sessionPersistence: mock.persistence })
    apply(ctx as Context, CONFIG)
    const signal = new AbortController().signal
    await registrations[0]!.handler(invocation({ rawInput: dir, signal }))
    expect(mock.openSignals).toEqual([signal])
  })

  it('honors includeInjected from config', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'inj-'))
    resetSeq()
    const log = [
      systemMessage('sys'),
      userMessage('real'),
      userMessage('injected note', { kind: 'plugin' }),
    ]
    const dropped = await runHandler(log, dir)
    expect(dropped.result.kind).toBe('success')
    const droppedRecords = (await readFile(join(dir, 'export-sess-42.jsonl'), 'utf8'))
      .trim().split('\n').map(line => JSON.parse(line) as { messages: { role: string }[] })
    expect(droppedRecords[0]!.messages).toHaveLength(2)

    const kept = await runHandler(log, dir, { ...CONFIG, includeInjected: true })
    expect(kept.result.kind).toBe('success')
    const keptRecords = (await readFile(join(dir, 'export-sess-42.jsonl'), 'utf8'))
      .trim().split('\n').map(line => JSON.parse(line) as { messages: { role: string }[] })
    expect(keptRecords[0]!.messages).toHaveLength(3)
  })
})
