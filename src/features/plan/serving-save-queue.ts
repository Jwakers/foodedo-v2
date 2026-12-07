/** Serialize serving writes across every meal in one plan, not only one stepper. */
export function createServingSaveQueue() {
  let tail: Promise<unknown> = Promise.resolve();
  return function queueServingSave<T>(save: () => Promise<T>): Promise<T> {
    const request = tail.then(save);
    // One rejected save must not prevent later edits or an explicit retry.
    tail = request.catch(() => undefined);
    return request;
  };
}
