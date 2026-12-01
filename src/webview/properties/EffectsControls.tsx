/**
 * Properties_Panel controls for visual effects: shadow list, fill / stroke gradient editor, per-side
 * borders and custom dash. Each commit is one `openboard.element.update` (one undo step) built and
 * validated by effects-model.ts; a rejected value keeps the previous one and shows the error.
 */
import { useEffect, useId, useState } from 'react';
import type { Element, Gradient, Shadow } from '../../core/model';
import { GRADIENT_TYPES, MAX_SHADOWS } from '../../core/model/effects';
import { t } from '../i18n/t';
import { Select } from '../ui/Select';
import {
  buildAddShadow,
  buildBorderSide,
  buildClearBorders,
  buildDashCommit,
  buildGradientAngle,
  buildGradientCommit,
  buildGradientStop,
  buildGradientStops,
  buildGradientType,
  buildRemoveShadow,
  buildShadowEdit,
  dashText,
  defaultGradient,
  sharedStyleValue,
  SIDE_LABELS,
  type EffectCommit,
  type GradientField as GradientFieldName,
  type ShadowNumberKey,
} from './effects-model';
import { MIXED_LABEL, type FieldDef, type UpdateOp } from './model';

interface Props {
  def: FieldDef;
  elements: readonly Element[];
  readOnly: boolean;
  onUpdate(op: UpdateOp): void;
}

/** Applies a commit or reports its error. */
function useCommit(onUpdate: (op: UpdateOp) => void): [string | undefined, (c: EffectCommit) => void] {
  const [error, setError] = useState<string | undefined>();
  const apply = (c: EffectCommit): void => {
    if (c.ok) {
      setError(undefined);
      onUpdate(c.op);
    } else setError(c.error);
  };
  return [error, apply];
}

/** A text input that commits on blur or Enter and resets on Escape or when `value` changes. */
function CommitInput({
  label,
  value,
  placeholder,
  readOnly,
  inputMode,
  onCommit,
}: {
  label: string;
  value: string;
  placeholder?: string;
  readOnly: boolean;
  inputMode?: 'decimal' | 'text';
  onCommit(text: string): void;
}) {
  const id = useId();
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const commit = (text: string): void => {
    if (text !== value) onCommit(text);
  };
  return (
    <div className="ob-prop ob-prop-compact">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="text"
        inputMode={inputMode ?? 'decimal'}
        disabled={readOnly}
        value={draft}
        placeholder={placeholder}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={(e) => commit(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit((e.target as HTMLInputElement).value);
          else if (e.key === 'Escape') setDraft(value);
        }}
      />
    </div>
  );
}

/** Hex text input plus a native color swatch. */
function ColorInput({ label, value, readOnly, onCommit }: { label: string; value: string; readOnly: boolean; onCommit(hex: string): void }) {
  const swatch = /^#[0-9a-fA-F]{6}/.test(value) ? value.slice(0, 7) : '#000000';
  return (
    <div className="ob-prop-effect-color">
      <CommitInput label={label} value={value} readOnly={readOnly} inputMode="text" onCommit={onCommit} />
      <input
        type="color"
        aria-label={t('{0} swatch', label)}
        disabled={readOnly}
        value={swatch}
        onChange={(e) => {
          // Keep any alpha the hex text carried.
          const alpha = /^#[0-9a-fA-F]{8}$/.test(value) ? value.slice(7) : '';
          onCommit(e.target.value + alpha);
        }}
      />
    </div>
  );
}

function ErrorLine({ error }: { error: string | undefined }) {
  return error ? (
    <span role="alert" className="ob-prop-error">
      {error}
    </span>
  ) : null;
}

function MixedHint() {
  return <p className="ob-prop-hint">{t('{0}: the selected elements differ. Set a value to apply it to all.', MIXED_LABEL)}</p>;
}

// --- shadows -------------------------------------------------------------------------------------

const SHADOW_NUMBERS: readonly { key: ShadowNumberKey; label: () => string }[] = [
  { key: 'x', label: () => t('X offset') },
  { key: 'y', label: () => t('Y offset') },
  { key: 'blur', label: () => t('Blur') },
  { key: 'spread', label: () => t('Spread') },
  { key: 'opacity', label: () => t('Opacity') },
];

export function ShadowsField({ def, elements, readOnly, onUpdate }: Props) {
  const [error, apply] = useCommit(onUpdate);
  const shared = sharedStyleValue<Shadow[]>(elements, 'shadows');
  const list = shared.mixed ? [] : (shared.value ?? []);
  return (
    <fieldset className="ob-prop ob-prop-shadows" data-field={def.name}>
      <legend>{def.label}</legend>
      {shared.mixed ? <MixedHint /> : null}
      {list.map((sh, i) => (
        <div key={i} className="ob-prop-effect-item" data-shadow={i}>
          <div className="ob-prop-grid">
            <div className="ob-prop ob-prop-compact">
              <Select
                aria-label={t('Shadow {0} type', String(i + 1))}
                value={sh.type}
                disabled={readOnly}
                options={[
                  { value: 'drop', label: t('Drop shadow') },
                  { value: 'inner', label: t('Inner shadow') },
                ]}
                onChange={(v) => apply(buildShadowEdit(elements, list, i, 'type', v))}
              />
            </div>
            <ColorInput
              label={t('Color')}
              value={sh.color}
              readOnly={readOnly}
              onCommit={(v) => apply(buildShadowEdit(elements, list, i, 'color', v))}
            />
            {SHADOW_NUMBERS.map((n) => (
              <CommitInput
                key={n.key}
                label={n.label()}
                value={String(n.key === 'opacity' ? (sh.opacity ?? 100) : sh[n.key])}
                readOnly={readOnly}
                onCommit={(v) => apply(buildShadowEdit(elements, list, i, n.key, v))}
              />
            ))}
          </div>
          <button type="button" disabled={readOnly} onClick={() => apply(buildRemoveShadow(elements, list, i))}>
            {t('Remove shadow')}
          </button>
        </div>
      ))}
      <div className="ob-prop-image-fill-actions">
        <button type="button" disabled={readOnly || list.length >= MAX_SHADOWS} onClick={() => apply(buildAddShadow(elements, list, 'drop'))}>
          {t('Add drop shadow')}
        </button>
        <button type="button" disabled={readOnly || list.length >= MAX_SHADOWS} onClick={() => apply(buildAddShadow(elements, list, 'inner'))}>
          {t('Add inner shadow')}
        </button>
      </div>
      <ErrorLine error={error} />
    </fieldset>
  );
}

