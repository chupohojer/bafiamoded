(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.Bowling=api})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const WIDTH=1.06, HEAD=17.2, LENGTH=19, HAND_MAX=6.5, STEP=1/240;
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
function rack(){let a=[];for(let r=0;r<4;r++)for(let i=0;i<=r;i++)a.push({id:a.length,x:(i-r/2)*.278,y:HEAD+r*.241});return a}
function world(standing,shot){let a=clamp(shot.angle,-4,4)*Math.PI/180,p=clamp(shot.power,.35,1),speed=5.4+3.7*p;return {ball:{x:clamp(shot.position,-.43,.43),y:clamp(Number.isFinite(shot.startY)?shot.startY:0,0,HAND_MAX),vx:Math.sin(a)*speed,vy:Math.cos(a)*speed,r:.108,m:6.8,gutter:0},pins:standing.map(q=>({...q,vx:0,vy:0,r:.068,m:1.45,down:false,rot:0})),spin:clamp(shot.spin,-1,1),t:0,done:false}}
function collide(a,b,ball){let dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy),limit=a.r+b.r;if(d>=limit||d<1e-8)return;let nx=dx/d,ny=dy/d,ia=1/a.m,ib=1/b.m,k=(limit-d)/(ia+ib);a.x-=nx*k*ia;a.y-=ny*k*ia;b.x+=nx*k*ib;b.y+=ny*k*ib;let vr=(b.vx-a.vx)*nx+(b.vy-a.vy)*ny;if(vr>=0)return;let j=-1.38*vr/(ia+ib);a.vx-=j*nx*ia;a.vy-=j*ny*ia;b.vx+=j*nx*ib;b.vy+=j*ny*ib;if(j>.22){if(!ball){a.down=true;a.rot=Math.atan2(-ny,-nx)}b.down=true;b.rot=Math.atan2(ny,nx)}}
function step(w,dt=STEP){if(w.done)return;w.t+=dt;let b=w.ball;if(!b.gutter&&b.y<HEAD-.1){b.vx+=w.spin*.43*clamp((b.y-7)/10,0,1)*dt;if(Math.abs(b.x)>WIDTH/2-b.r*.35){b.gutter=Math.sign(b.x);b.x=b.gutter*.64;b.vx=0}}b.x+=b.vx*dt;b.y+=b.vy*dt;let drag=Math.exp(-.025*dt);b.vx*=drag;b.vy*=drag;for(let p of w.pins){p.x+=p.vx*dt;p.y+=p.vy*dt;let f=Math.exp(-1.6*dt);p.vx*=f;p.vy*=f;if(Math.hypot(p.vx,p.vy)>.45)p.down=true}if(!b.gutter&&b.y<LENGTH+.5)for(let p of w.pins)collide(b,p,true);for(let i=0;i<w.pins.length;i++)for(let j=i+1;j<w.pins.length;j++)collide(w.pins[i],w.pins[j],false);if(w.t>6||(b.y>LENGTH&&w.pins.every(p=>Math.hypot(p.vx,p.vy)<.12)))w.done=true}
function result(w){return w.pins.filter(p=>p.down).map(p=>p.id)}
function simulate(pins,shot){let w=world(pins,shot);while(!w.done)step(w);return result(w)}
function frameDone(f,last){if(!f.length)return false;if(!last)return f[0]===10||f.length>=2;return f.length>=3||(f.length===2&&f[0]+f[1]<10)}
function score(frames,max=5){let totals=[],sum=0;for(let i=0;i<frames.length;i++){let f=frames[i];if(!frameDone(f,i===max-1)){totals.push(null);break}if(i===max-1){sum+=f.reduce((a,b)=>a+b,0);totals.push(sum);continue}let next=frames.slice(i+1).flat(),bonus=f[0]===10?2:f[0]+f[1]===10?1:0;if(next.length<bonus){totals.push(null);continue}sum+=f.reduce((a,b)=>a+b,0)+next.slice(0,bonus).reduce((a,b)=>a+b,0);totals.push(sum)}return {total:sum,totals}}
function nextRack(frame,last,standing,fallen){let left=standing.filter(p=>!fallen.includes(p.id));if(last&&(frame.length===1&&frame[0]===10||frame.length===2&&(frame[1]===10||frame[0]+frame[1]===10&&frame[0]!==10)))return rack();return left}
function gestureShot(points,position){
  if(!Array.isArray(points)||points.length<2)return null;
  let first=points[0],last=points[points.length-1],dx=last.x-first.x,up=first.y-last.y;
  if(up<24||up<Math.abs(dx)*.35)return null;
  let dt=Math.max(35,last.t-first.t),speed=Math.hypot(dx,up)/dt;
  let recent=points.find(p=>p.t>=last.t-125)||first,rs=Math.hypot(last.x-recent.x,last.y-recent.y)/Math.max(30,last.t-recent.t);
  let power=clamp(.35+Math.max(speed,rs)*.53,.35,1);
  let angle=clamp(Math.atan2(dx,up)*180/Math.PI*.16,-4,4);
  let mid=points.reduce((best,p)=>Math.abs((first.y-p.y)/up-.5)<Math.abs((first.y-best.y)/up-.5)?p:best,first);
  let fraction=clamp((first.y-mid.y)/up,0,1),curve=mid.x-(first.x+dx*fraction);
  let spin=clamp(-curve/28,-1,1);
  return {position:clamp(position,-.43,.43),angle,power,spin};
}
const ONLINE_FRAMES=5;
function validShot(s){return !!s&&Number.isFinite(s.position)&&Math.abs(s.position)<=.43&&Number.isFinite(s.angle)&&Math.abs(s.angle)<=4&&Number.isFinite(s.power)&&s.power>=.35&&s.power<=1&&Number.isFinite(s.spin)&&Math.abs(s.spin)<=1&&Number.isFinite(s.startY)&&s.startY>=0&&s.startY<=HAND_MAX}
function pinsById(ids){return rack().filter(p=>ids.includes(p.id))}
function makeOnlineMatch(invite,id){let opening=invite.from;return {id,game:'bowling',rev:0,status:'active',closedBy:null,busyUntil:0,lastThrow:null,state:{opening,turn:opening,frame:0,frames:[[],[]],standing:rack().map(p=>p.id),scores:[0,0],winner:null}}}
function validOnline(s){return !!s&&[0,1].includes(s.opening)&&[0,1].includes(s.turn)&&Number.isInteger(s.frame)&&s.frame>=0&&s.frame<=ONLINE_FRAMES&&Array.isArray(s.frames)&&s.frames.length===2&&s.frames.every(f=>Array.isArray(f)&&f.length<=ONLINE_FRAMES&&f.every(r=>Array.isArray(r)&&r.length>=1&&r.length<=3&&r.every(n=>Number.isInteger(n)&&n>=0&&n<=10)))&&Array.isArray(s.standing)&&s.standing.length<=10&&new Set(s.standing).size===s.standing.length&&s.standing.every(n=>Number.isInteger(n)&&n>=0&&n<10)&&Array.isArray(s.scores)&&s.scores.length===2&&s.scores.every(n=>Number.isInteger(n)&&n>=0&&n<=150)&&[null,0,1,2].includes(s.winner)}
function onlineThrow(m,who,shot,t){
 if(!m||m.game!=='bowling'||m.status!=='active'||!validOnline(m.state)||m.state.winner!==null||m.state.turn!==who||m.busyUntil>t||!validShot(shot))throw Error('Бросок сейчас невозможен.');
 let s=JSON.parse(JSON.stringify(m.state)),startPins=s.standing.slice(),last=s.frame===ONLINE_FRAMES-1,w=world(pinsById(startPins),shot);
 while(!w.done)step(w);
 let fallen=result(w),f=s.frames[who][s.frame]||(s.frames[who][s.frame]=[]);f.push(fallen.length);
 if(frameDone(f,last)){if(who===s.opening)s.turn=1-s.opening;else{s.turn=s.opening;s.frame++}s.standing=rack().map(p=>p.id);}
 else s.standing=nextRack(f,last,pinsById(startPins),fallen).map(p=>p.id);
 s.scores=s.frames.map(f=>score(f,ONLINE_FRAMES).total);
 if(s.frame===ONLINE_FRAMES)s.winner=s.scores[0]===s.scores[1]?2:s.scores[0]>s.scores[1]?0:1;
 let rev=m.rev+1,durationMs=Math.ceil(w.t*800)+1200;
 return {...m,rev,state:s,lastThrow:{rev,shot,player:who,startPins,fallen,startedAt:t,durationMs},busyUntil:t+durationMs,status:s.winner===null?'active':'finished'};
}
return {WIDTH,HEAD,LENGTH,HAND_MAX,STEP,rack,world,step,result,simulate,frameDone,score,nextRack,gestureShot,validShot,pinsById,makeOnlineMatch,validOnline,onlineThrow,ONLINE_FRAMES,clamp};
});
