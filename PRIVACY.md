# CaseClock privacy policy

Last updated: 16 December 2026

CaseClock is a Forge app for Jira that tracks deadlines, evidence and risk on UK immigration cases. This policy explains what data the app handles and where it goes.

## What CaseClock stores

For each Jira issue a caseworker sets up as a case, CaseClock stores:

- the visa route and case details entered by staff, such as application dates, applicant date of birth, passport and visa expiry dates, Certificate of Sponsorship dates, salary figures, relationship type and Student funding type;
- the status of each required document (missing, received or verified);
- records written by the daily check: the last risk level, the date of the last check, and which deadline reminders have already been sent (rule ID, deadline date, reminder window and the date sent), so the same reminder is never sent twice. Records for deadlines that no longer apply are removed automatically.

CaseClock also keeps a history of its last 30 daily checks, for auditing: when each check ran, what started it (scheduled, manual or demo), how many cases were checked, closed or not found, how many reminders, escalations and comments it made, how long it took, and the Jira issue IDs of any cases it could not check. This history contains no personal data, and older entries are deleted automatically.

CaseClock does not store client names, contact details or documents. Names stay in your Jira issues, under your existing Jira permissions.

## Where the data lives

All data is stored in Atlassian's Forge hosted storage, inside your Atlassian cloud site. CaseClock runs entirely on Atlassian infrastructure ("Runs on Atlassian"). It makes **no calls to external servers** and sends no data to the developer or to any third party.

## Reminders and comments

The daily check adds a comment to an active Jira case when a deadline is approaching (30, 14, 7, 3 and 1 days before, a firm-policy setting), when a deadline is overdue, or when the case's risk level changes. The comment @mentions the assigned caseworker, so Jira can notify them under your site's notification settings. It contains the issue key, the deadline, the days remaining and the reason. Cases whose Jira issue is closed (Done) are not checked.

CaseClock never emails or contacts clients. Client chasers drafted with the Rovo agent are sent by a person, and CaseClock only records that one was sent.

## Teamwork Graph

The Caseworkers tab reads, through Atlassian Teamwork Graph, which Jira work items are assigned to each caseworker, and shows a count. It runs as the signed-in user, so it only sees work that user can already see. CaseClock does not store these results.

## Who can see it

CaseClock checks Jira permissions on every request. A user sees a case only if they can browse that Jira issue, and can change it only if they can edit that issue. The Rovo agent and MCP tools apply the same checks for the person using them.

## AI features

The optional Rovo agent and MCP tools read the results CaseClock has already calculated. CaseClock itself uses no AI model. Deadlines and risk levels come from fixed rules, each linked to its GOV.UK source or marked as firm policy. The rules have not yet been independently verified against those sources; the Rules tab shows each rule's verification status.

## Retention and deletion

Data stays in your site until you delete it or uninstall the app. When the app is uninstalled, Atlassian deletes its stored data in line with Forge's data retention policy. Comments CaseClock has added to Jira issues remain part of those issues until you delete them.

## Not legal advice

CaseClock is a workflow tool. Its calculations support, and do not replace, a qualified caseworker's judgement.

## Contact

Questions or data requests: open an issue at https://github.com/Shubh1127/CaseClock/issues
