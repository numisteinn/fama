import { Layer } from "effect"
import { authRoutes } from "./auth.ts"
import { bookmarkRoutes } from "./bookmark.ts"
import { chapterRoutes } from "./chapter.ts"
import { documentRoutes } from "./document.ts"
import { organizeRoutes } from "./organize.ts"
import { pronunciationRoutes } from "./pronunciation.ts"
import { publicRoutes } from "./public.ts"
import { queueRoutes } from "./queue.ts"
import { reviewRoutes } from "./review.ts"
import { sampleRoutes } from "./sample.ts"
import { timingRoutes } from "./timing.ts"
import { transcriptRoutes } from "./transcript.ts"
import { uploadRoutes } from "./upload.ts"
import { voicePreviewRoutes } from "./voice-preview.ts"

export const featureRoutes = Layer.mergeAll(
  authRoutes,
  bookmarkRoutes,
  chapterRoutes,
  documentRoutes,
  organizeRoutes,
  pronunciationRoutes,
  publicRoutes,
  queueRoutes,
  reviewRoutes,
  sampleRoutes,
  timingRoutes,
  transcriptRoutes,
  uploadRoutes,
  voicePreviewRoutes,
)
