const start=document.querySelector('#start');
function target() {
  start.action='/auth/start?page='+encodeURIComponent(location.hash.slice(1));
}
target();
window.addEventListener('hashchange',target);
document.querySelectorAll('.copy > div').forEach(panel=>{
  if(panel.className!==document.body.dataset.stage) panel.remove();
});

document.addEventListener('submit',e=>e.submitter?.setAttribute('aria-busy','true'));
addEventListener('pageshow',()=>document.querySelectorAll('[aria-busy]').forEach(btn=>btn.removeAttribute('aria-busy')));
