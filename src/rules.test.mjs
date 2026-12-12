// Run: npm test   (plain Node, no framework)
import assert from 'node:assert/strict';
import { addMonths, ageOn, evaluateCase, todayIso } from './rules.js';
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

console.log('rules: all checks passed');
