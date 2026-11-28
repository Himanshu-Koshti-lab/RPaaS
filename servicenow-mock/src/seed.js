'use strict';
// Seed data for the mock instance. Every field value is a string, as in ServiceNow.

const { sysId, now } = require('./util');

function seed() {
  const t = now();
  const base = () => ({ sys_created_on: t, sys_updated_on: t, sys_created_by: 'admin', sys_updated_by: 'admin', sys_mod_count: '0' });

  const users = [
    { user_name: 'admin', name: 'System Administrator', email: 'admin@example.com' },
    { user_name: 'svc_react_integration', name: 'React Integration', email: 'integration@example.com', web_service_access_only: 'true' },
    { user_name: 'abel.tuter', name: 'Abel Tuter', email: 'abel.tuter@example.com' },
    { user_name: 'beth.anglin', name: 'Beth Anglin', email: 'beth.anglin@example.com' },
    { user_name: 'david.loo', name: 'David Loo', email: 'david.loo@example.com' },
  ].map((u) => ({ sys_id: sysId(), active: 'true', ...base(), ...u }));
  const user = (n) => users.find((u) => u.user_name === n).sys_id;

  const groups = [
    { name: 'Service Desk' }, { name: 'Network' }, { name: 'Database' }, { name: 'CAB Approval' },
  ].map((g) => ({ sys_id: sysId(), active: 'true', ...base(), ...g }));
  const group = (n) => groups.find((g) => g.name === n).sys_id;

  const incidents = [
    ['Email server not responding', '1', '1', '2', 'abel.tuter', 'Network', 'software'],
    ['Laptop battery drains quickly', '1', '3', '3', 'david.loo', '', 'hardware'],
    ['VPN disconnects every 10 minutes', '2', '2', '2', 'beth.anglin', 'Network', 'network'],
    ['Cannot access shared drive', '3', '2', '3', 'abel.tuter', 'Service Desk', 'inquiry'],
    ['Database backup job failed', '6', '1', '2', 'david.loo', 'Database', 'database'],
  ].map(([short_description, state, impact, urgency, caller, grp, category], i) => ({
    sys_id: sysId(), ...base(),
    number: `INC00100${String(i + 1).padStart(2, '0')}`,
    short_description, description: `${short_description}. Reported via seed data.`,
    state, impact, urgency, priority: priorityOf(impact, urgency), category,
    caller_id: user(caller), opened_by: user(caller),
    assignment_group: grp ? group(grp) : '', assigned_to: state === '1' ? '' : user('beth.anglin'),
    close_code: state === '6' ? 'Solved (Permanently)' : '', close_notes: state === '6' ? 'Re-ran backup.' : '',
    active: state === '6' || state === '7' || state === '8' ? 'false' : 'true',
  }));

  const changes = [
    ['Upgrade core switch firmware', '-5', '2', 'normal', 'Network'],
    ['Patch database servers', '-1', '2', 'normal', 'Database'],
    ['Rotate TLS certificates', '0', '3', 'standard', 'Service Desk'],
  ].map(([short_description, state, risk, type, grp], i) => ({
    sys_id: sysId(), ...base(),
    number: `CHG00300${String(i + 1).padStart(2, '0')}`,
    short_description, description: short_description, state, risk, type,
    approval: state === '-5' ? 'not requested' : 'requested',
    assignment_group: group(grp), requested_by: user('abel.tuter'),
    start_date: '2026-12-05 22:00:00', end_date: '2026-12-06 02:00:00', active: 'true',
  }));

  const catItems = [
    { name: 'Standard Laptop', short_description: 'Lenovo ThinkPad for general use', price: '1100.00', category: 'Hardware',
      variables: [
        { name: 'os', label: 'Operating system', type: 'select', mandatory: true, choices: ['Windows', 'Linux'] },
        { name: 'justification', label: 'Business justification', type: 'multi_line_text', mandatory: false },
      ] },
    { name: 'New Email Account', short_description: 'Request a mailbox for a new hire', price: '0.00', category: 'Software',
      variables: [
        { name: 'employee_name', label: 'Employee name', type: 'single_line_text', mandatory: true },
        { name: 'start_date', label: 'Start date', type: 'date', mandatory: true },
      ] },
    { name: 'VPN Access', short_description: 'Remote network access', price: '0.00', category: 'Access',
      variables: [{ name: 'duration', label: 'Duration', type: 'select', mandatory: true, choices: ['30 days', '90 days', 'Permanent'] }] },
  ].map((c) => ({ sys_id: sysId(), active: 'true', ...base(), ...c, variables: JSON.stringify(c.variables) }));

  const choices = [];
  const addChoices = (table, element, list) =>
    list.forEach(([value, label], i) => choices.push({ sys_id: sysId(), ...base(), name: table, element, value, label, sequence: String(i), inactive: 'false', language: 'en' }));
  addChoices('incident', 'state', [['1', 'New'], ['2', 'In Progress'], ['3', 'On Hold'], ['6', 'Resolved'], ['7', 'Closed'], ['8', 'Canceled']]);
  for (const t of ['incident', 'change_request']) {
    addChoices(t, 'impact', [['1', '1 - High'], ['2', '2 - Medium'], ['3', '3 - Low']]);
    addChoices(t, 'urgency', [['1', '1 - High'], ['2', '2 - Medium'], ['3', '3 - Low']]);
    addChoices(t, 'priority', [['1', '1 - Critical'], ['2', '2 - High'], ['3', '3 - Moderate'], ['4', '4 - Low'], ['5', '5 - Planning']]);
  }
  addChoices('incident', 'category', [['inquiry', 'Inquiry / Help'], ['software', 'Software'], ['hardware', 'Hardware'], ['network', 'Network'], ['database', 'Database']]);
  addChoices('incident', 'close_code', [['Solved (Work Around)', 'Solved (Work Around)'], ['Solved (Permanently)', 'Solved (Permanently)'], ['Not Solved (Not Reproducible)', 'Not Solved (Not Reproducible)'], ['Closed/Resolved by Caller', 'Closed/Resolved by Caller']]);
  addChoices('change_request', 'state', [['-5', 'New'], ['-4', 'Assess'], ['-3', 'Authorize'], ['-2', 'Scheduled'], ['-1', 'Implement'], ['0', 'Review'], ['3', 'Closed'], ['4', 'Canceled']]);
  addChoices('change_request', 'risk', [['1', 'Very High'], ['2', 'High'], ['3', 'Moderate'], ['4', 'Low']]);
  addChoices('change_request', 'type', [['standard', 'Standard'], ['normal', 'Normal'], ['emergency', 'Emergency']]);
  addChoices('sc_req_item', 'state', [['1', 'Open'], ['2', 'Work in Progress'], ['3', 'Closed Complete'], ['4', 'Closed Incomplete']]);

  return {
    sys_user: users,
    sys_user_group: groups,
    incident: incidents,
    change_request: changes,
    sc_cat_item: catItems,
    sc_request: [],
    sc_req_item: [],
    sys_choice: choices,
    sys_journal_field: [],
    sysapproval_approver: [],
    sys_attachment: [],
    sys_properties: [{ sys_id: sysId(), ...base(), name: 'x_react.webhook_secret', value: '(set via WEBHOOK_SECRET env)' }],
    _counters: { incident: 10005, change_request: 30003, sc_request: 10000, sc_req_item: 10000 },
  };
}

function priorityOf(impact, urgency) {
  const sum = Number(impact) + Number(urgency);
  return String(Math.min(5, Math.max(1, sum - 1)));
}

module.exports = { seed, priorityOf };
