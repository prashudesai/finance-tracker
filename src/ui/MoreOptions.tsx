import { ChevronDown } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import ui from './ui.module.css';

/**
 * The fields of a long form most entries never change. Closed, it says what they're set to;
 * it opens by itself when one of them needs fixing, so an error is never out of sight.
 */
export function MoreOptions({
  label = 'More options',
  summary,
  startOpen = false,
  hasError = false,
  children,
}: {
  label?: string;
  summary: string;
  startOpen?: boolean;
  hasError?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(startOpen);
  const element = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    if (hasError) setOpen(true);
  }, [hasError]);

  // The browser refuses to submit a field it finds invalid, and can't point at a hidden one.
  useEffect(() => {
    const node = element.current;
    const show = () => setOpen(true);
    node?.addEventListener('invalid', show, true);
    return () => node?.removeEventListener('invalid', show, true);
  }, []);

  return (
    <details
      className={ui.moreOptions}
      onToggle={(event) => setOpen(event.currentTarget.open)}
      open={open}
      ref={element}
    >
      <summary className={ui.moreSummary}>
        <span>
          <strong>{label}</strong>
          <small>{summary}</small>
        </span>
        <ChevronDown aria-hidden="true" className={ui.foldArrow} size={18} />
      </summary>
      <div className={ui.form}>{children}</div>
    </details>
  );
}
