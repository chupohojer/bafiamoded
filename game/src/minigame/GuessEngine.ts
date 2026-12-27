// A private choice is represented by a salted commitment, not a player ID.
export const BafiaGuessEngine = (()=>{
 const hex=/^[0-9a-f]{64}$/;const saltRx=/^[0-9a-f]{32}$/; const slot=s=>s===0||s===1;
 const person=x=>Number.isInteger(x)&&x>=0&&x<24;
 const fail=m=>{throw new Error(m)};
 async function commitment(mid,who,id,salt){
  if(!slot(who)||!person(id)||!saltRx.test(salt))fail('Некорректный выбор.');
  const data=new TextEncoder().encode('bafia-guess-v1|'+mid+'|'+who+'|'+id+'|'+salt);
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),x=>x.toString(16).padStart(2,'0')).join('');
 }
 function makeOnlineMatch(invite,id){return {id,game:'guess',rev:0,status:'active',busyUntil:0,closedBy:null,state:{phase:'select',turn:invite.from,commits:[null,null],question:null,log:[],guess:null,reveal:null,guessReveal:null,winner:null}};}
 function validOnline(s){return !!s&&slot(s.turn)&&['select','ask','answer','resolve','reveal','finished'].includes(s.phase)&&Array.isArray(s.commits)&&s.commits.length===2&&s.commits.every(h=>h===null||typeof h==='string'&&hex.test(h))&&Array.isArray(s.log)&&s.log.length<=80&&s.log.every(x=>x&&slot(x.from)&&typeof x.text==='string'&&x.text.length>0&&x.text.length<=140&&typeof x.answer==='boolean')&&(s.question===null||s.question&&slot(s.question.from)&&typeof s.question.text==='string'&&s.question.text.length>0&&s.question.text.length<=140)&&(s.guess===null||person(s.guess))&&(s.reveal===null||person(s.reveal.id)&&slot(s.reveal.from)&&saltRx.test(s.reveal.salt))&&(s.guessReveal==null||person(s.guessReveal.id)&&s.guessReveal.from===s.turn&&saltRx.test(s.guessReveal.salt))&&(s.winner===null||slot(s.winner))}
 function apply(m,who,rev,action,verifiedCommit=null){
  if(!m||m.game!=='guess'||m.status!=='active'||m.rev!==rev||!slot(who)||!validOnline(m.state)||!action)fail('Состояние партии изменилось.');
  const s=JSON.parse(JSON.stringify(m.state));const other=1-who;
  if(action.kind==='commit'){
   if(s.phase!=='select'||s.commits[who]!==null||typeof action.hash!=='string'||!hex.test(action.hash))fail('Персонаж уже выбран или выбор недоступен.');
   s.commits[who]=action.hash;if(s.commits.every(Boolean))s.phase='ask';
  }else if(action.kind==='ask'){
   if(s.phase!=='ask'||s.turn!==who||s.log.length>=80||typeof action.text!=='string')fail('Сейчас нельзя задавать вопрос.');const text=action.text.trim();if(!text||text.length>140)fail('Вопрос должен быть не длиннее 140 символов.');s.question={from:who,text};s.phase='answer';
  }else if(action.kind==='answer'){
   if(s.phase!=='answer'||s.turn!==other||s.question?.from!==other||typeof action.answer!=='boolean')fail('Сейчас нельзя отвечать.');s.log.push({...s.question,answer:action.answer});s.phase='resolve';
  }else if(action.kind==='next'){
   if(s.phase!=='resolve'||s.turn!==who)fail('Сейчас нельзя передать ход.');s.phase='ask';s.turn=other;s.question=null;
  }else if(action.kind==='guess'){
   if(!['ask','resolve'].includes(s.phase)||s.turn!==who||!person(action.id))fail('Сейчас нельзя угадывать.');s.guess=action.id;s.phase='reveal';
  }else if(action.kind==='reveal'){
   if(s.phase!=='reveal'||!person(action.id)||!saltRx.test(action.salt)||verifiedCommit!==s.commits[who])fail('Не удалось подтвердить загаданного персонажа.');
   if(!s.reveal){
    if(who===s.turn)fail('Ожидаем подтверждение соперника.');
    s.reveal={from:who,id:action.id,salt:action.salt};
   }else{
    if(who!==s.turn||s.guessReveal||s.reveal.from!==other)fail('Выбор уже подтверждён.');
    s.guessReveal={from:who,id:action.id,salt:action.salt};
    s.winner=s.guess===s.reveal.id?who:other;s.phase='finished';
   }
  }else fail('Неизвестный ход.');
  return {...m,rev:rev+1,state:s,status:s.phase==='finished'?'finished':'active'};
 }
 return {commitment,makeOnlineMatch,validOnline,apply,person};
})();
