import { chatViewport } from "../utils/ChatViewport";
import { keyboardFocusAnchor, keyboardDismissalGuard } from "../utils/KeyboardFocusAnchor";
import { ChatWindow, ChatAuthors } from "../utils/ChatWindow";
import { rememberFinishedHistory, resetFinishedHistory } from '../utils/HistoryStore';
// не читайте код пж, иначе глаза выпадут
// хочу переписать но хз когда

import App from "../App";
import { RoomStallWatch, missingRoomSnapshotMessages } from "../utils/RoomStallWatch";
import { MessageStyle, Role, RuRoles } from "../enums";
import PacketDataKeys from "../../../core/src/PacketDataKeys";
import Screen from "./Screen";
import { createElement, keepChatInputFocus, insertAtCaret, processEmojis } from '../../../core/src/utils/DOM'
import Rooms from "./Rooms";
import MessageBox from "../dialog/MessageBox";
import Box from "../dialog/Box";
import RoomCreation from "./RoomCreation";
import { when } from "../../../core/src/utils/TypeScript";
import ProfileInfo from "../dialog/ProfileInfo";
import { bindChatAvatar, getAvatarImg, getBackgroundImg, getDefaultAvatar, getRoleImg, getTexture } from "../utils/Resources";
import fs from "../../../core/src/fs/fs";
import { getZoom, noXSS, wait } from "../../../core/src/utils/utils";
import LoadingBox from "../dialog/LoadingBox";
import { isIOS, isMobile } from "../../../core/src/utils/mobile";
import md5salt from "../../../core/src/utils/md5";
import ContextMenu from "../component/ContextMenu";
import { History } from "./History";
import CommandManager from "../command/CommandManager";
import Dashboard from "./Dashboard";
import { Logger } from "../../../core/src/logger";
import { applyMessageStyleBackground, currentUserHasVip, makeMessageStylePaletteButton, normalizeMessageStyle, openMessageStylePicker, readSelectedMessageStyle, saveSelectedMessageStyle } from "../utils/MessageStyleUI";
import { applyPhotoBorder, decorationsFromActiveBackpack, renderUsernameDecorations, applyNeutralAnimationContrast } from "../utils/Decorations";

export function isMafia(role: Role): boolean {
  return [Role.MAFIA, Role.BARMAN, Role.TERRORIST, Role.INFORMER].includes(role);
}

export default class Room extends Screen {
  logger = new Logger(this.constructor.name);
  headerElem: HTMLDivElement

  loadingDivElem!: HTMLDivElement
  loadingElem!: HTMLImageElement
  rotation = 0

  titleElem!: HTMLLabelElement
  roomTitleTextElem!: HTMLSpanElement
  roomPlayersCountElem!: HTMLSpanElement
  gameInfoElem!: HTMLDivElement
  playersListElem!: HTMLDivElement
  rangeZoomElem!: HTMLInputElement
  gamePlayersListElem!: HTMLDivElement
  resizablePLElem!: HTMLDivElement
  messagesElem!: HTMLDivElement
  infoElem!: HTMLDivElement;
  emojiPanel!: HTMLDivElement;
  input!: HTMLInputElement

  private privateViewportHost?: {element: HTMLElement, height: string, priority: string};

  private restorePrivateViewportHost() {
    const saved=this.privateViewportHost;
    this.privateViewportHost=undefined;
    if(saved) {
      if(saved.height)saved.element.style.setProperty('height',saved.height,saved.priority);
      else saved.element.style.removeProperty('height');
    }
  }

  prepareOrientationLayout() {
    if(!this.element.isConnected || this.lifecycleClosed || document.activeElement===this.input)return;
    this.restorePrivateViewportHost();
    this.element.style.transform='none';
    this.element.style.height='100%';
    this.element.style.maxHeight='100%';
    void this.element.offsetHeight;
  }


  dismissKeyboardForOrientation() {
    if(!this.element.isConnected || this.lifecycleClosed)return;
    if(document.activeElement===this.input)this.input.blur();
  }


  private normalizePrivateViewportHost() {
    if(!isIOS()||!this.element.isConnected||
      !(window.matchMedia('(display-mode: standalone)').matches||(navigator as any).standalone===true))return;
    const active=document.activeElement;
    if(active instanceof HTMLInputElement||active instanceof HTMLTextAreaElement||(active instanceof HTMLElement&&active.isContentEditable))return;
    const vv=window.visualViewport;
    if(!vv || Math.abs(vv.offsetTop)>1 || Math.abs(window.scrollY)>1 ||
      Math.abs(vv.height-window.innerHeight)>6 || Math.abs(vv.scale-1)>.02)return;

    // The launcher flow container is unzoomed CSS pixels inside a zoomed body.
    // Its game window is absolute and already has its own viewport-sized height.
    const win=App.element.closest('.win');
    const host=win?.parentElement;
    if(!(win instanceof HTMLElement)||!(host instanceof HTMLElement)||host.parentElement!==document.body||
      getComputedStyle(win).position!=='absolute'||!/^\d+(?:\.\d+)?px$/.test(win.style.height))return;
    if(this.privateViewportHost&&this.privateViewportHost.element!==host)return;
    const outer=host.getBoundingClientRect();
    const before=win.getBoundingClientRect();
    const beforeApp=App.element.getBoundingClientRect();
    const scale=outer.height/host.offsetHeight;
    if(!Number.isFinite(scale)||scale<.25||scale>4||before.height<100||
      Math.abs(before.height-window.innerHeight)>8||Math.abs(beforeApp.height-before.height)>8)return;
    if(!this.privateViewportHost&&outer.height-before.height<12)return;
    if(Math.abs(outer.height-before.height)<1.5)return;

    const height=host.style.height,priority=host.style.getPropertyPriority('height');
    host.style.setProperty('height',String(before.height/scale)+'px',priority);
    const after=win.getBoundingClientRect();
    const afterApp=App.element.getBoundingClientRect();
    const same=(a:DOMRect,b:DOMRect)=>Math.abs(a.top-b.top)<1.5&&Math.abs(a.left-b.left)<1.5&&Math.abs(a.width-b.width)<1.5&&Math.abs(a.height-b.height)<1.5;
    if(!same(before,after)||!same(beforeApp,afterApp)||Math.abs(host.getBoundingClientRect().height-before.height)>2){
      if(height)host.style.setProperty('height',height,priority);else host.style.removeProperty('height');
      return;
    }
    if(!this.privateViewportHost)this.privateViewportHost={element:host,height,priority};
  }

  private initialTouchFocusCleanup?: () => void;
  private settleTouchFocus?: () => void;
  private resetTouchFocus?: () => void;
  private recoverStaleTouchFocus?: () => boolean;

  private installInitialTouchFocus() {
    this.initialTouchFocusCleanup?.();
    const field = this.input;
    if(!isIOS() || !field.isConnected ||
      !(window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true))return;

    const anchor=keyboardFocusAnchor(field,()=>!this.isHistory);
    this.settleTouchFocus=anchor.settle;
    this.resetTouchFocus=anchor.reset;
    let tap: {id:number,x:number,y:number,time:number,recover:boolean} | null = null;
    const onEarlyFocus = (event: FocusEvent) => {
      if (tap) {
        if (performance.now() - tap.time <= 450) anchor.prepare();
        return;
      }
      // A focus can arrive without an input tap (e.g. after a retargeted click).
      // Protect the actual focus only. Never create focus or cancel the gesture.
      const vv = window.visualViewport;
      if (event.isTrusted && document.activeElement === field &&
          field.selectionStart === field.selectionEnd && vv &&
          Math.abs(vv.offsetTop) <= 1 && vv.height >= window.innerHeight - 48)
        anchor.prepare();
    };
    field.addEventListener('focus',onEarlyFocus,true);
    const onTouchStart = (event: TouchEvent) => {
      tap = null;
      const recover=document.activeElement===field&&this.recoverStaleTouchFocus?.()===true;
      if(event.target !== field || !event.isTrusted || event.touches.length !== 1 ||
        (document.activeElement === field&&!recover))return;
      const point = event.touches[0];
      tap = {id:point.identifier,x:point.clientX,y:point.clientY,time:performance.now(),recover};
    };
    const onTouchMove = (event: TouchEvent) => {
      if(!tap)return;
      const point = event.touches[0];
      if(event.touches.length !== 1 || point.identifier !== tap.id ||
        Math.hypot(point.clientX-tap.x,point.clientY-tap.y)>10)tap = null;
    };
    const onTouchCancel = () => { tap = null; };
    const onTouchEnd = (event: TouchEvent) => {
      const token = tap;
      tap = null;
      if(!token || event.target !== field || !event.isTrusted || !event.cancelable ||
        !field.isConnected || (document.activeElement === field && !token.recover) || field.disabled ||
        field.readOnly || event.touches.length !== 0 ||
        event.changedTouches.length !== 1)return;
      const point = event.changedTouches[0];
      if(point.identifier !== token.id || performance.now()-token.time>450 ||
        Math.hypot(point.clientX-token.x,point.clientY-token.y)>10)return;

      // Focus inside the trusted gesture without the native reveal scroll.
      // Drafts and inserted mentions need the same protected focus as an empty field.
      // Selection gestures on an active field, long presses and failed focus stay native.
      try {
        if(document.activeElement===field){
          // If UIKit closed the keyboard but retained focus, a normal tap on
          // the already-focused element does not reopen it. Re-focus only
          // inside this trusted short tap and only on verified stale geometry.
          if(!token.recover||this.recoverStaleTouchFocus?.()!==true)return;
          field.blur();
        }
        anchor.prepare();
        field.focus({preventScroll:true});
        if(document.activeElement === field)event.preventDefault();
      } catch {} finally { if(document.activeElement!==field)anchor.reset(); }
    };
    const passive = {capture:true,passive:true};
    document.addEventListener('touchstart',onTouchStart,passive);
    document.addEventListener('touchmove',onTouchMove,passive);
    document.addEventListener('touchcancel',onTouchCancel,passive);
    document.addEventListener('touchend',onTouchEnd,{capture:true,passive:false});

    this.initialTouchFocusCleanup = () => {
      field.removeEventListener('focus',onEarlyFocus,true);
      anchor.dispose();
      this.settleTouchFocus=undefined;
      this.resetTouchFocus=undefined;
      tap = null;
      document.removeEventListener('touchstart',onTouchStart,true);
      document.removeEventListener('touchmove',onTouchMove,true);
      document.removeEventListener('touchcancel',onTouchCancel,true);
      document.removeEventListener('touchend',onTouchEnd,true);
      this.initialTouchFocusCleanup = undefined;
    };
  }


  private roomChatTone(color:string) {
    return color==='#186400'?'green':color==='#940000'?'red':color==='#113B81'?'night':color==='#C46509'?'day':color==='#545454'?'muted':'neutral';
  }

  private isRoomDeadMessage(m:any, live:boolean) {
    const user=m[PacketDataKeys.USER];
    if(!user || (live && !this.isGame)) return false;
    const type=Number(m[PacketDataKeys.MESSAGE_TYPE]), id=user[PacketDataKeys.PLAYER_OBJECT_ID];
    // Type 12 was rendered as muted text by the original room chat.
    if(type===12) return true;
    if(live && user[PacketDataKeys.ALIVE]===false) return true;
    if(!id) return false;
    if(live && (this.playersData[id]?.alive===false || this.getPlayerDataFromPUO(id)?.alive===false)) return true;
    return this.deadPlayers.has(id);
  }

  private finishRoomBubble(msg:HTMLElement, style:number, m:any, color:string, dead=false,lastWord=false) {
    msg.className='brc-bubble'+(style>0?' brc-bubble-custom':'')+(dead?' brc-bubble-dead':'')+(lastWord?' brc-bubble-last-word':'');
    if(dead){
      const label=document.createElement('span');label.className='brc-dead-label';label.textContent=lastWord?'Последнее слово':'Мёртвый';msg.prepend(label);
    }
    msg.dataset.tone=this.roomChatTone(color);
    msg.style.color='var(--brc-message-ink,'+color+')';
    msg.style.width=style>0?'100%':'fit-content';
    msg.style.maxWidth='100%';
    msg.style.padding=this.isGame?'6px 9px':'5px 9px';
    msg.style.borderRadius=this.isGame?'10px':'11px';
    msg.style.background=style>0?msg.style.background:
      'var(--brc-peer-bg,#fffdf9)';
    msg.style.fontSize='16px';
    msg.style.lineHeight='1.32';
    this.appendRoomChatTime(msg,m);
  }

  private appendRoomChatTime(msg: HTMLElement, m: any) {
    const created=m[PacketDataKeys.CREATED];
    const numeric=typeof created==='number'||(typeof created==='string'&&/^\d{10,13}$/.test(created))?Number(created):NaN;
    const ms=numeric>=1000000000&&numeric<10000000000?numeric*1000:numeric;
    if(Number.isFinite(ms)&&ms>=946684800000&&ms<4102444800000){
      const date=new Date(ms);
      const time=document.createElement('time');
      time.className='brc-time';
      time.dateTime=date.toISOString();
      time.textContent=String(date.getHours()).padStart(2,'0')+':'+String(date.getMinutes()).padStart(2,'0');
      msg.appendChild(time);
    }
  }


  private roomWatchdog=new RoomStallWatch(message=>App.logger.info('[Связь комнаты] '+message));
  private roomReconnectInProgress=false;
  private roomRecoveryApplying=false;
  private roomRecoveryStopped=false;
  // Start notifications and table snapshots are separate packets. A healthy
  // transport/heartbeat is not proof that the initial active table arrived.
  private roomStartSync?: { socket: WebSocket; nextAt: number; attempts: number };
  private armRoomStartSync(now: number, socket: WebSocket) {
    if (!socket || this.isHistory || this.status === 4 || this.element.classList.contains('brc-active')) return;
    if (this.roomStartSync?.socket === socket) return;
    this.roomStartSync = {socket, nextAt: now + 1200, attempts: 0};
  }

  private observeRoomStart(packet: any, now: number, socket: WebSocket) {
    if (!packet || this.isHistory) return;
    const type = packet[PacketDataKeys.TYPE];
    const status = type === PacketDataKeys.GAME_STATUS ? packet[PacketDataKeys.GAME_STATUS]?.[PacketDataKeys.STATUS] :
      type === PacketDataKeys.ROOM_STATISTICS ? packet[PacketDataKeys.ROOM_STATISTICS]?.[PacketDataKeys.GAME_STATUS]?.[PacketDataKeys.STATUS] : undefined;
    if (status === 0 || status === 1 || status === 2 || status === 4 || type === PacketDataKeys.GAME_FINISHED) {
      this.roomStartSync = undefined;
      return;
    }
    const message = type === PacketDataKeys.MESSAGE ? packet[PacketDataKeys.MESSAGE] : undefined;
    const hasStartMessage = message && !message[PacketDataKeys.USER] && [4,6,7,8,9].includes(Number(message[PacketDataKeys.MESSAGE_TYPE]));
    const hasPhase = type === PacketDataKeys.GAME_DAYTIME && [0,1,2,3].includes(packet[PacketDataKeys.DAYTIME]);
    if (status === 3 || hasStartMessage || hasPhase) this.armRoomStartSync(now,socket);
    // The active screen's phase handler is not registered until initGame.
    // Retain a delivered phase during the short pre-snapshot interval.
    if (hasPhase && this.status === 3 && !this.element.classList.contains('brc-active')) {
      this.gameDayTime = packet[PacketDataKeys.DAYTIME];
    }
  }

  private checkRoomStartSync(now: number, socket: WebSocket | undefined): boolean {
    if (this.lifecycleClosed || this.isHistory || this.status === 4 || this.element.classList.contains('brc-active')) {
      this.roomStartSync = undefined;
      return false;
    }
    if (!socket || (this.roomStartSync && this.roomStartSync.socket !== socket)) this.roomStartSync = undefined;
    if (socket && this.status === 3) this.armRoomStartSync(now,socket);
    const pending = this.roomStartSync;
    if (!pending) return false;
    if (this.roomRecoveryStopped || this.roomReconnectInProgress || !this.isInitialized || !this.admitted ||
        !this.roomObjectId || !App.user.token || !this.tableReady() || document.visibilityState !== 'visible' ||
        navigator.onLine === false || App.server.roomRecoveryReadySocket !== socket) return true;
    if (now < pending.nextAt) return true;
    if (pending.attempts >= 2) return false;
    // Reattach the existing subscription only; never send ROOM_ENTER,
    // REMOVE_PLAYER, registration, votes or role actions.
    pending.attempts++;
    pending.nextAt = now + 4500;
    try {
      if (this.attachPlayer()) App.logger.info('[Старт игры] Запрошены данные текущей комнаты');
    } catch { App.logger.info('[Старт игры] Не удалось запросить данные'); }
    return true;
  }



  private checkRoomRecovery(){
    const server=App.server,socket=server.webSocket;
    if (this.checkRoomStartSync(Date.now(), socket)) return;
    const eligible=!this.roomRecoveryStopped&&!this.roomReconnectInProgress&&App.screen===this&&
      server.isReconnectingEnabled&&this.isInitialized&&!this.isHistory&&this.status===3&&!!this.me()&&!!App.user.token&&
      document.visibilityState==='visible'&&navigator.onLine!==false&&server.roomRecoveryReadySocket===socket&&
      socket?.readyState===WebSocket.OPEN;
    const action=this.roomWatchdog.check(Date.now(),socket||null,!!eligible);
    if(!action||!eligible)return;
    try{
      if(action==='reattach'){
        server.send(PacketDataKeys.CREATE_PLAYER,{
          [PacketDataKeys.USER_OBJECT_ID]:App.user.objectId,[PacketDataKeys.TOKEN]:App.user.token,
          [PacketDataKeys.ROOM_OBJECT_ID]:this.roomObjectId,[PacketDataKeys.ROOM_MODEL_TYPE]:this.modelType
        });
      }else if(server.webSocket===socket&&server.isReconnectingEnabled){
        socket.close();
      }
    }catch{App.logger.info('[Связь комнаты] Не удалось восстановить подписку');}
  }

  private keyboardCleanup?: () => void;
  private keyboardInsetLogical = 0;

  rolesElem!: HTMLDivElement;
  timerEl!: HTMLDivElement;

  meElem?: HTMLElement
  yourRoleElem?: HTMLSpanElement
  deadImgElem?: HTMLImageElement
  myVoteElem?: HTMLDivElement
  affectedByRolesElem?: HTMLDivElement

  localFirstMessages: any[] = [];
  localAffectedByRoles: Role[] = [];

  clearMessages = true

  isInitialized = false
  preInitCallback: Function = () => {}

  modelType = 0;
  title = 'Комната';
  maxPlayers = 8
  minPlayers = 1
  minLevel = 1;
  isVipEnabled = false
  selectedRoles: Role[] = [];
  playerRoles: Record<string, number> = {};
  status = 0; // 0 - регистрация, 1 - отсчёт, 2 - подготовка, 3 - игра, 4 - конец игры
  get isGame() { return this.status == 3; }
  get isWaitingRoom() { return [0, 1, 2].includes(this.status); }
  knownMafiaRoles = new Map<string, Role>();
  gameDayTime = 0;
  timer = 0;
  playersStat: any
  isHistory = false

  oldAppSettingsData: any;

  kicks: Record<string, number> = {}

  usersWaiting: string[] = [];
  playersData: Record<string, {
    index?: number
    username?: string
    alive?: boolean
    userObjectId?: string
    playerObjectId?: string
    role?: Role
    preRole?: Role
    affectedByRoles?: Role[]
    isDayActionUsed?: boolean
    isNightActionAlternative?: boolean
    isNightActionUsed?: boolean
    autoClick?: boolean
    didAutoClick?: boolean
    vote?: number
  }> = {}
  players: any[] = [];

  messages: any[] = [];
  joinLeaveMessages: Record<string, HTMLElement> = Object.create(null);
  lastMessage!: {
    username?: any,
    phase?: number,
    divM?: HTMLElement
  }

  private updateComposerAction?: () => void;
  private closeMessageStylePicker?: () => void;

  private roomOwnDecorations: Record<string, any> = {};
  private inviteFriendsButton?: HTMLButtonElement;
  private inviteFriendsOverlay?: HTMLDivElement;

  /*
    One-shot screen navigation guard.
    Profile -> PrivateChat should replace the visual Screen without sending
    REMOVE_PLAYER to the server. The flag is consumed by destroy().
  */
  private preservePlayerOnDestroyOnce = false;

  private endGameResult:
    | 'peaceful'
    | 'mafia'
    | 'draw'
    | null = null;

  private endGameResultNotified = false;
  private endGameWinnerFromPacket = false;
  private endGameRewards: {experience?: number; silver?: number; rating?: number; item?: string; decoration?: string} = {};
  private endGameCard?: {box: Box; content: HTMLElement; emblem: HTMLElement; title: HTMLElement; subtitle: HTMLElement; rewards: HTMLElement; actions: HTMLElement; create: HTMLButtonElement};
  private static createdRooms = new Map<string,string>();

