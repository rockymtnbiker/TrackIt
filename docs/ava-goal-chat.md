# Ava's goal-creation chat in the app (slice 15a2)

Approved by Rich Dec 23, 2026. Everything is behind `SHOW_AVA_GOAL_CHAT` (src/constants/maya/goalChat.ts), dev builds only until Rich says otherwise. The server side is the `maya-goal` Edge Function; its index.ts has the request and reply contract.

## Slices
1. **Built:** the flag, the request code (src/lib/mayaGoalApi.ts), her fields to a goal with steps (src/lib/mayaGoalPlan.ts), the bulk save (`createGoalTree`). No UI. Check: scripts/check-ava-goal-save.mjs.
2. **Built:** the chat (src/components/AvaGoalChatView.tsx, board 17's style) and the crisis screen (AvaCrisisView.tsx, 18c) inside the Create sheet, both entries, the fallback and the message limit. Logic: src/lib/mayaGoalChat.ts and useAvaGoalChat.ts. Check: scripts/check-ava-goal-chat.mjs.
3. **Built, then replaced by slice 5:** the review card on its own screen.
4. **Built, then removed by slice 15a2-11:** her closing message after the save and the Success Team buttons.
5. **Built:** everything in the chat thread, nothing over it: the goal summary with Save goal (src/components/AvaGoalSummary.tsx). Logic: src/lib/mayaGoalReview.ts and useAvaGoalChat.ts. Check: scripts/check-ava-goal-summary.mjs. Slice 15a2-11 made the save button become Done and added the invitation card (AvaInviteCard.tsx, src/lib/avaInvite.ts). Check: scripts/check-ava-goal-invite.mjs.
6. Later: onboarding's first goal (34).

## Decisions
- **Entry (slice 2):** with no goals yet, + opens on Ava with a Skip to the form. Later goals: a "Set up with Ava" row at the top of the form, which carries over what is typed. **With Ava set to Off, she never opens on her own on the first goal; the "Set up with Ava" row stays.**
- **Fallback (slice 2):** unavailable goes to the normal Create form with a short friendly note. With a summary in the chat (slice 5), the chat stays and the summary can still be saved.
- **Goal summary (slice 5, replaces the review card):** in the thread under her message, in the Create form's fields and the app's own words (steps, never "milestone", "first step" or "kind of goal"). He can change the wording and remove steps; adding steps happens on the goal screen after saving. Saved with a button, never by typing. The label is one constant, "Save goal" (`AVA_SAVE_LABEL`).
- **Invitation card (slice 15a2-11, replaces the closing message and its buttons):** fixed words from the app, always shown after a save. "Want to share it with someone who'll cheer you on?" with Invite a partner and Book a coach call (adult and bookable only). No Skip for now: Done is the way past it.
- **Ava's notes are never saved to the goal:** a partner he shares it with could read them there.
- **Age is not sent:** the server reads it from the profile.
- **Chat ID:** one per chat, sent on every request. The server ignores it for now; daily limits will count by it.

## The agreement before the first chat (slice 15a2-12)
- "Before you chat with Ava" (src/components/AvaAgreementView.tsx, words in `AVA_AGREEMENT_COPY`) shows in place of the chat for both entries, until he taps Agree and continue. Nothing goes to maya-goal before that, a goal already typed on the form included.
- Remembered on the phone per account (src/lib/avaAgreement.ts), so a new phone or a reinstall asks again.
- Continue without Ava shows the form with what he typed. It is not remembered: choosing Ava asks again.
- If what is sent, who it goes to or how long it is kept changes, change the words and ask everyone again (a new storage key).

## How the chat behaves
- She opens with a fixed line shown by the app (`AVA_OPENING`, the same as scripts/chat-maya.mjs). No request until he writes.
- From "Set up with Ava" with a goal already typed, that text is sent as his first message, and his why, type, amount and date go along in the fields. The form's untouched "once a week" does not.
- Skip fills the form with what the chat has and keeps the chat, so the row returns to it while the sheet is open.
- No connection or a timeout (60 seconds): one Try again per message. A second failure, or any other problem, opens the form with a short note.
- The form can't hold steps. The note says to add them after creating the goal.
- **30 messages per chat** (`MAYA_MESSAGES_PER_CHAT` in the app, `MAX_USER_MESSAGES` in the function). With 3 or fewer left, a line above the input counts them down.
- After her reply to the 30th the input goes away. With a summary, the save button stays pinned, and Save goal, Save changes and Done still work. Without one, a button leads to the form, filled in. The function still refuses a 31st.
- Crisis: the chat is dropped and only fixed text shows. "Call or text 988" asks which. Back to my goals goes to Home. **The wording is a placeholder for the lawyer.**
- + opens on Ava only when he has no goals at all, not even ended ones or a group's. If the goals don't load in 4 seconds, the form opens.

## How the chat scrolls (slice 15a2-8)
Logic: src/lib/chatAnchor.ts, which shares its anchor rule and the ↓ button with the version 1 chat (mayaTurnScroll.tsx). Check: scripts/check-ava-goal-scroll.mjs.
- Her new message goes to just below the header. If it and everything under it fit on screen, the bottom shows instead.
- After that nothing added or changed in the thread moves the scroll; saving doesn't either. When he sends a message, the end is followed until she answers.
- Nothing in the app moves the thread while his finger is on it.
- Opening the keyboard keeps the bottom in view only if he was at the bottom.
- ↓ shows while there is more below, and goes to the end.
- A summary line being edited stays above the keyboard, until he scrolls away from it; while it is open, nothing else scrolls.

## How the goal summary behaves
- It appears when the goal is first ready, and there is one from then on (slice 15a2-7). When a reply changes anything in the goal, a new one replaces it under that message; when she only answers a question, it stays where it is.
- **Save goal is pinned above the input** from the first summary on (Rich's exception to never pinning a button), and always saves the latest summary. After a save it becomes Done, with a small "Saved ✓" above it, and "Save changes" once something in the goal is different.
- **Step dates:** a step can have its own target date, on the step, changed with the date wheel or removed. Never a sub-step or a step that repeats. Saved as the step's `target_end_date`; one that has passed is left out.
- Money reads "$20,000"; other totals "500 miles in total".
- A pencil marks each line he can edit: name, why, steps and sub-steps. A line left empty goes back as it was; the remove control is what drops a step. The target date uses the date wheel. The amount is only text: he changes it by telling Ava.
- His edits are the chat's saved fields, sent with his next message. The summary is locked while she answers and while it saves.
- When a step he has her remove or reword was also her first step, her reply can still carry the old one as `firstStep`. The app drops it, so it doesn't come back as a step of its own.
- Save works once per tap. On failure the chat and summary stay and the button reads "Try again".
- Ava unavailable, or the message limit, with a summary showing: a short note, and Save still works.

## Saving without closing the chat (Dec 28)
Logic: src/lib/mayaGoalLink.ts (which step is which row) and `updateGoalTree` in src/lib/goalTreeApi.ts.
- Save goal saves, and the chat and summary stay open. Changes by him or Ava after that are saved to the same goal with Save changes.
- Rows are updated in place, and only the fields that changed since the last save. Status, start dates, progress and logs stay; Active moves to another step only while the step is as this chat saved it.
- Her fields have no ids, so after every change each step is matched to its row: by name, then by place (a step in other words where the old one was is the same step).
- A step gone from the summary is deleted only if this chat created it. If he added a step of his own under it elsewhere, it stays.
- A repeating goal or step that gets steps passes its logs to its repeating part, and keeps that part if the other steps go again.
- Save changes is several requests, not one transaction (that would need SQL). After a failure, Try again writes everything with the same ids, so nothing is saved twice.
- **Top right:** Cancel until the first save (Skip to the form is on the left), nothing while everything is saved, and Close while there are changes that aren't. Close asks: Save, Discard or Cancel. Save saves and leaves; Discard leaves the goal as it was last saved. After he has written something the sheet can't be swiped down; Android's back does the same as Done or Close.

## The invitation card and Done (Dec 29)
- The card is pinned above Done, outside the scroll, from the first save on. It hides while the keyboard is up.
- **Invite a partner and booking open on top of the chat** (full-screen, in the same stack), so the chat, what he typed and its scroll stay as they were. Every way out of them returns to it.
- A choice goes away once it is completed, for the rest of that chat: an invite sent (closing the share sheet without sharing doesn't count; the app can't tell for Messages), or a call booked. With none left, there is no card. After booking, requests send coachBookable false.
- **Invite a partner shares nothing**, this goal included: the invite carries no goal, and he shares goals himself once the partner has joined.
- **Book a coach call** opens the usual flow with this goal chosen. It shows only for a known adult age, with booking on and no call already booked; it is also hidden when his calls can't be read. Requests send coachBookable false in the same cases, so Ava doesn't offer what the app can't open.
- **Done** goes straight to Home with the goal-added toast, or to Wrap up without it when he started there.
- The app no longer asks for her closing message (`goalSaved`). The function can still write one, and her instructions still have the section; neither is used.
- Crisis after a save shows 18c; the goal stays saved, and there is no toast.

## How her fields are saved
- Repeats, One time and Adds up are saved as the Create form saves them (docs/goal-types.md), with the same count limits: 12 a day, 21 a week, 60 a month. No type yet: One time.
- Milestones are steps and their steps are sub-steps. A milestone with amount, unit and period is a repeating step.
- Repeating goals and steps can't hold steps, so:
  - a repeating goal with milestones is saved as One time, with the repeating part as its first step (same name);
  - a repeating milestone with sub-steps is a plain step, with the repeating part inside it (same name).
- `firstStep` is the first step, unless it is already one of the milestones or sub-steps. How often, spaces and punctuation don't count: "Work out daily" and "Workout, once a day" are the same step, saved once with her step's repeat.
- One one-time step is Active (the first step, or the first milestone and its first sub-step); the rest are Not started. Repeating steps are always Active.
- A target date that has passed is left out.
- Dates are stored as YYYY-MM-DD and always shown like "Jun 30, 27" (`formatDate` in src/utils/date.ts), also when Ava writes one in a message.
- The first save: all rows go in one insert, then the repeating targets. If anything fails, the goal is removed again; if that fails too, the next save in the same app session removes it first.
