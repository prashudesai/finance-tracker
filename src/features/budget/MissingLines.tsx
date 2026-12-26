import { Plus } from 'lucide-react';
import { useState } from 'react';
import type { withMissing } from '../../domain/budgetStarter';
import type { Budget } from '../../schema/records';
import ui from '../../ui/ui.module.css';
import styles from './Budget.module.css';
import { namesText } from './budgetText';

const DISMISSED_KEY = 'budgetMissingDismissed';

function dismissedBefore() {
  try {
    return localStorage.getItem(DISMISSED_KEY);
  } catch {
    return null;
  }
}

/**
 * What a saved plan leaves out, such as a policy added since, to add in one go. Set aside, it
 * stays away until something else is missing.
 */
export function MissingLines({
  missing: { budget, names },
  onAdd,
}: {
  missing: ReturnType<typeof withMissing>;
  onAdd: (budget: Budget) => void;
}) {
  const [dismissed, setDismissed] = useState(dismissedBefore);
  const key = `${budget.fy}: ${names.join(', ')}`;
  if (names.length === 0 || dismissed === key) return null;
  const setAside = () => {
    setDismissed(key);
    try {
      localStorage.setItem(DISMISSED_KEY, key);
    } catch {
      // It stays away for this visit.
    }
  };
  return (
    <div className={styles.missing}>
      <p className={ui.caption}>Not in this plan yet: {namesText(names)}.</p>
      <div className={ui.actions}>
        <button className={ui.quiet} onClick={() => onAdd(budget)} type="button">
          <Plus aria-hidden="true" size={16} /> Add{' '}
          {names.length === 1 ? 'it' : names.length === 2 ? 'both' : `all ${names.length}`}
        </button>
        <button className={ui.quiet} onClick={setAside} type="button">
          Not now
        </button>
      </div>
    </div>
  );
}
