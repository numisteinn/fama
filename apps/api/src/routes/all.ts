import { Layer } from "effect"
import { chapterRoutes } from "./chapter.ts"
import { documentRoutes } from "./document.ts"
import { organizeRoutes } from "./organize.ts"
import { publicRoutes } from "./public.ts"
import { reviewRoutes } from "./review.ts"
import { sampleRoutes } from "./sample.ts"
import { timingRoutes } from "./timing.ts"
import { transcriptRoutes } from "./transcript.ts"
import { uploadRoutes } from "./upload.ts"
import { voicePreviewRoutes } from "./voice-preview.ts"

export const featureRoutes = Layer.mergeAll(
  chapterRoutes,
  documentRoutes,
  organizeRoutes,
  publicRoutes,
  reviewRoutes,
  sampleRoutes,
  timingRoutes,
  transcriptRoutes,
  uploadRoutes,
  voicePreviewRoutes,
)
