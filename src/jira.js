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
 * Ask Jira's permission API. The route is written inline (not via jira()) on purpose:
 * Atlassian's FSRT security scanner only recognises an authorization check when the
 * permissions URL is visible at the requestJira call site.
 */
async function checkPermissions(body) {
  const res = await api.asApp().requestJira(route`/rest/api/3/permissions/check`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Jira ${res.status}: ${await res.text()}`);
  return res.json();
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
    const data = await checkPermissions({ accountId, projectPermissions: [{ permissions: [permission], issues: issueIds.slice(i, i + 100).map(Number) }] });
    for (const p of data.projectPermissions || []) for (const id of p.issues || []) allowed.add(String(id));
  }
  return allowed;
}

export const canView = async (accountId, issueId) => (await permittedIssueIds(accountId, [issueId])).has(String(issueId));
export const canEdit = async (accountId, issueId) => (await permittedIssueIds(accountId, [issueId], 'EDIT_ISSUES')).has(String(issueId));

/** Is the user a Jira administrator? (Required to create the demo project.) */
export async function isJiraAdmin(accountId) {
  const data = await checkPermissions({ accountId, globalPermissions: ['ADMINISTER'] });
  return (data.globalPermissions || []).includes('ADMINISTER');
}

/**
 * Summary/assignee/status for the issues the user may see.
 * Returns a map: issueId -> { key, summary, assignee, done }.
 * done = the issue is in a "Done" status category (closed, decided, withdrawn...).
 * Deleted issues are simply absent from the map.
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
      body: JSON.stringify({ jql: `id in (${chunk.map(Number).join(',')})`, fields: ['summary', 'assignee', 'status'], maxResults: 100 }),
    });
    for (const issue of data.issues || []) out[issue.id] = caseIssue(issue);
  }
  // Jira search is eventually consistent: issues created a few seconds ago (e.g. by "Load demo cases")
  // can be missing from search results. Look those up directly; a 404 means the issue was deleted.
  // ponytail: one request per missing issue; fine because misses are rare (new or deleted issues only)
  for (const id of wanted.filter((id) => !out[id])) {
    try {
      const issue = await jira(route`/rest/api/3/issue/${id}?fields=summary,assignee,status`);
      out[issue.id] = caseIssue(issue);
    } catch (e) {
      if (!/^Jira 404/.test(e.message)) throw e;
    }
  }
  return out;
}

/** The few issue fields CaseClock needs. */
const caseIssue = (issue) => ({
  key: issue.key,
  summary: issue.fields.summary,
  assignee: issue.fields.assignee ? { accountId: issue.fields.assignee.accountId, name: issue.fields.assignee.displayName } : null,
  done: issue.fields.status?.statusCategory?.key === 'done',
});

/**
 * Resolve an issue key (e.g. "CCDEMO-3") to a CaseClock case the user can see.
 * Searches only CaseClock cases, through issuesById, which checks the user's permission
 * BEFORE any issue data is read. Throws if the issue is not a case or the user cannot see it.
 * ponytail: loads every case to find one key; fine for a firm's caseload, index keys if it grows
 */
export async function issueByKey(issueKey, accountId) {
  const issues = await issuesById((await listCases()).map((c) => c.issueId), accountId);
  const hit = Object.entries(issues).find(([, i]) => i.key === issueKey);
  if (!hit) throw new Error(`Issue ${issueKey} not found, or it is not a CaseClock case you can see`);
  return { id: hit[0], key: hit[1].key, summary: hit[1].summary };
}

/**
 * Add a comment (bold heading + bullet list), as the app.
 * mention = { accountId, name } puts an @mention of that person before the heading,
 * which is how Jira notifies a specific user (subject to their notification settings).
 */
export async function addComment(issueId, heading, lines = [], mention = null) {
  const first = [{ type: 'text', text: heading, marks: [{ type: 'strong' }] }];
  if (mention?.accountId) first.unshift({ type: 'mention', attrs: { id: mention.accountId, text: `@${mention.name || 'caseworker'}` } }, { type: 'text', text: ' ' });
  const content = [{ type: 'paragraph', content: first }];
  if (lines.length) {
    content.push({
      type: 'bulletList',
      content: lines.map((text) => ({ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })),
    });
  }
  await jira(route`/rest/api/3/issue/${issueId}/comment`, {
    method: 'POST',
    body: JSON.stringify({ body: { type: 'doc', version: 1, content } }),
  });
}

// ----------------------------- Demo project ------------------------------
const DEMO_KEY = 'CCDEMO';

/** Find the demo project or create it, led by the (admin) user who asked. */
export async function ensureDemoProject(accountId) {
  const search = await jira(route`/rest/api/3/project/search?keys=${DEMO_KEY}`);
  if (search.values?.length) return search.values[0].key;
  await jira(route`/rest/api/3/project`, {
    method: 'POST',
    body: JSON.stringify({
      key: DEMO_KEY,
      name: 'CaseClock Demo',
      projectTypeKey: 'business',
      projectTemplateKey: 'com.atlassian.jira-core-project-templates:jira-core-simplified-task-tracking',
      leadAccountId: accountId,
      description: 'Fictional immigration cases created by CaseClock for demonstration.',
    }),
  });
  return DEMO_KEY;
}

/** Create issues in bulk; returns [{ id, key }] in the same order as the input. */
export async function createIssues(projectKey, accountId, items) {
  const types = await jira(route`/rest/api/3/issue/createmeta/${projectKey}/issuetypes`);
  const list = types.issueTypes || types.values || [];
  const type = list.find((t) => t.name === 'Task' && !t.subtask) || list.find((t) => !t.subtask);

  const issueUpdates = items.map((it) => ({
    fields: {
      project: { key: projectKey },
      issuetype: { id: type.id },
      summary: it.summary,
      labels: ['caseclock-demo'],
      assignee: { accountId },
      description: { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: it.story }] }] },
    },
  }));
  const result = await jira(route`/rest/api/3/issue/bulk`, { method: 'POST', body: JSON.stringify({ issueUpdates }) });
  if (result.errors?.length) throw new Error(`Could not create demo issues: ${JSON.stringify(result.errors[0])}`);
  return result.issues.map((i) => ({ id: i.id, key: i.key }));
}
