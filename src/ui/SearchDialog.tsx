import { ChevronRight, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { searchRecords, SEARCH_KINDS, type SearchKind } from '../domain/search';
import { useTracker, useView } from '../store/tracker';
import { Field } from './Field';
import { formatDay, formatMoney, localDate } from './format';
import { Modal } from './Modal';
import styles from '../Shell.module.css';
import ui from './ui.module.css';

function SearchPanel({ onClose }: { onClose: () => void }) {
  const data = useView();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<SearchKind>('all');
  const { total, results, pages } = searchRecords(data, query, kind, localDate());
  const open = (path: string, state: unknown) => {
    onClose();
    void navigate(path, { state });
  };

  return (
    <div className={ui.page}>
      <div className={ui.form}>
        <Field label="Search by name, month or amount">
          <input
            autoComplete="off"
            data-autofocus
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Try salary, Nov 2026 or budget"
            type="search"
            value={query}
          />
        </Field>
        <Field label="Record type">
          <select onChange={(event) => setKind(event.target.value as SearchKind)} value={kind}>
            {SEARCH_KINDS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <p className={ui.caption} role="status">
        {query.trim().length < 2
          ? 'Type at least two characters.'
          : total > results.length
            ? `Showing ${results.length} of ${total} matches.`
            : total === 0 && pages.length > 0
              ? 'No records match, but you can go to:'
              : `${total} ${total === 1 ? 'match' : 'matches'}.`}
      </p>
      {pages.length > 0 ? (
        <ul aria-label="Pages" className={styles.searchPages}>
          {pages.map((page) => (
            <li key={page.title}>
              <button
                aria-label={`Go to ${page.title}`}
                onClick={() => open(page.path, page.state ?? null)}
                type="button"
              >
                <span>
                  <strong>{page.title}</strong>
                  <small>{page.detail}</small>
                </span>
                <ChevronRight aria-hidden="true" size={18} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <ul className={ui.list}>
        {results.map((row) => (
          <li className={ui.row} key={`${row.kind}-${row.id}`}>
            <div className={ui.rowMain}>
              <div className={ui.rowTitle}>{row.title}</div>
              <div className={ui.rowDetail}>
                {row.detail}
                {row.date ? ` · ${formatDay(row.date)} ${row.date.slice(0, 4)}` : ''}
              </div>
            </div>
            {row.amount === undefined ? null : (
              <span className={ui.amount}>{formatMoney(row.amount)}</span>
            )}
            <button className={ui.quiet} onClick={() => open(row.path, row.state)} type="button">
              Open
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** True once someone reaches the page bottom, as the older app showed the sync status. */
function useAtPageBottom() {
  const [atBottom, setAtBottom] = useState(false);

  useEffect(() => {
    let reached = false;
    const isAtBottom = () =>
      window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 24;
    const update = () => setAtBottom(isAtBottom() && (window.scrollY > 0 || reached));
    const intent = () => {
      if (isAtBottom()) reached = true;
      update();
    };
    window.addEventListener('scroll', intent, { passive: true });
    window.addEventListener('wheel', intent, { passive: true });
    window.addEventListener('touchend', intent, { passive: true });
    window.addEventListener('resize', update);
    const observer = new ResizeObserver(update);
    observer.observe(document.documentElement);
    return () => {
      window.removeEventListener('scroll', intent);
      window.removeEventListener('wheel', intent);
      window.removeEventListener('touchend', intent);
      window.removeEventListener('resize', update);
      observer.disconnect();
    };
  }, []);

  return atBottom;
}

function syncLabel(pending: number, online: boolean, syncedAt: Date | null) {
  if (!online) return pending > 0 ? 'Offline · will sync later' : 'Offline';
  if (pending > 0) return 'Saving…';
  if (!syncedAt) return 'Connecting…';
  const time = syncedAt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
  return `Synced ${time}`;
}

/** In the header, so any record is one tap away from every page. */
export function SearchButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        aria-label="Search"
        className={ui.iconButton}
        data-tip="Search"
        onClick={() => setOpen(true)}
        type="button"
      >
        <Search size={18} />
      </button>
      {open ? (
        <Modal fullScreenOnPhone onClose={() => setOpen(false)} steady title="Search">
          <SearchPanel onClose={() => setOpen(false)} />
        </Modal>
      ) : null}
    </>
  );
}

export function SyncStatus() {
  const atBottom = useAtPageBottom();
  const pending = useTracker((state) => state.pendingSaves);
  const syncedAt = useTracker((state) => state.syncedAt);
  const [online, setOnline] = useState(navigator.onLine);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  return (
    <span className={atBottom ? styles.syncVisible : styles.sync}>
      {syncLabel(pending, online, syncedAt)}
    </span>
  );
}
