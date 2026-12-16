# CaseClock: Marketplace listing content

Copy each field into the listing form at https://marketplace.atlassian.com/manage/apps/create
(Vendor: CaseClock · Forge app: caseclock · Pricing: Free)

## Images (in this folder)
- Logo: `logo-144.png` (144×144). A larger copy, `logo-512.png`, is for the Developer Space avatar.
- Banner: `banner-1120x548.png`
- Highlight screenshots: `highlight-1.png` … `highlight-3.png` (1840×900), made from your screenshots.

## Name (≤60)
CaseClock: Immigration Deadlines & Evidence

## Tagline (≤130, no ending punctuation)
Never miss a UK immigration deadline. CaseClock works out every deadline, checks evidence and flags risk on each Jira case

## Summary (≤250)
CaseClock turns Jira issues into UK immigration cases. It works out each deadline from published Home Office rules, tracks the evidence, gives every case a Red, Amber or Green risk level, and checks your whole caseload daily.

## More details (≤1000)
Immigration teams lose cases to dates: a visa that expires before the application goes in, a bank statement over 31 days old, a Certificate of Sponsorship used outside its 3-month window. CaseClock checks every case, every day.

- Rules engine for Skilled Worker, Spouse/Partner (including fiancé) and Student routes. Every rule links to its GOV.UK source and shows when it was last verified.
- A case panel on each issue showing deadlines, problems and a document checklist (Missing, Received or Verified).
- A Command Centre that sorts all cases by urgency, with tabs for this week's deadlines, missing evidence and silent clients.
- A Caseworkers view using Atlassian Teamwork Graph that shows who has room to take an urgent case.
- A daily check that comments when a case's risk changes.
- Case Clerk, a Rovo agent, plus MCP tools for other AI assistants. Chasers are logged only after you confirm.

Runs on Atlassian. No AI is used to calculate deadlines. This is not legal advice.

## Highlights (title ≤50 · summary ≤220 · caption ≤220)

1. **Your whole caseload, sorted by risk**
   Summary: The Command Centre puts red cases first and lists the next deadline and what needs attention for each. Tabs show deadlines due this week, missing evidence and clients who haven't replied.
   Caption: Command Centre with red, amber and green cases sorted by urgency.

2. **Every deadline, worked out from the rules**
   Summary: Choose the visa route and enter the key dates. CaseClock calculates each deadline from Home Office rules, each linked to its GOV.UK source, and tracks every document from missing to verified.
   Caption: The CaseClock panel on a Skilled Worker case, with deadlines and an evidence checklist.

3. **Ask Rovo, or your own AI assistant**
   Summary: Ask the Case Clerk Rovo agent which cases need attention, or connect Claude or Cursor through MCP. A chaser is logged on the case only after you confirm it.
   Caption: Case Clerk listing at-risk cases and drafting a client chaser.

## Release summary (≤80)
First release: deadline engine, evidence checks, Command Centre, Rovo and MCP.

## Links
- Privacy policy: https://github.com/Shubh1127/CaseClock/blob/main/PRIVACY.md
- Documentation: https://github.com/Shubh1127/CaseClock#readme
- Support: https://github.com/Shubh1127/CaseClock/issues
- Source code: https://github.com/Shubh1127/CaseClock

## Why each permission (scope) is needed
| Scope | Why |
|---|---|
| read:jira-work | Read the summaries and assignees of case issues, and check that the user can see each issue. |
| write:jira-work | Add risk-change and client-chaser comments, and create the optional demo cases. |
| read:jira-user | Show the caseworker (assignee) of each case and check user permissions. |
| storage:app | Store case details and document statuses in Forge hosted storage. |
| manage:jira-configuration | Create the optional "CaseClock Demo" project when a Jira admin clicks "Load demo cases". |
| read:graph:user:atlassian | Teamwork Graph: identify each caseworker when looking up their assigned work. |
| read:graph:issue:jira | Teamwork Graph: read the Jira work items assigned to each caseworker, to count open work. |

Remote hosts or egress: none. CaseClock calls only Atlassian APIs.

## Privacy & Security tab (expected answers)
- Stores personal data outside Atlassian? **No**. All data is in Forge hosted storage.
- Data residency: Forge hosted storage follows the customer's Atlassian data residency.
- Shares data with third parties? **No**.
- Uses AI or LLMs? CaseClock itself doesn't. The optional Rovo agent runs on Atlassian Rovo.
