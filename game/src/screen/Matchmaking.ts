import App from "../App";
import Screen from "./Screen";
import { getAvatarImg, getDefaultAvatar, getRoleImg } from "../utils/Resources";
import Dashboard from "./Dashboard";
import PacketDataKeys from "../../../core/src/PacketDataKeys";
import MessageBox from "../dialog/MessageBox";
import ProfileInfo from "../dialog/ProfileInfo";
import { Role, RuRoles } from "../enums";
import Room from "./Room";
import { applyPhotoBorder, renderUsernameDecorations } from "../utils/Decorations";
type Phase = 'loading'|'idle'|'search'|'offer'|'sent'|'accepted'|'roles'|'return'|'enter'|'offline';
export default class Matchmaking extends Screen {
  private phase: Phase = 'loading';
  private queue?: number;
  private found?: number;
  private accepted?: number;
  private size = 12;
  private until?: number;
  private inRoom = false;
  private resumeSent = false;
  private joinIntent = false;
  private recoverOffers = false;
  private expiryChecked = false;
  private cancelled = false;
  private notice = '';
  private closeBinding: {remove():void};
  private lastAction = -Infinity;
  private roleInputs = new Map<number,HTMLInputElement>();
  private roleNumbers = new Map<number,HTMLElement>();
  private ui = (key:string) => this.element.querySelector<HTMLElement>('[data-mm="'+key+'"]')!;
  private action = () => this.ui('action') as HTMLButtonElement;

