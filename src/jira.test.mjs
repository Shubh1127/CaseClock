// Jira helper tests: @forge/api and @forge/kvs are replaced with fakes.
// Run: npm test (needs node --experimental-test-module-mocks)
import assert from 'node:assert/strict';
import { mock } from 'node:test';

const issue = (id, status = 'new') => ({ id, key: `T-${id}`, fields: { summary: `Case ${id}`, assignee: null, status: { statusCategory: { key: status } } } });
const res = (status, body) => ({ ok: status < 300, status, json: async () => body, text: async () => JSON.stringify(body) });
const calls = [];
const requestJira = async (path, opts = {}) => {
  calls.push(`${opts.method || 'GET'} ${path}`);
  if (path === '/rest/api/3/permissions/check') {
    const body = JSON.parse(opts.body);
    const ok = body.accountId === 'boss' ? body.projectPermissions[0].issues.filter((id) => id <= 2) : [];
    return res(200, { projectPermissions: [{ issues: ok }] });
  }
  if (path === '/rest/api/3/search/jql') return res(200, { issues: [issue('1')] }); // search index has only issue 1 so far
  if (path.startsWith('/rest/api/3/issue/2?')) return res(200, issue('2', 'done'));
  if (path.startsWith('/rest/api/3/issue/3?')) return res(404, { errorMessages: ['Issue does not exist'] });
  if (path.startsWith('/rest/api/3/issue/4?')) return res(500, { errorMessages: ['boom'] });
  throw new Error(`unexpected ${path}`);
};
mock.module('@forge/api', {
  defaultExport: { asApp: () => ({ requestJira }) },
  namedExports: { route: (strings, ...vals) => String.raw({ raw: strings }, ...vals) },
});
// Storage holds CaseClock cases for issues 1, 2 and 3.
const query = { where: () => query, limit: () => query, cursor: () => query, getMany: async () => ({ results: ['1', '2', '3'].map((id) => ({ key: `case-${id}`, value: { route: 'STUDENT' } })) }) };
mock.module('@forge/kvs', { namedExports: { kvs: { query: () => query }, WhereConditions: { beginsWith: () => null } } });
const { issuesById, issueByKey } = await import('./jira.js');

// Issues missing from search (just created) are fetched directly; deleted ones (404) are left out.
const out = await issuesById(['1', '2', '3'], null);
assert.deepEqual(Object.keys(out).sort(), ['1', '2']);
assert.equal(out['2'].key, 'T-2');
assert.equal(out['2'].done, true);
assert.ok(!calls.some((c) => c.includes('/issue/1?')), 'no direct lookup for issues search already found');

// Other errors are not swallowed.
await assert.rejects(issuesById(['1', '4'], null), /Jira 500/);

// issueByKey (Rovo/MCP): permission is checked before any issue data is read, and only CaseClock cases resolve.
calls.length = 0;
assert.deepEqual(await issueByKey('T-2', 'boss'), { id: '2', key: 'T-2', summary: 'Case 2' });
assert.ok(calls.findIndex((c) => c.includes('permissions/check')) < calls.findIndex((c) => !c.includes('permissions/check')), 'permission check runs first');
await assert.rejects(issueByKey('T-2', 'stranger'), /not found/); // no permission
await assert.rejects(issueByKey('T-9', 'boss'), /not found/); // not a CaseClock case

console.log('jira: all checks passed');
