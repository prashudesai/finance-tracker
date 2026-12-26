import { useState } from 'react';
import type { Holding } from '../../schema/holdings';
import type { SetupBasic } from '../../domain/setup';
import { useSaveSettings, useSettings, useTracker } from '../../store/tracker';
import { AppearanceChoice } from '../../ui/AppearanceChoice';
import { Field } from '../../ui/Field';
import { Modal } from '../../ui/Modal';
import ui from '../../ui/ui.module.css';
import { ExpenseForm, IncomeForm } from '../cashflow/EntryForms';
import { ImportStatement } from '../cashflow/ImportStatement';
import { LoanForm } from '../debts/LoanForm';
import { HoldingForm } from '../investments/HoldingForm';
import { TodayBalanceForm } from './TodayBalanceForm';

type StepKey = 'income' | 'expense' | 'investment' | 'loan' | 'balance' | 'appearance';

const IMPORT = 'Import a statement';

const STEPS: { key: StepKey; title: string; text: string; action?: string }[] = [
  {
    key: 'income',
    title: 'Add your income',
    text: 'A bank statement fills in income and spending together. Or add your salary by hand.',
    action: 'Add income',
  },
  {
    key: 'expense',
    title: 'Add an expense',
    text: 'Record what the household spends.',
    action: 'Add expense',
  },
  {
    key: 'investment',
    title: 'Add your investments',
    text: 'Add one here, and the rest from the Wealth page after setup.',
    action: 'Add investment',
  },
  {
    key: 'loan',
    title: 'Add a loan',
    text: 'Skip this if you have no loans.',
    action: 'Add loan',
  },
  // After the entries, so the month's opening balance can be worked back from today's.
  {
    key: 'balance',
    title: 'What’s in the bank today?',
    text: 'Your balance right now. The start of the month is worked out for you.',
    action: 'Set bank balance',
  },
  {
    key: 'appearance',
    title: 'Choose how it looks',
    text: 'Pick light or dark mode and a colour theme. You can change it later in Settings.',
  },
];

const KINDS: [Holding['kind'], string][] = [
  ['investment', 'Investment'],
  ['pf', 'PF'],
  ['ppf', 'PPF'],
  ['nps', 'NPS'],
];

const TOTAL_STEPS = STEPS.length + 1;

const stepOf = (key: StepKey) => STEPS.findIndex((row) => row.key === key) + 1;

const RESUME: Record<SetupBasic, StepKey> = {
  cash: 'income',
  investment: 'investment',
  balance: 'balance',
};

/** A name to start from: none for an account known only by its email address. */
const firstNameOf = (account: string) => {
  const first = account.trim().split(/\s+/)[0] ?? '';
  return first.includes('@') || first === 'You' ? '' : first;
};

/**
 * Shown until setup is finished or skipped. Each step opens the same form as its page.
 * With `resumeAt`, setup was left earlier and one part of it is being filled in.
 */