  constructor(){
    super('Matchmaking', true);
    App.title = 'Соревновательный';
    this.element.id = 'bmm';
    // Counteract only the small mobile default so targets remain finger-sized.
    const zoom = Number(App.element.style.zoom);
    if (zoom === 0.6) this.element.style.zoom = String(1 / zoom);
    this.element.innerHTML = `
    <style>
    #bmm{--ink:#302827;--muted:#685d59;--paper:#eee7df;--wine:var(--bafia-header-base,#922435);display:flex;flex-direction:column;overflow:hidden;color:var(--ink);font:14px Arial,sans-serif}
    #bmm *{box-sizing:border-box}
    #bmm [hidden]{display:none!important}
    #bmm .header{display:grid;grid-template-columns:34px 1fr 34px;align-items:center;flex:none;height:43px;padding:0 7px;background:var(--bafia-header-gradient,linear-gradient(115deg,#a42c39,#6c1728));box-shadow:0 2px 8px #27101533;color:#fff7f2;text-align:center;font-size:15px;font-weight:700}
    #bmm button{cursor:pointer;touch-action:manipulation;min-height:39px;transition:none;padding:5px 8px;border-radius:8px;font-size:14px;font-weight:bold}
    #bmm button:active{transform:none}
    #bmm .header button{background:#ffffff10;color:inherit;border:1px solid #ffffff36;display:grid;place-items:center;min-height:31px;height:31px;padding:0}
    #bmm .header button svg{width:18px;height:18px}
    #bmm main{width:min(100%,480px);padding:10px;display:flex;flex:1;min-height:0;margin:auto;flex-direction:column;gap:9px;overflow:auto;padding-bottom:max(10px,env(safe-area-inset-bottom))}
    #bmm section,#bmm details{flex:none;background:var(--paper);border:1px solid #ffffff75;border-radius:11px;padding:10px;box-shadow:0 3px 10px #21151a21}
    #bmm .summary{display:grid;grid-template-columns:1fr 1fr;text-align:center;padding:9px 0}
    #bmm .summary div+div{border-left:1px solid #cbbeb4}
    #bmm small{display:block;color:var(--muted);font-size:11px;font-weight:600}
    #bmm .summary b{display:block;margin-top:3px;font-size:19px;font-variant-numeric:tabular-nums}
    #bmm h2{margin:0;font-size:15px;line-height:1.25}
    #bmm .podium{padding:10px}
    #bmm .podium summary{cursor:pointer;font-weight:bold;font-size:15px}
    #bmm .podium[open] summary{margin-bottom:7px}
    #bmm [data-mm=list]>div{background:#e0d6cc!important;min-height:37px!important;padding:3px 7px!important;grid-template-columns:31px minmax(0,1fr) auto!important}
    #bmm [data-mm=list]>div:last-child{margin-bottom:0!important}
    #bmm [data-mm=list]>div>div:last-child{font-size:12px!important}
    #bmm [data-mm=list] img{max-width:31px;max-height:31px}
    #bmm .panel{margin-top:auto;padding:12px}
    #bmm .headline,#bmm .counts{display:flex;align-items:center;justify-content:space-between;gap:6px}
    #bmm .headline h2{font-size:17px;letter-spacing:-.2px}
    #bmm time{font:bold 18px/1.2 Arial;font-variant-numeric:tabular-nums;background:#fff7ee;color:var(--wine);border-radius:7px;padding:4px 7px}
    #bmm .counts{margin-top:10px;font-size:13px;color:var(--muted)}
    #bmm .counts b{font-size:15px;color:var(--ink)}
    #bmm .track{display:flex;gap:3px;margin-top:6px}
    #bmm .track i{flex:1;height:6px;border-radius:3px;background:#d3c6bb}
    #bmm .track i.on{background:var(--bafia-button-border,#b13442)}
    #bmm p{margin:8px 0 0;font-size:12px;line-height:1.4;color:var(--muted)}
    #bmm .panel button{width:100%;display:block;border:1px solid #b6a59b;background:#e2d7cd;color:var(--ink);margin-top:9px;min-height:42px}
    #bmm button.bfa-primary{background:var(--bafia-button-gradient,linear-gradient(115deg,#c93644,#9d2031));border-color:var(--bafia-button-border,#8f2331);color:white;font-size:15px;min-height:44px}
    #bmm .panel button:disabled{cursor:default;opacity:.7}
    #bmm .panel button[data-mm=leave]{min-height:35px;margin-top:4px;border:0;background:transparent;color:var(--muted)}
    #bmm [data-mm=roles] label{display:flex;gap:7px;align-items:center;min-height:37px;border-bottom:1px solid #38271c19;font-size:13px}
    #bmm [data-mm=roles] input{width:18px;height:18px;accent-color:var(--wine)}
    #bmm [data-mm=roles] b{margin-left:auto;white-space:nowrap}
    #bmm [data-mm=roles] img{width:19px;height:27px;object-fit:contain}
    #bmm[data-role=true] .panel{margin-top:0}
    #bmm[data-role=true] .summary,#bmm[data-role=true] .podium{display:none}
    @media(max-height:720px){#bmm .podium{padding:8px 10px}#bmm main{gap:8px;padding:8px}#bmm .panel{padding:10px}}
    @media(max-height:465px){#bmm .summary{display:none}#bmm .header{height:38px}#bmm .panel{margin-top:0}}
    @media(max-width:355px){#bmm .headline h2{font-size:15px}#bmm .header{font-size:14px}#bmm time{font-size:17px}#bmm main{padding:8px}}
    </style>
    <div class="header"><button aria-label="Назад" data-mm="back"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12H4m7-7-7 7 7 7"/></svg></button><span>Соревновательный</span></div>
    <main>
      <section class="summary"><div><small>Ваш рейтинг</small><b data-mm="score">—</b></div><div><small>В очереди на 12</small><b data-mm="queue">—</b></div></section>
      <details class="podium"><summary>Лидеры дня</summary><div data-mm="list">Загрузка…</div></details>
      <section class="panel">
        <div class="headline"><h2 data-mm="title" role="status">Проверяем статус</h2><time data-mm="time" hidden></time></div>
        <div data-mm="progress" hidden><div class="counts"><span data-mm="label"></span><b data-mm="count"></b></div><div class="track" data-mm="track"></div></div>
        <div data-mm="roles" hidden></div>
        <p data-mm="note" hidden></p>
        <button data-mm="action" hidden></button>
        <button data-mm="leave" hidden>Выйти из поиска</button>
      </section>
    </main>`;
    this.element.querySelector('details')!.open=App.element.getBoundingClientRect().height>720;
    this.ui('back').onclick=()=>this.emit('back');
    this.on('back',()=>{ if (App.screen===this) App.screen=new Dashboard(); });
    this.on('message', d=>this.receive(d));
    this.closeBinding=App.server.on('close',()=>this.disconnect());
    document.addEventListener('visibilitychange',this.tickClock);
    window.addEventListener('pageshow',this.tickClock);
    this.ui('leave').onclick=()=>{ if(this.phase==='offer' && this.live()) this.cancel(); };
    this.init();
  }

  private live(){
    return this.currentLoad(App.server.webSocket) && App.server.canSend();
  }

  private disconnect(){
    if(this.lifecycleClosed) return;
    if(this.joinIntent || ['sent','accepted','roles','return','enter'].includes(this.phase)) this.resumeSent=true;
    if(!this.cancelled && (this.joinIntent || ['search','offer','sent','accepted','roles','return','enter'].includes(this.phase))) this.recoverOffers=true;
    this.stopClock();
    this.removeTimeout('status');
    this.removeTimeout('accept-status');
    this.removeTimeout('queue-refresh');
    this.phase='offline';
    this.render();
  }

  reconnect(){
    if(!this.lifecycleClosed && this.loadSocket!==App.server.webSocket) {
      this.disconnect();
      if(App.server.canSend()) this.init();
    }
  }

