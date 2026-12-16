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
  reminderDays: [30, 14, 7, 3, 1], // FIRM POLICY, not a legal requirement: comment on a case this many days before each deadline
  ruleReviewDays: 180, // FIRM POLICY, not a legal requirement: a rule verified longer ago than this is shown as "Outdated"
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
      ? { severity: 'info', message: `${label}: met on submission (${c.submittedOn})`, due, label, submitted: true }
      : { severity: 'red', message: `${label}: limit ${due} had passed when submitted on ${c.submittedOn}`, due, label, submitted: true };
  }
  return byDate(today, due, label, c.plannedApplicationDate);
}

/** A plain calendar deadline, optionally checked against a planned date. */
function byDate(today, due, label, plannedDate) {
  const left = daysBetween(today, due);
  if (left < 0) return { severity: 'red', message: `${label}: passed ${-left} day(s) ago (${due})`, due, label };
  if (plannedDate && plannedDate > due) {
    return { severity: 'red', message: `${label}: planned date ${plannedDate} is after the limit ${due}`, due, label };
  }
  if (left <= CONFIG.amberDays) return { severity: 'amber', message: `${label}: ${left} day(s) left (by ${due})`, due, label };
  return { severity: 'info', message: `${label}: by ${due} (${left} days)`, due, label };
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

// ---------------------------------------------------------------------------
// Rules. Each rule: metadata (shown in the Rules tab for auditability) + check().
// check(c, ctx) returns a finding, an array of findings, or nothing.
// ctx.appDate = submission date, else planned date, else today.
// ---------------------------------------------------------------------------
const MIN_AGE = { SKILLED_WORKER: 18, PARTNER: 18, STUDENT: 16 };

export const RULES = [
  // ----- All routes -----
  {
    id: 'MIN_AGE', routes: ['SKILLED_WORKER', 'PARTNER', 'STUDENT'], type: 'Eligibility',
    title: 'Minimum age on application date (Skilled Worker 18, Partner 18 for both partners, Student 16)',
    source: SRC.SW, effectiveFrom: '2025-07-22',
    check(c, { appDate }) {
      const min = MIN_AGE[c.route];
      const out = [];
      if (!c.applicantDob) out.push(amber('Applicant date of birth not recorded: age cannot be checked'));
      else if (ageOn(c.applicantDob, appDate) < min) out.push(red(`Applicant is under ${min} on ${appDate}`));
      if (c.route === 'PARTNER') {
        if (!c.partnerDob) out.push(amber('Partner date of birth not recorded: age cannot be checked'));
        else if (ageOn(c.partnerDob, appDate) < 18) out.push(red(`Partner is under 18 on ${appDate}`));
      }
      return out;
    },
  },
  {
    id: 'PASSPORT_VALID', routes: ['SKILLED_WORKER', 'PARTNER', 'STUDENT'], type: 'Evidence validity',
    title: 'Passport must be valid travel/identity documentation',
    source: SRC.SW_GUIDE, effectiveFrom: '2025-07-22',
    check(c, { today, appDate }) {
      if (!c.passportExpiry) return amber('Passport expiry date not recorded: validity cannot be checked');
      if (c.passportExpiry < appDate) return red(`Passport expires ${c.passportExpiry}, before the application date`);
      if (daysBetween(today, c.passportExpiry) <= CONFIG.passportWarnDays) return amber(`Passport expires soon (${c.passportExpiry})`);
      return null;
    },
  },
  {
    id: 'CURRENT_VISA_EXPIRY', routes: ['SKILLED_WORKER', 'PARTNER', 'STUDENT'], type: 'Deadline',
    title: 'In-UK extension or switch: apply before the current visa expires',
    source: SRC.SW_GUIDE, effectiveFrom: '2025-07-22',
    check(c, { today }) {
      if (!c.insideUk) return null;
      if (!c.currentVisaExpiry) return amber('Current visa expiry not recorded: the apply-by deadline cannot be calculated');
      return applyBy(c, today, c.currentVisaExpiry, 'Apply before current visa expires');
    },
  },
  {
    id: 'TB_6_MONTHS', routes: ['SKILLED_WORKER', 'PARTNER', 'STUDENT'], type: 'Evidence validity',
    title: 'TB certificate issued within the 6 months before application and not expired',
    source: SRC.TB, effectiveFrom: '2025-07-22',
    check(c, { today }) {
      if (!c.tbRequired) return null;
      if (!c.tbIssued) return amber('TB certificate issue date not recorded: 6-month validity cannot be checked');
      return applyBy(c, today, addMonths(c.tbIssued, 6), 'TB certificate 6-month validity');
    },
  },
  {
    id: 'ENGLISH_VERIFIED', routes: ['SKILLED_WORKER', 'PARTNER', 'STUDENT'], type: 'Human judgement',
    title: 'English language evidence meets the route requirement (validity varies by test: caseworker confirms)',
    source: SRC.ENGLISH, effectiveFrom: '2025-07-22',
    check(c) {
      if (c.englishExempt) return null;
      return c.englishVerified ? null : amber('English language evidence not yet verified by a caseworker');
    },
  },
  {
    id: 'CLIENT_RESPONSE', routes: ['SKILLED_WORKER', 'PARTNER', 'STUDENT'], type: 'Case management',
    title: `Client reply overdue: amber after ${CONFIG.clientChaseAmberDays} days, red after ${CONFIG.clientChaseRedDays} days`,
    source: null, effectiveFrom: CONFIG.version,
    check(c, { today }) {
      if (!c.awaitingClientSince) return null;
      const waited = daysBetween(c.awaitingClientSince, today);
      if (waited >= CONFIG.clientChaseRedDays) return red(`No client reply for ${waited} days`);
      if (waited >= CONFIG.clientChaseAmberDays) return amber(`Waiting ${waited} days for client reply`);
      return info(`Waiting ${waited} day(s) for client reply`);
    },
  },

  // ----- Skilled Worker -----
  {
    id: 'SW_COS_3_MONTHS', routes: ['SKILLED_WORKER'], type: 'Deadline',
    title: 'Apply within 3 months of the Certificate of Sponsorship being issued',
    source: SRC.SW, effectiveFrom: '2025-07-22',
    check(c, { today }) {
      if (!c.cosIssued) return amber('Certificate of Sponsorship issue date not recorded');
      return applyBy(c, today, addMonths(c.cosIssued, 3), 'CoS 3-month window');
    },
  },
  {
    id: 'SW_EARLIEST', routes: ['SKILLED_WORKER'], type: 'Deadline',
    title: 'Apply no more than 3 months before the job start date (CoS start date within 3 months of application)',
    source: SRC.SW, effectiveFrom: '2025-07-22',
    check(c) {
      if (!c.jobStart) return amber('Job start date not recorded: earliest application date cannot be calculated');
      return notBefore(c, addMonths(c.jobStart, -3), 'Earliest application (3 months before job start)');
    },
  },
  {
    id: 'SW_SPONSOR', routes: ['SKILLED_WORKER'], type: 'Eligibility',
    title: 'Employer must be a licensed sponsor and the occupation eligible',
    source: SRC.SW, effectiveFrom: '2025-07-22',
    check(c) {
      const out = [];
      if (c.sponsorApproved === false) out.push(red('Employer is not an approved sponsor'));
      else if (c.sponsorApproved !== true) out.push(amber('Sponsor licence not yet confirmed'));
      if (c.occupationEligible === false) out.push(red('Occupation code is not eligible'));
      else if (c.occupationEligible !== true) out.push(amber('Occupation code eligibility not yet confirmed'));
      return out;
    },
  },
  {
    id: 'SW_SALARY', routes: ['SKILLED_WORKER'], type: 'Human judgement',
    title: `Salary meets the applicable option: standard option ${money(CONFIG.skilledWorkerStandardSalary)} and the going rate; other options have separate conditions`,
    source: SRC.SW, effectiveFrom: '2025-07-22',
    check(c) {
      if (c.salary == null) return amber('Salary not recorded');
      if (c.goingRate != null && c.salary < c.goingRate) return red(`Salary ${money(c.salary)} is below the occupation going rate ${money(c.goingRate)}`);
      if (c.salary < CONFIG.skilledWorkerStandardSalary && !c.alternativeSalaryOption) {
        return red(`Salary ${money(c.salary)} is below the standard ${money(CONFIG.skilledWorkerStandardSalary)}: confirm whether another salary option applies`);
      }
      return c.salaryVerified ? null : amber('Salary and occupation code need professional verification');
    },
  },

  // ----- Partner -----
  {
    id: 'PARTNER_UNMARRIED_2_YEARS', routes: ['PARTNER'], type: 'Eligibility',
    title: 'Unmarried partners: relationship similar to marriage for at least 2 years',
    source: SRC.FM, effectiveFrom: '2024-04-11',
    check(c, { appDate }) {
      if (!c.relationshipType) return amber('Relationship type not recorded: relationship rules cannot be checked');
      if (c.relationshipType !== 'UNMARRIED') return null;
      if (!c.relationshipStart) return amber('Relationship start date not recorded');
      const twoYears = addMonths(c.relationshipStart, 24);
      return appDate < twoYears ? red(`Relationship reaches 2 years on ${twoYears}, after the application date`) : null;
    },
  },
  {
    id: 'PARTNER_FIANCE_6_MONTHS', routes: ['PARTNER'], type: 'Deadline',
    title: 'Fiancé(e): marry or form a civil partnership within 6 months of arrival',
    source: SRC.FM, effectiveFrom: '2024-04-11',
    check(c, { today }) {
      if (c.relationshipType !== 'FIANCE') return null;
      if (c.marriedOn) return info(`Married on ${c.marriedOn}`);
      if (!c.arrivalDate) {
        return c.insideUk
          ? amber('Arrival date not recorded: marriage deadline cannot be calculated')
          : info('Marriage deadline: 6 months from arrival (not yet arrived)');
      }
      return byDate(today, addMonths(c.arrivalDate, 6), 'Marriage deadline (6 months from arrival)', c.plannedMarriageDate);
    },
  },
  {
    id: 'PARTNER_FINANCIAL', routes: ['PARTNER'], type: 'Human judgement',
    title: `Financial requirement: standard ${money(CONFIG.partnerMinIncome)}; exceptions and pre-11 April 2024 transitional rules exist`,
    source: SRC.PARTNER, effectiveFrom: '2024-04-11',
    check(c) {
      if (c.financialExceptionApplies) return info('Financial exception / transitional provision applies (caseworker confirmed)');
      if (c.income == null) return amber('Financial evidence incomplete: income not recorded');
      if (c.income < CONFIG.partnerMinIncome) return red(`Income ${money(c.income)} is below ${money(CONFIG.partnerMinIncome)} and no exception is recorded`);
      return null;
    },
  },

  // ----- Student -----
  {
    id: 'STUDENT_EARLIEST', routes: ['STUDENT'], type: 'Deadline',
    title: 'Earliest application: 6 months before course start (outside UK), 3 months (inside UK)',
    source: SRC.STUDENT, effectiveFrom: '2025-07-22',
    check(c) {
      if (!c.courseStart) return amber('Course start date not recorded');
      const months = c.insideUk ? 3 : 6;
      return notBefore(c, addMonths(c.courseStart, -months), `Earliest application (${months} months before course start)`);
    },
  },
  {
    id: 'STUDENT_FUNDS', routes: ['STUDENT'], type: 'Eligibility',
    title: `Funds: unpaid tuition on the CAS + living costs (${money(CONFIG.studentLivingMonthly.LONDON)}/month London, ${money(CONFIG.studentLivingMonthly.OUTSIDE_LONDON)} elsewhere) for up to ${CONFIG.studentMaxLivingMonths} months`,
    source: SRC.STUDENT_MONEY, effectiveFrom: CONFIG.version,
    check(c) {
      if (c.fundingType === 'LOAN' || c.fundingType === 'MIXED') return null; // see STUDENT_FUNDING_UNVERIFIED
      if (c.fundsHeld == null) return amber('Funds held not recorded');
      const monthly = c.studyInLondon ? CONFIG.studentLivingMonthly.LONDON : CONFIG.studentLivingMonthly.OUTSIDE_LONDON;
      const months = Math.min(c.courseMonths || CONFIG.studentMaxLivingMonths, CONFIG.studentMaxLivingMonths);
      const required = (c.tuitionUnpaid || 0) + monthly * months;
      return c.fundsHeld < required
        ? red(`Funds ${money(c.fundsHeld)} are below the ${money(required)} required (tuition ${money(c.tuitionUnpaid || 0)} + ${months} × ${money(monthly)})`)
        : null;
    },
  },
  {
    id: 'STUDENT_28_DAYS', routes: ['STUDENT'], type: 'Evidence validity',
    title: 'Money held for 28 consecutive days, ending on the closing balance date',
    source: SRC.STUDENT_MONEY, effectiveFrom: CONFIG.version,
    check(c) {
      if (!c.bankStatementDate) return null; // flagged by STUDENT_BANK_31_DAYS
      if (!c.fundsHeldFrom && c.fundingType === 'LOAN') return null; // no bank evidence expected
      if (!c.fundsHeldFrom) return amber('Funds held since date not recorded: 28-day requirement cannot be checked');
      const held = daysBetween(c.fundsHeldFrom, c.bankStatementDate) + 1; // inclusive count
      return held < 28 ? red(`Funds held for ${held} consecutive days; 28 required (from ${addDays(c.bankStatementDate, -27)})`) : null;
    },
  },
  {
    id: 'STUDENT_BANK_31_DAYS', routes: ['STUDENT'], type: 'Evidence validity',
    title: 'Financial evidence dated no more than 31 days before application',
    source: SRC.STUDENT_MONEY, effectiveFrom: CONFIG.version,
    check(c, { today }) {
      if (!c.bankStatementDate) {
        return c.fundingType === 'LOAN' ? null : amber('Bank statement closing date not recorded: 31-day limit cannot be checked');
      }
      return applyBy(c, today, addDays(c.bankStatementDate, 31), 'Bank evidence 31-day limit');
    },
  },
  {
    // CaseClock has NO verified rules for loan-funded or mixed-funded students yet.
    // Until authoritative requirements are added, these cases stay amber until a caseworker confirms them.
    id: 'STUDENT_FUNDING_UNVERIFIED', routes: ['STUDENT'], type: 'Human judgement',
    title: 'Loan-funded or mixed-funded students: no verified CaseClock rules; caseworker checks the financial requirement',
    source: SRC.STUDENT_MONEY, effectiveFrom: CONFIG.version,
    check(c) {
      if (c.fundingType !== 'LOAN' && c.fundingType !== 'MIXED') return null;
      return c.fundsCheckedManually
        ? info('Funding checked manually by a caseworker (no automated rules for this funding type)')
        : amber(`${c.fundingType === 'LOAN' ? 'Loan' : 'Mixed'} funding: no verified CaseClock rules; a caseworker must check the financial requirement`);
    },
  },
  {
    id: 'STUDENT_LOAN_6_MONTHS', routes: ['STUDENT'], type: 'Evidence validity',
    title: 'Student loan letter no more than 6 months old',
    source: SRC.STUDENT_MONEY, effectiveFrom: CONFIG.version,
    check(c, { today }) {
      if (!c.studentLoanLetterDate) return null;
      return applyBy(c, today, addMonths(c.studentLoanLetterDate, 6), 'Student loan letter 6-month limit');
    },
  },
];

// ---------------------------------------------------------------------------
// Document checklists. critical: true means "missing" is red, otherwise amber.
// when(c): only required in some circumstances.
// ---------------------------------------------------------------------------
const under18 = (c) => c.applicantDob && ageOn(c.applicantDob, c.submittedOn || c.plannedApplicationDate || todayIso()) < 18;

export const DOCUMENTS = {
  SKILLED_WORKER: [
    { id: 'passport', label: 'Current passport or travel document', critical: true },
    { id: 'cos', label: 'Certificate of Sponsorship reference', critical: true },
    { id: 'sponsor', label: 'Employer name and sponsor licence details' },
    { id: 'job', label: 'Job title, occupation code and salary' },
    { id: 'english', label: 'English language evidence' },
    { id: 'maintenance', label: 'Bank statements (personal maintenance)', when: (c) => c.maintenanceRequired },
    { id: 'tb', label: 'TB certificate', critical: true, when: (c) => c.tbRequired },
    { id: 'dependants', label: 'Relationship documents for dependants', when: (c) => c.hasDependants },
  ],
  PARTNER: [
    { id: 'passport', label: "Applicant's passport", critical: true },
    { id: 'partner_status', label: "Partner's passport and proof of UK status", critical: true },
    { id: 'marriage_cert', label: 'Marriage or civil partnership certificate', critical: true, when: (c) => c.relationshipType === 'MARRIED' },
    { id: 'relationship', label: 'Relationship evidence (joint bills, tenancy, communication)' },
    { id: 'financial', label: 'Financial evidence' },
    { id: 'english', label: 'English language evidence' },
    { id: 'previous_marriage', label: 'Divorce / death certificate from previous marriage', when: (c) => c.previouslyMarried },
    { id: 'tb', label: 'TB certificate', critical: true, when: (c) => c.tbRequired },
    { id: 'translations', label: 'Certified translations', when: (c) => c.needsTranslations },
  ],
  STUDENT: [
    { id: 'passport', label: 'Valid passport', critical: true },
    { id: 'cas', label: 'CAS reference number', critical: true },
    { id: 'offer', label: 'Course offer details' },
    { id: 'tuition', label: 'Proof of tuition fee funds' },
    { id: 'living', label: 'Proof of living-cost funds' },
    { id: 'english', label: 'English language evidence', when: (c) => !c.englishExempt },
    { id: 'atas', label: 'ATAS certificate', when: (c) => c.atasRequired },
    { id: 'tb', label: 'TB certificate', critical: true, when: (c) => c.tbRequired },
    { id: 'parental_consent', label: 'Parental consent and relationship evidence (under 18)', critical: true, when: under18 },
    { id: 'sponsor_consent', label: 'Financial sponsor consent', when: (c) => c.financialSponsor },
  ],
};

/** The checklist that applies to this case, with each document's current status. */
export function checklist(c) {
  return (DOCUMENTS[c.route] || [])
    .filter((d) => !d.when || d.when(c))
    .map((d) => ({ id: d.id, label: d.label, critical: !!d.critical, status: c.docs?.[d.id] || 'missing' }));
}

// ---------------------------------------------------------------------------
// The one function everything else calls.
// ---------------------------------------------------------------------------
const RANK = { red: 2, amber: 1, info: 0 };

/** What kind of finding this is, so legal deadlines are never confused with firm targets. */
const CATEGORY = {
  Deadline: 'Legal deadline',
  'Evidence validity': 'Document validity',
  'Case management': 'Internal target',
  Eligibility: 'Eligibility check',
  'Human judgement': 'Eligibility check',
};

export function evaluateCase(c, today = todayIso()) {
  const ctx = { today, appDate: c.submittedOn || c.plannedApplicationDate || today };
  const findings = [];

  if (!DOCUMENTS[c.route]) findings.push({ ...red(`Unknown visa route "${c.route}": case cannot be checked`), ruleId: 'ROUTE', category: 'Eligibility check' });
  for (const rule of RULES) {
    if (!rule.routes.includes(c.route)) continue;
    let result;
    try {
      result = rule.check(c, ctx);
    } catch (e) {
      // Bad stored data (e.g. an impossible date) fails this rule only, loudly, as red.
      result = red(`Could not check "${rule.title}" (${e.message}): review this case's dates`);
    }
    for (const f of [].concat(result || [])) findings.push({ ...f, ruleId: rule.id, source: rule.source, category: CATEGORY[rule.type] });
  }

  const docs = checklist(c);
  for (const d of docs) {
    const doc = { ruleId: `DOC_${d.id}`, document: true, category: 'Document validity' };
    if (d.status === 'missing') findings.push({ severity: d.critical ? 'red' : 'amber', message: `Missing: ${d.label}`, ...doc });
    // Received is NOT verified evidence: a person still has to check it.
    if (d.status === 'received') findings.push({ severity: 'amber', message: `Received but not yet verified: ${d.label}`, ...doc });
  }

  findings.sort((a, b) => RANK[b.severity] - RANK[a.severity]);
  const reds = findings.filter((f) => f.severity === 'red').length;
  const ambers = findings.filter((f) => f.severity === 'amber').length;
  const deadlines = findings.filter((f) => f.due).sort((a, b) => (a.due < b.due ? -1 : 1));

  return {
    risk: reds ? 'red' : ambers ? 'amber' : 'green',
    score: Math.min(100, reds * 30 + ambers * 10), // 0 = all clear, 100 = critical; used for sorting
    findings,
    deadlines,
    // Most pressing real deadline: an overdue (red) one first, else the next one ahead.
    // Earliest-application dates are not deadlines, so they are skipped.
    nextDeadline: deadlines.find((d) => !d.earliest && d.due < today && d.severity === 'red')
      || deadlines.find((d) => !d.earliest && d.due >= today) || null,
    documents: docs,
    missingDocuments: docs.filter((d) => d.status === 'missing').map((d) => d.label),
    unverifiedDocuments: docs.filter((d) => d.status === 'received').map((d) => d.label),
  };
}

// ---------------------------------------------------------------------------
// Reminders: which deadline reminders are due today and not yet sent.
// sent = { "<ruleId>:<due>:<window>": "<date sent>" } stored on the case.
// Each deadline gets at most one reminder per window (30/14/7/3/1 days) and one
// overdue escalation. A deadline that is no longer found (fixed, submitted,
// date changed) simply stops producing reminders.
// ---------------------------------------------------------------------------
export function remindersDue(ev, today, sent = {}) {
  const due = [];
  for (const d of ev.deadlines) {
    if (d.earliest || d.submitted) continue; // "apply from" dates and submitted applications need no chasing
    const left = daysBetween(today, d.due);
    // The smallest window that still contains "left", so a case first seen 10 days out gets the 14-day reminder only.
    const window = left < 0 ? 'overdue' : CONFIG.reminderDays.filter((n) => left <= n).pop();
    if (window === undefined) continue;
    const key = `${d.ruleId}:${d.due}:${window}`;
    if (!sent[key]) due.push({ key, window, left, due: d.due, label: d.label || d.message, category: d.category, ruleId: d.ruleId });
  }
  return due;
}

/** Drop sent-reminder records for deadlines that no longer exist, so storage stays small. */
export function pruneSent(ev, sent = {}) {
  const live = new Set(ev.deadlines.map((d) => `${d.ruleId}:${d.due}:`));
  return Object.fromEntries(Object.entries(sent).filter(([k]) => [...live].some((p) => k.startsWith(p))));
}

// ---------------------------------------------------------------------------
// Rule verification. Fill VERIFIED in only when a qualified adviser has checked
// a rule against its GOV.UK source: { RULE_ID: 'YYYY-MM-DD' }. Nothing is
// verified yet, so every legal rule is honestly shown as "Unverified".
// ---------------------------------------------------------------------------
export const VERIFIED = {};

export function ruleStatus(rule, today = todayIso(), verified = VERIFIED) {
  if (!rule.source) return { status: 'Firm policy', lastVerified: null };
  const on = verified[rule.id];
  if (!on) return { status: 'Unverified', lastVerified: null };
  return { status: daysBetween(on, today) > CONFIG.ruleReviewDays ? 'Outdated' : 'Verified', lastVerified: on };
}
