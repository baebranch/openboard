/**
 * The demo's sample board, built through the same tool calls an agent would make: a dashboard screen
 * from tokenized UI components (navbar, stat cards in a grid, a table) and a welcome note. Building it
 * at run time keeps it in step with the components and theme tokens of this build.
 */
export type Invoke = (tool: string, input: Record<string, unknown>) => Promise<unknown>;

const NO_PADDING = { top: 0, right: 0, bottom: 0, left: 0 };

export async function buildSampleBoard(invoke: Invoke): Promise<void> {
  await invoke('openboard.element.create', {
    elements: [
      {
        id: 'welcome',
        type: 'sticky',
        x: -380,
        y: 0,
        width: 320,
        height: 240,
        fontFamily: 'Inter',
        fontSize: 15,
        textWrap: 'wrap',
        text:
          'Welcome to the OpenBoard demo.\n\nEverything runs in this tab. Drag, resize and edit anything, or open the properties panel.\n\nIn a browser with WebMCP, an AI agent can build boards here with the openboard_* tools.',
      },
      {
        id: 'screen',
        type: 'frame',
        name: 'Dashboard',
        x: 0,
        y: 0,
        width: 1200,
        height: 800,
        fill: '#f4f4f5',
        strokeWidth: 0,
        cornerRadius: 16,
        clipContent: true,
        layout: { direction: 'vertical', gap: 32, padding: { top: 0, right: 0, bottom: 48, left: 0 }, mainAlign: 'start', crossAlign: 'center' },
        sizing: { width: 'fixed', height: 'hug' },
      },
    ],
  });
  await invoke('openboard.ui.create', { component: 'navbar', parentId: 'screen', title: 'Acme Analytics', items: ['Overview', 'Reports', 'Customers', 'Settings'], action: 'New report', width: 1200 });
  await invoke('openboard.element.create', {
    elements: [
      {
        id: 'cards',
        type: 'frame',
        name: 'Stats',
        parentId: 'screen',
        width: 1104,
        height: 200,
        strokeWidth: 0,
        layout: { direction: 'horizontal', mode: 'grid', columns: 3, gap: 24, rowGap: 24, padding: NO_PADDING, mainAlign: 'start', crossAlign: 'start' },
        sizing: { width: 'fixed', height: 'hug' },
      },
    ],
  });
  const stats: [string, string][] = [
    ['Revenue  $48,210', 'Up 12% on last month, driven by annual plans.'],
    ['Active users  3,914', 'Weekly active users across web and mobile.'],
    ['Churn  1.8%', 'Down from 2.4%; onboarding emails are working.'],
  ];
  for (const [title, text] of stats) await invoke('openboard.ui.create', { component: 'card', parentId: 'cards', title, text, width: 352 });
  await invoke('openboard.ui.create', {
    component: 'table',
    parentId: 'screen',
    width: 1104,
    columns: ['Customer', 'Plan', 'Status', 'MRR'],
    rows: [
      ['Northwind Traders', 'Business', 'Active', '$1,200'],
      ['Contoso Ltd', 'Pro', 'Trial', '$0'],
      ['Fabrikam Inc', 'Business', 'Active', '$2,450'],
      ['Tailspin Toys', 'Starter', 'Past due', '$49'],
    ],
  });
  // The navbar seeded the theme tokens; the screen background follows them in light and dark mode.
  await invoke('openboard.element.update', { ids: ['screen'], set: { fill: 'token:surface-muted' } });
}
