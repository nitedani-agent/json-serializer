export { stringify }
export { isJsonSerializerError }
export type { Replacer }

import { types } from './types.js'
import { isReactElement } from './utils/isReactElement.js'
import { isCallable } from './utils/isCallable.js'
import { isObject } from './utils/isObject.js'
import { genErr, isJsonSerializerError } from './utils/genErr.js'
import { escapeHtmlScript, type HtmlScriptSafe } from './utils/escapeHtmlScript.js'
import { addPathToReplacer, type Iterable, type Path } from './utils/addPathToReplacer.js'

type Replacer = (
  this: Iterable,
  key: string,
  value: unknown,
  serializer: (value: unknown) => string,
) => { replacement: unknown; resolved?: boolean } | undefined

function stringify(
  value: unknown,
  {
    forbidReactElements,
    space,
    valueName,
    sortObjectKeys,
    replacer: replacerUserProvided,
    htmlScriptSafe = true,
  }: {
    forbidReactElements?: boolean
    space?: number
    valueName?: string
    sortObjectKeys?: boolean
    // https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/JSON/stringify#replacer
    // Used by Vike: https://github.com/vikejs/vike/blob/b4ba6b70e6bdc2e1f460c0d2e4c3faae5d0a733c/vike/node/plugin/plugins/importUserCode/v1-design/getConfigValuesSerialized.ts#L78
    replacer?: Replacer
    /**
     * Make the JSON safe to embed inside an HTML `<script>` — MUST ALSO BE USED for `<script type="application/json">`.
     *
     * Escape:
     * - `<` so that a value containing `</script>` can't break out of the `<script>` tag (XSS safety)
     * - `/` to prevent Google from crawling URLs inside JSON inlined in HTML
     *
     * See also:
     * - https://github.com/brillout/json-serializer/pull/19
     * - https://github.com/vikejs/vike/pull/2603
     *
     * @default true
     */
    htmlScriptSafe?: HtmlScriptSafe
  } = {},
): string {
  // The only error `JSON.stringify()` can throw is `TypeError "cyclic object value"`.
  // - https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/JSON/stringify#exceptions
  // - This means we have total of 3 possible errors while serializing:
  //    - Cyclic references
  //    - Functions
  //    - React elements
  const serializer = (val: unknown) => JSON.stringify(val, addPathToReplacer(replacer), space)

  const serialized = serializer(value)
  return escapeHtmlScript(serialized, htmlScriptSafe)

  function replacer(this: Iterable, key: string, _valueAfterNativeJsonStringify: unknown, path: Path) {
    const valueOriginal = this[key]
    let value = valueOriginal

    {
      const ret = replacerUserProvided?.call(this, key, valueOriginal, serializer)
      if (ret) {
        value = ret.replacement
        if (ret.resolved !== false) return value
      }
    }

    if (forbidReactElements && isReactElement(value)) {
      throw genErr({
        value,
        valueType: 'React element',
        path,
        rootValueName: valueName,
      })
    }

    if (isCallable(value)) {
      const functionName = value.name
      throw genErr({
        value,
        valueType: 'function',
        path,
        rootValueName: valueName,
        problematicValueName: path.length === 0 ? functionName : undefined,
      })
    }

    for (const { is, serialize } of types.slice().reverse()) {
      if (is(value) as any) {
        //@ts-ignore
        return serialize(value, serializer)
      }
    }

    if (sortObjectKeys && isObject(value)) {
      const copy: Record<string, unknown> = {}
      Object.keys(value)
        .sort()
        .forEach((key) => {
          copy[key] = (value as Record<string, unknown>)[key]
        })
      value = copy
    }

    return value
  }
}
