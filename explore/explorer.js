'use strict';
const $ = id => document.getElementById(id);
const facets = ['song','year','venue','date','artist','broadcast_year','host'];
const defaultLabels = {song:'All songs',year:'All years',venue:'All venues',date:'All concerts',artist:'All artists',broadcast_year:'All broadcast years',host:'All hosts'};
let sortNames = ['rank','date','newest','song','song_rank'];
let model,collection,metadataGeneration=0;
let browseMode='episodes',episodeId='',episodeReturn=null,episodeQueue=null,metadataReady=false,metadataFailed=false,autoplayNext=true;
const episodeBrowser=()=>chronological()&&browseMode==='episodes'&&!episodeId;
const episodeDetail=()=>chronological()&&browseMode==='episodes'&&!!episodeId;
const hostsEnabled=()=>!!collection?.ui?.host_filter;
const episodeLabel=()=>collection?.ui?.episode_label||'Broadcast';
const primaryFacet=()=>browseMode==='episodes'?(hostsEnabled()?'host':'broadcast_year'):browseMode==='songs'?'song':'artist';
const episodeRows=()=>catalog.filter(r=>r.event_id===episodeId);
const scopedRows=()=>catalog.filter(r=>(!episodeDetail()||r.event_id===episodeId)&&matches(r,state));
const chronological=()=>collection?.kind==='chronological';
const canonicalSong=name=>GDCollections.canonicalSong?.(model,name)??name;
const canonicalArtist=name=>GDCollections.canonicalArtist?.(collection,name)??name;
const defaultSort=()=>collection?.kind==='ranked'?'rank':'sequence';
const entryKey=r=>r?.entry_id||r?.id;
const episodeTrackLabels=()=>collection?.ui?.explorer_entry_label==='episode_track';
const explorerLabel=r=>episodeTrackLabels()&&r.program_number!=null&&r.sequence_in_program!=null?`${r.program_number}.${r.sequence_in_program}`:GDCollections.label(r,collection);
let catalog = [], ready = false;
const resultBatchSize=10;
let resultRows=[],visibleCount=0,resultObserver=null,resultAppearances=new Map();
const performanceDateSort=()=>chronological()&&!episodeBrowser()&&!episodeDetail()&&['date','newest'].includes(state.sort);
let metadata = {}, current = null, choices = [], recording = null, trackIndex = 0, playbackGeneration = 0, playerObserver = null;
let queryDraft=null;
let floatingPosition=null,playerSize=null;
let state = {query:'',song:'',year:'',venue:'',date:'',sort:'rank'};
const compareText = (a,b) => String(a).localeCompare(String(b),'en',{sensitivity:'base',numeric:true});
const value = (r,k) => String(r[k]??'Unknown');
function matches(r, filters, omit='') {
  const q = canonicalArtist(filters.query.trim()).toLowerCase();
  if(q){
    const haystack=[r.song,r.song_as_listed,r.artist,r.artist_as_listed,r.date,r.venue,r.year,r.selection_date,r.event_title,r.source_context,r.host].filter(Boolean).join(' ').toLowerCase();
    const alias=canonicalSong(filters.query.trim());
    const exactAlias=alias!==filters.query.trim()&&!/(?:\s|\()(?:with\s|w\/|feat\.?\s)/i.test(filters.query)&&r.song===alias;
    if(!exactAlias&&!q.split(/\s+/).every(word=>haystack.includes(word)))return false;
  }
  return facets.every(k => k===omit || !filters[k] || value(r,k)===filters[k]);
}
function counts(rows,key) {
  const map = new Map();
  rows.forEach(r => {const v=value(r,key); map.set(v,(map.get(v)||0)+1)});
  return [...map].map(([label,count])=>({label,count}));
}
const el = (tag, className='', text='') => {const node=document.createElement(tag); if(className) node.className=className; if(text) node.textContent=text; return node};
function sortRows(rows,sort) {
  const order=(a,b)=>(a.sequence??a.rank)-(b.sequence??b.rank);
  const version=(a,b)=>(a.song_rank??Infinity)-(b.song_rank??Infinity)||0;
  return [...rows].sort((a,b)=>{
    if(sort==='date') return compareText(a.date||'9999',b.date||'9999')||order(a,b);
    if(sort==='newest') return compareText(b.date||'0000',a.date||'0000')||order(a,b);
    if(sort==='song') return compareText(a.song,b.song)||version(a,b)||order(a,b);
    if(sort==='song_rank') return version(a,b)||order(a,b);
    if(sort==='broadcast_newest') return compareText(b.selection_date||'0000',a.selection_date||'0000')||order(a,b);
    if(sort==='selection_date') return compareText(a.selection_date||'9999',b.selection_date||'9999')||order(a,b);
    return order(a,b);
  });
}
// Rows carry the catalog performance ID as r.id, distinct from the broadcast entry_id.
function groupPerformanceResults(rows){
  const groups=new Map();
  for(const r of rows){
    if(!groups.has(r.id))groups.set(r.id,[]);
    groups.get(r.id).push(r);
  }
  return groups;
}
function selectCollection(id){
  collection=GDCollections.select(model,id);
  catalog=GDCollections.rows(model,collection);
  // Supply a compact label to the existing responsive picker without editing
  // catalog data or changing the full desktop collection title.
  const gdHour=model.collections.get('gdhour-2020-2026');
  const years=gdHour?.title.match(/\((\d{4})[–-](\d{4})\)/);
  if(years&&!gdHour.short_title)gdHour.short_title='GD Hour · '+years[1]+'–'+years[2].slice(-2);
  GDCollections.populate($('collection'),model,collection);
  $('collection-subtitle').textContent=collection.ui?.explorer_subtitle||(chronological()?(collection.curator?.name||'')+' · '+catalog.length+' broadcast selections':'Grateful Dead · '+catalog.length+' selected performances');
 $('host-filter').hidden=!hostsEnabled();document.documentElement.classList.toggle('has-hosts',hostsEnabled());
 $('artist-filter').hidden=!chronological();$('broadcast-year-filter').hidden=!chronological();
 $('browse-tabs').hidden=!chronological();
 const n=chronological()?'Selections':'Performances';$('years-heading').textContent=n+' by '+(chronological()?'performance ':'')+'year';$('songs-heading').textContent=n+' by song';$('concerts-heading').textContent=n+' by concert';$('venues-heading').textContent=n+' by venue';
 $('year-label').textContent=chronological()?'Performance year':'Year';$('result-heading').textContent=chronological()?'Selections':'Performances';
 $('query').placeholder=chronological()?'Song, artist, date or venue':'Song, date or venue';
 document.documentElement.classList.toggle('chronological',chronological());
  updateSortOptions();
  $('collection-note').textContent=collection.ui?.note||(collection.id==='fan-favorites'?'Most Popular Performances · HeadyVersion fan votes · Playback powered by Relisten.':'Published Grateful Dead Hour program logs · Playback via Relisten recordings.');
  if(collection.ui?.source_url){const a=el('a','collection-source',collection.ui.source_label);a.href=collection.ui.source_url;$('collection-note').append(el('span','',' · '),a)}
}
function updateSortOptions(){
  const options=[[defaultSort(),collection.id==='fan-favorites'?'Fan votes':collection.kind==='ranked'?'Rank':collection.order_label],['date','Oldest concert'],['newest','Newest concert'],['song','Song A–Z']];
  if(!chronological()&&catalog.some(r=>r.song_rank!=null))options.push(['song_rank','Version rank']);
  if(chronological())options.push(['broadcast_newest','Newest broadcast']);
  if(episodeBrowser())options.splice(0,options.length,['broadcast_newest','Newest broadcast'],['sequence','Oldest broadcast']);
  if(episodeDetail())options.splice(0,options.length,['sequence','Broadcast order']);
  sortNames=options.map(x=>x[0]);
  $('sort').replaceChildren(...options.map(([key,label])=>new Option(label,key)));
}
function loadState() {
  const p=new URLSearchParams(location.search);
  for (const k of [...facets,'query']) state[k]=p.get(k)||'';
  state.artist=canonicalArtist(state.artist);
  state.song=canonicalSong(state.song);
  if(chronological()){
    episodeId=catalog.some(r=>r.event_id===p.get('episode'))?p.get('episode'):'';
    browseMode=episodeId?'episodes':['episodes','songs','artists'].includes(p.get('browse'))?p.get('browse'):state.song?'songs':state.artist?'artists':(state.date||state.venue||state.year||state.query)?'songs':'episodes';
  }
  updateSortOptions();
  state.sort=sortNames.includes(p.get('sort'))?p.get('sort'):episodeBrowser()?'broadcast_newest':defaultSort();
  if(!chronological()){state.artist='';state.broadcast_year=''}
  if(!hostsEnabled())state.host='';
  for(const k of facets) if(state[k]&&!catalog.some(r=>value(r,k)===state[k])) state[k]='';
}
function syncURL() {
  const p=new URLSearchParams();
  if(collection.id!==model.defaultId)p.set('collection',collection.id);
  if(chronological()){p.set('browse',browseMode);if(episodeDetail())p.set('episode',episodeId)}
  for(const k of [...facets,'query','sort']) if(state[k]&&(k!=='sort'||state.sort!==defaultSort())) p.set(k,state[k]);
  const qs=p.toString(); history.replaceState(null,'',location.pathname+(qs?'?'+qs:'')+location.hash);
}
function refreshOptions() {
  for (const k of facets) {
    if((!chronological()&&['artist','broadcast_year'].includes(k))||(k==='host'&&!hostsEnabled()))continue;
    const control=$(k), eligible=catalog.filter(r=>(!episodeDetail()||r.event_id===episodeId)&&matches(r,state,k));
    const playableFacet=k==='song'||k==='artist';
    const optionRows=playableFacet?(metadataReady?eligible.filter(recordingFor):[]):k==='host'&&episodeBrowser()?[...new Map(eligible.map(r=>[r.event_id,r])).values()]:eligible;
    const options=counts(optionRows,k);
    options.sort((a,b)=>compareText(a.label,b.label));
    // A historical deep link or chart pivot is allowed even when its selection
    // has zero playable recordings. Keep that current choice until cleared.
    if(state[k]&&!options.some(x=>x.label===state[k])) options.push({label:state[k],count:0,currentOnly:true});
    const pending=playableFacet&&!metadataReady;
    control.replaceChildren(new Option(pending?(metadataFailed?'Playback unavailable':'Checking playback…'):defaultLabels[k],''));
    for(const item of options) {
      const suffix=item.currentOnly&&playableFacet?(metadataReady?' (0 playable)':''):' ('+item.count.toLocaleString()+')';
      control.add(new Option(item.label+suffix,item.label));
    }
    control.value=state[k];
    control.disabled=pending&&!state[k];
    control.title=playableFacet?'Counts reflect playable selections in the current filters.':'';
  }
  $('query').value=queryDraft??state.query; $('sort').value=state.sort;
}
function clearFacets(){for(const k of facets)state[k]='';state.query='';queryDraft=null}
function setBrowse(mode){
  browseMode=mode;episodeId='';episodeReturn=null;clearFacets();updateSortOptions();state.sort=episodeBrowser()?'broadcast_newest':defaultSort();render();
}
function episodeSequence(){
  return [...collection.events].sort((a,b)=>compareText(a.date,b.date)||a.program_number-b.program_number);
}
function moveEpisode(delta){
  const episodes=episodeSequence(), index=episodes.findIndex(e=>e.id===episodeId);
  if(index<0||!episodes[index+delta])return;
  openEpisode(episodes[index+delta].id, false);
}
function openEpisode(id, scroll=true){
  if(!episodeDetail())episodeReturn=episodeBrowser()?{...state}:null;
  browseMode='episodes';episodeId=id;clearFacets();updateSortOptions();state.sort='sequence';render();if(scroll)$('episode-bar').scrollIntoView({block:'start'});
}
function backEpisodes(){
 const saved=episodeReturn;setBrowse('episodes');if(saved){state=saved;render()}$('browse-tabs').scrollIntoView({block:'start'})
}
function renderBrowse(){
  $('browse-picker').hidden=!chronological()||episodeDetail();
  $('episode-bar').hidden=!episodeDetail();
  document.documentElement.classList.toggle('episode-detail',episodeDetail());
  document.documentElement.classList.toggle('browse-songs',chronological()&&browseMode==='songs');
  document.documentElement.classList.toggle('browse-artists',chronological()&&browseMode==='artists');
  for(const b of document.querySelectorAll('#browse-tabs button'))b.setAttribute('aria-pressed',String(b.dataset.mode===browseMode));
  document.documentElement.classList.toggle('browse-episodes',episodeBrowser());
  if(chronological()&&!episodeDetail()){
    const k=primaryFacet(), select=$('browse-value');
    $('browse-label').textContent=k==='song'?'Choose a song':k==='artist'?'Choose an artist':k==='host'?'Host':'Broadcast year';
    const options=Array.from($(k).options);
    const playableFacet=k==='song'||k==='artist';
    const n=options.filter(o=>o.value&&!o.textContent.endsWith(' (0 playable)')).length;
    select.replaceChildren(...options.map((o,i)=>new Option(i===0&&playableFacet&&metadataReady?defaultLabels[k]+' ('+n.toLocaleString()+' playable '+(k==='song'?'titles':'artists')+')':o.textContent,o.value)));
    select.value=state[k];
    select.disabled=$(k).disabled;select.title=$(k).title;
  }
  if(!episodeDetail())return;
  const all=episodeRows(), rows=scopedRows();
  const episodes=episodeSequence(), index=episodes.findIndex(e=>e.id===episodeId);
  $('previous-episode').disabled=index<=0;
  $('next-episode').disabled=index<0||index===episodes.length-1;
  $('episode-title').textContent=episodeLabel()+' #'+all[0].program_number;
  $('episode-meta').textContent=[all[0].selection_date,all[0].host,all.length+' selections'].filter(Boolean).join(' · ');
  const playing=episodeQueue?.event_id===episodeId;
  const playable=metadataReady?rows.filter(recordingFor).length:0;
  const noun=rows.length===all.length?'track':'match';
  $('play-episode').textContent=playing?'■ Stop':!metadataReady?'▶ Play '+noun+'s':!playable?'No playable tracks':'▶ Play '+playable.toLocaleString()+' '+noun+(playable===1?'':'s');
  $('play-episode').disabled=!playing&&!playable;
}
function setFacet(k,v,pivot=false) {
  if(pivot){clearFacets();if(chronological()){episodeId='';browseMode=k==='artist'?'artists':'songs';updateSortOptions();state.sort=defaultSort()}}
  if(k==='song'&&v&&episodeBrowser()){browseMode='songs';updateSortOptions();state.sort=defaultSort()}
  state[k]=k==='artist'?canonicalArtist(v):k==='song'?canonicalSong(v):v; render();
}
function renderChips(){
  const container=$('active-filters');container.replaceChildren();
  for(const k of ['query',...facets]){
    if(!state[k])continue;
    const chip=el('button','chip',state[k]+' ×');chip.type='button';chip.setAttribute('aria-label','Remove '+k+' filter '+state[k]);chip.onclick=()=>{state[k]='';if(k==='query')queryDraft=null;render()};container.append(chip);
  }
  $('clear').disabled=!(queryDraft??state.query)&&!state.query&&!facets.some(k=>state[k]);
  const count=facets.filter(k=>state[k]).length;
  $('filters-toggle').textContent='Filters'+(count?' ('+count+')':'');
}
function bars(id,key,rows,maxBars,chronological=false) {
  const host=$(id);host.replaceChildren();
  let data=counts(rows,key);
  data.sort(chronological?(a,b)=>compareText(a.label,b.label):(a,b)=>b.count-a.count||compareText(a.label,b.label));
  const max=Math.max(1,...data.map(x=>x.count));
  const visible=data.slice(0,maxBars);
  for(const item of visible){
    const button=el('button','bar');button.type='button';button.setAttribute('aria-pressed',String(state[key]===item.label));
    button.setAttribute('aria-label',item.label+', '+item.count+' performances');
    const fill=el('span','bar-fill');fill.style.setProperty('--width',100*item.count/max+'%');
    button.append(fill,el('span','bar-label',item.label),el('span','bar-number',String(item.count)));
    button.onclick=()=>setFacet(key,state[key]===item.label?'':item.label);host.append(button);
  }
  if(!visible.length)host.append(el('p','bar-note','No matching performances'));
  if(data.length>visible.length)host.append(el('p','bar-note','Top '+visible.length+' of '+data.length));
}
// One persistent player; results can be rebuilt without restarting audio.
function validRecording(rec){
  return rec && Array.isArray(rec.tracks) && rec.tracks.length &&
    rec.tracks.every(t=>typeof t.mp3_url==='string' && t.mp3_url.startsWith('https://'));
}
function recordingFor(r){
  const entry=metadata[r.id];
  return entry?.status==='matched' && validRecording(entry.recording)?entry.recording:null;
}
function sourceType(rec){
  return ({SBD:'Soundboard',AUD:'Audience',Matrix:'Matrix'})[rec.recording_type]||'Unclassified';
}
function sourceLabel(rec){
  const archive=rec.upstream_identifier||'', number=archive.match(/\.(\d{3,})\./)?.[1];
  return [sourceType(rec),rec.taper||rec.transferrer,number?'#'+number:archive||rec.source_id].filter(Boolean).join(' · ');
}
function fillSources(r){
  const select=$('player-source'), entry=metadata[r.id];
  recording=recordingFor(r);
  choices=recording?[recording,...(Array.isArray(entry.alternatives)?entry.alternatives.filter(validRecording):[])]:[];
  select.replaceChildren();
  const groups=new Map();
  for(const rec of choices){
    const type=sourceType(rec);
    if(!groups.has(type)){const group=el('optgroup');group.label=type;groups.set(type,group);select.append(group)}
    const option=new Option(sourceLabel(rec),rec.source_id);option.title=rec.upstream_identifier||'';
    groups.get(type).append(option);
  }
  select.value=recording?.source_id||'';
  select.title=recording?.upstream_identifier||'Select recording source';
}
function setPlayerPosition(x,y){
  const player=$('player');
  player.classList.toggle('is-floating',true);
  $('player-dock').hidden=false;$('player-float').hidden=true;
  const bounds=player.getBoundingClientRect();
  const width=document.documentElement.clientWidth||window.innerWidth;
  const height=window.innerHeight||document.documentElement.clientHeight;
  floatingPosition={x:Math.max(0,Math.min(x,Math.max(0,width-bounds.width))),y:Math.max(0,Math.min(y,Math.max(0,height-bounds.height)))};
  player.style.left=floatingPosition.x+'px';
  player.style.top=floatingPosition.y+'px';
}
function dockPlayer(){
  const player=$('player');
  floatingPosition=null;
  player.classList.toggle('is-floating',false);
  player.style.left='';player.style.top='';
  $('player-dock').hidden=true;$('player-float').hidden=false;
}
function setupPlayerDrag(){
  const grip=$('player-grip'),player=$('player');
  let drag=null;
  $('player-dock').onclick=()=>{dockPlayer();$('player-float').focus();updateDockOffset()};
  $('player-float').onclick=()=>{
    const bounds=player.getBoundingClientRect();
    setPlayerPosition(bounds.left,bounds.top-36);$('player-dock').focus();updateDockOffset();
  };
  grip.addEventListener('pointerdown',e=>{
    if(e.button!==0||e.isPrimary===false)return;
    const r=player.getBoundingClientRect();
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,left:r.left,top:r.top,moved:false};
    grip.setPointerCapture(e.pointerId);
  });
  grip.addEventListener('pointermove',e=>{
    if(!drag||e.pointerId!==drag.id)return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(!drag.moved&&Math.hypot(dx,dy)<4)return;
    drag.moved=true;
    setPlayerPosition(drag.left+dx,drag.top+dy);
  });
  const finish=e=>{if(drag?.id===e.pointerId)drag=null};
  for(const type of ['pointerup','pointercancel','lostpointercapture'])grip.addEventListener(type,finish);
  grip.addEventListener('keydown',e=>{
    if(e.key==='Home'||e.key==='Escape'){e.preventDefault();dockPlayer();updateDockOffset();return}
    const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
    if(!delta)return;
    e.preventDefault();
    const r=player.getBoundingClientRect(),step=e.shiftKey?48:12;
    setPlayerPosition(r.left+delta[0]*step,r.top+delta[1]*step);
  });
}
function applyPlayerSize(){
  const player=$('player');
  if(!playerSize){player.style.width='';player.style.minHeight='';return}
  const maxWidth=document.documentElement.clientWidth||window.innerWidth;
  const maxHeight=window.innerHeight||document.documentElement.clientHeight;
  player.style.width=Math.max(Math.min(280,maxWidth),Math.min(playerSize.width,maxWidth))+'px';
  // The content determines the minimum height; never hide controls to shrink.
  player.style.minHeight=Math.max(0,Math.min(playerSize.height,maxHeight))+'px';
}
function resizePlayer(width,height,left,top){
  playerSize={width,height};
  applyPlayerSize();
  setPlayerPosition(left,top);
  updateDockOffset();
}
function resetPlayerSize(){
  playerSize=null;applyPlayerSize();updateDockOffset();
}
function setupPlayerResize(){
  const grip=$('player-resize'),player=$('player');
  let resize=null;
  grip.addEventListener('pointerdown',e=>{
    if(e.button!==0||e.isPrimary===false)return;
    const r=player.getBoundingClientRect();
    resize={id:e.pointerId,x:e.clientX,y:e.clientY,width:r.width,height:r.height,left:r.left,top:r.top,moved:false};
    grip.setPointerCapture(e.pointerId);
  });
  grip.addEventListener('pointermove',e=>{
    if(!resize||resize.id!==e.pointerId)return;
    const dx=e.clientX-resize.x,dy=e.clientY-resize.y;
    if(!resize.moved&&Math.hypot(dx,dy)<4)return;
    resize.moved=true;
    resizePlayer(resize.width+dx,resize.height+dy,resize.left,resize.top);
  });
  const finish=e=>{if(resize?.id===e.pointerId)resize=null};
  for(const type of ['pointerup','pointercancel','lostpointercapture'])grip.addEventListener(type,finish);
  grip.addEventListener('dblclick',resetPlayerSize);
  grip.addEventListener('keydown',e=>{
    if(e.key==='Home'||e.key==='Escape'){e.preventDefault();resetPlayerSize();return}
    const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
    if(!delta)return;
    e.preventDefault();
    const r=player.getBoundingClientRect(),step=e.shiftKey?48:12;
    resizePlayer(r.width+delta[0]*step,r.height+delta[1]*step,r.left,r.top);
  });
}
function updateDockOffset(){
  const player=$('player');
  if(playerSize&&!player.hidden)applyPlayerSize();
  if(floatingPosition&&!player.hidden)setPlayerPosition(floatingPosition.x,floatingPosition.y);
  document.documentElement.style.setProperty('--player-space',player.hidden?'0px':Math.ceil(player.getBoundingClientRect().height+12)+'px');
}
function playerStatus(message){
  const status=$('player-status');status.textContent=message;status.hidden=!message;updateDockOffset();
}
function updatePlayButtons(){
  const audio=$('player-audio');
  for(const button of document.querySelectorAll('.play-result')){
    const active=button.dataset.id===entryKey(current);
    const playing=active&&!audio.paused&&!audio.ended&&audio.hasAttribute('src');
    button.textContent=playing?'Ⅱ':'▶';
    button.title=(playing?'Pause ':'Play ')+button.dataset.song;
    button.setAttribute('aria-label',button.title);
    button.setAttribute('aria-pressed',String(playing));
    button.closest('.result')?.classList.toggle('is-current',active);
  }
}
function unloadAudio(){
  playbackGeneration++;trackIndex=0;
  const audio=$('player-audio');
  if(audio.hasAttribute('src')){audio.pause();audio.removeAttribute('src');audio.load()}
  audio.hidden=true;$('player-listen').hidden=!recording;
  playerStatus('');updatePlayButtons();
}
function cancelEpisodeQueue(){episodeQueue=null;$('queue-status').hidden=true; if(episodeDetail())renderBrowse();updateDockOffset()}
function queueMessage(){if(current)queueMessageFor(current)}
function nextEpisodeTrack(){
 if(!episodeQueue)return;
 const next=episodeQueue.remaining.shift();
 if(!next){const message=episodeQueue.event_id?'Episode playback complete.':'Results playback complete.';cancelEpisodeQueue();playerStatus(message);updatePlayButtons();return}
 episodeQueue.index++;startResult(next);queueMessage();
}
// Snapshot the sorted, filtered result list when playback begins. Batches of
// ten only affect the DOM, not the queue. Browsing does not replace a live queue.
function queueFromResult(r){
 cancelEpisodeQueue();
 if(!autoplayNext||episodeBrowser())return;
 const rows=resultRows.filter(recordingFor);
 const index=rows.findIndex(x=>entryKey(x)===entryKey(r));
 if(index<0)return;
 episodeQueue={event_id:episodeDetail()?episodeId:null,remaining:rows.slice(index+1),total:rows.length-index,index:1,uniquePerformances:performanceDateSort()};
 queueMessageFor(r);if(episodeDetail())renderBrowse();
}
function queueMessageFor(r){
 const q=episodeQueue;
 $('queue-status').hidden=!q;
 if(q)$('queue-status').textContent=(q.event_id?'Episode #'+r.program_number:'Results')+' · '+q.index+' of '+q.total+' matched '+(q.uniquePerformances?'performances':'selections');
 updateDockOffset();
}
function hasActiveFilters(){return Boolean(state.query||facets.some(k=>state[k]));}
function playAllResults(){
 if(episodeBrowser()||episodeDetail()||!hasActiveFilters())return;
 const rows=resultRows.filter(recordingFor);
 if(!rows.length)return;
 cancelEpisodeQueue();
 autoplayNext=true;$('autoplay-next').checked=true;
 episodeQueue={event_id:null,remaining:rows,total:rows.length,index:0,uniquePerformances:performanceDateSort()};
 nextEpisodeTrack();
}
function playEpisode(){
 if(episodeQueue?.event_id===episodeId){closePlayer();return}
 const rows=sortRows(scopedRows().filter(recordingFor),'sequence');
 if(!rows.length)return;
 autoplayNext=true;$('autoplay-next').checked=true;
 episodeQueue={event_id:episodeId,remaining:rows,total:rows.length,index:0};
 nextEpisodeTrack();renderBrowse();
}
function closePlayer(){
  cancelEpisodeQueue();
  current=null;recording=null;choices=[];unloadAudio();
  $('player').hidden=true;dockPlayer();updateDockOffset();
}
function trackMessage(){
  return recording?.tracks.length>1?'Track '+(trackIndex+1)+' of '+recording.tracks.length+' · '+recording.tracks[trackIndex].title:'';
}
function requestPlay(){
  const generation=++playbackGeneration,audio=$('player-audio');
  playerStatus('Loading audio…');
  audio.play().then(()=>{
    if(generation===playbackGeneration)playerStatus(trackMessage());
  }).catch(()=>{
    if(generation===playbackGeneration)playerStatus('Audio did not start. Try Play in the audio controls.');
  });
}
function playTrack(index){
  if(!current||!recording||index>=recording.tracks.length)return;
  trackIndex=index;
  const audio=$('player-audio');
  audio.hidden=false;$('player-listen').hidden=true;
  audio.src=recording.tracks[index].mp3_url;requestPlay();updateDockOffset();
}
function playResult(r){
  if(!recordingFor(r))return;
  if(entryKey(current)!==entryKey(r))queueFromResult(r);
  if(entryKey(current)===entryKey(r)){
    const audio=$('player-audio');
    if(!audio.hasAttribute('src')){if(!episodeQueue)queueFromResult(r);playTrack(0)}
    else if(audio.ended){queueFromResult(r);playTrack(0)}
    else if(audio.paused)requestPlay();
    else {playbackGeneration++;audio.pause();playerStatus(trackMessage())}
    return;
  }
  startResult(r);queueMessage();
}
function startResult(r){
  unloadAudio();current=r;fillSources(r);
  $('player-song').textContent=r.song;
  $('player-show').textContent=[chronological()?r.artist:null,GDCollections.displayDate(r),GDCollections.displayVenue(r),explorerLabel(r)].filter(Boolean).join(' · ');
  $('player').hidden=false;playTrack(0);updatePlayButtons();
}
function setupPlayer(){
  const audio=$('player-audio');
  setupPlayerDrag();
  setupPlayerResize();
  $('player-close').onclick=closePlayer;
  $('play-episode').onclick=playEpisode;
  $('play-all-results').onclick=playAllResults;
  $('player-listen').onclick=()=>{if(!episodeQueue&&current)queueFromResult(current);playTrack(0)};
  $('autoplay-next').checked=autoplayNext;
  $('autoplay-next').onchange=e=>{
    autoplayNext=e.target.checked;
    if(!autoplayNext)cancelEpisodeQueue();
    else if(current)queueFromResult(current);
    updateDockOffset();
  };
  $('player-source').onchange=e=>{
    const next=choices.find(r=>r.source_id===e.target.value);
    if(!next||next.source_id===recording?.source_id)return;
    recording=next;unloadAudio();
    e.target.title=next.upstream_identifier||'Select recording source';
  };
  audio.addEventListener('ended',()=>{
    if(!current||!recording)return;
    if(trackIndex+1<recording.tracks.length)playTrack(trackIndex+1);
    else if(episodeQueue)nextEpisodeTrack();
    else {playerStatus('Playback complete.');updatePlayButtons()}
  });
  audio.addEventListener('error',()=>{if(current&&audio.hasAttribute('src'))playerStatus('Audio could not load. Try another source.');updatePlayButtons()});
  audio.addEventListener('waiting',()=>{if(current&&audio.hasAttribute('src')&&!audio.paused)playerStatus('Loading audio…')});
  audio.addEventListener('playing',()=>{if(current){playerStatus(trackMessage());updatePlayButtons()}});
  for(const name of ['play','pause'])audio.addEventListener(name,updatePlayButtons);
  if(typeof ResizeObserver!=='undefined'){playerObserver=new ResizeObserver(updateDockOffset);playerObserver.observe($('player'))}
  window.addEventListener('resize',updateDockOffset);
}
async function loadPlayback(){
  const generation=++metadataGeneration,chosen=collection;
  try{
    const data=await GDCollections.playback(chosen);
    if(generation!==metadataGeneration||chosen!==collection)return;
    if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Invalid playback metadata');
    metadata=data;metadataReady=true;metadataFailed=false;render({preserveCount:true});
  }catch(err){
    if(generation!==metadataGeneration||chosen!==collection)return;
    metadataFailed=true;render({preserveCount:true});
    console.warn('Optional playback metadata unavailable:',err)
  }
}
// Poster metadata is optional and fetched only after a selection is opened.
let concertPosterData;
const posterUrl=value=>typeof value==='string'&&/^https:\/\/(?:www\.)?deadlists\.com\/posters\/[^\s]+$/i.test(value);
function loadConcertPosters(){
  if(!concertPosterData)concertPosterData=fetch('../concert-metadata.json',{cache:'no-cache'})
    .then(r=>r.ok?r.json():null)
    .then(data=>data?.schema_version===1&&data.key==='relisten_show_id'&&data.concerts&&typeof data.concerts==='object'&&!Array.isArray(data.concerts)?data.concerts:{})
    .catch(()=>({}));
  return concertPosterData;
}
function attachDetailPoster(r,details,actions){
  const chosen=collection;
  let attached=false;
  details.addEventListener('toggle',async()=>{
    if(!details.open||attached||!r.date||!metadata[r.id]?.show_id)return;
    const concerts=await loadConcertPosters();
    if(attached||!details.open||chosen!==collection||details.isConnected===false)return;
    const match=metadata[r.id];
    const concert=match?.show_id&&Object.hasOwn(concerts,match.show_id)?concerts[match.show_id]:null;
    const poster=concert?.poster;
    if(concert?.date!==r.date||concert.artist_id!==match?.artist_id||!posterUrl(poster?.thumbnail_url)||!posterUrl(poster?.detail_url))return;
    attached=true;
    const urls=[...new Set([poster.display_image_url,poster.thumbnail_url].filter(posterUrl))];
    const panel=el('div','detail-poster');
    const slot=el('div','detail-poster-slot');
    slot.append(el('span','detail-poster-placeholder','Loading poster…'));
    const credit=el('div','detail-poster-credit');
    const source=el('a','','DeadLists ↗');
    source.href=poster.detail_url;source.target='_blank';source.rel='noopener noreferrer';
    if(Array.isArray(poster.artist_credits)&&poster.artist_credits.length)credit.append(el('div','detail-poster-artist',poster.artist_credits.join(' · ')));
    credit.append(source);
    panel.append(slot,credit);
    actions.append(panel);actions.classList.toggle('has-poster',true);
    function tryImage(index){
      if(chosen!==collection||details.isConnected===false)return;
      const url=urls[index];
      if(!url){actions.replaceChildren(actions.children[0]);actions.classList.toggle('has-poster',false);return}
      const a=el('a','detail-poster-image-link');
      a.href=poster.detail_url;a.target='_blank';a.rel='noopener noreferrer';
      const img=el('img');img.alt='Concert poster · '+r.date;img.referrerPolicy='no-referrer';
      a.append(img);
      img.onload=()=>slot.replaceChildren(a);
      img.onerror=()=>tryImage(index+1);
      img.src=url;
    }
    tryImage(0);
  });
}
// A guest qualifier is a performance credit, not a separate song identity.
function guestCredit(r){
  const listed=r.song_as_listed;
  if(!listed||listed===r.song)return '';
  const m=listed.match(/^(.+?)\s+(\(?)(?:w\/\s*|with\s+|feat\.?\s+|featuring\s+)(.+)$/i);
  if(!m||canonicalSong(m[1].trim())!==r.song)return '';
  const name=(m[2]?m[3].replace(/\)\s*$/,''):m[3]).trim();
  return name?'w/ '+name:'';
}
function resultRow(r){
  const appearances=resultAppearances.get(r.id)||[r];
  const repeated=appearances.length>1;
  const broadcastCount=new Set(appearances.map(a=>a.event_id)).size;
  const card=el('article','result');
  const details=el('details');
  const summary=el('summary');
  const main=el('div');main.append(el('div','result-title',r.song));
  const guest=guestCredit(r);if(guest)main.append(el('div','result-guest',guest));
  const source=chronological()?GDCollections.sourceInfo(r):null;
  if(chronological()){
    const date=source?source.kind:GDCollections.displayDate(r);
    main.append(el('div','result-date',[r.artist,date].filter(Boolean).join(' · ')));
    if(r.venue||!source)main.append(el('div','result-venue',GDCollections.displayVenue(r)));
  }else main.append(el('div','result-date',GDCollections.displayDate(r)),el('div','result-venue',GDCollections.displayVenue(r)));
  if(repeated)main.append(el('div','result-date',broadcastCount===appearances.length?broadcastCount+' broadcasts':appearances.length+' selections in '+broadcastCount+' broadcast'+(broadcastCount===1?'':'s')));
  const metrics=el('div','result-metrics');
  if(r.votes!==null)metrics.append(el('div','votes',r.votes.toLocaleString()+' votes'));
  if(r.song_rank!==null)metrics.append(el('div','song-rank','Version #'+r.song_rank));
  const rankLabel=el('div','rank',(episodeDetail()?String(r.sequence_in_program):explorerLabel(r))+' ›');
  if(episodeTrackLabels())rankLabel.setAttribute('title',`Episode ${r.program_number}, selection ${r.sequence_in_program}`);
  summary.append(rankLabel,main);
  if(r.votes!==null||r.song_rank!==null)summary.append(metrics);
  details.append(summary);
  const actions=el('div','detail'),left=el('div','detail-main');
  actions.append(left);
  if(chronological()){
    const info=el('div','detail-info');
    if(repeated){
      // Keep every matching broadcast membership individually navigable.
      for(const a of appearances){
        const label=[a.program_number!=null?'#'+a.program_number+(a.sequence_in_program!=null?'.'+a.sequence_in_program:''):a.event_title,a.selection_date,a.part!=null?'Part '+a.part:null,a.host].filter(Boolean).join(' · ');
        const b=el('button','broadcast-appearance',label);b.type='button';
        b.setAttribute('aria-label','Explore episode '+label);b.onclick=()=>openEpisode(a.event_id);info.append(b);
      }
    }else{
      if(r.selection_date)info.append(el('div','result-date','Broadcast '+r.selection_date));
      const broadcast=[r.program_number?'#'+r.program_number:r.event_title,r.part!=null?'Part '+r.part:null,r.host].filter(Boolean).join(' · ');
      if(broadcast)info.append(el('div','result-date',broadcast));
    }
    if(source)info.append(el('div','result-venue',source.credit));
    if(metadataReady&&!recordingFor(r))info.append(el('div','match-note',GDCollections.recordingNote(r,metadata[r.id]?.status)));
    if(info.children.length)left.append(info);
  }
  for(const [key,label] of [['song','Explore song'],['date','Explore concert'],['year','Explore year'],['venue','Explore venue'],...(chronological()?[['artist','Explore artist'],['broadcast_year','Explore broadcast year']]:[])]){
    if(r[key]===null||(repeated&&key==='broadcast_year'))continue;const button=el('button','',label);button.type='button';button.onclick=()=>{setFacet(key,value(r,key),true); $('status').scrollIntoView({block:'nearest'});};left.append(button);
  }
  if(!chronological()&&metadata[r.id]&&!recordingFor(r)){
    left.append(el('span','match-note',GDCollections.recordingNote(r,metadata[r.id].status)));
  }
  if(repeated){
    for(const year of new Set(appearances.map(a=>a.broadcast_year).filter(Boolean))){
      const b=el('button','','Broadcast year '+year);b.type='button';
      b.onclick=()=>{setFacet('broadcast_year',year,true);$('status').scrollIntoView({block:'nearest'});};left.append(b);
    }
  }
  if(chronological()&&!episodeDetail()&&!repeated){const b=el('button','','Explore episode');b.type='button';b.onclick=()=>openEpisode(r.event_id);left.append(b)}
  attachDetailPoster(r,details,actions);
  details.append(actions);card.append(details);
  if(recordingFor(r)){
    card.classList.add('has-audio');
    const play=el('button','play-result','▶');play.type='button';
    play.dataset.id=entryKey(r);play.dataset.song=r.song;
    play.title='Play '+r.song;play.setAttribute('aria-label',play.title);
    play.setAttribute('aria-pressed','false');play.onclick=()=>playResult(r);
    card.append(play);
  }
  return card;
}
function groupEpisodes(rows){
 const groups=new Map();
 for(const r of rows){if(!groups.has(r.event_id))groups.set(r.event_id,{id:r.event_id,date:r.selection_date,number:r.program_number,host:r.host,rows:[]});groups.get(r.event_id).rows.push(r)}
 return [...groups.values()].sort((a,b)=>state.sort==='sequence'?a.number-b.number:b.number-a.number);
}
function episodeCard(g){
 const b=el('button','episode-card');b.type='button';b.onclick=()=>openEpisode(g.id);
 const top=el('div','episode-card-top');top.append(el('strong','','#'+g.number+' · '+g.date),el('span','episode-chevron','›'));
 const full=catalog.filter(r=>r.event_id===g.id), artists=[...new Set(full.map(r=>r.artist))];
 b.append(top);if(g.host)b.append(el('div','episode-host',g.host));b.append(el('div','episode-artists',artists.join(' · ')));
 const n=full.length,matched=full.filter(recordingFor).length;
 b.append(el('div','episode-count',n+' selections'+(metadataReady?' · '+matched+' matched':'')+(g.rows.length!==n?' · '+g.rows.length+' match filters':'')));
 return b;
}
function updateMoreControl(){
  const remaining=resultRows.length-visibleCount,host=$('more-results');
  host.hidden=remaining<=0;
  $('show-more').textContent='Show '+Math.min(resultBatchSize,Math.max(0,remaining))+' more';
  if(resultObserver){
    resultObserver.unobserve(host);
    if(remaining>0)resultObserver.observe(host);
  }
}
function appendResults(count=resultBatchSize){
  const end=Math.min(resultRows.length,visibleCount+count);
  const fragment=document.createDocumentFragment();
  for(let i=visibleCount;i<end;i++)fragment.append(episodeBrowser()?episodeCard(resultRows[i]):resultRow(resultRows[i]));
  $('results').append(fragment);
  visibleCount=end;
  updatePlayButtons();updateMoreControl();
}
function setupMoreResults(){
  $('show-more').onclick=()=>appendResults();
  if(typeof IntersectionObserver!=='undefined'){
    resultObserver=new IntersectionObserver(entries=>{
      if(entries.some(e=>e.isIntersecting)&&visibleCount<resultRows.length)appendResults();
    },{rootMargin:'0px 0px 150px 0px'});
  }
}
function render({preserveCount=false}={}){
  if(!ready)return;
  refreshOptions();renderChips();renderBrowse();
  const grouped=performanceDateSort();
  $('result-heading').textContent=episodeBrowser()?episodeLabel()+'s':chronological()&&!grouped?'Selections':'Performances';
  const rows=scopedRows();
  const sorted=episodeBrowser()?groupEpisodes(rows):sortRows(rows,state.sort);
  resultAppearances=grouped?groupPerformanceResults(sorted):new Map();
  resultRows=grouped?[...resultAppearances.values()].map(appearances=>appearances[0]):sorted;
  const songCount=new Set(rows.map(r=>r.song)).size,concertCount=new Set(rows.filter(r=>r.date).map(r=>r.artist+'|'+r.date)).size;
  $('status').replaceChildren(
    el('span','status-count',episodeBrowser()?resultRows.length.toLocaleString()+' '+episodeLabel().toLowerCase()+(resultRows.length===1?'':'s'):resultRows.length.toLocaleString()+(chronological()&&!grouped?' selection':' performance')+(resultRows.length===1?'':'s')+(grouped?' · '+rows.length.toLocaleString()+' selections':'')),
    el('span','status-context',' · '+songCount+' songs · '+concertCount+' concerts')
  );
  const playable=metadataReady&&!episodeBrowser()?resultRows.filter(recordingFor).length:0;
  if(metadataReady&&!episodeBrowser())$('status').append(el('span','status-playable',' · '+playable.toLocaleString()+' playable'));
  const playAll=$('play-all-results');
  playAll.hidden=episodeBrowser()||episodeDetail()||!hasActiveFilters();
  $('result-sort').hidden=episodeDetail();
  const hint=$('result-hint');
  hint.hidden=!rows.length;
  hint.textContent=episodeBrowser()?'Tap an episode to explore its selections.':grouped?(playable?'Tap a performance for details, or ▶ to listen.':'Tap a performance for details.'):playable?'Tap a selection for details, or ▶ to listen.':'Tap a selection for details.';
  playAll.disabled=playAll.hidden||!playable;
  playAll.textContent='▶ Play all'+(playable?' ('+playable.toLocaleString()+')':'');
  playAll.title=metadataReady?(playable?'Play all matched results in the current sort order':'No playable matches'):(metadataFailed?'Playback metadata unavailable':'Loading playback metadata');
  bars('years','year',rows,100,true);bars('songs','song',rows,8);bars('concerts','date',rows,8);bars('venues','venue',rows,8);
  const count=preserveCount?Math.max(resultBatchSize,visibleCount):resultBatchSize;
  visibleCount=0;
  $('results').replaceChildren();
  if(!resultRows.length)$('results').append(el('div','empty','No matching '+(episodeBrowser()?episodeLabel().toLowerCase()+'s':chronological()?'selections':'performances')+'. Clear or adjust filters.'));
  appendResults(count);
  syncURL();
}
function setSearchPanel(open){
  $('search-panel').hidden=!open;
  $('search-toggle').setAttribute('aria-expanded',String(open));
}
function setupSearch(){
  $('query').addEventListener('input',e=>{
    queryDraft=e.target.value;
    $('clear').disabled=!queryDraft&&!state.query&&!facets.some(k=>state[k]);
  });
  $('search-form').addEventListener('submit',e=>{
    e.preventDefault();
    state.query=$('query').value.trim();queryDraft=null;
    const words=state.query.toLowerCase().split(/\s+/);
    if(episodeBrowser()&&state.query&&catalog.some(r=>r.song===canonicalSong(state.query)||words.every(w=>[r.song,r.song_as_listed].filter(Boolean).join(' ').toLowerCase().includes(w)))){
      browseMode='songs';updateSortOptions();state.sort=defaultSort();
    }
    render();
    $('status').scrollIntoView({block:'nearest'});
  });
  $('search-toggle').onclick=()=>{
    setSearchPanel($('search-panel').hidden);
  };
  $('clear').onclick=()=>{clearFacets();render()};
}
async function init(){
  try{
    model=await GDCollections.load();
    selectCollection(new URLSearchParams(location.search).get('collection'));
    ready=true;loadState();
    $('collection').onchange=e=>{
      closePlayer();metadata={};metadataReady=false;metadataFailed=false;browseMode='episodes';episodeId='';episodeReturn=null;selectCollection(e.target.value);
      queryDraft=null;state={query:'',song:'',year:'',venue:'',date:'',artist:'',broadcast_year:'',host:'',sort:episodeBrowser()?'broadcast_newest':defaultSort()};
      render();loadPlayback();
    };
    for(const b of document.querySelectorAll('#browse-tabs button'))b.onclick=()=>setBrowse(b.dataset.mode);
    $('browse-value').onchange=e=>setFacet(primaryFacet(),e.target.value);
    $('back-episodes').onclick=backEpisodes;
    $('previous-episode').onclick=()=>moveEpisode(-1);
    $('next-episode').onclick=()=>moveEpisode(1);
    setupSearch();
    for(const k of facets)$(k).addEventListener('change',e=>setFacet(k,e.target.value));
    $('sort').onchange=e=>{state.sort=e.target.value;render()};
    const wide=matchMedia('(min-width:55rem)');
    setSearchPanel(wide.matches);
    const pickers=$('facet-pickers'),filtersToggle=$('filters-toggle'),chartsToggle=$('charts-toggle'),insights=$('insights');
    filtersToggle.onclick=()=>{
      const open=pickers.classList.toggle('is-open');
      filtersToggle.setAttribute('aria-expanded',String(open));
    };
    function showCharts(open){
      insights.open=open;chartsToggle.setAttribute('aria-expanded',String(open));
    }
    chartsToggle.onclick=()=>showCharts(!insights.open);
    insights.addEventListener('toggle',()=>chartsToggle.setAttribute('aria-expanded',String(insights.open)));
    showCharts(wide.matches);
    wide.addEventListener('change',e=>{
      pickers.classList.remove('is-open');filtersToggle.setAttribute('aria-expanded','false');
      showCharts(e.matches);
    });
    setupPlayer();setupMoreResults();render();loadPlayback();
  }catch(error){
    $('status').textContent='Catalog unavailable';
    $('error').hidden=false;$('error').textContent='Could not load collection-catalog.json. Serve the project directory over HTTP and open /explore/. '+error.message;
  }
}
if(typeof document!=='undefined')init();
if(typeof module!=='undefined')module.exports={matches,counts,sortRows};
