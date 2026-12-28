import { dismissBafiaResult, isBafiaResultDismissed } from "./FinishedResult";
import { BafiaPoolEngine } from "./BilliardsEngine";

const BafiaPoolSessions = new WeakMap<HTMLElement, any>();
export function isBafiaPoolBlocked(screen) {
  const name=screen?.name;
  if(!name||name==='Matchmaking'||name==='Authorization'||name==='Loading')return true;
  return name==='Room'&&!(screen.isInitialized===true&&screen.status===0&&!screen.isHistory);
}
export function getBafiaPoolGame(app, mode) {
  return BafiaPoolSessions.get(app?.element)?.[mode] ?? null;
}
// A slow transaction is still pending. Only its result or a closed
// snapshot for this match authorizes cleanup, never the UI timeout.
export function watchBafiaLeave(label, onDelay) {
  const original = label.textContent;
  let timer = 0;
  let delayed = false;
  return {
    start() {
      timer = window.setTimeout(() => {
        timer = 0;
        delayed = true;
        label.textContent = 'Ждём подтверждения выхода…';
        onDelay();
      }, 8000);
    },
    delayed: () => delayed,
    clear() {
      window.clearTimeout(timer);
      timer = 0;
      if(delayed) label.textContent = original;
      delayed = false;
    }
  };
}

