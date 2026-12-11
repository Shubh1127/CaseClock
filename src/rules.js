/**
 * CaseClock rules engine.
 *
 * Pure functions only: no Jira, no storage, no network. Everything here can be
 * unit-tested with plain Node (see rules.test.mjs).
 *
 * IMPORTANT: this is a starting dataset for demonstration, NOT legal advice.
 * Every rule carries its GOV.UK source, the date it took effect and the date a
 * human last verified it, so a firm can audit and update it.
 *
 * Dates are ISO strings ('YYYY-MM-DD'). ISO strings compare correctly with < and >,
 * which keeps the rule code short and readable.
 */

// ---------------------------------------------------------------------------
// Versioned configuration: figures that change with Home Office policy.
// Kept in one place so an update is a one-line change with a new version.
// ---------------------------------------------------------------------------
export const CONFIG = {
  version: '2026-12-10',
  lastVerified: '2026-12-10',
  verifiedBy: 'CaseClock demo dataset: verify with a qualified adviser before use',
  amberDays: 14, // a deadline this close (or closer) turns a case amber
  passportWarnDays: 90, // passport expiring within this window is flagged
  clientChaseAmberDays: 7, // waiting this long for a client reply = amber
  clientChaseRedDays: 21, // waiting this long = red
  skilledWorkerStandardSalary: 41700, // standard salary option (other options exist)
  partnerMinIncome: 29000, // standard minimum income requirement (exceptions exist)
  studentLivingMonthly: { LONDON: 1570, OUTSIDE_LONDON: 1203 },
  studentMaxLivingMonths: 9,
};

const SRC = {
  SW: 'https://www.gov.uk/guidance/immigration-rules/immigration-rules-appendix-skilled-worker',
  SW_GUIDE: 'https://www.gov.uk/skilled-worker-visa',
  FM: 'https://www.gov.uk/guidance/immigration-rules/immigration-rules-appendix-fm-family-members',
  PARTNER: 'https://www.gov.uk/uk-family-visa/partner-spouse',
  STUDENT: 'https://www.gov.uk/guidance/immigration-rules/immigration-rules-appendix-student',
  STUDENT_MONEY: 'https://www.gov.uk/student-visa/money',
  TB: 'https://www.gov.uk/tb-test-visa',
  ENGLISH: 'https://www.gov.uk/guidance/immigration-rules/immigration-rules-appendix-english-language',
};

export const ROUTES = {
  SKILLED_WORKER: 'Skilled Worker',
  PARTNER: 'Family: Spouse / Partner',
  STUDENT: 'Student',
};

// ---------------------------------------------------------------------------
// Date helpers (UTC, so results never shift with the server's time zone)
// ---------------------------------------------------------------------------
const DAY_MS = 86400000;
const toDate = (s) => new Date(`${s}T00:00:00Z`);
const iso = (d) => d.toISOString().slice(0, 10);

export const todayIso = () => iso(new Date());
export const addDays = (s, n) => iso(new Date(toDate(s).getTime() + n * DAY_MS));
export const daysBetween = (from, to) => Math.round((toDate(to) - toDate(from)) / DAY_MS);

/** Calendar-month arithmetic; 31 Jan + 1 month = 28/29 Feb (clamped, never overflows). */
export function addMonths(s, n) {
  const d = toDate(s);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, lastDay));
  return iso(d);
}

export function ageOn(dob, on) {
  const [y, m, d] = dob.split('-').map(Number);
  const [Y, M, D] = on.split('-').map(Number);
  return Y - y - (M < m || (M === m && D < d) ? 1 : 0);
}

const money = (n) => `£${Number(n).toLocaleString('en-GB')}`;

// ---------------------------------------------------------------------------
// Finding builders. A finding = { severity: 'red'|'amber'|'info', message, due? }
// ---------------------------------------------------------------------------

/**
 * "Apply by" limits: a document or window that must still be valid on the day
 * the application is made (CoS 3 months, TB 6 months, bank evidence 31 days...).
 * - Already submitted: was the limit met on the submission date?
 * - Not submitted: how many days are left, and does the planned date fit?
 */
function applyBy(c, today, due, label) {
  if (c.submittedOn) {
    return c.submittedOn <= due
      ? { severity: 'info', message: `${label}: met on submission (${c.submittedOn})`, due }
      : { severity: 'red', message: `${label}: limit ${due} had passed when submitted on ${c.submittedOn}`, due };
  }
  return byDate(today, due, label, c.plannedApplicationDate);
}

/** A plain calendar deadline, optionally checked against a planned date. */
function byDate(today, due, label, plannedDate) {
  const left = daysBetween(today, due);
  if (left < 0) return { severity: 'red', message: `${label}: passed ${-left} day(s) ago (${due})`, due };
  if (plannedDate && plannedDate > due) {
    return { severity: 'red', message: `${label}: planned date ${plannedDate} is after the limit ${due}`, due };
  }
  if (left <= CONFIG.amberDays) return { severity: 'amber', message: `${label}: ${left} day(s) left (by ${due})`, due };
  return { severity: 'info', message: `${label}: by ${due} (${left} days)`, due };
}

/** "Not before" limits: the earliest date an application may be made. */
function notBefore(c, earliest, label) {
  const date = c.submittedOn || c.plannedApplicationDate;
  if (date && date < earliest) {
    return { severity: 'red', message: `${label}: application date ${date} is before the earliest permitted date ${earliest}`, due: earliest, earliest: true };
  }
  return { severity: 'info', message: `${label}: from ${earliest}`, due: earliest, earliest: true };
}

const red = (message) => ({ severity: 'red', message });
const amber = (message) => ({ severity: 'amber', message });
const info = (message) => ({ severity: 'info', message });
