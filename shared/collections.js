'use strict';
(function(root){
  const songKey=name=>typeof name==='string'?name.trim().toLowerCase().replace(/’/g,"'").replace(/\s+/g,' '):'';
  function songIndex(data){
    const index=new Map(),ids=new Set();
    if(!data)return index;
    if(data.schema_version!==1||!Array.isArray(data.songs))throw Error('Invalid song catalog');
    for(const song of data.songs){
      if(!song.id||!song.title||!Array.isArray(song.aliases)||ids.has(song.id))throw Error('Invalid song identity');
      ids.add(song.id);
      for(const name of [song.title,...song.aliases]){
        const key=songKey(name);
        if(!key||index.has(key)&&index.get(key).id!==song.id)throw Error('Conflicting song alias: '+name);
        index.set(key,song);
      }
    }
    return index;
  }
  const songIdentity=(model,name)=>model?.songs?.get(songKey(name))||null;
  const canonicalSong=(model,name)=>songIdentity(model,name)?.title??name;
  function validate(data,songs=null){
    if(data?.schema_version!==1||!Array.isArray(data.performances)||!Array.isArray(data.collections))throw Error('Unexpected collection catalog format');
    const performances=new Map(data.performances.map(p=>[p.id,p]));
    if(performances.size!==data.performances.length||data.performances.some(p=>!p.id||!p.song||!p.artist||(p.date!==null&&!/^\d{4}-\d{2}-\d{2}$/.test(p.date))||(p.venue!==null&&typeof p.venue!=='string')))throw Error('Invalid performances');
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
    return {performances,collections,songs:songIndex(songs),defaultId:data.default_collection_id};
  }
  function select(model,id){return model.collections.get(id)||model.collections.get(model.defaultId)}
  // Presentation aliases only: preserve original broadcast credit and performance
  // identity, while grouping explicit aliases across the dashboard and Explorer.
  const gdHour=c=>c?.id==='gdhour-2020-2026';
  function canonicalArtist(c,name){
    return gdHour(c)&&typeof name==='string'&&/^dead\s+(?:and|&)\s+co(?:mpany)?\.?$/i.test(name.trim())?'Dead & Company':name;
  }
  function rows(model,c){
    const events=new Map((c.events||[]).map(e=>[e.id,e]));
    return c.entries.map(e=>{
      const p=model.performances.get(e.performance_id), event=events.get(e.event_id);
      const song=songIdentity(model,p.song);
      return {...p,song:song?.title??p.song,canonical_song_id:song?.id??null,song_as_listed:e.song_as_listed??p.song,artist:canonicalArtist(c,p.artist),artist_as_listed:p.artist,entry_id:e.id,sequence:e.sequence,rank:e.rank??null,votes:e.votes??null,song_rank:e.version_rank??null,
        selection_date:e.selection_date||event?.date||null,event_title:event?.title||null,event_id:e.event_id||null,program_number:event?.program_number||null,host:event?.host||null,part:e.part??null,sequence_in_program:e.sequence_in_program??null,source_context:e.source_context||p.source_context||null,availability:e.availability||null,broadcast_year:(e.selection_date||event?.date||'').slice(0,4)||null};
    }).sort((a,b)=>a.sequence-b.sequence);
  }
  function number(r,c){return c.kind==='ranked'?r.rank:r.sequence}
  function label(r,c){return (c.kind==='ranked'?'#':'')+number(r,c)}
  const pickerBindings=new WeakMap();
  function populate(selectElement,model,c){
    const previous=pickerBindings.get(selectElement);
    if(previous)previous.media.removeEventListener('change',previous.update);
    const media=typeof root.matchMedia==='function'?root.matchMedia('(max-width:40rem)'):null;
    const items=[...model.collections.values()];
    const labelFor=item=>media?.matches&&item.short_title?item.short_title:item.title;
    const options=items.map(item=>new Option(labelFor(item),item.id));
    selectElement.replaceChildren();
    for(const option of options)selectElement.add(option);
    selectElement.value=c.id;
    if(media){
      const update=()=>items.forEach((item,i)=>{options[i].textContent=labelFor(item)});
      media.addEventListener('change',update);
      pickerBindings.set(selectElement,{media,update});
    }
  }
  const playbackCache=new Map();
  function playback(c){
    const file=c.playback_file||'relisten-metadata.json';
    if(!playbackCache.has(file))playbackCache.set(file,fetch('../'+file,{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('Playback metadata unavailable');return r.json()}).catch(e=>{playbackCache.delete(file);throw e}));
    return playbackCache.get(file);
  }
  const displayDate=r=>r.date||'Performance date unknown';
  const displayVenue=r=>r.venue||'Venue unknown';
  const statusLabel=s=>({date_conflict:'Conflicting concert dates — playback withheld.',ambiguous:'Recording match needs review.',unmatched:'Track not matched.',not_found:'Concert not found in Relisten.',date_unresolved:'Performance date unresolved.',artist_unmapped:'Artist not mapped to Relisten.',nonconcert:'Non-concert recording.',not_eligible:'No confirmed recording.'})[s]||'No confirmed recording.';
  // Preserve the program-log credit without inferring a concert or a studio date.
  function sourceInfo(r){
    if(r.date||!r.source_context||!r.metadata_status)return null;
    const source=r.source_context.trim();
    const listed=r.artist_as_listed||r.artist;
    const credit=source.startsWith(listed+', ')?source.slice(listed.length+2):source;
    const kind=r.metadata_status==='date_conflict'?'Date conflict · playback withheld':
      r.metadata_status==='nonconcert'?'Non-concert recording':
      r.metadata_status==='incomplete_concert_metadata'?'Concert release · date unresolved':
      /\bunreleased\b/i.test(source)?'Unreleased recording':
      /\brehearsal\b/i.test(source)?'Rehearsal':
      'Release / label credit';
    return {credit,kind};
  }
  function recordingNote(r,status){
    if(status==='date_conflict')return statusLabel(status);
    if(sourceInfo(r))return 'No Relisten playback match';
    if(status)return statusLabel(status);
    return r.availability==='Non-concert recording'?'Non-concert recording':'No recording matched';
  }
  async function load(){
    const r=await fetch('../collection-catalog.json',{cache:'no-cache'});
    if(!r.ok)throw Error('HTTP '+r.status+' loading collection catalog');
    const data=await r.json();
    let songs=null;
    if(data.song_catalog==='song-catalog.json'){
      try{
        const response=await fetch('../song-catalog.json',{cache:'no-cache'});
        if(!response.ok)throw Error('Song catalog unavailable');
        songs=await response.json();
        songIndex(songs);
      }catch(error){songs=null;root.console?.warn?.('Using original song titles: '+error);}
    }
    return validate(data,songs);
  }
  const api={validate,select,rows,gdHour,canonicalArtist,canonicalSong,number,label,populate,load,playback,displayDate,displayVenue,statusLabel,sourceInfo,recordingNote};
  if(typeof module!=='undefined')module.exports=api;
  else root.GDCollections=api;
})(globalThis);
