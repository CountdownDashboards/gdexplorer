'use strict';
const $=id=>document.getElementById(id);
const colors=['#326d81','#695c9d','#3f806c','#8c6947','#566d97','#8d5f76','#527981','#7e7751','#5a6983','#5e8c78'];
let model,collection;
let catalog=[],frame=1,filter=null,timer=null;
let pilot={},currentPlaybackId=null,recording=null,recordingChoices=[],trackIndex=0,playerGeneration=0,playerOpen=false;
const fmt=n=>Number(n).toLocaleString();
const node=(tag,cls='',txt='')=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!== '')n.textContent=txt;return n};
function revealedRows(rows,n){return rows.slice(0,Math.max(1,Math.min(rows.length,n)))}
function aggregate(rows,key){
 const map=new Map();for(const r of rows){const k=String(r[key]);const prev=map.get(k);if(prev)prev.count++;else map.set(k,{key:k,count:1,row:r})}
 return [...map.values()].sort((a,b)=>b.count-a.count||a.key.localeCompare(b.key,'en'));
}
function matching(rows,f){return f?rows.filter(r=>String(r[f.key])===f.value):rows}
function barColor(key){let hash=0;for(const letter of key)hash=(hash*31+letter.charCodeAt(0))>>>0;return colors[hash%colors.length]}
function setFilter(key,value){filter=filter&&filter.key===key&&filter.value===value?null:{key,value};render()}
function bars(id,key,rows){
 const data=aggregate(rows,key).slice(0,10),host=$(id),max=Math.max(1,...data.map(d=>d.count));host.replaceChildren();
 for(const item of data){
  const label=key==='date'?item.key+' · '+item.row.venue:item.key;
  const b=node('button','bar');b.type='button';b.title=label+' ('+item.count+')';b.setAttribute('aria-label',b.title);
  b.setAttribute('aria-pressed',String(filter?.key===key&&filter.value===item.key));
  const fill=node('span','bar-fill');fill.style.setProperty('--width',100*item.count/max+'%');fill.style.setProperty('--color',barColor(item.key));
  b.append(fill,node('span','bar-label',label),node('span','bar-count',fmt(item.count)));b.onclick=()=>setFilter(key,item.key);host.append(b);
 }
}
function yearChart(rows){
 const counts=new Map(aggregate(rows,'year').map(d=>[Number(d.key),d.count]));const max=Math.max(1,...counts.values());const host=$('years');host.replaceChildren();
 const first=Math.min(...catalog.map(r=>r.year)),last=Math.max(...catalog.map(r=>r.year));host.style.setProperty('--year-count',last-first+1);
 for(let year=first;year<=last;year++){
  const count=counts.get(year)||0, b=node('button','year-bar');b.type='button';b.title=year+': '+count+' performances';b.setAttribute('aria-label',b.title);b.setAttribute('aria-pressed',String(filter?.key==='year'&&filter.value===String(year)));
  const area=node('div','year-area');area.style.setProperty('--height',100*count/max+'%');area.style.setProperty('--min-height',count?'2px':'0px');
  const fill=node('span','year-fill');area.append(fill);if(count)area.append(node('span','year-value',String(count)));
  b.append(area,node('span','year-label',year%5===0||year===first||year===last?String(year):'·'));
  b.onclick=()=>setFilter('year',String(year));host.append(b);
 }
}
const hasVotes=()=>catalog.some(r=>r.votes!==null);
const label=r=>GDCollections.label(r,collection);
function recent(rows){
 const list=matching(rows,filter).slice().reverse();const displayed=filter?list:list.slice(0,10),body=$('recent');body.replaceChildren();
 $('recent-title').textContent=filter?filter.value+' · '+list.length+' matches':'Last 10 performances';
 $('clear-filter').hidden=!filter;
 if(!displayed.length){const tr=node('tr'),td=node('td','empty','No performances revealed for this filter.');td.colSpan=hasVotes()?3:2;tr.append(td);body.append(tr);return}
 for(const r of displayed){
  const tr=node('tr'),rank=node('td','',label(r)),middle=node('td'),jump=node('button','jump',r.song);
  jump.type='button';jump.title='Jump to '+label(r); jump.onclick=()=>{stopReplay();jumpTo(catalog.findIndex(x=>x.entry_id===r.entry_id)+1)};
  middle.append(jump,node('div','row-date',r.date));tr.append(rank,middle);if(hasVotes())tr.append(node('td','',r.votes===null?'—':fmt(r.votes)));body.append(tr)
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
 $('playback').hidden=!entry;
 $('listen').hidden=!recording;
 if(entry&&!recording)playerStatus(entry.status==='ambiguous'?'Recording match needs review.':'No confirmed track match.');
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
 $('listen').onclick=()=>{stopReplay();playTrack(0)};
 $('close-player').onclick=closePlayer;
 $('source-select').onchange=e=>{
  const next=recordingChoices.find(rec=>rec.source_id===e.target.value);
  if(!next||next.source_id===recording?.source_id)return;
  stopReplay();recording=next;closePlayer();
  e.target.title=next.upstream_identifier||'Select recording source';
 };
 $('audio').addEventListener('ended',()=>{
  if(!playerOpen||!recording)return;
  if(trackIndex+1<recording.tracks.length)playTrack(trackIndex+1);
  else playerStatus('Playback complete.');
 });
 $('audio').addEventListener('error',()=>{
  if(playerOpen)playerStatus('Audio could not load. Try again, or choose another performance.');
 });

}
async function loadPilot(){
 try{
  const res=await fetch('../relisten-metadata.json');
  if(!res.ok)return;
  const data=await res.json();
  if(!data||typeof data!=='object'||Array.isArray(data))return;
  pilot=data;
  currentPlaybackId=null;
  updatePlayback(catalog[frame-1]);
 }catch(err){console.warn('Optional Relisten playback metadata unavailable:',err)}
}
function render(){
 if(!catalog.length)return;
 const rows=revealedRows(catalog,frame),r=rows[rows.length-1];
 $('frame').value=String(frame);$('position').textContent=label(r);$('revealed').textContent=rows.length+' of '+catalog.length+' revealed';
 $('current-rank').textContent=label(r);$('current-song').textContent=r.song;$('current-date').textContent=r.date;$('current-venue').textContent=r.venue;
 $('votes-metric').hidden=r.votes===null;$('version-metric').hidden=r.song_rank===null;
 $('metrics').hidden=r.votes===null&&r.song_rank===null;
 $('current-votes').textContent=r.votes===null?'':fmt(r.votes);$('current-song-rank').textContent=r.song_rank===null?'':'#'+r.song_rank;
 const selection=[r.selection_date?'Selected '+r.selection_date:null,r.event_title].filter(Boolean).join(' · ');
 $('selection-info').textContent=selection;$('selection-info').hidden=!selection;
 const params=collection.id===model.defaultId?{}:{collection:collection.id};
 $('song-link').href='../explore/?'+new URLSearchParams({...params,song:r.song});$('show-link').href='../explore/?'+new URLSearchParams({...params,date:r.date});
 $('explore-link').href='../explore/'+(collection.id===model.defaultId?'':'?'+new URLSearchParams(params));
 updatePlayback(r);
 $('prev').disabled=frame===1;$('next').disabled=frame===catalog.length;
 $('reset').disabled=frame===1;$('finish').disabled=frame===catalog.length;
 recent(rows);bars('songs','song',rows);bars('concerts','date',rows);bars('venues','venue',rows);yearChart(rows);
 const query=new URLSearchParams(params);query.set(collection.kind==='ranked'?'rank':'position',GDCollections.number(r,collection));
 history.replaceState(null,'',location.pathname+'?'+query);
}
function jumpTo(n){if(n===null||!Number.isFinite(n))return;frame=Math.max(1,Math.min(catalog.length,n));render()}
function stopReplay(){if(timer!==null)clearInterval(timer);timer=null;$('replay').textContent='Replay';}
function replay(){if(timer!==null){stopReplay();return}closePlayer();if(frame===catalog.length)jumpTo(1);$('replay').textContent='Pause replay';timer=setInterval(()=>{if(frame>=catalog.length){stopReplay();return}jumpTo(frame+1);if(frame===catalog.length)stopReplay()},220)}
function activateCollection(id,requested){
 stopReplay();closePlayer();filter=null;currentPlaybackId=null;
 collection=GDCollections.select(model,id);
 catalog=GDCollections.rows(model,collection);
 if(collection.reveal_direction==='reverse')catalog.reverse();
 GDCollections.populate($('collection'),model,collection);
 const ranked=collection.kind==='ranked';
 $('heading').textContent=ranked?'GD Performance Countdown':'GD Collection Explorer';
 $('subtitle').textContent=collection.id==='fan-favorites'?'Most Popular Performances · '+catalog.length+' selected performances ranked by HeadyVersion fan votes · Playback powered by Relisten':collection.title+' · '+(collection.description||collection.order_label);
 $('order-heading').textContent=ranked?'Rank':'Order';
 $('votes-heading').hidden=!hasVotes();
 $('recent').closest('table').classList.toggle('no-votes',!hasVotes());
 $('frame').max=catalog.length;
 $('reset').textContent=label(catalog[0]);$('finish').textContent=label(catalog.at(-1));
 $('finish').title='Jump to the last performance';
 const index=catalog.findIndex(r=>GDCollections.number(r,collection)===requested);
 frame=index>=0?index+1:ranked?catalog.length:1;
 render();
}
async function init(){
 try{
 model=await GDCollections.load();
 const p=new URLSearchParams(location.search);
 const chosen=GDCollections.select(model,p.get('collection'));
 activateCollection(chosen.id,Number(p.get(chosen.kind==='ranked'?'rank':'position')));
 $('collection').onchange=e=>activateCollection(e.target.value);
 $('frame').oninput=e=>{stopReplay();jumpTo(Number(e.target.value))};$('prev').onclick=()=>{stopReplay();jumpTo(frame-1)};$('next').onclick=()=>{stopReplay();jumpTo(frame+1)};
 $('reset').onclick=()=>{stopReplay();jumpTo(1)};$('finish').onclick=()=>{stopReplay();jumpTo(catalog.length)};
 $('replay').onclick=replay;$('clear-filter').onclick=()=>{filter=null;render()};
 document.addEventListener('keydown',e=>{if(e.target.closest('input,button,a,select,textarea')||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();stopReplay();jumpTo(frame+(e.key==='ArrowRight'?1:-1))}});
 setupPlayback();render();loadPilot();
 }catch(err){$('error').hidden=false;$('error').textContent='Could not load the countdown. Serve the project directory over HTTP. '+err.message}
}
if(typeof document!=='undefined')init();
