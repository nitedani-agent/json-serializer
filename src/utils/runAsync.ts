export { runAsync }
export type { Resumable }

type Resumable<Value, Result> = Generator<Promise<Value>, Result, Value>

// A recursive async function creates a Promise per call, whereas a recursive generator only
// suspends when it yields a Promise
async function runAsync<Value, Result>(generator: Resumable<Value, Result>): Promise<Result> {
  let step = generator.next()
  while (!step.done) {
    const value = await step.value
    step = generator.next(value)
  }
  return step.value
}
