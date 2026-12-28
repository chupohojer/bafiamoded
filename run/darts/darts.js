(() => {
  'use strict';
  const engine=BafiaDartsEngine, {wedges,rings}=engine;
  const $=id=>document.getElementById(id);
  const canvas=$('board'),ctx=canvas.getContext('2d');
  const SIZE=420,C=SIZE/2,R=162,PIXELS=2;
  const staticBoard=document.createElement('canvas');staticBoard.width=SIZE*PIXELS;staticBoard.height=SIZE*PIXELS;
  const g=staticBoard.getContext('2d');
  const test=new URLSearchParams(location.search).get('verify')==='1';
  const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const duration=test?12:reduce?150:285;
  const colors={cream:'#d9c7a1',black:'#322e28',red:'#b44748',green:'#427953',wire:'#b0ada0'};
  const embedded=window.parent!==window&&new URLSearchParams(location.search).get('embed')==='1';
  const online=embedded&&new URLSearchParams(location.search).get('mode')==='online';
  const channel='bafia-darts-v1';
  let visible=!embedded,net=null,netSlot=null,netRev=null,netPeer='',netSending=false,netPending=false,netBusy=0,netError='',netConnected=false,busyTimer=0,closePending=false;
  const post=(type,data={})=>{if(embedded)window.parent.postMessage({channel,type,...data},location.origin);};
  const canPlay=()=>!online||(netConnected&&net?.status==='active'&&netSlot===state.turn&&state.winner===null&&!netSending&&!netPending&&performance.now()>=netBusy);
  const playerName=i=>online?(i===netSlot?'Вы':(netPeer||'Соперник')):'Игрок '+(i+1);
  let state=engine.create(),mode='match';
  let practice={total:0,count:0,last:null,throws:[]};
  let anchor={x:0,y:0},aimEpoch=performance.now(),flight=null,impact=null,markers=[],lastVisualTurn=0;
  let padPointer=null,boardPointer=null,raf=0,lastDraw=0,lastAimLabel='',resetPending=false;
  const polar=(angle,r)=>[C+Math.cos(angle)*r,C+Math.sin(angle)*r];
  function circle(context,x,y,r){context.beginPath();context.arc(x,y,r,0,Math.PI*2);}
  function annulus(context,r0,r1,a0,a1,color){
    context.beginPath();
    context.arc(C,C,r1,a0,a1);
    if(r0>0)context.arc(C,C,r0,a1,a0,true);else context.lineTo(C,C);
    context.closePath();context.fillStyle=color;context.fill();
  }
  function disk(r,col){circle(g,C,C,r);g.fillStyle=col;g.fill();}
  function rim(r,col,width=1){circle(g,C,C,r);g.strokeStyle=col;g.lineWidth=width;g.stroke();}
  function boardArt(){
    g.setTransform(PIXELS,0,0,PIXELS,0,0);g.clearRect(0,0,SIZE,SIZE);
    const wood=g.createLinearGradient(0,0,SIZE,SIZE);
    wood.addColorStop(0,'#a17648');wood.addColorStop(.22,'#60402b');wood.addColorStop(.52,'#3d291f');wood.addColorStop(.76,'#7f5536');wood.addColorStop(1,'#40291f');
    disk(207,wood);rim(206,'#271b14',1.7);rim(201,'#c49761a0',1.2);
    const metal=g.createRadialGradient(C-40,C-60,20,C,C,200);
    metal.addColorStop(0,'#292823');metal.addColorStop(.75,'#201e1a');metal.addColorStop(1,'#171613');
    disk(196,metal);rim(194.6,'#ab8357',1.3);rim(190.5,'#685139',.7);
    /* Twenty clockwise sectors, with regulation radial dimensions from the engine. */
    const step=Math.PI*2/wedges.length;
    for(let i=0;i<wedges.length;i++){
      const angle=-Math.PI/2+i*step,a0=angle-step/2,a1=angle+step/2;
      const single=i%2===0?colors.black:colors.cream,ring=i%2===0?colors.red:colors.green;
      annulus(g,R*rings.outerBull,R*rings.doubleOuter,a0,a1,single);
      annulus(g,R*rings.tripleInner,R*rings.tripleOuter,a0,a1,ring);
      annulus(g,R*rings.doubleInner,R*rings.doubleOuter,a0,a1,ring);
    }
    disk(R*rings.outerBull,'#39754f');disk(R*rings.innerBull,'#b54343');
    // Fine deterministic sisal texture; decorative only.
    g.save();circle(g,C,C,R);g.clip();
    let noise=0x1450a3;
    const random=()=>{noise=(Math.imul(noise,1664525)+1013904223)>>>0;return noise/4294967296;};
    for(let i=0;i<5800;i++){
      const x=C+(random()-.5)*2*R,y=C+(random()-.5)*2*R;
      if(Math.hypot(x-C,y-C)>R)continue;
      g.fillStyle=i%3===0?'#fbf4da19':'#17130914';
      g.fillRect(x,y,.35+random()*.7,.45+random()*1.2);
    }
    g.restore();
    // Wire spider, shadow and subtle highlight.
    const radii=[rings.innerBull,rings.outerBull,rings.tripleInner,rings.tripleOuter,rings.doubleInner,rings.doubleOuter].map(v=>v*R);
    for(const r of radii){rim(r,'#292b255e',2);rim(r,colors.wire,.9);}
    for(let i=0;i<20;i++){
      const angle=-Math.PI/2+i*step-step/2,a=polar(angle,R*rings.outerBull),b=polar(angle,R);
      g.beginPath();g.moveTo(...a);g.lineTo(...b);g.strokeStyle='#292b2565';g.lineWidth=2;g.stroke();
      g.beginPath();g.moveTo(...a);g.lineTo(...b);g.strokeStyle=colors.wire;g.lineWidth=.9;g.stroke();
    }
    rim(R+1.6,'#151613',1.7);rim(R+3.6,'#a58559b0',.8);
    // Number ring: upright cream numerals, subtle stamped-shadow contrast.
    g.textAlign='center';g.textBaseline='middle';g.font='800 22px Georgia,serif';
    for(let i=0;i<wedges.length;i++){
      const a=-Math.PI/2+i*step,p=polar(a,179.5);
      g.fillStyle='#0a0a08';g.fillText(String(wedges[i]),p[0]+.6,p[1]+1.2);
      g.fillStyle='#f0e1c7';g.fillText(String(wedges[i]),p[0],p[1]);
    }
    // Brass fasteners on the wooden mounting rim, not on the scoring field.
    for(const a of [Math.PI/4,Math.PI*3/4,Math.PI*5/4,Math.PI*7/4]){
      const [x,y]=polar(a,202.6);
      circle(g,x,y,3.1);g.fillStyle='#392819';g.fill();
      circle(g,x,y,2.1);g.fillStyle='#c49b64';g.fill();
      g.beginPath();g.moveTo(x-1.5,y+1);g.lineTo(x+1.5,y-1);g.strokeStyle='#705131';g.lineWidth=.7;g.stroke();
    }
  }
  boardArt();
  const clamp=v=>Math.max(-1.23,Math.min(1.23,v));
  let displayedAim=null;
  function swayPoint(base,t,k=1){
    return {x:clamp(base.x+(Math.sin(t*4.1)*.085+Math.sin(t*6.9+1.3)*.022)*k),y:clamp(base.y+(Math.sin(t*4.7+1.1)*.060+Math.sin(t*8.2+.4)*.016)*k)};
  }
  function shotPoint(now){
    if(test)return {x:anchor.x,y:anchor.y};
    const t=(now-aimEpoch)/1000,k=mode==='practice'?.75:1;
    return swayPoint(anchor,t,k);
  }
  const physical=p=>({x:C+p.x*R,y:C+p.y*R});
  function renderDart(x,y,angle,player,scale=1,alpha=1){
    ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.scale(scale,scale);ctx.globalAlpha=alpha;
    ctx.lineCap='round';ctx.lineJoin='round';
    // x=0 is the tip embedded in the board, positive x leads to the flight.
    ctx.strokeStyle='#0d0d09a8';ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(0,2.2);ctx.lineTo(35,2.2);ctx.stroke();
    ctx.strokeStyle='#bdb9a8';ctx.lineWidth=1.1;ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(5.5,0);ctx.stroke();
    let barrel=ctx.createLinearGradient(4,-3,4,3);
    barrel.addColorStop(0,'#e9ce90');barrel.addColorStop(.35,'#ba9353');barrel.addColorStop(.7,'#795027');barrel.addColorStop(1,'#d7ad67');
    ctx.fillStyle=barrel;ctx.beginPath();ctx.moveTo(5,0);ctx.quadraticCurveTo(8,-2.5,12,-2.5);ctx.lineTo(22,-2.5);ctx.quadraticCurveTo(24,-1.6,25,0);ctx.quadraticCurveTo(24,1.6,22,2.5);ctx.lineTo(12,2.5);ctx.quadraticCurveTo(8,2.5,5,0);ctx.fill();
    ctx.strokeStyle='#6f532c';ctx.lineWidth=.55;for(let n=12;n<=21;n+=2.5){ctx.beginPath();ctx.moveTo(n,-2);ctx.lineTo(n,2);ctx.stroke();}
    ctx.strokeStyle='#bfc0b3';ctx.lineWidth=1.65;ctx.beginPath();ctx.moveTo(25,0);ctx.lineTo(34,0);ctx.stroke();
    ctx.fillStyle=player===0?'#be4b4f':'#5b9d80';ctx.strokeStyle='#1e221c';ctx.lineWidth=.65;
    ctx.beginPath();ctx.moveTo(31,0);ctx.lineTo(37,-6.4);ctx.lineTo(43,-5.2);ctx.lineTo(41,0);ctx.lineTo(43,5.2);ctx.lineTo(37,6.4);ctx.closePath();ctx.fill();ctx.stroke();
    ctx.strokeStyle='#e7c6a777';ctx.lineWidth=.55;ctx.beginPath();ctx.moveTo(32,0);ctx.lineTo(41,0);ctx.stroke();
    ctx.restore();
  }
  function draw(now){
    ctx.setTransform(PIXELS,0,0,PIXELS,0,0);ctx.clearRect(0,0,SIZE,SIZE);ctx.drawImage(staticBoard,0,0,SIZE,SIZE);
    for(const dart of markers){
      const p=physical(dart);
      renderDart(p.x,p.y,dart.angle,dart.player,.9,1);
    }
    if(impact){
      const t=Math.min(1,(now-impact.at)/650),p=physical(impact);
      if(t>=1)impact=null;
      else{
        ctx.save();ctx.globalAlpha=(1-t)*.78;circle(ctx,p.x,p.y,8+t*16);ctx.strokeStyle=impact.points?'#ecd198':'#c5a7a1';ctx.lineWidth=2-t;ctx.stroke();
        ctx.globalAlpha=Math.min(1,(1-t)*2);ctx.font='800 15px Arial';ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineWidth=3;ctx.strokeStyle='#201711';ctx.fillStyle='#ffdf9f';
        const text=impact.bust?'ПЕРЕБОР':impact.points?'+'+impact.points:'МИМО';
        const tx=Math.max(40,Math.min(SIZE-40,p.x)),ty=Math.max(22,p.y-13-t*15);
        ctx.strokeText(text,tx,ty);ctx.fillText(text,tx,ty);ctx.restore();
      }
    }
    if(flight){
      const t=Math.max(0,Math.min(1,(now-flight.at)/duration)),ease=t*t*(3-2*t);
      const end=physical(flight.target),start={x:C,y:SIZE+16};
      const x=start.x+(end.x-start.x)*ease,y=start.y+(end.y-start.y)*ease;
      const angle=Math.atan2(start.y-end.y,start.x-end.x);
      renderDart(x,y,angle,flight.player,2.0-1.1*t,1);
      if(t>=1)land(angle,now);
      return;
    }
    if(mode==='match'&&(state.winner!==null||!canPlay()))return;
    const aim=shotPoint(now),p=physical(aim),a=physical(anchor);displayedAim=aim;
    ctx.save();
    if(!test){
      circle(ctx,a.x,a.y,7);ctx.strokeStyle='#e5d5b353';ctx.lineWidth=.8;ctx.setLineDash([2,3]);ctx.stroke();ctx.setLineDash([]);
    }
    circle(ctx,p.x,p.y,7.3);ctx.lineWidth=2.4;ctx.strokeStyle='#251b15d9';ctx.stroke();
    circle(ctx,p.x,p.y,7.1);ctx.lineWidth=1.15;ctx.strokeStyle='#fff0cf';ctx.stroke();
    ctx.strokeStyle='#fff0cf';ctx.lineWidth=1.25;ctx.beginPath();ctx.moveTo(p.x-11,p.y);ctx.lineTo(p.x-8,p.y);ctx.moveTo(p.x+8,p.y);ctx.lineTo(p.x+11,p.y);ctx.moveTo(p.x,p.y-11);ctx.lineTo(p.x,p.y-8);ctx.moveTo(p.x,p.y+8);ctx.lineTo(p.x,p.y+11);ctx.stroke();
    circle(ctx,p.x,p.y,2.35);ctx.fillStyle='#f06a5d';ctx.fill();ctx.strokeStyle='#2d1d19';ctx.lineWidth=.6;ctx.stroke();
    ctx.restore();
    const aimScore=engine.score(aim.x,aim.y),k=aimScore.label+'|'+aimScore.points;
    if(k!==lastAimLabel){lastAimLabel=k;$('targetLabel').textContent=aimScore.label;$('targetPoints').textContent=aimScore.points+' очков';}
  }
  function update(){
    const practiceMode=mode==='practice';
    $('matchMode').setAttribute('aria-pressed',String(!practiceMode));$('practiceMode').setAttribute('aria-pressed',String(practiceMode));
    $('matchMode').disabled=!!flight;$('practiceMode').disabled=!!flight;$('newGame').disabled=!!flight;
    document.querySelector('.rule-tag').innerHTML=online?'101 <i></i> ОНЛАЙН':practiceMode?'ТРЕНИРОВКА <i></i> БЕЗ СЧЁТА 101':'101 <i></i> НА ДВОИХ';
    for(let i=0;i<2;i++){
      const active=!practiceMode&&state.turn===i&&state.winner===null;
      $('scoreCard'+i).dataset.active=String(active);
      $('playerLabel'+i).textContent=practiceMode?(i===0?'Броски':'Очки'):playerName(i);
      $('score'+i).textContent=String(practiceMode?(i===0?practice.count:practice.total):state.scores[i]);
      $('darts'+i).hidden=practiceMode;
      $('darts'+i).setAttribute('aria-label',active?'Дротиков осталось '+state.throwsLeft:'Ожидает хода');
      Array.from($('darts'+i).children).forEach((n,j)=>{n.classList.toggle('ready',active&&j<state.throwsLeft);n.classList.toggle('used',active&&j>=state.throwsLeft);});
    }
    const turn=$('turnStatus'),last=practiceMode?practice.last:state.lastThrow;
    turn.classList.toggle('bust',!practiceMode&&!!last?.bust&&state.turn!==last.player);
    turn.classList.toggle('win',!practiceMode&&state.winner!==null);
    turn.textContent=practiceMode?'Свободная тренировка':state.winner!==null?'Победил игрок '+(state.winner+1):last?.bust&&state.turn!==last.player?'Перебор! Ход игрока '+(state.turn+1):'Игрок '+(state.turn+1)+' · Бросок '+(4-state.throwsLeft)+' из 3';
    if(online){
      const active=playerName(state.turn);
      turn.textContent=!netConnected?'Подключение…':net?.status==='closed'?'Матч завершён':state.winner!==null?(state.winner===netSlot?'Вы победили':playerName(state.winner)+' победил'):(netError||((last?.bust&&state.turn!==last.player?'Перебор! ':'')+(state.turn===netSlot?'Ваш ход':active+' · ход')+' · '+(4-state.throwsLeft)+' из 3'));
      if(netError&&!netConnected)turn.textContent=netError;
      if(netConnected&&(netPending||netSending))turn.textContent='Отправляем действие…';
      if(netConnected&&net?.status==='active'&&(flight||performance.now()<netBusy))turn.textContent='Дротик в полёте…';
    }
    $('lastHit').querySelector('b').textContent=last?(last.bust?'Перебор':last.points?last.label+' · '+last.points:'Мимо'):'—';
    const darts=practiceMode?practice.throws.slice(-3):state.turnThrows;
    Array.from($('turnHits').children).forEach((n,i)=>{
      const dart=darts[i];n.textContent=dart?dart.label:'—';n.classList.toggle('scored',!!dart);n.classList.toggle('busted',!!dart?.bust);
    });
    $('winTag').hidden=practiceMode||state.winner===null;
    if(!practiceMode&&state.winner!==null)$('winnerName').textContent=playerName(state.winner);
    $('throwBtn').disabled=!!flight||(!practiceMode&&state.winner!==null)||resetPending||!canPlay()||closePending;
    $('throwBtn').querySelector('strong').textContent=online&&!canPlay()&&!flight?(net?.status==='closed'?'КОНЕЦ':netPending||netSending?'ЖДИТЕ':state.winner!==null?'ПАРТИЯ':'ЖДИТЕ'):flight?'БРОСОК…':!practiceMode&&state.winner!==null?'ПАРТИЯ':'БРОСОК';
  }
  function land(angle,now){
    if(!flight)return;
    const f=flight;flight=null;
    const {x,y}=f.target;
    let dart;
    if(online&&f.final){
      state=f.final;dart=state.lastThrow;
      if(!dart){update();return;}
    }else if(mode==='practice'){
      dart={...engine.score(x,y),x,y,player:0,bust:false};practice.last=dart;practice.count++;practice.total+=dart.points;practice.throws.push(dart);if(practice.throws.length>3)practice.throws.shift();
    }else{
      if(!engine.throwDart(state,x,y)){update();return;}
      dart=state.lastThrow;
    }
    // Keep up to three embedded darts from the just-finished turn. Clear them
    // on the next player's first throw, so the result remains visible.
    markers.push({x,y,player:f.player,angle});if(markers.length>3)markers.shift();
    impact={x,y,points:dart.points,bust:dart.bust,at:now};update();
  }
  function fire(){
    if(!visible||!canPlay()||closePending||flight||resetPending||(!practiceModeAllowed()&&state.winner!==null))return false;
    if(online){
      const target=displayedAim?{...displayedAim}:shotPoint(performance.now());
      netPending=true;netError='';update();post('throw',{...target,rev:netRev});return true;
    }
    const player=mode==='practice'?0:state.turn;
    if(mode==='practice'&&markers.length>=3)markers=[];
    if(mode==='match'&&lastVisualTurn!==player){markers=[];lastVisualTurn=player;}
    const now=performance.now();
    // Freeze the exact visible reticle, not an invisible subsequent phase.
    flight={at:now,target:displayedAim?{...displayedAim}:shotPoint(now),player};
    impact=null;update();ensureFrame();return true;
  }
  function practiceModeAllowed(){return mode==='practice';}
  function animate(now){
    raf=0;
    if(document.hidden||!visible)return;
    if(flight||now-lastDraw>=30){lastDraw=now;draw(now);}
    if(flight||impact||mode==='practice'||state.winner===null)raf=requestAnimationFrame(animate);
  }
  function ensureFrame(){if(!raf&&!document.hidden&&visible)raf=requestAnimationFrame(animate);}
  function updatePad(){
    $('padCross').style.left=(50+anchor.x*30)+'%';$('padCross').style.top=(55+anchor.y*29)+'%';
    if(visible)draw(performance.now());ensureFrame();
  }
  function moveAim(x,y){
    if(!visible||!canPlay()||closePending||flight||resetPending||mode==='match'&&state.winner!==null)return;
    anchor={x:clamp(x),y:clamp(y)};updatePad();
  }
  function boardAim(ev){
    const rect=canvas.getBoundingClientRect();
    if(!rect.width||!rect.height)return;
    moveAim(((ev.clientX-rect.left)*SIZE/rect.width-C)/R,((ev.clientY-rect.top)*SIZE/rect.height-C)/R);
  }
  canvas.addEventListener('pointerdown',ev=>{
    if(!canPlay()||ev.button!==0||boardPointer!==null||flight)return;
    ev.preventDefault();boardPointer=ev.pointerId;try{canvas.setPointerCapture(boardPointer);}catch{}
    boardAim(ev);
  });
  canvas.addEventListener('pointermove',ev=>{if(boardPointer===ev.pointerId)boardAim(ev);});
  function endBoard(ev){if(boardPointer!==ev.pointerId)return;if(ev.type==='pointerup')boardAim(ev);boardPointer=null;try{if(canvas.hasPointerCapture(ev.pointerId))canvas.releasePointerCapture(ev.pointerId);}catch{}}
  for(const type of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(type,endBoard);
  const pad=$('aimPad');
  pad.addEventListener('pointerdown',ev=>{
    if(!canPlay()||ev.button!==0||padPointer!==null||flight)return;
    ev.preventDefault();padPointer={id:ev.pointerId,x:ev.clientX,y:ev.clientY,ax:anchor.x,ay:anchor.y};try{pad.setPointerCapture(ev.pointerId);}catch{}
  });
  function dragPad(ev){
    if(padPointer?.id!==ev.pointerId)return;
    const rect=pad.getBoundingClientRect();
    if(!rect.width||!rect.height)return;
    moveAim(padPointer.ax+(ev.clientX-padPointer.x)*1.85/rect.width,padPointer.ay+(ev.clientY-padPointer.y)*1.5/rect.height);
  }
  pad.addEventListener('pointermove',dragPad);
  function endPad(ev){if(padPointer?.id!==ev.pointerId)return;if(ev.type==='pointerup')dragPad(ev);padPointer=null;try{if(pad.hasPointerCapture(ev.pointerId))pad.releasePointerCapture(ev.pointerId);}catch{}}
  for(const type of ['pointerup','pointercancel','lostpointercapture'])pad.addEventListener(type,endPad);
  function keyAim(ev){
    const step=ev.shiftKey?.008:.032;
    const dir={ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,-step],ArrowDown:[0,step]}[ev.key];
    if(dir){ev.preventDefault();moveAim(anchor.x+dir[0],anchor.y+dir[1]);}
    else if(ev.key===' '||ev.key==='Enter'){ev.preventDefault();fire();}
  }
  pad.addEventListener('keydown',keyAim);canvas.addEventListener('keydown',keyAim);$('throwBtn').onclick=fire;
  function switchMode(next){
    if(online||flight||resetPending||mode===next)return;
    mode=next;markers=[];impact=null;anchor={x:0,y:0};aimEpoch=performance.now();
    if(mode==='match'){lastVisualTurn=state.turn;markers=state.turnThrows.map(d=>({...d,angle:Math.atan2(SIZE+16-physical(d).y,C-physical(d).x)}));}
    else markers=practice.throws.map(d=>({...d,angle:Math.atan2(SIZE+16-physical(d).y,C-physical(d).x)}));
    update();updatePad();
  }
  $('matchMode').onclick=()=>switchMode('match');$('practiceMode').onclick=()=>switchMode('practice');
  function reset(){
    if(online||flight)return;
    if(mode==='practice')practice={total:0,count:0,last:null,throws:[]};else state=engine.create();
    markers=[];impact=null;lastVisualTurn=0;anchor={x:0,y:0};aimEpoch=performance.now();
    resetPending=false;$('resetModal').hidden=true;update();updatePad();
  }
  $('newGame').onclick=()=>{
    if(online||flight)return;
    $('modalTitle').textContent='Начать заново?';$('modalText').textContent='Текущие результаты будут сброшены.';$('confirmReset').textContent='Начать';
    if(mode==='practice'&&practice.count===0||mode==='match'&&(!state.history.length||state.winner!==null)){reset();return;}
    resetPending=true;$('resetModal').hidden=false;update();$('cancelReset').focus({preventScroll:true});
  };
  $('confirmReset').onclick=()=>{
    if(closePending){$('confirmReset').disabled=true;$('cancelReset').disabled=true;$('modalText').textContent='Закрываем игру…';post('close');return;}
    reset();
  };
  $('cancelReset').onclick=()=>{closePending=false;resetPending=false;$('resetModal').hidden=true;update();(online?$('closeGame'):$('newGame')).focus({preventScroll:true});};
  $('rematch').onclick=reset;
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){if(raf)cancelAnimationFrame(raf);raf=0;if(flight)land(Math.atan2(SIZE+16-physical(flight.target).y,C-physical(flight.target).x),performance.now());}
    else{aimEpoch=performance.now();ensureFrame();}
  });
  function marker(d){return {...d,angle:Math.atan2(SIZE+16-physical(d).y,C-physical(d).x)};}
  function restoreMarkers(next){
    const throws=next.turnThrows?.length?next.turnThrows:next.lastTurn?.throws||[];
    markers=throws.map(marker).slice(-3);lastVisualTurn=next.lastThrow?.player??next.turn;
  }
  function stopVisible(){
    if(raf)cancelAnimationFrame(raf);raf=0;
    if(flight)land(Math.atan2(SIZE+16-physical(flight.target).y,C-physical(flight.target).x),performance.now());
    padPointer=null;boardPointer=null;
  }
  function applyConfig(data){
    const wasVisible=visible;visible=data.visible===true;
    if(!visible&&wasVisible)stopVisible();
    if(online){
      netConnected=data.connected!==false&&!!data.match;
      if(data.match&&data.match.game==='darts'&&data.match.state){
        const m=data.match,previous=netRev;
        net=m;netSlot=data.slot;netPeer=typeof data.peerName==='string'?data.peerName.slice(0,100):'';
        netSending=!!data.sending;
        if(netSending||previous!==m.rev)netPending=false;
        // A deadline belongs to a throw revision, not to a repeated snapshot.
        // Use the monotonic animation clock and never extend an existing deadline.
        const currentTime=performance.now(),hit=m.lastThrow;
        const validThrow=m.status==='active'&&hit?.rev===m.rev&&m.rev>0&&Number.isFinite(data.serverNow)&&Number.isFinite(m.busyUntil)&&Number.isFinite(hit.durationMs);
        const remaining=validThrow?Math.max(0,Math.min(285,hit.durationMs,m.busyUntil-data.serverNow)):0;
        const newDeadline=remaining>0?currentTime+remaining:0;
        if(previous!==m.rev)netBusy=newDeadline;
        else if(netBusy>0)netBusy=newDeadline>0?Math.min(netBusy,newDeadline):0;
        if(m.status==='closed')netBusy=0;
        clearTimeout(busyTimer);busyTimer=0;
        if(netBusy>currentTime)busyTimer=setTimeout(()=>{update();ensureFrame();},netBusy-currentTime+25);
        if(previous===null||m.rev>previous||m.status==='closed'){
          netRev=m.rev;netError='';
          if(flight)stopVisible();
          const replay=previous!==null&&m.rev===previous+1&&m.lastThrow?.rev===m.rev&&visible&&wasVisible&&m.status!=='closed';
          if(replay){
            const hit=m.lastThrow;
            if(lastVisualTurn!==hit.player){markers=[];lastVisualTurn=hit.player;}
            flight={at:performance.now(),target:{x:hit.x,y:hit.y},player:hit.player,final:m.state};impact=null;
          }else{state=m.state;restoreMarkers(state);impact=null;}
        }
      }else{netPending=false;netSending=false;netConnected=false;}
    }
    if(visible&&!wasVisible){aimEpoch=performance.now();displayedAim=null;}
    update();if(visible){draw(performance.now());ensureFrame();}
  }
  if(embedded){
    document.body.classList.add('embedded');$('embedActions').hidden=false;
    if(online){document.body.classList.add('online');document.querySelector('.footer span:first-child').textContent='Онлайн-матч · Bafia';}
    $('minimizeGame').onclick=()=>post('minimize');
    $('closeGame').onclick=()=>{
      if(closePending)return;closePending=true;resetPending=true;$('resetModal').hidden=false;
      $('modalTitle').textContent='Закрыть дартс?';$('modalText').textContent=online?(net?.status==='finished'?'Результат останется доступен сопернику.':'Онлайн-матч завершится для обоих игроков.'):'Текущая локальная партия будет завершена.';
      $('confirmReset').textContent='Закрыть';$('confirmReset').disabled=false;$('cancelReset').disabled=false;update();$('cancelReset').focus({preventScroll:true});
    };
    window.addEventListener('message',event=>{
      if(event.origin!==location.origin||event.source!==window.parent||event.data?.channel!==channel)return;
      if(event.data.type==='config')applyConfig(event.data);
      else if(event.data.type==='error'){
        netPending=false;netSending=false;netError=String(event.data.message||'Не удалось выполнить действие.').slice(0,200);
        if(closePending){$('modalText').textContent=netError;$('confirmReset').disabled=false;$('cancelReset').disabled=false;}
        update();ensureFrame();
      }
    });
    post('ready');
  }
  update();updatePad();ensureFrame();

  if(test&&!embedded){
    const qa=$('qa-result');qa.hidden=false;qa.textContent='RUNNING: darts UI fixture';
    const pause=ms=>new Promise(r=>setTimeout(r,ms));
    const ok=(v,m)=>{if(!v)throw Error(m);};
    async function throwAt(x,y){
      const rect=canvas.getBoundingClientRect(),p={clientX:rect.left+(C+x*R)*rect.width/SIZE,clientY:rect.top+(C+y*R)*rect.height/SIZE};
      const evt=type=>new PointerEvent(type,{...p,pointerId:51,button:0,bubbles:true});
      canvas.dispatchEvent(evt('pointerdown'));canvas.dispatchEvent(evt('pointerup'));$('throwBtn').click();await pause(85);
    }
    setTimeout(async()=>{
      try{
        ok(engine.wedges.length===20&&engine.wedges[0]===20&&engine.score(0,-103/170).points===60,'regulation board sectors');
        let triple=0,bull=0,total=1200;
        for(let i=0;i<total;i++){
          const t=i/60,a=swayPoint({x:0,y:-103/170},t),b=swayPoint({x:0,y:0},t);
          if(engine.score(a.x,a.y).points===60)triple++;
          if(engine.score(b.x,b.y).points===50)bull++;
        }
        ok(triple>0&&triple<total*.55&&bull>0&&bull<total*.45,'sway makes centered triple and inner bull time-dependent');
        // A relative touch-pad drag from its centre places the reticle on T20.
        const r=pad.getBoundingClientRect(),start={clientX:r.left+r.width/2,clientY:r.top+r.height/2};
        const target={clientX:start.clientX,clientY:start.clientY-(103/170)*r.height/1.5};
        pad.dispatchEvent(new PointerEvent('pointerdown',{...start,pointerId:33,button:0,bubbles:true}));
        pad.dispatchEvent(new PointerEvent('pointermove',{...target,pointerId:33,button:0,bubbles:true}));
        pad.dispatchEvent(new PointerEvent('pointerup',{...target,pointerId:33,button:0,bubbles:true}));
        $('throwBtn').click();await pause(85);
        ok(state.scores[0]===41&&state.throwsLeft===2&&$('score0').textContent==='41','relative touch pad + T20 score');
        await throwAt(0,-103/170);ok(state.lastThrow.bust&&state.scores[0]===101&&state.turn===1&&state.throwsLeft===3,'bust restores score and passes turn');
        await throwAt(0,-103/170);await throwAt(0,-166/170);
        const a=2*Math.PI/20;
        await throwAt(Math.sin(a)*.45,-Math.cos(a)*.45);
        ok(state.winner===1&&state.scores[1]===0&&!$('winTag').hidden,'101 exact zero, no double-out');
        $('rematch').click();ok(state.scores.every(n=>n===101)&&state.turn===0&&state.throwsLeft===3,'rematch');
        await throwAt(0,-.43);await throwAt(0,-.43);await throwAt(0,-.43);ok(state.scores[0]===41&&state.turn===1&&state.throwsLeft===3,'three darts per turn');
        $('practiceMode').click();await throwAt(0,0);ok(practice.count===1&&practice.total===50&&state.scores[0]===41,'practice isolated from match');
        $('matchMode').click();ok(state.turn===1&&$('score0').textContent==='41','match retained');
        $('newGame').click();$('confirmReset').click();ok(state.scores.every(n=>n===101)&&state.turn===0,'manual reset');
        qa.style.background='#19472b';qa.textContent='PASS: time-dependent aim · touch aim · score 60 · bust · exact zero · 3 darts · practice · rematch · reset';
      }catch(error){qa.style.background='#762d30';qa.textContent='FAIL: '+String(error?.stack||error);}
    },180);
  }
})();
