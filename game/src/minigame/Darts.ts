import { dismissBafiaResult, isBafiaResultDismissed } from "./FinishedResult";
import { isBafiaPoolBlocked, getBafiaPoolGame, watchBafiaLeave } from "./Billiards";

const BafiaDartsSessions = new WeakMap();
export function getBafiaDartsGame(app, mode) {
  return BafiaDartsSessions.get(app?.element)?.[mode] ?? null;
}
export function openBafiaDarts(app, online = null) {
  const host=app?.element;
  if (!(host instanceof HTMLElement)||!host.isConnected||app.isAlive===false||isBafiaPoolBlocked(app.screen))return;
  const mode=online?'online':'local',incoming=online?.view?.match;
  if(online&&(!incoming||incoming.game!=='darts'||incoming.status==='closed'))return;
  if(online&&incoming?.status==='finished'&&isBafiaResultDismissed(app,incoming.id,online.view.slot))return;
  let games=BafiaDartsSessions.get(host);
  if(!games){games={};BafiaDartsSessions.set(host,games);}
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
  const ui=document.createElement('div');ui.className='bafia-darts-session';ui.id=online?'bafia-darts-online':'bafia-darts-local';
  Object.assign(ui.style,{position:iosPortal?'fixed':'absolute',left:'0px',top:'0px',pointerEvents:'none',zIndex:'20001',boxSizing:'border-box',...(iosPortal?{zoom:'1'}:{})});
  const css=document.createElement('style');css.textContent=`
.bafia-darts-session .bfd-overlay{position:absolute;inset:0;background:#201716ba;display:grid;place-items:center;pointer-events:auto;box-sizing:border-box;padding:4px}
.bafia-darts-session .bfd-overlay[hidden],.bafia-darts-session .bfd-pill[hidden]{display:none!important}
.bafia-darts-session iframe{width:min(100%,900px);height:100%;border:1px solid #8c5a49;border-radius:11px;box-sizing:border-box;background:#2c2322;box-shadow:0 7px 28px #140d0dbb}
.bafia-darts-session .bfd-pill{position:absolute;right:10px;bottom:76px;background:#89363e!important;color:#f1dfc4!important;border:1px solid #d58f76!important;border-radius:24px!important;box-shadow:0 3px 9px #140d0d88;font-size:13px!important;font-weight:700!important;min-height:40px;padding:6px 13px!important;pointer-events:auto;cursor:pointer}
.bafia-darts-session .bfd-pill:focus-visible{outline:2px solid #e7bc8c;outline-offset:2px}
`;
  const overlay=document.createElement('div');overlay.className='bfd-overlay';overlay.hidden=true;
  const iframe=document.createElement('iframe');iframe.title='Дартс · Bafia';iframe.setAttribute('allow','fullscreen');
  const url=new URL('./darts/index.html',document.baseURI);url.searchParams.set('embed','1');url.searchParams.set('mode',mode);
  const origin=url.origin;
  if(origin!==location.origin)return;
  iframe.src=url.href;
  const pill=document.createElement('button');pill.type='button';pill.className='bfd-pill';pill.textContent=online?'◆ Дартс · Онлайн':'◆ Дартс';pill.hidden=true;
  function showPendingExit() {
    // Release the disabled confirmation controls inside the darts iframe.
    post('error',{message:'Ждём подтверждения выхода…'});
    if(shown) minimize(true);
    else snapshot();
  }
  const leaveWait = watchBafiaLeave(pill, showPendingExit);
  overlay.appendChild(iframe);ui.append(css,overlay,pill);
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
      return;
    }
    const w=host.clientWidth,h=host.clientHeight;if(w<1||h<1)return;
    Object.assign(ui.style,{left:'0px',top:'0px',width:w+'px',height:h+'px'});
    const r=ui.getBoundingClientRect(),sx=r.width/w,sy=r.height/h;
    if(sx>0&&sy>0){ui.style.left=((t.left-r.left)/sx)+'px';ui.style.top=((t.top-r.top)/sy)+'px';}
  }
  function current(){return view?.match?.id===matchId&&view.match.game==='darts'?view.match:null;}
  function post(type,data={}){
    if(ready&&!disposed&&iframe.contentWindow)iframe.contentWindow.postMessage({channel:'bafia-darts-v1',type,...data},origin);
  }
  function snapshot(){
    if(!online){post('config',{mode:'local',visible:shown});return;}
    const m=current();
    if(m)post('config',{mode:'online',visible:shown,connected,slot:view.slot,match:m,peerName,serverNow:serverTime(),sending:sending||leaving});
  }
  function sync(next){
    if(disposed||!online)return;
    if(!next){connected=false;snapshot();return;}
    if(next.match?.id!==matchId||next.match.game!=='darts'){dispose(false);return;}
    if(current()&&next.match.rev<current().rev)return;
    view=next;connected=true;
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
    if(!shown){returnFocus=document.activeElement;shown=true;blocked=false;games.local!==session&&games.local?.suppress(true);getBafiaPoolGame(app,'local')?.suppress(true);if(ui.parentNode!==mount)mount.appendChild(ui);anchor();overlay.hidden=false;pill.hidden=true;}
    if(online){const next=online.transport.getView();if(next)sync(next);}
    snapshot();
  }
  function minimize(restore=false){
    if(disposed)return;shown=false;overlay.hidden=true;pill.hidden=blocked||suppressed;
    snapshot();if(restore)focus(pill.hidden?returnFocus:pill);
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
    if(restore&&returnFocus?.isConnected)focus(returnFocus);
  }
  async function throwDart(data){
    const m=current(),{x,y,rev}=data;
    if(!online||!connected||sending||leaving||!shown||isBafiaPoolBlocked(app.screen)||m?.status!=='active'||m.rev!==rev||m.state?.turn!==view.slot||serverTime()<m.busyUntil||!Number.isFinite(x)||!Number.isFinite(y)||Math.abs(x)>1.23||Math.abs(y)>1.23){post('error',{message:'Сейчас бросок недоступен.'});snapshot();return;}
    sending=true;snapshot();
    try{const next=await online.transport.throwDart(matchId,rev,x,y);if(!disposed)sync(next);}
    catch(error){if(!disposed)post('error',{message:String(error?.message||'Не удалось выполнить бросок.')});}
    finally{sending=false;if(!disposed)snapshot();}
  }
  async function close(){
    if(disposed||!shown)return;
    if(leaving){if(leaveWait.delayed()) showPendingExit();return;}
    if(online&&current()?.status==='finished'){dismissBafiaResult(app,matchId,view.slot);dispose(true);return;}
    if(!online||current()?.status==='closed'){dispose(true);return;}
    leaving=true;leaveWait.start();snapshot();
    try{await online.transport.leave(matchId);dispose(shown);}
    catch(error){if(!disposed){leaveWait.clear();leaving=false;post('error',{message:String(error?.message||'Не удалось завершить матч.')});snapshot();}}
  }
  function onMessage(event){
    if(disposed||event.origin!==origin||event.source!==iframe.contentWindow||event.data?.channel!=='bafia-darts-v1')return;
    const data=event.data;
    if(data.type==='ready'){ready=true;snapshot();return;}
    if(data.type==='minimize'&&shown){minimize(true);return;}
    if(data.type==='close'){void close();return;}
    if(data.type==='throw'){void throwDart(data);}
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
