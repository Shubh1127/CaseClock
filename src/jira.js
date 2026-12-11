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
