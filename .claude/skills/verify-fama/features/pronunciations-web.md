# Pronunciation dictionary on the web

Open Pronunciations in Settings to add, search, edit and delete Pronunciation rules for the current User.

## Sub-features

- Save a Term and its Spoken as value. Apply the rule to all languages, English or Icelandic. Set Case-sensitive if the case must match.
- Search by Term or Spoken as. Search ignores case.
- Edit the Spoken as value and case setting. Delete a rule from the list.

## How to get to it (user POV)

Open **Settings**, then select **Pronunciations**. Use **Close** or Escape to return to Settings.

## Driving it with preview tools and agent-device

Use a T3 preview tab on the local web app. Run `fama-verify up --no-worker`, then `fama-verify doctor`. Save the local API token in Settings.

1. Open Settings, then Pronunciations. Find the dialog named `Pronunciations`, capture the empty list, and select its `Save` button. Expect an alert that asks for a term.
2. Fill `Term` with `Fama` and `Spoken as` with `Fah-mah`. Choose `English (en)`, check `Case-sensitive`, and save. Capture the rule in the list. Save `fama-verify api GET /api/pronunciations` and check the term, spoken value, language and case setting.
3. Enter `FAH-MAH` in `Search rules`. Expect the Fama rule. Enter `no match` and expect `No matching rules`. Clear the search.
4. Choose `Edit Fama, English (en)`. Check that the form contains the saved values. Change `Spoken as` to `Fah muh` and save. Read the API list again. Expect one rule with the same ID and the new spoken value.
5. Reload the page, return to Pronunciations and check that `Fah muh` is visible. Choose `Delete Fama, English (en)`. Capture the empty list and save the API list again. Expect the rule to be absent.
6. Press Escape. Check that Settings is still open and focus returns to `Pronunciations`. Close the preview tab and run `fama-verify down`.

## Gotchas

- The API identifies each rule by Term and Language. To change either field, add a rule with the new values and delete the old rule.
- The Worker uses current rules on its next claim. See [Pronunciation dictionary](./pronunciations.md) for audio verification.

## Voice Lab

Open Voice Lab. The page fetches rules and shows the same dictionary form inline. Run the add, search, edit and delete steps above here too. Choose a catalog Voice as the default; return Home and check the Add bar. Play a Voice preview, start Episode playback, and confirm that the preview stops. Opening Read-along fetches rules when absent; matching text has dotted underlines.
