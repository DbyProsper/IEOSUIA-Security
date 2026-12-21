// Refresh protected pages when a local session ends in either workspace.
(() => {
  async function checkSession() {
    if(document.hidden) return;
    try {
      const response=await fetch('/auth/session',{cache:'no-store'});
      if(response.status===401) location.replace('/');
    } catch { /* Recheck on reconnect. API access stays server-gated. */ }
  }
  document.addEventListener('visibilitychange',checkSession);
  window.addEventListener('pageshow',checkSession);
  window.addEventListener('online',checkSession);
  setInterval(checkSession,15000);
})();
