import { dismissBafiaResult, isBafiaResultDismissed } from "./FinishedResult";
import { isBafiaPoolBlocked, getBafiaPoolGame, watchBafiaLeave } from "./Billiards";

const BafiaMatch3Sessions = new WeakMap();
export function getBafiaMatch3Game(app, mode) {
  return BafiaMatch3Sessions.get(app?.element)?.[mode] ?? null;
}
export function openBafiaMatch3(app, online = null) {
  const host=app?.element;
  if (!(host instanceof HTMLElement)||!host.isConnected||app.isAlive===false||isBafiaPoolBlocked(app.screen))return;
  const mode=online?'online':'local',incoming=online?.view?.match;
  if(online&&(!incoming||incoming.game!=='match3'||incoming.status==='closed'))return;
  if(online&&incoming?.status==='finished'&&isBafiaResultDismissed(app,incoming.id,online.view.slot))return;
  let games=BafiaMatch3Sessions.get(host);
  if(!games){games={};BafiaMatch3Sessions.set(host,games);}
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
  const ui=document.createElement('div');ui.className='bafia-match3-session';ui.id=online?'bafia-match3-online':'bafia-match3-local';
  Object.assign(ui.style,{position:iosPortal?'fixed':'absolute',left:'0px',top:'0px',pointerEvents:'none',zIndex:'20001',boxSizing:'border-box',...(iosPortal?{zoom:'1'}:{})});
  const css=document.createElement('style');css.textContent=`
.bafia-match3-session .bfm3-overlay{position:absolute;inset:0;background:#201716ba;display:grid;place-items:center;pointer-events:auto;box-sizing:border-box;padding:4px}
.bafia-match3-session .bfm3-overlay[hidden],.bafia-match3-session .bfm3-pill[hidden],.bafia-match3-session .bfm3-native-min[hidden],.bafia-match3-session .bfm3-native-result-close[hidden]{display:none!important}
.bafia-match3-session iframe{width:min(100%,900px);height:100%;border:1px solid #8c5a49;border-radius:11px;box-sizing:border-box;background:#2c2322;box-shadow:0 7px 28px #140d0dbb}
.bafia-match3-session .bfm3-pill{position:absolute;right:10px;bottom:76px;background:#89363e!important;color:#f1dfc4!important;border:1px solid #d58f76!important;border-radius:24px!important;box-shadow:0 3px 9px #140d0d88;font-size:13px!important;font-weight:700!important;min-height:40px;padding:6px 13px!important;pointer-events:auto;cursor:pointer}
.bafia-match3-session .bfm3-native-min{position:absolute;top:16px;right:58px;width:36px;height:36px;box-sizing:border-box;display:grid;place-items:center;z-index:2;pointer-events:auto;touch-action:manipulation;cursor:pointer;border:1px solid #9a7771!important;background:linear-gradient(#6a3d43,#493136)!important;border-radius:10px!important;color:#f2e6d8!important;font:22px/1 -apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif!important;min-width:0!important;min-height:0!important;padding:0!important;margin:0!important;box-shadow:none!important;-webkit-tap-highlight-color:transparent}
.bafia-match3-session .bfm3-native-min:active{background:#9a4754!important}
/* Keep the result's primary action in the real, unzoomed iOS document. */
.bafia-match3-session .bfm3-native-result-close{position:absolute;z-index:3;pointer-events:auto;touch-action:manipulation;box-sizing:border-box;color:#f5e8db!important;background:linear-gradient(#b84650,#963847)!important;border:1px solid #a56865!important;border-radius:9px!important;font:800 16px/1.2 -apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif!important;min-height:0!important;min-width:0!important;padding:0!important;margin:0!important;box-shadow:none!important;cursor:pointer}
.bafia-match3-session .bfm3-native-result-close:active{background:#9f3542!important}
.bafia-match3-session .bfm3-pill:focus-visible{outline:2px solid #e7bc8c;outline-offset:2px}
`;
  const overlay=document.createElement('div');overlay.className='bfm3-overlay';overlay.hidden=true;
  const iframe=document.createElement('iframe');iframe.title='Три в ряд · Bafia';iframe.setAttribute('allow','fullscreen');
  const url=new URL('./match3/index.html',document.baseURI);url.searchParams.set('embed','1');url.searchParams.set('mode',mode);url.searchParams.set('v','57');if(iosPortal)url.searchParams.set('nativeMin','1');
  const origin=url.origin;
  if(origin!==location.origin)return;
  iframe.src=url.href;
  const pill=document.createElement('button');pill.type='button';pill.className='bfm3-pill';pill.textContent=online?'◆ Три в ряд · Онлайн':'◆ Три в ряд';pill.hidden=true;
  const leaveWait = watchBafiaLeave(pill, () => {
    if(shown) minimize(true);
    else snapshot();
  });
  const nativeMin=document.createElement('button');nativeMin.type='button';nativeMin.className='bfm3-native-min';nativeMin.textContent='−';nativeMin.setAttribute('aria-label','Свернуть');nativeMin.hidden=true;
  const resultClose=document.createElement('button');resultClose.type='button';resultClose.className='bfm3-native-result-close';resultClose.textContent='Закрыть игру';resultClose.hidden=true;
  overlay.appendChild(iframe);if(iosPortal)overlay.append(nativeMin,resultClose);ui.append(css,overlay,pill);
  let dialogObserver:MutationObserver|null=null,observedDocument:Document|null=null,hiddenResult:HTMLElement|null=null;
  function hideResultControl(){
    resultClose.hidden=true;
    if(hiddenResult){hiddenResult.style.removeProperty('visibility');hiddenResult.removeAttribute('aria-hidden');hiddenResult.removeAttribute('tabindex');hiddenResult=null;}
  }
  function placeNative(target:HTMLElement,button:HTMLElement){
    const frame=iframe.getBoundingClientRect(),outer=overlay.getBoundingClientRect();
    if(!iframe.clientWidth||!iframe.clientHeight||!outer.width||!outer.height)return false;
    const rect=target.getBoundingClientRect(),rx=(frame.width-2*iframe.clientLeft)/iframe.clientWidth,ry=(frame.height-2*iframe.clientTop)/iframe.clientHeight;
    const sx=outer.width/overlay.clientWidth,sy=outer.height/overlay.clientHeight;
    if(rect.width<=0||rect.height<=0||rx<=0||ry<=0||sx<=0||sy<=0)return false;
    const next={left:((frame.left+iframe.clientLeft+rect.left*rx-outer.left)/sx)+'px',top:((frame.top+iframe.clientTop+rect.top*ry-outer.top)/sy)+'px',width:(rect.width*rx/sx)+'px',height:(rect.height*ry/sy)+'px',right:'auto'};
    for(const [key,value] of Object.entries(next))if(button.style[key]!==value)button.style[key]=value;
    return true;
  }
  function positionNativeMin(){
    if(!iosPortal||disposed||!shown||!ready||overlay.hidden){nativeMin.hidden=true;hideResultControl();return;}
    try{
      const doc=iframe.contentDocument;
      if(!doc)return;
      if(observedDocument!==doc){
        dialogObserver?.disconnect();observedDocument=doc;
        dialogObserver=new MutationObserver(positionNativeMin);
        for(const id of ['end-dialog','rule-dialog','close-dialog']){
          const dialog=doc.getElementById(id);if(dialog)dialogObserver.observe(dialog,{attributes:true,attributeFilter:['open']});
        }
      }
      const result=doc.getElementById('end-dialog') as HTMLDialogElement|null,rematch=doc.getElementById('rematch');
      const modal=!!doc.querySelector('dialog[open]');
      const minimizeTarget=doc.getElementById('minimize');
      nativeMin.hidden=modal||!minimizeTarget||!placeNative(minimizeTarget,nativeMin);
      const m=current();
      if(online&&m&&m.status!=='active'&&result?.open&&rematch&&placeNative(rematch,resultClose)){
        if(hiddenResult!==rematch){hideResultControl();hiddenResult=rematch;rematch.style.visibility='hidden';rematch.setAttribute('aria-hidden','true');rematch.tabIndex=-1;}
        resultClose.hidden=false;
      }else hideResultControl();
    }catch{nativeMin.hidden=true;hideResultControl();}
  }
  function nativeResultDismiss(event:Event){
    event.preventDefault();event.stopPropagation();
    const m=current();if(disposed||!shown||resultClose.hidden||!online||!m||m.status==='active')return;
    void close();
  }
  resultClose.addEventListener('touchend',nativeResultDismiss,{passive:false});
  resultClose.addEventListener('click',nativeResultDismiss);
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
  function current(){return view?.match?.id===matchId&&view.match.game==='match3'?view.match:null;}
  function post(type,data={}){
    if(ready&&!disposed&&iframe.contentWindow)iframe.contentWindow.postMessage({channel:'bafia-match3-v1',type,...data},origin);
  }
  function snapshot(){
    if(!online){post('config',{mode:'local',visible:shown});return;}
    const m=current();
    if(m)post('config',{mode:'online',visible:shown,connected,slot:view.slot,match:m,peerName,serverNow:serverTime(),sending:sending||leaving});
  }
  function sync(next){
    if(disposed||!online)return;
    if(!next){connected=false;snapshot();return;}
    if(next.match?.id!==matchId||next.match.game!=='match3'){dispose(false);return;}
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
    if(disposed||!shown)return;shown=false;nativeMin.hidden=true;hideResultControl();
    if(iosPortal){iframe.style.visibility='hidden';iframe.style.pointerEvents='none';}
    overlay.hidden=true;pill.hidden=blocked||suppressed;
    snapshot();if(restore&&!iosPortal)focus(pill.hidden?returnFocus:pill);
    if(!online||current()?.status!=='active')getBafiaPoolGame(app,'local')?.suppress(false);
  }
  function suppress(value){
    suppressed=!!value;if(value&&shown)minimize(false);pill.hidden=blocked||suppressed||shown;
  }
  function dispose(restore=false){
    if(disposed)return;disposed=true;shown=false;hideResultControl();dialogObserver?.disconnect();dialogObserver=null;observedDocument=null;
    leaveWait.clear();
    observer?.disconnect();window.removeEventListener('resize',anchor);window.visualViewport?.removeEventListener('resize',anchor);window.visualViewport?.removeEventListener('scroll',anchor);window.removeEventListener('message',onMessage);
    app.closeSignal?.removeEventListener('abort',onAppClose);screenHandle?.remove();clearInterval(timer);ui.remove();
    if(games[mode]===session)delete games[mode];
    if(online)games.local?.suppress(false);
    getBafiaPoolGame(app,'local')?.suppress(false);
    if(restore&&!iosPortal&&returnFocus?.isConnected)focus(returnFocus);
  }
  async function gemAction(data){
    const m=current(),state=m?.state,slot=view?.slot,kind=data.type;
    if(!online||!connected||sending||leaving||!shown||isBafiaPoolBlocked(app.screen)||m?.status!=='active'||![0,1].includes(slot)){post('error',{message:'Сейчас действие недоступно.'});snapshot();return;}
    if(kind==='start'&&state.ready[slot]){snapshot();return;}
    if(kind==='move'&&(data.seq!==state.moves[slot]||!Number.isInteger(data.a)||!Number.isInteger(data.b)||data.a<0||data.a>=64||data.b<0||data.b>=64||!state.startedAt||serverTime()<state.startedAt)){post('error',{message:'Поле изменилось или дуэль ещё не началась.'});snapshot();return;}
    sending=true;snapshot();
    try{const next=kind==='start'?await online.transport.readyGem(matchId):await online.transport.moveGem(matchId,data.seq,data.a,data.b);if(!disposed)sync(next);}
    catch(error){if(!disposed)post('error',{message:String(error?.message||'Не удалось выполнить действие.')});}
    finally{sending=false;if(!disposed)snapshot();}
  }
  async function close(){
    if(disposed||!shown)return;
    if(online&&current()?.status==='finished'){dismissBafiaResult(app,matchId,view.slot);dispose(true);return;}
    if(!online||current()?.status==='closed'){dispose(true);return;}
    if(leaving){if(leaveWait.delayed()) minimize(true);return;}
    leaving=true;leaveWait.start();snapshot();
    try{await online.transport.leave(matchId);dispose(shown);}
    catch(error){if(!disposed){leaveWait.clear();leaving=false;post('error',{message:String(error?.message||'Не удалось завершить матч.')});snapshot();}}
  }
  function onMessage(event){
    if(disposed||event.origin!==origin||event.source!==iframe.contentWindow||event.data?.channel!=='bafia-match3-v1')return;
    const data=event.data;
    if(data.type==='ready'){ready=true;positionNativeMin();snapshot();return;}
    if(data.type==='minimize'&&shown){minimize(true);return;}
    if(data.type==='close'){void close();return;}
    if(data.type==='start'||data.type==='move'){void gemAction(data);}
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
