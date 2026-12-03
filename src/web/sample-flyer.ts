/**
 * Demo sample: an A4 event flyer. It shows what the effects are for: a gradient background, blurred
 * color glows, a frosted-glass card (background blur), gradient text, bundled Poppins type and a rotated
 * sticker. Around it sit a brief and the palette and type the flyer uses, as on a designer's board.
 */
import { drop, group, icon, linear, pad, seedTheme, stack, text, type El, type Invoke } from './sample-kit';

const W = 794;
const H = 1123;
const FONT = 'Poppins';
const WHITE = '#ffffff';

function glow(id: string, x: number, y: number, size: number, color: string, opacity: number): El {
  return { id, type: 'ellipse', parentId: 'flyer', x, y, width: size, height: size, fill: color, strokeWidth: 0, layerBlur: 90, opacity };
}

function detail(key: string, glyph: string, title: string, sub: string): El[] {
  const row = `fl-${key}`;
  return [
    group(row, 'fl-card', title, stack('horizontal', 16, pad(0), 'start', 'center')),
    {
      id: `${row}-disc`,
      type: 'frame',
      name: 'Icon',
      parentId: row,
      width: 48,
      height: 48,
      fill: '#ffffff26',
      strokeWidth: 0,
      cornerRadius: 24,
      layout: stack('horizontal', 0, pad(0), 'center', 'center'),
      sizing: { width: 'fixed', height: 'fixed' },
    },
    icon(`${row}-icon`, `${row}-disc`, glyph, 22, WHITE),
    group(`${row}-text`, row, 'Text', stack('vertical', 2, pad(0)), { sizing: { width: 'hug', height: 'hug' } }),
    text(`${row}-title`, `${row}-text`, title, { size: 19, weight: 600, color: WHITE, font: FONT }),
    text(`${row}-sub`, `${row}-text`, sub, { size: 14, color: WHITE, opacity: 72, font: FONT }),
  ];
}

