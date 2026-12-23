'use strict';
const $=id=>document.getElementById(id), v=$('v');
const shapes={
 history:'M3 12a9 9 0 1 1 2.7 6.4M3 5v7h6M12 7v5l3 2',
 folder:'M3 7V5a2 2 0 0 1 2-2h5l3 3h6a2 2 0 0 1 2 2v1M3 7v12q0 2 2 2h13q2 0 2-2l2-8H6l-3 9',
 settings:'M9 4l1-2h4l1 2 2 1 2-.2 2 3.4-1 2v3.6l1 2-2 3.4-2-.2-2 1-1 2h-4l-1-2-2-1-2 .2-2-3.4 1-2v-3.6l-1-2 2-3.4L7 5z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
 left:'M15 6l-6 6 6 6',right:'M9 6l6 6-6 6',down:'M6 9l6 6 6-6',calendar:'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M7 3v4m10-4v4M3 10h18',
 mute:'M11 4L6 9H2v6h4l5 5zM16 10l5 5m0-5-5 5',volume:'M11 4L6 9H2v6h4l5 5zM15 9q3 3 0 6m3-9q6 6 0 12',
 prev:'M6 5v14M19 5L9 12l10 7z',next:'M18 5v14M5 5l10 7-10 7z',
 back:'M3 4v5h5M3 9a9 9 0 1 1 .3 7',ahead:'M21 4v5h-5m5 0a9 9 0 1 0-.3 7',
 play:'M7 4l12.5 8L7 20z',pause:'M6 5h3.5v14H6zM15 5h3.5v14H15z',
 download:'M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3M12 3v12m-5-5 5 5 5-5',
 full:'M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5',minus:'M5 12h14',plus:'M5 12h14M12 5v14',
 sort:'M3 6h12M3 12h8m-8 6h4M18 9v11m-4-4 4 4 4-4',mark:'M5 21V5q0-2 2-2h10q2 0 2 2v16l-7-5z',
 close:'M6 6l12 12M6 18 18 6',refresh:'M21 12a9 9 0 1 1-2.6-6.4M21 4v5h-5'
};
function svg(k){
 const filled=['prev','next','play','pause'].includes(k)
 return '<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" stroke="currentColor" fill="'+(filled?'currentColor':'none')+'" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75"><path d="'+shapes[k]+'"/>'+(['back','ahead'].includes(k)?'<text x="12" y="15.5" font-size="9" font-weight="700" text-anchor="middle" fill="currentColor" stroke="none">10</text>':'')+'</svg>'
}
function icon(node,k,label){node.innerHTML=svg(k);if(label){node.title=label;node.setAttribute('aria-label',label)}}
document.querySelectorAll('[data-i]').forEach(e=>icon(e,e.dataset.i,e.title))

const pad=n=>String(n).padStart(2,'0'), hh=n=>[Math.floor(n/3600)%24,Math.floor(n/60)%60,Math.floor(n)%60].map(pad).join(':'), dateStr=s=>s.slice(6)+'/'+s.slice(4,6)+'/'+s.slice(0,4)
const duration=n=>n<3600?hh(n).slice(3):hh(n)
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x))
const read=(key,def)=>{try{return JSON.parse(localStorage.getItem('nhaminh.gh.'+key))??def}catch{return def}}
const write=(key,val)=>{try{localStorage.setItem('nhaminh.gh.'+key,JSON.stringify(val))}catch{}}

const marks=new Set(read('marks',[]))
const blobCache=new Map() // fileId -> {url, size}
const BEACON_NAME='Ranger2-20990101-000000-1s.mp4'
let data=[],day=[],current=null,days=[],rate=1,listTab='hour',reverse=true,sourceMode='none',liveView=false,zoom=1,origin=0,width=1,start=0,end=1,drag=null,notice,flash,paintRaf=0
let pendingSeek=null,prefetchingId='',seekDragging=false
let accessToken='',tokenExpiresAt=0,tokenClient=null,loadAbort=null,folderIdCache='',lastSig=''
let liveOrigin=read('liveOrigin',''),liveToken=read('liveToken',''),mergedHours=[]
let liveQual='360p',liveFast=false,liveCtrl=null,liveChase=null,liveBlobUrl=null,liveUsingHls=false,hlsInst=null,liveRetries=0,liveRetryTimer=null
const liveVid=$('liveVid'),liveImg=$('liveImg')
const isApple=/iPhone|iPad|iPod/i.test(navigator.userAgent)||(!window.MediaSource&&liveVid.canPlayType('application/vnd.apple.mpegurl'))

const DRIVE_API='https://www.googleapis.com/drive/v3'
const SCOPE='https://www.googleapis.com/auth/drive.file'

function toast(t){$('toast').textContent=t;$('toast').hidden=false;clearTimeout(notice);notice=setTimeout(()=>$('toast').hidden=true,3000)}

function entry(name,url,seconds,modified,fileId,size){
 const m=name.match(/(20\d\d[01]\d[0-3]\d)[_-]([0-2]\d)([0-5]\d)([0-5]\d)/)
 const d=new Date(modified||Date.now())
 const date=m?m[1]:d.getFullYear()+pad(d.getMonth()+1)+pad(d.getDate())
 const at=m?+m[2]*3600 + +m[3]*60 + +m[4]:d.getHours()*3600+d.getMinutes()*60+d.getSeconds()
 return {date,at,name,url,seconds,fileId:fileId||'',size:size||0,id:[name,modified||'',seconds].join('|')}
}

function pop(container,values,active,display,act){
 container.replaceChildren()
 for(const value of values){
  const btn=document.createElement('button')
  btn.className=value===active?'active':''
  btn.textContent=display(value)
  btn.onclick=()=>{act(value);container.hidden=true}
  container.append(btn)
 }
}

function preconnectOrigin(url){
 if(!url||document.querySelector('link[data-pre="'+url+'"]'))return
 const l=document.createElement('link');l.rel='preconnect';l.href=url;l.crossOrigin='anonymous';l.dataset.pre=url
 document.head.append(l)
}
if(liveOrigin)preconnectOrigin(liveOrigin)

function activeAuthKey(){return liveToken||deviceKey||''}
function keyParam(){const k=activeAuthKey();return k?encodeURIComponent(k):''}
function liveApiUrl(path,extra=''){
 if(!liveOrigin)return ''
 const sep=path.includes('?')?'&':'?'
 return liveOrigin+path+(keyParam()?`${sep}k=${keyParam()}`:'')+(extra?((keyParam()||path.includes('?'))?'&':'?')+extra:'')
}

function stopLiveStream(notifyServer=true){
 if(liveRetryTimer){clearTimeout(liveRetryTimer);liveRetryTimer=null}
 if(hlsInst){try{hlsInst.destroy()}catch{};hlsInst=null}
 if(liveCtrl){try{liveCtrl.abort()}catch{};liveCtrl=null}
 if(liveChase){clearInterval(liveChase);liveChase=null}
 liveVid.playbackRate=1
 liveVid.pause();liveVid.removeAttribute('src');liveVid.load()
 liveImg.hidden=true;liveImg.removeAttribute('src')
 if(liveBlobUrl){URL.revokeObjectURL(liveBlobUrl);liveBlobUrl=null}
 if(notifyServer&&liveOrigin&&activeAuthKey()){
  fetch(liveApiUrl('/stop'),{method:'POST',keepalive:true,mode:'cors'}).catch(()=>{})
 }
}

function findAvc(buf){
 for(let i=0;i<=buf.length-8;i++){
  if(buf[i]===0x61&&buf[i+1]===0x76&&buf[i+2]===0x63&&buf[i+3]===0x43){
   const h=n=>n.toString(16).padStart(2,'0')
   return 'video/mp4; codecs="avc1.'+h(buf[i+5])+h(buf[i+6])+h(buf[i+7])+'"'
  }
 }
 return null
}

async function recoverLiveStream(reason=''){
 if(!liveView)return
 if(liveRetryTimer)return
 liveRetries++
 if(liveRetries>4){
  $('liveState').hidden=false
  $('liveState').textContent='Tạm mất kết nối camera. Bấm Tải lại hoặc ⚡ Siêu nhanh để thử lại.'
  return
 }
 $('liveState').hidden=false
 $('liveState').textContent=`Đang tự kết nối lại camera (${liveRetries}/4)…`
 const oldOrigin=liveOrigin
 liveOrigin=''
 await discoverLiveOrigin()
 if(liveOrigin)preconnectOrigin(liveOrigin)
 if(!liveView)return
 if(liveOrigin&&liveOrigin!==oldOrigin){
  liveRetries=0
  startLivePlayback()
  return
 }
 liveRetryTimer=setTimeout(()=>{
  liveRetryTimer=null
  if(liveView)startLivePlayback()
 },2500)
}

