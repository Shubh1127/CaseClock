// Run: npm test   (plain Node, no framework)
import assert from 'node:assert/strict';
import { RULES, addDays, addMonths, ageOn, evaluateCase, pruneSent, remindersDue, ruleStatus, todayIso } from './rules.js';
import { demoCases } from './demo.js';

// Date maths edge cases
assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
assert.equal(addMonths('2024-01-31', 1), '2024-02-29');
assert.equal(addMonths('2026-05-31', -3), '2026-02-28');
assert.equal(ageOn('2008-12-11', '2026-12-10'), 17);
assert.equal(ageOn('2008-12-10', '2026-12-10'), 18);

// Every demo case must land on the risk level its story promises, on any day.
for (const today of [todayIso(), '2027-01-20', '2027-02-28']) {
  for (const demo of demoCases(today)) {
    const r = evaluateCase(demo.case, today);
    assert.equal(r.risk, demo.expectedRisk, `${demo.summary} on ${today}: ${JSON.stringify(r.findings.filter((f) => f.severity !== 'info'))}`);
  }
}

// Submitted applications are judged on the submission date, not today.
const submittedLate = evaluateCase({ route: 'STUDENT', courseStart: '2027-01-10', bankStatementDate: '2026-10-01', submittedOn: '2026-11-15', englishVerified: true, fundsHeld: 99999, docs: {} }, '2026-12-10');
assert.ok(submittedLate.findings.some((f) => f.ruleId === 'STUDENT_BANK_31_DAYS' && f.severity === 'red'));

// Salary below the standard option is red unless the caseworker records another option applies.
const sw = { route: 'SKILLED_WORKER', cosIssued: '2026-12-01', sponsorApproved: true, occupationEligible: true, englishVerified: true, salary: 35000, salaryVerified: true, docs: {} };
assert.ok(evaluateCase(sw, '2026-12-10').findings.some((f) => f.ruleId === 'SW_SALARY' && f.severity === 'red'));
assert.ok(!evaluateCase({ ...sw, alternativeSalaryOption: true }, '2026-12-10').findings.some((f) => f.ruleId === 'SW_SALARY'));

// An overdue deadline is shown as the next deadline (it is the most pressing one).
const li = demoCases('2026-12-10').find((d) => d.summary.startsWith('Li Wei'));
assert.match(evaluateCase(li.case, '2026-12-10').nextDeadline.message, /Bank evidence 31-day limit: passed/);

// Missing essential information is amber ("needs information"), never a silent green.
const allDocs = Object.fromEntries(['passport', 'cos', 'sponsor', 'job', 'english', 'cas', 'offer', 'tuition', 'living', 'partner_status', 'marriage_cert', 'relationship', 'financial'].map((id) => [id, 'verified']));
const complete = {
  SKILLED_WORKER: { route: 'SKILLED_WORKER', insideUk: true, currentVisaExpiry: '2027-06-01', applicantDob: '1990-01-01', passportExpiry: '2030-01-01', cosIssued: '2026-12-01', jobStart: '2027-02-01', sponsorApproved: true, occupationEligible: true, englishVerified: true, salary: 50000, salaryVerified: true, docs: allDocs },
  STUDENT: { route: 'STUDENT', applicantDob: '2000-01-01', passportExpiry: '2030-01-01', courseStart: '2027-05-01', plannedApplicationDate: '2026-12-20', fundsHeld: 99999, fundsHeldFrom: '2026-11-01', bankStatementDate: '2026-12-10', englishVerified: true, docs: allDocs },
  PARTNER: { route: 'PARTNER', relationshipType: 'MARRIED', applicantDob: '1990-01-01', partnerDob: '1990-01-01', passportExpiry: '2030-01-01', income: 40000, englishVerified: true, docs: allDocs },
};
for (const c of Object.values(complete)) assert.equal(evaluateCase(c, '2026-12-16').risk, 'green', `${c.route} baseline should be green`);
for (const [route, field, ruleId] of [
  ['SKILLED_WORKER', 'currentVisaExpiry', 'CURRENT_VISA_EXPIRY'],
  ['SKILLED_WORKER', 'passportExpiry', 'PASSPORT_VALID'],
  ['SKILLED_WORKER', 'applicantDob', 'MIN_AGE'],
  ['PARTNER', 'partnerDob', 'MIN_AGE'],
  ['SKILLED_WORKER', 'jobStart', 'SW_EARLIEST'],
  ['STUDENT', 'fundsHeldFrom', 'STUDENT_28_DAYS'],
  ['STUDENT', 'bankStatementDate', 'STUDENT_BANK_31_DAYS'],
]) {
  const { [field]: _, ...missing } = complete[route];
  const r = evaluateCase(missing, '2026-12-16');
  assert.equal(r.risk, 'amber', `${route} without ${field} must not be green`);
  assert.ok(r.findings.some((f) => f.ruleId === ruleId && f.severity === 'amber'), `${ruleId} flags missing ${field}`);
}
// Outside-UK applicants have no current visa to expire: not flagged.
assert.ok(!evaluateCase({ ...complete.SKILLED_WORKER, insideUk: false, currentVisaExpiry: undefined }, '2026-12-16').findings.some((f) => f.ruleId === 'CURRENT_VISA_EXPIRY'));

