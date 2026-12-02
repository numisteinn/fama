import type { Episode } from "@fama/contracts"
import { Directory, File, Paths } from "expo-file-system"
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { AppState } from "react-native"
import { getPlayerState, lastEpisodeId } from "../player/player"
import { progress } from "../player/progress"
import type { Api } from "./api"
import {
  isOnWifi,
  pickEpisodesToAutoDownload,
  pickEvictionsForCap,
  readAutoDownloadPrefs,
  writeAutoDownloadPrefs,
  type AutoDownloadPrefs,
  type CacheEntry,
} from "./autoDownload"
import {
  audioFileName,
  isEpisodeDownloaded,
  isUnversionedChapterPath,
  legacyAudioFileName,
  legacyTimingFileName,
  staleFileNames,
  timingFileName,
} from "./downloadFiles"
import { useLibrary } from "./library"
import { listeningProgress } from "./libraryFilter"
import { jsonFile } from "./jsonFile"
import { useSettings } from "./settings"

export type DownloadState = { readonly _tag: "None" } | { readonly _tag: "Downloading"; readonly done: number; readonly total: number } | { readonly _tag: "Done" }

type Downloads = {
  readonly autoDownloadPrefs: AutoDownloadPrefs
  readonly storageBytes: number
  setAutoDownloadPrefs: (patch: Partial<AutoDownloadPrefs>) => void
  state(episode: Episode): DownloadState
  /** The local file of a chapter's current URL, or null when that revision is not on the device. */
  localUri: (episodeId: string, index: number, url: string) => string | null
  /** The local timing file of a chapter's current timingUrl, or null when that revision is not on the device. */
  localTimingUri: (episodeId: string, index: number, timingUrl: string) => string | null
  download(episode: Episode): Promise<void>
  remove(episodeId: string): void
}

const DownloadsContext = createContext<Downloads | null>(null)

// Downloads live per account (server and user), so two accounts on one server never share files.
const accountDir = (accountKey: string) => new Directory(Paths.document, "accounts", accountKey, "episodes")
const episodeDir = (accountKey: string, id: string) => new Directory(accountDir(accountKey), id)
const transferKey = (accountKey: string, id: string) => `${accountKey}/${id}`
const chapterFile = (accountKey: string, id: string, index: number, url: string) =>
  new File(episodeDir(accountKey, id), audioFileName(index, url))
const timingFile = (accountKey: string, id: string, index: number, timingUrl: string) =>
  new File(episodeDir(accountKey, id), timingFileName(index, timingUrl))

/** Downloads beside the target, then moves, so a cut download never looks complete. */
async function fetchFile(url: string, dir: Directory, target: File, allowed?: () => Promise<boolean>): Promise<boolean> {
  if (target.exists) return true
  if (allowed !== undefined && !(await allowed())) return false
  const partial = new File(dir, `${target.name}.part`)
  if (partial.exists) partial.delete()
  await File.downloadFileAsync(url, partial)
  await partial.move(target)
  return true
}

function migrateFile(dir: Directory, names: Set<string>, legacyName: string, currentName: string): boolean {
  if (!names.has(legacyName) || names.has(currentName)) return false
  new File(dir, legacyName).moveSync(new File(dir, currentName))
  names.delete(legacyName)
  names.add(currentName)
  return true
}

function migrateChapters(dir: Directory, names: Set<string>, chapters: Episode["chapters"], onChange: () => void) {
  for (const { index, url, timingUrl } of chapters) {
    if (isUnversionedChapterPath(url) && migrateFile(dir, names, legacyAudioFileName(index), audioFileName(index, url))) {
      onChange()
    }
    if (timingUrl !== null && isUnversionedChapterPath(timingUrl) &&
        migrateFile(dir, names, legacyTimingFileName(index), timingFileName(index, timingUrl))) {
      onChange()
    }
  }
}

