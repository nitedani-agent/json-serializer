export { stringifyAsync_experimental }
export { isJsonSerializerError }
export type { ReplacerAsync }

import { types } from './types.js'
import type { Iterable, Path } from './utils/addPathToReplacer.js'
import { escapeHtmlScript, type HtmlScriptSafe } from './utils/escapeHtmlScript.js'
import { genErr, isJsonSerializerError } from './utils/genErr.js'
import { isCallable } from './utils/isCallable.js'
import { isObject } from './utils/isObject.js'
import { isReactElement } from './utils/isReactElement.js'
import { runAsync, type Resumable } from './utils/runAsync.js'

type ReplacerAsync = (
  this: Iterable,
  key: string,
  value: unknown,
  serializer: (value: unknown) => Promise<string>,
) => ReplacerResult | Promise<ReplacerResult>
type ReplacerResult = { replacement: unknown; resolved?: boolean } | undefined
type Options = {
  forbidReactElements?: boolean
  space?: number
  valueName?: string
  sortObjectKeys?: boolean
  replacer?: ReplacerAsync
  /**
   * Same as the `htmlScriptSafe` option of `stringify()`.
   *
   * @default true
   */
  htmlScriptSafe?: HtmlScriptSafe
}
type Serialize = Resumable<ReplacerResult, string>

const typesReversed = types.slice().reverse()

/** Same as `stringify()`, but `replacer()` can be async. */
async function stringifyAsync_experimental(value: unknown, options: Options = {}): Promise<string> {
  const { htmlScriptSafe = true } = options
  const serialized = await runAsync(serialize(value, options))
  return escapeHtmlScript(serialized, htmlScriptSafe)
}

function serialize(root: unknown, options: Options): Serialize {
  const { forbidReactElements, space = 0, valueName, sortObjectKeys, replacer } = options
  // Same clamping as `JSON.stringify()`
  const indent = ' '.repeat(Math.max(0, Math.min(10, space)))
  let colon = ':'
  if (indent) colon = ': '

  let path: Path = []
  const ancestors = new Set<unknown>()

  return serializeProp({ '': root }, '', root)

  function serializer(val: unknown): Promise<string> {
    return runAsync(serialize(val, options))
  }

  function* serializeProp(holder: object, key: string, value: unknown): Serialize {
    let isResolved = false

    let ret = replacer?.call(holder as Iterable, key, value, serializer)
    if (ret instanceof Promise) ret = yield ret
    if (ret) {
      value = ret.replacement
      isResolved = ret.resolved !== false
    }

    if (!isResolved) {
      assertSerializable(value)
      if (value instanceof Map) {
        const entries = yield* serializeNested(value)
        return JSON.stringify('!Map:' + entries)
      }
      if (value instanceof Set) {
        const values = yield* serializeNested(value)
        return JSON.stringify('!Set:' + values)
      }
      // Only `Map` and `Set` use the serializer passed to `serialize()`
      for (const type of typesReversed) {
        if (Boolean(type.is(value))) return JSON.stringify(type.serialize(value, JSON.stringify))
      }
    }

    if (Array.isArray(value)) return yield* serializeArray(value)
    if (isObject(value)) return yield* serializeObject(value, sortObjectKeys && !isResolved)
    return JSON.stringify(value)
  }

  function* serializeNested(value: Map<unknown, unknown> | Set<unknown>): Serialize {
    enter(value)
    const items = [...value]
    const pathOuter = path
    path = []
    const serialized = yield* serializeProp({ '': items }, '', items)
    path = pathOuter
    leave(value)
    return serialized
  }

  function* serializeArray(array: unknown[]): Serialize {
    enter(array)
    const items: string[] = []
    for (let i = 0; i < array.length; i++) {
      path.push(i)
      const item = yield* serializeProp(array, String(i), array[i])
      path.pop()
      // Despite its type, `JSON.stringify()` returns `undefined` for values such as `undefined`
      items.push(item ?? 'null')
    }
    leave(array)
    return wrap('[', items, ']')
  }

  function* serializeObject(object: Iterable, sortKeys?: boolean): Serialize {
    enter(object)
    let holder = object
    if (sortKeys) holder = copySorted(object)
    const items: string[] = []
    for (const key of Object.keys(holder)) {
      path.push(key)
      const item = yield* serializeProp(holder, key, holder[key])
      path.pop()
      if (item !== undefined) items.push(JSON.stringify(key) + colon + item)
    }
    leave(object)
    return wrap('{', items, '}')
  }

  function wrap(open: string, items: string[], close: string): string {
    if (!indent || items.length === 0) return open + items.join(',') + close
    const newline = '\n' + indent.repeat(path.length)
    const separator = ',' + newline + indent
    return open + newline + indent + items.join(separator) + newline + close
  }

  function assertSerializable(value: unknown): void {
    if (forbidReactElements && isReactElement(value)) {
      throw genErr({
        value,
        valueType: 'React element',
        path,
        rootValueName: valueName,
      })
    }

    if (isCallable(value)) {
      let functionName: string | undefined
      if (path.length === 0) functionName = value.name
      throw genErr({
        value,
        valueType: 'function',
        path,
        rootValueName: valueName,
        problematicValueName: functionName,
      })
    }
  }

  function enter(value: unknown): void {
    if (ancestors.has(value)) throw new TypeError('Converting circular structure to JSON')
    ancestors.add(value)
  }

  function leave(value: unknown): void {
    ancestors.delete(value)
  }
}

function copySorted(object: Iterable): Iterable {
  // Without a prototype, `__proto__` is a regular key
  const copy: Iterable = Object.create(null)
  for (const key of Object.keys(object).sort()) {
    copy[key] = object[key]
  }
  return copy
}
