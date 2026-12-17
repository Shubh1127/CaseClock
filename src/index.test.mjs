// Backend regression tests: Forge and Jira are replaced with in-memory fakes.
// Run: npm test (needs node --experimental-test-module-mocks)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mock } from 'node:test';
import { addDays, todayIso } from './rules.js';

const defs = {};
mock.module('@forge/resolver', { defaultExport: class { define(k, f) { defs[k] = f; } getDefinitions() { return defs; } } });

const today = todayIso();
const verified = Object.fromEntries(['passport', 'cos', 'sponsor', 'job', 'english'].map((id) => [id, 'verified']));
// A complete, otherwise-green in-UK Skilled Worker case whose visa expires in n days.
const swCase = (n) => ({
  route: 'SKILLED_WORKER', insideUk: true, currentVisaExpiry: addDays(today, n), applicantDob: '1990-01-01', passportExpiry: '2035-01-01',
  cosIssued: addDays(today, -5), jobStart: addDays(today, 30), sponsorApproved: true, occupationEligible: true,
  salary: 50000, salaryVerified: true, englishVerified: true, docs: verified,
});

const admins = new Set(['admin']);
const store = {
  1: { route: 'SKILLED_WORKER', cosIssued: '2026-13-45', docs: {} }, // malformed: impossible date
  2: { route: 'STUDENT', courseStart: '2027-05-01', docs: {} },
  3: swCase(7), // issue is Done: must be ignored
  4: swCase(7), // 7-day reminder, assigned to Casey
  5: swCase(-2), // overdue, unassigned: escalation
};
const issueMeta = {
  3: { done: true },
  4: { assignee: { accountId: 'cw1', name: 'Casey' } },
};
const settings = {};
const saved = [];
const comments = [];
mock.module('./jira.js', {
  namedExports: {
    isJiraAdmin: async (id) => admins.has(id),
    listCases: async () => Object.entries(store).map(([issueId, c]) => ({ issueId, ...c })),
    issuesById: async (ids) => Object.fromEntries(ids.filter((id) => store[id]).map((id) => [id, { key: `T-${id}`, summary: `Case ${id}`, assignee: null, done: false, ...issueMeta[id] }])),
    getCase: async (id) => store[id],
    saveCase: async (id, data) => { saved.push(id); store[id] = data; },
    getSetting: async (k) => settings[k] ?? null,
    setSetting: async (k, v) => { settings[k] = v; },
    addComment: async (issueId, heading, lines, mention) => { comments.push({ issueId, heading, lines, mention }); },
    canEdit: async () => true, canView: async (accountId) => accountId !== 'outsider', createIssues: async () => [], ensureDemoProject: async () => 'T', issueByKey: async () => ({}),
  },
});
const { listAtRiskCases } = await import('./index.js');
const admin = { context: { accountId: 'admin' } };

// Fix 2: only Jira admins may run the sweep by hand.
await assert.rejects(defs.runSweepNow({ context: { accountId: 'someone' } }), /Only a Jira administrator/);
assert.equal(saved.length, 0, 'non-admin sweep must not touch any case');

// ----- Sweep: reminders, escalation, closed cases, run log -----
const run1 = await defs.runSweepNow(admin);
assert.equal(run1.checked, 4, 'cases 1, 2, 4, 5 are active');
assert.equal(run1.closed, 1);
assert.ok(!comments.some((c) => c.issueId === '3') && !saved.includes('3'), 'Done case is not monitored');

const c4 = comments.find((c) => c.issueId === '4');
assert.match(c4.heading, /T-4/, 'case reference');
assert.deepEqual(c4.mention, { accountId: 'cw1', name: 'Casey' }, '@mentions the assignee');
assert.ok(c4.lines.some((l) => l.includes('7 day(s) left') && l.includes(addDays(today, 7)) && l.includes('Apply before current visa expires') && l.includes('Legal deadline')),
  'days left, deadline, reason and category');

