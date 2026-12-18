import "server-only";
import { randomUUID } from "node:crypto";
import {
  mkdir,
  readFile,
  writeFile,
  rename,
  unlink,
  readdir,
  rm,
  stat,
} from "node:fs/promises";
import path from "node:path";
import { ClinicError } from "./errors";

// Resolve at runtime. A static path.join(process.cwd(), ...) makes Next trace
// the owner's live clinic directory as standalone application assets on Windows.
export const platformDirectory = path.resolve(
  process.env.CLINIC_DATA_DIR || "data/local-clinic",
);
const root = globalThis as typeof globalThis & {
  wisalFileQueues?: Map<string, Promise<unknown>>;
};
const queues = (root.wisalFileQueues ??= new Map());
export function instanceDirectory(id: string) {
  if (!/^[a-z0-9][a-z0-9-]{2,39}$/.test(id))
    throw new ClinicError("رمز النسخة غير صحيح.");
  return path.join(platformDirectory, "instances", id);
}
export function confined(directory: string, relative: string) {
  if (
    !relative ||
    relative.includes("\\") ||
    relative.includes(":") ||
    path.isAbsolute(relative) ||
    relative.split("/").some((part) => part === ".." || !part)
  )
    throw new ClinicError("مسار التخزين غير صحيح.", 500);
  const target = path.resolve(directory, relative);
  if (!target.startsWith(path.resolve(directory) + path.sep))
    throw new ClinicError("مسار التخزين خارج النسخة.", 500);
  return target;
}
export async function exists(target: string) {
  try {
    await stat(target);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}
export async function readJson<T>(target: string): Promise<T> {
  try {
    return JSON.parse(await readFile(target, "utf8")) as T;
  } catch (error) {
    if (error instanceof SyntaxError)
      throw new ClinicError(
        "ملف البيانات غير قابل للقراءة. لم يتم استبداله؛ راجع النسخ الاحتياطية المحلية.",
        500,
      );
    throw error;
  }
}
export async function atomicWrite(target: string, value: string | Buffer) {
  await mkdir(path.dirname(target), { recursive: true });
  const temporary = `${target}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, value, { flag: "wx", mode: 0o600 });
    await rename(temporary, target);
  } finally {
    await unlink(temporary).catch(() => undefined);
  }
}
export async function writeJson(target: string, value: unknown) {
  await atomicWrite(target, JSON.stringify(value, null, 2));
}

export function fileLock<T>(
  directory: string,
  operation: () => Promise<T>,
): Promise<T> {
  const previous = queues.get(directory) || Promise.resolve();
  const result = previous.then(async () => {
    await mkdir(directory, { recursive: true });
    const lock = confined(directory, ".writer.lock");
    const start = Date.now();
    while (true) {
      try {
        await mkdir(lock);
        break;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
        let owner: { pid: number } | null = null;
        try {
          owner = await readJson(path.join(lock, "owner.json"));
        } catch {
          /* Another process may still be creating it. */
        }
        if (owner) {
          let alive = true;
          try {
            process.kill(owner.pid, 0);
          } catch (problem) {
            alive = (problem as NodeJS.ErrnoException).code !== "ESRCH";
          }
          if (!alive) {
            await rm(lock, { recursive: true, force: true });
            continue;
          }
        } else {
          const info = await stat(lock).catch(() => null);
          if (info && Date.now() - info.mtimeMs > 30000) {
            await rm(lock, { recursive: true, force: true });
            continue;
          }
        }
        if (Date.now() - start > 20000)
          throw new ClinicError(
            "التخزين مشغول بعملية أخرى. أعد المحاولة بعد لحظات.",
            503,
          );
        await new Promise((resolve) => setTimeout(resolve, 40));
      }
    }
    try {
      await writeJson(path.join(lock, "owner.json"), { pid: process.pid });
      return await operation();
    } finally {
      await rm(lock, { recursive: true, force: true });
    }
  });
  queues.set(
    directory,
    result.then(
      () => undefined,
      () => undefined,
    ),
  );
  return result;
}

interface Transaction {
  version: 1;
  id: string;
  revision: number;
  createdAt: string;
  writes: string[];
  deletes: string[];
  originals: string[];
}

async function applyTransaction(
  directory: string,
  transactionDirectory: string,
  transaction: Transaction,
) {
  for (const relative of transaction.writes) {
    await atomicWrite(
      confined(directory, relative),
      await readFile(
        confined(path.join(transactionDirectory, "after"), relative),
      ),
    );
  }
  for (const relative of transaction.deletes)
    await unlink(confined(directory, relative)).catch(
      (error: NodeJS.ErrnoException) => {
        if (error.code !== "ENOENT") throw error;
      },
    );
}

async function finishTransaction(
  directory: string,
  transactionDirectory: string,
  transaction: Transaction,
) {
  await applyTransaction(directory, transactionDirectory, transaction);
  const destination = path.join(
    directory,
    "backups",
    `${String(transaction.revision).padStart(10, "0")}-${transaction.id}`,
  );
  await mkdir(path.dirname(destination), { recursive: true });
  await rename(transactionDirectory, destination);
}

export async function recoverTransactions(directory: string) {
  const parent = path.join(directory, ".transactions");
  if (!(await exists(parent))) return;
  for (const name of (await readdir(parent)).sort()) {
    if (!/^[a-f0-9-]{36}$/.test(name)) continue;
    const pending = path.join(parent, name);
    if (!(await exists(path.join(pending, "transaction.json")))) continue;
    const transaction = await readJson<Transaction>(
      path.join(pending, "transaction.json"),
    );
    if (
      transaction.version !== 1 ||
      transaction.id !== name ||
      !Array.isArray(transaction.writes) ||
      !Array.isArray(transaction.deletes)
    )
      throw new ClinicError(
        "سجل استكمال الحفظ غير صالح. تم الاحتفاظ بالملفات للفحص.",
        500,
      );
    await finishTransaction(directory, pending, transaction);
  }
}

export async function commitFiles(
  directory: string,
  changes: Map<string, string>,
  deletes: string[],
  revision: number,
) {
  if (!changes.size && !deletes.length) return;
  const id = randomUUID();
  const stage = path.join(directory, ".transactions", id);
  const originals: string[] = [];
  await mkdir(stage, { recursive: true });
  // The prepared journal is written last. Recovery replays a complete transaction idempotently.
  for (const relative of new Set([...changes.keys(), ...deletes])) {
    const target = confined(directory, relative);
    if (await exists(target)) {
      await atomicWrite(
        confined(path.join(stage, "before"), relative),
        await readFile(target),
      );
      originals.push(relative);
    }
  }
  for (const [relative, contents] of changes)
    await atomicWrite(confined(path.join(stage, "after"), relative), contents);
  const transaction: Transaction = {
    version: 1,
    id,
    revision,
    createdAt: new Date().toISOString(),
    writes: [...changes.keys()],
    deletes,
    originals,
  };
  await writeJson(path.join(stage, "transaction.json"), transaction);
  await finishTransaction(directory, stage, transaction);
  try {
    const backups = (await readdir(path.join(directory, "backups")))
      .filter((name) => /^\d{10}-[a-f0-9-]{36}$/.test(name))
      .sort();
    for (const name of backups.slice(0, Math.max(0, backups.length - 20)))
      await rm(confined(directory, `backups/${name}`), {
        recursive: true,
        force: true,
      });
  } catch {
    console.error("Older structured backups could not be pruned.");
  }
}
