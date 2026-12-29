import { initializeApp, getApps } from 'firebase/app';
import { initializeAuth, getAuth, browserLocalPersistence, signInAnonymously } from 'firebase/auth';
import { getDatabase, ref, onValue, runTransaction, goOnline, goOffline, serverTimestamp, get, set, remove, query, orderByChild, startAt, limitToLast } from 'firebase/database';
import { BafiaPoolEngine } from './BilliardsEngine';
import { BafiaDartsEngine } from './DartsEngine';
import { BafiaMatch3Engine } from './Match3Engine';
import { BafiaBowlingEngine } from './BowlingEngine';
import { BafiaGuessEngine } from './GuessEngine';
import { BafiaCrocodileEngine } from './CrocodileEngine';

const BafiaFirebaseConfig={
 apiKey:"AIzaSyCT2C4DGEeyz_zWKuePZRoRe0rI0cWiKrQ",
 authDomain:"bafia-minigames.firebaseapp.com",
 databaseURL:"https://bafia-minigames-default-rtdb.europe-west1.firebasedatabase.app",
 projectId:"bafia-minigames",appId:"1:508423522267:web:3d8998bbc18b6a471bc9fe",
};
const sessions=new WeakMap();
const prefPrefix='bafia.pool.online.v1.';
const hashRx=/^[a-f0-9]{64}$/;
const clone=x=>x==null?null:JSON.parse(JSON.stringify(x));
const idOf=app=>String(app?.user?.playerObjectId??'').trim();
async function hashId(s){const a=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(String(s)));return [...new Uint8Array(a)].map(n=>n.toString(16).padStart(2,'0')).join('');}
const gameOf=v=>v==='crocodile'?'crocodile':v==='guess'?'guess':v==='bowling'?'bowling':v==='match3'?'match3':v==='darts'?'darts':'pool';
const fail=m=>{throw new Error(m);};
function makeMatch(invite){
 if(invite.game==='crocodile')return BafiaCrocodileEngine.makeOnlineMatch(invite,crypto.randomUUID());
 if(invite.game==='guess')return BafiaGuessEngine.makeOnlineMatch(invite,crypto.randomUUID());
 if(invite.game==='bowling')return BafiaBowlingEngine.makeOnlineMatch(invite,crypto.randomUUID());
 if(invite.game==='match3')return BafiaMatch3Engine.makeOnlineMatch(invite,crypto.randomUUID());
 const game=gameOf(invite.game),state=game==='darts'?BafiaDartsEngine.create():BafiaPoolEngine.create();
 state.turn=invite.from;
 if(game==='darts'){state.turnStart=state.scores[state.turn];state.message='Игрок '+(state.turn+1)+' — ваш ход';}
 else state.message='Игрок '+(state.turn+1)+' — разбой';
 return {id:crypto.randomUUID(),game,rev:0,state,lastThrow:null,lastShot:null,busyUntil:0,status:'active',closedBy:null};
}
function parseEnvelope(value){
 if(value==null)return null;
 if(typeof value.payload!=='string'||value.payload.length>45000||!Number.isSafeInteger(value.version)||value.version<1)fail('Некорректное состояние мини-игр.');
 const p=JSON.parse(value.payload);
 if(p===null)return null;
 if(!hashRx.test(p.a)||!hashRx.test(p.b)||p.a===p.b||typeof p.linked!=='boolean')fail('Некорректная связь игроков.');
 if(p.invite&&(!['pending','accepted','declined','cancelled'].includes(p.invite.status)||![0,1].includes(p.invite.from)||!Number.isFinite(p.invite.expiresAt)||typeof p.invite.id!=='string'))fail('Некорректное приглашение.');
 if(p.match&&(!Number.isSafeInteger(p.match.rev)||!['active','finished','closed'].includes(p.match.status)||(p.match.game==='crocodile'?!BafiaCrocodileEngine.validOnline(p.match.state):p.match.game==='guess'?!BafiaGuessEngine.validOnline(p.match.state):p.match.game==='bowling'?!BafiaBowlingEngine.validOnline(p.match.state):p.match.game==='match3'?!BafiaMatch3Engine.validOnline(p.match.state):(![0,1].includes(p.match.state?.turn)||!Array.isArray(p.match.state?.scores)))||!Number.isFinite(p.match.busyUntil)))fail('Некорректная партия.');
 return p;
}

