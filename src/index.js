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
function sanitizeCase(data) {
  if (!data || !ROUTES[data.route]) throw new Error('Unknown visa route');
  const clean = { route: data.route, docs: {} };
  for (const [k, v] of Object.entries(data)) {
    if (k === 'route' || k === 'docs' || k.startsWith('last')) continue;
    if (!/^[a-zA-Z]{1,40}$/.test(k)) continue;
    if (v === null || v === '' || v === undefined) continue;
    if (typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v))) clean[k] = v;
    else if (typeof v === 'string' && (ISO_DATE.test(v) || /^[A-Z_]{1,20}$/.test(v))) clean[k] = v;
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
    .sort((a, b) => b.score - a.score || (a.nextDeadline?.due || '9999') .localeCompare(b.nextDeadline?.due || '9999'));
}

const addDaysIso = (s, n) => new Date(Date.parse(`${s}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const daysSince = (s, today) => Math.round((Date.parse(today) - Date.parse(s)) / 86400000);
