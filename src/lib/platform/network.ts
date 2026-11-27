import "server-only";
import { readFileSync } from "node:fs";
import { networkInterfaces } from "node:os";
import path from "node:path";
import { platformDirectory, writeJson } from "./filesystem";

/**
 * Clinic-network (LAN) access lets a reception PC on the same router open this install.
 * It needs two things: the launcher bound the server to the LAN (WISAL_LAN=1, read from
 * this file at launch), and the doctor still has it switched on (checked on every request,
 * so switching it off takes effect immediately without a restart).
 */
interface NetworkSettings {
  version: 1;
  lan: boolean;
  updatedAt: string;
}
const settingsPath = () => path.join(platformDirectory, "system", "network.json");
let cache: { at: number; value: boolean } | null = null;

export function lanSwitchedOn() {
  if (cache && Date.now() - cache.at < 2000) return cache.value;
  let value = false;
  try {
    const data = JSON.parse(readFileSync(settingsPath(), "utf8")) as NetworkSettings;
    value = data.version === 1 && data.lan === true;
  } catch {
    value = false;
  }
  cache = { at: Date.now(), value };
  return value;
}
export function lanBound() {
  return process.env.WISAL_LAN === "1";
}
export function lanActive() {
  return lanBound() && lanSwitchedOn();
}
export async function setLan(lan: boolean) {
  await writeJson(settingsPath(), { version: 1, lan, updatedAt: new Date().toISOString() } satisfies NetworkSettings);
  cache = { at: Date.now(), value: lan };
}
export function isPrivateIPv4(hostname: string) {
  const parts = hostname.split(".");
  if (parts.length !== 4 || parts.some((part) => !/^\d{1,3}$/.test(part) || Number(part) > 255)) return false;
  const [a, b] = parts.map(Number);
  return a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}
/** Addresses a reception PC can type, e.g. http://192.168.1.20:3000 */
export function lanAddresses() {
  return Object.values(networkInterfaces())
    .flat()
    .filter((item): item is NonNullable<typeof item> => Boolean(item))
    .filter((item) => item.family === "IPv4" && !item.internal && isPrivateIPv4(item.address))
    .map((item) => item.address);
}
