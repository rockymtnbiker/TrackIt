/**
 * Ava's goal-creation chat (slice 15a2, docs/ava-goal-chat.md). Dev builds only (Expo Go) until
 * Rich says otherwise. The one place to turn it on for everyone later.
 */
export const SHOW_AVA_GOAL_CHAT: boolean = __DEV__;

/** Her opening line, shown by the app (no request). The same as scripts/chat-maya.mjs. */
export const AVA_OPENING =
  "Hi, I'm Ava, your AI assistant. I'll help you turn something you want to accomplish into a goal, a simple plan, and a first step to start on. What's on your mind?";

export const AVA_CHAT_COPY = {
  row: 'Set up with Ava',
  rowSub: "Answer a few questions and she'll help you build it.",
  skip: 'Skip',
  placeholder: 'Type your answer',
  footer: "Ava works with your goals only. Chats aren't saved.",
  retry: "That didn't go through. Check your connection and try again.",
  retryButton: 'Try again',
  limit: "That's as far as this chat goes. You can keep what you have and finish it in the form.",
  limitButton: 'Continue in the form',
  unavailable: "Ava can't chat right now, so here's the form. What you told her is filled in.",
  stepsNotCarried: "The form doesn't hold steps, so add yours after you create the goal.",
} as const;

/**
 * 18c Crisis response: fixed app text, never AI text. PLACEHOLDER wording until the lawyer
 * approves it. US numbers only for now.
 */
export const AVA_CRISIS_COPY = {
  status: 'Here for you',
  message:
    "That sounds really hard, and I'm glad you told me. I'm not the right help for this, but there are people who are ready to talk with you right now.",
  lifeline: 'Call or text 988',
  lifelineSub: 'Suicide & Crisis Lifeline, free, 24/7',
  textLine: 'Text HOME to 741741',
  textLineSub: 'Crisis Text Line',
  danger: 'If you are in immediate danger, call 911.',
  back: 'Back to my goals',
  paused: 'This chat has paused.',
} as const;
