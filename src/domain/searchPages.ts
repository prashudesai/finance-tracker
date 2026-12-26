import type { SearchKind } from './search';

/** The settings screens search can open, by the name the settings page knows them by. */
export type SettingsPanel =
  | 'help'
  | 'account'
  | 'reminders'
  | 'security'
  | 'feedback'
  | 'share'
  | 'family'
  | 'appearance'
  | 'data'
  | 'health'
  | 'updates';

export interface PageResult {
  title: string;
  detail: string;
  path: string;
  state?: { panel: SettingsPanel } | { balances: true } | { commitments: true };
}

interface Page extends PageResult {
  /** Other words people use for it, besides the title. */
  words: string;
  /** The record type it belongs to, so choosing that type still offers it. */
  kind?: SearchKind;
}

const settings = (panel: SettingsPanel, title: string, detail: string, words: string): Page => ({
  title,
  detail,
  words,
  path: '/settings',
  state: { panel },
});

/** Where search can go, besides records. Titles match the names on screen. */
export const PAGES: Page[] = [
  {
    title: 'Money',
    detail: 'Income, spending and what remains',
    words: 'cash flow expenses spending',
    path: '/cash-flow',
  },
  {
    title: 'Monthly balances',
    detail: 'Opening and closing money in the bank',
    words: 'bank balance account savings opening closing',
    path: '/cash-flow',
    state: { balances: true },
  },
  {
    title: 'Regular payments',
    detail: 'Rent, bills and other money that repeats',
    words: 'recurring commitments subscriptions bills monthly',
    path: '/cash-flow',
    state: { commitments: true },
  },
  {
    title: 'Investments',
    detail: 'Everything you own and how it is doing',
    words: 'wealth portfolio holdings returns',
    path: '/investments',
    kind: 'investment',
  },
  {
    title: 'Loans',
    detail: 'What is still owed, and paying it off',
    words: 'debts emi interest prepay',
    path: '/debts',
    kind: 'debt',
  },
  {
    title: 'Insurance',
    detail: 'Policies, cover and renewals',
    words: 'policy policies premium renewal',
    path: '/insurance',
    kind: 'insurance',
  },
  {
    title: 'Emergency summary',
    detail: 'Who to call, policies, nominees and papers',
    words: 'contacts will documents print',
    path: '/emergency',
    kind: 'emergency',
  },
  {
    title: 'Planning overview',
    detail: 'Retirement, goals and the budget together',
    words: 'plan future',
    path: '/analytics/overview',
  },
  {
    title: 'Growth projection',
    detail: 'What investments could grow to',
    words: 'future forecast wealth years',
    path: '/analytics/projection',
  },
  {
    title: 'Goals',
    detail: 'College, a house and other plans',
    words: 'goal planning target education house wedding vacation saving',
    path: '/analytics/goals?view=goals',
  },
  {
    title: 'Retirement planner',
    detail: 'What you need, and whether you are on course',
    words: 'retire pension fire goal planning',
    path: '/analytics/goals?view=retirement',
  },
  {
    title: 'Yearly budget',
    detail: 'What the year is planned to cost',
    words: 'plan spending planned school fees',
    path: '/analytics/budget',
  },
  {
    title: 'Budget vs actual',
    detail: 'Spending so far against the plan',
    words: 'over under variance',
    path: '/analytics/budget-actual',
  },
  {
    title: 'Analytics',
    detail: 'Charts for the financial year',
    words: 'insights charts surplus trends net worth history year',
    path: '/analytics',
  },
  {
    title: 'Portfolio mix',
    detail: 'How investments are split, and other options',
    words: 'allocation equity debt gold diversify rates',
    path: '/analytics/mix',
  },
  {
    title: 'Income',
    detail: 'Earnings by person and source',
    words: 'earnings raise history',
    path: '/analytics/income',
    kind: 'income',
  },
  {
    title: 'Date range reports',
    detail: 'Totals for a financial year or any dates',
    words: 'tax report statement export csv pdf download fy financial year itr',
    path: '/analytics/reports',
  },
  settings(
    'data',
    'Data & backup',
    'Export, import and recovery',
    'backup export import restore download copy csv delete archive',
  ),
  settings(
    'health',
    'Data health',
    'Records worth a second look',
    'check duplicates missing problems errors',
  ),
  settings(
    'family',
    'Family access',
    'Invite members and manage permissions',
    'invite members share people viewer',
  ),
  settings(
    'reminders',
    'Reminders',
    'EMIs, payouts, renewals and month end',
    'notifications calendar alerts',
  ),
  settings(
    'security',
    'Security',
    'Device unlock and your recovery key',
    'lock password passphrase pin face fingerprint encryption',
  ),
  settings(
    'appearance',
    'Appearance',
    'Theme, colours and text size',
    'dark light mode color font bigger larger',
  ),
  settings('account', 'Account', 'Your photo and sign-in', 'profile email delete name'),
  settings('help', 'Help & guide', 'Features, app tour and PDF guide', 'how support features'),
  settings(
    'feedback',
    'Send feedback',
    'Suggest a feature or report a problem',
    'report problem bug contact support',
  ),
  settings('share', 'Share the app', "With a family who'd find it useful", 'invite friend'),
  settings(
    'updates',
    'App & updates',
    'Updates and release notes',
    'release notes refresh install',
  ),
  {
    title: 'Settings',
    detail: 'Preferences for this app',
    words: 'preferences options sign out sync',
    path: '/settings',
  },
];
