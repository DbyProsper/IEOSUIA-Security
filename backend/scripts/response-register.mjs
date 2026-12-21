// One ordered response history per company. Related case and custody changes
// share one commit. Only journal callbacks publish state in the database demo.
export function responseRegister(storage) {
  if(!storage) return null;
  const handlers=new Map(),writers=new Map(),seen=new Set();
  let restoring=true;
  function register(kind,apply) {
    if(handlers.has(kind)) throw new Error('Duplicate response register');
    handlers.set(kind,apply);
  }
  const index=(org,key)=>org+'/'+key.toLowerCase();
  return {
    register,
    async restore(seeds) {
      for(const [org,initial] of seeds) {
        writers.set(org,await storage.openSeeded(org,'response',initial,e=>{
          const id=index(org,e.key);
          if(e.org!==org || seen.has(id) || !handlers.has(e.kind) || !Number.isFinite(new Date(e.at).getTime()))
            throw new Error('Invalid response event');
          handlers.get(e.kind)(e,restoring);
          seen.add(id);
        }));
      }
      restoring=false;
    },
    used:(org,key)=>seen.has(index(org,key)),
    async save(org,event) {
      if(seen.has(index(org,event.key))) throw new Error('Response command reused');
      return writers.get(org)(event);
    }
  };
}
