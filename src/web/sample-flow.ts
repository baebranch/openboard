/**
 * Demo sample: a sign-up flow imported from Mermaid (laid out automatically), with sticky notes for the
 * questions that come out of it. The whiteboard and flowchart side of OpenBoard.
 */
import type { Invoke } from './sample-kit';

const FLOW = `flowchart LR
  start([Visit site]) --> signup[Create account]
  signup --> verify{Email verified?}
  verify -- yes --> onboard[Onboarding]
  verify -- no --> resend[Resend email]
  onboard --> done([Dashboard])`;

export async function buildFlowSample(invoke: Invoke): Promise<void> {
  await invoke('openboard.import', { source: 'mermaid', text: FLOW, x: 0, y: 0 });
  const note = (id: string, x: number, fill: string, text: string): Record<string, unknown> => ({
    id,
    type: 'sticky',
    x,
    y: 380,
    width: 250,
    height: 200,
    fill,
    fontFamily: 'Inter',
    fontSize: 15,
    textWrap: 'wrap',
    text,
  });
  await invoke('openboard.element.create', {
    elements: [
      note('q1', 0, '#fde68a', 'Open questions\n\nDo we block the dashboard until the email is verified, or only team invites?'),
      note('q2', 290, '#fbcfe8', 'Edge cases\n\nExpired links, typos in the address and people who sign up twice.'),
      note('q3', 580, '#bbf7d0', 'Next steps\n\nDraw the mobile screens, then hand the flow to the team.'),
    ],
  });
}
