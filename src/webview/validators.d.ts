/** Build-time standalone validators (dist/validators.js, produced by scripts/build-schemas.mjs). */
declare module 'openboard-validators' {
  import type { MessageValidators } from '../shared/messages';
  import type { BoardValidator } from '../core/format/parser';
  export const validateWebviewToHost: MessageValidators['validateWebviewToHost'];
  export const validateHostToWebview: MessageValidators['validateHostToWebview'];
  /** Board file validator (used by the web demo, which has no extension host to parse files). */
  export const validateBoard: BoardValidator;
}

declare module '*.css';
