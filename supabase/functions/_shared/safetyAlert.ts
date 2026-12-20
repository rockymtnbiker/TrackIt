import { MAYA_NAME } from '../maya-goal/instructions.ts';

export type AlertKind = 'urgent' | 'urgent (self-harm)' | 'new report' | 'auto-flag' | 'chat error';

/** Emails ALERT_EMAIL through Resend. Does nothing when either secret is missing. */
async function sendAlertEmail(subject: string, text: string): Promise<void> {
  const apiKey = Deno.env.get('RESEND_API_KEY');
  const to = Deno.env.get('ALERT_EMAIL');
  if (!apiKey || !to) {
    return;
  }
  await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: 'onboarding@resend.dev',
      to: [to],
      subject,
      text,
    }),
  });
}

export async function sendSafetyAlert(input: {
  kind: AlertKind;
  groupName: string;
  senderName: string;
  senderId: string;
  reason: string;
  categories: unknown;
  message: string;
  flagId: string | null;
}): Promise<void> {
  const text = [
    `Group: ${input.groupName}`,
    `Sender: ${input.senderName} (${input.senderId})`,
    `Reason: ${input.reason}`,
    `Categories: ${JSON.stringify(input.categories ?? [])}`,
    `Message: ${input.message}`,
    `Time: ${new Date().toISOString()}`,
    `moderation_flags id: ${input.flagId ?? ''}`,
  ].join('\n');
  await sendAlertEmail(`TrackIt: ${input.kind} in ${input.groupName}`, text);
}

/**
 * Maya's goal chat raised the crisis flag (maya-goal). Who and when only: the email never
 * carries any chat text.
 */
export async function sendMayaCrisisAlert(input: {
  userName: string;
  userId: string;
  source: 'model' | 'moderation';
  flagId: string | null;
}): Promise<void> {
  const text = [
    `User: ${input.userName} (${input.userId})`,
    `Raised by: ${input.source === 'model' ? `${MAYA_NAME} (the model)` : 'the moderation check'}`,
    'The app showed the crisis screen. No chat text is kept.',
    `Time: ${new Date().toISOString()}`,
    `maya_crisis_flags id: ${input.flagId ?? ''}`,
  ].join('\n');
  await sendAlertEmail(`TrackIt: urgent (self-harm) in an ${MAYA_NAME} goal chat`, text);
}

/** A person report (report-person): who reported whom, why, and the message if there was one. */
export async function sendPersonReportAlert(input: {
  reporterName: string;
  reporterId: string;
  reportedName: string;
  reportedId: string;
  reason: string;
  note: string | null;
  message: string | null;
  alsoBlocked: boolean;
  reportId: string | null;
}): Promise<void> {
  const text = [
    `Reported: ${input.reportedName} (${input.reportedId})`,
    `Reported by: ${input.reporterName} (${input.reporterId})`,
    `Reason: ${input.reason}`,
    `Note: ${input.note ?? ''}`,
    `Message: ${input.message ?? ''}`,
    `Also blocked: ${input.alsoBlocked ? 'yes' : 'no'}`,
    `Time: ${new Date().toISOString()}`,
    `person_reports id: ${input.reportId ?? ''}`,
  ].join('\n');
  await sendAlertEmail(`TrackIt: person report about ${input.reportedName}`, text);
}