  constructor(public roomObjectId: string, public options: {
    password?: string
    sendRoomEnter?: boolean
    creationAccountId?: string
    isHistory?: boolean
    isMM?: boolean
    dontWaitForAnswer?: boolean
    data?: any,
    selectedRoles?: Role[]
    onJoinFailure?: () => void
    resumeState?: {
      modelType?: number
      title?: string
      maxPlayers?: number
      minPlayers?: number
      minLevel?: number
      isVipEnabled?: boolean
      selectedRoles?: Role[]
      status?: number
      gameDayTime?: number
    }
  } = {}){
    // Subscribe before the first handshake so a fast room update is not lost.
    super('Room', true);

    if(typeof options.sendRoomEnter != 'boolean') options.sendRoomEnter = true;
    if(options.isHistory) {
      this.isHistory = true;
      this.status = 3;
      this.title = options.data.title;
      this.playersData = options.data.playersData;
      this.playersStat = options.data.playersStat;
      this.selectedRoles = options.data.selectedRoles;
      this.localFirstMessages = options.data.messages;
    }

    /*
      When returning from PrivateChat we deliberately kept the server-side
      player in the room. Restore the last known room metadata immediately,
      then CREATE_PLAYER below is used only to re-attach this UI/client and
      obtain fresh ROOM_STATISTICS.
    */
    if(options.resumeState) {
      const state = options.resumeState;

      if(typeof state.modelType == 'number')
        this.modelType = state.modelType;

      if(typeof state.title == 'string')
        this.title = state.title;

      if(typeof state.maxPlayers == 'number')
        this.maxPlayers = state.maxPlayers;

      if(typeof state.minPlayers == 'number')
        this.minPlayers = state.minPlayers;

      if(typeof state.minLevel == 'number')
        this.minLevel = state.minLevel;

      if(typeof state.isVipEnabled == 'boolean')
        this.isVipEnabled = state.isVipEnabled;

      if(Array.isArray(state.selectedRoles))
        this.selectedRoles = state.selectedRoles.slice();

      if(typeof state.status == 'number')
        this.status = state.status;

      if(typeof state.gameDayTime == 'number')
        this.gameDayTime = state.gameDayTime;
    }

    App.title = 'Комната';

    /*
      Keep Room on the same stable App.height coordinate system as the
      finished PrivateChat. VisualViewport is consulted only while the
      room chat input is focused.
    */
    this.element.style.position = 'relative';
    this.element.style.top = '0';
    this.element.style.left = '0';
    this.element.style.width = '100%';
    this.element.style.height = App.height + 'px';
    this.element.style.maxHeight = App.height + 'px';
    this.element.style.overflow = 'hidden';
    this.element.style.boxSizing = 'border-box';
    this.element.style.transformOrigin = 'top left';
    this.element.id='bafia-room';
    if(!isMobile())this.element.classList.add('brc-compact');
    const roomChatStyle=document.createElement('style');roomChatStyle.textContent=`#bafia-room .brc-messages{box-sizing:border-box;padding:6px 8px;scrollbar-width:thin;scrollbar-color:#bba7a1 transparent;border-radius:9px;overscroll-behavior:contain;text-align:left}
#bafia-room .brc-row{flex:0 0 auto;gap:6px;margin:5px 0 4px;min-width:0}
#bafia-room.brc-registration-keyboard:not(.brc-active) .brc-roster-panel{display:none!important}
#bafia-room .brc-avatar{margin:0;display:block;object-fit:cover;border:1px solid #c8afa5;box-sizing:border-box;background:#d9cbc4;cursor:pointer}
#bafia-room .brc-phase-photo{position:relative;display:block;flex:0 0 var(--bct-avatar,38px);width:var(--bct-avatar,38px);height:var(--bct-avatar,38px);margin:2px 0 0;--brc-phase:#335e91;--brc-phase-ink:#fff;--brc-phase-edge:#f2eae2}
#bafia-room.brc-night .brc-phase-photo{--brc-phase:#b5d4ff;--brc-phase-ink:#23272e;--brc-phase-edge:#22262d}
#bafia-room .brc-phase-photo>.brc-avatar{display:block;width:100%!important;height:100%!important;margin:0!important}
#bafia-room .brc-phase-seal{position:absolute;display:grid;place-items:center;right:-1px;bottom:-1px;width:15px;height:15px;box-sizing:border-box;border:1px solid var(--brc-phase-edge);border-radius:50%;background:var(--brc-phase);color:var(--brc-phase-ink);pointer-events:none}
#bafia-room .brc-phase-seal svg{width:10px;height:10px;display:block}

#bafia-room .brc-column{gap:3px;max-width:85%;min-width:0;align-items:flex-start;line-height:1.3}
#bafia-room.brc-active .brc-column{max-width:100%}
#bafia-room .brc-nick{cursor:pointer}
#bafia-room .brc-nick-wrap{flex:0 1 auto!important}
#bafia-room .brc-nick:has(>.brc-nick-wrap>[data-bafia-username-animation="1"]){min-width:min(125px,100%)}
#bafia-room .brc-nick:has(>.brc-nick-wrap>[data-bafia-username-animation="1"]):has(>.brc-nick-wrap+span){min-width:min(154px,100%)}
#bafia-room .brc-nick-wrap:has(>[data-bafia-username-animation="1"]){width:100%!important;min-width:0!important}
#bafia-room .brc-nick-text{min-width:0}
#bafia-room :is(.brc-nick,.brc-nick-wrap,.brc-nick-text,.brc-waiting-name,.brc-waiting-wrap,.brc-waiting-nick){-webkit-text-size-adjust:100%;text-size-adjust:100%}
#bafia-room .brc-nick-text,#bafia-room .brc-waiting-nick{font-family:inherit;font-weight:700;font-synthesis:none;line-height:1.25}
#bafia-room .brc-bubble{max-width:100%;border:1px solid #d6c8c0;box-shadow:0 1px 2px #49312a0b;white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word}
#bafia-room .brc-bubble.brc-bubble-custom{border-color:#967d6e38;box-shadow:none}
#bafia-room .brc-dead-label{display:block;width:fit-content;max-width:100%;box-sizing:border-box;margin:0 0 3px;padding:2px 5px;border:1px solid #b59aa0;border-radius:5px;background:#f0dce0;color:#763c49;font-size:11px;font-weight:800;line-height:1.1;letter-spacing:.025em;white-space:nowrap}
#bafia-room .brc-bubble-dead:not(.brc-bubble-custom){--brc-peer-bg:#e0d7d6;--brc-message-ink:#553f47;border-color:#b69da2;border-inline-start:3px solid #a56776}
#bafia-room.brc-night .brc-bubble-dead:not(.brc-bubble-custom){--brc-peer-bg:#3d3541;--brc-message-ink:#ebd8df;border-color:#735c70;border-inline-start:3px solid #bb8799}
#bafia-room.brc-night .brc-dead-label{background:#613b4d;color:#ffdee5;border-color:#b37b8e}
#bafia-room .brc-bubble-last-word .brc-dead-label{background:#ead9b8;color:#654713;border-color:#bc985c}
#bafia-room .brc-bubble-last-word:not(.brc-bubble-custom){--brc-peer-bg:#eee1c7;--brc-message-ink:#4c3823;border-color:#baa275;border-inline-start:3px solid #b8883e}
#bafia-room.brc-night .brc-bubble-last-word .brc-dead-label{background:#68502d;color:#ffebc7;border-color:#b68f51}
#bafia-room.brc-night .brc-bubble-last-word:not(.brc-bubble-custom){--brc-peer-bg:#463d32;--brc-message-ink:#f3e4cb;border-color:#846746;border-inline-start:3px solid #d2a359}
#bafia-room .brc-bubble img{max-width:100%;object-fit:contain;vertical-align:middle}
#bafia-room .brc-time{display:block;text-align:right;font:10px/1.15 Arial,sans-serif;color:#746966;margin-top:2px;font-variant-numeric:tabular-nums}
#bafia-room .brc-system{align-self:center;width:fit-content;max-width:100%;box-sizing:border-box;padding:4px 7px;border-radius:7px;background:#fffdf9a8;border:1px solid #d9cbc0;font-size:14px;line-height:1.28;text-align:center;flex:0 0 auto;overflow-wrap:anywhere}
#bafia-room .brc-system[data-tone="green"]{background:#e5efde;border-color:#b9d0ae}
#bafia-room .brc-system[data-tone="red"]{background:#f3dfdf;border-color:#dab8b8}
#bafia-room .brc-system[data-tone="night"]{background:#e0e7f3;border-color:#b3c3da}
#bafia-room .brc-system[data-tone="day"]{background:#fff1d9;border-color:#e0c29c}
#bafia-room .brc-system button{display:inline-flex;justify-content:center;align-items:center;min-height:32px;max-width:100%;padding:4px 10px;margin:2px;border:1px solid #ab3b45;border-radius:8px;white-space:normal;background:#c33d47;color:#fff5ef;font-size:13px}
#bafia-room .brc-system button:enabled:hover,#bafia-room .brc-system button:enabled:active{background:#a82c36;transform:none}
#bafia-room .brc-system button:disabled{background:#a5a09d;border-color:#928b87;color:#fff}
#bafia-room .brc-footer{background:#f3ebe5;box-shadow:inset 0 1px #d9c7bd;border-radius:9px 9px 0 0}
#bafia-room .brc-composer{gap:5px;padding:0 5px;min-width:0}
#bafia-room .brc-composer input.brc-input{height:40px;min-height:40px;box-sizing:border-box;border:1px solid #cfbdb2;border-radius:12px;outline:none;padding:0 10px;background:#fffdf9;color:#352b30}
#bafia-room .brc-composer input.brc-input:focus{border-color:#c15360;box-shadow:0 0 0 1px #d4a1a6}
#bafia-room .brc-input::placeholder{color:#92817c}
#bafia-room .brc-composer .brc-emoji,#bafia-room .brc-composer .brc-send,#bafia-room .brc-composer button.brc-palette{box-sizing:border-box;border-radius:10px;cursor:pointer;object-fit:contain}
#bafia-room .brc-composer .brc-emoji{background:#fffaf4;border:1px solid #d6c5ba;padding:3px}
#bafia-room .brc-composer .brc-send{background:linear-gradient(145deg,#cb414c,#ac2937);border:1px solid #9c2832;padding:8px}
#bafia-room .brc-composer button.brc-palette{border:1px solid #d6c5ba;background:#fffaf4;box-shadow:none}
#bafia-room .brc-composer button.brc-palette:enabled:hover,#bafia-room .brc-composer button.brc-palette:enabled:active{background:#f0dfd3;transform:none}
#bafia-room .brc-emoji-panel img{background:#fffaf4;border:1px solid #e3d5cb;border-radius:8px;box-sizing:border-box;padding:3px}
#bafia-room.brc-active{--brc-game-ink:#352b30;--brc-game-mafia:#940000;--brc-game-civil:#186400;--brc-timer-urgent:#940000;--brc-timer-red:#b22c35;--brc-timer-amber:#8e510d}
#bafia-room.brc-active.brc-night{--brc-game-ink:#eee8e6;--brc-game-mafia:#ffb1b1;--brc-game-civil:#b8e4ac;--brc-timer-urgent:#ff8792;--brc-timer-red:#ffb1b1;--brc-timer-amber:#ffcf89}
#bafia-room.brc-active :is(.brc-roster-panel,.brc-info-panel) .black{color:var(--brc-game-ink)}
#bafia-room.brc-active .brc-messages{padding:4px}
#bafia-room.brc-active .brc-info-panel{container-type:inline-size}
@container (max-width:235px){
  #bafia-room.brc-active .brc-info-panel>div:last-child{padding:4px!important;line-height:1.08}
  #bafia-room.brc-active .brc-info-panel>div:last-child>.black{margin-top:auto!important;padding-block:0!important}
}

/* Compact active-game summary only while the native keyboard actually uses space. */
#bafia-room.brc-game-keyboard.brc-active .brc-info-panel{height:42px!important;max-height:none!important;box-sizing:border-box;align-items:center;gap:5px;padding:4px 6px;overflow:hidden!important}
#bafia-room.brc-game-keyboard.brc-active .brc-messages{transition:none!important}
#bafia-room.brc-game-keyboard .brc-own-role{flex:0 1 auto;min-width:0;height:32px;flex-direction:row!important;justify-content:flex-start!important;padding:0!important;gap:5px}
#bafia-room.brc-game-keyboard .brc-role-label{font-size:12px!important;font-weight:600;line-height:1.15;text-align:left!important;padding:0!important;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#bafia-room.brc-game-keyboard .brc-role-label :is(.brc-role-prefix,br),#bafia-room.brc-game-keyboard .brc-own-nick{display:none!important}
#bafia-room.brc-game-keyboard .brc-role-image{order:-1;flex:0 0 23px;width:23px!important;height:32px!important;object-fit:contain}
#bafia-room.brc-game-keyboard .brc-role-dead{width:23px!important;height:32px!important;left:0!important;top:0!important;object-fit:contain;pointer-events:none}
#bafia-room.brc-game-keyboard .brc-role-vote{font-size:9px!important;left:13px!important;right:auto!important;bottom:0!important;padding:1px 2px!important}
#bafia-room.brc-game-keyboard .brc-role-effects{flex:0 1 auto;min-width:0;width:auto!important;max-width:54px;height:32px!important;margin:0!important;overflow:auto;scrollbar-width:none}
#bafia-room.brc-game-keyboard .brc-role-effects:empty{display:none!important}
#bafia-room.brc-game-keyboard .brc-role-effects img{width:11px!important;height:15px!important;margin:0 1px!important;object-fit:contain}
#bafia-room.brc-game-keyboard .brc-game-summary{flex:1 0 auto;min-width:0;width:auto!important;padding:0!important;justify-content:center!important}
#bafia-room.brc-game-keyboard .brc-game-summary>:not(.brc-game-timer){display:none!important}
#bafia-room.brc-game-keyboard .brc-game-timer{font-size:22px!important;line-height:1!important;margin:0!important;padding:0 2px!important;font-variant-numeric:tabular-nums}
#bafia-room.brc-active .brc-row{gap:6px;margin:5px 0 4px}
#bafia-room.brc-active .brc-avatar{width:38px;height:38px;flex:0 0 38px}
#bafia-room.brc-active .brc-composer input.brc-input{height:46px;min-height:46px;font-size:16px}
#bafia-room.brc-active .brc-composer :is(.brc-emoji,.brc-send){width:46px;height:46px;flex:0 0 46px}
#bafia-room .brc-send-hit{display:contents}
#bafia-room:not(.brc-compact) .brc-composer .brc-send-hit{display:flex;align-items:center;box-sizing:border-box;width:66px;height:48px;flex:0 0 66px;margin-inline:-5px;padding-inline:5px;touch-action:none;cursor:pointer}
#bafia-room:not(.brc-compact) .brc-composer .brc-send{width:56px;height:48px;flex:0 0 56px}
#bafia-room.brc-active:not(.brc-compact) .brc-composer :is(.brc-send-hit,.brc-send){height:48px}
#bafia-room:not(.brc-compact) .brc-composer input.brc-input{height:48px;min-height:48px}
#bafia-room:not(.brc-compact) .brc-composer .brc-emoji{width:48px;height:48px;flex:0 0 48px}
#bafia-room:not(.brc-compact) .brc-composer button.brc-palette{width:48px!important;height:48px!important;flex:0 0 48px}
#bafia-room.brc-active:not(.brc-compact) .brc-composer input.brc-input{height:48px;min-height:48px}
#bafia-room.brc-active:not(.brc-compact) .brc-composer .brc-emoji{width:48px;height:48px;flex:0 0 48px}
#bafia-room.brc-active.brc-compact .brc-composer input.brc-input{height:32px;min-height:32px;font-size:15px}
#bafia-room.brc-active.brc-compact .brc-composer :is(.brc-emoji,.brc-send){width:32px;height:32px;flex:0 0 32px}
#bafia-room.brc-active.brc-compact .brc-composer .brc-send{padding:5px}
#bafia-room.brc-active .brc-system{padding:3px 5px;font-size:13px}
#bafia-room.brc-night{--brc-canvas:#22262d;--brc-outline:#434955;--brc-peer-bg:#303640;--brc-nick-color:#eee8e6;--brc-index-color:#f1a8c0;--brc-emoji-panel-bg:#252934}
#bafia-room.brc-night .brc-messages{scrollbar-color:#666b74 #242830}
#bafia-room.brc-night .brc-bubble{--brc-message-ink:#f2eeea;border-color:#474e5a}
#bafia-room.brc-night .brc-bubble[data-tone="green"]{--brc-message-ink:#b8e4ac}
#bafia-room.brc-night .brc-bubble[data-tone="red"]{--brc-message-ink:#ffb1b1}
#bafia-room.brc-night .brc-bubble[data-tone="night"]{--brc-message-ink:#b9d8ff}
#bafia-room.brc-night .brc-bubble[data-tone="day"]{--brc-message-ink:#ffcf89}
#bafia-room.brc-night .brc-bubble[data-tone="muted"]{--brc-message-ink:#cbd1d9}
#bafia-room.brc-night .brc-bubble:not(.brc-bubble-custom){--brc-mention-color:#ffa8ca;box-shadow:none}
#bafia-room.brc-night .brc-bubble-custom{--brc-message-ink:#111116;--brc-mention-color:#210615;border-color:#967d6e70}
#bafia-room.brc-night .brc-bubble-custom[data-tone="green"]{--brc-message-ink:#0a1707}
#bafia-room.brc-night .brc-bubble-custom[data-tone="red"]{--brc-message-ink:#20070a}
#bafia-room.brc-night .brc-bubble-custom[data-tone="night"]{--brc-message-ink:#061122}
#bafia-room.brc-night .brc-bubble-custom[data-tone="day"]{--brc-message-ink:#1d1208}
#bafia-room.brc-night .brc-bubble-custom[data-tone="muted"]{--brc-message-ink:#101117}
#bafia-room.brc-night .brc-time{color:#bac1cb}
#bafia-room.brc-night .brc-bubble-custom .brc-time{color:#111116}
#bafia-room.brc-night .brc-avatar{background:#343942;border-color:#68717c}
#bafia-room.brc-night .brc-system{--brc-system-ink:#eae5e2;background:#30333b;border-color:#4b4e59}
#bafia-room.brc-night .brc-system[data-tone="green"]{--brc-system-ink:#b8e4ac;background:#28372d;border-color:#435e45}
#bafia-room.brc-night .brc-system[data-tone="red"]{--brc-system-ink:#ffb1b1;background:#432e36;border-color:#6e444b}
#bafia-room.brc-night .brc-system[data-tone="night"]{--brc-system-ink:#b9d8ff;background:#29374b;border-color:#475e7c}
#bafia-room.brc-night .brc-system[data-tone="day"]{--brc-system-ink:#ffcf89;background:#453724;border-color:#6b5437}
#bafia-room.brc-night .brc-system[data-tone="muted"]{--brc-system-ink:#cbd1d9}
#bafia-room.brc-night .brc-system button:disabled{background:#4e5058;border-color:#64656f;color:#d1cdd0}
#bafia-room.brc-night .brc-footer{background:#252934;box-shadow:inset 0 1px #424752}
#bafia-room.brc-night .brc-composer input.brc-input{background:#343944;border-color:#515968;color:#f2eeea}
#bafia-room.brc-night .brc-composer input.brc-input:focus{border-color:#c87080;box-shadow:0 0 0 1px #804b5a}
#bafia-room.brc-night .brc-input::placeholder{color:#b3b8c1}
#bafia-room.brc-night .brc-composer .brc-emoji,#bafia-room.brc-night .brc-composer button.brc-palette{background:#343944;border-color:#515968}
#bafia-room.brc-night .brc-composer button.brc-palette:enabled:hover,#bafia-room.brc-night .brc-composer button.brc-palette:enabled:active{background:#424853}
#bafia-room.brc-night .brc-emoji-panel{background:#252934;border-color:#515968;box-shadow:0 -2px 9px #171920b0}
#bafia-room.brc-night .brc-emoji-panel img{background:#343944;border-color:#515968}
#bafia-room .brc-send:focus-visible,#bafia-room .brc-emoji:focus-visible,#bafia-room .brc-palette:focus-visible{outline:2px solid #e18a8c;outline-offset:2px}
#bafia-room.brc-compact .brc-composer input.brc-input{height:25px;min-height:25px;font-size:14px}
#bafia-room.brc-compact .brc-composer .brc-send{padding:3px}
`;this.element.appendChild(roomChatStyle);

    if(options.isMM){
      this.title = 'Соревновательный режим';
      App.title = 'Соревновательный режим';
      this.maxPlayers = 12;
      this.modelType = 1;
    }
    if(options.selectedRoles){
      this.selectedRoles = options.selectedRoles;
    }

    this.oldAppSettingsData = JSON.parse(JSON.stringify(App.settings.data));

    (async () => {
      this.element.style.transition = 'background 1s';
      this.element.style.background = `url(${await getBackgroundImg('day3')}) 0% 0% / cover`
      this.clearMessages = App.settings.data.game.clearMessages
    })();

    this.headerElem = document.createElement('div');
    this.headerElem.className = 'header';
    this.element.appendChild(this.headerElem);
    const back = document.createElement('button');
    back.className = 'back';
    back.onclick = () => this.emit('back');
    const backImg = document.createElement('img');
    backImg.width = 24;
    getTexture(`ui/Jb.png`).then(e => backImg.src = e);
    back.appendChild(backImg);
    this.headerElem.appendChild(back);
    this.titleElem = document.createElement('label');
    this.titleElem.style.userSelect = 'text';

    /*
      Keep the left side of the header independent from the role icons.
      Long room names are ellipsized on the first line; current players and
      [min/max] live on a small second line and therefore remain readable.
    */
    this.titleElem.style.flex = '1 1 160px';
    this.titleElem.style.minWidth = '0';
    this.titleElem.style.width = 'auto';
    this.titleElem.style.display = 'flex';
    this.titleElem.style.flexDirection = 'column';
    this.titleElem.style.justifyContent = 'center';
    this.titleElem.style.alignItems = 'flex-start';
    this.titleElem.style.overflow = 'hidden';
    this.titleElem.style.lineHeight = '1.08';
    this.titleElem.style.marginRight = '6px';

    this.roomTitleTextElem =
      document.createElement('span');

    this.roomTitleTextElem.style.display = 'block';
    this.roomTitleTextElem.style.width = '100%';
    this.roomTitleTextElem.style.whiteSpace = 'nowrap';
    this.roomTitleTextElem.style.overflow = 'hidden';
    this.roomTitleTextElem.style.textOverflow = 'ellipsis';

    this.roomPlayersCountElem =
      document.createElement('span');

    this.roomPlayersCountElem.style.display = 'block';
    this.roomPlayersCountElem.style.width = '100%';
    this.roomPlayersCountElem.style.marginTop = '3px';
    this.roomPlayersCountElem.style.fontSize =
      isMobile() ? '11px' : '12px';
    this.roomPlayersCountElem.style.fontWeight = '400';
    this.roomPlayersCountElem.style.whiteSpace = 'nowrap';
    this.roomPlayersCountElem.style.overflow = 'hidden';
    this.roomPlayersCountElem.style.textOverflow = 'ellipsis';
    this.roomPlayersCountElem.style.opacity = '.92';

    this.titleElem.appendChild(
      this.roomTitleTextElem
    );

    this.titleElem.appendChild(
      this.roomPlayersCountElem
    );

    this.headerElem.appendChild(this.titleElem);

    this.loadingDivElem = document.createElement('div');
    this.loadingDivElem.style.display = 'flex';
    this.loadingDivElem.style.justifyContent = 'center';
    this.loadingDivElem.style.margin = '15px'
    this.element.appendChild(this.loadingDivElem);
    this.loadingElem = document.createElement('img');
    this.loadingElem.style.textAlign = 'center';
    getTexture(`loading/2f.png`).then(e => this.loadingElem.src = e);
    this.loadingDivElem.appendChild(this.loadingElem);

    this.on('back', () => {
      App.screen = this.options.isMM ? new Dashboard() : this.isHistory ? new History() : new Rooms();
    });

    this.init();
  }

  preservePlayerOnNextDestroy(){
    this.preservePlayerOnDestroyOnce = true;
  }

  /*
    ROOM_ENTER can be rejected before this Room has actually joined.
    In that case:
      - do NOT send REMOVE_PLAYER from destroy();
      - stop the async reconnect pipeline immediately;
      - restore the caller's screen when it supplied onJoinFailure.
  */
  private abortRoomJoin(
    message: string,
    options?: any
  ){
    this.preservePlayerOnDestroyOnce = true;

    try {
      if(this.options.onJoinFailure) {
        this.options.onJoinFailure();
      } else {
        App.screen = new Rooms();
      }
    } catch {
      App.screen = new Rooms();
    }

    MessageBox(
      message,
      options
    );

    return false as const;
  }

  private shouldShowInviteFriendsButton(){
    /*
      Ordinary ADD/REMOVE player updates must not hide the invite button.
      Hide it only once preparation/game/end has actually started.
    */
    const status =
      Number(this.status);

    return (
      !this.isHistory &&
      status !== 2 &&
      status !== 3 &&
      status !== 4
    );
  }

  private syncInviteFriendsButton(){
    const button =
      this.inviteFriendsButton;

    if(!button)
      return;

    /*
      Keep the button anchored to the stable players panel. The roster itself
      is fully redrawn whenever somebody enters/leaves.
    */
    if(
      this.playersListElem &&
      !this.playersListElem.contains(button)
    ) {
      this.playersListElem.appendChild(
        button
      );
    }

    button.style.display =
      this.shouldShowInviteFriendsButton()
        ? 'flex'
        : 'none';
  }

  private updateRoomHeader(
    playersCount?: number
  ){
    if(!this.roomTitleTextElem) return;

    this.roomTitleTextElem.textContent =
      this.title;

    if(!this.roomPlayersCountElem) return;

    if(typeof playersCount == 'number') {
      this.roomPlayersCountElem.textContent =
        `Игроков в комнате: ${playersCount} [${this.minPlayers}/${this.maxPlayers}]`;
    } else {
      this.roomPlayersCountElem.textContent =
        `[${this.minPlayers}/${this.maxPlayers}]`;
    }
  }

  tick(dt: number){
    if(dt % 2 < 1) return;
    if(this.loadingElem)
      this.loadingElem.style.transform = `rotateZ(${this.rotation % 360}deg)`
    this.rotation+=30;
  }

  private tableSocket?: WebSocket;

  private cardRevision = 0;
  private confirmedViewer = '';
  private confirmViewer(snapshot: any, reset: boolean) {
    if (reset) this.confirmedViewer = '';
    const id = this.viewerPlayerId();
    const roster = snapshot?.[PacketDataKeys.PLAYERS];
    if (id && Array.isArray(roster) && roster.some((row: any) =>
      row?.[PacketDataKeys.PLAYER_USER]?.[PacketDataKeys.PLAYER_OBJECT_ID] === id
    )) this.confirmedViewer = id;
  }

  private liveParticipant() {
    const id = this.viewerPlayerId();
    return !!id && id === this.confirmedViewer && !this.isHistory && this.status === 3 &&
      this.me()?.playerObjectId === id && this.me()?.alive === true;
  }

  private canAct() {
    return this.liveParticipant() && !this.roomRecoveryApplying && this.tableReady();
  }

  private surrenderButton?: HTMLButtonElement;
  private tableReady() {
    const socket = App.server.webSocket;
    return this.tableSocket === socket && this.currentLoad(socket) && App.server.canSend();
  }
  private manualJoin = false;
  private entrySent = false;
  private admitted = false;

  private acceptsRoom(packet: any) {
    const id = packet?.[PacketDataKeys.ROOM_OBJECT_ID] ??
      packet?.[PacketDataKeys.ROOM]?.[PacketDataKeys.OBJECT_ID] ??
      packet?.[PacketDataKeys.ROOM_STATISTICS]?.[PacketDataKeys.ROOM_OBJECT_ID];
    return !this.roomObjectId || id == null || String(id) === String(this.roomObjectId);
  }

  private joinProblem(text: string) {
    if (!this.lifecycleClosed) {
      this.loadingDivElem.remove();
      this.networkError(text);
    }
    return false;
  }

  async reconnect() {
    if (this.isHistory || !this.beginLoad()) return;
    const socket = App.server.webSocket;
    const current = () => this.currentLoad(socket);
    if (!App.server.canSend()) {
      this.loadSocket = undefined;
      this.joinProblem("Нет соединения. Ожидаем восстановления связи.");
      return;
    }
    if (this.isInitialized && !this.manualJoin) {
      // Only restore the subscription. The live handler applies the snapshot once.
      if (this.isGame) this.roomWatchdog.beginReattach(Date.now(), socket);
      if (!this.attachPlayer()) {
        this.joinProblem("Не удалось восстановить связь с комнатой.");
        return;
      }
      const snapshot = await this.readPacket(PacketDataKeys.ROOM_STATISTICS, 10000, p => this.acceptsRoom(p));
      if (current() && !snapshot) this.joinProblem("Комната не ответила.");
      return;
    }
    this.manualJoin = false;
    this.roomReconnectInProgress = true;
    this.roomWatchdog.reset();
    try {
      if (!this.admitted && !this.options.dontWaitForAnswer) {
        // A lost acknowledgement must never silently replay an entry or creation.
        if (this.entrySent) return this.joinProblem("Вход не подтверждён. Вернитесь к списку комнат.");
        this.entrySent = true;
        if (this.options.sendRoomEnter && !App.server.send(PacketDataKeys.ROOM_ENTER, {
          [PacketDataKeys.ROOM_PASS]: this.options.password ? md5salt(this.options.password) : '',
          [PacketDataKeys.ROOM_OBJECT_ID]: this.roomObjectId
        })) return this.joinProblem("Не удалось отправить запрос входа.");
      }
      const connected = await this.loadTable(socket);
      if (connected && current() && !this.isInitialized) await this.finishInit();
    } finally {
      if (this.initialKnownRoles?.socket === socket) this.discardKnownRoleCapture();
      if (this.loadSocket === socket) {
        this.roomReconnectInProgress = false;
        if (!this.lifecycleClosed && !this.isInitialized && !App.server.currentSocket(socket)) {
          this.joinProblem("Связь прервалась. Ожидаем восстановления.");
        }
      }
    }
  }

  private attachPlayer() {
    return App.server.send(PacketDataKeys.CREATE_PLAYER, {
      [PacketDataKeys.USER_OBJECT_ID]:App.user.objectId, [PacketDataKeys.TOKEN]:App.user.token,
      [PacketDataKeys.ROOM_OBJECT_ID]:this.roomObjectId, [PacketDataKeys.ROOM_MODEL_TYPE]:this.modelType
    });
  }

  async manualRejoin() {
    if (!this.isInitialized || this.isGame || this.isHistory || this.roomReconnectInProgress ||
        !this.currentLoad(App.server.webSocket) || !App.server.canSend()) return false;
    if (!App.server.send(PacketDataKeys.REMOVE_PLAYER, {[PacketDataKeys.ROOM_OBJECT_ID]:this.roomObjectId})) return false;
    this.entrySent = this.admitted = false;
    this.tableSocket = undefined;
    this.manualJoin = true;
    this.options.sendRoomEnter = true;
    this.options.dontWaitForAnswer = false;
    this.loadSocket = undefined;
    await this.reconnect();
    return true;
  }

  private async loadTable(socket: WebSocket) {
    const current = () => this.currentLoad(socket);
    const self = this;
    let stats: any;
    if (!this.admitted && !this.options.dontWaitForAnswer) {
      stats = await this.waitAndGetStats(socket);
      if (!current() || stats === false) return false;
    }
    this.admitted = true;
    if (!this.roomObjectId) return this.joinProblem("Сервер не подтвердил номер комнаты.");
    const counters = this.readPacket(PacketDataKeys.PLAYERS_STAT, 1500, p => this.acceptsRoom(p));
    this.beginKnownRoleCapture(socket, !!stats);
    if (!this.attachPlayer()) return this.joinProblem("Не удалось подключиться к комнате.");
    if (!stats) stats = await this.readPacket(PacketDataKeys.ROOM_STATISTICS, 10000, p => this.acceptsRoom(p));
    if (!current()) return false;
    const snapshot = stats?.[PacketDataKeys.ROOM_STATISTICS];
    if (!Array.isArray(snapshot?.[PacketDataKeys.PLAYERS])) return this.joinProblem("Не получены данные комнаты.");
    // Counters are supplementary; don't postpone live listeners/phase updates.
    // An early counter fills the initial display, and later ones are applied
    // by the normal active-game handler after initialization.
    const counterBaseline = this.playersStat;
    const applyCounters = (data:any) => {
      if (data && current() && this.playersStat === counterBaseline) this.playersStat = data;
    };
    void counters.then(applyCounters);
    this.confirmViewer(snapshot, true);
    this.tableSocket = socket;
    this.knownMafiaRoles.clear();
    function preInit() {
      const rs = stats![PacketDataKeys.ROOM_STATISTICS];
      if(self.messagesElem) {
        self.resetChat();
      self.addRoomChatHistory(rs[PacketDataKeys.MESSAGES] ?? []);
      } else {
        self.localFirstMessages = rs[PacketDataKeys.MESSAGES] ?? [];
      }
      self.players = rs[PacketDataKeys.PLAYERS];
      self.updateRoomHeader(
        self.players.length
      );
      if(rs[PacketDataKeys.GAME_STATUS]) {
        self.status = rs[PacketDataKeys.GAME_STATUS][PacketDataKeys.STATUS];
        self.gameDayTime = rs[PacketDataKeys.GAME_STATUS][PacketDataKeys.DAYTIME];
        self.setRoomChatLivePhase(self.gameDayTime);
        self.timer = rs[PacketDataKeys.GAME_STATUS][PacketDataKeys.TIMER];
      }
      if(self.status == 3 || self.status == 4) {
        if(rs[PacketDataKeys.PLAYERS]) {
          let i = 0;
          for(const pl of rs[PacketDataKeys.PLAYERS]){
            const u = pl[PacketDataKeys.PLAYER_USER];
            const uo = u[PacketDataKeys.PLAYER_OBJECT_ID];
            const username = u[PacketDataKeys.USERNAME];
            if(!self.playersData[uo]) self.playersData[uo] = {};
            self.playersData[uo].index = i;
            self.playersData[uo].username = username;
            self.playersData[uo].playerObjectId = uo;
            i++;
          }
        }
        if(rs[PacketDataKeys.PLAYERS_DATA]) {
          let i = 0;
          for(const pl of rs[PacketDataKeys.PLAYERS_DATA]){
            const uo = self.rolePlayerId(pl);
            if(!uo) continue;
            const index = self.playersData[uo] ? self.playersData[uo].index : i;
            const username = self.playersData[uo] ? self.playersData[uo].username : 'no nickname';
            self.playersData[uo] = {
              index,
              username,
              alive: pl[PacketDataKeys.ALIVE] ?? true,
              affectedByRoles: pl[PacketDataKeys.AFFECTED_BY_ROLES] ?? [],
              isDayActionUsed: pl[PacketDataKeys.IS_DAY_ACTION_USED],
              isNightActionAlternative: pl[PacketDataKeys.IS_NIGHT_ACTION_ALTERNATIVE],
              isNightActionUsed: pl[PacketDataKeys.IS_NIGHT_ACTION_USED],
              userObjectId: uo,
              playerObjectId: uo,
              role: pl[PacketDataKeys.ROLE],
              vote: pl[PacketDataKeys.VOTE] ?? 0
            }
            i++;
          }
          // console.log(self.playersData["61092974-8103-41af-954b-7f6bc553b807"]);
        }
        if(rs[PacketDataKeys.PLAYER_ROLES]){
          self.playerRoles = rs.rls;
        }
      } else {
        self.updateWaitingStatus();
        self.updatePlayersWaiting(rs[PacketDataKeys.PLAYERS]);
      }
      self.finishKnownRoleCapture();
    }
    if (this.isInitialized) preInit(); else this.preInitCallback = preInit;
    return true;
  }

