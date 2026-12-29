import { isBafiaPoolBlocked, getBafiaPoolGame, watchBafiaLeave } from "./Billiards";
import { keyboardFocusAnchor, keyboardDismissalGuard } from "../utils/KeyboardFocusAnchor";
import { isBafiaResultDismissed, dismissBafiaResult } from "./FinishedResult";
const BafiaCrocodileSessions = new WeakMap();

export function getBafiaCrocodileGame(app, mode) {
  return BafiaCrocodileSessions.get(app?.element)?.[mode] ?? null;
}
export function openBafiaCrocodile(app, online = null) {
  const host=app?.element;
  if (!(host instanceof HTMLElement)||!host.isConnected||app.isAlive===false||isBafiaPoolBlocked(app.screen))return;
  const mode=online?'online':'local',incoming=online?.view?.match;
  if(!online||!incoming||incoming.game!=='crocodile'||incoming.status==='closed')return;
  if(online&&incoming?.status==='finished'&&isBafiaResultDismissed(app,incoming.id,online.view.slot))return;
  let games=BafiaCrocodileSessions.get(host);
  if(!games){games={};BafiaCrocodileSessions.set(host,games);}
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
  const ui=document.createElement('div');ui.className='bafia-crocodile-session';ui.id=online?'bafia-crocodile-online':'bafia-crocodile-local';
  Object.assign(ui.style,{position:iosPortal?'fixed':'absolute',left:'0px',top:'0px',pointerEvents:'none',zIndex:'20001',boxSizing:'border-box',...(iosPortal?{zoom:'1'}:{})});
  const css=document.createElement('style');css.textContent=`
.bafia-crocodile-session .bfcr-overlay{position:absolute;inset:0;background:#201716ba;display:grid;place-items:center;pointer-events:auto;box-sizing:border-box;padding:4px}
.bafia-crocodile-session .bfcr-overlay[hidden],.bafia-crocodile-session .bfcr-pill[hidden],.bafia-crocodile-session .bfcr-native-min[hidden]{display:none!important}
.bafia-crocodile-session iframe{width:min(100%,900px);height:100%;border:1px solid #8c5a49;border-radius:11px;box-sizing:border-box;background:#2c2322;box-shadow:0 7px 28px #140d0dbb}
.bafia-crocodile-session .bfcr-pill{position:absolute;right:10px;bottom:76px;width:max-content;white-space:nowrap;background:#89363e!important;color:#f1dfc4!important;border:1px solid #d58f76!important;border-radius:24px!important;box-shadow:0 3px 9px #140d0d88;font-size:13px!important;font-weight:700!important;min-height:40px;padding:6px 13px!important;pointer-events:auto;cursor:pointer}
.bafia-crocodile-session .bfcr-native-min{position:absolute;top:16px;right:58px;width:36px;height:36px;box-sizing:border-box;display:grid;place-items:center;z-index:2;pointer-events:auto;touch-action:manipulation;cursor:pointer;border:1px solid #9a7771!important;background:linear-gradient(#6a3d43,#493136)!important;border-radius:10px!important;color:#f2e6d8!important;font:22px/1 -apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif!important;min-width:0!important;min-height:0!important;padding:0!important;margin:0!important;box-shadow:none!important;-webkit-tap-highlight-color:transparent}
.bafia-crocodile-session .bfcr-native-min:active{background:#9a4754!important}
/* Native composer lives outside the iframe so iOS cannot reveal-scroll it. */
.bafia-crocodile-session .bfcr-native-form{position:absolute;z-index:3;display:flex;gap:7px;align-items:stretch;pointer-events:auto;box-sizing:border-box;margin:0;padding:0}
.bafia-crocodile-session .bfcr-native-form[hidden]{display:none!important}
.bafia-crocodile-session .bfcr-native-form input{flex:1;min-width:0;width:0;box-sizing:border-box;background:#fffdf8!important;border:1px solid #c9b8aa!important;color:#302b2b!important;padding:8px 9px!important;border-radius:9px!important;font:16px Arial,sans-serif!important;box-shadow:none!important;margin:0!important}
.bafia-crocodile-session .bfcr-native-form button{flex:none;box-sizing:border-box;background:linear-gradient(110deg,#b63b47,#9e2d3a)!important;border:1px solid #a2343c!important;color:white!important;font:bold 14px Arial,sans-serif!important;border-radius:9px!important;padding:6px 11px!important;margin:0!important;min-height:0!important;min-width:0!important}
.bafia-crocodile-session .bfcr-native-form button:disabled{opacity:.45}
.bafia-crocodile-session .bfcr-pill:focus-visible{outline:2px solid #e7bc8c;outline-offset:2px}
`;
  const overlay=document.createElement('div');overlay.className='bfcr-overlay';overlay.hidden=true;
  const iframe=document.createElement('iframe');iframe.title='Крокодил · Bafia';iframe.setAttribute('allow','fullscreen');
  const url=new URL('./crocodile/index.html',document.baseURI);url.searchParams.set('embed','1');url.searchParams.set('mode',mode);url.searchParams.set('v','3');if(iosPortal){url.searchParams.set('nativeMin','1');url.searchParams.set('nativeGuess','1');}
  const origin=url.origin;
  if(origin!==location.origin)return;
  iframe.src=url.href;
  const pill=document.createElement('button');pill.type='button';pill.className='bfcr-pill';pill.textContent=online?'◆ Крокодил · Онлайн':'◆ Крокодил';pill.hidden=true;
  const leaveWait = watchBafiaLeave(pill, () => {
    if(shown) minimize(true);
    else snapshot();
  });
  const nativeMin=document.createElement('button');nativeMin.type='button';nativeMin.className='bfcr-native-min';nativeMin.textContent='−';nativeMin.setAttribute('aria-label','Свернуть');nativeMin.hidden=true;
  const nativeForm=document.createElement('form');nativeForm.className='bfcr-native-form';nativeForm.hidden=true;
  const nativeGuess=document.createElement('input');nativeGuess.type='text';nativeGuess.maxLength=80;nativeGuess.placeholder='Напиши своё предположение';nativeGuess.setAttribute('aria-label','Твой ответ');nativeGuess.autocomplete='off';nativeGuess.setAttribute('enterkeyhint','send');
  const nativeSend=document.createElement('button');nativeSend.type='submit';nativeSend.textContent='Ответить';nativeForm.append(nativeGuess,nativeSend);
  let nativeRound='',closedHeight=0,lastWidth=0,fitSheet:HTMLStyleElement|null=null,focusTap:null|{x:number,y:number,id:number}=null;
  const vv=window.visualViewport;
  const focusAnchor=keyboardFocusAnchor(nativeGuess,()=>iosPortal&&shown&&!nativeForm.hidden);
  const dismissGuard=keyboardDismissalGuard(nativeGuess,()=>iosPortal&&shown);
  let releaseTimers:number[]=[];
  function stopFit(){fitSheet?.remove();fitSheet=null;}
  function clearReleaseTimers(){for(const id of releaseTimers)window.clearTimeout(id);releaseTimers=[];}
  function activeEditable(){
    const active=document.activeElement as HTMLElement|null;
    return !!active&&(active.matches('input,textarea,[contenteditable]:not([contenteditable=false])')||active.isContentEditable);
  }
  function restoreOrigin(){
    // Never move the document while a Mafia chat or another input owns it.
    if(disposed||activeEditable())return;
    if(window.scrollX||window.scrollY||document.documentElement.scrollTop||document.body.scrollTop){
      document.documentElement.scrollTop=0;document.documentElement.scrollLeft=0;
      document.body.scrollTop=0;document.body.scrollLeft=0;
      window.scrollTo(0,0);
    }
  }
  function observeClosed(){
    if(!vv||Math.abs(vv.scale-1)>.02||!Number.isFinite(vv.height)||vv.height<1)return;
    // A keyboard left open by another screen is not a closed baseline. A
    // same-width reopen retains the full layout height, not the old inset.
    const layout=Math.max(window.innerHeight||0,document.documentElement.clientHeight||0);
    if(!closedHeight||layout>closedHeight)closedHeight=Math.max(layout,vv.height);
    if(!activeEditable()&&Math.abs(vv.offsetTop)<=1&&vv.height>=layout-48)
      closedHeight=Math.max(closedHeight,vv.height);
  }
  function fitPage(){
    // Ownership is exclusive: the temporary page sizing only exists while
    // the visible Crocodile composer actually has DOM focus.
    if(!iosPortal||!shown||nativeForm.hidden||!vv||document.activeElement!==nativeGuess||
       Math.abs(vv.scale-1)>.02||!Number.isFinite(vv.height)||vv.height<1){
      if(fitSheet)stopFit();return;
    }
    if(closedHeight-vv.height<24){if(fitSheet)stopFit();return;}
    if(!fitSheet){fitSheet=document.createElement('style');fitSheet.setAttribute('data-bfcr-keyboard','');document.head.append(fitSheet);}
    const scale=parseFloat(getComputedStyle(document.body).zoom)||1;
    // Do not alter html overflow or the launcher's stored geometry.
    const rules=`body{height:${vv.height/scale}px!important;overflow:hidden!important;background:#e6dcd1!important}`;
    if(fitSheet.textContent!==rules)fitSheet.textContent=rules;
  }
  function releaseKeyboard(restore=false){
    clearReleaseTimers();
    focusTap=null;stopFit();dismissGuard.reset();focusAnchor.reset();
    if(document.activeElement===nativeGuess)nativeGuess.blur();
    // The iframe's game keeps running, but no editable element is allowed
    // to retain focus after the mini-game relinquishes the viewport.
    try{const active=iframe.contentDocument?.activeElement as HTMLElement|null;if(active?.matches('input,textarea,[contenteditable]'))active.blur();}catch{}
    nativeForm.hidden=true;
    if(restore&&iosPortal){
      restoreOrigin();
      for(const delay of [50,180,360,700])releaseTimers.push(window.setTimeout(()=>{
        if(!shown&&!disposed){restoreOrigin();observeClosed();}
      },delay));
    }
  }
  overlay.appendChild(iframe);if(iosPortal)overlay.append(nativeMin,nativeForm);ui.append(css,overlay,pill);
  // All coordinates are measured in the unzoomed viewport, including the
  // placeholder form. Never focus an input inside the nested game document.
  function placeNative(target:HTMLElement,element:HTMLElement){
    const frame=iframe.getBoundingClientRect(),outer=overlay.getBoundingClientRect();
    if(!iframe.clientWidth||!iframe.clientHeight||!outer.width||!outer.height)return false;
    const rect=target.getBoundingClientRect(),rx=(frame.width-2*iframe.clientLeft)/iframe.clientWidth,ry=(frame.height-2*iframe.clientTop)/iframe.clientHeight;
    const sx=outer.width/overlay.clientWidth,sy=outer.height/overlay.clientHeight;
    if(rect.width<=0||rect.height<=0||rx<=0||ry<=0||sx<=0||sy<=0)return false;
    const next={left:((frame.left+iframe.clientLeft+rect.left*rx-outer.left)/sx)+'px',top:((frame.top+iframe.clientTop+rect.top*ry-outer.top)/sy)+'px',width:(rect.width*rx/sx)+'px',height:(rect.height*ry/sy)+'px',right:'auto'};
    for(const [key,value] of Object.entries(next))if(element.style[key]!==value)element.style[key]=value;
    return true;
  }
  function hideNativeGuess(){nativeForm.hidden=true;focusTap=null;stopFit();dismissGuard.reset();focusAnchor.reset();if(document.activeElement===nativeGuess)nativeGuess.blur();}
  function positionNativeMin(){
    if(!iosPortal||disposed||!shown||!ready||overlay.hidden){nativeMin.hidden=true;return;}
    try{
      const doc=iframe.contentDocument,target=doc?.getElementById('minimize'),form=doc?.getElementById('guessForm'),input=doc?.getElementById('guess') as HTMLInputElement|null;
      if(doc?.getElementById('confirm')?.hidden===false){nativeMin.hidden=true;hideNativeGuess();return;}
      nativeMin.hidden=!target||!placeNative(target,nativeMin);
      const m=current(),round=m?m.id+':'+m.state.round:'';
      if(round!==nativeRound){nativeRound=round;nativeGuess.value='';}
      if(!form||form.hidden||!input){hideNativeGuess();return;}
      // A transient zero-sized iframe during relayout must not blur a real
      // focused composer; wait for the next measured layout.
      if(!placeNative(form,nativeForm))return;
      nativeForm.hidden=false;nativeSend.disabled=input.disabled;
      focusAnchor.settle();
    }catch{hideNativeGuess();}
  }
  nativeForm.onsubmit=event=>{
    event.preventDefault();
    if(nativeSend.disabled||!nativeGuess.value.trim())return;
    try{
      const doc=iframe.contentDocument,input=doc?.getElementById('guess') as HTMLInputElement|null,form=doc?.getElementById('guessForm') as HTMLFormElement|null;
      if(!input||!form||input.disabled||form.hidden||doc?.getElementById('confirm')?.hidden===false)return;
      input.value=nativeGuess.value;form.requestSubmit();
      if(!input.value)nativeGuess.value='';
      positionNativeMin();
    }catch{}
  };
  nativeGuess.addEventListener('touchstart',e=>{const t=e.touches[0];focusTap=e.touches.length===1&&document.activeElement!==nativeGuess?{x:t.clientX,y:t.clientY,id:t.identifier}:null;},{passive:true});
  nativeGuess.addEventListener('touchmove',e=>{const t=e.touches[0];if(focusTap&&(!t||Math.hypot(t.clientX-focusTap.x,t.clientY-focusTap.y)>10))focusTap=null;},{passive:true});
  nativeGuess.addEventListener('touchcancel',()=>{focusTap=null;},{passive:true});
  nativeGuess.addEventListener('touchend',e=>{const t=e.changedTouches[0],tap=focusTap;focusTap=null;if(!tap||!t||t.identifier!==tap.id||e.touches.length||!e.cancelable)return;focusAnchor.prepare();try{nativeGuess.focus({preventScroll:true});if(document.activeElement===nativeGuess)e.preventDefault();}catch{}},{passive:false});
  // A retargeted tap may focus the composer without its own touchend.
  nativeGuess.addEventListener('focus',event=>{
    if(event.isTrusted&&document.activeElement===nativeGuess&&vv&&
       nativeGuess.selectionStart===nativeGuess.selectionEnd&&Math.abs(vv.offsetTop)<=1&&
       vv.height>=window.innerHeight-48)focusAnchor.prepare();
  },true);
  nativeGuess.addEventListener('focus',()=>{if(!shown||nativeForm.hidden){nativeGuess.blur();return;}observeClosed();anchor();});
  nativeGuess.addEventListener('blur',()=>{focusAnchor.reset();stopFit();dismissGuard.reset();if(shown)anchor();});
  // A tap in the game document must dismiss the native composer as well.
  // Keep scrolling, selecting text, long presses and taps in the form native.
  let tapDocument:Document|null=null,tapCleanup:(()=>void)|null=null;
  function bindOutsideTap(){
    let doc:Document|null=null;try{doc=iframe.contentDocument;}catch{}
    if(!doc||doc===tapDocument)return;
    tapCleanup?.();tapDocument=doc;
    let tap:null|{id:number,x:number,y:number,time:number}=null,lastTouch=-Infinity;
    const outside=(target:EventTarget|null)=>{
      const node=target as Element|null;
      return !node?.closest?.('input,textarea,form,[contenteditable],select');
    };
    const dismiss=()=>{
      if(disposed||!shown||overlay.hidden||doc?.getElementById('guessForm')?.hidden!==false)return;
      if(iosPortal)nativeGuess.blur();
      else (doc?.getElementById('guess') as HTMLInputElement|null)?.blur();
    };
    const onStart=(event:TouchEvent)=>{
      lastTouch=performance.now();const t=event.touches[0];
      tap=event.touches.length===1&&outside(event.target)?{id:t.identifier,x:t.clientX,y:t.clientY,time:lastTouch}:null;
    };
    const onMove=(event:TouchEvent)=>{
      const t=event.touches[0];
      if(!tap||event.touches.length!==1||!t||t.identifier!==tap.id||Math.hypot(t.clientX-tap.x,t.clientY-tap.y)>10)tap=null;
    };
    const onEnd=(event:TouchEvent)=>{
      lastTouch=performance.now();const t=event.changedTouches[0],start=tap;tap=null;
      if(start&&t&&t.identifier===start.id&&!event.touches.length&&lastTouch-start.time<550&&
        Math.hypot(t.clientX-start.x,t.clientY-start.y)<=10&&outside(event.target))dismiss();
    };
    const onCancel=()=>{tap=null;lastTouch=performance.now();};
    const onClick=(event:MouseEvent)=>{if(performance.now()-lastTouch>700&&event.detail>0&&outside(event.target))dismiss();};
    const options={capture:true,passive:true};
    doc.addEventListener('touchstart',onStart,options);doc.addEventListener('touchmove',onMove,options);
    doc.addEventListener('touchend',onEnd,options);doc.addEventListener('touchcancel',onCancel,options);
    doc.addEventListener('click',onClick,true);
    tapCleanup=()=>{doc?.removeEventListener('touchstart',onStart,true);doc?.removeEventListener('touchmove',onMove,true);
      doc?.removeEventListener('touchend',onEnd,true);doc?.removeEventListener('touchcancel',onCancel,true);
      doc?.removeEventListener('click',onClick,true);tap=null;tapDocument=null;};
  }
  overlay.addEventListener('click',event=>{if(event.target===overlay&&shown&&iosPortal)nativeGuess.blur();});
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
      const width=window.innerWidth;
      const rotated=lastWidth&&Math.abs(lastWidth-width)>24;lastWidth=width;
      if(rotated){closedHeight=0;stopFit();dismissGuard.reset();focusAnchor.reset();if(document.activeElement===nativeGuess)nativeGuess.blur();}
      observeClosed();
      const boundsWidth=vv?.width??document.documentElement.clientWidth,boundsHeight=vv?.height??document.documentElement.clientHeight;
      const x=vv?.offsetLeft??0,y=vv?.offsetTop??0;
      if(!shown){
        // A collapsed game must not keep a viewport-sized fixed root moving
        // with another chat's keyboard, nor run its focus/fit code.
        if(fitSheet)stopFit();
        if(activeEditable())return;
        const w=Math.min(t.width,boundsWidth),h=Math.min(t.height,boundsHeight);
        if(w<1||h<1)return;
        const left=x+Math.max(0,Math.min(t.left-x,boundsWidth-w)),top=y+Math.max(0,Math.min(t.top-y,boundsHeight-h));
        const next={left:(left+w)+'px',top:(top+h)+'px',width:'0px',height:'0px'};
        for(const [key,value] of Object.entries(next))if(ui.style[key]!==value)ui.style[key]=value;
        return;
      }
      fitPage();
      const keyboard=document.activeElement===nativeGuess;
      const w=Math.min(t.width,boundsWidth),h=keyboard?boundsHeight:Math.min(t.height,boundsHeight);
      if(w<1||h<1)return;
      const left=x+Math.max(0,Math.min(t.left-x,boundsWidth-w)),top=keyboard?y:y+Math.max(0,Math.min(t.top-y,boundsHeight-h));
      const next={left:left+'px',top:top+'px',width:w+'px',height:h+'px'};
      for(const [key,value] of Object.entries(next))if(ui.style[key]!==value)ui.style[key]=value;
      positionNativeMin();if(closedHeight)dismissGuard.observe(closedHeight);return;
    }
    const w=host.clientWidth,h=host.clientHeight;if(w<1||h<1)return;
    Object.assign(ui.style,{left:'0px',top:'0px',width:w+'px',height:h+'px'});
    const r=ui.getBoundingClientRect(),sx=r.width/w,sy=r.height/h;
    if(sx>0&&sy>0){ui.style.left=((t.left-r.left)/sx)+'px';ui.style.top=((t.top-r.top)/sy)+'px';}
  }
  function current(){return view?.match?.id===matchId&&view.match.game==='crocodile'?view.match:null;}
  function post(type,data={}){
    if(ready&&!disposed&&iframe.contentWindow)iframe.contentWindow.postMessage({channel:'bafia-crocodile-v1',type,...data},origin);
  }
  function snapshot(){
    if(!online){post('config',{mode:'local',visible:shown});return;}
    const m=current();
    if(m)post('config',{mode:'online',visible:shown,connected,slot:view.slot,match:m,peerName,selfName:String(app.user?.username??'Ты').slice(0,100),serverNow:serverTime(),sending:sending||leaving});
  }
  function sync(next){
    if(disposed||!online)return;
    if(!next){connected=false;snapshot();return;}
    if(next.match?.id!==matchId||next.match.game!=='crocodile'){dispose(false);return;}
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
    if(!shown){lastStrokeRound=0;returnFocus=document.activeElement;clearReleaseTimers();stopFit();dismissGuard.reset();focusAnchor.reset();focusTap=null;if(iosPortal&&activeEditable())(document.activeElement as HTMLElement)?.blur();if(iosPortal)restoreOrigin();observeClosed();shown=true;blocked=false;games.local!==session&&games.local?.suppress(true);getBafiaPoolGame(app,'local')?.suppress(true);if(ui.parentNode!==mount)mount.appendChild(ui);overlay.hidden=false;iframe.style.visibility='visible';iframe.style.pointerEvents='auto';pill.hidden=true;anchor();}
    if(online){const next=online.transport.getView();if(next)sync(next);}
    snapshot();
  }
  function minimize(restore=false){
    if(disposed||!shown)return;
    const m=current();
    lastStrokeRound=m?.status==='active'&&m.state.phase==='draw'&&m.state.drawer===view.slot&&!blocked&&!suppressed?m.state.round:0;
    shown=false;nativeMin.hidden=true;releaseKeyboard(true);
    if(iosPortal){iframe.style.visibility='hidden';iframe.style.pointerEvents='none';}
    overlay.hidden=true;pill.hidden=blocked||suppressed;if(iosPortal)anchor();
    snapshot();if(restore&&!iosPortal)focus(pill.hidden?returnFocus:pill);
    if(!online||current()?.status!=='active')getBafiaPoolGame(app,'local')?.suppress(false);
  }
  function suppress(value){
    suppressed=!!value;if(value&&shown)minimize(false);pill.hidden=blocked||suppressed||shown;
  }
  function dispose(restore=false){
    if(disposed)return;shown=false;releaseKeyboard();if(iosPortal)restoreOrigin();disposed=true;tapCleanup?.();tapCleanup=null;focusAnchor.dispose();stopFit();
    leaveWait.clear();
    observer?.disconnect();window.removeEventListener('resize',anchor);window.visualViewport?.removeEventListener('resize',anchor);window.visualViewport?.removeEventListener('scroll',anchor);window.removeEventListener('message',onMessage);
    app.closeSignal?.removeEventListener('abort',onAppClose);screenHandle?.remove();clearInterval(timer);ui.remove();
    if(games[mode]===session)delete games[mode];
    if(online)games.local?.suppress(false);
    getBafiaPoolGame(app,'local')?.suppress(false);
    if(restore&&!iosPortal&&returnFocus?.isConnected)focus(returnFocus);
  }
  let lastStrokeRound=0;
  async function crocodileAction(data){
    const m=current();
    const automatic=['feedback','timeout'].includes(data.action?.kind);
    // Only the last local canvas from the just-minimized round may finish syncing.
    const finalStroke=!shown&&!blocked&&!suppressed&&lastStrokeRound>0&&
      data.action?.kind==='draw'&&data.action.round===lastStrokeRound;
    const rejectAction=message=>{
      const a=data.action,latest=current();
      const failed=a?.kind==='guess'&&typeof a.text==='string'&&a.text.length<=80&&
        latest?.status==='active'&&latest.state.phase==='draw'&&latest.state.round===a.round&&
        latest.state.drawer!==view.slot&&!latest.state.log.some(x=>x.id===a.id)&&latest.state.pending?.id!==a.id;
      if(failed&&iosPortal&&!nativeGuess.value&&nativeRound===matchId+':'+a.round)nativeGuess.value=a.text;
      post('error',{message,...(failed?{failedGuess:a.id}:{})});
    };
    if(!online||!connected||sending||leaving||(!automatic&&((!shown&&!finalStroke)||isBafiaPoolBlocked(app.screen)))||m?.status!=='active'||!data.action||data.action.round!==m.state.round){rejectAction('Сейчас ход недоступен.');snapshot();return;}
    if(finalStroke)lastStrokeRound=0;
    sending=true;snapshot();
    try{const next=await online.transport.crocodileAction(matchId,data.action);if(!disposed)sync(next);}
    catch(error){if(!disposed)rejectAction(String(error?.message||'Не удалось выполнить ход.'));}
    finally{sending=false;if(!disposed)snapshot();}
  }
  async function close(){
    if(disposed||!shown)return;
    if(leaving){if(leaveWait.delayed()) minimize(true);return;}
    if(online&&current()?.status==='finished'){dismissBafiaResult(app,matchId,view.slot);dispose(true);return;}
    if(!online||current()?.status==='closed'){dispose(true);return;}
    leaving=true;leaveWait.start();snapshot();
    try{await online.transport.leave(matchId);dispose(shown);}
    catch(error){if(!disposed){leaveWait.clear();leaving=false;post('error',{message:String(error?.message||'Не удалось завершить матч.')});snapshot();}}
  }
  function onMessage(event){
    if(disposed||event.origin!==origin||event.source!==iframe.contentWindow||event.data?.channel!=='bafia-crocodile-v1')return;
    const data=event.data;
    if(data.type==='ready'){ready=true;bindOutsideTap();positionNativeMin();snapshot();return;}
    if(data.type==='layout'){positionNativeMin();return;}
    if(data.type==='minimize'&&shown){minimize(true);return;}
    if(data.type==='close'){void close();return;}
    if(data.type==='action'){void crocodileAction(data);}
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
