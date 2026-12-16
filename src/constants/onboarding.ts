export const ONBOARDING_STEP_COUNT = 4;

export const ONBOARDING = {
  howItWorks: {
    cards: [
      {
        key: 'welcome',
        highlight: 'all',
        title: 'Welcome to TrackIt',
        body: "Where ambitions become reachable and achievers connect. TrackIt isn't a habit tracker. It's a system that accelerates your growth as you intentionally become your best you. Here's how it works.",
      },
      {
        key: 'plan',
        highlight: 'plan',
        title: 'Plan',
        body: 'A goal without a plan is just a dream. Write your goal and why it matters, then break it into steps you can act on. Do it on your own, or let Maya, your automated assistant, help you find a direction that fits you.',
      },
      {
        key: 'do',
        highlight: 'do',
        title: 'Do',
        body: "Goals don't achieve themselves. Follow through on the steps you chose, at your own pace. Your goals stay in front of you every day, so you stay focused on what matters most and can see what you've done.",
      },
      {
        key: 'reflect',
        highlight: 'reflect',
        title: 'Reflect',
        body: "Each week, take a few minutes to celebrate your wins, adjust what isn't working, and set up next week for success.",
      },
      {
        key: 'connect',
        highlight: 'connect',
        title: 'Connect',
        body: "You don't have to do it alone. Invite an accountability partner, talk with an Achievement Coach, or chat with Maya anytime.",
        /** For anyone who can't book a coach (under 18, no age range, booking off). */
        bodyNoCoach: "You don't have to do it alone. Invite an accountability partner or chat with Maya anytime.",
      },
    ],
    next: 'Next',
    letsGo: "Let's go",
    back: 'Back',
    skip: 'Skip',
  },
  screenName: {
    title: 'Pick a screen name',
    helper: 'This is how others identify you. You can change it later.',
    placeholder: 'Screen name',
    rules: 'Use 3 to 20 letters, numbers or underscores.',
    taken: 'That name is taken. Try another.',
    blocked: "That name isn't allowed. Try another.",
    checkError: 'Could not check that name. Try again.',
    next: 'Continue',
  },
  birthday: {
    title: "When's your birthday?",
    reason: 'We use this to keep TrackIt safe and age-appropriate. It is not shared with anyone.',
    choose: 'Choose your birthday',
    saveError: 'Could not save your birthday. Try again.',
    next: 'Continue',
  },
  under13: {
    message: 'TrackIt is for people 13 and older. Ask a parent about other ways to reach your goals.',
    done: 'Done',
  },
  firstGoal: {
    title: 'Set your first goal',
    start: 'Start',
  },
} as const;