const c5 = comments.find((c) => c.issueId === '5');
assert.match(c5.heading, /ESCALATION/);
assert.ok(c5.lines.some((l) => /OVERDUE by 2 day\(s\)/.test(l)));
assert.ok(c5.lines.some((l) => /No caseworker is assigned/.test(l)));
assert.equal(c5.mention, null);
assert.ok(run1.reminders >= 1 && run1.escalations >= 1);

// No duplicates: a second run the same day posts no reminder again.
const before = comments.length;
const run2 = await defs.runSweepNow(admin);
assert.equal(comments.length, before, 'same-day rerun repeats nothing');
assert.equal(run2.reminders + run2.escalations, 0);

// Requirement satisfied (new visa expiry far away): no reminder, old record pruned.
store[4] = { ...store[4], currentVisaExpiry: addDays(today, 200) };
await defs.runSweepNow(admin);
assert.equal(comments.filter((c) => c.issueId === '4').length, 1, 'no further reminder once resolved');
assert.deepEqual(Object.keys(store[4].lastReminders).filter((k) => k.startsWith('CURRENT_VISA_EXPIRY')), []);

// Saving the case form keeps the sweep's records (so reminders are not re-sent).
store[5].lastReminders = { 'X:2026-01-01:7': today };
await defs.saveCase({ payload: { data: { ...store[5] } }, context: { accountId: 'admin', extension: { issue: { id: '5' } } } });
assert.ok(store[5].lastReminders['X:2026-01-01:7'] && store[5].lastRisk);

// Run history: last 30 runs kept, newest first, shown on the dashboard.
for (let i = 0; i < 30; i++) await defs.runSweepNow(admin);
assert.equal(settings.runs.length, 30);
assert.equal(settings.runs[0].trigger, 'manual');

// ----- Dashboard -----
const dash = await defs.getDashboard(admin);
assert.equal(dash.rows.length, 4, 'Done case excluded from active rows');
assert.equal(dash.closed, 1);
assert.equal(dash.totals.cases, 4);
assert.equal(dash.lastRun.at, settings.runs[0].at);
// Fix 3: one malformed case cannot break the dashboard or list-at-risk-cases.
assert.equal(dash.rows.find((r) => r.issueId === '1').risk, 'red');
assert.ok(!(await listAtRiskCases({ minRisk: 'green' }, { principal: { accountId: 'admin' } })).cases.some((c) => c.issueKey === 'T-3'));
// ...and impossible dates are rejected on save instead of being stored.
await assert.rejects(defs.saveCase({ payload: { data: { route: 'STUDENT', courseStart: '2027-02-30' } }, context: { accountId: 'admin', extension: { issue: { id: '2' } } } }), (e) => /courseStart is not a real date/.test(e.message) && !e.message.includes('2027-02-30')); // value kept out of logs
assert.ok((await defs.saveCase({ payload: { data: { route: 'STUDENT', courseStart: '2028-02-29' } }, context: { accountId: 'admin', extension: { issue: { id: '2' } } } })).case.courseStart, 'leap day is a real date');

// Rules tab: every rule has a verification status.
assert.ok((await defs.getRules()).rules.every((r) => ['Verified', 'Unverified', 'Outdated', 'Firm policy'].includes(r.status)));

// Fix 4: MIT licence at the repo root.
assert.match(readFileSync(new URL('../LICENSE', import.meta.url), 'utf8'), /^MIT License[\s\S]*Permission is hereby granted/);

// The case panel refuses users who cannot browse the issue (storage is app-wide, so the check must be explicit).
await assert.rejects(defs.getCaseView({ context: { accountId: 'outsider', extension: { issue: { id: '2' } } } }), /permission to view/);
assert.ok(await defs.getCaseView({ context: { accountId: 'admin', extension: { issue: { id: '2' } } } }));

console.log('backend: all checks passed');
