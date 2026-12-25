'use strict';
const B=Bowling,$=id=>document.getElementById(id),canvas=$('canvas'),ctx=canvas.getContext('2d');
const params=new URLSearchParams(location.search),embedded=params.get('embed')==='1'&&parent!==window,onlineMode=embedded&&params.get('mode')==='online',channel='bafia-bowling-v1';
const post=(type,data={})=>parent.postMessage({channel,type,...data},location.origin);
let onlineMatch=null,onlineSlot=0,onlineVisible=false,onlineConnected=false,onlineSending=false,onlinePending=false,onlinePeer='Соперник',onlineSeen=-1,serverSample=0,sampledAt=0,onlinePendingBall=null,onlineLastBusy=false;
const serverTime=()=>serverSample+Math.max(0,performance.now()-sampledAt);
const onlineAllowed=()=>onlineMatch?.status==='active'&&onlineMatch.state.turn===onlineSlot&&onlineVisible&&onlineConnected&&!onlineSending&&!onlinePending&&serverTime()>=onlineMatch.busyUntil;
let position=0,gesture=null,keyboardAngle=0;
const canPlay=()=>!locked&&!finished&&(onlineMode?onlineAllowed():(mode!=='bot'||turn===0));
function localPoint(e){let r=canvas.getBoundingClientRect();return {x:(e.clientX-r.left)*W/r.width,y:(e.clientY-r.top)*H/r.height,t:e.timeStamp}}
function handBall(p,g){let rawY=(428-(p.y+g.offsetY))*19/346,y=B.clamp(rawY,0,B.HAND_MAX),scale=P(0,y).scale;return {x:B.clamp((p.x+g.offsetX-W/2)/scale,-.43,.43),y,r:.108,rawY}}
function cancelGesture(){if(gesture?.ball)position=gesture.ball.x;gesture=null;if(!simulation)draw()}
function pointerDown(e){
 if(!canPlay()||gesture||e.button!==0)return;
 let p=localPoint(e),q=P(position,0);
 if(Math.abs(p.x-q.x)>34||Math.abs(p.y-(q.y-9))>32)return;
 e.preventDefault();
 gesture={id:e.pointerId,anchor:p,points:[p],launch:false,ball:{x:position,y:0,r:.108},offsetX:q.x-p.x,offsetY:q.y-p.y};
 canvas.setPointerCapture(e.pointerId);draw()
}
function moveGesture(p){
 let g=gesture;if(!g)return;g.ball=handBall(p,g);
 if(!g.launch){let up=g.anchor.y-p.y;if(up>=12){g.launch=true;g.points=[g.anchor,p]}else if(Math.abs(p.x-g.anchor.x)>5){g.anchor=p;g.points=[p];position=g.ball.x}}
 else{let prior=g.points.at(-1);if(p.x!==prior.x||p.y!==prior.y||p.t!==prior.t)g.points.push(p);if(g.points.length>160)g.points.splice(1,1)}
}
function releaseBall(){
 let g=gesture;if(!g)return;gesture=null;
 if(canvas.hasPointerCapture(g.id))canvas.releasePointerCapture(g.id);
 position=g.ball.x;let s=g.launch?B.gestureShot(g.points,g.ball.x):null;
 if(s&&canPlay()){s.startY=g.ball.y;throwBall(s)}else draw()
}
function pointerMove(e){
 if(gesture?.id!==e.pointerId)return;e.preventDefault();let samples=e.getCoalescedEvents?.();for(let sample of samples?.length?samples:[e]){if(!gesture)break;moveGesture(localPoint(sample));if(gesture?.launch&&gesture.ball.rawY>=B.HAND_MAX){releaseBall();break}}
 if(!simulation)draw()
}
function pointerUp(e){if(gesture?.id!==e.pointerId)return;e.preventDefault();moveGesture(localPoint(e));releaseBall()}
let maxFrames=5,mode='bot',players,turn=0,frame=0,standing,simulation=null,locked=false,finished=false,timer=0,epoch=0,raf=0;
const W=440,H=465;
function P(x,y){let t=Math.max(0,Math.min(1.08,y/19)),scale=292-147*t;return {x:W/2+x*scale,y:428-346*t,scale}}
function poly(points,fill,stroke){ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();if(fill){ctx.fillStyle=fill;ctx.fill()}if(stroke){ctx.strokeStyle=stroke;ctx.stroke()}}
function pathWorld(points,fill,stroke){poly(points.map(([x,y])=>{let p=P(x,y);return[p.x,p.y]}),fill,stroke)}
function ellipse(x,y,rx,ry,fill){ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);ctx.fillStyle=fill;ctx.fill()}
const backdrop=document.createElement('canvas');backdrop.width=W;backdrop.height=H;
function drawBackdrop(){let g=ctx.createLinearGradient(0,0,0,H);g.addColorStop(0,'#26161d');g.addColorStop(.5,'#49353a');g.addColorStop(1,'#21191c');ctx.fillStyle=g;ctx.fillRect(0,0,W,H);for(let i=0;i<7;i++){let x=i*73;ctx.fillStyle=i%2?'#332429':'#413035';ctx.fillRect(x,0,70,65);ctx.strokeStyle='#6b4847';ctx.strokeRect(x+1,2,68,61)}ctx.fillStyle='#1a1519';ctx.fillRect(0,0,W,59);ctx.fillStyle='#503039';ctx.fillRect(0,51,W,7);ctx.font='700 11px system-ui';ctx.textAlign='center';ctx.fillStyle='#bd9e78';ctx.fillText('B A F I A   •   B O W L I N G',220,29);
pathWorld([[-.85,0],[-.85,19.6],[.85,19.6],[.85,0]],'#110f12','#826044');
for(let side of [-1,1]){let x=side*.53,ex=side*.70;let gradient=ctx.createLinearGradient(P(x,0).x,0,P(ex,0).x,0);gradient.addColorStop(0,'#2e2220');gradient.addColorStop(.5,'#0d0e12');gradient.addColorStop(1,'#594334');pathWorld([[x,0],[x,19.3],[ex,19.3],[ex,0]],gradient,'#3a291d');pathWorld([[ex,0],[ex,19.3],[side*.76,19.3],[side*.76,0]],'#765035','#9d7149')}
for(let i=0;i<23;i++){let x=-.53+i*1.06/23,n=x+1.06/23,colors=['#b87c43','#c48b4f','#d19658','#b47a42','#c68d56','#d2a165'];let grad=ctx.createLinearGradient(0,78,0,430);grad.addColorStop(0,'#8a603e');grad.addColorStop(.36,colors[i%6]);grad.addColorStop(1,['#d6a86c','#cf9657','#d7a061','#c28b4f'][i%4]);pathWorld([[x,0],[x,19.3],[n,19.3],[n,0]],grad,'#9c693333')}
for(let i=0;i<23;i++){let x=-.53+i*1.06/23;for(let j=0;j<5;j++){let y=(j*4.0+(i*1.31)%4);if(y>19.2)continue;let a=P(x,y),b=P(x+.046,y);ctx.strokeStyle='#72451a66';ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke()}}
let gloss=ctx.createLinearGradient(0,100,0,430);gloss.addColorStop(0,'#fff4b81a');gloss.addColorStop(.5,'#fff0be05');gloss.addColorStop(1,'#fff2c72a');pathWorld([[-.53,0],[-.53,19.3],[.53,19.3],[.53,0]],gloss);
pathWorld([[-.53,19],[-.53,19.7],[.53,19.7],[.53,19]],'#20191b');
for(let i=-3;i<=3;i++){let x=i*.105,p=P(x,4.2+Math.abs(i)*.24);poly([[p.x,p.y-8],[p.x-4,p.y+3],[p.x+4,p.y+3]],'#6c432c88')}
for(let pin of B.rack()){let p=P(pin.x,pin.y);ellipse(p.x,p.y,3.5,1.2,'#754a3577')}
let a=P(-.53,.16),b=P(.53,.16);ctx.strokeStyle='#b04b3f';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();ctx.lineWidth=1;
ctx.fillStyle='#19161b';ctx.fillRect(0,444,W,21);ctx.fillStyle='#886146';ctx.fillRect(0,443,W,2);
backdrop.getContext('2d').drawImage(canvas,0,0);
}
function pinDraw(p){let q=P(p.x,p.y),s=q.scale/145;ctx.save();ctx.translate(q.x,q.y);ellipse(2,2,7*s,2.5*s,'#25181366');if(p.down){ctx.rotate(p.rot+Math.PI/2);ctx.translate(0,3*s);ctx.scale(1,.56)}let gr=ctx.createLinearGradient(-6*s,0,6*s,0);gr.addColorStop(0,'#aa9b8a');gr.addColorStop(.35,'#fff9e8');gr.addColorStop(.75,'#efdfcb');gr.addColorStop(1,'#b9a58e');ctx.beginPath();ctx.moveTo(-3.8*s,0);ctx.bezierCurveTo(-8*s,-5*s,-7*s,-12*s,-3*s,-17*s);ctx.bezierCurveTo(-1.5*s,-20*s,-4*s,-24*s,-3.5*s,-27*s);ctx.bezierCurveTo(-3*s,-32*s,3*s,-32*s,3.5*s,-27*s);ctx.bezierCurveTo(4*s,-24*s,1.5*s,-20*s,3*s,-17*s);ctx.bezierCurveTo(7*s,-12*s,8*s,-5*s,3.8*s,0);ctx.closePath();ctx.fillStyle=gr;ctx.fill();ctx.fillStyle='#ae3f45';ctx.fillRect(-3*s,-23.6*s,6*s,2*s);ctx.fillRect(-3*s,-20.5*s,6*s,1.6*s);ctx.restore()}
function ballDraw(b){if(b.y>19.9)return;let q=P(b.x,b.y),r=b.r*q.scale*.69;ellipse(q.x+3,q.y+5,r*1.15,r*.42,'#1d12197a');let g=ctx.createRadialGradient(q.x-r*.35,q.y-r*.5,1,q.x,q.y,r);g.addColorStop(0,'#e591a1');g.addColorStop(.42,'#a44364');g.addColorStop(.8,'#562b50');g.addColorStop(1,'#2a203f');ellipse(q.x,q.y-r*.38,r,r,g);ctx.save();ctx.translate(q.x,q.y-r*.38);ctx.rotate(b.y*2.5);for(let [x,y] of [[-.22,-.30],[.16,-.27],[0,.15]])ellipse(x*r,y*r,r*.095,r*.1,'#22182a');ctx.restore()}
function drawReleaseLine(){
 let a=P(-.53,B.HAND_MAX),b=P(.53,B.HAND_MAX);
 ctx.save();ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);
 ctx.lineWidth=4;ctx.strokeStyle='#673d2b80';ctx.stroke();
 ctx.lineWidth=2;ctx.setLineDash([7,5]);ctx.strokeStyle='#fff0bb';ctx.stroke();ctx.setLineDash([]);
 ctx.fillStyle='#34231fdd';ctx.font='700 9px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillRect(176,a.y-15,88,11);ctx.fillStyle='#f5d9a7';ctx.fillText('ЛИНИЯ БРОСКА',220,a.y-9.5);ctx.restore();
}
function draw(){ctx.drawImage(backdrop,0,0);drawReleaseLine();let pins=simulation?simulation.pins:standing||[];[...pins].sort((a,b)=>b.y-a.y).forEach(pinDraw);let held=gesture?.ball;let b=simulation?simulation.ball:held||onlinePendingBall||{x:position,y:0,r:.108};if(!simulation&&canPlay()&&!held){let p=P(position,0);ctx.strokeStyle='#f5d7a076';ctx.lineWidth=1.4;ctx.beginPath();ctx.ellipse(p.x,p.y-11,24,17,0,0,Math.PI*2);ctx.stroke();ctx.lineWidth=1}ballDraw(b);}
function mark(f){if(!f.length)return '·';if(f[0]===10)return 'X'+(f.length>1?' '+f.slice(1).map(n=>n===10?'X':n===0?'–':n).join(' '):'');return f.map((n,i)=>i===1&&f[0]+n===10?'/':n===0?'–':n===10?'X':n).join(' ')}
function refresh(){players.forEach((p,i)=>{$('s'+i).textContent=B.score(p,maxFrames).total; $('p'+i).classList.toggle('active',!finished&&turn===i);$('f'+i).replaceChildren(...Array.from({length:maxFrames},(_,j)=>{let x=document.createElement('i');x.textContent=mark(p[j]||[]);x.className=p[j]?.length?'filled':'';x.title='Фрейм '+(j+1);return x}))});$('opponent').textContent=onlineMode?onlinePeer:mode==='bot'?'БОТ':'ИГРОК 2';$('p0').querySelector('span').textContent=onlineMode||mode==='bot'?'ВЫ':'ИГРОК 1';$('mode').textContent=(onlineMode?'Онлайн':mode==='bot'?'Против бота':'На двоих')+' · '+maxFrames+' фреймов';$('frame').textContent='Фрейм '+Math.min(frame+1,maxFrames)+' / '+maxFrames;$('pins').textContent=(simulation&&simulation.done?standing.length-B.result(simulation).length:standing.length)+' КЕГЛЕЙ';$('turn').textContent=finished?'Партия завершена':(onlineMode?(turn===0?'Ваш ход':'Ход соперника'):mode==='bot'?(turn===0?'Ваш ход':'Ход бота'):'Ход игрока '+(turn+1))+(locked?' · бросок': ' · бросок '+((players[turn][frame]?.length||0)+1));$('gestureTitle').textContent=finished?'Партия завершена':locked?'Шар в движении…':canPlay()?'Возьми шар и толкни вверх':'Ход соперника';$('gestureHint').textContent=finished?'Нажми ↻, чтобы начать заново.':locked?'Кегли покажут результат.':canPlay()?'Отпусти шар раньше или доведи до пунктирной линии броска.':'Подожди, пока соперник завершит бросок.';if(onlineMode){if(!onlineMatch||!onlineConnected){$('gestureTitle').textContent='Подключение…';$('gestureHint').textContent='Состояние матча сохранено.';}else if(onlinePending){$('gestureTitle').textContent='Подтверждаем бросок…';$('gestureHint').textContent='Шар продолжит движение после подтверждения.';}else if(finished){$('gestureHint').textContent='Матч завершён. Можешь закрыть игру.';}}canvas.classList.toggle('ready',canPlay())}
function show(text){$('result').textContent=text;$('result').classList.add('show')}
function hide(){$('result').classList.remove('show')}
function later(fn,ms){clearTimeout(timer);let e=epoch;timer=setTimeout(()=>{if(e===epoch)fn()},ms)}
function newGame(){epoch++;cancelAnimationFrame(raf);clearTimeout(timer);players=[[],[]];turn=0;frame=0;standing=B.rack();simulation=null;locked=false;finished=false;hide();position=0;gesture=null;keyboardAngle=0;refresh();draw()}
function finish(){finished=true;locked=false;let a=B.score(players[0],maxFrames).total,b=B.score(players[1],maxFrames).total;refresh();show(a===b?'НИЧЬЯ':mode==='bot'?(a>b?'ПОБЕДА!':'БОТ ПОБЕДИЛ'):'ПОБЕДИЛ ИГРОК '+(a>b?1:2));draw()}
function nextTurn(){hide();simulation=null;if(turn===0)turn=1;else{turn=0;frame++}if(frame>=maxFrames){finish();return}standing=B.rack();locked=false;refresh();draw();maybeBot()}
function settle(){let fallen=B.result(simulation),f=players[turn][frame]||(players[turn][frame]=[]);f.push(fallen.length);let last=frame===maxFrames-1,complete=B.frameDone(f,last);let strike=fallen.length===10,spare=!strike&&standing.length>0&&fallen.length===standing.length;show(strike?'STRIKE!':spare?'SPARE!':fallen.length?fallen.length+' КЕГЛЕЙ':'МИМО');refresh();later(()=>{simulation=null;hide();if(complete){nextTurn();return}standing=B.nextRack(f,last,standing,fallen);locked=false;refresh();draw();maybeBot()},1200)}
function throwBall(s){if(onlineMode){if(!canPlay())return;let shot={...s,startY:s.startY??0};if(!B.validShot(shot))return;onlinePending=true;onlinePendingBall={x:shot.position,y:shot.startY,r:.108};refresh();draw();post('throw',{rev:onlineMatch.rev,shot});return}if(locked||finished)return;locked=true;hide();simulation=B.world(standing,s);refresh();let last=performance.now(),carry=0,e=epoch;function tick(now){if(e!==epoch)return;carry+=Math.min(.1,(now-last)/1000)*1.25;last=now;while(carry>=B.STEP&&!simulation.done){B.step(simulation);carry-=B.STEP}draw();if(simulation.done)settle();else raf=requestAnimationFrame(tick)}raf=requestAnimationFrame(tick)}
function maybeBot(){if(mode!=='bot'||turn!==1||finished)return;later(()=>{let target=standing.reduce((s,p)=>s+p.x,0)/Math.max(standing.length,1),x=(Math.random()-.5)*.45,angle=Math.atan2(target-x,B.HEAD)*180/Math.PI+(Math.random()-.5)*1.1;throwBall({position:x,angle:B.clamp(angle,-4,4),spin:(Math.random()-.5)*.25,power:.72+Math.random()*.22})},680)}
function modal(title,html){$('modalTitle').textContent=title;$('modalBody').innerHTML=html;$('modal').showModal()}
function settings(){if(onlineMode||locked)return;modal('Новая партия','<p>Выберите формат. Текущий счёт будет сброшен.</p><div class="choices"><button type="button" data-mode="bot" data-frames="5">Против бота · 5 фреймов</button><button type="button" data-mode="bot" data-frames="10">Против бота · 10 фреймов</button><button type="button" data-mode="local" data-frames="5">Два игрока · 5 фреймов</button><button type="button" data-mode="local" data-frames="10">Два игрока · 10 фреймов</button></div>');$('modalBody').querySelectorAll('button').forEach(b=>b.onclick=()=>{mode=b.dataset.mode;maxFrames=+b.dataset.frames;$('modal').close();newGame()})}
canvas.addEventListener('pointerdown',pointerDown);canvas.addEventListener('pointermove',pointerMove);canvas.addEventListener('pointerup',pointerUp);canvas.addEventListener('pointercancel',e=>{if(gesture?.id===e.pointerId)cancelGesture()});canvas.addEventListener('lostpointercapture',e=>{if(gesture?.id===e.pointerId)cancelGesture()});canvas.addEventListener('keydown',e=>{if(!canPlay())return;if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown',' '].includes(e.key))e.preventDefault();if(e.key==='ArrowLeft')position=B.clamp(position-.035,-.43,.43);if(e.key==='ArrowRight')position=B.clamp(position+.035,-.43,.43);if(e.key==='ArrowUp')keyboardAngle=B.clamp(keyboardAngle+.25,-4,4);if(e.key==='ArrowDown')keyboardAngle=B.clamp(keyboardAngle-.25,-4,4);if(e.key===' ')throwBall({position,angle:keyboardAngle,spin:0,power:.8});else draw()});
$('reset').onclick=settings;$('mode').onclick=settings;$('rules').onclick=()=>modal('Правила боулинга','<p>У каждого до двух бросков на фрейм. Страйк (X) — все 10 кеглей с первого броска; добавляет очки двух следующих бросков. Спэр (/) — все кегли за два; добавляет один следующий бросок.</p><p>В последнем фрейме страйк или спэр даёт дополнительные броски. Побеждает тот, кто набрал больше очков. Можешь выбрать 5 или 10 фреймов.</p><p>Возьми сам шар пальцем, потяни его в сторону или вверх и отпусти. Если далеко толкнуть шар вперёд, он автоматически покатится. Быстрый жест сильнее, наклон меняет направление, плавный изгиб подкручивает шар.</p>');drawBackdrop();newGame();
if(embedded){
 document.body.classList.add('mode-embedded');$('minimize').hidden=false;$('close-game').hidden=false;
 if(params.get('nativeMin')==='1'){document.body.classList.add('native-minimize');$('minimize').tabIndex=-1;$('minimize').setAttribute('aria-hidden','true');}
 $('minimize').onclick=()=>post('minimize');
 $('close-game').onclick=()=>{if(!onlineMode||onlineMatch?.status!=='active'){post('close');return}modal('Выйти из матча?','<p>Текущая партия завершится для обоих игроков.</p><div class="choices"><button id="confirmLeave" type="button">Выйти</button></div>');$('confirmLeave').onclick=()=>{$('modal').close();post('close')}};
 window.addEventListener('message',e=>{let d=e.data;if(e.origin!==location.origin||e.source!==parent||d?.channel!==channel)return;if(d.type==='config'&&onlineMode)syncOnline(d);if(d.type==='error'&&onlineMode){onlinePending=false;onlinePendingBall=null;refresh();draw();show(String(d.message||'Ошибка подключения').slice(0,70));}});
 if(onlineMode){document.body.classList.add('mode-online');mode='online';$('reset').hidden=true;$('mode').disabled=true;refresh();draw();setInterval(()=>{let busy=onlineMatch&&serverTime()<onlineMatch.busyUntil;if(busy!==onlineLastBusy){onlineLastBusy=busy;refresh();if(!simulation)draw()}},150)}
 post('ready');
}
function paintOnline(){
 if(!onlineMatch)return;
 let s=onlineMatch.state;players=[s.frames[onlineSlot],s.frames[1-onlineSlot]];maxFrames=B.ONLINE_FRAMES;turn=s.turn===onlineSlot?0:1;frame=s.frame;standing=B.pinsById(s.standing);finished=onlineMatch.status!=='active';simulation=null;locked=false;onlinePendingBall=null;refresh();draw();
 if(finished){show(onlineMatch.status==='closed'?'МАТЧ ЗАВЕРШЁН':s.winner===2?'НИЧЬЯ':s.winner===onlineSlot?'ПОБЕДА!':'ПОРАЖЕНИЕ');}
 else hide();
}
function playOnlineReplay(k){
 if(!k||!B.validShot(k.shot)||!Array.isArray(k.startPins)||!Array.isArray(k.fallen)){paintOnline();return;}
 let elapsed=Math.max(0,serverTime()-k.startedAt),simMs=Math.max(0,k.durationMs-1200);
 if(elapsed>=k.durationMs||!onlineVisible){paintOnline();return;}
 let e=++epoch;cancelAnimationFrame(raf);clearTimeout(timer);gesture=null;onlinePendingBall=null;standing=B.pinsById(k.startPins);simulation=B.world(standing,k.shot);locked=true;finished=false;turn=k.player===onlineSlot?0:1;hide();refresh();
 let carry=0,last=performance.now();for(let i=0;i<Math.min(1441,Math.floor(elapsed*1.25/1000/B.STEP))&&!simulation.done;i++)B.step(simulation);draw();
 function tick(now){
  if(e!==epoch)return;
  carry+=Math.min(.1,(now-last)/1000)*1.25;last=now;
  while(carry>=B.STEP&&!simulation.done){B.step(simulation);carry-=B.STEP}draw();
  if(!simulation.done){raf=requestAnimationFrame(tick);return}
  let n=k.fallen.length;show(n===10?'STRIKE!':n===k.startPins.length&&n>0?'SPARE!':n?n+' КЕГЛЕЙ':'МИМО');refresh();later(()=>{if(e===epoch)paintOnline()},Math.max(0,Math.min(1200,k.startedAt+k.durationMs-serverTime())));
 }
 if(elapsed>=simMs&&simulation.done)tick(last);else raf=requestAnimationFrame(tick);
}
function syncOnline(d){
 let m=d.match;if(d.mode!=='online'||m?.game!=='bowling'||!B.validOnline(m.state)||![0,1].includes(d.slot))return;
 if(onlineMatch?.id===m.id&&m.rev<onlineMatch.rev)return;
 let fresh=onlineMatch?.id!==m.id,wasVisible=onlineVisible;
 onlineSlot=d.slot;onlineVisible=!!d.visible;onlineConnected=!!d.connected;onlineSending=!!d.sending;onlinePeer=String(d.peerName||'Соперник').trim().slice(0,100)||'Соперник';
 if(Number.isFinite(d.serverNow)&&d.serverNow>serverSample){serverSample=d.serverNow;sampledAt=performance.now()}
 onlineMatch=m;
 if(fresh){onlineSeen=m.rev;onlinePending=false;epoch++;cancelAnimationFrame(raf);clearTimeout(timer);paintOnline();if(m.lastThrow&&m.status!=='closed'&&m.busyUntil>serverTime()&&onlineVisible)playOnlineReplay(m.lastThrow);return;}
 if(m.status==='closed'){epoch++;cancelAnimationFrame(raf);clearTimeout(timer);onlinePending=false;paintOnline();return;}
 if(!onlineVisible&&wasVisible){epoch++;cancelAnimationFrame(raf);clearTimeout(timer);gesture=null;paintOnline();}
 if(m.rev>onlineSeen){onlineSeen=m.rev;onlinePending=false;onlinePendingBall=null;if(onlineVisible)playOnlineReplay(m.lastThrow);else paintOnline();}
 else if(!locked&&!onlinePending)paintOnline();else refresh();
}
