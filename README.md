# CaseClock

**Deadline and evidence guard for UK immigration casework in Jira.**

A missed visa deadline or a stale bank statement can sink an application. CaseClock turns each Jira issue into a tracked case. It calculates each deadline for the visa route from a rules dataset based on published Home Office guidance, checks the evidence, gives the case a Green, Amber or Red risk level, and checks every active case daily.

- **Deterministic rules engine:** Skilled Worker, Spouse/Partner (including fiancé) and Student routes. Each legal rule links to the GOV.UK page it is based on and has an effective-from date. No AI is used to calculate deadlines. **All 18 legal rules are currently marked Unverified** (see [Rule verification](#rule-verification)).
- **Case panel** on every issue: deadlines, problems and a document checklist (Missing, Received or Verified).
- **Command Centre:** every case sorted by urgency, with tabs for *Needs attention*, *Due in 7 days*, *Missing evidence*, *Awaiting client* and *Rules*.
- **Caseworkers tab (Atlassian Teamwork Graph):** red and amber cases per caseworker, next to each person's open Jira work across *all* projects, so a manager can see who has room to take an urgent case.
- **Daily sweep** of every active case (closed/Done cases are skipped). It adds one comment per case that @mentions the assigned caseworker, for:
  - **deadline reminders** 30, 14, 7, 3 and 1 day(s) before each deadline (firm policy, not a legal requirement),
  - **overdue escalation**, once per overdue deadline,
  - **risk-level changes**.

  Each reminder states the case key, the deadline, the days left, the reason and its category. Reminders are never repeated, and stop when the deadline is met or no longer applies. The last 30 runs are recorded and the latest is shown in the Command Centre.
- **Case Clerk Rovo agent:** "Which cases need attention this week?" It can draft a client chaser and log it, but only after you confirm.
- **MCP tools** for outside AI agents (Claude, Cursor and others), plus an open-source skill in [`skills/caseclock-casework/SKILL.md`](skills/caseclock-casework/SKILL.md).

Runs on Atlassian: no external servers, and all data stays in your site. See [PRIVACY.md](PRIVACY.md).

## Try it in 2 minutes (for judges)

1. **[Install CaseClock (installation link)](https://developer.atlassian.com/console/install/dbe00ed4-24bb-46ae-a708-a50deb9052af?signature=AYABeMewo%2Foq1xSYA7qpLPV0nGIAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBcxyQXB9AbrA3%2B2uvgG1qfQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDIaxNcQ7lENBqW5guwIBEIA7hqq9yxS6Tdz9CHWFi2ZL51jXZZCA1lVoukinRWpnRykKJUksh8vfqD8JxNOdr2fIlWv47%2FTvxTLKZa0AB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgEfMTVQJVqFwrLSsv8%2FxXMPAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMDLr5kpt5Azaue0VGAgEQgDtAuNQV8zp2Dqk5uzp9qKOsCeOam3IWVM1ak56xS94MiDK8WZzH8%2BfJvc3V5%2FBrvKnsao4zsGM4fmnmPgAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAQOu%2BIFu1LXoofAEOz%2BJsaYAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAy8GmaEivQoInIj2U8CARCAOzPnwaFDchlCHTVJeYoUOcKWmEx%2BoSOojsnNdVjLWS8gbnBVwO06Dfhj1WUSlF6ARgyxuriBhE9G288GAgAAAAAMAAAQAAAAAAAAAAAAAAAAAEY2THaCnK3lAzfhM8WBhN%2F%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJDgggUzkg%2BsFuzcuJ0GIRCoJhMy2Yujm9qJvk%2B2vGK3udy50sviBSgf7cBgp5dqnkCIDWUhhULySJcIdqZSzr7T6I%3D&product=jira)**, choose your Jira site and allow access.

   This is the judge build: the same code as this repository, registered under its own app ID (`dbe00ed4-…`). Atlassian does not allow installation links for an app that has been submitted to the Marketplace, so the Marketplace listing uses a separate app ID (`7dc49bcf-…`).
2. In Jira, open **Apps → CaseClock Command Centre**.
3. Click **Load demo cases** (needs a Jira admin). This creates a project, **CCDEMO**, with 7 fictional cases covering every route and risk level.
4. Open a case, for example **CCDEMO-2**. Under the issue title, click the **Apps icon (⬡)** and choose **CaseClock** to open the panel. Change a document to *Verified*, or edit a date, and watch the risk update.
5. Click **Run daily check now** (Jira admins only). Cases with a deadline within 30 days, an overdue deadline or a changed risk level get a Jira comment. Click it again: nothing is repeated.
6. Open the **Caseworkers** tab to see workload from Teamwork Graph. Teamwork Graph scopes are granted by an **org admin** at install.

### Rovo agent (sites with Rovo)

Open Rovo chat, then agent selector → **Browse agents** → find **Case Clerk** → **Enable**. Then try:

- "Which cases need attention this week?"
- "What is the status of CCDEMO-2?"
- "Draft a chaser for my red cases' missing documents". The agent shows the draft and logs it only after you confirm.

### MCP (Claude Code, Cursor and others)

A site admin enables it first: **admin.atlassian.com → Apps → Sites → your site → Connected apps → CaseClock → Tools → Enable tools**. Then, for example in Claude Code:

```bash
claude mcp add --transport http caseclock https://mcp.atlassian.com/forge/dbe00ed4-24bb-46ae-a708-a50deb9052af
```

Run `/mcp` to sign in, then ask "Which immigration cases are at risk?". The tools are `list-at-risk-cases`, `get-case-status` and `log-client-chaser`. Every call checks the signed-in user's Jira permissions.

## How it works

| Part | File |
|---|---|
| Rules, deadlines and risk score (pure functions, tested) | `src/rules.js`, `src/rules.test.mjs` |
| Demo cases (relative dates, so they stay realistic) | `src/demo.js` |
| Jira and storage access, permission checks | `src/jira.js` |
| Resolvers, daily sweep, Rovo and MCP actions | `src/index.js` |
| Teamwork Graph workload query (`atlassianUserAssignedJiraWorkItems`) | `src/frontend/main-ui-kit/command-centre.jsx` |
| UI Kit screens | `src/frontend/main-ui-kit/` |

Each rule records its route, rule id, calculation, type, severity, source URL, effective-from date and verification status. Every finding is labelled **Legal deadline**, **Document validity**, **Eligibility check** or **Internal target**, so firm targets are never confused with legal requirements. Rules that need human judgement (salary options, financial exceptions, loan-funded or mixed-funded students) stay amber until a caseworker confirms them. Documents marked *Received* stay amber until someone marks them *Verified*.

### Rule verification

- **All 18 legal rules are currently marked Unverified.** No rule has yet been independently checked by a qualified immigration adviser. The Rules tab shows each rule's status (Unverified, Verified, Outdated or Firm policy) and a warning while any rule is unverified.
- Each legal rule links to the GOV.UK page it is based on. **A source link is not a verification:** it shows where the rule came from, not that the rule or its figures have been validated.
- A rule becomes Verified only when an adviser's check date is recorded in `VERIFIED` in `src/rules.js`. A verification older than 180 days shows as Outdated.
- **Firm policies are kept separate from legal requirements:** the reminder windows (30/14/7/3/1 days), the 180-day review period, the amber threshold and the client-chase thresholds are firm settings. `CLIENT_RESPONSE` is labelled *Firm policy* in the Rules tab.
- No CaseClock rules exist yet for loan-funded or mixed-funded students. Those cases stay amber until a caseworker checks the financial requirement.

```bash
npm install
npm test                                   # rules engine and backend checks
forge deploy -e development
forge install --site <your-site>.atlassian.net --product Jira
```

## Disclaimer

CaseClock is a workflow aid, not legal advice. Its rules are based on GOV.UK guidance but have **not** been independently verified; check each rule's status in the Rules tab. A qualified caseworker remains responsible for every application.
