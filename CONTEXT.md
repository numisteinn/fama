# Fama domain language

Fama turns links, files and text into narrated audio for listening on the go.

| Term | Meaning |
|---|---|
| **Source** | What the user submits: a `Url`, a `Text`, or a `File` (PDF, EPUB). A `Url` can include bytes the iPhone fetched. The link is still the Source. |
| **Document** | The clean text the worker extracts from a source: title, author, language, chapters. The worker uploads it after the first extraction, and the API stores it with the episode. |
| **Episode** | One narrated source in the library. The unit the user sees, plays, downloads, and finds in the feed. |
| **Archive** | Where the user puts an episode away. `archivedAt` on the Episode holds the time of the move; `null` means the episode is back in the inbox. Archived episodes keep their audio and stay in the library list, but the Feed leaves them out. |
| **Up Next** | The ordered list of Episodes one User plans to play. The API stores the list so the User's devices can share it. Each Episode can appear once. |
| **Chapter** | One audio file of an episode (AAC `.m4a`). Chapters upload one by one, so playback can start before the episode is done. A Document has chapters too: a title and its text. |
| **`inputHash`** | The SHA-256 the Worker computes from the inputs that make a Chapter. It includes the stored text, Voice, speed, Engine model version, Document fields used for narration and tags, and any Pronunciation rules the Chapter uses. A match lets the Worker reuse the Chapter. |
| **Scrubber** | The Position slider for the whole Episode. Each interior tick marks the start of a Chapter. |
| **Segment** | The text of one synthesis call, with the time its voice starts and the time its audio ends in the chapter audio. One sentence, or a few short ones. It keeps the text as the Document has it, not as the engine reads it. |
| **Bookmark** | A saved position or text highlight in one Chapter of an Episode. Its offsets start at the beginning of that Chapter. A Bookmark belongs to the User and syncs across their devices. It stores a quote and can have an end offset and a note. |
| **Pronunciation dictionary** | The Pronunciation rules of one User. The Worker takes a copy when it claims a Job or Sample. |
| **Pronunciation rule** | A term and its spoken replacement, with an optional language and a case setting. The Worker applies it to Segment speech after segmentation and keeps the Segment text for Read-along. |
| **Sample** | One Voice reading the start of an Episode’s stored Document at the Episode’s speed. Each Episode and Voice pair has one Sample. Its state is `Requested`, `Ready` with a clip URL, or `Failed` with a reason. Like the Episode, the Sample belongs to the User. |
| **Timing file** | The Segments of one chapter, in reading order. The worker uploads it next to the chapter audio. Read-along marks text from it. |
| **Book file** | One `.m4b` of the whole episode with chapter marks, for download and the feed. |
| **Transcript** | One WebVTT file of an episode for podcast apps: a cue for each Segment, on the timeline of the book file. Only an episode whose chapters all have a timing file has one. |
| **Job** | The state of the work that makes an episode: `Queued`, `Running`, `Review`, `Ready`, `Failed`. Stored on the episode. |
| **Review** | An optional stop after extraction. The owner can change the Document and choose the chapters to keep before starting narration. |
| **Worker** | A process that pulls jobs from the API and makes the audio. Runs on the Mac (local) or Modal (cloud). Same Python package. |
| **Engine** | A TTS model family a worker can run: `kokoro`, `piper`, ... |
| **Voice** | One speaker of an engine, with a language. Written `engine:voiceId`, for example `kokoro:af_heart` or `piper:is_IS-salka-medium`. |
| **Voice preview** | One short clip of a catalog Voice introducing itself in its language at normal speed. The Worker makes it in advance. The API serves it publicly for instant playback. |
| **Feed** | The private podcast RSS feed of one user's ready episodes. Its URL holds the user's feed token. |
| **User** | The owner of episodes. A DIY server has exactly one; the managed service has many. Every Episode, Feed and their stored files belong to one User. |
| **Identity** | A sign-in method for one User. Its key is the provider and subject: the normalized email address for email, or the verified Apple subject for Sign in with Apple. |
| **Login link** | A one-time link sent to an email address. It expires in 15 minutes. The API stores the token hash and issues a Client token when the link is redeemed. |
| **Client token** | A bearer secret for the web and phone apps. It acts as one user on `/api/*`. A user can have many. |
| **Feed token** | The secret in the feed and media URLs of one user. It opens only `/feed/` and `/media/`. Rotating it closes the old URLs. |
| **Worker token** | The bearer secret of workers. It opens only `/api/worker/*`, for the jobs of all users. |
| **Lease** | One Worker’s claim on one Job or Sample, proven by the lease token `claim` returns. Calls for that work carry the token. A new claim makes the old lease useless. |

Rules:

- Each credential opens one set of routes: the client token the client API, the feed token the feed and media, the worker token the worker API. Voice previews have public media URLs. The Episode and Feed code is shared. Deployment settings control which sign-in methods can make Users and Client tokens.
- Each successful sign-in issues a new Client token for the User. Logout revokes the calling Client token. An email address on an Apple Identity is metadata. It does not join the Apple Identity to an email Identity.
- The worker owns extraction, language detection and synthesis. The API owns state and storage. Clients only talk to the API.
- When the user picks no voice, the worker picks the default voice for the detected language.
- The worker extracts a source one time. Each later attempt narrates from the stored Document.
- Audio chapter `i` narrates Document chapter `i`. No change may break this.
