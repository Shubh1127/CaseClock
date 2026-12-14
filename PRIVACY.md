# CaseClock privacy policy

Last updated: 14 December 2026

CaseClock is a Forge app for Jira that tracks deadlines, evidence and risk on UK immigration cases. This policy explains what data the app handles and where it goes.

## What CaseClock stores

For each Jira issue a caseworker sets up as a case, CaseClock stores:

- the visa route and case details entered by staff, such as application dates, applicant date of birth, passport and visa expiry dates, Certificate of Sponsorship dates, salary figures and relationship type;
- the status of each required document (missing, received or verified);
- the last risk level calculated and the date of the last daily check.

CaseClock does not store client names, contact details or documents. Names stay in your Jira issues, under your existing Jira permissions.

## Where the data lives

All data is stored in Atlassian's Forge hosted storage, inside your Atlassian cloud site. CaseClock runs entirely on Atlassian infrastructure ("Runs on Atlassian"). It makes **no calls to external servers** and sends no data to the developer or to any third party.

## Teamwork Graph

The Caseworkers tab reads, through Atlassian Teamwork Graph, which Jira work items are assigned to each caseworker, and shows a count. It runs as the signed-in user, so it only sees work that user can already see. CaseClock does not store these results.

## Who can see it

CaseClock checks Jira permissions on every request. A user sees a case only if they can browse that Jira issue, and can change it only if they can edit that issue. The Rovo agent and MCP tools apply the same checks for the person using them.

## AI features

The optional Rovo agent and MCP tools read the results CaseClock has already calculated. CaseClock itself uses no AI model. Deadlines and risk levels come from fixed rules, each linked to its GOV.UK source.

## Retention and deletion

Data stays in your site until you delete it or uninstall the app. When the app is uninstalled, Atlassian deletes its stored data in line with Forge's data retention policy. Comments CaseClock has added to Jira issues remain part of those issues until you delete them.

## Not legal advice

CaseClock is a workflow tool. Its calculations support, and do not replace, a qualified caseworker's judgement.

## Contact

Questions or data requests: open an issue at https://github.com/Shubh1127/CaseClock/issues
