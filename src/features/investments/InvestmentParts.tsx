import { ChevronRight, Plus } from 'lucide-react';
import type { CategoryRow } from '../../domain/analytics/positions';
import { monthlyContribution } from '../../domain/holdings';
import { formatMoney, signedMoney } from '../../ui/format';
import { Metric } from '../../ui/Stat';
import ui from '../../ui/ui.module.css';

const CARD_TITLES: Record<string, string> = {
  PF: 'PF Accounts',
  NPS: 'NPS Portfolio',
  PPF: 'PPF Accounts',
};

export function AddButton({
  onPick,
  kinds,
}: {
  onPick: (value: string) => void;
  kinds: [string, string][];
}) {
  return (
    <details style={{ position: 'relative' }}>
      <summary className={ui.button} style={{ listStyle: 'none' }}>
        <Plus size={16} /> Add
      </summary>
      <div
        className={ui.card}
        style={{
          position: 'absolute',
          right: 0,
          zIndex: 1,
          padding: 8,
          gap: 4,
          minWidth: 170,
          background: 'var(--surface-raised)',
          maxHeight: '60dvh',
          overflowY: 'auto',
        }}
      >
        {kinds.map(([value, label]) => (
          <button
            className={ui.quiet}
            key={value}
            onClick={(event) => {
              event.currentTarget.closest('details')?.removeAttribute('open');
              onPick(value);
            }}
            type="button"
          >
            {label}
          </button>
        ))}
      </div>
    </details>
  );
}

export function CategoryCard({
  category,
  onOpen,
  primary,
  monthlyLabel = 'Monthly',
  extra,
}: {
  category: CategoryRow;
  onOpen: () => void;
  primary: { label: string; value: string };
  monthlyLabel?: string;
  extra?: { label: string; value: string };
}) {
  const monthly = category.rows.reduce((sum, row) => sum + monthlyContribution(row.holding), 0);
  const tone = category.gain < 0 ? ui.loss : ui.gain;
  return (
    <button className={ui.categoryCard} onClick={onOpen} type="button">
      <div className={ui.split}>
        <div>
          <div style={{ fontWeight: 600 }}>{CARD_TITLES[category.name] ?? category.name}</div>
          <div className={ui.caption}>
            {category.count}{' '}
            {CARD_TITLES[category.name]
              ? category.count === 1
                ? 'account'
                : 'accounts'
              : category.count === 1
                ? 'holding'
                : 'holdings'}
          </div>
        </div>
        <ChevronRight aria-hidden="true" size={16} />
      </div>
      <div className={ui.compact}>
        <Metric label="Current value" value={formatMoney(category.current)} />
        <Metric label={primary.label} value={primary.value} tone={ui.gain} />
        <Metric label="Invested" value={formatMoney(category.invested)} />
        <Metric label="Gain / loss" tone={tone} value={signedMoney(category.gain)} />
        {monthly > 0 ? <Metric label={monthlyLabel} value={formatMoney(monthly)} /> : null}
        {extra ? <Metric label={extra.label} value={extra.value} /> : null}
      </div>
    </button>
  );
}