function startLiveMjpeg(){
 stopLiveStream(false)
 liveFast=true;liveUsingHls=false
 $('liveFast').classList.add('active')
 liveVid.hidden=true;liveImg.hidden=false
 $('liveState').hidden=false
 $('liveState').textContent='Đang mở luồng Siêu nhanh (12fps · không tiếng)…'
 liveImg.onload=()=>{liveRetries=0;$('liveState').hidden=true}
 liveImg.onerror=()=>{if(liveView)recoverLiveStream('mjpeg')}
 liveImg.src=liveApiUrl('/live.mjpeg','t='+Date.now())
}

function startLiveHls(){
 stopLiveStream(false)
 liveFast=false;liveUsingHls=true
 $('liveFast').classList.remove('active')
 liveImg.hidden=true;liveVid.hidden=false
 $('liveState').hidden=false
 $('liveState').textContent='Đang mở luồng '+(liveQual==='3k'?'3K Siêu nét':'360p')+' (có âm thanh)…'
 liveVid.src=liveApiUrl('/hls/live.m3u8','q='+liveQual+'&t='+Date.now())
 liveVid.load()
 const p=liveVid.play()
 if(p&&p.catch)p.catch(()=>{
  if(liveView){$('liveState').hidden=false;$('liveState').textContent='▶ Chạm vào đây để bắt đầu phát trực tiếp'}
 })
}

function startLiveHlsJs(){
 stopLiveStream(false)
 liveFast=false;liveUsingHls=true
 $('liveFast').classList.remove('active')
 liveImg.hidden=true;liveVid.hidden=false
 $('liveState').hidden=false
 $('liveState').textContent='Đang mở luồng '+(liveQual==='3k'?'3K Siêu nét':'360p mượt')+' (có âm thanh)…'
 const src=liveApiUrl('/hls/live.m3u8','q='+liveQual+'&t='+Date.now())
 const hls=new window.Hls({
  lowLatencyMode:false,
  enableWorker:true,
  startFragPrefetch:true,
  liveSyncDurationCount:1,
  liveMaxLatencyDurationCount:4,
  maxLiveSyncPlaybackRate:1.08,
  maxBufferLength:10,
  maxMaxBufferLength:20,
  backBufferLength:6,
  fragLoadingTimeOut:15000,
  manifestLoadingTimeOut:15000,
  levelLoadingTimeOut:15000
 })
 hlsInst=hls
 hls.attachMedia(liveVid)
 hls.on(window.Hls.Events.MEDIA_ATTACHED,()=>{hls.loadSource(src)})
 hls.on(window.Hls.Events.MANIFEST_PARSED,()=>{
  const p=liveVid.play()
  if(p&&p.catch)p.catch(()=>{
   if(liveView){$('liveState').hidden=false;$('liveState').textContent='▶ Chạm vào đây để bắt đầu phát trực tiếp'}
  })
 })
 let hlsNetErrs=0
 hls.on(window.Hls.Events.FRAG_LOADED,()=>{hlsNetErrs=0;liveRetries=0})
 hls.on(window.Hls.Events.ERROR,(_,ev)=>{
  if(!ev.fatal||!liveView||hlsInst!==hls)return
  if(ev.type===window.Hls.ErrorTypes.MEDIA_ERROR){
   hls.recoverMediaError()
   return
  }
  if(ev.type===window.Hls.ErrorTypes.NETWORK_ERROR){
   hlsNetErrs++
   if(hlsNetErrs<=1){hls.startLoad();return}
   recoverLiveStream('hls-net')
   return
  }
  if(liveQual==='3k'){
   liveQual='360p'
   $('liveQual').textContent='360p Nhẹ'
   toast('Thiết bị không giải mã được 3K HEVC, đã chuyển sang 360p mượt.')
   startLiveHlsJs()
  }else{
   recoverLiveStream('hls-fatal')
  }
 })
}

async function startLiveMse(){
 stopLiveStream(false)
 liveFast=false;liveUsingHls=false
 $('liveFast').classList.remove('active')
 liveImg.hidden=true;liveVid.hidden=false
 $('liveState').hidden=false
 $('liveState').textContent='Đang mở luồng trực tiếp mượt (20fps)…'
 const ms=new MediaSource()
 liveBlobUrl=URL.createObjectURL(ms)
 liveVid.src=liveBlobUrl
 const ac=new AbortController();liveCtrl=ac
 try{
  const res=await fetch(liveApiUrl('/live.mp4','t='+Date.now()),{signal:ac.signal,cache:'no-store',mode:'cors'})
  if(!res.ok||!res.body)throw Error('HTTP '+res.status)
  if(ms.readyState!=='open')await new Promise((ok,no)=>{ms.addEventListener('sourceopen',ok,{once:true});ac.signal.addEventListener('abort',no,{once:true})})
  const reader=res.body.getReader()
  let init=new Uint8Array(0),sb=null;const q=[]
  const concatChunks=arr=>{
   if(arr.length===1)return arr[0]
   let len=0;for(const a of arr)len+=a.length
   const out=new Uint8Array(len);let off=0
   for(const a of arr){out.set(a,off);off+=a.length}
   return out
  }
  const pump=()=>{
   if(!sb||sb.updating||!q.length||ms.readyState!=='open')return
   try{
    if(liveVid.buffered.length&&liveVid.buffered.end(0)-liveVid.buffered.start(0)>20&&liveVid.currentTime-liveVid.buffered.start(0)>9){sb.remove(0,liveVid.currentTime-4);return}
    const batch=concatChunks(q.splice(0,q.length))
    sb.appendBuffer(batch)
   }catch{}
  }
  liveChase=setInterval(()=>{
   if(document.hidden||!liveVid.buffered.length)return
   const end=liveVid.buffered.end(liveVid.buffered.length-1)
   const lag=end-liveVid.currentTime
   if(lag>7){liveVid.currentTime=Math.max(0,end-1.5);liveVid.playbackRate=1}
   else if(lag>2.2)liveVid.playbackRate=1.06
   else if(lag<1.3)liveVid.playbackRate=1
   if(liveVid.paused)liveVid.play().catch(()=>{})
  },1500)
  while(!ac.signal.aborted){
   const {done,value}=await reader.read()
   if(done)break
   if(!sb){
    const m=new Uint8Array(init.length+value.length);m.set(init);m.set(value,init.length);init=m
    const mime=findAvc(init);if(!mime)continue
    sb=ms.addSourceBuffer(mime);sb.mode='segments'
    sb.addEventListener('updateend',()=>{pump();if(liveVid.paused&&liveVid.buffered.length)liveVid.play().catch(()=>{})})
    q.push(init);init=null;pump();liveVid.play().catch(()=>{})
   }else{
    q.push(value);pump()
   }
  }
 }catch{
  if(!ac.signal.aborted){
   if(isApple&&liveVid.canPlayType('application/vnd.apple.mpegurl'))startLiveHls()
   else startLiveMjpeg()
  }
 }
}

function startLiveMuxAudio(){
 stopLiveStream(false)
 liveFast=false;liveUsingHls=false
 $('liveFast').classList.remove('active')
 liveImg.hidden=true;liveVid.hidden=false
 $('liveState').hidden=false
 $('liveState').textContent='Đang mở luồng trực tiếp có âm thanh…'
 liveVid.src=liveApiUrl('/live-mux.mp4','t='+Date.now())
 liveVid.load()
 liveVid.play().catch(()=>{})
}

function supportsHevcMse(){
 if(isApple)return true
 if(!window.MediaSource?.isTypeSupported)return false
 return MediaSource.isTypeSupported('video/mp4; codecs="hvc1.1.6.L120.90"')
  || MediaSource.isTypeSupported('video/mp4; codecs="hev1.1.6.L120.90"')
}

async function startLivePlayback(){
 if(!liveView)return
 if(!liveOrigin||!activeAuthKey()){
  $('liveState').hidden=false
  $('liveState').textContent='Đang tìm kết nối trực tiếp từ máy chủ camera…'
  await discoverLiveOrigin()
 }
 if(!liveOrigin||!activeAuthKey()){
  $('liveState').hidden=false
  $('liveState').textContent=(!deviceKey&&!accessToken)
   ?'Chạm vào đây để đăng nhập Google hoặc ghép QR 1 lần để xem trực tiếp.'
   :'Chưa thấy máy chủ camera trực tuyến. Kiểm tra Wi-Fi máy OPPO rồi bấm Tải lại.'
  return
 }
 if(liveFast)return startLiveMjpeg()
 if(isApple){
  if(liveVid.canPlayType('application/vnd.apple.mpegurl'))return startLiveHls()
 }
 if(liveQual==='3k'&&!supportsHevcMse()){
  liveQual='360p'
  $('liveQual').textContent='360p Nhẹ'
  toast('Trình duyệt trên máy này chưa hỗ trợ 3K HEVC — giữ 360p để xem mượt nhất.')
 }
 if(window.Hls?.isSupported?.())return startLiveHlsJs()
 if(!liveVid.muted)return startLiveMuxAudio()
 if(window.MediaSource&&liveQual==='360p')return startLiveMse()
 startLiveMjpeg()
}

