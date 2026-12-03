/**
 * The demo's sample boards, one per use case. Each is built at run time through the same tool calls an
 * agent would make, so it stays in step with the components and theme tokens of this build.
 */
import { buildSampleBoard } from './sample';
import { buildDeckSample } from './sample-deck';
import { buildFlowSample } from './sample-flow';
import { buildFlyerSample } from './sample-flyer';
import type { Invoke } from './sample-kit';
import { buildMobileSample } from './sample-mobile';

export interface SampleInfo {
  id: string;
  /** Shown in the demo toolbar. */
  label: string;
  build(invoke: Invoke): Promise<void>;
}

export const SAMPLES: readonly SampleInfo[] = [
  { id: 'dashboard', label: 'Dashboard mockup', build: buildSampleBoard },
  { id: 'mobile', label: 'Mobile app mockup', build: buildMobileSample },
  { id: 'flyer', label: 'Flyer', build: buildFlyerSample },
  { id: 'flow', label: 'Flowchart and notes', build: buildFlowSample },
  { id: 'deck', label: 'Slide deck', build: buildDeckSample },
];

export const DEFAULT_SAMPLE = 'dashboard';

export function findSample(id: string | null | undefined): SampleInfo | undefined {
  return SAMPLES.find((s) => s.id === id);
}
