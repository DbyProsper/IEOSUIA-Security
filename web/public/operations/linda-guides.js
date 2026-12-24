// Instructions are local, read-only copy. Only the current menu can supply buttons.
const guides = {
  overview:['Check the site summary for gaps or alerts.', 'Look under Work to follow up for items that still need attention.'],
  stream:['Choose the Site you want to monitor.', 'Review Site activity. Use Load older events for earlier updates.'],
  alerts:['Select an alert and check its owner and status.', 'If it’s unassigned and you’re responsible, choose Claim alert.', 'Use Acknowledge alert when available. Check Alert history for confirmation.'],
  responses:['Choose the Alert in the drill.', 'Review its status and Response history. This demo cannot send help.'],
  communications:['Choose a Site and check Site records.', 'Select the conversation or radio log and review the latest entries.'],
  'occurrence-book':['Choose a Site and Shift.', 'Check the existing entries first.', 'For a new note, use Add entry if available and enter fictional details only.'],
  handover:['Review the site briefing and Handover checklist.', 'Use Open book to check unresolved entries.', 'For an outgoing review, select the Incoming reviewer and check your briefing note before signing.'],
  incidents:['Check Assigned site and narrow Cases by status.', 'Select a case to see its progress and assignee.', 'Read Status history for the latest change.'],
  'incidents/new':['Check the site under Report at.', 'Select Category and Severity. Fill in What happened? with fictional details.', 'Review the report before choosing Save incident.'],
  board:['Find the incident in its current status column.', 'Open the case and check its owner and next action.'],
  activity:['Filter by site and choose an Activity type.', 'Find the event and follow its incident link for details.'],
  investigations:['Pick the incident in Queue.', 'Check the investigator and open Actions.', 'If the case needs an owner and you have permission, choose Assign investigator and review the selection.'],
  'follow-ups':['Filter by Owner and Status, such as Overdue.', 'Check the due date and expand Action history for the details.'],
  patrols:['Choose Patrol site and Patrol status.', 'Review the matching rounds and checkpoint progress.'],
  routes:['Choose the Site and Route.', 'Select a Version and check Route preview.', 'Read Checkpoint order from top to bottom.'],
  runs:['Check your published assignment and clock in through Attendance first.', 'When Ready to start appears, choose Start patrol.', 'Follow the checkpoints in order and check Patrol timeline before finishing.'],
  scans:['Confirm you’re clocked in for the patrol.', 'Choose a Scan scenario and check Scan history after the demo scan.'],
  escalations:['Select the missed or late patrol in Escalation inbox.', 'Check Escalation history and the current owner before acknowledging.'],
  qr:['Select Route and checkpoint.', 'Check the credential status and Checkpoint history before making changes.'],
  sites:['Narrow the list using Site status.', 'Open a site to review its contacts and current activity.'],
  posts:['Choose the site from Sites.', 'Select a post and check its code, area and instructions.'],
  zones:['Select a Site and check its effective zone.', 'Use Check location with a demo reading to test the boundary.'],
  maps:['Choose the Site and check Location quality and the reading time.', 'If available, choose Open Google Maps to view the fictional site marker. This shares the map area with Google.'],
  inspections:['Select a Site and filter visits in Register.', 'Open a visit and review its Checklist and any Corrective actions.'],
  visitors:['Select the Authorizing post.', 'Find the visit in Post register and check Access history.'],
  staff:['Choose a guard in Staff directory.', 'Check Employment eligibility and Profile history.'],
  certifications:['Select the Guard in Certification register.', 'Check expiry dates. For eligibility, set Shift date and Shift, then use Check shift.'],
  staffing:['Choose a Site and review Requirements.', 'Check the guard post, skill and minimum in Effective templates.', 'Use Shift schedule to see who covers each post.'],
  schedule:['Choose the Site and open Planner.', 'Use Next week if needed and select the shift’s start date.', 'Check each post’s hours, assigned guards and gaps. Use Published to see the released roster.'],
  swaps:['Find the published shift that needs cover.', 'Check Replacement guard and expand Unavailable guards if shown.', 'Review Request history for the decision.'],
  leave:['Check the Leave calendar and published shifts for the dates.', 'Under Request leave, choose the dates and check for conflicts.', 'Review the request before selecting Submit request.'],
  attendance:['In the guard view, check your current published assignment and start time.', 'Review the simulated GPS notice. Choose Allow for this duty only if you agree.', 'Choose a GPS scenario and use Clock in when available. Check Attendance history.'],
  corrections:['Choose the shift in Exception queue.', 'Compare the original clock evidence with the proposed correction.', 'Review the reason and Correction history before taking action.'],
  timesheets:['Check the week in Weekly timesheet.', 'Open Source records to compare hours with attendance.', 'Check Payroll handoff for the export status and receipt.'],
  vehicles:['Select a Branch and choose a vehicle.', 'Check its maintenance status and Vehicle history.'],
  trips:['Select a Trip and confirm the vehicle and endpoints.', 'Review Telematics and Trip history for recorded updates.'],
  equipment:['Choose a Site and select an item in the register.', 'Check the current holder and Custody history before issuing or returning it.'],
  devices:['Check the current device and Access period.', 'For a new enrollment, choose Enroll this browser if available and review the simulated check.', 'Check Device history for the latest status.'],
  customers:['Choose a company in the customer list.', 'Review its linked sites and Contact directory.'],
  contracts:['Choose the contract and set the service date.', 'Check Approved versions for the applicable terms and service levels.'],
  billing:['Choose a Contract charge.', 'Check Invoice handoff and Charge activity before any demo request.'],
  analytics:['Set Site, From and Through.', 'Choose Generate report when available.', 'Select a day and inspect Source records for the figures.'],
  report:['Choose a Report site.', 'Review the shift summary and check open items for that site.'],
  settings:['Find Analytics preferences or Restricted features.', 'Check the current values and Change history before editing.'],
  subscriptions:['Review the current plan and renewal details.', 'Check Payments & renewals and Activity for past events.'],
  sla:['Check the Trigger and On-call owner in Rule builder.', 'Review Simulation preview and the Dry-run receipt before changing a rule.'],
  notifications:['Under New notification, select SMS or Push.', 'Choose a Template and Recipient. Check Recipient consent.', 'Read Message preview before running a simulation.'],
  outbox:['Find the job in Job monitor.', 'Check Job history and Delivery history before considering a replay.'],
  offline:['Select the event in Device queue.', 'Compare Event details with Server receipts before resolving any conflict.'],
  privacy:['Read the Location use notice.', 'Check the retention period and any available Access & policy history.'],
  readiness:['Review the Release checklist under Readiness checks.', 'Check the Hold reason and Audit evidence index for outstanding items.'],
  portal:['Choose the Contracted site and Reporting week in the portal.', 'Review Contract SLA and Weekly coverage.'],
  site:['Open Contracted site and choose a site you can access.', 'Check Reporting week and wait for the figures to refresh.'],
  week:['Check the Contracted site.', 'Select a Reporting week and review Weekly coverage.'],
  view:['Check Contracted site and Reporting week.', 'Review Contract SLA and Weekly coverage.', 'Select View evidence on a metric to inspect its source.'],
  filter:['Choose an Activity type under Approved activity.', 'Review the matching events. Choose All types to clear the filter.'],
  export:['Check the site and week shown in the report.', 'If you’re authorised, select Download report to save a copy.'],
  platform:['Choose a capability in The platform.', 'Read the example and select another capability to compare.'],
  workflow:['Start with the missed checkpoint example.', 'Follow the stages to see how the team responds.'],
  teams:['Find your role under For teams.', 'Compare its responsibilities with the other shift roles.'],
  faq:['Find your topic under Common questions.', 'Expand the question to read its answer.']
};

