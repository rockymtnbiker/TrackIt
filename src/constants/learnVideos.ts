/**
 * Learn videos (You → Learn). The only place video links live. A row with url null shows
 * "Coming soon" when tapped. Links are not opened anywhere yet.
 */
export type LearnVideo = {
  id: string;
  number: number;
  title: string;
  url: string | null;
  /** Title for anyone who can't book a coach (under 18, no age range, booking off). */
  titleNoCoach?: string;
};

export type LearnSection = {
  title: string;
  videos: LearnVideo[];
};

export const LEARN_SECTIONS: LearnSection[] = [
  {
    title: 'TrackIt',
    videos: [
      { id: 'what-is-trackit', number: 1, title: 'What is TrackIt', url: null },
      { id: 'how-to-use-trackit', number: 2, title: 'How to use TrackIt', url: null },
      { id: 'partners-groups-coaches', number: 3, title: 'Partners, groups and coaches', titleNoCoach: 'Partners and groups', url: null },
    ],
  },
  {
    title: 'Foundations',
    videos: [
      { id: 'what-a-goal-is', number: 4, title: 'What a goal is', url: null },
      { id: 'why-goals-work', number: 5, title: 'Why goals work', url: null },
      { id: 'finding-your-why', number: 6, title: 'Finding your why', url: null },
      { id: 'types-of-goals', number: 7, title: 'Types of goals', url: null },
    ],
  },
  {
    title: 'Setting the goal',
    videos: [
      { id: 'choosing-priorities', number: 8, title: 'Choosing a few priorities', url: null },
      { id: 'writing-a-clear-goal', number: 9, title: 'Writing a clear goal', url: null },
      { id: 'sizing-the-challenge', number: 10, title: 'Sizing the challenge', url: null },
      { id: 'measuring-success', number: 11, title: 'Measuring success', url: null },
    ],
  },
  {
    title: 'Planning the work',
    videos: [
      { id: 'actions-versus-results', number: 12, title: 'Actions versus results', url: null },
      { id: 'building-a-system', number: 13, title: 'Building a system', url: null },
      { id: 'planning-for-obstacles', number: 14, title: 'Planning for obstacles', url: null },
    ],
  },
  {
    title: 'Following through',
    videos: [
      { id: 'weekly-daily-rhythm', number: 15, title: 'Weekly and daily rhythm', url: null },
      { id: 'feedback-adjustment', number: 16, title: 'Feedback and adjustment', url: null },
      { id: 'accountability-support', number: 17, title: 'Accountability and support', url: null },
    ],
  },
  {
    title: 'Pitfalls and finishing',
    videos: [
      { id: 'common-pitfalls', number: 18, title: 'Common pitfalls', url: null },
      { id: 'setbacks-missed-goals', number: 19, title: 'Setbacks and missed goals', url: null },
      { id: 'finishing-whats-next', number: 20, title: "Finishing and what's next", url: null },
    ],
  },
];
