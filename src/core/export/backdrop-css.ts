/**
 * CSS for the live canvas's background blur: each canvas node is its own SVG, so it cannot see what is
 * behind it. A `backdrop-filter` layer behind the node's SVG blurs the page content beneath instead,
 * shaped like the element outline (corner radii, ellipse, diamond, parallelogram) and rotated with it.
 * Exports draw the same effect in SVG (see backdropLayer in svg.ts).
 */
import { getFlowNodePreset } from '../flow/presets';
import type { Element } from '../model/types';

export interface BackdropCss {
  backdropFilter: string;
  borderRadius?: string;
  clipPath?: string;
  transform?: string;
}

const SHAPED: ReadonlySet<string> = new Set(['rectangle', 'ellipse', 'diamond', 'frame', 'sticky', 'flowNode']);
const px = (n: number): string => `${Math.round(n * 100) / 100}px`;

/** Style for the backdrop layer, or undefined when the element has no background blur. */
export function backdropCss(el: Element): BackdropCss | undefined {
  const r = el.style.backgroundBlur ?? 0;
  if (!(r > 0) || !SHAPED.has(el.type)) return undefined;
  const out: BackdropCss = { backdropFilter: `blur(${px(r)})` };
  if (el.rotation) out.transform = `rotate(${el.rotation}deg)`;
  const preset = el.type === 'flowNode' ? el.preset : undefined;
  if (el.type === 'ellipse') out.borderRadius = '50%';
  else if (el.type === 'diamond' || preset === 'decision') out.clipPath = 'polygon(50% 0, 100% 50%, 50% 100%, 0 50%)';
  else if (preset === 'inputOutput') {
    const k = Math.min(el.width / 5, 24);
    out.clipPath = `polygon(${px(k)} 0, 100% 0, calc(100% - ${px(k)}) 100%, 0 100%)`;
  } else {
    const base = preset ? el.style.cornerRadius || getFlowNodePreset(preset).cornerRadius : el.style.cornerRadius;
    const cap = Math.min(el.width, el.height) / 2;
    const radii = (el.style.cornerRadii ?? [base, base, base, base]).map((v) => Math.max(0, Math.min(v, cap)));
    if (radii.some((v) => v > 0)) out.borderRadius = radii.map(px).join(' ');
  }
  return out;
}
