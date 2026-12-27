import { isBafiaPoolBlocked, getBafiaPoolGame, watchBafiaLeave } from "./Billiards";

const BafiaGuessSessions = new WeakMap();
const BafiaGuessDismissed = new WeakMap();
function guessDismissKey(app,slot) {
  return 'bafia.guess.dismissed.v1.'+String(app?.user?.playerObjectId??slot);
}
export function isBafiaGuessResultDismissed(app,matchId,slot) {
  if(!matchId)return false;
  if(BafiaGuessDismissed.get(app?.element)===matchId)return true;
  try{return localStorage.getItem(guessDismissKey(app,slot))===matchId;}catch{return false;}
}
function dismissBafiaGuessResult(app,matchId,slot) {
  if(app?.element)BafiaGuessDismissed.set(app.element,matchId);
  try{localStorage.setItem(guessDismissKey(app,slot),matchId);}catch{}
}
export function getBafiaGuessGame(app, mode) {
  return BafiaGuessSessions.get(app?.element)?.[mode] ?? null;
}
export function openBafiaGuess(app, online = null) {
  const host=app?.element;
  if (!(host instanceof HTMLElement)||!host.isConnected||app.isAlive===false||isBafiaPoolBlocked(app.screen))return;
  const mode=online?'online':'local',incoming=online?.view?.match;
  if(online&&(!incoming||incoming.game!=='guess'||incoming.status==='closed'))return;
  if(online&&incoming?.status==='finished'&&isBafiaGuessResultDismissed(app,incoming.id,online.view.slot))return;
  let games=BafiaGuessSessions.get(host);
  if(!games){games={};BafiaGuessSessions.set(host,games);}
  if(!online&&games.online?.isActive()){games.online.open();return games.online;}
  if(!online&&games.online)games.online.dispose(false);
  if(online&&games.online&&games.online.matchId!==incoming.id)games.online.dispose(false);
  if(games[mode]){
    const existing=games[mode];
    if(online){existing.setPeerName(online.peerName);existing.sync(online.view);}
    existing.open();return existing;
  }
  const matchId=incoming?.id??null;
  let view=online?.view??null,peerName=String(online?.peerName??'').trim().slice(0,100),serverSample=Number.isFinite(view?.serverNow)?view.serverNow:Date.now(),sampledAt=performance.now();
  const serverTime=()=>serverSample+Math.max(0,performance.now()-sampledAt);
  let ready=false,disposed=false,shown=false,blocked=false,suppressed=false,sending=false,leaving=false,connected=true,returnFocus=null;
  // iOS WebKit can paint a nested iframe at the product of the app's CSS
  // zooms a second time. Keep the iframe outside both zoomed ancestors.
  const iosPortal=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  const mount=iosPortal?document.documentElement:host;
  const ui=document.createElement('div');ui.className='bafia-guess-session';ui.id=online?'bafia-guess-online':'bafia-guess-local';
  Object.assign(ui.style,{position:iosPortal?'fixed':'absolute',left:'0px',top:'0px',pointerEvents:'none',zIndex:'20001',boxSizing:'border-box',...(iosPortal?{zoom:'1'}:{})});
  const css=document.createElement('style');css.textContent=`
.bafia-guess-session .bfgu-overlay{position:absolute;inset:0;background:#201716ba;display:grid;place-items:center;pointer-events:auto;box-sizing:border-box;padding:4px}
.bafia-guess-session .bfgu-overlay[hidden],.bafia-guess-session .bfgu-pill[hidden],.bafia-guess-session .bfgu-native-min[hidden]{display:none!important}
.bafia-guess-session iframe{width:min(100%,900px);height:100%;border:1px solid #8c5a49;border-radius:11px;box-sizing:border-box;background:#2c2322;box-shadow:0 7px 28px #140d0dbb}
.bafia-guess-session .bfgu-pill{position:absolute;right:10px;bottom:76px;background:#89363e!important;color:#f1dfc4!important;border:1px solid #d58f76!important;border-radius:24px!important;box-shadow:0 3px 9px #140d0d88;font-size:13px!important;font-weight:700!important;min-height:40px;padding:6px 13px!important;pointer-events:auto;cursor:pointer}
.bafia-guess-session .bfgu-native-min{position:absolute;top:16px;right:58px;width:36px;height:36px;box-sizing:border-box;display:grid;place-items:center;z-index:2;pointer-events:auto;touch-action:manipulation;cursor:pointer;border:1px solid #9a7771!important;background:linear-gradient(#6a3d43,#493136)!important;border-radius:10px!important;color:#f2e6d8!important;font:22px/1 -apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif!important;min-width:0!important;min-height:0!important;padding:0!important;margin:0!important;box-shadow:none!important;-webkit-tap-highlight-color:transparent}
.bafia-guess-session .bfgu-native-min:active{background:#9a4754!important}
.bafia-guess-session .bfgu-pill:focus-visible{outline:2px solid #e7bc8c;outline-offset:2px}
`;
  const overlay=document.createElement('div');overlay.className='bfgu-overlay';overlay.hidden=true;
  const iframe=document.createElement('iframe');iframe.title='Угадай, кого загадал? · Bafia';iframe.setAttribute('allow','fullscreen');
  const url=new URL('./guess/index.html',document.baseURI);url.searchParams.set('embed','1');url.searchParams.set('mode',mode);url.searchParams.set('v','2');if(iosPortal)url.searchParams.set('nativeMin','1');
  const origin=url.origin;
  if(origin!==location.origin)return;
  iframe.src=url.href;
  const pill=document.createElement('button');pill.type='button';pill.className='bfgu-pill';pill.textContent=online?'◆ Угадай, кого загадал? · Онлайн':'◆ Угадай, кого загадал?';pill.hidden=true;
  const leaveWait = watchBafiaLeave(pill, () => {
    if(shown) minimize(true);
    else snapshot();
  });
  const nativeMin=document.createElement('button');nativeMin.type='button';nativeMin.className='bfgu-native-min';nativeMin.textContent='−';nativeMin.setAttribute('aria-label','Свернуть');nativeMin.hidden=true;
  overlay.appendChild(iframe);if(iosPortal)overlay.appendChild(nativeMin);ui.append(css,overlay,pill);
  // Keep the minimize tap in the unzoomed parent document, not inside the embedded game.
  function positionNativeMin(){
    if(!iosPortal||disposed||!shown||!ready||overlay.hidden){nativeMin.hidden=true;return;}
    nativeMin.hidden=false;
    try{
      const target=iframe.contentDocument?.getElementById('minimize'),frame=iframe.getBoundingClientRect(),outer=overlay.getBoundingClientRect();
      if(!target||!iframe.clientWidth||!iframe.clientHeight||!outer.width||!outer.height)return;
      const rect=target.getBoundingClientRect(),rx=(frame.width-2*iframe.clientLeft)/iframe.clientWidth,ry=(frame.height-2*iframe.clientTop)/iframe.clientHeight;
      const sx=outer.width/overlay.clientWidth,sy=outer.height/overlay.clientHeight;
      if(rect.width<=0||rect.height<=0||rx<=0||ry<=0||sx<=0||sy<=0)return;
      const next={left:((frame.left+iframe.clientLeft+rect.left*rx-outer.left)/sx)+'px',top:((frame.top+iframe.clientTop+rect.top*ry-outer.top)/sy)+'px',width:(rect.width*rx/sx)+'px',height:(rect.height*ry/sy)+'px',right:'auto'};
      for(const [key,value] of Object.entries(next))if(nativeMin.style[key]!==value)nativeMin.style[key]=value;
    }catch{}
  }
  function nativeMinimize(ev){
    ev.preventDefault();ev.stopPropagation();
    if(shown&&!disposed)minimize(true);
  }
  nativeMin.addEventListener('touchend',nativeMinimize,{passive:false});
  nativeMin.addEventListener('click',nativeMinimize);
  function anchor(){
    if(disposed||!host.isConnected)return;
    const t=host.getBoundingClientRect();
    if(iosPortal){
      // Coordinates are already physical CSS pixels; never multiply them by
      // app.zoom or body.zoom again. Fixed root portal has effective zoom 1.
      const w=Math.min(t.width,document.documentElement.clientWidth),h=Math.min(t.height,document.documentElement.clientHeight);
      if(w<1||h<1)return;
      const left=Math.max(0,Math.min(t.left,document.documentElement.clientWidth-w)),top=Math.max(0,Math.min(t.top,document.documentElement.clientHeight-h));
      const next={left:left+'px',top:top+'px',width:w+'px',height:h+'px'};
      for(const [key,value] of Object.entries(next))if(ui.style[key]!==value)ui.style[key]=value;
      positionNativeMin();return;
    }
    const w=host.clientWidth,h=host.clientHeight;if(w<1||h<1)return;
    Object.assign(ui.style,{left:'0px',top:'0px',width:w+'px',height:h+'px'});
    const r=ui.getBoundingClientRect(),sx=r.width/w,sy=r.height/h;
    if(sx>0&&sy>0){ui.style.left=((t.left-r.left)/sx)+'px';ui.style.top=((t.top-r.top)/sy)+'px';}
  }
  function current(){return view?.match?.id===matchId&&view.match.game==='guess'?view.match:null;}
  function post(type,data={}){
    if(ready&&!disposed&&iframe.contentWindow)iframe.contentWindow.postMessage({channel:'bafia-guess-v1',type,...data},origin);
  }
  function snapshot(){
    if(!online){post('config',{mode:'local',visible:shown});return;}
    const m=current();
    if(m)post('config',{mode:'online',visible:shown,connected,slot:view.slot,match:m,peerName,serverNow:serverTime(),sending:sending||leaving});
  }
  function sync(next){
    if(disposed||!online)return;
    if(!next){connected=false;snapshot();return;}
    if(next.match?.id!==matchId||next.match.game!=='guess'){dispose(false);return;}
    if(current()&&next.match.rev<current().rev)return;
    view=next;connected=online.transport.canInvite!==false;
    if(leaving && next.match.status==='closed'){dispose(shown);return;}
    // Name-cache and UI refreshes can repeat the exact same server sample.
    // Never rewind the clock or resurrect a completed throw.
    if(Number.isFinite(next.serverNow)&&next.serverNow>serverSample){serverSample=next.serverNow;sampledAt=performance.now();}
    snapshot();
  }
  function setPeerName(name){
    name=String(name??'').trim().slice(0,100);if(name&&name!==peerName){peerName=name;snapshot();}
  }
  function focus(el){try{el?.focus({preventScroll:true});}catch{}}
  function open(){
    if(disposed||suppressed||isBafiaPoolBlocked(app.screen))return;
    if(!shown){returnFocus=document.activeElement;shown=true;blocked=false;games.local!==session&&games.local?.suppress(true);getBafiaPoolGame(app,'local')?.suppress(true);if(ui.parentNode!==mount)mount.appendChild(ui);overlay.hidden=false;iframe.style.visibility='visible';iframe.style.pointerEvents='auto';pill.hidden=true;anchor();}
    if(online){const next=online.transport.getView();if(next)sync(next);}
    snapshot();
  }
  function minimize(restore=false){
    if(disposed||!shown)return;shown=false;nativeMin.hidden=true;
    if(iosPortal){iframe.style.visibility='hidden';iframe.style.pointerEvents='none';}
    overlay.hidden=true;pill.hidden=blocked||suppressed;
    snapshot();if(restore&&!iosPortal)focus(pill.hidden?returnFocus:pill);
    if(!online||current()?.status!=='active')getBafiaPoolGame(app,'local')?.suppress(false);
  }
  function suppress(value){
    suppressed=!!value;if(value&&shown)minimize(false);pill.hidden=blocked||suppressed||shown;
  }
  function dispose(restore=false){
    if(disposed)return;disposed=true;shown=false;
    leaveWait.clear();
    observer?.disconnect();window.removeEventListener('resize',anchor);window.visualViewport?.removeEventListener('resize',anchor);window.visualViewport?.removeEventListener('scroll',anchor);window.removeEventListener('message',onMessage);
    app.closeSignal?.removeEventListener('abort',onAppClose);screenHandle?.remove();clearInterval(timer);ui.remove();
    if(games[mode]===session)delete games[mode];
    if(online)games.local?.suppress(false);
    getBafiaPoolGame(app,'local')?.suppress(false);
    if(restore&&!iosPortal&&returnFocus?.isConnected)focus(returnFocus);
  }
  async function guessAction(data){
    const m=current();
    if(!online||!connected||sending||leaving||!shown||isBafiaPoolBlocked(app.screen)||m?.status!=='active'||data.rev!==m.rev||!data.action){post('error',{message:'Сейчас ход недоступен.'});snapshot();return;}
    sending=true;snapshot();
    try{const next=await online.transport.guessAction(matchId,data.rev,data.action);if(!disposed)sync(next);}
    catch(error){if(!disposed)post('error',{message:String(error?.message||'Не удалось выполнить ход.')});}
    finally{sending=false;if(!disposed)snapshot();}
  }
  async function close(){
    if(disposed||!shown)return;
    if(leaving){if(leaveWait.delayed()) minimize(true);return;}
    if(online&&current()?.status==='finished'){dismissBafiaGuessResult(app,matchId,view.slot);dispose(true);return;}
    if(!online||current()?.status==='closed'){dispose(true);return;}
    leaving=true;leaveWait.start();snapshot();
    try{await online.transport.leave(matchId);dispose(shown);}
    catch(error){if(!disposed){leaveWait.clear();leaving=false;post('error',{message:String(error?.message||'Не удалось завершить матч.')});snapshot();}}
  }
  function onMessage(event){
    if(disposed||event.origin!==origin||event.source!==iframe.contentWindow||event.data?.channel!=='bafia-guess-v1')return;
    const data=event.data;
    if(data.type==='ready'){ready=true;positionNativeMin();snapshot();return;}
    if(data.type==='minimize'&&shown){minimize(true);return;}
    if(data.type==='close'){void close();return;}
    if(data.type==='action'){void guessAction(data);}
  }
  window.addEventListener('message',onMessage);window.addEventListener('resize',anchor);if(iosPortal){window.visualViewport?.addEventListener('resize',anchor);window.visualViewport?.addEventListener('scroll',anchor);}
  const observer=typeof ResizeObserver==='function'?new ResizeObserver(anchor):null;observer?.observe(host);
  const onAppClose=()=>dispose(false);
  app.closeSignal?.addEventListener('abort',onAppClose,{once:true});
  const screenHandle=app.on('screenChange',next=>{blocked=isBafiaPoolBlocked(next);if(shown)minimize(false);pill.hidden=blocked||suppressed||shown;});
  const timer=window.setInterval(()=>{
    if(!host.isConnected||app.isAlive===false){dispose(false);return;}
    if(iosPortal&&ui.isConnected)anchor();
    const now=isBafiaPoolBlocked(app.screen);
    if(now!==blocked){blocked=now;if(now&&shown)minimize(false);pill.hidden=blocked||suppressed||shown;}
  },200);
  const session={matchId,open,sync,setPeerName,dispose,suppress,isActive:()=>online?current()?.status==='active':true};
  games[mode]=session;pill.onclick=open;
  if(online)games.local?.suppress(true);
  open();return session;
}