  destroy(){
    if(this.lifecycleClosed) return;
    if(this.live() && (this.phase==='search'||this.phase==='offer')) App.server.send('mmruk',{});
    this.closeBinding.remove();
    document.removeEventListener('visibilitychange',this.tickClock);
    window.removeEventListener('pageshow',this.tickClock);
    super.destroy();
  }

  private init(){
    if(!this.beginLoad()) return;
    this.phase='loading';
    this.notice='';
    this.queue=undefined;
    this.render();
    // This screen already owns the live packet listener. A redundant awaitPacket
    // could quarantine a delayed mmrr after its timeout and discard the room.
    if(!this.requestStatus()){this.disconnect();return;}
    this.requestQueueCount();
  }

  private requestStatus(){
    if(!App.server.send('mmgsk',{[PacketDataKeys.USER_OBJECT_ID]:App.user.objectId,[PacketDataKeys.TOKEN]:App.user.token}))return false;
    this.watchStatus();
    return true;
  }

  private requestQueueCount(){
    App.server.send('mmguiabk',{mmbpa:12});
    this.scheduleQueueRefresh();
  }

  private scheduleQueueRefresh(){
    this.setTimeout('queue-refresh',()=>{
      if(!this.live() || this.phase==='offline' || this.phase==='enter') return;
      if(document.hidden || this.phase==='roles' || this.phase==='return'){
        this.scheduleQueueRefresh();return;
      }
      this.requestQueueCount();
    },5000);
  }

  private watchStatus(){
    this.setTimeout('status',()=>this.unanswered(),10000);
  }

  private scheduleMatchRecovery(){
    if(this.timeouts.has('match-recover'))return;
    this.setTimeout('match-recover',()=>{
      if(!this.live()||!['sent','accepted','roles','return'].includes(this.phase))return;
      // Read-only polling is a safety net when an ACK or room notification is
      // missed. Keep at most one unanswered status request; never resend accept.
      if(!this.timeouts.has('status'))this.requestStatus();
      this.scheduleMatchRecovery();
    },5000);
  }
  private unanswered(){
    if(!this.live()) return;
    this.removeTimeout('status');
    this.notice='Нет ответа. Обновите статус подбора.';
    this.render();
  }
  private refresh(){
    if(this.joinIntent || ['sent','accepted','roles','return','enter'].includes(this.phase)) this.resumeSent=true;
    if(!this.cancelled && ['search','offer','sent','accepted','roles','return'].includes(this.phase))this.recoverOffers=true;
    this.stopClock();
    this.removeTimeout('accept-status');
    this.notice='';
    this.loadSocket=undefined;
    this.init();
  }

  private returnToAssignedRoom(){
    if(!this.live() || this.phase==='enter' || this.phase==='return') return false;
    this.joinIntent=true;
    this.resumeSent=true;
    this.recoverOffers=true;
    this.phase='return';
    if(!App.server.send('mmrtr',{})){this.disconnect();return false;}
    this.watchStatus();
    this.render();
    return true;
  }

  private androidColorToCss(color?: string) {
    if(!color) return '';

    if(/^#[0-9a-fA-F]{8}$/.test(color)) {
      const aa = color.slice(1, 3);
      const rrggbb = color.slice(3);
      return `#${rrggbb}${aa}`;
    }

    return color;
  }

  private async loadOwnCompetitiveScore(
    scoreValue: HTMLElement
  ) {
    try {
      /*
        Dashboard is the confirmed source of the real competitive score:
        db.du.mmscr / PacketDataKeys.MATCH_MAKING_SCORE.
        Ask for a fresh snapshot so the number at the top is never guessed.
      */
      App.server.send(
        PacketDataKeys.ADD_CLIENT_TO_DASHBOARD,
        {
          [PacketDataKeys.USER_OBJECT_ID]:
            App.user.objectId,
          [PacketDataKeys.TOKEN]:
            App.user.token
        }
      );

      const socket = App.server.webSocket;
      const data =
        await this.readPacket(
          PacketDataKeys.DASHBOARD
        );
      if (!data || !this.currentLoad(socket)) return;

      const db =
        data?.[PacketDataKeys.DASHBOARD];

      const du =
        db?.[PacketDataKeys.DASHBOARD_USER];

      if(!du || !Number.isFinite(du[PacketDataKeys.MATCH_MAKING_SCORE])) return;
      if(du)
        App.user.update(du);

      scoreValue.textContent =
        `${Number(
          du?.[PacketDataKeys.MATCH_MAKING_SCORE]
        ) || 0}`;
    } catch {
      scoreValue.textContent = '—';
    }
  }

