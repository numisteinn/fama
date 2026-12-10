# Pronunciation dictionary on the web

Open the Pronunciation dictionary in Voice Lab to add, search, edit and delete Pronunciation rules for the current User.

## Sub-features

- Save a Term and its Spoken as value. Apply the rule to all languages, English or Icelandic. Set Case-sensitive if the case must match.
- Search by Term or Spoken as. Search ignores case.
- Edit the Spoken as value and case setting. Delete a rule from the list.

## How to get to it (user POV)

Select **Voice Lab** in the sidebar. The **Pronunciation dictionary** is below the Voice list.

## Driving it with preview tools and agent-device

Use a T3 preview tab on the local web app. Run `fama-verify up --no-worker`, then `fama-verify doctor`. Save the local API token in Feed & Settings.

1. Open Voice Lab. In the Pronunciation dictionary, capture the empty list and select `Save`. Expect an alert that asks for a term.
2. Fill `Term` with `Fama` and `Spoken as` with `Fah-mah`. Choose `English (en)`, check `Case-sensitive`, and save. Capture the rule in the list. Save `fama-verify api GET /api/pronunciations` and check the term, spoken value, language and case setting.
3. Enter `FAH-MAH` in `Search rules`. Expect the Fama rule. Enter `no match` and expect `No matching rules`. Clear the search.
4. Choose `Edit Fama, English (en)`. Check that the form contains the saved values. Change `Spoken as` to `Fah muh` and save. Read the API list again. Expect one rule with the same ID and the new spoken value.
5. Reload the page, return to Voice Lab and check that `Fah muh` is visible. Choose `Delete Fama, English (en)`. Capture the empty list and save the API list again. Expect the rule to be absent.
6. Check that focus moves to `Search rules` after deletion. Close the preview tab and run `fama-verify down`.

## Gotchas

- The API identifies each rule by Term and Language. To change either field, add a rule with the new values and delete the old rule.
- The Worker uses current rules on its next claim. See [Pronunciation dictionary](./pronunciations.md) for audio verification.

## Voice Lab

Choose a catalog Voice as the default; return Home and check the Add bar. Play a Voice preview, start Episode playback, and confirm that the preview stops. Opening Read-along fetches rules when absent; matching text has dotted underlines.
