import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import {
  AccountStatusBadge,
  MoneyInput,
  PercentInput,
  Sheet,
} from './index';

describe('Foundation UI primitives & AppShell', () => {
  it('MoneyInput parses dollar strings including $(37.50) into integer cents', () => {
    const onChange = vi.fn();
    render(<MoneyInput label="金额" value={null} onChange={onChange} allowNegative />);
    const input = screen.getByLabelText(/金额/);

    fireEvent.change(input, { target: { value: '$1,234.56' } });
    expect(onChange).toHaveBeenLastCalledWith(123456);

    fireEvent.change(input, { target: { value: '$(37.50)' } });
    expect(onChange).toHaveBeenLastCalledWith(-3750);
  });

  it('PercentInput converts percentage strings into integer basis points', () => {
    const onChange = vi.fn();
    render(<PercentInput label="分成比例" value={9000} onChange={onChange} />);
    const input = screen.getByLabelText(/分成比例/) as HTMLInputElement;
    expect(input.value).toBe('90');

    fireEvent.change(input, { target: { value: '87.5' } });
    expect(onChange).toHaveBeenLastCalledWith(8750);
  });

  it('AccountStatusBadge renders distinct labels for all lifecycle states', () => {
    const { rerender } = render(<AccountStatusBadge status="eval" />);
    expect(screen.getByText('Eval')).toBeInTheDocument();

    rerender(<AccountStatusBadge status="blown" />);
    expect(screen.getByText('已爆仓')).toBeInTheDocument();
  });

  it('Sheet closes when Escape is pressed', () => {
    const onClose = vi.fn();
    render(
      <Sheet open={true} onClose={onClose} title="记成本">
        <div>内容</div>
      </Sheet>,
    );
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('App shell renders navigation, local indicator, and opens Ctrl+K command palette', () => {
    render(<App />);
    // Collapsed/icon-rail shells expose the local ledger chip by role/name;
    // expanded desktop shells render the full label text.
    expect(
      screen.queryByRole('status', { name: '本地账本 · 自动保存' }) ??
        screen.getByText('本地账本 · 自动保存'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /记一笔/ })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const dialog = screen.getByRole('dialog', { name: '命令面板' });
    expect(dialog).toBeInTheDocument();

    const search = screen.getByRole('combobox');
    fireEvent.change(search, { target: { value: '记出金' } });
    expect(screen.getByRole('option', { name: /记出金/ })).toBeInTheDocument();
  });
});
