import {
  AuthConfig, Bookmark, BookmarkId, ChangeVoice, CreateBookmark, Document, Episode, EpisodeId, EpisodeProgress,
  PronunciationRule, Voice, VoiceRef,
} from "@fama/contracts"
import { UiSchema } from "@effect/ui"
import { Schema } from "effect"
import { ApiFailure, ApiToken, Connection } from "~/core/api"
import { QueueOperation } from "~/core/queueState"
import { StoredProgress } from "~/core/flags"
import { LibraryAction, LibraryWrite } from "~/core/libraryOrganizeState"
import { LibraryViewMode } from "~/core/libraryFilter"
import { NotebookFilter } from "~/core/notebookExport"
import { Theme } from "~/core/theme"
import { NarrateAgainSubmitTarget } from "~/narrate-again/model"
import { PlayerShortcut } from "~/playback/model"

const bookmarkResponse = { generation: Schema.Number, episodeId: EpisodeId }
const bookmarkEdit = { episodeId: EpisodeId, id: BookmarkId }

export const AppMessage = UiSchema.TaggedEnum({
  // Bookmarks
  RequestedBookmarks: { episodeId: EpisodeId },
  SucceededFetchBookmarks: { ...bookmarkResponse, request: Schema.Number, items: Schema.Array(Bookmark) },
  FailedFetchBookmarks: { ...bookmarkResponse, request: Schema.Number, failure: ApiFailure },
  ClickedBookmark: {},
  ToggledBookmarks: {},
  ClosedBookmarks: {},
  RequestedSaveHighlight: { episodeId: EpisodeId, input: CreateBookmark },
  ChangedBookmarkNote: { ...bookmarkEdit, draft: Schema.String },
  SubmittedBookmarkNote: bookmarkEdit,
  ClickedDeleteBookmark: bookmarkEdit,
  ClickedJumpToBookmark: bookmarkEdit,
  ClickedExportBookmarks: { episodeId: EpisodeId },
  SucceededSaveBookmark: { ...bookmarkResponse, bookmark: Bookmark, isCapture: Schema.Boolean },
  SucceededDeleteBookmark: { ...bookmarkResponse, id: BookmarkId },
  FailedWriteBookmark: { ...bookmarkResponse, id: Schema.NullOr(BookmarkId), failure: ApiFailure },

  // Notebook: every Bookmark of the User, across the library
  RequestedAllBookmarks: {},
  SucceededFetchAllBookmarks: {
    generation: Schema.Number,
    request: Schema.Number,
    items: Schema.Array(Bookmark),
  },
  FailedFetchAllBookmarks: { generation: Schema.Number, request: Schema.Number, failure: ApiFailure },
  ChangedNotebookFilter: { filter: NotebookFilter },
  ChangedNotebookSearch: { value: Schema.String },
  ClickedPlayFromBookmark: { episodeId: EpisodeId, positionMs: Schema.Number },
  ClickedDeleteNotebookBookmark: { episodeId: EpisodeId, id: BookmarkId },
  ClickedCopyNotebookMarkdown: { markdown: Schema.String },
  SucceededCopyNotebookMarkdown: {},
  FailedCopyNotebookMarkdown: {},
  CompletedResetNotebookCopied: {},
  ClickedDownloadNotebookMarkdown: { markdown: Schema.String },

  // Library
  SucceededFetchEpisodes: {
    generation: Schema.Number,
    request: Schema.Number,
    episodes: Schema.Array(Episode),
  },
  LibraryAction: { action: LibraryAction },
  LibraryWriteCompleted: { generation: Schema.Number, result: LibraryWrite },
  FailedFetchEpisodes: { generation: Schema.Number, request: Schema.Number, failure: ApiFailure },
  SucceededFetchVoices: { generation: Schema.Number, voices: Schema.Array(Voice) },
  FailedFetchVoices: {},
  ClickedTryAgain: {},
  TickedPoll: {},
  BecameVisible: {},
  HidPage: {},

  // Up Next
  OpenedQueue: {},
  ClosedQueue: {},
  RetriedQueue: {},
  ChangedQueue: { operation: QueueOperation },
  PlayedFromQueue: { episodeId: EpisodeId },
  SucceededQueue: { generation: Schema.Number, episodeIds: Schema.Array(EpisodeId) },
  FailedQueue: { generation: Schema.Number, failure: ApiFailure },
  ToggledAutoArchiveOnFinish: { checked: Schema.Boolean },

  // Add bar
  UpdatedAddText: { value: Schema.String },
  PressedEnterInAddText: {},
  SubmittedAddForm: {},
  ToggledAddReview: { checked: Schema.Boolean },
  ChangedFileInput: { files: Schema.Array(Schema.instanceOf(File)) },
  ClickedRemoveFile: { key: Schema.Number },
  ClickedRetryFile: { key: Schema.Number },
  EnteredFileDrag: {},
  LeftFileDrag: {},
  DroppedFiles: { files: Schema.Array(Schema.instanceOf(File)) },
  SucceededCreateEpisode: { episode: Episode },
  FailedCreateEpisode: { failure: ApiFailure },
  SucceededUploadFile: { key: Schema.Number, episode: Episode },
  FailedUploadFile: { key: Schema.Number, failure: ApiFailure },

  // Pickers (child events from `Picker`)
  PickedVoice: { value: Schema.String },
  PickedVoiceSpeed: { value: Schema.String },
  PickedPlaybackSpeed: { value: Schema.String },
  SteppedPlaybackSpeed: { direction: Schema.Literals(["Down", "Up"]) },
  PickedChapter: { value: Schema.String },
  PickedSleep: { value: Schema.String, nowMs: Schema.Number },

  // Library rows
  ClickedPlayEpisode: { episodeId: EpisodeId },
  ClickedOpenReview: { episodeId: EpisodeId },
  ClickedOpenNarrateAgain: { episodeId: EpisodeId },
  ClickedRetry: { episodeId: EpisodeId },
  SucceededRetryEpisode: { episode: Episode },
  FailedRetryEpisode: { episodeId: EpisodeId, failure: ApiFailure },
  ClickedArmDelete: { episodeId: EpisodeId },
  ClickedConfirmDelete: { episodeId: EpisodeId },
  SucceededDeleteEpisode: { episodeId: EpisodeId },
  FailedDeleteEpisode: { episodeId: EpisodeId, failure: ApiFailure },
  CompletedWaitBeforeDisarmDelete: { episodeId: EpisodeId },

  // Sub-screen child events & app-scoped episode lifecycle writes (Review, NarrateAgain, Reader)
  ClosedSubScreen: {},
  SubmittedSaveReview: { episodeId: EpisodeId, document: Document },
  SucceededSaveReview: { episodeId: EpisodeId, document: Document },
  FailedSaveReview: { episodeId: EpisodeId, failure: ApiFailure },
  SubmittedStartReview: {
    episodeId: EpisodeId,
    document: Document,
    voice: Schema.optionalKey(VoiceRef),
  },
  SucceededStartReview: { episode: Episode },
  FailedStartReview: { episodeId: EpisodeId, failure: ApiFailure },
  ClearedReviewError: { episodeId: EpisodeId },
  RequestedChangeReviewVoice: { episodeId: EpisodeId, voice: VoiceRef, speed: Schema.Number },
  SucceededChangeReviewVoice: {
    episodeId: EpisodeId,
    origin: Schema.String,
    request: Schema.Number,
    voice: VoiceRef,
    speed: Schema.Number,
  },
  FailedChangeReviewVoice: { episodeId: EpisodeId, request: Schema.Number, voice: VoiceRef, failure: ApiFailure },
  RequestedPauseMainPlayback: {},
  SubmittedNarrateAgainText: { episodeId: EpisodeId, document: Document },
  SubmittedNarrateAgainVoice: { episodeId: EpisodeId, input: ChangeVoice },
  SucceededNarrateAgain: { episodeId: EpisodeId },
  FailedNarrateAgain: { episodeId: EpisodeId, target: NarrateAgainSubmitTarget, failure: ApiFailure },
  ClearedNarrateAgainError: { episodeId: EpisodeId, target: NarrateAgainSubmitTarget },
  ClickedToggleReader: {},
  RequestedPlayFromReader: { positionMs: Schema.Number },

  // Settings (child events from `SettingsDialog`)
  RequestedOpenSettings: {},
  GotAuthConfig: { origin: Schema.String, openId: Schema.Number, config: Schema.NullOr(AuthConfig) },
  RequestedEmailLink: { email: Schema.String },
  FinishedEmailLink: { generation: Schema.Number, error: Schema.NullOr(Schema.String) },
  FinishedEmailVerify: { generation: Schema.Number, token: Schema.NullOr(ApiToken), error: Schema.NullOr(Schema.String) },
  RequestedSignOut: {},
  FinishedSignOut: { generation: Schema.Number, error: Schema.NullOr(Schema.String) },
  RequestedCloseSettings: {},
  ClosedShortcuts: {},
  ToggledShortcuts: {},
  SavedSettings: { connection: Connection },
  ChangedStoredSettings: {
    connection: Connection,
    maybeVoice: Schema.Option(VoiceRef),
    speed: Schema.Number,
    rate: Schema.Number,
    autoArchiveOnFinish: Schema.Boolean,
  },

  // Feed, Settings screen & the Home hero
  SucceededFetchFeed: { generation: Schema.Number, url: Schema.Redacted(Schema.String) },
  FailedFetchFeed: { generation: Schema.Number, failure: ApiFailure },
  ClickedRotateFeedToken: {},
  SucceededRotateFeed: { generation: Schema.Number, url: Schema.Redacted(Schema.String) },
  FailedRotateFeed: { generation: Schema.Number, failure: ApiFailure },
  ClickedCopySettingsFeedUrl: {},
  ClickedCopyConnectLink: {},
  SucceededCopyFeedText: { target: Schema.Literals(["feed", "connect"]) },
  FailedCopyFeedText: {},
  CompletedResetFeedCopied: { target: Schema.Literals(["feed", "connect"]) },
  ClickedEmptyUploadFile: {},
  ClickedOpenReaderForEpisode: { episodeId: EpisodeId },

  // Navigation, shelves, theme, sidebar & command palette
  ClickedNavigate: { destination: Schema.Literals(["Home", "ReadAlong", "Notebook", "Review", "Voices", "Settings"]) },
  SelectedSmartShelf: { shelf: Schema.Literals(["All", "Icelandic", "Short", "Books", "Archive"]) },
  ChangedLibraryViewMode: { viewMode: LibraryViewMode },
  ToggledTheme: {},
  SelectedTheme: { theme: Theme },
  ToggledMobileSidebar: {},
  ClosedMobileSidebar: {},
  ToggledCommandPalette: {},
  ClosedCommandPalette: {},
  ChangedCommandPaletteQuery: { value: Schema.String },
  MovedCommandPaletteSelection: { delta: Schema.Literals([-1, 1]) },
  SelectedCommandPaletteIndex: { index: Schema.Number },
  SubmittedCommandPalette: {},
  ExecutedCommandPaletteItem: { index: Schema.Number },

  // Pronunciation dictionary
  RequestedOpenPronunciations: {},
  RequestedClosePronunciations: {},
  RequestedFetchPronunciations: {},
  ChangedPronunciationSearch: { value: Schema.String },
  ChangedPronunciationTerm: { value: Schema.String },
  ChangedPronunciationSpoken: { value: Schema.String },
  ChangedPronunciationLanguage: { value: Schema.NullOr(Schema.String) },
  ChangedPronunciationCase: { value: Schema.Boolean },
  RequestedEditPronunciation: { id: Schema.String },
  CancelledEditPronunciation: {},
  SubmittedPronunciation: {},
  RequestedDeletePronunciation: { id: Schema.String },
  SucceededFetchPronunciations: { generation: Schema.Number, rules: Schema.Array(PronunciationRule) },
  SucceededUpsertPronunciation: { generation: Schema.Number, rule: PronunciationRule },
  SucceededDeletePronunciation: { generation: Schema.Number, id: Schema.String },
  FailedPronunciationRequest: { generation: Schema.Number, failure: ApiFailure },

  // Player controls
  ClickedPlayPause: {},
  ClickedSkip: { deltaMs: Schema.Number },
  TickedSleep: { nowMs: Schema.Number },
  UpdatedScrub: { value: Schema.String },
  CommittedScrub: { value: Schema.String },
  PressedPlayerShortcut: { shortcut: PlayerShortcut },
  PressedMediaPlay: {},
  PressedMediaPause: {},
  PressedMediaSkip: { deltaMs: Schema.Number },
  PressedMediaSeekTo: { positionMs: Schema.Number },
  PressedMediaPreviousTrack: {},
  PressedMediaNextTrack: {},

  // Audio element
  UpdatedAudioTime: { offsetMs: Schema.Number, atMs: Schema.Number },
  StartedAudio: {},
  PausedAudio: {},
  EndedChapter: {},
  FailedPlayAudio: {},
  GotStoredProgress: { episodeId: EpisodeId, intent: Schema.Number, stored: StoredProgress },

  // Progress sync
  SavedProgress: { episodeId: EpisodeId, progress: EpisodeProgress },
  SucceededPushProgress: {
    episodeId: EpisodeId,
    sent: EpisodeProgress,
    stored: EpisodeProgress,
  },
  FailedPushProgress: { episodeId: EpisodeId },
})
export type AppMessage = typeof AppMessage.Type
export { AppMessage as Message }