function setLiveMode(on){
 if(on===liveView&&!on)return
 liveView=on
 $('tabLive').classList.toggle('active',on)
 $('tabReplay').classList.toggle('active',!on)
 $('liveBar').hidden=!on
 $('liveBadge').hidden=!on
 $('replayControls').hidden=on
 $('seekWrap').hidden=on
 if(on){
  v.pause();v.hidden=true
  $('gate').hidden=true;$('loading').hidden=true;$('error').hidden=true
  startLivePlayback()
 }else{
  stopLiveStream(true)
  liveVid.hidden=true;liveImg.hidden=true;$('liveState').hidden=true
  v.hidden=false
  if(!current&&!data.length)$('gate').hidden=false
 }
}

$('liveState').onclick=async()=>{
 if(!liveView)return
 if(!liveOrigin||!activeAuthKey()){
  if(!deviceKey&&!accessToken){
   await syncDrive(false)
   if(accessToken)startLivePlayback()
   return
  }
  await discoverLiveOrigin()
  startLivePlayback()
  return
 }
 if(liveFast){startLiveMjpeg();return}
 liveVid.play().then(()=>{$('liveState').hidden=true}).catch(()=>startLivePlayback())
}
liveVid.onplaying=liveVid.onloadeddata=()=>{if(liveView){liveRetries=0;$('liveState').hidden=true}}
liveVid.ontimeupdate=()=>{if(liveView&&(liveVid.readyState>=2||liveVid.currentTime>0)){liveRetries=0;$('liveState').hidden=true}}
liveVid.onerror=()=>{if(liveView)recoverLiveStream('video')}

$('liveSound').onclick=()=>{
 if(liveFast){liveFast=false;$('liveFast').classList.remove('active')}
 liveVid.muted=!liveVid.muted
 $('liveSound').textContent=liveVid.muted?'🔇 Bật tiếng':'🔊 Có tiếng'
 if(!liveUsingHls)startLivePlayback()
 else liveVid.play().catch(()=>{})
}
$('liveQual').onclick=()=>{
 liveFast=false;$('liveFast').classList.remove('active')
 liveQual=liveQual==='360p'?'3k':'360p'
 $('liveQual').textContent=liveQual==='3k'?'3K Siêu nét':'360p Nhẹ'
 startLivePlayback()
}
$('liveFast').onclick=()=>{
 liveFast=!liveFast
 $('liveFast').classList.toggle('active',liveFast)
 startLivePlayback()
}
$('liveReload').onclick=async()=>{
 liveRetries=0
 liveOrigin=''
 await discoverLiveOrigin()
 startLivePlayback()
}
function isPseudoFull(){return $('player').classList.contains('pseudo-full')}
function exitPseudoFull(){
 $('player').classList.remove('pseudo-full','rot90')
 document.body.classList.remove('is-full')
 $('fsTopBar').hidden=true
 $('fsRotate').textContent='↻ Xoay ngang'
 if(document.fullscreenElement||document.webkitFullscreenElement){
  try{(document.exitFullscreen?document.exitFullscreen():document.webkitExitFullscreen())?.catch?.(()=>{})}catch{}
 }
 try{screen.orientation?.unlock?.()}catch{}
}
function enterPseudoFull(){
 $('player').classList.add('pseudo-full')
 document.body.classList.add('is-full')
 $('fsTopBar').hidden=false
}
async function toggleFullscreen(vidEl,allowNativeVid=true){
 if(isPseudoFull()){exitPseudoFull();return}
 if(document.fullscreenElement||document.webkitFullscreenElement){
  try{await Promise.race([Promise.resolve(document.exitFullscreen?document.exitFullscreen():document.webkitExitFullscreen()),new Promise(r=>setTimeout(r,250))])}catch{}
  try{screen.orientation?.unlock?.()}catch{}
  return
 }
 const req=$('player').requestFullscreen||$('player').webkitRequestFullscreen
 const isTouchMobile=window.matchMedia('(pointer: coarse)').matches||window.innerWidth<=820
 // 1. iPhone Safari native video fullscreen (with short timeout fallback to pseudo-full)
 if(isApple&&allowNativeVid&&vidEl&&typeof vidEl.webkitEnterFullscreen==='function'&&vidEl.readyState>=1){
  try{
   vidEl.webkitEnterFullscreen()
   await new Promise(r=>setTimeout(r,180))
   if(vidEl.webkitDisplayingFullscreen)return
  }catch{}
 }
 // 2. Mobile phones / WebViews / Zalo / PWA: ALWAYS enter instant 0ms full-bleed fullscreen with Rotate & Exit controls,
 // and optionally request native status-bar hiding + landscape lock non-blockingly!
 if(isTouchMobile){
  enterPseudoFull()
  if(req&&!isApple){
   try{
    Promise.resolve(req.call($('player'))).then(()=>{
     try{screen.orientation?.lock?.('landscape').catch(()=>{})}catch{}
    }).catch(()=>{})
   }catch{}
  }
  return
 }
 // 3. Desktop PC: try native fullscreen with 250ms timeout, fallback cleanly to pseudo-full
 if(req){
  try{
   await Promise.race([Promise.resolve(req.call($('player'))),new Promise(r=>setTimeout(r,250))])
   if(document.fullscreenElement||document.webkitFullscreenElement)return
  }catch{}
 }
 enterPseudoFull()
}
document.addEventListener('fullscreenchange',()=>{
 if(!document.fullscreenElement){
  try{screen.orientation?.unlock?.()}catch{}
  if(isPseudoFull()&&!window.matchMedia('(pointer: coarse)').matches&&window.innerWidth>820)exitPseudoFull()
 }
})
$('fsExit').onclick=exitPseudoFull
$('fsRotate').onclick=()=>{
 const on=$('player').classList.toggle('rot90')
 $('fsRotate').textContent=on?'↻ Xoay dọc':'↻ Xoay ngang'
}
$('liveFull').onclick=()=>toggleFullscreen(liveVid,!liveFast)
document.addEventListener('visibilitychange',()=>{
 if(!liveView)return
 if(document.hidden)stopLiveStream(true)
 else startLivePlayback()
})
window.addEventListener('pagehide',()=>{if(liveView)stopLiveStream(true)})

$('tabLive').onclick=()=>setLiveMode(true)
$('tabReplay').onclick=()=>{setLiveMode(false);if(deviceKey)syncPrivate();else if(accessToken)syncDrive(false)}
$('openImouApp').onclick=()=>{
 const ua=navigator.userAgent||''
 if(/Android/i.test(ua)){
  location.href='intent://open#Intent;package=com.mm.android.smartlifeiot;S.browser_fallback_url=https%3A%2F%2Fplay.google.com%2Fstore%2Fapps%2Fdetails%3Fid%3Dcom.mm.android.smartlifeiot;end'
 }else if(/iPhone|iPad|iPod/i.test(ua)){
  location.href='imoulife://'
  setTimeout(()=>toast('Nếu chưa tự mở, hãy mở ứng dụng Imou Life trên màn hình chính.'),1200)
 }else{
  toast('Mở ứng dụng Imou Life trên điện thoại để xoay góc camera.')
 }
}

function loadItems(items,index){
 if(!items.length){
  data=[];day=[];current=null;days=[]
  $('count').textContent='0'
  $('list').innerHTML='<p>Chưa có bản ghi MP4 nào trong thư mục này.</p>'
  return
 }
 data=items.sort((a,b)=>a.date.localeCompare(b.date)||a.at-b.at)
 days=[...new Set(data.map(x=>x.date))]
 $('gate').hidden=true
 $('camera').textContent=sourceMode==='local'?'Video trên máy':'Sân trước'
 $('model').textContent=sourceMode==='local'?'Phát cục bộ · '+items.length+' tệp':sourceMode==='paired'?'Google Drive · Đã ghép QR · tự dọn 20 ngày':'Google Drive · '+(read('folder','Ranger 2 - Camera'))
 pickDay(data.at(index))
}

function dayHoursFor(date){
 return mergedHours.filter(h=>h.date===date).sort((a,b)=>a.hour-b.hour)
}

function activeTimeline(){
 if(current?.isHour){
  const dh=dayHoursFor(current.date)
  if(dh.length)return dh
 }
 return day
}

function findAnyForDate(d){
 return data.find(c=>c.date===d)||mergedHours.find(h=>h.date===d)
}

function pickDay(item){
 if(!item)return
 day=data.filter(c=>c.date===item.date)
 const idx=days.indexOf(item.date)
 $('prevDay').disabled=idx<=0;$('nextDay').disabled=idx<0||idx>=days.length-1
 $('day').textContent=dateStr(item.date)
 pop($('dayList'),[...days].reverse(),item.date,dateStr,x=>pickDay(findAnyForDate(x)))
 const dh=dayHoursFor(item.date)
 const preferHour=listTab==='hour'&&dh.length&&!item.isHour
 const targetItem=preferHour?dh.at(-1):item
 const tl=targetItem.isHour?dh:day
 start=tl[0].at;end=Math.max(...tl.map(c=>c.at+c.seconds));zoom=1
 if(sourceMode==='paired'&&current?.name===targetItem.name&&$('error').hidden){renderList();layout(targetItem.at+v.currentTime);return}
 choose(targetItem,0,false)
}

