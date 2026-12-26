import { useState } from 'react';
import { searchFunds, type FundMatch } from '../../data/fundPrices';
import type { Holding } from '../../schema/holdings';
import { Field } from '../../ui/Field';
import { formatDay } from '../../ui/format';
import ui from '../../ui/ui.module.css';
import styles from './FundField.module.css';

export type Fund = NonNullable<Holding['fund']>;

export interface FundDraft {
  code: number;
  name: string;
  units: string;
}

/** Links a holding to a published fund, so its value can follow the fund's daily price. */
export function FundField({
  value,
  initial,
  suggestion,
  error,
  onChange,
}: {
  value: FundDraft | null;
  initial?: Fund | undefined;
  /** The holding's name, to start the search with. */
  suggestion: string;
  error?: string | undefined;
  onChange: (value: FundDraft | null) => void;
}) {
  const [query, setQuery] = useState<string | null>(null);
  const [matches, setMatches] = useState<FundMatch[] | null>(null);
  const [state, setState] = useState<'idle' | 'searching' | 'failed'>('idle');
  const text = (query ?? suggestion).trim();

  const search = async () => {
    if (text.length < 3) return;
    setState('searching');
    setMatches(null);
    try {
      setMatches(await searchFunds(text));
      setState('idle');
    } catch {
      setState('failed');
    }
  };

  if (value) {
    const unchanged = initial?.code === value.code && String(initial.units) === value.units;
    return (
      <div className={styles.fund}>
        <div className={ui.split}>
          <strong>{value.name}</strong>
          <button className={ui.textButton} onClick={() => onChange(null)} type="button">
            Remove
          </button>
        </div>
        <Field error={error} label="Units you hold now">
          <input
            inputMode="decimal"
            min="0"
            onChange={(event) => onChange({ ...value, units: event.target.value })}
            placeholder="Such as 152.384"
            step="any"
            type="number"
            value={value.units}
          />
        </Field>
        <p className={ui.caption}>
          {unchanged && initial
            ? `Entered on ${formatDay(initial.asOf)}. Contributions and withdrawals since then are worked out at each day’s price.`
            : 'From your fund’s statement or app. Later contributions and withdrawals are worked out at each day’s price.'}{' '}
          Then use Update fund prices on Wealth.
        </p>
      </div>
    );
  }

  return (
    <div className={styles.fund}>
      <div className={styles.search}>
        <Field label="Find the fund or ETF">
          <input
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              // Searching mustn't save the investment.
              event.preventDefault();
              void search();
            }}
            placeholder="Such as Parag Parikh Flexi Cap"
            value={query ?? suggestion}
          />
        </Field>
        <button
          className={ui.quiet}
          disabled={text.length < 3 || state === 'searching'}
          onClick={() => void search()}
          type="button"
        >
          {state === 'searching' ? 'Searching…' : 'Search'}
        </button>
      </div>
      <p className={ui.caption}>
        Searching sends only these words to mfapi.in, a public price list. It never gets your units,
        amounts or records.
      </p>
      {state === 'failed' ? (
        <p className={ui.fieldError} role="alert">
          The price list couldn’t be reached. Check your connection and try again.
        </p>
      ) : null}
      {matches?.length === 0 ? (
        <p className={ui.empty}>No fund has those words. Try fewer, such as the fund house.</p>
      ) : null}
      {matches && matches.length > 0 ? (
        <ul aria-label="Funds found" className={styles.matches}>
          {matches.slice(0, 30).map((row) => (
            <li key={row.code}>
              <button
                onClick={() => {
                  onChange({ code: row.code, name: row.name.slice(0, 200), units: '' });
                  setMatches(null);
                }}
                type="button"
              >
                {row.name}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {matches && matches.length > 30 ? (
        <p className={ui.caption}>
          The first 30 of {matches.length}. Add words such as Direct or Growth to narrow it.
        </p>
      ) : null}
    </div>
  );
}
