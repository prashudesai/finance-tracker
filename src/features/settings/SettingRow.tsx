import { ChevronRight, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import styles from './Settings.module.css';

/** Colours for the row icons, from the theme's own palette. */
type Hue = 'blue' | 'green' | 'amber' | 'pink' | 'mint' | 'orange' | 'red';

export function SettingRow({
  icon: Icon,
  hue,
  title,
  text,
  value,
  onClick,
  to,
  danger = false,
  chevron = true,
}: {
  icon: LucideIcon;
  hue: Hue;
  title: string;
  text?: string | undefined;
  value?: string | undefined;
  onClick?: () => void;
  to?: string;
  danger?: boolean;
  chevron?: boolean;
}) {
  const body = (
    <>
      <span aria-hidden="true" className={styles.icon} data-hue={hue}>
        <Icon size={18} />
      </span>
      <span className={styles.text}>
        <span className={danger ? styles.dangerTitle : styles.title}>{title}</span>
        {text ? <span className={styles.sub}>{text}</span> : null}
      </span>
      {value ? <span className={styles.value}>{value}</span> : null}
      {chevron ? <ChevronRight aria-hidden="true" className={styles.chevron} size={18} /> : null}
    </>
  );
  return (
    <li>
      {to ? (
        <Link className={styles.row} to={to}>
          {body}
        </Link>
      ) : (
        <button className={styles.row} onClick={onClick} type="button">
          {body}
        </button>
      )}
    </li>
  );
}

export function SettingGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section aria-label={label} className={styles.group}>
      <h2 className={styles.groupLabel}>{label}</h2>
      <ul className={styles.list}>{children}</ul>
    </section>
  );
}