  private async loadPedestal(
    pedestalList: HTMLElement
  ) {
    pedestalList.innerHTML = '';

    const loading =
      document.createElement('div');

    loading.textContent =
      'Загрузка пьедестала...';

    loading.style.padding = '14px';
    loading.style.textAlign = 'center';
    loading.style.color = '#222';
    loading.style.fontSize = '13px';

    pedestalList.appendChild(loading);

    try {
      App.server.send(
        PacketDataKeys.GET_RATING,
        {
          [PacketDataKeys.RATING_MODE]:
            'today',

          [PacketDataKeys.RATING_TYPE]:
            'matchMakingScore'
        }
      );

      const socket = App.server.webSocket;
      const data =
        await this.readPacket(
          PacketDataKeys.RATING
        );
      if (!data || !this.currentLoad(socket)) return;

      const users =
        (
          data?.[
            PacketDataKeys.RATING_USERS_LIST
          ] ?? []
        ) as any[];

      pedestalList.innerHTML = '';

      const topUsers =
        users.slice(0, 3);

      if(topUsers.length === 0) {
        const empty =
          document.createElement('div');

        empty.textContent =
          'Сегодня пока нет результатов';

        empty.style.padding = '16px';
        empty.style.textAlign = 'center';
        empty.style.color = '#222';

        pedestalList.appendChild(empty);
        return;
      }

      topUsers.forEach(
        (user) => {
          const row =
            document.createElement('div');

          row.style.width = '100%';
          row.style.minHeight = '37px';
          row.style.display = 'grid';
          row.style.gridTemplateColumns =
            '31px minmax(0, 1fr) auto';
          row.style.alignItems = 'center';
          row.style.gap = '6px';
          row.style.padding = '3px 7px';
          row.style.marginBottom = '4px';
          row.style.boxSizing = 'border-box';
          row.style.borderRadius = '9px';
          row.style.background =
            'rgba(207, 194, 186, 0.90)';
          row.style.color = '#111';
          row.style.cursor = 'pointer';

          /*
            Keep every pedestal nickname/Lottie inside its own local
            stacking context. Decorations.ts intentionally raises the
            nickname above its animation, but without an outer stacking
            context that z-index can escape above ProfileInfo.
          */
          row.style.position = 'relative';
          row.style.zIndex = '0';
          row.style.isolation = 'isolate';

          row.onclick = () => {
            const playerObjectId = String(
              user[PacketDataKeys.PLAYER_OBJECT_ID] ?? ''
            );

            if(!playerObjectId)
              return;

            /*
              Preserve the decorations already returned with the rating row.
              ProfileInfo can use this one-shot hint when the profile packet
              itself does not contain dcrs.
            */
            try {
              sessionStorage.setItem(
                `bafia_profile_dcrs:${playerObjectId}`,
                JSON.stringify(user.dcrs ?? {})
              );
            } catch {}

            ProfileInfo(playerObjectId);
          };

          pedestalList.appendChild(row);

          const avatarWrap =
            document.createElement('div');

          avatarWrap.style.position = 'relative';
          avatarWrap.style.width = '31px';
          avatarWrap.style.height = '31px';

          row.appendChild(avatarWrap);

          const avatar =
            document.createElement('img');

          avatar.style.width = '31px';
          avatar.style.height = '31px';
          avatar.style.objectFit = 'cover';
          avatar.style.borderRadius = '50%';
          avatar.style.background = '#777';
          avatar.style.boxSizing = 'border-box';

          avatar.dataset.bafiaAvatarPhoto = String(user[PacketDataKeys.PHOTO] ?? user.photo ?? '').trim();
          avatar.dataset.bafiaAvatarId =
            String(
              user[
                PacketDataKeys.PLAYER_OBJECT_ID
              ] ??
              user[PacketDataKeys.OBJECT_ID] ??
              ''
            );

          avatarWrap.appendChild(avatar);

          const decorations =
            user.dcrs ?? {};

          try {
            applyPhotoBorder(
              avatar,
              decorations,
              3
            );
          } catch {}

          getDefaultAvatar()
            .then(src => {
              if(!avatar.src)
                avatar.src = src;
            })
            .catch(() => {});

          getAvatarImg(
            {
              [PacketDataKeys.PLAYER_OBJECT_ID]:
                user[
                  PacketDataKeys.PLAYER_OBJECT_ID
                ],

              [PacketDataKeys.OBJECT_ID]:
                user[PacketDataKeys.OBJECT_ID],

              [PacketDataKeys.PHOTO]:
                user[PacketDataKeys.PHOTO]
            },
            { foreground: true, target: avatar }
          )
            .then(src => {
              if(src)
                avatar.src = src;
            })
            .catch(() => {});

          const online =
            document.createElement('span');

          online.style.position = 'absolute';
          online.style.left = '-2px';
          online.style.top = '-2px';
          online.style.width = '9px';
          online.style.height = '9px';
          online.style.border = '2px solid white';
          online.style.borderRadius = '50%';

          online.style.background =
            Number(
              user[PacketDataKeys.IS_ONLINE]
            ) === 1
              ? '#7fe12d'
              : '#8d8d8d';

          avatarWrap.appendChild(online);

          const nameRow =
            document.createElement('div');

          nameRow.style.minWidth = '0';
          nameRow.style.display = 'flex';
          nameRow.style.alignItems = 'center';
          nameRow.style.gap = '7px';
          nameRow.style.overflow = 'hidden';
          nameRow.style.position = 'relative';
          nameRow.style.zIndex = '0';
          nameRow.style.isolation = 'isolate';

          row.appendChild(nameRow);

          const nameWrap =
            document.createElement('div');

          nameWrap.style.display = 'inline-flex';
          nameWrap.style.alignItems = 'center';
          nameWrap.style.minWidth = '0';
          nameWrap.style.maxWidth = '100%';

          nameRow.appendChild(nameWrap);

          const name =
            document.createElement('div');

          name.textContent =
            String(
              user[PacketDataKeys.USERNAME] ??
              ''
            );

          name.style.fontSize = '14px';
          name.style.fontWeight = 'bold';
          name.style.whiteSpace = 'nowrap';
          name.style.overflow = 'hidden';
          name.style.textOverflow = 'ellipsis';
          name.style.maxWidth = '100%';

          nameWrap.appendChild(name);

          try {
            renderUsernameDecorations(
              nameWrap,
              name,
              decorations,
              {
                backgroundPadding:
                  '2px 7px',

                animationPadding:
                  '2px 9px',

                animationMinHeight:
                  '23px',

                borderRadius:
                  '8px'
              }
            );
          } catch {
            /*
              A decoration problem must never hide
              the whole competitive screen.
            */
          }

          const vipVariant =
            String(user.v ?? '').trim();

          if(
            vipVariant &&
            vipVariant !== '0' &&
            vipVariant !== 'null' &&
            vipVariant !== 'undefined'
          ) {
            const vip =
              document.createElement('span');

            vip.textContent =
              vipVariant === '1'
                ? '👑'
                : vipVariant;

            vip.style.fontSize = '15px';
            vip.style.flexShrink = '0';

            nameRow.appendChild(vip);
          }

          const value =
            document.createElement('div');

          value.textContent =
            `🏆 ${
              user[
                PacketDataKeys.RATING_VALUE
              ] ?? 0
            }`;

          value.style.fontSize = '14px';
          value.style.fontWeight = '600';
          value.style.whiteSpace = 'nowrap';
          value.style.paddingLeft = '6px';

          row.appendChild(value);
        }
      );
    } catch {
      pedestalList.innerHTML = '';

      const failed =
        document.createElement('div');

      failed.textContent =
        'Не удалось загрузить пьедестал';

      failed.style.padding = '14px';
      failed.style.textAlign = 'center';
      failed.style.color = '#222';

      pedestalList.appendChild(failed);
    }
  }

