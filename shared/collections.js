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
  const morningCrew=c=>c?.id==='morning-crew';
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
        selection_date:e.selection_date||event?.date||null,event_title:event?.title||null,event_id:e.event_id||null,program_number:event?.program_number||null,host:event?.host||null,part:e.part??null,sequence_in_program:e.sequence_in_program??null,source_context:e.source_context||p.source_context||null,availability:e.availability||null,broadcast_year:(e.selection_date||event?.date||'').slice(0,4)||null,
        ...(morningCrew(c)?{curator_handles:e.curator_handles||[],component_songs:(e.component_songs||[]).map(s=>canonicalSong(model,s)),recommendation_count:e.recommendation_count,first_recommended:e.first_recommended,last_recommended:e.last_recommended}:{})};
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
  const voteCache=new Map();
  function morningVotes(c){
    if(!morningCrew(c)||!c.votes_file)return Promise.reject(Error('Vote data unavailable'));
    const file=c.votes_file;
    if(!voteCache.has(file))voteCache.set(file,fetch('../'+file,{cache:'no-cache'}).then(r=>{
      if(!r.ok)throw Error('Vote data unavailable');return r.json();
    }).then(data=>{
      if(data.schema_version!==1||data.collection_id!==c.id||!Array.isArray(data.performances)||!Array.isArray(data.concerts))throw Error('Invalid vote data');
      return {...data,byPerformance:new Map(data.performances.map(p=>[p.performance_id,p]))};
    }).catch(e=>{voteCache.delete(file);throw e}));
    return voteCache.get(file);
  }
  // Public display names are optional metadata; never fall back to handles.
  let crewNamesCache;
  function morningCurators(){
    if(!crewNamesCache)crewNamesCache=fetch('../morning-crew-curators.json',{cache:'no-cache'}).then(r=>{
      if(!r.ok)throw Error('Curator names unavailable');return r.json();
    }).then(data=>{
      if(data.schema_version!==1||!data.curators||typeof data.curators!=='object')throw Error('Invalid curator names');
      return new Map(Object.entries(data.curators).filter(([did,c])=>did.startsWith('did:')&&typeof c?.name==='string'&&c.name.trim()&&/^curator-[a-f0-9]{12}$/.test(c.id)));
    }).catch(e=>{crewNamesCache=null;root.console?.warn?.(e);return new Map()});
    return crewNamesCache;
  }
  // Keep the original UTC timestamps for sorting; use Eastern calendar days
  // for the listening diary, including both repeated shares and empty days.
  const easternDate=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'});
  const easternTime=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'2-digit'});
  function crewDay(stamp){
    const parts=Object.fromEntries(easternDate.formatToParts(new Date(stamp)).map(p=>[p.type,p.value]));
    return parts.year+'-'+parts.month+'-'+parts.day;
  }
  const crewTime=stamp=>easternTime.format(new Date(stamp));
  const crewDayLabel=day=>new Intl.DateTimeFormat('en-US',{timeZone:'UTC',month:'short',day:'numeric',year:'numeric'}).format(new Date(day+'T12:00:00Z'));
  function crewCoverageNote(data){
    const w=data?.window,base='Recommended performances by the Morning Crew';
    if(!w?.until_exclusive||!Number.isFinite(Date.parse(w.until_exclusive+'T00:00:00Z')))return base;
    if(w.timezone==='America/New_York'){
      const last=new Date(Date.parse(w.until_exclusive+'T00:00:00Z')-86400000).toISOString().slice(0,10);
      return base+' · Collection through '+crewDayLabel(last)+' (Eastern Time).';
    }
    // Legacy collections used exclusive UTC boundaries, not complete ET days.
    return base+' · Collection cutoff: '+crewDayLabel(w.until_exclusive)+', midnight UTC. Dates shown in ET.';
  }
  function safePostURL(value){
    try{const url=new URL(value);return url.origin==='https://bsky.app'&&/^\/profile\/[^/]+\/post\/[^/]+$/.test(url.pathname)?url.href:null}catch{return null}
  }
  function morningTimeline(rows,data,names=new Map(),canonical=name=>name){
    const byId=new Map(rows.map(r=>[r.id,r])),rawPosts=[],seen=new Set(),first=new Map(),last=new Map();
    for(const item of data.performances){
      const r=byId.get(item.performance_id);if(!r)throw Error('Morning Crew catalog and votes are not synchronized');
      for(const c of item.curators||[])for(const p of c.recommendations||[]){
        const ms=Date.parse(p.created_at);
        if(!p.candidate_id||seen.has(p.candidate_id)||!Number.isFinite(ms))throw Error('Invalid or duplicate Morning Crew recommendation');
        seen.add(p.candidate_id);
        const day=crewDay(ms),post={...p,handle:p.handle||c.handle,did:p.did||c.did},curator=names.get(post.did);
        rawPosts.push({...r,performance_entry_id:r.entry_id,entry_id:p.candidate_id,post,post_ms:ms,recommendation_day:day,curator_handles:[post.handle],curator_ids:curator?[curator.id]:[],curator_names:curator?[curator.label||curator.name]:[],recommendation_days:[day],playback_available:p.playback_available!==false,identity_status:"verified"});
        if(!first.has(r.id)||ms<first.get(r.id))first.set(r.id,ms);
        if(!last.has(r.id)||ms>last.get(r.id))last.set(r.id,ms);
      }
    }
    rawPosts.sort((a,b)=>a.post_ms-b.post_ms||a.entry_id.localeCompare(b.entry_id));
    // A curator sometimes batch-posts several source links for the same
    // performance within one second. Keep each source as provenance but
    // present that burst as one recommendation at its first posting time.
    const posts=[],bursts=new Map(),byCandidate=new Map();
    for(const p of rawPosts){
      const identity=p.post.did||p.post.handle;
      const key=JSON.stringify([p.id,identity||p.entry_id,Math.floor(p.post_ms/1000)]);
      let group=bursts.get(key);
      if(!group){group={...p,original_posts:[]};bursts.set(key,group);posts.push(group)}
      group.original_posts.push(p.post);if(p.playback_available)group.playback_available=true;byCandidate.set(p.entry_id,group);
    }
    const byDay=new Map(),byPerformance=new Map();
    for(const p of posts){if(!byDay.has(p.recommendation_day))byDay.set(p.recommendation_day,[]);byDay.get(p.recommendation_day).push(p);if(!byPerformance.has(p.id))byPerformance.set(p.id,[]);byPerformance.get(p.id).push(p)}
    // First-class recommendation records without a verified performance ID.
    // Never manufacture a performance identity from a claimed date/title.
    const unresolved=data.unresolved_recommendations||[];
    if(!Array.isArray(unresolved)||data.recommendation_schema_version!==1&&unresolved.length)throw Error('Invalid unresolved recommendations');
    const curatorById=new Map([...names.values()].map(c=>[c.id,c.label||c.name]));
    const occupied=new Set([...seen,...data.concerts.flatMap(t=>(t.curators||[]).flatMap(c=>(c.recommendations||[]).map(p=>p.candidate_id)))]);
    const extras=unresolved.map(p=>{
      const ms=Date.parse(p.created_at),day=p.recommendation_date,date=p.claimed_performance_date||null,w=data.window;
      if(typeof p.candidate_id!=='string'||!/^bsky_[a-f0-9]+$/.test(p.candidate_id)||occupied.has(p.candidate_id)||
        typeof p.label!=='string'||!p.label.trim()||!Number.isFinite(ms)||crewDay(ms)!==day||
        !w||day<w.since_inclusive||day>=w.until_exclusive||p.playback_available!==false||p.identity_status!=='unresolved'||p.performance_id!==null||
        (date!==null&&(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))))||
        !/^curator-[a-f0-9]{12}$/.test(p.curator_id))throw Error('Invalid unresolved recommendation');
      occupied.add(p.candidate_id);
      const name=curatorById.get(p.curator_id);
      return {id:'recommendation:'+p.candidate_id,entry_id:p.candidate_id,song:canonical(p.label),song_as_listed:p.label,date,
        artist:'Grateful Dead',year:date?Number(date.slice(0,4)):null,venue:null,identity_status:'unresolved',playback_available:false,
        votes:null,song_rank:null,post_ms:ms,first_post_ms:ms,last_post_ms:ms,recommendation_day:day,recommendation_days:[day],
        first_recommended:day,last_recommended:day,recommendation_count:1,
        curator_ids:[p.curator_id],curator_names:name?[name]:[],component_songs:p.label.split(/\s*→\s*/).filter(Boolean).map(canonical)};
    });
    for(const p of extras){
      posts.push(p);rawPosts.push(p);byCandidate.set(p.entry_id,p);
      if(!byDay.has(p.recommendation_day))byDay.set(p.recommendation_day,[]);
      byDay.get(p.recommendation_day).push(p);
    }
    const order=(a,b)=>a.post_ms-b.post_ms||a.entry_id.localeCompare(b.entry_id);
    posts.sort(order);rawPosts.sort(order);for(const day of byDay.values())day.sort(order);
    const start=[data.window?.since_inclusive,posts[0]?.recommendation_day].filter(Boolean).sort()[0];
    const end=[data.window?.until_exclusive?new Date(Date.parse(data.window.until_exclusive+'T00:00:00Z')-86400000).toISOString().slice(0,10):null,posts.at(-1)?.recommendation_day].filter(Boolean).sort().at(-1);
    if(!start||!end||start>end)throw Error('Invalid Morning Crew observation window');
    const days=[];for(let t=Date.parse(start+'T00:00:00Z');t<=Date.parse(end+'T00:00:00Z');t+=86400000)days.push(new Date(t).toISOString().slice(0,10));
    const performances=rows.map(r=>({...r,curator_ids:[...new Set((byPerformance.get(r.id)||[]).flatMap(p=>p.curator_ids))],curator_names:[...new Set((byPerformance.get(r.id)||[]).flatMap(p=>p.curator_names))],recommendation_days:[...new Set((byPerformance.get(r.id)||[]).map(p=>p.recommendation_day))],first_post_ms:first.get(r.id),last_post_ms:last.get(r.id)}));
    return {coverageNote:crewCoverageNote(data),days,posts,rawPosts,byCandidate,byDay,byPerformance,performances,
      searchRows:[...performances,...extras],unresolvedCount:extras.length,
      recommendationCount:rawPosts.length,through:day=>posts.filter(r=>r.recommendation_day<=day)};
  }
  function recommendationDetails(doc,item){
    const box=doc.createElement('div');box.className='crew-provenance';
    const add=(parent,tag,content)=>{const n=doc.createElement(tag);n.textContent=content;parent.append(n);return n};
    if(!item){add(box,'p','Original posts unavailable.');return box}
    add(box,'p',item.votes+' distinct curator'+(item.votes===1?'':'s')+' · '+item.recommendation_count+' recommendations');
    for(const curator of item.curators||[]){
      const line=add(box,'div','');line.className='crew-curator';
      add(line,'strong',curator.handle?'@'+curator.handle:curator.did);
      const seen=new Set();
      for(const post of curator.recommendations||[]){
        let url;try{url=new URL(post.post_url)}catch{continue}
        if(url.origin!=='https://bsky.app'||!/^\/profile\/[^/]+\/post\/[^/]+$/.test(url.pathname)||seen.has(url.href))continue;
        seen.add(url.href);
        const a=add(line,'a',post.recommendation_date||'Original post');a.href=url.href;a.target='_blank';a.rel='noopener noreferrer';
      }
    }
    return box;
  }
  const displayDate=r=>r.identity_status==='unresolved'?(r.date?r.date+' · as shared':'Performance date unknown'):(r.date||'Performance date unknown');
  const displayVenue=r=>r.venue||'Venue unknown';
  const statusLabel=s=>({identity_only:'Playback unavailable',date_conflict:'Conflicting concert dates — playback withheld.',ambiguous:'Recording match needs review.',unmatched:'Track not matched.',not_found:'Concert not found in Relisten.',date_unresolved:'Performance date unresolved.',artist_unmapped:'Artist not mapped to Relisten.',nonconcert:'Non-concert recording.',not_eligible:'No confirmed recording.'})[s]||'No confirmed recording.';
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
  const api={validate,select,rows,gdHour,morningCrew,morningVotes,morningCurators,morningTimeline,crewDay,crewTime,crewDayLabel,crewCoverageNote,safePostURL,recommendationDetails,canonicalArtist,canonicalSong,number,label,populate,load,playback,displayDate,displayVenue,statusLabel,sourceInfo,recordingNote};
  if(typeof module!=='undefined')module.exports=api;
  else root.GDCollections=api;
})(globalThis);