  private async waitAndGetStats(socket: WebSocket){
    let stats: any;
    if (!this.options.dontWaitForAnswer) {
      const rData = await this.readPacket([
        PacketDataKeys.ROOM_ENTER, PacketDataKeys.ROOM_PASSWORD_IS_WRONG_ERROR, PacketDataKeys.GAME_STARTED,
        PacketDataKeys.USER_IN_ANOTHER_ROOM, PacketDataKeys.USER_USING_DOUBLE_ACCOUNT, PacketDataKeys.USER_LEVEL_NOT_ENOUGH,
        PacketDataKeys.USER_KICKED, PacketDataKeys.ROOM_CREATED, PacketDataKeys.MAXIMUM_PLAYERS,
        PacketDataKeys.USER_IS_NOT_VIP, PacketDataKeys.ROOM_STATISTICS
      ], 6000, p => this.acceptsRoom(p));
      if (!this.currentLoad(socket)) return false;
      if (!rData) return this.joinProblem("Сервер не подтвердил вход в комнату.");
      const type =
        rData[PacketDataKeys.TYPE];

      if(
        type ==
        PacketDataKeys.ROOM_PASSWORD_IS_WRONG_ERROR
      ) {
        return this.abortRoomJoin(
          'Неправильный пароль!'
        );
      }

      if(type == PacketDataKeys.GAME_STARTED) {
        return this.abortRoomJoin(
          'Игра уже началась'
        );
      }

      if(
        type ==
        PacketDataKeys.USER_IN_ANOTHER_ROOM
      ) {
        return this.abortRoomJoin(
          'Нельзя зайти: вы уже находитесь в другой комнате'
        );
      }

      if(
        type ==
        PacketDataKeys.USER_USING_DOUBLE_ACCOUNT
      ) {
        return this.abortRoomJoin(
          `В данной комнате уже есть игрок, который подключен к тому же интернет подключению, что и вы

Вероятно вы и этот игрок используете общую точку доступа к сети интернет

Если вы хотите играть с данным игроком в одной комнате - создайте комнату с паролем или убедитесь, что вы подключены каждый к своей точке доступа или мобильным данным`,
          {
            height: 360
          }
        );
      }

      if(
        type ==
        PacketDataKeys.USER_LEVEL_NOT_ENOUGH
      ) {
        return this.abortRoomJoin(
          'Ваш уровень слишком маленький для этой комнаты'
        );
      }

      if(type == PacketDataKeys.USER_KICKED) {
        return this.abortRoomJoin(
          'Вас выгнали из этой комнаты'
        );
      }

      if(type == PacketDataKeys.MAXIMUM_PLAYERS) {
        return this.abortRoomJoin(
          'Комната переполнена'
        );
      }

      if(type == PacketDataKeys.USER_IS_NOT_VIP) {
        return this.abortRoomJoin(
          'Только VIP игроки могут присоединиться к VIP комнате'
        );
      }

      if(type == PacketDataKeys.ROOM_CREATED) {
        // Room creation flow continues below.
      } else if(
        type ==
        PacketDataKeys.ROOM_STATISTICS
      ) {
        stats = rData;
      } else if(type != PacketDataKeys.ROOM_ENTER) {
        return this.abortRoomJoin(
          'Не удалось войти в комнату'
        );
      }

      const roomData =
        rData[PacketDataKeys.ROOM];

      if(
        roomData &&
        roomData[PacketDataKeys.OBJECT_ID] &&
        typeof roomData[
          PacketDataKeys.ROOM_MODEL_TYPE
        ] == 'number'
      ){
        this.roomObjectId =
          roomData[PacketDataKeys.OBJECT_ID];

        this.modelType =
          roomData[
            PacketDataKeys.ROOM_MODEL_TYPE
          ];

        this.title =
          roomData[PacketDataKeys.TITLE];

        this.maxPlayers =
          roomData[
            PacketDataKeys.MAX_PLAYERS
          ];

        this.minPlayers =
          roomData[
            PacketDataKeys.MIN_PLAYERS
          ];

        this.minLevel =
          roomData[PacketDataKeys.MIN_LEVEL];

        this.isVipEnabled =
          roomData[PacketDataKeys.VIP_ENABLED];

        this.selectedRoles =
          roomData[
            PacketDataKeys.SELECTED_ROLES
          ];

        this.status =
          roomData[PacketDataKeys.STATUS];

        this.gameDayTime =
          roomData[PacketDataKeys.DAYTIME];
        if(type === PacketDataKeys.ROOM_CREATED && this.options.creationAccountId === App.user.objectId) this.rememberCreatedRoom();
      }
    }

    return stats;
  }

  private initialKnownRoles?: {socket:WebSocket;account:string;viewer:string;room:string;afterSnapshot:boolean;ambiguousSnapshot:boolean;packets:{rows:any[];reset:boolean;after:boolean}[]};
  private cleanKnownRoleRows(rows:any):any[]|null {
    if(!Array.isArray(rows)||rows.length>128)return null;
    const id=(v:any)=>typeof v==='string'&&!!v.trim();
    if(rows.some(r=>!r||typeof r!=='object'||Array.isArray(r)||(!id(r[PacketDataKeys.PLAYER_OBJECT_ID])&&!id(r[PacketDataKeys.USER_OBJECT_ID]))||(r[PacketDataKeys.PLAYER_OBJECT_ID]!=null&&!id(r[PacketDataKeys.PLAYER_OBJECT_ID]))||(r[PacketDataKeys.USER_OBJECT_ID]!=null&&!id(r[PacketDataKeys.USER_OBJECT_ID]))||!Number.isInteger(r[PacketDataKeys.ROLE])||r[PacketDataKeys.ROLE]<0||r[PacketDataKeys.ROLE]>11))return null;
    return rows.map(r=>({[PacketDataKeys.PLAYER_OBJECT_ID]:r[PacketDataKeys.PLAYER_OBJECT_ID],[PacketDataKeys.USER_OBJECT_ID]:r[PacketDataKeys.USER_OBJECT_ID],[PacketDataKeys.ROLE]:r[PacketDataKeys.ROLE]}));
  }
  private knownRolePlayerId(row:any):string {
    const pid=row[PacketDataKeys.PLAYER_OBJECT_ID],uid=row[PacketDataKeys.USER_OBJECT_ID];
    const p=pid==null?'':this.rolePlayerId({[PacketDataKeys.PLAYER_OBJECT_ID]:pid});
    const u=uid==null?'':this.rolePlayerId({[PacketDataKeys.USER_OBJECT_ID]:uid});
    if((pid!=null&&!p)||(uid!=null&&!u)||(p&&u&&p!==u))return '';
    const id=p||u;
    return id&&this.players.filter(entry=>entry?.[PacketDataKeys.PLAYER_USER]?.[PacketDataKeys.PLAYER_OBJECT_ID]===id).length===1?id:'';
  }
  private knownRoleReset(data:any):boolean|null {
    const flag=data?.rset;
    if(flag===undefined||flag===null||flag===false||flag===0||flag==='0'||flag==='false')return false;
    if(flag===true||flag===1||flag==='1'||flag==='true')return true;
    return null;
  }
  private discardKnownRoleCapture(){this.initialKnownRoles=undefined;this.removeByKey('bafia-initial-known-roles');}
  private beginKnownRoleCapture(socket:WebSocket,afterSnapshot:boolean){
    this.discardKnownRoleCapture();
    const capture:NonNullable<Room['initialKnownRoles']>={socket,account:String(App.user.objectId??''),viewer:String(App.user.playerObjectId??''),room:String(this.roomObjectId),afterSnapshot,ambiguousSnapshot:false,packets:[]};
    this.initialKnownRoles=capture;
    this.on('message',data=>{
      if(this.initialKnownRoles!==capture||!this.currentLoad(socket)||!this.acceptsRoom(data)||String(this.roomObjectId)!==capture.room||String(App.user.objectId??'')!==capture.account||String(App.user.playerObjectId??'')!==capture.viewer)return;
      if(data?.[PacketDataKeys.TYPE]===PacketDataKeys.ROOM_STATISTICS&&Array.isArray(data?.[PacketDataKeys.ROOM_STATISTICS]?.[PacketDataKeys.PLAYERS])){if(capture.afterSnapshot){capture.ambiguousSnapshot=true;capture.packets.length=0;}capture.afterSnapshot=true;}
      const type=data?.[PacketDataKeys.TYPE];
      if(type===PacketDataKeys.GAME_FINISHED||(type===PacketDataKeys.GAME_STATUS&&Number(data?.[PacketDataKeys.GAME_STATUS]?.[PacketDataKeys.STATUS])!==3)||(type===PacketDataKeys.ROOM_STATISTICS&&data?.[PacketDataKeys.ROOM_STATISTICS]?.[PacketDataKeys.GAME_STATUS]?.[PacketDataKeys.STATUS]!=null&&Number(data[PacketDataKeys.ROOM_STATISTICS][PacketDataKeys.GAME_STATUS][PacketDataKeys.STATUS])!==3)){capture.ambiguousSnapshot=true;capture.packets.length=0;return;}
      if(capture.ambiguousSnapshot||![PacketDataKeys.PLAYER_ROLES,PacketDataKeys.USER_DATA].includes(type))return;
      const incoming=type===PacketDataKeys.USER_DATA?data[PacketDataKeys.PLAYERS_DATA]:data[PacketDataKeys.PLAYER_ROLES];
      if(!Array.isArray(incoming))return;
      const selected=type===PacketDataKeys.USER_DATA?incoming.filter(r=>r?.[PacketDataKeys.ROLE]!=null):incoming;
      if(!selected.length&&type===PacketDataKeys.USER_DATA)return;
      const rows=this.cleanKnownRoleRows(selected),reset=type===PacketDataKeys.PLAYER_ROLES?this.knownRoleReset(data):false;
      if(rows===null||reset===null)return;
      if(reset)capture.packets.length=0;
      capture.packets.push({rows,reset,after:capture.afterSnapshot});
      if(capture.packets.length>32)capture.packets.shift();
    }).key('bafia-initial-known-roles');
  }
  private finishKnownRoleCapture(){
    const c=this.initialKnownRoles;this.discardKnownRoleCapture();
    if(!c||!c.afterSnapshot||c.ambiguousSnapshot||!this.currentLoad(c.socket)||c.room!==String(this.roomObjectId)||c.account!==String(App.user.objectId??'')||c.viewer!==String(this.viewerPlayerId()??'')||!this.isGame||this.isHistory||!c.viewer||this.confirmedViewer!==c.viewer||!this.me())return;
    const snapshotRoles=new Set(Object.entries(this.playersData).filter(([,p])=>p.role!=null).map(([id])=>id));
    for(const p of c.packets){
      const identities=p.rows.map(row=>this.knownRolePlayerId(row));if(identities.some(id=>!id)||new Set(identities).size!==identities.length)continue;
      const ownIndex=identities.indexOf(c.viewer);
      if(!p.after&&ownIndex>=0&&snapshotRoles.has(c.viewer)&&p.rows[ownIndex][PacketDataKeys.ROLE]!==this.me().role)continue;
      const rows=p.after?p.rows:p.rows.filter((_,i)=>!snapshotRoles.has(identities[i]));
      this.applyKnownRolePacket(rows,p.after&&p.reset);
    }
  }
  private applyKnownRolePacket(raw:any,reset:boolean){
    if(this.isHistory||!this.isGame||!this.currentLoad(App.server.webSocket)||!this.viewerPlayerId()||this.confirmedViewer!==this.viewerPlayerId()||!this.me())return false;
    const rows=this.cleanKnownRoleRows(raw);if(rows===null)return false;
    const ids=rows.map(row=>this.knownRolePlayerId(row));if(ids.some(id=>!id)||new Set(ids).size!==ids.length)return false;
    const viewer=this.viewerPlayerId(),me=this.me(),before=me.role,selfIndex=ids.indexOf(viewer),own=selfIndex<0?undefined:rows[selfIndex][PacketDataKeys.ROLE];
    if(!(before>0)&&!(own>0))return false;
    const roleChanged=own!==undefined&&before>0&&own!==before;
    if(reset||roleChanged){this.knownMafiaRoles.clear();this.pendingRoleRows.length=0;for(const [id,p] of Object.entries(this.playersData))if(id!==viewer)p.role=undefined;}
    let changed=reset||roleChanged;
    if(selfIndex>=0){me.role=own;me.preRole=undefined;changed=true;}
    if(!(me.role>0))return changed;
    for(let i=0;i<rows.length;i++){const id=ids[i];if(id===viewer)continue;const role=rows[i][PacketDataKeys.ROLE],p=this.playersData[id];p.role=role;p.preRole=undefined;if(role===0)this.knownMafiaRoles.delete(id);changed=true;}
    return changed;
  }

  pendingRoleRows: any[] = [];
  // Match role updates to the current roster, never to a name or a new phantom card.
  rolePlayerId(row: any): string {
    if (!row || typeof row !== 'object') return '';
    const keys = [row[PacketDataKeys.PLAYER_OBJECT_ID], row[PacketDataKeys.USER_OBJECT_ID]]
      .filter(id => typeof id === 'string' && id);
    const matches = new Set<string>();
    for (const id of keys) {
      if (Object.prototype.hasOwnProperty.call(this.playersData, id)) matches.add(id);
      for (const entry of this.players) {
        const user = entry?.[PacketDataKeys.PLAYER_USER];
        const pid = user?.[PacketDataKeys.PLAYER_OBJECT_ID];
        if (typeof pid !== 'string' || !Object.prototype.hasOwnProperty.call(this.playersData, pid)) continue;
        if ([pid, entry?.[PacketDataKeys.OBJECT_ID], entry?.[PacketDataKeys.USER_OBJECT_ID],
          user?.[PacketDataKeys.OBJECT_ID], user?.[PacketDataKeys.USER_OBJECT_ID]].includes(id)) matches.add(pid);
      }
    }
    return matches.size === 1 ? [...matches][0] : '';
  }

  queueEarlyRoles(rows: any) {
    if (!Array.isArray(rows) || ![2, 3].includes(this.status)) return;
    for (const row of rows) {
      const role = row?.[PacketDataKeys.ROLE];
      if (!Number.isInteger(role) || role < 1 || role > 11) continue;
      const pid = row?.[PacketDataKeys.PLAYER_OBJECT_ID], uid = row?.[PacketDataKeys.USER_OBJECT_ID];
      if (![pid, uid].some(id => typeof id === 'string' && id)) continue;
      this.pendingRoleRows.push({[PacketDataKeys.PLAYER_OBJECT_ID]:pid,
        [PacketDataKeys.USER_OBJECT_ID]:uid, [PacketDataKeys.ROLE]:role});
    }
    // Bounded, room-local and consumed once the first active snapshot arrives.
    if (this.pendingRoleRows.length > 128) this.pendingRoleRows.splice(0, this.pendingRoleRows.length - 128);
  }

  restoreEarlyRoles() {
    const rows = this.pendingRoleRows.splice(0);
    if (!this.isGame || this.isHistory || this.confirmedViewer !== this.viewerPlayerId() || !this.me()) return;
    const known = new Map<string, Role>();
    for (const row of rows) {
      const pid = this.rolePlayerId(row);
      if (pid) known.set(pid, row[PacketDataKeys.ROLE]);
    }
    const self = this.viewerPlayerId();
    const me = this.me();
    if (!(me.role > 0) && known.has(self)) me.role = known.get(self);
    // Only preserve explicitly delivered allied identities; hidden roles are never inferred.
    if (!isMafia(me.role ?? 0)) return;
    for (const [pid, role] of known) {
      const player = this.playersData[pid];
      if (isMafia(role) && !(player.role > 0)) this.knownMafiaRoles.set(pid, role);
    }
  }

  applyRoomRoleRows(rows: any, updateState: boolean) {
    if (!Array.isArray(rows)) return false;
    let changed = false;
    for (const row of rows) {
      const pid = this.rolePlayerId(row);
      if (!pid) continue;
      const player = this.playersData[pid];
      if (updateState) {
        const effects = row[PacketDataKeys.AFFECTED_BY_ROLES];
        if (Array.isArray(effects) && effects.every(Number.isInteger)) player.affectedByRoles = effects;
        for (const [key, field] of [
          [PacketDataKeys.ALIVE, 'alive'], [PacketDataKeys.IS_DAY_ACTION_USED, 'isDayActionUsed'],
          [PacketDataKeys.IS_NIGHT_ACTION_ALTERNATIVE, 'isNightActionAlternative'],
          [PacketDataKeys.IS_NIGHT_ACTION_USED, 'isNightActionUsed']
        ]) if (typeof row[key] === 'boolean') player[field] = row[key];
        if (typeof row[PacketDataKeys.VOTE] === 'number') player.vote = row[PacketDataKeys.VOTE];
      }
      const role = row[PacketDataKeys.ROLE];
      if (Number.isInteger(role) && role >= -1 && role <= 11) player.role = role;
      changed = true;
    }
    return changed;
  }

  handleRoomRoleRows(rows: any, updateState:boolean) {
    if (updateState && this.status === 4) return;
    if (!this.isGame && this.status !== 4) {
      this.queueEarlyRoles(rows);
      return;
    }
    if (this.isGame && !this.element.classList.contains('brc-active')) {
      this.queueEarlyRoles(rows);
      return;
    }
    if (this.applyRoomRoleRows(rows, updateState)) {
      this.updatePlayersGame();
      this.showEndGameResultIfReady();
    }
  }

  getPlayerDataFromPUO(puo: string){
    for(const uo in this.playersData){
      const pl = this.playersData[uo];
      if(pl.playerObjectId == puo)
        return pl;
    }
    return null;
  }

  viewerPlayerId(){return this.isHistory?String(this.options.data?.replayViewerId||''):App.user.playerObjectId;}
  viewerUsername(){return this.isHistory?String(this.options.data?.replayViewerName||''):App.user.username;}
  me(){
    return this.playersData[this.viewerPlayerId()];
  }

  async init() {
    if (this.isHistory) return this.finishInit();
    return this.reconnect();
  }