  private count(n:any, max=Number.MAX_SAFE_INTEGER){
    return Number.isSafeInteger(n) && n>=0 && n<=max ? n as number : undefined;
  }
  private stopClock(){
    this.removeInterval('match');
    this.until=undefined;
    this.expiryChecked=false;
  }
  private clock(seconds:any, same=false){
    const n=this.count(seconds);
    if(!same) this.stopClock();
    if(n!==undefined) this.until=Math.min(this.until??Infinity, Date.now()+n*1000);
    this.tickClock();
  }
  private left(){
    return this.until===undefined ? undefined : Math.max(0,Math.ceil((this.until-Date.now())/1000));
  }
  private tickClock=()=>{
    if(this.lifecycleClosed) return;
    const left=this.left();
    const clock=this.ui('time');
    clock.hidden=left===undefined;
    if(left===undefined) return;
    clock.textContent=String(Math.floor(left/60)).padStart(2,'0')+':'+String(left%60).padStart(2,'0');
    if(!left || document.hidden) this.removeInterval('match');
    else if(!this.intervals.has('match')) this.setInterval('match',this.tickClock,250);
    if(!left){
      if(!this.expiryChecked && this.live() && ['offer','sent','accepted','roles'].includes(this.phase)){
        this.expiryChecked=true;
        this.requestStatus(); // Read-only; never accept or cancel on a timer.
      }
      this.render();
    }
  };

