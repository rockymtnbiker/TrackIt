# TrackIt: status after the journey walk (Dec 2, 2026)

**This doc wins over docs/screens-and-decisions.md where they differ.** That doc was saved from Nov 30 and says "105 boards".

## Where things stand
- All 12 journeys and the Maya layer are walked against the canvas. The app name stays **TrackIt** for now.
- The canvas "TrackIt — fresh-eyes layout and screens" (https://claude.ai/artifact/UZGgKV68iz9Yo6ivTrTFyB) has **138 boards** (390×844).
- AI provider for Maya: **OpenAI**. Maya AI is not built yet.
- Privacy policy and Terms drafts exist (attorney review before the App Store release; not needed for TestFlight with hand-picked testers).
- First version 2 target: TestFlight, hand-picked adult testers, coaching (free) and Maya AI included.

## Screens added since the Nov 30 screen index
- **Home:** 1g Home: kudos on a goal, 1h Home: who sent kudos (sheet), 36 Home: welcome back (replaces the old Welcome back and Fresh start screens).
- **You and settings:** 27 Learn (revised), 27a and 27b Learn scrolled, 28 Settings (rebuilt), 28a Blocked people, 30 Notifications (rebuilt), 30b Notifications: per goal, 30c Notifications: phone has them off, 65 Screen name, 65a Screen name taken, 65b Screen name locked, 66 Your icon, 67 Login, 67a Login: Apple or Google, 68 Help and feedback.
- **Goal Details:** 9 and 57 now have a Reminder row; 9d Details: reminder time (sheet).
- **People and partners:** 5c People: a blocked partner, 5d Kudos: pick one (from People), 5e People: kudos sent, 5f People: kudos received, 5g People: kudos received (several), 19d Partner: block, 19e Partner: you blocked them, 19f Partner: they blocked you, 19g Report a person, 19h Kudos: pick one (from Partner), 19i Partner: kudos sent, 19j Partner: Sam has been quiet.
- **Groups:** 21k member actions for a non-admin viewer (Report, Block), 21l block a member, 21m a blocked member in the list, 21n unblock a member, 21p press and hold a chat message (Report message, Block). 21g and 21g2 gained Report and Block links.
- **Maya:** 18b Ask Maya: daily limit, 18c Maya: crisis response (placeholder wording).
- **Removed:** 37 Fresh start (no fresh start journey).

## Decisions that override the older docs
- **Settings (28):** Login, Blocked people, Notifications, Maya, Help and feedback, Privacy policy, Terms, Log out and Delete account (type DELETE to confirm; not drawn). Removed from Settings: Screen name (edited on You), Birthday, Privacy and sharing, week start, What's coming. Learn is a list of 20 training videos Rich will produce, with a TrackIt section first.
- **You:** a top-level tab (Dec 4): no back arrow, and the bottom bar shows with the letters circle active. Wording: Past goals "Achieved and closed", Badges "Goal achieved". Screen names: taken-name message, one change per 30 days (65a, 65b). Icon: any two letters, shown everywhere his icon appears, no filter; the photo and gallery rows stay, labelled "Coming soon". Word filter applies to screen names, group names and messages (not icon letters).
- **Learn entry point:** the Learn row on You, reading "Short videos on setting and reaching goals." No help icon on Home. Maya can occasionally point to a matching video, only videos that exist.
- **Block and report (Apple requires it):** blocking does not end a partnership; a blocked partner stays in the list marked Blocked; only the blocker can unblock; messages, kudos and shared goals pause both ways; the blocked person isn't notified and sees "Sam isn't available". Reports go to support, and Rich reads them by email at launch.
- **Journey 10 (lapse):** the only return experience is a welcome back message on the normal Home after **12 days** with no login ("Welcome back, Jordan. Your goals are right where you left them.", blue, dismissible with ×). No fresh start. Lapse push every 8 days, up to 5.
- **Journey 11 (nudges):** the notification ask comes after the first goal is created, even if skipped earlier; Reminders are Daily check-in (default), Per goal or Off; per-goal times are set on goal Details.
- **Journey 12 (kudos):** 👏 Well done, 🔥 On fire, 💪 Strong, 💯 Perfect, sent from the People banner or the Partner screen. Every kudos belongs to a goal (the Partner screen's Send kudos button shows only when that partner has a recent win). Several received kudos collapse to "3 new kudos" and open a list showing who sent what for which goal (5g). Received kudos stay on Home as a chip on that goal's card in the week received, opening a who-sent-what list (1g, 1h). A kudos also shows in the one-on-one chat as a small centered line; no kudos in groups for now. One kudos per win; none while blocked; push "Sam sent you 🔥". The quiet-partner prompt offers Message Sam, not kudos.
- **Maya:** wording is AI-generated within rules; only the daily-cap message and the crisis screen are fixed app text.
- **Coaches are employees of Turley Studios**, trained by Rich and Brittany. Coaching is free during testing; pricing, payment and refunds are not decided.

## Still open
- Separate support email before public launch; domain for universal links; attorney review before the App Store release.
