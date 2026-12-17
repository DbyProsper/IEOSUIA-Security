// SEC-008. SAST service dates are inclusive. Preserve each approved version's original dates.
export const serviceDate=ms=>new Date(ms+7200000).toISOString().slice(0,10);
export const moveDate=(date,days)=>new Date(Date.parse(date+'T00:00:00Z')+days*86400000).toISOString().slice(0,10);
export const baseRates={guardRate:14500,patrolRate:26000};

export function schedule(contract) {
  const sorted=contract.versions.slice().sort((a,b)=>a.from.localeCompare(b.from));
  return sorted.map((v,i)=>{
    const next=sorted[i+1]?.from;
    const until=v.until??contract.until;
    return {...baseRates,...v,until,end:next && next<=until?moveDate(next,-1):until};
  });
}

export function termsOn(contract,date) {
  if(contract.state!=='approved' || date<contract.from || date>contract.until) return;
  const matches=schedule(contract).filter(v=>v.from<=date && date<=v.end);
  if(matches.length===1) return matches[0];
}