  private render(){
    const phase=this.phase;
    if(['sent','accepted','roles','return'].includes(phase))this.scheduleMatchRecovery();
    else this.removeTimeout('match-recover');
    const roles=phase==='roles';
    const offer=['offer','sent','accepted'].includes(phase);
    const searching=phase==='search';
    const expired=this.left()===0;
    const timed=offer||roles;
    this.element.dataset.role=String(roles);
    this.ui('queue').textContent=String(this.queue??'—');
    this.ui('roles').hidden=!roles;
    this.ui('time').hidden=!timed||this.until===undefined;
    this.ui('progress').hidden=!searching&&!offer;
    if(searching||offer){
      const value=searching?this.found:this.accepted;
      this.ui('label').textContent=searching?'Найдено игроков':'Приняли матч';
      this.ui('count').textContent=(value??'—')+' / '+this.size;
      const track=this.ui('track');
      if(track.children.length!==this.size){
        track.replaceChildren(...Array.from({length:this.size},()=>document.createElement('i')));
      }
      Array.from(track.children).forEach((el,i)=>el.classList.toggle('on',i<(value??0)));
    }
    const title={
      loading:'Проверяем статус',idle:this.inRoom?'Матч уже идёт':'Поиск матча',search:'Ищем игроков',
      offer:'Матч найден',sent:'Ответ отправлен',accepted:'Вы приняли матч',roles:'Выбор ролей',
      return:'Возвращаемся в матч',enter:'Входим в матч',offline:'Нет соединения'
    }[phase];
    this.ui('title').textContent=timed && expired?'Время вышло':title;
    let note=this.notice;
    let label='',primary=true;
    if(phase==='idle'){
      label=this.inRoom?'Вернуться в игру':'Начать поиск';
      if(!note&&!this.inRoom) note='За столом 12 игроков.';
    }else if(searching){
      label='Отменить поиск';primary=false;
    }else if(timed){
      if(expired){
        note='Ждём решения сервера.';
        label='Обновить статус';primary=false;
      }else if(phase==='offer'){
        label='Принять матч';
        if(this.until===undefined&&!note)note='Сервер не передал оставшееся время.';
      }else if(phase==='sent'){
        if(note) {label='Обновить статус';primary=false;}
        else note='Ждём подтверждения сервера.';
      }else if(phase==='accepted'&&!note) note=this.accepted===this.size?'Ждём начала матча.':'Ждём остальных игроков.';
      if(roles) for(const input of this.roleInputs.values())input.disabled=this.left()===0;
    }else if(phase==='offline'){
      note='После подключения проверим статус матча.';
      if(this.live())label='Обновить статус';
    }
    else if(this.notice) label='Обновить статус';
    this.ui('note').textContent=note;
    this.ui('note').hidden=!note;
    // Do not let a gesture begun on Cancel finish on Accept.
    let button=this.action();
    if(button.dataset.phase!==phase || button.textContent!==label){
      const fresh=button.cloneNode(false) as HTMLButtonElement;
      fresh.dataset.phase=phase;
      button.replaceWith(fresh);
      button=fresh;
    }
    button.hidden=!label;
    button.disabled=!label;
    button.classList.toggle('bfa-primary',primary);
    button.textContent=label;
    this.ui('leave').hidden=phase!=='offer'||expired;
    button.onclick=()=>{
      if(!this.live()||phase!==this.phase||button!==this.action()||button.hidden||document.hidden)return;
      if(label==='Обновить статус'){this.refresh();return;}
      if(phase==='offer'){
        if(this.left()===0){this.tickClock();return;}
        this.joinIntent=true;
        this.notice='';
        if(!App.server.send('mmag',{})){this.disconnect();return;}
        this.phase='sent';
        // Query the status once when the ACK is delayed. No automatic mmag retry.
        this.setTimeout('accept-status',()=>{
          if(this.phase==='sent'&&this.live())this.requestStatus();
        },3000);
      }else if(searching){
        if(performance.now()-this.lastAction<350)return;
        this.cancel();return;
      }else if(phase==='idle'){
        if(performance.now()-this.lastAction<350)return;
        this.lastAction=performance.now();
        if(this.inRoom){this.cancelled=false;this.returnToAssignedRoom();return;}
        if(!App.server.send('mmauk',{mmbpa:12})){this.disconnect();return;}
        this.phase='search';
        this.cancelled=false;
        this.joinIntent=false;
        this.resumeSent=false;
        this.recoverOffers=false;
        this.notice='';
        this.found=undefined;
        this.size=12;
      }
      this.render();
    };
  }

  private idle(note=''){
    this.stopClock();
    this.removeTimeout('status');
    this.phase='idle';
    this.resumeSent=false;
    this.joinIntent=false;
    this.recoverOffers=false;
    this.removeTimeout('accept-status');
    this.notice=note;
    this.accepted=this.found=undefined;
    this.render();
  }
  private cancel(){
    if(!App.server.send('mmruk',{})){this.disconnect();return;}
    this.cancelled=true;
    this.lastAction=performance.now();
    this.idle('Вы вышли из поиска.');
    this.requestQueueCount();
  }

