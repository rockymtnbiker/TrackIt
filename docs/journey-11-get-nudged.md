# TrackIt: journey 11, get nudged (complete, Dec 2, 2026)

Where this doc differs from journey 11 in docs/user-journeys.md, this doc wins.

## Decided Dec 2: when the notification ask (41) appears
- New user path: First goal (34) → Create goal → Notification ask (41) → Home. Yes, remind me or Not now both go to Home.
- Invited friend: first goal, Share goals (49), then 41, then the Partner screen.
- **Skip for now** on 34 goes to the empty Home with no ask; the ask appears after he creates his first goal later.
- **Add more details** on 34 goes to goal details; the ask appears when he finishes the details and leaves that screen.
- Not drawn: the mockup still sends Skip for now to the empty Home and Add more details to Details with no ask.

## Decided and drawn Dec 2: Settings: Notifications (30, 30b, 30c)
- **Reminders:** a three-way choice, Daily check-in (default), Per goal, Off.
  - Daily check-in shows a Check-in time row (default 8:00 PM), sent only if something is left that day.
  - Per goal: each goal gets an optional reminder time on its Details screen (30b, 9, 57, 9d).
  - Off: no reminders except the other types below.
- **Weekly reflection:** toggle plus Day and time (default Sunday 7:00 PM).
- **People:** Messages and invites (immediate); Partner and group activity (kudos and wins immediate, group summary once a day). The two old rows Partner activity and Group activity are now one.
- **Other:** Gentle nudges (every 8 days after a lapse, stopping after 5).
- **Phone has notifications off (30c):** a blue banner at the top: "TrackIt can't send reminders because notifications are off on your phone." with a **Turn on in Settings** link (wording chosen by Rich, Dec 2).
- All toggles default on. In the mockup the time rows and toggles don't open pickers.

## Decided and drawn Dec 2: per-goal reminder (Details 9 and 57, sheet 9d)
- The old Reminders toggle on goal Details became a **Reminder** row showing a time (for example 7:00 AM) or Off. It opens a time wheel sheet (9d) with the note "Used when reminders are set to Per goal.", a Remove reminder link (back to Off) and Done.
- On every goal, but only used when Settings is on Per goal; the time is kept if he switches modes.
- Skipped if that goal is already done for the day. A weekly goal with planned days reminds only on those days. A group goal follows his connected personal goal, so he sets the time there.
- Left out: more than one reminder per goal, and repeat reminders.
- Mockup: Done and Remove reminder both return to Details, which keeps showing 7:00 AM. The Off state is not drawn.

## Notification wording (approved by Rich, Dec 2)
- Daily check-in: "2 things left today. Got a minute?"
- Per goal: "Time for: Run 4 times a week"
- Weekly reflection: "Your week is ready to look back on."
- Lapse nudge: "No rush. Your goals are right where you left them."
- Message: "Sam sent you a message"; invite: "Sam invited you to be partners"
- Group summary: "Saturday runners: 3 new runs and 2 messages today"
