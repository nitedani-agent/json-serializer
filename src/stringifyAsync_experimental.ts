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

// Bounds recursive async serializer() calls, since await unwinds the JS call stack
const MAX_SERIALIZER_DEPTH = 100

/** Same as `stringify()`, but `replacer()` can be async. */
async function stringifyAsync_experimental(value: unknown, options: Options = {}): Promise<string> {
  const { htmlScriptSafe = true } = options
  const serialized = await runAsync(serialize(value, options))
  return escapeHtmlScript(serialized, htmlScriptSafe)
}

function serialize(root: unknown, options: Options, depth = 0): Serialize {
  const { forbidReactElements, space = 0, valueName, sortObjectKeys, replacer } = options
  // Same clamping as `JSON.stringify()`
  const indent = ' '.repeat(Math.max(0, Math.min(10, space)))
  let colon = ':'
  if (indent) colon = ': '

  let path: Path = []
  const ancestors = new Set<unknown>()

  return serializeProp({ '': root }, '', root)

  async function serializer(val: unknown): Promise<string> {
    if (depth >= MAX_SERIALIZER_DEPTH) throw new TypeError('Converting circular structure to JSON')
    return runAsync(serialize(val, options, depth + 1))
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
      for (const type of typesReversed) {
        if (!type.is(value)) continue
        if (type.nested) {
          const inner = yield* serializeNested(value, type.nested.to(value))
          return JSON.stringify(type.nested.prefix + inner)
        }
        return JSON.stringify(type.serialize(value))
      }
    }

    if (Array.isArray(value)) return yield* serializeArray(value)
    if (isObject(value)) return yield* serializeObject(value, sortObjectKeys && !isResolved)
    return JSON.stringify(value)
  }

  function* serializeNested(owner: unknown, items: unknown): Serialize {
    enter(owner)
    const pathOuter = path
    path = []
    const serialized = yield* serializeProp({ '': items }, '', items)
    path = pathOuter
    leave(owner)
    return serialized
  }

  function* serializeArray(array: unknown[]): Serialize {
    enter(array)
    const items: string[] = []
    for (let i = 0; i < array.length; i++) {
      path.push(i)
      const item = yield* serializeProp(array, String(i), array[i])
      path.pop()
      // Omitted array elements (e.g. a Symbol or `replacement: undefined`) serialize as null in JSON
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
  const keys = Object.keys(object).sort()
  return Object.fromEntries(keys.map((key) => [key, object[key]]))
}
