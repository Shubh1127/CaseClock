/**
 * Case panel: shown on each Jira issue (an immigration case).
 * View: risk level, problems, deadlines, document checklist.
 * Edit: case details form (in a modal) and per-document status.
 *
 * All rule logic runs in the backend (src/rules.js); this file only displays results.
 */
import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Button, DatePicker, DynamicTable, Em, Heading, Inline, Label, Lozenge, Modal, ModalBody, ModalFooter,
  ModalHeader, ModalTitle, ModalTransition, SectionMessage, Select, Spinner, Stack, Strong, Text, Textfield, Toggle,
} from '@forge/react';
import { invoke } from '@forge/bridge';

// ---------------------------------------------------------------------------
// Form definition: [field, label, type, options?]. Types: date | number | bool | tri | select
// "tri" = Yes / No / Not yet confirmed (unconfirmed is different from "No").
// ---------------------------------------------------------------------------
const COMMON_FIELDS = [
  ['plannedApplicationDate', 'Planned application date', 'date'],
  ['submittedOn', 'Application submitted on', 'date'],
  ['applicantDob', 'Applicant date of birth', 'date'],
  ['passportExpiry', 'Passport expiry date', 'date'],
  ['insideUk', 'Applying from inside the UK', 'bool'],
  ['currentVisaExpiry', 'Current visa expiry (if in the UK)', 'date'],
  ['tbRequired', 'TB certificate required', 'bool'],
  ['tbIssued', 'TB certificate issued on', 'date'],
  ['englishExempt', 'Exempt from English language requirement', 'bool'],
  ['englishVerified', 'English evidence verified by caseworker', 'bool'],
  ['awaitingClientSince', 'Waiting for client reply since', 'date'],
];

const ROUTE_FIELDS = {
  SKILLED_WORKER: [
    ['cosIssued', 'Certificate of Sponsorship issued on', 'date'],
    ['jobStart', 'Job start date', 'date'],
    ['sponsorApproved', 'Employer is a licensed sponsor', 'tri'],
    ['occupationEligible', 'Occupation code is eligible', 'tri'],
    ['salary', 'Annual salary (£)', 'number'],
    ['goingRate', 'Occupation going rate (£)', 'number'],
    ['alternativeSalaryOption', 'Another salary option applies (verified)', 'bool'],
    ['salaryVerified', 'Salary and occupation code verified', 'bool'],
    ['maintenanceRequired', 'Personal maintenance funds required', 'bool'],
    ['hasDependants', 'Dependants are applying', 'bool'],
  ],
  PARTNER: [
    ['relationshipType', 'Relationship', 'select', [['MARRIED', 'Married / civil partnership'], ['UNMARRIED', 'Unmarried partner'], ['FIANCE', 'Fiancé(e) / proposed civil partner']]],
    ['partnerDob', 'Partner date of birth', 'date'],
    ['relationshipStart', 'Relationship start date', 'date'],
    ['arrivalDate', 'Arrival in UK (fiancé route)', 'date'],
    ['plannedMarriageDate', 'Planned wedding date', 'date'],
    ['marriedOn', 'Married on', 'date'],
    ['income', 'Annual income for financial requirement (£)', 'number'],
    ['financialExceptionApplies', 'Financial exception / transitional rule applies (verified)', 'bool'],
    ['previouslyMarried', 'Previously married', 'bool'],
    ['needsTranslations', 'Documents need certified translation', 'bool'],
  ],
  STUDENT: [
    ['fundingType', 'How the student is funded', 'select', [['BANK', 'Own / sponsor money in the bank'], ['LOAN', 'Student loan (manual check: no verified rules)'], ['MIXED', 'Bank and loan (manual check: no verified rules)']]],
    ['fundsCheckedManually', 'Loan / mixed funding checked by a caseworker', 'bool'],
    ['courseStart', 'Course start date', 'date'],
    ['studyInLondon', 'Studying in London', 'bool'],
    ['courseMonths', 'Course length (months)', 'number'],
    ['tuitionUnpaid', 'Unpaid tuition shown on CAS (£)', 'number'],
    ['fundsHeld', 'Funds held (£)', 'number'],
    ['fundsHeldFrom', 'Funds held since', 'date'],
    ['bankStatementDate', 'Bank statement closing date', 'date'],
    ['studentLoanLetterDate', 'Student loan letter date', 'date'],
    ['atasRequired', 'ATAS certificate required', 'bool'],
    ['financialSponsor', 'Has a financial sponsor', 'bool'],
  ],
};

