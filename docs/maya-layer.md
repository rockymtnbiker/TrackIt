# TrackIt: the Maya layer (Dec 2, 2026)

Maya is an AI voice across the app, not a destination. Her wording comes from the AI, guided by rules. Only text the app itself controls is fixed. **Maya AI is not built yet; version 1's Maya is scripted.** Provider: OpenAI, called from a Supabase Edge Function (the key never goes in the app).

## Behavior rules (from the journey docs)
- An automated assistant, never a person. Not a counselor, therapist, doctor, lawyer or financial adviser.
- Sees only his goals, whys, progress, streaks and reflection notes. Never chats with partners, groups or coaches.
- No saved conversations and no memory between conversations (the app does not save them; the weekly recap and what he decides in a reflection are saved as part of the reflection). The reflection mood check is not stored beyond the session.
- Up to 8 exchanges per conversation (wrap-up told at 7, input closed at 8, closing message points to a coach if nothing is decided). 3 conversations a day.
- Levels in Settings: Off, Occasional (default), Lots.
- Weak-why challenge on Create goal (screen 44): see docs/screens-and-decisions.md.
- She treats all goals equally and reviews goals in Reflect conversations with the rules in docs/screens-and-decisions.md.

## Already on the canvas
Settings 29 (Off, Occasional default, Lots), Home comment card and quiet state (1f), Ask Maya 17 and wrap-up 18, weak-why challenge 44, Reflect conversation 13d to 13g, Maya-off versions 4b, 13b, 14b, closed-goal talk 11b.

## Drawn Dec 2
- **18b Ask Maya: daily limit.** After 3 conversations in a day the sparkle stays tappable and opens a sheet: "I'm taking a break for today. You've used your 3 chats, and I'll be back tomorrow." The input reads "Maya's taking a break, back tomorrow." Resets at midnight local time.
- **18c Maya: crisis response.** Fixed app text, not AI-generated. Calm message, Call or text 988, Text HOME to 741741, "If you are in immediate danger, call 911", Back to my goals. Input reads "This chat has paused." **Wording is a placeholder for the lawyer to approve;** US numbers only for now.

## Rules, not drawn
- **Redirects** (feelings or counseling, medical, diet, legal, money, relationship advice, homework, other users): AI behavior, a short line back to his goals. No script and no screen.
- **Crisis detection** triggers the fixed crisis screen, regardless of exchange count or daily cap.
- **Teens:** same screens, stricter safety layer behind the scenes; no age-based Maya tailoring; handoff goes to a partner or Learn where coach booking is off.
- **Maya off:** existing Maya-off screens apply.
- **Pointing to Learn videos.** When a video fits what he is working on, Maya can mention the video by title, as a link that opens it in Learn. She does this only occasionally, and with Maya Off nothing changes. **She only refers to videos that exist.** Rich keeps her list: as he records each video he adds it (title and topic). Not drawn.

## Open for the provider and lawyer (later, not needed for TestFlight)
OpenAI retention (API data is not used for training by default; abuse-monitoring logs up to 30 days), minimal safety logging of flagged exchanges, crisis wording and non-US numbers, teen limits.
