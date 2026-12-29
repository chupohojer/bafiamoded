import { BafiaCrocodileWords } from './CrocodileWords';

// Authoritative client-side state transition, executed inside the existing
// Firebase pair CAS. Only a salted commitment is shared while drawing.
export const BafiaCrocodileEngine = (()=>{
 const alphabet='0123456789abcdefghijklmnopqrstuvwxyz',hex=/^[a-f0-9]{64}$/,saltRx=/^[a-f0-9]{32}$/,
  slot=x=>x===0||x===1,integer=x=>Number.isSafeInteger(x),fail=m=>{throw new Error(m)};
 const norm=s=>String(s??'').toLowerCase().trim().replace(/ё/g,'е').replace(/[^а-яa-z0-9]/gi,'');
 const known=new Set(BafiaCrocodileWords.map(norm));
 function distance(a,b){const d=Array.from({length:a.length+1},()=>Array(b.length+1).fill(0));for(let i=0;i<=a.length;i++)d[i][0]=i;for(let j=0;j<=b.length;j++)d[0][j]=j;for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++){d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]===b[j-1]?0:1));if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])d[i][j]=Math.min(d[i][j],d[i-2][j-2]+1)}return d[a.length][b.length]}
 function feedback(guess,word){const a=norm(guess),b=norm(word);if(a===b)return 'correct';return a.length>=3&&b.length>=3&&distance(a,b)<=(b.length>=8?2:1)?'close':'wrong'}
 async function commitment(mid,round,who,word,salt){if(typeof mid!=='string'||!integer(round)||round<1||round>6||!slot(who)||typeof word!=='string'||word.length>45||!known.has(norm(word))||!saltRx.test(salt))fail('Некорректное слово.');const data=new TextEncoder().encode('bafia-crocodile-v1|'+mid+'|'+round+'|'+who+'|'+norm(word)+'|'+salt);return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),x=>x.toString(16).padStart(2,'0')).join('')}
 function validStrokes(xs){if(!Array.isArray(xs)||xs.length>150)return false;let len=0;for(const x of xs){if(!x||!integer(x.c)||x.c<0||x.c>8||![3,7,13,6,14,26].includes(x.w)||typeof x.e!=='boolean'||typeof x.p!=='string'||x.p.length<4||x.p.length%4!==0||!(/^[0-9a-z]+$/).test(x.p))return false;len+=x.p.length;if(len>18000)return false;for(let i=0;i<x.p.length;i+=2)if(parseInt(x.p.slice(i,i+2),36)>1000)return false}return true}
 const validText=x=>typeof x==='string'&&x.trim().length>0&&x.length<=80;
 const validGuess=x=>x&&slot(x.from)&&typeof x.id==='string'&&/^[a-f0-9-]{36}$/.test(x.id)&&validText(x.text)&&Number.isFinite(x.at);
 const validResult=x=>x&&['correct','timeout','skip'].includes(x.reason)&&(x.word===null||typeof x.word==='string'&&known.has(norm(x.word)))&&integer(x.reward)&&x.reward>=0&&x.reward<=400&&integer(x.remaining)&&x.remaining>=0&&x.remaining<=60&&(x.recipient===null||slot(x.recipient));
 function validOnline(s){return !!s&&integer(s.round)&&s.round>=1&&s.round<=6&&slot(s.opening)&&slot(s.drawer)&&s.drawer===(s.opening+(s.round-1))%2&&['choose','draw','result','finished'].includes(s.phase)&&Array.isArray(s.scores)&&s.scores.length===2&&s.scores.every(x=>integer(x)&&x>=0&&x<=2400)&&Array.isArray(s.used)&&s.used.length<=6&&s.used.every(w=>typeof w==='string'&&known.has(norm(w)))&&integer(s.seq)&&s.seq>=0&&validStrokes(s.strokes)&&Number.isFinite(s.deadline)&&integer(s.length)&&s.length>=0&&s.length<=45&&(s.commit===null||typeof s.commit==='string'&&hex.test(s.commit))&&(s.pending===null||validGuess(s.pending))&&Array.isArray(s.log)&&s.log.length<=24&&s.log.every(x=>validGuess(x)&&['correct','close','wrong'].includes(x.feedback))&&(s.result===null||validResult(s.result))&&Array.isArray(s.ready)&&s.ready.length===2&&s.ready.every(x=>typeof x==='boolean')&&(s.winner===null||slot(s.winner)||s.winner===-1)}
 function roundState(round,opening,scores,used){return {round,opening,drawer:(opening+round-1)%2,phase:'choose',scores,used,commit:null,length:0,deadline:0,strokes:[],seq:0,pending:null,log:[],result:null,ready:[false,false],winner:null}}
 function makeOnlineMatch(invite,id){return {id,game:'crocodile',rev:0,status:'active',busyUntil:0,closedBy:null,state:roundState(1,invite.from,[0,0],[])}}
 function finish(s,reason,word=null,at=0){const remaining=Math.max(0,Math.min(60,Math.ceil((s.deadline-at)/1000))),reward=reason==='correct'?100+remaining*5:0,recipient=reason==='correct'?1-s.drawer:null;if(recipient!==null)s.scores[recipient]+=reward;if(word&&!s.used.includes(word))s.used.push(word);s.result={reason,word,reward,recipient,remaining};s.pending=null;s.phase='result';s.ready=[false,false]}
 function apply(m,who,action,t,verified=null){
  if(!m||m.game!=='crocodile'||m.status!=='active'||!slot(who)||!validOnline(m.state)||!action||action.round!==m.state.round||!Number.isFinite(t))fail('Состояние раунда изменилось.');
  let s=JSON.parse(JSON.stringify(m.state));const drawer=who===s.drawer;
  if(action.kind==='choose'){
   if(!drawer||s.phase!=='choose'||!hex.test(action.hash)||!integer(action.length)||action.length<1||action.length>45)fail('Выбор слова недоступен.');
   s.commit=action.hash;s.length=action.length;s.deadline=t+60000;s.phase='draw';
  }else if(action.kind==='draw'){
   if(!drawer||s.phase!=='draw'||t>=s.deadline||!integer(action.seq)||action.seq<=s.seq||!validStrokes(action.strokes))fail('Рисунок не принят.');
   s.strokes=action.strokes;s.seq=action.seq;
  }else if(action.kind==='guess'){
   if(drawer||s.phase!=='draw'||t>=s.deadline||s.pending||!validText(action.text)||typeof action.id!=='string'||!/^[a-f0-9-]{36}$/.test(action.id)||s.log.some(x=>x.id===action.id))fail('Ответ пока недоступен.');
   s.pending={id:action.id,from:who,text:action.text.trim(),at:t};
  }else if(action.kind==='feedback'){
   if(!drawer||s.phase!=='draw'||!s.pending||s.pending.id!==action.id||verified!==s.commit||typeof action.word!=='string'||!known.has(norm(action.word)))fail('Ответ устарел или слово не подтверждено.');
   const g=s.pending,verdict=feedback(g.text,action.word);s.log.push({...g,feedback:verdict});s.log=s.log.slice(-24);s.pending=null;
   if(verdict==='correct')finish(s,'correct',action.word,g.at);
  }else if(action.kind==='timeout'||action.kind==='skip'){
   if(s.phase!=='draw'||action.kind==='skip'&&(!drawer||s.pending||t>=s.deadline)||action.kind==='timeout'&&(t<s.deadline||(s.pending&&t<s.deadline+5000)))fail('Раунд ещё продолжается.');
   // Revealing is optional if the drawer is offline; points are never awarded.
   const word=drawer&&verified===s.commit&&typeof action.word==='string'&&known.has(norm(action.word))?action.word:null;
   finish(s,action.kind,word,t);
  }else if(action.kind==='next'){
   if(s.phase!=='result'||s.ready[who])fail('Ожидаем второго игрока.');s.ready[who]=true;
   if(s.ready.every(Boolean)){if(s.round<6)s=roundState(s.round+1,s.opening,s.scores,s.used);else{s.phase='finished';s.winner=s.scores[0]===s.scores[1]?-1:s.scores[0]>s.scores[1]?0:1}}
  }else fail('Неизвестное действие.');
  if(!validOnline(s)||JSON.stringify(s).length>36000)fail('Достигнут предел данных раунда.');
  return {...m,rev:m.rev+1,state:s,status:s.phase==='finished'?'finished':'active'};
 }
 return {commitment,makeOnlineMatch,validOnline,apply,validStrokes,feedback};
})();
