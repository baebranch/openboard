/**
 * Demo sample: a fitness app, three phone screens side by side (Home, Activity, Profile). Built from
 * tokenized frames, auto layout and `ui.create` components, so the screens follow light and dark mode.
 */
import { FIXED, FIXED_HUG, drop, group, icon, linear, pad, seedTheme, stack, text, type El, type Invoke } from './sample-kit';

const PHONE_W = 410;
const PHONE_H = 864;
const SCREEN_W = 390;
const SCREEN_H = 844;
const BEZEL = 10;
const GAP = 64;
const INNER_W = 350; // screen width minus the 20px side padding

/** The phone body (a dark bezel) and its screen, a clipped, auto-layout column. */
function phone(key: string, name: string, x: number): El[] {
  const body = `${key}`;
  const screen = `${key}-screen`;
  return [
    {
      id: body,
      type: 'frame',
      name,
      x,
      y: 0,
      width: PHONE_W,
      height: PHONE_H,
      fill: '#0b0b10',
      strokeWidth: 0,
      cornerRadius: 58,
      shadows: [drop(24, 48, -12, 30, '#0f172a'), drop(2, 6, 0, 20, '#0f172a')],
      layout: stack('vertical', 0, pad(BEZEL), 'start', 'start'),
      sizing: FIXED,
    },
    {
      id: screen,
      type: 'frame',
      name: `${name} screen`,
      parentId: body,
      width: SCREEN_W,
      height: SCREEN_H,
      fill: 'token:surface',
      strokeWidth: 0,
      cornerRadius: 48,
      clipContent: true,
      layout: stack('vertical', 18, pad(0, 20), 'start', 'start'),
      sizing: FIXED,
    },
    // Status bar, island and the home indicator.
    group(`${key}-status`, screen, 'Status bar', stack('horizontal', 0, pad(18, 12, 0, 12), 'spaceBetween', 'center')),
    text(`${key}-time`, `${key}-status`, '9:41', { size: 15, weight: 600 }),
    group(`${key}-signals`, `${key}-status`, 'Indicators', stack('horizontal', 6, pad(0), 'start', 'center'), { sizing: { width: 'hug', height: 'hug' } }),
    icon(`${key}-wifi`, `${key}-signals`, 'wifi', 16, 'token:text-primary'),
    icon(`${key}-battery`, `${key}-signals`, 'battery', 18, 'token:text-primary'),
    {
      id: `${key}-island`,
      type: 'rectangle',
      parentId: screen,
      ignoreLayout: true,
      x: x + BEZEL + (SCREEN_W - 112) / 2,
      y: BEZEL + 11,
      width: 112,
      height: 32,
      fill: '#0b0b10',
      strokeWidth: 0,
      cornerRadius: 16,
    },
    {
      id: `${key}-home-bar`,
      type: 'rectangle',
      parentId: screen,
      ignoreLayout: true,
      x: x + BEZEL + (SCREEN_W - 130) / 2,
      y: BEZEL + SCREEN_H - 14,
      width: 130,
      height: 5,
      fill: 'token:text-primary',
      opacity: 80,
      strokeWidth: 0,
      cornerRadius: 2.5,
    },
  ];
}

/** A floating tab bar; `active` is highlighted. */
function tabBar(key: string, x: number, active: number): El[] {
  const names = ['house', 'chart-column', 'heart', 'user'];
  const bar = `${key}-tabs`;
  const out: El[] = [
    {
      id: bar,
      type: 'frame',
      name: 'Tab bar',
      parentId: `${key}-screen`,
      ignoreLayout: true,
      x: x + BEZEL + 20,
      y: BEZEL + SCREEN_H - 24 - 64 - 14,
      width: INNER_W,
      height: 64,
      fill: 'token:surface',
      stroke: 'token:border',
      strokeWidth: 1,
      strokeAlign: 'inside',
      cornerRadius: 32,
      shadows: [drop(1, 3, 0, 8), drop(10, 28, -6, 18)],
      layout: stack('horizontal', 0, pad(0, 10), 'spaceBetween', 'center'),
      sizing: FIXED,
    },
  ];
  names.forEach((name, i) => {
    const on = i === active;
    out.push({
      id: `${bar}-${i}`,
      type: 'frame',
      name: `Tab / ${name}`,
      parentId: bar,
      width: 46,
      height: 46,
      fill: on ? 'token:accent' : '#00000000',
      strokeWidth: 0,
      cornerRadius: 23,
      layout: stack('horizontal', 0, pad(0), 'center', 'center'),
      sizing: FIXED,
    });
    out.push(icon(`${bar}-${i}-icon`, `${bar}-${i}`, name, 22, on ? 'token:on-accent' : 'token:text-muted'));
  });
  return out;
}

