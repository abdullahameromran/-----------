import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { fileLock, instanceDirectory } from "./filesystem";
import { getInstance } from "./instances";
import { ClinicError } from "./errors";

const globalScope = globalThis as typeof globalThis & {
  wisalInstanceScope?: AsyncLocalStorage<string>;
};
const scope = (globalScope.wisalInstanceScope ??=
  new AsyncLocalStorage<string>());
export function scopedInstanceId() {
  const id = scope.getStore();
  if (!id) throw new ClinicError("لم يتم تحديد نسخة العيادة.", 500);
  return id;
}
export async function withClinicStore<T>(
  id: string,
  operation: () => Promise<T>,
) {
  await getInstance(id);
  return fileLock(instanceDirectory(id), () => scope.run(id, operation));
}
