// SEC-025. Each action uses the current profile. Checks and notes stay in the active form.
const time=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Johannesburg',hour:'2-digit',minute:'2-digit'});
const confirmation={outgoing:'Outgoing acknowledgment recorded.',incoming:'Incoming acknowledgment recorded. Handover closed.',
  replace:'Incoming reviewer replaced. Their acknowledgment is still required.',
  unavailable:'Absence recorded. The handover is still incomplete.'};

export function mountHandover(root,initial,actor,tools) {
  const {escapeText:esc,briefingList,occurrenceItem,badge,snapshotDate,siteName,submit,switchUser,reload}=tools;
  const {people}=initial,supervisor=actor.role==='supervisor',relief=actor.role==='relief';
  const label=id=>esc(people.find(p=>p.id===id)?.label??'Unavailable');
  const stamp=event=>label(event.actor)+' · '+snapshotDate.format(new Date(event.at))+' SAST';
  const options=rows=>rows.map(p=>`<option value="${esc(p.id)}">${esc(p.label)}</option>`).join('');
  const replacement=r=>r.changes.at(-1)?.target??r.outgoing.target;
  const message=note=>note?`<p class="briefing-message">${esc(note)}</p>`:'';
  const post=a=>a?`${esc(a.post)} · ${time.format(a.start)} – ${time.format(a.end)} SAST · ${esc(a.guard)} · Roster v${a.number}`:
    'No active published assignment. Check the shift schedule.';
  root.className='ho';
  let model=initial;

  function history() {
    const {records,delays,digest}=model;
    const events=records.map(r=>[r.outgoing.version,`<details>
      <summary>Handover ${r.number} · ${r.incoming?'Closed':r===records.at(-1) && r.outgoing.digest===digest?'Awaiting incoming':'Superseded'} · ${r.items.length} items</summary>
      <p class="meta">${post(r.assignment)}</p><p>Outgoing · ${stamp(r.outgoing)} → ${label(r.outgoing.target)}</p>
      ${r.changes.map(c=>`<p>${label(c.previous)} replaced by ${label(c.target)} · ${stamp(c)} · ${esc(c.reason)}</p>`).join('')}
      ${r.incoming?`<p>Incoming · ${stamp(r.incoming)}</p>`:''}
      ${briefingList(r.items,r.note,!relief)}</details>`]);
    for(const d of delays) events.push([d.version,`<details><summary>Outgoing unavailable · ${label(d.target)}</summary>
      <p>Reported by ${stamp(d)}</p><p>${esc(d.reason)}</p></details>`]);
    return events.length?`<section class="panel briefing"><div class="panel-head"><h2>Handover history</h2></div>
      ${events.sort(([a],[b])=>b-a).map(([,html])=>html).join('')}</section>`:'';
  }

  function itemRow(item,i,editable) {
    const name=item.history?'Occurrence book':item.name;
    const linked=item.source?.startsWith('INC-')?' · Linked to '+esc(item.source):'';
    return `<li class="ho-item ${item.sos?'ho-critical':''}"><div>
      <label>${editable?`<input type="checkbox" name="item" value="${i}" form="ho-sign">`:''}
        <span><strong>${esc(item.id)} · ${esc(name)}</strong><small>${esc(item.state)}${item.assignee?' · '+esc(item.assignee):''}${linked}</small>
          ${item.response?`<small>${esc(item.response)}</small>`:''}</span>
      </label>${item.priority?badge(item.priority,['High','Critical'].includes(item.priority)?'high':'warn'):''}</div>
      ${item.history?`<ul class="briefing-list">${occurrenceItem(item,!relief)}</ul>`:''}
      ${item.sos?'<p>Review this open SOS separately. Signing leaves the drill and alert active.</p>':''}</li>`;
  }

  function draw(notice='',next=false) {
    const {assignment,records,items,digest,delays,version}=model;
    const last=records.at(-1),changed=last && last.outgoing.digest!==digest;
    const delayed=delays.at(-1)?.version===version;
    const pending=last && !last.incoming && !changed;
    const closed=last?.incoming && !changed && !delayed && !next;
    const recipient=pending && replacement(last);
    const signing=!closed && assignment && (pending?actor.id===recipient:!relief);
    const step=pending?'incoming':'outgoing';
    const sos=items.filter(i=>i.sos);
    const targets=people.filter(p=>p.id!==(pending?last.outgoing.actor:actor.id) && p.id!==recipient);
    const stage=(title,ack,detail)=>`<div class="briefing-stage ${ack?'signed':''}"><i>${ack?'✓':title==='Outgoing'?1:2}</i>
      <div><strong>${title}</strong><p class="meta">${ack?stamp(ack):detail}</p></div></div>`;
    const status=closed?'Closed':delayed?'Outgoing unavailable':pending?'Awaiting incoming':changed?'Review updated items':'Awaiting outgoing';
    const active=pending || closed;
    const exception=supervisor && !closed && (pending || !delayed);
    root.innerHTML=`<section class="panel briefing ho-brief"><div class="panel-head">
      <h2>${esc(siteName)} briefing</h2>${badge(status,closed?'':'warn')}</div>
      <div class="briefing-body"><p>${post(assignment)}</p>
        <div class="briefing-progress">${stage('Outgoing',active && last.outgoing,'Review and sign the checklist')}
          ${stage('Incoming',closed && last.incoming,pending?label(recipient)+' · acknowledgment required':'A different staff member must accept')}</div>
        ${changed?'<p class="ho-warning">Open items or roster changed. Review again before transfer. Earlier receipts remain in history.</p>':''}
        ${delayed?`<p class="ho-warning">${label(delays.at(-1).target)} unavailable · ${esc(delays.at(-1).reason)}. An outgoing signature is still required.</p>`:''}
        ${sos.length?'<p class="ho-warning">Open SOS · Both reviewers must explicitly confirm the SOS items. <a href="#sos">Open SOS drill →</a></p>':''}
        <p role="status" tabindex="-1" class="ho-notice">${esc(notice)}</p>
      </div></section>
      <div class="ho-grid"><section class="panel briefing"><div class="panel-head"><h2>${closed?'Transferred items':'Handover checklist'}</h2>
        <span class="meta" data-count>${items.length} open</span></div>
        ${signing?'<progress aria-label="Checklist progress"></progress>':''}
        <ul class="ho-list">${items.map((row,i)=>itemRow(row,i,signing)).join('')}</ul>
        ${items.length?'':'<p class="empty-list">No open items to transfer.</p>'}
        <p class="book-foot">Acknowledgment keeps the original items open. ${relief?'':'<a class="case-link" href="#occurrence-book">Open book →</a>'}</p>
      </section><aside><section class="panel ho-card">
      <h2>${closed?'Handover complete':pending?'Incoming review':'Outgoing review'}</h2>
      ${active?`<p>Note from ${label(last.outgoing.actor)}</p>${message(last.note)||'<p class="meta">No note provided.</p>'}`:''}
      ${signing?`<form id="ho-sign" data-step="${step}">
        ${pending?'':`<label>Incoming reviewer<select name="target" required><option value="">Choose staff member</option>${options(targets)}</select></label>
          <label>Briefing note (optional)<textarea name="note" maxlength="500" rows="3" placeholder="What needs attention next?"></textarea></label>`}
        ${sos.length?'<label class="ho-check ho-warning"><input type="checkbox" name="sos" required>I have reviewed the open SOS items and understand they remain active.</label>':''}
        <label class="ho-check"><input type="checkbox" name="reviewed" required>I have reviewed this handover as ${label(actor.id)}.</label>
        <div class="meta" aria-live="polite" data-ready></div>
        <button class="primary-action" disabled>Acknowledge ${step}</button>
      </form>`:closed?`<p>Both acknowledgments are recorded.</p>${relief?'':'<button class="filter" data-next>Start next handover</button>'}`:
        pending?`<p>${label(recipient)} must review and accept this handover.</p>
          <button class="primary-action" data-switch>Switch to ${label(recipient)}</button>`:
        '<p>Choose an outgoing guard or supervisor with a current site assignment.</p>'}
      ${exception?`<details><summary>${pending?'Replace incoming reviewer':'Outgoing guard unavailable'}</summary>
        <form data-step="${pending?'replace':'unavailable'}">
        ${pending?`<label>Replacement<select name="target" required>${options(targets)}</select></label>`:
          `<p>Report ${label(people.find(p=>p.role==='guard').id)} unavailable. This records the delay without signing for them.</p>`}
        <label>Reason<input name="reason" maxlength="180" required pattern=".*\\S.*"></label>
        <button class="filter">${pending?'Confirm replacement':'Record delay'}</button></form></details>`:''}
      <p role="alert"></p></section><p class="meta ho-hint">Demo profiles · ${tools.persistent?'Signatures and notes are saved in MariaDB. Changes to the checklist require a fresh review.':'Signatures and notes last until the local preview restarts.'}</p></aside></div>
      ${history()}`;
    const form=root.querySelector('#ho-sign');
    if(form) {
      const update=()=>{
        const count=root.querySelectorAll('[name=item]:checked').length;
        const progress=root.querySelector('progress');
        progress.max=items.length||1;
        progress.value=items.length?count:1;
        root.querySelector('[data-count]').textContent=`${count} of ${items.length} reviewed`;
        const remaining=items.length-count;
        const hint=remaining?'Review '+remaining+' more checklist item'+(remaining===1?'':'s')+'.':
          form.elements.target && !form.elements.target.value?'Choose an incoming reviewer.':
          form.elements.sos && !form.elements.sos.checked?'Confirm the open SOS items.':
          !form.elements.reviewed.checked?'Confirm your review.':'';
        root.querySelector('[data-ready]').textContent=hint || 'Ready to acknowledge.';
        form.querySelector('button').disabled=Boolean(hint) || !form.checkValidity();
      };
      root.oninput=update;
      update();
    } else root.oninput=null;
    const change=root.querySelector('[data-switch]'),start=root.querySelector('[data-next]');
    if(change) change.onclick=()=>switchUser(recipient);
    if(start) start.onclick=()=>draw('',true);
    for(const f of root.querySelectorAll('form')) f.onsubmit=e=>send(e,f);
    if(notice) root.querySelector('[role=status]').focus();
  }

  let busy=false,previous;
  async function send(event,form) {
    event.preventDefault();
    if(busy || !root.isConnected) return;
    const step=form.dataset.step,fields=new FormData(form);
    const command={shiftId:model.shiftId,site:model.site,version:model.version,digest:model.digest,actor:actor.id,step};
    if(step==='replace' || step==='unavailable') {
      command.reason=fields.get('reason').trim();
      command.target=fields.get('target')??people.find(p=>p.role==='guard').id;
    } else {
      command.reviewed=fields.has('reviewed');
      command.checked=fields.getAll('item').map(index=>model.items[index].id);
      command.sos=fields.has('sos')?model.items.filter(i=>i.sos).map(i=>i.id):[];
      if(step==='outgoing') Object.assign(command,{note:fields.get('note'),target:fields.get('target')});
    }
    const signature=JSON.stringify(command);
    if(previous?.signature!==signature) previous={signature,id:crypto.randomUUID()};
    command.commandId=previous.id;
    busy=true;
    const controls=[...root.querySelectorAll('input,textarea,select,button')].filter(c=>!c.disabled);
    controls.forEach(c=>c.disabled=true);
    const error=root.querySelector('[role=alert]');
    error.textContent='Recording…';
    try {
      const result=await submit(command);
      if(!root.isConnected) return;
      if(result.receipt?.commandId!==command.commandId || result.receipt.actor!==actor.id) throw new Error();
      model=result;
      draw(confirmation[step]);
    } catch(err) {
      if(!root.isConnected) return;
      if(err.status===403) return reload();
      if(err.status===409) {
        error.innerHTML='This briefing changed. <button class="filter">Reload and review</button>';
        error.querySelector('button').onclick=reload;
        return;
      }
      controls.forEach(c=>c.disabled=false);
      error.textContent=err.status===400?'Check the checklist and note.':'Save unconfirmed. Retry unchanged or refresh the shift.';
    } finally {busy=false;}
  }
  draw();
}
