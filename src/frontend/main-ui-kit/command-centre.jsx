/**
 * Command Centre: one screen for the whole caseload.
 * Tabs filter the same evaluated case list; the Rules tab shows the rule dataset
 * with sources so every red/amber flag can be traced back to GOV.UK.
 */
import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box, Button, ButtonGroup, DynamicTable, EmptyState, Heading, Inline, Link, Lozenge, SectionMessage,
  Spinner, Stack, Strong, Tab, TabList, TabPanel, Tabs, Text, Tooltip, User, xcss,
} from '@forge/react';
import { invoke, requestTeamworkGraph } from '@forge/bridge';

const RISK = {
  red: <Lozenge appearance="removed" isBold>Red</Lozenge>,
  amber: <Lozenge appearance="moved" isBold>Amber</Lozenge>,
  green: <Lozenge appearance="success" isBold>Green</Lozenge>,
};

const tileStyle = xcss({
  padding: 'space.200',
  borderColor: 'color.border',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderRadius: 'border.radius.200',
  minWidth: '150px',
});

const pad = xcss({ paddingBlock: 'space.200' });

const Tile = ({ label, value, appearance }) => (
  <Box xcss={tileStyle}>
    <Stack space="space.050">
      <Text size="small">{label}</Text>
      <Inline space="space.100" alignBlock="center">
        <Heading size="large">{String(value)}</Heading>
        {appearance && <Lozenge appearance={appearance}>{label.split(' ')[0]}</Lozenge>}
      </Inline>
    </Stack>
  </Box>
);

const CaseTable = ({ rows, emptyText }) =>
  rows.length ? (
    <DynamicTable
      head={{
        cells: [
          { key: 'risk', content: 'Risk' },
          { key: 'case', content: 'Case' },
          { key: 'route', content: 'Route' },
          { key: 'next', content: 'Next deadline' },
          { key: 'problems', content: 'Needs attention' },
          { key: 'owner', content: 'Caseworker' },
        ],
      }}
      rows={rows.map((r) => ({
        key: r.issueId,
        cells: [
          { key: 'risk', content: RISK[r.risk] },
          { key: 'case', content: <Stack><Link href={`/browse/${r.key}`}>{r.key}</Link><Text>{r.summary}</Text></Stack> },
          { key: 'route', content: r.routeName },
          { key: 'next', content: r.nextDeadline ? <Stack><Strong>{r.nextDeadline.due}</Strong><Text size="small">{r.nextDeadline.message}</Text></Stack> : '—' },
          {
            key: 'problems',
            content: r.problems.length ? (
              <Stack space="space.050">
                {r.problems.slice(0, 3).map((p, i) => <Text key={i} size="small">{p.severity === 'red' ? '🔴' : '🟠'} {p.message}</Text>)}
                {r.problems.length > 3 && <Text size="small">+{r.problems.length - 3} more</Text>}
              </Stack>
            ) : '✓ All clear',
          },
          { key: 'owner', content: r.assignee ? <User accountId={r.assignee.accountId} /> : 'Unassigned' },
        ],
      }))}
    />
  ) : (
    <Text>{emptyText}</Text>
  );

/*
 * Teamwork Graph: each caseworker's open Jira work across ALL projects, not just
 * immigration cases, so a manager can see who has room to take on a red case.
 * The query runs in the browser as the signed-in user, so it only counts work items
 * that user is allowed to see.
 */
const ASSIGNED_WORK_QUERY = `query caseclock_assignedWork($userId: ID!, $after: String) {
  atlassianUserAssignedJiraWorkItems(userId: $userId, first: 25, after: $after) {
    edges { node { ... on JiraWorkItem { key resolvedAt } } }
    pageInfo { hasNextPage endCursor }
  }
}`;
const MAX_WORK_PAGES = 4; // 25 per page (the API maximum), so we count up to 100 items

async function openWorkCount(accountId) {
  let after = null;
  let open = 0;
  for (let page = 0; page < MAX_WORK_PAGES; page++) {
    const { data, errors } = await requestTeamworkGraph(ASSIGNED_WORK_QUERY, { userId: `ari:cloud:identity::user/${accountId}`, after });
    const conn = data?.atlassianUserAssignedJiraWorkItems;
    // Teamwork Graph can return errors with HTTP 200, so check the payload, not just the status.
    if (!conn) throw new Error(errors?.[0]?.message || 'Teamwork Graph returned no data');
    open += conn.edges.filter((e) => e?.node && !e.node.resolvedAt).length;
    if (!conn.pageInfo?.hasNextPage) return { open, capped: false };
    after = conn.pageInfo.endCursor;
  }
  return { open, capped: true };
}

