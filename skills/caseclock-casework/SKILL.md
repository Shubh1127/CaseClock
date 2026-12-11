---
name: caseclock-casework
description: Check UK immigration case deadlines, risk and missing evidence tracked by CaseClock in Jira, and log client chasers. Use when a user asks which immigration cases need attention, about a specific case's deadlines or documents, or to chase a client for documents.
---

# CaseClock casework

CaseClock tracks UK immigration cases (Skilled Worker, Spouse/Partner, Student) as Jira issues and
calculates their deadlines, evidence validity and risk (red / amber / green) from a rules dataset
with GOV.UK sources.

## Tools

- `list-at-risk-cases` (`minRisk`: red | amber | green): the caseload, most urgent first.
- `get-case-status` (`issueKey`): one case's risk, deadlines, problems and documents.
- `log-client-chaser` (`issueKey`, `message`): records a sent chaser and starts the client-reply clock.

## How to work

1. Never calculate deadlines or eligibility yourself. Take them from the tools: they come from a
   maintained rules engine, and legal judgement stays with the caseworker.
2. For "what needs attention", call `list-at-risk-cases`, then list red cases first, then by nearest deadline.
3. To chase a client: call `get-case-status`, draft a polite email in British English listing exactly
   the missing or expiring documents, show it to the user, and call `log-client-chaser` only after they confirm.
4. Drafts to clients request documents and information only. They never give legal advice.
