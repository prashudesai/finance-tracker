import { useTracker } from '../../store/tracker';
import { downloadTablePdf } from '../../ui/pdf';
import ui from '../../ui/ui.module.css';

const GUIDE = [
  ['Dashboard', 'Net worth, this month, trends, portfolio and debts at a glance.'],
  ['Income & Expense', 'Record money in and out, post recurring items, and review each month.'],
  ['Investment', 'Holdings, PMS, PF, PPF, NPS and gratuity, with values and contributions.'],
  ['Debts', 'Loans, EMIs, part payments, rate changes, top-ups and statement corrections.'],
  [
    'Analysis & Planning',
    'Trends, income, growth projections, goals, the retirement planner and date range reports.',
  ],
  ['Net worth', 'Current value of all holdings, less what remains on all loans.'],
  ['Invested', 'Opening amount plus contributions.'],
  ['Current value', 'Latest valuation, plus contributions and interest dated after it.'],
  ['XIRR', 'Annualised return that accounts for when each amount was invested.'],
  ['Gratuity', 'Basic salary x 15/26 x years counted, after 5 years, capped at 20,00,000.'],
  [
    'Unrecorded house expense',
    'Opening balance + income - expenses - invested from the bank + money back from investments + loans paid into the bank - closing balance. Counted as an expense.',
  ],
];

const saveGuide = () =>
  downloadTablePdf({
    title: 'Finance Tracker guide',
    subtitle: 'Features and calculations',
    columns: [
      { label: 'Topic', width: 55 },
      { label: 'What it means', width: 220 },
    ],
    rows: GUIDE,
    file: 'finance-tracker-guide.pdf',
  });

export function GuideButton() {
  const report = useTracker((state) => state.report);
  return (
    <button
      className={ui.quiet}
      onClick={() => {
        saveGuide().catch(() => report('The PDF could not be created. Please try again.'));
      }}
      type="button"
    >
      Save PDF guide
    </button>
  );
}