const CaseworkersTab = ({ rows }) => {
  // Group the evaluated cases by caseworker (Jira assignee).
  const byPerson = {};
  rows.filter((r) => r.assignee).forEach((r) => {
    if (!byPerson[r.assignee.accountId]) byPerson[r.assignee.accountId] = { ...r.assignee, red: 0, amber: 0, cases: 0 };
    const p = byPerson[r.assignee.accountId];
    p.cases += 1;
    if (r.risk !== 'green') p[r.risk] += 1;
  });
  const people = Object.values(byPerson).sort((a, b) => b.red - a.red || b.amber - a.amber);

  const [work, setWork] = useState({}); // accountId -> { open, capped } or { error }
  useEffect(() => {
    people.forEach((p) => openWorkCount(p.accountId).then(
      (w) => setWork((s) => ({ ...s, [p.accountId]: w })),
      (e) => setWork((s) => ({ ...s, [p.accountId]: { error: e.message } })),
    ));
  }, [rows]);

  const workCell = (w) => {
    if (!w) return <Spinner size="small" />;
    if (w.error) return <Tooltip content={w.error}><Text>Unavailable</Text></Tooltip>;
    return <Text>{w.open}{w.capped ? '+' : ''}</Text>;
  };

  if (!people.length) return <Text>No cases are assigned to anyone yet.</Text>;
  return (
    <Stack space="space.200">
      <SectionMessage appearance="information" title="Who has room for an urgent case?">
        <Text>Open Jira work comes from Atlassian Teamwork Graph. It counts everything assigned to each person across Jira, not just immigration cases.</Text>
      </SectionMessage>
      <DynamicTable
        head={{ cells: ['Caseworker', 'Red cases', 'Amber cases', 'Cases tracked', 'Open Jira work (all projects)'].map((h) => ({ key: h, content: h })) }}
        rows={people.map((p) => ({
          key: p.accountId,
          cells: [
            { key: 'who', content: <User accountId={p.accountId} /> },
            { key: 'red', content: p.red ? <Lozenge appearance="removed" isBold>{String(p.red)}</Lozenge> : '0' },
            { key: 'amber', content: p.amber ? <Lozenge appearance="moved" isBold>{String(p.amber)}</Lozenge> : '0' },
            { key: 'cases', content: String(p.cases) },
            { key: 'work', content: workCell(work[p.accountId]) },
          ],
        }))}
      />
    </Stack>
  );
};

/** "Last daily check" line: when the sweep last ran and what it did (from the stored run history). */
const LastRun = ({ run, closed }) => {
  const hidden = closed ? ` · ${closed} closed case(s) hidden` : '';
  if (!run) return <Text size="small">Daily check has not run yet{hidden}.</Text>;
  return (
    <Text size="small">
      Last daily check: {new Date(run.at).toLocaleString('en-GB')} ({run.trigger}) · {run.checked} checked · {run.reminders} reminder(s) · {run.escalations} escalation(s)
      {run.failures.length ? ` · ⚠️ ${run.failures.length} case(s) failed, see app logs` : ''}{hidden}
    </Text>
  );
};

const VERIFICATION = {
  Verified: 'success', Outdated: 'removed', Unverified: 'moved', 'Firm policy': 'default',
};

const RulesTab = () => {
  const [data, setData] = useState(null);
  useEffect(() => { invoke('getRules').then(setData); }, []);
  if (!data) return <Spinner />;
  return (
    <Stack space="space.200">
      <SectionMessage appearance="information" title={`Rules dataset ${data.config.version}`}>
        <Text>Last verified {data.config.lastVerified}. {data.config.verifiedBy}.</Text>
        <Text>
          Figures in use: Skilled Worker standard salary £{data.config.skilledWorkerStandardSalary.toLocaleString('en-GB')} · Partner minimum income £{data.config.partnerMinIncome.toLocaleString('en-GB')} · Student living costs £{data.config.studentLivingMonthly.LONDON}/month London, £{data.config.studentLivingMonthly.OUTSIDE_LONDON} elsewhere · Amber when a deadline is {data.config.amberDays} days away or less.
        </Text>
      </SectionMessage>
      {data.rules.some((r) => r.status === 'Unverified' || r.status === 'Outdated') && (
        <SectionMessage appearance="warning" title="Some rules are not verified">
          <Text>
            {data.rules.filter((r) => r.status === 'Unverified').length} rule(s) have not been checked by a qualified adviser and {data.rules.filter((r) => r.status === 'Outdated').length} were last verified more than {data.config.ruleReviewDays} days ago. Check them against their GOV.UK source before relying on them.
          </Text>
        </SectionMessage>
      )}
      <DynamicTable
        head={{ cells: ['Rule', 'Type', 'Routes', 'Effective from', 'Verification', 'Source'].map((h) => ({ key: h, content: h })) }}
        rows={data.rules.map((r) => ({
          key: r.id,
          cells: [
            { key: 'Rule', content: <Stack><Strong>{r.id}</Strong><Text size="small">{r.title}</Text></Stack> },
            { key: 'Type', content: r.type },
            { key: 'Routes', content: r.routes.map((x) => data.routes[x]).join(', ') },
            { key: 'Effective from', content: r.effectiveFrom },
            { key: 'Verification', content: <Stack><Lozenge appearance={VERIFICATION[r.status]}>{r.status}</Lozenge>{r.lastVerified && <Text size="small">{r.lastVerified}</Text>}</Stack> },
            { key: 'Source', content: r.source ? <Link href={r.source} openNewTab>GOV.UK</Link> : 'Firm policy' },
          ],
        }))}
      />
    </Stack>
  );
};

