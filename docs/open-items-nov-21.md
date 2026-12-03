# TrackIt — open items (Nov 21, 2026)

Superseded by docs/open-items-nov-23.md; kept for completeness.

Picked up from Rich's late-night notes. Everything is committed, pushed and published as of Nov 21.

## Chat testing (not finished)
- Chat sender bug: all messages look like they came from the logged-in account. Fix prompt given; check group_messages.sender_id.
- A 10-digit number can't be sent in chat. That's expected if the group has a member who is 13–17, has no age, or chose "Prefer not to say". The test accounts may have a blank age. Repeated refusals should still count toward a freeze (2 a day, 3 a week, 5 a month) — check moderation_flags after the 2nd refusal.
- Spellcheck: the last word should be autocorrected before Send (like iMessage). Needs a fix on the chat TextInput.

## Age
- Replace age ranges with a birthdate at sign-up. Remove "Prefer not to say".
- Under 13 can't sign up. Note: the FTC recommends a neutral age screen (ask for birthdate without saying "you must be 13+" up front, so kids don't just lie), then block under-13 and don't let them retry.
- Parent approval for teens: in Texas/Utah/Louisiana, Apple handles age and parental consent and passes it to the app (Declared Age Range API). Decide whether to add a parent-email approval for 13–17 elsewhere.

## The app feels crowded
- Rich's son was turned off by how much is going on.
- Next: list every screen and feature, decide what's core for launch, and hide or defer the rest. Get specifics from his son (first impression, what confused him).

## Still on the launch list
- Production Supabase database, privacy policy, lawyer review of age handling, App Store listing (name, icon, screenshots), submit by mid-December.
- Maya: finish the Health flow; one generic Maya path for the other areas.
