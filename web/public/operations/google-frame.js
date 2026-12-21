// Runs in a separate, sandboxed origin with no access to the workspace DOM.
(() => {
  if(parent===window)return;
  const origin=document.currentScript.dataset.workspace;
  const notify=state=>parent.postMessage({googleMap:state},origin);
  const fail=()=>notify('failed');
  const script=document.createElement('script');
  const params=new URLSearchParams({loading:'async',
    v:'quarterly',callback:'initializeSiteMap',auth_referrer_policy:'origin'});
  script.nonce=document.currentScript.nonce;
  script.onerror=fail;
  script.referrerPolicy='origin';
  script.async=true;
  window.gm_authFailure=fail;
  window.addEventListener('message',function start(event) {
    if(event.source!==parent || event.origin!==origin)return;
    window.removeEventListener('message',start);
    const {lat,lng,browserKey}=event.data??{};
    if(!browserKey)return fail();
    params.set('key',browserKey);
    script.src='https://maps.googleapis.com/maps/api/js?'+params;
    if(!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180)return fail();
    window.initializeSiteMap=async()=>{
      try{
        const {Map,Circle}=await google.maps.importLibrary('maps');
        const center={lat,lng};
        const map=new Map(document.getElementById('map'),{
          center,zoom:16,streetViewControl:false,mapTypeControl:false,fullscreenControl:false,
          clickableIcons:false,gestureHandling:'cooperative'
        });
        // A constant pixel-sized dot represents the reference, never an accuracy or duty zone.
        const pin=new Circle({map,center,radius:1,clickable:false,strokeColor:'#ffffff',strokeWeight:3,
          fillColor:'#096849',fillOpacity:1});
        const resize=()=>pin.setRadius(8*156543.03392*Math.cos(lat*Math.PI/180)/2**map.getZoom());
        resize();
        map.addListener('zoom_changed',resize);
        google.maps.event.addListenerOnce(map,'tilesloaded',()=>notify('ready'));
      }catch{fail();}
    };
    document.head.append(script);
  });
  notify('waiting');
})();