export function GettingStarted({
  accountName,
  resumeAt,
  onClose,
}: {
  accountName: string;
  resumeAt?: SetupBasic;
  onClose: () => void;
}) {
  const canEdit = useTracker((state) => state.canEdit);
  const settings = useSettings();
  const save = useSaveSettings();
  const setTourOpen = useTracker((state) => state.setTourOpen);
  const [step, setStep] = useState(
    resumeAt ? stepOf(RESUME[resumeAt]) : settings.familyMembers.length > 0 ? 1 : 0,
  );
  const [name, setName] = useState(() => firstNameOf(accountName));
  const [importing, setImporting] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [kind, setKind] = useState<Holding['kind']>('investment');

  if (!canEdit) return null;

  const firstName = name.trim();
  const current = STEPS[step - 1];
  // The tour follows however setup ends, and has its own Skip button.
  const finish = () => {
    onClose();
    if (settings.onboardingDone) return;
    save({ onboardingDone: true });
    setTourOpen(true);
  };
  const next = () => {
    if (step < STEPS.length) setStep(step + 1);
    else finish();
  };
  // A saved form moves setup on. Closing it without saving stays on the step.
  const saved = () => {
    setFormOpen(false);
    // Picked from Home's list, one part is all that was asked for.
    if (resumeAt) finish();
    else next();
  };
  // A bank statement covers income and spending; a card statement only spending.
  const imported = () => {
    setImporting(false);
    if (resumeAt) {
      finish();
      return;
    }
    const { income, expenses } = useTracker.getState().data;
    setStep(
      stepOf(income.length === 0 ? 'income' : expenses.length === 0 ? 'expense' : 'investment'),
    );
  };

  const form = (key: StepKey) => {
    if (key === 'balance') return <TodayBalanceForm onDone={saved} />;
    if (key === 'income') return <IncomeForm onDone={saved} />;
    if (key === 'expense') return <ExpenseForm onDone={saved} />;
    if (key === 'loan') return <LoanForm onDone={saved} />;
    if (key === 'investment') return <HoldingForm alreadyHeld kind={kind} onDone={saved} />;
    return null;
  };

  return (
    <section aria-label="Set up your finances" className={ui.card}>
      <div className={ui.split}>
        <span className={ui.caption}>Set up your finances</span>
        <span className={ui.caption}>
          Step {step + 1} of {TOTAL_STEPS}
        </span>
      </div>
      <div className={ui.meter} style={{ height: 5 }}>
        <span className={ui.meterFill} style={{ width: `${((step + 1) / TOTAL_STEPS) * 100}%` }} />
      </div>
      {step === 0 ? (
        <form
          className={ui.page}
          onSubmit={(event) => {
            event.preventDefault();
            if (!firstName) return;
            save({ familyMembers: [...settings.familyMembers, firstName] });
            setStep(1);
          }}
        >
          <div>
            <h2 style={{ fontSize: '1.4rem' }}>What's your first name?</h2>
            <p className={ui.subtitle}>A name to make this space yours.</p>
          </div>
          <Field label="First name">
            <input maxLength={60} onChange={(event) => setName(event.target.value)} value={name} />
          </Field>
          <div className={ui.actions} style={{ justifyContent: 'space-between' }}>
            <button className={ui.quiet} onClick={finish} type="button">
              Skip setup
            </button>
            <button className={ui.button} disabled={!firstName} type="submit">
              Continue
            </button>
          </div>
        </form>
      ) : current ? (
        <>
          <div>
            <h2 style={{ fontSize: '1.4rem' }}>{current.title}</h2>
            <p className={ui.subtitle}>{current.text}</p>
          </div>
          {current.key === 'investment' ? (
            <div aria-label="Account type" className={ui.segmented} role="group">
              {KINDS.map(([key, label]) => (
                <button
                  aria-pressed={kind === key}
                  className={kind === key ? ui.segmentActive : ui.segment}
                  key={key}
                  onClick={() => setKind(key)}
                  type="button"
                >
                  {label}
                </button>
              ))}
            </div>
          ) : null}
          {current.key === 'income' ? (
            <button className={ui.button} onClick={() => setImporting(true)} type="button">
              {IMPORT}
            </button>
          ) : null}
          {current.action ? (
            <button
              className={current.key === 'income' ? ui.quiet : ui.button}
              onClick={() => setFormOpen(true)}
              type="button"
            >
              {current.action}
            </button>
          ) : null}
          <div className={ui.actions} style={{ justifyContent: 'space-between' }}>
            {/* The name was saved on leaving the first step, so going back to it would add another. */}
            {step > 1 ? (
              <button className={ui.quiet} onClick={() => setStep(step - 1)} type="button">
                Back
              </button>
            ) : (
              <span />
            )}
            <div className={ui.actions}>
              {step < STEPS.length ? (
                <button className={ui.quiet} onClick={finish} type="button">
                  Skip setup
                </button>
              ) : null}
              <button
                className={current.action ? ui.quiet : ui.button}
                onClick={next}
                type="button"
              >
                {step === STEPS.length ? 'Finish' : current.action ? 'Skip step' : 'Continue'}
              </button>
            </div>
          </div>
          {/* Below the buttons: it's taller than a phone, and would push Finish off the screen. */}
          {current.key === 'appearance' ? <AppearanceChoice /> : null}
          {importing ? (
            <Modal fullScreenOnPhone onClose={() => setImporting(false)} title={IMPORT} wide>
              <ImportStatement onDone={imported} />
            </Modal>
          ) : null}
          {formOpen && current.action ? (
            <Modal fullScreenOnPhone onClose={() => setFormOpen(false)} title={current.action}>
              {form(current.key)}
            </Modal>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
