# Up Next

The API stores one ordered list of Episodes for each User. The User's devices can read the same list and add, move or remove entries.

## Sub-features

- Add an Episode at the start with `next` or at the end with `last`. Repeat the action to check that the Episode appears once.
- Replace the list to set its order. The first occurrence of each ID stays. Send an empty list to clear it.
- Remove an entry. Delete an Episode to check that its entry also disappears.
- Check the 200-Episode limit and owner isolation in `apps/api/src/routes/queue.test.ts`.

## How to get to it (user POV)

Use the client token with the four Up Next endpoints in `docs/api.md`. This recipe checks the API.

## Driving it with preview tools and agent-device

1. Start `fama-verify up --no-worker` and run `fama-verify doctor`.
2. Use `fama-verify api POST /api/episodes` twice with `Content-Type: application/json` and body `{"source":{"_tag":"Text","title":"Harbour","text":"The harbour is quiet."},"voice":null,"speed":1}`. Record the two returned IDs as A and B.
3. Read `GET /api/queue`. Expect `{"episodeIds":[],"updatedAt":null}`.
4. Use `fama-verify api POST /api/queue/items` with body `{"episodeId":"A","placement":"last"}`, then send B with `placement` set to `next`. Repeat the B request. Read `GET /api/queue` and check the order is B, A.
5. Use `fama-verify api PUT /api/queue` with body `{"episodeIds":["A","B","A"]}`. Read `GET /api/queue` and check the order is A, B.
6. Delete A with `fama-verify api DELETE /api/episodes/A`. Read `GET /api/queue` and check only B remains. Remove B with `fama-verify api DELETE /api/queue/items/B`, then repeat that call. Both return the empty queue.
7. Save the request results and GET responses under `$EVIDENCE/up-next/`. Run `fama-verify down`.

## Gotchas

- Replace A and B in each request with the returned Episode IDs. Pass `-H 'content-type: application/json'` on each request with a JSON body.
- An Episode in any Job state can enter Up Next. The API check needs no audio.
- To measure local D1 latency and count batches, run `pnpm --filter @fama/api test src/routes/queue.test.ts`.
