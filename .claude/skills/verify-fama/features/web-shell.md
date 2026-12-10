# Phase 1 web shell

Home has the Source bar, Continue, Making now, and Shelf or List views. The sidebar groups Listen and Make. The command palette uses the same navigation as the sidebar.

## Sub-features

- Navigate to Home, Read-along, Notebook, Review Studio, Voice Lab, and Feed & Settings from the sidebar or command palette.
- Open the command palette with Command+K or Control+K. Search Episodes and actions. Use arrows and Enter; Escape closes it.
- Change the global dark or light theme. The browser keeps the choice after reload. Blocked storage still allows the current theme to change.
- Smart shelves select Icelandic Episodes, short Episodes, books and PDFs, or Archive. Home resets the shelf and status to Inbox.
- Theme controls stack below their label on narrow screens and keep each choice on one line. The desktop player starts after the sidebar so Feed & Settings stays clickable during playback. The narrow layout uses a sidebar drawer. Selecting a destination closes the drawer and palette.
- Read-along can cover Review without losing unsaved edits. Narrate again closes when opening Read-along.

## How to get to it (user POV)

Open the local web app. Add a link or file in Home. Use the sidebar or press Command+K to choose a screen. Use the theme button at the bottom of the sidebar or the theme controls in Feed & Settings.

## Driving it with preview tools and agent-device

1. Start the verifier and run doctor. Open an incognito preview tab. Check that the first Library request gets 401 and opens Feed & Settings. Save the development Client token. Check that Home opens, then capture it.
2. Add article.html through the Source bar. Wait for Ready. Check generated cover, Shelf/List, and title search. Type a full Chapter title such as EVENING one character at a time. The search input must keep focus when Continue and Making now disappear; clear search and check focus again. Add harbour-days.epub with Review enabled. Open Review Studio and confirm the Chapter editor.
3. Play the Ready Episode and open Read-along. Save two player Position readings to prove the clock moves. Pause, save a Bookmark, and open Notebook. Compare it with GET /api/bookmarks and test its jump action.
4. Open Voice Lab and Feed & Settings. Check the Voice list, Pronunciation dictionary, and the Feed URL. Use the sidebar to switch between screens. Do not rotate the token unless testing rotation.
5. Open the command palette. Search Notebook, select it with Enter, and check the screen. Repeat Home from the palette. Test Escape and the empty result state.
6. Choose Light, reload, and confirm the root data-theme and stored choice. Repeat Dark. At desktop and 390 px widths, capture Home, player, Read-along, Review, Notebook, Voice Lab, and Settings. Check horizontal overflow and the mobile drawer.
7. Follow the linked feature recipes for narration, Review submission, Narrate again, and media checks. Save screenshots, API reads, and media headers in the evidence directory. Close the tab and run down.

## Gotchas

- Read-along needs a loaded Episode with Timing files. Review Studio opens an Episode waiting in Review; with none waiting it returns Home.
- Theme browser operations live in browser/theme.ts. core/theme.ts only defines, parses, and toggles the theme.
- Navigation lives in navigationUpdate.ts. Palette rendering reads paletteItems.ts; it does not import update handlers.
