/**
 * CaseClock backend: every Forge function in the manifest points at an export here.
 *
 *  - resolver           : backend for the case panel and the Command Centre page
 *  - sweep              : daily scheduled check that comments on cases whose risk changed
 *  - listAtRiskCases    : Rovo / MCP action
 *  - getCaseStatus      : Rovo / MCP action
 *  - logClientChaser    : Rovo / MCP action (writes a comment, starts the reply clock)
 */
import Resolver from '@forge/resolver';
import { CONFIG, DOCUMENTS, ROUTES, RULES, evaluateCase, todayIso } from './rules.js';
import { demoCases } from './demo.js';
import {
  addComment, canEdit, createIssues, ensureDemoProject, getCase, getSetting,
  isJiraAdmin, issueByKey, issuesById, listCases, saveCase, setSetting,
} from './jira.js';

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

/** Validate case data coming from the browser before it is stored. */
const DOC_STATUSES = ['missing', 'received', 'verified'];
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
// Shape alone lets "2026-13-45" through; a real date survives a round trip unchanged.
const isRealDate = (s) => !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
function sanitizeCase(data) {
  if (!data || !ROUTES[data.route]) throw new Error('Unknown visa route');
  const clean = { route: data.route, docs: {} };
  for (const [k, v] of Object.entries(data)) {
    if (k === 'route' || k === 'docs' || k.startsWith('last')) continue;
    if (!/^[a-zA-Z]{1,40}$/.test(k)) continue;
    if (v === null || v === '' || v === undefined) continue;
    if (typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v))) clean[k] = v;
    else if (typeof v === 'string' && ISO_DATE.test(v)) {
      if (!isRealDate(v)) throw new Error(`${k}: ${v} is not a real date`);
      clean[k] = v;
    } else if (typeof v === 'string' && /^[A-Z_]{1,20}$/.test(v)) clean[k] = v;
  }
  const allowedDocs = new Set(DOCUMENTS[data.route].map((d) => d.id));
  for (const [id, status] of Object.entries(data.docs || {})) {
    if (allowedDocs.has(id) && DOC_STATUSES.includes(status)) clean.docs[id] = status;
  }
  return clean;
}

/** All cases this user may see, evaluated and sorted most urgent first. */
async function buildCaseRows(accountId) {
  const today = todayIso();
  const cases = await listCases();
  const issues = await issuesById(cases.map((c) => c.issueId), accountId);
  return cases
    .filter((c) => issues[c.issueId]) // hides deleted issues and issues the user cannot see
    .map((c) => {
      const ev = evaluateCase(c, today);
      return {
        issueId: c.issueId,
        ...issues[c.issueId],
        route: c.route,
        routeName: ROUTES[c.route],
        risk: ev.risk,
        score: ev.score,
        nextDeadline: ev.nextDeadline,
        dueIn7Days: ev.deadlines.filter((d) => !d.earliest && d.due >= today && d.due <= addDaysIso(today, 7)),
        problems: ev.findings.filter((f) => f.severity !== 'info').map((f) => ({ severity: f.severity, message: f.message })),
        missingDocuments: ev.missingDocuments,
        unverifiedDocuments: ev.unverifiedDocuments,
        awaitingClientDays: c.awaitingClientSince ? daysSince(c.awaitingClientSince, today) : null,
      };
    })
    // Red before amber before green; within a level, higher score, then nearest deadline.
    // (Score alone is not enough: three ambers score the same as one red.)
    .sort((a, b) => RISK_RANK[a.risk] - RISK_RANK[b.risk]
      || b.score - a.score
      || (a.nextDeadline?.due || '9999').localeCompare(b.nextDeadline?.due || '9999'));
}

const RISK_RANK = { red: 0, amber: 1, green: 2 };

