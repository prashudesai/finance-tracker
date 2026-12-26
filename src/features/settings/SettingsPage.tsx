import {
  BellRing,
  ChevronRight,
  DatabaseBackup,
  HeartPulse,
  LifeBuoy,
  LogOut,
  MessageSquare,
  Palette,
  RefreshCw,
  Share2,
  ShieldCheck,
  Smartphone,
  Users,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import type { Account } from '../../Shell';
import type { SettingsPanel } from '../../domain/searchPages';
import { useTracker } from '../../store/tracker';
import { AppearanceChoice } from '../../ui/AppearanceChoice';
import { Avatar } from '../../ui/Avatar';
import { Modal } from '../../ui/Modal';
import { PageHeader } from '../../ui/PageHeader';
import { TEXT_SIZES, useTheme } from '../../ui/theme';
import { THEME_CHOICES } from '../../ui/themes';
import ui from '../../ui/ui.module.css';
import { DeleteAccount, ProfilePhoto } from './AccountPanel';
import { DataHealth, useHealthSummary } from './DataHealth';
import { DataBackup } from './DataPanel';
import { FamilyAccessPanel, ShareApp } from './FamilyPanel';
import { SendFeedback } from './FeedbackPanel';
import { GuideButton } from './GuidePanel';
import { Reminders } from './RemindersPanel';
import { DeviceUnlock, SecurityPanel } from './SecurityPanel';
import { SettingGroup, SettingRow } from './SettingRow';
import styles from './Settings.module.css';
import { AppUpdates, VERSION } from './UpdatesPanel';

/** Each panel's title, which its dialog shows too. */
const TITLES: Record<SettingsPanel, string> = {
  help: 'Help & guide',
  account: 'Account',
  reminders: 'Reminders',
  security: 'Security',
  feedback: 'Send feedback',
  share: 'Share the app',
  family: 'Family access',
  appearance: 'Appearance',
  data: 'Data & backup',
  health: 'Data health',
  updates: 'App & updates',
};

export function SettingsPage({ account }: { account: Account }) {
  const { state: target } = useLocation() as { state: { panel?: SettingsPanel } | null };
  // Some accounts have no security settings or feedback, so a link to those opens the page alone.
  const asked =
    (target?.panel === 'security' && !account.security) ||
    (target?.panel === 'feedback' && !account.sendFeedback)
      ? null
      : (target?.panel ?? null);
  const [panel, setPanel] = useState(asked);
  // Search can ask for another panel while this page is already open.
  const [answered, setAnswered] = useState(target);
  if (target !== answered) {
    setAnswered(target);
    if (asked) setPanel(asked);
  }
  const setTourOpen = useTracker((state) => state.setTourOpen);
  const repository = useTracker((state) => state.repository);
  const { theme, palette, textSize } = useTheme();
  const [syncing, setSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState('');

  const syncNow = () => {
    if (!navigator.onLine) {
      setSyncStatus('Your changes are safe here and will sync when you reconnect.');
      return;
    }
    setSyncing(true);
    void (repository?.flush?.() ?? Promise.resolve())
      .then(
        () => setSyncStatus('All changes are saved to the cloud.'),
        () => setSyncStatus('Sync could not finish. Your changes stay on this device.'),
      )
      .finally(() => setSyncing(false));
  };
  const healthSummary = useHealthSummary();
  const sizeName = TEXT_SIZES.find((size) => size.key === textSize)?.label ?? '';
  const paletteName = THEME_CHOICES.find((choice) => choice.key === palette)?.label ?? '';

  return (
    <div className={`${ui.page} ${styles.page}`}>
      <PageHeader eyebrow="Preferences" title="Settings" />

      <button className={styles.profile} onClick={() => setPanel('account')} type="button">
        <Avatar account={account} size={56} />
        <span className={styles.text}>
          <strong className={styles.name}>{account.name}</strong>
          <span className={styles.sub}>{account.email}</span>
          <span className={ui.visuallyHidden}>Account</span>
        </span>
        <ChevronRight aria-hidden="true" className={styles.chevron} size={18} />
      </button>

      <SettingGroup label="General">
        <SettingRow
          hue="blue"
          icon={Palette}
          onClick={() => setPanel('appearance')}
          text={[
            theme === 'dark' ? 'Dark' : 'Light',
            paletteName,
            textSize === 'standard' ? '' : `${sizeName} text`,
          ]
            .filter(Boolean)
            .join(' · ')}
          title="Appearance"
        />
        <SettingRow
          hue="amber"
          icon={BellRing}
          onClick={() => setPanel('reminders')}
          text="EMIs, payouts, renewals and month end"
          title="Reminders"
        />
      </SettingGroup>

      <SettingGroup label="Family & security">
        <SettingRow
          hue="green"
          icon={Users}
          onClick={() => setPanel('family')}
          text="Invite members and manage permissions"
          title="Family access"
        />
        <SettingRow
          hue="red"
          icon={LifeBuoy}
          text="Who to call, policies, nominees and papers"
          title="Emergency summary"
          to="/emergency"
        />
        {account.security ? (
          <SettingRow
            hue="mint"
            icon={ShieldCheck}
            onClick={() => setPanel('security')}
            text="Device unlock and your recovery key"
            title="Security"
          />
        ) : null}
      </SettingGroup>

      <SettingGroup label="Your data">
        <SettingRow
          hue="blue"
          icon={DatabaseBackup}
          onClick={() => setPanel('data')}
          text="Export, import and recovery"
          title="Data & backup"
        />
        <SettingRow
          hue="pink"
          icon={HeartPulse}
          onClick={() => setPanel('health')}
          text={healthSummary}
          title="Data health"
        />
        <SettingRow
          chevron={false}
          hue="mint"
          icon={RefreshCw}
          onClick={syncNow}
          text={syncStatus || 'Save every change to the cloud now'}
          title={syncing ? 'Syncing…' : 'Sync now'}
        />
      </SettingGroup>

      <SettingGroup label="Help">
        <SettingRow
          hue="amber"
          icon={LifeBuoy}
          onClick={() => setPanel('help')}
          text="Features, app tour and PDF guide"
          title="Help & guide"
        />
        {account.sendFeedback ? (
          <SettingRow
            hue="orange"
            icon={MessageSquare}
            onClick={() => setPanel('feedback')}
            text="Suggest a feature or report a problem"
            title="Send feedback"
          />
        ) : null}
        <SettingRow
          hue="green"
          icon={Share2}
          onClick={() => setPanel('share')}
          text="With a family who'd find it useful"
          title="Share the app"
        />
      </SettingGroup>

      <SettingGroup label="About">
        <SettingRow
          hue="mint"
          icon={Smartphone}
          onClick={() => setPanel('updates')}
          text="Updates and release notes"
          title="App & updates"
          value={`v${VERSION}`}
        />
        <SettingRow
          hue="blue"
          icon={ShieldCheck}
          text="What's stored and who can see it"
          title="Privacy"
          to="/privacy"
        />
      </SettingGroup>

      {account.signOut ? (
        <ul className={styles.list}>
          <SettingRow
            chevron={false}
            danger
            hue="red"
            icon={LogOut}
            onClick={account.signOut}
            title="Sign out"
          />
        </ul>
      ) : null}

      {panel ? (
        <Modal onClose={() => setPanel(null)} title={TITLES[panel]}>
          {panel === 'help' ? (
            <div className={ui.page}>
              <p>
                Track income, expenses, investments, retirement accounts and loans for your family.
                Balances are always calculated from your records, so totals stay consistent across
                devices.
              </p>
              <Link className={ui.quiet} to="/features">
                See all features
              </Link>
              <button
                className={ui.quiet}
                onClick={() => {
                  setPanel(null);
                  setTourOpen(true);
                }}
                type="button"
              >
                Start app tour
              </button>
              <GuideButton />
            </div>
          ) : null}
          {panel === 'feedback' && account.sendFeedback ? (
            <SendFeedback send={account.sendFeedback} startOpen />
          ) : null}
          {panel === 'share' ? (
            <div className={ui.page}>
              <p className={ui.caption}>
                Send the app's link to a family who'd find it useful. Nothing of yours is shared.
              </p>
              <ShareApp />
            </div>
          ) : null}
          {panel === 'reminders' ? <Reminders /> : null}
          {panel === 'account' ? (
            <div className={ui.page}>
              <p>
                {account.name} · {account.email}
              </p>
              <ProfilePhoto account={account} />
              <DeleteAccount account={account} />
            </div>
          ) : null}
          {panel === 'security' && account.security ? (
            <div className={ui.page}>
              <DeviceUnlock security={account.security} />
              <SecurityPanel security={account.security} />
            </div>
          ) : null}
          {panel === 'family' ? <FamilyAccessPanel account={account} /> : null}
          {panel === 'appearance' ? <AppearanceChoice /> : null}
          {panel === 'data' ? <DataBackup /> : null}
          {panel === 'health' ? <DataHealth onClose={() => setPanel(null)} /> : null}
          {panel === 'updates' ? <AppUpdates /> : null}
        </Modal>
      ) : null}
    </div>
  );
}