export function openBafiaBilliards(app, online = null) {
  const host = app?.element;
  if (!(host instanceof HTMLElement) || !host.isConnected || app.isAlive === false) return;
  const locked=isBafiaPoolBlocked;
  if (locked(app.screen)) return;
  const mode=online?'online':'local';
  const incoming=online?.view?.match;
  if(online&&(!incoming||incoming.status==='closed'))return;
  if(online&&incoming?.status==='finished'&&isBafiaResultDismissed(app,incoming.id,online.view.slot))return;
  let games=BafiaPoolSessions.get(host);
  if(!games){games={};BafiaPoolSessions.set(host,games);}
  if(!online&&games.online?.isActive()){games.online.open();return games.online;}
  if(!online&&games.online)games.online.dispose(false);
  if(online&&games.online&&games.online.matchId!==incoming.id)games.online.dispose(false);
  const existing=games[mode];
  if (existing) {
    if(online)existing.sync(online.view);
    existing.open();
    return existing;
  }
  if(online)games.local?.suppress(true);
  const engine = BafiaPoolEngine;
  const {width: W, height: H, radius: R, pockets} = engine;
  const rail = 39, cueMargin = 24, pad = rail + cueMargin, TW = W + rail * 2, TH = H + rail * 2, CW = W + pad * 2, CH = H + pad * 2;
  const ratio = 2;
  const copyState=value=>typeof structuredClone==='function'?structuredClone(value):JSON.parse(JSON.stringify(value));
  let networkView=online?.view??null, matchId=incoming?.id??null, opponentName=String(online?.peerName??'').trim().slice(0,100);
  let seenRev=incoming?.rev??0, serverSample=online?.view?.serverNow??0, serverOffset=serverSample?serverSample-Date.now():0;
  let replay=null, onlineError='', sending=false, leaving=false, busyTimer=0, suppressed=false;
  let state = incoming?.state?copyState(incoming.state):engine.create();
  let angle = -Math.PI / 2, power = .72, frame = 0, last = 0;
  let disposed = false, shown = false, roomLocked = false, pointer = null, gripOffset = 0;
  let request = '', returnFocus = null;
  const ui = document.createElement('div');
  ui.id = online?'bafia-pool-online':'bafia-pool-local';ui.className='bafia-pool-session';
  Object.assign(ui.style,{position:'absolute',left:'0px',top:'0px',boxSizing:'border-box',pointerEvents:'none',zIndex:'20000'});
  const style = document.createElement('style');
  style.textContent = `
.bafia-pool-session{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif;color:#f0e9df}
:is(#bafia-pool-local,#bafia-pool-online) .bfp-overlay{position:absolute;inset:0;z-index:20000;pointer-events:auto;background:#191517c7;display:flex;align-items:center;justify-content:center;padding:8px;box-sizing:border-box}
:is(#bafia-pool-local,#bafia-pool-online) .bfp-overlay[hidden],:is(#bafia-pool-local,#bafia-pool-online) .bfp-pill[hidden],:is(#bafia-pool-local,#bafia-pool-online) .bfp-confirm[hidden],:is(#bafia-pool-local,#bafia-pool-online) .bfp-rules[hidden]{display:none}
:is(#bafia-pool-local,#bafia-pool-online) .bfp-panel{position:relative;width:min(100%,465px);height:min(100%,820px);min-height:0;max-height:100%;box-sizing:border-box;display:flex;flex-direction:column;background:#302a2a;border:1px solid #9b5e59;border-radius:14px;overflow:hidden;box-shadow:0 14px 44px #0e0a0abb}
:is(#bafia-pool-local,#bafia-pool-online) .bfp-head{display:flex;align-items:center;gap:7px;padding:8px 10px;background:linear-gradient(110deg,#c03c47,#8c2b34);border-bottom:1px solid #d16c6e;flex:none}
:is(#bafia-pool-local,#bafia-pool-online) .bfp-heading{min-width:0;flex:1;display:flex;align-items:center;gap:8px}
:is(#bafia-pool-local,#bafia-pool-online) .bfp-emblem{width:28px;height:28px;border-radius:50%;display:grid;place-items:center;background:radial-gradient(circle at 35% 25%,#cfcebd,#333132 38%,#151314 74%);flex:none;color:#faf2df;font-weight:800;font-size:13px;border:1px solid #d6b193}
:is(#bafia-pool-local,#bafia-pool-online) .bfp-heading b{font-size:18px;letter-spacing:.01em;display:block;line-height:1.05;color:#fff3e7}
:is(#bafia-pool-local,#bafia-pool-online) .bfp-heading small{display:block;margin-top:3px;font-size:9px;line-height:1.1;color:#ffd4c8;font-weight:700;letter-spacing:.12em;text-transform:uppercase}
:is(#bafia-pool-local,#bafia-pool-online) button{font-family:inherit;font-size:14px;font-weight:700;padding:5px 10px;min-height:38px;margin:0;box-sizing:border-box;border:1px solid #a38774;border-radius:8px;background:#504137;color:#f0e6d9;cursor:pointer;box-shadow:none;touch-action:manipulation;transition:background .15s}
:is(#bafia-pool-local,#bafia-pool-online) button:enabled:hover,:is(#bafia-pool-local,#bafia-pool-online) button:enabled:active{background:#675247;transform:none}
:is(#bafia-pool-local,#bafia-pool-online) button:focus-visible,:is(#bafia-pool-local,#bafia-pool-online) canvas:focus-visible,:is(#bafia-pool-local,#bafia-pool-online) input:focus-visible{outline:2px solid #edaf91;outline-offset:1px}
:is(#bafia-pool-local,#bafia-pool-online) .bfp-head button{width:39px;height:39px;min-height:39px;flex:none;display:grid;place-items:center;padding:0;background:#81283290;border:1px solid #f19d9755;color:#fff3ed;font-size:23px;line-height:1}
:is(#bafia-pool-local,#bafia-pool-online) .bfp-head button:enabled:hover,:is(#bafia-pool-local,#bafia-pool-online) .bfp-head button:enabled:active{background:#76242dd9}
:is(#bafia-pool-local,#bafia-pool-online) .bfp-main{flex:1;min-height:0;padding:8px 11px 5px;display:flex;flex-direction:column;gap:7px;overflow:auto;box-sizing:border-box;scrollbar-width:thin;scrollbar-color:#8f7665 transparent;overscroll-behavior:contain}
:is(#bafia-pool-local,#bafia-pool-online) .bfp-local{font-size:11px;line-height:1.15;text-align:center;color:#d1bbab;flex:none}
:is(#bafia-pool-local,#bafia-pool-online) .bfp-scoreboard{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;gap:7px;flex:none}
:is(#bafia-pool-local,#bafia-pool-online) .bfp-score{display:flex;align-items:center;justify-content:space-between;gap:7px;min-width:0;background:#433936;border:1px solid #6e5650;padding:7px 9px;border-radius:9px;font-size:12px;color:#c9b5a7;box-sizing:border-box}
:is(#bafia-pool-local,#bafia-pool-online) .bfp-score span{min-width:0;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;line-height:1.2}
:is(#bafia-pool-local,#bafia-pool-online) .bfp-score strong{flex:none;font-size:22px;font-weight:800;line-height:1;color:#f3e5cd;font-variant-numeric:tabular-nums}
:is(#bafia-pool-local,#bafia-pool-online) .bfp-score[data-active="true"]{background:#394d40;border-color:#82a684;color:#d9e5cb}
:is(#bafia-pool-local,#bafia-pool-online) .bfp-score[data-active="true"] strong{color:#e5f1d7}
:is(#bafia-pool-local,#bafia-pool-online) .bfp-score[data-active="true"] span::before{content:'●';font-size:8px;color:#a5cb9e;margin-right:4px}
:is(#bafia-pool-local,#bafia-pool-online) .bfp-race{font-size:11px;color:#cdb09a;line-height:1.05;text-align:center;font-weight:720}
:is(#bafia-pool-local,#bafia-pool-online) .bfp-status{color:#e7d6bd;font-size:13px;font-weight:680;text-align:center;min-height:16px;line-height:1.2;overflow-wrap:anywhere;flex:none}
:is(#bafia-pool-local,#bafia-pool-online) .bfp-board-wrap{flex:1;min-height:190px;min-width:0;display:flex;align-items:center;justify-content:center;overflow:hidden;box-sizing:border-box}
:is(#bafia-pool-local,#bafia-pool-online) .bfp-board{display:block;max-width:100%;max-height:100%;box-sizing:border-box;touch-action:none;cursor:crosshair;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;border-radius:9px;flex:none;filter:drop-shadow(0 3px 4px #10131077)}
:is(#bafia-pool-local,#bafia-pool-online) .bfp-hint{text-align:center;flex:none;font-size:11px;line-height:1.1;color:#bba99a;margin:0}
:is(#bafia-pool-local,#bafia-pool-online) .bfp-footer{flex:none;padding:8px 11px 10px;background:#3c3433;border-top:1px solid #745954;display:flex;flex-direction:column;gap:7px}
:is(#bafia-pool-local,#bafia-pool-online) .bfp-controls{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;align-items:center}
:is(#bafia-pool-local,#bafia-pool-online) .bfp-power{min-width:0;display:grid;grid-template-columns:1fr auto;align-items:center;gap:3px 8px;color:#cdb9a8;font-size:12px;font-weight:650}
:is(#bafia-pool-local,#bafia-pool-online) .bfp-power output{color:#f0d69f;font-size:12px;font-weight:750}
:is(#bafia-pool-local,#bafia-pool-online) input[type="range"]{grid-column:1/-1;width:100%;min-width:0;min-height:27px;margin:0;padding:0;accent-color:#cba16a;appearance:auto;background:transparent;box-shadow:none;border:0;touch-action:manipulation}
:is(#bafia-pool-local,#bafia-pool-online) button.bfp-strike{min-width:98px;min-height:47px;padding:8px 13px;background:linear-gradient(130deg,#ce4a50,#a52e37);color:#fff4e8;border-color:#da7875;letter-spacing:.02em;font-size:16px}
:is(#bafia-pool-local,#bafia-pool-online) button.bfp-strike:enabled:hover,:is(#bafia-pool-local,#bafia-pool-online) button.bfp-strike:enabled:active{background:#b03842}
:is(#bafia-pool-local,#bafia-pool-online) button:disabled{opacity:.55;cursor:default}
:is(#bafia-pool-local,#bafia-pool-online) .bfp-secondary{display:flex;justify-content:space-between;align-items:center;gap:6px}
:is(#bafia-pool-local,#bafia-pool-online) .bfp-secondary button{font-size:12px;min-height:34px;min-width:0;padding:4px 8px;background:#4a3e38;border-color:#806557;color:#ead6c2}
:is(#bafia-pool-local,#bafia-pool-online) .bfp-secondary button:enabled:hover,:is(#bafia-pool-local,#bafia-pool-online) .bfp-secondary button:enabled:active{background:#614e42}
:is(#bafia-pool-local,#bafia-pool-online) .bfp-rules{font-size:12px;color:#ddcbb7;line-height:1.35;background:#4b3f36;padding:9px;border-radius:7px;flex:none}
:is(#bafia-pool-local,#bafia-pool-online) .bfp-confirm{position:absolute;inset:0;z-index:2;background:#151213bd;display:grid;place-items:center;padding:14px;box-sizing:border-box}
:is(#bafia-pool-local,#bafia-pool-online) .bfp-confirm-card{width:100%;max-width:310px;box-sizing:border-box;background:#453835;border:1px solid #bd827a;border-radius:12px;padding:15px;box-shadow:0 10px 30px #100b0b85;color:#f1dfd0}
:is(#bafia-pool-local,#bafia-pool-online) .bfp-confirm-card strong{display:block;font-size:17px;color:#ffeade}
:is(#bafia-pool-local,#bafia-pool-online) .bfp-confirm-card p{font-size:13px;line-height:1.4;margin:8px 0 13px}
:is(#bafia-pool-local,#bafia-pool-online) .bfp-confirm-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}
:is(#bafia-pool-local,#bafia-pool-online) .bfp-confirm-actions button{min-height:44px}
:is(#bafia-pool-local,#bafia-pool-online) .bfp-confirm-actions button:last-child{background:#a43a43;border-color:#cf7272;color:#fff3e8}
:is(#bafia-pool-local,#bafia-pool-online) button.bfp-pill{position:absolute;pointer-events:auto;right:10px;top:63px;z-index:19999;max-width:calc(100% - 20px);min-height:43px;display:flex;align-items:center;gap:7px;padding:7px 10px;border-radius:24px;border:1px solid #b79676;background:#39322bf2;color:#f5deae;box-shadow:0 4px 10px #16121375;font-size:13px;white-space:nowrap}
:is(#bafia-pool-local,#bafia-pool-online) button.bfp-pill:enabled:hover,:is(#bafia-pool-local,#bafia-pool-online) button.bfp-pill:enabled:active{background:#544333}
:is(#bafia-pool-local,#bafia-pool-online) .bfp-pill small{font-size:11px;color:#d3bca3;white-space:nowrap}
`;
  ui.appendChild(style);
  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function button(cls, text, label) {
    const node = document.createElement('button');
    node.type = 'button';
    node.className = cls;
    node.textContent = text;
    if (label) {node.setAttribute('aria-label', label);node.title = label;}
    return node;
  }
  const overlay = el('div','bfp-overlay');
  overlay.hidden = true;
  const panel = el('section','bfp-panel');
  panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label',online?'Бильярд — онлайн-партия':'Бильярд — локальный прототип');panel.tabIndex = -1;
  const head = el('div','bfp-head');
  const heading = el('div','bfp-heading'), mark = el('span','bfp-emblem','8'), headingText = el('div');
  headingText.append(el('b','','Бильярд'),el('small','',online?'Bafia • онлайн':'Bafia • мини-игра'));
  heading.append(mark,headingText);
  const minimizeBtn = button('bfp-minimize','−','Свернуть бильярд');
  const closeBtn = button('bfp-close','×','Закрыть бильярд');
  head.append(heading,minimizeBtn,closeBtn);
  const main = el('div','bfp-main');
  const localLabel = el('div','bfp-local',online?'Онлайн • связанный соперник':'Локальный прототип • 2 игрока на одном устройстве');
  const scoreboard = el('div','bfp-scoreboard');
  const slot=online?networkView.slot:0;
  const scoreOrder=online?[slot,1-slot]:[0,1];
  const peerLabel=()=>opponentName||'Соперник';
  const scores = scoreOrder.map(i => {
    const node = el('div','bfp-score'), val = el('strong','','0');
    const name=el('span','',online?(i===slot?'Вы':peerLabel()):'Игрок '+(i+1));node.append(name,val);
    return {node,val,name,i};
  });
  const race = el('div','bfp-race','ДО 5');
  scoreboard.append(scores[0].node,race,scores[1].node);
  const status = el('div','bfp-status',state.message);
  status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  const netNote=el('div','bfp-local');netNote.hidden=!online;netNote.setAttribute('aria-live','polite');
  const boardWrap = el('div','bfp-board-wrap');
  const canvas = document.createElement('canvas');
  canvas.className = 'bfp-board';canvas.width = CW * ratio;canvas.height = CH * ratio;canvas.tabIndex = 0;
  canvas.setAttribute('aria-label','Бильярдный стол. Перемещайте кий за белым шаром; стрелки поворачивают кий.');
  boardWrap.appendChild(canvas);
  const hint = el('div','bfp-hint','Двигайте кий за белым шаром — удар пойдёт в противоположную сторону');
  const rules = el('div','bfp-rules','До 5 очков. Любой цветной шар приносит очко. Забили шар — продолжаете ход; промах передаёт ход. Если забит белый биток, очки этого удара получает соперник, ход переходит.');
  rules.hidden = true;
  main.append(localLabel,scoreboard,status,netNote,boardWrap,hint,rules);
  const footer = el('div','bfp-footer');
  const controls = el('div','bfp-controls');
  const powerLabel = el('label','bfp-power');powerLabel.append(el('span','','Сила удара'));
  const powerOutput = el('output','','72%');
  const slider = document.createElement('input');slider.type = 'range';slider.min = '1';slider.max = '100';slider.step = '1';slider.value = '72';slider.setAttribute('aria-label','Сила удара');
  powerLabel.append(powerOutput,slider);
  const strike = button('bfp-strike','Удар');
  controls.append(powerLabel,strike);
  const secondary = el('div','bfp-secondary');
  const restart = button('','Начать заново'), help = button('','Правила');help.setAttribute('aria-expanded','false');
  if(!online)secondary.appendChild(restart);secondary.appendChild(help);footer.append(controls,secondary);
  const confirm = el('div','bfp-confirm');confirm.hidden = true;
  const confirmCard = el('div','bfp-confirm-card'), confirmTitle = el('strong'), confirmBody = el('p'), confirmActions = el('div','bfp-confirm-actions');
  confirmCard.setAttribute('role','alertdialog');confirmCard.setAttribute('aria-label','Подтверждение');
  const cancel = button('','Отмена'), accept = button('','Да');
  confirmActions.append(cancel,accept);confirmCard.append(confirmTitle,confirmBody,confirmActions);confirm.appendChild(confirmCard);
  panel.append(head,main,footer,confirm);
  overlay.appendChild(panel);
  const pill = button('bfp-pill','','Вернуться в бильярд');
  const pillLabel = el('span','',online?'● Бильярд онлайн':'● Бильярд'), pillScore = el('small','','0:0');
  const leaveWait = watchBafiaLeave(pillLabel, () => {
    if(shown) minimized(true);
  });
  pill.append(pillLabel,pillScore);pill.hidden = true;
  ui.append(overlay,pill);
  host.appendChild(ui);
  const ctx = canvas.getContext('2d');
  if (!ctx) {ui.remove();return;}
  const backdrop = document.createElement('canvas');backdrop.width = canvas.width;backdrop.height = canvas.height;
  const bg = backdrop.getContext('2d');
  if (!bg) {ui.remove();return;}
  function rounded(g,x,y,w,h,r) {
    const rr=Math.min(r,w/2,h/2);
    g.beginPath();g.moveTo(x+rr,y);g.arcTo(x+w,y,x+w,y+h,rr);g.arcTo(x+w,y+h,x,y+h,rr);g.arcTo(x,y+h,x,y,rr);g.arcTo(x,y,x+w,y,rr);g.closePath();
  }
  function circle(g,x,y,r) {g.beginPath();g.arc(x,y,r,0,Math.PI*2);}
  function drawStatic() {
    bg.setTransform(ratio,0,0,ratio,0,0);
    bg.clearRect(0,0,CW,CH);
    bg.save();bg.translate(cueMargin,cueMargin);
    let wood=bg.createLinearGradient(0,0,TW,TH);
    wood.addColorStop(0,'#a47b4f');wood.addColorStop(.2,'#6c482f');wood.addColorStop(.58,'#4e3629');wood.addColorStop(1,'#9d6d40');
    rounded(bg,1,1,TW-2,TH-2,17);bg.fillStyle=wood;bg.fill();bg.strokeStyle='#2b241d';bg.lineWidth=2;bg.stroke();
    rounded(bg,7,7,TW-14,TH-14,12);bg.strokeStyle='#d7a875';bg.lineWidth=1;bg.stroke();
    let felt=bg.createRadialGradient(TW*.43,TH*.35,20,TW/2,TH/2,H*.67);
    felt.addColorStop(0,'#3d795b');felt.addColorStop(.66,'#2c644d');felt.addColorStop(1,'#204b3c');
    bg.fillStyle=felt;bg.fillRect(rail,rail,W,H);
    bg.save();bg.translate(rail,rail);
    bg.strokeStyle='#c2debb24';bg.lineWidth=1;bg.beginPath();bg.moveTo(24,H-125);bg.lineTo(W-24,H-125);bg.stroke();
    for (const y of [125,H-125]) {circle(bg,W/2,y,2.4);bg.fillStyle='#b2c8ad77';bg.fill();}

    // The cushion is constructed in separate bevelled segments, with flared
    // jaws at all six mouths. The pocket's visible radius is not its capture radius.
    const corner=pockets.find(p=>p.x<0&&p.y<0);
    const side=pockets.find(p=>p.x<0&&Math.abs(p.y-H/2)<1);
    const cornerGap=corner?corner.x+Math.sqrt(Math.max(0,corner.r*corner.r-corner.y*corner.y))+1:22;
    const sideGap=side?Math.sqrt(Math.max(0,side.r*side.r-side.x*side.x))+1:22;
    const depth=17, flare=7;
    function polygon(points){
      bg.beginPath();points.forEach(([x,y],i)=>i?bg.lineTo(x,y):bg.moveTo(x,y));bg.closePath();
    }
    function cushion(vertical,far,start,end){
      const edge=vertical?(far?W:0):(far?H:0),out=far?1:-1;
      const xy=(u,v)=>vertical?[edge+out*v,u]:[u,edge+out*v];
      const outsideStart=start+flare,outsideEnd=end-flare;
      const from=xy(start,depth),to=xy(start,0);
      const bevel=bg.createLinearGradient(from[0],from[1],to[0],to[1]);
      bevel.addColorStop(0,'#193628');bevel.addColorStop(.25,'#254b37');bevel.addColorStop(.7,'#4f8761');bevel.addColorStop(1,'#28563f');
      polygon([xy(start,0),xy(end,0),xy(outsideEnd,depth),xy(outsideStart,depth)]);
      bg.fillStyle=bevel;bg.fill();bg.strokeStyle='#203a2c';bg.lineWidth=1;bg.stroke();
      const a=xy(start+1,.7),b=xy(end-1,.7);
      bg.beginPath();bg.moveTo(a[0],a[1]);bg.lineTo(b[0],b[1]);bg.strokeStyle='#98b79476';bg.lineWidth=1.1;bg.stroke();
      const jawStart=xy(start,0),jawStartOut=xy(outsideStart,depth);
      const jawEnd=xy(end,0),jawEndOut=xy(outsideEnd,depth);
      bg.beginPath();bg.moveTo(jawStart[0],jawStart[1]);bg.lineTo(jawStartOut[0],jawStartOut[1]);
      bg.moveTo(jawEnd[0],jawEnd[1]);bg.lineTo(jawEndOut[0],jawEndOut[1]);bg.strokeStyle='#152f24';bg.lineWidth=2.2;bg.stroke();
    }
    for(const far of [false,true]){
      cushion(false,far,cornerGap,W-cornerGap);
      cushion(true,far,cornerGap,H/2-sideGap);
      cushion(true,far,H/2+sideGap,H-cornerGap);
    }

    bg.save();rounded(bg,1-rail,1-rail,TW-2,TH-2,17);bg.clip();
    for (const p of pockets) {
      const ox=p.x<W/2?-1:1;
      const oy=p.y<H*.1?-1:p.y>H*.9?1:0;
      const norm=Math.hypot(ox,oy)||1,dx=ox/norm,dy=oy/norm;
      // Subtle leather/wood at the rear, with no raised decorative circle on felt.
      const seat=bg.createLinearGradient(p.x-dx*p.r,p.y-dy*p.r,p.x+dx*p.r,p.y+dy*p.r);
      seat.addColorStop(0,'#20362a');seat.addColorStop(.46,'#2d251b');seat.addColorStop(1,'#65452e');
      circle(bg,p.x,p.y,p.r+2.1);bg.fillStyle=seat;bg.fill();
      const hole=bg.createRadialGradient(p.x+dx*p.r*.32,p.y+dy*p.r*.32,1,p.x,p.y,p.r);
      hole.addColorStop(0,'#040705');hole.addColorStop(.53,'#080b08');hole.addColorStop(.83,'#10150f');hole.addColorStop(1,'#292b20');
      circle(bg,p.x,p.y,p.r);bg.fillStyle=hole;bg.fill();
      const outward=Math.atan2(dy,dx);
      bg.beginPath();bg.arc(p.x,p.y,p.r+1.1,outward-Math.PI*.50,outward+Math.PI*.50);
      bg.strokeStyle='#aa80574d';bg.lineWidth=1;bg.stroke();
      bg.beginPath();bg.arc(p.x,p.y,p.r-1.8,outward+Math.PI*.5,outward+Math.PI*1.5);
      bg.strokeStyle='#030805be';bg.lineWidth=2.8;bg.stroke();
    }
    bg.restore();
    bg.restore();
    function diamond(x,y) {
      bg.beginPath();bg.moveTo(x,y-3.5);bg.lineTo(x+3,y);bg.lineTo(x,y+3.5);bg.lineTo(x-3,y);bg.closePath();bg.fillStyle='#e3cf9a';bg.fill();
    }
    for (const x of [W*.25,W*.5,W*.75]) {diamond(rail+x,11);diamond(rail+x,TH-11);}
    for (const y of [H*.125,H*.25,H*.375,H*.625,H*.75,H*.875]) {diamond(11,rail+y);diamond(TW-11,rail+y);}
    bg.restore();
  }
  drawStatic();
  const colors=['#f7f3e8','#e9bd41','#4b80cc','#c74644','#8f65c6','#ed8738','#3aaf82','#98424c','#222223','#e3b93c'];
  function cueBall() {return state.balls.find(b => b.id===0 && !b.pocketed);}
  function aimGuide(cue) {
    const ux=Math.cos(angle),uy=Math.sin(angle);
    let length=Infinity;
    if(ux>1e-7)length=Math.min(length,(W-R-cue.x)/ux);
    if(ux< -1e-7)length=Math.min(length,(R-cue.x)/ux);
    if(uy>1e-7)length=Math.min(length,(H-R-cue.y)/uy);
    if(uy< -1e-7)length=Math.min(length,(R-cue.y)/uy);
    let hit=false;
    for(const b of state.balls){
      if(b.id===0||b.pocketed)continue;
      const dx=b.x-cue.x,dy=b.y-cue.y,dot=dx*ux+dy*uy;
      const off=dx*dx+dy*dy-dot*dot;
      if(dot<=0 || off>=4*R*R)continue;
      const d=dot-Math.sqrt(4*R*R-off);
      if(d>=0&&d<length){length=d;hit=true;}
    }
    for(const p of pockets){
      const dx=p.x-cue.x,dy=p.y-cue.y,dot=dx*ux+dy*uy;
      const off=dx*dx+dy*dy-dot*dot;
      const captureR=p.captureR??p.r;
      if(dot<=0||off>=captureR*captureR)continue;
      const d=dot-Math.sqrt(captureR*captureR-off);
      if(d>=0&&d<length){length=d;hit=false;}
    }
    return {x:cue.x+ux*Math.max(0,length),y:cue.y+uy*Math.max(0,length),ux,uy,hit};
  }
  function draw() {
    if (!shown || disposed) return;
    ctx.setTransform(ratio,0,0,ratio,0,0);
    ctx.drawImage(backdrop,0,0,CW,CH);
    ctx.save();ctx.translate(pad,pad);
    const cue=cueBall();
    if(cue && canAim()){
      const g=aimGuide(cue);
      ctx.save();ctx.beginPath();ctx.rect(0,0,W,H);ctx.clip();
      ctx.strokeStyle='#e7eaccb0';ctx.lineWidth=1.6;ctx.setLineDash([4,5]);
      ctx.beginPath();ctx.moveTo(cue.x+g.ux*R,cue.y+g.uy*R);ctx.lineTo(g.x,g.y);ctx.stroke();ctx.setLineDash([]);
      if(g.hit){circle(ctx,g.x,g.y,R);ctx.strokeStyle='#e8eacc91';ctx.lineWidth=1.2;ctx.stroke();}
      ctx.restore();
      ctx.save();
      const tip=R+8+power*17;
      const x1=cue.x-g.ux*tip,y1=cue.y-g.uy*tip,x2=cue.x-g.ux*(tip+103),y2=cue.y-g.uy*(tip+103);
      ctx.strokeStyle='#1d201b66';ctx.lineWidth=6;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(x1+2,y1+2);ctx.lineTo(x2+2,y2+2);ctx.stroke();
      const stick=ctx.createLinearGradient(x1,y1,x2,y2);stick.addColorStop(0,'#e7d7ac');stick.addColorStop(.38,'#c9a36c');stick.addColorStop(.75,'#795039');stick.addColorStop(1,'#332720');
      ctx.strokeStyle=stick;ctx.lineWidth=4.6;ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();
      ctx.strokeStyle='#ebebc6';ctx.lineWidth=3.8;ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x1-g.ux*7,y1-g.uy*7);ctx.stroke();
      ctx.restore();
    }
    for(const b of state.balls) {
      if(b.pocketed)continue;
      const x=b.x,y=b.y;
      ctx.fillStyle='#12231c69';ctx.beginPath();ctx.ellipse(x+2.1,y+2.8,R+1,R*.9,0,0,Math.PI*2);ctx.fill();
      const color=colors[b.id]||'#e4c169';
      const ballGrad=ctx.createRadialGradient(x-R*.33,y-R*.36,1,x,y,R);
      ballGrad.addColorStop(0,b.id===8?'#89868a':'#fff1d5');ballGrad.addColorStop(.33,color);ballGrad.addColorStop(.80,color);ballGrad.addColorStop(1,'#292324');
      circle(ctx,x,y,R);ctx.fillStyle=ballGrad;ctx.fill();ctx.strokeStyle='#1d221d7a';ctx.lineWidth=.6;ctx.stroke();
      if(b.id===9){
        ctx.save();circle(ctx,x,y,R-.5);ctx.clip();ctx.fillStyle='#f5f0d8';ctx.fillRect(x-R,y-R,R*2,R*.51);ctx.fillRect(x-R,y+R*.5,R*2,R*.51);ctx.restore();
      }
      if(b.id!==0){
        circle(ctx,x,y,R*.44);ctx.fillStyle='#f9f0dc';ctx.fill();
        ctx.fillStyle='#252321';ctx.font='700 7.5px Arial';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(String(b.id),x,y+.3);
      }
      circle(ctx,x-R*.38,y-R*.40,R*.17);ctx.fillStyle='#fff9e5a0';ctx.fill();
    }
    ctx.restore();
  }
  function anchor() {
    if(disposed||!host.isConnected)return;
    const width=host.clientWidth,height=host.clientHeight;
    if(width<1||height<1)return;
    ui.style.left='0px';ui.style.top='0px';
    ui.style.width=width+'px';ui.style.height=height+'px';
    const origin=ui.getBoundingClientRect(),target=host.getBoundingClientRect();
    const sx=origin.width/width,sy=origin.height/height;
    if(sx>0&&sy>0){ui.style.left=((target.left-origin.left)/sx)+'px';ui.style.top=((target.top-origin.top)/sy)+'px';}
  }
  function resizeBoard() {
    if (!shown || disposed) return;
    const w=boardWrap.clientWidth,h=boardWrap.clientHeight;
    if(w<1||h<1)return;
    const dw=Math.min(w,h*CW/CH);
    canvas.style.width=dw+'px';canvas.style.height=(dw*CH/CW)+'px';
    draw();
  }
  function onlineMatch(){return networkView?.match?.id===matchId?networkView.match:null;}
  function onlineBusy(){const m=onlineMatch();return !!m&&Date.now()+serverOffset<m.busyUntil;}
  function canAim(){
    if(state.moving||state.winner!==null||locked(app.screen))return false;
    return !online||(online.transport.canInvite!==false&&!sending&&!leaving&&onlineMatch()?.status==='active'&&networkView.slot===state.turn&&!onlineBusy());
  }
  function stopPlayback(){
    if(frame)cancelAnimationFrame(frame);frame=0;last=0;
    if(replay){state=copyState(replay.final);replay=null;}
  }
  function scheduleBusy(){
    if(busyTimer)window.clearTimeout(busyTimer);busyTimer=0;
    if(onlineBusy())busyTimer=window.setTimeout(()=>{busyTimer=0;update();},Math.min(20000,Math.max(20,onlineMatch().busyUntil-Date.now()-serverOffset+25)));
  }
  function sync(view){
    if(!online||disposed)return;
    if(!view){networkView=null;stopPlayback();update();scheduleBusy();return;}
    if(view.match?.id===matchId&&view.match.rev<seenRev)return;
    if(Number.isFinite(view.serverNow)&&view.serverNow>=serverSample&&view.serverNow!==serverSample){serverSample=view.serverNow;serverOffset=serverSample-Date.now();}
    networkView=view;
    const m=onlineMatch();
    if(!m){
      stopPlayback();update();return;
    }
    if(m.status==='closed'){
      if(leaving){dispose(shown);return;}
      stopPlayback();state=copyState(m.state);seenRev=m.rev;update();scheduleBusy();return;
    }
    if(m.rev>seenRev){
      const incremental=m.rev===seenRev+1,shot=m.lastShot;
      stopPlayback();onlineError='';seenRev=m.rev;
      const elapsed=shot?Math.max(0,(Date.now()+serverOffset-shot.startedAt)/1000):0;
      if(shown&&!document.hidden&&incremental&&shot?.rev===m.rev&&shot.startState&&elapsed*1000<shot.durationMs){
        state=copyState(shot.startState);
        if(engine.shoot(state,shot.angle,shot.power)){
          let left=elapsed;
          while(left>0&&state.moving){const dt=Math.min(.1,left);engine.step(state,dt);left-=dt;}
          if(state.moving){replay={final:m.state,endAt:m.busyUntil};last=0;frame=requestAnimationFrame(animate);}
          else state=copyState(m.state);
        }else state=copyState(m.state);
      }else state=copyState(m.state);
    }else if(!replay&&!state.moving&&m.rev===seenRev)state=copyState(m.state);
    update();scheduleBusy();
  }
  function netText(text){
    if(!online)return text;
    return text.replace(/Игрок ([12])/g,(_,n)=>Number(n)-1===slot?'Вы':peerLabel());
  }
  function update() {
    const winning=state.winner!==null;
    scores.forEach(({node,val,name,i})=>{
      if(online&&i!==slot&&name.textContent!==peerLabel()){name.textContent=peerLabel();name.title=opponentName;}
      const active=String((winning?state.winner:state.turn)===i), value=String(state.scores[i]||0);
      if(node.dataset.active!==active)node.dataset.active=active;
      if(val.textContent!==value)val.textContent=value;
    });
    const m=onlineMatch();
    const ended=online&&(!m||m.status==='closed');
    const text=ended?'Онлайн-партия завершена':winning&&online?(state.winner===slot?'Вы победили!':'Победа: '+peerLabel()):netText(state.message || (online?(state.turn===slot?'Ваш ход':'Ход: '+peerLabel()):'Ход игрока '+(state.turn+1)));
    if(status.textContent!==text)status.textContent=text;
    const scoreText=(state.scores[scoreOrder[0]]||0)+':'+(state.scores[scoreOrder[1]]||0)+(state.moving?' · удар':ended?' · конец':'');if(pillScore.textContent!==scoreText)pillScore.textContent=scoreText;
    if(online){
      const detail=leaving?'Ждём подтверждения выхода…':onlineError||online.transport.getError?.()||(ended?'Матч закрыт':winning?'Новая партия — через приглашение':sending?'Отправляем удар…':state.moving?'Удар выполняется…':onlineBusy()?'Синхронизация удара…':state.turn===slot?'Ваш ход':'Ход: '+peerLabel());
      if(netNote.textContent!==detail)netNote.textContent=detail;
    }
    strike.disabled=!canAim();
    const strikeText=ended?'Матч завершён':winning?'Партия сыграна':state.moving||sending?'Удар…':online&&!canAim()?'Ожидание':'Удар';if(strike.textContent!==strikeText)strike.textContent=strikeText;
    slider.disabled=!canAim();
    powerOutput.textContent=Math.round(power*100)+'%';
    if(shown)draw();
  }
  function animate(now) {
    frame=0;
    if(disposed)return;
    if(!host.isConnected || app.isAlive===false){dispose(false);return;}
    const dt=last?Math.min(.1,Math.max(0,(now-last)/1000)):1/60;last=now;
    engine.step(state,dt);
    if(online&&replay&&(!state.moving||Date.now()+serverOffset>=replay.endAt)){stopPlayback();}
    update();
    if(state.moving)frame=requestAnimationFrame(animate);else last=0;
  }
  async function shoot() {
    if(!shown || request || locked(app.screen)||!canAim())return;
    if(online){
      const m=onlineMatch();if(!m)return;
      sending=true;onlineError='';update();
      try{const view=await online.transport.shoot(m.id,m.rev,angle,power);if(!disposed)sync(view);}
      catch(error){if(!disposed)onlineError=String(error?.message||error||'Не удалось выполнить удар');}
      finally{if(!disposed){sending=false;update();scheduleBusy();}}
      return;
    }
    if(engine.shoot(state,angle,power)){
      last=0;update();if(!frame)frame=requestAnimationFrame(animate);
    }
  }
  function gripPoint(ev) {
    const cue=cueBall();
    const rect=canvas.getBoundingClientRect();
    if(!cue||!rect.width||!rect.height)return null;
    const x=(ev.clientX-rect.left)*CW/rect.width-pad;
    const y=(ev.clientY-rect.top)*CH/rect.height-pad;
    const dx=x-cue.x,dy=y-cue.y,distance=Math.hypot(dx,dy);
    if(distance<R*1.55)return null;
    // The finger controls the rear of the cue, so the ball travels away from it.
    return {dx,dy,distance,shotAngle:Math.atan2(-dy,-dx)};
  }
  function aim(ev,begin=false) {
    if(!canAim()||request)return;
    const point=gripPoint(ev);if(!point)return;
    if(begin){
      const ux=Math.cos(angle),uy=Math.sin(angle);
      const back=-(point.dx*ux+point.dy*uy);
      const across=Math.abs(point.dx*uy-point.dy*ux);
      const tip=R+8+power*17;
      // A grab on the visible shaft should preserve the cue's current angle.
      gripOffset=back>=tip-12&&back<=tip+115&&across<=14
        ? Math.atan2(Math.sin(angle-point.shotAngle),Math.cos(angle-point.shotAngle))
        : 0;
    }
    angle=point.shotAngle+gripOffset;draw();
  }
  canvas.addEventListener('pointerdown',ev=>{
    if(pointer!==null||ev.button!==0||!canAim()||request)return;
    ev.preventDefault();
    pointer=ev.pointerId;gripOffset=0;try{canvas.setPointerCapture(pointer);}catch{}
    aim(ev,true);
  });
  canvas.addEventListener('pointermove',ev=>{if(pointer===ev.pointerId)aim(ev);});
  const endPointer=ev=>{
    if(pointer!==ev.pointerId)return;
    if(ev.type==='pointerup')aim(ev);
    pointer=null;gripOffset=0;
    try{if(canvas.hasPointerCapture(ev.pointerId))canvas.releasePointerCapture(ev.pointerId);}catch{}
  };
  canvas.addEventListener('pointerup',endPointer);
  canvas.addEventListener('pointercancel',endPointer);
  canvas.addEventListener('lostpointercapture',endPointer);
  slider.addEventListener('input',()=>{power=Number(slider.value)/100;update();});
  strike.onclick=shoot;
  function focus(el) {try{el?.focus({preventScroll:true});}catch{}}
  function opened() {
    if(disposed||suppressed||locked(app.screen))return;
    if(shown){focus(minimizeBtn);return;}
    roomLocked=false;shown=true;request='';confirm.hidden=true;overlay.hidden=false;pill.hidden=true;
    returnFocus=document.activeElement instanceof HTMLElement?document.activeElement:null;
    host.appendChild(ui);anchor();resizeBoard();if(online)sync(online.transport.getView()??networkView);update();focus(minimizeBtn);
  }
  function minimized(restore=false) {
    if(disposed)return;
    shown=false;request='';confirm.hidden=true;overlay.hidden=true;pill.hidden=roomLocked||suppressed;if(online){stopPlayback();update();}
    if(pointer!==null){try{if(canvas.hasPointerCapture(pointer))canvas.releasePointerCapture(pointer);}catch{}pointer=null;gripOffset=0;}
    if(restore)focus(pill.hidden?returnFocus:pill);
  }
  function ask(kind) {
    if(!shown)return;
    if(leaving){if(leaveWait.delayed()) minimized(true);return;}
    request=kind;confirm.hidden=false;
    confirmTitle.textContent=kind==='close'?'Закрыть бильярд?':'Начать партию заново?';
    confirmBody.textContent=online?(onlineMatch()?.status==='finished'?'Результат останется доступен сопернику.':'Вы покинете онлайн-партию. Соперник увидит, что матч завершён.'):'Текущий счёт и положение шаров будут сброшены.';
    accept.textContent=kind==='close'?'Закрыть':'Начать заново';
    focus(cancel);
  }
  function dismiss() {
    if(leaving)return;
    const old=request;request='';confirm.hidden=true;
    focus(old==='close'?closeBtn:restart);
  }
  minimizeBtn.onclick=()=>minimized(true);
  closeBtn.onclick=()=>ask('close');restart.onclick=()=>ask('restart');
  cancel.onclick=dismiss;
  accept.onclick=async()=>{
    if(leaving)return;
    if(request==='close'){
      const m=onlineMatch();
      if(online&&m?.status==='finished'){dismissBafiaResult(app,m.id,networkView.slot);dispose(shown);return;}
      if(online&&m&&m.status!=='closed'){
        leaveWait.start();
        leaving=true;accept.disabled=true;cancel.disabled=true;confirmBody.textContent='Завершаем матч…';update();
        try{const next=await online.transport.leave(m.id);if(!disposed)sync(next);}
        catch(error){if(!disposed){leaveWait.clear();if(!shown)onlineError=String(error?.message||error);confirmBody.textContent=String(error?.message||error||'Не удалось завершить матч');leaving=false;accept.disabled=false;cancel.disabled=false;update();}return;}
        leaving=false;
      }
      dispose(shown);return;
    }
    if(request==='restart'&&!online){
      if(frame)cancelAnimationFrame(frame);frame=0;last=0;
      state=engine.create();angle=-Math.PI/2;power=.72;slider.value='72';
      dismiss();update();resizeBoard();
    }
  };
  help.onclick=()=>{
    rules.hidden=!rules.hidden;help.setAttribute('aria-expanded',String(!rules.hidden));
    resizeBoard();if(!rules.hidden)main.scrollTop=main.scrollHeight;
  };
  pill.onclick=opened;
  const keydown=ev=>{
    if(disposed||!shown||!overlay.contains(ev.target))return;
    if(ev.key==='Escape'){
      ev.preventDefault();ev.stopPropagation();if(request)dismiss();else minimized(true);return;
    }
    if(ev.key==='Tab'){
      const scope=request?confirmCard:panel;
      const items=Array.from(scope.querySelectorAll('button:not([disabled]),input:not([disabled]),canvas[tabindex]')).filter(node=>!node.closest('[hidden]'));
      if(!items.length)return;
      const i=items.indexOf(document.activeElement);
      if(ev.shiftKey&&i<=0){ev.preventDefault();ev.stopPropagation();focus(items[items.length-1]);}
      else if(!ev.shiftKey&&(i<0||i===items.length-1)){ev.preventDefault();ev.stopPropagation();focus(items[0]);}
      return;
    }
    if(ev.target===canvas&&!request&&canAim()&&(ev.key==='ArrowLeft'||ev.key==='ArrowRight')){
      ev.preventDefault();ev.stopPropagation();angle+=(ev.key==='ArrowRight'?1:-1)*Math.PI/(ev.shiftKey?360:90);draw();
    }
  };
  document.addEventListener('keydown',keydown,true);
  const observer=typeof ResizeObserver==='function'?new ResizeObserver(entries=>{if(entries.some(e=>e.target===host))anchor();resizeBoard();}):null;
  observer?.observe(host);observer?.observe(boardWrap);
  const resizeWindow=()=>{anchor();resizeBoard();};
  window.addEventListener('resize',resizeWindow);
  const onAppClose=()=>dispose(false);
  app.closeSignal?.addEventListener('abort',onAppClose,{once:true});
  const screenHandle=app.on('screenChange',next=>{
    if(disposed)return;
    roomLocked=locked(next);
    if(shown)minimized(false);
    pill.hidden=roomLocked||suppressed;
  });
  const checkHost=window.setInterval(()=>{
    if(!host.isConnected||app.isAlive===false){dispose(false);return;}
    const nowLocked=locked(app.screen);
    if(nowLocked!==roomLocked){
      roomLocked=nowLocked;if(nowLocked&&shown)minimized(false);
      pill.hidden=roomLocked||suppressed||shown;
    }
  },200);
  const onVisibility=()=>{
    if(!online||disposed)return;
    if(document.hidden){stopPlayback();update();}
    else void online.transport.pollNow().catch(()=>{});
  };
  if(online)document.addEventListener('visibilitychange',onVisibility);
  function suppress(value){
    suppressed=value;
    if(value&&shown)minimized(false);
    pill.hidden=roomLocked||suppressed||shown;
  }
  function dispose(restore) {
    if(disposed)return;
    disposed=true;shown=false;
    leaveWait.clear();
    if(frame)cancelAnimationFrame(frame);frame=0;
    observer?.disconnect();window.removeEventListener('resize',resizeWindow);
    document.removeEventListener('keydown',keydown,true);
    app.closeSignal?.removeEventListener('abort',onAppClose);screenHandle?.remove();window.clearInterval(checkHost);
    if(busyTimer)window.clearTimeout(busyTimer);
    if(online)document.removeEventListener('visibilitychange',onVisibility);
    ui.remove();if(games[mode]===session)delete games[mode];
    if(online)games.local?.suppress(false);
    if(restore&&returnFocus?.isConnected)focus(returnFocus);
  }
  function setPeerName(value){const name=String(value??'').trim().slice(0,100);if(online&&name&&name!==opponentName){opponentName=name;update();}}
  const session={open:opened,sync,suppress,dispose,matchId,setPeerName,isActive:()=>online?onlineMatch()?.status==='active':true};
  games[mode]=session;opened();
  return session;
}