function renderList(){
 const list=$('list'),scroll=list.scrollTop
 list.replaceChildren()
 $('byHour').classList.toggle('active',listTab==='hour')
 $('all').classList.toggle('active',listTab==='all')
 $('saved').classList.toggle('active',listTab==='saved')
 if(listTab==='hour'){
  const activeDate=current?.date||day[0]?.date||''
  const mergedByHr=new Map(dayHoursFor(activeDate).map(h=>[h.hour,h]))
  const groups=new Map()
  for(const c of day){
   const hr=Math.floor(c.at/3600)%24
   if(!groups.has(hr))groups.set(hr,{hr,clips:[],totalSec:0,totalSize:0})
   const g=groups.get(hr)
   g.clips.push(c);g.totalSec+=c.seconds;g.totalSize+=c.size||0
  }
  for(const [hr,mh] of mergedByHr){
   if(!groups.has(hr))groups.set(hr,{hr,clips:[],totalSec:mh.seconds,totalSize:mh.size})
  }
  const rows=[...groups.values()].sort((a,b)=>reverse?b.hr-a.hr:a.hr-b.hr)
  $('count').textContent=rows.length+' giờ'
  for(const g of rows){
   const mh=mergedByHr.get(g.hr)
   const chosen=mh?(current?.name===mh.name):(g.clips.includes(current))
   const row=document.createElement('div')
   row.className='entry'+(chosen?' chosen':'')
   const nextHr=(g.hr+1)%24
   const title=`${pad(g.hr)}:00 – ${pad(nextHr)}:00`
   const durSec=mh?mh.seconds:g.totalSec
   const sizeVal=mh?mh.size:g.totalSize
   const mb=sizeVal?` · ${(sizeVal/1e6).toFixed(0)} MB`:''
   const tagTxt=mh?(mh.partial?'Video gộp (đang ghi)':'Video gộp 1 tiếng'):`Đang chờ gộp (${g.clips.length} đoạn)`
   const sub=chosen?`Đang chọn · ${duration(durSec)}${mb}`:`${tagTxt}${mb}`
   row.innerHTML='<button class="clip"><span class="hour-badge"><strong>'+pad(g.hr)+'h</strong><span>'+duration(durSec)+'</span></span><span><strong>'+title+'</strong><small>'+sub+'</small></span></button>'
   const btn=row.querySelector('button')
   btn.title=mh?`Phát 1 video dài ${duration(durSec)} (${mh.name})`:`Phát khung giờ ${title}`
   btn.onclick=()=>{
    if(liveView)setLiveMode(false)
    if(mh)choose(mh,0,true)
    else if(g.clips.length)choose(g.clips[0],0,true)
   }
   list.append(row)
  }
  if(!rows.length)list.innerHTML='<p>Chưa có bản ghi nào trong ngày này.</p>'
  list.scrollTop=scroll
  state()
  return
 }
 const visible=day.filter(c=>listTab!=='saved'||marks.has(c.id))
 $('count').textContent=visible.length
 if(reverse)visible.reverse()
 for(const c of visible){
  const row=document.createElement('div'),chosen=c===current
  row.className='entry'+(chosen?' chosen':'')
  const mb=c.size?` · ${(c.size/1e6).toFixed(1)} MB`:''
  row.innerHTML='<button class="clip"><span class="thumb">'+svg('play')+'<em>'+duration(c.seconds)+'</em></span><span><strong>'+hh(c.at)+'</strong><small>'+(chosen?'Đang chọn':'đến '+hh(c.at+c.seconds)+mb)+'</small></span></button><button class="icon star"></button>'
  const [clip,star]=row.querySelectorAll('button')
  clip.title=c.name;clip.onclick=()=>{if(liveView)setLiveMode(false);choose(c,0,true)}
  const marked=marks.has(c.id)
  star.classList.toggle('on',marked);icon(star,'mark',marked?'Bỏ lưu':'Đánh dấu')
  star.setAttribute('aria-pressed',marked)
  star.onclick=()=>{
   if(marked)marks.delete(c.id);else marks.add(c.id)
   write('marks',[...marks]);renderList();toast(marked?'Đã bỏ dấu trang':'Đã đánh dấu trên thiết bị này')
  }
  list.append(row)
 }
 if(!visible.length)list.innerHTML='<p>Chưa có bản ghi nào được đánh dấu trong ngày này.</p>'
 list.scrollTop=scroll
 state()
}

function state(){
 icon($('play'),v.paused?'play':'pause',v.paused?'Phát':'Tạm dừng')
 const label=document.querySelector('.chosen small')
 if(label&&current){
  if(current.isHour){
   const mb=current.size?` · ${(current.size/1e6).toFixed(0)} MB`:''
   label.textContent=(v.ended?'Đã xem':v.paused?'Đang chọn':'Đang phát')+` · ${duration(current.seconds)}${mb}`
  }else if(listTab==='hour'){
   const hr=Math.floor(current.at/3600)%24
   const inHr=day.filter(c=>Math.floor(c.at/3600)%24===hr)
   const idx=inHr.indexOf(current)+1
   label.textContent=(v.ended?'Đã xem':v.paused?'Đang chọn':'Đang phát')+` · đoạn ${idx}/${inHr.length} (${hh(current.at)})`
  }else{
   label.textContent=v.ended?'Đã xem':v.paused?'Đang chọn':'Đang phát'
  }
 }
}
function run(){v.play().catch(e=>{if(e.name!=='AbortError')state()})}

function putBlobCache(fileId,blob){
 const url=URL.createObjectURL(blob)
 blobCache.set(fileId,{url,size:blob.size})
 if(blobCache.size>4){
  for(const key of blobCache.keys()){
   if(key!==fileId&&key!==current?.fileId){
    URL.revokeObjectURL(blobCache.get(key).url)
    blobCache.delete(key)
    if(blobCache.size<=4)break
   }
  }
 }
 return url
}

async function fetchDriveClipBlob(c,silentPrefetch=false){
 if(blobCache.has(c.fileId))return blobCache.get(c.fileId).url
 let ctrl=null
 if(!silentPrefetch){
  if(loadAbort)loadAbort.abort()
  ctrl=new AbortController()
  loadAbort=ctrl
  $('loading').hidden=false
  $('loading').textContent='Đang tải video từ Google Drive…'
 }
 let blob
 if(sourceMode==='paired'){
  blob=await pairedVideo(c,ctrl?.signal)
 }else{
  await ensureValidToken(!silentPrefetch)
  const res=await fetch(`${DRIVE_API}/files/${encodeURIComponent(c.fileId)}?alt=media`,{
   headers:{Authorization:'Bearer '+accessToken},
   signal:ctrl?.signal
  })
  if(res.status===401){accessToken='';throw Error('Phiên Google hết hạn, bấm Đăng nhập lại.')}
  if(!res.ok)throw Error('Không tải được video từ Drive (HTTP '+res.status+').')
  const total=Number(res.headers.get('content-length'))||c.size||0
  if(res.body&&total>0&&!silentPrefetch){
   const reader=res.body.getReader(),parts=[]
   let got=0
   while(true){
    const {done,value}=await reader.read()
    if(done)break
    parts.push(value);got+=value.length
    const pct=Math.min(99,Math.round(got*100/total))
    $('loading').textContent=`Đang tải video (${pct}%)…`
   }
   blob=new Blob(parts,{type:'video/mp4'})
  }else{
   blob=await res.blob()
  }
 }
 return putBlobCache(c.fileId,blob)
}

function maybePrefetchNext(){
 if(!current||current.isHour||!$('auto').checked||navigator.connection?.saveData)return
 if(!Number.isFinite(v.duration)||v.duration<=0||v.currentTime/v.duration<0.7)return
 const next=day[day.indexOf(current)+1]
 if(!next||!next.fileId||blobCache.has(next.fileId)||prefetchingId===next.fileId)return
 if(sourceMode!=='paired'&&sourceMode!=='drive')return
 prefetchingId=next.fileId
 fetchDriveClipBlob(next,true).catch(()=>{}).finally(()=>{if(prefetchingId===next.fileId)prefetchingId=''})
}

