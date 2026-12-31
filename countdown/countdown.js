'use strict';
const $=id=>document.getElementById(id);
const colors=['#326d81','#695c9d','#3f806c','#8c6947','#566d97','#8d5f76','#527981','#7e7751','#5a6983','#5e8c78'];
let model,collection;
let catalog=[],frame=1,filter=null,timer=null,episodes=[],episodeStarts=new Map(),episodeSizes=new Map(),metadataGeneration=0;
let crewTimeline=null,crewActive='',crewDayActive='',crewLoadGeneration=0,crewLoadFailed=false;
const crewExpandedCharts=new Set();
const totalFrames=()=>morning()?(crewTimeline?.days.length||1):catalog.length;
let scope='cumulative',episodeQueue=null,metadataReady=false,metadataFailed=false;
const scopeModes=['episode','year','cumulative'];
function syncScopeControls(){
 for(const mode of scopeModes)$('scope-'+mode).setAttribute('aria-pressed',String(scope===mode));
}

const morning=()=>GDCollections.morningCrew?.(collection)===true;
const chronological=()=>collection?.kind==='chronological';
function defaultScope(){
 if(!chronological())return 'cumulative';
 const configured=collection?.ui?.default_chart_scope;
 if(scopeModes.includes(configured))return configured;
 return collection.id==='gdhour-2020-2026'?'episode':'cumulative';
}
const episodeLabel=()=>collection?.ui?.episode_label||'Broadcast';
let pilot={},currentPlaybackId=null,recording=null,recordingChoices=[],trackIndex=0,playerGeneration=0,playerOpen=false;
const fmt=n=>Number(n).toLocaleString();
const node=(tag,cls='',txt='')=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!== '')n.textContent=txt;return n};
function revealedRows(rows,n){return rows.slice(0,Math.max(1,Math.min(rows.length,n)))}
function aggregate(rows,key){
 const map=new Map();for(const r of rows){const k=String(r[key]??'Unknown');const prev=map.get(k);if(prev)prev.count++;else map.set(k,{key:k,count:1,row:r})}
 return [...map.values()].sort((a,b)=>b.count-a.count||a.key.localeCompare(b.key,'en'));
}
function matching(rows,f){return f?rows.filter(r=>String(r[f.key]??'Unknown')===f.value):rows}
const cumulativeEpisodeCharts=()=>chronological()&&scope==='episode'&&collection?.ui?.episode_chart_scope==='cumulative';
function rowsForScope(rows,r){
 if(!chronological()||scope==='cumulative')return rows;
 if(scope==='year')return rows.filter(x=>x.broadcast_year===r.broadcast_year);
 return catalog.filter(x=>x.event_id===r.event_id);
}
const availabilityColors={'Playback matched':'#367667','Not matched':'#966044','Non-concert recording':'#626ba1'};
function barColor(key){let hash=0;for(const letter of key)hash=(hash*31+letter.charCodeAt(0))>>>0;return colors[hash%colors.length]}
function setCrewFilter(next,selectedEntry=''){
 stopReplay();if(episodeQueue){stopEpisode();closePlayer()}
 if(!filter&&next)crewDayActive=crewActive;
 crewActive=next?selectedEntry:crewDayActive;filter=next;
 if(!next)crewDayActive='';
 render();$('recent').closest('.table-scroll').scrollTop=0;if(selectedEntry&&crewActive===selectedEntry)scrollPlaylistRow(selectedEntry);
}
function setFilter(key,value){if(morning()){setCrewFilter(filter?.key===key&&filter.value===value?null:{key,value});return}if(cumulativeEpisodeCharts()){stopReplay();if(episodeQueue){stopEpisode();closePlayer()}scope='cumulative';syncScopeControls();}filter=filter&&filter.key===key&&filter.value===value?null:{key,value};render()}
// Charts can be below the fold; show the freshly filtered results, not the slider.
function selectChartBar(key,value){
 setFilter(key,value);
 const heading=$('recent-title'),panel=heading.closest('.recent');
 $('recent').closest('.table-scroll').scrollTop=0;
 heading.focus({preventScroll:true});
 const rect=panel.getBoundingClientRect();
 if(rect.top<0||rect.bottom>window.innerHeight)panel.scrollIntoView({block:'start',inline:'nearest'});
}
function bars(id,key,rows){
 const all=aggregate(morning()?rows.filter(r=>r[key]!=null&&r[key]!==''):rows,key);
 const eligible=morning()?all.filter(d=>d.count>=2):all;
 const expanded=morning()&&crewExpandedCharts.has(id);
 const data=expanded?eligible:eligible.slice(0,10),host=$(id),max=Math.max(1,...data.map(d=>d.count));host.replaceChildren();
 const more=$(id+'-more');
 if(more){
  more.hidden=!morning()||eligible.length<=10;
  more.textContent=expanded?'See less':'See more ('+fmt(eligible.length-10)+')';
  more.setAttribute('aria-expanded',String(expanded));
  more.onclick=()=>{if(expanded)crewExpandedCharts.delete(id);else crewExpandedCharts.add(id);bars(id,key,rows);if(expanded)host.scrollTop=0};
 }
 if(morning()&&!data.length)host.append(node('p','chart-note','No entries with 2 or more recommendations.'));
 for(const item of data){
  const label=key==='date'?[item.key,item.row.venue].filter(Boolean).join(' · '):item.key;
  const b=node('button','bar');b.type='button';b.title=label+' ('+item.count+')';b.setAttribute('aria-label',b.title);
  b.setAttribute('aria-pressed',String(filter?.key===key&&filter.value===item.key));
  const fill=node('span','bar-fill');fill.style.setProperty('--width',100*item.count/max+'%');fill.style.setProperty('--color',key==='availability'?availabilityColors[item.key]||barColor(item.key):barColor(item.key));
  b.append(fill,node('span','bar-label',label),node('span','bar-count',fmt(item.count)+(key==='availability'?' · '+(100*item.count/rows.length).toFixed(1)+'%':'')));b.onclick=()=>selectChartBar(key,item.key);host.append(b);
 }
}
function yearChart(rows){
 const counts=new Map(aggregate(rows.filter(r=>Number.isInteger(r.year)),'year').map(d=>[Number(d.key),d.count]));const max=Math.max(1,...counts.values());const host=$('years');host.replaceChildren();
 const knownYears=(morning()?(crewTimeline?.posts||catalog):catalog).map(r=>r.year).filter(Number.isInteger);
 if(!knownYears.length)return;
 const first=Math.min(...knownYears),last=Math.max(...knownYears);host.style.setProperty('--year-count',last-first+1);
 for(let year=first;year<=last;year++){
  const count=counts.get(year)||0, b=node('button','year-bar');b.type='button';b.title=year+': '+count+(morning()?' recommendations':chronological()?' selections':' performances');b.setAttribute('aria-label',b.title);b.setAttribute('aria-pressed',String(filter?.key==='year'&&filter.value===String(year)));
  const area=node('div','year-area');area.style.setProperty('--height',100*count/max+'%');area.style.setProperty('--min-height',count?'2px':'0px');
  const fill=node('span','year-fill');area.append(fill);if(count&&(!chronological()||count===max))area.append(node('span','year-value',String(count)));
  b.append(area,node('span','year-label',(chronological()?year%10===0:year%5===0)||year===first||year===last?String(year):'·'));
  b.onclick=()=>selectChartBar('year',String(year));host.append(b);
 }
}
const hasVotes=()=>catalog.some(r=>r.votes!==null);
const label=r=>GDCollections.label(r,collection);
// Commentary is optional, keyed by original episode and selection ID.
let mayerCommentary=null,mayerCommentaryPromise=null,mayerOpenEntry=null;
const isMayer=()=>collection?.id==='mayer-2026';
function appendMayerParagraphs(body,text){
 if(typeof text!=='string'||!text.trim())return false;
 for(const paragraph of text.trim().split(/\n\s*\n/))body.append(node('p','',paragraph));
 return true;
}
function mayerTrackNote(row){
 const note=isMayer()&&row?mayerCommentary?.episodes?.[row.event_id]:null;
 const text=note?.tracks?.[row?.entry_id];
 return typeof text==='string'&&text.trim()?{text,speaker:note.speaker||row.host||'John Mayer'}:null;
}
function refreshMayerPlaylist(){
 if(!isMayer()||!catalog.length)return;
 const rows=revealedRows(catalog,frame);recent(rowsForScope(rows,rows.at(-1)));
}
function scrollPlaylistRow(id){
 const body=$('recent'),scroller=body.closest('.table-scroll');
 const row=[...body.rows].find(r=>r.dataset.entryId===id);
 if(!row||!scroller)return;
 const box=scroller.getBoundingClientRect(),rect=row.getBoundingClientRect();
 const header=scroller.querySelector('thead')?.getBoundingClientRect().height||0;
 const top=box.top+header;
 if(rect.top<top||rect.bottom>box.bottom){
  const visibleHeight=box.bottom-top;
  scroller.scrollTop+=rect.height>visibleHeight||rect.top<top?rect.top-top:rect.bottom-box.bottom;
 }
}
function toggleMayerNote(id){
 mayerOpenEntry=mayerOpenEntry===id?null:id;
 refreshMayerPlaylist();
 // Rebuilding a row must not lose keyboard focus or scroll the whole page.
 const row=[...$('recent').rows].find(r=>r.dataset.entryId===id);
 row?.querySelector('.playlist-note-toggle')?.focus({preventScroll:true});
 if(mayerOpenEntry===id)scrollPlaylistRow(id);
}
async function loadMayerCommentary(){
 if(!mayerCommentaryPromise)mayerCommentaryPromise=fetch('../mayer-commentary.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null)
  .then(data=>data?.schema_version===1&&data.collection_id==='mayer-2026'&&data.episodes&&typeof data.episodes==='object'?data:null).catch(()=>null);
 mayerCommentary=await mayerCommentaryPromise;
 if(isMayer()&&catalog.length){refreshMayerPlaylist();if(episodeQueue)scrollPlaylistRow(catalog[frame-1].entry_id);}
}
function recent(rows){
 const isEpisode=chronological()&&scope==='episode';
 const list=matching(rows,filter).slice();if(!isEpisode)list.reverse();
 const displayed=filter||isEpisode?list:list.slice(0,10),body=$('recent');body.replaceChildren();
 const active=catalog[frame-1];
 $('recent-title').textContent=filter?filter.value+' · '+list.length+' matches':isEpisode?'Episode #'+active.program_number+' playlist':(chronological()?(scope==='year'?'Last 10 of '+active.broadcast_year+' to date':'Last 10 selections'):'Last 10 performances');
 $('order-heading').textContent=isEpisode?'Track':chronological()?'Order':'Rank';
 $('track-heading').textContent=isEpisode?'Song / Artist':chronological()?'Song / Broadcast':'Song / Concert';
 $('clear-filter').hidden=!filter;
 const episodeRows=isEpisode?catalog.filter(x=>x.event_id===active.event_id):[];
 const playable=episodeRows.filter(x=>playableRecording(pilot[x.id])).length;
 $('play-episode').hidden=!isEpisode;
 updateBroadcastPlayButton(playable);
 $('episode-note').hidden=!isEpisode;
 $('episode-note').textContent=(metadataReady?playable+' of '+episodeRows.length+' matched':metadataFailed?'Recording metadata unavailable':'Loading recording metadata…')+' · Relisten recordings, not broadcast audio';
 if(!displayed.length){const tr=node('tr'),td=node('td','empty','No selections for this filter.');td.colSpan=hasVotes()?3:2;tr.append(td);body.append(tr);return}
 for(const r of displayed){
  const tr=node('tr'),rank=node('td','',isEpisode?String(r.sequence_in_program):label(r)),middle=node('td'),jump=node('button','jump',r.song);
  if(isEpisode&&r.entry_id===active.entry_id){tr.className='episode-current';jump.setAttribute('aria-current','true')}
  jump.type='button';jump.title='Jump to '+label(r);jump.onclick=()=>{stopReplay();jumpTo(catalog.findIndex(x=>x.entry_id===r.entry_id)+1)};
  middle.append(jump,node('div','row-date',isEpisode?[r.artist,r.part!=null?'Part '+r.part:null].filter(Boolean).join(' · '):chronological()?[r.artist,r.selection_date,'#'+r.program_number].filter(Boolean).join(' · '):GDCollections.displayDate(r)));
  if(isEpisode){
   const source=GDCollections.sourceInfo(r);
   if(source)middle.append(node('div','row-date',source.credit+' · '+source.kind));
   const matched=metadataReady&&!!playableRecording(pilot[r.id]);
   if(metadataReady&&!matched)middle.append(node('div','episode-track-status',GDCollections.recordingNote(r,pilot[r.id]?.status)));
  }
  if(isMayer()){
   tr.dataset.entryId=r.entry_id;
   const note=mayerTrackNote(r),expanded=!!note&&mayerOpenEntry===r.entry_id;
   const rankText=rank.textContent;rank.replaceChildren();
   const group=node('div','playlist-track-order');
   group.append(node('span','',rankText));
   if(note){
    const button=node('button','playlist-note-toggle',expanded?'⌄':'›');
    button.type='button';button.setAttribute('aria-expanded',String(expanded));
    button.setAttribute('aria-label',(expanded?'Hide':'Show')+' remarks for '+r.song);
    button.title=(expanded?'Hide':'Show')+' remarks';
    button.onclick=()=>toggleMayerNote(r.entry_id);group.append(button);
   }else group.append(node('span','playlist-note-spacer'));
   rank.append(group);
   if(expanded){
    const details=node('div','playlist-track-remarks');
    const name=note.speaker==='John Mayer'?'John':note.speaker;
    details.append(node('h3','',name+'’s remarks (summary)'));
    appendMayerParagraphs(details,note.text);middle.append(details);
   }
  }
  tr.append(rank,middle);if(hasVotes())tr.append(node('td','',r.votes===null?'—':fmt(r.votes)));body.append(tr)
 }
}
// Relisten v4 metadata is resolved ahead of time. Only Listen initiates an audio request.
function validRecording(rec){
 return rec&&Array.isArray(rec.tracks)&&rec.tracks.length&&
  rec.tracks.every(t=>typeof t.mp3_url==='string'&&t.mp3_url.startsWith('https://'));
}
function playableRecording(entry){
 return entry?.status==='matched'&&validRecording(entry.recording)?entry.recording:null;
}
function sourceType(rec){
 return ({SBD:'Soundboard',AUD:'Audience',Matrix:'Matrix'})[rec.recording_type]||'Unclassified';
}
function sourceLabel(rec){
 const archive=rec.upstream_identifier||'';
 const number=archive.match(/\.(\d{3,})\./)?.[1];
 const person=rec.taper||rec.transferrer;
 return [sourceType(rec),person,number?'#'+number:archive||rec.source_id].filter(Boolean).join(' · ');
}
function populateSources(entry){
 const select=$('source-select');select.replaceChildren();
 recording=playableRecording(entry);
 recordingChoices=recording?[recording,...(Array.isArray(entry.alternatives)?entry.alternatives.filter(validRecording):[])]:[];
 if(!recording){select.hidden=true;return}
 const groups=new Map();
 for(const rec of recordingChoices){
  const type=sourceType(rec);
  if(!groups.has(type)){
   const group=node('optgroup');group.label=type;groups.set(type,group);select.append(group);
  }
  const option=new Option(sourceLabel(rec),rec.source_id);
  option.title=rec.upstream_identifier||'';
  groups.get(type).append(option);
 }
 select.value=recording.source_id;
 select.title=recording.upstream_identifier||'Select recording source';
 select.hidden=false;
}
function playerStatus(message){
 $('playback-status').textContent=message;$('playback-status').hidden=!message;
}
function closePlayer(){
 playerGeneration++;playerOpen=false;trackIndex=0;
 const audio=$('audio');
 if(audio.hasAttribute('src')){audio.pause();audio.removeAttribute('src');audio.load()}
 audio.hidden=true;
 $('close-player').hidden=true;$('listen').hidden=!recording;
 playerStatus('');
}
function updatePlayback(row){
 if(currentPlaybackId===row.entry_id)return;
 closePlayer();currentPlaybackId=row.entry_id;
 const entry=pilot[row.id];populateSources(entry);
 $('playback').hidden=!entry&&!chronological();
 $('listen').hidden=!recording;
 if(entry&&!recording)playerStatus(GDCollections.recordingNote(row,entry.status));
 else if(chronological()&&!entry)playerStatus(metadataFailed?'Recording metadata unavailable.':'Loading recording metadata…');
}
function crewResultRows(){
 if(!crewTimeline)return [];
 if(filter)return matching(crewTimeline.posts,filter);
 return crewTimeline.byDay.get(crewTimeline.days[frame-1])||[];
}
function playableCrewRows(){
 return crewResultRows().filter(r=>r.playback_available!==false&&r.identity_status!=='unresolved'&&playableRecording(pilot[r.id]));
}
function updateCrewPlayButton(){
 const b=$('play-episode'),n=metadataReady?playableCrewRows().length:0,playing=!!episodeQueue?.crew;
 b.hidden=!crewTimeline;
 b.disabled=!playing&&(!metadataReady||!n);
 b.textContent=playing?'■ Stop':metadataReady?'▶ Play '+fmt(n)+(n===1?' track':' tracks'):'▶ Play tracks';
 b.title=playing?'Stop '+(episodeQueue.filtered?'results':'date')+' playback':metadataReady?'Play '+n+' playable recommendations in posting order':'Recording metadata loading';
}
function updateBroadcastPlayButton(n){
 const b=$('play-episode'),playing=!!episodeQueue;
 if(n===undefined)n=metadataReady&&catalog.length?catalog.filter(r=>r.event_id===catalog[frame-1]?.event_id&&playableRecording(pilot[r.id])).length:0;
 b.disabled=!playing&&(!metadataReady||!n);
 b.textContent=playing?'■ Stop':metadataReady?'▶ Play '+fmt(n)+(n===1?' track':' tracks'):'▶ Play tracks';
 b.title=playing?'Stop episode playback':metadataReady?'Play '+fmt(n)+' matched selections in broadcast order, starting at the first match':metadataFailed?'Recording metadata unavailable':'Recording metadata loading';
}
function stopEpisode(){
 episodeQueue=null;
 if(morning())updateCrewPlayButton();else if(chronological())updateBroadcastPlayButton();else $('play-episode').textContent='▶ Play tracks';
}
function finishEpisode(message){
 stopEpisode();closePlayer();render();playerStatus(message);
}
function advanceEpisode(){
 if(!episodeQueue)return;
 if(episodeQueue.crew){
  const next=episodeQueue.entries.shift();
  if(!next){finishEpisode(episodeQueue.filtered?'Results playback complete.':'Date playback complete.');return}
  crewActive=next.entry_id;render();scrollPlaylistRow(crewActive);playTrack(0);return;
 }
 const next=episodeQueue.positions.shift();
 if(next===undefined){finishEpisode('Episode playback complete.');return}
 if(isMayer())mayerOpenEntry=catalog[next-1]?.entry_id||null;
 jumpTo(next,true);if(isMayer())scrollPlaylistRow(mayerOpenEntry);playTrack(0);
}
function playEpisode(){
 if(episodeQueue){finishEpisode(morning()?(episodeQueue.filtered?'Results playback stopped.':'Date playback stopped.'):'Episode playback stopped.');return}
 stopReplay();closePlayer();
 if(morning()){
  const entries=playableCrewRows();
  if(!entries.length)return;
  currentPlaybackId=null;episodeQueue={crew:true,filtered:!!filter,entries};advanceEpisode();return;
 }
 filter=null;
 const current=catalog[frame-1];
 const positions=catalog.map((r,i)=>({r,i})).filter(({r})=>r.event_id===current.event_id&&playableRecording(pilot[r.id])).map(({i})=>i+1);
 if(!positions.length)return;
 episodeQueue={event_id:current.event_id,positions};
 advanceEpisode();
}
function playTrack(index){
 if(!recording||index>=recording.tracks.length)return;
 trackIndex=index;const generation=++playerGeneration;
 const audio=$('audio'),track=recording.tracks[index];
 playerOpen=true;audio.hidden=false;$('listen').hidden=true;$('close-player').hidden=false;
 playerStatus(recording.tracks.length>1?'Track '+(index+1)+' of '+recording.tracks.length+' · '+track.title:'Loading audio…');
 audio.src=track.mp3_url;
 audio.play().then(()=>{
  if(generation===playerGeneration)playerStatus(recording.tracks.length>1?'Track '+(index+1)+' of '+recording.tracks.length+' · '+track.title:'');
 }).catch(()=>{
  if(generation===playerGeneration)playerStatus('Audio did not start. Try Play in the audio controls.');
 });
}
function setupPlayback(){
 $('listen').onclick=()=>{stopReplay();stopEpisode();playTrack(0)};
 $('close-player').onclick=()=>{stopEpisode();closePlayer()};
 $('play-episode').onclick=playEpisode;
 $('source-select').onchange=e=>{
  const next=recordingChoices.find(rec=>rec.source_id===e.target.value);
  if(!next||next.source_id===recording?.source_id)return;
  stopReplay();stopEpisode();recording=next;closePlayer();
  e.target.title=next.upstream_identifier||'Select recording source';
 };
 $('audio').addEventListener('ended',()=>{
  if(!playerOpen||!recording)return;
  if(trackIndex+1<recording.tracks.length)playTrack(trackIndex+1);
  else if(episodeQueue)advanceEpisode();
  else playerStatus('Playback complete.');
 });
 $('audio').addEventListener('error',()=>{
  if(playerOpen)playerStatus('Audio could not load. Try again, or choose another performance.');
 });

}
async function loadPilot(){
 const generation=++metadataGeneration,chosen=collection;
 try{
  const data=await GDCollections.playback(chosen);
  if(generation!==metadataGeneration||collection!==chosen)return;
  if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Invalid playback data');
  pilot=data;metadataReady=true;currentPlaybackId=null;render();
 }catch(err){
  if(generation===metadataGeneration){metadataFailed=true;currentPlaybackId=null;render();console.warn(err)}
 }
}
function setupEpisodes(){
 episodes=collection.events||[];episodeStarts=new Map();episodeSizes=new Map();
 $('episode-controls').hidden=!chronological();
 if(!chronological())return;
 catalog.forEach((r,i)=>{if(!episodeStarts.has(r.event_id))episodeStarts.set(r.event_id,i+1);episodeSizes.set(r.event_id,(episodeSizes.get(r.event_id)||0)+1)});
 const select=$('episode');select.replaceChildren();let group,year;
 for(const event of episodes){
  const y=event.date.slice(0,4);
  if(y!==year){year=y;group=node('optgroup');group.label=y;select.append(group)}
  group.append(new Option(['#'+event.program_number,event.date,event.host,episodeSizes.get(event.id)+' selections'].filter(Boolean).join(' · '),event.id));
 }
}
function jumpEpisode(id){const n=episodeStarts.get(id);if(!n)return;stopReplay();filter=null;scope='episode';syncScopeControls();jumpTo(n)}
function updateEpisode(r){
 if(!chronological())return;
 $('episode').value=r.event_id;const index=episodes.findIndex(e=>e.id===r.event_id);
 $('previous-episode').disabled=index<=0;$('next-episode').disabled=index>=episodes.length-1;
 $('episode-position').textContent=['Selection '+r.sequence_in_program+' of '+episodeSizes.get(r.event_id),r.part!=null?'Part '+r.part:null,r.host].filter(Boolean).join(' · ');
}
// Optional concert artwork; never participates in playback or chart calculations.
let concertMetadata={},posterKey=null,posterGeneration=0,posterRequestTimer=null,pendingPosterRequest=null;
const posterCache=new Map(),posterCacheLimit=24,posterScrubDelay=140;
function cancelPosterRequest(){
 if(posterRequestTimer!==null)clearTimeout(posterRequestTimer);
 posterRequestTimer=null;pendingPosterRequest=null;
}
function flushPosterRequest(){
 const request=pendingPosterRequest;
 cancelPosterRequest();
 if(request)request();
}
function rememberPoster(url,img){
 posterCache.delete(url);posterCache.set(url,img);
 if(posterCache.size>posterCacheLimit)posterCache.delete(posterCache.keys().next().value);
}
const failedPosterUrls=new Set();
const posterUrl=value=>typeof value==='string'&&/^https:\/\/(?:www\.)?deadlists\.com\/posters\/[^\s]+$/i.test(value);
function posterFor(row,match){
 const concert=match?.show_id&&Object.hasOwn(concertMetadata,match.show_id)?concertMetadata[match.show_id]:null;
 const poster=concert?.poster;
 if(!row?.date||concert?.date!==row.date||concert.artist_id!==match?.artist_id||
    !posterUrl(poster?.thumbnail_url)||!posterUrl(poster?.detail_url))return null;
 return poster;
}
function updatePoster(row,defer=false){
 const slot=$('concert-poster');
 if(!slot)return;
 const match=pilot[row.id],poster=posterFor(row,match);
 const key=poster?JSON.stringify([match.show_id,poster.thumbnail_url,poster.detail_url,poster.display_image_url]):null;
 if(key===posterKey)return;
 posterKey=key;cancelPosterRequest();
 const generation=++posterGeneration;
 slot.replaceChildren(node('span','poster-placeholder','No poster'));
 if(!poster)return;
 const urls=[...new Set([poster.display_image_url,poster.thumbnail_url].filter(posterUrl))];
 function tryImage(index){
  if(generation!==posterGeneration)return;
  const url=urls[index];
  if(!url)return;
  if(failedPosterUrls.has(url)){tryImage(index+1);return}
  const link=node('a','poster-link');
  link.href=poster.detail_url;link.target='_blank';link.rel='noopener noreferrer';
  link.title=['Concert poster at DeadLists',...(Array.isArray(poster.artist_credits)?poster.artist_credits:[])].join(' · ');
  const cached=posterCache.get(url);
  const img=cached||node('img','poster-image');
  img.alt='Concert poster · '+row.date;
  img.referrerPolicy='no-referrer';
  link.append(img,node('span','poster-credit','DeadLists'));
  if(cached){rememberPoster(url,img);slot.replaceChildren(link);return}
  img.onload=()=>{
   if(generation===posterGeneration){rememberPoster(url,img);slot.replaceChildren(link)}
  };
  img.onerror=()=>{
   failedPosterUrls.add(url);
   tryImage(index+1);
  };
  // Only request artwork for the active selection. A failed larger image
  // falls back to the approved thumbnail, and stale requests cannot repaint.
  img.src=url;
 }
 const first=urls.find(url=>!failedPosterUrls.has(url));
 if(!first)return;
 if(defer&&!posterCache.has(first)){
  pendingPosterRequest=()=>tryImage(0);
  posterRequestTimer=setTimeout(flushPosterRequest,posterScrubDelay);
 }else tryImage(0);
}
async function loadConcertMetadata(){
 try{
  const response=await fetch('../concert-metadata.json',{cache:'no-cache'});
  if(!response.ok)return;
  const data=await response.json();
  if(data?.schema_version!==1||data.key!=='relisten_show_id'||!data.concerts||
     typeof data.concerts!=='object'||Array.isArray(data.concerts))return;
  concertMetadata=data.concerts;
  if(morning()){if(crewTimeline)renderMorning()}else if(catalog.length)updatePoster(catalog[frame-1]);
 }catch(_err){/* Optional artwork: leave the reserved placeholder. */}
}
function renderCardFilters(r){
 const inPlace=morning()||isMayer(),song=$('card-song-filter'),show=$('card-show-filter');
 $('song-link').hidden=inPlace||!r?.song;$('show-link').hidden=inPlace||!r?.date;
 song.hidden=!inPlace||!r?.song;show.hidden=!inPlace||!r?.date;
 const apply=(key,value)=>{if(morning())setCrewFilter({key,value},r.entry_id);else if(isMayer()&&(filter?.key!==key||filter.value!==value))setFilter(key,value)};
 song.onclick=inPlace&&r?.song?()=>apply('song',r.song):null;
 show.onclick=inPlace&&r?.date?()=>apply('date',r.date):null;
}
function renderMorning(deferPoster=false){
 const timeline=crewTimeline,day=timeline?.days[frame-1],all=day?timeline.byDay.get(day)||[]:[],list=crewResultRows();
 const r=list.find(x=>x.entry_id===crewActive)||list[0];crewActive=r?.entry_id||'';
 $('frame').value=String(frame);$('frame').max=totalFrames();$('frame').disabled=!timeline;
 $('position').textContent=day?GDCollections.crewDayLabel(day):'—';
 $('revealed').textContent=day?fmt(all.length)+' recommendations · ET':crewLoadFailed?'Recommendations unavailable':'Loading recommendations…';
 for(const id of ['prev','reset'])$(id).disabled=!timeline||frame===1;
 for(const id of ['next','finish'])$(id).disabled=!timeline||frame===totalFrames();
 $('replay').disabled=!timeline;$('current-heading').textContent='Selected performance';
 $('current-rank').hidden=true;$('current-artist').hidden=true;$('source-context').hidden=true;$('version-metric').hidden=true;
 $('current-song').textContent=r?r.song:day?(filter?'No matching recommendations':'No recommendations'):crewLoadFailed?'Recommendations unavailable':'Loading…';
 $('current-song').classList.toggle('long-title',Boolean(r&&r.song.length>40));
 $('current-date').textContent=r?GDCollections.displayDate(r):'';$('current-venue').textContent=r?(r.identity_status==='unresolved'?'Playback unavailable · performance not verified':r.playback_available===false?[GDCollections.displayVenue(r),'Playback unavailable'].join(' · '):GDCollections.displayVenue(r)):'';
 $('selection-info').textContent=r?[GDCollections.crewTime(r.post_ms)+' ET',...(r.curator_names||[])].join(' · '):'';$('selection-info').hidden=!r;
 $('metrics').hidden=!r||r.identity_status==='unresolved';$('votes-metric').hidden=!r||r.identity_status==='unresolved';$('current-votes').textContent=r&&r.identity_status!=='unresolved'?fmt(r.votes):'';$('votes-label').textContent='curator votes';
 renderCardFilters(r);
 const params={collection:collection.id};const url=(extra)=>'../explore/?'+new URLSearchParams({...params,...extra});
 const origin=day?{from_day:day,from_post:(filter?crewDayActive:r?.entry_id)||''}:{};
 $('explore-link').href=url(filter?{scope:'all',[filter.key]:filter.value,...origin}:day?{day}:{});$('explore-link').textContent='Explore recommendations ›';
 if(r&&r.playback_available!==false&&r.identity_status!=='unresolved'){updatePlayback(r);updatePoster(r,deferPoster)}else{if(currentPlaybackId){closePlayer();currentPlaybackId=null}recording=null;$('playback').hidden=true;updatePoster({id:null},deferPoster)}
 $('scope-note').hidden=true;$('song-chart-panel').hidden=false;
 document.documentElement.classList.remove('episode-layout');
 $('order-heading').textContent='Performance';$('track-heading').textContent='Concert date';$('votes-heading').hidden=true;
 $('recent').closest('table').classList.add('no-votes');
 $('recent-title').textContent=filter?filter.value+' · '+fmt(list.length)+' recommendations':day?'Recommendations on '+GDCollections.crewDayLabel(day):'Daily recommendations';
 $('clear-filter').hidden=!filter;updateCrewPlayButton();
 $('episode-note').hidden=!day;$('episode-note').textContent=(timeline?.coverageNote||'Recommended performances by the Morning Crew')+(filter?' · All dates · Posting order':'');
 const host=$('recent');host.replaceChildren();
 if(!list.length){const tr=node('tr'),td=node('td','empty',day?(filter?'No matching recommendations.':'No recommendations this day.'):crewLoadFailed?'Vote data unavailable.':'Loading…');td.colSpan=2;tr.append(td);host.append(tr)}
 for(const p of list){
   const tr=node('tr'),title=node('td'),date=node('td','',GDCollections.displayDate(p)),button=node('button','jump',p.song);tr.dataset.entryId=p.entry_id;
   const tooltip=GDCollections.crewTime(p.post_ms)+' ET';
   tr.title=tooltip;button.type='button';button.title=tooltip;button.setAttribute('aria-label',p.song+' · '+GDCollections.displayDate(p)+' · '+tooltip);
   if(p.entry_id===crewActive){tr.className='episode-current';button.setAttribute('aria-current','true')}
   button.onclick=()=>{stopReplay();if(episodeQueue){stopEpisode();closePlayer()}crewActive=p.entry_id;render()};
   title.append(button);if(filter)title.append(node('div','row-date','Shared '+GDCollections.crewDayLabel(p.recommendation_day)));if(p.playback_available===false)title.append(node('div','row-date','Playback unavailable'));tr.append(title,date);host.append(tr);
 }
 const chartRows=filter?(timeline?.posts||[]):day?timeline.through(day):[];
 bars('songs','song',chartRows);bars('concerts','date',chartRows);bars('venues','venue',chartRows);yearChart(chartRows);
 $('years-note').textContent=fmt(chartRows.length)+(filter?' recommendations · All dates':' recommendations through selected day');
 if(day){const query=new URLSearchParams({...params,day});const dayPost=filter?crewDayActive:crewActive;if(dayPost)query.set('post',dayPost);history.replaceState(null,'',location.pathname+'?'+query)}
}
async function loadMorning(requested,legacyRank){
 const generation=++crewLoadGeneration,chosen=collection;
 try{
  const [data,names]=await Promise.all([GDCollections.morningVotes(chosen),GDCollections.morningCurators()]);
  if(generation!==crewLoadGeneration||collection!==chosen)return;
  crewTimeline=GDCollections.morningTimeline(catalog,data,names,name=>GDCollections.canonicalSong(model,name));
  $('subtitle').textContent='Morning Crew · '+fmt(crewTimeline.recommendationCount)+' track & sequence recommendations · Playback via Relisten';
  let day=requested?.day,post=requested?.post;
  if(!day&&legacyRank){const r=catalog.find(r=>r.rank===legacyRank),p=r&&crewTimeline.byPerformance.get(r.id)?.at(-1);if(p){day=p.recommendation_day;post=p.entry_id}}
  const i=crewTimeline.days.indexOf(day);
  frame=i>=0?i+1:Math.max(1,crewTimeline.days.indexOf(crewTimeline.posts.at(-1)?.recommendation_day)+1);
  if(!crewTimeline.posts.length)frame=crewTimeline.days.length;
  crewActive=crewTimeline.byCandidate.get(post)?.entry_id||post||'';
  $('reset').textContent='First day';$('finish').textContent='Last day';$('reset').title='Jump to first day';$('finish').title='Jump to last day';
  render();
 }catch(err){if(generation===crewLoadGeneration&&collection===chosen){crewLoadFailed=true;console.warn(err);render()}}
}
function render(deferPoster=false){
 if(morning()){renderMorning(deferPoster);return}
 if(!catalog.length)return;
 const rows=revealedRows(catalog,frame),r=rows[rows.length-1];
 $('frame').value=String(frame);$('position').textContent=label(r);$('revealed').textContent=rows.length+' of '+catalog.length+(chronological()?'':' revealed');
 $('current-rank').hidden=false;renderCardFilters(r);$('explore-link').textContent='Explore performances ›';
 $('current-rank').textContent=label(r);$('current-song').textContent=r.song;$('current-date').textContent=GDCollections.displayDate(r);$('current-venue').textContent=GDCollections.displayVenue(r);
 $('current-artist').textContent=r.artist;$('current-artist').hidden=!chronological();
 const source=chronological()?GDCollections.sourceInfo(r):null;
 $('current-date').textContent=source?source.credit:GDCollections.displayDate(r);
 $('current-venue').textContent=source?source.kind:GDCollections.displayVenue(r);
 $('source-context').textContent=source&&r.venue?r.venue:'';$('source-context').hidden=!source||!r.venue;
 $('votes-metric').hidden=r.votes===null;$('version-metric').hidden=r.song_rank===null;
 $('metrics').hidden=r.votes===null&&r.song_rank===null;
 $('current-votes').textContent=r.votes===null?'':fmt(r.votes);$('current-song-rank').textContent=r.song_rank===null?'':'#'+r.song_rank;
 if($('votes-label'))$('votes-label').textContent=morning()?'curator votes':'fan votes';
 const selection=morning()?(r.last_recommended?'Last recommended '+r.last_recommended:''):[r.selection_date?'Broadcast '+r.selection_date:null,r.event_title,r.host].filter(Boolean).join(' · ');
 $('selection-info').textContent=selection;$('selection-info').hidden=!selection;
 const params=collection.id===model.defaultId?{}:{collection:collection.id};
 $('song-link').href='../explore/?'+new URLSearchParams({...params,song:r.song});$('show-link').href='../explore/?'+new URLSearchParams({...params,date:r.date||''});
 $('explore-link').href='../explore/'+(collection.id===model.defaultId?'':'?'+new URLSearchParams(params));
 updatePlayback(r);updatePoster(r,deferPoster);
 $('prev').disabled=frame===1;$('next').disabled=frame===catalog.length;
 $('reset').disabled=frame===1;$('finish').disabled=frame===catalog.length;
 const scoped=rowsForScope(rows,r);
 const episodeLayout=chronological()&&scope==='episode';
 const chartRows=cumulativeEpisodeCharts()?rows:scoped;
 document.documentElement.classList.toggle('episode-layout',episodeLayout);
 $('song-chart-panel').hidden=episodeLayout;
 $('scope-note').hidden=!chronological();
 $('scope-note').textContent=(scope==='year'?'Broadcast year '+r.broadcast_year+' to date':scope==='episode'?'Full '+episodeLabel().toLowerCase()+' #'+r.program_number:'Through current selection')+' · '+fmt(scoped.length)+' selections'+(cumulativeEpisodeCharts()?' · Cumulative charts through selection '+fmt(chartRows.length):'');
 recent(scoped);updateEpisode(r);
 if(chronological()){bars('songs','artist',chartRows);if(!episodeLayout)bars('concerts',isMayer()?'date':'song',isMayer()?chartRows.filter(x=>x.date):chartRows);bars('venues',isMayer()?'song':'availability',chartRows);$('years-note').textContent=fmt(chartRows.filter(x=>!Number.isInteger(x.year)).length)+' without known performance year · Hover for counts'}
 else{bars('songs','song',rows);bars('concerts','date',rows);bars('venues','venue',rows);$('years-note').textContent='Selected performances only'}
 yearChart(chartRows);
 const query=new URLSearchParams(params);query.set(collection.kind==='ranked'?'rank':'position',GDCollections.number(r,collection));if(chronological()){query.set('entry',r.entry_id);if(scope!==defaultScope())query.set('scope',scope);}
 history.replaceState(null,'',location.pathname+'?'+query);
}
function jumpTo(n,fromQueue=false,deferPoster=false){if(n===null||!Number.isFinite(n))return;if(!fromQueue&&episodeQueue){stopEpisode();closePlayer()}if(morning()){crewActive='';crewDayActive='';filter=null}const next=Math.max(1,Math.min(totalFrames(),n));if(isMayer()&&!fromQueue&&catalog[next-1]?.event_id!==catalog[frame-1]?.event_id)mayerOpenEntry=null;frame=next;render(deferPoster)}
function stopReplay(){if(timer!==null)clearInterval(timer);timer=null;$('replay').textContent='Replay';}
function replay(){if(timer!==null){stopReplay();return}stopEpisode();closePlayer();if(frame===totalFrames())jumpTo(1);$('replay').textContent='Pause replay';timer=setInterval(()=>{if(frame>=totalFrames()){stopReplay();return}jumpTo(frame+(chronological()?Number($('replay-speed').value):1));if(frame===totalFrames())stopReplay()},220)}
function activateCollection(id,requested,requestedScope,requestedDay){
 stopReplay();stopEpisode();closePlayer();filter=null;mayerOpenEntry=null;currentPlaybackId=null;pilot={};metadataReady=false;metadataFailed=false;
 crewLoadGeneration++;crewTimeline=null;crewActive='';crewDayActive='';crewLoadFailed=false;crewExpandedCharts.clear();
 collection=GDCollections.select(model,id);
 document.documentElement.classList.toggle('morning-crew',morning());
 document.documentElement.classList.toggle('mayer-countdown',isMayer());
 catalog=GDCollections.rows(model,collection);
 scope=chronological()&&['cumulative','year','episode'].includes(requestedScope)?requestedScope:defaultScope();syncScopeControls();
 document.documentElement.classList.toggle('chronological',chronological());
 if(collection.reveal_direction==='reverse')catalog.reverse();
 GDCollections.populate($('collection'),model,collection);
 const ranked=collection.kind==='ranked';
 setupEpisodes();
 $('current-heading').textContent=chronological()?'Current selection':'Current performance';
 $('songs-heading').textContent=morning()?'Recommendations by song':chronological()?'Selections by artist':'Performances by song';
 $('years-heading').textContent=morning()?'Recommendations by year':chronological()?'Selections by performance year':'Performances by year';
 $('concerts-heading').textContent=morning()?'Recommendations by concert date':isMayer()?'Selections by concert date':chronological()?'Selections by song':'Performances by concert';
 $('venues-heading').textContent=morning()?'Recommendations by venue':isMayer()?'Selections by song':chronological()?'Recording availability':'Performances by venue';
 $('track-heading').textContent=chronological()?'Song / Broadcast':'Song / Concert';
 $('replay-speed').value='1';
 $('heading').textContent='GD Explorer';
 $('subtitle').textContent=morning()?'Morning Crew · '+catalog.length+' recommended performances · Playback via Relisten':collection.ui?.subtitle||(collection.id==='fan-favorites'?'Most Popular Performances · '+catalog.length+' selected performances ranked by HeadyVersion fan votes · Playback powered by Relisten':collection.title+' · '+(collection.curator?.name||'')+' · '+episodes.length+' broadcasts · Published program logs · Relisten recordings');
 $('episode-label').textContent=episodeLabel();
 if(!morning()&&collection.ui?.source_url){const a=node('a','',collection.ui.source_label);a.href=collection.ui.source_url; $('subtitle').append(node('span','',' · '),a)}
 $('order-heading').textContent=ranked?'Rank':'Order';
 $('votes-heading').hidden=!hasVotes();
 $('recent').closest('table').classList.toggle('no-votes',!hasVotes());
 $('frame').max=catalog.length;
 $('reset').textContent=label(catalog[0]);$('finish').textContent=label(catalog.at(-1));
 $('finish').title='Jump to the last performance';
 const index=catalog.findIndex(r=>GDCollections.number(r,collection)===requested);
 frame=index>=0?index+1:ranked?catalog.length:1;
 $('frame').disabled=morning();$('replay').disabled=morning();$('frame').setAttribute('aria-label',morning()?'Recommendation day':'Countdown progress');
 $('prev').setAttribute('aria-label',morning()?'Previous recommendation day':'Previous reveal');$('next').setAttribute('aria-label',morning()?'Next recommendation day':'Next reveal');
 if(!morning())$('reset').title='Jump to the first performance';
 if(morning()){frame=1;$('reset').textContent='First day';$('finish').textContent='Last day';render();loadMorning(requestedDay,requested);loadPilot();}
 else{render();loadPilot();if(isMayer())loadMayerCommentary();}
}
// Chronological membership IDs survive historical backfills. Legacy GD Hour
// links used an ordinal from the 2020–2026 snapshot; translate that ordinal.
function requestedPosition(c,p){
 if(c.kind==='ranked')return Number(p.get('rank'));
 const stable=p.get('entry');
 if(stable){const e=c.entries.find(e=>e.id===stable);if(e)return e.sequence}
 const n=Number(p.get('position'));
 return c.legacy_position_offset&&n>0&&n<=c.legacy_position_count?n+c.legacy_position_offset:n;
}
async function init(){
 try{
 model=await GDCollections.load();
 const p=new URLSearchParams(location.search);
 const chosen=GDCollections.select(model,p.get('collection'));
 activateCollection(chosen.id,requestedPosition(chosen,p),p.get('scope'),{day:p.get('day'),post:p.get('post')});
 $('collection').onchange=e=>activateCollection(e.target.value);
 $('episode').onchange=e=>jumpEpisode(e.target.value);
 for(const mode of scopeModes)$('scope-'+mode).onclick=()=>{if(scope===mode)return;stopReplay();if(episodeQueue){stopEpisode();closePlayer()}scope=mode;syncScopeControls();filter=null;render()};
 $('previous-episode').onclick=()=>{const i=episodes.findIndex(e=>e.id===$('episode').value);if(i>0)jumpEpisode(episodes[i-1].id)};
 $('next-episode').onclick=()=>{const i=episodes.findIndex(e=>e.id===$('episode').value);if(i<episodes.length-1)jumpEpisode(episodes[i+1].id)};
 $('frame').oninput=e=>{stopReplay();jumpTo(Number(e.target.value),false,true)};$('frame').onchange=flushPosterRequest;$('prev').onclick=()=>{stopReplay();jumpTo(frame-1)};$('next').onclick=()=>{stopReplay();jumpTo(frame+1)};
 $('reset').onclick=()=>{stopReplay();jumpTo(1)};$('finish').onclick=()=>{stopReplay();jumpTo(totalFrames())};
 $('replay').onclick=replay;$('clear-filter').onclick=()=>{if(morning())setCrewFilter(null);else{filter=null;render()}};
 document.addEventListener('keydown',e=>{if(e.target.closest('input,button,a,select,textarea')||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();stopReplay();jumpTo(frame+(e.key==='ArrowRight'?1:-1))}});
 setupPlayback();render();loadConcertMetadata();
 }catch(err){$('error').hidden=false;$('error').textContent='Could not load the countdown. Serve the project directory over HTTP. '+err.message}
}
if(typeof document!=='undefined')init();
