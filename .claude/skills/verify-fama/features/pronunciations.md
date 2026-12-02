# Pronunciation dictionary

A User can change how the Worker reads a term. Read-along keeps the original spelling in the Timing file. New Job and Sample claims use current rules.

## Sub-features

- Add, list, update and remove Pronunciation rules for one User.
- Apply a rule to every language or to one primary language. Choose whether the case must match.
- Narrate again with an edited rule. The Worker reuses Chapters that use no changed rules.

## How to get to it (user POV)

Use `/api/pronunciations` with a client token. Use Narrate again on a Ready Episode to hear a rule change in that Episode.

## Driving it with preview tools and agent-device

Use the local API and real Worker. Run `fama-verify up`, then `fama-verify doctor`.

1. Send `PUT /api/pronunciations` with `{"term":"Fama","spoken":"Fah-mah","language":"en"}`. Expect `200`. Save the rule and check it in `GET /api/pronunciations`.
2. Submit a Text Source with the sentence `Fama reads long stories aloud for everyone.` using `POST /api/episodes`. Run `fama-verify wait <episodeId>` and save the Ready Episode JSON. Read the Chapter's `timingUrl` and find `Fama` in the Segment text. Fetch the Chapter URL with `Range: bytes=0-` and expect `206`. Check that `ffprobe` reads its duration.
3. Change the rule's `spoken` to `Fah muh` with another `PUT`. Get the Episode's Document and send it back as the body of `PUT /api/episodes/<episodeId>/document` to queue Narrate again. Wait for Ready. Check that the Chapter and Timing file URLs changed, the audio bytes differ, and the Segment text is the same.
4. Delete the rule at `DELETE /api/pronunciations/<ruleId>`. Expect `204` and check `GET /api/pronunciations` again. Run `fama-verify down`.

## Gotchas

- The rule language uses the Document's primary language. Use enough text for language detection or supply a known Document in Review.
- The dictionary write takes effect on the next claim. Audio and Ready Samples already published stay available.
- The longest match wins at the same position. Match the term as it appears in normalized speech.