const DOC_OPTIONS = [
  { label: '❌ Missing', value: 'missing' },
  { label: '📥 Received', value: 'received' },
  { label: '✅ Verified', value: 'verified' },
];
const TRI_OPTIONS = [
  { label: 'Not yet confirmed', value: '' },
  { label: 'Yes', value: 'yes' },
  { label: 'No', value: 'no' },
];

const RISK_LOZENGE = {
  red: <Lozenge appearance="removed" isBold>Red risk</Lozenge>,
  amber: <Lozenge appearance="moved" isBold>Amber risk</Lozenge>,
  green: <Lozenge appearance="success" isBold>Green</Lozenge>,
};
const SEVERITY_LOZENGE = {
  red: <Lozenge appearance="removed">Red</Lozenge>,
  amber: <Lozenge appearance="moved">Amber</Lozenge>,
  info: <Lozenge appearance="default">OK</Lozenge>,
};

// ---------------------------------------------------------------------------
// One form field, chosen by type
// ---------------------------------------------------------------------------
const Field = ({ def, value, onChange }) => {
  const [name, label, type, options] = def;
  const id = `field-${name}`;
  if (type === 'bool') {
    return (
      <Inline space="space.100" alignBlock="center">
        <Toggle id={id} isChecked={!!value} onChange={() => onChange(!value)} />
        <Label labelFor={id}>{label}</Label>
      </Inline>
    );
  }
  let input;
  if (type === 'date') {
    input = <DatePicker id={id} value={value || ''} onChange={(v) => onChange(v || null)} dateFormat="DD/MM/YYYY" placeholder="DD/MM/YYYY" />;
  } else if (type === 'number') {
    input = <Textfield id={id} type="number" value={value ?? ''} onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))} />;
  } else if (type === 'tri') {
    const v = value === true ? 'yes' : value === false ? 'no' : '';
    input = <Select inputId={id} options={TRI_OPTIONS} value={TRI_OPTIONS.find((o) => o.value === v)}
      onChange={(o) => onChange(o.value === 'yes' ? true : o.value === 'no' ? false : null)} />;
  } else {
    const opts = options.map(([value, label]) => ({ value, label }));
    input = <Select inputId={id} options={opts} value={opts.find((o) => o.value === value)} onChange={(o) => onChange(o.value)} />;
  }
  return (
    <Stack space="space.050">
      <Label labelFor={id}>{label}</Label>
      {input}
    </Stack>
  );
};

