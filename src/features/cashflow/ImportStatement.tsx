import { AlertTriangle, CheckCircle2, FileText, Lock, ShieldCheck, Upload } from 'lucide-react';
import { type ChangeEvent, useState } from 'react';
import { parseCsv, type ParsedStatement, readStatement } from '../../domain/statement';
import ui from '../../ui/ui.module.css';
import styles from './ImportStatement.module.css';
import { PdfPasswordError, pdfRows } from './statementPdf';
import { type Added, Review, type Source } from './StatementReview';
import { isZip, OldExcelError, sheetRows, tableRows } from './statementSheet';

/** Files larger than this are rarely a statement, and slow a phone down. */
const MAX_BYTES = 15 * 1024 * 1024;

type Stage =
  | { kind: 'pick'; error?: string }
  | { kind: 'password'; file: File; wrong: boolean }
  | { kind: 'reading'; name: string }
  | { kind: 'review'; name: string; parsed: ParsedStatement }
  | { kind: 'done'; counts: Added };

/**
 * Money › Import statement: read a CSV, Excel or PDF statement on the device, check it, and choose
 * what to add as income and spending. Nothing is saved until Add is pressed, and the saved
 * records are ordinary ones, each with the statement's narration as its notes.
 */
export function ImportStatement({ onDone }: { onDone: () => void }) {
  const [stage, setStage] = useState<Stage>({ kind: 'pick' });
  const [password, setPassword] = useState('');
  const [source, setSource] = useState<Source>('bank');
  const card = source === 'card';

  const open = async (file: File, pass?: string) => {
    if (file.size > MAX_BYTES) {
      setStage({ kind: 'pick', error: 'That file is over 15 MB. Download a shorter period.' });
      return;
    }
    const name = file.name;
    const lower = name.toLowerCase();
    if (/\.(ods|numbers)$/.test(lower)) {
      setStage({
        kind: 'pick',
        error: 'This kind of spreadsheet can’t be read. Open it and save as Excel or CSV.',
      });
      return;
    }
    setStage({ kind: 'reading', name });
    try {
      const isPdf = lower.endsWith('.pdf') || file.type === 'application/pdf';
      const bytes = await file.arrayBuffer();
      let rows: string[][];
      if (isPdf) rows = await pdfRows(bytes, pass);
      else if (isZip(bytes)) rows = await sheetRows(bytes);
      else {
        // Many banks' .xls downloads are really a web page's table, or plain text.
        const text = new TextDecoder().decode(bytes);
        rows = tableRows(bytes, text) ?? parseCsv(text);
      }
      const parsed = readStatement(rows, { card });
      if ('error' in parsed) {
        setStage({
          kind: 'pick',
          error: isPdf
            ? `${parsed.error} Scanned PDFs, which are pictures of pages, can’t be read.`
            : parsed.error,
        });
        return;
      }
      if (parsed.lines.length === 0) {
        setStage({ kind: 'pick', error: 'No transactions were found in this statement.' });
        return;
      }
      setPassword('');
      setStage({ kind: 'review', name, parsed });
    } catch (error) {
      if (error instanceof PdfPasswordError) {
        setStage({ kind: 'password', file, wrong: error.wrong });
        return;
      }
      setStage({
        kind: 'pick',
        error:
          error instanceof OldExcelError
            ? error.message
            : 'This file couldn’t be opened. Check it’s an Excel, CSV or PDF statement and try again.',
      });
    }
  };

  if (stage.kind === 'done') {
    return (
      <div className={styles.done}>
        <CheckCircle2 aria-hidden="true" className={styles.doneIcon} size={40} />
        <strong>
          {stage.counts.income + stage.counts.expenses > 0
            ? `Added ${stage.counts.income + stage.counts.expenses} entr${stage.counts.income + stage.counts.expenses === 1 ? 'y' : 'ies'}`
            : 'Saved'}
        </strong>
        <span className={ui.caption}>
          {card
            ? `${stage.counts.expenses} to spending.`
            : `${stage.counts.income} to income and ${stage.counts.expenses} to spending.`}{' '}
          {stage.counts.refunds > 0
            ? `${stage.counts.refunds} refund${stage.counts.refunds === 1 ? '' : 's'} taken off. `
            : ''}
          {stage.counts.balances > 0
            ? `${stage.counts.balances} bank balance${stage.counts.balances === 1 ? '' : 's'} set. `
            : ''}
          Undo from the message at the bottom, or from Settings › Change log.
        </span>
        <button className={ui.button} onClick={onDone} type="button">
          Done
        </button>
      </div>
    );
  }

  if (stage.kind === 'review') {
    return (
      <Review
        card={card}
        name={stage.name}
        onAdded={(counts) => setStage({ kind: 'done', counts })}
        onBack={() => setStage({ kind: 'pick' })}
        parsed={stage.parsed}
      />
    );
  }

  if (stage.kind === 'reading') {
    return (
      <div aria-live="polite" className={styles.done}>
        <FileText aria-hidden="true" className={styles.doneIcon} size={36} />
        <strong>Reading {stage.name}…</strong>
      </div>
    );
  }

  if (stage.kind === 'password') {
    return (
      <form
        className={ui.form}
        onSubmit={(event) => {
          event.preventDefault();
          void open(stage.file, password);
        }}
      >
        <div className={styles.lockNote}>
          <Lock aria-hidden="true" size={18} />
          <p>
            {stage.wrong
              ? 'That password didn’t open it. Banks often use part of your name with your date of birth, or your customer ID; the email that came with it says which.'
              : 'This statement is locked with a password. It’s used only to open the file on this device, and isn’t saved.'}
          </p>
        </div>
        <label className={ui.field}>
          <span className={ui.label}>Statement password</span>
          <input
            autoComplete="off"
            // The field shows what's typed only on request; banks' formats are easy to mistype.
            onChange={(event) => setPassword(event.target.value)}
            type="password"
            value={password}
          />
        </label>
        <div className={ui.formActions}>
          <button className={ui.quiet} onClick={() => setStage({ kind: 'pick' })} type="button">
            Choose another file
          </button>
          <button className={ui.button} disabled={!password} type="submit">
            Open
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className={styles.pick}>
      <div aria-label="Statement from" className={ui.segmented} role="radiogroup">
        {(
          [
            ['bank', 'Bank account'],
            ['card', 'Credit card'],
          ] as const
        ).map(([key, label]) => (
          <button
            aria-checked={source === key}
            className={source === key ? ui.segmentActive : ui.segment}
            key={key}
            onClick={() => {
              setSource(key);
              setStage({ kind: 'pick' });
            }}
            role="radio"
            type="button"
          >
            {label}
          </button>
        ))}
      </div>
      <label className={styles.drop}>
        <Upload aria-hidden="true" size={26} />
        <strong>{card ? 'Choose a credit card statement' : 'Choose a statement'}</strong>
        <span>
          {card
            ? 'PDF, Excel or CSV, from the card’s website, app or email'
            : 'CSV, Excel or PDF, downloaded from net banking'}
        </span>
        <input
          accept=".csv,.txt,.pdf,.xlsx,.xls,text/csv,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
          className={ui.visuallyHidden}
          onChange={(event: ChangeEvent<HTMLInputElement>) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void open(file);
          }}
          type="file"
        />
      </label>
      {stage.error ? (
        <p className={styles.error} role="alert">
          <AlertTriangle aria-hidden="true" size={16} /> {stage.error}
        </p>
      ) : null}
      <div className={styles.lockNote}>
        <ShieldCheck aria-hidden="true" size={18} />
        <p>
          The file is read on this device and isn’t uploaded or kept. Only the entries you choose
          are saved, locked like everything else.
        </p>
      </div>
      <details className={ui.fold}>
        <summary>What gets checked</summary>
        <ul className={styles.checks}>
          <li>
            Every row is read or listed as a problem with its line number, never dropped quietly.
          </li>
          {card ? (
            <li>
              Every purchase is picked to add as spending, and you check them before anything is
              saved. Payments to the card are left out.
            </li>
          ) : (
            <li>Each amount is checked against the statement’s running balance.</li>
          )}
          <li>Anything already recorded, the same amount within three days, is left out.</li>
          <li>
            {card ? 'Card EMIs and cash withdrawals are left out to begin with. ' : ''}
            Card bills, loan EMIs, investments, transfers between your own accounts, cash
            withdrawals are left out to begin with, as each is recorded elsewhere or would count
            twice. You can still add any of them.
          </li>
          <li>
            A refund comes off the purchase it’s for, when the same seller has one in the 120 days
            before it. Otherwise it’s left out.
          </li>
          <li>Categories follow what you chose for the same payee before.</li>
        </ul>
      </details>
      <details className={ui.fold}>
        <summary>Where to download a statement</summary>
        <p className={ui.caption}>
          {card
            ? 'Use the monthly statement PDF the card emails you, or download it from the card’s website or app under Statements. If it’s locked, the email says which password opens it. After importing, don’t add the card bill paid from your bank as spending: the purchases already count.'
            : 'In net banking or your bank’s app, open Accounts › Statement, pick the period, and download as CSV, or as PDF if CSV isn’t offered. Excel works too. Some banks call CSV “delimited” or “text”.'}
        </p>
      </details>
    </div>
  );
}
