/**
 * Compaction-boundary segmentation of a session event log.
 *
 * @module
 */

// Side-effect type import: merges the compaction/* events into SessionEventMap.
import type {} from '@deepseek-ai/dsh-compaction/types'
import type { SessionEvent } from '@deepseek-ai/dsh-session'
import type { CompactionWriter, EventSlice } from './types.ts'

/** One located compaction cut: the replacement anchor and its summary writer. */
interface CutAnchor {
  readonly index: number
  readonly event: SessionEvent<'user/message'>
  readonly writer: CompactionWriter | undefined
}

/**
 * Whether a user/message event is a compaction replacement: surface events
 * carry `surfaceOp`, and a replace operation shadows the compacted range.
 *
 * @param event - any session event.
 * @returns whether the event is the replacement user/message of a compaction.
 */
function isReplacementAnchor(event: SessionEvent): event is SessionEvent<'user/message'> {
  return event.type === 'user/message'
    && typeof event.surfaceOp === 'object'
    && event.surfaceOp.op === 'replace'
}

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
export function splitSegments(events: readonly SessionEvent[]): EventSlice[] {
  const anchors: CutAnchor[] = []
  let pendingWriter: CompactionWriter | undefined | null = null
  for (let i = 0; i < events.length; i += 1) {
    const event = events[i]!
    if (event.type === 'compaction/summary') {
      pendingWriter = { provider: event.data.provider, model: event.data.model }
    } else if (event.type === 'compaction/prune') {
      pendingWriter = undefined
    } else if (pendingWriter !== null && event.type === 'user/message') {
      if (isReplacementAnchor(event)) {
        anchors.push({ index: i, event, writer: pendingWriter })
      }
      pendingWriter = null
    }
  }

  const slices: EventSlice[] = []
  let start = 0
  for (const anchor of anchors) {
    slices.push({ partIndex: slices.length + 1, events: events.slice(start, anchor.index) })
    start = anchor.index
  }
  const last = anchors.length === 0 ? undefined : anchors[anchors.length - 1]!
  slices.push({
    partIndex: slices.length + 1,
    events: events.slice(start),
    ...last === undefined ? {} : { anchor: last.event },
    ...last?.writer === undefined ? {} : { summaryWriter: last.writer },
  })
  return slices
}