// Each experimental window loads its own Firebase client. The bundled
// browserLocalPersistence keeps polling on iOS even after goOffline(db).
// Undo only this auth instance's storage subscription. Keep credentials.
const watchedPoolAuth = new WeakSet<object>();
function watchPoolAuthClose(signal: AbortSignal | undefined, auth: any) {
  if(!signal || watchedPoolAuth.has(auth)) return;
  watchedPoolAuth.add(auth);
  const stop = () => {
    const manager = auth.persistenceManager;
    if(manager?.fullUserKey && typeof manager.boundEventHandler === 'function')
      manager.persistence?._removeListener?.(manager.fullUserKey, manager.boundEventHandler);
  };
  if(signal.aborted) stop();
  else signal.addEventListener('abort',stop,{once:true});
}
export function getBafiaPoolOnline(app){
 const id=idOf(app),old=sessions.get(app);
 if(old&&old.id===id&&!old.session.disposed)return old.session;
 old?.session.dispose();
 const session=makeSession(app,id);sessions.set(app,{id,session});return session;
}
function makeSession(app,id){
 let disposed=false,initialized=false,hash='',uid='',fb=null,auth=null,db=null,approved=false,connected=false,offset=0;
 let pair=null,view=null,inbox=[],mail={},error='',enabled=true,touched=false,connecting=null,pairId='',pairOff=null,mailOff=null;
 let offs=[],expiryTimer=null;
 let pairLoaded=false,pairVersion=0,directBusy=false;
 const listeners=new Set(),dismissed=new Set();
 const current=()=>!disposed&&app?.isAlive!==false&&idOf(app)===id;
 const check=()=>{if(!current())fail('Профиль изменился. Откройте мини-игры заново.');};
 const now=()=>Date.now()+offset;
 const emit=()=>{if(current())for(const cb of [...listeners])try{cb(clone(view));}catch(e){console.warn('Minigame subscriber',e);}};
 const slot=p=>p?.a===hash?0:p?.b===hash?1:-1;
 const path=()=>ref(db,'auto/pairs/'+pairId);
 const ptrKey=()=> 'bafia.firebase.pair.v1.'+hash;

 let presenceTimer=null;
 const availabilityStops=new Set();
 function presenceRef(){return ref(db,'auto/presence/'+hash+'/'+uid);}
 function syncPresence(){
  if(!current()||!approved||!connected)return;
  const active=enabled&&document.visibilityState!=='hidden';
  if(!active)return remove(presenceRef()).catch(()=>{});
  return set(presenceRef(),{seenAt:serverTimestamp(),crocodile:true}).catch(()=>{
   if(current()&&connected&&enabled&&document.visibilityState!=='hidden')return set(presenceRef(),{seenAt:serverTimestamp()}).catch(()=>{});
  });
 }
 function startPresence(){
  document.addEventListener('visibilitychange',syncPresence);
  presenceTimer=setInterval(()=>{if(document.visibilityState!=='hidden'&&enabled)void syncPresence();},15000);
  void syncPresence();
 }
 function presenceQuery(target){return query(ref(db,'auto/presence/'+target),orderByChild('seenAt'),limitToLast(1));}
 function freshPresence(records){
  return current()&&approved&&connected&&Object.values(records||{}).some(row=>Number.isFinite(row?.seenAt)&&row.seenAt<=now()+5000&&row.seenAt>now()-45000);
 }
 async function requireAvailable(target,kind='pool'){
  if(target===hash)fail('Нельзя пригласить себя.');
  if(!current()||!approved||!connected)fail('Нет соединения с Firebase.');
  const snap=await get(presenceQuery(target));
  check();
  if(!freshPresence(snap.val()))fail('Игрок сейчас недоступен для мини-игр.');
  if(kind==='crocodile'&&!Object.values(snap.val()||{}).some(row=>row?.crocodile===true&&Number.isFinite(row.seenAt)&&row.seenAt<=now()+5000&&row.seenAt>now()-45000))fail('Для Крокодила обоим игрокам нужна новая версия Бафии.');
 }
 function watchPlayerAvailable(playerId,callback){
  let stopped=false,unsub=null,tick=null,last=false,records=null;
  const report=()=>{if(!stopped){const value=freshPresence(records);if(value!==last){last=value;callback(value);}}};
  const stop=()=>{if(stopped)return;stopped=true;unsub?.();clearInterval(tick);availabilityStops.delete(stop);};
  availabilityStops.add(stop);
  callback(false);
  void (async()=>{
   try{
    await ready;
    if(stopped||!current()||!approved)return;
    const target=await hashId(playerId);
    if(stopped||!current()||target===hash)return;
    unsub=onValue(presenceQuery(target),snap=>{records=snap.val();report();},()=>{records=null;report();});
    tick=setInterval(report,1000);
   }catch{records=null;report();}
  })();
  return stop;
 }
 function pending(inv){return inv?.status==='pending'&&inv.expiresAt>now();}
 function recompute(){
  if(expiryTimer)clearTimeout(expiryTimer);expiryTimer=null;
  view=null;inbox=[];
  const s=slot(pair),inv=pair?.invite;
  if(approved&&s>=0){
    const other=s===0?pair.b:pair.a,actual=inv?.status==='pending'&&!pending(inv)?{...inv,status:'cancelled'}:inv;
    if(pair.linked)view={slot:s,peerHash:other,invite:actual??null,match:pair.match??null,serverNow:now()};
    else if(pending(inv)&&inv.from===s)view={slot:s,peerHash:null,invite:inv,match:null,serverNow:now()};
  }
  // If the same two players invite each other simultaneously, choose
  // exactly one invitation to display. Different peers remain suppressed.
  const outgoingPeer=view&&!view.peerHash&&pair&&!pair.linked&&pending(inv)&&inv.from===s
    ?(s===0?pair.b:pair.a):null;
  if(approved&&enabled&&(!view||outgoingPeer))for(const m of Object.values(mail)){
   if(m&&m.expiresAt>now()&&!dismissed.has(m.inviteId)&&hashRx.test(m.fromHash)&&typeof m.pairId==='string'&&typeof m.fromUid==='string'){
     if(view&&(m.fromHash!==outgoingPeer||hash<=m.fromHash))continue;
     inbox.push({inviteId:m.inviteId,peerHash:m.fromHash,expiresAt:m.expiresAt,game:gameOf(m.game),pairId:m.pairId,fromUid:m.fromUid});
   }
  }
  inbox.sort((a,b)=>b.expiresAt-a.expiresAt);
  const times=[...(pending(inv)?[inv.expiresAt]:[]),...inbox.map(x=>x.expiresAt)];
  if(times.length)expiryTimer=setTimeout(recompute,Math.max(10,Math.min(...times)-now()+10));
  emit();
 }
 function remember(){try{if(pairId)localStorage.setItem(ptrKey(),pairId);else localStorage.removeItem(ptrKey());}catch{}}
 function clearPair(){pairOff?.();pairOff=null;pairId='';pair=null;pairLoaded=false;pairVersion=0;remember();recompute();}
 function listenPair(id){
  pairOff?.();pairOff=null;pairId=id;pair=null;pairLoaded=false;pairVersion=0;remember();
  const off=onValue(path(),s=>{
   if(!current()||pairId!==id)return;
   try{const raw=s.val(),next=parseEnvelope(raw);const wasPending=view?.invite?.status==='pending'&&!view.peerHash;
    if(!next){if(wasPending)error='Приглашение отклонено или отменено.';clearPair();return;}
    if(raw.version<pairVersion)return;
    pairVersion=raw.version;pair=next;pairLoaded=true;error='';recompute();
   }catch(e){error=String(e.message||e);clearPair();}
  },()=>{if(current()&&pairId===id){error='Связь завершена или больше недоступна.';clearPair();}});
  // Guard a synchronous initial callback that already cleared the pair.
  if(pairId===id)pairOff=off;else off();
 }
 function watchInbox(){
  mailOff?.();mailOff=null;
  const q=query(ref(db,'auto/mail/'+hash),orderByChild('expiresAt'),startAt(now()-1000),limitToLast(8));
  mailOff=onValue(q,s=>{if(current()){mail=s.val()||{};recompute();}},()=>{if(current()){mail={};recompute();}});
 }
 function persistPref(){if(hash)try{localStorage.setItem(prefPrefix+hash+'.incoming',enabled?'1':'0');}catch{}}
 async function init(){
  try{
   if(!id)return;
   hash=await hashId(id);check();if(touched)persistPref();else enabled=localStorage.getItem(prefPrefix+hash+'.incoming')!=='0';
   const name='bafia-minigames-'+hash;
   fb=getApps().find(a=>a.name===name)||initializeApp(BafiaFirebaseConfig,name);
   try{auth=initializeAuth(fb,{persistence:browserLocalPersistence});}catch{auth=getAuth(fb);}
   await auth.authStateReady();watchPoolAuthClose(app.closeSignal,auth);check();
   const user=auth.currentUser||(await signInAnonymously(auth)).user;check();uid=user.uid;
   db=getDatabase(fb);goOnline(db);
   offs.push(onValue(ref(db,'.info/serverTimeOffset'),s=>{if(current()&&Number.isFinite(s.val()))offset=s.val();}));
   offs.push(onValue(ref(db,'.info/connected'),s=>{if(current()){connected=!!s.val();void syncPresence();emit();}}));
   await set(ref(db,'auto/profiles/'+uid),hash);check();
   approved=true;watchInbox();startPresence();
   const stored=localStorage.getItem(ptrKey());if(stored&&/^[a-f0-9-]{36}$/i.test(stored))listenPair(stored);
  }catch(e){if(current())error='Не удалось подключиться к Firebase. '+String(e.message||e).slice(0,130);}
  finally{initialized=true;emit();}
 }
 app.closeSignal?.addEventListener('abort',dispose,{once:true});
 const ready=init();
 const getError=()=>error||(!approved&&initialized?'Не удалось подключиться к Firebase.':approved&&!connected?'Связь с Firebase восстанавливается…':'');
 async function change(fn,overrides=null,guardRetry=pair?.invite?.status==='pending'||pair?.invite?.game==='crocodile'){
  await ready;check();if(!approved||!connected)fail('Нет соединения с Firebase.');if(!pairId)fail('Связь не найдена.');
  const pid=pairId,requestTime=now(),target=ref(db,'auto/pairs/'+pid);
  try{
   let aborted;
   const update=raw=>{
    check();if(!raw)fail('Приглашение или связь больше недоступны.');
    const p=parseEnvelope(raw),next=fn(clone(p),requestTime);
    if(next===null)return null;
    return {...raw,...(overrides||{}),version:raw.version+1,updatedBy:uid,updatedAt:serverTimestamp(),payload:JSON.stringify(next)};
   };
   // A retry runs outside the original promise executor. Abort it through
   // Firebase's supported return value, then propagate the validation error.
   const result=await runTransaction(target,guardRetry?(raw=>{
    try{return update(raw);}catch(e){aborted=e;return undefined;}
   }):update,{applyLocally:false});
   if(aborted)throw aborted;
   if(!result.committed)fail('Действие не подтверждено.');
   check();
   if(pairId===pid){
    // onValue may already have delivered the peer's later transaction.
    const raw=result.snapshot.val();
    if(!raw)clearPair();
    else if(raw.version>=pairVersion){
     const next=parseEnvelope(raw);
     if(!next)clearPair();
     else {pairVersion=raw.version;pair=next;error='';recompute();}
    }
   }
   return clone(view);
  }catch(e){if(current()){error=String(e.message||e).slice(0,200);emit();}throw e;}
 }
 function checkPair(p){const s=slot(p);if(s<0||!p.linked)fail('Сначала подтвердите приглашение.');return s;}
 function checkInvite(p,inviteId){const s=slot(p);if(s<0||!pending(p.invite)||p.invite.id!==inviteId)fail('Приглашение уже завершено или истекло.');return s;}
 function checkGame(p,mid,rev,kind,t){
  const s=checkPair(p),m=p.match;
  if(!m||m.id!==mid||m.rev!==rev)fail('Состояние партии изменилось. Попробуйте ещё раз.');
  if(m.status!=='active'||m.state.winner!==null)fail('Игра завершена.');
  if(m.busyUntil>t)fail('Дождитесь завершения предыдущего хода.');
  if(m.state.turn!==s)fail('Сейчас ход напарника.');
  if(gameOf(m.game)!==kind)fail('Это другая мини-игра.');
  return {s,m};
 }
 function newInvite(s,kind,inviteId,t){return {id:inviteId,from:s,status:'pending',expiresAt:t+120000,game:gameOf(kind)};}
 async function createDirectInvite(playerId,kind='pool'){
  if(directBusy)fail('Уже обрабатывается приглашение.');
  directBusy=true;
  try{
  await ready;check();if(!approved||!connected)fail('Нет соединения с Firebase.');
  const target=await hashId(playerId),inviteId=crypto.randomUUID(),pid=crypto.randomUUID();
  await requireAvailable(target,kind);
  if(view?.match?.status==='active'||pending(view?.invite))fail('Сначала завершите текущую игру или приглашение.');
  if(pairId)await dropPair();
  const t=now(),inv=newInvite(0,kind,inviteId,t),p={a:hash,b:target,linked:false,invite:inv,match:null};
  const dst=ref(db,'auto/pairs/'+pid),messageRef=ref(db,'auto/mail/'+target+'/'+uid);
  await set(dst,{aUid:uid,bUid:'',aHash:hash,bHash:target,expiresAt:inv.expiresAt,version:1,updatedBy:uid,updatedAt:serverTimestamp(),payload:JSON.stringify(p)});
  try{check();await set(messageRef,{pairId:pid,inviteId,fromUid:uid,fromHash:hash,game:inv.game,expiresAt:inv.expiresAt});}
  catch(e){try{await remove(dst);}catch{}throw e;}
  check();
  listenPair(pid);
  // A recipient may have already accepted or declined before the sender
  // receives the mail write acknowledgement. Never overwrite its snapshot.
  if(pairId!==pid)fail('Приглашение отклонено или отменено.');
  if(!pairLoaded){pair=p;recompute();}
  return {view:clone(view),inviteId};
  }finally{directBusy=false;}
 }
 async function acceptDirectInvite(arg){
  if(directBusy)fail('Уже обрабатывается приглашение.');
  directBusy=true;
  try{return await acceptIncoming(arg);}finally{directBusy=false;}
 }
 async function acceptIncoming(arg){
  check();
  if(!enabled)fail('Приглашения отключены.');
  const m=inbox.find(x=>x.inviteId===arg.inviteId&&x.peerHash===arg.peerHash&&gameOf(arg.game)===gameOf(x.game));
  if(!m)fail('Приглашение уже завершено или истекло.');
  if(view?.match?.status==='active')fail('Сначала завершите текущую игру.');
  // In a crossed invitation, withdraw only the still-pending outgoing offer.
  if(pairId){
   const outgoing=pair?.invite,other=pair?.b;
   if(!pair||pair.linked||other!==m.peerHash||!pending(outgoing)||outgoing.from!==slot(pair))fail('Приглашение изменилось.');
   await cancel(outgoing.id);
   try{await remove(ref(db,'auto/mail/'+other+'/'+uid));}catch{}
   check();
  }
  // Obtain the current pending pair before the transaction so the first
  // callback has a populated local cache.
  const dst=ref(db,'auto/pairs/'+m.pairId),snap=await get(dst);check();
  const raw=snap.val(),p=parseEnvelope(raw);if(!p||p.linked||p.b!==hash||p.a!==m.peerHash||raw.aUid!==m.fromUid||raw.bUid!==''||!pending(p.invite)||p.invite.id!==m.inviteId)fail('Приглашение уже завершено или истекло.');
  listenPair(m.pairId);
  try{
   const deadline=Date.now()+8000;
   while(!pairLoaded&&pairId===m.pairId&&Date.now()<deadline){await new Promise(r=>setTimeout(r,30));check();}
   if(!pairLoaded||pairId!==m.pairId)fail('Приглашение уже завершено или истекло.');
   const next=await change((p,t)=>{
   const s=checkInvite(p,arg.inviteId);if(p.linked||s===p.invite.from||p.a!==m.peerHash||gameOf(arg.game)!==gameOf(p.invite.game))fail('Недействительное приглашение.');
   p.linked=true;p.invite.status='accepted';p.match=makeMatch(p.invite);return p;
  },{bUid:uid});
  recompute();
  try{await remove(ref(db,'auto/mail/'+hash+'/'+m.fromUid));}catch{}return clone(view);
  }catch(e){clearPair();throw e;}
 }
 async function declineDirectInvite(arg){
  const m=inbox.find(x=>x.inviteId===arg.inviteId&&x.peerHash===arg.peerHash);if(!m)return null;
  const dst=ref(db,'auto/pairs/'+m.pairId);
  try{await remove(dst);}catch{}
  try{await remove(ref(db,'auto/mail/'+hash+'/'+m.fromUid));}catch{}
  dismissed.add(m.inviteId);recompute();return null;
 }
 async function invite(playerId,kind='pool'){
  const target=await hashId(playerId),iid=crypto.randomUUID();
  await ready;await requireAvailable(target,kind);
  return change((p,t)=>{const s=checkPair(p);if((s===0?p.b:p.a)!==target)fail('Сейчас связан другой игрок.');if(pending(p.invite)||p.match?.status==='active')fail('Сначала завершите текущую игру или приглашение.');p.invite=newInvite(s,kind,iid,t);return p;});
 }
 function reply(iid,accept){return change(p=>{const s=checkInvite(p,iid);if(!p.linked||s===p.invite.from)fail('Ответить может только приглашённый игрок.');if(accept&&p.match?.status==='active')fail('Сначала завершите текущую игру.');p.invite.status=accept?'accepted':'declined';if(accept)p.match=makeMatch(p.invite);return p;});}
 function cancel(iid){return change(p=>{const s=checkInvite(p,iid);if(s!==p.invite.from)fail('Отменить может только отправитель.');if(!p.linked)return null;p.invite.status='cancelled';return p;});}
 function shoot(mid,rev,angle,power){
  if(!Number.isFinite(angle)||Math.abs(angle)>1e6||!Number.isFinite(power)||power<=0||power>1)fail('Недействительный удар.');
  return change((p,t)=>{const {m}=checkGame(p,mid,rev,'pool',t);const a=angle%(Math.PI*2),startState=clone(m.state),state=clone(startState);
   if(!BafiaPoolEngine.shoot(state,a,power))fail('Удар сейчас невозможен.');
   let frames=0;while(state.moving&&frames<1082){BafiaPoolEngine.step(state,1/60);frames++;}if(state.moving)fail('Расчёт удара не завершён.');
   const durationMs=Math.max(1,Math.ceil(frames*1000/60)),startedAt=t,nrev=rev+1;
   p.match={...m,rev:nrev,state,lastShot:{rev:nrev,angle:a,power,startState,durationMs,startedAt},busyUntil:startedAt+durationMs,status:state.winner===null?'active':'finished',closedBy:null};return p;
  });
 }
 function throwDart(mid,rev,x,y){
  if(!Number.isFinite(x)||!Number.isFinite(y)||Math.abs(x)>1.23||Math.abs(y)>1.23)fail('Недействительный бросок.');
  return change((p,t)=>{const {s,m}=checkGame(p,mid,rev,'darts',t);const state=clone(m.state);
   if(!BafiaDartsEngine.throwDart(state,x,y))fail('Бросок сейчас невозможен.');const nrev=rev+1,durationMs=285;
   p.match={...m,rev:nrev,state,lastThrow:{rev:nrev,x,y,player:s,startedAt:t,durationMs},busyUntil:t+durationMs,status:state.winner===null?'active':'finished',closedBy:null};return p;
  });
 }
 function readyGem(mid){return change((p,t)=>{const who=checkPair(p);if(p.match?.id!==mid)fail('Партия не найдена.');p.match=BafiaMatch3Engine.readyOnlineMatch(p.match,who,t);return p;});}
 function moveGem(mid,seq,a,b){return change((p,t)=>{const who=checkPair(p);if(p.match?.id!==mid)fail('Партия не найдена.');p.match=BafiaMatch3Engine.moveOnlineMatch(p.match,who,seq,a,b,t);return p;});}
 function throwBowling(mid,rev,shot){if(!BafiaBowlingEngine.validShot(shot))fail('Недействительный бросок.');return change((p,t)=>{const {s,m}=checkGame(p,mid,rev,'bowling',t);p.match=BafiaBowlingEngine.onlineThrow(m,s,shot,t);return p;});}
 async function guessAction(mid,rev,action){
  const who=view?.slot;
  if(who!==0&&who!==1)fail('Нет активного игрока.');
  const verified=action?.kind==='reveal'?await BafiaGuessEngine.commitment(mid,who,action.id,action.salt):null;
  return change(p=>{const s=checkPair(p);if(p.match?.id!==mid||s!==who)fail('Партия изменилась.');p.match=BafiaGuessEngine.apply(p.match,s,rev,action,verified);return p;});
 }
 async function crocodileAction(mid,action){
  const who=view?.slot;
  if(who!==0&&who!==1||!action)fail('Нет активного игрока.');
  const verified=typeof action.word==='string'&&typeof action.salt==='string'&&['feedback','timeout','skip'].includes(action.kind)
    ?await BafiaCrocodileEngine.commitment(mid,action.round,who,action.word,action.salt):null;
  return change((p,t)=>{const s=checkPair(p);if(p.match?.id!==mid||s!==who)fail('Партия изменилась.');p.match=BafiaCrocodileEngine.apply(p.match,s,action,t,verified);return p;},null,true);
 }
 function leave(mid){return change(p=>{const s=checkPair(p);if(!p.match||p.match.id!==mid)fail('Партия не найдена.');if(p.match.status==='active')p.match={...p.match,status:'closed',closedBy:s,busyUntil:0};return p;});}
 async function unpair(){
  if(directBusy)fail('Уже обрабатывается приглашение.');
  directBusy=true;
  try{return await dropPair();}finally{directBusy=false;}
 }
 async function dropPair(){
  const p=pair,pid=pairId;if(!pid)return null;
  if(!p||!pairLoaded)fail('Дождитесь загрузки текущей связи.');
  if(p?.match?.status==='active')fail('Сначала завершите игру.');
  // A peer can accept while this sender still sees a pending offer.
  // Check again in the same transaction that removes the pair.
  await change(latest=>{
   if(pairId!==pid||slot(latest)<0||latest.linked!==p.linked||
      latest.invite?.id!==p.invite?.id||latest.match?.id!==p.match?.id||
      latest.match?.status==='active')fail('Состояние связи изменилось.');
   return null;
  });
  if(!p.linked&&p.a===hash&&current())try{await remove(ref(db,'auto/mail/'+p.b+'/'+uid));}catch{}
  return null;
 }
 function dispose(){if(disposed)return;if(approved&&connected)void remove(presenceRef()).catch(()=>{});disposed=true;app.closeSignal?.removeEventListener('abort',dispose);clearInterval(presenceTimer);document.removeEventListener('visibilitychange',syncPresence);for(const stop of [...availabilityStops])stop();for(const off of offs)off();offs=[];pairOff?.();mailOff?.();if(expiryTimer)clearTimeout(expiryTimer);if(db)goOffline(db);listeners.clear();}
 return {
  get disposed(){return disposed;},get isReady(){return initialized;},get hasPair(){return !!view;},get canInvite(){return approved&&connected;},
  getView:()=>clone(view), getError,getCode:()=>null,
  subscribe(cb){listeners.add(cb);try{cb(clone(view));}catch{}return()=>listeners.delete(cb);},dispose,
  getIncomingInvitesEnabled:()=>enabled,setIncomingInvitesEnabled(v){enabled=!!v;touched=true;persistPref();void syncPresence();recompute();return enabled;},
  getIncomingDirectInvites:()=>clone(inbox),dismissDirectInvite(iid){dismissed.add(iid);recompute();return true;},
  hashPlayerId:hashId,matchesPeer:async x=>view?.peerHash===await hashId(x),matchesAutoPeer:async(x,h)=>h===await hashId(x),matchesDirectPeer:async(x,h)=>h===await hashId(x),
  watchPlayerAvailable,pollNow:async()=>{await ready;return clone(view);},createDirectInvite,acceptDirectInvite,declineDirectInvite,invite,reply,cancel,shoot,throwDart,readyGem,moveGem,throwBowling,guessAction,crocodileAction,leave,unpair
 };
}
