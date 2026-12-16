// Backend regression tests: Forge and Jira are replaced with in-memory fakes.
// Run: npm test (needs node --experimental-test-module-mocks)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mock } from 'node:test';

const defs = {};
mock.module('@forge/resolver', { defaultExport: class { define(k, f) { defs[k] = f; } getDefinitions() { return defs; } } });

const admins = new Set(['admin']);
const store = {
  1: { route: 'SKILLED_WORKER', cosIssued: '2026-13-45', docs: {} }, // malformed: impossible date
  2: { route: 'STUDENT', courseStart: '2027-05-01', docs: {} },
};
const saved = [];
mock.module('./jira.js', {
  namedExports: {
    isJiraAdmin: async (id) => admins.has(id),
    listCases: async () => Object.entries(store).map(([issueId, c]) => ({ issueId, ...c })),
    issuesById: async (ids) => Object.fromEntries(ids.map((id) => [id, { key: `T-${id}`, summary: `Case ${id}`, assignee: null }])),
    getCase: async (id) => store[id], saveCase: async (id, data) => { saved.push([id, data]); },
    getSetting: async () => null, setSetting: async () => {}, addComment: async () => {},
    canEdit: async () => true, createIssues: async () => [], ensureDemoProject: async () => 'T', issueByKey: async () => ({}),
  },
});
const { listAtRiskCases } = await import('./index.js');

// Fix 2: only Jira admins may run the sweep by hand.
await assert.rejects(defs.runSweepNow({ context: { accountId: 'someone' } }), /Only a Jira administrator/);
assert.equal(saved.length, 0, 'non-admin sweep must not touch any case');
assert.equal((await defs.runSweepNow({ context: { accountId: 'admin' } })).checked, 2);

// Fix 3: one malformed case cannot break the dashboard or list-at-risk-cases.
const dash = await defs.getDashboard({ context: { accountId: 'admin' } });
assert.equal(dash.rows.length, 2);
assert.equal(dash.rows.find((r) => r.issueId === '1').risk, 'red');
assert.equal((await listAtRiskCases({}, { principal: { accountId: 'admin' } })).count, 2);
// ...and impossible dates are rejected on save instead of being stored.
await assert.rejects(defs.saveCase({ payload: { data: { route: 'STUDENT', courseStart: '2027-02-30' } }, context: { accountId: 'admin', extension: { issue: { id: '2' } } } }), /not a real date/);
assert.ok((await defs.saveCase({ payload: { data: { route: 'STUDENT', courseStart: '2028-02-29' } }, context: { accountId: 'admin', extension: { issue: { id: '2' } } } })).case.courseStart, 'leap day is a real date');

// Fix 4: MIT licence at the repo root.
assert.match(readFileSync(new URL('../LICENSE', import.meta.url), 'utf8'), /^MIT License[\s\S]*Permission is hereby granted/);

console.log('backend: all checks passed');
