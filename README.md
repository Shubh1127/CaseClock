# CaseClock

**Deadline and evidence guard for UK immigration casework in Jira.**

A missed visa deadline or a stale bank statement can sink an application. CaseClock turns each Jira issue into a tracked case. It calculates every deadline for the visa route from published Home Office rules, checks the evidence, gives the case a Green, Amber or Red risk level, and checks every case daily.

- **Deterministic rules engine:** Skilled Worker, Spouse/Partner (including fiancé) and Student routes. Each rule links to its GOV.UK source, with an effective-from date and a last-verified date. No AI is used to calculate deadlines.
- **Case panel** on every issue: deadlines, problems and a document checklist (Missing, Received or Verified).
- **Command Centre:** every case sorted by urgency, with tabs for *Needs attention*, *Due in 7 days*, *Missing evidence*, *Awaiting client* and *Rules*.
- **Caseworkers tab (Atlassian Teamwork Graph):** red and amber cases per caseworker, next to each person's open Jira work across *all* projects, so a manager can see who has room to take an urgent case.
- **Daily sweep:** comments on a case when its risk level changes.
- **Case Clerk Rovo agent:** "Which cases need attention this week?" It can draft a client chaser and log it, but only after you confirm.
- **MCP tools** for outside AI agents (Claude, Cursor and others), plus an open-source skill in [`skills/caseclock-casework/SKILL.md`](skills/caseclock-casework/SKILL.md).

Runs on Atlassian: no external servers, and all data stays in your site. See [PRIVACY.md](PRIVACY.md).

## Try it in 2 minutes (for judges)

1. Install CaseClock from the installation link on the Devpost page and allow access.
2. In Jira, open **Apps → CaseClock Command Centre**.
3. Click **Load demo cases** (needs a Jira admin). This creates a project, **CCDEMO**, with 7 fictional cases covering every route and risk level.
4. Open a case, for example **CCDEMO-2**. Under the issue title, click the **Apps icon (⬡)** and choose **CaseClock** to open the panel. Change a document to *Verified*, or edit a date, and watch the risk update.
5. Click **Run daily check now**. Cases whose risk changed get a Jira comment.
6. Open the **Caseworkers** tab to see workload from Teamwork Graph. Teamwork Graph scopes are granted by an **org admin** at install.

### Rovo agent (sites with Rovo)

Open Rovo chat, then agent selector → **Browse agents** → find **Case Clerk** → **Enable**. Then try:

- "Which cases need attention this week?"
- "What is the status of CCDEMO-2?"
- "Draft a chaser for my red cases' missing documents". The agent shows the draft and logs it only after you confirm.

### MCP (Claude Code, Cursor and others)

A site admin enables it first: **admin.atlassian.com → Apps → Sites → your site → Connected apps → CaseClock → Tools → Enable tools**. Then, for example in Claude Code:

```bash
claude mcp add --transport http caseclock https://mcp.atlassian.com/forge/7dc49bcf-737e-4e73-b6af-5eaea6cfe574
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

Each rule records its route, rule id, trigger, calculation, deadline type, severity, source URL, effective-from date and last-verified date. Rules that need human judgement (salary options, financial exceptions) stay amber until a caseworker marks them verified.

```bash
npm install
npm test                                   # rules engine checks
forge deploy -e development
forge install --site <your-site>.atlassian.net --product Jira
```

## Disclaimer

CaseClock is a workflow aid, not legal advice. Rules reflect GOV.UK guidance as of the last-verified date shown in the Rules tab. A qualified caseworker remains responsible for every application.
