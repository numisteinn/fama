import type { Episode } from "@fama/contracts"
import type * as ExpoNetwork from "expo-network"
import { jsonFile } from "./jsonFile"

export type AutoDownloadPrefs = { enabled: boolean; wifiOnly: boolean; capBytes: number | null }

const MB = 1024 * 1024
const GB = 1024 * MB

export const STORAGE_CAPS = [
  { label: "500 MB", bytes: 500 * MB },
  { label: "1 GB", bytes: GB },
  { label: "2 GB", bytes: 2 * GB },
  { label: "5 GB", bytes: 5 * GB },
  { label: "Unlimited", bytes: null },
]

const defaults: AutoDownloadPrefs = { enabled: false, wifiOnly: true, capBytes: GB }
const prefsFile = jsonFile<unknown>("auto-download.json", defaults)

export function readAutoDownloadPrefs(): AutoDownloadPrefs {
  const saved = prefsFile.read()
  if (typeof saved !== "object" || saved === null) return defaults
  const enabled = "enabled" in saved && typeof saved.enabled === "boolean" ? saved.enabled : defaults.enabled
  const wifiOnly = "wifiOnly" in saved && typeof saved.wifiOnly === "boolean" ? saved.wifiOnly : defaults.wifiOnly
  const cap = "capBytes" in saved ? saved.capBytes : undefined
  const capBytes = cap === null || (typeof cap === "number" && Number.isSafeInteger(cap) && cap >= 0) ? cap : defaults.capBytes
  return { enabled, wifiOnly, capBytes }
}

export function writeAutoDownloadPrefs(prefs: AutoDownloadPrefs): void {
  prefsFile.write(prefs)
}

export function pickEpisodesToAutoDownload(
  episodes: ReadonlyArray<Pick<Episode, "createdAt" | "job" | "archivedAt"> & { id: string }>,
  downloadedIds: ReadonlySet<string>,
  inFlightIds: ReadonlySet<string>,
  isWifi: boolean,
  prefs: AutoDownloadPrefs,
): string[] {
  if (!prefs.enabled || (prefs.wifiOnly && !isWifi)) return []
  return episodes
    .filter((episode) => episode.job._tag === "Ready" && episode.archivedAt === null &&
      !downloadedIds.has(episode.id) && !inFlightIds.has(episode.id))
    // oxlint-disable-next-line unicorn/no-array-sort -- Hermes lacks toSorted. This array is new.
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .map((episode) => episode.id)
}

export type CacheEntry = { episodeId: string; bytes: number; finished: boolean; lastUsedMs: number }

export function pickEvictionsForCap(
  entries: ReadonlyArray<CacheEntry>,
  capBytes: number | null,
  protectedEpisodeId: string | null,
): string[] {
  if (capBytes === null) return []
  let remaining = entries.reduce((sum, entry) => sum + entry.bytes, 0)
  if (remaining <= capBytes) return []
  const candidates = entries.filter((entry) => entry.episodeId !== protectedEpisodeId && entry.bytes > 0)
  candidates.sort((a, b) => Number(b.finished) - Number(a.finished) || a.lastUsedMs - b.lastUsedMs)
  const evictions: string[] = []
  for (const entry of candidates) {
    evictions.push(entry.episodeId)
    remaining -= entry.bytes
    if (remaining <= capBytes) break
  }
  return evictions
}

export async function isOnWifi(): Promise<boolean> {
  try {
    // Keep the module in Metro's main bundle and catch a missing native binding.
    const { getNetworkStateAsync, NetworkStateType } = require("expo-network") as typeof ExpoNetwork
    return (await getNetworkStateAsync()).type === NetworkStateType.WIFI
  } catch {
    return false
  }
}
