/**
 * /export-session: export the current session as Agent-Trajectory
 * supplier-format JSONL trajectories, split at compaction boundaries.
 *
 * @module
 */

import type { Context } from '@deepseek-ai/cordis'
import type { CommandResult } from '@deepseek-ai/dsh-commands'
// Side-effect type imports: surface the services' Context declarations.
import type { SessionId } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-session-persistence'
import Schema from '@deepseek-ai/schemastery'
import { projectSegments } from './project.ts'
import { readSessionEvents } from './read-session.ts'
import { splitSegments } from './split.ts'
import { computeStats } from './stats.ts'
import type { ExportSessionConfig } from './types.ts'
import { writeExports } from './write.ts'

export type { ExportSessionConfig } from './types.ts'

export const name = 'export-session-plugin'
export const inject = ['commands']

/** Default whitelist from the supplier contract; statistics hint only. */
export const DEFAULT_ALLOWED_MODELS: readonly string[] = [
  'gpt-5.5', 'gpt-5.6sol', 'claude-sonnet-5', 'claude-opus-4.6',
  'deepseek-v4-pro', 'glm5.3', 'k3',
]

/** Validated output shape of {@link Config} (defaults applied). */
export interface Config extends ExportSessionConfig {}

/** Schemastery schema: validated Config fields with the bundle row's runtime defaults. */
export const Config = Schema.object({
  includeInjected: Schema.boolean().default(false),
  outputDir: Schema.string().default(''),
  allowedModels: Schema.array(String).default([...DEFAULT_ALLOWED_MODELS]),
}) as unknown as Schema<Config>

/**
 * Register the /export-session host command.
 *
 * @param ctx - Host context carrying the human-command registry.
 * @param config - resolved export configuration.
 */
export function apply(ctx: Context, config: Config): void {
  ctx.effect(() => ctx.commands.register({
    name: 'export-session',
    description: 'Export this session as Agent-Trajectory supplier JSONL (compaction-split trajectories + stats summary)',
    handler: invocation => exportCurrentSession(
      ctx,
      config,
      invocation.agent.session.id,
      invocation.rawInput.trim(),
      invocation.signal,
    ),
  }), 'export-session-plugin: command')
}

/**
 * Run the export pipeline for one session: read → split → project → stats →
 * write, honoring the cancellation signal and failing loud with a readable
 * error result.
 *
 * @param ctx - Host context providing the persistence services.
 * @param config - resolved export configuration.
 * @param sessionId - the session to export.
 * @param rawOutDir - the command argument directory, when given.
 * @param signal - the dispatching UI request's cancellation signal.
 * @returns the command result with file paths and per-segment metrics.
 */
async function exportCurrentSession(
  ctx: Context,
  config: Config,
  sessionId: SessionId,
  rawOutDir: string,
  signal: AbortSignal,
): Promise<CommandResult> {
  try {
    const persistence = ctx.get('sessionPersistence')
    if (persistence === undefined) {
      return { kind: 'error', text: 'export-session unavailable: the session-persistence service is not mounted' }
    }
    const sessions = ctx.get('sessions')
    const read = await readSessionEvents(
      { sessions, sessionPersistence: persistence },
      sessionId,
      signal,
    )
    if (read === undefined) {
      return { kind: 'error', text: `export-session: session "${sessionId}" has no stored log` }
    }
    const outDir = rawOutDir !== ''
      ? rawOutDir
      : config.outputDir !== '' ? config.outputDir : read.header.cwd ?? process.cwd()
    const slices = splitSegments(read.events)
    const projections = projectSegments(slices, {
      includeInjected: config.includeInjected,
      sourceSessionId: sessionId,
    })
    const summary = computeStats(projections, config.allowedModels, sessionId)
    const written = await writeExports(outDir, sessionId, projections.map(p => p.record), summary)
    return { kind: 'success', text: renderSuccess(sessionId, written.jsonlPath, written.summaryPath, summary) }
  } catch (error) {
    if (signal.aborted) throw error
    return {
      kind: 'error',
      text: `export-session failed: ${error instanceof Error ? error.message : String(error)}`,
    }
  }
}

/**
 * Render the success text: file paths, per-segment metrics, and a packaging
 * hint.
 *
 * @param sessionId - the exported session id.
 * @param jsonlPath - absolute JSONL path.
 * @param summaryPath - absolute summary path.
 * @param summary - computed statistics.
 * @returns the command success text.
 */
function renderSuccess(
  sessionId: string,
  jsonlPath: string,
  summaryPath: string,
  summary: ReturnType<typeof computeStats>,
): string {
  const lines = [
    `Exported ${summary.trajectoryCount} trajectory(ies) from session ${sessionId}:`,
    `  JSONL:  ${jsonlPath}`,
    ...summary.segments.map(segment => `  part ${segment.partIndex}: ${segment.messageCount} messages, ${segment.humanUserTurns} human turns, ${segment.toolCalls} tool calls (${segment.pairedToolResults} paired), model ${segment.models[0] ?? 'n/a'}${segment.offListModels.length === 0 ? '' : ` [off-list: ${segment.offListModels.join(', ')}]`}`),
    `  Summary: ${summaryPath}`,
    `Package for delivery: tar -czf export-${sessionId}.tar.gz -C <dir> export-${sessionId}.jsonl export-${sessionId}.summary.json`,
  ]
  return lines.join('\n')
}