async function choose(c,t=0,play=!v.paused){
 if(!c)return
 if(liveView)setLiveMode(false)
 const change=c!==current||!$('error').hidden
 const targetSec=clamp(t,0,c.seconds)
 if(change){
  v.pause();current=c;pendingSeek=targetSec
  const tl=activeTimeline()
  if(tl.length){start=tl[0].at;end=Math.max(...tl.map(x=>x.at+x.seconds))}
  $('error').hidden=true
  $('tag').hidden=!c.name.startsWith('DEMO-')&&!c.isHour
  if(c.name.startsWith('DEMO-'))$('tag').textContent='Bản mẫu'
  else if(c.isHour)$('tag').textContent=c.partial?'Gộp giờ (đang ghi)':'Gộp 1 tiếng'
  $('info').textContent=c.name+(c.size?` · ${(c.size/1e6).toFixed(2)} MB`:'')+(c.isHour?` · Video dài ${duration(c.seconds)}`:'')
  $('seek').max=c.seconds
  const curIdx=tl.indexOf(c)
  $('prev').disabled=curIdx<=0;$('next').disabled=curIdx<0||curIdx>=tl.length-1
  renderList()
  const row=document.querySelector('.chosen'),list=$('list')
  if(row){const y=row.getBoundingClientRect().top-list.getBoundingClientRect().top
   if(y<0||y+row.offsetHeight>list.clientHeight)list.scrollTop+=y-list.clientHeight/2+row.offsetHeight/2}
  try{
   const fastClipUrl=(!c.isHour&&sourceMode==='paired'&&liveOrigin&&activeAuthKey()&&/^Ranger2-\d{8}-\d{6}-\d+s\.mp4$/.test(c.name))
    ?liveApiUrl('/api/clip/'+encodeURIComponent(c.name)):''
   const srcUrl=c.isHour?c.url:(fastClipUrl||(sourceMode==='drive'||sourceMode==='paired'?await fetchDriveClipBlob(c,false):c.url))
   if(current!==c)return
   $('loading').hidden=true
   v.src=srcUrl;v.playbackRate=rate
   $('download').href=c.dlUrl||(fastClipUrl?liveApiUrl('/api/clip/'+encodeURIComponent(c.name),'dl=1'):srcUrl);$('download').download=c.name
  }catch(e){
   if(e.name==='AbortError'||current!==c)return
   $('loading').hidden=true
   $('error').hidden=false;$('error').textContent=e.message||'Lỗi tải video.'
   return
  }
 }else{
  pendingSeek=null
  v.currentTime=targetSec
 }
 if(play)run();else v.pause()
 if(!drag)layout(c.at+targetSec)
 paint(c.at+targetSec)
}

function formatSpan(sec){
 const full=Math.max(1,end-start)
 if(sec>=full-2)return 'Cả ngày'
 if(sec>=3600)return +(sec/3600).toFixed(sec%3600?1:0)+' giờ'
 if(sec>=60)return Math.round(sec/60)+' phút'
 return Math.max(1,Math.round(sec))+' giây'
}

function layout(now,anchorFrac=0.5){
 const tl=activeTimeline()
 if(!tl.length)return
 const track=$('track')
 const full=Math.max(1,end-start)
 width=clamp(full/zoom,Math.min(60,full),full)
 origin=clamp(now-width*anchorFrac,start,Math.max(start,end-width))
 $('span').textContent=formatSpan(width)
 $('less').disabled=zoom<=1.01;$('more').disabled=width<=65
 let bars='',ticks=''
 for(const c of tl){
  const x=100*(c.at-origin)/width,w=100*c.seconds/width
  if(x+w>0&&x<100)bars+='<div class="'+(current===c?'current':'')+'" style="left:'+x+'%;width:'+Math.max(.35,w)+'%"></div>'
 }
 $('bars').innerHTML=bars
 const count=track.clientWidth<520?3:6
 for(let i=0;i<=count*5;i++){
  const pct=i*100/(count*5)
  ticks+='<i style="left:'+pct+'%"></i>'
  if(i%5===0){
   const time=hh(Math.round(origin+width*pct/100))
   ticks+='<span style="left:'+pct+'%;transform:translateX(-'+(i===0?0:i===count*5?100:50)+'%)">'+(width>=count*60?time.slice(0,5):time)+'</span>'
  }
 }
 $('ticks').innerHTML=ticks
 track.setAttribute('aria-valuemin',start);track.setAttribute('aria-valuemax',end)
}

function paint(now,fromUser=false){
 if(!current)return
 if(!fromUser&&(seekDragging||drag))return
 if(now===undefined)now=current.at+(pendingSeek!==null&&v.readyState<1?pendingSeek:v.currentTime)
 if(!drag&&!seekDragging&&(now>origin+width+.01||now<origin))layout(now)
 const p=clamp((now-origin)/width,0,1)
 $('needle').style.left=100*p+'%'
 $('clock').style.left='clamp(0px, calc('+p*100+'% - 37px), calc(100% - 74px))'
 $('clock').textContent=hh(now)
 $('track').setAttribute('aria-valuenow',now);$('track').setAttribute('aria-valuetext',hh(now))
 const rel=clamp(now-current.at,0,Math.max(1,current.seconds))
 const pct=100*rel/Math.max(1,current.seconds)+'%'
 if(!seekDragging||fromUser)$('seek').value=rel
 $('seek').style.setProperty('--p',pct)
 $('seekTip').style.setProperty('--p',pct)
 $('seekTip').textContent=hh(now)
 $('curTime').textContent=`${duration(rel)} · ${hh(now)}`
 $('totTime').textContent=duration(current.seconds)
}
function schedulePaint(now){if(paintRaf)return;paintRaf=requestAnimationFrame(()=>{paintRaf=0;paint(now)})}

function jump(now,play){
 const tl=activeTimeline()
 if(!tl.length)return
 const target=tl.find(c=>c.at<=now&&now<c.at+c.seconds) || tl.find(c=>c.at>now) || tl.at(-1)
 choose(target,clamp(now-target.at,0,target.seconds),play)
}
function skip(delta){
 if(!current)return
 const tl=activeTimeline()
 let idx=tl.indexOf(current),t=(pendingSeek!==null&&v.readyState<1?pendingSeek:v.currentTime)+delta
 if(idx<0)return
 while(t<0&&idx>0)t+=tl[--idx].seconds
 while(t>=tl[idx].seconds&&idx<tl.length-1)t-=tl[idx++].seconds
 choose(tl[idx],clamp(t,0,tl[idx].seconds))
}
function resize(z,anchorNow,anchorFrac=0.5){
 if(!current)return
 const full=Math.max(1,end-start)
 const maxZ=Math.max(1,full/60)
 zoom=clamp(z,1,maxZ)
 const ref=anchorNow!==undefined?anchorNow:(current.at+v.currentTime)
 layout(ref,anchorFrac)
 paint(undefined,false)
}

function stepZoom(dir){
 if(!current)return
 const full=Math.max(1,end-start)
 const presets=[full,10800,3600,900,300,60].filter((v,i,a)=>v<=full&&a.indexOf(v)===i)
 let curW=width
 let targetW=curW
 if(dir>0){
  targetW=presets.find(p=>p<curW*0.85)||presets.at(-1)
 }else{
  const wider=[...presets].reverse().find(p=>p>curW*1.15)
  targetW=wider||full
 }
 resize(full/Math.max(60,targetW))
}

$('more').onclick=()=>stepZoom(1)
$('less').onclick=()=>stepZoom(-1)
$('span').onclick=()=>{
 if(!current)return
 const full=Math.max(1,end-start)
 if(zoom>1.05)resize(1)
 else if(full>3900)resize(full/3600)
}
const track=$('track')
function trackNowFromEvent(e){
 const box=track.getBoundingClientRect()
 return origin+width*clamp((e.clientX-box.left)/box.width,0,1)
}
// PC Mouse Wheel Zoom anchored directly under mouse cursor!
track.addEventListener('wheel',e=>{
 if(!activeTimeline().length)return
 e.preventDefault()
 const box=track.getBoundingClientRect()
 const frac=clamp((e.clientX-box.left)/box.width,0,1)
 const anchorNow=origin+width*frac
 const factor=e.deltaY<0?1.35:(1/1.35)
 resize(zoom*factor,anchorNow,frac)
},{passive:false})

