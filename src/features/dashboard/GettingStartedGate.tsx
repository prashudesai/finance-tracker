import { lazy, Suspense, useState } from 'react';
import { SETUP_BASICS, setupProgress, type SetupBasic } from '../../domain/setup';
import { useSettings, useTracker } from '../../store/tracker';
import { StartCard } from './StartCard';

const Setup = lazy(() =>
  import('./GettingStarted').then(({ GettingStarted }) => ({ default: GettingStarted })),
);

/**
 * Quick setup, loaded only while it's open: it brings every entry form with it, which a set-up
 * account never needs on Home. Skipped or left early, a card offers what's still missing.
 */
export function GettingStartedGate({ accountName }: { accountName: string }) {
  const canEdit = useTracker((state) => state.canEdit);
  const basics = useTracker((state) => state.data);
  const { onboardingDone, setupHidden } = useSettings();
  const [resumeAt, setResumeAt] = useState<SetupBasic | null>(null);
  if (!canEdit) return null;
  if (!onboardingDone || resumeAt) {
    return (
      <Suspense fallback={null}>
        <Setup
          accountName={accountName}
          onClose={() => setResumeAt(null)}
          {...(resumeAt ? { resumeAt } : {})}
        />
      </Suspense>
    );
  }
  const progress = setupProgress(basics);
  if (setupHidden || SETUP_BASICS.every((key) => progress[key])) return null;
  return <StartCard onOpen={setResumeAt} />;
}