const variants = {
  schedule:[
    [/overlap|double.book|clash|conflict|unavailable|same time|already assigned/i,'overlap',
      ['In Planner, choose the site and the date the shift starts.', 'At a post with a vacancy, expand Unavailable guards if shown.', 'Look for Overlapping shift beside the guard. Check Overnight from yesterday for shifts crossing midnight.']],
    [/assign|fill|cover a gap/i,'assign',
      ['In Planner, pick the site and a future draft date.', 'Find a short post and choose someone from Available guards.', 'Check the hours before choosing Assign guard. Review the new coverage count.']],
    [/my shifts?|my roster|my schedule|am i working/i,'mine',
      ['In the guard view, find the latest published shift update.', 'Check its date, site, post and hours. Look for a newer change or withdrawal.']]
  ],
  attendance:[
    [/clock[ -]?out|check out|end (?:my |the )?shift|finish(?:ing)? (?:my |the )?shift/i,'clockOut',
      ['Check Attendance history for your clock-in and any pending sync.', 'For an active shift, review the GPS scenario and choose Clock out when available.', 'Check Attendance history for the clock-out. If the shift has ended, ask your supervisor to review missing events.']],
    [/missing|no assignment|can.t|cannot|disabled|don.t see|not showing/i,'missingClock',
      ['Check the guard view for a current assignment.', 'Compare the site and start time with your published Shift schedule.', 'Check device enrollment. If an assignment is missing, ask your supervisor to review it.']]
  ],
  incidents:[
    [/evidence|custody|attachment/i,'evidence',
      ['Select the incident under Cases.', 'Choose View evidence if your role allows it.', 'Select the item in Evidence gallery and review Chain of custody.']]
  ],
  investigations:[
    [/add (?:an? )?action|follow.up|assign (?:a )?task/i,'addAction',
      ['Select the incident in Queue and check the investigator.', 'If you’re the assigned investigator, choose Add action when available.', 'Review the Action owner and Due date before saving.']]
  ],
  routes:[
    [/add|create|new/i,'newRoute',
      ['Choose a Site and open a route draft or select New route.', 'Use Add checkpoint and enter the label and instructions.', 'Check Checkpoint order against Route preview before saving.']]
  ]
};