// Mobile 2-finger pinch-to-zoom + 1-finger smooth scrub on Timeline!
const activePts=new Map()
let pinch=null
track.onpointerdown=e=>{
 if(!activeTimeline().length)return
 e.preventDefault()
 try{track.setPointerCapture(e.pointerId)}catch{}
 activePts.set(e.pointerId,{x:e.clientX,y:e.clientY})
 if(activePts.size===2){
  // Switch cleanly from single-finger drag to 2-finger pinch zoom
  if(drag){drag=null}
  const [a,b]=[...activePts.values()]
  const dist=Math.max(12,Math.hypot(a.x-b.x,a.y-b.y))
  const box=track.getBoundingClientRect()
  const midFrac=clamp(((a.x+b.x)/2-box.left)/box.width,0,1)
  pinch={startDist:dist,startZoom:zoom,anchorNow:origin+width*midFrac,midFrac}
  return
 }
 if(activePts.size===1&&!pinch){
  const now=trackNowFromEvent(e)
  drag={playing:!v.paused,targetNow:now}
  v.pause()
  paint(now,true)
 }
}
track.onpointermove=e=>{
 if(!activePts.has(e.pointerId))return
 activePts.set(e.pointerId,{x:e.clientX,y:e.clientY})
 if(pinch&&activePts.size>=2){
  const [a,b]=[...activePts.values()]
  const dist=Math.max(12,Math.hypot(a.x-b.x,a.y-b.y))
  const box=track.getBoundingClientRect()
  const midFrac=clamp(((a.x+b.x)/2-box.left)/box.width,0,1)
  resize(pinch.startZoom*(dist/pinch.startDist),pinch.anchorNow,midFrac)
  return
 }
 if(drag&&!pinch){
  drag.targetNow=trackNowFromEvent(e)
  paint(drag.targetNow,true)
 }
}
function finishTrackPointer(e){
 activePts.delete(e.pointerId)
 if(activePts.size<2)pinch=null
 if(activePts.size===0&&drag){
  const {playing,targetNow}=drag
  drag=null
  jump(targetNow,playing)
 }
}
track.onpointerup=finishTrackPointer
track.onpointercancel=finishTrackPointer
track.onlostpointercapture=finishTrackPointer

const seekEl=$('seek')
function beginSeekDrag(){
 if(!current)return
 seekDragging=true
 $('seekTip').hidden=false
}
function commitSeekDrag(){
 if(!current)return
 const val=clamp(+seekEl.value,0,current.seconds)
 seekDragging=false
 $('seekTip').hidden=true
 pendingSeek=null
 if(v.readyState>=1)v.currentTime=val
 else pendingSeek=val
 paint(current.at+val,true)
}
seekEl.addEventListener('pointerdown',beginSeekDrag)
seekEl.addEventListener('touchstart',beginSeekDrag,{passive:true})
seekEl.oninput=()=>{
 if(!current)return
 seekDragging=true
 $('seekTip').hidden=false
 const val=clamp(+seekEl.value,0,current.seconds)
 paint(current.at+val,true)
}
seekEl.onchange=commitSeekDrag
seekEl.addEventListener('pointerup',()=>{if(seekDragging)commitSeekDrag()})
seekEl.addEventListener('pointercancel',()=>{if(seekDragging)commitSeekDrag()})
seekEl.addEventListener('touchend',()=>{if(seekDragging)commitSeekDrag()})
$('play').onclick=()=>{if(!current)return;v.paused?run():v.pause()}
v.onclick=()=>{if(!current)return;$('play').click();icon($('feedback'),v.paused?'pause':'play');$('feedback').hidden=false;clearTimeout(flash);flash=setTimeout(()=>$('feedback').hidden=true,450)}
v.ondblclick=()=>$('full').click()
v.onplay=v.onpause=state
v.ontimeupdate=()=>{schedulePaint();maybePrefetchNext()}
let retryPlaybackId=''
v.onerror=async()=>{
 if(!current)return
 const cid=current.id
 if(retryPlaybackId!==cid){
  retryPlaybackId=cid
  if(current.isHour){
   $('loading').hidden=false;$('loading').textContent='Đang tự cập nhật lại kết nối máy chủ…'
   const oldOrigin=liveOrigin
   liveOrigin=''
   await discoverLiveOrigin()
   if(liveOrigin&&liveOrigin!==oldOrigin&&current?.id===cid){
    current.url=liveApiUrl('/api/hour/'+encodeURIComponent(current.name))
    current.dlUrl=liveApiUrl('/api/hour/'+encodeURIComponent(current.name),'dl=1')
    v.src=current.url;v.load();v.play().catch(()=>{})
    $('loading').hidden=true
    return
   }
   $('loading').hidden=true
  }else if(sourceMode==='paired'&&v.src.includes('/api/clip/')){
   try{
    $('loading').hidden=false;$('loading').textContent='Đang tải dự phòng trực tiếp từ Google Drive…'
    const blobUrl=await fetchDriveClipBlob(current,false)
    if(current?.id===cid){
     $('loading').hidden=true
     v.src=blobUrl;v.load();v.play().catch(()=>{})
     return
    }
   }catch{}
   $('loading').hidden=true
  }
 }
 $('error').hidden=false
 $('error').textContent=current.isHour?'Máy chủ video 1 tiếng đang khởi động lại. Hãy thử lại sau vài giây hoặc xem ở tab Từng đoạn.':'Trình duyệt không phát được tệp này. Hãy thử bấm Làm mới hoặc tải xuống.'
}
v.onended=()=>{
 if(!current)return
 const tl=activeTimeline()
 const next=tl[tl.indexOf(current)+1]
 if($('loop').checked)choose(current,0,true)
 else if($('auto').checked&&next)choose(next,0,true)
 else state()
}
v.addEventListener('loadedmetadata',()=>{
 if(!current)return
 if(Number.isFinite(v.duration)&&v.duration>0){
  if(Math.abs(v.duration-current.seconds)>=.5){
   current.seconds=v.duration;$('seek').max=v.duration
   const tl=activeTimeline()
   end=Math.max(...tl.map(c=>c.at+c.seconds));renderList();resize(zoom)
  }
  if(pendingSeek!==null){
   const s=clamp(pendingSeek,0,v.duration)
   pendingSeek=null
   if(s>0.05)v.currentTime=s
   paint(current.at+s)
  }
 }
})
v.muted=true
$('sound').onclick=()=>{v.muted=!v.muted;icon($('sound'),v.muted?'mute':'volume',v.muted?'Bật âm thanh':'Tắt âm thanh')}
$('prev').onclick=()=>{const tl=activeTimeline();choose(tl[tl.indexOf(current)-1],0,true)}
$('next').onclick=()=>{const tl=activeTimeline();choose(tl[tl.indexOf(current)+1],0,true)}
$('back').onclick=()=>skip(-10);$('ahead').onclick=()=>skip(10)
$('full').onclick=()=>toggleFullscreen(v,true)
$('byHour').onclick=()=>{listTab='hour';renderList()}
$('all').onclick=()=>{listTab='all';renderList()}
$('saved').onclick=()=>{listTab='saved';renderList()}
$('sort').onclick=()=>{reverse=!reverse;$('sort').style.transform=reverse?'':'scaleY(-1)';$('sort').title=reverse?'Mới nhất trước':'Cũ nhất trước';renderList();$('list').scrollTop=0}
$('prevDay').onclick=()=>pickDay(findAnyForDate(days[days.indexOf(current.date)-1]))
$('nextDay').onclick=()=>pickDay(findAnyForDate(days[days.indexOf(current.date)+1]))
$('gear').onclick=()=>$('options').showModal();$('close').onclick=()=>$('options').close()
for(const key of ['auto','loop']){$(key).checked=read(key,key==='auto');$(key).onchange=()=>write(key,$(key).checked)}
function rates(){pop($('rates'),[.5,1,1.5,2,4,8],rate,n=>n+'×',n=>{v.playbackRate=rate=n;$('speed').textContent=n+'×';rates()})}
rates()
document.addEventListener('click',e=>{for(const [btn,menu] of [['calendar','dayList'],['speed','rates']]){$(menu).hidden=$(btn).contains(e.target)?!$(menu).hidden:true}})
document.onkeydown=e=>{
 if($('options').open||$('setupBox').open||['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName))return
 if(e.key==='Escape'){$('dayList').hidden=$('rates').hidden=true;if(isPseudoFull())exitPseudoFull()}
 if(e.key===' '&&e.target.tagName!=='BUTTON'){e.preventDefault();$('play').click()}
 if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();skip(e.key==='ArrowLeft'?-10:10)}
 if(e.key.toLowerCase()==='f'&&!e.ctrlKey&&!e.metaKey)$('full').click()
}
window.onresize=()=>resize(zoom)

// Local file open inside Settings
$('load').onclick=()=>{$('options').close();$('upload').click()}
$('upload').onchange=async e=>{
 const files=Array.from(e.target.files),items=[]
 for(const f of files){const url=URL.createObjectURL(f);items.push(entry(f.name,url,300,f.lastModified,'',f.size))}
 e.target.value=''
 if(items.length){sourceMode='local';loadItems(items,-1)}
}

// ===== Google Drive Direct OAuth Fallback (Browser GIS) =====
function getClientId(){return '25238947158-bogrgnbvkvjeo9rv5c1oguc5h2o1esgl.apps.googleusercontent.com'}

function ensureTokenClient(){
 const cid=getClientId()
 if(!cid)return null
 if(!window.google?.accounts?.oauth2)throw Error('Đang tải Google Sign-In, thử lại sau 2 giây.')
 if(!tokenClient){
  tokenClient=google.accounts.oauth2.initTokenClient({client_id:cid,scope:SCOPE,include_granted_scopes:false,callback:()=>{}})
 }
 return tokenClient
}

function requestGoogleToken(promptMode=''){
 return new Promise((resolve,reject)=>{
  let tc
  try{tc=ensureTokenClient()}catch(e){return reject(e)}
  if(!tc){openSetup('Chưa có Google Client ID.');return reject(Error('Chưa có Client ID'))}
  tc.callback=resp=>{
   if(resp.error)return reject(Error('Đăng nhập Google thất bại: '+resp.error))
   accessToken=resp.access_token
   tokenExpiresAt=Date.now()+Math.max(300,(Number(resp.expires_in||3600)-90))*1000
   $('googleBtn').classList.add('connected')
   $('googleText').textContent='Google Drive'
   $('signOutBtn').hidden=false
   resolve(accessToken)
  }
  tc.requestAccessToken({prompt:promptMode})
 })
}

async function ensureValidToken(interactive=true){
 if(accessToken&&Date.now()<tokenExpiresAt)return accessToken
 return requestGoogleToken(interactive?'select_account':'')
}

async function driveJson(path){
 const res=await fetch(DRIVE_API+path,{headers:{Authorization:'Bearer '+accessToken}})
 if(res.status===401){accessToken='';throw Error('Phiên Google hết hạn, bấm Đăng nhập Google lại.')}
 const json=await res.json()
 if(!res.ok)throw Error(json.error?.message||'Lỗi đọc Google Drive')
 return json
}

async function findFolderId(){
 if(folderIdCache)return folderIdCache
 const name=read('folder','Ranger 2 - Camera').replace(/'/g,"\\'")
 const q=`name='${name}' and mimeType='application/vnd.google-apps.folder' and trashed=false`
 const d=await driveJson('/files?'+new URLSearchParams({q,fields:'files(id,name)',pageSize:'5'}))
 const f=d.files?.[0]
 if(!f)throw Error(`Không tìm thấy thư mục "${name}" trong Google Drive của tài khoản này.`)
 folderIdCache=f.id
 return f.id
}

async function syncDrive(silent=false){
 try{
  if(silent&&Date.now()>=tokenExpiresAt)return
  await ensureValidToken(!silent)
  const fid=await findFolderId()
  const q=`'${fid}' in parents and trashed=false`
  const d={files:[]}
  let pageToken=''
  do{
   const params=new URLSearchParams({q,fields:'nextPageToken,files(id,name,size,modifiedTime,videoMediaMetadata(durationMillis))',pageSize:'1000',orderBy:'modifiedTime desc'})
   if(pageToken)params.set('pageToken',pageToken)
   const page=await driveJson('/files?'+params)
   d.files.push(...(page.files||[]))
   pageToken=page.nextPageToken
  }while(pageToken)
  const rows=(d.files||[]).filter(f=>/^[^/\\]+\.mp4$/i.test(f.name||'')&&Number(f.size)>0)
  const beaconRow=rows.find(r=>r.name===BEACON_NAME)
  const videoRows=rows.filter(r=>r.name!==BEACON_NAME&&!r.name.startsWith('Ranger2-2099'))
  if(beaconRow){
   await discoverLiveOrigin(beaconRow.id)
   await fetchMergedHours()
  }
  const sig=videoRows.map(r=>r.id+':'+r.size).join('|')+'||'+mergedHours.map(h=>h.name).join('|')
  if(silent&&sig===lastSig)return
  lastSig=sig
  const items=videoRows.map(r=>{
   const sec=Number(r.videoMediaMetadata?.durationMillis)/1000||Number(r.name.match(/-(\d+(?:\.\d+)?)s\.mp4$/i)?.[1])||300
   return entry(r.name,'',sec,Date.parse(r.modifiedTime),r.id,Number(r.size))
  })
  const curName=current?.name
  sourceMode='drive'
  if(current?.isHour){
   const keepH=mergedHours.find(h=>h.name===current.name)
   data=items.sort((a,b)=>a.date.localeCompare(b.date)||a.at-b.at)
   days=[...new Set([...data.map(x=>x.date),...mergedHours.map(x=>x.date)])].sort()
   day=data.filter(c=>c.date===current.date)
   if(keepH){renderList();return}
  }
  const sorted=[...items].sort((a,b)=>a.date.localeCompare(b.date)||a.at-b.at)
  const keepIdx=curName?sorted.findIndex(x=>x.name===curName):-1
  const idx=keepIdx>=0?keepIdx:sorted.findLastIndex(x=>!x.name.startsWith('DEMO-'))
  loadItems(items,idx)
  if(!silent)toast(`Đã tải ${mergedHours.length?mergedHours.length+' video gộp 1h · ':''}${items.length} đoạn từ Drive`)
 }catch(e){
  if(!silent)toast(e.message||'Chưa kết nối được Google Drive.')
 }
}

function openSetup(msg=''){
 $('folderInput').value=read('folder','Ranger 2 - Camera')
 $('signOutBtn').hidden=!accessToken
 $('forgetDevice').hidden=!deviceKey
 $('setupMsg').textContent=msg
 $('setupBox').showModal()
}

$('gateLogin').onclick=()=>deviceKey?syncPrivate():syncDrive(false)
$('gateSetup').onclick=()=>openSetup()
$('gatePasteBtn').onclick=()=>{$('pastePairForm').hidden=!$('pastePairForm').hidden;if(!$('pastePairForm').hidden)$('pastePairInput').focus()}
$('openSetupFromOpt').onclick=()=>{$('options').close();openSetup()}
$('closeSetup').onclick=()=>$('setupBox').close()
$('googleBtn').onclick=()=>deviceKey?openSetup():accessToken?syncDrive(false):$('gateLogin').click()
$('refreshList').onclick=()=>deviceKey?syncPrivate():syncDrive(false)

$('setupForm').onsubmit=async e=>{
 e.preventDefault()
 const folder=$('folderInput').value.trim()||'Ranger 2 - Camera'
 write('folder',folder)
 tokenClient=null;folderIdCache='';accessToken=''
 $('setupBox').close()
 await syncDrive(false)
}

$('signOutBtn').onclick=()=>{
 loadAbort?.abort();v.pause();v.removeAttribute('src');v.load()
 accessToken='';tokenExpiresAt=0;folderIdCache='';lastSig=''
 for(const b of blobCache.values())URL.revokeObjectURL(b.url)
 blobCache.clear()
 $('googleBtn').classList.remove('connected')
 $('googleText').textContent='Quét QR'
 $('gate').hidden=false
 $('setupBox').close()
 location.reload()
}

setInterval(()=>{if(accessToken&&sourceMode==='drive'&&v.paused&&!document.hidden)syncDrive(true)},60000)

// PWA Service Worker & Install button
if('serviceWorker' in navigator&&location.protocol.startsWith('http')){
 navigator.serviceWorker.register('./sw.js').catch(()=>{})
}
let deferredInstall=null
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredInstall=e;$('installApp').hidden=false})
$('installApp').onclick=async()=>{
 if(!deferredInstall)return
 deferredInstall.prompt()
 await deferredInstall.userChoice.catch(()=>{})
 deferredInstall=null;$('installApp').hidden=true
}

