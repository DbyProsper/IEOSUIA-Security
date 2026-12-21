import assert from 'node:assert/strict';
import {readFileSync,renameSync} from 'node:fs';
import {siteJournal} from './site-journal.mjs';

// Build a second temporary fixture with a valid journal envelope so restart
// must reject the inconsistent business data itself. Keep the first fixture.
export function inconsistentFixture(path,change) {
  const events=readFileSync(path,'utf8').trim().split('\n').map(line=>JSON.parse(line).event);
  const {org,site}=events[0];
  change(events.at(-1));
  renameSync(path,path+'.original');
  const append=siteJournal(path,org,site,()=>{},'fixture');
  for(const event of events) assert.equal(append(event),true);
}
