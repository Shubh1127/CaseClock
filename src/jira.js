/**
 * Thin wrappers around Forge storage and the Jira REST API.
 *
 * Case data lives in Forge Key-Value Storage, keyed by Jira issue ID
 * (IDs never change, unlike issue keys when an issue moves project).
 */
import api, { route } from '@forge/api';
import { kvs, WhereConditions } from '@forge/kvs';

// ----------------------------- Storage -----------------------------------
const caseKey = (issueId) => `case-${issueId}`;

export const getCase = (issueId) => kvs.get(caseKey(issueId));
export const saveCase = (issueId, data) => kvs.set(caseKey(issueId), data);
export const getSetting = (key) => kvs.get(`setting-${key}`);
export const setSetting = (key, value) => kvs.set(`setting-${key}`, value);

/** Every stored case, as [{ issueId, ...caseData }]. Pages through results 100 at a time. */
export async function listCases() {
  const cases = [];
  let cursor;
  do {
    let query = kvs.query().where('key', WhereConditions.beginsWith('case-')).limit(100);
    if (cursor) query = query.cursor(cursor);
    const page = await query.getMany();
    for (const r of page.results) cases.push({ issueId: r.key.slice('case-'.length), ...r.value });
    cursor = page.nextCursor;
  } while (cursor);
  return cases;
}

// ----------------------------- Jira --------------------------------------
// Every request is made as the app (asApp), which needs no per-user consent screen.
// Because the app can see more than the user, EVERY read and write below is
// filtered by an explicit Jira permission check for the logged-in user's accountId.
async function jira(path, options = {}) {
  const res = await api.asApp().requestJira(path, {
    ...options,
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...(options.headers || {}) },
  });
  if (!res.ok) throw new Error(`Jira ${res.status}: ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

/**
 * Which of these issues does the user hold `permission` on?
 * Uses Jira's bulk permission check, so Jira (not this app) decides.
 * Returns a Set of issue IDs (as strings).
 */
export async function permittedIssueIds(accountId, issueIds, permission = 'BROWSE_PROJECTS') {
  if (!accountId || !issueIds.length) return new Set();
  const allowed = new Set();
  for (let i = 0; i < issueIds.length; i += 100) {
    const data = await jira(route`/rest/api/3/permissions/check`, {
      method: 'POST',
      body: JSON.stringify({ accountId, projectPermissions: [{ permissions: [permission], issues: issueIds.slice(i, i + 100).map(Number) }] }),
    });
    for (const p of data.projectPermissions || []) for (const id of p.issues || []) allowed.add(String(id));
  }
  return allowed;
}

export const canView = async (accountId, issueId) => (await permittedIssueIds(accountId, [issueId])).has(String(issueId));
export const canEdit = async (accountId, issueId) => (await permittedIssueIds(accountId, [issueId], 'EDIT_ISSUES')).has(String(issueId));

/** Is the user a Jira administrator? (Required to create the demo project.) */
export async function isJiraAdmin(accountId) {
  const data = await jira(route`/rest/api/3/permissions/check`, {
    method: 'POST',
    body: JSON.stringify({ accountId, globalPermissions: ['ADMINISTER'] }),
  });
  return (data.globalPermissions || []).includes('ADMINISTER');
}

/**
 * Summary/assignee for the issues the user may see.
 * Returns a map: issueId -> { key, summary, assignee }.
 * accountId = null means "system" (the daily sweep), which sees everything.
 */
export async function issuesById(ids, accountId) {
  const visible = accountId === null ? new Set(ids.map(String)) : await permittedIssueIds(accountId, ids);
  const wanted = ids.filter((id) => visible.has(String(id)));
  const out = {};
  // ponytail: one JQL page per 100 cases; fine for a firm's active caseload, paginate if it grows past that
  for (let i = 0; i < wanted.length; i += 100) {
    const chunk = wanted.slice(i, i + 100);
    const data = await jira(route`/rest/api/3/search/jql`, {
      method: 'POST',
      body: JSON.stringify({ jql: `id in (${chunk.map(Number).join(',')})`, fields: ['summary', 'assignee'], maxResults: 100 }),
    });
    for (const issue of data.issues || []) {
      out[issue.id] = {
        key: issue.key,
        summary: issue.fields.summary,
        assignee: issue.fields.assignee ? { accountId: issue.fields.assignee.accountId, name: issue.fields.assignee.displayName } : null,
      };
    }
  }
  return out;
}

/** Resolve an issue key (e.g. "CCDEMO-3") to its ID. Throws unless the user can see it. */
export async function issueByKey(issueKey, accountId) {
  const issue = await jira(route`/rest/api/3/issue/${issueKey}?fields=summary`);
  if (!(await canView(accountId, issue.id))) throw new Error(`Issue ${issueKey} not found`);
  return { id: issue.id, key: issue.key, summary: issue.fields.summary };
}