// --- gradients -----------------------------------------------------------------------------------

const GRADIENT_LABEL: Record<Gradient['type'], () => string> = {
  linear: () => t('Linear'),
  radial: () => t('Radial'),
  angular: () => t('Angular'),
};

export function GradientField({ def, elements, readOnly, onUpdate }: Props) {
  const field = def.name as GradientFieldName;
  const [error, apply] = useCommit(onUpdate);
  const shared = sharedStyleValue<Gradient>(elements, field);
  const g = shared.mixed ? undefined : shared.value;
  return (
    <fieldset className="ob-prop ob-prop-gradient" data-field={def.name}>
      <legend>{def.label}</legend>
      {shared.mixed ? <MixedHint /> : null}
      <div className="ob-prop ob-prop-compact">
        <Select
          aria-label={t('{0} type', def.label)}
          value={g?.type ?? 'none'}
          disabled={readOnly}
          options={[{ value: 'none', label: t('None') }, ...GRADIENT_TYPES.map((ty) => ({ value: ty, label: GRADIENT_LABEL[ty]() }))]}
          onChange={(v) => {
            if (v === 'none') apply(buildGradientCommit(elements, field, null));
            else if (g) apply(buildGradientType(elements, field, g, v as Gradient['type']));
            else apply(buildGradientCommit(elements, field, defaultGradient(v as Gradient['type'])));
          }}
        />
      </div>
      {g ? (
        <>
          {g.type !== 'radial' ? (
            <CommitInput
              label={t('Angle (degrees)')}
              value={String(g.angle ?? (g.type === 'linear' ? 90 : 0))}
              readOnly={readOnly}
              onCommit={(v) => apply(buildGradientAngle(elements, field, g, v))}
            />
          ) : null}
          {g.stops.map((st, i) => (
            <div key={i} className="ob-prop-grid ob-prop-effect-item" data-stop={i}>
              <ColorInput
                label={t('Stop {0} color', String(i + 1))}
                value={st.color}
                readOnly={readOnly}
                onCommit={(v) => apply(buildGradientStop(elements, field, g, i, 'color', v))}
              />
              <CommitInput
                label={t('Stop {0} position (%)', String(i + 1))}
                value={String(Math.round(st.offset * 1000) / 10)}
                readOnly={readOnly}
                onCommit={(v) => apply(buildGradientStop(elements, field, g, i, 'offset', v))}
              />
              {g.stops.length > 2 ? (
                <button type="button" disabled={readOnly} onClick={() => apply(buildGradientStops(elements, field, g, { remove: i }))}>
                  {t('Remove stop {0}', String(i + 1))}
                </button>
              ) : null}
            </div>
          ))}
          <div className="ob-prop-image-fill-actions">
            <button type="button" disabled={readOnly || g.stops.length >= 16} onClick={() => apply(buildGradientStops(elements, field, g, { add: true }))}>
              {t('Add stop')}
            </button>
          </div>
        </>
      ) : null}
      <ErrorLine error={error} />
    </fieldset>
  );
}

// --- per-side borders and dash -------------------------------------------------------------------

export function BordersField({ def, elements, readOnly, onUpdate }: Props) {
  const [error, apply] = useCommit(onUpdate);
  const shared = sharedStyleValue<[number, number, number, number]>(elements, 'borderWidths');
  const labels = SIDE_LABELS();
  return (
    <fieldset className="ob-prop ob-prop-borders" data-field={def.name}>
      <legend>{def.label}</legend>
      <div className="ob-prop-grid">
        {([0, 1, 2, 3] as const).map((side) => (
          <CommitInput
            key={side}
            label={labels[side]!}
            value={shared.mixed || !shared.value ? '' : String(shared.value[side])}
            placeholder={shared.mixed ? MIXED_LABEL : String(elements[0]?.style.strokeWidth ?? '')}
            readOnly={readOnly}
            onCommit={(v) => apply(buildBorderSide(elements, side, v))}
          />
        ))}
      </div>
      {shared.value || shared.mixed ? (
        <div className="ob-prop-image-fill-actions">
          <button type="button" disabled={readOnly} onClick={() => apply(buildClearBorders(elements))}>
            {t('Use one width for all sides')}
          </button>
        </div>
      ) : null}
      <ErrorLine error={error} />
    </fieldset>
  );
}

export function DashField({ def, elements, readOnly, onUpdate }: Props) {
  const [error, apply] = useCommit(onUpdate);
  const d = dashText(elements);
  return (
    <div className="ob-prop-cell" data-field={def.name}>
      <CommitInput
        label={def.label}
        value={d.text}
        placeholder={d.mixed ? MIXED_LABEL : t('e.g. 6 4')}
        readOnly={readOnly}
        inputMode="text"
        onCommit={(v) => apply(buildDashCommit(elements, v))}
      />
      <ErrorLine error={error} />
    </div>
  );
}