  private receive(d:any){
    if(!this.live() || this.phase==='enter'||this.phase==='offline'||!d)return;
    const initial=this.phase==='loading';
    const offering=['offer','sent','accepted'].includes(this.phase);
    const recover=(this.recoverOffers||this.resumeSent)&&!this.cancelled;
    if(d.ty==='mmuiabk'){
      if(this.count(d.mmuiabk)!==undefined){
        this.queue=d.mmuiabk;
        this.ui('queue').textContent=String(this.queue);
        this.scheduleQueueRefresh();
      }
      return;
    }
    if(d.ty==='mmrr'){
      if(!initial && !['return','roles','sent','accepted'].includes(this.phase) && !(this.joinIntent&&!this.cancelled&&recover)) return;
      const id=d.rr?.o??d.o;
      if(typeof id!=='string'||!id.trim()||(d.rr?.o && d.o && d.o!==d.rr.o))return;
      this.joinIntent=true;
      this.phase='enter';
      this.stopClock();
      this.removeTimeout('status');
      this.removeTimeout('accept-status');
      this.removeTimeout('match-recover');
      queueMicrotask(()=>{
        if(!this.live() || this.phase!=='enter')return;
        // Same successful-room handoff as the original Bafia client.
        if(!initial)App.server.send('mmruk',{});
        App.screen=new Room(id,{isMM:true,sendRoomEnter:false,dontWaitForAnswer:true,
          selectedRoles:Array.isArray(d.rr?.sr)?d.rr.sr:undefined});
      });
      return;
    }
    if(initial && ['mmms','mmag','mmsr','mmis','mmib','mmss','mmunag','mmneue','nelfmm'].includes(d.ty)){
      this.removeTimeout('status');
      this.notice='';
      void this.loadOwnCompetitiveScore(this.ui('score'));
      void this.loadPedestal(this.ui('list'));
    }
    switch(d.ty){
      case 'mmms':{
        const hasRoom=!!d.mmms?.mmuir;
        // A match already assigned after a user-approved accept must not be
        // stranded behind a manual Return button after reconnect/refresh.
        if(hasRoom && this.joinIntent && !this.cancelled && this.phase!=='return'){
          this.inRoom=true;this.removeTimeout('status');this.removeTimeout('accept-status');
          this.stopClock();this.returnToAssignedRoom();return;
        }
        if(!initial && this.phase!=='idle'){this.removeTimeout('status');return;}
        this.inRoom=hasRoom;
        const keepRecovery=!hasRoom&&recover;
        const priorIntent=this.joinIntent;
        this.idle();
        if(keepRecovery){this.recoverOffers=true;this.resumeSent=priorIntent;this.joinIntent=priorIntent;this.cancelled=false;}
        return;
      }
      case 'mmis':
        if(!initial && this.phase!=='idle' && this.phase!=='search')return;
        if(!initial && (this.cancelled||this.inRoom))return;
        this.removeTimeout('status');
        this.inRoom=false;this.notice='';
        this.joinIntent=recover&&this.joinIntent;this.resumeSent=this.joinIntent;this.cancelled=false;
        this.phase='search';this.size=12;break;
      case 'mmfun':
        if(this.count(d.mmfun,this.size)===undefined || (this.phase!=='search'&&!(['idle','loading'].includes(this.phase)&&recover)))return;
        this.phase='search';this.found=d.mmfun;this.removeTimeout('status');break;
      case 'mmag':{
        if(!initial && this.phase!=='search'&&!offering&&!(this.phase==='idle'&&recover))return;
        const priorUncertain=this.resumeSent;
        if(!offering){
          this.inRoom=false;
          this.size=this.count(d.mmbpa,100)||12;
          this.accepted=undefined;
          // A fresh offer after reconnect is not an ACK. Never replay mmag,
          // but allow the user to explicitly accept again if not confirmed.
          this.phase='offer';this.cancelled=false;
          this.joinIntent=priorUncertain&&d.mmcuag!==false;
          this.resumeSent=false;
          this.recoverOffers=this.joinIntent;
          this.notice=priorUncertain?'Проверили статус. Примите матч, если сервер ещё ждёт ответ.':'';
        }
        if(d.mmcuag===true){this.phase='accepted';this.joinIntent=true;this.notice='';this.removeTimeout('accept-status');}
        else if(d.mmcuag===false && this.phase==='sent'){
          this.phase='offer';this.joinIntent=false;this.notice='Сервер не подтвердил принятие.';this.removeTimeout('accept-status');
        }
        if(this.count(d.mmagua,this.size)!==undefined && (!offering || this.accepted===undefined))
          this.accepted=d.mmagua;
        this.removeTimeout('status');
        this.clock(d.mmlt,offering);break;
      }
      case 'mmagu':
        if(!offering||this.count(d.mmagua,this.size)===undefined)return;
        this.accepted=d.mmagua;break;
      case 'mmcuag':
        if(!offering || this.cancelled || (d.mmcuag!==undefined && d.mmcuag!==true))return;
        this.phase='accepted';this.joinIntent=true;this.resumeSent=false;this.notice='';
        this.removeTimeout('accept-status');this.removeTimeout('status');break;
      case 'mmsr':{
        if(!initial && !['roles','sent','accepted'].includes(this.phase) && !(recover&&this.joinIntent))return;
        const same=this.phase==='roles';
        this.phase='roles';this.inRoom=false;this.joinIntent=true;this.cancelled=false;this.notice='';
        this.removeTimeout('accept-status');this.removeTimeout('status');
        if(!same){
          this.size=this.count(d.mmbpa,100)||this.size;
          this.buildRoles();
        }
        this.updateRoles(d);
        this.clock(d.mmlt,same);break;
      }
      case 'mmrc':case 'mmcusr':
        if(this.phase==='roles')this.updateRoles(d);
        return;
      case 'mmunag':{
        if(!offering&&!initial)return;
        const confirmed=this.phase==='accepted';
        const stay=confirmed||this.phase==='sent'||this.joinIntent||(initial&&this.resumeSent);
        this.stopClock();this.removeTimeout('status');this.removeTimeout('accept-status');
        this.accepted=this.found=undefined;this.joinIntent=false;this.resumeSent=false;
        if(stay){
          // Server keeps accepted users in the queue if someone else refused.
          this.cancelled=false;this.recoverOffers=true;this.phase=confirmed?'search':'loading';
          this.notice=confirmed?'Не все приняли матч. Продолжаем проверять очередь.':'Проверяем, остались ли вы в очереди.';
          this.requestStatus();this.render();
        }else{this.cancelled=true;this.idle('Не все игроки приняли матч.');}
        return;
      }
      case 'mmss':case 'mmib':case 'mmneue':case 'nelfmm':{
        if(this.phase==='idle' && d.ty!=='mmib' && !recover)return;
        this.cancelled=true;
        if(d.ty==='mmib'){
          const reason=({0:'Вы не приняли предыдущую игру.',1:'Вы не присоединились к предыдущей игре.',2:'Вы были неактивны в предыдущей игре.'} as Record<string,string>)[String(d.mmbt)]??'Сервер не указал известную причину.';
          const seconds=Number(d.mmbut);
          const duration=d.mmbut!==undefined&&d.mmbut!==null&&String(d.mmbut).trim()!==''&&Number.isSafeInteger(seconds)&&seconds>=0?
            ' Осталось: '+Math.floor(seconds/3600)+' ч '+Math.floor(seconds%3600/60)+' мин '+(seconds%60)+' с.':'';
          const ban='Поиск временно заблокирован. '+reason+duration;
          this.idle(ban);MessageBox(ban,{height:240});return;
        }
        this.idle(({mmss:'Поиск остановлен.',mmneue:'Недостаточно энергии.',nelfmm:'Недостаточный уровень.'} as Record<string,string>)[d.ty]);return;
      }
      default:return;
    }
    this.render();
  }

