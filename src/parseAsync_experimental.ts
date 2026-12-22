export { parseAsync_experimental }
export { parseTransformAsync_experimental }
export type { ReviverAsync }

import { types } from './types.js'
import { runAsync, type Resumable } from './utils/runAsync.js'

type ReviverAsync = (
  path: readonly string[],
  value: string,
  parser: (str: string) => Promise<unknown>,
) => ReviverResult | Promise<ReviverResult>
type ReviverResult = { replacement: unknown; resolved?: boolean } | undefined
type Options = {
  reviver?: ReviverAsync
}
type Transform = Resumable<ReviverResult, unknown>

/** Same as `parse()`, but `reviver()` can be async. */
async function parseAsync_experimental(str: string, options: Options = {}): Promise<unknown> {
  const value = JSON.parse(str)
  return parseTransformAsync_experimental(value, options)
}

/** Same as `parseTransform()`, but `reviver()` can be async. */
async function parseTransformAsync_experimental(
  value: unknown,
  options: Options = {},
  path: readonly string[] = [],
): Promise<unknown> {
  return runAsync(transform(value, options, [...path]))
}

function* transform(value: unknown, options: Options, path: string[]): Transform {
  if (typeof value === 'string') {
    return yield* revive(value, options, path)
  }
  // Also matches arrays
  if (typeof value === 'object' && value !== null) {
    const parent = value as Record<string, unknown>
    for (const key of Object.keys(parent)) {
      path.push(key)
      parent[key] = yield* transform(parent[key], options, path)
      path.pop()
    }
  }
  return value
}

function* revive(value: string, options: Options, path: readonly string[]): Transform {
  if (options.reviver) {
    const parser = (str: string) => parseAsync_experimental(str, options)
    let res = options.reviver([...path], value, parser)
    if (res instanceof Promise) res = yield res
    if (res) {
      if (typeof res.replacement !== 'string' || res.resolved) return res.replacement
      value = res.replacement
    }
  }
  return yield* deserialize(value, options)
}

function* deserialize(value: string, options: Options): Transform {
  // All built-in types start with `!`
  if (!value.startsWith('!')) return value
  if (value.startsWith('!Map:')) {
    const entries = yield* transformNested(value.slice('!Map:'.length), options)
    return new Map(entries as [unknown, unknown][])
  }
  if (value.startsWith('!Set:')) {
    const values = yield* transformNested(value.slice('!Set:'.length), options)
    return new Set(values as unknown[])
  }
  // Only `Map` and `Set` use the parser passed to `deserialize()`
  for (const type of types) {
    if (type.match(value)) return type.deserialize(value, JSON.parse)
  }
  return value
}

function transformNested(str: string, options: Options): Transform {
  return transform(JSON.parse(str), options, [])
}