export function guideFor(id,query){
  if(!Object.hasOwn(guides,id))return;
  const match=variants[id]?.find(([pattern])=>pattern.test(query));
  return match?{topic:match[1],steps:match[2]}:{topic:id,steps:guides[id]};
}

// Keep all control names and procedural claims in local copy. The model can
// choose a destination but cannot add a second, conflicting set of directions.
export function introduction({topic,steps,highlight},label){
  if(highlight>steps.length)return 'There are only '+steps.length+' steps here. Which one would you like help with?';
  if(topic==='overlap'){
    return [
      'Let’s check for double bookings. Even a few minutes in common count as an overlap.',
      'Use the start date, even if the shift ends the next morning.',
      'A vacancy means the post still needs cover. The list only appears if there’s space and at least one guard is unavailable.',
      'Look for the reason next to the name. Two shifts that meet exactly at the end time don’t overlap.'
    ][highlight];
  }
  if(highlight)return 'I’ve highlighted step '+highlight+' below so you can follow it on '+label+'.';
  const intros={
    clockOut:'Let’s check that your clock-in is recorded before you clock out.',
    missingClock:'Let’s work through what could be hiding the clock button.',
    evidence:'You can trace an attachment back to its case. Here’s where to look.',
    mine:'Look for the notice marked Current under My shifts.',
    assign:'Let’s find someone available for the open post.',
    addAction:'Here’s how to give the next action an owner and a due date.',
    newRoute:'Let’s put the checkpoints in the order the guard will visit them.',
    schedule:'Let’s check the roster together. Here’s where to start.',
    attendance:'You’ll need a current assignment to clock in. Here’s what to check.',
    incidents:'Let’s find the case and check what happened most recently.',
    investigations:'Start with the incident so you can see who’s handling it.',
    'incidents/new':'I’ll walk you through the form. You decide when to save it.',
    view:'Let’s look at your site’s figures for the right week.'
  };
  return intros[topic] || 'Here’s how to get started with '+label+'.';
}