const addDaysIso = (s, n) => new Date(Date.parse(`${s}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const daysSince = (s, today) => Math.round((Date.parse(today) - Date.parse(s)) / 86400000);

/** The daily check. Comments only when a case's risk level changes, so nobody gets spammed. */
async function runSweep() {
  const today = todayIso();
  const cases = await listCases();
  let commented = 0;
  for (const c of cases) {
    try {
      const ev = evaluateCase(c, today);
      if (ev.risk === c.lastRisk) continue;
      if (ev.risk !== 'green' || c.lastRisk) {
        const label = { red: '🔴 RED', amber: '🟠 AMBER', green: '🟢 GREEN' }[ev.risk];
        const lines = ev.findings.filter((f) => f.severity !== 'info').slice(0, 8).map((f) => f.message);
        await addComment(c.issueId, `CaseClock daily check (${today}): case is now ${label}`, lines);
        commented++;
      }
      const { issueId, ...data } = c;
      await saveCase(issueId, { ...data, lastRisk: ev.risk, lastCheckedOn: today });
    } catch (e) {
      // One broken case (e.g. deleted issue) must not stop the sweep for everyone else.
      console.error(`Sweep failed for issue ${c.issueId}: ${e.message}`);
    }
  }
  return { checked: cases.length, commented };
}

// ---------------------------------------------------------------------------
// UI resolver (case panel + Command Centre)
// ---------------------------------------------------------------------------
const resolver = new Resolver();

resolver.define('getCaseView', async ({ context }) => {
  const issueId = context.extension.issue.id;
  const data = await getCase(issueId);
  return {
    routes: ROUTES,
    case: data || null,
    evaluation: data ? evaluateCase(data) : null,
    documentsByRoute: Object.fromEntries(Object.entries(DOCUMENTS).map(([r, docs]) => [r, docs.map((d) => ({ id: d.id, label: d.label }))])),
    canEdit: await canEdit(context.accountId, issueId),
  };
});

resolver.define('saveCase', async ({ payload, context }) => {
  const issueId = context.extension.issue.id;
  if (!(await canEdit(context.accountId, issueId))) throw new Error('You do not have permission to edit this case');
  const existing = (await getCase(issueId)) || {};
  const clean = sanitizeCase(payload.data);
  await saveCase(issueId, { ...clean, lastRisk: existing.lastRisk, lastCheckedOn: existing.lastCheckedOn });
  return { case: clean, evaluation: evaluateCase(clean) };
});

resolver.define('getDashboard', async ({ context }) => {
  const rows = await buildCaseRows(context.accountId);
  return {
    rows,
    demoLoaded: !!(await getSetting('demo')),
    totals: {
      cases: rows.length,
      red: rows.filter((r) => r.risk === 'red').length,
      amber: rows.filter((r) => r.risk === 'amber').length,
      green: rows.filter((r) => r.risk === 'green').length,
      dueIn7Days: rows.filter((r) => r.dueIn7Days.length).length,
      missingEvidence: rows.filter((r) => r.missingDocuments.length).length,
      awaitingClient: rows.filter((r) => r.awaitingClientDays >= CONFIG.clientChaseAmberDays).length,
    },
  };
});

resolver.define('getRules', () => ({
  config: CONFIG,
  routes: ROUTES,
  rules: RULES.map(({ check, ...meta }) => meta),
}));

resolver.define('seedDemo', async ({ context }) => {
  const existing = await getSetting('demo');
  if (existing) return existing;
  if (!(await isJiraAdmin(context.accountId))) throw new Error('Only a Jira administrator can load the demo cases');
  const today = todayIso();
  const demos = demoCases(today);
  const projectKey = await ensureDemoProject(context.accountId);
  const created = await createIssues(projectKey, context.accountId, demos);
  for (let i = 0; i < created.length; i++) await saveCase(created[i].id, demos[i].case);
  const info = { projectKey, created: created.length, on: today };
  await setSetting('demo', info);
  await runSweep(); // first check comments on the red/amber demo cases straight away
  return info;
});

resolver.define('runSweepNow', async ({ context }) => {
  // Same pattern as seedDemo: the sweep writes comments as the app on every case, so admins only.
  if (!(await isJiraAdmin(context.accountId))) throw new Error('Only a Jira administrator can run the daily check');
  return runSweep();
});

export const handler = resolver.getDefinitions();

// ---------------------------------------------------------------------------
// Scheduled trigger
// ---------------------------------------------------------------------------
export const sweep = async () => {
  const result = await runSweep();
  console.log(`CaseClock sweep: ${JSON.stringify(result)}`);
};

// ---------------------------------------------------------------------------
// Rovo / MCP actions. Inputs arrive as properties of the payload.
// Jira permissions are enforced for the calling user's accountId, which comes from
// the invocation context (never from the AI-supplied inputs).
// ---------------------------------------------------------------------------
function callerAccountId(payload, context) {
  const id = context?.principal?.accountId || payload?.context?.accountId || context?.accountId;
  if (!id) {
    console.error(`No caller accountId. payload keys: ${Object.keys(payload || {})}; context keys: ${Object.keys(context || {})}`);
    throw new Error('Could not identify the user calling this action');
  }
  return id;
}

export async function listAtRiskCases(payload, context) {
  const accountId = callerAccountId(payload, context);
  const minRisk = String(payload?.minRisk || 'amber').toLowerCase();
  const allowed = minRisk === 'red' ? ['red'] : minRisk === 'green' ? ['red', 'amber', 'green'] : ['red', 'amber'];
  const rows = (await buildCaseRows(accountId)).filter((r) => allowed.includes(r.risk));
  return {
    today: todayIso(),
    count: rows.length,
    cases: rows.map((r) => ({
      issueKey: r.key,
      client: r.summary,
      route: r.routeName,
      risk: r.risk.toUpperCase(),
      nextDeadline: r.nextDeadline ? `${r.nextDeadline.message}` : null,
      problems: r.problems.map((p) => `[${p.severity.toUpperCase()}] ${p.message}`),
      caseworker: r.assignee?.name || 'Unassigned',
    })),
  };
}

export async function getCaseStatus(payload, context) {
  const issue = await issueByKey(String(payload.issueKey || '').trim().toUpperCase(), callerAccountId(payload, context));
  const data = await getCase(issue.id);
  if (!data) return { issueKey: issue.key, message: 'CaseClock has not been set up on this case yet.' };
  const ev = evaluateCase(data);
  return {
    issueKey: issue.key,
    client: issue.summary,
    route: ROUTES[data.route],
    risk: ev.risk.toUpperCase(),
    problems: ev.findings.filter((f) => f.severity !== 'info').map((f) => `[${f.severity.toUpperCase()}] ${f.message}`),
    deadlines: ev.deadlines.map((d) => d.message),
    missingDocuments: ev.missingDocuments,
    awaitingVerification: ev.unverifiedDocuments,
    awaitingClientSince: data.awaitingClientSince || null,
    note: 'Deadlines are calculated by CaseClock rules; legal judgement remains with the caseworker.',
  };
}

export async function logClientChaser(payload, context) {
  const accountId = callerAccountId(payload, context);
  const issue = await issueByKey(String(payload.issueKey || '').trim().toUpperCase(), accountId);
  if (!(await canEdit(accountId, issue.id))) return { ok: false, message: 'You do not have permission to edit this case.' };
  const data = await getCase(issue.id);
  if (!data) return { ok: false, message: 'CaseClock has not been set up on this case yet.' };
  const message = String(payload.message || '').slice(0, 4000);
  await addComment(issue.id, 'Client chaser sent (logged via CaseClock Case Clerk)', message ? [message] : []);
  if (!data.awaitingClientSince) await saveCase(issue.id, { ...data, awaitingClientSince: todayIso() });
  return { ok: true, issueKey: issue.key, message: 'Chaser logged on the case and client reply clock started.' };
}
