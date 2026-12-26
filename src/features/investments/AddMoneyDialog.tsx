import { useState } from 'react';
import { holdingLabel, type PositionRow } from '../../domain/analytics/positions';
import { useTracker } from '../../store/tracker';
import { Field } from '../../ui/Field';
import { Modal } from '../../ui/Modal';
import ui from '../../ui/ui.module.css';
import { ContributionForm } from './HoldingEntryForms';

/** Money into any investment, picked here: the ones added to last come first. */
export function AddMoneyDialog({
  rows,
  onClose,
  onNew,
}: {
  rows: readonly PositionRow[];
  onClose: () => void;
  onNew: () => void;
}) {
  const data = useTracker((state) => state.data);
  // A holding withdrawn in full is closed.
  const open = rows
    .filter(
      ({ holding, position }) =>
        position.current !== 0 || !data.withdrawals.some((row) => row.holdingId === holding.id),
    )
    .map(({ holding }) => holding);
  const latest = new Map<string, string>();
  for (const { holdingId, date } of data.contributions) {
    if (date > (latest.get(holdingId) ?? '')) latest.set(holdingId, date);
  }
  const holdings = open.sort((a, b) =>
    (latest.get(b.id) ?? '').localeCompare(latest.get(a.id) ?? ''),
  );
  const [id, setId] = useState(holdings.length === 1 ? (holdings[0]?.id ?? '') : '');
  const chosen = holdings.find((holding) => holding.id === id);

  return (
    <Modal onClose={onClose} title="Money into an investment">
      {holdings.length === 0 ? (
        <div className={ui.page}>
          <p className={ui.empty}>You have no investments yet.</p>
          <button className={ui.primaryWide} onClick={onNew} type="button">
            Add an investment
          </button>
        </div>
      ) : (
        <div className={ui.page}>
          <Field label="Which one?">
            <select
              data-autofocus
              onChange={(event) => setId(event.target.value)}
              value={chosen ? id : ''}
            >
              <option value="">-- Select investment --</option>
              {holdings.map((holding) => (
                <option key={holding.id} value={holding.id}>
                  {holdingLabel(holding, open)}
                </option>
              ))}
            </select>
          </Field>
          {chosen?.autoContribute ? (
            <p className={ui.caption}>
              Its monthly contribution is added automatically. Enter only money on top of that.
            </p>
          ) : null}
          {chosen ? <ContributionForm holding={chosen} key={id} onDone={onClose} /> : null}
        </div>
      )}
    </Modal>
  );
}