function isComplete(accountKey: string, episode: Episode): boolean {
  const dir = episodeDir(accountKey, episode.id)
  return isEpisodeDownloaded(episode, (name) => new File(dir, name).exists)
}

async function fetchChapters(
  api: Api,
  dir: Directory,
  episode: Episode,
  onChapter: (done: number) => void,
  allowed: () => Promise<boolean>,
) {
  for (const [done, { index, url, timingUrl }] of episode.chapters.entries()) {
    // The text too, so the reader works offline.
    if (timingUrl !== null &&
        !(await fetchFile(api.mediaUrl(timingUrl), dir, new File(dir, timingFileName(index, timingUrl)), allowed))) return
    if (!(await fetchFile(api.mediaUrl(url), dir, new File(dir, audioFileName(index, url)), allowed))) return
    onChapter(done + 1)
  }
  const entries = dir.list()
  const stale = new Set(staleFileNames(entries.map((entry) => entry.name), episode.chapters))
  for (const entry of entries) {
    if (stale.has(entry.name)) entry.delete()
  }
}

type StoredDownload = CacheEntry & { dir: Directory }

function scanCache(accountKey: string, episodes: ReadonlyArray<Episode>): StoredDownload[] {
  const root = accountDir(accountKey)
  if (!root.exists) return []
  const byId = new Map<string, Episode>(episodes.map((episode) => [episode.id, episode]))
  const local = progress.entries()
  return root.list().filter((entry) => entry instanceof Directory).map((dir) => {
    const episodeId = dir.name
    const info = dir.info()
    const episode = byId.get(episodeId)
    const listening = episode === undefined ? null : listeningProgress(episode, local[episodeId] ?? null)
    const lastUsed = listening?.progress?.updatedAt ?? episode?.createdAt
    return {
      dir,
      episodeId,
      bytes: info.size ?? 0,
      finished: listening?.finished ?? false,
      lastUsedMs: lastUsed === undefined ? info.modificationTime ?? 0 : Date.parse(lastUsed),
    }
  })
}

type Transfer = { remove: boolean }

// A refresh should not spend bandwidth putting back files just evicted at the current cap.
const evictionsFile = jsonFile<Record<string, number> | null>("auto-download-evictions.json", {})

function wasEvictedAtThisCap(priorCap: number | undefined, capBytes: number | null): boolean {
  return capBytes !== null && typeof priorCap === "number" && capBytes <= priorCap
}

function trimCache(
  entries: StoredDownload[],
  capBytes: number,
  accountKey: string,
  transfers: ReadonlyMap<string, Transfer>,
): number {
  const playing = getPlayerState().status.episodeId
  // The player remembers a load before the native player reports its new status.
  const loading = lastEpisodeId()
  const settled = entries.filter((entry) => !transfers.has(transferKey(accountKey, entry.episodeId)))
  const loadingBytes = loading === playing ? 0 : settled.find((entry) => entry.episodeId === loading)?.bytes ?? 0
  const candidates = loading === playing ? settled : settled.filter((entry) => entry.episodeId !== loading)
  const byId = new Map(candidates.map((entry) => [entry.episodeId, entry]))
  const removed: Record<string, number> = {}
  let freed = 0
  for (const id of pickEvictionsForCap(candidates, capBytes - loadingBytes, playing)) {
    const entry = byId.get(id)
    if (entry === undefined) continue
    try {
      entry.dir.delete()
      freed += entry.bytes
      removed[transferKey(accountKey, id)] = capBytes
    } catch {
      // The next refresh can retry a failed deletion.
    }
  }
  if (freed > 0) evictionsFile.write({ ...evictionsFile.read(), ...removed })
  return freed
}