  private buildRoles(){
    const box=this.ui('roles');
    box.replaceChildren();
    this.roleInputs.clear();this.roleNumbers.clear();
    for(const r of [Role.TERRORIST,Role.BARMAN,Role.INFORMER,Role.DOCTOR,Role.LOVER,Role.JOURNALIST,Role.BODYGUARD,Role.SPY]){
      const row=document.createElement('label');
      const img=document.createElement('img');
      getRoleImg(r).then(src=>img.src=src);
      const input=document.createElement('input');
      input.type='checkbox';input.checked=true;
      const count=document.createElement('b');count.textContent='—';
      row.append(input,img,RuRoles[r-1],count);box.append(row);
      this.roleInputs.set(r,input);this.roleNumbers.set(r,count);
      input.onchange=()=>{
        if(this.phase!=='roles'||!this.live()||this.left()===0||document.hidden||this.roleInputs.get(r)!==input||
            !App.server.send(input.checked?'mmsr':'mmusr',{r}))input.checked=!input.checked;
      };
    }
  }

  private updateRoles(d:any){
    for(const [r,input] of this.roleInputs){
      if(Array.isArray(d.mmcusr)&&d.mmcusr.every(Number.isInteger))input.checked=d.mmcusr.includes(r);
      const votes=this.count(d.mmrc?.[r],this.size);
      if(votes!==undefined)this.roleNumbers.get(r)!.textContent=votes+' / '+this.size;
    }
  }
}