/** A small stat tile: a tinted icon, a label and a value. */
function stat(id: string, parentId: string, glyph: string, tint: string, label: string, value: string): El[] {
  return [
    {
      id,
      type: 'frame',
      name: `Stat / ${label}`,
      parentId,
      fill: 'token:surface-muted',
      strokeWidth: 0,
      cornerRadius: 22,
      layout: stack('vertical', 10, pad(16), 'start', 'start'),
      sizing: { width: 'fixed', height: 'hug' },
      width: 169,
      height: 100,
    },
    {
      id: `${id}-badge`,
      type: 'frame',
      name: 'Icon',
      parentId: id,
      width: 36,
      height: 36,
      fill: tint,
      strokeWidth: 0,
      cornerRadius: 18,
      layout: stack('horizontal', 0, pad(0), 'center', 'center'),
      sizing: FIXED,
    },
    icon(`${id}-icon`, `${id}-badge`, glyph, 18, '#ffffff'),
    text(`${id}-label`, id, label, { size: 13, color: 'token:text-muted' }),
    text(`${id}-value`, id, value, { size: 22, weight: 700, letterSpacing: -0.4 }),
  ];
}

async function home(invoke: Invoke, x: number): Promise<void> {
  const k = 'm1';
  await invoke('openboard.element.create', {
    elements: [
      ...phone(k, 'Home', x),
      group(`${k}-head`, `${k}-screen`, 'Header', stack('horizontal', 0, pad(0, 4), 'spaceBetween', 'center')),
      group(`${k}-hello`, `${k}-head`, 'Greeting', stack('vertical', 2, pad(0)), { sizing: { width: 'hug', height: 'hug' } }),
      text(`${k}-hi`, `${k}-hello`, 'Good morning,', { size: 14, color: 'token:text-muted' }),
      text(`${k}-name`, `${k}-hello`, 'Sam', { size: 30, weight: 700, letterSpacing: -0.6 }),
      // The hero card: gradient fill, soft colored shadow, a progress track.
      {
        id: `${k}-hero`,
        type: 'frame',
        name: 'Daily goal',
        parentId: `${k}-screen`,
        width: INNER_W,
        height: 190,
        fill: '#4f46e5',
        fillGradient: linear(135, '#4f46e5', '#9333ea'),
        strokeWidth: 0,
        cornerRadius: 30,
        shadows: [drop(18, 34, -10, 45, '#4f46e5')],
        layout: stack('vertical', 8, pad(22), 'start', 'start'),
        sizing: FIXED_HUG,
      },
      group(`${k}-goal-row`, `${k}-hero`, 'Goal label', stack('horizontal', 8, pad(0), 'start', 'center')),
      icon(`${k}-goal-icon`, `${k}-goal-row`, 'activity', 18, '#ffffff'),
      text(`${k}-goal-label`, `${k}-goal-row`, 'Daily goal', { size: 14, weight: 600, color: '#ffffff', opacity: 85 }),
      text(`${k}-steps`, `${k}-hero`, '7,482 steps', { size: 36, weight: 700, color: '#ffffff', letterSpacing: -0.8 }),
      text(`${k}-left`, `${k}-hero`, '2,518 to go. You are on a 6 day streak.', { size: 13, color: '#ffffff', opacity: 80, fill: true }),
      {
        id: `${k}-track`,
        type: 'frame',
        name: 'Progress track',
        parentId: `${k}-hero`,
        width: 306,
        height: 10,
        fill: '#ffffff40',
        strokeWidth: 0,
        cornerRadius: 5,
        layout: stack('horizontal', 0, pad(0), 'start', 'center'),
        sizing: { width: 'fill', height: 'fixed' },
      },
      { id: `${k}-bar`, type: 'rectangle', parentId: `${k}-track`, width: 230, height: 10, fill: '#ffffff', strokeWidth: 0, cornerRadius: 5 },
      group(`${k}-today`, `${k}-screen`, 'Section', stack('horizontal', 0, pad(0, 4), 'spaceBetween', 'center')),
      text(`${k}-today-title`, `${k}-today`, 'Today', { size: 18, weight: 600 }),
      text(`${k}-today-link`, `${k}-today`, 'See all', { size: 13, weight: 600, color: 'token:accent' }),
      group(`${k}-stats`, `${k}-screen`, 'Stats', { ...stack('horizontal', 12, pad(0), 'start', 'start'), mode: 'grid', columns: 2, rowGap: 12 }),
      ...stat(`${k}-hr`, `${k}-stats`, 'heart', '#ef4444', 'Heart rate', '72 bpm'),
      ...stat(`${k}-kcal`, `${k}-stats`, 'zap', '#f59e0b', 'Calories', '540 kcal'),
    ],
  });
  await invoke('openboard.ui.create', {
    component: 'list',
    parentId: `${k}-screen`,
    items: ['Morning run, 5.2 km', 'Yoga flow, 30 min', 'Cycling, 18 km', 'Swim, 1.2 km'],
    icon: 'activity',
    width: INNER_W,
  });
  await invoke('openboard.element.create', { elements: tabBar(k, x, 0) });
}