// ---------------------------------------------------------------------------
// Main panel
// ---------------------------------------------------------------------------
const App = () => {
  const [view, setView] = useState(null); // response of getCaseView
  const [error, setError] = useState(null);
  const [draft, setDraft] = useState(null); // case being edited in the modal (null = modal closed)
  const [newRoute, setNewRoute] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = () => invoke('getCaseView').then(setView).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  const save = async (data) => {
    setSaving(true);
    setError(null);
    try {
      const res = await invoke('saveCase', { data });
      setView({ ...view, case: res.case, evaluation: res.evaluation });
      setDraft(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  if (error && !view) return <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>;
  if (!view) return <Spinner label="Loading case" />;

  const routeOptions = Object.entries(view.routes).map(([value, label]) => ({ value, label }));

  // ---- Case not set up yet ----
  if (!view.case) {
    return (
      <Stack space="space.200">
        <Text>CaseClock is not tracking this case yet. Choose the visa route to start.</Text>
        {view.canEdit ? (
          <>
            <Select inputId="route" options={routeOptions} placeholder="Visa route" onChange={(o) => setNewRoute(o.value)} />
            <Button appearance="primary" isDisabled={!newRoute || saving} onClick={() => setDraft({ route: newRoute, docs: {} })}>
              Set up case
            </Button>
          </>
        ) : (
          <Text>You need edit permission on this issue to set it up.</Text>
        )}
        {draft && <EditModal draft={draft} setDraft={setDraft} save={save} saving={saving} error={error} routes={view.routes} />}
      </Stack>
    );
  }

  const { case: c, evaluation: ev } = view;
  const problems = ev.findings.filter((f) => f.severity !== 'info');

  const setDocStatus = (docId, status) => save({ ...c, docs: { ...c.docs, [docId]: status } });

  return (
    <Stack space="space.200">
      <Inline space="space.100" alignBlock="center" shouldWrap>
        {RISK_LOZENGE[ev.risk]}
        <Text>{view.routes[c.route]}</Text>
        {ev.nextDeadline && <Text>· Next: <Strong>{ev.nextDeadline.due}</Strong></Text>}
      </Inline>

      {error && <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>}

      {problems.length ? (
        <SectionMessage appearance={ev.risk === 'red' ? 'error' : 'warning'} title={`${problems.length} issue(s) need attention`}>
          <Stack space="space.050">
            {problems.map((f, i) => (
              <Inline key={i} space="space.100" alignBlock="start">{SEVERITY_LOZENGE[f.severity]}<Text>{f.message} <Em>({f.category})</Em></Text></Inline>
            ))}
          </Stack>
        </SectionMessage>
      ) : (
        <SectionMessage appearance="success"><Text>All checks passed. Deadlines are being monitored daily.</Text></SectionMessage>
      )}

      <Heading size="small">Deadlines</Heading>
      {ev.deadlines.length ? (
        <DynamicTable
          head={{ cells: [{ key: 'due', content: 'Date' }, { key: 'what', content: 'What' }, { key: 'type', content: 'Type' }, { key: 'sev', content: 'Status' }] }}
          rows={ev.deadlines.map((d, i) => ({
            key: `d${i}`,
            cells: [
              { key: 'due', content: d.due },
              { key: 'what', content: d.message },
              { key: 'type', content: d.earliest ? 'Earliest date' : d.category },
              { key: 'sev', content: SEVERITY_LOZENGE[d.severity] },
            ],
          }))}
        />
      ) : (
        <Text>No dated deadlines yet: add key dates in case details.</Text>
      )}

      <Heading size="small">Documents</Heading>
      <DynamicTable
        head={{ cells: [{ key: 'doc', content: 'Document' }, { key: 'status', content: 'Status' }] }}
        rows={ev.documents.map((d) => ({
          key: d.id,
          cells: [
            { key: 'doc', content: <Text>{d.label}{d.critical ? ' *' : ''}</Text> },
            {
              key: 'status',
              content: view.canEdit ? (
                <Select inputId={`doc-${d.id}`} options={DOC_OPTIONS} value={DOC_OPTIONS.find((o) => o.value === d.status)}
                  isDisabled={saving} onChange={(o) => setDocStatus(d.id, o.value)} />
              ) : (
                <Text>{DOC_OPTIONS.find((o) => o.value === d.status).label}</Text>
              ),
            },
          ],
        }))}
      />
      <Text size="small">* Critical: missing makes the case red. "Received" means staff still need to check it.</Text>

      {view.canEdit && <Button onClick={() => setDraft({ ...c })}>Edit case details</Button>}
      <Text size="small">Deadline rules are based on GOV.UK sources and have not yet been independently verified (see Command Centre → Rules). Not legal advice: caseworkers confirm judgement items.</Text>

      {draft && <EditModal draft={draft} setDraft={setDraft} save={save} saving={saving} error={error} routes={view.routes} />}
    </Stack>
  );
};

const EditModal = ({ draft, setDraft, save, saving, error, routes }) => {
  const fields = [...(ROUTE_FIELDS[draft.route] || []), ...COMMON_FIELDS];
  const update = (name, value) => setDraft({ ...draft, [name]: value });
  return (
    <ModalTransition>
      <Modal onClose={() => setDraft(null)} width="large">
        <ModalHeader><ModalTitle>Case details: {routes[draft.route]}</ModalTitle></ModalHeader>
        <ModalBody>
          <Stack space="space.150">
            {error && <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>}
            {fields.map((def) => <Field key={def[0]} def={def} value={draft[def[0]]} onChange={(v) => update(def[0], v)} />)}
          </Stack>
        </ModalBody>
        <ModalFooter>
          <Button appearance="subtle" onClick={() => setDraft(null)}>Cancel</Button>
          <Button appearance="primary" isDisabled={saving} onClick={() => save(draft)}>{saving ? 'Saving…' : 'Save'}</Button>
        </ModalFooter>
      </Modal>
    </ModalTransition>
  );
};

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
