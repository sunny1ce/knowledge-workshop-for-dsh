let dbReady;
function storage(){
 if(!dbReady)dbReady=new Promise((resolve,reject)=>{
   const req=indexedDB.open('workshop-canvas-drafts',1);
   req.onupgradeneeded=()=>{
     const store=req.result.createObjectStore('drafts',{keyPath:['owner','source']});
     store.createIndex('owner','owner');
   };
   req.onerror=()=>{dbReady=null;reject(req.error);};
   req.onsuccess=()=>{
     const db=req.result;
     db.onversionchange=()=>{db.close();dbReady=null;};
     db.onclose=()=>{dbReady=null;};
     resolve(db);
   };
 });
 return dbReady;
}

export async function saveDraft(data){
   const db=await storage();
   await new Promise((resolve,reject)=>{
     const tx=db.transaction('drafts','readwrite');
     tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
     tx.objectStore('drafts').put(data);
   });
}

export async function draftRecords(owner,remove){
 const db=await storage();
 return new Promise((resolve,reject)=>{
   const tx=db.transaction('drafts',remove?'readwrite':'readonly'),store=tx.objectStore('drafts');
   if(remove)store.delete([owner,remove]);
   const req=store.index('owner').getAll(owner);
   tx.oncomplete=()=>resolve(req.result.sort((a,b)=>b.at-a.at));
   tx.onabort=()=>reject(tx.error);
 });
}
