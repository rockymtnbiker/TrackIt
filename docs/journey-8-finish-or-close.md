# TrackIt journey 8: finish or close a goal (decided Nov 28, 2026; header updated Nov 30)

This replaces the older journey 8 text in docs/user-journeys.md (Nov 25 version, which used "Mark done", "Close all remaining steps?" and a seven-reason list) and the old screens 11 and 12. Screens are on the canvas "TrackIt — fresh-eyes layout and screens", in the row "Finish or close a goal".

## One word per ending
| Ending | Word everywhere | Meaning |
|---|---|---|
| He did it | **Achieved** | status, screen, Past goals filter, data value |
| He stopped | **Closed** | status, Past goals filter, data value |
| Not started / in progress | **Pending**, **Active** | set automatically, never picked |

- "Done" is retired from the UI and the data: the database value `done` is renamed `achieved` (one migration). `actual_end_date` stays the single end date for both endings.
- "Close" is only for walking away. Nothing says "close" for finishing.
- Data change needed: allow status `closed`; store the close reason category, plus the goal's age and progress % at close; mark a step as skipped (for "No longer needed").
- Pending becomes Active automatically on the first log and does not revert (unchanged). Guided-setup goals start Active.

## Where status is set
- **Goal Details (9, 57)** has a Status row at the top (a blue "Active" pill, tap to change). It replaces the old "Close this goal" row, which is gone.
- **Status sheet (62):** Active (working on it), Achieved (you did it), Closed (you're letting it go). Pending is never a choice. Achieved goes to screen 16; Closed goes to the reasons sheet (11).
- **Shortcuts to the same Achieved screen:** the Home circle on a one-time goal with no steps opens "Mark as achieved?" (64) (**Dec 16:** replaced by the progress sheet: "Where do you think you are now?", the slider and Save, which only stores the percent, then Mark as achieved ("You did it"), Mark as closed ("You're letting it go", the close-reason sheet), Cancel; the goal screen's ring opens the same sheet); when the last step is checked, "All steps checked" asks "Ready to mark it achieved?" (63); the target-date banner (54) opens "Did you achieve your goal?" (55). Each has a way out: **Not yet** closes the nudge, the goal stays Active and he lands back where he was. A nudge shows once per trigger; checking all steps again after adding a step brings it back. In the mockup 63 and 64 send Not yet to Home; 55's Not yet still opens the date wheel to pick a new date.
- Single full path to learn: Details → Status. The circle and the nudges are shortcuts.

## Achieved (16, 16b)
- The celebration comes first: ring at 100%, "Congratulations!", "You achieved: [goal]", stats, and a Maya line (placeholder: "You stuck with it for 14 weeks. That's real follow-through."; with Maya off the system writes a plain line).
- If steps are still open, a block on the same screen asks "What would you like to do with your 2 open steps?" with three choices applied to all of them: **No longer needed** (steps marked skipped), **Already achieved** (steps marked complete), **Leave them** (steps stay open, come back to them any time). Leave them is preselected, so he never has to answer to finish. "Finish anyway" and the separate open-steps sheet (old screen 12) are gone.
- Buttons: Finish (filled, goes to Home), then text links Set a new goal and a share link.
- **Sharing the win (decided Nov 28):** the share link is **Share with partners** (16), never one partner's name. It shares the win with every partner the goal is shared with, in one tap. A group goal (16b) says **Share with the group** instead. Shown only when the goal is shared with someone: a goal with no partners and no group has no share link. In the mockup 16's link opens the Partner screen and 16b's opens the Group; the real action posts the win (a kudos banner for partners, journey 12) and needs no extra screen.
- A repeating goal that became a routine is marked Achieved (a win). The earlier idea of "It's a routine now" as a close reason was dropped.
- Goal stays on Home for the rest of the week, then moves to Past goals.

## Closed (11, 11b)
- Closing never touches the steps. They stay exactly as he left them so he can come back and finish.
- **Reasons sheet (11):** "Close this goal?" "What best describes why? This stays private. Your steps stay as they are." Six single-select reasons: It wasn't important enough to me; I wasn't making the progress I hoped for; I couldn't figure out how to get there; Life got in the way; I replaced it with a different goal; Something else. Close goal is the filled button; Keep it is a text link. (This replaces the Nov 24 seven-reason list; "I didn't have the time" and "My situation changed" merged into "Life got in the way".)
- **Maya (11b), new:** after closing for one of the stuck reasons (progress, or couldn't figure out how), a "Goal closed" screen says the goal is in Past goals with its steps saved, then Maya asks "Sometimes finishing a goal just doesn't seem to make sense anymore. Want to talk through what changed or what got in the way? Let's figure out a better path forward." Buttons: Talk it through with Maya (filled, opens her goal conversation) and Not now (text link, goes to Past goals). Other reasons go straight to Past goals. With Maya off, no Maya screen. Closing is complete before she appears; she never blocks it. Where a stuck close points to a coach rather than Maya is still open.
- Closed goals do not celebrate and do not count toward badges or streaks.

## Past goals (25, 25a)
- 25 keeps the All / Achieved / Closed filters; rows now open a detail screen.
- **25a (closed goal, read-only):** name with a Closed pill, "Closed Oct 31 · lasted 4 weeks", Why, Progress at close, the reason ("only you see this"), and the open steps as they were. **Reopen goal** is the filled button; the note says it comes back as Active with steps as he left them. Reopen exists for achieved goals too (decided Dec 4, replacing "closed goals only"): an achieved goal's detail has the same Reopen goal button and note. Reopening an achieved goal makes it Active, clears its end date and the 100% that achieving set on a one-time goal, keeps its steps as they are (checked steps stay checked, skipped steps stay skipped), does not reconnect it to a group and keeps any badges earned. Both land on the goal's Details tab. An achieved goal's detail is not drawn.

## Home: goal with no next step (1e)
- A goal that uses steps, is Active or Pending, and has no open step shows a quiet blue-tinted row under its goal row: "[Goal]: what's the next step?" with a small **Add a step** pill that opens the Steps tab (the add-step sheet). No dismiss; it disappears when a step is added. It does not show for repeating habit goals with no steps, one-time goals with no steps, or Achieved or Closed goals. Maya idea (not drawn): the add-step sheet offers "Ask Maya for ideas" as a text link. No coach prompt here; the coach card on People covers stuck.
- Since the Nov 30 Home redesign (docs/home-version-2.md), 1e uses the new Home layout and the row sits inside the goal's own card, under the parent header row.

## Proposed, not confirmed by Rich
- Closing a goal does not notify partners; an Achieved goal appears to partners as a win (kudos banner, journey 12).
- Closing or achieving a goal connected to a group goal disconnects it (runs already counted stay in group totals); his own activity goes to Past goals with the group tag.

## Not drawn / open
- Pending shown on Details (the Status row is drawn as Active only); the Achieved read-only detail in Past goals; Maya's line wording and the Maya-off line; how a stuck close points to a coach; confirm "Not yet" on 63 and 64 returns to the screen he was on; the date wheel path on 55's Not yet; skipped-step display in Steps and on a reopened goal; what a group goal's achieved screen looks like for the admin who closes the group goal itself (16b is a member's copy).
