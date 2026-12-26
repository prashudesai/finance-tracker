# Data model

Record types are defined in `src/schema`: holdings and what happens to them in `holdings.ts`, family settings in `settings.ts`, everything else in `records.ts`, and the field rules they share in `fields.ts`. Those files are the source of truth, and this page explains the layout and the reasoning.

## Firestore layout

```text
memberships/{email}                   Invite: householdId, role, accepted
errorReports/{id}                     Sanitized failures. Can only be added, and hold no records or names
feedback/{id}                         Feature suggestions and problem reports from App info: kind, text, version and day. Can only be added, and hold no name or email
keyrings/{uid}                        Public key, the private key locked by a passphrase and a recovery code, and the privacy page version agreed to
keyrings/{uid}/deviceRequests/{id}    A new device asking a saved device for its key, for 10 minutes at most
households/{ownerUid}/
  keys/{uid}                          The household's keys, locked to one member
  requests/{uid}                      A member's public key, waiting for the owner's approval
  income/{id}
  expenses/{id}
  loans/{id}
  recurringRules/{id}
  recurringOccurrences/{ruleId_month}
  monthlyBalances/{month}
  holdings/{id}
  contributions/{id}
  valuations/{id}
  withdrawals/{id}
  gratuityAccounts/{id}
  projectionAdjustments/{id}
  settings/tracker
  monthReviews/{id}
  changes/{id}
  interestCredits/{id}
  epsUpdates/{id}
  goals/{id}
  budgets/{id}
  policies/{id}
  emergencyNotes/{id}
```

Email addresses in `memberships` are lowercase.

Every record below is stored encrypted, as `{ k, iv, c }`, under a scrambled document ID. The IDs shown above are what the app sees after decrypting. See [encryption.md](encryption.md).

## Records

| Collection              | Holds                                                             | Notes                                                    |
| ----------------------- | ----------------------------------------------------------------- | -------------------------------------------------------- |
| `income`                | Date, member, source, amount                                      |                                                          |
| `expenses`              | Date, category, amount                                            | EMI and part payments are expenses with a `loanId`       |
| `loans`                 | Opening terms and dated changes                                   | Current figures are never stored                         |
| `recurringRules`        | Monthly income, expense or EMI schedules                          | A rule's `kind` decides its fields                       |
| `recurringOccurrences`  | What happened to a rule in a month                                | `posted`, `matched` or `skipped`                         |
| `monthlyBalances`       | Opening household balance for a month                             | Next month's opening is this month's closing             |
| `holdings`              | Opening position of an investment, PF, PPF or NPS account         | Current figures are never stored                         |
| `contributions`         | Dated money added to a holding                                    | Scheduled ones use `auto_<holdingId>_<yyyymm>` IDs       |
| `valuations`            | Dated value of a holding                                          | The latest sets its current value                        |
| `withdrawals`           | Dated money taken out of an investment                            | Saved with a valuation of what's left, on the same date  |
| `gratuityAccounts`      | Joining date and basic salary                                     | The estimate is calculated                               |
| `projectionAdjustments` | Planned additions and withdrawals                                 |                                                          |
| `settings`              | Custom values, projection assumptions and uploaded profile photos | One document, `tracker`                                  |
| `monthReviews`          | Months someone has reviewed                                       | Holds a signature, so later changes ask for review again |
| `interestCredits`       | Annual PF and PPF interest                                        | One per account per financial year                       |
| `epsUpdates`            | EPS balance corrections                                           | Signed amounts                                           |
| `budgets`               | A financial year's spending plan and planned income, one per year | `fy-<start year>`; what was spent is worked out          |
| `policies`              | An insurance policy's terms and next premium date                 | Status, total cover and yearly cost are worked out       |
| `emergencyNotes`        | Someone to call, or where something is kept                       | Never passwords or PINs                                  |
| `changes`               | The change log                                                    | Newest 200, with earlier values for undo                 |

## Loans

A loan stores its start date, principal, opening rate, opening EMI and a list of dated changes. `rebuildLoan` replays those changes and the loan's payments in date order to produce the balance, current rate, current EMI, interest paid and the principal and interest split of each payment. Same-day order is changes, then part payments, then EMIs.

There are two calculation modes:

- **Monthly:** interest on the balance per EMI. A mid-cycle top-up or part payment weights interest by principal-days.
- **Daily (`dailyInterestBasis`):** interest accrues daily and joins the balance at month end. This needs an as-of date.

## Recurring schedules

`pendingOccurrences` lists what is due from the rules and existing occurrences. `applyOccurrences` returns new data without changing its input. It matches a suitable manual record if one exists, otherwise it posts a record with the ID `rec_<ruleId>_<yyyymm>`. EMI months must post in order, and each amount comes from the loan ledger's quote.

Deleting a rule with history archives it, so its records stay explained.

## Holdings

Invested is the opening amount plus contributions. Current is the latest valuation, or the opening value, plus contributions and interest dated after it. A removed scheduled contribution stays as a `skipped` record, so the schedule doesn't post it again.
