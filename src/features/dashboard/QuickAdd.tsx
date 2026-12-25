import {
  Banknote,
  FileUp,
  Landmark,
  PiggyBank,
  Plus,
  Receipt,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { useRef } from 'react';
import { useNavigate } from 'react-router';
import { useTracker } from '../../store/tracker';
import styles from '../../Shell.module.css';

const MENU_ID = 'quick-add-menu';

const CHOICES = [
  { label: 'Expense or loan payment', path: '/cash-flow', add: 'expense', Icon: Receipt },
  { label: 'Income', path: '/cash-flow', add: 'income', Icon: Banknote },
  { label: 'Money into an investment', path: '/investments', add: 'money', Icon: PiggyBank },
  { label: 'Import a statement', path: '/cash-flow', add: 'import', Icon: FileUp },
  { label: 'New investment', path: '/investments', add: 'investment', Icon: TrendingUp },
  { label: 'New loan or debt', path: '/debts', add: true, Icon: Landmark },
  { label: 'Insurance policy', path: '/insurance', add: true, Icon: ShieldCheck },
];

/** The dashboard's + button. Each choice opens that entry on its own page. */
export function QuickAdd() {
  const canEdit = useTracker((state) => state.canEdit);
  const navigate = useNavigate();
  const menu = useRef<HTMLDivElement>(null);
  if (!canEdit) return null;

  return (
    <>
      <button
        aria-label="Add record"
        className={styles.quickAdd}
        popoverTarget={MENU_ID}
        title="Add record"
        type="button"
      >
        <Plus size={22} />
      </button>
      <div
        aria-label="Add a record"
        className={styles.quickMenu}
        id={MENU_ID}
        popover="auto"
        ref={menu}
      >
        {CHOICES.map(({ label, path, add, Icon }) => (
          <button
            key={label}
            onClick={() => {
              menu.current?.hidePopover?.();
              void navigate(path, { state: { add } });
            }}
            type="button"
          >
            <Icon aria-hidden="true" size={18} />
            {label}
          </button>
        ))}
      </div>
    </>
  );
}