export function DownloadsProvider({ children }: { children: ReactNode }) {
  const { api, account } = useSettings()
  const { episodes, loaded } = useLibrary()
  const accountKey = account?.key
  const [active, setActive] = useState<ReadonlyMap<string, { done: number; total: number }>>(new Map())
  const [autoDownloadPrefs, setPrefs] = useState(readAutoDownloadPrefs)
  const prefsRef = useRef(autoDownloadPrefs)
  const [storage, setStorage] = useState<{ accountKey: string; bytes: number }>()
  const transfers = useRef(new Map<string, Transfer>())
  const autoRun = useRef(Promise.resolve())
  const accountStart = useRef<{ key: string | undefined; episodes: ReadonlyArray<Episode> } | undefined>(undefined)
  if (accountStart.current?.key !== accountKey) accountStart.current = { key: accountKey, episodes }
  // The library resets in an effect on account change. Wait for its new list.
  const currentEpisodes = accountStart.current?.episodes === episodes ? undefined : episodes
  const cache = useRef({ accountKey, currentEpisodes, capBytes: autoDownloadPrefs.capBytes })
  cache.current = { accountKey, currentEpisodes, capBytes: autoDownloadPrefs.capBytes }
  // File checks are synchronous. Bump after a change on disk so readers render again.
  const [version, setVersion] = useState(0)

  const syncCache = useCallback(() => {
    const { accountKey: key, currentEpisodes: listed, capBytes } = cache.current
    if (key === undefined) return
    try {
      const entries = scanCache(key, listed ?? [])
      const bytes = entries.reduce((sum, entry) => sum + entry.bytes, 0)
      const freed = capBytes !== null && bytes > capBytes && listed !== undefined && AppState.currentState === "active"
        ? trimCache(entries, capBytes, key, transfers.current)
        : 0
      const remaining = bytes - freed
      setStorage((prev) => prev?.accountKey === key && prev.bytes === remaining ? prev : { accountKey: key, bytes: remaining })
      if (freed > 0) setVersion((v) => v + 1)
    } catch {
      // Keep the last size when the file system cannot be read.
    }
  }, [])

  const download = useCallback(async (episode: Episode, allowed?: () => Promise<boolean>) => {
    if (api === null || accountKey === undefined) return
    const key = transferKey(accountKey, episode.id)
    if (transfers.current.has(key)) return
    const dir = episodeDir(accountKey, episode.id)
    const transfer = { remove: false }
    transfers.current.set(key, transfer)
    const total = episode.chapters.length
    const setDone = (done: number) => setActive((map) => new Map(map).set(key, { done, total }))
    try {
      dir.create({ intermediates: true, idempotent: true })
      setDone(0)
      await fetchChapters(api, dir, episode, setDone, async () => {
        const permitted = allowed === undefined || await allowed()
        return permitted && !transfer.remove
      })
    } finally {
      transfers.current.delete(key)
      setActive((map) => {
        const next = new Map(map)
        next.delete(key)
        return next
      })
      try {
        if (transfer.remove && dir.exists) dir.delete()
      } finally {
        setVersion((v) => v + 1)
        if (cache.current.accountKey === accountKey) syncCache()
      }
    }
  }, [api, accountKey, syncCache])

  // Migrate unversioned legacy files and prune orphaned/replaced revisions when the library updates.
  useEffect(() => {
    if (accountKey === undefined || currentEpisodes === undefined) return
    let changed = false
    for (const episode of currentEpisodes) {
      if (episode.job._tag !== "Ready" || episode.chapters.length === 0 ||
          transfers.current.has(transferKey(accountKey, episode.id))) continue
      try {
        const dir = episodeDir(accountKey, episode.id)
        if (!dir.exists) continue
        const entries = dir.list()
        const names = new Set(entries.map((entry) => entry.name))
        migrateChapters(dir, names, episode.chapters, () => { changed = true })
        const stale = new Set(staleFileNames([...names], episode.chapters))
        for (const entry of entries) {
          if (stale.has(entry.name) && entry.exists) {
            entry.delete()
            changed = true
          }
        }
      } catch {
        // Ignore transient file system errors during background cleanup.
      }
    }
    if (changed) {
      setVersion((v) => v + 1)
      syncCache()
    }
  }, [accountKey, currentEpisodes, syncCache])

  useEffect(syncCache, [accountKey, currentEpisodes, autoDownloadPrefs.capBytes, syncCache])

  useEffect(() => {
    if (api === null || accountKey === undefined || currentEpisodes === undefined || !loaded || !autoDownloadPrefs.enabled) return
    let current = true
    const inForeground = () => current && AppState.currentState === "active"
    const allowed = async () => inForeground() && (!autoDownloadPrefs.wifiOnly || await isOnWifi()) && inForeground()
    const run = async () => {
      if (!(await allowed())) return
      const byId = new Map<string, Episode>(currentEpisodes.map((episode) => [episode.id, episode]))
      const downloaded = new Set<string>()
      const inFlight = new Set<string>()
      for (const episode of currentEpisodes) {
        if (episode.job._tag !== "Ready" || episode.archivedAt !== null) continue
        if (transfers.current.has(transferKey(accountKey, episode.id))) inFlight.add(episode.id)
        else if (isComplete(accountKey, episode)) downloaded.add(episode.id)
      }
      const candidates = pickEpisodesToAutoDownload(currentEpisodes, downloaded, inFlight, true, autoDownloadPrefs)
      const evicted = evictionsFile.read()
      for (const id of candidates) {
        if (!inForeground()) return
        const episode = byId.get(id)
        const key = transferKey(accountKey, id)
        if (wasEvictedAtThisCap(evicted?.[key], autoDownloadPrefs.capBytes)) continue
        if (episode === undefined || transfers.current.has(key) || isComplete(accountKey, episode)) continue
        try {
          // Serial transfers bound the disk space needed before each cap check.
          await download(episode, allowed)
        } catch {
          // A later refresh can resume the files that failed.
        }
      }
    }
    autoRun.current = autoRun.current.then(run).catch(() => {})
    return () => { current = false }
  }, [api, accountKey, currentEpisodes, loaded, autoDownloadPrefs, download])

  const value = useMemo<Downloads>(() => {
    return {
      autoDownloadPrefs,
      storageBytes: storage?.accountKey === accountKey ? storage?.bytes ?? 0 : 0,
      setAutoDownloadPrefs(patch) {
        const prefs = { ...prefsRef.current, ...patch }
        prefsRef.current = prefs
        writeAutoDownloadPrefs(prefs)
        setPrefs(prefs)
      },
      state(episode) {
        if (accountKey === undefined) return { _tag: "None" }
        const transfer = active.get(transferKey(accountKey, episode.id))
        if (transfer !== undefined) return { _tag: "Downloading", ...transfer }
        return isComplete(accountKey, episode) ? { _tag: "Done" } : { _tag: "None" }
      },
      localUri(episodeId, index, url) {
        if (accountKey === undefined) return null
        const file = chapterFile(accountKey, episodeId, index, url)
        return file.exists ? file.uri : null
      },
      localTimingUri(episodeId, index, timingUrl) {
        if (accountKey === undefined) return null
        const file = timingFile(accountKey, episodeId, index, timingUrl)
        return file.exists ? file.uri : null
      },
      download: (episode) => download(episode),
      remove(episodeId) {
        if (accountKey === undefined) return
        const transfer = transfers.current.get(transferKey(accountKey, episodeId))
        if (transfer !== undefined) {
          transfer.remove = true
          return
        }
        const dir = episodeDir(accountKey, episodeId)
        if (dir.exists) dir.delete()
        setVersion((v) => v + 1)
        syncCache()
      },
    }
    // version is a cache key for the file checks above.
  }, [accountKey, active, version, autoDownloadPrefs, storage, download, syncCache])

  return <DownloadsContext value={value}>{children}</DownloadsContext>
}

export function useDownloads(): Downloads {
  const downloads = use(DownloadsContext)
  if (!downloads) throw new Error("useDownloads needs DownloadsProvider")
  return downloads
}
