import {
  CalendarRange,
  HandCoins,
  LayoutList,
  Sparkles,
  ShieldCheck,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useEffect } from 'react';
import { Link } from 'react-router';
import logo from '../../assets/logo.webp';
import styles from './FeaturesPage.module.css';

const GROUPS: { title: string; icon: LucideIcon; items: string[] }[] = [
  {
    title: 'Track everything',
    icon: LayoutList,
    items: [
      'Income and expenses, with recurring payments',
      'Import a bank or credit card statement, PDF, Excel or CSV, read privately on your phone: checked against its running balance, already-recorded entries left out, refunds taken off their purchase, and categories learned from your choices',
      'Monthly balances and a month-end review',
      'Investments, PMS, PF, PPF, NPS and gratuity',
      'Automatic monthly contributions to your investments',
      'Mutual fund and ETF values from the published daily price, when you ask for it',
      'Withdrawals and profit booking, with booked profit for each financial year',
      'PF interest credits and EPS history',
      'Your net worth over time, with a trend line on the Dashboard',
    ],
  },
  {
    title: 'Manage loans',
    icon: HandCoins,
    items: [
      'EMI tracking for all your loans',
      'Older loans work out what you’ve already repaid, with the working shown',
      'Part payments, rate changes, top-ups and revised EMIs',
      'Daily loan statements',
    ],
  },
  {
    title: 'Plan ahead',
    icon: CalendarRange,
    items: [
      'Insights on your dashboard, worked out privately on your phone',
      'A monthly recap of income, spending, savings and net worth',
      'Goals for education, a house, retirement and more, funded from your investments, with what to add each month to stay on track',
      'A retirement planner: your fund at retirement, how long it lasts as expenses rise, and what to change if it falls short',
      'Growth projections with stress, base and optimistic scenarios',
      'Portfolio mix: what your investments are made of against a common guide for your age, with tips and options to balance it',
      'Planned changes to see their effect on your future',
      'Income analysis: salary against other income, raises, this year against last, who earns what, and where each ₹100 goes',
      'Date range reports, exported as PDF or CSV',
      "EMI, payout, maturity and insurance renewal reminders on your phone's calendar",
      'Insurance policies in one place, with cover, nominee, claims helpline and renewals',
      "An emergency summary of who to call, policies, nominees, loans and papers, to print for when someone can't be reached",
      'A Needs attention list, so nothing gets missed',
    ],
  },
  {
    title: 'Share with family',
    icon: Users,
    items: [
      'Invite family with their Google account, and share the invite on WhatsApp',
      'Choose who can edit and who can only view',
      "See everyone's finances together, or one person at a time",
      "Add people by name only, like kids or parents who don't need a login",
      'See who changed what, and undo mistakes',
    ],
  },
  {
    title: 'Private by design',
    icon: ShieldCheck,
    items: [
      'Your records are encrypted on your device, so nobody else can read them',
      'A 30-second animation on the privacy page shows how your data is handled',
      'Unlock with Face ID, fingerprint or a passphrase',
      'New devices need your approval or your passphrase',
      'Hide every amount with one tap, for using it around others',
      'No ads, no tracking, and your data is never sold',
      'Delete your account and data anytime',
    ],
  },
  {
    title: 'Easy to use',
    icon: Sparkles,
    items: [
      'Free, and installs on your phone or computer like an app, with a step-by-step guide',
      'Works on phone and desktop',
      'Opens without internet once installed',
      "Stays unlocked on your saved devices, so there's no passphrase each visit",
      'Search your records by name, month or amount, or jump to any page',
      'Long-press the app icon for quick shortcuts on Android',
      'Add your own income sources and expense categories',
      'Quick setup that opens each form in place, then an app tour',
      'Encrypted backup and restore',
      'Send feedback or report a problem from inside the app',
      '8 colour themes, each in light and dark, and three text sizes',
    ],
  },
];

/** Open to everyone, so the link can be shared with people who haven't signed up. */
export function FeaturesPage() {
  useEffect(() => {
    document.title = 'Features · Finance Tracker';
  }, []);

  return (
    <main className={styles.page}>
      <header className={styles.hero}>
        <img alt="" className={styles.logo} height="80" src={logo} width="80" />
        <h1>Finance Tracker</h1>
        <p>All your family's money in one private app.</p>
        <Link className={styles.open} to="/">
          Open the app
        </Link>
      </header>
      <div className={styles.grid}>
        {GROUPS.map(({ title, icon: Icon, items }) => (
          <section className={styles.card} key={title}>
            <h2>
              <span aria-hidden="true" className={styles.icon}>
                <Icon size={18} />
              </span>
              {title}
            </h2>
            <ul>
              {items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <p className={styles.note}>
        <strong>Good to know:</strong> sign in with Google to start. Save your passphrase and
        recovery code safely. If you lose both, your data can't be recovered.
      </p>
      <p className={styles.footer}>
        <Link to="/privacy">Read how your data is handled</Link>
      </p>
    </main>
  );
}
