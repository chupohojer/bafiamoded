import { getBafiaPoolOnline } from "./BilliardsOnline";
import { getBafiaPoolGame, openBafiaBilliards, isBafiaPoolBlocked } from "./Billiards";
import { getBafiaDartsGame, openBafiaDarts } from "./Darts";
import { getBafiaMatch3Game, openBafiaMatch3 } from "./Match3";
import { getBafiaBowlingGame, openBafiaBowling } from "./Bowling";
import { getBafiaGuessGame, openBafiaGuess, isBafiaGuessResultDismissed } from "./Guess";
import { isBafiaResultDismissed } from "./FinishedResult";
import { getBafiaCrocodileGame, openBafiaCrocodile } from "./Crocodile";
import { makeBafiaPoolFriendCache } from "./BilliardsFriendCache";
import PacketDataKeys from "../../../core/src/PacketDataKeys";

const BafiaPoolOnlineControllers = new WeakMap<object, any>();
export function initBafiaPoolOnline(app) {
  const host=app?.element, account=String(app?.user?.playerObjectId??'');
  if(!(host instanceof HTMLElement)||!host.isConnected||app.isAlive===false||!account)return null;
  const previous=BafiaPoolOnlineControllers.get(app);
  if(previous&&previous.account===account)return previous;
  previous?.dispose();
  const transport=getBafiaPoolOnline(app);
  const locked=isBafiaPoolBlocked;
  let disposed=false,view=null,blocked=locked(app.screen),busy=false,setupOpen=false,confirmUnpair=false,memo='',inviteMemo='',friendCache=null,pendingName='',inviteTarget=null;
  let lastAutoMatch='',pendingOpen='',openTimer=0,subscription=()=>{},serverSample=0,serverOffset=0,trainingFront='',onlineTrainingSuppressed=false;
  const declinedWhileDisabled=new Set();
  const ui=document.createElement('div');ui.id='bafia-pool-online-setup';
  Object.assign(ui.style,{position:'absolute',left:'0px',top:'0px',boxSizing:'border-box',pointerEvents:'none',zIndex:'20100'});
  const style=document.createElement('style');
  style.textContent=`
#bafia-pool-online-setup{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif;color:#f0e4d7}
#bafia-pool-online-setup [hidden]{display:none!important}
#bafia-pool-online-setup .bpo-overlay{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding:9px;background:#191516be;pointer-events:auto;box-sizing:border-box}
#bafia-pool-online-setup .bpo-panel{width:min(100%,420px);max-height:100%;display:flex;flex-direction:column;box-sizing:border-box;background:#392f2d;border:1px solid #9b625e;box-shadow:0 12px 35px #120d0eaa;border-radius:13px;overflow:hidden}
#bafia-pool-online-setup .bpo-head{display:flex;align-items:center;gap:9px;padding:9px 11px;background:linear-gradient(110deg,#c03c47,#8c2b34);border-bottom:1px solid #d16c6e;color:#fff1e4;flex:none}
#bafia-pool-online-setup .bpo-head strong{min-width:0;flex:1;font-size:18px}
#bafia-pool-online-setup .bpo-scroll{min-height:0;overflow:auto;padding:12px;display:flex;flex-direction:column;gap:10px;box-sizing:border-box;scrollbar-width:thin;overscroll-behavior:contain}
#bafia-pool-online-setup .bpo-card{border:1px solid #786257;border-radius:10px;padding:10px;background:#483b35;display:flex;flex-direction:column;gap:8px;min-width:0;box-sizing:border-box}
#bafia-pool-online-setup h3{margin:0;font-size:16px;line-height:1.15;font-weight:750;color:#f3dfc7}
#bafia-pool-online-setup p{margin:0;color:#d9c3b3;font-size:13px;line-height:1.35;overflow-wrap:anywhere}
#bafia-pool-online-setup .bpo-status{align-self:flex-start;width:auto;max-width:100%;padding:5px 8px;box-sizing:border-box;background:#57463c;color:#e3c69e;border:1px solid #826d59;border-radius:8px;font-size:12px;font-weight:700;overflow-wrap:anywhere}
#bafia-pool-online-setup .bpo-status[data-paired="true"]{background:#385242;border-color:#789879;color:#d9efd0}
#bafia-pool-online-setup button{font-family:inherit;font-weight:700;font-size:14px;line-height:1.2;color:#f3e1ce;background:#5c493b;border:1px solid #94765f;border-radius:8px;min-height:43px;padding:7px 10px;box-sizing:border-box;cursor:pointer;box-shadow:none;touch-action:manipulation;margin:0;white-space:normal}
#bafia-pool-online-setup button:enabled:hover,#bafia-pool-online-setup button:enabled:active{background:#705749;transform:none}
#bafia-pool-online-setup button:disabled{opacity:.56;cursor:default}
#bafia-pool-online-setup button:focus-visible,#bafia-pool-online-setup input:focus-visible{outline:2px solid #e4b98f;outline-offset:1px}
#bafia-pool-online-setup .bpo-head button{height:39px;min-height:39px;width:39px;flex:none;background:#81283290;border-color:#ef9b9555;color:#fff3ed;font-size:23px;padding:0;line-height:1}
#bafia-pool-online-setup .bpo-primary{background:linear-gradient(130deg,#c8484e,#a52d37);border-color:#d77a75;color:#fff0e1}
#bafia-pool-online-setup .bpo-primary:enabled:hover,#bafia-pool-online-setup .bpo-primary:enabled:active{background:#b63c45}
#bafia-pool-online-setup .bpo-row{display:flex;gap:8px;align-items:center;min-width:0}
#bafia-pool-online-setup .bpo-row>*{min-width:0}
#bafia-pool-online-setup .bpo-row button{flex:none}
#bafia-pool-online-setup .bpo-note{color:#f4cc9c;background:#57453a;border:1px solid #927158;border-radius:8px;font-size:13px;padding:8px;line-height:1.3;overflow-wrap:anywhere}
#bafia-pool-online-setup .bpo-confirm{display:flex;flex-direction:column;gap:7px;padding:9px;background:#5a3a36;border-radius:8px;border:1px solid #ab6a62}
#bafia-pool-online-setup .bpo-confirm .bpo-row>*{flex:1}
#bafia-pool-online-setup .bpo-invite-panel{max-width:350px}
#bafia-pool-online-setup .bpo-invite-symbol{width:58px;height:58px;border-radius:50%;display:grid;place-items:center;align-self:center;font-size:24px;font-weight:800;color:#fff0d4;background:radial-gradient(circle at 30% 25%,#8d9381,#292c29 47%,#121413 80%);border:2px solid #b39266}
#bafia-pool-online-setup .bpo-invite-actions,#bafia-pool-online-setup .bpo-game-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}

#bafia-pool-online-setup .bpo-invite-copy{text-align:center;font-size:15px;color:#f1dfcc}
`;
  ui.appendChild(style);host.appendChild(ui);
  function el(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;}
  function btn(cls,text){const b=document.createElement('button');b.type='button';b.className=cls;b.textContent=text;return b;}
  const setup=el('div','bpo-overlay');setup.hidden=true;
  const panel=el('section','bpo-panel');panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label','Мини-игры');
  const head=el('div','bpo-head'),close=btn('','×');close.setAttribute('aria-label','Закрыть меню мини-игр');head.append(el('strong','','Мини-игры'),close);
  const scroll=el('div','bpo-scroll'),note=el('div','bpo-note');note.hidden=true;note.setAttribute('aria-live','polite');
  const localCard=el('section','bpo-card'),localPool=btn('','Бильярд'),localDarts=btn('','Дартс'),localMatch3=btn('','Три в ряд'),localBowling=btn('','Боулинг'),localGuess=btn('','Угадай, кого загадал?'),localGames=el('div','bpo-game-actions');
  localGames.append(localPool,localDarts,localMatch3,localBowling,localGuess);
  localCard.append(el('h3','','Тренировка'),el('p','','Локальная игра без подключения и приглашений.'),localGames);
  const targetCard=el('section','bpo-card'),targetTitle=el('h3','','Пригласить в игру'),targetCopy=el('p','','Выберите игру.'),
    invitePool=btn('bpo-primary','Бильярд'),inviteDarts=btn('bpo-primary','Дартс'),inviteMatch3=btn('bpo-primary','Три в ряд'),inviteBowling=btn('bpo-primary','Боулинг'),inviteGuess=btn('bpo-primary','Угадай, кого загадал?'),inviteCrocodile=btn('bpo-primary','Крокодил'),targetGames=el('div','bpo-game-actions');
  targetGames.append(invitePool,inviteDarts,inviteMatch3,inviteBowling,inviteGuess,inviteCrocodile);targetCard.append(targetTitle,targetCopy,targetGames);targetCard.hidden=true;
  const onlineCard=el('section','bpo-card'),pairStatus=el('div','bpo-status','Подключаемся…');
  onlineCard.append(el('h3','','Онлайн-партия'),pairStatus,el('p','','Откройте профиль игрока, нажмите «Пригласить в игру» и выберите бильярд, дартс, три в ряд, боулинг, «Угадай, кого загадал?» или Крокодил. Приглашение появится в Бафии без кода и личных сообщений.'));
  const pairedText=el('p','','Связь установлена. Откройте профиль связанного игрока и нажмите «Пригласить в игру».');pairedText.hidden=true;
  const pairActionRow=el('div','bpo-row'),unpair=btn('','Разорвать связь');pairActionRow.appendChild(unpair);pairActionRow.hidden=true;
  const unpairConfirm=el('div','bpo-confirm');unpairConfirm.hidden=true;
  const unpairActions=el('div','bpo-row'),unpairNo=btn('','Отмена'),unpairYes=btn('bpo-primary','Разорвать');
  unpairActions.append(unpairNo,unpairYes);unpairConfirm.append(el('p','','Разорвать связь с этим игроком? Чтобы играть снова, отправьте новое приглашение.'),unpairActions);
  const outInvite=el('div','bpo-note'),cancelInvite=btn('','Отменить приглашение');outInvite.hidden=true;cancelInvite.hidden=true;
  const resume=btn('bpo-primary','Вернуться к матчу');resume.hidden=true;
  onlineCard.append(pairedText,outInvite,cancelInvite,resume,pairActionRow,unpairConfirm);
  scroll.append(note,targetCard,localCard,onlineCard);panel.append(head,scroll);setup.appendChild(panel);
  const incoming=el('div','bpo-overlay');incoming.hidden=true;
  const invitePanel=el('section','bpo-panel bpo-invite-panel');invitePanel.setAttribute('role','dialog');invitePanel.setAttribute('aria-modal','true');invitePanel.setAttribute('aria-label','Приглашение в игру');
  const inviteHead=el('div','bpo-head');inviteHead.append(el('strong','','Приглашение'));
  const inviteBody=el('div','bpo-scroll'),inviteNote=el('div','bpo-note');inviteNote.hidden=true;inviteNote.setAttribute('aria-live','polite');
  const accept=btn('bpo-primary','Принять'),decline=btn('','Отклонить'),inviteActions=el('div','bpo-invite-actions');inviteActions.append(decline,accept);
  const inviteCopy=el('p','bpo-invite-copy','Связанный игрок приглашает вас сыграть.'),inviteSymbol=el('div','bpo-invite-symbol','8');inviteBody.append(inviteSymbol,inviteCopy,el('p','','Приглашение действует 2 минуты. Игра не влияет на ваш аккаунт или матчи в Бафии.'),inviteNote,inviteActions);
  invitePanel.append(inviteHead,inviteBody);incoming.appendChild(invitePanel);ui.append(setup,incoming);

  function anchor(){
    if(disposed||!host.isConnected)return;
    const width=host.clientWidth,height=host.clientHeight;if(width<1||height<1)return;
    ui.style.left='0px';ui.style.top='0px';ui.style.width=width+'px';ui.style.height=height+'px';
    const start=ui.getBoundingClientRect(),target=host.getBoundingClientRect(),sx=start.width/width,sy=start.height/height;
    if(sx>0&&sy>0){ui.style.left=((target.left-start.left)/sx)+'px';ui.style.top=((target.top-start.top)/sy)+'px';}
  }
  function focus(n){try{n?.focus({preventScroll:true});}catch{}}
  function setText(n,t){if(n.textContent!==t)n.textContent=t;}
  const kinds=['pool','darts','match3','bowling','guess','crocodile'];
  function gameKind(value){return value==='crocodile'?'crocodile':value==='guess'?'guess':value==='bowling'?'bowling':value==='match3'?'match3':value==='darts'?'darts':'pool';}
  function gameName(value){return gameKind(value)==='crocodile'?'«Крокодил»':gameKind(value)==='guess'?'«Угадай, кого загадал?»':gameKind(value)==='bowling'?'боулинг':gameKind(value)==='match3'?'три в ряд':gameKind(value)==='darts'?'дартс':'бильярд';}
  function gameSession(kind,mode){return gameKind(kind)==='crocodile'?getBafiaCrocodileGame(app,mode):gameKind(kind)==='guess'?getBafiaGuessGame(app,mode):gameKind(kind)==='bowling'?getBafiaBowlingGame(app,mode):gameKind(kind)==='match3'?getBafiaMatch3Game(app,mode):gameKind(kind)==='darts'?getBafiaDartsGame(app,mode):getBafiaPoolGame(app,mode);}
  function gameOpen(kind,options=null){return gameKind(kind)==='crocodile'?openBafiaCrocodile(app,options):gameKind(kind)==='guess'?openBafiaGuess(app,options):gameKind(kind)==='bowling'?openBafiaBowling(app,options):gameKind(kind)==='match3'?openBafiaMatch3(app,options):gameKind(kind)==='darts'?openBafiaDarts(app,options):openBafiaBilliards(app,options);}
  function pairReady(){return !!view?.peerHash;}
  function activeMatch(){return view?.match?.status==='active';}
  function openableMatch(){return view?.match&&(view.match.status==='active'||view.match.status==='finished'&&!isBafiaResultDismissed(app,view.match.id,view.slot)&&(view.match.game!=='guess'||!isBafiaGuessResultDismissed(app,view.match.id,view.slot)));}
  function directInvite(){return !transport.getIncomingInvitesEnabled()?null:(transport.getIncomingDirectInvites()[0]??null);}
  function incomingPending(){return transport.getIncomingInvitesEnabled()&&(!!directInvite()||(view?.invite?.status==='pending'&&view.invite.from!==view.slot&&!activeMatch()&&view.invite.expiresAt>Date.now()+serverOffset));}
  function closeSetup(){setupOpen=false;confirmUnpair=false;inviteTarget=null;setup.hidden=true;}
  function render(){
    if(disposed)return;
    const wasHidden=setup.hidden&&incoming.hidden;
    const ready=transport.isReady!==false, paired=pairReady(), has=!!transport.hasPair;
    const match=activeMatch(),openable=openableMatch();
    const pending=view?.invite?.status==='pending'&&view.invite.from===view.slot;
    pairStatus.dataset.paired=String(paired);
    const knownName=friendCache?.getName(view?.peerHash)||'';
    setText(pairStatus,!ready||!transport.canInvite?'Подключаемся…':paired?'Игроки связаны':pending?'Ожидаем принятия':'Готово к приглашению');
    pairedText.hidden=!paired;
    setText(pairedText,knownName?'Связь установлена: '+knownName+'. Пригласите этого игрока из профиля.':'Связь установлена. Откройте профиль связанного игрока, чтобы пригласить его снова.');
    pairActionRow.hidden=!has||(pending&&!paired);unpair.disabled=busy||match;
    unpairConfirm.hidden=!confirmUnpair||!has||match;unpairNo.disabled=busy;unpairYes.disabled=busy;
    localCard.hidden=!!inviteTarget;targetCard.hidden=!inviteTarget;
    localPool.disabled=busy||match;localDarts.disabled=busy||match;localMatch3.disabled=busy||match;localBowling.disabled=busy||match;localGuess.disabled=busy||match;
    invitePool.disabled=!ready||!transport.canInvite||busy||match||pending;inviteDarts.disabled=!ready||!transport.canInvite||busy||match||pending;inviteMatch3.disabled=!ready||!transport.canInvite||busy||match||pending;inviteBowling.disabled=!ready||!transport.canInvite||busy||match||pending;inviteGuess.disabled=!ready||!transport.canInvite||busy||match||pending;inviteCrocodile.disabled=inviteGuess.disabled;
    setText(targetTitle,inviteTarget?.name?'Пригласить '+inviteTarget.name:'Пригласить в игру');
    setText(targetCopy,'Выберите игру для приглашения.');
    resume.hidden=!openable;resume.disabled=busy;
    outInvite.hidden=!pending;
    setText(outInvite,pending?(pendingName?'Приглашён игрок '+pendingName+' в '+gameName(view.invite.game)+'. Ожидаем ответ.':'Приглашение в '+gameName(view.invite.game)+' отправлено. Ожидаем ответ.'):'');
    cancelInvite.hidden=!pending;cancelInvite.disabled=busy;
    const transportError=transport.getError?.()||'';
    const message=memo||transportError;
    note.hidden=!message;setText(note,message);
    setup.hidden=!setupOpen||blocked;
    const direct=directInvite(),name=friendCache?.getName(direct?.peerHash??view?.peerHash)||'';
    const showInvite=!blocked&&incomingPending();
    const incomingGame=gameKind(direct?.game??view?.invite?.game);
    setText(inviteCopy,(name||'Игрок')+' приглашает вас сыграть в '+gameName(incomingGame)+'.');
    setText(inviteSymbol,incomingGame==='crocodile'?'🐊':incomingGame==='guess'?'?':incomingGame==='bowling'?'🎳':incomingGame==='match3'?'💎':incomingGame==='darts'?'🎯':'8');
    invitePanel.setAttribute('aria-label','Приглашение в '+gameName(incomingGame));
    if(showInvite&&incoming.hidden){inviteMemo='';anchor();}
    incoming.hidden=!showInvite;
    inviteNote.hidden=!inviteMemo;setText(inviteNote,inviteMemo);
    accept.disabled=busy;decline.disabled=busy;
    if(showInvite)setup.hidden=true;
    if(wasHidden&&(!setup.hidden||!incoming.hidden))anchor();
  }
  async function action(fn,channel='setup'){
    if(busy||disposed||locked(app.screen))return;
    busy=true;if(channel==='invite')inviteMemo='';else memo='';render();
    try{await fn();if(!disposed)view=transport.getView();}
    catch(error){if(!disposed){const text=String(error?.message||error||'Не удалось выполнить действие');if(channel==='invite')inviteMemo=text;else memo=text;}}
    finally{if(!disposed){busy=false;render();handleMatch();}}
  }
  function restoreTrainingIfNeeded(){
    const online=kinds.some(kind=>gameSession(kind,'online'));
    if(online){onlineTrainingSuppressed=true;for(const kind of kinds)gameSession(kind,'local')?.suppress?.(true);return;}
    if(onlineTrainingSuppressed){
      onlineTrainingSuppressed=false;
      if(trainingFront)gameSession(trainingFront,'local')?.suppress?.(false);
      else for(const kind of kinds)gameSession(kind,'local')?.suppress?.(false);
    }
    if(trainingFront&&!gameSession(trainingFront,'local')){
      trainingFront=kinds.find(kind=>gameSession(kind,'local'))||'';
      if(trainingFront)gameSession(trainingFront,'local')?.suppress?.(false);
    }
  }
  function openTraining(kind){
    if(disposed||blocked||locked(app.screen)||busy)return;
    if(activeMatch()){openGame(true);return;}
    const game=gameKind(kind);
    closeSetup();
    for(const k of kinds)gameSession(k,'online')?.dispose(false);
    onlineTrainingSuppressed=false;trainingFront=game;
    const session=gameSession(game,'local');
    session?.suppress?.(false);
    for(const k of kinds)if(k!==game)gameSession(k,'local')?.suppress?.(true);
    if(session)session.open();else gameOpen(game);
  }
  function openGame(manual=false){
    if(disposed||blocked||locked(app.screen)||!openableMatch())return false;
    const m=view.match,kind=gameKind(m.game),existing=gameSession(kind,'online');
    if(existing?.matchId===m.id){
      existing.setPeerName(friendCache?.getName(view.peerHash));existing.sync(view);
      if(manual){closeSetup();incoming.hidden=true;existing.open();}return true;
    }
    for(const k of kinds)if(k!==kind)gameSession(k,'online')?.dispose(false);
    if(existing)existing.dispose(false);
    closeSetup();incoming.hidden=true;
    for(const k of kinds)gameSession(k,'local')?.suppress?.(true);
    onlineTrainingSuppressed=true;
    const session=gameOpen(kind,{transport,view,peerName:friendCache?.getName(view.peerHash)});
    if(!session)restoreTrainingIfNeeded();
    return !!session;
  }
  function handleMatch(){
    if(disposed)return;
    const m=view?.match;
    for(const kind of kinds){
      const session=gameSession(kind,'online');
      if(!session)continue;
      if(!m){session.dispose(false);continue;}
      if(kind!==gameKind(m.game)||session.matchId!==m.id){session.dispose(false);continue;}
      session.setPeerName(friendCache?.getName(view?.peerHash));session.sync(view);
    }
    if(m?.status==='active'&&lastAutoMatch!==m.id){lastAutoMatch=m.id;pendingOpen=m.id;}
    if(!m||m.status!=='active')pendingOpen='';
    if(pendingOpen&&m?.id===pendingOpen&&!blocked&&!locked(app.screen)){
      if(openGame(false))pendingOpen='';
    }
    restoreTrainingIfNeeded();
  }
  function onView(next){
    if(disposed)return;
    const old=view;view=next;
    if(!transport.getIncomingInvitesEnabled()&&next?.invite?.status==='pending'&&next.invite.from!==next.slot&&next.match?.status!=='active'&&!declinedWhileDisabled.has(next.invite.id)){
      declinedWhileDisabled.add(next.invite.id);
      if(declinedWhileDisabled.size>64)declinedWhileDisabled.delete(declinedWhileDisabled.values().next().value);
      void transport.reply(next.invite.id,false).catch(()=>{});
    }
    if(old?.invite?.status==='pending'&&!old.peerHash&&!next&&transport.getError?.())memo=transport.getError();
    if(Number.isFinite(next?.serverNow)&&next.serverNow>serverSample){serverSample=next.serverNow;serverOffset=serverSample-Date.now();}
    const outgoing=next?.invite&&next.invite.from===next.slot;
    if(outgoing&&old?.invite?.id===next.invite.id&&old.invite.status==='pending'){
      if(next.invite.status==='declined')memo=(friendCache?.getName(next.peerHash)||pendingName||'Игрок')+' отклонил приглашение.';
      if(next.invite.status==='cancelled')memo='Приглашение отменено или истекло.';
    }
    render();handleMatch();
  }
  function show(message='',target=null){
    if(disposed||blocked||locked(app.screen))return;
    setupOpen=true;confirmUnpair=false;memo=message;inviteTarget=target;render();
    if(!setup.hidden)focus(close);
  }
  function invitePlayer(id,peerName){
    if(disposed||blocked||locked(app.screen)||busy)return;
    if(activeMatch()){openGame(true);return;}
    pendingName=String(peerName??'').trim().slice(0,100);
    show('',{id:String(id??''),name:pendingName});
  }
  async function sendInvite(kind){
    if(disposed||blocked||locked(app.screen)||busy||!inviteTarget)return;
    if(activeMatch()){openGame(true);return;}
    const target=inviteTarget,game=gameKind(kind);
    pendingName=target.name;
    if(!target.id)return;
    if(!pairReady()){
      if(transport.hasPair){memo='Первое приглашение уже ожидает подтверждения.';render();return;}
      await action(async()=>{
        if(target.name)await friendCache?.rememberProfile(target.id,target.name);
        const sent=await transport.createDirectInvite(target.id,game);
        if(view?.invite?.id!==sent.inviteId||view.invite.status!=='pending')return;
        memo='Приглашение в '+gameName(game)+' отправлено. Ждём принятия.';
      });
      return;
    }
    await action(async()=>{
      if(!await transport.matchesPeer(target.id)){memo='Сейчас связаны с другим игроком. Сначала разорвите эту связь.';return;}
      if(target.name)await friendCache?.rememberProfile(target.id,target.name);
      await transport.invite(target.id,game);
      memo='Приглашение в '+gameName(game)+' отправлено.';
    });
  }
  close.onclick=closeSetup;
  localPool.onclick=()=>openTraining('pool');localDarts.onclick=()=>openTraining('darts');localMatch3.onclick=()=>openTraining('match3');localBowling.onclick=()=>openTraining('bowling');localGuess.onclick=()=>openTraining('guess');
  invitePool.onclick=()=>void sendInvite('pool');inviteDarts.onclick=()=>void sendInvite('darts');inviteMatch3.onclick=()=>void sendInvite('match3');inviteBowling.onclick=()=>void sendInvite('bowling');inviteGuess.onclick=()=>void sendInvite('guess');inviteCrocodile.onclick=()=>void sendInvite('crocodile');
  unpair.onclick=()=>{confirmUnpair=true;render();};
  unpairNo.onclick=()=>{confirmUnpair=false;render();};
  unpairYes.onclick=()=>void action(async()=>{await transport.unpair();confirmUnpair=false;memo='Связь разорвана.';});
  cancelInvite.onclick=()=>void action(async()=>{const inv=view?.invite;if(inv?.status==='pending'&&inv.from===view.slot){if(!view.peerHash)await transport.unpair();else await transport.cancel(inv.id);memo='Приглашение отменено.';}});
  resume.onclick=()=>openGame(true);
  accept.onclick=()=>void action(async()=>{
    if(!transport.getIncomingInvitesEnabled())return;
    const direct=directInvite();
    if(direct){
      // Direct rendezvous is accepted from the current relay inbox metadata.
      // Friend-list lookup is optional and cannot hold up the match.
      await transport.acceptDirectInvite({inviteId:direct.inviteId,peerHash:direct.peerHash,game:gameKind(direct.game)});
      closeSetup();
      if(!friendCache?.getName(direct.peerHash))void friendCache?.refreshNames();
      return;
    }
    const inv=view?.invite;if(inv?.status==='pending'&&inv.from!==view.slot){
      await transport.reply(inv.id,true);closeSetup();
      if(!friendCache?.getName(view?.peerHash))void friendCache?.refreshNames();
    }
  },'invite');
  decline.onclick=()=>void action(async()=>{
    const direct=directInvite();
    if(direct){await transport.declineDirectInvite({inviteId:direct.inviteId,peerHash:direct.peerHash});return;}
    const inv=view?.invite;if(inv?.status==='pending'&&inv.from!==view.slot)await transport.reply(inv.id,false);
  },'invite');
  const keydown=ev=>{
    if(disposed||blocked||!ui.contains(ev.target))return;
    const active=!incoming.hidden?invitePanel:!setup.hidden?panel:null;
    if(!active)return;
    if(ev.key==='Escape'&&incoming.hidden){ev.preventDefault();ev.stopPropagation();closeSetup();return;}
    if(ev.key==='Tab'){
      const items=Array.from(active.querySelectorAll('button:not([disabled]),input:not([disabled])')).filter(n=>!n.closest('[hidden]'));
      if(!items.length)return;
      const i=items.indexOf(document.activeElement);
      if(ev.shiftKey&&i<=0){ev.preventDefault();ev.stopPropagation();focus(items[items.length-1]);}
      else if(!ev.shiftKey&&(i<0||i===items.length-1)){ev.preventDefault();ev.stopPropagation();focus(items[0]);}
    }
  };
  document.addEventListener('keydown',keydown,true);
  const observer=typeof ResizeObserver==='function'?new ResizeObserver(anchor):null;
  observer?.observe(host);window.addEventListener('resize',anchor);
  const onAppClose=()=>dispose();
  app.closeSignal?.addEventListener('abort',onAppClose,{once:true});
  const screenHandle=app.on('screenChange',next=>{
    blocked=locked(next);
    if(blocked)closeSetup();
    render();if(openTimer)window.clearTimeout(openTimer);
    openTimer=window.setTimeout(()=>{openTimer=0;if(!disposed){blocked=locked(app.screen);render();handleMatch();}},0);
  });
  const check=window.setInterval(()=>{
    if(!host.isConnected||app.isAlive===false||String(app.user?.playerObjectId??'')!==account){dispose();return;}
    const nowBlocked=locked(app.screen);
    if(nowBlocked!==blocked){blocked=nowBlocked;if(blocked)closeSetup();render();handleMatch();}
    restoreTrainingIfNeeded();
  },200);
  function dispose(){
    if(disposed)return;disposed=true;
    subscription();friendCache?.dispose();app.closeSignal?.removeEventListener('abort',onAppClose);screenHandle?.remove();observer?.disconnect();window.removeEventListener('resize',anchor);document.removeEventListener('keydown',keydown,true);
    window.clearInterval(check);if(openTimer)window.clearTimeout(openTimer);
    for(const k of kinds)gameSession(k,'online')?.dispose(false);
    transport.dispose?.();ui.remove();
    if(BafiaPoolOnlineControllers.get(app)===controller)BafiaPoolOnlineControllers.delete(app);
  }
  const controller={account,show,invitePlayer,dispose};
  BafiaPoolOnlineControllers.set(app,controller);
  friendCache=makeBafiaPoolFriendCache(app,transport,PacketDataKeys,()=>{render();handleMatch();});
  subscription=transport.subscribe(onView);
  anchor();render();
  return controller;
}
export function openBafiaPoolMenu(app) {
  const controller=initBafiaPoolOnline(app);
  if(controller)controller.show();else openBafiaBilliards(app);
}
export function inviteBafiaPoolPlayer(app,playerObjectId,peerName) {
  const controller=initBafiaPoolOnline(app);
  if(controller)void controller.invitePlayer(playerObjectId,peerName);
}
