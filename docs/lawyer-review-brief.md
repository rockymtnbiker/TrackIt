# TrackIt: lawyer review brief (Dec 2, 2026)

A single list of everything the design has parked for a lawyer, so one review can cover it. It states what the app does, what is decided, and the question for the lawyer. Claude is not a lawyer; guideline and law references are pointers to confirm, not advice. **Not needed for TestFlight with hand-picked testers (Rich, Dec 2); needed before the App Store release.**

The app: TrackIt (name stays for now), a goal tracker by Turley Studios. Target market Gen Z, mostly 18 to 29; teens 13 to 17 are allowed but aren't the target. Features that matter legally: sign-up with birthdate, partners and groups with chat, an AI assistant (Maya, run on OpenAI), paid one-on-one goal coaching by video, notifications, account deletion.

## 1. Privacy policy and terms (drafted, needs review)
- Claude wrote first drafts on Dec 2: docs/privacy-policy-draft.md and docs/terms-of-use-draft.md (also Docs in the project). Bracketed items in them are open facts or lawyer choices.
- Open in the drafts: support and privacy contact (separate address before launch; the test address is a plus-address on Rich's Gmail), seller entity name and address (LLC and D-U-N-S in progress), analytics and crash tools, backup and report-record retention, whether flagged crisis messages are logged, governing law (Colorado suggested, not confirmed), liability cap, coaching payment and refund terms.
- **Questions:** review and correct both drafts; what the policy must say for Apple and Google; which jurisdictions to cover (US only at launch? state laws such as California); any rights notices needed (access, correction, deletion, opt-out of sale or sharing).

## 2. Maya (AI assistant)
What it does: sees only his documented goals, whys, progress, streaks and reflection notes. Never sees chats with partners, groups or coaches. The app does not record or save her conversations, and she has no memory between conversations. Capped at 8 exchanges a conversation and 3 conversations a day. Presented as an automated assistant, not a person. She is not a counselor, therapist or coach and redirects medical, diet, legal, money, mental health and relationship questions.
- **Data to the AI provider: OpenAI (API).** Goal data and each conversation go to OpenAI. OpenAI's published terms (read Dec 2, 2026, https://developers.openai.com/api/docs/guides/your-data): API data is not used to train models unless the customer opts in; inputs and outputs may be retained up to 30 days for abuse monitoring, longer if the law requires; Zero Data Retention or Modified Abuse Monitoring exist only for approved customers. **Questions:** is the policy wording right (the app doesn't save the conversation, but OpenAI may hold a copy up to 30 days); whether to apply for Zero Data Retention; a data processing agreement with OpenAI; what to say for teens.
- **Safety logging.** Minimal logging of flagged exchanges might be needed. **Question:** does that conflict with the "not saved" promise, and how should it be disclosed. The privacy draft carries a bracketed placeholder for this.
- **The "automated assistant" disclosure and disclaimers.** **Question:** wording for the in-app and terms disclaimers (not therapy, not medical or legal advice). Drafted in the Terms.
- **Mood data.** The reflection temperature-check answer is not stored beyond the session (higher privacy bar, especially for teens). **Question:** confirm that approach.

## 3. Crisis response
- If someone mentions self-harm or being unsafe, Maya stops and the app shows a fixed screen (board 18c): a calm message, Call or text 988, Text HOME to 741741, and "If you are in immediate danger, call 911."
- **Questions:** approve the exact wording (it is placeholder text); whether the app has any duty or liability exposure from detecting and responding; non-US users (US numbers only at launch); whether flagged-message logging is advisable or risky.

