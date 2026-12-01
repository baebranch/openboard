/**
 * Board snapshots for preview diffs: a fingerprint per element, kept in memory per board model (the
 * last few only), so `board.preview({ compareTo })` can report what was added, removed or changed since
 * an earlier preview. Nothing is stored in the board file.
 */
import { canonicalStringify } from '../format/serializer';
import type { BoardDocument } from '../model/types';
import { ToolFailure } from './tool-failure';

/** Snapshots kept per board; older ones expire. */
export const MAX_SNAPSHOTS = 20;
/** Ids listed per change kind. */
export const MAX_CHANGE_IDS = 200;

export interface PreviewChanges {
  added: string[];
  removed: string[];
  changed: string[];
  /** True when a list was cut at MAX_CHANGE_IDS. */
  truncated: boolean;
  /** One line, e.g. "2 added, 1 changed (title, card)". */
  summary: string;
}

interface Store {
  next: number;
  snaps: Map<string, Map<string, string>>;
}

const stores = new WeakMap<object, Store>();

function storeOf(owner: object): Store {
  let s = stores.get(owner);
  if (!s) {
    s = { next: 1, snaps: new Map() };
    stores.set(owner, s);
  }
  return s;
}

/** Cheap 32-bit FNV-1a hash of a string, as hex. */
function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16);
}

/** Records a snapshot of `doc` for `owner` (the board model) and returns its id and fingerprints. */
export function takeSnapshot(owner: object, doc: Pick<BoardDocument, 'elements'>): { id: string; fingerprints: Map<string, string> } {
  const fingerprints = new Map(doc.elements.map((e) => [e.id, hash(canonicalStringify(e))]));
  const s = storeOf(owner);
  const id = `snap-${s.next++}`;
  s.snaps.set(id, fingerprints);
  while (s.snaps.size > MAX_SNAPSHOTS) s.snaps.delete(s.snaps.keys().next().value!);
  return { id, fingerprints };
}

/** Changes between snapshot `since` and the current fingerprints. Throws `not_found` for an unknown or expired id. */
export function diffSnapshot(owner: object, since: string, now: Map<string, string>): PreviewChanges {
  const before = storeOf(owner).snaps.get(since);
  if (!before) {
    throw new ToolFailure('not_found', `Unknown or expired snapshot "${since}" (the last ${MAX_SNAPSHOTS} previews are kept); preview again without compareTo`);
  }
  const added: string[] = [];
  const changed: string[] = [];
  const removed: string[] = [];
  for (const [id, fp] of now) {
    const old = before.get(id);
    if (old === undefined) added.push(id);
    else if (old !== fp) changed.push(id);
  }
  for (const id of before.keys()) if (!now.has(id)) removed.push(id);
  const cut = (a: string[]): string[] => a.slice(0, MAX_CHANGE_IDS);
  const truncated = [added, removed, changed].some((a) => a.length > MAX_CHANGE_IDS);
  const parts = [
    added.length ? `${added.length} added` : '',
    removed.length ? `${removed.length} removed` : '',
    changed.length ? `${changed.length} changed` : '',
  ].filter((p) => p !== '');
  const sample = [...added, ...changed].slice(0, 5);
  const summary = parts.length === 0 ? 'no changes' : `${parts.join(', ')}${sample.length ? ` (${sample.join(', ')}${added.length + changed.length > 5 ? ', ...' : ''})` : ''}`;
  return { added: cut(added), removed: cut(removed), changed: cut(changed), truncated, summary };
}