async function activity(invoke: Invoke, x: number): Promise<void> {
  const k = 'm2';
  const days: [string, number][] = [['M', 96], ['T', 128], ['W', 72], ['T', 176], ['F', 112], ['S', 150], ['S', 84]];
  const bars: El[] = [];
  days.forEach(([label, h], i) => {
    const col = `${k}-col-${i}`;
    const hot = i === 3;
    bars.push(group(col, `${k}-bars`, `Day ${label}`, stack('vertical', 8, pad(0), 'end', 'center'), { sizing: { width: 'hug', height: 'hug' } }));
    bars.push({
      id: `${col}-bar`,
      type: 'rectangle',
      parentId: col,
      width: 30,
      height: h,
      fill: '#6366f1',
      fillGradient: hot ? linear(180, '#a855f7', '#4f46e5') : linear(180, '#c7d2fe', '#a5b4fc'),
      strokeWidth: 0,
      cornerRadius: 10,
      ...(hot ? { shadows: [drop(8, 16, -4, 40, '#4f46e5')] } : {}),
    });
    bars.push(text(`${col}-label`, col, label, { size: 12, weight: hot ? 700 : 500, color: hot ? 'token:accent' : 'token:text-muted' }));
  });
  await invoke('openboard.element.create', {
    elements: [
      ...phone(k, 'Activity', x),
      group(`${k}-head`, `${k}-screen`, 'Header', stack('horizontal', 0, pad(0, 4), 'spaceBetween', 'center')),
      text(`${k}-title`, `${k}-head`, 'Activity', { size: 30, weight: 700, letterSpacing: -0.6 }),
    ],
  });
  await invoke('openboard.ui.create', { component: 'badge', parentId: `${k}-head`, label: 'Week 48', variant: 'primary', icon: 'calendar' });
  await invoke('openboard.ui.create', { component: 'tabs', parentId: `${k}-screen`, items: ['Day', 'Week', 'Month'], active: 1 });
  await invoke('openboard.element.create', {
    elements: [
      {
        id: `${k}-chart`,
        type: 'frame',
        name: 'Weekly chart',
        parentId: `${k}-screen`,
        width: INNER_W,
        height: 300,
        fill: 'token:surface',
        stroke: 'token:border',
        strokeWidth: 1,
        strokeAlign: 'inside',
        cornerRadius: 26,
        shadows: [drop(1, 3, 0, 8), drop(10, 28, -8, 12)],
        layout: stack('vertical', 14, pad(20), 'start', 'start'),
        sizing: FIXED_HUG,
      },
      text(`${k}-total-label`, `${k}-chart`, 'Distance this week', { size: 13, color: 'token:text-muted' }),
      group(`${k}-total-row`, `${k}-chart`, 'Total', stack('horizontal', 10, pad(0), 'start', 'center')),
      text(`${k}-total`, `${k}-total-row`, '38.4 km', { size: 32, weight: 700, letterSpacing: -0.8 }),
    ],
  });
  await invoke('openboard.ui.create', { component: 'badge', parentId: `${k}-total-row`, label: '12%', variant: 'success', icon: 'trending-up' });
  await invoke('openboard.element.create', {
    elements: [
      group(`${k}-bars`, `${k}-chart`, 'Bars', stack('horizontal', 0, pad(8, 0, 0, 0), 'spaceBetween', 'end'), { sizing: { width: 'fill', height: 'hug' } }),
      ...bars,
    ],
  });
  await invoke('openboard.ui.create', {
    component: 'card',
    parentId: `${k}-screen`,
    title: 'Weekly goal',
    text: 'You are at 80%. Two more runs keep your streak alive.',
    action: 'View plan',
    width: INNER_W,
  });
  await invoke('openboard.element.create', { elements: tabBar(k, x, 1) });
}

