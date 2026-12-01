import { MOCKUP_FIELD_SPECS } from '../model/mockup-fields';
import type { BoardDocument, Element } from '../model/types';
import { scanTokenReferences } from '../tokens/references';
import { TOKEN_CATEGORIES } from '../tokens/types';

/** Req 11.14: at least one Token in the collection. */
function hasTokens(doc: BoardDocument): boolean {
  const tokens = doc.tokens;
  if (!tokens) return false;
  return TOKEN_CATEGORIES.some((c) => {
    const entries = tokens[c];
    return entries !== undefined && Object.keys(entries).length > 0;
  });
}

/** Req 11.14: at least one Token_Reference in an element or Library entry. */
function hasTokenReference(doc: BoardDocument): boolean {
  return scanTokenReferences({ elements: doc.elements, library: doc.library }).length > 0;
}

/** Req 13.11, 14.16: a Frame that is a Component_Master or Component_Instance. */
function hasComponentField(doc: BoardDocument): boolean {
  return doc.elements.some((el) => el.type === 'frame' && (el.component !== undefined || el.instanceOf !== undefined));
}

/** Req 19.12, 20.1: a Layout_Frame, or any element with `sizing` or `ignoreLayout`. */
function hasLayoutField(doc: BoardDocument): boolean {
  return doc.elements.some(
    (el) =>
      (el.type === 'frame' && el.layout !== undefined) || el.sizing !== undefined || el.ignoreLayout !== undefined,
  );
}

/** Req 23.12: at least one Icon element. */
function hasIcon(doc: BoardDocument): boolean {
  return doc.elements.some((el) => el.type === 'icon');
}

/**
 * True when the document uses any feature that only exists in schema version 2.
 * Each Schema_V2_Feature adds its own clause here.
 */
export function hasSchemaV2Feature(doc: BoardDocument): boolean {
  return (
    hasTokens(doc) ||
    hasTokenReference(doc) ||
    doc.settings?.activeMode !== undefined ||
    hasComponentField(doc) ||
    hasLayoutField(doc) ||
    hasIcon(doc)
  );
}

/** Style fields that only exist in schema version 3 (visual effects). */
export const SCHEMA_V3_STYLE_FIELDS: readonly string[] = MOCKUP_FIELD_SPECS.filter((s) => s.schemaV3 && s.location === 'style').map((s) => s.name);
/** Element fields that only exist in schema version 3 (typography). */
export const SCHEMA_V3_ELEMENT_FIELDS: readonly string[] = MOCKUP_FIELD_SPECS.filter((s) => s.schemaV3 && s.location !== 'style').map((s) => s.name);
/** Text run fields that only exist in schema version 3. */
export const SCHEMA_V3_RUN_FIELDS: readonly string[] = ['strike', 'color', 'fontWeight'];

/** Layout keys that only exist in schema version 3 (grid and wrapping stacks). */
export const SCHEMA_V3_LAYOUT_FIELDS: readonly string[] = ['mode', 'wrap', 'rowGap', 'columns'];

function usesV3(elements: readonly Element[]): boolean {
  return elements.some((el) => {
    if (el.type === 'frame' && el.layout !== undefined) {
      const layout = el.layout as unknown as Record<string, unknown>;
      if (SCHEMA_V3_LAYOUT_FIELDS.some((f) => layout[f] !== undefined)) return true;
    }
    const style = el.style as unknown as Record<string, unknown> | undefined;
    if (style !== undefined && SCHEMA_V3_STYLE_FIELDS.some((f) => style[f] !== undefined)) return true;
    const rec = el as unknown as Record<string, unknown>;
    if (SCHEMA_V3_ELEMENT_FIELDS.some((f) => rec[f] !== undefined)) return true;
    const runs = rec['runs'];
    return Array.isArray(runs) && runs.some((r) => typeof r === 'object' && r !== null && SCHEMA_V3_RUN_FIELDS.some((f) => (r as Record<string, unknown>)[f] !== undefined));
  });
}

/** True when the document uses a visual effect, a typography field, a run color/weight/strike, or registered fonts. */
export function hasSchemaV3Feature(doc: BoardDocument): boolean {
  return (
    (doc.fonts !== undefined && doc.fonts.length > 0) ||
    (doc.styles !== undefined && doc.styles.length > 0) ||
    usesV3(doc.elements) ||
    doc.library.some((entry) => usesV3(entry.elements))
  );
}

/** The lowest schema version able to represent the document (Req 3.1-3.3). */
export function effectiveSchemaVersion(doc: BoardDocument): number {
  if (hasSchemaV3Feature(doc)) return 3;
  return hasSchemaV2Feature(doc) ? 2 : 1;
}
