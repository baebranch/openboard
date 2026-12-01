import { useMemo } from 'react';
import type { Element } from '../../core/model';
import { IMAGE_UNREADABLE_MESSAGE } from '../../core/image';
import { decodeImage } from '../editing/EditingLayer';
import { planImageFill, rejectionMessages, type RawImageFile } from '../editing/media';
import { dispatchOp } from '../ops';
import { store as defaultStore, useWebviewState, type WebviewStore } from '../store';
import { emitFocusBounds } from '../canvas/viewportBus';
import { setSelection, useUiState } from '../uiState';
import type { ComponentOp } from './component-model';
import type { UpdateOp } from './model';
import { FontEnvContext, PropertiesPanelView } from './PropertiesPanelView';
import { fontFormat, MAX_FONT_BYTES } from '../../core/text/font-file';
import { t } from '../i18n/t';

/** Properties_Panel bound to the webview store and selection (Req 6.6-6.9). */
export function PropertiesPanel({ store = defaultStore }: { store?: WebviewStore }) {
  const { doc, readOnly } = useWebviewState(store);
  const { selection } = useUiState();
  const elements = useMemo<Element[]>(() => {
    if (!doc) return [];
    const want = new Set(selection);
    return doc.elements.filter((e) => want.has(e.id));
  }, [doc, selection]);
  const onUpdate = (op: UpdateOp): void => {
    dispatchOp(op.tool, op.input);
  };
  const onImageFill = async (file: File, ids: string[]): Promise<string | undefined> => {
    let raw: RawImageFile;
    try {
      raw = { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()), size: file.size };
    } catch {
      return IMAGE_UNREADABLE_MESSAGE;
    }
    const plan = await planImageFill(ids, raw, decodeImage);
    if (!plan.op) return rejectionMessages(plan.rejected ? [plan.rejected] : [])[0] ?? IMAGE_UNREADABLE_MESSAGE;
    dispatchOp(plan.op.tool, plan.op.input);
    return undefined;
  };
  const onComponentOp = (op: ComponentOp): void => {
    dispatchOp(op.tool, op.input);
  };
  // Select the master and bring it into view; neither adds an Undo_History entry (Req 14.19).
  const onGoToMaster = (id: string): void => {
    const master = doc?.elements.find((e) => e.id === id);
    if (!master) return;
    setSelection([id]);
    emitFocusBounds({ x: master.x, y: master.y, width: master.width, height: master.height });
  };
  const fontEnv = useMemo(() => ({ registered: doc?.fonts ?? [], onFontFile: readOnly ? undefined : registerFontFile }), [doc?.fonts, readOnly]);
  return (
    <FontEnvContext.Provider value={fontEnv}>
      <PropertiesPanelView
        elements={elements}
        readOnly={readOnly}
        onUpdate={onUpdate}
        onImageFill={onImageFill}
        tokens={doc?.tokens}
        allElements={doc?.elements}
        onComponentOp={onComponentOp}
        onOp={onComponentOp}
        onGoToMaster={onGoToMaster}
      />
    </FontEnvContext.Provider>
  );
}

/**
 * Sends a font file to `openboard.font.register` (one undo step). The host reads the family, weight and
 * metrics; the family then appears at the top of the font list. Obvious problems are reported here.
 */
export async function registerFontFile(file: File): Promise<string | undefined> {
  if (file.size > MAX_FONT_BYTES) return t('Font files are limited to 10 MB.');
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    return t('The font file could not be read.');
  }
  if (!fontFormat(bytes)) return t('Not a font file: choose a .ttf, .otf, .woff or .woff2 file.');
  dispatchOp('openboard.font.register', { data: bytesToBase64(bytes) });
  return undefined;
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
