// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Element } from '../../core/model';
import { seriousViolations } from '../axeHelper';
import type { UpdateOp } from './model';
import { PropertiesPanelView } from './PropertiesPanelView';

function rect(id: string, style: Record<string, unknown> = {}): Element {
  return {
    id, type: 'rectangle', x: 0, y: 0, width: 100, height: 50, rotation: 0,
    style: { fill: '#ffffff', stroke: '#000000', strokeWidth: 2, strokeStyle: 'solid', opacity: 100, cornerRadius: 0, ...style },
  } as unknown as Element;
}

const shadow = { type: 'drop', x: 0, y: 4, blur: 12, spread: 0, color: '#000000', opacity: 20 };

afterEach(cleanup);

describe('effect controls', () => {
  it('adds a drop shadow with one update and has no serious accessibility violations', async () => {
    const ops: UpdateOp[] = [];
    const { container } = render(<PropertiesPanelView elements={[rect('a')]} onUpdate={(o) => ops.push(o)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add drop shadow' }));
    expect(ops).toHaveLength(1);
    expect(ops[0]!.input).toEqual({ ids: ['a'], set: { shadows: [expect.objectContaining({ type: 'drop' })] } });
    expect(await seriousViolations(container)).toEqual([]);
  });

  it('edits an existing shadow on Enter and rejects an out-of-range value without an op', () => {
    const ops: UpdateOp[] = [];
    render(<PropertiesPanelView elements={[rect('a', { shadows: [shadow] })]} onUpdate={(o) => ops.push(o)} />);
    const blur = screen.getByLabelText('Blur') as HTMLInputElement;
    fireEvent.change(blur, { target: { value: '24' } });
    fireEvent.keyDown(blur, { key: 'Enter' });
    expect(ops).toHaveLength(1);
    expect((ops[0]!.input.set['shadows'] as { blur: number }[])[0]!.blur).toBe(24);

    fireEvent.change(blur, { target: { value: '9999' } });
    fireEvent.keyDown(blur, { key: 'Enter' });
    expect(ops).toHaveLength(1);
    expect(screen.getByRole('alert').textContent).toContain('blur');
  });

  it('commits a per-side border and a custom dash', () => {
    const ops: UpdateOp[] = [];
    render(<PropertiesPanelView elements={[rect('a')]} onUpdate={(o) => ops.push(o)} />);
    const bottom = screen.getByLabelText('Bottom') as HTMLInputElement;
    fireEvent.change(bottom, { target: { value: '1' } });
    fireEvent.keyDown(bottom, { key: 'Enter' });
    const dash = screen.getByLabelText('Dash and gap') as HTMLInputElement;
    fireEvent.change(dash, { target: { value: '6 4' } });
    fireEvent.keyDown(dash, { key: 'Enter' });
    expect(ops.map((o) => o.input.set)).toEqual([{ borderWidths: [2, 2, 1, 2] }, { strokeDash: [6, 4] }]);
  });

  it('shows gradient stops once a gradient is set', () => {
    const g = { type: 'linear', angle: 90, stops: [{ offset: 0, color: '#000000' }, { offset: 1, color: '#ffffff' }] };
    render(<PropertiesPanelView elements={[rect('a', { fillGradient: g })]} onUpdate={() => undefined} />);
    expect(screen.getByLabelText('Stop 2 color')).toBeTruthy();
    expect((screen.getByLabelText('Stop 2 position (%)') as HTMLInputElement).value).toBe('100');
  });
});
