/**
 * Session event-log reading through the persistence service.
 *
 * @module
 */

import type { SessionEvent, SessionHeader, SessionId } from '@deepseek-ai/dsh-session'

/** Structural view of the live-session store: only get + flush are needed. */
export interface SessionFlushStore {
  get(id: SessionId): { readonly header: SessionHeader } | undefined
  flush(session: { readonly header: SessionHeader }): Promise<boolean | void>
}

/** Structural view of one read handle: header, full read, close. */
export interface SessionReadHandle {
  readonly header: SessionHeader
  read(offset?: number, length?: number, options?: { readonly signal?: AbortSignal }): Promise<{ readonly events: readonly SessionEvent[] }>
  close(): Promise<void>
}

/** Structural view of the persistence service's read path. */
export interface SessionReadPersistence {
  open(id: SessionId, access: 'read', options?: { readonly signal?: AbortSignal }): Promise<SessionReadHandle>
}

/** Services {@link readSessionEvents} needs; the live store is optional. */
export interface ReadSessionDeps {
  readonly sessions: SessionFlushStore | undefined
  readonly sessionPersistence: SessionReadPersistence
}

/** One session's stored header plus its complete committed event log. */
export interface ReadSessionResult {
  readonly header: SessionHeader
  readonly events: readonly SessionEvent[]
}

/** Stable error name for "the requested session has no stored log". */
const NOT_FOUND_NAME = 'SessionPersistenceNotFoundError'

/**
 * Read one session's complete committed event log: flush the live session
 * first (so the read observes the newest durable prefix), then open a read
 * handle and read everything. The persistence contract guarantees a
 * contiguous, never-torn tail.
 *
 * @param deps - service dependencies.
 * @param id - the session to read.
 * @param signal - optional cancellation forwarded to flush/open/read.
 * @returns header + events, or undefined when the session has no stored log.
 */
export async function readSessionEvents(
  deps: ReadSessionDeps,
  id: SessionId,
  signal?: AbortSignal,
): Promise<ReadSessionResult | undefined> {
  signal?.throwIfAborted()
  const sessions = deps.sessions
  if (sessions !== undefined) {
    const live = sessions.get(id)
    if (live !== undefined) {
      await sessions.flush(live)
      signal?.throwIfAborted()
    }
  }
  const options = signal === undefined ? undefined : { signal }
  let handle: SessionReadHandle
  try {
    handle = await deps.sessionPersistence.open(id, 'read', options)
  } catch (error) {
    if (error instanceof Error && error.name === NOT_FOUND_NAME) return undefined
    throw error
  }
  try {
    const { events } = await handle.read(0, undefined, options)
    signal?.throwIfAborted()
    return { header: handle.header, events }
  } finally {
    await handle.close()
  }
}
