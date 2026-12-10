import { describe, expect, it } from 'vitest'
import { createFileReloadGuard, runGuardedFileReload } from './FileSource'

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((next) => { resolve = next })
  return { promise, resolve }
}

type ReloadState = {
  editor: string
  preview: string
  base: string
  notice: 'disk' | 'conflict' | null
}

describe('FileSource guarded reload', () => {
  it('applies a manual reload to editor and preview state when no newer disk update intervenes', async () => {
    const guard = createFileReloadGuard()
    const read = deferred<{ kind: 'text'; text: string; mtimeMs: number }>()
    const state: ReloadState = { editor: 'unsaved draft', preview: 'unsaved draft', base: 'v0', notice: 'disk' }

    const pending = runGuardedFileReload(guard, () => read.promise, (result) => {
      state.base = result.text
      state.editor = result.text
      state.preview = result.text
      state.notice = null
    })
    read.resolve({ kind: 'text', text: 'v1', mtimeMs: 100 })

    expect(await pending).toBe(true)
    expect(state).toEqual({ editor: 'v1', preview: 'v1', base: 'v1', notice: null })
  })

  it('drops a stale reload when a newer disk update arrives before the manual read finishes', async () => {
    const guard = createFileReloadGuard()
    const staleRead = deferred<{ kind: 'text'; text: string; mtimeMs: number }>()
    const state: ReloadState = { editor: 'unsaved draft', preview: 'unsaved draft', base: 'v0', notice: 'disk' }

    const pending = runGuardedFileReload(guard, () => staleRead.promise, (result) => {
      state.base = result.text
      state.editor = result.text
      state.preview = result.text
      state.notice = null
    })

    // Simulate useEffect([disk]) noticing a newer disk revision while the manual read is still in flight.
    guard.bump()
    state.notice = 'disk'

    staleRead.resolve({ kind: 'text', text: 'v1-stale', mtimeMs: 100 })
    expect(await pending).toBe(false)
    expect(state).toEqual({ editor: 'unsaved draft', preview: 'unsaved draft', base: 'v0', notice: 'disk' })
  })

  it('keeps the latest reload when two manual reads resolve out of order', async () => {
    const guard = createFileReloadGuard()
    const first = deferred<string>()
    const second = deferred<string>()
    const applied: string[] = []

    const p1 = runGuardedFileReload(guard, () => first.promise, (text) => applied.push(text))
    const p2 = runGuardedFileReload(guard, () => second.promise, (text) => applied.push(text))

    second.resolve('v2')
    expect(await p2).toBe(true)
    first.resolve('v1-stale')
    expect(await p1).toBe(false)
    expect(applied).toEqual(['v2'])
  })
})
