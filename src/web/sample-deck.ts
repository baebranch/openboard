/**
 * Demo sample: a three-slide review deck. Every top-level frame is a slide, so Present (in the Slides
 * panel) steps through them and Export PDF writes them as one multi-page PDF.
 */
import { drop, group, linear, pad, seedTheme, stack, text, type El, type Invoke } from './sample-kit';

const W = 1280;
const H = 720;
const GAP = 160;
const FONT = 'Poppins';

function slide(id: string, name: string, x: number, extra: El = {}): El {
  return {
    id,
    type: 'frame',
    name,
    x,
    y: 0,
    width: W,
    height: H,
    fill: 'token:surface',
    strokeWidth: 0,
    cornerRadius: 0,
    clipContent: true,
    shadows: [drop(20, 44, -10, 18)],
    ...extra,
  };
}

export async function buildDeckSample(invoke: Invoke): Promise<void> {
  await seedTheme(invoke);

  // 1. Title slide: gradient, blurred glows and big type.
  await invoke('openboard.element.create', {
    elements: [
      slide('s1', 'Title', 0, { fill: '#312e81', fillGradient: linear(135, '#0f172a', '#312e81', '#7c3aed') }),
      { id: 's1-glow-a', type: 'ellipse', parentId: 's1', x: 780, y: -160, width: 640, height: 640, fill: '#f472b6', strokeWidth: 0, layerBlur: 110, opacity: 55 },
      { id: 's1-glow-b', type: 'ellipse', parentId: 's1', x: 520, y: 380, width: 560, height: 560, fill: '#38bdf8', strokeWidth: 0, layerBlur: 110, opacity: 35 },
      text('s1-kicker', 's1', 'Q4 PRODUCT REVIEW', { size: 18, weight: 600, color: '#c7d2fe', letterSpacing: 6, font: FONT, box: { x: 96, y: 190, width: 700, height: 28 } }),
      text('s1-title', 's1', 'Faster boards,\nbetter mockups', {
        size: 84,
        weight: 700,
        font: FONT,
        letterSpacing: -2.5,
        lineHeight: 1.05,
        color: '#ffffff',
        gradient: linear(90, '#ffffff', '#e9d5ff'),
        box: { x: 90, y: 240, width: 1000, height: 190 },
      }),
      text('s1-sub', 's1', 'What shipped, what moved the numbers, and what is next.', { size: 24, color: '#e0e7ff', opacity: 85, font: FONT, box: { x: 96, y: 470, width: 760, height: 40 } }),
      text('s1-foot', 's1', 'Design team  ·  December', { size: 16, color: '#c7d2fe', opacity: 80, font: FONT, box: { x: 96, y: 620, width: 500, height: 26 } }),
    ],
  });

  // 2. What shipped: three cards in a grid.
  const x2 = W + GAP;
  await invoke('openboard.element.create', {
    elements: [
      slide('s2', 'What shipped', x2, { layout: stack('vertical', 28, pad(72), 'center', 'start'), sizing: { width: 'fixed', height: 'fixed' } }),
      text('s2-kicker', 's2', 'WHAT SHIPPED', { size: 15, weight: 600, color: 'token:accent', letterSpacing: 4, font: FONT }),
      text('s2-title', 's2', 'Three releases, one theme: less friction', { size: 52, weight: 700, letterSpacing: -1.2, font: FONT, fill: true, lineHeight: 1.1 }),
      group('s2-grid', 's2', 'Cards', { ...stack('horizontal', 28, pad(0), 'start', 'start'), mode: 'grid', columns: 3, rowGap: 28 }),
    ],
  });
  const cards: [string, string, string][] = [
    ['Auto layout', 'Wrapping stacks and grids, with min and max sizes, so screens reflow when you resize them.', 'See the spec'],
    ['Design tokens', 'Colors with light and dark values and named styles. One change restyles every screen.', 'See the spec'],
    ['Agent tools', 'Five small tools let an AI agent draft, preview and lint a design in the editor.', 'See the spec'],
  ];
  for (const [title, body, action] of cards) {
    await invoke('openboard.ui.create', { component: 'card', parentId: 's2-grid', title, text: body, action, width: 354 });
  }

  // 3. Results: three big numbers and a table.
  const x3 = 2 * (W + GAP);
  const stats: [string, string][] = [['92%', 'of mockups pass lint'], ['3.4x', 'faster first drafts'], ['-38%', 'review comments']];
  const els: El[] = [
    slide('s3', 'Results', x3, { layout: stack('vertical', 36, pad(72), 'center', 'start'), sizing: { width: 'fixed', height: 'fixed' } }),
    text('s3-kicker', 's3', 'RESULTS', { size: 15, weight: 600, color: 'token:accent', letterSpacing: 4, font: FONT }),
    text('s3-title', 's3', 'The numbers moved', { size: 52, weight: 700, letterSpacing: -1.2, font: FONT }),
    group('s3-stats', 's3', 'Stats', stack('horizontal', 28, pad(0), 'start', 'start')),
  ];
  stats.forEach(([value, label], i) => {
    const id = `s3-stat-${i}`;
    els.push(
      {
        id,
        type: 'frame',
        name: `Stat / ${label}`,
        parentId: 's3-stats',
        width: 354,
        height: 150,
        fill: 'token:surface-muted',
        strokeWidth: 0,
        cornerRadius: 24,
        layout: stack('vertical', 4, pad(24, 28), 'start', 'start'),
        sizing: { width: 'fixed', height: 'hug' },
      },
      text(`${id}-value`, id, value, { size: 64, weight: 700, letterSpacing: -2, font: FONT, gradient: linear(90, '#4f46e5', '#a855f7'), lineHeight: 1.1 }),
      text(`${id}-label`, id, label, { size: 18, color: 'token:text-muted', font: FONT }),
    );
  });
  await invoke('openboard.element.create', { elements: els });
  await invoke('openboard.ui.create', {
    component: 'table',
    parentId: 's3',
    width: 1136,
    columns: ['Release', 'Shipped', 'Adoption'],
    rows: [
      ['Auto layout grids', 'Oct 14', '71% of boards'],
      ['Design tokens', 'Nov 02', '64% of boards'],
    ],
  });
}