  private async finishInit() {
    const socket = App.server.webSocket;

    /*
      At this point the essential room handshake/statistics are ready.
      Show the room immediately.

      The old code kept the loading spinner visible while synchronously
      waiting up to 1800 ms for Backpack (bpg), even though decorations are
      cosmetic and not required to use a registration room.
    */
    this.loadingDivElem.remove();

    /*
      Room chat/waiting rows do not always carry dcrs for the current user.
      Load our active backpack decorations in the BACKGROUND. If they arrive
      while we are still in registration/preparation, redraw the roster once
      so our nickname/avatar decoration appears without delaying entry.
    */
    if(!this.isHistory)void (async() => {
      try {
        App.server.send("bpg", {
          [PacketDataKeys.USER_OBJECT_ID]:
            App.user.objectId,
          [PacketDataKeys.TOKEN]:
            App.user.token
        });

        const backpackPacket =
          await this.readPacket(
            "bpg",
            1800
          );

        if (!this.currentLoad(socket) || !backpackPacket) return;
        this.roomOwnDecorations = decorationsFromActiveBackpack(
            backpackPacket?.bp?.bads ?? []
          );

        if(
          App.screen === this &&
          !this.isGame &&
          Array.isArray(this.players) &&
          this.players.length > 0
        ) {
          this.updatePlayersWaiting(
            this.players
          );
        }
      } catch {
        this.roomOwnDecorations = {};
      }
    })();

    /*
      Register live room packets immediately as well. Previously this listener
      was installed only AFTER the blocking bpg wait, so quick USERS /
      ADD_PLAYER / GAME_STATUS updates could arrive during that delay.
    */
    if(!this.isHistory) this.on('message', async data => {
      if (!this.acceptsRoom(data) || !this.currentLoad(App.server.webSocket)) return;
      this.observeRoomStart(data, Date.now(), App.server.webSocket);
      if (data[PacketDataKeys.TYPE] === PacketDataKeys.GAME_DAYTIME && this.status === 3) this.setRoomChatLivePhase(data[PacketDataKeys.DAYTIME]);
      const recoverySnapshot=this.roomWatchdog.observe(data,this.roomObjectId,Date.now(),App.server.webSocket)||
        (data?.[PacketDataKeys.TYPE]===PacketDataKeys.ROOM_STATISTICS&&this.isGame&&this.element.classList.contains('brc-active'));
      if(data[PacketDataKeys.TYPE] == PacketDataKeys.USER_USING_DOUBLE_ACCOUNT){
        App.screen = new Rooms();
        MessageBox(`В данной комнате уже есть игрок, который подключен к тому же интернет подключению, что и вы

  Вероятно вы и этот игрок используете общую точку доступа к сети интернет

  Если вы хотите играть с данным игроком в одной комнате - создайте комнату с паролем или убедитесь, что вы подключены каждый к своей точке доступа или мобильным данным`, { height: 360 });
        return;
      }

      if(data[PacketDataKeys.TYPE] == PacketDataKeys.MESSAGE){
        this.addMessage(data[PacketDataKeys.MESSAGE], false, true);
        if(this.status===4&&[16,17,22].includes(Number(data[PacketDataKeys.MESSAGE]?.[PacketDataKeys.MESSAGE_TYPE])))rememberFinishedHistory(this,App,fs);

      } else if(
        data[PacketDataKeys.TYPE] == PacketDataKeys.USERS &&
        !this.isGame
      ){
        /*
          USERS is a full snapshot of the waiting room.
          Keep this.players in sync with it; previously we only redrew the UI,
          so the next ADD/REMOVE packet could operate on an old array.
        */
        this.players =
          Array.isArray(data[PacketDataKeys.USERS])
            ? data[PacketDataKeys.USERS]
            : [];

        this.updatePlayersWaiting(this.players);

      } else if(
        data[PacketDataKeys.TYPE] == PacketDataKeys.ADD_PLAYER &&
        !this.isGame
      ){
        const incoming =
          data[PacketDataKeys.PLAYER];

        if(incoming) {
          const incomingUser =
            incoming[PacketDataKeys.PLAYER_USER];

          const incomingIds =
            new Set(
              [
                incoming[PacketDataKeys.OBJECT_ID],
                incoming[PacketDataKeys.USER_OBJECT_ID],
                incoming[PacketDataKeys.PLAYER_OBJECT_ID],
                incomingUser?.[PacketDataKeys.OBJECT_ID],
                incomingUser?.[PacketDataKeys.USER_OBJECT_ID],
                incomingUser?.[PacketDataKeys.PLAYER_OBJECT_ID]
              ]
                .filter(Boolean)
                .map(String)
            );

          const alreadyExists =
            this.players.some(player => {
              const user =
                player?.[PacketDataKeys.PLAYER_USER];

              const ids =
                [
                  player?.[PacketDataKeys.OBJECT_ID],
                  player?.[PacketDataKeys.USER_OBJECT_ID],
                  player?.[PacketDataKeys.PLAYER_OBJECT_ID],
                  user?.[PacketDataKeys.OBJECT_ID],
                  user?.[PacketDataKeys.USER_OBJECT_ID],
                  user?.[PacketDataKeys.PLAYER_OBJECT_ID]
                ]
                  .filter(Boolean)
                  .map(String);

              return ids.some(id =>
                incomingIds.has(id)
              );
            });

          if(!alreadyExists) {
            this.players.push(incoming);
          }
        }

        this.updatePlayersWaiting(this.players);

      } else if(
        data[PacketDataKeys.TYPE] == PacketDataKeys.REMOVE_PLAYER &&
        !this.isGame
      ){
        /*
          Different room packets may identify the leaving player by player id,
          user id, object id, or by a nested PLAYER object. Match all of them.
        */
        const removedPlayer =
          data[PacketDataKeys.PLAYER];

        const removedUser =
          removedPlayer?.[PacketDataKeys.PLAYER_USER];

        const removeIds =
          new Set(
            [
              data[PacketDataKeys.PLAYER_OBJECT_ID],
              data[PacketDataKeys.USER_OBJECT_ID],
              data[PacketDataKeys.OBJECT_ID],
              removedPlayer?.[PacketDataKeys.OBJECT_ID],
              removedPlayer?.[PacketDataKeys.USER_OBJECT_ID],
              removedPlayer?.[PacketDataKeys.PLAYER_OBJECT_ID],
              removedUser?.[PacketDataKeys.OBJECT_ID],
              removedUser?.[PacketDataKeys.USER_OBJECT_ID],
              removedUser?.[PacketDataKeys.PLAYER_OBJECT_ID]
            ]
              .filter(Boolean)
              .map(String)
          );

        this.players =
          this.players.filter(player => {
            const user =
              player?.[PacketDataKeys.PLAYER_USER];

            const ids =
              [
                player?.[PacketDataKeys.OBJECT_ID],
                player?.[PacketDataKeys.USER_OBJECT_ID],
                player?.[PacketDataKeys.PLAYER_OBJECT_ID],
                user?.[PacketDataKeys.OBJECT_ID],
                user?.[PacketDataKeys.USER_OBJECT_ID],
                user?.[PacketDataKeys.PLAYER_OBJECT_ID]
              ]
                .filter(Boolean)
                .map(String);

            return !ids.some(id =>
              removeIds.has(id)
            );
          });

        this.updatePlayersWaiting(this.players);
      } else if(typeof data[PacketDataKeys.TIMER] == 'number' && typeof data[PacketDataKeys.TYPE] == 'undefined' && !this.isGame){
        this.updateWaitingStatus(data[PacketDataKeys.TIMER], true);
      } else if(data[PacketDataKeys.TYPE] == PacketDataKeys.PLAYERS_STAT){
        this.playersStat = data;
      } else if(data[PacketDataKeys.TYPE] == PacketDataKeys.GAME_STATUS){
        const priorStatus=this.status;
        this.status = data[PacketDataKeys.GAME_STATUS][PacketDataKeys.STATUS];
        const startPhase = data[PacketDataKeys.GAME_STATUS][PacketDataKeys.DAYTIME];
        this.setRoomChatLivePhase(startPhase);
        if (this.status === 3 && priorStatus !== 3 && [0,1,2,3].includes(startPhase)) this.gameDayTime = startPhase;
        if(this.status===3&&priorStatus!==3){resetFinishedHistory(this);this.resetEndGameResult();}
        if(this.status!==3){this.knownMafiaRoles.clear();if(this.status!==2)this.pendingRoleRows.length=0;}
        this.timer = data[PacketDataKeys.GAME_STATUS][PacketDataKeys.TIMER];

        this.updateWaitingStatus();
        this.syncInviteFriendsButton();

        if(
          this.status == 2 ||
          this.status == 3 ||
          this.status == 4
        ) {
          this.inviteFriendsOverlay?.remove();
          this.inviteFriendsOverlay =
            undefined;
        }

        if(this.status == 4) {
          rememberFinishedHistory(this,App,fs);
          this.updatePlayersGame();
          this.showEndGameResultIfReady();
        }
      } else if(data[PacketDataKeys.TYPE] == PacketDataKeys.ROOM_STATISTICS){
        if (this.roomReconnectInProgress) return;
        this.clearNetworkError();
        const restoredChat = this.tableSocket !== App.server.webSocket;
        this.confirmViewer(data[PacketDataKeys.ROOM_STATISTICS], restoredChat);
        this.tableSocket = App.server.webSocket;
        this.roomRecoveryApplying=recoverySnapshot;
        try {
        if(data[PacketDataKeys.ROOM_STATISTICS][PacketDataKeys.GAME_STATUS]){
          const previousStatus = this.status;
          const state = data[PacketDataKeys.ROOM_STATISTICS][PacketDataKeys.GAME_STATUS];
          const phase = state[PacketDataKeys.DAYTIME];
          if ((recoverySnapshot || !this.element.classList.contains('brc-active') || (previousStatus !== 3 && state[PacketDataKeys.STATUS] === 3)) &&
              [0, 1, 2, 3].includes(phase)) this.gameDayTime = phase;
          this.status = data[PacketDataKeys.ROOM_STATISTICS][PacketDataKeys.GAME_STATUS][PacketDataKeys.STATUS];
          if (this.status !== 3) this.roomChatPhase = 0;
          if(this.status===3&&previousStatus!==3){resetFinishedHistory(this);this.resetEndGameResult();}
        if(this.status!==3){this.knownMafiaRoles.clear();if(this.status!==2)this.pendingRoleRows.length=0;}
          this.timer = data[PacketDataKeys.ROOM_STATISTICS][PacketDataKeys.GAME_STATUS][PacketDataKeys.TIMER];
          if(this.status == 2 || this.status != previousStatus) this.updateWaitingStatus();
        }
        if(data[PacketDataKeys.ROOM_STATISTICS][PacketDataKeys.PLAYER_ROLES]){
          this.playerRoles = data[PacketDataKeys.ROOM_STATISTICS].rls;
        }
        if(this.status == 3 || this.status == 4) {
          if(Array.isArray(data[PacketDataKeys.ROOM_STATISTICS][PacketDataKeys.PLAYERS])) {
            this.players = data[PacketDataKeys.ROOM_STATISTICS][PacketDataKeys.PLAYERS];
            let i = 0;
            for(const pl of data[PacketDataKeys.ROOM_STATISTICS][PacketDataKeys.PLAYERS]){
              const u = pl[PacketDataKeys.PLAYER_USER];
              const uo = pl[PacketDataKeys.OBJECT_ID];
              const puo = u[PacketDataKeys.PLAYER_OBJECT_ID];
              const username = u[PacketDataKeys.USERNAME];
              if(!this.playersData[puo]) this.playersData[puo] = {};
              this.playersData[puo].index = i;
              this.playersData[puo].username = username;
              this.playersData[puo].playerObjectId = puo;
              i++;
            }
          }
          this.applyRoomRoleRows(data[PacketDataKeys.ROOM_STATISTICS][PacketDataKeys.PLAYERS_DATA], true);
          this.restoreEarlyRoles();
          this.updatePlayersGame();
        }

        if(this.isGame) {
          if(this.clearMessages&&!recoverySnapshot) {
            this.resetChat();
          }
          const roomSnapshotMessages=data[PacketDataKeys.ROOM_STATISTICS][PacketDataKeys.MESSAGES]??[];
          this.addRoomChatHistory(roomSnapshotMessages,recoverySnapshot);
          this.setRoomChatLivePhase(data[PacketDataKeys.ROOM_STATISTICS][PacketDataKeys.GAME_STATUS]?.[PacketDataKeys.DAYTIME]);
          this.initGame();
          if(this.status == 3)
            this.updatePlayersGame();
        } else {
          if (restoredChat || this.status === 4) {
            const history = data[PacketDataKeys.ROOM_STATISTICS][PacketDataKeys.MESSAGES] ?? [];
            this.addRoomChatHistory(history,true);
          }
          this.updatePlayersWaiting(data[PacketDataKeys.ROOM_STATISTICS][PacketDataKeys.PLAYERS])
        }

        if(this.status===4){rememberFinishedHistory(this,App,fs);this.showEndGameResultIfReady();}
        } finally {this.roomRecoveryApplying=false;}
      } else if(data[PacketDataKeys.TYPE] == PacketDataKeys.ROLES){
        this.handleRoomRoleRows(data[PacketDataKeys.ROLES], false);
      } else if(data[PacketDataKeys.TYPE] == PacketDataKeys.USER_DATA){
        this.handleRoomRoleRows(data[PacketDataKeys.PLAYERS_DATA], true);
      } else if(data[PacketDataKeys.TYPE] == PacketDataKeys.GAME_FINISHED) {
        /*
          End of game is status 4 (the class already documents this).
          Keeping status=3 left role-action/death overlays in the "live game"
          state and prevented the final revealed cards from looking correct.
        */
        if (this.status !== 3 && this.status !== 4) return;
        if (this.isEndGameParticipant()) this.captureEndGamePacket(data);
        this.status = 4;
        this.roomChatPhase = 0;
        rememberFinishedHistory(this,App,fs);
        if(this.status!==3){this.knownMafiaRoles.clear();if(this.status!==2)this.pendingRoleRows.length=0;}
        this.updatePlayersGame();
        this.showEndGameResultIfReady();

        this.setTimeout('bafia-result-check', () => this.showEndGameResultIfReady(), 250);
        this.setTimeout('bafia-result-recheck', () => this.showEndGameResultIfReady(), 800);

      } else if(data[PacketDataKeys.TYPE] == PacketDataKeys.PLAYER_ROLES){
        if(this.initialKnownRoles)return;
        if(this.status===3){
          const reset=this.knownRoleReset(data);
          if(reset!==null&&this.applyKnownRolePacket(data[PacketDataKeys.PLAYER_ROLES],reset)){
            this.updatePlayersGame();this.showEndGameResultIfReady();
          }
          return;
        }
        if(this.status===2){
          const rows=this.cleanKnownRoleRows(data[PacketDataKeys.PLAYER_ROLES]),reset=this.knownRoleReset(data);
          if(rows!==null&&reset!==null){if(reset)this.pendingRoleRows.length=0;this.queueEarlyRoles(rows);}
          return;
        }
        if(this.status!==4)return;
        /*
          The server reveals every player's real role at the end.
          The old code updated playersData but never repainted the right panel,
          so visually nothing changed until some unrelated later refresh.
        */
        for(const pl of data[PacketDataKeys.PLAYER_ROLES]){
          const puo =
            String(
              pl[PacketDataKeys.PLAYER_OBJECT_ID] ??
              pl[PacketDataKeys.USER_OBJECT_ID] ??
              ''
            );

          const role =
            Number(
              pl[PacketDataKeys.ROLE]
            );

          if(
            !puo ||
            !Number.isFinite(role)
          ) {
            continue;
          }

          const player =
            this.playersData[puo] ??
            this.getPlayerDataFromPUO(puo);

          if(player) {
            player.role = role as Role;
            player.preRole = undefined;
          }
        }

        rememberFinishedHistory(this,App,fs);
        this.updatePlayersGame();
        this.showEndGameResultIfReady();
        // App.screen = new Rooms();
        // await wait(500);
        // App.screen = new Room(this.roomObjectId, this.options);
      } else if(data[PacketDataKeys.TYPE] == data[PacketDataKeys.KICK_USER]){
        const kicker = data[PacketDataKeys.KICK_USER_OBJECT_ID];
        const puo = data[PacketDataKeys.PLAYER_OBJECT_ID];
        const timer = data[PacketDataKeys.TIMER];
        this.kicks[puo] = timer;
      }
    });

    this.rolesElem = document.createElement('div');
    this.rolesElem.style.display = 'flex';
    this.rolesElem.style.width = 'auto';
    this.rolesElem.style.flex = '0 1 auto';
    this.rolesElem.style.maxWidth =
      isMobile() ? '46%' : '55%';
    this.rolesElem.style.minWidth = '0';
    this.rolesElem.style.marginRight = '10px';
    this.rolesElem.style.flexDirection = 'row-reverse';
    this.rolesElem.style.alignItems = 'center';
    this.rolesElem.style.justifyContent = 'flex-start';
    this.rolesElem.style.overflowX = 'auto';
    this.rolesElem.style.overflowY = 'hidden';
    this.rolesElem.style.whiteSpace = 'nowrap';
    (this.rolesElem.style as any).scrollbarWidth = 'none';
    for(const r of this.selectedRoles){
      const img = document.createElement('img');
      getRoleImg(r).then(e => img.src = e);
      img.width = isMobile() ? 23 : 25;
      img.height = isMobile() ? 32 : 35;
      img.style.flexShrink = '0';
      img.onmousedown = e => e.preventDefault();
      this.rolesElem.appendChild(img);
    }
    this.headerElem.appendChild(this.rolesElem);

    App.title = `Комната: ${this.title}`;
    this.updateRoomHeader(
      this.players?.length
    );

    this.infoElem = document.createElement('div');
    this.infoElem.className = 'black';
    this.infoElem.style.textAlign = 'center';
    this.infoElem.style.margin = '5px 0';
    this.updateWaitingStatus();
    this.element.appendChild(this.infoElem);

    this.playersListElem = document.createElement('div');
    this.playersListElem.style.overflow = 'hidden';
    this.playersListElem.style.position = 'relative';
    this.playersListElem.style.margin = '5px 1px';
    this.playersListElem.style.outline = '2px solid #c0c0c0';
    this.playersListElem.style.borderRadius = '7px';
    this.playersListElem.style.background = 'rgba(255,255,255,.52)';
    this.playersListElem.classList.add('brc-roster-panel');
    this.element.appendChild(this.playersListElem);

    const miniSettingsPLElem = document.createElement('div');
    miniSettingsPLElem.style.width = '100%';
    let isDown = false;
    this.rangeZoomElem = document.createElement('input');
    this.rangeZoomElem.style.display = 'none';
    this.rangeZoomElem.style.width = '100%';
    this.rangeZoomElem.type = 'range';
    this.rangeZoomElem.min = '25'
    this.rangeZoomElem.max = '50'
    this.rangeZoomElem.value = (this.oldAppSettingsData.game.zoomPL * 25) + '';
    this.rangeZoomElem.onmousedown = () => isDown = true;
    this.rangeZoomElem.onmouseup = () => isDown = false;
    this.rangeZoomElem.onmousemove = () => {
      if(!isDown) return;
      const zoom = (parseInt(this.rangeZoomElem.value) / 25);
      App.settings.data.game.zoomPL = zoom;
      this.gamePlayersListElem.style.zoom = zoom + '';
    }
    miniSettingsPLElem.appendChild(this.rangeZoomElem);
    this.playersListElem.appendChild(miniSettingsPLElem);

    this.gamePlayersListElem = document.createElement('div');

    /*
      Registration list: Android-like two-column roster.
      Larger avatars + bold names, but still compact enough for 8–12 players.
    */
    this.gamePlayersListElem.style.height =
      isMobile() ? '166px' : '178px';
    this.gamePlayersListElem.style.display = 'grid';
    this.gamePlayersListElem.style.gridTemplateColumns =
      'repeat(2, minmax(0, 1fr))';
    this.gamePlayersListElem.style.gridAutoRows = '44px';
    this.gamePlayersListElem.style.gap = '2px 6px';
    this.gamePlayersListElem.style.padding = '4px 6px';
    this.gamePlayersListElem.style.boxSizing = 'border-box';
    this.gamePlayersListElem.style.width =
      'calc(100% - 56px)';
    this.gamePlayersListElem.style.overflowY = 'auto';
    this.gamePlayersListElem.style.overflowX = 'hidden';
    this.gamePlayersListElem.style.alignContent = 'start';
    this.gamePlayersListElem.style.zoom = '1';
    this.playersListElem.appendChild(this.gamePlayersListElem);

    this.inviteFriendsButton =
      document.createElement('button');

    this.inviteFriendsButton.type = 'button';
    this.inviteFriendsButton.setAttribute(
      'aria-label',
      'Пригласить друзей'
    );
    this.inviteFriendsButton.title =
      'Пригласить друзей';

    /*
      Avoid platform emoji here: the glyph looked different on iOS/Android.
      A small vector icon stays crisp and close to the original Mafia button.
    */
    this.inviteFriendsButton.innerHTML = `
      <svg
        viewBox="0 0 32 32"
        width="28"
        height="28"
        aria-hidden="true"
        focusable="false"
      >
        <circle cx="11" cy="9" r="4"
          fill="none" stroke="currentColor" stroke-width="2.2"/>
        <path d="M4.5 21.5c.7-4.2 3.2-6.4 6.5-6.4s5.8 2.2 6.5 6.4"
          fill="none" stroke="currentColor" stroke-width="2.2"
          stroke-linecap="round"/>
        <circle cx="20.5" cy="10" r="3.2"
          fill="none" stroke="currentColor" stroke-width="2"
          opacity=".9"/>
        <path d="M17.8 16.2c2.9-.6 5.4 1.2 6.1 4.3"
          fill="none" stroke="currentColor" stroke-width="2"
          stroke-linecap="round" opacity=".9"/>
        <path d="M22.5 24.5h7M26 21v7"
          fill="none" stroke="currentColor" stroke-width="2.4"
          stroke-linecap="round"/>
      </svg>
    `;

    this.inviteFriendsButton.style.position =
      'absolute';
    this.inviteFriendsButton.style.right =
      '8px';
    this.inviteFriendsButton.style.bottom =
      '9px';
    this.inviteFriendsButton.style.width =
      '48px';
    this.inviteFriendsButton.style.height =
      '48px';
    this.inviteFriendsButton.style.padding =
      '0';
    this.inviteFriendsButton.style.display =
      this.shouldShowInviteFriendsButton()
        ? 'flex'
        : 'none';
    this.inviteFriendsButton.style.alignItems =
      'center';
    this.inviteFriendsButton.style.justifyContent =
      'center';
    this.inviteFriendsButton.style.border =
      '1px solid rgba(112, 18, 26, .88)';
    this.inviteFriendsButton.style.borderRadius =
      '12px';
    this.inviteFriendsButton.classList.add("bfa-primary");
    this.inviteFriendsButton.style.background =
      'linear-gradient(180deg, #e34b55 0%, #cf313d 100%)';
    this.inviteFriendsButton.style.color =
      'white';
    this.inviteFriendsButton.style.fontSize =
      '19px';
    this.inviteFriendsButton.style.fontWeight =
      '700';
    this.inviteFriendsButton.style.boxShadow =
      '0 2px 5px rgba(0,0,0,.24), inset 0 1px 0 rgba(255,255,255,.24)';
    this.inviteFriendsButton.style.cursor =
      'pointer';
    this.inviteFriendsButton.style.touchAction =
      'manipulation';
    this.inviteFriendsButton.style.zIndex =
      '5';

    this.inviteFriendsButton.onpointerdown = () => {
      if(this.inviteFriendsButton)
        this.inviteFriendsButton.style.transform =
          'scale(.96)';
    };

    const restoreInviteButtonScale = () => {
      if(this.inviteFriendsButton)
        this.inviteFriendsButton.style.transform =
          'scale(1)';
    };

    this.inviteFriendsButton.onpointerup =
      restoreInviteButtonScale;
    this.inviteFriendsButton.onpointercancel =
      restoreInviteButtonScale;
    this.inviteFriendsButton.onpointerleave =
      restoreInviteButtonScale;

    this.inviteFriendsButton.onclick = event => {
      event.preventDefault();
      event.stopPropagation();
      this.openInviteFriends();
    };

    this.playersListElem.appendChild(
      this.inviteFriendsButton
    );

    this.syncInviteFriendsButton();

    this.resizablePLElem = document.createElement('div');
    this.resizablePLElem.style.margin = '2px'
    this.resizablePLElem.style.cursor = 'e-resize';
    this.resizablePLElem.style.float = 'right';
    this.resizablePLElem.style.width = '5px';
    this.resizablePLElem.style.display = 'none';
    this.resizablePLElem.onmousedown = event => {
      const el = this.playersListElem;
      const zoom = getZoom();
      const startX = event.clientX / zoom;
      const startWidth = el.clientWidth;
      const minWidth = 5;

      function moveHandler(e: MouseEvent) {
        const currX = e.clientX / zoom;

        let newWidth = startWidth;

        newWidth = Math.max(minWidth, startWidth - (currX - startX));

        e.stopPropagation?.();
        e.preventDefault?.();

        el.style.width = newWidth + 'px';
      }

      function upHandler(e: MouseEvent) {
        App.settings.data.game.widthPL = parseInt(el.style.width.replace('px', ''));
        document.removeEventListener("mousemove", moveHandler, true);
        document.removeEventListener("mouseup", upHandler, true);
        e.stopPropagation?.();
      }

      document.addEventListener("mousemove", moveHandler, true);
      document.addEventListener("mouseup", upHandler, true);

      event.stopPropagation?.();
      event.preventDefault?.();
    }
    this.element.appendChild(this.resizablePLElem);

    this.gameInfoElem = createElement('div', {
      css: {
        height: '125px',
        margin: '5px 10px',
        outline: '2px solid #c0c0c0',
        borderRadius: '3px',
        background: 'rgba(255,255,255,.5)',
        display: 'none',
      }
    });
    this.gameInfoElem.classList.add('brc-info-panel');
    this.element.appendChild(this.gameInfoElem);

    this.messagesElem = createElement('div', {
      css: {
        height: (App.height - (isMobile() ? 295 : 275)) + 'px',
        textAlign: 'center',
        overflowX: 'hidden',
        overflowY: 'overlay',
        margin: '10px 10px 5px 10px',
        outline: '2px solid #c0c0c0',
        borderRadius: '9px',
        background: 'var(--brc-canvas,rgba(242,234,226,.94))',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'flex-start',
      }
    });
    this.messagesElem.className='brc-messages';
    this.element.appendChild(this.messagesElem);

    this.addRoomChatHistory(this.localFirstMessages);
    this.localFirstMessages = [];

    const footer = createElement('div', {
      css: {
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
        boxSizing: 'border-box'
      },
      appendTo: this.element
    });
    footer.className='brc-footer';
    if(this.isHistory)footer.style.setProperty('display','none','important');
    const footer2 = createElement('div', {
      css: {
        display: 'flex',
        alignItems: 'center',
        width: '100%',
        boxSizing: 'border-box'
      },
      appendTo: footer
    });

    footer2.className='brc-composer';
    let lastValue = '';
    this.input = document.createElement('input');
    this.input.className = 'input-chat brc-input';
    this.input.type = `text`;
    this.input.placeholder = `Сообщение`;

    this.input.style.fontSize = '16px';
    this.input.style.flex = '1 1 auto';
    this.input.style.minWidth = '0';

    let selectedMessageStyle = readSelectedMessageStyle();
    const canUseMessageStyle = () => currentUserHasVip() && !this.isGame;

    const sendCurrentMessage = () => {
      if(this.input.value == '')
        return;

      const msg = this.input.value;
      if (!this.sendMessage(msg, {
        messageStyle: (canUseMessageStyle() ? selectedMessageStyle : 0) as MessageStyle
      })) {
        this.input.title = "Сообщение не отправлено. Проверьте соединение.";
        return;
      }
      this.input.title = "";
      this.input.value = "";
      this.updateComposerAction?.();
    };

    this.input.addEventListener('keydown', e => {
      if(e.key == 'Enter' && this.input.value != ''){
        e.preventDefault();
        sendCurrentMessage();

        this.input.focus({
          preventScroll: true
        });
      }
    });
    this.input.addEventListener('input', e => {
      const value = this.input.value;
      const oldValue = lastValue || '';
      lastValue = value;
      
      if(value.length > oldValue.length && value.endsWith(' ') && !oldValue.endsWith(' ')) {
        const match = value.match(/(?:^|\s)@(\d+)\s$/);
        
        if(match) {
          const number = match[1];
          const playerName = this.getPlayer((parseInt(number) - 1).toString());
          
          if(playerName) {
            const hasSpaceBefore = value.match(/\s@\d+\s$/) ? ' ' : '';
            const newValue = value.replace(/(?:^|\s)@\d+\s$/, `${hasSpaceBefore}[${playerName[PacketDataKeys.USER][PacketDataKeys.USERNAME]}] `);
            this.input.value = newValue;
            lastValue = newValue;
            
            this.input.setSelectionRange(newValue.length, newValue.length);
          }
        }
      }
      this.updateComposerAction?.();
    });
    
    /*
      Same overlay emoji tray as PrivateChat: it floats above the composer
      and therefore never changes room/chat height while iOS is animating
      the keyboard.
    */
    this.emojiPanel = createElement('div', {
      css: {
        position: 'absolute',
        left: '6px',
        right: '6px',
        bottom: '100%',
        display: 'none',
        alignItems: 'center',
        gap: '4px',
        padding: '5px 6px',
        boxSizing: 'border-box',
        borderRadius: '8px 8px 0 0',
        background: 'var(--brc-emoji-panel-bg,rgba(225,225,225,.96))',
        boxShadow: '0 -2px 8px rgba(0,0,0,.18)',
        zIndex: '20',
        overflowX: 'auto',
        overflowY: 'hidden',
        WebkitOverflowScrolling: 'touch'
      } as any,
      appendTo: footer
    });

    this.emojiPanel.className='brc-emoji-panel';
    for(const e of ['sm1','sm2','sm3','sm4','sm5','sm6']) {
      const img = createElement('img', {
        width: 46,
        height: 46,
        css: {
          flexShrink: '0',
          objectFit: 'contain',
          cursor: 'pointer'
        },
        appendTo: this.emojiPanel
      });

      img.draggable = false;
      getTexture(`emoji/${e}.png`).then(src => img.src = src);

      img.onpointerdown = event => {
        event.preventDefault();

        insertAtCaret(
          this.input,
          `:${e}:`
        );

        this.updateComposerAction?.();

        this.input.focus({
          preventScroll: true
        });
      };

      img.onclick = event => {
        event.preventDefault();
      };
    }

    const emojiBtn = createElement('img', {
      width: isMobile() ? 40 : 25,
      height: isMobile() ? 40 : 25,
      css: {
        flexShrink: '0',
        cursor: 'pointer',
        touchAction: 'manipulation'
      },
      appendTo: footer2
    });

    emojiBtn.className='brc-emoji';emojiBtn.alt='Эмодзи';
    emojiBtn.draggable = false;
    getTexture('emoji/sm1.png').then(src => emojiBtn.src = src);

    emojiBtn.onpointerdown = event => {
      event.preventDefault();

      const opening =
        this.emojiPanel.style.display === 'none';

      this.emojiPanel.style.display =
        opening ? 'flex' : 'none';

      if(document.activeElement === this.input) {
        this.input.focus({
          preventScroll: true
        });
      }
    };

    emojiBtn.onclick = event => {
      event.preventDefault();
    };

    this.on('keydown', e => { if(e.key==='Enter'&&!(isIOS()&&isMobile())&&document.activeElement!==this.input)this.input.focus({preventScroll:true}); });
    footer2.appendChild(this.input);

    const sendHit = document.createElement("span");
    sendHit.className="brc-send-hit";
    footer2.appendChild(sendHit);
    const sendBtn = createElement('img', {
      width: isMobile() ? 40 : 25,
      height: isMobile() ? 40 : 25,
      css: {},
      appendTo: sendHit
    });

    sendBtn.className='brc-send';
    sendBtn.src='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#fff8f1" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 3 10 14M21 3l-7 18-4-7-7-4 18-7z"/></svg>');
    sendBtn.alt='Отправить';sendBtn.setAttribute('aria-label','Отправить сообщение');sendBtn.setAttribute('role','button');sendBtn.tabIndex=0;

    sendBtn.draggable = false;
    sendBtn.style.flexShrink = '0';
    sendBtn.style.touchAction = 'none';
    sendBtn.style.userSelect = 'none';

    let sendTouchLocked = false;

    const sendFromArrow = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();

      if(sendTouchLocked)
        return;

      sendTouchLocked = true;
      const wasFocused=document.activeElement===this.input;
      sendCurrentMessage();
      if(isIOS()&&isMobile()){
        if(wasFocused&&document.activeElement!==this.input&&this.input.isConnected)
          this.input.focus({preventScroll:true});
      }else requestAnimationFrame(() => {
        if(this.input.isConnected&&document.activeElement !== this.input)
          this.input.focus({preventScroll:true});
      });

