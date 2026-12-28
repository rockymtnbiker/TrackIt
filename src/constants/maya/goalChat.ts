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

/** The button that saves the goal. Always a button, never something he types. */
export const AVA_SAVE_LABEL = 'Save goal';

/** The same button once the goal is saved and something in it changed. */
export const AVA_SAVE_CHANGES_LABEL = 'Save changes';

/** Done with changes that aren't saved. */
export const AVA_UNSAVED_COPY = {
  title: 'Save your changes?',
  message: 'You changed your goal since you last saved it.',
  save: 'Save',
  discard: 'Discard',
  cancel: 'Cancel',
} as const;

/** Above the input near the end of the chat. Saving is named only when there is something to save. */
export function avaMessagesLeft(left: number, canSave: boolean): string {
  const count = `${left} ${left === 1 ? 'message' : 'messages'} left in this chat.`;
  return canSave ? `${count} Save your goal when you're ready.` : count;
}

export const AVA_SUMMARY_COPY = {
  goal: 'Goal',
  /** Only when she left the name out: the goal can't be saved without one. */
  goalMissing: 'Name your goal',
  why: 'Why',
  amount: 'How much',
  targetDate: 'Target date',
  steps: 'Steps',
  saved: 'Saved ✓',
  failed: "Your goal didn't save. Check your connection and try again.",
  changesFailed: "Your changes didn't save. Check your connection and try again.",
  retry: 'Try again',
  /** Ava stopped answering with a summary in the chat. */
  away: "Ava can't chat right now. You can still save your goal.",
  awaySaved: "Ava can't chat right now. Your goal is saved.",
  limit: "That's as far as this chat goes. You can still save your goal.",
  limitSaved: "That's as far as this chat goes. Your goal is saved. Tap Done when you're ready.",
} as const;

/** When her closing message can't be had. The same words as CLOSING_FALLBACK in maya-goal. */
export const AVA_CLOSING_FALLBACK =
  'Congratulations, your goal is in place and ready for you to act on. Want to share it with someone who can help keep you going?';

export const AVA_CLOSING_COPY = {
  done: 'Done',
  invite: 'Invite a partner',
  /** True: the invite shares nothing, this goal included. He shares goals himself afterwards. */
  inviteLine: 'Invite someone to cheer you on. You choose what they see.',
  coach: 'Book a coach call',
  skip: 'Skip for now',
  skipLine: 'You can do this later from the goal.',
} as const;
