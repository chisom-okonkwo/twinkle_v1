// Bound full private-source downloads while the editor shows several thumbnails.
// Native Image still downsamples decoding to the displayed cell dimensions.
export function createPreviewPool(limit=2) {
 let running=0;
 const queue:{run:()=>void}[]=[];
 const pump=()=>{while(running<limit&&queue.length)queue.shift()!.run();};
 return function<T>(work:()=>Promise<T>,signal:AbortSignal):Promise<T> {
  return new Promise((resolve,reject)=>{
   const stopped=()=>{const error=new Error('Preview stopped.');error.name='AbortError';return error;};
   const job={run:()=>{
    signal.removeEventListener('abort',abort);
    if(signal.aborted){reject(stopped());return;}
    running++;
    void Promise.resolve().then(work).then(resolve,reject).finally(()=>{running--;pump();});
   }};
   const abort=()=>{const index=queue.indexOf(job);if(index>=0)queue.splice(index,1);reject(stopped());};
   if(signal.aborted){reject(stopped());return;}
   signal.addEventListener('abort',abort,{once:true});queue.push(job);pump();
  });
 };
}
export const loadThumbnailSource=createPreviewPool(2);
