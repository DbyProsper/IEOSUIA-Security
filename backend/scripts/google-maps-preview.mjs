import {readFile} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {anchors} from './zones-preview.mjs';
import {project as mapState} from './maps-preview.mjs';

// No actor substitution. Use the original handler's successful projection, including
// its roster, device proof and company checks, before looking up a fixture reference.
export function siteContext(route,model,site,atlas,now) {
  const point=anchors.get(site);
  if(!point) return null;
  const row=atlas.rows.find(r=>r.id===site);
  if(!row || (route!=='maps' && row.org!==model.org))return null;
  const state=mapState(atlas,row,now);
  if(!state.site || state.cached || state.tiles.stale || !row.consent)return null;
  const match=model.sites?.find(s=>s.site===site);
  const allowed={
    maps:()=>model.sites.some(s=>s.id===site && s.site && s.consent),
    zones:()=>match?.mapAvailable && match.consent,
    'patrol-routes':()=>!!match,
    'response-drill':()=>model.site===site && model.rows.some(r=>r.site===site-1),
    attendance:()=>model.site===site && !!model.policy?.consentId && model.samples.length>0,
    trips:()=>model.sites.some(s=>s.id===site) && model.rows.some(t=>t.from===site || t.to===site)
  };
  if(!Object.hasOwn(allowed,route) || !allowed[route]())return null;
  // Never interpolate coordinates from percentages or send guard positions, drafts or journeys.
  const remaining=Math.min(state.tiles.at+86400000,state.site.at+7*86400000)-now;
  return {point,ttl:Math.min(remaining,300000)};
}

export function browserKey(config) {
  const key=config?.GOOGLE_MAPS_BROWSER_KEY;
  return typeof key==='string' && /^[A-Za-z0-9_-]{25,128}$/.test(key) &&
    key!==config.GEMINI_API_KEY ? key : null;
}

export async function readBrowserKey() {
  try {
    const config=JSON.parse((await readFile(new URL('../../.local/google.json',import.meta.url),'utf8')).replace(/^\uFEFF/,''));
    return browserKey(config);
  } catch {return null;}
}

export async function serveGoogleFrame(res,json,workspaceOrigin) {
  try {
    const script=await readFile(new URL('../../web/public/operations/google-frame.js',import.meta.url),'utf8');
    const nonce=randomBytes(18).toString('base64');
    res.removeHeader('X-Frame-Options');
    res.setHeader('Referrer-Policy','origin');
    res.setHeader('Permissions-Policy','geolocation=(), camera=(), microphone=()');
    res.setHeader('Content-Security-Policy',[
      "sandbox allow-scripts allow-same-origin","default-src 'none'","frame-ancestors "+workspaceOrigin,"base-uri 'none'",
      "script-src 'nonce-"+nonce+"' 'strict-dynamic' 'unsafe-eval'","style-src 'unsafe-inline' https://fonts.googleapis.com",
      "img-src https://*.googleapis.com https://*.gstatic.com https://*.google.com https://*.googleusercontent.com data: blob:",
      "connect-src https://*.googleapis.com https://*.gstatic.com https://*.google.com data: blob:",
      "font-src https://fonts.gstatic.com","worker-src blob:"
    ].join('; '));
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
    res.end('<!doctype html><title>Google Maps · Demo site</title><style>html,body,#map{height:100%;margin:0}</style>'+
      '<div id="map"></div><script nonce="'+nonce+'" data-workspace="'+workspaceOrigin+'">'+script+'</script>');
  } catch {
    json(503,{code:'MAP_NOT_CONFIGURED'});
  }
}
