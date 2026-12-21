'use strict';
(function(root){
  function validate(data){
    if(data?.schema_version!==1||!Array.isArray(data.performances)||!Array.isArray(data.collections))throw Error('Unexpected collection catalog format');
    const performances=new Map(data.performances.map(p=>[p.id,p]));
    if(performances.size!==data.performances.length||data.performances.some(p=>!p.id||!p.song||!p.date||!p.venue))throw Error('Invalid performances');
    const collections=new Map();
    for(const c of data.collections){
      if(!c.id||collections.has(c.id)||!c.title||!['ranked','ordered','chronological'].includes(c.kind)||!['forward','reverse'].includes(c.reveal_direction)||!Array.isArray(c.entries)||!c.entries.length)throw Error('Invalid collection');
      const ids=new Set(),seqs=new Set(),ranks=new Set(),events=new Set((c.events||[]).map(e=>e.id));
      for(const e of c.entries){
        if(!e.id||ids.has(e.id)||!performances.has(e.performance_id)||!Number.isInteger(e.sequence)||e.sequence<1||seqs.has(e.sequence)||e.event_id&&!events.has(e.event_id))throw Error('Invalid collection entry');
        if(c.kind==='ranked'&&(!Number.isInteger(e.rank)||e.rank<1||ranks.has(e.rank)))throw Error('Invalid rank');
        ids.add(e.id);seqs.add(e.sequence);ranks.add(e.rank);
      }
      collections.set(c.id,c);
    }
    if(!collections.has(data.default_collection_id))throw Error('Missing default collection');
    return {performances,collections,defaultId:data.default_collection_id};
  }
  function select(model,id){return model.collections.get(id)||model.collections.get(model.defaultId)}
  function rows(model,c){
    const events=new Map((c.events||[]).map(e=>[e.id,e]));
    return c.entries.map(e=>{
      const p=model.performances.get(e.performance_id), event=events.get(e.event_id);
      return {...p,entry_id:e.id,sequence:e.sequence,rank:e.rank??null,votes:e.votes??null,song_rank:e.version_rank??null,
        selection_date:e.selection_date||event?.date||null,event_title:event?.title||null};
    }).sort((a,b)=>a.sequence-b.sequence);
  }
  function number(r,c){return c.kind==='ranked'?r.rank:r.sequence}
  function label(r,c){return (c.kind==='ranked'?'#':'')+number(r,c)}
  function populate(selectElement,model,c){
    selectElement.replaceChildren();
    for(const item of model.collections.values())selectElement.add(new Option(item.title,item.id));
    selectElement.value=c.id;
  }
  async function load(){
    const r=await fetch('../collection-catalog.json');
    if(!r.ok)throw Error('HTTP '+r.status+' loading collection catalog');
    return validate(await r.json());
  }
  const api={validate,select,rows,number,label,populate,load};
  if(typeof module!=='undefined')module.exports=api;
  else root.GDCollections=api;
})(globalThis);
