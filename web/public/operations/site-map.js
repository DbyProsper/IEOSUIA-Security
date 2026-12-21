// Loaded only by the authenticated local operations workspace.
const config=document.querySelector('meta[name="google-site-map"]');
const enabled=config.content==='ready';
const api=document.querySelector('meta[name="operations-api"]').content;

class SiteMap extends HTMLElement {
  connectedCallback(){
    const root=this.shadowRoot??this.attachShadow({mode:'open'});
    root.innerHTML='<style>'+
      ':host{display:block;margin:12px;font:13px/1.5 "Segoe UI",sans-serif;color:#50675c}'+
      'button{border:1px solid #b9d1c6;color:#13553e;border-radius:10px;background:#f3fbf6;font:600 14px "Segoe UI",sans-serif;cursor:pointer;padding:10px 13px}'+
      'button:hover{background:#e1f6e8}span{display:block;margin-top:5px}iframe{width:100%;height:300px;border:0;display:block;margin-top:10px}'+
      '</style><button type="button" aria-expanded="false"></button><span role="status"></span>';
    this.button=root.querySelector('button');
    this.status=root.querySelector('span');
    const label=this.getAttribute('label')||'Google Maps';
    this.label=label;
    this.button.onclick=()=>this.life?this.stop():this.open();
    this.stop();
    if(!enabled || !config.dataset.sites.split(',').includes(this.dataset.site)){
      this.button.hidden=true;
      this.status.textContent=!enabled?'Google Maps is off · Local illustration only.':
        'Google Maps unavailable · This site has no geographic reference.';
    }
  }
  disconnectedCallback(){this.stop();}
  stop(message='Fictional site only. Opening sends the map area to Google.'){
    this.life?.abort();
    this.life=null;
    this.shadowRoot.querySelector('iframe')?.remove();
    this.button.textContent='Open '+this.label;
    this.button.setAttribute('aria-expanded','false');
    this.status.textContent=message;
  }
  async open(){
    const life=this.life=new AbortController();
    const {signal}=life;
    this.button.textContent='Close '+this.label;
    this.button.setAttribute('aria-expanded','true');
    this.status.textContent='Checking site access…';
    const fail=()=>{if(!signal.aborted)this.stop('Google Maps unavailable. The local illustration is still available.');};
    const timeout=setTimeout(fail,18000);
    signal.addEventListener('abort',()=>clearTimeout(timeout));
    window.addEventListener('offline',fail,{signal});
    window.addEventListener('pagehide',()=>this.stop(),{signal});
    try{
      const {actor,site,route}=this.dataset;
      if(!/^(maps|zones|patrol-routes|attendance|response-drill|trips\/(north|south))$/.test(route))return fail();
      const headers={'X-Demo-Actor':actor,'X-Site-Map':site};
      if(route==='attendance'){
        if(!this.proof)return fail();
        Object.assign(headers,await this.proof());
      }
      const start=performance.now();
      const response=await fetch(api+'/'+route,{headers,signal,cache:'no-store'});
      if(!response.ok)return fail();
      const {point,ttl,browserKey}=await response.json();
      const remaining=ttl-(performance.now()-start);
      if(signal.aborted || !browserKey || !point || !Number.isFinite(remaining) || remaining<=0)return fail();
      const expire=()=>this.stop('Map expired. Reopen to check access again.');
      const expiry=setTimeout(expire,remaining);
      signal.addEventListener('abort',()=>clearTimeout(expiry));
      document.addEventListener('visibilitychange',()=>{if(document.hidden)expire();},{signal});
      this.status.textContent='Loading Google Maps…';
      const frame=document.createElement('iframe');
      frame.title=this.label+' · Fictional site';
      const origin='http://localhost:'+location.port;
      frame.sandbox='allow-scripts allow-same-origin';
      frame.referrerPolicy='origin';
      frame.src=origin+'/google-map-frame';
      window.addEventListener('message',event=>{
        if(event.source!==frame.contentWindow || event.origin!==origin)return;
        switch(event.data?.googleMap){
          case 'waiting':frame.contentWindow.postMessage({lat:point.lat,lng:point.lng,browserKey},origin);break;
          case 'ready':
            clearTimeout(timeout);
            this.status.textContent='Google Maps · Fictional site reference only. No live positions.';
            break;
          case 'failed':fail();
        }
      },{signal});
      this.shadowRoot.append(frame);
    }catch{fail();}
  }
}
customElements.define('security-map',SiteMap);