## 4. Teens and age
What it does: birthdate at sign-up with a neutral age screen, under 13 blocked with no retry (the under-13 screen suggests asking a parent about other ways to reach goals, not using a parent's account), 13 to 17 get the same screens with a stricter safety layer behind the scenes (contact-info and link blocking in chats with a minor or unknown age, invite-code-only groups, no coach booking), and Apple's Declared Age Range signal for Texas, Utah and Louisiana. The app is rated 13+.
- **Under-13 handling in the test build (Dec 3):** nothing about the birthdate is saved when someone under 13 enters it; the app shows the stop screen, signs them out, and blocks retry only for the current app session. The email they signed up with stays in the auth table until a delete-account function exists (slice 16). Email confirmation is off in the dev project during building and will be on in production. Fine for hand-picked adult testers; **needs a lawyer decision for public release** (how long to block, whether to delete the account, what to keep).
- **Questions:** is the under-13 approach and wording enough for COPPA; whether to add parent approval for 13 to 17 outside the states where Apple handles consent; what Texas, Utah and Louisiana app-store age laws require of the app itself; is the 13+ rating and teen safety layer adequate; whether teens in groups and one-on-one partner chat need more protection; whether coach booking can ever open to teens and on what terms.

## 5. User content and safety (Apple Guideline 1.2)
What it does: partners and groups with chat; automatic word filter on screen names, group names and messages; Report and Block everywhere a person or message appears; blocking pauses messages, kudos and shared goals and doesn't end a partnership; the blocked person isn't notified; reports go to support and Rich reads them by email at launch (suggested response within 24 hours); published support contact.
- **Questions:** whether this meets Apple's user-generated-content requirements and is enough in terms of liability; response-time expectation for reports; what to do with reports involving minors or threats; record retention for reports; terms-of-use language on acceptable use and removing users (drafted in the Terms); should the report flow include a path for illegal content.

## 6. Coaching
What it does: a paid 20-minute video call with a trained "goal coach", booked in the app (Cal.com planned). Coaches are employees of Turley Studios (Rich, Dec 2) and are described as "trained"; the word "certified" is held until a certification exists. The words "life coach" are not used. Coach sees only the goal, its why, progress and steps, and the optional note. No chat between coach and student. Rich and Brittany are creating the training. Coaching is free during testing; pricing, payment and refunds are not decided.
- **Questions:** Apple in-app purchase rules for paid coaching: one-to-one real-time person-to-person services may be able to use other payment methods (Guideline 3.1.3(d) is the pointer to check), and how the booking and payment flow must look; employment and liability for coaches as employees (insurance, scope, training records); coaching disclaimers (not therapy, not medical or financial advice); privacy of the goal data shared with a coach; the use of "trained" and, later, "certified"; recording of calls (recordings need a team plan; whether they should be allowed or banned); pricing and refund terms.

## 7. Accounts, deletion and data
What it does: in-app account deletion (type DELETE) removes his data, including his runs in group totals; ends partnerships; cancels coach calls; hands off group admin if he was the only admin. Sign in with Apple tokens are revoked on deletion.
- **Questions:** the retention period for data after deletion (backups, reports about him); whether removing his runs from group totals is correct or his contributions can stay anonymized; what survives for legal reasons; data export rights if any apply.

## 8. Notifications and messages
- Push notifications default on after the first goal; the permission is requested on its own screen first. Lapse pushes every 8 days, up to 5. Group activity bundled into one daily summary.
- **Questions:** consent and opt-out expectations; any limits on messaging minors.

## 9. Other small items
- Screen names are unique with a filter for offensive or impersonating names; any trademark or impersonation concerns.
- The invite link and universal-links domain (about $12 a year) is a technical item, not a legal one, but the domain also goes in the policy pages.
- "Success" was ruled out of the name as a registered trademark; the name TrackIt itself has not been trademark-checked. **Question:** a quick check of TrackIt in app and software classes.

## Suggested way to run it
One privacy and app-law lawyer, one engagement, sent this brief plus the privacy and terms drafts. Ask for: corrected versions of the two documents, answers to sections 2 to 7, and a go or no-go list for launch (what must be fixed before submission, what can wait). Before launch the app also needs the separate support email.