      window.setTimeout(
        () => {
          sendTouchLocked = false;
        },
        220
      );
    };

    sendHit.addEventListener(
      'touchstart',
      sendFromArrow,
      {
        capture: true,
        passive: false
      }
    );

    sendHit.addEventListener(
      'pointerdown',
      event => {
        if(event.pointerType === 'touch')
          return;

        sendFromArrow(event);
      },
      {
        capture: true
      }
    );

    sendHit.addEventListener(
      'click',
      event => {
        event.preventDefault();
        event.stopPropagation();
      },
      {
        capture: true
      }
    );

    sendBtn.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){sendFromArrow(event);}});
    const paletteBtn = makeMessageStylePaletteButton();
    paletteBtn.classList.add('brc-palette');
    footer2.appendChild(paletteBtn);

    const openStylePicker = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
      if(!canUseMessageStyle() || this.input.value.length > 0) return;

      this.emojiPanel.style.display = 'none';
      this.input.blur();
      this.closeMessageStylePicker?.();

      window.setTimeout(() => {
        this.closeMessageStylePicker = openMessageStylePicker(
          this.element,
          selectedMessageStyle,
          style => {
            selectedMessageStyle = style;
            saveSelectedMessageStyle(style);
            this.updateComposerAction?.();
          }
        );
      }, 80);
    };

    paletteBtn.addEventListener('touchstart', openStylePicker, {
      capture: true,
      passive: false
    });
    paletteBtn.addEventListener('pointerdown', event => {
      if(event.pointerType === 'touch') return;
      openStylePicker(event);
    }, { capture: true });
    paletteBtn.onclick = event => event.preventDefault();

    this.updateComposerAction = () => {
      const showPalette = canUseMessageStyle() && this.input.value.length === 0;
      sendBtn.style.display = showPalette ? 'none' : 'block';
      sendHit.style.display = showPalette ? "none" : "";
      paletteBtn.style.display = showPalette ? 'flex' : 'none';
    };
    this.updateComposerAction();

    /*
      Same proven iPhone keyboard model as PrivateChat.
      Room keeps its existing waiting/game layout; keyboard space is applied
      by shrinking the room message area instead of translating the page.
    */
    const viewport = window.visualViewport;

    const isStandaloneMode =
      window.matchMedia(
        '(display-mode: standalone)'
      ).matches ||
      (
        (navigator as any).standalone ===
        true
      );

    const fitted = isStandaloneMode && isIOS() && isMobile() && App.win.isMaximum && !App.win.hasTitleBar && !this.isHistory
      ? chatViewport(this.element, this.input, App.element) : undefined;
    let keyboardFocused = false;
    let viewportRaf = 0;
    let baselineRefreshTimer = 0;
    let keyboardOpenTransitionTimer = 0;
    let stableKeyboardInset = 0;
    let restoringKeyboardScroll = false;
    const keyboardSettleTimers=new Set<number>();
    const clearKeyboardSettle=()=>{
      for(const id of keyboardSettleTimers)window.clearTimeout(id);
      keyboardSettleTimers.clear();
    };
    const scheduleKeyboardSettle=(fn:()=>void,delay:number)=>{
      const id=window.setTimeout(()=>{
        keyboardSettleTimers.delete(id);
        if(!this.lifecycleClosed && this.element.isConnected)fn();
      },delay);
      keyboardSettleTimers.add(id);
    };
    const launcherScroller=App.element.parentElement?.classList.contains('content') ? App.element.parentElement : null;


    // Preserve the reader's position during keyboard retries and viewport noise.
    // A CSS transition can still be changing clientHeight when our scroll arrives.
    let keyboardEndTop: number | null = null;
    const rememberChatEnd = () => {
      const list = this.messagesElem;
      keyboardEndTop = list.scrollHeight - list.clientHeight - list.scrollTop <= 2
        ? list.scrollTop : null;
    };
    const pinMessagesToBottom = () => {
      const list = this.messagesElem;
      if (!keyboardFocused || !list.isConnected || list.scrollTop !== keyboardEndTop) return;
      const end = list.scrollHeight - list.clientHeight;
      if (end - list.scrollTop <= 2) return;
      list.scrollTop = end;
      keyboardEndTop = list.scrollTop;
    };

    const iosAccessoryGapLogical = () => {
      if(!isIOS())
        return 0;
      if(isStandaloneMode && !this.isHistory && this.isWaitingRoom)return 0;

      const visualGapPx =
        isStandaloneMode
          ? 20
          : 30;

      const zoom = Number(App.zoom);

      const safeZoom =
        Number.isFinite(zoom) &&
        zoom > 0.05
          ? zoom
          : 1;

      return visualGapPx / safeZoom;
    };

    const readVisibleBottom = () => {
      if(!viewport)
        return App.height;

      const offsetTop = Math.max(
        0,
        Number(viewport.offsetTop) || 0
      );

      const height = Math.max(
        0,
        Number(viewport.height) || 0
      );

      return offsetTop + height;
    };

          let closedVisibleBottom = readVisibleBottom();
          let closedViewportWidth = window.innerWidth;
          const dismissalGuard=keyboardDismissalGuard(this.input,()=>isStandaloneMode && isIOS() && isMobile() && !this.isHistory);
          this.recoverStaleTouchFocus=dismissalGuard.canRecoverOnTap;

          const refreshClosedBaseline = () => {
            if(keyboardFocused || document.activeElement===this.input)return;
            const value=readVisibleBottom();
            if(!Number.isFinite(value) || value<=300)return;
            if(isMobile() && viewport) {
              // While iOS is still dismissing the previous keyboard, its
              // reduced VisualViewport must not become the new closed baseline.
              if(Math.abs(Number(viewport.offsetTop)||0)>1 || Math.abs(window.scrollY||0)>1 ||
                Math.abs(document.scrollingElement?.scrollTop||0)>1)return;
              const width=window.innerWidth;
              const rotated=Math.abs(width-closedViewportWidth)>20;
              if(value<window.innerHeight-48 || (!rotated && value<closedVisibleBottom-48))return;
              closedViewportWidth=width;
            }
            closedVisibleBottom=value;
          };

    const startKeyboardOpenTransition = () => {
      if(isStandaloneMode)
        return;

      window.clearTimeout(
        keyboardOpenTransitionTimer
      );

      this.messagesElem.style.transition =
        'height 120ms ease-out';

      this.playersListElem.style.transition =
        'height 120ms ease-out';

      this.resizablePLElem.style.transition =
        'height 120ms ease-out';

      keyboardOpenTransitionTimer =
        window.setTimeout(
          () => {
            this.messagesElem.style.transition = '';
            this.playersListElem.style.transition = '';
            this.resizablePLElem.style.transition = '';
          },
          420
        );
    };

    const stopKeyboardOpenTransition = () => {
      window.clearTimeout(
        keyboardOpenTransitionTimer
      );

      this.messagesElem.style.transition = '';
      this.playersListElem.style.transition = '';
      this.resizablePLElem.style.transition = '';
    };

    const resetDocumentOrigin = () => {
      window.scrollTo(0, 0);

      const scrollingElement =
        document.scrollingElement;

      if(scrollingElement) {
        scrollingElement.scrollTop = 0;
        scrollingElement.scrollLeft = 0;
      }

      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
      if(launcherScroller)launcherScroller.scrollTop=0;
    };

    const normalLayout = () => {
      if((keyboardFocused&&viewport)||!this.element.isConnected)return;
      this.element.style.height =
        (fitted ? App.element.clientHeight : App.height) + 'px';

      this.element.style.maxHeight =
        (fitted ? App.element.clientHeight : App.height) + 'px';

      this.element.style.transform =
        'translate3d(0, 0, 0)';

      this.element.style.willChange = '';

      this.keyboardInsetLogical = 0;
      this.#changeHeightMessagesElem();

      resetDocumentOrigin();
      this.normalizePrivateViewportHost();
    };

    const applyStableKeyboardInset = () => {
      this.element.style.height =
        (fitted ? App.element.clientHeight : App.height) + 'px';

      this.element.style.maxHeight =
        (fitted ? App.element.clientHeight : App.height) + 'px';

      this.element.style.transform =
        'translate3d(0, 0, 0)';

      this.element.style.willChange = '';

      this.keyboardInsetLogical =
        Math.ceil(stableKeyboardInset);

      this.#changeHeightMessagesElem();
      this.settleTouchFocus?.();
    };

    const restoreKeyboardScrollOrigin = () => {
      if(
        !keyboardFocused ||
        restoringKeyboardScroll
      ) {
        return;
      }

      const scrollingElement =
        document.scrollingElement;

      const currentScroll = Math.max(
        window.scrollY || 0,
        scrollingElement?.scrollTop || 0,
        launcherScroller?.scrollTop || 0
      );

      if(currentScroll <= 0)
        return;

      restoringKeyboardScroll = true;

      if(scrollingElement)
        scrollingElement.scrollTop = 0;

      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
      if(launcherScroller)launcherScroller.scrollTop=0;
      window.scrollTo(0, 0);

      queueMicrotask(() => {
        restoringKeyboardScroll = false;
      });
    };

    const keyboardLayout = () => {
      if(keyboardFocused && document.activeElement!==this.input){onKeyboardBlur();return;}
      dismissalGuard.observe(closedVisibleBottom);
      if(
        !keyboardFocused ||
        !viewport
      ) {
        normalLayout();
        return;
      }
      if (fitted?.apply(closedVisibleBottom)) {
        cancelAnimationFrame(viewportRaf);
        restoreKeyboardScrollOrigin();
        this.keyboardInsetLogical = 0;
        this.#changeHeightMessagesElem();
        viewportRaf = requestAnimationFrame(() => {
          if (!keyboardFocused) return;
          this.settleTouchFocus?.();
          dismissalGuard.observe(closedVisibleBottom);
          pinMessagesToBottom();
        });
        return;
      }
      const offsetTop = Math.max(
        0,
        Number(viewport.offsetTop) || 0
      );

      const pageScroll = Math.max(
        window.scrollY || 0,
        document.scrollingElement?.scrollTop || 0
      );

      if(
        pageScroll > 1 ||
        offsetTop > 1
      ) {
        restoreKeyboardScrollOrigin();
        applyStableKeyboardInset();
        return;
      }

      cancelAnimationFrame(viewportRaf);

      viewportRaf =
        requestAnimationFrame(() => {
          const rafOffsetTop = Math.max(
            0,
            Number(viewport.offsetTop) || 0
          );

          const rafPageScroll = Math.max(
            window.scrollY || 0,
            document.scrollingElement?.scrollTop || 0
          );

          if(
            rafPageScroll > 1 ||
            rafOffsetTop > 1
          ) {
            restoreKeyboardScrollOrigin();
            applyStableKeyboardInset();
            return;
          }

          const visibleHeight = Math.max(
            260,
            Number(viewport.height) || App.height
          );

          const keyboardInset = Math.max(
            0,
            closedVisibleBottom -
            visibleHeight
          );

          const accessoryGap = isStandaloneMode
            ? iosAccessoryGapLogical()*Math.min(1,keyboardInset/90)
            : keyboardInset>90?iosAccessoryGapLogical():0;

          stableKeyboardInset = Math.max(
            0,
            Math.min(
              App.height * 0.65,
              keyboardInset +
              accessoryGap
            )
          );

          applyStableKeyboardInset();

          requestAnimationFrame(
            pinMessagesToBottom
          );
        });
    };

    const onViewportChange = () => {
      if(keyboardFocused && document.activeElement!==this.input){onKeyboardBlur();return;}
      if (fitted && keyboardFocused) { keyboardLayout(); return; }
      if(!keyboardFocused){refreshClosedBaseline();return;}

      if(
        (window.scrollY || 0) > 1 ||
        (Number(viewport?.offsetTop) || 0) > 1
      ) {
        restoreKeyboardScrollOrigin();
        applyStableKeyboardInset();
        return;
      }

      keyboardLayout();
    };

    const onKeyboardWindowScroll = (event: Event) => {
      if(!keyboardFocused)
        return;

      if (event.target === this.messagesElem && this.messagesElem.scrollTop !== keyboardEndTop)
        rememberChatEnd();
      restoreKeyboardScrollOrigin();
    };

    window.addEventListener(
      'scroll',
      onKeyboardWindowScroll,
      {
        capture: true,
        passive: true
      }
    );

    viewport?.addEventListener(
      'resize',
      onViewportChange
    );

    viewport?.addEventListener(
      'scroll',
      onViewportChange
    );

    this.input.addEventListener(
      'focus',
      () => {
        clearKeyboardSettle();
        window.clearTimeout(baselineRefreshTimer);
        cancelAnimationFrame(viewportRaf);
        refreshClosedBaseline();

        keyboardFocused = true;
        rememberChatEnd();
        dismissalGuard.reset();
        stableKeyboardInset = 0;

        startKeyboardOpenTransition();
        keyboardLayout();

        scheduleKeyboardSettle(keyboardLayout,60);
        scheduleKeyboardSettle(keyboardLayout,180);
        scheduleKeyboardSettle(keyboardLayout,320);
      }
    );

    const onKeyboardBlur = () => {
        clearKeyboardSettle();
        cancelAnimationFrame(viewportRaf);
        fitted?.reset();
        this.resetTouchFocus?.();
        keyboardFocused = false;
        stableKeyboardInset = 0;
        dismissalGuard.reset();
        restoringKeyboardScroll = false;

        stopKeyboardOpenTransition();

        this.emojiPanel.style.display = 'none';

        normalLayout();

        window.clearTimeout(
          baselineRefreshTimer
        );

        for(const delay of [
          50,
          140,
          280,
          480,
          750
        ]) {
          scheduleKeyboardSettle(normalLayout,delay);
        }

        baselineRefreshTimer =
          window.setTimeout(
            () => {
              refreshClosedBaseline();
              normalLayout();
            },
            850
          );
    };
    this.input.addEventListener('blur',onKeyboardBlur);

    const onKeyboardResize = () => {
      if(keyboardFocused) {
        keyboardLayout();
      } else {
        normalLayout();

        window.clearTimeout(
          baselineRefreshTimer
        );

        baselineRefreshTimer =
          window.setTimeout(
            refreshClosedBaseline,
            120
          );
      }
    };

    this.on(
      'resize',
      onKeyboardResize
    ).key('room-chat-keyboard');

    const onVisibilityChange = () => {
      if (keyboardFocused && document.visibilityState === 'visible') keyboardLayout();
      if(
        document.visibilityState === 'visible' &&
        !keyboardFocused
      ) {
        normalLayout();

        window.clearTimeout(
          baselineRefreshTimer
        );

        baselineRefreshTimer =
          window.setTimeout(
            refreshClosedBaseline,
            120
          );
      }
    };

    document.addEventListener(
      'visibilitychange',
      onVisibilityChange
    );

    window.addEventListener('pageshow',onVisibilityChange);
    this.keyboardCleanup = () => {
      window.removeEventListener('pageshow',onVisibilityChange);
      this.input.removeEventListener('blur',onKeyboardBlur);
      this.recoverStaleTouchFocus=undefined;
      fitted?.reset();
      dismissalGuard.reset();
      clearKeyboardSettle();
      this.initialTouchFocusCleanup?.();
      cancelAnimationFrame(viewportRaf);

      window.clearTimeout(
        baselineRefreshTimer
      );

      stopKeyboardOpenTransition();

      window.removeEventListener(
        'scroll',
        onKeyboardWindowScroll,
        true
      );

      viewport?.removeEventListener(
        'resize',
        onViewportChange
      );

      viewport?.removeEventListener(
        'scroll',
        onViewportChange
      );

      document.removeEventListener(
        'visibilitychange',
        onVisibilityChange
      );

      this.keyboardInsetLogical = 0;
      this.removeByKey(
        'room-chat-keyboard'
      );

      this.element.style.transform =
        'translate3d(0, 0, 0)';

      resetDocumentOrigin();

      this.keyboardCleanup = undefined;
    };

    this.installInitialTouchFocus();
    normalLayout();
    refreshClosedBaseline();

    requestAnimationFrame(() => {
      normalLayout();
      refreshClosedBaseline();
    });

    this.on('resize', () => {
      this.#changeHeightMessagesElem();
    }).key('waiting');

    this.isInitialized = true
    this.preInitCallback();
    if(!this.isHistory)this.setInterval('bafia-room-liveness',()=>this.checkRoomRecovery(),1000);

    if(this.isGame) this.initGame();
    this.showEndGameResultIfReady();
  }
  
  #changeHeightMessagesElem(){
    const compactGame = this.isGame && !this.isHistory && isMobile() &&
      document.activeElement === this.input && (this.element.hasAttribute('data-chat-window') || this.keyboardInsetLogical > 24);
    const wasCompact = this.element.classList.contains('brc-game-keyboard');
    this.element.classList.toggle('brc-game-keyboard', compactGame);
    if(wasCompact && !compactGame && this.deadImgElem && this.yourRoleElem)
      this.deadImgElem.style.top = (this.yourRoleElem.clientHeight + 1) + 'px';

    if (this.element.hasAttribute('data-chat-window')) {
      const room = this.element;
      // On short viewports keep the composer reachable without removing game controls.
      room.toggleAttribute('data-chat-short', room.clientHeight < 350);
      const footer = room.querySelector('.brc-footer');
      room.classList.toggle('brc-registration-keyboard', this.isWaitingRoom);
      if (this.isGame) {
        const height = Math.max(48, room.clientHeight - 116) + 'px';
        this.playersListElem.style.height = height;
        this.resizablePLElem.style.height = height;
      }
      // The roster floats beside the active game. Use physical bounds across both zoom levels.
      const bounds = room.getBoundingClientRect();
      const scale = bounds.height / room.clientHeight;
      if (footer && scale > 0) {
        // Leave the same 2 CSS px clearance that keyboardFocusAnchor.settle requires.
        const remaining = bounds.bottom - 2 - this.messagesElem.getBoundingClientRect().top -
          footer.getBoundingClientRect().height;
        const margin = parseFloat(getComputedStyle(this.messagesElem).marginBottom) || 0;
        this.messagesElem.style.height = Math.max(0, Math.floor(remaining / scale - margin)) + 'px';
        return;
      }
    }
    /*
      Emoji tray is an overlay; only the keyboard consumes layout.
    */
    const keyboardInset =
      this.keyboardInsetLogical;
    const hideRoster=isMobile() && !this.isHistory && this.isWaitingRoom &&
      keyboardInset>24 && document.activeElement===this.input;
    this.element.classList.toggle('brc-registration-keyboard',hideRoster);

    if(this.isGame) {
      const footer = this.element.querySelector<HTMLElement>('.brc-footer');
      if(compactGame && footer && this.messagesElem.offsetParent===this.element) {
        const margin = parseFloat(getComputedStyle(this.messagesElem).marginBottom) || 0;
        this.messagesElem.style.height = Math.max(0, Math.floor(App.height-keyboardInset-this.messagesElem.offsetTop-footer.offsetHeight-margin-2))+'px';
      } else this.messagesElem.style.height =
        Math.max(
          120,
          App.height -
          (isMobile() ? 251 : 232) -
          keyboardInset
        ) + 'px';

      this.playersListElem.style.height =
        Math.max(
          120,
          App.height -
          (isMobile() ? 116 : 97) -
          keyboardInset
        ) + 'px';

      this.resizablePLElem.style.height =
        Math.max(
          120,
          App.height -
          (isMobile() ? 116 : 97) -
          keyboardInset
        ) + 'px';
    } else {
      /*
        Waiting layout was originally tuned for a 155px player roster.
        The prettier registration roster is intentionally a little taller,
        so subtract only that extra height from the chat area. This keeps
        the composer/input pinned inside the visible screen instead of
        pushing it below the iPhone viewport.
      */
      // On a short landscape viewport, fit the registration roster and chat
      // into the measured available space instead of forcing a 120px chat.
      const roster=this.gamePlayersListElem;
      const footer=this.element.querySelector<HTMLElement>('.brc-footer');
      if(isMobile() && this.isWaitingRoom && App.width>App.height &&
        keyboardInset===0 && roster && footer && this.messagesElem.offsetParent===this.element) {
        const base=166;
        roster.dataset.brcLandscape='1';
        roster.style.height=base+'px';
        const margin=Number.parseFloat(getComputedStyle(this.messagesElem).marginBottom)||0;
        const remaining=()=>Math.floor(App.height-this.messagesElem.offsetTop-footer.offsetHeight-margin);
        const space=remaining();
        if(space<72)roster.style.height=Math.max(64,base-(72-space))+'px';
        this.messagesElem.style.height=Math.max(48,remaining())+'px';
        return;
      }
      if(roster?.dataset.brcLandscape==='1') {
        delete roster.dataset.brcLandscape;
        if(this.isWaitingRoom)roster.style.height='166px';
      }

      // Only mobile registration/preparation loses the roster while typing.
      // Keep the same room and live player list; merely hide the panel.
      if(hideRoster) {
        const margin=Number.parseFloat(getComputedStyle(this.messagesElem).marginBottom)||0;
        const available=footer && this.messagesElem.offsetParent===this.element
          ? Math.floor(App.height-keyboardInset-this.messagesElem.offsetTop-footer.offsetHeight-margin)
          : App.height-keyboardInset-130;
        this.messagesElem.style.height=Math.max(48,available)+'px';
        return;
      }

      const waitingRosterHeight =
        Number.parseFloat(
          this.gamePlayersListElem?.style.height || ''
        ) || 155;

      const waitingRosterExtra =
        Math.max(
          0,
          waitingRosterHeight - 155
        );

      this.messagesElem.style.height =
        Math.max(
          120,
          App.height -
          (isMobile() ? 295 : 275) -
          waitingRosterExtra -
          keyboardInset
        ) + 'px';
    }
  }

  async initGame(){
    this.removeByKey('bafia-room-active-game');
    this.element.classList.add('brc-active');
    this.roomStartSync = undefined;
    this.updateComposerAction?.();
    this.closeMessageStylePicker?.();
    this.logger.info('запуск игры..');
    // console.log('запуск игры..');
    try{this.element.removeChild(this.infoElem);}catch{}
    this.removeByKey('waiting');

    this.playersListElem.style.float = 'right';
    this.playersListElem.style.flexFlow = 'column wrap';
    this.playersListElem.style.overflowX = 'hidden';
    this.playersListElem.style.overflowY = 'overlay';
    this.playersListElem.style.width = (isMobile() ? 132 : this.oldAppSettingsData.game.widthPL) + 'px';
    this.playersListElem.style.height = (App.height - (isMobile() ? 100 : 80)) + 'px';

    this.gamePlayersListElem.style.display = 'flex';
    this.gamePlayersListElem.style.width = '100%';

    /*
      Registration uses a deliberately compact fixed roster height
      (166px mobile / 178px desktop). The same element is reused after
      the game starts, so that old height must be removed here.

      Without this reset a 12-player competitive game still had only a
      ~166px-tall inner flex area inside the full-height right panel:
      only the first few player cards were laid out at the top and the
      rest of the panel looked empty.

      On mobile there is no visible zoom slider, so the game roster can
      fill the whole player panel. Desktop keeps a little room for the
      visible zoom slider.
    */
    this.gamePlayersListElem.style.height =
      isMobile()
        ? '100%'
        : 'calc(100% - 24px)';

    this.gamePlayersListElem.style.minHeight = '0';
    this.gamePlayersListElem.style.boxSizing = 'border-box';

    this.inviteFriendsButton?.style.setProperty(
      'display',
      'none'
    );
    this.inviteFriendsOverlay?.remove();
    this.inviteFriendsOverlay = undefined;

    this.gamePlayersListElem.style.gridTemplateColumns = '';
    this.gamePlayersListElem.style.gridAutoRows = '';
    this.gamePlayersListElem.style.gap = '';
    this.gamePlayersListElem.style.padding = '';
    this.gamePlayersListElem.style.overflowY = 'overlay';

    this.gamePlayersListElem.style.flexDirection = 'row'
    this.gamePlayersListElem.style.flexWrap = 'wrap';
    this.gamePlayersListElem.style.alignContent = 'flex-start'
    this.gamePlayersListElem.style.justifyContent = 'center';
    this.gamePlayersListElem.style.zoom = this.oldAppSettingsData.game.zoomPL + '';
    this.gamePlayersListElem.innerHTML = '';

    if(!isMobile()) this.rangeZoomElem.style.display = 'block';
    this.resizablePLElem.style.display = 'block';
    this.#changeHeightMessagesElem();

    this.changeDayTime(!this.roomRecoveryApplying);

    this.on('resize', () => {
      this.#changeHeightMessagesElem();
    }).key('bafia-room-active-game');

    if(this.playerRoles){
      this.rolesElem.innerHTML = '';
      for(const r in this.playerRoles){
        const amount = this.playerRoles[r];
        const img = document.createElement('img');
        getRoleImg((r as unknown as Role)).then(e => img.src = e);
        img.width = isMobile() ? 23 : 25;
        img.height = isMobile() ? 32 : 35;
        img.style.flexShrink = '0';
        img.onmousedown = e => e.preventDefault();
        if(amount == 0) img.style.opacity = '.5';
        this.rolesElem.appendChild(img);
      }
    }

    const yourRoleMsg = this.isHistory&&!this.me()?'История<br/>Роль неизвестна':`<span class="brc-role-prefix">Вы</span><br/>${RuRoles[this.me()?.role! - 1]??'Роль неизвестна'}`;
    let mafia: HTMLDivElement, mir: HTMLDivElement, giveUpButton: HTMLButtonElement;
    {
      this.gameInfoElem.innerHTML = '';
      this.gameInfoElem.style.display = 'flex';
      { // me
        const nick = createElement('span', {
          html: (App.settings.data.game.showIndexPl ? `<span style="color: var(--brc-index-color,#ab1457); font-weight: bold">${(this.me()?.index ?? 0) + 1}</span> ` : '') + noXSS(this.viewerUsername()),
          className: 'black',
          css: {
            fontSize: 'smaller',
            textAlign: 'center',
            filter: App.settings.data.hideUsername ? 'blur(5px)' : '',
            padding: '1px'
          }
        });
        const myRoleImg = createElement('img', {
          width: 50,
          height: 70
        });
        getRoleImg(this.me()?.role ?? 1).then(e => myRoleImg.src = e);
        if(this.isHistory&&!this.me())myRoleImg.style.visibility='hidden';
        myRoleImg.onmousedown = e => e.preventDefault();
        this.deadImgElem = createElement('img', {
          width: 50,
          height: 70,
          css: {
            display: 'none',
            position: 'absolute',
            top: '56px'
          }
        });
        getTexture(`roles/dead.png`).then(e => this.deadImgElem!.src = e);
        this.deadImgElem.onmousedown = e => e.preventDefault();
        this.myVoteElem = createElement('div', {
          css: {
            background: 'red',
            color: 'white',
            padding: '3px',
            position: 'absolute',
            right: '5px',
            bottom: '20px',
            borderRadius: '3px',
            display: 'none'
          }
        });
        this.localAffectedByRoles = [];
        this.affectedByRolesElem = createElement('div', {
          css: {
            width: '125px',
            height: '100%',
            marginLeft: '5px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-start',
            flexWrap: 'wrap',
            alignContent: 'center'
          }
        });
        this.meElem = createElement('div', {
          css: {
            position: 'relative',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            alignItems: 'center',
            padding: '0 5px'
          }
        });
        this.yourRoleElem = createElement('span', {
          html: yourRoleMsg,
          className: 'black',
          css: {
            fontSize: 'smaller',
            textAlign: 'center',
            padding: '1px'
          }
        });
        this.meElem.classList.add('brc-own-role');
        this.yourRoleElem.classList.add('brc-role-label');
        myRoleImg.classList.add('brc-role-image');
        myRoleImg.alt = RuRoles[(this.me()?.role ?? 0) - 1] ?? 'Роль неизвестна';
        this.deadImgElem.classList.add('brc-role-dead');
        this.myVoteElem.classList.add('brc-role-vote');
        this.affectedByRolesElem.classList.add('brc-role-effects');
        nick.classList.add('brc-own-nick');
        this.meElem.appendChild(this.yourRoleElem);
        this.meElem.appendChild(myRoleImg);
        this.meElem.appendChild(this.deadImgElem);
        this.meElem.appendChild(this.myVoteElem);
        this.meElem.appendChild(nick);
        this.gameInfoElem.appendChild(this.meElem);
        this.gameInfoElem.appendChild(this.affectedByRolesElem);
      }
      { // PLAYERS_STAT, timer, giveUp
        const playersStat = this.playersStat ?? {};

        const statValue = (key: any) => {
          const value =
            Number(playersStat[key]);

          return Number.isFinite(value)
            ? value
            : '—';
        };
        const div = createElement('div', {
          css: {
            display: 'flex',
            alignItems: 'flex-end',
            flexDirection: 'column',
            padding: '8px',
            width: '100%'
          }
        });
        mafia = document.createElement('div');
        mafia.textContent =
          noXSS(
            `Мафия: ${statValue(PacketDataKeys.MAFIA_ALL)} | ${statValue(PacketDataKeys.MAFIA_ALIVE)}`
          );
        mafia.style.color = 'var(--brc-game-mafia,#940000)';

        mir = document.createElement('div');
        mir.textContent =
          noXSS(
            `Мирные: ${statValue(PacketDataKeys.CIVILIAN_ALL)} | ${statValue(PacketDataKeys.CIVILIAN_ALIVE)}`
          );
        mir.style.color = 'var(--brc-game-civil,#186400)';
        this.timerEl = createElement('div', {
          text: noXSS(this.timer + ''),
          className: 'black',
          css: {
            float: 'right',
            fontSize: '35px',
            fontWeight: 'bold',
            marginTop: '15px',
            padding: '5px',
            transition: 'color 3s'
          }
        });
        giveUpButton = this.surrenderButton = createElement('button', {
          text: 'Сдаться',
          css: {
            marginTop: '-5px',
            display: 'none'
          }
        });
        {
          const role = this.me()?.role ?? 1;
          if(this.players.length > 7 && this.liveParticipant() && ((playersStat[PacketDataKeys.MAFIA_ALIVE] == 1 && isMafia(role)) || (playersStat[PacketDataKeys.CIVILIAN_ALIVE] == 1 && !isMafia(role) || (playersStat[PacketDataKeys.MAFIA_ALIVE] == 1 && playersStat[PacketDataKeys.CIVILIAN_ALIVE] == 1)))) {
            this.timerEl.style.marginTop = '0';
            giveUpButton.style.display = 'block';
          }
        }
        giveUpButton.onclick = () => {if(this.canAct() && this.gameInfoElem.contains(giveUpButton))App.server.send(PacketDataKeys.GIVE_UP, { [PacketDataKeys.ROOM_OBJECT_ID]: this.roomObjectId });};
        div.classList.add('brc-game-summary');
        this.timerEl.classList.add('brc-game-timer');
        div.appendChild(mafia);
        div.appendChild(mir);
        div.appendChild(this.timerEl);
        div.appendChild(giveUpButton);
        this.gameInfoElem.appendChild(div);
      }
    }

    if(this.element.classList.contains('brc-game-keyboard')) this.#changeHeightMessagesElem();
    if(this.me()&&!this.me()?.alive){
      this.deadImgElem.style.top = (this.yourRoleElem.clientHeight + 1)+'px';
      this.deadImgElem.style.display = 'flex';
    }

    this.on('message', data => {
      if (this.isHistory || !this.isGame || !this.acceptsRoom(data) || !this.currentLoad(App.server.webSocket)) return;
      if(data[PacketDataKeys.TYPE] == PacketDataKeys.GAME_DAYTIME){
        const phaseChanged = this.gameDayTime !== data[PacketDataKeys.DAYTIME];
        this.gameDayTime = data[PacketDataKeys.DAYTIME];
        this.changeTimer(data[PacketDataKeys.TIMER]);
        this.changeDayTime(phaseChanged);
        this.updatePlayersGame()
      } else if(typeof data[PacketDataKeys.TIMER] == 'number'){
        this.timer = data[PacketDataKeys.TIMER];
        this.changeTimer(data[PacketDataKeys.TIMER]);
      } else if(data[PacketDataKeys.TYPE] == PacketDataKeys.PLAYERS_STAT) {
        this.playersStat = data;

        mafia.textContent =
          noXSS(
            `Мафия: ${data[PacketDataKeys.MAFIA_ALL]} | ${data[PacketDataKeys.MAFIA_ALIVE]}`
          );

        mir.textContent =
          noXSS(
            `Мирные: ${data[PacketDataKeys.CIVILIAN_ALL]} | ${data[PacketDataKeys.CIVILIAN_ALIVE]}`
          );

        wait(500).then(() => {
          const role = this.me()?.role ?? 1;
          if(this.players.length > 7 && this.liveParticipant() && ((data[PacketDataKeys.MAFIA_ALIVE] == 1 && isMafia(role)) || (data[PacketDataKeys.CIVILIAN_ALIVE] == 1 && !isMafia(role) || (data[PacketDataKeys.MAFIA_ALIVE] == 1 && data[PacketDataKeys.CIVILIAN_ALIVE] == 1)))) {
            giveUpButton.style.display = 'block';
            this.timerEl.style.marginTop = '0';
          }
        });
      }
    }).key('bafia-room-active-game');

    this.updatePlayersGame();
  }

  changeTimer(t = this.timer){
    this.timer = t;
    this.timerEl.textContent = `${t}`;
    if(t <= 5) {
      this.timerEl.style.color = 'var(--brc-timer-urgent,#940000)';
    } else if(t <= 10) {
      this.timerEl.style.color = 'var(--brc-timer-red,#b22c35)';
    } else if(t <= 15) {
      this.timerEl.style.color = 'var(--brc-timer-amber,#8e510d)';
    } else {
      this.timerEl.style.color = 'var(--brc-game-ink,#352b30)';
    }
  }

  async changeDayTime(resetAutoAction=true) {
    // Reset before the first await so a late background load cannot rearm a sent action.
    if (resetAutoAction) for (const uo in this.playersData) {
      this.playersData[uo].didAutoClick = false;
    }
    this.element.classList.toggle('brc-night',this.gameDayTime<2);
    for(const panel of [this.playersListElem,this.gameInfoElem,this.messagesElem]){
      panel.style.outline = '1px solid var(--brc-outline,#c3ad9f)';
      panel.style.background = 'var(--brc-canvas,rgba(242,234,226,.94))';
      panel.style.borderRadius = '9px';
    }
    if(this.gameDayTime < 2) {
      this.element.style.background = `url(${await getBackgroundImg('night3')}) 0% 0% / cover`;



    } else {
      this.element.style.background = `url(${await getBackgroundImg('day3')}) 0% 0% / cover`;



    }


  }

  
  rememberVisibleMafiaRoles(entries){
    if(!this.isGame || this.isHistory){this.knownMafiaRoles.clear();return;}
    const viewerRole=this.me()?.role;
    if(typeof viewerRole==='number'&&viewerRole>0&&!isMafia(viewerRole)){this.knownMafiaRoles.clear();return;}
    for(const [key,player] of entries){
      const id=String(player.playerObjectId??key),role=player.role;
      if(typeof role==='number'&&role>0&&!isMafia(role))this.knownMafiaRoles.delete(id);
      if(this.gameDayTime<2&&isMafia(viewerRole??0)&&isMafia(role??0))this.knownMafiaRoles.set(id,role);
    }
  }

  roleForCard(key,player){
    const role=player.role??0;
    if(role>0 || !this.isGame || this.isHistory || !isMafia(this.me()?.role??0) || this.confirmedViewer!==this.viewerPlayerId())return role;
    return this.knownMafiaRoles.get(String(player.playerObjectId??key))??role;
  }

  updatePlayersGame(){
    const self = this;
    const entries = Object.entries(this.playersData).sort(([, a], [, b]) => (a.index ?? 0) - (b.index ?? 0));

    // Preserve the actual tap target across unrelated roster/vote updates.
    const roster = this.gamePlayersListElem;
    const previous = new Map(Array.from(roster.children as HTMLCollectionOf<HTMLDivElement>).filter(el => el.dataset.roomActionKey)
      .map(el => [el.dataset.roomActionKey, el]));
    const cards: HTMLDivElement[] = [];
    const autoActions: {uo:string,hit:HTMLElement}[] = [];

    if (this.surrenderButton && !this.liveParticipant()) this.surrenderButton.style.display = 'none';
    const revision = ++this.cardRevision;
    this.rememberVisibleMafiaRoles(entries);
    for(const [uo, pl] of entries) {
      const displayRole=this.roleForCard(uo,pl);
      if(uo === this.viewerPlayerId()) {
        /*
          At the end the real role stays revealed, but dead.png must remain
          over it — this is the original client's "dead player" mark.
          Do not show the "you died" popup again during the final reveal.
        */
        if(
          this.status == 4 &&
          this.deadImgElem &&
          this.yourRoleElem
        ) {
          if(pl.alive == false) {
            this.deadImgElem.style.top =
              (this.yourRoleElem.clientHeight + 1) + 'px';
            this.deadImgElem.style.display = 'flex';
          } else {
            this.deadImgElem.style.display = 'none';
          }
        }

        if(
          this.status != 4 &&
          this.deadImgElem &&
          this.deadImgElem.style.display == 'none' &&
          this.yourRoleElem &&
          pl.alive == false
        ) {
          this.deadImgElem.style.top = (this.yourRoleElem.clientHeight + 1)+'px';
          this.deadImgElem.style.display = 'flex';
          if(!this.isHistory&&App.settings.data.game.showYouDiedMessage) MessageBox(`Вы умерли`);
        }
        if(this.myVoteElem){
          if(typeof this.playersData[uo].vote == 'number' && this.playersData[uo].vote > 0){
            this.myVoteElem.style.display = 'block';
            this.myVoteElem.textContent = noXSS(this.playersData[uo].vote+'');
          } else {
            this.myVoteElem.style.display = 'none';
          }
        }
        if(this.affectedByRolesElem){
          const affectedByRole = this.playersData[uo].affectedByRoles ?? [];
          const equal = this.localAffectedByRoles.length == affectedByRole.length && this.localAffectedByRoles.every((value, index) => value == affectedByRole[index]);
          if(!equal) {
            this.localAffectedByRoles = affectedByRole;
            this.affectedByRolesElem.innerHTML = '';
            for(const r of affectedByRole) {
              const img = document.createElement('img');
              getRoleImg(r).then(e => img.src = e);
              img.width = 28;
              img.height = 40;
              img.style.opacity = '0';
              img.style.animation = '1s opacity linear alternate infinite';
              // img.style.animationDelay = '1s';
              img.style.margin = '1px'
              img.onmousedown = e => e.preventDefault();
              this.affectedByRolesElem.appendChild(img);
            }
          }
        }
        continue;
      }
      async function contextMenuCallback(event: PointerEvent){
        const cx = new ContextMenu(
          self.playersData[uo].alive ?
            typeof self.playersData[uo].role == 'number' ?
              ['Пользователь', `${self.playersData[uo].autoClick ? '✅ ' : ''}Авто-клик`]
            :
              ['Пользователь', `${self.playersData[uo].autoClick ? '✅ ' : ''}Авто-клик`, `Отметить роль`]
          : ['Пользователь']
        , event);
        const result = await cx.waitForResult();
        if(result == `${self.playersData[uo].autoClick ? '✅ ' : ''}Авто-клик`){
          self.playersData[uo].autoClick = !self.playersData[uo].autoClick;
          self.playersData[uo].didAutoClick = false;
        } else if(result == 'Пользователь'){
          ProfileInfo(uo);
        } else if(result == 'Отметить роль'){
          const cx2 = new ContextMenu(['Убрать', ...RuRoles], event);
          const r = await cx2.waitForResult();
          if(r == 'Убрать') self.playersData[uo].preRole = undefined;
          else self.playersData[uo].preRole = (RuRoles.findIndex(e => e == r)) + 1;
          self.updatePlayersGame();
        }
      }

      const username = pl.username ?? '?';
      let div = createElement('div', {
        css: {
          margin: '3px',
          width: isMobile() ? '58px' : '50px',
          textAlign: 'center',
          position: 'relative',
          height: isMobile() ? '112px' : '100px'
        }
      });
      const nick = document.createElement('div');
      nick.innerHTML = (App.settings.data.game.showIndexPl ? `<span style="color: var(--brc-index-color,#ab1457); font-weight: bold">${(pl.index ?? 0) + 1}</span> ` : '') + noXSS(username);
      nick.className = 'black';
      nick.style.wordBreak = 'break-all';
      nick.style.textAlign = 'center';
      nick.style.fontSize = '12px';
      nick.style.marginTop = '-2px';
      const roleImg = document.createElement('img');
      // console.log(pl.playerObjectId == "61092974-8103-41af-954b-7f6bc553b807", pl);
      getRoleImg(displayRole).then(e => roleImg.src = e);
      roleImg.width = isMobile() ? 58 : 50;
      roleImg.height = isMobile() ? 82 : 70;
      roleImg.oncontextmenu = contextMenuCallback
      roleImg.onmousedown = e => e.preventDefault();
      div.appendChild(roleImg);
      /*
        dead.png is the visual death mark from the original client.
        Keep it for dead players even after the final roles are revealed:
        role underneath + dead overlay on top.
      */
      if(!pl.alive){
        const deadImg = document.createElement('img');
        getTexture(`roles/dead.png`).then(e => deadImg.src = e);
        deadImg.width = isMobile() ? 58 : 50;
        deadImg.height = isMobile() ? 82 : 70;
        deadImg.style.position = 'absolute';
        deadImg.style.left = '0';
        deadImg.onmousedown = e => e.preventDefault();
        keepChatInputFocus(deadImg, this.input);
        deadImg.onclick = () => this.addNickToInput(username);
        deadImg.oncontextmenu = contextMenuCallback
        div.appendChild(deadImg);
      }
      if(!displayRole && typeof pl.preRole == 'number' && pl.preRole > -1){
        const roleImg = document.createElement('img');
        // console.log(pl.preRole);
        getTexture(`roles/a${pl.preRole}.png`).then(e => roleImg.src = e).catch(console.error);
        roleImg.width = isMobile() ? 58 : 50;
        roleImg.height = isMobile() ? 82 : 70;
        roleImg.style.position = 'absolute';
        roleImg.style.left = '0';
        roleImg.onmousedown = e => e.preventDefault();
        keepChatInputFocus(roleImg, this.input);
        roleImg.onclick = () => this.addNickToInput(username);
        roleImg.oncontextmenu = contextMenuCallback
        div.appendChild(roleImg);
      }

      if(typeof this.playersData[uo].vote == 'number' && this.playersData[uo].vote > 0){
        const vote = this.playersData[uo].vote;
        const text = document.createElement('div');
        text.style.background = 'red';
        text.style.color = 'white';
        text.style.padding = '3px'
        text.style.position = 'absolute';
        text.style.right = '0';
        text.style.bottom = '30px';
        text.style.borderRadius = '3px';
        text.textContent = noXSS(vote+'');
        div.appendChild(text);
      }

      let hit: HTMLElement | undefined;
      let stableKey = '';
      let action = '';
      let isActionUsed = this.gameDayTime < 2 ? this.me()?.isNightActionUsed : this.me()?.isDayActionUsed
      when(this.me()?.role)
        .case(Role.DOCTOR, () => this.gameDayTime == 1 && (() => { action = '_2'; })())
        .case(Role.SHERIFF, () => this.gameDayTime == 1 && (() => {
          action = 'check';
          if(this.playersData[uo].affectedByRoles?.includes(3)) action = '';
        })())
        .case(Role.MAFIA, () => this.gameDayTime == 1 && (() => {
          action = 'kill';
          if(isMafia(displayRole)) action = '';
        })())
        .case(Role.LOVER, () => this.gameDayTime == 0 && (() => { action = '_5' })())
        .case(Role.TERRORIST, () => this.gameDayTime == 3 && (() => { action = '_6' })())
        .case(Role.JOURNALIST, () => this.gameDayTime == 1 && (() => {
          if(!this.playersData[uo].affectedByRoles?.includes(7)) action = '_7';
        })())
        .case(Role.BODYGUARD, () => this.gameDayTime == 2 && (() => {
          action = '_8';
          if(this.me()?.isNightActionUsed) action = '';
        })())
        .case(Role.BARMAN, () => this.gameDayTime == 1 && (() => { action = '_9' })())
        .case(Role.INFORMER, () => this.gameDayTime == 1 && (() => {
          action = 'check';
          if(this.playersData[uo].affectedByRoles?.includes(11)) action = '';
        })());
      if(action == '' && this.gameDayTime == 3) action = 'kill';
      if(this.gameDayTime == 1 && this.me()?.affectedByRoles?.includes(9) && !this.me()?.isNightActionUsed) isActionUsed = false;
      if(!this.isHistory&&action != '' && this.liveParticipant() && !isActionUsed && this.playersData[uo].alive){
        const actionImg = document.createElement('img');
        getTexture(`roles/${action}.png`).then(e => actionImg.src = e);
        actionImg.width = isMobile() ? 58 : 50;
        actionImg.height = isMobile() ? 82 : 70;
        actionImg.style.position = 'absolute';
        actionImg.style.left = '0';
        actionImg.style.transform = 'scale(0)';
        actionImg.style.animation = '.7s zoom-in-zoom-out alternate infinite';
        actionImg.style.animationDelay = '.3s';
        actionImg.onmousedown = e => e.preventDefault();
        actionImg.oncontextmenu = contextMenuCallback
        const actor = this.viewerPlayerId(), phase = this.gameDayTime, role = this.me()?.role;
        // The transparent, non-animated surface sits above the role, pulse and vote count.
        // Reuse it only while the same player/action is eligible and the same layout is active.
        stableKey = JSON.stringify([actor, phase, role, uo, pl.index, action, isMobile(), this.canAct()]);
        const oldCard = previous.get(stableKey);
        hit = oldCard?.lastElementChild as HTMLElement | undefined;
        if (!hit || hit.dataset.roomActionSurface !== '1') {
          hit = document.createElement('div');
          hit.dataset.roomActionSurface = '1';
          Object.assign(hit.style, {position:'absolute', top:'0', left:'0', width:'100%',
            height: roleImg.height+'px', cursor:'pointer'});
        }
        const surface = hit;
        hit.onmousedown = e => e.preventDefault();
        hit.onpointerdown = () => { delete surface.dataset.roomActionCancelled; };
        hit.onpointercancel = () => { surface.dataset.roomActionCancelled = '1'; };
        hit.oncontextmenu = e => {
          surface.dataset.roomActionCancelled = '1';
          contextMenuCallback(e);
        };
        hit.onclick = event => {
          if(event.detail && surface.dataset.roomActionCancelled) return;
          const me = this.me();
          if (!this.canAct() || actor !== this.viewerPlayerId() || phase !== this.gameDayTime ||
              role !== me?.role || (phase < 2 ? me?.isNightActionUsed : me?.isDayActionUsed) ||
              !this.playersData[uo]?.alive || revision !== this.cardRevision ||
              !roster.contains(surface)) return;
          App.server.send(PacketDataKeys.ROLE_ACTION, {
            [PacketDataKeys.PLAYER_OBJECT_ID]: uo,
            [PacketDataKeys.ROOM_OBJECT_ID]: this.roomObjectId,
            [PacketDataKeys.ROOM_MODEL_TYPE]: this.modelType
          });
          this.updatePlayersGame();
        };
        div.appendChild(actionImg);
        if(this.tableReady() && !this.roomRecoveryApplying && pl.autoClick && !pl.didAutoClick)
          autoActions.push({uo,hit});
      } else {
        keepChatInputFocus(roleImg, this.input);
        roleImg.onclick = () => this.addNickToInput(username);
      }

      div.appendChild(nick);
      if(hit) {
        const oldCard = previous.get(stableKey);
        if(oldCard && hit.parentElement === oldCard) {
          // Never detach the live surface: a pointer may already be down on it.
          for(const child of Array.from(oldCard.children)) if(child !== hit) child.remove();
          while(div.firstChild) oldCard.insertBefore(div.firstChild,hit);
          div = oldCard;
        } else {
          div.appendChild(hit);
        }
        div.dataset.roomActionKey = stableKey;
      }
      cards.push(div);
    }
    // Remove obsolete cards, then insert only new/moved nodes; existing hit surfaces stay connected.
    const retained = new Set<Element>(cards);
    for(const child of Array.from(roster.children)) if(!retained.has(child)) child.remove();
    cards.forEach((card,index) => {
      if(roster.children[index] !== card) roster.insertBefore(card,roster.children[index] ?? null);
    });
    for(const {uo,hit} of autoActions) {
      const pl = this.playersData[uo];
      if(!pl || pl.didAutoClick || !pl.autoClick) continue;
      pl.didAutoClick = true;
      hit.click();
      if(revision !== this.cardRevision) return;
    }
  }

  private chatWindow?: ChatWindow;
  private readonly chatAuthors = new ChatAuthors();

  private readonly chatFlags: number[] = [];
  // These markers are captured with each packet, never inferred from the current
  // screen colour when the virtualised history is repainted.
  private roomChatPhase = 0; // 0 unknown/lobby, 1 night, 2 voting, 3 day
  private roomChatPhaseAfter(phase: number, m: any): number {
    if (!m || m[PacketDataKeys.USER]) return phase;
    switch (Number(m[PacketDataKeys.MESSAGE_TYPE])) {
      case 4: case 16: case 17: case 22: return 0;
      case 6: case 7: return 1;
      case 9: return 2;
      case 8: return 3;
      default: return phase;
    }
  }

  private setRoomChatLivePhase(daytime: number) {
    if (this.status !== 3) this.roomChatPhase = 0;
    else if (daytime === 0 || daytime === 1) this.roomChatPhase = 1;
    else if (daytime === 2) this.roomChatPhase = 3;
    else if (daytime === 3) this.roomChatPhase = 2;
  }

  // A recovery snapshot can contain old gaps from another phase. Classify the
  // complete ordered snapshot first, rather than applying the latest phase.
  private addRoomChatHistory(snapshot: any[], missingOnly = false) {
    if (!Array.isArray(snapshot)) return;
    const wanted = missingOnly ? new Set(missingRoomSnapshotMessages(this.messages, snapshot)) : null;
    let phase = 0;
    for (const m of snapshot) {
      phase = this.roomChatPhaseAfter(phase, m);
      if (!wanted || wanted.has(m)) this.addMessage(m, false, false, phase);
    }
  }

  private roomPhaseIcon(): SVGSVGElement {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('fill','none');
    svg.setAttribute('stroke','currentColor');
    svg.setAttribute('stroke-width','2.3');
    svg.setAttribute('stroke-linecap','round');
    svg.setAttribute('stroke-linejoin','round');
    svg.setAttribute('aria-hidden','true');
    const path = document.createElementNS('http://www.w3.org/2000/svg','path');
    path.setAttribute('d','M21 14A9 9 0 1 1 10 3 7.5 7.5 0 0 0 21 14Z');
    svg.appendChild(path);
    return svg;
  }

  private roomChatAvatarWithPhase(avatar: HTMLImageElement, phase: number): HTMLElement {
    if (phase !== 1) return avatar;
    const wrap = document.createElement('span');
    wrap.className = 'brc-phase-photo';
    wrap.dataset.phase = 'night';
    const badge = document.createElement('span');
    badge.className = 'brc-phase-seal';
    badge.setAttribute('role','img');
    badge.setAttribute('aria-label','Ночное сообщение');
    badge.title = 'Ночь';
    badge.appendChild(this.roomPhaseIcon());
    wrap.append(avatar,badge);
    return wrap;
  }

  private readonly deadPlayers = new Set<string>();
  private readonly waitingLastWord = new Set<string>();
  private kickIndex = -1;
  private kickSeconds = 0;
  private kickVoted = false;
  private kickTimer?: HTMLElement;

  private resetChat() {
    this.chatWindow?.destroy();
    this.chatWindow = undefined;
    this.messagesElem.replaceChildren();
    this.messages = [];
    this.chatMessageIds.clear();
    this.chatFlags.length = 0;
    this.roomChatPhase = 0;
    this.deadPlayers.clear();
    this.waitingLastWord.clear();
    this.stopChatVote();
  }

  private stopChatVote() {
    this.removeByKey('kick');
    this.kickTimer?.parentElement?.querySelectorAll('button').forEach(button => button.disabled = true);
    this.kickIndex = -1;
    this.kickTimer = undefined;
  }

  private trackChatVote(m: any, index: number) {
    this.stopChatVote();
    const id = m[PacketDataKeys.USERNAME]?.[0]?.[PacketDataKeys.PLAYER_OBJECT_ID];
    if (!id || this.isHistory) return;
    this.kickIndex = index;
    this.kickSeconds = this.kicks[id] ?? 10;
    this.kickVoted = false;
    this.on('message', data => {
      if (data[PacketDataKeys.TYPE] !== PacketDataKeys.KICK_TIMER) return;
      this.kickSeconds = data[PacketDataKeys.TIMER];
      if (this.kickTimer) this.kickTimer.textContent = String(this.kickSeconds);
      if (this.kickSeconds < 1) {
        delete this.kicks[id];
        this.stopChatVote();
      }
    }).key('kick');
  }

  private readonly chatMessageIds = new Set<string>();
  addMessage(m: any, _deleteFirst = false, live = false, historicalPhase?: number) {
    if (this.lifecycleClosed || !m) return;
    const messageId = m[PacketDataKeys.OBJECT_ID];
    if (typeof messageId === 'string' && messageId) {
      if (this.chatMessageIds.has(messageId)) return;
      this.chatMessageIds.add(messageId);
    }
    const user = m[PacketDataKeys.USER];
    const id = user?.[PacketDataKeys.PLAYER_OBJECT_ID];
    const type = Number(m[PacketDataKeys.MESSAGE_TYPE]);
    const index = this.messages.push(this.chatAuthors.compact(m, PacketDataKeys.USER)) - 1;
    // Capture game state at arrival. Scrolling history must never replay it.
    const dead = this.isRoomDeadMessage(m, live);
    const chat = id && ![2,3,4,6,7,8,9,10,13,14,15,16,17,19,20,21,22,24,25,28].includes(type)
      && (m[PacketDataKeys.TEXT] || m[PacketDataKeys.MESSAGE_STICKER]);
    const lastWord = chat && this.waitingLastWord.delete(id);
    if (historicalPhase === undefined) this.roomChatPhase = this.roomChatPhaseAfter(this.roomChatPhase,m);
    const recordedPhase = historicalPhase ?? this.roomChatPhase;
    this.chatFlags.push((dead ? 1 : 0) | (lastWord && dead ? 2 : 0) | (recordedPhase << 2));
    if (type === 4) this.deadPlayers.clear();
    if (!user && [4,16,17,22].includes(type)) this.waitingLastWord.clear();
    if (type === 13 && id) {
      this.deadPlayers.add(id);
      this.waitingLastWord.add(id);
    }
    if (type === 24) this.trackChatVote(m, index);
    if (type === 25) this.stopChatVote();
    if (!user && !this.endGameWinnerFromPacket) {
      if (type === 16) this.endGameResult = 'peaceful';
      else if (type === 17) this.endGameResult = 'mafia';
      else if (type === 22) this.endGameResult = 'draw';
      if (this.status == 4 && this.endGameResult) this.showEndGameResultIfReady();
    }
    if (!this.chatWindow) {
      this.chatWindow = new ChatWindow(this.messagesElem, (i, target, interrupted) => {
        if (interrupted) this.lastMessage = {};
        this.paintMessage(this.messages[i], i, target);
      }, () => {
        this.lastMessage = {};
        this.joinLeaveMessages = Object.create(null);
        this.kickTimer = undefined;
      }, () => {
        for (const key of Object.keys(this.joinLeaveMessages)) {
          if (!this.joinLeaveMessages[key].isConnected) delete this.joinLeaveMessages[key];
        }
        if (!this.kickTimer?.isConnected) this.kickTimer = undefined;
      });
    }
    const presence = [2,3].includes(Number(m[PacketDataKeys.MESSAGE_TYPE]));
    this.chatWindow.append(live && !!id && id === this.viewerPlayerId(),
      presence ? m[PacketDataKeys.USER]?.[PacketDataKeys.USERNAME] : undefined);
  }

  private paintMessage(m: any, index: number, target: DocumentFragment) {
    const text = m[PacketDataKeys.TEXT];
    const type = m[PacketDataKeys.MESSAGE_TYPE] as number;
    const sticker = m[PacketDataKeys.MESSAGE_STICKER];
    const messageStyle = normalizeMessageStyle(m[PacketDataKeys.MESSAGE_STYLE]);
    const user = m[PacketDataKeys.USER];
    const objectId = m[PacketDataKeys.OBJECT_ID] ?? '';
    const playerObjectId = user ? user[PacketDataKeys.PLAYER_OBJECT_ID] : '';

    const dead = !!(this.chatFlags[index] & 1);
    const lastWord = !!(this.chatFlags[index] & 2);
    const phase = (this.chatFlags[index] >> 2) & 3;
    // A phase badge identifies the moment of a chat message, never the player's role.
    const speechPhase = dead || [19,22,28].includes(Number(type)) ? 0 : (Number(type) === 10 || Number(type) === 14) && phase !== 1 ? 2 : phase;


    if((user ? type != 2 && type != 3 && type != 13 && type != 24 && type != 25 : user) || type == 11 || type == 26 || type == 29){
      const username = user ? user[PacketDataKeys.USERNAME] : type == 26 ? 'Информатор' : type == 29 ? 'Бармен' : type == 11 ? 'Мафия' : '???';
      let msgText = text || '', color = 'black';
      if(type == 10 || type == 14) { msgText = `Голосует за [${text}]`; color = '#186400' }
      else if(type == 12) { color = `#545454` }
      else if(type == 28) { msgText = `Сдался`; color = '#940000' }
      else if(type == 18) { color = '#113B81' }
      else if(type == 19) { msgText = `ВЗОРВАЛ игрока [${text}]`; color = '#940000' }
      else if(type == 22) { msgText = `ВЗОРВАЛ игрока [${text}], но игрок был под защитой телохранителя и остался жив!`; color = '#940000' }
      if(
        this.lastMessage &&
        this.lastMessage.divM && (this.lastMessage.divM.isConnected || target.contains(this.lastMessage.divM)) &&
        this.lastMessage.username == username && this.lastMessage.phase === speechPhase
      ){
        const msg =
          document.createElement('span');

        let cleanText =
          noXSS(msgText);

        if(this.viewerUsername()&&msgText.includes(`[${this.viewerUsername()}]`))
          cleanText = cleanText.replaceAll(`${this.viewerUsername()}`, `<span style="${App.settings.data.hideUsername ? 'filter: blur(5px)' : 'color: var(--brc-mention-color,#ab1457); font-weight: bold'}">${this.viewerUsername()}</span>`);

        processEmojis(
          msg,
          cleanText
        );

        msg.style.color =
          color;

        msg.style.fontSize = '16px';
        msg.style.fontWeight = '400';
        msg.style.lineHeight = '1.25';
        msg.style.marginTop = '1px';

        msg.style.userSelect =
          'text';

        applyMessageStyleBackground(
          msg,
          messageStyle
        );

        msg.dataset.chatIndex = String(index);
          this.finishRoomBubble(msg,messageStyle,m,color,dead,lastWord);
        this.lastMessage.divM.appendChild(
          msg
        );
      } else {
        const div = document.createElement('div');
        div.className='brc-row';
        div.style.display = 'flex';
        div.style.textAlign = 'left';
        div.style.width = '100%';
        div.style.boxSizing = 'border-box';
        div.style.alignItems = 'flex-start';
        const avatar = document.createElement('img');
        bindChatAvatar(avatar,user ?? username);
        avatar.className='brc-avatar';avatar.alt='';
        avatar.style.borderRadius = '100%';
        avatar.width = 38;
        avatar.height = 38;
        avatar.style.margin = '2px 0 0';
        avatar.style.flexShrink = '0';
        avatar.onmousedown = e => e.preventDefault();
        avatar.onclick = () => ProfileInfo(playerObjectId);
        const divM = document.createElement('div');
        divM.className='brc-column';
        divM.style.display = 'flex';
        divM.style.flexDirection = 'column';
        divM.style.justifyContent = 'center';
        divM.style.wordBreak = 'auto-phrase';
        divM.style.flex = '1 1 0';
        divM.style.minWidth = '0';
        divM.style.width = '0';
        /*
          Official Android behavior:
          - waiting / registration chat can show nickname decorations;
          - once the game itself is active, nickname decorations disappear
            from chat and only VIP stays next to the nickname.
        */
        const userDecorations =
          this.isGame
            ? {}
            : (
                (
                  user?.dcrs &&
                  typeof user.dcrs === 'object'
                )
                  ? user.dcrs
                  : (
                      username === this.viewerUsername()
                        ? this.roomOwnDecorations
                        : {}
                    )
              );

        applyPhotoBorder(
          avatar,
          userDecorations,
          3
        );

        const nick = document.createElement('div');
        nick.className='brc-nick';
        nick.style.display = 'flex';
        nick.style.alignItems = 'center';
        nick.style.gap = '5px';
        nick.style.width = 'fit-content';
        nick.style.maxWidth = '100%';
        nick.style.minHeight = '18px';
        nick.style.position = 'relative';
        nick.style.zIndex = '0';
        nick.style.isolation = 'isolate';

        const visibleIndex = this.playersData[playerObjectId]?.index;
        if(this.isGame && App.settings.data.game.showIndexPlChat && typeof visibleIndex === 'number' && Number.isInteger(visibleIndex)){
          const e = createElement('span', {
            text: (visibleIndex + 1) + ' ',
            css: {
              color: 'var(--brc-index-color,#ab1457)',
              fontWeight: 'bold',
              flexShrink: '0'
            }
          });
          nick.appendChild(e);
        }

        const nickWrap = document.createElement('span');
        nickWrap.className='brc-nick-wrap';
        nickWrap.style.display = 'inline-flex';
        nickWrap.style.alignItems = 'center';
        nickWrap.style.maxWidth = '100%';
        nickWrap.style.minWidth = '0';

        const nickText = document.createElement('span');
        nickText.textContent = username;
        nickText.className='brc-nick-text';nickText.style.fontSize=this.isGame?'14px':'13px';
        nickText.style.fontWeight = '700';
        nickText.style.lineHeight = '1.25';
        nickText.style.whiteSpace = 'nowrap';
        nickText.style.overflow = 'hidden';
        nickText.style.textOverflow = 'ellipsis';
        nickText.style.color =
          type == 17
            ? '#4B4483'
            : type == 12
              ? '#545454'
              : 'black';

        nickWrap.appendChild(nickText);
        nick.appendChild(nickWrap);

        renderUsernameDecorations(
          nickWrap,
          nickText,
          userDecorations,
          {
            backgroundPadding: '2px 6px',
            animationPadding: isMobile() ? '2px 12px' : '3px 14px',
            animationMinHeight: isMobile() ? '24px' : '26px',
            animationMinWidth: 'min(125px, 100%)',
            borderRadius: '6px'
          }
        );

        applyNeutralAnimationContrast(nickWrap, userDecorations);
        if(!userDecorations?.['3']?.['1']&&!userDecorations?.['1']?.['1']&&!userDecorations?.['0'])
          nickText.style.color='var(--brc-nick-color,'+(nickText.style.color||'#111')+')';

        const vipVariant =
          String(
            user?.[PacketDataKeys.VIP] ??
            ''
          ).trim();

        if(
          vipVariant &&
          vipVariant !== '0' &&
          vipVariant !== 'null' &&
          vipVariant !== 'undefined'
        ) {
          const vip = document.createElement('span');
          vip.textContent =
            vipVariant === '1'
              ? '👑'
              : vipVariant;
          vip.style.fontSize = '18px';
          vip.style.flexShrink = '0';
          nick.appendChild(vip);
        }

        if(
          username == this.viewerUsername() &&
          App.settings.data.hideUsername
        ) {
          nick.style.filter = 'blur(5px)';
        }

        keepChatInputFocus(nick, this.input);
        nick.onclick = () =>
          this.addNickToInput(username);
        const msg = document.createElement('span');
        let cleanText = noXSS(msgText);
        if(this.viewerUsername()&&msgText.includes(`[${this.viewerUsername()}]`))
          cleanText = cleanText.replaceAll(`${this.viewerUsername()}`, `<span style="${App.settings.data.hideUsername ? 'filter: blur(5px)' : 'color: var(--brc-mention-color,#ab1457); font-weight: bold'}">${this.viewerUsername()}</span>`);
        processEmojis(msg, cleanText);
        msg.style.color = color;
        msg.style.fontSize = '16px';
        msg.style.fontWeight = '400';
        msg.style.lineHeight = '1.25';
        msg.style.marginTop = '1px';
        msg.style.userSelect = 'text';

        applyMessageStyleBackground(
          msg,
          messageStyle
        );

        msg.dataset.chatIndex = String(index);
          this.finishRoomBubble(msg,messageStyle,m,color,dead,lastWord);
        div.appendChild(this.roomChatAvatarWithPhase(avatar,speechPhase));
        div.appendChild(divM);
        divM.appendChild(nick);
        divM.appendChild(msg);
        target.appendChild(div);
        this.lastMessage = {
          username, phase: speechPhase,
          divM
        };
      }
    } else {
      const div = document.createElement('div');
      const username = user?.[PacketDataKeys.USERNAME];
      let msg = text, color = 'black', xssAllowed = false,
        nickElement = `<span style="${username == this.viewerUsername() && App.settings.data.hideUsername ? 'filter: blur(5px)' : ''}">${username}</span>`,
        nick1Element = text && text.split('#').length > 1 ? `<span style="${text.split('#')[0] == this.viewerUsername() && App.settings.data.hideUsername ? 'filter: blur(5px)' : ''}">${text.split('#')[0]}</span>` : '',
        nick2Element = text && text.split('#').length > 1 ? `<span style="${text.split('#')[2] == this.viewerUsername() && App.settings.data.hideUsername ? 'filter: blur(5px)' : ''}">${text.split('#')[2]}</span>` : '',
        nick3Element = m[PacketDataKeys.USERNAME] ? `<span style="${m[PacketDataKeys.USERNAME]["0"][PacketDataKeys.USERNAME] == this.viewerUsername() && App.settings.data.hideUsername ? 'filter: blur(5px)' : ''}">${m[PacketDataKeys.USERNAME]["0"][PacketDataKeys.USERNAME]}</span>` : '';
      if(type == 2) { msg = `Игрок ${nickElement} вошёл`; color = '#186400'; xssAllowed = true }
      else if(type == 3) { msg = `Игрок ${nickElement} вышел`; color = '#940000'; xssAllowed = true }
      else if(type == 4) { msg = `Игра началась` }
      else if(type == 6) { msg = `Наступила ночь [МАФИЯ в чате]`; color = '#113B81' }
      else if(type == 7) { msg = `[МАФИЯ выбирает жертву]`; color = '#113B81' }
      else if(type == 8) { msg = `Наступил день [Все общаются в чате]`; color = '#C46509' }
      else if(type == 9) { msg = `[Все голосуют] Выберите игрока, которого хотите казнить`; color = '#C46509' }
      else if(type == 13) { msg = `Игрок [${nickElement}] УБИТ!`; color = '#940000'; xssAllowed = true }
      else if(type == 15) { msg = `ВСЕ остались живы. Никого не удалось убить!`; color = '#186400' }
      else if(type == 16) { msg = `Игра окончена! МИРНЫЕ ЖИТЕЛИ победили!`; color = '#186400' }
      else if(type == 17) { msg = `Игра окончена! МАФИЯ победила!`; color = '#186400' }
      else if(type == 20) { msg = `СРОЧНАЯ НОВОСТЬ!\nЖурналист провел расследование и как оказалось игроки [${nick1Element}] и [${nick2Element}] играют в одной команде`; color = '#940000'; xssAllowed = true }
      else if(type == 21) { msg = `СРОЧНАЯ НОВОСТЬ!\nЖурналист провел расследование и как оказалось игроки [${nick1Element}] и [${nick2Element}] играют в разных командах`; color = '#940000'; xssAllowed = true }
      else if(type == 22) { msg = `ничья` }
      else if(type == 24) {
        // console.log(this.kicks);
        // console.log(typeof this.kicks[m[PacketDataKeys.USERNAME]["0"][PacketDataKeys.PLAYER_OBJECT_ID]] == 'number');
        msg = `[${nickElement}] начал голосование, чтобы выгнать игрока [${nick3Element}] из комнаты\n`;
        xssAllowed = true;
        color = '#113B81';
      }
      else if(type == 25) { msg = `Завершилось голосование. Выгнать игрока?\nРезультат голосования:\nДа: ${text.split('|')[0]} | Нет: ${text.split('|')[1]}`; color = '#113B81' }
      div.innerHTML = (xssAllowed ? msg : noXSS(msg)).replaceAll(`\n`,'<br/>');
      div.dataset.chatIndex = String(index);
      div.className='brc-system';
      div.dataset.tone=this.roomChatTone(color);
      div.dataset.event=String(type);
      div.style.color = 'var(--brc-system-ink,'+color+')';
      div.style.userSelect = 'text';
      div.style.margin = '3px'
      target.appendChild(div);
      this.lastMessage = {};

      // && typeof this.kicks[m[PacketDataKeys.USERNAME]["0"][PacketDataKeys.PLAYER_OBJECT_ID]] == 'number'
      if(type == 24 && m[PacketDataKeys.USERNAME] && index === this.kickIndex) {
        const t = this.kickSeconds;
        const timer = document.createElement('p');
        timer.style.margin = '5px';
        timer.textContent = `${t}`;
        div.appendChild(timer);
        const btnYes = document.createElement('button');
        btnYes.textContent = `Выгнать`;
        btnYes.onclick = () => {
          if (this.kickIndex !== index || this.kickVoted || !this.tableReady() || !App.server.send(PacketDataKeys.KICK_USER_VOTE, {
            [PacketDataKeys.ROOM_OBJECT_ID]: this.roomObjectId,
            [PacketDataKeys.VOTE]: true
          })) return;
          this.kickVoted = true;
          btnYes.disabled = true;
          btnNo.disabled = true;
        }
        div.appendChild(btnYes);
        const btnNo = document.createElement('button');
        btnNo.textContent = `Не выгонять`;
        btnNo.onclick = () => {
          if (this.kickIndex !== index || this.kickVoted || !this.tableReady() || !App.server.send(PacketDataKeys.KICK_USER_VOTE, {
            [PacketDataKeys.ROOM_OBJECT_ID]: this.roomObjectId,
            [PacketDataKeys.VOTE]: false
          })) return;
          this.kickVoted = true;
          btnYes.disabled = true;
          btnNo.disabled = true;
        }
        div.appendChild(btnNo);

        btnYes.disabled = btnNo.disabled = index !== this.kickIndex || this.kickVoted;
        if (index === this.kickIndex) this.kickTimer = timer;
      }

      if(type == 2 || type == 3){
        if(this.joinLeaveMessages[username])
          this.joinLeaveMessages[username].remove();
        this.joinLeaveMessages[username] = div;
      }
    }
  }

  addNickToInput(username: string){

    if(this.input.value.includes(`[${username}]`)) {
      const posStart = this.input.value.indexOf(`[${username}]`);
      const posEnd = this.input.value.lastIndexOf(`[${username}]`);
      if(posEnd == 0){
        this.input.value = this.input.value.replace(`[${username}] `, '');
      } else {
        if(this.input.value.substring(0, posStart).endsWith(' '))
          this.input.value = this.input.value.replace(` [${username}] `, '');
        else
          this.input.value = this.input.value.replace(`[${username}]`, '');
      }
    } else {
      if(['',' '].includes(this.input.value.substring((this.input.selectionStart??1)-1)))
        insertAtCaret(this.input, `[${username}] `, false);
      else
        insertAtCaret(this.input, ` [${username}] `, false);
    }

    this.input.dispatchEvent(
      new Event('input', { bubbles: true })
    );
  }

  sendMessage(message: string, options: { messageStyle?: MessageStyle, messageSticker?: boolean } = {}){
    if (!this.tableReady()) return false;
    if(this.isHistory)return;
    if(message.startsWith(App.settings.data.game.barmanEffect)){
      const symbols = "?!&@#%^~<>*";
      message = Array.from({ length: [...message].length-1 }, () => symbols[Math.random() * symbols.length | 0]).join("");
    }

    if(CommandManager.executeCommand(message)) return true;

    return App.server.send(PacketDataKeys.ROOM_MESSAGE_CREATE, {
      [PacketDataKeys.MESSAGE]: {
        [PacketDataKeys.MESSAGE_STYLE]: options.messageStyle ?? 0,
        [PacketDataKeys.MESSAGE_STICKER]: options.messageSticker ?? false,
        [PacketDataKeys.TEXT]: message
      },
      [PacketDataKeys.ROOM_OBJECT_ID]: this.roomObjectId,
      [PacketDataKeys.ROOM_MODEL_TYPE]: this.modelType
    });

  }

  private async openInviteFriends(){
    const inviteSocket = App.server.webSocket;
    const currentInvite = () => this.currentLoad(inviteSocket) && this.inviteFriendsOverlay === overlay;
    if(
  !this.shouldShowInviteFriendsButton()
) {
  return;
}

    this.inviteFriendsOverlay?.remove();

    const overlay =
      document.createElement('div');

    this.inviteFriendsOverlay =
      overlay;

    overlay.style.position = 'absolute';
    overlay.style.inset = '0';
    overlay.style.zIndex = '12000';
    overlay.style.display = 'flex';
    overlay.style.alignItems = 'center';
    overlay.style.justifyContent = 'center';
    overlay.style.padding = '14px';
    overlay.style.boxSizing = 'border-box';
    overlay.style.background =
      'rgba(0,0,0,.58)';

    const card =
      document.createElement('div');

    card.style.width =
      isMobile()
        ? '94%'
        : '390px';

    card.style.maxWidth = '410px';
    card.style.maxHeight = '78%';
    card.style.display = 'flex';
    card.style.flexDirection = 'column';
    card.style.overflow = 'hidden';
    card.style.background = '#d8d1cd';
    card.style.border =
      '2px solid var(--bafia-header-border,#d93d47)';
    card.style.borderRadius = '14px';
    card.style.boxShadow =
      '0 16px 45px rgba(0,0,0,.34)';

    overlay.appendChild(card);

    const header =
      document.createElement('div');

    header.style.height = '58px';
    header.style.minHeight = '58px';
    header.style.display = 'flex';
    header.style.alignItems = 'center';
    header.style.justifyContent = 'center';
    header.style.position = 'relative';
    header.classList.add("bfa-panel-title");
    header.style.background = '#d93d47';
    header.style.color = 'white';
    header.style.fontSize =
      isMobile() ? '23px' : '25px';
    header.style.fontWeight = '700';
    header.textContent = 'ДРУЗЬЯ';

    card.appendChild(header);

    const close =
      document.createElement('button');

    close.type = 'button';
    close.textContent = '×';
    close.setAttribute(
      'aria-label',
      'Закрыть'
    );

    close.style.position = 'absolute';
    close.style.right = '9px';
    close.style.top = '8px';
    close.style.width = '42px';
    close.style.height = '42px';
    close.style.padding = '0';
    close.style.border =
      '1px solid rgba(90,0,0,.55)';
    close.style.borderRadius = '10px';
    close.style.background =
      'rgba(255,255,255,.08)';
    close.style.color = 'white';
    close.style.fontSize = '32px';
    close.style.lineHeight = '36px';

    header.appendChild(close);

    const body =
      document.createElement('div');

    body.style.overflowY = 'auto';
    body.style.overflowX = 'hidden';
    body.style.padding = '12px';
    body.style.boxSizing = 'border-box';
    body.style.setProperty(
      '-webkit-overflow-scrolling',
      'touch'
    );

    card.appendChild(body);

    const loading =
      document.createElement('div');

    loading.textContent =
      'Загружаем друзей…';
    loading.style.padding = '24px 8px';
    loading.style.textAlign = 'center';
    loading.style.color = '#514945';

    body.appendChild(loading);

    const destroy = () => {
      if(
        this.inviteFriendsOverlay ===
        overlay
      ) {
        this.inviteFriendsOverlay =
          undefined;
      }

      overlay.remove();
    };

    close.onclick = destroy;

    overlay.onclick = event => {
      if(event.target === overlay)
        destroy();
    };

    this.element.appendChild(overlay);

    const extractFriends = (
      packet: any
    ): any[] | null => {
      if(!packet)
        return null;

      const direct =
        packet[
          PacketDataKeys.FRIENDS_IN_INVITE_LIST
        ];

      if(Array.isArray(direct))
        return direct;

      if(
        direct &&
        Array.isArray(
          direct[
            PacketDataKeys.FRIENDS_IN_INVITE_LIST
          ]
        )
      ) {
        return direct[
          PacketDataKeys.FRIENDS_IN_INVITE_LIST
        ];
      }

      const friendship =
        packet[
          PacketDataKeys.FRIENDSHIP_LIST
        ];

      if(Array.isArray(friendship))
        return friendship;

      if(
        friendship &&
        Array.isArray(
          friendship[
            PacketDataKeys.FRIENDSHIP_LIST
          ]
        )
      ) {
        return friendship[
          PacketDataKeys.FRIENDSHIP_LIST
        ];
      }

      if(
        Array.isArray(
          packet[PacketDataKeys.USERS]
        )
      ) {
        return packet[
          PacketDataKeys.USERS
        ];
      }

      return null;
    };

    let invitePacket: any = null;

    try {
      App.server.send(
        PacketDataKeys.GET_FRIENDS_IN_INVITE_LIST,
        {
          [PacketDataKeys.USER_OBJECT_ID]:
            App.user.objectId,
          [PacketDataKeys.TOKEN]:
            App.user.token,
          [PacketDataKeys.ROOM_OBJECT_ID]:
            this.roomObjectId,
          [PacketDataKeys.ROOM_MODEL_TYPE]:
            this.modelType
        }
      );

      invitePacket =
        await this.readPacket(
          [
            PacketDataKeys.FRIENDS_IN_INVITE_LIST,
            PacketDataKeys.GET_FRIENDS_IN_INVITE_LIST
          ],
          1700
        );
    } catch {}

    if (!currentInvite()) return;
    let friendRows =
      extractFriends(invitePacket);

    /*
      Older server builds may expose the normal friendship list but not the
      dedicated invite-list response. Reuse the already working Friends
      protocol as a harmless fallback.
    */
    if(friendRows === null) {
      try {
        App.server.send(
          PacketDataKeys.ADD_CLIENT_TO_FRIENDSHIP_LIST,
          {
            [PacketDataKeys.USER_OBJECT_ID]:
              App.user.objectId,
            [PacketDataKeys.TOKEN]:
              App.user.token
          }
        );

        if (!currentInvite()) return;
        const fallback =
          await this.readPacket(
            PacketDataKeys.FRIENDSHIP_LIST,
            1700
          );

        friendRows =
          extractFriends(fallback);
      } catch {}
    }

    if(
      this.inviteFriendsOverlay !==
      overlay
    ) {
      return;
    }

    body.innerHTML = '';

    const rows =
      Array.isArray(friendRows)
        ? friendRows
        : [];

    if(rows.length === 0) {
      const empty =
        document.createElement('div');

      empty.textContent =
        'Список друзей пуст';
      empty.style.padding = '28px 8px';
      empty.style.textAlign = 'center';
      empty.style.fontSize = '16px';
      empty.style.color = '#514945';

      body.appendChild(empty);
      return;
    }

    const normalized =
      rows
        .map((entry: any) => {
          const user =
            entry?.[PacketDataKeys.FRIEND] ??
            entry?.[PacketDataKeys.USER] ??
            entry ??
            {};

          const playerObjectId =
            user?.[PacketDataKeys.PLAYER_OBJECT_ID] ??
            entry?.[PacketDataKeys.PLAYER_OBJECT_ID] ??
            '';

          const username =
            user?.[PacketDataKeys.USERNAME] ??
            entry?.[PacketDataKeys.USERNAME] ??
            'Без имени';

          const online =
            Boolean(
              user?.[PacketDataKeys.IS_ONLINE] ??
              entry?.[PacketDataKeys.IS_ONLINE]
            );

          const invited =
            Boolean(
              entry?.[PacketDataKeys.FRIEND_IS_INVITED] ??
              entry?.[PacketDataKeys.IS_INVITED]
            );

          return {
            entry,
            user,
            playerObjectId:
              String(playerObjectId || ''),
            username:
              String(username || 'Без имени'),
            online,
            invited
          };
        })
        .filter(friend =>
          friend.playerObjectId
        )
        .sort((a, b) =>
          Number(b.online) -
          Number(a.online)
        );

    for(const friend of normalized) {
      const row =
        document.createElement('div');

      row.style.minHeight = '62px';
      row.style.display = 'grid';
      row.style.gridTemplateColumns =
        '50px minmax(0,1fr) auto';
      row.style.alignItems = 'center';
      row.style.gap = '8px';
      row.style.marginBottom = '7px';
      row.style.padding = '6px 8px';
      row.style.boxSizing = 'border-box';
      row.style.background =
        'rgba(246,242,239,.68)';
      row.style.border =
        '1px solid rgba(105,88,80,.13)';
      row.style.borderRadius = '11px';
      row.style.cursor = 'pointer';

      const avatarWrap =
        document.createElement('div');

      avatarWrap.style.position =
        'relative';
      avatarWrap.style.width = '48px';
      avatarWrap.style.height = '48px';

      const avatar =
        document.createElement('img');

      avatar.width = 48;
      avatar.height = 48;
      avatar.style.width = '48px';
      avatar.style.height = '48px';
      avatar.style.objectFit = 'cover';
      avatar.style.borderRadius = '50%';
      avatar.style.background = '#aaa';
      avatar.onmousedown =
        event => event.preventDefault();

      avatarWrap.appendChild(avatar);

      const onlineDot =
        document.createElement('span');

      onlineDot.style.position =
        'absolute';
      onlineDot.style.left = '-1px';
      onlineDot.style.top = '-1px';
      onlineDot.style.width = '12px';
      onlineDot.style.height = '12px';
      onlineDot.style.border =
        '2px solid #eee8e4';
      onlineDot.style.borderRadius =
        '50%';
      onlineDot.style.background =
        friend.online
          ? '#67d52f'
          : '#919191';

      avatarWrap.appendChild(onlineDot);

      row.appendChild(avatarWrap);

      getDefaultAvatar()
        .then(src => {
          if(!avatar.src)
            avatar.src = src;
        })
        .catch(() => {});

      getAvatarImg(friend.user)
        .then(src => {
          if(src)
            avatar.src = src;
        })
        .catch(() => {});

      const decorations =
        friend.user?.[
          PacketDataKeys.DECORATIONS
        ] ??
        friend.entry?.[
          PacketDataKeys.DECORATIONS
        ] ??
        {};

      applyPhotoBorder(
        avatar,
        decorations
      );

      const nameArea =
        document.createElement('div');

      nameArea.style.minWidth = '0';
      nameArea.style.display = 'flex';
      nameArea.style.flexDirection =
        'column';
      nameArea.style.alignItems =
        'flex-start';

      const nameRow =
        document.createElement('div');

      nameRow.style.display = 'flex';
      nameRow.style.alignItems = 'center';
      nameRow.style.maxWidth = '100%';
      nameRow.style.minWidth = '0';

      const username =
        document.createElement('span');

      username.textContent =
        friend.username;
      username.style.fontSize = '17px';
      username.style.fontWeight = '700';
      username.style.maxWidth = '100%';
      username.style.whiteSpace =
        'nowrap';
      username.style.overflow = 'hidden';
      username.style.textOverflow =
        'ellipsis';

      const usernameWrap =
        document.createElement('span');

      usernameWrap.style.display =
        'inline-flex';
      usernameWrap.style.alignItems =
        'center';
      usernameWrap.style.maxWidth =
        '100%';
      usernameWrap.style.minWidth =
        '0';

      usernameWrap.appendChild(
        username
      );

      renderUsernameDecorations(
        usernameWrap,
        username,
        decorations,
        {
          backgroundPadding:
            '2px 7px',
          animationPadding:
            '2px 9px',
          animationMinHeight:
            '34px',
          animationMinWidth:
            '104px',
          borderRadius:
            '9px'
        }
      );

      nameRow.appendChild(
        usernameWrap
      );

      const vip =
        friend.user?.[
          PacketDataKeys.VIP
        ];

      if(vip) {
        const vipBadge =
          document.createElement('span');

        vipBadge.textContent =
          String(vip) === '1'
            ? '👑'
            : String(vip);

        vipBadge.style.marginLeft = '5px';
        vipBadge.style.flexShrink = '0';
        nameRow.appendChild(vipBadge);
      }

      nameArea.appendChild(nameRow);

      const status =
        document.createElement('span');

      status.textContent =
        friend.online
          ? 'В сети'
          : 'Не в сети';
      status.style.marginTop = '2px';
      status.style.fontSize = '12px';
      status.style.color =
        friend.online
          ? '#2c7a26'
          : '#69615d';

      nameArea.appendChild(status);
      row.appendChild(nameArea);

      const invite =
        document.createElement('button');

      invite.type = 'button';
      invite.style.minWidth =
        isMobile() ? '108px' : '116px';
      invite.style.height = '42px';
      invite.style.padding = '0 10px';
      invite.style.border =
        '1px solid #9b2027';
      invite.style.borderRadius = '9px';
      invite.style.fontSize =
        isMobile() ? '14px' : '15px';
      invite.style.fontWeight = '700';
      invite.style.whiteSpace = 'nowrap';
      invite.style.color = 'white';

      const setInvited = (
        invited: boolean
      ) => {
        invite.disabled = invited;
        invite.textContent =
          invited
            ? '✓ Отправлено'
            : '👥＋ Пригласить';

        invite.classList.toggle("bfa-primary", !invited);
        invite.style.background =
          invited
            ? '#8d8581'
            : '#d93d47';

        invite.style.opacity =
          invited ? '.82' : '1';
      };

      setInvited(friend.invited);

      invite.onclick = async event => {
        event.preventDefault();
        event.stopPropagation();

        if(invite.disabled)
          return;

        if(!currentUserHasVip()) {
          MessageBox(
            'Чтобы приглашать друзей в комнату, нужен VIP статус.'
          );
          return;
        }

        invite.disabled = true;
        invite.textContent =
          'Отправка…';

        App.server.send(
          PacketDataKeys.SEND_FRIEND_INVITE_TO_ROOM,
          {
            /*
              Keep the same auth shape used by other user-scoped requests.
              Some server builds ignore sfitr without explicit sender auth.
            */
            [PacketDataKeys.USER_OBJECT_ID]:
              App.user.objectId,
            [PacketDataKeys.TOKEN]:
              App.user.token,

            /*
              GET_FRIENDS_IN_INVITE_LIST gives us `puo` for each friend.
              That means sfitr must address the target by PLAYER_OBJECT_ID
              (`puo`), not by FRIEND_USER_OBJECT_ID (`f`).
            */
            [PacketDataKeys.PLAYER_OBJECT_ID]:
              friend.playerObjectId,
            [PacketDataKeys.ROOM_OBJECT_ID]:
              this.roomObjectId,
            [PacketDataKeys.ROOM_MODEL_TYPE]:
              this.modelType
          }
        );

        let answer: any = null;

        try {
          answer =
            await this.readPacket(
              [
                PacketDataKeys.USER_IS_NOT_VIP_TO_INVITE_FRIENDS_IN_ROOM,
                PacketDataKeys.FRIEND_IS_INVITED,
                PacketDataKeys.SEND_FRIEND_INVITE_TO_ROOM
              ],
              1500
            );
        } catch {}

        if (!currentInvite()) return;
        if(
          answer?.[PacketDataKeys.TYPE] ===
          PacketDataKeys.USER_IS_NOT_VIP_TO_INVITE_FRIENDS_IN_ROOM
        ) {
          invite.disabled = false;
          setInvited(false);

          MessageBox(
            'Чтобы приглашать друзей в комнату, нужен VIP статус.'
          );

          return;
        }

        /*
          The server does not necessarily ACK sfitr directly.
          Verify the mutation through the same invite-list endpoint we already
          know works: after a successful invite that friend's `iinvtd` flag
          should become truthy.
        */
        let confirmedInvited = false;

        for(const delay of [300, 700]) {
          await new Promise(
            resolve => setTimeout(resolve, delay)
          );
          if (!currentInvite()) return;

          try {
            App.server.send(
              PacketDataKeys.GET_FRIENDS_IN_INVITE_LIST,
              {
                [PacketDataKeys.USER_OBJECT_ID]:
                  App.user.objectId,
                [PacketDataKeys.TOKEN]:
                  App.user.token,
                [PacketDataKeys.ROOM_OBJECT_ID]:
                  this.roomObjectId,
                [PacketDataKeys.ROOM_MODEL_TYPE]:
                  this.modelType
              }
            );

            const checkPacket =
              await this.readPacket(
                [
                  PacketDataKeys.FRIENDS_IN_INVITE_LIST,
                  PacketDataKeys.GET_FRIENDS_IN_INVITE_LIST
                ],
                1200
              );

            if (!currentInvite()) return;
            const checkRows =
              extractFriends(checkPacket) ?? [];

            const target =
              checkRows.find((entry: any) => {
                const user =
                  entry?.[PacketDataKeys.FRIEND] ??
                  entry?.[PacketDataKeys.USER] ??
                  entry ??
                  {};

                const puo =
                  user?.[PacketDataKeys.PLAYER_OBJECT_ID] ??
                  entry?.[PacketDataKeys.PLAYER_OBJECT_ID];

                return String(puo ?? '') ===
                  friend.playerObjectId;
              });

            const invitedRaw =
              target?.[PacketDataKeys.IS_INVITED] ??
              target?.[PacketDataKeys.FRIEND_IS_INVITED];

            confirmedInvited =
              invitedRaw === true ||
              invitedRaw === 1 ||
              invitedRaw === '1' ||
              String(invitedRaw ?? '')
                .toLowerCase() === 'true';

            if(confirmedInvited)
              break;
          } catch {}
        }

        if(confirmedInvited) {
          setInvited(true);
        } else {
          invite.disabled = false;
          setInvited(false);

          MessageBox(
            'Сервер не подтвердил приглашение. Нажатие отправлено, но флаг приглашения у друга не изменился.'
          );
        }
      };

      row.appendChild(invite);

      row.onclick = () => {
        ProfileInfo(
          friend.playerObjectId
        );
      };

      body.appendChild(row);
    }
  }

  // Only the official per-game reward packet supplies earned amounts. Never
  // subtract account balances or infer rewards from a win/loss message.
  private captureEndGamePacket(packet: any) {
    const team = packet.t;
    if (team === 0 || team === 1 || team === 2) {
      this.endGameResult = team === 0 ? 'draw' : team === 1 ? 'peaceful' : 'mafia';
      this.endGameWinnerFromPacket = true;
    }
    const amount = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) ? value : undefined;
    const rewards = this.endGameRewards;
    rewards.experience ??= amount(packet.ex);
    rewards.silver ??= amount(packet.scns);
    rewards.rating ??= amount(packet.mmscr);
    const item = packet.rwdi;
    const decoration = packet.rwdd;
    const validItem = (value: any) => value && typeof value.bio === 'string' && value.bio.trim() !== '';
    const isMap = (value: unknown) => !!value && typeof value === 'object' && !Array.isArray(value);
    if (validItem(item) && isMap(item.itmps) && (item.itmt === 0 || item.itmt === '0' || item.itmt === 'Vip')) rewards.item ??= 'VIP';
    const decorationLabels = ['Анимация никнейма','Фон никнейма','Тень никнейма','Цвет никнейма','Анимация профиля','Цвет профиля','Фон профиля','Анимированная рамка','Рамка фотографии'];
    const decorationNames = ['UsernameAnimation','UsernameBackground','UsernameShadow','UsernameText','ProfileAnimation','ProfileMainColor','ProfileBackground','PhotoBorderAnimation','PhotoBorder'];
    if (validItem(decoration) && isMap(decoration.dp)) {
      const index = typeof decoration.dt === 'number' ? decoration.dt : typeof decoration.dt === 'string' && /^[0-8]$/.test(decoration.dt) ? Number(decoration.dt) : decorationNames.indexOf(decoration.dt);
      if (Number.isInteger(index) && index >= 0 && index < decorationLabels.length) rewards.decoration ??= decorationLabels[index];
    }
  }

  private resetEndGameResult() {
    this.endGameCard?.box.destroy();
    this.endGameCard = undefined;
    this.endGameResult = null;
    this.endGameResultNotified = false;
    this.endGameWinnerFromPacket = false;
    this.endGameRewards = {};
    this.removeTimeout('bafia-result-check');
    this.removeTimeout('bafia-result-recheck');
  }

  private rememberCreatedRoom() {
    const account = App.user.objectId;
    if (!account || this.options.creationAccountId !== account || !this.roomObjectId || this.modelType !== 0) return;
    this.options.creationAccountId = undefined;
    Room.createdRooms.set(String(this.roomObjectId), String(account));
    if (Room.createdRooms.size > 32) Room.createdRooms.delete(Room.createdRooms.keys().next().value!);
  }

  private isEndGameParticipant() {
    const id = this.viewerPlayerId();
    return !this.isHistory && !!id && this.confirmedViewer === id;
  }

  private canCreateNextRoom() {
    const account = App.user.objectId;
    return this.status === 4 && !this.isHistory && !this.options.isMM && this.modelType === 0 &&
      this.isEndGameParticipant() && !!account && !!this.roomObjectId &&
      Room.createdRooms.get(String(this.roomObjectId)) === String(account);
  }

  private showEndGameResultIfReady() {
    if (this.lifecycleClosed || App.screen !== this || !this.isInitialized || this.isHistory || this.status !== 4 || !this.endGameResult) return;

    const participant = this.isEndGameParticipant();
    const myRole = this.me()?.role;
    const draw = this.endGameResult === 'draw';
    if (!participant) {this.endGameCard?.create.remove();return;}
    if (!draw && (typeof myRole !== 'number' || !Number.isInteger(myRole) || myRole < 1 || myRole > 11)) return;

    const mafiaWon = this.endGameResult === 'mafia';
    const outcome = draw ? 'draw' : isMafia(myRole!) === mafiaWon ? 'win' : 'loss';
    if (!this.endGameCard && this.endGameResultNotified) return;
    if (!this.endGameCard) {
      this.input?.blur();
      this.emojiPanel?.style.setProperty('display', 'none');
      this.closeMessageStylePicker?.();
      const box = new Box({title: 'Итоги партии', width: 340, height: 300});
      box.element.classList.add('bafia-game-result');
      box.element.id = 'bafia-match-result';
      box.element.setAttribute('role','dialog');
      box.element.setAttribute('aria-modal','true');
      box.element.setAttribute('aria-label','Итоги партии');
      box.element.style.width = 'min(340px, calc(100% - 20px))';
      box.element.style.height = 'auto';
      box.element.style.maxHeight = 'calc(100% - 18px)';
      box.element.style.overflowY = 'auto';
      box.element.style.borderRadius = '12px';
      box.element.style.boxShadow = '0 8px 30px #28171c66';
      box.content.style.height = 'auto';
      box.content.style.background = '#e9e1da';
      box.content.style.borderRadius = '9px';
      const style = document.createElement('style');
      style.textContent = `
.bafia-game-result{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif;box-sizing:border-box;scrollbar-width:thin}
.bafia-game-result .bgr-content{--bgr-tone:#326c4b;--bgr-soft:#dce8d9;--bgr-line:#b6cbb3;display:grid;gap:10px;padding:14px 12px 12px;box-sizing:border-box;color:#382d2d;text-align:center}
.bafia-game-result .bgr-content[data-outcome="loss"]{--bgr-tone:#943c46;--bgr-soft:#efdadb;--bgr-line:#d6acb0}
.bafia-game-result .bgr-content[data-outcome="draw"]{--bgr-tone:#7b602f;--bgr-soft:#eee2ca;--bgr-line:#d8c39a}
.bafia-game-result .bgr-head{display:grid;justify-items:center;gap:4px;padding:2px 0 4px}
.bafia-game-result .bgr-emblem{display:grid;place-items:center;width:62px;height:62px;border-radius:18px;box-sizing:border-box;border:1px solid var(--bgr-line);color:var(--bgr-tone);background:var(--bgr-soft);box-shadow:inset 0 0 0 4px #ffffff44}
.bafia-game-result .bgr-emblem svg{width:34px;height:34px;display:block}
.bafia-game-result .bgr-title{font-size:25px;line-height:1.12;font-weight:780;color:var(--bgr-tone);margin:4px 0 0}
.bafia-game-result .bgr-sub{font-size:14px;line-height:1.3;color:#665354;margin:0;overflow-wrap:anywhere}
.bafia-game-result .bgr-rewards{display:grid;gap:7px}
.bafia-game-result .bgr-caption{text-align:left;font-size:12px;letter-spacing:.025em;font-weight:750;color:#685253;margin:0}
.bafia-game-result .bgr-metrics{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}
.bafia-game-result .bgr-metric{display:grid;gap:4px;align-content:center;min-height:59px;padding:7px 8px;box-sizing:border-box;border:1px solid #d4c4bb;border-radius:9px;background:#f3ede7;min-width:0}
.bafia-game-result .bgr-metric[data-wide=true]{grid-column:1/-1;grid-template-columns:1fr 1fr;align-items:center;min-height:45px;text-align:left}
.bafia-game-result .bgr-metric[data-wide=true] strong{text-align:right}
.bafia-game-result .bgr-metric span{font-size:12px;line-height:1.1;color:#715d58;font-weight:650}
.bafia-game-result .bgr-metric strong{font-size:21px;line-height:1.12;color:#392d2d;font-weight:760;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.bafia-game-result .bgr-metric[data-sign="1"] strong{color:#326c4b}
.bafia-game-result .bgr-metric[data-sign="-1"] strong{color:#943c46}
.bafia-game-result .bgr-metric[data-sign="missing"] strong{color:#897671}
.bafia-game-result .bgr-item{display:flex;align-items:center;gap:9px;padding:8px 10px;background:#eee3d1;border:1px solid #d7c6a5;border-radius:9px;text-align:left;min-width:0}
.bafia-game-result .bgr-item svg{width:23px;height:23px;color:#78602f;flex:none}
.bafia-game-result .bgr-item strong,.bafia-game-result .bgr-item small{display:block;line-height:1.2;overflow-wrap:anywhere}
.bafia-game-result .bgr-item strong{font-size:14px;color:#624a27}
.bafia-game-result .bgr-item small{font-size:11px;color:#806d50;margin-top:2px}
.bafia-game-result .bgr-note{font-size:11px;line-height:1.25;color:#76625e;text-align:left;margin:0}
.bafia-game-result .bgr-actions{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:7px}
#bafia-match-result .bgr-actions button{height:auto;min-height:45px;width:100%;min-width:0;margin:0;padding:8px 5px;box-sizing:border-box;border:1px solid #bfa9a0;border-radius:9px;background:#e4d9d2;color:#633842;font:700 14px/1.2 -apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif;box-shadow:none;white-space:normal;touch-action:manipulation;cursor:pointer}
#bafia-match-result .bgr-actions button:is(.bgr-create,:only-child){background:linear-gradient(135deg,#c04750,#a52b3a);border-color:#9e303c;color:#fff6ef;box-shadow:0 1px 3px #341b2333}
#bafia-match-result .bgr-actions button:enabled:is(:hover,:active){background:#d7c4bc;transform:none}
#bafia-match-result .bgr-actions button:is(.bgr-create,:only-child):enabled:is(:hover,:active){background:#962c38}
#bafia-match-result .bgr-actions button:disabled{opacity:.55;cursor:default}
#bafia-match-result .bgr-actions button:focus-visible{outline:2px solid #b54d57;outline-offset:2px}
@media(max-width:340px){.bafia-game-result .bgr-content{padding:11px 9px 9px;gap:8px}.bafia-game-result .bgr-emblem{width:53px;height:53px}.bafia-game-result .bgr-title{font-size:23px}}
`;
      const content = document.createElement('div');
      content.className = 'bgr-content';
      const header = document.createElement('div');
      header.className = 'bgr-head';
      const emblem = document.createElement('div'); emblem.className = 'bgr-emblem'; emblem.setAttribute('aria-hidden','true');
      const title = document.createElement('h2'); title.className = 'bgr-title';
      const subtitle = document.createElement('p'); subtitle.className = 'bgr-sub';
      header.append(emblem,title,subtitle);
      const rewards = document.createElement('div'); rewards.className = 'bgr-rewards'; rewards.setAttribute('aria-live','polite');
      const notice = document.createElement('p'); notice.className = 'bgr-note'; notice.setAttribute('role','status'); notice.hidden = true;
      const actions = document.createElement('div'); actions.className = 'bgr-actions';
      const close = document.createElement('button'); close.type = 'button'; close.textContent = 'Закрыть';
      const create = document.createElement('button'); create.type = 'button'; create.className = 'bgr-create'; create.textContent = 'Создать новую';
      actions.append(close);
      content.append(header,rewards,notice,actions);
      box.content.append(style,content);
      let closing = false;
      const markClosing = () => {closing = true; close.disabled = true; create.disabled = true;};
      box.on('close',markClosing);
      box.on('destroy',() => {markClosing(); if (this.endGameCard?.box === box) this.endGameCard = undefined;});
      close.onclick = () => {if (!closing) {markClosing(); void box.close();}};
      create.onclick = () => {
        if (closing || this.lifecycleClosed || App.screen !== this || !this.canCreateNextRoom()) return;
        if (!this.tableReady()) {
          notice.textContent = 'Нет соединения. Повторите после восстановления связи.';
          notice.hidden = false;
          return;
        }
        markClosing();
        box.destroy();
        // The usual screen transition leaves this finished room once. The
        // ordinary creation form preserves the user's own saved settings.
        App.screen = new RoomCreation();
      };
      this.endGameCard = {box,content,emblem,title,subtitle,rewards,actions,create};
      this.endGameResultNotified = true;
    }

    const card = this.endGameCard!;
    if (card.content.dataset.outcome !== outcome) {
      card.content.dataset.outcome = outcome;
      const paths = {
        win:'<path d="M8 4h8v6a4 4 0 0 1-8 0V4Zm0 2H4v2a4 4 0 0 0 4 4m8-6h4v2a4 4 0 0 1-4 4m-4 2v4m-4 2h8"/>',
        loss:'<path d="M12 3 4 6v5c0 5 4 8.5 8 10 4-1.5 8-5 8-10V6l-8-3Zm-3 6 6 6m0-6-6 6"/>',
        draw:'<path d="M12 3v16m-7 2h14M5 6h14M5 6l-3 7h6L5 6Zm14 0-3 7h6l-3-7Z"/>'
      };
      card.emblem.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">' + paths[outcome] + '</svg>';
      card.title.textContent = outcome === 'win' ? 'Победа' : outcome === 'loss' ? 'Поражение' : 'Ничья';
      card.subtitle.textContent = draw ? 'Игра завершилась без победителя' : mafiaWon ? 'Мафия победила' : 'Мирные жители победили';
    }
    if (this.canCreateNextRoom()) {
      if (!card.create.isConnected) card.actions.appendChild(card.create);
    } else card.create.remove();

    card.rewards.replaceChildren();
    if (participant) {
      const reward = this.endGameRewards;
      const caption = document.createElement('p'); caption.className = 'bgr-caption'; caption.textContent = 'Ваши награды за партию';
      const metrics = document.createElement('div'); metrics.className = 'bgr-metrics';
      const metric = (label: string, value: number | undefined, wide = false) => {
        const tile = document.createElement('div'); tile.className = 'bgr-metric';
        if(wide) tile.dataset.wide = 'true';
        const key = document.createElement('span'); key.textContent = label;
        const number = document.createElement('strong');
        number.textContent = value === undefined ? '—' : (value > 0 ? '+' : value < 0 ? '−' : '') + Math.abs(value).toLocaleString('ru-RU');
        tile.dataset.sign = value === undefined ? 'missing' : String(Math.sign(value));
        tile.append(key,number); metrics.appendChild(tile);
      };
      metric('Опыт',reward.experience);
      metric('Серебро',reward.silver);
      const ranked = this.modelType === 1 || this.options.isMM === true;
      if (ranked) metric('Рейтинг',reward.rating,true);
      card.rewards.append(caption,metrics);
      if (reward.experience === undefined || reward.silver === undefined || (ranked && reward.rating === undefined)) {
        const note = document.createElement('p'); note.className = 'bgr-note';
        note.textContent = '— нет подтверждённых данных от сервера';
        card.rewards.appendChild(note);
      }
      if (ranked) for (const label of [reward.item,reward.decoration]) {
        if (!label) continue;
        const item = document.createElement('div'); item.className = 'bgr-item';
        item.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M3 8h18v4H3zM5 12v9h14v-9M12 8v13M12 8C5 8 5 2 9 3c2 0 3 5 3 5Zm0 0c7 0 7-6 3-5-2 0-3 5-3 5Z"/></svg>';
        const details = document.createElement('div'); const name = document.createElement('strong'); name.textContent = label;
        const dest = document.createElement('small'); dest.textContent = 'Получено в рюкзак';
        details.append(name,dest); item.appendChild(details); card.rewards.appendChild(item);
      }
    }
  }

  updateWaitingStatus(seconds = this.timer, countdown = false){
    const status = Number(this.status);
    if(!this.infoElem || status === 4) return;
    const hasTime = typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0;
    if(status === 3){
      this.infoElem.textContent = 'Игра началась';
    } else if(status === 2){
      this.infoElem.textContent = hasTime ? `Подготовка · ${seconds} с` : 'Подготовка';
    } else if(countdown && hasTime){
      this.infoElem.textContent = `Игра начнётся через ${seconds}`;
    } else {
      this.infoElem.textContent = 'Регистрация';
    }
  }

  updatePlayersWaiting(players: any[]){
    if(this.status == 4 || this.status == 3) return;

    const sourcePlayers =
      Array.isArray(players)
        ? players
        : [];

    const seenPlayerIds =
      new Set<string>();

    const normalizedPlayers =
      sourcePlayers.filter(player => {
        const user =
          player?.[PacketDataKeys.PLAYER_USER];

        const key =
          String(
            user?.[PacketDataKeys.PLAYER_OBJECT_ID] ??
            player?.[PacketDataKeys.PLAYER_OBJECT_ID] ??
            player?.[PacketDataKeys.OBJECT_ID] ??
            ''
          );

        /*
          If the packet has no usable identity, keep it rather than silently
          hiding a legitimate row. Identified players are deduplicated.
        */
        if(!key) {
          return true;
        }

        if(seenPlayerIds.has(key)) {
          return false;
        }

        seenPlayerIds.add(key);
        return true;
      });

    this.players = normalizedPlayers;

    this.usersWaiting =
      normalizedPlayers.map(
        e => e[PacketDataKeys.OBJECT_ID]
      );

    this.updateRoomHeader(
      normalizedPlayers.length
    );

    /*
      Preserve already loaded avatar <img> nodes across waiting-room redraws.

      USERS / ADD_PLAYER / REMOVE_PLAYER can rebuild the registration roster.
      Recreating every <img> made Safari drop the visible avatar and start the
      same remote image load again. Keep the existing node keyed by the same
      player identity that Resources.ts uses for avatar synchronization.
    */
    const preservedWaitingAvatars =
      new Map<string, HTMLImageElement>();

    this.gamePlayersListElem
      .querySelectorAll<HTMLImageElement>(
        'img[data-bafia-avatar-id]'
      )
      .forEach(img => {
        const identity =
          img.dataset.bafiaAvatarId;

        if(identity) {
          preservedWaitingAvatars.set(
            identity,
            img
          );
        }
      });

    this.gamePlayersListElem.innerHTML = '';
    this.gamePlayersListElem.style.display = 'grid';
    this.gamePlayersListElem.style.gridTemplateColumns =
      'repeat(2, minmax(0, 1fr))';
    this.gamePlayersListElem.style.gridAutoRows = '44px';
    this.gamePlayersListElem.style.gap = '2px 6px';
    this.gamePlayersListElem.style.padding = '4px 6px';
    this.gamePlayersListElem.style.boxSizing = 'border-box';
    this.gamePlayersListElem.style.width =
      'calc(100% - 56px)';
    this.gamePlayersListElem.style.overflowY = 'auto';
    this.gamePlayersListElem.style.overflowX = 'hidden';

    this.syncInviteFriendsButton();

    /*
      iOS/Safari may repaint the registration grid one frame after ADD_PLAYER.
      Reassert the overlay after that layout pass as well.
    */
    requestAnimationFrame(
      () => this.syncInviteFriendsButton()
    );

    for(
      let i = 0;
      i < normalizedPlayers.length;
      i++
    ){
      const player = normalizedPlayers[i];
      const uo = player[PacketDataKeys.OBJECT_ID];
      const playerUser = player[PacketDataKeys.PLAYER_USER];
      const playerObjectId = playerUser[PacketDataKeys.PLAYER_OBJECT_ID];
      const username = playerUser[PacketDataKeys.USERNAME];

      /*
        Waiting/registration player list in the Android client shows
        nickname decorations. Some room packets contain dcrs directly;
        for our own account fall back to the active backpack decorations
        already loaded by Room.init().
      */
      const userDecorations =
        (
          playerUser?.dcrs &&
          typeof playerUser.dcrs === 'object'
        )
          ? playerUser.dcrs
          : (
              username === App.user.username
                ? this.roomOwnDecorations
                : {}
            );

      const div = document.createElement('div');
      div.style.display = 'flex';
      div.style.textAlign = 'left';
      div.style.alignItems = 'center';
      div.style.minWidth = '0';
      div.style.height = '44px';
      div.style.padding = '1px 2px';
      div.style.boxSizing = 'border-box';
      div.style.borderRadius = '10px';
      div.style.overflow = 'visible';

      const avatarIdentity =
        String(
          playerObjectId ??
          uo ??
          ''
        );

      const avatarPhoto =
        String(
          playerUser?.[PacketDataKeys.PHOTO] ??
          playerUser?.photo ??
          ''
        ).trim();

      const preservedAvatar =
        avatarIdentity
          ? preservedWaitingAvatars.get(
              avatarIdentity
            )
          : undefined;

      const avatar =
        preservedAvatar ??
        document.createElement('img');

      const canReuseLoadedAvatar =
        !!preservedAvatar &&
        preservedAvatar.dataset.bafiaAvatarPhoto ===
          avatarPhoto &&
        !!preservedAvatar.getAttribute('src');

      if(avatarIdentity) {
        avatar.dataset.bafiaAvatarId =
          avatarIdentity;
      }

      avatar.dataset.bafiaAvatarPhoto =
        avatarPhoto;

      /*
        Waiting-room avatars are visible immediately, so use the existing
        foreground queue from Resources.ts. If this exact avatar node already
        has the same loaded photo, do not assign src again — that is the part
        that prevents the visible reload flash when another player joins.
      */
      if(!canReuseLoadedAvatar) {
        const requestedIdentity =
          avatarIdentity;

        const requestedPhoto =
          avatarPhoto;

        getAvatarImg(
          playerUser,
          { foreground: true, target: avatar }
        ).then(src => {
          if(
            !src ||
            avatar.dataset.bafiaAvatarId !==
              requestedIdentity ||
            avatar.dataset.bafiaAvatarPhoto !==
              requestedPhoto
          ) {
            return;
          }

          if(
            avatar.getAttribute('src') !==
              src
          ) {
            avatar.src = src;
          }
        });
      }

      avatar.style.borderRadius = '100%';
      avatar.width = avatar.height =
        isMobile() ? 36 : 38;
      avatar.style.margin = '2px 6px 2px 1px';
      avatar.style.objectFit = 'cover';
      avatar.style.flexShrink = '0';
      avatar.onmousedown = e => e.preventDefault();
      avatar.onclick = () => ProfileInfo(playerObjectId);

      applyPhotoBorder(
        avatar,
        userDecorations,
        2
      );

      const nameRow = document.createElement('div');
      nameRow.classList.add('brc-waiting-name');
      nameRow.style.display = 'flex';
      nameRow.style.alignItems = 'center';
      nameRow.style.gap = '5px';
      nameRow.style.minWidth = '0';
      nameRow.style.flex='1 1 0';nameRow.style.maxWidth='100%';
      nameRow.style.position = 'relative';
      nameRow.style.zIndex = '0';
      nameRow.style.isolation = 'isolate';

      const nickWrap = document.createElement('span');
      nickWrap.classList.add('brc-waiting-wrap');
      nickWrap.style.display = 'inline-flex';
      nickWrap.style.alignItems = 'center';
      nickWrap.style.minWidth = '0';

      const nickText = document.createElement('span');
      nickText.textContent = username;
      nickText.className = 'black';
      nickText.classList.add('brc-waiting-nick');
      nickText.style.fontSize =
        isMobile() ? '16px' : '17px';
      nickText.style.fontWeight = '700';
      nickText.style.lineHeight = '1.2';
      nickText.style.whiteSpace = 'nowrap';
      nickText.style.overflow = 'hidden';
      nickText.style.textOverflow = 'ellipsis';

      if(
        username == App.user.username &&
        App.settings.data.hideUsername
      ) {
        nameRow.style.filter = 'blur(5px)';
      }

      nickWrap.appendChild(nickText);
      nameRow.appendChild(nickWrap);

      renderUsernameDecorations(
        nickWrap,
        nickText,
        userDecorations,
        {
          backgroundPadding: '2px 6px',
            animationPadding: isMobile() ? '2px 12px' : '3px 14px',
            animationMinHeight: isMobile() ? '24px' : '26px',
            animationMinWidth: 'min(125px, 100%)',
            borderRadius: '6px'
        }
      );
      applyNeutralAnimationContrast(nickWrap, userDecorations);
      nickWrap.style.flexShrink='1';nickWrap.style.maxWidth='100%';

      const vipVariant =
        String(
          playerUser?.[PacketDataKeys.VIP] ??
          ''
        ).trim();

      if(
        vipVariant &&
        vipVariant !== '0' &&
        vipVariant !== 'null' &&
        vipVariant !== 'undefined'
      ) {
        const vip = document.createElement('span');
        vip.textContent =
          vipVariant === '1'
            ? '👑'
            : vipVariant;
        vip.style.flexShrink = '0';
        nameRow.appendChild(vip);
        if(nickWrap.style.minWidth)nickWrap.style.minWidth='max(0px, min(125px, calc(100% - 32px)))';
      }

      keepChatInputFocus(nameRow, this.input);
      nameRow.onclick = () =>
        this.addNickToInput(username);

      div.appendChild(avatar);
      div.appendChild(nameRow);
      this.gamePlayersListElem.appendChild(div);
    }

    /*
      Final sync after every row has been recreated. This makes the invite
      control independent from player-list redraws.
    */
    this.syncInviteFriendsButton();

    requestAnimationFrame(
      () => this.syncInviteFriendsButton()
    );
  }

  getPlayer(arg: string){
    const pl = this.players.find(e => arg == e[PacketDataKeys.USER][PacketDataKeys.USERNAME]) || this.players[parseInt(arg)];
    return pl;
  }

  destroy() {
    if (this.lifecycleClosed) return;
    this.endGameCard?.box.destroy();
    this.chatWindow?.destroy();
    this.roomRecoveryStopped=true;this.roomWatchdog.reset();
    const preservePlayer =
      this.preservePlayerOnDestroyOnce;

    this.preservePlayerOnDestroyOnce = false;

    this.closeMessageStylePicker?.();
    this.closeMessageStylePicker = undefined;
    this.updateComposerAction = undefined;
    this.input?.blur();
    this.keyboardCleanup?.();

    /*
      Normal Room exits still send REMOVE_PLAYER.
      Only Profile -> PrivateChat consumes the one-shot preserve flag, so the
      account stays in the room while the private chat screen is open.
    */
    if(!preservePlayer && !this.isHistory && this.roomObjectId && (this.entrySent || this.admitted)) {
      App.server.send(PacketDataKeys.REMOVE_PLAYER, {
        [PacketDataKeys.ROOM_OBJECT_ID]:
          this.roomObjectId,
      });
    }

    try{this.initialTouchFocusCleanup?.();super.destroy();}finally{this.restorePrivateViewportHost();}
  }
}
