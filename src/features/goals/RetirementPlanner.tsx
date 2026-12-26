import {
  CalendarClock,
  Landmark,
  PiggyBank,
  SlidersHorizontal,
  Sunset,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { averageContributions } from '../../domain/analytics/flows';
import { holdingGroups } from '../../domain/analytics/positions';
import { netWorth } from '../../domain/analytics/netWorth';
import {
  addMonths,
  ageOn,
  financialYearLabel,
  financialYearStart,
  lastDayOfMonth,
} from '../../domain/calendar';
import { monthlyAverages, monthsUntil } from '../../domain/goals';
import { holdingValue } from '../../domain/holdings';
import {
  planRetirement,
  REALISTIC,
  retirementFixes,
  retirementNeed,
  type RetirementInputs,
  type RetirementPart,
} from '../../domain/retirement';
import { useSaveSettings, useSettings, useSpendingHousehold } from '../../store/tracker';
import { Field } from '../../ui/Field';
import { formatAmount, formatShortMonthYear, localDate } from '../../ui/format';
import ui from '../../ui/ui.module.css';
import { useIsPhone } from '../../ui/useIsPhone';
import { AfterRetiring } from './AfterRetiring';
import styles from './Goals.module.css';
import { RetirementCharts } from './RetirementCharts';
import { MoneyField, NumberField } from './RetirementFields';
import { RetirementNeed } from './RetirementNeed';
import { RetirementYears } from './RetirementYears';
import {
  afterOf,
  DEFAULTS,
  draftOf,
  monthlyOf,
  RETIRE_AT,
  type AfterDraft,
  type Assumptions,
} from './retirementInputs';

/** Life in three stretches: working, retired on the fund, and any years it doesn't cover. */
function Timeline({
  age,
  retireAge,
  endAge,
  untilAge,
}: {
  age: number;
  retireAge: number;
  endAge: number;
  untilAge: number;
}) {
  const span = Math.max(1, untilAge - age);
  const share = (years: number) => `${(Math.max(0, years) / span) * 100}%`;
  const funded = Math.min(endAge, untilAge) - retireAge;
  const short = untilAge - Math.max(endAge, retireAge);
  return (
    <div className={styles.timeline}>
      <div aria-hidden="true" className={styles.timelineBar}>
        <span className={styles.working} style={{ width: share(retireAge - age) }} />
        <span className={styles.funded} style={{ width: share(funded) }} />
        {short > 0 ? <span className={styles.short} style={{ width: share(short) }} /> : null}
      </div>
      <ul className={styles.timelineKey}>
        <li>
          <i className={styles.working} /> Working, {age} to {retireAge}
        </li>
        <li>
          <i className={styles.funded} /> Retired on your fund
          {short > 0 ? `, to ${endAge}` : `, past ${untilAge}`}
        </li>
        {short > 0 ? (
          <li>
            <i className={styles.short} /> Not covered, {endAge} to {untilAge}
          </li>
        ) : null}
      </ul>
    </div>
  );
}

/**
 * Follows the fund year by year: growing with savings contributions until retirement, then
 * paying expenses that rise with inflation, while what's left keeps growing.
 */
export function RetirementPlanner() {
  const data = useSpendingHousehold();
  const settings = useSettings();
  const save = useSaveSettings();
  const phone = useIsPhone();
  const today = localDate();
  const saved = settings.retirement ?? DEFAULTS;

  const retirementIds = new Set(
    data.holdings.filter((row) => row.kind !== 'investment').map((row) => row.id),
  );
  const allFund = netWorth(data, today).assets;
  const retirementFund = data.holdings
    .filter((row) => retirementIds.has(row.id) && row.date <= today)
    .reduce((sum, row) => sum + holdingValue(row, data, today), 0);
  const allContributions = averageContributions(data, today.slice(0, 7));
  const retirementContributions = averageContributions(
    {
      ...data,
      contributions: data.contributions.filter((row) => retirementIds.has(row.holdingId)),
    },
    today.slice(0, 7),
  );
  const recordedSpend = monthlyAverages(data, today)?.expenses ?? 0;

  const [birthDate, setBirthDate] = useState(settings.retirement?.birthDate ?? '');
  const [retireDate, setRetireDate] = useState(settings.retirement?.retireDate ?? '');
  const [values, setValues] = useState(() => ({
    untilAge: String(saved.untilAge),
    inflation: String(saved.inflation),
    growthBefore: String(saved.growthBefore),
    growthAfter: String(saved.growthAfter),
    stepUp: String(saved.stepUp),
    monthlyExpense: String(Math.round(saved.monthlyExpense ?? recordedSpend)),
  }));
  const [contributions, setContributions] = useState(saved.contributions);
  const [fundKind, setFundKind] = useState(saved.fund);
  // The investment open for editing after retiring; the rest show what they do.
  const [editingAfter, setEditingAfter] = useState<string | null>(null);
  // Opened by hand or by an error, the assumptions stay open until closed by hand.
  const [assumptionsOpen, setAssumptionsOpen] = useState(false);
  const sectionRef = useRef<HTMLElement>(null);
  const [afterMode, setAfterMode] = useState(saved.afterMode ?? 'simple');
  const [drafts, setDrafts] = useState<Record<string, AfterDraft>>(() =>
    Object.fromEntries(
      Object.entries(saved.after ?? {}).map(([key, row]) => [key, draftOf(row, saved.growthAfter)]),
    ),
  );
  const set = (key: keyof typeof values) => (value: string) =>
    setValues((current) => ({ ...current, [key]: value }));

  const number = (key: keyof typeof values) => Number(values[key]);
  const draftFor = (key: string) => drafts[key] ?? draftOf(undefined, number('growthAfter'));
  const setDraft = (key: string, change: Partial<AfterDraft>) =>
    setDrafts((current) => ({ ...current, [key]: { ...draftFor(key), ...change } }));

  // The fund's investments, PF, PPF and NPS as one each, with what goes into each a month.
  const groups = holdingGroups(
    data.holdings.filter(
      (row) => row.date <= today && (fundKind === 'all' || retirementIds.has(row.id)),
    ),
  )
    .map((group) => {
      const ids = new Set(group.holdings.map((row) => row.id));
      return {
        ...group,
        value: group.holdings.reduce((sum, row) => sum + holdingValue(row, data, today), 0),
        contributes: averageContributions(
          { ...data, contributions: data.contributions.filter((row) => ids.has(row.holdingId)) },
          today.slice(0, 7),
        ),
      };
    })
    .filter((group) => group.value > 0 || group.contributes > 0)
    .sort((a, b) => b.value - a.value);
  const each = afterMode === 'each' && groups.length > 0;
  const totalContributes = groups.reduce((sum, group) => sum + group.contributes, 0);
  const totalValue = groups.reduce((sum, group) => sum + group.value, 0);
  const parts: RetirementPart[] = groups.map((group) => {
    const after = afterOf(draftFor(group.key));
    return {
      name: group.key,
      value: group.value,
      // Contributions go where they go now, or by value when nothing goes in yet.
      share:
        totalContributes > 0
          ? group.contributes / totalContributes
          : totalValue > 0
            ? group.value / totalValue
            : 1 / groups.length,
      growth: after.growth,
      payout: after.payout,
      ...(after.payoutFixed ? { payoutMonthly: monthlyOf(after.payoutFixed) } : {}),
      sellable: after.sellable,
      ...(after.move ? { move: after.move } : {}),
    };
  });
  /** The first investment with a rate left blank or out of range, said in plain words. */
  const eachError = (() => {
    if (!each) return null;
    const inRange = (value: string) =>
      value.trim() !== '' && Number(value) >= 0 && Number(value) <= 30;
    for (const group of groups) {
      const draft = draftFor(group.key);
      if (draft.behaviour !== 'income' && !inRange(draft.growth))
        return `Enter how much ${group.label} grows a year, from 0% to 30%.`;
      if (draft.behaviour !== 'growth' && draft.payoutIn === 'percent' && !inRange(draft.payout))
        return `Enter how much ${group.label} pays a year, from 0% to 30%.`;
      if (
        draft.behaviour !== 'growth' &&
        draft.payoutIn === 'amount' &&
        !(Number(draft.payoutAmount) > 0 && Number(draft.payoutAmount) <= 1_00_00_000)
      )
        return `Enter how much ${group.label} pays each ${draft.payoutEvery}, in rupees.`;
      if (draft.behaviour !== 'income' && draft.moving) {
        const share = Number(draft.moveShare);
        if (draft.moveShare.trim() === '' || !(share > 0 && share <= 100))
          return `Enter a share of ${group.label} to move, from 1% to 100%.`;
        if (!inRange(draft.movePayout))
          return `Enter how much the money moved from ${group.label} pays a year, from 0% to 30%.`;
      }
    }
    return null;
  })();
  // Unless a date is chosen, retirement is the 60th birthday.
  const retireOn = retireDate || (birthDate ? addMonths(birthDate, RETIRE_AT * 12) : '');
  const age = birthDate ? ageOn(birthDate, today) : NaN;
  const retireAge = birthDate && retireOn ? ageOn(birthDate, retireOn) : NaN;
  const untilAge = number('untilAge');
  const error = !birthDate
    ? 'Enter your date of birth to see your plan.'
    : age < 18 || age > 100
      ? 'Check your date of birth: the planner is for ages 18 to 100.'
      : !(retireAge >= 18 && retireAge <= 100)
        ? 'Pick a retirement date between ages 18 and 100.'
        : !Number.isInteger(untilAge) || untilAge <= Math.max(age, retireAge) || untilAge > 110
          ? 'Plan until an age after you retire, up to 110.'
          : (['inflation', 'growthBefore', 'growthAfter'] as const).some(
                (key) => !(number(key) >= 0 && number(key) <= 30),
              )
            ? 'Enter inflation and growth between 0% and 30%.'
            : !(number('stepUp') >= 0 && number('stepUp') <= 50)
              ? 'Enter a yearly step-up between 0% and 50%.'
              : !(number('monthlyExpense') > 0)
                ? 'Enter what your household spends in a month.'
                : eachError;
  /** The first day of the month `months` from now. */
  const monthFromNow = (months: number) => addMonths(`${today.slice(0, 7)}-01`, months);
  const monthLabel = (months: number) => formatShortMonthYear(monthFromNow(months).slice(0, 7));
  /** "Nov 2026 – Oct 2027", the months a stretch of the plan covers. */
  const span = (row: { start: number; months: number }) =>
    row.months === 1
      ? monthLabel(row.start)
      : `${monthLabel(row.start)} – ${monthLabel(row.start + row.months - 1)}`;
  // The age reached in a stretch's first month: today for this one, so it agrees with
  // "You're 40", and that month's end for later ones, so a birthday that month counts.
  const ageAt = (months: number) =>
    ageOn(birthDate, months === 0 ? today : lastDayOfMonth(monthFromNow(months).slice(0, 7)));
  /**
   * The financial year a stretch falls in. A whole year is just "FY 2028-29"; part of one,
   * such as the year you retire in, adds its months: "FY 2027-28 · Apr 2027 – May 2027".
   */
  const fySpan = (row: { start: number; months: number }) => {
    const fy = financialYearLabel(financialYearStart(monthFromNow(row.start)));
    const whole = row.months === 12 && monthFromNow(row.start).slice(5, 7) === '04';
    return whole ? fy : `${fy} · ${span(row)}`;
  };
  /** The month someone turns an age, for showing next to it. */
  const turns = (years: number) =>
    birthDate ? formatShortMonthYear(addMonths(birthDate, years * 12).slice(0, 7)) : '';

  const fund = fundKind === 'retirement' ? retirementFund : allFund;
  const monthlyContribution = contributions
    ? fundKind === 'retirement'
      ? retirementContributions
      : allContributions
    : 0;
  const inputs = {
    fund,
    monthlyExpense: number('monthlyExpense'),
    monthlyContribution,
    stepUp: number('stepUp'),
    age,
    retireAge,
    untilAge,
    inflation: number('inflation'),
    growthBefore: number('growthBefore'),
    growthAfter: number('growthAfter'),
    // Counted from today to the dates, so retiring mid-year retires in that month.
    monthsToRetire: retireOn ? monthsUntil(today, retireOn) : 0,
    months: birthDate ? monthsUntil(today, addMonths(birthDate, (untilAge + 1) * 12)) : 0,
    // Rows follow financial years: the rest of this one, then April to March.
    firstStretch: (16 - Number(today.slice(5, 7))) % 12 || 12,
    ...(each ? { parts } : {}),
  };
  // Worked out again only when an input changes, not on every redraw, such as picking an age.
  const inputsKey = error ? '' : JSON.stringify(inputs);
  const worked = useMemo(() => {
    if (!inputsKey) return null;
    const given = JSON.parse(inputsKey) as RetirementInputs;
    return {
      plan: planRetirement(given),
      fixes: retirementFixes(given),
      // A sober check at long-run rates, or yours where they're more cautious.
      need: retirementNeed(given),
    };
  }, [inputsKey]);
  const plan = worked?.plan ?? null;
  const fixes = worked?.fixes ?? null;
  const need = worked?.need ?? null;
  const usesRosierRates =
    inputs.inflation < REALISTIC.inflation ||
    inputs.growthBefore > REALISTIC.growthBefore ||
    (!each && inputs.growthAfter > REALISTIC.growthAfter);

  const next: Assumptions = {
    birthDate,
    retireDate: retireOn,
    untilAge,
    inflation: number('inflation'),
    growthBefore: number('growthBefore'),
    growthAfter: number('growthAfter'),
    stepUp: number('stepUp'),
    contributions,
    fund: fundKind,
    ...(Math.round(number('monthlyExpense')) === Math.round(recordedSpend)
      ? {}
      : { monthlyExpense: number('monthlyExpense') }),
    ...(each
      ? {
          afterMode: 'each' as const,
          after: Object.fromEntries(
            groups.map((group) => [group.key, afterOf(draftFor(group.key))]),
          ),
        }
      : {}),
  };
  // Nothing saved yet means the dates are new, so the button shows once they're entered.
  const changed = JSON.stringify(next) !== JSON.stringify(settings.retirement ?? null);

  return (
    <section aria-label="Retirement planner" className={ui.card} ref={sectionRef}>
      <div className={ui.cardHeader} style={{ justifyContent: 'flex-start' }}>
        <span aria-hidden="true" className={ui.tileIcon}>
          <Sunset size={20} />
        </span>
        <div>
          <h2 style={{ fontSize: '1.2rem' }}>Retirement planner</h2>
          <div className={ui.caption}>How long your money lasts once you stop working</div>
        </div>
      </div>

      {plan ? (
        <div className={styles.journey} data-tone={plan.runsOutMonth === null ? 'good' : 'watch'}>
          <div className={styles.verdict}>
            <span>{plan.runsOutMonth === null ? 'Your money lasts' : 'Your money runs out'}</span>
            <strong>
              {plan.runsOutMonth === null ? `Past ${untilAge}` : `At ${ageAt(plan.runsOutMonth)}`}
            </strong>
          </div>
          {Number.isFinite(age) && Number.isFinite(retireAge) && untilAge > age ? (
            <Timeline
              age={age}
              endAge={plan.runsOutMonth === null ? untilAge : ageAt(plan.runsOutMonth)}
              retireAge={retireAge}
              untilAge={untilAge}
            />
          ) : null}
          <dl className={styles.journeyFacts}>
            <div>
              <dt>Fund at {retireAge}</dt>
              <dd>{formatAmount(plan.fundAtRetirement)}</dd>
            </div>
            <div>
              <dt>Spending then</dt>
              <dd>{formatAmount(plan.monthlyAtRetirement)} a month</dd>
            </div>
            <div>
              <dt>Retiring</dt>
              <dd>{formatShortMonthYear(retireOn.slice(0, 7))}</dd>
            </div>
          </dl>
        </div>
      ) : null}
      {plan ? (
        <p className={styles.journeyNote}>
          {plan.runsOutMonth === null
            ? `Your money lasts past ${untilAge}, with ${formatAmount(plan.leftOver)} left.`
            : `Your money runs out in ${monthLabel(plan.runsOutMonth)}, at ${ageAt(plan.runsOutMonth)}, ${Math.max(0, untilAge - ageAt(plan.runsOutMonth))} year${untilAge - ageAt(plan.runsOutMonth) === 1 ? '' : 's'} short of ${untilAge}.`}
          <small className={styles.sooner}>
            {formatAmount(inputs.monthlyExpense)} a month today, rising {inputs.inflation}% a year,
            is {formatAmount(plan.monthlyAtRetirement)} a month by {retireAge}.
            {each && plan.payoutAtRetirement > 0
              ? ` Payouts cover ${formatAmount(plan.payoutAtRetirement)} of it, so ${
                  plan.payoutAtRetirement >= plan.monthlyAtRetirement
                    ? 'nothing needs selling at first'
                    : `${formatAmount(plan.monthlyAtRetirement - plan.payoutAtRetirement)} a month comes from selling`
                }.`
              : ''}
          </small>
        </p>
      ) : null}
      {fixes ? (
        <div>
          <h3 className={ui.label}>To make it last until {untilAge}</h3>
          <ul className={styles.options}>
            {fixes.extraMonthly !== null ? (
              <li>
                <PiggyBank aria-hidden="true" size={18} />
                <span>
                  Invest <strong>{formatAmount(fixes.extraMonthly)}</strong> more a month until you
                  retire
                </span>
              </li>
            ) : null}
            {fixes.retireAt !== null ? (
              <li>
                <CalendarClock aria-hidden="true" size={18} />
                <span>
                  Or retire at <strong>{fixes.retireAt}</strong>, in {turns(fixes.retireAt)}
                </span>
              </li>
            ) : null}
            {fixes.affordableMonthly !== null ? (
              <li>
                <Wallet aria-hidden="true" size={18} />
                <span>
                  Or plan to spend <strong>{formatAmount(fixes.affordableMonthly)}</strong> a month
                  in today's rupees
                </span>
              </li>
            ) : null}
          </ul>
        </div>
      ) : null}

      {need ? (
        <RetirementNeed
          each={each}
          fundAtRetirement={plan?.fundAtRetirement ?? null}
          inputs={inputs}
          need={need}
          onUseRates={() =>
            setValues((current) => ({
              ...current,
              inflation: String(REALISTIC.inflation),
              growthBefore: String(REALISTIC.growthBefore),
              growthAfter: String(REALISTIC.growthAfter),
            }))
          }
          rosier={usesRosierRates}
        />
      ) : null}

      <RetirementCharts
        ageAt={ageAt}
        inflation={inputs.inflation}
        monthLabel={monthLabel}
        plan={plan}
      />

      {plan ? (
        <RetirementYears
          ageAt={ageAt}
          each={each}
          fySpan={fySpan}
          monthLabel={monthLabel}
          phone={phone}
          plan={plan}
        />
      ) : null}

      <details
        className={ui.fold}
        onToggle={(event) => setAssumptionsOpen(event.currentTarget.open)}
        open={assumptionsOpen || Boolean(error)}
      >
        <summary>
          Your assumptions
          <span className={styles.assumeSummary}>
            {values.inflation}% inflation · {values.growthBefore}% growth
            {Number.isFinite(retireAge) ? ` · retire at ${retireAge}` : ''}
          </span>
        </summary>
        <div className={ui.page}>
          <section className={styles.assumeGroup}>
            <h3>
              <CalendarClock aria-hidden="true" size={16} /> You
            </h3>
            <div className={styles.assumptions}>
              <Field label="Date of birth">
                <input
                  max={today}
                  onChange={(event) => {
                    // A retirement date that was simply the 60th birthday moves with the birth date.
                    if (birthDate && retireDate === addMonths(birthDate, RETIRE_AT * 12)) {
                      setRetireDate('');
                    }
                    setBirthDate(event.target.value);
                  }}
                  type="date"
                  value={birthDate}
                />
                <span className={ui.caption}>
                  {birthDate && age >= 0 ? `You're ${age}` : 'Your age comes from this'}
                </span>
              </Field>
              <Field label="Retire on">
                <input
                  min={birthDate || undefined}
                  onChange={(event) => setRetireDate(event.target.value)}
                  type="date"
                  value={retireOn}
                />
                <span className={ui.caption}>
                  {retireOn && retireAge >= 0
                    ? `You'll be ${retireAge}`
                    : 'Your 60th birthday, unless you pick a date'}
                </span>
              </Field>
              <NumberField
                label="Plan until age"
                onChange={set('untilAge')}
                value={values.untilAge}
              />
            </div>
          </section>

          <section className={styles.assumeGroup}>
            <h3>
              <Wallet aria-hidden="true" size={16} /> Spending
            </h3>
            <div className={styles.assumptions}>
              <MoneyField
                label="Monthly spending today (₹)"
                onChange={set('monthlyExpense')}
                value={values.monthlyExpense}
              />
              <NumberField
                label="Prices rise each year (%)"
                onChange={set('inflation')}
                step={0.5}
                value={values.inflation}
              />
            </div>
            <span className={ui.caption}>
              Spending starts from your recorded average of {formatAmount(recordedSpend)} a month.
              Contributions are your savings contributions average, and stop when you retire.
            </span>
          </section>

          <section className={styles.assumeGroup}>
            <h3>
              <PiggyBank aria-hidden="true" size={16} /> Investing until you retire
            </h3>
            <div className={styles.modeGroup}>
              <h4 className={styles.groupLabel}>Which money counts</h4>
              <div aria-label="Fund" className={styles.modes} role="radiogroup">
                {(
                  [
                    ['all', 'All investments', allFund, Wallet],
                    ['retirement', 'Retirement accounts', retirementFund, Landmark],
                  ] as const
                ).map(([key, label, value, Icon]) => (
                  <button
                    aria-checked={fundKind === key}
                    className={styles.mode}
                    key={key}
                    onClick={() => setFundKind(key)}
                    role="radio"
                    type="button"
                  >
                    <span aria-hidden="true" className={styles.modeIcon}>
                      <Icon size={18} />
                    </span>
                    <strong>{label}</strong>
                    <small>{formatAmount(Math.round(value))} today</small>
                  </button>
                ))}
              </div>
            </div>
            <div className={styles.assumptions}>
              <NumberField
                label="Growth before retiring (%)"
                onChange={set('growthBefore')}
                step={0.5}
                value={values.growthBefore}
              />
              <NumberField
                label="Contributions rise a year (%)"
                onChange={set('stepUp')}
                step={1}
                value={values.stepUp}
              />
              {each ? null : (
                <NumberField
                  label="Growth after retiring (%)"
                  onChange={set('growthAfter')}
                  step={0.5}
                  value={values.growthAfter}
                />
              )}
            </div>
            <label className={styles.assumeToggle}>
              <input
                checked={contributions}
                onChange={(event) => setContributions(event.target.checked)}
                type="checkbox"
              />
              Keep investing{' '}
              {formatAmount(
                Math.round(fundKind === 'retirement' ? retirementContributions : allContributions),
              )}{' '}
              a month until I retire
            </label>
          </section>

          <div className={`${styles.modeGroup} ${styles.assumeGroup}`}>
            <h3>
              <Sunset aria-hidden="true" size={16} /> After you retire
            </h3>
            <div aria-label="After you retire" className={styles.modes} role="radiogroup">
              {(
                [
                  ['simple', 'One growth rate', 'For the whole fund', TrendingUp],
                  ['each', 'Set each investment', 'Growth, income or both', SlidersHorizontal],
                ] as const
              ).map(([key, label, detail, Icon]) => (
                <button
                  aria-checked={afterMode === key}
                  className={styles.mode}
                  disabled={key === 'each' && groups.length === 0}
                  key={key}
                  onClick={() => setAfterMode(key)}
                  role="radio"
                  type="button"
                >
                  <span aria-hidden="true" className={styles.modeIcon}>
                    <Icon size={18} />
                  </span>
                  <strong>{label}</strong>
                  <small>{detail}</small>
                </button>
              ))}
            </div>
          </div>
          {each ? (
            <AfterRetiring
              atRetirement={plan?.partsAtRetirement ?? []}
              draftFor={draftFor}
              editing={editingAfter}
              groups={groups}
              onChange={setDraft}
              onEdit={setEditingAfter}
            />
          ) : null}
          {each ? (
            <span className={ui.caption}>
              Payouts pay your spending first. Anything short comes from selling what pays nothing,
              then what grows and pays, and what only pays income last. Payouts beyond your spending
              are reinvested in what grows.
            </span>
          ) : null}
          <div className={ui.actions}>
            <button
              className={changed ? ui.button : ui.quiet}
              disabled={Boolean(error)}
              onClick={() => {
                if (changed) save({ retirement: next });
                // Fold the settings away and go back up to the results they change.
                setAssumptionsOpen(false);
                sectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
              type="button"
            >
              {changed ? 'Save and close' : 'Close'}
            </button>
          </div>
        </div>
      </details>

      {error ? (
        <p className={ui.fieldError} role="alert">
          {error}
        </p>
      ) : null}
      {/* Changes left after closing the settings by hand can still be saved here. */}
      {changed && !error && !assumptionsOpen ? (
        <div className={ui.actions}>
          <button className={ui.button} onClick={() => save({ retirement: next })} type="button">
            Save these assumptions
          </button>
        </div>
      ) : null}
      <p className={ui.caption} style={{ margin: 0 }}>
        Assumes steady growth and inflation every year, which real life never gives. Treat it as a
        guide, and revisit it each year.
      </p>
    </section>
  );
}
