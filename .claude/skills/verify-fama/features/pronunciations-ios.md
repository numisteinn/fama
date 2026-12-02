# Pronunciation dictionary on iPhone

A User can search, add, edit, and delete Pronunciation rules in iPhone Settings. The API stores the rules for that User across devices.

## Sub-features

- Search by Term or Spoken as.
- Add or edit the Term, Spoken as, Language, and Case-sensitive setting.
- Swipe left on a rule and tap Delete. Confirm the deletion in the alert.

## How to get to it (user POV)

Open Settings, then Pronunciations. Tap Add rule to add a rule. Tap a rule to edit it.

## Driving it with preview tools and agent-device

Use the iPhone steps in [verify-fama](../SKILL.md). Make an evidence directory named `pronunciations-ios`.

1. Open Settings, then Pronunciations. Capture the list before adding a rule.
2. Tap Add rule. Enter `Fama` for Term and `Fah-mah` for Spoken as. Choose Icelandic and turn on Case-sensitive. Tap Save. Capture the row. Save the result of `fama-verify api GET /api/pronunciations` and check all four fields.
3. Search for `fah`. Check that `Fama` stays in the list. Search for `missing` and check that the list is empty. Clear the search.
4. Tap `Edit Fama`. Change Spoken as to `Fah muh` and tap Save. Leave Pronunciations and open it again. Capture the edited row and save another GET result. Check that the rule ID stayed the same.
5. Swipe left on the rule. Tap `Delete Fama`, then confirm Delete. Capture the resulting list and save the last GET result. Check that the API no longer returns the rule.
6. Restore the previous Server URL and Client token if changed. Close the device and run `fama-verify down`.

## Gotchas

- Run against the local verification API. The Worker does not need to narrate an Episode for this check.
- The API uses Term and Language to identify a rule. An edit to either field saves the replacement before it deletes the original.
