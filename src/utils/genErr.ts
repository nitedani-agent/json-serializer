export { genErr }
export { isJsonSerializerError }

import { isObject } from './isObject.js'
import type { Path } from './addPathToReplacer.js'

function genErr({
  value,
  valueType,
  path,
  rootValueName,
  problematicValueName,
}: {
  value: unknown
  valueType: ValueType
  path: Path
  rootValueName?: string
  problematicValueName?: string
}) {
  const subjectName = getSubjectName({ path, rootValueName, problematicValueName })
  const messageCore = `cannot serialize ${subjectName} because it's a ${valueType}` as const
  const err = new Error(`[@brillout/json-serializer](https://github.com/brillout/json-serializer) ${messageCore}.`)
  const pathString = getPathString(path, true)
  const errAddendum: ErrAddendum & { [stamp]: true } = {
    [stamp]: true,
    messageCore,
    value,
    path,
    pathString,
    subjectName,
  }
  Object.assign(err, errAddendum)
  return err
}
type ErrAddendum = {
  messageCore:
    | `cannot serialize ${string} because it's a function`
    | `cannot serialize ${string} because it's a React element`
  value: unknown
  path: Path
  pathString: string
  subjectName: string
}
const stamp = '_isJsonSerializerError'
function isJsonSerializerError(thing: unknown): thing is Error & ErrAddendum {
  return isObject(thing) && thing[stamp] === true
}
type ValueType = 'React element' | 'function'
function getSubjectName({
  path,
  rootValueName,
  problematicValueName,
}: {
  path: Path
  rootValueName?: string
  problematicValueName?: string
}) {
  const pathString = getPathString(path, !rootValueName)
  let subjectName: string
  if (!pathString) {
    subjectName = rootValueName || problematicValueName || 'value'
  } else {
    if (problematicValueName) {
      subjectName = problematicValueName + ' at '
    } else {
      subjectName = ''
    }
    subjectName = subjectName + (rootValueName || '') + pathString
  }
  return subjectName
}

function getPathString(path: Path, canBeFirstKey: boolean): string {
  const pathString = path
    .map((key, i) => {
      if (typeof key === 'number') {
        return `[${key}]`
      }
      if (i === 0 && canBeFirstKey && isKeyDotNotationCompatible(key)) {
        return key
      }
      return getPropAccessNotation(key)
    })
    .join('')
  return pathString
}
function getPropAccessNotation(key: unknown): `.${string}` | `[${string}]` {
  if (typeof key === 'string' && isKeyDotNotationCompatible(key)) {
    return `.${key}`
  }
  return `[${JSON.stringify(key)}]`
}
function isKeyDotNotationCompatible(key: string): boolean {
  return /^[a-z0-9\$_]+$/i.test(key)
}