async function profile(invoke: Invoke, x: number): Promise<void> {
  const k = 'm3';
  const rows: [string, string, boolean][] = [
    ['bell', 'Notifications', true],
    ['moon', 'Dark mode', false],
    ['smartphone', 'Sync with watch', true],
    ['lock', 'Face ID lock', true],
    ['cloud', 'Back up to cloud', false],
  ];
  await invoke('openboard.element.create', {
    elements: [
      ...phone(k, 'Profile', x),
      group(`${k}-who`, `${k}-screen`, 'Profile', stack('vertical', 8, pad(10, 0, 8, 0), 'start', 'center')),
    ],
  });
  await invoke('openboard.ui.create', { component: 'avatar', parentId: `${k}-who`, label: 'SM', size: 'lg' });
  await invoke('openboard.element.create', {
    elements: [
      text(`${k}-who-name`, `${k}-who`, 'Sam Morgan', { size: 24, weight: 700, letterSpacing: -0.4 }),
      text(`${k}-who-mail`, `${k}-who`, 'sam@pulse.app', { size: 14, color: 'token:text-muted' }),
    ],
  });
  await invoke('openboard.ui.create', { component: 'badge', parentId: `${k}-who`, label: 'Pro member', variant: 'success', icon: 'star' });
  const settings: El[] = [
    {
      id: `${k}-settings`,
      type: 'frame',
      name: 'Settings',
      parentId: `${k}-screen`,
      width: INNER_W,
      height: 200,
      fill: 'token:surface-muted',
      strokeWidth: 0,
      cornerRadius: 24,
      layout: stack('vertical', 0, pad(6, 18), 'start', 'start'),
      sizing: FIXED_HUG,
    },
  ];
  rows.forEach(([glyph, label], i) => {
    const row = `${k}-row-${i}`;
    settings.push(
      group(row, `${k}-settings`, label, stack('horizontal', 12, pad(14, 0), 'spaceBetween', 'center'), {
        ...(i > 0 ? { stroke: 'token:border', strokeWidth: 1, borderWidths: [1, 0, 0, 0] } : {}),
      }),
      group(`${row}-left`, row, 'Label', stack('horizontal', 12, pad(0), 'start', 'center'), { sizing: { width: 'hug', height: 'hug' } }),
      icon(`${row}-icon`, `${row}-left`, glyph, 20, 'token:text-muted'),
      text(`${row}-text`, `${row}-left`, label, { size: 15, weight: 500 }),
    );
  });
  await invoke('openboard.element.create', { elements: settings });
  for (let i = 0; i < rows.length; i++) {
    await invoke('openboard.ui.create', { component: 'toggle', parentId: `${k}-row-${i}`, checked: rows[i]![2] });
  }
  await invoke('openboard.ui.create', { component: 'button', parentId: `${k}-screen`, label: 'Upgrade plan', variant: 'primary', size: 'lg', icon: 'rocket', width: INNER_W });
  await invoke('openboard.ui.create', { component: 'button', parentId: `${k}-screen`, label: 'Log out', variant: 'secondary', size: 'lg', icon: 'log-out', width: INNER_W });
  await invoke('openboard.element.create', { elements: tabBar(k, x, 3) });
}

export async function buildMobileSample(invoke: Invoke): Promise<void> {
  await seedTheme(invoke);
  await home(invoke, 0);
  await activity(invoke, PHONE_W + GAP);
  await profile(invoke, 2 * (PHONE_W + GAP));
}