export async function buildFlyerSample(invoke: Invoke): Promise<void> {
  await seedTheme(invoke);
  await invoke('openboard.element.create', {
    elements: [
      {
        id: 'brief',
        type: 'sticky',
        x: -430,
        y: 0,
        width: 340,
        height: 280,
        fill: '#fde68a',
        fontFamily: 'Inter',
        fontSize: 15,
        textWrap: 'wrap',
        text: 'Brief\n\nA4 flyer for print and social. Warm neon, one huge headline, one clear date.\n\nThe glass card keeps the details readable over the glow.',
      },
      {
        id: 'flyer',
        type: 'frame',
        name: 'Flyer',
        x: 0,
        y: 0,
        width: W,
        height: H,
        fill: '#2e1065',
        fillGradient: linear(160, '#1e1b4b', '#5b21b6', '#be185d'),
        strokeWidth: 0,
        cornerRadius: 8,
        clipContent: true,
        shadows: [drop(30, 60, -10, 30, '#0f172a')],
      },
      glow('fl-glow-1', -140, -120, 520, '#f472b6', 70),
      glow('fl-glow-2', 420, 330, 460, '#38bdf8', 45),
      glow('fl-glow-3', -60, 800, 480, '#facc15', 40),
      text('fl-kicker', 'flyer', 'HARBOUR WAREHOUSE PRESENTS', { size: 14, weight: 600, color: WHITE, opacity: 80, letterSpacing: 5, font: FONT, box: { x: 64, y: 68, width: 666, height: 22 } }),
      text('fl-title', 'flyer', 'NEON\nNIGHTS', {
        size: 156,
        weight: 700,
        font: FONT,
        letterSpacing: -5,
        lineHeight: 0.92,
        color: WHITE,
        gradient: linear(90, '#ffffff', '#fbcfe8'),
        box: { x: 56, y: 104, width: 700, height: 300 },
      }),
      text('fl-tag', 'flyer', 'A SUMMER STREET MARKET', { size: 18, weight: 600, color: '#fde68a', letterSpacing: 8, font: FONT, box: { x: 64, y: 424, width: 666, height: 28 } }),
      // The glass card: translucent fill, background blur and an inside hairline over the glows.
      {
        id: 'fl-card',
        type: 'frame',
        name: 'Details',
        parentId: 'flyer',
        x: 64,
        y: 510,
        width: 520,
        height: 400,
        fill: '#ffffff1a',
        backgroundBlur: 28,
        stroke: '#ffffff59',
        strokeWidth: 1.5,
        strokeAlign: 'inside',
        cornerRadius: 36,
        shadows: [drop(20, 40, -8, 30, '#0f172a')],
        layout: stack('vertical', 20, pad(36), 'start', 'start'),
        sizing: { width: 'fixed', height: 'hug' },
      },
      text('fl-date', 'fl-card', 'SAT 14 DEC', { size: 54, weight: 700, color: WHITE, font: FONT, letterSpacing: -1.5, lineHeight: 1.05 }),
      text('fl-time', 'fl-card', '6 PM TO MIDNIGHT', { size: 15, weight: 600, color: WHITE, opacity: 80, letterSpacing: 4, font: FONT }),
      { id: 'fl-rule', type: 'rectangle', parentId: 'fl-card', width: 448, height: 1, fill: '#ffffff40', strokeWidth: 0, sizing: { width: 'fill', height: 'fixed' } },
      ...detail('music', 'headphones', 'Live music', 'Three stages, 12 acts'),
      ...detail('makers', 'shopping-bag', '60+ makers', 'Street food, crafts and vintage'),
      ...detail('place', 'map-pin', 'Harbour Warehouse', '12 Dock Street, Port Quay'),
      // The sticker: an ellipse and its text, both rotated about the same center.
      { id: 'fl-sticker', type: 'ellipse', parentId: 'flyer', x: 566, y: 446, width: 176, height: 176, rotation: -12, fill: '#facc15', strokeWidth: 0, shadows: [drop(12, 24, -4, 35, '#000000')] },
      text('fl-sticker-text', 'flyer', 'FREE\nENTRY', { size: 36, weight: 700, color: '#3b0764', font: FONT, align: 'center', lineHeight: 1, rotation: -12, box: { x: 566, y: 496, width: 176, height: 76 } }),
      {
        id: 'fl-cta',
        type: 'frame',
        name: 'RSVP',
        parentId: 'flyer',
        x: 64,
        y: 962,
        width: 666,
        height: 76,
        fill: WHITE,
        strokeWidth: 0,
        cornerRadius: 38,
        shadows: [drop(14, 30, -8, 35, '#000000')],
        layout: stack('horizontal', 12, pad(0, 24), 'center', 'center'),
        sizing: { width: 'fixed', height: 'fixed' },
      },
      text('fl-cta-text', 'fl-cta', 'RSVP free at nightmarket.example', { size: 20, weight: 600, color: '#3b0764', font: FONT }),
      icon('fl-cta-icon', 'fl-cta', 'arrow-right', 24, '#3b0764'),
      text('fl-foot', 'flyer', 'All ages  ·  Rain or shine  ·  Bring friends', { size: 13, color: WHITE, opacity: 70, align: 'center', font: FONT, box: { x: 64, y: 1062, width: 666, height: 22 } }),
    ],
  });

  // The designer's notes: the palette and the type the flyer uses.
  const swatches: [string, string][] = [['#1e1b4b', 'Midnight'], ['#5b21b6', 'Violet'], ['#be185d', 'Magenta'], ['#facc15', 'Sun'], ['#ffffff', 'White']];
  const notes: El[] = [
    {
      id: 'notes',
      type: 'frame',
      name: 'Palette and type',
      x: -430,
      y: 340,
      width: 340,
      height: 400,
      fill: '#00000000',
      strokeWidth: 0,
      layout: stack('vertical', 20, pad(0), 'start', 'start'),
      sizing: { width: 'fixed', height: 'hug' },
    },
    text('notes-title', 'notes', 'Palette', { size: 20, weight: 700 }),
    group('swatches', 'notes', 'Swatches', { ...stack('horizontal', 14, pad(0), 'start', 'start'), wrap: true, rowGap: 14 }),
  ];
  swatches.forEach(([hex, name], i) => {
    const s = `sw-${i}`;
    notes.push(
      group(s, 'swatches', name, stack('vertical', 6, pad(0), 'start', 'center'), { sizing: { width: 'hug', height: 'hug' } }),
      { id: `${s}-dot`, type: 'ellipse', parentId: s, width: 60, height: 60, fill: hex, stroke: '#00000026', strokeWidth: 1, shadows: [drop(4, 10, -2, 18, '#0f172a')] },
      text(`${s}-name`, s, name, { size: 12, color: 'token:text-muted' }),
    );
  });
  notes.push(
    text('type-title', 'notes', 'Type', { size: 20, weight: 700 }),
    text('type-aa', 'notes', 'Aa', { size: 110, weight: 700, font: FONT, letterSpacing: -4, lineHeight: 1, gradient: linear(90, '#5b21b6', '#be185d') }),
    text('type-name', 'notes', 'Poppins Bold for headlines, 156 / 0.92, tracking -5. Poppins Regular for details.', { size: 14, color: 'token:text-muted', fill: true }),
  );
  await invoke('openboard.element.create', { elements: notes });
}
