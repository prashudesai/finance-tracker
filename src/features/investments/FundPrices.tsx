import { useState } from 'react';
import { fundPrices } from '../../data/fundPrices';
import type { RecordWrite } from '../../data/repository';
import { holdingLabel } from '../../domain/analytics/positions';
import { priceUpdate } from '../../domain/fundPrices';
import type { Holding } from '../../schema/holdings';
import { useTracker } from '../../store/tracker';
import { localDate } from '../../ui/format';
import ui from '../../ui/ui.module.css';

const names = (rows: Holding[]) => rows.map((row) => holdingLabel(row)).join(', ');

/** Brings every linked fund's value up to its latest published price, as one change. */
export function FundPrices({ holdings }: { holdings: Holding[] }) {
  const commit = useTracker((state) => state.commit);
  const canEdit = useTracker((state) => state.canEdit);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');
  const linked = holdings.filter((row) => row.fund);
  if (linked.length === 0 || !canEdit) return null;

  const update = async () => {
    setBusy(true);
    setResult('');
    const today = localDate();
    const answers = await Promise.all(
      linked.map(async (holding) => {
        try {
          const fund = holding.fund as NonNullable<Holding['fund']>;
          return { holding, prices: await fundPrices(fund.code, fund.asOf, today) };
        } catch {
          return { holding, prices: null };
        }
      }),
    );
    // The records as they are now: something may have been added while the prices loaded.
    const data = useTracker.getState().data;
    const writes: RecordWrite[] = [];
    const failed: Holding[] = [];
    let current = 0;
    for (const { holding, prices } of answers) {
      const record = data.holdings.find((row) => row.id === holding.id);
      if (!record) continue;
      const answer = prices ? priceUpdate(record, data, prices, today) : { kind: 'unavailable' };
      if ('valuation' in answer) {
        writes.push({
          type: 'set',
          collection: 'valuations',
          id: answer.valuation.id,
          value: answer.valuation,
        });
      } else if (answer.kind === 'current') current += 1;
      else failed.push(record);
    }
    if (writes.length > 0) commit(writes);
    setBusy(false);
    setResult(
      [
        writes.length > 0 ? `${writes.length} updated.` : '',
        current > 0 ? `${current} already at the latest price.` : '',
        failed.length > 0
          ? `No price for ${names(failed)}. Check your connection and try again.`
          : '',
      ]
        .filter(Boolean)
        .join(' '),
    );
  };

  return (
    <section aria-label="Fund prices" className={ui.card}>
      <div className={ui.split}>
        <div>
          <h2>Fund prices</h2>
          <div className={ui.caption}>
            {linked.length} fund{linked.length === 1 ? '' : 's'} valued from the published daily
            price
          </div>
        </div>
        <button className={ui.quiet} disabled={busy} onClick={() => void update()} type="button">
          {busy ? 'Updating…' : 'Update fund prices'}
        </button>
      </div>
      <p aria-live="polite" className={ui.caption} style={{ margin: 0 }}>
        {result}
      </p>
    </section>
  );
}