// A malformed stored case fails loudly (red) instead of throwing.
const broken = evaluateCase({ ...complete.SKILLED_WORKER, cosIssued: '2026-13-45' }, '2026-12-16');
assert.equal(broken.risk, 'red');
assert.ok(broken.findings.some((f) => f.ruleId === 'SW_COS_3_MONTHS' && /review this case's dates/.test(f.message)));
assert.equal(evaluateCase({ route: 'NOPE', docs: {} }, '2026-12-16').risk, 'red');

// ----- Automation roadmap -----
const T = '2026-12-16';
const has = (c, ruleId, severity) => evaluateCase(c, T).findings.some((f) => f.ruleId === ruleId && f.severity === severity);

// Received is not verified evidence: amber, never green.
const received = evaluateCase({ ...complete.PARTNER, docs: { ...allDocs, financial: 'received' } }, T);
assert.equal(received.risk, 'amber');
assert.ok(received.findings.some((f) => f.ruleId === 'DOC_financial' && /Received but not yet verified/.test(f.message)));

// The remaining silent gaps now flag amber.
assert.ok(has({ ...complete.SKILLED_WORKER, tbRequired: true, docs: { ...allDocs, tb: 'verified' } }, 'TB_6_MONTHS', 'amber'));
assert.ok(has({ ...complete.PARTNER, relationshipType: undefined }, 'PARTNER_UNMARRIED_2_YEARS', 'amber'));
assert.ok(has({ ...complete.PARTNER, relationshipType: 'FIANCE', insideUk: true }, 'PARTNER_FIANCE_6_MONTHS', 'amber'));
assert.ok(has({ ...complete.PARTNER, relationshipType: 'FIANCE', insideUk: false }, 'PARTNER_FIANCE_6_MONTHS', 'info'), 'not arrived yet: no deadline, no flag');
for (const c of [{ ...complete.PARTNER, relationshipType: undefined }, { ...complete.SKILLED_WORKER, tbRequired: true, docs: { ...allDocs, tb: 'verified' } }]) {
  assert.notEqual(evaluateCase(c, T).risk, 'green');
}

// Loan / mixed funded students: no invented rules, explicitly unverified (amber) until a caseworker checks.
for (const fundingType of ['LOAN', 'MIXED']) {
  const c = { ...complete.STUDENT, fundingType, fundsHeld: 1 }; // bank-only maths (fundsHeld 1 would be red) must not run
  assert.equal(evaluateCase(c, T).risk, 'amber', fundingType);
  assert.ok(has(c, 'STUDENT_FUNDING_UNVERIFIED', 'amber'));
  assert.ok(!has(c, 'STUDENT_FUNDS', 'red'));
  assert.ok(has({ ...c, fundsCheckedManually: true }, 'STUDENT_FUNDING_UNVERIFIED', 'info'));
}
const loanOnly = { ...complete.STUDENT, fundingType: 'LOAN', fundsHeldFrom: undefined, bankStatementDate: undefined, fundsCheckedManually: true };
assert.equal(evaluateCase(loanOnly, T).risk, 'green', 'loan-only: no bank dates expected once a caseworker has checked');
assert.ok(has({ ...complete.STUDENT, fundingType: 'MIXED', bankStatementDate: undefined }, 'STUDENT_BANK_31_DAYS', 'amber'), 'mixed still needs bank dates');

// Every finding carries a category; legal deadlines, document validity and internal targets are distinct.
const cat = (c, ruleId) => evaluateCase(c, T).findings.find((f) => f.ruleId === ruleId).category;
assert.equal(cat(complete.SKILLED_WORKER, 'CURRENT_VISA_EXPIRY'), 'Legal deadline');
assert.equal(cat({ ...complete.SKILLED_WORKER, tbRequired: true, tbIssued: '2026-11-01', docs: { ...allDocs, tb: 'verified' } }, 'TB_6_MONTHS'), 'Document validity');
assert.equal(cat({ ...complete.SKILLED_WORKER, awaitingClientSince: '2026-12-01' }, 'CLIENT_RESPONSE'), 'Internal target');
assert.equal(cat({ ...complete.SKILLED_WORKER, docs: {} }, 'DOC_passport'), 'Document validity');
for (const demo of demoCases(T)) for (const f of evaluateCase(demo.case, T).findings) assert.ok(f.category, `${f.ruleId} has a category`);

// Reminders: 30/14/7/3/1 windows, one overdue escalation, no repeats, nothing for submitted or "earliest" dates.
const visaIn = (n, extra = {}) => evaluateCase({ ...complete.SKILLED_WORKER, currentVisaExpiry: addDays(T, n), ...extra }, T);
const windowFor = (n) => remindersDue(visaIn(n), T).find((r) => r.ruleId === 'CURRENT_VISA_EXPIRY')?.window;
assert.deepEqual([45, 30, 20, 14, 10, 7, 5, 3, 2, 1, 0, -1].map(windowFor), [undefined, 30, 30, 14, 14, 7, 7, 3, 3, 1, 1, 'overdue']);
const r7 = remindersDue(visaIn(7), T).find((r) => r.ruleId === 'CURRENT_VISA_EXPIRY');
assert.deepEqual([r7.left, r7.due, r7.label, r7.category], [7, addDays(T, 7), 'Apply before current visa expires', 'Legal deadline']);
assert.equal(remindersDue(visaIn(7), T, { [r7.key]: T }).filter((r) => r.ruleId === 'CURRENT_VISA_EXPIRY').length, 0, 'already sent');
assert.equal(remindersDue(visaIn(7, { submittedOn: T }), T).filter((r) => r.ruleId === 'CURRENT_VISA_EXPIRY').length, 0, 'submitted: done');
assert.ok(!remindersDue(visaIn(7), T).some((r) => r.ruleId === 'SW_EARLIEST'), 'earliest dates are not deadlines');
// Resolved or moved deadlines drop out of the sent record.
assert.deepEqual(pruneSent(visaIn(200), { [r7.key]: T }), {});
assert.deepEqual(pruneSent(visaIn(7), { [r7.key]: T }), { [r7.key]: T });

// Rule verification status: honest default, outdated after the review period, firm policy for internal rules.
const cosRule = RULES.find((r) => r.id === 'SW_COS_3_MONTHS');
assert.equal(ruleStatus(cosRule, T).status, 'Unverified');
assert.equal(ruleStatus(cosRule, T, { SW_COS_3_MONTHS: '2026-12-01' }).status, 'Verified');
assert.equal(ruleStatus(cosRule, T, { SW_COS_3_MONTHS: '2026-01-01' }).status, 'Outdated');
assert.equal(ruleStatus(RULES.find((r) => r.id === 'CLIENT_RESPONSE'), T).status, 'Firm policy');

console.log('rules: all checks passed');
