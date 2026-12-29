'use strict';
const $=id=>document.getElementById(id),canvas=$('canvas'),ctx=canvas.getContext('2d');
const palette=['#322d30','#a93446','#e17c30','#e5bc35','#43965d','#3d91b4','#826bb3','#e89aad','#8c654a'],widths=[3,7,13];
const channel='bafia-crocodile-v1',embedded=parent!==window;
const nativeGuess=embedded&&new URLSearchParams(location.search).get('nativeGuess')==='1';
if(nativeGuess){document.documentElement.classList.add('native-guess');$('guess').tabIndex=-1;$('guessForm').querySelector('button').tabIndex=-1;}
let flushOnHide=false;
let config=null,match=null,slot=-1,roundKey='',sample=0,sampledAt=performance.now(),visible=true,connected=false,busy=false,pending=null,networkMessage='',secret=null,options=[],choiceKey='',lastLog='',lastClose='',localStrokes=[],redo=[],dirty=false,seq=0,pointer=null,active=null,flushAt=0,color=0,size=7,eraser=false,toastTimer=0,lastRender=0;
const norm=s=>String(s??'').toLowerCase().trim().replace(/ё/g,'е').replace(/[^а-яa-z0-9]/gi,'');
const now=()=>sample+Math.max(0,performance.now()-sampledAt);
const state=()=>match?.state;
const mine=()=>slot===state()?.drawer;
const playing=()=>connected&&visible&&match?.status==='active'&&state()?.phase==='draw'&&mine()&&now()<state().deadline;
function post(type,data={}){if(embedded)parent.postMessage({channel,type,...data},location.origin)}
function send(action){
 if(!match||!connected||busy||pending)return false;
 pending={kind:action.kind,id:action.id,draft:action.kind==='guess'?$('guess').value:null,rev:match.rev,seenBusy:false,when:performance.now(),seq:action.seq??0};
 post('action',{action:{...action,round:state().round}});return true
}
function secretKey(){return 'bafia.crocodile.secret.v1.'+match.id+'.'+state().round+'.'+slot}
function usedKey(){return 'bafia.crocodile.choices.v1.'+match.id+'.'+slot}
function readJSON(key,fallback){try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}}
function saveJSON(key,value){try{localStorage.setItem(key,JSON.stringify(value))}catch{}}
function clearSecret(){if(!match||!state())return;try{localStorage.removeItem(secretKey())}catch{}}
function newOptions(){
 const key=usedKey(),past=readJSON(key,[]),used=new Set([...state().used,...(Array.isArray(past)?past:[])].map(norm));
 const cached=readJSON(secretKey()+'.options',null);
 if(Array.isArray(cached)&&cached.length===3&&cached.every(w=>WORD_BANK.includes(w)))return cached;
 const pool=shuffledWords(WORD_BANK.filter(w=>!used.has(norm(w))));
 const selection=pool.slice(0,3);
 saveJSON(secretKey()+'.options',selection);saveJSON(key,[...(Array.isArray(past)?past:[]),...selection].slice(-24));return selection;
}
async function choose(word){
 if(!match||state().phase!=='choose'||!mine()||pending||busy||!connected||!options.includes(word))return;
 const key=roundKey,m=match,r=state().round,bytes=new Uint8Array(16);crypto.getRandomValues(bytes);const salt=Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join('');
 try{const raw=new TextEncoder().encode('bafia-crocodile-v1|'+m.id+'|'+r+'|'+slot+'|'+norm(word)+'|'+salt);
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),n=>n.toString(16).padStart(2,'0')).join('');
 if(key!==roundKey||state()?.phase!=='choose'||pending||busy)return;
 secret={word,salt,hash};saveJSON(secretKey(),secret);
 send({kind:'choose',hash,length:word.length});render(false);
 }catch{message('Не удалось выбрать слово.')}
}
function validSecret(){return secret&&typeof secret.word==='string'&&secret.hash===state()?.commit&&typeof secret.salt==='string'}
function showClose(text='Близко!'){$('closeToast').textContent=text;clearTimeout(toastTimer);$('closeToast').hidden=false;toastTimer=setTimeout(()=>{$('closeToast').hidden=true},1800)}
function message(text){networkMessage=String(text||'').slice(0,200);renderNetwork()}
function renderNetwork(){
 const msg=networkMessage||(!connected?'Восстанавливаем соединение…':'');
 $('network').textContent=msg;$('network').hidden=!msg;
}
function countPoints(){return localStrokes.reduce((n,s)=>n+s.p.length/4,0)}
function encode(e){const r=canvas.getBoundingClientRect();if(r.width<1||r.height<1)return '';const v=(n)=>Math.max(0,Math.min(1000,Math.round(n*1000))).toString(36).padStart(2,'0');return v((e.clientX-r.left)/r.width)+v((e.clientY-r.top)/r.height)}
function decode(p,i){return [parseInt(p.slice(i,i+2),36)/1000,parseInt(p.slice(i+2,i+4),36)/1000]}
function paint(){
 const w=canvas.width,h=canvas.height;if(!w||!h)return;ctx.fillStyle='#fffdf8';ctx.fillRect(0,0,w,h);const scale=w/400;
 for(const s of localStrokes){if(!s.p||s.p.length<4)continue;let p=decode(s.p,0);ctx.strokeStyle=s.e?'#fffdf8':palette[s.c];ctx.fillStyle=ctx.strokeStyle;ctx.lineWidth=s.w*scale;ctx.lineCap='round';ctx.lineJoin='round';ctx.beginPath();if(s.p.length===4){ctx.arc(p[0]*w,p[1]*h,ctx.lineWidth/2,0,Math.PI*2);ctx.fill();continue}
 ctx.moveTo(p[0]*w,p[1]*h);for(let i=4;i<s.p.length;i+=4){p=decode(s.p,i);ctx.lineTo(p[0]*w,p[1]*h)}ctx.stroke()}
}
let layoutFrame=0;
function notifyLayout(){if(!nativeGuess||layoutFrame)return;layoutFrame=requestAnimationFrame(()=>{layoutFrame=0;post('layout')})}
window.addEventListener('resize',notifyLayout);
function resize(){notifyLayout();const r=canvas.getBoundingClientRect();if(!r.width||!r.height)return;const dpr=Math.min(devicePixelRatio||1,3),w=Math.round(r.width*dpr),h=Math.round(r.height*dpr);if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;paint()}}
new ResizeObserver(resize).observe(canvas);
function changed(){dirty=true;paint();tools()}
canvas.addEventListener('pointerdown',e=>{
 if(!playing()||pointer!==null||e.button!==0)return;
 if(localStrokes.length>=150||countPoints()>=4500){showClose('Лимит рисунка. Отмени штрих или очисти холст.');return}
 const p=encode(e);if(!p)return;e.preventDefault();pointer=e.pointerId;try{canvas.setPointerCapture(pointer)}catch{}
 active={c:color,w:eraser?size*2:size,e:eraser,p};localStrokes.push(active);redo=[];changed()
});
canvas.addEventListener('pointermove',e=>{
 if(!active||pointer!==e.pointerId||!playing())return;e.preventDefault();
 const events=e.getCoalescedEvents?.()||[];let n=countPoints();if(n>=4500)return;for(const point of events.length?events:[e]){if(n>=4500)break;const p=encode(point);if(p&&p!==active.p.slice(-4)){active.p+=p;n++}}
 if(n>=4500)showClose('Лимит рисунка. Отмени штрих или очисти холст.');
 changed()
});
function finishPointer(e){if(e.pointerId!==pointer)return;active=null;pointer=null;flushAt=0;tools()}
for(const name of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(name,finishPointer);
palette.forEach((c,i)=>{const b=document.createElement('button');b.className='swatch';b.style.setProperty('--color',c);b.setAttribute('aria-label',['Графит','Красный','Оранжевый','Жёлтый','Зелёный','Голубой','Фиолетовый','Розовый','Коричневый'][i]);b.onclick=()=>{color=i;eraser=false;tools()};$('palette').append(b)});
widths.forEach(w=>{const b=document.createElement('button');b.className='size';b.setAttribute('aria-label','Толщина '+w);const dot=document.createElement('i');dot.style.setProperty('--diameter',w+4+'px');b.append(dot);b.onclick=()=>{size=w;tools()};$('sizes').append(b)});
function tools(){document.querySelectorAll('.swatch').forEach((b,i)=>b.classList.toggle('selected',i===color&&!eraser));document.querySelectorAll('.size').forEach((b,i)=>b.classList.toggle('active',widths[i]===size));$('pen').classList.toggle('active',!eraser);$('erase').classList.toggle('active',eraser);$('undo').disabled=!playing()||!localStrokes.length||!!active;$('redo').disabled=!playing()||!redo.length||!!active;$('clear').disabled=!playing()||!localStrokes.length||!!active}
$('pen').onclick=()=>{eraser=false;tools()};$('erase').onclick=()=>{eraser=true;tools()};
$('undo').onclick=()=>{if(playing()&&!active&&localStrokes.length){redo.push(localStrokes.pop());changed();flushAt=0}};
$('redo').onclick=()=>{if(playing()&&!active&&redo.length){localStrokes.push(redo.pop());changed();flushAt=0}};
$('clear').onclick=()=>{if(playing()&&!active&&localStrokes.length){redo=localStrokes.slice().reverse();localStrokes=[];changed();flushAt=0}};
function say(name,body,kind=''){const el=document.createElement('div');el.className='msg '+kind;if(name){const b=document.createElement('b');b.textContent=name;el.append(b)}el.append(document.createTextNode(body));$('messages').append(el);return el}
function renderLog(s){
 const key=JSON.stringify([s.log,s.pending]);if(key===lastLog)return;
 const list=$('messages'),follow=!lastLog||list.scrollHeight-list.scrollTop-list.clientHeight<=4;
 const first=follow?null:Array.from(list.children).find(el=>el.dataset.guess&&el.getBoundingClientRect().bottom>list.getBoundingClientRect().top);
 const y=first?.getBoundingClientRect().top;
 lastLog=key;list.replaceChildren();
 for(const g of s.log){say(g.from===slot?'Ты':$('peerName').textContent,g.text,g.from===slot?'self':'').dataset.guess=g.id;if(g.feedback==='correct')say('','Верный ответ!','ok');if(g.feedback==='close'){say('','Близко!','close');if(g.from===slot&&lastClose!==g.id){lastClose=g.id;if(g===s.log.at(-1))showClose()}}}
 if(s.pending)say(s.pending.from===slot?'Ты':$('peerName').textContent,s.pending.text,s.pending.from===slot?'self':'').dataset.guess=s.pending.id;
 if(follow)list.scrollTop=list.scrollHeight;
 else if(first){
  const keep=Array.from(list.children).find(el=>el.dataset.guess===first.dataset.guess);
  list.scrollTop=keep?list.scrollTop+keep.getBoundingClientRect().top-y:0;
 }
}
function updateTime(){const s=state();if(!s)return;const left=s.phase==='choose'?60:s.phase==='draw'?Math.max(0,Math.min(60,Math.ceil((s.deadline-now())/1000))):(s.result?.remaining??0);$('seconds').textContent=Math.floor(left/60)+':'+String(left%60).padStart(2,'0');$('progress').style.width=left/60*100+'%';$('timer').classList.toggle('urgent',s.phase==='draw'&&left<=10)}
function render(draw=true){
 const s=state();if(!s)return;
 const isDraw=s.phase==='draw'&&mine(),isGuess=s.phase==='draw'&&!mine(),isResult=s.phase==='result'||s.phase==='finished'||match.status==='closed';document.querySelector('.game').classList.toggle('drawing',isDraw&&!isResult);document.querySelector('.game').classList.toggle('guessing',isGuess&&!isResult);
 $('me').textContent=s.scores[slot];$('them').textContent=s.scores[1-slot];$('round').textContent=s.round;$('myRole').textContent=mine()?'Рисуешь':'Угадываешь';$('otherRole').textContent=mine()?'Угадывает':'Рисует';
 $('phase').textContent=match.status==='closed'?'Матч завершён':s.phase==='choose'?'Выбор слова':mine()?'Твой ход':'Угадай рисунок';
 $('word').classList.toggle('mask',isGuess);$('word').textContent=s.phase==='choose'?(mine()?'Выбери слово':'Ожидаем слово'):isDraw?(validSecret()?secret.word:'Слово не восстановлено'):isGuess?Array.from({length:s.length},()=> '•').join(' '):s.result?.word||'Раунд завершён';
 $('choice').hidden=s.phase!=='choose'||isResult;$('result').hidden=!isResult;
 if(s.phase==='choose'&&!isResult){
  $('choiceTitle').textContent=mine()?'Что нарисуем?':'Соперник выбирает слово';
  $('choiceText').textContent=mine()?'Выбери одно из трёх слов':'';
  if(mine()&&choiceKey!==roundKey){choiceKey=roundKey;$('choices').replaceChildren();options=newOptions();for(const w of options){const b=document.createElement('button');b.className='wordbtn';b.textContent=w;b.onclick=()=>void choose(w);$('choices').append(b)}}
  else if(!mine())$('choices').replaceChildren();
  for(const b of $('choices').children)b.disabled=!connected||!!pending||busy;
 }
 $('toolbar').hidden=!isDraw||isResult||!validSecret();$('board').classList.toggle('guess',!isDraw);$('guessForm').hidden=!isGuess||isResult;$('drawActions').hidden=!isDraw||isResult;
 $('guess').disabled=!connected||busy||!!pending||!!s.pending;$('guessForm').querySelector('button').disabled=$('guess').disabled;
 $('skip').disabled=!connected||busy||!!pending||!!s.pending||now()>=s.deadline;$('chatStatus').textContent=isResult?'Раунд завершён':isDraw?(s.pending?'Проверяем ответ':'Соперник угадывает'):isGuess?(s.pending?'Проверяем ответ':'Твой ответ'):'Ожидаем выбор';
 if(isResult){const r=s.result;
  $('next').disabled=match.status==='active'&&(!connected||busy||!!pending||s.ready[slot]);
  if(match.status==='closed'){ $('resultTitle').textContent='Игра завершена';$('resultPoints').textContent='';$('resultText').textContent='Соперник вышел или матч закрыт.';$('next').textContent='Закрыть'}
  else if(s.phase==='finished'){ $('resultTitle').textContent=s.winner===-1?'Ничья':s.winner===slot?'Победа!':'Поражение';$('resultPoints').textContent=s.scores[slot]+' : '+s.scores[1-slot];$('resultText').textContent='Все шесть раундов завершены';$('next').textContent='Закрыть'}
  else { $('resultTitle').textContent=r.reason==='correct'?(r.recipient===slot?'Ты угадал':'Соперник угадал'):r.reason==='skip'?'Слово пропущено':'Время вышло';$('resultPoints').textContent=r.reward?'+'+r.reward+' очков':'0 очков';$('resultText').textContent=(r.word?'Слово: '+r.word:'Слово не раскрыто')+(r.reason==='correct'&&r.recipient!==slot?' · очки сопернику':'');$('next').textContent=s.ready[slot]?'Ждём соперника…':s.round===6?'Итоги игры':'Следующий раунд'}
 }
 renderLog(s);renderNetwork();tools();updateTime();resize();notifyLayout();if(draw)paint();
}
function resetRound(s){
 flushOnHide=false;roundKey=match.id+':'+s.round;choiceKey='';options=[];lastLog='';lastClose='';secret=mine()?readJSON(secretKey(),null):null;localStrokes=JSON.parse(JSON.stringify(s.strokes||[]));redo=[];dirty=false;seq=s.seq;pointer=null;active=null;pending=null;flushAt=0;networkMessage='';$('guess').value='';$('closeToast').hidden=true;$('confirm').hidden=true;
}
function viewUpdate(x){
 if(x.mode!=='online'||!x.match||x.match.game!=='crocodile'||![0,1].includes(x.slot))return;
 if(match?.id===x.match.id&&x.match.rev<match.rev)return;
 const before=match?.state,oldRound=roundKey,oldSlot=slot;
 if(visible&&!x.visible){flushOnHide=dirty;active=null;pointer=null;flushAt=0}
 if(x.visible)flushOnHide=false;
 config=x;match=x.match;slot=x.slot;visible=!!x.visible;connected=x.connected!==false;busy=!!x.sending;
 if(Number.isFinite(x.serverNow)&&(!sample||x.serverNow>=sample)){sample=x.serverNow;sampledAt=performance.now()}
 $('selfName').textContent=String(x.selfName||'Ты');$('peerName').textContent=String(x.peerName||'Соперник');$('selfAvatar').textContent=$('selfName').textContent.slice(0,1).toUpperCase();$('peerAvatar').textContent=$('peerName').textContent.slice(0,1).toUpperCase();
 if(oldRound!==match.id+':'+state().round||oldSlot!==slot)resetRound(state());
 if(pending){if(busy)pending.seenBusy=true;else if(pending.seenBusy||(pending.kind==='draw'?state().seq>=pending.seq:match.rev>pending.rev)){pending=null;networkMessage='';}}
 const s=state();
 if(!mine()||s.phase!=='draw'||(!dirty&&!active&&(!pending||pending.kind!=='draw'))){if(!mine()||!dirty){localStrokes=JSON.parse(JSON.stringify(s.strokes||[]));seq=Math.max(seq,s.seq)}}
 if(s.phase!=='draw'){active=null;pointer=null;dirty=false;if(s.phase==='result'&&mine())clearSecret()}
 if(match.status!=='active')$('confirm').hidden=true;
 render();
}
$('guessForm').onsubmit=e=>{e.preventDefault();const text=$('guess').value.trim();if(!$('confirm').hidden||!text||mine()||state()?.pending||state()?.phase!=='draw'||now()>=state().deadline)return;if(send({kind:'guess',text,id:crypto.randomUUID()})){$('guess').value='';render(false)}};
$('skip').onclick=()=>{if(state()?.phase==='draw'&&mine()&&!state().pending&&confirm('Пропустить слово?')&&now()<state().deadline)send({kind:'skip',...(validSecret()?{word:secret.word,salt:secret.salt}:{})})};
$('next').onclick=()=>{if(!match)return;if(match.status==='finished'||match.status==='closed'){post('close');return}send({kind:'next'});render(false)};
$('minimize').onclick=()=>{try{document.activeElement?.blur()}catch{}post('minimize')};
$('exit').onclick=()=>{if(!match||match.status!=='active'){post('close');return}$('confirm').hidden=false;notifyLayout()};
$('cancelExit').onclick=()=>{$('confirm').hidden=true;notifyLayout()};$('confirmExit').onclick=()=>{$('confirm').hidden=true;post('close')};
window.addEventListener('message',e=>{if(e.origin!==location.origin||e.source!==parent||e.data?.channel!==channel)return;if(e.data.type==='config')viewUpdate(e.data);else if(e.data.type==='error'){const was=pending;pending=null;if(!nativeGuess&&was?.kind==='guess'&&was.id===e.data.failedGuess&&!$('guess').value)$('guess').value=was.draft;
 if(was?.kind==='draw'&&mine()&&state()?.phase==='draw'){dirty=true;flushAt=performance.now()+650}else{message(e.data.message||'Действие не выполнено.');render(false)}}});
function tick(){
 if(!match)return;const s=state();updateTime();
 if(pending&&performance.now()-pending.when>12000&&!busy){if(pending.kind==='draw')dirty=true;pending=null;render(false)}
 if(!connected||busy||pending||match.status!=='active'||s.phase!=='draw')return;
 if(mine()&&s.pending&&validSecret()){send({kind:'feedback',id:s.pending.id,word:secret.word,salt:secret.salt});return}
 if(now()>=s.deadline&&(!s.pending||now()>=s.deadline+5000)){
  // Let the drawer reveal first; the other player can finish if the drawer is absent.
  if(mine()||now()>=s.deadline+1200)send({kind:'timeout',...(mine()&&validSecret()?{word:secret.word,salt:secret.salt}:{})});return
 }
 if((playing()||(flushOnHide&&!visible&&mine()&&now()<s.deadline))&&dirty&&performance.now()>=flushAt){
  const nextSeq=Math.max(seq,s.seq)+1;
  if(send({kind:'draw',seq:nextSeq,strokes:JSON.parse(JSON.stringify(localStrokes))})){flushOnHide=false;seq=nextSeq;dirty=false;flushAt=performance.now()+400}
 }
}
setInterval(tick,120);
if(embedded){post('ready')}else{$('choiceTitle').textContent='Крокодил для двух игроков';$('choiceText').textContent='Открой мини-игру через приглашение в Бафии.'}