// ===== Private QR Pairing Mode (Apps Script read-only, Zero Login) =====
const privateEndpoint='https://script.google.com/macros/s/AKfycbx3ZUhPINAINfy0mLhXWrnU5IijsT7fzUq-roFe63NBUt0Ltm_J6F40Ct3xO-ghmCWc/exec'
const defaultReadKey='PifF0jebPbURWm_BIuVW7u8pWRYjbOVxs_HY6x2P6qg'
const deviceStore='nhaminh.device.v1'
function extractPairKey(str){
 const s=String(str||'').trim()
 const m=/(?:^|#pair=)([\w-]{43})$/.exec(s)
 return m?m[1]:''
}
const fromQR=extractPairKey(location.hash)
if(location.hash.startsWith('#pair=')) history.replaceState(null,'',location.pathname)
let deviceKey=fromQR||''
try{deviceKey||=localStorage.getItem(deviceStore)||''}catch{}
if(!deviceKey&&/^[\w-]{43}$/.test(defaultReadKey))deviceKey=defaultReadKey
let syncing=false

async function privateRead(body,signal){
 const response=await fetch(privateEndpoint,{method:'POST',body:JSON.stringify({...body,key:deviceKey}),credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',signal})
 if(!response.ok)throw Error('Chưa kết nối được. Hãy thử lại.')
 const r=await response.json()
 if(r.error)throw Error(({denied:'Mã ghép nối không đúng. Hãy quét lại mã QR.',large:'Clip trên 24 MB. Hãy dùng chế độ Google Drive.',missing:'Không tìm thấy clip trên Drive.'})[r.error]||'Drive đang bận. Hãy thử lại.')
 return r
}

async function decodeBase64Mp4(b64,expectedSize){
 if(typeof Uint8Array.fromBase64==='function'){
  const bytes=Uint8Array.fromBase64(b64)
  if(bytes.length!==expectedSize)throw Error('Video tải chưa đủ. Hãy thử lại.')
  return new Blob([bytes],{type:'video/mp4'})
 }
 try{
  const res=await fetch('data:video/mp4;base64,'+b64)
  const blob=await res.blob()
  if(blob.size!==expectedSize)throw Error('Video tải chưa đủ. Hãy thử lại.')
  return blob
 }catch{
  const raw=atob(b64)
  if(raw.length!==expectedSize)throw Error('Video tải chưa đủ. Hãy thử lại.')
  const bytes=new Uint8Array(raw.length)
  for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i)
  return new Blob([bytes],{type:'video/mp4'})
 }
}

async function discoverLiveOrigin(driveBeaconId=''){
 try{
  let parsed=null
  if(deviceKey){
   const r=await privateRead({op:'play',name:BEACON_NAME},AbortSignal.timeout(15000))
   parsed=JSON.parse(atob(r.video))
  }else if(accessToken){
   let bid=driveBeaconId
   if(!bid){
    const fid=await findFolderId()
    const q=`'${fid}' in parents and name='${BEACON_NAME}' and trashed=false`
    const d=await driveJson('/files?'+new URLSearchParams({q,fields:'files(id)',pageSize:'1'}))
    bid=d.files?.[0]?.id||''
   }
   if(bid){
    const res=await fetch(`${DRIVE_API}/files/${encodeURIComponent(bid)}?alt=media`,{
     headers:{Authorization:'Bearer '+accessToken},
     signal:AbortSignal.timeout(15000)
    })
    if(res.ok)parsed=await res.json()
   }
  }
  if(parsed&&typeof parsed.live==='string'&&parsed.live.startsWith('https://')){
   liveOrigin=parsed.live.replace(/\/+$/,'')
   write('liveOrigin',liveOrigin)
   if(typeof parsed.t==='string'&&/^[\w-]{43}$/.test(parsed.t)){
    liveToken=parsed.t
    write('liveToken',liveToken)
   }
   return liveOrigin
  }
 }catch{}
 return liveOrigin
}

function mapMergedHours(rawHours){
 return (rawHours||[]).map(h=>({
  isHour:true,
  name:h.name,
  date:h.date,
  hour:Number(h.hour),
  at:Number(h.hour)*3600,
  seconds:Number(h.seconds)||3600,
  size:Number(h.size)||0,
  partial:Boolean(h.partial),
  url:liveApiUrl('/api/hour/'+encodeURIComponent(h.name)),
  dlUrl:liveApiUrl('/api/hour/'+encodeURIComponent(h.name),'dl=1'),
  id:'hour|'+h.name
 }))
}

async function fetchBootstrapFromOppo(timeoutMs=5000){
 if(!liveOrigin||!activeAuthKey())return null
 try{
  const res=await fetch(liveApiUrl('/api/bootstrap'),{mode:'cors',cache:'no-store',signal:AbortSignal.timeout(timeoutMs)})
  if(!res.ok)return null
  const d=await res.json()
  if(!d||!d.ok)return null
  mergedHours=mapMergedHours(d.hours)
  write('hoursCache',d.hours||[])
  return d
 }catch{return null}
}

async function fetchMergedHours(){
 if(!liveOrigin||!activeAuthKey())return []
 try{
  const res=await fetch(liveApiUrl('/api/hours'),{mode:'cors',cache:'no-store',signal:AbortSignal.timeout(10000)})
  if(!res.ok)return mergedHours
  const d=await res.json()
  mergedHours=mapMergedHours(d.hours)
  write('hoursCache',d.hours||[])
  return mergedHours
 }catch{return mergedHours}
}

function applyPairedData(videoFiles,silent){
 if(!videoFiles.length&&!mergedHours.length)return false
 const items=videoFiles.map(([name,size])=>entry(name,'',Number(name.match(/-(\d+)s\.mp4$/)[1]),Date.UTC(+name.slice(8,12),+name.slice(12,14)-1,+name.slice(14,16)),name,size)).sort((a,b)=>a.name.localeCompare(b.name))
 const sig=items.map(i=>i.name).join('|')+'||'+mergedHours.map(h=>h.name).join('|')
 if(silent&&sig===lastSig)return true
 lastSig=sig
 sourceMode='paired'
 $('forgetDevice').hidden=false
 $('googleText').textContent='Đã kết nối'
 $('googleBtn').classList.add('connected')
 if(current?.isHour){
  const keepH=mergedHours.find(h=>h.name===current.name)
  data=items.sort((a,b)=>a.date.localeCompare(b.date)||a.at-b.at)
  days=[...new Set([...data.map(x=>x.date),...mergedHours.map(x=>x.date)])].sort()
  day=data.filter(c=>c.date===current.date)
  if(keepH){renderList();return true}
 }
 if(!items.length&&mergedHours.length){
  data=[];days=[...new Set(mergedHours.map(h=>h.date))].sort()
  $('gate').hidden=true
  $('camera').textContent='Sân trước'
  $('model').textContent='Google Drive · Video gộp 1 tiếng · tự dọn 20 ngày'
  pickDay(mergedHours.at(-1))
  if(!silent)toast(`Đã tải ${mergedHours.length} video gộp 1h`)
  return true
 }
 const i=items.findIndex(x=>x.name===current?.name)
 if(i>=0 && current?.fileId===items[i].fileId && $('error').hidden){
  items[i]=current
  const position=v.currentTime
  loadItems(items,i)
  v.currentTime=position
  paint(current.at+position)
 }else loadItems(items,i)
 if(!silent)toast(`Đã cập nhật ${mergedHours.length?mergedHours.length+' video gộp 1h · ':''}${items.length} đoạn`)
 return true
}

async function syncPrivate(silent=false){
 if(syncing)return
 syncing=true
 if(!silent)$('gateDesc').textContent='Đang kết nối nhanh tới máy chủ camera…'
 try{
  try{localStorage.setItem(deviceStore,deviceKey)}catch{}
  // FAST PATH 1 (<150ms!): Hit cached OPPO HTTPS /api/bootstrap directly!
  let boot=await fetchBootstrapFromOppo(4500)
  if(!boot){
   // FAST PATH 2 (~2s instead of 9.9s!): Fetch ONLY the 100-byte beacon first, skip slow 4.7s Apps Script list!
   await discoverLiveOrigin()
   if(liveOrigin)preconnectOrigin(liveOrigin)
   boot=await fetchBootstrapFromOppo(6000)
  }
  if(boot&&(boot.hours?.length||boot.files?.length)){
   applyPairedData(boot.files||[],silent)
   return
  }
  // FALLBACK PATH (only if OPPO is completely offline): Read full list from Google Apps Script
  const {files}=await privateRead({op:'list'},AbortSignal.timeout(60000))
  if(!Array.isArray(files))throw Error('Không đọc được danh sách video.')
  const hasBeacon=files.some(([name])=>name===BEACON_NAME)
  const videoFiles=files.filter(([name])=>name!==BEACON_NAME&&!name.startsWith('Ranger2-2099'))
  if(hasBeacon){
   await discoverLiveOrigin()
   await fetchMergedHours()
  }
  if(!applyPairedData(videoFiles,silent))throw Error('Đã kết nối. Chưa có clip mới, hãy thử lại sau.')
 }catch(e){
  const msg=e.name==='TypeError'?'Không kết nối được dịch vụ. Hãy kiểm tra mạng và thử lại.':e.message
  if(!silent){$('gateDesc').textContent=msg;toast(msg)}
 }finally{syncing=false}
}

async function pairedVideo(c,signal){
 const r=await privateRead({op:'play',name:c.name},signal)
 return decodeBase64Mp4(r.video,c.size)
}

$('pastePairForm').onsubmit=async e=>{
 e.preventDefault()
 const raw=$('pastePairInput').value
 $('pastePairInput').value=''
 const k=extractPairKey(raw)
 if(!k){toast('Liên kết hoặc mã QR không hợp lệ.');return}
 const prev=deviceKey
 deviceKey=k
 $('pastePairForm').hidden=true
 await syncPrivate(false)
 if(sourceMode!=='paired'){deviceKey=prev;return}
 $('setupForm').hidden=true
 $('gateLogin').textContent='Thử kết nối lại'
}

function forgetDevice(){
 try{localStorage.removeItem(deviceStore)}catch{}
 location.replace(location.pathname)
}
$('forgetDevice').onclick=forgetDevice
$('forgetDevice').hidden=!deviceKey

if(!deviceKey){
 const script=document.createElement('script')
 script.src='https://accounts.google.com/gsi/client'
 document.head.append(script)
}else{
 $('setupForm').hidden=true
 $('setupBox').querySelector('.hint').textContent='Thiết bị này đã ghép nối bằng mã QR (vào thẳng không cần đăng nhập). Bấm Quên thiết bị nếu muốn hủy ghép nối trên máy này.'
 $('gateLogin').textContent='Thử kết nối lại'
 $('gateSetup').textContent='Cài đặt thiết bị'
 syncPrivate()
}
setInterval(()=>{if(deviceKey&&sourceMode==='paired'&&v.paused&&!document.hidden)syncPrivate(true)},300000)
