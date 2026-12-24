# Ava's goal-creation chat in the app (slice 15a2)

Approved by Rich Dec 23, 2026. Everything is behind `SHOW_AVA_GOAL_CHAT` (src/constants/maya/goalChat.ts), dev builds only until Rich says otherwise. The server side is the `maya-goal` Edge Function; its index.ts has the request and reply contract.

## Slices
1. **Built:** the flag, the request code (src/lib/mayaGoalApi.ts), her fields to a goal with steps (src/lib/mayaGoalPlan.ts), the bulk save (`createGoalTree`). No UI. Check: scripts/check-ava-goal-save.mjs.
2. Chat screen (board 17's style), the entry on the Create sheet, the fallback note, and the crisis screen (18c), which must ship with the chat.
3. Review card and save.
4. One `goalSaved` request per goal, her closing message, and the Success Team buttons.
5. Later: onboarding's first goal (34).

## Decisions
- **Entry (slice 2):** with no goals yet, + opens on Ava with a Skip to the form. Later goals: a "Set up with Ava" row at the top of the form, which carries over what is typed. **With Ava set to Off, she never opens on her own on the first goal; the "Set up with Ava" row stays.**
- **Fallback (slice 2):** unavailable goes to the normal Create form with a short friendly note. Proposed: once there are milestones, open the review card instead, because the form can't hold them.
- **Review card (slice 3):** the Create form's style, form-style rows with the milestones listed below. He can rename or remove a milestone; adding steps happens on the goal screen after saving. Saved with a button, never by typing. The button label is one constant (wording not decided).
- **Buttons (slice 4):** only when `showSuccessTeamChoice` is true.
  - Invite a partner: "Invite someone to cheer you on. You choose what they see."
  - Book a coach call (adult and coachBookable only): "A 20-minute call with an Achievement Coach." for a first call, "A 30-minute coaching call." for a follow-up.
  - Skip for now: "You can do this later from the goal."
- **Ava's notes are never saved to the goal:** a partner he shares it with could read them there.
- **Age is not sent:** the server reads it from the profile.
- **Chat ID:** one per chat, sent on every request. The server ignores it for now; daily limits will count by it.

## How her fields are saved
- Repeats, One time and Adds up are saved as the Create form saves them (docs/goal-types.md), with the same count limits: 12 a day, 21 a week, 60 a month. No type yet: One time.
- Milestones are steps and their steps are sub-steps. A milestone with amount, unit and period is a repeating step.
- Repeating goals and steps can't hold steps, so:
  - a repeating goal with milestones is saved as One time, with the repeating part as its first step (same name);
  - a repeating milestone with sub-steps is a plain step, with the repeating part inside it (same name).
- `firstStep` is the first step, unless it is already one of the milestones or sub-steps.
- One one-time step is Active (the first step, or the first milestone and its first sub-step); the rest are Not started. Repeating steps are always Active.
- A target date that has passed is left out.
- All rows go in one insert, then the repeating targets. If anything fails, the goal is removed again; if that fails too, the next save in the same app session removes it first.
