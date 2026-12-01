/**
 * Webview UI state shared by the canvas, tool palette and properties panel: the active tool and the
 * selection. The document itself lives in `store.ts`; this holds only transient UI state.
 */
import { useSyncExternalStore } from 'react';
import type { ElementId } from '../core/model/types';

export type ToolId =
  | 'select'
  | 'hand'
  | 'rectangle'
  | 'ellipse'
  | 'diamond'
  | 'line'
  | 'arrow'
  | 'freehand'
  | 'text'
  | 'image'
  | 'frame'
  | 'sticky'
  | 'eraser'
  | 'icon';

export interface UiState {
  activeTool: ToolId;
  selection: readonly ElementId[];
  /** Icon chosen in the icon picker; the Icon tool places this name on click (Req 23.3). */
  iconName: string | undefined;
  /**
   * Tool palette toggle for the connector drag points: true or false pins them shown or hidden for this
   * window; undefined follows the `openboard.showConnectionPoints` setting.
   */
  connectionPoints: boolean | undefined;
  /** True while Alt (Option) is held with the canvas focused: the drag points show temporarily. */
  altHeld: boolean;
}

/** Whether the connector drag points are drawn: pinned by the toggle or setting, or Alt is held. */
export function connectionPointsVisible(state: Pick<UiState, 'connectionPoints' | 'altHeld'>, setting: boolean | undefined): boolean {
  return state.altHeld || (state.connectionPoints ?? setting ?? false);
}

const EMPTY: readonly ElementId[] = Object.freeze([]) as readonly ElementId[];

function sameIds(a: readonly ElementId[], b: readonly ElementId[]): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i]);
}

export class UiStateStore {
  private state: UiState = { activeTool: 'select', selection: EMPTY, iconName: undefined, connectionPoints: undefined, altHeld: false };
  private listeners = new Set<() => void>();

  subscribe = (l: () => void): (() => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };

  getState = (): UiState => this.state;

  private set(next: Partial<UiState>): void {
    this.state = { ...this.state, ...next };
    for (const l of [...this.listeners]) l();
  }

  setActiveTool = (tool: ToolId): void => {
    if (tool !== this.state.activeTool) this.set({ activeTool: tool });
  };

  setIconName = (name: string | undefined): void => {
    if (name !== this.state.iconName) this.set({ iconName: name });
  };

  /** Pin the connector drag points shown or hidden for this window (undefined: follow the setting). */
  setConnectionPoints = (on: boolean | undefined): void => {
    if (on !== this.state.connectionPoints) this.set({ connectionPoints: on });
  };

  setAltHeld = (held: boolean): void => {
    if (held !== this.state.altHeld) this.set({ altHeld: held });
  };

  private cancelListeners = new Set<() => void>();

  /** Subscribe to `cancelCreation`: in-progress creation gestures must be discarded without adding an Element. */
  onCancelCreation = (l: () => void): (() => void) => {
    this.cancelListeners.add(l);
    return () => this.cancelListeners.delete(l);
  };

  /** Emit `cancelCreation` (Esc, Req 5.13). Selection is untouched. */
  cancelCreation = (): void => {
    for (const l of [...this.cancelListeners]) l();
  };

  /** Replace the selection; a no-op when the ids are unchanged. */
  setSelection = (ids: readonly ElementId[]): void => {
    const next = ids.length === 0 ? EMPTY : [...ids];
    if (!sameIds(this.state.selection, next)) this.set({ selection: next });
  };
}

export const uiState = new UiStateStore();

export const getActiveTool = (): ToolId => uiState.getState().activeTool;
export const setActiveTool = (tool: ToolId): void => uiState.setActiveTool(tool);
export const getSelection = (): readonly ElementId[] => uiState.getState().selection;
export const setSelection = (ids: readonly ElementId[]): void => uiState.setSelection(ids);
export const subscribeUiState = (listener: () => void): (() => void) => uiState.subscribe(listener);

export const cancelCreation = (): void => uiState.cancelCreation();
export const onCancelCreation = (l: () => void): (() => void) => uiState.onCancelCreation(l);

export function useUiState(s: UiStateStore = uiState): UiState {
  return useSyncExternalStore(s.subscribe, s.getState, s.getState);
}
