/**
 * Command Centre: one screen for the whole caseload.
 * Tabs filter the same evaluated case list; the Rules tab shows the rule dataset
 * with sources so every red/amber flag can be traced back to GOV.UK.
 */
import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box, Button, ButtonGroup, DynamicTable, EmptyState, Heading, Inline, Link, Lozenge, SectionMessage,
  Spinner, Stack, Strong, Tab, TabList, TabPanel, Tabs, Text, User, xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';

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
      <DynamicTable
        head={{ cells: ['Rule', 'Type', 'Routes', 'Effective from', 'Source'].map((h) => ({ key: h, content: h })) }}
        rows={data.rules.map((r) => ({
          key: r.id,
          cells: [
            { key: 'Rule', content: <Stack><Strong>{r.id}</Strong><Text size="small">{r.title}</Text></Stack> },
            { key: 'Type', content: r.type },
            { key: 'Routes', content: r.routes.map((x) => data.routes[x]).join(', ') },
            { key: 'Effective from', content: r.effectiveFrom },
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
  const sweep = () => run('sweep', () => invoke('runSweepNow'), (r) => `Daily check done: ${r.checked} cases checked, ${r.commented} risk-change comment(s) added.`);

  if (!data) return message ? <SectionMessage appearance="error"><Text>{message.text}</Text></SectionMessage> : <Spinner label="Loading caseload" />;

  const { rows, totals } = data;
  const attention = rows.filter((r) => r.risk !== 'green');

  return (
    <Stack space="space.300">
      <Inline spread="space-between" alignBlock="center">
        <Stack space="space.050">
          <Heading size="xlarge">CaseClock Command Centre</Heading>
          <Text>Every immigration case, checked against deadline and evidence rules. Updated every time you open this page and daily in the background.</Text>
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
              <Tab>Rules</Tab>
            </TabList>
            <TabPanel><Box xcss={pad}><CaseTable rows={attention} emptyText="Nothing needs attention. 🎉" /></Box></TabPanel>
            <TabPanel><Box xcss={pad}><CaseTable rows={rows.filter((r) => r.dueIn7Days.length)} emptyText="No deadlines in the next 7 days." /></Box></TabPanel>
            <TabPanel><Box xcss={pad}><CaseTable rows={rows.filter((r) => r.missingDocuments.length)} emptyText="No missing evidence." /></Box></TabPanel>
            <TabPanel><Box xcss={pad}><CaseTable rows={rows.filter((r) => r.awaitingClientDays >= 7)} emptyText="No overdue client replies." /></Box></TabPanel>
            <TabPanel><Box xcss={pad}><CaseTable rows={rows} emptyText="No cases." /></Box></TabPanel>
            <TabPanel><Box xcss={pad}><RulesTab /></Box></TabPanel>
          </Tabs>
        </>
      )}
    </Stack>
  );
};

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
