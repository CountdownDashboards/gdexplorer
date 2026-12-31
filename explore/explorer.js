'use strict';
const $ = id => document.getElementById(id);
const facets = ['episode_filter','song','year','venue','date','artist','broadcast_year','host','day','curator'];
const defaultLabels = {episode_filter:'All episodes',song:'All songs',year:'All years',venue:'All venues',date:'All concerts',artist:'All artists',broadcast_year:'All broadcast years',host:'All hosts',day:'All days',curator:'All curators'};
let sortNames = ['rank','date','newest','song','song_rank'];
let model,collection,metadataGeneration=0;
let crewRequestedPerformance='',crewRequestedConcert='',crewData=null,crewTimeline=null,crewFailed=false,crewView='performances',crewGeneration=0,crewConcertLimit=20;
let crewNames=new Map(),crewNamesById=new Map();
const curatorLabel=id=>crewNamesById.get(id)||'Curator';
let crewDefaultPending=false,crewSearchActive=false,crewLastDay='',crewCalendarMonth='';
const chartTabsByCollection=new Map(),chartOpenByView=new Map();
let chartRowsCache=[],chartsWide=false;
let explorationStack=[],reopeningEntry='',crewReturnToCountdown=null;
const morning=()=>GDCollections.morningCrew?.(collection)===true;
const dayMode=()=>morning()&&Boolean(state.day);
const crewDailyPlaylist=()=>morning()&&crewView==='performances'&&!crewSearchActive;
const facetValues=(r,k)=>k==='curator'?(r.curator_ids||[]):k==='day'?(r.recommendation_days||[]):k==='song'&&r.component_songs?[...new Set([r.song,...r.component_songs])]:[value(r,k)];
let browseMode='episodes',episodeId='',episodeAirDate='',episodeReturn=null,episodeQueue=null,metadataReady=false,metadataFailed=false,autoplayNext=true;
const mayer=()=>collection?.id==='mayer-2026';
const episodeFilterLabel=id=>{const e=collection?.events?.find(x=>x.id===id);return e?'#'+e.program_number+' · '+e.date:id};
const episodePlaylist=()=>chronological()&&episodeDetail()&&!hasActiveFilters();
const playlistMode=()=>crewDailyPlaylist()||episodePlaylist();
let lastEpisodeAiring=null;
let mayerCommentary=null,mayerCommentaryPromise=null;
const episodeBrowser=()=>chronological()&&browseMode==='episodes'&&!episodeId;
const episodeDetail=()=>chronological()&&browseMode==='episodes'&&!!episodeId;
const hostsEnabled=()=>!!collection?.ui?.host_filter;
const episodeLabel=()=>collection?.ui?.episode_label||'Broadcast';
const primaryFacet=()=>browseMode==='episodes'?(hostsEnabled()?'host':'broadcast_year'):browseMode==='songs'?'song':'artist';
const episodeRows=()=>catalog.filter(r=>r.event_id===episodeId);
const facetSource=(omit='')=>dayMode()||morning()&&omit==='day'?(crewTimeline?(omit==='day'?crewTimeline.posts:crewTimeline.byDay.get(state.day)||[]):[]):catalog;
const scopedRows=()=>facetSource().filter(r=>(!episodeDetail()||r.event_id===episodeId)&&matches(r,state));
const chronological=()=>collection?.kind==='chronological';
const canonicalSong=name=>GDCollections.canonicalSong?.(model,name)??name;
const canonicalArtist=name=>GDCollections.canonicalArtist?.(collection,name)??name;
const defaultSort=()=>morning()?(dayMode()?'posting_order':'recommendation_newest'):collection?.kind==='ranked'?'rank':'sequence';
const entryKey=r=>r?.entry_id||r?.id;
const episodeTrackLabels=()=>collection?.ui?.explorer_entry_label==='episode_track';
const explorerLabel=r=>morning()?(r.post?GDCollections.crewTime(r.post_ms)+' ET':''):episodeTrackLabels()&&r.program_number!=null&&r.sequence_in_program!=null?`E${r.program_number}·T${r.sequence_in_program}`:GDCollections.label(r,collection);
let catalog = [], ready = false;
const resultBatchSize=10;
let resultRows=[],visibleCount=0,resultObserver=null,resultAppearances=new Map();
const performanceDateSort=()=>chronological()&&!episodeBrowser()&&!episodeDetail()&&['date','newest'].includes(state.sort);
let metadata = {}, current = null, choices = [], recording = null, trackIndex = 0, playbackGeneration = 0, playerObserver = null;
// The queue is independent of the transport's explicit play/pause intent.
let playbackWanted=false, compactTransport=null;
let queryDraft=null;
let floatingPosition=null,playerSize=null;
let state = {query:'',song:'',year:'',venue:'',date:'',sort:'rank'};
const compareText = (a,b) => String(a).localeCompare(String(b),'en',{sensitivity:'base',numeric:true});
const value = (r,k) => String(r[k==='episode_filter'?'event_id':k]??'Unknown');
function matches(r, filters, omit='') {
  const q = canonicalArtist(filters.query.trim()).toLowerCase();
  if(q){
    const haystack=[r.song,r.song_as_listed,r.artist,r.artist_as_listed,r.date,r.venue,r.year,r.selection_date,r.event_title,r.source_context,r.host,...(r.component_songs||[])].filter(Boolean).join(' ').toLowerCase();
    const alias=canonicalSong(filters.query.trim());
    const exactAlias=alias!==filters.query.trim()&&!/(?:\s|\()(?:with\s|w\/|feat\.?\s)/i.test(filters.query)&&r.song===alias;
    if(!exactAlias&&!q.split(/\s+/).every(word=>haystack.includes(word)))return false;
  }
  return facets.every(k => k===omit || !filters[k] || facetValues(r,k).includes(filters[k]));
}
function counts(rows,key) {
  const map = new Map();
  rows.forEach(r => {const v=value(r,key); map.set(v,(map.get(v)||0)+1)});
  return [...map].map(([label,count])=>({label,count}));
}
const el = (tag, className='', text='') => {const node=document.createElement(tag); if(className) node.className=className; if(text) node.textContent=text; return node};
function sortRows(rows,sort) {
  const order=(a,b)=>(a.sequence??a.rank??Number.MAX_SAFE_INTEGER)-(b.sequence??b.rank??Number.MAX_SAFE_INTEGER)||compareText(a.entry_id,b.entry_id);
  const version=(a,b)=>(a.song_rank??Infinity)-(b.song_rank??Infinity)||0;
  return [...rows].sort((a,b)=>{
    if(sort==='rank'&&morning())return (b.votes??-1)-(a.votes??-1)||order(a,b);
    if(sort==='posting_order')return a.post_ms-b.post_ms||compareText(a.entry_id,b.entry_id);
    if(sort==='recommendation_oldest'&&a.first_post_ms!=null&&b.first_post_ms!=null)return a.first_post_ms-b.first_post_ms||order(a,b);
    if(sort==='recommendation_newest'&&a.last_post_ms!=null&&b.last_post_ms!=null)return b.last_post_ms-a.last_post_ms||order(a,b);
    if(sort==='recommendation_oldest') return compareText(a.first_recommended||'9999',b.first_recommended||'9999')||order(a,b);
    if(sort==='recommendation_newest') return compareText(b.last_recommended||'0000',a.last_recommended||'0000')||order(a,b);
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
  explorationStack=[];reopeningEntry='';crewReturnToCountdown=null;lastEpisodeAiring=null;
  collection=GDCollections.select(model,id);
  catalog=GDCollections.rows(model,collection);
  // Supply a compact label to the existing responsive picker without editing
  // catalog data or changing the full desktop collection title.
  const gdHour=model.collections.get('gdhour-2020-2026');
  const years=gdHour?.title.match(/\((\d{4})[–-](\d{4})\)/);
  if(years&&!gdHour.short_title)gdHour.short_title='GD Hour · '+years[1]+'–'+years[2].slice(-2);
  GDCollections.populate($('collection'),model,collection);
  $('collection-subtitle').textContent=morning()?'Morning Crew · '+catalog.length+' recommended performances':collection.ui?.explorer_subtitle||(chronological()?(collection.curator?.name||'')+' · '+catalog.length+' broadcast selections':'Grateful Dead · '+catalog.length+' selected performances');
 document.documentElement.classList.toggle('morning-crew',morning());
 document.documentElement.classList.toggle('fan-favorites',collection.id==='fan-favorites');
 $('recommendation-day-filter').hidden=!morning();$('curator-filter').hidden=true;crewNames=new Map();crewNamesById=new Map();
 crewDefaultPending=morning();crewSearchActive=false;crewLastDay='';
 crewView='performances';crewRequestedPerformance='';crewRequestedConcert='';crewData=null;crewTimeline=null;crewFailed=false;crewConcertLimit=20;
 if($('crew-concert-sort'))$('crew-concert-sort').value='rank';
 loadCrewVotes();
 if(mayer())loadMayerCommentary();
 $('host-filter').hidden=!hostsEnabled();document.documentElement.classList.toggle('has-hosts',hostsEnabled());
 $('artist-filter').hidden=!(chronological()||morning());$('broadcast-year-filter').hidden=!chronological()||mayer();
 $('browse-tabs').hidden=!chronological();
 chartRowsCache=[];
 const n=morning()?'Recommendations':chronological()?'Selections':'Performances';$('artists-heading').textContent=n+' by artist';$('years-heading').textContent=n+' by '+(chronological()?'performance ':'')+'year';$('songs-heading').textContent=n+' by song';$('concerts-heading').textContent=n+(morning()?' by concert date':' by concert');$('venues-heading').textContent=n+' by venue';
 $('year-label').textContent=chronological()?'Performance year':'Year';$('result-heading').textContent=chronological()?'Selections':'Performances';
 $('query').placeholder=chronological()?'Song, artist, date or venue':'Song, date or venue';
 document.documentElement.classList.toggle('chronological',chronological());
  updateSortOptions();
  $('collection-note').textContent=morning()?'Recommended performances by the Morning Crew':collection.ui?.note||(collection.id==='fan-favorites'?'Most Popular Performances · HeadyVersion fan votes · Playback powered by Relisten.':'Published Grateful Dead Hour program logs · Playback via Relisten recordings.');
  if(!morning()&&collection.ui?.source_url){const a=el('a','collection-source',collection.ui.source_label);a.href=collection.ui.source_url;$('collection-note').append(el('span','',' · '),a)}
}
function updateSortOptions(){
  const options=[[defaultSort(),morning()?'Curator votes':collection.id==='fan-favorites'?'Fan votes':collection.kind==='ranked'?'Rank':collection.order_label],['date','Oldest concert'],['newest','Newest concert'],['song','Song A–Z']];
  if(morning())options.splice(0,options.length,...(dayMode()?[['posting_order','Posting order']]:[['recommendation_newest','Newest recommendation'],['recommendation_oldest','Oldest recommendation'],['rank','Most curator votes'],['date','Oldest concert'],['newest','Newest concert'],['song','Song A–Z']]));
  if(!morning()&&!chronological()&&catalog.some(r=>r.song_rank!=null))options.push(['song_rank','Version rank']);
  if(chronological())options.push(['broadcast_newest','Newest broadcast']);
  if(episodeBrowser())options.splice(0,options.length,['broadcast_newest','Newest broadcast'],['sequence','Oldest broadcast']);
  if(episodeDetail())options.splice(0,options.length,['sequence','Broadcast order']);
  sortNames=options.map(x=>x[0]);
  $('sort').replaceChildren(...options.map(([key,label])=>new Option(label,key)));
}
function loadState() {
  const p=new URLSearchParams(location.search);
  for (const k of [...facets,'query']) state[k]=p.get(k)||'';
  if(state.day&&(!/^\d{4}-\d{2}-\d{2}$/.test(state.day)||!Number.isFinite(Date.parse(state.day))))state.day='';
  state.artist=canonicalArtist(state.artist);
  state.song=canonicalSong(state.song);
  if(chronological()){
    episodeId=catalog.some(r=>r.event_id===p.get('episode'))?p.get('episode'):'';
    episodeAirDate=episodeId&&mayer()&&episodeSequence().some(e=>e.id===episodeId&&e.air_date===p.get('airing'))?p.get('airing'):'';
    browseMode=episodeId?'episodes':['episodes','songs','artists'].includes(p.get('browse'))?p.get('browse'):state.song?'songs':state.artist?'artists':(state.date||state.venue||state.year||state.query)?'songs':'episodes';
  }
  if(chronological()){
    if(mayer())state.broadcast_year='';
    if(!episodeId)browseMode='songs';
  }else state.episode_filter='';
  if(chronological()&&!p.has('episode')&&!p.has('browse')&&!p.has('sort')&&!state.query&&!facets.some(k=>state[k]))defaultEpisode();
  updateSortOptions();
  state.sort=sortNames.includes(p.get('sort'))?p.get('sort'):(episodeBrowser()||chronological()&&!episodeDetail())?'broadcast_newest':defaultSort();
  if(!chronological()&&!morning())state.artist='';
  if(!chronological())state.broadcast_year='';
  if(!hostsEnabled())state.host='';
  if(!morning()){state.day='';state.curator=''}
  if(morning()){
    crewRequestedPerformance=p.get('posts')||'';crewRequestedConcert=p.get('concert')||'';
    const day=p.get('from_day'),post=p.get('from_post')||'';
    crewReturnToCountdown=day&&/^\d{4}-\d{2}-\d{2}$/.test(day)&&Number.isFinite(Date.parse(day))?{day,post}:null;
  }
  if(morning()&&p.get('view')==='concerts'){crewView='concerts';if($('crew-concert-sort')&&Array.from($('crew-concert-sort').options).some(o=>o.value===p.get('concert_sort')))$('crew-concert-sort').value=p.get('concert_sort');}
  for(const k of facets) if(!morning()&&k!=='day'&&k!=='curator'&&state[k]&&!catalog.some(r=>facetValues(r,k).includes(state[k]))) state[k]='';
  if(morning()){
    crewDefaultPending=crewView!=='concerts'&&!state.day&&p.get('scope')!=='all'&&!p.has('sort')&&!state.query&&!facets.some(k=>k!=='day'&&state[k])&&!crewRequestedPerformance;
    crewSearchActive=crewView==='performances'&&(p.get('scope')==='all'||!state.day&&!crewDefaultPending);
  }
}
function syncURL() {
  const p=new URLSearchParams();
  if(collection.id!==model.defaultId)p.set('collection',collection.id);
  if(chronological()){p.set('browse',browseMode);if(episodeDetail()){p.set('episode',episodeId);if(mayer()&&currentEpisodeAiring()?.is_replay)p.set('airing',currentEpisodeAiring().air_date)}}
  for(const k of [...facets,'query','sort']) if(state[k]&&(k!=='sort'||state.sort!==defaultSort())) p.set(k,state[k]);
  if(morning()&&crewView==='performances'&&crewSearchActive)p.set('scope','all');
  if(morning()&&crewReturnToCountdown){p.set('from_day',crewReturnToCountdown.day);if(crewReturnToCountdown.post)p.set('from_post',crewReturnToCountdown.post)}
  if(morning()&&crewView==='concerts'){p.set('view','concerts');if($('crew-concert-sort').value!=='rank')p.set('concert_sort',$('crew-concert-sort').value);}
  if(morning()&&crewView==='performances'&&crewRequestedPerformance)p.set('posts',crewRequestedPerformance);
  if(morning()&&crewView==='concerts'&&crewRequestedConcert)p.set('concert',crewRequestedConcert);
  const qs=p.toString(); history.replaceState(null,'',location.pathname+(qs?'?'+qs:'')+location.hash);
}
function refreshOptions() {
  for (const k of facets) {
    if(['day','curator'].includes(k)&&!morning())continue;
    if(k==='episode_filter'&&!chronological())continue;
    if((k==='artist'&&!chronological()&&!morning())||(k==='broadcast_year'&&(!chronological()||mayer()))||(k==='host'&&!hostsEnabled()))continue;
    const control=$(k), eligible=facetSource(k).filter(r=>(!episodeDetail()||r.event_id===episodeId)&&matches(r,state,k));
    const playableFacet=!morning()&&(k==='song'||k==='artist');
    const optionRows=playableFacet?(metadataReady?eligible.filter(recordingFor):[]):k==='host'&&episodeBrowser()?[...new Map(eligible.map(r=>[r.event_id,r])).values()]:eligible;
    const options=morning()&&['song','day','curator'].includes(k)?[...optionRows.reduce((m,r)=>{for(const v of facetValues(r,k))m.set(v,(m.get(v)||0)+1);return m},new Map())].map(([label,count])=>({label,count})):counts(optionRows,k);
    if(k==='day'&&crewTimeline)for(const day of crewTimeline.days)if(!options.some(o=>o.label===day))options.push({label:day,count:0});
    options.sort((a,b)=>k==='episode_filter'?compareText(b.label,a.label):k==='day'?compareText(b.label,a.label):compareText(k==='curator'?curatorLabel(a.label):a.label,k==='curator'?curatorLabel(b.label):b.label));
    // A historical deep link or chart pivot is allowed even when its selection
    // has zero playable recordings. Keep that current choice until cleared.
    if(state[k]&&!options.some(x=>x.label===state[k])) options.push({label:state[k],count:0,currentOnly:true});
    const pending=playableFacet&&!metadataReady;
    control.replaceChildren(new Option(pending?(metadataFailed?'Playback unavailable':'Checking playback…'):defaultLabels[k],''));
    for(const item of options) {
      const suffix=item.currentOnly&&playableFacet?(metadataReady?' (0 playable)':''):' ('+item.count.toLocaleString()+')';
      control.add(new Option((k==='day'?GDCollections.crewDayLabel(item.label):k==='curator'?curatorLabel(item.label):k==='episode_filter'?episodeFilterLabel(item.label):item.label)+suffix,item.label));
    }
    control.value=state[k];
    control.disabled=k==='day'?!crewTimeline:k==='curator'?!crewNames.size:pending&&!state[k];
    control.title=playableFacet?'Counts reflect playable selections in the current filters.':'';
  }
  $('query').value=queryDraft??state.query; $('sort').value=state.sort;
}
function clearFacets(){const hadDay=dayMode();crewRequestedPerformance='';for(const k of facets)state[k]='';state.query='';queryDraft=null;if(hadDay){state.sort=defaultSort();updateSortOptions()}}
function latestCrewDay(){return crewTimeline?.posts.at(-1)?.recommendation_day||crewTimeline?.days.at(-1)||''}
function crewDayRows(){return crewTimeline?.byDay.get(state.day)||[]}
function closeCrewCalendar(restoreFocus=false){
  $('crew-calendar').hidden=true;$('crew-day-picker').setAttribute('aria-expanded','false');crewCalendarMonth='';
  if(restoreFocus)$('crew-day-picker').focus();
}
function shiftCrewMonth(month,delta){
  const date=new Date(month+'-01T00:00:00Z');date.setUTCMonth(date.getUTCMonth()+delta);
  return date.toISOString().slice(0,7);
}
function crewCalendarDayButton(day){return document.getElementById('crew-calendar-day-'+day)}
function renderCrewCalendar(){
  const days=crewTimeline?.days||[];
  if(!crewCalendarMonth||!days.length)return;
  const month=crewCalendarMonth,first=new Date(month+'-01T00:00:00Z'),host=$('crew-calendar-days');
  $('crew-calendar-month').textContent=new Intl.DateTimeFormat('en-US',{month:'long',year:'numeric',timeZone:'UTC'}).format(first);
  $('crew-calendar-prev').disabled=month<=days[0].slice(0,7);
  $('crew-calendar-next').disabled=month>=days.at(-1).slice(0,7);
  const next=new Date(shiftCrewMonth(month,1)+'-01T00:00:00Z');
  const monthLength=(next-first)/86400000;host.replaceChildren();
  for(let i=0;i<first.getUTCDay();i++)host.append(el('span','crew-calendar-blank'));
  for(let i=1;i<=monthLength;i++){
    const day=month+'-'+String(i).padStart(2,'0'),n=crewTimeline.byDay.get(day)?.length||0,valid=day>=days[0]&&day<=days.at(-1);
    const b=el('button','crew-calendar-day'+(!n?' is-empty':''),String(i));
    b.id='crew-calendar-day-'+day;b.type='button';b.disabled=!valid;
    b.setAttribute('aria-label',GDCollections.crewDayLabel(day)+' · '+n+' recommendation'+(n===1?'':'s'));
    b.setAttribute('aria-pressed',String(day===state.day));
    if(day===state.day)b.setAttribute('aria-current','date');
    b.onclick=()=>{closeCrewCalendar(true);openCrewDay(day)};
    b.onkeydown=e=>{
      const delta={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}[e.key];
      if(delta==null)return;
      e.preventDefault();
      const target=new Date(Date.parse(day+'T00:00:00Z')+delta*86400000).toISOString().slice(0,10);
      if(target<days[0]||target>days.at(-1))return;
      if(target.slice(0,7)!==crewCalendarMonth){crewCalendarMonth=target.slice(0,7);renderCrewCalendar()}
      crewCalendarDayButton(target)?.focus();
    };
    host.append(b);
  }
}
function toggleCrewCalendar(){
  if(!$('crew-calendar').hidden){closeCrewCalendar(true);return}
  const day=state.day||latestCrewDay();if(!day||!crewTimeline)return;
  crewCalendarMonth=day.slice(0,7);$('crew-calendar').hidden=false;
  $('crew-day-picker').setAttribute('aria-expanded','true');renderCrewCalendar();
  crewCalendarDayButton(day)?.focus();
}
function moveCrewCalendar(delta){
  if(!crewCalendarMonth||!crewTimeline?.days.length)return;
  const target=shiftCrewMonth(crewCalendarMonth,delta);
  if(target<crewTimeline.days[0].slice(0,7)||target>crewTimeline.days.at(-1).slice(0,7))return;
  crewCalendarMonth=target;renderCrewCalendar();
}
function openCrewDay(day){
  crewSearchActive=false;
  explorationStack=[];reopeningEntry='';crewReturnToCountdown=null;closeCrewCalendar();
  if(!crewTimeline){crewDefaultPending=true;crewView='performances';render();return}
  if(!crewTimeline.days.includes(day))day=latestCrewDay();
  clearFacets();crewView='performances';crewDefaultPending=false;state.day=day;crewLastDay=day;
  state.sort=defaultSort();updateSortOptions();render();
}
function moveCrewDay(delta){
  const i=crewTimeline?.days.indexOf(state.day)??-1,day=crewTimeline?.days[i+delta];
  if(i>=0&&day)openCrewDay(day);
}
function searchAllCrewDates(){
  crewSearchActive=true;
  explorationStack=[];reopeningEntry='';crewReturnToCountdown=null;closeCrewCalendar();
  if(state.day)crewLastDay=state.day;
  crewDefaultPending=false;crewView='performances';clearFacets();state.sort=defaultSort();updateSortOptions();
  $('facet-pickers').classList.remove('is-open');
  for(const id of ['filters-toggle','crew-filters-toggle'])$(id).setAttribute('aria-expanded','false');
  if(!chartsWide)chartOpenByView.set(chartScopeKey(),false);
  setSearchPanel(true);render();window.scrollTo(0,0);
}
function toggleCrewSearch(){
  if(crewSearchActive){openCrewDay(state.day||crewLastDay||crewReturnToCountdown?.day||latestCrewDay());window.scrollTo(0,0);}
  else searchAllCrewDates();
}
function renderCrewDayNav(){
  const active=morning()&&crewView==='performances',daily=crewDailyPlaylist(),nav=$('crew-date-bar');
  nav.hidden=!active;document.documentElement.classList.toggle('morning-day',daily);
  $('filter-section').hidden=daily;
  $('search-panel-heading').hidden=active;
  $('crew-play-date').hidden=!daily;$('crew-explore-collection').hidden=!daily;$('crew-filters-toggle').hidden=!active||daily;
  if(!daily){closeCrewCalendar();$('crew-expand-all').hidden=true}
  if(!active)return;
  setSearchPanel(crewSearchActive);
  $('crew-day-stepper').hidden=!daily;
  const toggle=$('crew-search-all');
  toggle.hidden=daily;toggle.textContent=crewSearchActive?'‹ Daily Playlist':'Search & filters';
  toggle.setAttribute('aria-pressed',String(crewSearchActive));
  toggle.title=crewSearchActive?'Return to daily recommendations':'Search and filter the full Morning Crew collection';
  $('crew-show-day').hidden=!daily||!dayMode()||!(state.query||facets.some(k=>k!=='day'&&state[k]));
  const picker=$('crew-day-picker'),days=crewTimeline?.days||[],i=days.indexOf(state.day);
  picker.textContent=state.day?GDCollections.crewDayLabel(state.day)+' ▾':'Choose date ▾';picker.disabled=!days.length;
  picker.setAttribute('aria-label',state.day?'Choose recommendation date, '+GDCollections.crewDayLabel(state.day):'Choose recommendation date');
  $('crew-prev-day').disabled=i<=0;$('crew-next-day').disabled=i<0||i>=days.length-1;
  const playing=Boolean(state.day&&episodeQueue?.recommendation_day===state.day),n=metadataReady?crewDayRows().filter(recordingFor).length:0;
  $('crew-play-date').disabled=!playing&&!n;
  $('crew-play-date').textContent=playing?'■ Stop':metadataReady?'▶ Play '+n.toLocaleString()+(n===1?' track':' tracks'):'▶ Play tracks';
  $('crew-play-date').title=playing?'Stop date playback':n?'Play '+n+' recommendations in posting order':metadataFailed?'Playback unavailable':metadataReady?'No playable recommendations':'Loading playback metadata';
}
function setBrowse(mode){
  explorationStack=[];reopeningEntry='';
  browseMode=mode;episodeId='';episodeAirDate='';episodeReturn=null;clearFacets();updateSortOptions();state.sort=(episodeBrowser()||chronological()&&!episodeDetail())?'broadcast_newest':defaultSort();render();
}
function episodeSequence(){
  return collection.events.flatMap(e=>[{...e,air_date:e.date,is_replay:false},...(mayer()?(e.replay_dates||[]).map(d=>({...e,air_date:d,is_replay:true})):[])])
    .sort((a,b)=>compareText(a.air_date,b.air_date)||a.program_number-b.program_number);
}
function currentEpisodeAiring(){
  const airings=episodeSequence();
  return airings.find(e=>e.id===episodeId&&e.air_date===episodeAirDate)||airings.find(e=>e.id===episodeId&&!e.is_replay);
}
function defaultEpisode(){
  if(!chronological())return;
  const latest=episodeSequence().at(-1);
  if(latest){browseMode='episodes';episodeId=latest.id;episodeAirDate=latest.air_date;}
}
function moveEpisode(delta){
  const episodes=episodeSequence(), selected=currentEpisodeAiring(),index=episodes.findIndex(e=>e.id===selected?.id&&e.air_date===selected?.air_date);
  if(index<0||!episodes[index+delta])return;
  openEpisode(episodes[index+delta].id,false,null,episodes[index+delta].air_date);
}
function openEpisode(id, scroll=true,origin=null,airDate=''){
  if(origin)rememberExploreOrigin(origin);
  if(!episodeDetail())episodeReturn=episodeBrowser()?{...state}:null;
  browseMode='episodes';episodeId=id;episodeAirDate=airDate;clearFacets();updateSortOptions();state.sort='sequence';render();if(scroll)$(origin?'explore-back':'episode-bar').scrollIntoView({block:'start'});
}
function backEpisodes(){
 const saved=episodeReturn;setBrowse('songs');if(saved){state=saved;render()}$('filter-section').scrollIntoView({block:'start'})
}
function appendNoteText(host,label,text){
  if(typeof text!=='string'||!text.trim())return false;
  const box=el('section','mayer-note-section');
  box.append(el('h3','mayer-note-title',label));
  for(const paragraph of text.trim().split(/\n\s*\n/))box.append(el('p','',paragraph));
  host.append(box);return true;
}
function renderMayerOpening(){
  const panel=$('mayer-opening-notes'),body=$('mayer-opening-body');
  const note=mayer()&&episodeDetail()?mayerCommentary?.episodes?.[episodeId]:null;
  const key=note?episodeId:'';
  if(panel.dataset.episode===key)return;
  panel.dataset.episode=key;
  body.replaceChildren();panel.open=false;
  const community=appendNoteText(body,'Community introduction',note?.community_opening);
  const speaker=note?.speaker||'John Mayer';
  const name=speaker==='John Mayer'?'John':speaker;
  const opening=appendNoteText(body,name+'’s opening remarks (summary)',note?.opening);
  panel.hidden=!(community||opening);
}
function renderMayerTrackNote(host,entries){
  host.replaceChildren();
  let count=0;
  for(const a of entries){
    const note=mayerCommentary?.episodes?.[a.event_id];
    const text=note?.tracks?.[a.entry_id];
    const speaker=note?.speaker||a.host||'John Mayer';
    const name=speaker==='John Mayer'?'John':speaker;
    const remarks=name+'’s remarks (summary)';
    const label=entries.length>1?'Episode #'+a.program_number+' · '+remarks:remarks;
    if(appendNoteText(host,label,text))count++;
  }
  host.hidden=count===0;
}
async function loadMayerCommentary(){
  if(!mayerCommentaryPromise)mayerCommentaryPromise=fetch('../mayer-commentary.json',{cache:'no-cache'}).then(r=>{
    if(!r.ok)return null;return r.json();
  }).then(data=>data?.schema_version===1&&data.collection_id==='mayer-2026'&&data.episodes&&typeof data.episodes==='object'?data:null).catch(()=>null);
  mayerCommentary=await mayerCommentaryPromise;
  if(!mayer())return;
  renderMayerOpening();
  for(const host of document.querySelectorAll('.mayer-track-notes')){
    renderMayerTrackNote(host,JSON.parse(host.dataset.entries));
  }
}
function renderEpisodePlaylistLayout(){
  const playlist=episodePlaylist(),exploring=chronological()&&!playlist;
  const collectionTools=exploring||collection?.id==='fan-favorites';
  document.documentElement.classList.toggle('episode-playlist',playlist);
  document.documentElement.classList.toggle('episode-explore',exploring);
  // Reuse the same chart/filter controls and put the tools above collection search.
  const filters=$('filter-section'),before=exploring?$('episode-bar'):$('error');
  if(filters.nextElementSibling!==before)before.parentElement.insertBefore(filters,before);
  const filterToggle=$('filters-toggle'),filterHost=collectionTools?$('search-panel-heading'):$('search-form');
  if(filterToggle.parentElement!==filterHost){
    if(collectionTools)filterHost.insertBefore(filterToggle,$('charts-toggle'));
    else if($('facet-pickers').parentElement===filterHost)filterHost.insertBefore(filterToggle,$('facet-pickers'));
    else filterHost.append(filterToggle);
  }
  $('search-toggle').hidden=collectionTools;
  if(collectionTools)setSearchPanel(true);
  $('browse-tabs').hidden=true;
  $('episode-filter').hidden=!exploring||episodeDetail();
  $('episode-return-playlist').hidden=!exploring;
  $('episode-explore-collection').hidden=!playlist;
  $('episode-picker').hidden=!playlist;
  $('episode-year-picker').hidden=!playlist||mayer();
  $('back-episodes').hidden=playlist;
  $('episode-title').hidden=playlist;
  if(chronological())$('filter-section').hidden=playlist;
  // Preserve the existing playback and remarks elements, including their handlers.
  for(const [id,home,normal] of [['play-episode','episode-playlist-play-slot','episode-play-slot'],['mayer-opening-notes','mayer-notes-slot','episode-notes-slot']]){
    const target=$(playlist?home:normal),element=$(id);
    if(element.parentElement!==target)target.append(element);
    $(home).hidden=!playlist;
  }
  if(playlist){
    const selected=currentEpisodeAiring(),picker=$('episode-picker');
    lastEpisodeAiring=selected;
    const all=episodeSequence().slice().reverse(),year=selected.air_date.slice(0,4);
    const yearPicker=$('episode-year-picker');
    if(!mayer()){
      const years=[...new Set(all.map(e=>e.air_date.slice(0,4)))];
      yearPicker.replaceChildren(...years.map(y=>new Option(y,y)));yearPicker.value=year;
    }
    const options=(mayer()?all:all.filter(e=>e.air_date.startsWith(year))).map(e=>new Option('#'+e.program_number+' · '+(mayer()?e.air_date:e.air_date.slice(5))+(e.is_replay?' · Replay':''),e.id+'|'+e.air_date));
    picker.replaceChildren(...options);picker.value=selected.id+'|'+selected.air_date;
  }
}
function exploreEpisodeCollection(){
  if(!chartsWide){
    $('facet-pickers').classList.remove('is-open');
    for(const id of ['filters-toggle','crew-filters-toggle'])$(id).setAttribute('aria-expanded','false');
    chartOpenByView.set(chartScopeKey(),false);
  }
  setBrowse('songs');window.scrollTo(0,0);
}
function returnEpisodePlaylist(){
  const selected=currentEpisodeAiring()||lastEpisodeAiring||episodeSequence().at(-1);
  if(selected){explorationStack=[];reopeningEntry='';openEpisode(selected.id,false,null,selected.air_date);window.scrollTo(0,0);}
}
function renderBrowse(){
  renderMayerOpening();
  $('browse-picker').hidden=true;
  $('episode-bar').hidden=!episodeDetail();$('back-episodes').textContent=mayer()?'All broadcasts':'All episodes';
  document.documentElement.classList.toggle('episode-detail',episodeDetail());
  document.documentElement.classList.toggle('browse-songs',chronological()&&browseMode==='songs');
  document.documentElement.classList.toggle('browse-artists',chronological()&&browseMode==='artists');
  for(const b of document.querySelectorAll('#browse-tabs button'))b.setAttribute('aria-pressed',String(b.dataset.mode===browseMode));
  document.documentElement.classList.toggle('browse-episodes',episodeBrowser());
  if(!episodeDetail())return;
  const all=episodeRows(), rows=scopedRows();
  const episodes=episodeSequence(), selected=currentEpisodeAiring(),index=episodes.findIndex(e=>e.id===selected?.id&&e.air_date===selected?.air_date);
  $('previous-episode').disabled=index<=0;
  $('next-episode').disabled=index<0||index===episodes.length-1;
  $('episode-title').textContent=episodeLabel()+' #'+all[0].program_number+(selected?.is_replay?' · Replay':'');
  $('episode-meta').textContent=[episodePlaylist()?null:selected?.air_date||all[0].selection_date,selected?.is_replay?'Originally '+selected.date:null,all[0].host,episodePlaylist()?null:all.length+' selections'].filter(Boolean).join(' · ');
  const playing=episodeQueue?.event_id===episodeId;
  const playable=metadataReady?rows.filter(recordingFor).length:0;
  const noun=rows.length===all.length?'track':'match';
  $('play-episode').textContent=playing?'■ Stop':!metadataReady?'▶ Play '+noun+'s':!playable?'No playable tracks':'▶ Play '+playable.toLocaleString()+' '+noun+(playable===1?'':'s');
  $('play-episode').disabled=!playing&&!playable;
}
function rememberExploreOrigin(origin=null){
  explorationStack.push({state:{...state},browseMode,episodeId,episodeAirDate,episodeReturn,crewView,crewSearchActive,crewLastDay,crewRequestedPerformance,crewRequestedConcert,crewConcertLimit,
    entry:entryKey(origin)||'',visibleCount,queryDraft,searchOpen:!$('search-panel').hidden,
    chartTab:chartTabsByCollection.get(collection.id),chartScope:chartScopeKey(),chartOpen:chartOpenByView.get(chartScopeKey()),
    scrollY:typeof window==='undefined'?0:window.scrollY});
}
function renderExploreBack(){
  const previous=explorationStack.at(-1),button=$('explore-back');
  button.hidden=!previous&&!crewReturnToCountdown;button.textContent=previous?.state.day?'‹ Back to '+GDCollections.crewDayLabel(previous.state.day):!previous&&crewReturnToCountdown?'‹ Back to '+GDCollections.crewDayLabel(crewReturnToCountdown.day):'‹ Back to results';
}
function backExplore(){
  const previous=explorationStack.pop();
  if(!previous){
    if(crewReturnToCountdown){const p=new URLSearchParams({collection:'morning-crew',day:crewReturnToCountdown.day});if(crewReturnToCountdown.post)p.set('post',crewReturnToCountdown.post);location.assign('../countdown/?'+p)}
    return;
  }
  state={...previous.state};browseMode=previous.browseMode;episodeId=previous.episodeId;episodeAirDate=previous.episodeAirDate;episodeReturn=previous.episodeReturn;
  crewView=previous.crewView;crewSearchActive=previous.crewSearchActive;crewLastDay=previous.crewLastDay;crewRequestedPerformance=previous.crewRequestedPerformance;
  crewRequestedConcert=previous.crewRequestedConcert;crewConcertLimit=previous.crewConcertLimit;crewDefaultPending=false;queryDraft=previous.queryDraft;
  if(previous.chartTab===undefined)chartTabsByCollection.delete(collection.id);else chartTabsByCollection.set(collection.id,previous.chartTab);
  if(previous.chartOpen===undefined)chartOpenByView.delete(previous.chartScope);else chartOpenByView.set(previous.chartScope,previous.chartOpen);
  updateSortOptions();setSearchPanel(previous.searchOpen);
  reopeningEntry=previous.entry;visibleCount=previous.visibleCount;render({preserveCount:true});reopeningEntry='';
  if(typeof window!=='undefined')window.requestAnimationFrame(()=>window.scrollTo(0,previous.scrollY));
}
function pivotFacet(k,v,origin){setFacet(k,v,true,origin);$('explore-back').scrollIntoView({block:'start'})}
function setFacet(k,v,pivot=false,origin=null) {
  if(pivot)rememberExploreOrigin(origin);
  crewRequestedPerformance='';
  if(pivot){if(morning()){if(state.day)crewLastDay=state.day;crewDefaultPending=false;crewSearchActive=true;setSearchPanel(true)}clearFacets();if(chronological()){episodeId='';episodeAirDate='';browseMode=k==='artist'?'artists':'songs';updateSortOptions();state.sort=defaultSort()}}
  if(['song','artist'].includes(k)&&v&&episodeBrowser()){browseMode=k==='artist'?'artists':'songs';updateSortOptions();state.sort=defaultSort()}
  state[k]=k==='artist'?canonicalArtist(v):k==='song'?canonicalSong(v):v; if(k==='day'){crewDefaultPending=false;if(v)crewLastDay=v;state.sort=defaultSort();updateSortOptions()}render();
}
function renderChips(){
  const container=$('active-filters');container.replaceChildren();
  for(const k of ['query',...facets]){
    if(!state[k])continue;
    const label=k==='curator'?curatorLabel(state[k]):k==='episode_filter'?'Episode '+episodeFilterLabel(state[k]):state[k];const chip=el('button','chip',label+' ×');chip.type='button';chip.setAttribute('aria-label','Remove '+k+' filter '+label);chip.onclick=()=>{if(k==='day'){setFacet(k,'');return}state[k]='';if(k==='query')queryDraft=null;render()};container.append(chip);
  }
  $('clear').disabled=!(queryDraft??state.query)&&!state.query&&!facets.some(k=>state[k]);
  const count=facets.filter(k=>state[k]).length;
  for(const id of ['filters-toggle','crew-filters-toggle'])$(id).textContent='Filters'+(count?' ('+count+')':'');
}
function bars(id,key,rows,maxBars,chronological=false) {
  const host=$(id);host.replaceChildren();
  let data=counts(morning()?rows.filter(r=>r[key]!=null&&r[key]!==''):rows,key);
  data.sort(chronological?(a,b)=>compareText(a.label,b.label):(a,b)=>b.count-a.count||compareText(a.label,b.label));
  const max=Math.max(1,...data.map(x=>x.count));
  const visible=data.slice(0,maxBars);
  for(const item of visible){
    const button=el('button','bar');button.type='button';button.setAttribute('aria-pressed',String(state[key]===item.label));
    button.setAttribute('aria-label',item.label+', '+item.count+' '+(morning()?'recommendations':collection.kind==='chronological'?'selections':'performances'));
    const fill=el('span','bar-fill');fill.style.setProperty('--width',100*item.count/max+'%');
    button.append(fill,el('span','bar-label',item.label),el('span','bar-number',String(item.count)));
    button.onclick=()=>setFacet(key,state[key]===item.label?'':item.label);host.append(button);
  }
  if(!visible.length)host.append(el('p','bar-note',collection.kind==='chronological'?'No matching selections':'No matching performances'));
  if(data.length>visible.length)host.append(el('p','bar-note','Top '+visible.length+' of '+data.length));
}
// One chart at a time. The selected tab is independent of search state and
// the playback queue, and survives filter/date changes within a collection.
const chartDefinitions={
  artist:{host:'artists',limit:8},song:{host:'songs',limit:8},
  year:{host:'years',limit:100,chronological:true},
  date:{host:'concerts',limit:8},venue:{host:'venues',limit:8}
};
function availableChartTabs(){return chronological()?['artist','year','song','date','venue']:['year','song','date','venue']}
function activeChartTab(){
  const available=availableChartTabs(),saved=chartTabsByCollection.get(collection?.id);
  return available.includes(saved)?saved:chronological()?'artist':'song';
}
function chartScope(){return dayMode()||morning()&&crewDefaultPending?'day':'browse'}
function chartScopeKey(){return collection?.id+'|'+chartScope()}
function chartsAvailable(){
  if(!collection||episodePlaylist()||morning()&&crewView==='concerts'||morning()&&crewDefaultPending)return false;
  const configured=typeof GDExplorerUI==='undefined'?null:GDExplorerUI[collection.id]?.chartsByScope;
  return configured?.[chartScope()]!==false;
}
function chartsAreOpen(){
  if(!chartsAvailable())return false;
  return chartOpenByView.get(chartScopeKey())??(chartsWide&&!dayMode()&&collection.id!=='fan-favorites');
}
// Move the existing controls, not copies, so values and event handlers survive
// opening tools, resizing and changing views.
function renderFilterPlacement(){
  const pickers=$('facet-pickers'),slot=$('sidebar-filters'),sidebar=$('explorer-sidebar');
  const side=chartsWide&&pickers.classList.contains('is-open')&&!$('filter-section').hidden&&!$('search-panel').hidden&&!$('performance-view').hidden;
  const target=side?slot:$('search-form');
  if(pickers.parentElement!==target)target.append(pickers);
  slot.hidden=!side;
  $('explorer-layout').classList.toggle('filters-open',side);
  sidebar.hidden=!side&&$('insights').hidden;
}
function renderChartVisibility(){
  const available=chartsAvailable(),open=chartsAreOpen();
  $('insights').hidden=!open;$('explorer-layout').classList.toggle('charts-open',open);
  renderFilterPlacement();
  for(const id of ['charts-toggle','crew-charts-toggle']){
    const b=$(id);b.setAttribute('aria-expanded',String(open));b.setAttribute('aria-pressed',String(open));
    b.hidden=!available;b.disabled=!available;
  }
  return open;
}
function renderCharts(){
  const open=renderChartVisibility(),available=availableChartTabs(),selected=activeChartTab();
  $('chart-tabs').classList.toggle('has-artist',available.includes('artist'));
  for(const k of Object.keys(chartDefinitions)){
    const tab=$('chart-tab-'+k),view=$('chart-view-'+k),enabled=available.includes(k),active=enabled&&k===selected;
    tab.hidden=!enabled;tab.setAttribute('aria-selected',String(active));tab.tabIndex=active?0:-1;
    view.hidden=!active;
  }
  if(open){const cfg=chartDefinitions[selected];bars(cfg.host,selected,chartRowsCache,cfg.limit,cfg.chronological)}
}
function selectChartTab(key,focus=false){
  if(!availableChartTabs().includes(key))return;
  chartTabsByCollection.set(collection.id,key);renderCharts();
  if(focus)$('chart-tab-'+key).focus();
}
function toggleCharts(){
  if(!chartsAvailable())return;
  chartOpenByView.set(chartScopeKey(),!chartsAreOpen());renderCharts();
}
function setupChartTabs(){
  $('charts-toggle').onclick=$('crew-charts-toggle').onclick=toggleCharts;
  for(const key of Object.keys(chartDefinitions)){
    const button=$('chart-tab-'+key);
    button.onclick=()=>selectChartTab(key);
    button.onkeydown=e=>{
      const keys=availableChartTabs(),i=keys.indexOf(key);
      const next=e.key==='ArrowRight'?keys[(i+1)%keys.length]:e.key==='ArrowLeft'?keys[(i+keys.length-1)%keys.length]:e.key==='Home'?keys[0]:e.key==='End'?keys.at(-1):null;
      if(next){e.preventDefault();selectChartTab(next,true)}
    };
  }
}
// One persistent player; results can be rebuilt without restarting audio.
function validRecording(rec){
  return rec && Array.isArray(rec.tracks) && rec.tracks.length &&
    rec.tracks.every(t=>typeof t.mp3_url==='string' && t.mp3_url.startsWith('https://'));
}
function recordingFor(r){
  if(r.playback_available===false||r.identity_status==='unresolved')return null;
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
  updateTransport();
  for(const button of document.querySelectorAll('.play-result')){
    const active=button.dataset.id===entryKey(current);
    const playing=active&&playbackWanted&&!audio.ended&&audio.hasAttribute('src');
    button.textContent=playing?'Ⅱ':'▶';
    button.title=(playing?'Pause ':'Play ')+button.dataset.song;
    button.setAttribute('aria-label',button.title);
    button.setAttribute('aria-pressed',String(playing));
    button.closest('.result')?.classList.toggle('is-current',active);
  }
}
function unloadAudio(){
  playbackWanted=false;playbackGeneration++;trackIndex=0;
  const audio=$('player-audio');
  if(audio.hasAttribute('src')){audio.pause();audio.removeAttribute('src');audio.load()}
  audio.hidden=true;$('player-listen').hidden=!recording;
  playerStatus('');updatePlayButtons();
}
function cancelEpisodeQueue(){episodeQueue=null;$('queue-status').hidden=true; if(episodeDetail())renderBrowse();if(morning())renderCrewDayNav();updateDockOffset()}
function queueMessage(){if(current)queueMessageFor(current)}
// Follow the broadcast queue on compact/touch layouts, not an all-dates
// search or an episode the listener has navigated away from.
function followsMayerEpisode(r){
  return episodePlaylist()&&episodeQueue?.event_id===episodeId&&
    r.event_id===episodeId&&matchMedia('(max-width: 54.999rem), (pointer: coarse) and (max-height: 540px)').matches;
}
function followMayerEpisodeTrack(r){
  if(!followsMayerEpisode(r))return;
  const key=entryKey(r),index=resultRows.findIndex(row=>entryKey(row)===key);
  if(index<0)return;
  // An episode can extend beyond the ten initially rendered selections.
  if(index>=visibleCount)appendResults(index-visibleCount+1);
  const card=[...$('results').querySelectorAll('.play-result')].find(b=>b.dataset.id===key)?.closest('.result');
  const details=card?.querySelector('details');
  if(!details)return;
  for(const other of $('results').querySelectorAll('.result details[open]'))if(other!==details)other.open=false;
  details.open=true;
  const queue=episodeQueue;
  // Wait for the accordion and the floating/docked player to settle.
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    if(queue!==episodeQueue||entryKey(current)!==key||!followsMayerEpisode(r)||!details.open||!card.isConnected)return;
    const player=$('player');
    if(player.hidden)return;
    const viewport=window.visualViewport,top=viewport?.offsetTop??0;
    const bottom=top+(viewport?.height??window.innerHeight);
    const header=details.querySelector('summary').getBoundingClientRect();
    const overlay=player.getBoundingClientRect(),gap=12;
    // Prefer the area above the player. If it was dragged near the top,
    // use the space below it rather than moving the listener's player.
    const overlaps=header.right>overlay.left&&header.left<overlay.right;
    const above=overlaps?Math.min(bottom,overlay.top):bottom;
    let targetTop=top+gap;
    if(above-targetTop<header.height+gap&&overlaps&&bottom-overlay.bottom>=header.height+2*gap)
      targetTop=Math.max(top+gap,overlay.bottom+gap);
    window.scrollBy({top:header.top-targetTop,behavior:'instant'});
  }));
}
function nextEpisodeTrack(){
 if(!episodeQueue)return;
 const next=episodeQueue.remaining.shift();
 if(!next){playbackWanted=false;const message=episodeQueue.event_id?'Episode playback complete.':episodeQueue.recommendation_day?'Date playback complete.':'Results playback complete.';cancelEpisodeQueue();playerStatus(message);updatePlayButtons();return}
 episodeQueue.index++;startResult(next);queueMessage();followMayerEpisodeTrack(next);
}
// Snapshot the sorted, filtered result list when playback begins. Batches of
// ten only affect the DOM, not the queue. Browsing does not replace a live queue.
function queueFromResult(r){
 cancelEpisodeQueue();
 if(!autoplayNext||episodeBrowser())return;
 const rows=resultRows.filter(recordingFor);
 const index=rows.findIndex(x=>entryKey(x)===entryKey(r));
 if(index<0)return;
 episodeQueue={event_id:episodeDetail()?episodeId:null,recommendation_day:dayMode()?state.day:null,remaining:rows.slice(index+1),total:rows.length-index,index:1,uniquePerformances:performanceDateSort()};
 queueMessageFor(r);if(episodeDetail())renderBrowse();if(morning())renderCrewDayNav();
}
function queueMessageFor(r){
 const q=episodeQueue;
 $('queue-status').hidden=!q;
 if(q)$('queue-status').textContent=(q.event_id?'Episode #'+r.program_number:q.recommendation_day?GDCollections.crewDayLabel(q.recommendation_day):'Results')+' · '+q.index+' of '+q.total+' matched '+(q.recommendation_day?'recommendations':q.uniquePerformances?'performances':'selections');
 updateDockOffset();
}
function hasActiveFilters(){return Boolean(state.query||facets.some(k=>state[k]));}
function playCrewDate(){
  if(!dayMode())return;
  if(episodeQueue?.recommendation_day===state.day){closePlayer();return}
  const rows=sortRows(crewDayRows().filter(recordingFor),'posting_order');
  if(!rows.length)return;
  cancelEpisodeQueue();autoplayNext=true;$('autoplay-next').checked=true;
  episodeQueue={event_id:null,recommendation_day:state.day,remaining:rows,total:rows.length,index:0};
  nextEpisodeTrack();renderCrewDayNav();
}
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
  playbackWanted=true;updatePlayButtons();playerStatus('Loading audio…');
  audio.play().then(()=>{
    if(generation===playbackGeneration&&playbackWanted)playerStatus(trackMessage());
  }).catch(()=>{
    if(generation===playbackGeneration&&playbackWanted){
      playbackWanted=false;playerStatus('Audio did not start. Try Play in the audio controls.');updatePlayButtons();
    }
  });
}
function pausePlayback(){
  playbackWanted=false;playbackGeneration++;
  $('player-audio').pause();playerStatus(trackMessage());updatePlayButtons();
}
function togglePlayback(){
  if(!current||!recording)return;
  const audio=$('player-audio');
  if(!audio.hasAttribute('src')){if(!episodeQueue)queueFromResult(current);playTrack(0)}
  else if(audio.ended){queueFromResult(current);playTrack(0)}
  else if(playbackWanted||!audio.paused)pausePlayback();
  else requestPlay();
}
function mediaTime(n){
  const total=Math.max(0,Math.floor(Number.isFinite(n)?n:0));
  return Math.floor(total/60)+':'+String(total%60).padStart(2,'0');
}
function updateTransport(){
  const audio=$('player-audio'),bar=$('mobile-transport');
  if(!bar)return;
  const loaded=audio.hasAttribute('src');
  bar.hidden=!compactTransport?.matches||!loaded;
  const play=$('transport-play'),seek=$('transport-seek'),duration=audio.duration;
  const playing=loaded&&playbackWanted&&!audio.ended;
  play.textContent=playing?'Ⅱ':'▶';
  play.setAttribute('aria-label',playing?'Pause audio':'Play audio');
  play.title=playing?'Pause audio':'Play audio';
  play.setAttribute('aria-pressed',String(playing));
  const seekable=loaded&&Number.isFinite(duration)&&duration>0;
  seek.disabled=!seekable;seek.max=seekable?duration:0;
  seek.value=seekable?Math.min(audio.currentTime,duration):0;
  seek.setAttribute('aria-valuetext',mediaTime(audio.currentTime)+' of '+mediaTime(duration));
  $('transport-time').textContent=mediaTime(audio.currentTime)+' / '+(seekable?mediaTime(duration):'–:––');
}
function syncTransportMode(){
  const audio=$('player-audio');
  // Never run two transports for the same element. Keep native controls on
  // desktop; a regular button is used on mobile rather than Safari's toggle.
  audio.controls=!compactTransport.matches;
  audio.classList.toggle('compact-audio-engine',compactTransport.matches);
  if(compactTransport.matches)audio.setAttribute('aria-hidden','true');else audio.removeAttribute('aria-hidden');
  updateTransport();updateDockOffset();
}
function handleMediaPause(){
  const audio=$('player-audio');
  // A pause event belonging to a previous source can arrive after play().
  // At a natural end, pause precedes ended; keep intent until ended runs.
  if(audio.paused&&!audio.ended&&audio.hasAttribute('src')){
    playbackWanted=false;playbackGeneration++;playerStatus(trackMessage());
  }
  updatePlayButtons();
}
function handleMediaPlay(){
  const audio=$('player-audio');
  if(audio.paused)return;
  if(compactTransport?.matches&&!playbackWanted){audio.pause();updatePlayButtons();return}
  playbackWanted=true;updatePlayButtons();
}
function handleMediaEnded(){
  const audio=$('player-audio');
  if(!current||!recording||!audio.ended||!playbackWanted||!audio.hasAttribute('src'))return;
  if(trackIndex+1<recording.tracks.length)playTrack(trackIndex+1);
  else if(episodeQueue)nextEpisodeTrack();
  else {playbackWanted=false;playerStatus('Playback complete.');updatePlayButtons()}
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
    togglePlayback();return;
  }
  startResult(r);queueMessage();followMayerEpisodeTrack(r);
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
  $('crew-play-date').onclick=playCrewDate;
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
  compactTransport=matchMedia('(max-width:54.999rem), (pointer:coarse) and (max-height:540px)');
  $('transport-play').onclick=togglePlayback;
  $('transport-seek').addEventListener('input',e=>{
    if(Number.isFinite(audio.duration)&&audio.duration>0)audio.currentTime=Number(e.target.value);
    updateTransport();
  });
  for(const name of ['timeupdate','loadedmetadata','durationchange','seeked'])audio.addEventListener(name,updateTransport);
  compactTransport.addEventListener('change',syncTransportMode);syncTransportMode();
  audio.addEventListener('ended',handleMediaEnded);
  audio.addEventListener('error',()=>{if(current&&audio.hasAttribute('src')&&audio.error){playbackWanted=false;playbackGeneration++;playerStatus('Audio could not load. Try another source.')}updatePlayButtons()});
  audio.addEventListener('waiting',()=>{if(current&&audio.hasAttribute('src')&&!audio.paused)playerStatus('Loading audio…')});
  audio.addEventListener('playing',()=>{if(current&&!audio.paused){if(compactTransport?.matches&&!playbackWanted){audio.pause();return}playerStatus(trackMessage());updatePlayButtons()}});
  audio.addEventListener('play',handleMediaPlay);
  audio.addEventListener('pause',handleMediaPause);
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
// A collection can override the standard card actions without changing
// data, filters, sorting, or the navigation implementation.
function cardPivotActions(chosen=collection){
  const standard=[['song','Explore song'],['date','Explore concert'],['year','Explore year'],['venue','Explore venue'],...(chosen?.kind==='chronological'?[['artist','Explore artist'],['broadcast_year','Explore broadcast year']]:[])];
  const configured=typeof GDExplorerUI==='undefined'?null:GDExplorerUI[chosen?.id]?.cardPivots;
  if(!Array.isArray(configured))return standard;
  const labels=new Map(standard);
  return [...new Set(configured)].filter(k=>labels.has(k)).map(k=>[k,labels.get(k)]);
}
function unresolvedRecommendationRow(r){
  const card=el('article','result crew-result'+(dayMode()?' crew-day-result':'')+' crew-unresolved');
  const details=el('details'),summary=el('summary'),main=el('div',dayMode()?'crew-row-main':'');
  main.append(el('div','result-title',r.song),el('div','result-date',GDCollections.displayDate(r)),
    el('div','match-note','Playback unavailable'));
  if(!dayMode())main.append(el('div','result-date','Shared '+r.recommendation_day));
  const tip=GDCollections.crewTime(r.post_ms)+' ET';
  summary.title=tip;summary.append(el('div','rank','›'),main);
  const info=el('div','detail');
  const text=el('div','detail-info');
  text.append(el('p','result-date',tip));
  if(r.curator_names?.length)text.append(el('p','result-date','Recommended by '+r.curator_names.join(', ')));
  text.append(el('p','match-note','Performance identity not verified.'));
  info.append(text);details.append(summary,info);card.append(details);
  if(crewRequestedPerformance===r.entry_id||reopeningEntry===r.entry_id)details.open=true;
  return card;
}
function resultRow(r){
  if(r.identity_status==='unresolved')return unresolvedRecommendationRow(r);
  const appearances=resultAppearances.get(r.id)||[r];
  const repeated=appearances.length>1;
  const broadcastCount=new Set(appearances.map(a=>a.event_id)).size;
  const card=el('article','result'+(morning()?' crew-result'+(dayMode()?' crew-day-result':''):'')+(episodePlaylist()?' episode-playlist-row':''));
  const details=el('details');
  const summary=el('summary');
  const main=el('div',dayMode()?'crew-row-main':episodePlaylist()?'episode-row-main':'');const title=el('div','result-title',r.song);main.append(title);
  const guest=guestCredit(r);if(guest)main.append(el('div','result-guest',guest));
  const source=chronological()?GDCollections.sourceInfo(r):null;
  if(episodePlaylist()){
    const date=GDCollections.displayDate(r);
    if(!mayer()&&r.artist&&r.artist!=='Grateful Dead')main.append(el('div','result-guest',r.artist));
    main.append(el('div','result-date',date==='Performance date unknown'?'Date unknown':date));
    if(metadataReady&&!recordingFor(r))main.append(el('div','match-note',GDCollections.recordingNote(r,metadata[r.id]?.status)));
  }else if(chronological()){
    const date=source?source.kind:GDCollections.displayDate(r);
    main.append(el('div','result-date',[r.artist,date].filter(Boolean).join(' · ')));
    if(r.venue||!source)main.append(el('div','result-venue',GDCollections.displayVenue(r)));
  }else {main.append(el('div','result-date',GDCollections.displayDate(r)));if(!dayMode())main.append(el('div','result-venue',GDCollections.displayVenue(r)))}
  if(morning()&&(r.playback_available===false||metadata[r.id]?.status==='identity_only'))main.append(el('div','match-note','Playback unavailable'));
  if(!dayMode()&&morning()&&r.last_recommended)main.append(el('div','result-date','Shared '+(r.last_post_ms!=null?GDCollections.crewDay(r.last_post_ms):r.last_recommended)));
  if(repeated)main.append(el('div','result-date',broadcastCount===appearances.length?broadcastCount+' broadcasts':appearances.length+' selections in '+broadcastCount+' broadcast'+(broadcastCount===1?'':'s')));
  const metrics=el('div','result-metrics');
  if(r.votes!==null)metrics.append(el('div','votes',r.votes.toLocaleString()+' vote'+(r.votes===1?'':'s')));
  if(!morning()&&r.song_rank!==null)metrics.append(el('div','song-rank','Version #'+r.song_rank));
  const rankLabel=el('div','rank',morning()?'›':(episodeDetail()?String(r.sequence_in_program):explorerLabel(r))+' ›');
  if(dayMode()&&r.post){const tip=GDCollections.crewTime(r.post_ms)+' ET';summary.title=tip;summary.setAttribute('aria-label',r.song+' · '+GDCollections.displayDate(r)+' · '+tip)}
  if(episodePlaylist())rankLabel.replaceChildren(el('span','playlist-chevron','›'),el('span','',String(r.sequence_in_program)));
  if(episodeTrackLabels())rankLabel.setAttribute('title',`Episode ${r.program_number}, Track ${r.sequence_in_program}`);
  summary.append(rankLabel,main);
  if(!dayMode()&&!episodePlaylist()&&(r.votes!==null||!morning()&&r.song_rank!==null))summary.append(metrics);
  details.append(summary);
  const actions=el('div','detail'),left=el('div','detail-main');
  actions.append(left);
  if(chronological()){
    const info=el('div','detail-info');
    if(episodePlaylist()){info.append(el('div','result-date',[r.artist,source?source.kind:GDCollections.displayDate(r)].filter(Boolean).join(' · ')));if(r.venue||!source)info.append(el('div','result-venue',GDCollections.displayVenue(r)))}
    if(repeated){
      // Keep every matching broadcast membership individually navigable.
      for(const a of appearances){
        const label=[a.program_number!=null?'#'+a.program_number+(a.sequence_in_program!=null?'.'+a.sequence_in_program:''):a.event_title,a.selection_date,a.part!=null?'Part '+a.part:null,a.host].filter(Boolean).join(' · ');
        const b=el('button','broadcast-appearance',label);b.type='button';
        b.setAttribute('aria-label','Explore episode '+label);b.onclick=()=>openEpisode(a.event_id,true,r);info.append(b);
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
  if(mayer()){
    const notes=el('div','mayer-track-notes');
    const entries=appearances.map(a=>({event_id:a.event_id,entry_id:entryKey(a),program_number:a.program_number,host:a.host}));
    notes.dataset.entries=JSON.stringify(entries);renderMayerTrackNote(notes,entries);left.append(notes);
  }
  const exploreActions=mayer()?el('div','mayer-explore-actions'):left;
  const cardPivots=cardPivotActions();
  for(const [key,label] of cardPivots){
    if(r[key]===null||(repeated&&key==='broadcast_year'))continue;const button=el('button','',label);button.type='button';button.onclick=()=>pivotFacet(key,value(r,key),r);exploreActions.append(button);
  }
  if(!chronological()&&metadata[r.id]&&!recordingFor(r)){
    exploreActions.append(el('span','match-note',GDCollections.recordingNote(r,metadata[r.id].status)));
  }
  if(repeated&&cardPivots.some(([key])=>key==='broadcast_year')){
    for(const year of new Set(appearances.map(a=>a.broadcast_year).filter(Boolean))){
      const b=el('button','','Broadcast year '+year);b.type='button';
      b.onclick=()=>pivotFacet('broadcast_year',year,r);exploreActions.append(b);
    }
  }
  if(chronological()&&!episodeDetail()&&!repeated){const b=el('button','','Explore episode');b.type='button';b.onclick=()=>openEpisode(r.event_id,true,r);exploreActions.append(b)}
  if(mayer())left.append(exploreActions);
  if(morning()){
    for(const song of (r.component_songs||[]).filter(s=>s!==r.song)){const b=el('button','','Explore '+song);b.type='button';b.onclick=()=>pivotFacet('song',song,r);left.append(b)}
    const info=el('div','detail-info');
    if(dayMode())info.append(el('p','result-venue',GDCollections.displayVenue(r)),el('p','result-date',GDCollections.crewTime(r.post_ms)+' ET'));
    if(r.curator_names?.length)info.append(el('p','result-date','Recommended by '+r.curator_names.join(', ')));
    if(info.children.length)left.append(info);
  }
  attachDetailPoster(r,details,actions);
  details.append(actions);card.append(details);if(reopeningEntry===entryKey(r))details.open=true;else if(morning()&&(r.id===crewRequestedPerformance||r.entry_id===crewRequestedPerformance||r.original_posts?.some(p=>p.candidate_id===crewRequestedPerformance)))details.open=true;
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
 if(mayer()){
   const airings=episodeSequence().filter(e=>groups.has(e.id)).map(e=>({...groups.get(e.id),date:e.air_date,originalDate:e.date,isReplay:e.is_replay}));
   return state.sort==='sequence'?airings:airings.reverse();
 }
 return [...groups.values()].sort((a,b)=>state.sort==='sequence'?a.number-b.number:b.number-a.number);
}
function episodeCard(g){
 const b=el('button','episode-card');b.type='button';b.onclick=()=>openEpisode(g.id,true,null,g.date);
 const top=el('div','episode-card-top');top.append(el('strong','','#'+g.number+' · '+g.date+(g.isReplay?' · Replay':'')),el('span','episode-chevron','›'));
 const full=catalog.filter(r=>r.event_id===g.id), artists=[...new Set(full.map(r=>r.artist))];
 b.append(top);if(g.isReplay)b.append(el('div','episode-count','Originally '+g.originalDate));if(g.host)b.append(el('div','episode-host',g.host));b.append(el('div','episode-artists',artists.join(' · ')));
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
function crewDetails(){return [...$('results').querySelectorAll('.crew-day-result > details, .episode-playlist-row > details')]}
function updateCrewExpandAll(){
  const button=$('crew-expand-all');
  button.hidden=!playlistMode()||!resultRows.length;
  if(button.hidden)return;
  const all=visibleCount===resultRows.length&&crewDetails().every(d=>d.open);
  button.textContent=all?'Collapse all ‹':'Expand all ›';
  button.setAttribute('aria-expanded',String(all));
}
function setCrewDetailsExpanded(open){
  if(!playlistMode()||!resultRows.length)return;
  if(open&&visibleCount<resultRows.length)appendResults(resultRows.length-visibleCount);
  for(const details of crewDetails())details.open=open;
  updateCrewExpandAll();
}
function toggleCrewDetails(){
  setCrewDetailsExpanded(!(visibleCount===resultRows.length&&crewDetails().every(d=>d.open)));
}
function appendResults(count=resultBatchSize){
  const end=Math.min(resultRows.length,visibleCount+count);
  const fragment=document.createDocumentFragment();
  for(let i=visibleCount;i<end;i++)fragment.append(episodeBrowser()?episodeCard(resultRows[i]):resultRow(resultRows[i]));
  $('results').append(fragment);
  visibleCount=end;
  updatePlayButtons();updateMoreControl();updateCrewExpandAll();
}
function setupMoreResults(){
  $('show-more').onclick=()=>appendResults();
  $('crew-expand-all').onclick=toggleCrewDetails;
  $('results').addEventListener('toggle',e=>{if(playlistMode()&&e.target.matches('.crew-day-result > details, .episode-playlist-row > details'))updateCrewExpandAll()},true);
  if(typeof IntersectionObserver!=='undefined'){
    resultObserver=new IntersectionObserver(entries=>{
      if(entries.some(e=>e.isIntersecting)&&visibleCount<resultRows.length)appendResults();
    },{rootMargin:'0px 0px 150px 0px'});
  }
}
async function loadCrewVotes(){
  const generation=++crewGeneration,chosen=collection;
  if(!morning())return;
  try{
    const [data,names]=await Promise.all([GDCollections.morningVotes(chosen),GDCollections.morningCurators()]);
    if(generation!==crewGeneration||collection!==chosen)return;
    crewData=data;crewNames=names;crewNamesById=new Map([...names.values()].map(c=>[c.id,c.label||c.name]));
    crewTimeline=GDCollections.morningTimeline(catalog,data,names,canonicalSong);catalog=crewTimeline.searchRows;
    $('collection-subtitle').textContent='Morning Crew · '+crewTimeline.recommendationCount.toLocaleString()+' track & sequence recommendations';
    $('collection-note').textContent=crewTimeline.coverageNote;
    if(state.curator&&!crewNamesById.has(state.curator))state.curator='';
    if(crewDefaultPending||state.day&&!crewTimeline.days.includes(state.day)){state.day=latestCrewDay();crewDefaultPending=false;state.sort=defaultSort();updateSortOptions()}
    if(state.day)crewLastDay=state.day;
    render({preserveCount:true});
  }catch(err){if(generation===crewGeneration){crewFailed=true;console.warn(err);render({preserveCount:true})}}
}
function renderCrewConcerts(){
  const host=$('crew-concert-results');host.replaceChildren();
  const status=$('crew-concert-status'),more=$('crew-concert-more');more.hidden=true;
  if(!crewData){status.textContent=crewFailed?'Concert votes unavailable.':'Loading recommendations…';return}
  const sort=$('crew-concert-sort').value;
  const rows=sortRows(crewData.concerts.filter(c=>!crewRequestedConcert||c.show_id===crewRequestedConcert),sort);
  status.textContent=rows.length+' concerts · '+rows.reduce((sum,c)=>sum+c.votes,0)+' global votes across these concerts';
  if(crewRequestedConcert){const all=el('button','','All concert recommendations');all.type='button';all.onclick=()=>{crewRequestedConcert='';render()};host.append(all)}
  for(const r of rows.slice(0,crewConcertLimit)){
    const card=el('article','result'),details=el('details'),summary=el('summary');
    const main=el('div');main.append(el('div','result-title',r.date),el('div','result-venue',r.venue||'Venue unknown'),el('div','result-date','Shared '+r.last_recommended));
    const metrics=el('div','result-metrics');metrics.append(el('div','votes',r.votes+' votes'));
    summary.append(el('div','rank','#'+r.rank+' ›'),main,metrics);
    const actions=el('div','detail'),left=el('div','detail-main');
    const link=el('a','crew-relisten','Open concert in Relisten');link.href='https://relisten.net/grateful-dead/'+r.date.replace(/-/g,'/');link.target='_blank';link.rel='noopener noreferrer';
    const pivot=el('button','','Explore song recommendations from this concert');pivot.type='button';pivot.onclick=()=>{rememberExploreOrigin();crewView='performances';crewSearchActive=true;clearFacets();state.date=r.date;state.sort=defaultSort();updateSortOptions();render();$('explore-back').scrollIntoView({block:'start'})};
    left.append(link,pivot);
    const names=(r.curators||[]).map(c=>crewNames.get(c.did)).filter(Boolean).map(c=>c.label||c.name);
    if(names.length)left.append(el('p','result-date','Recommended by '+names.join(', ')));
    actions.append(left);details.append(summary,actions);if(crewRequestedConcert===r.show_id)details.open=true;card.append(details);host.append(card);
  }
  if(!rows.length)host.append(el('p','empty','No matching concert recommendations.'));
  more.hidden=rows.length<=crewConcertLimit;
}
function render({preserveCount=false}={}){
  if(!ready)return;
  const concerts=morning()&&crewView==='concerts';
  $('performance-view').hidden=concerts;$('crew-concert-panel').hidden=!concerts;
  renderExploreBack();renderCrewDayNav();renderEpisodePlaylistLayout();
  if(concerts){renderChartVisibility();renderCrewConcerts();syncURL();return}
  if(morning()&&crewDefaultPending){
    chartRowsCache=[];renderCharts();
    resultRows=[];$('result-sort').hidden=true;$('play-all-results').hidden=true;$('result-hint').hidden=true;
    $('crew-expand-all').hidden=true;$('result-heading').textContent='Daily Playlist';$('status').textContent=crewFailed?'Recommendations unavailable':'Loading recommendations…';
    $('results').replaceChildren();$('more-results').hidden=true;return;
  }
  refreshOptions();renderChips();renderBrowse();
  const grouped=performanceDateSort();
  $('result-heading').textContent=crewDailyPlaylist()?'Daily Playlist':episodePlaylist()?'Episode Playlist':dayMode()?'Recommendations on '+GDCollections.crewDayLabel(state.day):episodeBrowser()?(mayer()?'Broadcasts':episodeLabel()+'s'):chronological()&&!grouped?'Selections':morning()?'Recommendations':'Performances';
  const rows=scopedRows();
  const recommendationRows=morning()?(crewTimeline?.posts.filter(r=>matches(r,state))||[]):null;
  const sorted=episodeBrowser()?groupEpisodes(rows):sortRows(rows,state.sort);
  resultAppearances=grouped?groupPerformanceResults(sorted):new Map();
  resultRows=grouped?[...resultAppearances.values()].map(appearances=>appearances[0]):sorted;
  const songCount=new Set(rows.map(r=>r.song)).size,concertCount=new Set(rows.filter(r=>r.date).map(r=>r.artist+'|'+r.date)).size;
  $('status').replaceChildren(
    el('span','status-count',episodeBrowser()?resultRows.length.toLocaleString()+' '+(mayer()?'broadcast':episodeLabel().toLowerCase())+(resultRows.length===1?'':'s'):resultRows.length.toLocaleString()+(dayMode()?' recommendation':morning()?' result':chronological()&&!grouped?' selection':' performance')+(resultRows.length===1?'':'s')+(grouped?' · '+rows.length.toLocaleString()+' selections':'')),
    el('span','status-context',' · '+songCount+' songs · '+concertCount+' concerts'+(dayMode()?' · ET':''))
  );
  if(morning()&&!dayMode())$('status').append(el('span','status-playable',' · '+recommendationRows.length.toLocaleString()+' recommendations'));
  const playable=metadataReady&&!episodeBrowser()?resultRows.filter(recordingFor).length:0;
  if(metadataReady&&!episodeBrowser()&&(!dayMode()||playable!==resultRows.length))$('status').append(el('span','status-playable',' · '+playable.toLocaleString()+' playable'));
  const playAll=$('play-all-results');
  playAll.hidden=episodeBrowser()||episodeDetail()||dayMode()||!hasActiveFilters();
  $('result-sort').hidden=episodeDetail()||dayMode();
  const hint=$('result-hint');
  hint.hidden=!rows.length||dayMode()||episodePlaylist();
  hint.textContent=episodeBrowser()?'Tap an episode to explore its selections.':grouped?(playable?'Tap a performance for details, or ▶ to listen.':'Tap a performance for details.'):playable?'Tap a selection for details, or ▶ to listen.':'Tap a selection for details.';
  playAll.disabled=playAll.hidden||!playable;
  playAll.textContent='▶ Play all'+(playable?' ('+playable.toLocaleString()+')':'');
  playAll.title=metadataReady?(playable?'Play all matched results in the current sort order':'No playable matches'):(metadataFailed?'Playback metadata unavailable':'Loading playback metadata');
  chartRowsCache=recommendationRows||rows;
  renderCharts();
  const restoreExpanded=preserveCount&&playlistMode()&&$('crew-expand-all').getAttribute('aria-expanded')==='true';
  const count=episodePlaylist()?resultRows.length:preserveCount?Math.max(resultBatchSize,visibleCount):resultBatchSize;
  visibleCount=0;
  $('results').replaceChildren();
  if(dayMode()&&!crewTimeline)$('results').append(el('div','empty',crewFailed?'Recommendations unavailable.':'Loading recommendations…'));
  else if(dayMode()&&!resultRows.length)$('results').append(el('div','empty','No matching recommendations this day.'));
  else if(!resultRows.length)$('results').append(el('div','empty','No matching '+(episodeBrowser()?episodeLabel().toLowerCase()+'s':chronological()?'selections':'performances')+'. Clear or adjust filters.'));
  appendResults(count);
  if(restoreExpanded)setCrewDetailsExpanded(true);
  syncURL();
}
function setSearchPanel(open){
  $('search-panel').hidden=!open;
  $('search-toggle').setAttribute('aria-expanded',String(open));$('search-toggle').setAttribute('aria-pressed',String(open));
}
function setFilterDrawer(open){
  $('facet-pickers').classList.toggle('is-open',open);
  for(const id of ['filters-toggle','crew-filters-toggle'])$(id).setAttribute('aria-expanded',String(open));
  renderFilterPlacement();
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
    setSearchPanel($('search-panel').hidden);renderFilterPlacement();
  };
  $('clear').onclick=()=>{clearFacets();render()};
}
async function init(){
  try{
    model=await GDCollections.load();
    selectCollection(new URLSearchParams(location.search).get('collection'));
    ready=true;loadState();
    $('collection').onchange=e=>{
      closePlayer();metadata={};metadataReady=false;metadataFailed=false;browseMode='episodes';episodeId='';episodeAirDate='';episodeReturn=null;selectCollection(e.target.value);
      queryDraft=null;state={query:'',song:'',year:'',venue:'',date:'',artist:'',broadcast_year:'',host:'',sort:episodeBrowser()?'broadcast_newest':defaultSort()};defaultEpisode();
      setFilterDrawer(false);
      updateSortOptions();state.sort=episodeBrowser()?'broadcast_newest':defaultSort();setSearchPanel(wide.matches);render();loadPlayback();
    };
    for(const b of document.querySelectorAll('#browse-tabs button'))b.onclick=()=>setBrowse(b.dataset.mode);
    $('browse-value').onchange=e=>setFacet(primaryFacet(),e.target.value);
    $('back-episodes').onclick=backEpisodes;
    $('episode-explore-collection').onclick=exploreEpisodeCollection;
    $('episode-return-playlist').onclick=returnEpisodePlaylist;
    $('episode-year-picker').onchange=e=>{
      const year=e.target.value,latest=episodeSequence().filter(a=>a.air_date.startsWith(year)).at(-1);
      if(latest)openEpisode(latest.id,false,null,latest.air_date);
    };
    $('episode-picker').onchange=e=>{const [id,airDate]=e.target.value.split('|');openEpisode(id,false,null,airDate)};
    $('previous-episode').onclick=()=>moveEpisode(-1);
    $('next-episode').onclick=()=>moveEpisode(1);
    setupSearch();$('explore-back').onclick=backExplore;
    for(const k of facets)$(k)?.addEventListener('change',e=>setFacet(k,e.target.value));
    {
      $('crew-prev-day').onclick=()=>moveCrewDay(-1);$('crew-next-day').onclick=()=>moveCrewDay(1);
      $('crew-day-picker').onclick=toggleCrewCalendar;$('crew-search-all').onclick=toggleCrewSearch;
      $('crew-explore-collection').onclick=searchAllCrewDates;
      $('crew-calendar-prev').onclick=()=>moveCrewCalendar(-1);$('crew-calendar-next').onclick=()=>moveCrewCalendar(1);
      $('crew-calendar-close').onclick=()=>closeCrewCalendar(true);
      document.addEventListener('pointerdown',e=>{if(!$('crew-calendar').hidden&&!$('crew-date-bar').contains(e.target))closeCrewCalendar()});
      document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('crew-calendar').hidden){e.preventDefault();closeCrewCalendar(true)}});
      $('crew-concert-back').onclick=()=>openCrewDay(crewLastDay||latestCrewDay());
      $('crew-show-day').onclick=()=>openCrewDay(state.day);
      $('crew-concert-sort').onchange=()=>{crewRequestedConcert='';crewConcertLimit=20;render()};
      $('crew-concert-more').onclick=()=>{crewConcertLimit+=20;render()};
    }
    $('sort').onchange=e=>{state.sort=e.target.value;render()};
    const wide=matchMedia('(min-width:55rem)');
    setSearchPanel(morning()?crewSearchActive:wide.matches);
    const pickers=$('facet-pickers'),filterToggles=[$('filters-toggle'),$('crew-filters-toggle')];
    chartsWide=wide.matches;setupChartTabs();
    for(const button of filterToggles)button.onclick=()=>setFilterDrawer(!pickers.classList.contains('is-open'));

    wide.addEventListener('change',e=>{
      chartsWide=e.matches;renderCharts();
    });
    setupPlayer();setupMoreResults();render();loadPlayback();
  }catch(error){
    $('status').textContent='Catalog unavailable';
    $('error').hidden=false;$('error').textContent='Could not load collection-catalog.json. Serve the project directory over HTTP and open /explore/. '+error.message;
  }
}
if(typeof document!=='undefined')init();
if(typeof module!=='undefined')module.exports={matches,counts,sortRows};
