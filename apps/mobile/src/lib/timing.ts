import { Timing, type Segment } from "@fama/contracts"
import { Schema } from "effect"
import { File } from "expo-file-system"

const decode = Schema.decodeUnknownSync(Timing)
const TIMEOUT_MS = 20_000

/** Read and validate the Chapter's Timing file from the device or the server. */
export async function readTiming(remote: string, local: string | null): Promise<ReadonlyArray<Segment>> {
  if (local !== null) return decode(JSON.parse(await new File(local).text())).segments
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const response = await fetch(remote, { signal: controller.signal })
    if (!response.ok) throw new Error(`Could not load Timing file (${response.status}).`)
    return decode(await response.json()).segments
  } finally {
    clearTimeout(timer)
  }
}