const App = () => {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(null); // which button is working
  const [message, setMessage] = useState(null);

  const load = () => invoke('getDashboard').then(setData).catch((e) => setMessage({ appearance: 'error', text: e.message }));
  useEffect(() => { load(); }, []);

  const run = async (name, fn, successText) => {
    setBusy(name);
    setMessage(null);
    try {
      const res = await fn();
      setMessage({ appearance: 'success', text: successText(res) });
      await load();
    } catch (e) {
      setMessage({ appearance: 'error', text: e.message });
    } finally {
      setBusy(null);
    }
  };

  const seed = () => run('seed', () => invoke('seedDemo'), (r) => `Demo loaded: ${r.created} fictional cases in project ${r.projectKey}.`);
  const sweep = () => run('sweep', () => invoke('runSweepNow'), (r) => `Daily check done: ${r.checked} active case(s) checked, ${r.reminders} reminder(s), ${r.escalations} overdue escalation(s), ${r.comments} comment(s).`);

  if (!data) return message ? <SectionMessage appearance="error"><Text>{message.text}</Text></SectionMessage> : <Spinner label="Loading caseload" />;

  const { rows, totals } = data;
  const attention = rows.filter((r) => r.risk !== 'green');

  return (
    <Stack space="space.300">
      <Inline spread="space-between" alignBlock="center">
        <Stack space="space.050">
          <Text>Every immigration case, checked against deadline and evidence rules. Updated every time you open this page and daily in the background.</Text>
          <LastRun run={data.lastRun} closed={data.closed} />
        </Stack>
        <ButtonGroup>
          {!data.demoLoaded && <Button appearance="primary" onClick={seed} isDisabled={!!busy}>{busy === 'seed' ? 'Loading demo…' : 'Load demo cases'}</Button>}
          <Button onClick={sweep} isDisabled={!!busy}>{busy === 'sweep' ? 'Checking…' : 'Run daily check now'}</Button>
          <Button appearance="subtle" onClick={load} isDisabled={!!busy}>Refresh</Button>
        </ButtonGroup>
      </Inline>

      {message && <SectionMessage appearance={message.appearance}><Text>{message.text}</Text></SectionMessage>}

      {!rows.length ? (
        <EmptyState
          header="No cases tracked yet"
          description="Open any Jira issue, click the CaseClock panel and choose a visa route, or load 7 fictional demo cases to explore."
          primaryAction={!data.demoLoaded && <Button appearance="primary" onClick={seed} isDisabled={!!busy}>Load demo cases</Button>}
        />
      ) : (
        <>
          <Inline space="space.200" shouldWrap>
            <Tile label="Red cases" value={totals.red} appearance="removed" />
            <Tile label="Amber cases" value={totals.amber} appearance="moved" />
            <Tile label="Green cases" value={totals.green} appearance="success" />
            <Tile label="Deadline in 7 days" value={totals.dueIn7Days} />
            <Tile label="Missing evidence" value={totals.missingEvidence} />
            <Tile label="Awaiting client" value={totals.awaitingClient} />
          </Inline>

          <Tabs id="command-centre-tabs">
            <TabList>
              <Tab>Needs attention ({attention.length})</Tab>
              <Tab>Due in 7 days ({totals.dueIn7Days})</Tab>
              <Tab>Missing evidence ({totals.missingEvidence})</Tab>
              <Tab>Awaiting client ({totals.awaitingClient})</Tab>
              <Tab>All cases ({rows.length})</Tab>
              <Tab>Caseworkers</Tab>
              <Tab>Rules</Tab>
            </TabList>
            <TabPanel><Box xcss={pad}><CaseTable rows={attention} emptyText="Nothing needs attention. 🎉" /></Box></TabPanel>
            <TabPanel><Box xcss={pad}><CaseTable rows={rows.filter((r) => r.dueIn7Days.length)} emptyText="No deadlines in the next 7 days." /></Box></TabPanel>
            <TabPanel><Box xcss={pad}><CaseTable rows={rows.filter((r) => r.missingDocuments.length)} emptyText="No missing evidence." /></Box></TabPanel>
            <TabPanel><Box xcss={pad}><CaseTable rows={rows.filter((r) => r.awaitingClientDays >= 7)} emptyText="No overdue client replies." /></Box></TabPanel>
            <TabPanel><Box xcss={pad}><CaseTable rows={rows} emptyText="No cases." /></Box></TabPanel>
            <TabPanel><Box xcss={pad}><CaseworkersTab rows={rows} /></Box></TabPanel>
            <TabPanel><Box xcss={pad}><RulesTab /></Box></TabPanel>
          </Tabs>
        </>
      )}
    </Stack>
  );
};

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
