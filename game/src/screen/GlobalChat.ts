import { chatViewport } from "../utils/ChatViewport";
import { keyboardFocusAnchor } from "../utils/KeyboardFocusAnchor";
import { paintChatIdentity } from '../utils/ChatCosmetics';
import { ChatWindow, ChatAuthors } from "../utils/ChatWindow";
import { missingRoomSnapshotMessages } from "../utils/RoomStallWatch";
import App from "../App";
import { formatDate } from "../../../core/src/utils/format";
import { MessageStyle } from "../enums";
import PacketDataKeys from "../../../core/src/PacketDataKeys";
import Dashboard from "./Dashboard";
import Screen from "./Screen";
import { createElement, keepChatInputFocus, insertAtCaret, processEmojis } from '../../../core/src/utils/DOM'
import ProfileInfo from "../dialog/ProfileInfo";
import fs from "../../../core/src/fs/fs";
import { bindChatAvatar, getTexture } from "../utils/Resources";
import { getZoom, noXSS, wait } from "../../../core/src/utils/utils";
import { isIOS, isMobile } from "../../../core/src/utils/mobile";
import CommandManager from "../command/CommandManager";
import { applyMessageStyleBackground, currentUserHasVip, makeMessageStylePaletteButton, normalizeMessageStyle, openMessageStylePicker, readSelectedMessageStyle, saveSelectedMessageStyle } from "../utils/MessageStyleUI";

export default class GlobalChat extends Screen {
  // хз как назвать
  listPlayersFromInput!: HTMLDivElement
  showListPlayersFromInput = false

  playersListElem!: HTMLDivElement
  messagesElem!: HTMLDivElement
  input!: HTMLInputElement

  private globalViewportHost?: {element: HTMLElement, height: string, priority: string};

  private restoreGlobalViewportHost() {
    const saved=this.globalViewportHost;
    this.globalViewportHost=undefined;
    if(saved) {
      if(saved.height)saved.element.style.setProperty('height',saved.height,saved.priority);
      else saved.element.style.removeProperty('height');
    }
  }


  dismissKeyboardForOrientation() {
    if(!this.element.isConnected || this.screenDestroyed)return;
    if(document.activeElement===this.input)this.input.blur();
  }


  prepareOrientationLayout() {
    if(!this.element.isConnected || this.screenDestroyed || document.activeElement===this.input)return;
    this.restoreGlobalViewportHost();
    this.element.style.transform='none';
    this.element.style.height='100%';
    this.element.style.maxHeight='100%';
    void this.element.offsetHeight;
  }


  private normalizeGlobalViewportHost() {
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
    if(this.globalViewportHost&&this.globalViewportHost.element!==host)return;
    const outer=host.getBoundingClientRect();
    const before=win.getBoundingClientRect();
    const beforeApp=App.element.getBoundingClientRect();
    const scale=outer.height/host.offsetHeight;
    if(!Number.isFinite(scale)||scale<.25||scale>4||before.height<100||
      Math.abs(before.height-window.innerHeight)>8||Math.abs(beforeApp.height-before.height)>8)return;
    if(!this.globalViewportHost&&outer.height-before.height<12)return;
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
    if(!this.globalViewportHost)this.globalViewportHost={element:host,height,priority};
  }

  private settleTouchFocus?: () => void;
  private initialTouchFocusCleanup?: () => void;

  private installInitialTouchFocus() {
    this.initialTouchFocusCleanup?.();
    const field = this.input;
    if(!isIOS() || !field.isConnected ||
      !(window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true))return;

    const anchor=keyboardFocusAnchor(field,()=>true);
    this.settleTouchFocus=anchor.settle;
    let tap: {id:number,x:number,y:number,time:number} | null = null;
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
      if(event.target !== field || !event.isTrusted || event.touches.length !== 1 ||
        document.activeElement === field)return;
      const point = event.touches[0];
      tap = {id:point.identifier,x:point.clientX,y:point.clientY,time:performance.now()};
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
        !field.isConnected || document.activeElement === field || field.disabled ||
        field.readOnly || event.touches.length !== 0 ||
        event.changedTouches.length !== 1)return;
      const point = event.changedTouches[0];
      if(point.identifier !== token.id || performance.now()-token.time>450 ||
        Math.hypot(point.clientX-token.x,point.clientY-token.y)>10)return;

      // Focus inside the trusted gesture without the native reveal scroll.
      // Drafts and inserted mentions need the same protected focus as an empty field.
      // Selection gestures on an active field, long presses and failed focus stay native.
      try {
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
      tap = null;
      document.removeEventListener('touchstart',onTouchStart,true);
      document.removeEventListener('touchmove',onTouchMove,true);
      document.removeEventListener('touchcancel',onTouchCancel,true);
      document.removeEventListener('touchend',onTouchEnd,true);
      this.initialTouchFocusCleanup = undefined;
    };
  }

  private keyboardCleanup?: () => void;
  private screenDestroyed = false;
  private renderingHistory = false;

  constructor(){
    super('GlobalChat', true);

    App.title = 'Общий чат';

    /*
      Match the now-stable PrivateChat screen geometry.
      App.height stays the source of truth; Safari's VisualViewport is used
      only while our chat input is focused.
    */
    this.element.style.position = 'relative';
    this.element.style.top = '0';
    this.element.style.left = '0';
    this.element.style.width = '100%';
    this.element.style.height = App.height + 'px';
    this.element.style.maxHeight = App.height + 'px';
    this.element.style.display = 'flex';
    this.element.style.flexDirection = 'column';
    this.element.style.overflow = 'hidden';
    this.element.style.boxSizing = 'border-box';
    this.element.style.transformOrigin = 'top left';

    this.element.id='bafia-global-chat';
    const globalStyle=document.createElement('style');globalStyle.textContent=`#bafia-global-chat{background:linear-gradient(160deg,#f3efea,#eae2da);color:#392c31;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif}
#bafia-global-chat .bgc-header{height:auto;min-height:48px;display:flex;align-items:center;gap:10px;padding:5px 12px;box-sizing:border-box;background:linear-gradient(105deg,#c73b44,#a92a34);border-bottom:1px solid #973039;color:#fff5ef}
#bafia-global-chat button.bgc-back{display:grid;place-items:center;width:40px;height:40px;min-height:40px;padding:0;margin:0;flex:0 0 40px;border:1px solid #ec8d8e75;border-radius:10px;background:#9c26346b;box-shadow:none;cursor:pointer;touch-action:manipulation}
#bafia-global-chat button.bgc-back:enabled:hover,#bafia-global-chat button.bgc-back:enabled:active{background:#90232ec9;transform:none}
#bafia-global-chat .bgc-back img{width:21px;height:21px;object-fit:contain}
#bafia-global-chat .bgc-title{min-width:0;flex:1;margin:0;font-size:18px;font-weight:750;letter-spacing:-.02em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#bafia-global-chat .bgc-messages{padding:10px 12px 6px;scrollbar-width:thin;scrollbar-color:#bba7a1 transparent}
#bafia-global-chat .bgc-row{flex:0 0 auto;gap:8px;margin-top:8px;min-width:0;justify-content:flex-start}

#bafia-global-chat .bgc-avatar{display:block;border:1px solid #c8afa5;box-sizing:border-box;object-fit:cover;background:#d9cbc4;cursor:pointer}
#bafia-global-chat .bgc-column{gap:3px;max-width:min(82%,600px);min-width:0;align-items:flex-start;line-height:1.36}

#bafia-global-chat .bgc-column.bgc-styled-column{flex:0 1 auto}
#bafia-global-chat .bgc-column .bgc-bubble-custom{align-self:stretch;box-shadow:none}
#bafia-global-chat .bgc-nick{display:block;max-width:100%;font-size:12px;font-weight:700;color:#685154;line-height:1.2;overflow-wrap:anywhere;cursor:pointer;margin:0 3px 1px}
#bafia-global-chat .bgc-row-own .bgc-nick{color:#a33a49}
#bafia-global-chat .bgc-bubble{font-size:16px;line-height:1.38;color:#352b2e;white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word;box-sizing:border-box;border:1px solid #d6c8c0;box-shadow:0 1px 2px #49312a0b}
#bafia-global-chat .bgc-bubble-custom{border-color:#7f64542b}
#bafia-global-chat .bgc-bubble img{max-width:100%;vertical-align:middle;object-fit:contain}
#bafia-global-chat .bgc-time{flex:0 0 auto;width:100%;box-sizing:border-box;font-size:11px;line-height:1.22;font-variant-numeric:tabular-nums;color:#857575}
#bafia-global-chat .bgc-time span{white-space:normal}
#bafia-global-chat .bgc-footer{background:#f3ebe5;border-top:1px solid #d9c7bd;box-sizing:border-box;box-shadow:0 -3px 9px #46342a0b}
#bafia-global-chat .bgc-composer{gap:7px;padding:7px 9px;box-sizing:border-box}
#bafia-global-chat .bgc-composer input.bgc-input{height:44px;max-height:44px;min-height:44px;box-sizing:border-box;border:1px solid #cfbdb2;border-radius:13px;outline:none;padding:0 12px;background:#fffdf9;color:#352b30;box-shadow:inset 0 1px 1px #4f30220b}
#bafia-global-chat .bgc-composer input.bgc-input:focus{border-color:#c15360;box-shadow:0 0 0 1px #d4a1a6}
#bafia-global-chat .bgc-input::placeholder{color:#92817c}
#bafia-global-chat .bgc-composer .bgc-emoji,#bafia-global-chat .bgc-composer .bgc-send,#bafia-global-chat .bgc-composer .bgc-palette{width:44px;height:44px;min-width:44px;min-height:44px;flex:0 0 44px;box-sizing:border-box;border-radius:12px;cursor:pointer;object-fit:contain;touch-action:manipulation}
#bafia-global-chat .bgc-composer .bgc-emoji{background:#fff8f1;border:1px solid #d6c1b5;padding:6px}
#bafia-global-chat .bgc-composer .bgc-send-hit{display:contents}
#bafia-global-chat .bgc-composer .bgc-send-hit.is-mobile{display:flex;align-items:center;box-sizing:border-box;width:72px;height:48px;flex:0 0 72px;margin-inline:-7px -9px;padding-inline:7px 9px;touch-action:none;cursor:pointer}
#bafia-global-chat .bgc-composer .bgc-send-hit.is-mobile .bgc-send{width:56px;min-width:56px;height:48px;min-height:48px;flex:0 0 56px}
#bafia-global-chat .bgc-composer.is-mobile input.bgc-input{height:48px;min-height:48px;max-height:48px}
#bafia-global-chat .bgc-composer.is-mobile :is(.bgc-emoji,.bgc-palette){width:48px!important;height:48px!important;min-width:48px;min-height:48px;flex:0 0 48px}
#bafia-global-chat .bgc-composer .bgc-send{background:linear-gradient(120deg,#c63c45,#aa2d38);border:1px solid #d9626b;padding:10px;box-shadow:0 2px 5px #6a29302a}
#bafia-global-chat .bgc-composer button.bgc-palette{background:#fff8f1;border:1px solid #d6c1b5;padding:4px}
#bafia-global-chat .bgc-emoji-panel{border:1px solid #ceb7aa;border-bottom:0;scrollbar-width:thin}
#bafia-global-chat .bgc-emoji-panel img{background:#fffaf4;border:1px solid #e3d5cb;border-radius:8px;box-sizing:border-box;padding:3px}
#bafia-global-chat .bgc-online{scrollbar-width:thin;scrollbar-color:#bba7a1 transparent}
#bafia-global-chat .bgc-online-user{display:flex;align-items:center;gap:7px;min-width:116px;max-width:180px;padding:4px 8px;box-sizing:border-box;flex:0 0 auto;border:1px solid #ded1c9;border-radius:9px;background:#fffaf5;font-size:13px}
#bafia-global-chat .bgc-online-user .bgc-nick{margin:0;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#bafia-global-chat .bgc-system{align-self:center;max-width:100%;padding:3px 10px;border-radius:9px;background:#e5dbd3;box-sizing:border-box;font-size:13px;line-height:1.3;text-align:center;overflow-wrap:anywhere;user-select:text}
#bafia-global-chat .bgc-system-join{color:#4f7047}
#bafia-global-chat .bgc-system-leave{color:#9a343b}
#bafia-global-chat button.bgc-back:focus-visible,#bafia-global-chat .bgc-send:focus-visible,#bafia-global-chat .bgc-emoji:focus-visible,#bafia-global-chat .bgc-palette:focus-visible{outline:2px solid #e18a8c;outline-offset:2px}`;this.element.appendChild(globalStyle);

    const header = document.createElement('div');
    header.className = 'header bgc-header';
    header.style.flexShrink = '0';
    this.element.appendChild(header);
    const back = document.createElement('button');
    back.className = 'back bgc-back';
    back.setAttribute('aria-label','Назад');
    back.onclick = () => this.emit('back');
    header.appendChild(back);
    const backImg = document.createElement('img');
    backImg.width = 24;
    getTexture(`ui/Jb.png`).then(e => backImg.src = e);
    back.appendChild(backImg);
    const logo = document.createElement('label');
    logo.className = 'bgc-title';
    logo.textContent = 'Общий чат';
    header.appendChild(logo);

    this.on('back', () => {
      this.input?.blur();
      this.keyboardCleanup?.();
      App.screen = new Dashboard();
    });
    this.on('message', data => this.captureChatPacket(data));
    this.init();
  }
  private historySocket?: WebSocket;
  private chatHistory: any[] = [];

  reconnect() { void this.init(); }

  
  private earlyUsers?: any[];
  private earlyMessages: any[] = [];

  private captureChatPacket(data: any) {
    const socket = App.server.webSocket;
    if (this.lifecycleClosed || this.loadSocket !== socket || !App.server.currentSocket(socket)) return;
    if (data[PacketDataKeys.TYPE] === PacketDataKeys.USERS && Array.isArray(data[PacketDataKeys.USERS])) {
      const users = data[PacketDataKeys.USERS];
      if (this.historySocket !== socket || !this.playersListElem) this.earlyUsers = users;
      else this.applyChatUsers(users);
    } else if (data[PacketDataKeys.TYPE] === PacketDataKeys.MESSAGE && data[PacketDataKeys.MESSAGE]) {
      const m = data[PacketDataKeys.MESSAGE];
      if (this.historySocket !== socket || !this.input) this.earlyMessages.push(m);
      else this.addMessage(m);
    }
  }

  private applyChatUsers(users: any[]) {
    this.removeTimeout('global-chat-roster');
    this.updateUsers(users);
    if (!users.length) this.playersListElem.textContent = 'В чате никого нет';
  }

  private waitForChatUsers(socket: WebSocket) {
    if (!this.playersListElem) return;
    this.playersListElem.textContent = 'Загрузка списка игроков…';
    this.setTimeout('global-chat-roster', () => {
      if (!this.currentLoad(socket)) return;
      this.playersListElem.textContent = 'Список игроков пока не получен.';
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.textContent = 'Обновить';
      retry.style.cssText = 'padding:5px 10px;border-radius:6px;border:1px solid #bc9e99;background:#962b38;color:white';
      retry.onclick = () => {
        if (!this.currentLoad(socket)) return;
        this.loadSocket = undefined;
        void this.init();
      };
      this.playersListElem.appendChild(retry);
    }, 6000);
  }

  private finishChatJoin(socket: WebSocket, history: any[]) {
    const seen = new Set(this.chatHistory.map(m => m[PacketDataKeys.OBJECT_ID]).filter(Boolean));
    const append = (m: any) => {
      if (!m) return;
      const id = m[PacketDataKeys.OBJECT_ID];
      if (id && seen.has(id)) return;
      if (id) seen.add(id);
      this.addMessage(m, false);
    };
    this.renderingHistory = true;
    try {
      for (const m of missingRoomSnapshotMessages(this.chatHistory, history)) append(m);
      for (const m of missingRoomSnapshotMessages(history, this.earlyMessages)) append(m);
    } finally {
      this.renderingHistory = false;
      this.earlyMessages = [];
    }
    this.historySocket = socket;
    const users = this.earlyUsers;
    this.earlyUsers = undefined;
    if (users !== undefined) this.applyChatUsers(users);
    else this.waitForChatUsers(socket);
  }

  async init() {
    if (!this.beginLoad()) return;
    const socket = App.server.webSocket;
    this.historySocket = undefined;
    this.earlyUsers = undefined;
    this.earlyMessages = [];
    this.removeTimeout('global-chat-roster');
    if (this.playersListElem) this.playersListElem.textContent = 'Загрузка списка игроков…';
    const pending = this.readPacket(PacketDataKeys.MESSAGES, 10000, packet => Array.isArray(packet?.[PacketDataKeys.MESSAGES]));
    const requested = App.server.send(PacketDataKeys.ADD_CLIENT_TO_CHAT, {
      [PacketDataKeys.USER_OBJECT_ID]: App.user.objectId,
      [PacketDataKeys.TOKEN]: App.user.token
    });
    if (!requested) this.network.abort();
    const data = await pending;
    if (this.lifecycleClosed || this.loadSocket !== socket) return;
    if (!requested || !this.currentLoad(socket) || !Array.isArray(data?.[PacketDataKeys.MESSAGES])) {
      this.earlyUsers = undefined;
      this.earlyMessages = [];
      this.loadSocket = undefined;
      this.networkError("Не удалось загрузить сообщения.", () => void this.init());
      return;
    }
    if (this.input) {
      this.finishChatJoin(socket, data[PacketDataKeys.MESSAGES]);
      return;
    }
    this.listPlayersFromInput = createElement('div', {
      css: {
        position: 'absolute',
        display: 'none',
        background: '#fffdf9',
        color: '#392c31',
        borderRadius: '8px',
        zIndex: '21'
      }
    });
    this.element.appendChild(this.listPlayersFromInput);

    this.playersListElem = createElement('div', {
      className: 'bgc-online',
      css: {
        height: '112px',
        flex: '0 0 auto',
        minHeight: '0',
        width: '100%',
        overflowX: 'auto',
        overflowY: 'hidden',
        padding: '7px 12px',
        gap: '5px',
        boxSizing: 'border-box',
        borderBottom: '1px solid #d9c7bd',
        background: '#f3ebe5',
        display: 'flex',
        flexWrap: 'wrap',
        flexDirection: 'column',
        alignContent: 'flex-start',
        alignItems: 'flex-start'
      },
      appendTo: this.element
    });
    this.playersListElem.setAttribute('aria-label','Игроки в чате');

    this.messagesElem = createElement('div', {
      className: 'bgc-messages',
      css: {
        flex: '1 1 auto',
        minHeight: '0',
        height: 'auto',
        textAlign: 'left',
        overflowX: 'hidden',
        overflowY: 'auto',
        margin: '0',
        outline: 'none',
        borderRadius: '0',
        background: 'transparent',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'flex-start',
        boxSizing: 'border-box'
      },
      appendTo: this.element
    });
    this.messagesElem.style.setProperty('-webkit-overflow-scrolling','touch');
    this.messagesElem.style.overscrollBehavior = 'contain';

    const footer = createElement('div', {className:'bgc-footer',
      css: {
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
        flexShrink: '0',
        boxSizing: 'border-box'
      },
      appendTo: this.element
    });

    const footer2 = createElement('div', {className:'bgc-composer',
      css: {
        display: 'flex',
        alignItems: 'center',
        width: '100%',
        flexShrink: '0',
        boxSizing: 'border-box'
      },
      appendTo: footer
    });

    this.input = document.createElement('input');
    this.input.className = 'input-chat bgc-input'
    this.input.type = `text`;
    this.input.placeholder = `Сообщение`;

    /*
      Prevent Safari's automatic input zoom.
    */
    this.input.style.fontSize = '16px';
    this.input.style.flex = '1 1 auto';
    this.input.style.minWidth = '0';

    let selectedMessageStyle = readSelectedMessageStyle();
    let updateComposerAction = () => {};

    const sendCurrentMessage = () => {
      if(this.input.value == '')
        return;

      const msg = this.input.value;
      if (!this.sendMessage(msg, {
        messageStyle: (currentUserHasVip() ? selectedMessageStyle : 0) as MessageStyle
      })) {
        this.input.title = "Сообщение не отправлено. Проверьте соединение.";
        return;
      }
      this.input.title = "";
      this.input.value = "";
      updateComposerAction();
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

    this.input.oninput = () => {
      const winZoom = App.zoom;
      const zoom = getZoom();
      const e = this.input.value.substring((this.input.selectionStart ?? 1)-1);

      if(e == '@'){
        this.showListPlayersFromInput = true;
        this.listPlayersFromInput.style.display = 'block';

        this.listPlayersFromInput.style.left =
          ((this.input.offsetLeft + this.input.offsetWidth - 10) / winZoom / zoom) + 'px';

        this.listPlayersFromInput.style.top =
          ((this.input.offsetTop + 20) / winZoom / zoom) + 'px';
      } else if(e == ' ') {
        this.showListPlayersFromInput = false;
        this.listPlayersFromInput.style.display = 'none';
      }
      updateComposerAction();
    }

    /*
      Float the emoji tray above the composer so opening it does not change
      chat height while Safari is animating the keyboard.
    */
    const emojiPanel = createElement('div', {className:'bgc-emoji-panel',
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
        background: '#f2e6dd',
        boxShadow: '0 -4px 14px rgba(67,42,34,.14)',
        zIndex: '20',
        overflowX: 'auto',
        overflowY: 'hidden',
        WebkitOverflowScrolling: 'touch'
      } as any,
      appendTo: footer
    });

    for(const e of ['sm1','sm2','sm3','sm4','sm5','sm6']) {
      const img = createElement('img', {
        width: 46,
        height: 46,
        css: {
          flexShrink: '0',
          objectFit: 'contain',
          cursor: 'pointer'
        },
        appendTo: emojiPanel
      });

      img.draggable = false;

      getTexture(`emoji/${e}.png`).then(src => img.src = src);

      img.onpointerdown = event => {
        event.preventDefault();

        insertAtCaret(
          this.input,
          `:${e}:`
        );

        updateComposerAction();

        this.input.focus({
          preventScroll: true
        });
      };

      img.onclick = event => {
        event.preventDefault();
      };
    }

    const emojiBtn = createElement('img', {className:'bgc-emoji',
      width: isMobile() ? 40 : 25,
      height: isMobile() ? 40 : 25,
      css: {
        flexShrink: '0',
        cursor: 'pointer',
        touchAction: 'manipulation'
      },
      appendTo: footer2
    });

    emojiBtn.draggable = false;
    emojiBtn.alt='Эмодзи';
    emojiBtn.setAttribute('aria-label','Эмодзи');
    getTexture('emoji/sm1.png').then(src => emojiBtn.src = src);

    emojiBtn.onpointerdown = event => {
      event.preventDefault();

      const opening =
        emojiPanel.style.display === 'none';

      emojiPanel.style.display =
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

    this.on('keydown', e => e.key == 'Enter' && this.input.focus());
    footer2.appendChild(this.input);

    const sendHit = document.createElement("span");
    sendHit.className = "bgc-send-hit";
    footer2.classList.toggle("is-mobile", isMobile());
    sendHit.classList.toggle("is-mobile", isMobile());
    footer2.appendChild(sendHit);
    const sendBtn = createElement('img', {className:'bgc-send',
      width: isMobile() ? 40 : 25,
      height: isMobile() ? 40 : 25,
      css: {},
      appendTo: sendHit
    });

    sendBtn.src='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#fff8f1" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 3 10 14M21 3l-7 18-4-7-7-4 18-7z"/></svg>');
    sendBtn.alt="Отправить";sendBtn.setAttribute("aria-label","Отправить сообщение");sendBtn.setAttribute("role","button");sendBtn.tabIndex=0;

    /*
      Same iPhone send strategy as the finished PrivateChat:
      touchstart owns touch; pointerdown is desktop/mouse fallback.
    */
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
      sendCurrentMessage();

      requestAnimationFrame(() => {
        if(document.activeElement !== this.input) {
          this.input.focus({
            preventScroll: true
          });
        }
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

    sendBtn.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' ')sendFromArrow(event);});
    const paletteBtn = makeMessageStylePaletteButton();
    paletteBtn.classList.add('bgc-palette');
    Object.assign(paletteBtn.style,{width:'44px',height:'44px',padding:'4px',border:'1px solid #d6c1b5',background:'#fff8f1'});
    footer2.appendChild(paletteBtn);

    let closeStylePicker: (() => void) | undefined;

    const openStylePicker = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
      if(!currentUserHasVip() || this.input.value.length > 0) return;

      emojiPanel.style.display = 'none';
      this.input.blur();
      closeStylePicker?.();

      window.setTimeout(() => {
        if(this.screenDestroyed || !this.element.isConnected)return;
        closeStylePicker = openMessageStylePicker(
          this.element,
          selectedMessageStyle,
          style => {
            selectedMessageStyle = style;
            saveSelectedMessageStyle(style);
            updateComposerAction();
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

    updateComposerAction = () => {
      const showPalette = currentUserHasVip() && this.input.value.length === 0;
      sendBtn.style.display = showPalette ? 'none' : 'block';
      sendHit.style.display = showPalette ? "none" : "";
      paletteBtn.style.display = showPalette ? 'flex' : 'none';
    };
    updateComposerAction();

    const viewport =
      window.visualViewport;

    /*
      Only distinguish Home Screen standalone mode from normal Safari for
      ONE thing: the tiny accessory-bar clearance below.

      No separate keyboard logic, no separate scroll logic.
    */
    const isStandaloneMode =
      window.matchMedia(
        '(display-mode: standalone)'
      ).matches ||
      (
        (navigator as any).standalone ===
        true
      );

    const fitted = isStandaloneMode && isIOS() && isMobile() && App.win.isMaximum && !App.win.hasTitleBar
      ? chatViewport(this.element, this.input, App.element) : undefined;
    let keyboardFocused = false;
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
    let viewportRaf = 0;
    let baselineRefreshTimer = 0;
    let keyboardOpenTransitionTimer = 0;

    /*
      The debug trace showed the real iOS bug very clearly:

        INPUT:  scrollY=0,   offsetTop=0
        ~40ms later:
        VV:     scrollY=219, offsetTop=219

      Then our old keyboardLayout reset scroll to 0 one RAF later.
      That created the visible up/down bounce on every character.

      Keep the last keyboard inset measured at the real document origin,
      and never recalculate it from Safari's transient caret pan.
    */
    let stableKeyboardInset =
      0;

    let restoringKeyboardScroll =
      false;

    /* Preserve the approved native accessory-bar clearance in logical game coordinates. */
    const iosAccessoryGapLogical =
      () => {
        if(!isIOS())
          return 0;

        const visualGapPx =
          isStandaloneMode
            ? 20
            : 30;

        const zoom =
          Number(App.zoom);

        const safeZoom =
          (
            Number.isFinite(zoom) &&
            zoom > 0.05
          )
            ? zoom
            : 1;

        return (
          visualGapPx /
          safeZoom
        );
      };

    /*
      App.height and VisualViewport do NOT have the same bottom edge on
      iPhone. In standalone/PWA this difference is roughly the extra gap
      visible in the screenshot.

      Therefore keyboard inset must be measured as:
        CLOSED visual bottom - CURRENT visual bottom

      and NOT:
        App.height - CURRENT visual bottom
    */
    const readVisibleBottom = () => {
      if(!viewport)
        return App.height;

      const offsetTop =
        Math.max(
          0,
          Number(
            viewport.offsetTop
          ) || 0
        );

      const height =
        Math.max(
          0,
          Number(
            viewport.height
          ) || 0
        );

      return offsetTop + height;
    };

          let closedVisibleBottom = readVisibleBottom();
          let closedViewportWidth = window.innerWidth;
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

    const startKeyboardOpenTransition =
      () => {
        if(isStandaloneMode)
          return;

        window.clearTimeout(
          keyboardOpenTransitionTimer
        );

        /*
          Safari reports several intermediate VisualViewport heights while
          the keyboard animates. keyboardLayout() correctly follows them,
          but without interpolation the whole chat looks like it jumps
          through several discrete positions.

          Smooth ONLY padding-bottom for the opening animation. After ~420ms
          remove the transition completely so typing/send behavior remains
          exactly as before.
        */
        this.element.style.transition =
          'padding-bottom 120ms ease-out';

        keyboardOpenTransitionTimer =
          window.setTimeout(
            () => {
              this.element.style.transition =
                '';
            },
            420
          );
      };

    const stopKeyboardOpenTransition =
      () => {
        window.clearTimeout(
          keyboardOpenTransitionTimer
        );

        this.element.style.transition =
          '';
      };

    const normalLayout = () => {
      // A delayed keyboard-close callback must not undo a new focus.
      if(this.screenDestroyed || (keyboardFocused && viewport) || !this.element.isConnected)return;
      this.element.style.height =
        (fitted ? App.element.clientHeight : App.height) + 'px';

      this.element.style.maxHeight =
        (fitted ? App.element.clientHeight : App.height) + 'px';

      /*
        Safari may keep a visual viewport pan after keyboard dismissal.
        Reset our own compensation, then ask the document to return home.
      */
      this.element.style.transform =
        'translate3d(0, 0, 0)';

      this.element.style.willChange =
        '';

      this.element.style.paddingBottom =
        '0px';
      this.playersListElem.style.height = '112px';

      window.scrollTo(0, 0);

      const scrollingElement =
        document.scrollingElement;

      if(scrollingElement) {
        scrollingElement.scrollTop = 0;
        scrollingElement.scrollLeft = 0;
      }

      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
      this.normalizeGlobalViewportHost();
    };

    const applyStableKeyboardInset = () => {
      this.element.style.height =
        (fitted ? App.element.clientHeight : App.height) + 'px';

      this.element.style.maxHeight =
        (fitted ? App.element.clientHeight : App.height) + 'px';

      this.element.style.transform =
        'translate3d(0, 0, 0)';

      this.element.style.willChange =
        '';

      this.element.style.paddingBottom =
        `${Math.ceil(
          stableKeyboardInset
        )}px`;
      const spaceForRoster = (fitted ? App.element.clientHeight : App.height) - stableKeyboardInset - 200;
      this.playersListElem.style.height = Math.min(112,Math.max(52,spaceForRoster)) + 'px';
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

      const currentScroll =
        Math.max(
          window.scrollY || 0,
          scrollingElement?.scrollTop || 0
        );

      if(currentScroll <= 0)
        return;

      restoringKeyboardScroll =
        true;

      /*
        Run inside the scroll event itself, not one requestAnimationFrame
        later. This removes Safari's caret pan before our layout code can
        learn the bogus offsetTop=219 geometry.
      */
      if(scrollingElement)
        scrollingElement.scrollTop = 0;

      document.documentElement.scrollTop =
        0;

      document.body.scrollTop =
        0;

      window.scrollTo(
        0,
        0
      );

      queueMicrotask(() => {
        restoringKeyboardScroll =
          false;
      });
    };

    const keyboardLayout = () => {
      if(this.screenDestroyed || !this.element.isConnected)return;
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
        this.playersListElem.style.height = Math.min(112, Math.max(52, this.element.clientHeight - 200)) + 'px';
        viewportRaf = requestAnimationFrame(() => {
          if (!keyboardFocused) return;
          this.settleTouchFocus?.();
          pinMessagesToBottom();
        });
        return;
      }
      /*
        Safari's typing/caret pan is NOT keyboard geometry.
        Never measure while either the document or the visual viewport is
        away from the real origin.
      */
      const offsetTop =
        Math.max(
          0,
          Number(
            viewport.offsetTop
          ) || 0
        );

      const pageScroll =
        Math.max(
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

      cancelAnimationFrame(
        viewportRaf
      );

      viewportRaf =
        requestAnimationFrame(() => {
          /*
            Re-check inside RAF. A character can make Safari start its
            caret pan between the event and this callback.
          */
          const rafOffsetTop =
            Math.max(
              0,
              Number(
                viewport.offsetTop
              ) || 0
            );

          const rafPageScroll =
            Math.max(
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

          const visibleHeight =
            Math.max(
              260,
              Number(
                viewport.height
              ) || App.height
            );

          const visibleBottom =
            visibleHeight;

          /*
            At origin, visualBottom is just viewport.height.
            This is the stable measurement that sits flush with
            the keyboard.
          */
          const keyboardInset =
            Math.max(
              0,
              closedVisibleBottom -
              visibleBottom
            );

          /*
            In normal Safari, focus fires BEFORE the keyboard has actually
            opened. Applying the accessory gap while keyboardInset is still
            0 moves the input during the very tap that is trying to focus
            it; that is the "jump once, keyboard opens on second tap" bug.

            In standalone mode, increase the clearance only as the viewport
            actually shrinks. In normal Safari, keep the existing >90px
            threshold. Both modes reach their existing final inset.
          */
          const accessoryGap = isStandaloneMode
            ? iosAccessoryGapLogical() * Math.min(1, keyboardInset / 90)
            : keyboardInset > 90 ? iosAccessoryGapLogical() : 0;

          stableKeyboardInset =
            Math.max(
              0,
              Math.min(
                App.height * 0.65,
                keyboardInset +
                accessoryGap
              )
            );

          applyStableKeyboardInset();

          requestAnimationFrame(pinMessagesToBottom);
        });
    };

    const onViewportChange = () => {
      if (fitted && keyboardFocused) { keyboardLayout(); return; }
      if(!keyboardFocused){refreshClosedBaseline();return;}

      /*
        If this is Safari's caret pan, restore origin and keep the already
        correct inset. Otherwise it is a genuine keyboard/opening resize.
      */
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
        /*
          Focus fires before the keyboard animation on iOS in the normal
          case, so grab the current closed bottom one last time.
        */
        refreshClosedBaseline();

        keyboardFocused = true;
        rememberChatEnd();
        stableKeyboardInset = 0;

        startKeyboardOpenTransition();

        keyboardLayout();

        /*
          Keyboard animation reports several intermediate viewport sizes.
        */
        window.setTimeout(
          keyboardLayout,
          60
        );

        window.setTimeout(
          keyboardLayout,
          180
        );

        window.setTimeout(
          keyboardLayout,
          320
        );
      }
    );

    this.input.addEventListener(
      'blur',
      () => {
        /*
          Stop trusting VisualViewport immediately.

          Safari can finish its keyboard-close / toolbar animation much
          later than the blur event. Re-assert the normal App.height and
          scroll origin several times while that animation settles. This
          prevents the chat from getting stuck halfway up the screen.
        */
        fitted?.reset();
        keyboardFocused = false;
        stableKeyboardInset = 0;
        restoringKeyboardScroll = false;

        stopKeyboardOpenTransition();

        /*
          If the keyboard is explicitly dismissed, close the floating
          emoji tray too. This leaves no invisible/interactive layer behind.
        */
        emojiPanel.style.display =
          'none';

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
          window.setTimeout(
            normalLayout,
            delay
          );
        }

        /*
          Do not learn the baseline during the keyboard-close animation.
          Wait until Safari has restored the closed visual viewport.
        */
        baselineRefreshTimer =
          window.setTimeout(
            () => {
              refreshClosedBaseline();
              normalLayout();
            },
            850
          );
      }
    );

    this.on('resize', () => {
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
    });

    const onVisibilityChange = () => {
      if (fitted && keyboardFocused && document.visibilityState === 'visible') keyboardLayout();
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

    this.keyboardCleanup = () => {
      fitted?.reset();
      keyboardFocused = false;
      stableKeyboardInset = 0;
      closeStylePicker?.();
      this.initialTouchFocusCleanup?.();
      cancelAnimationFrame(
        viewportRaf
      );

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

      this.element.style.transform =
        'translate3d(0, 0, 0)';

      this.element.style.paddingBottom =
        '0px';
      this.playersListElem.style.height = '112px';

      window.scrollTo(0, 0);

      this.keyboardCleanup =
        undefined;
    };

    this.installInitialTouchFocus();
    normalLayout();
    refreshClosedBaseline();

    requestAnimationFrame(
      () => {
        normalLayout();
        refreshClosedBaseline();
      }
    );

    for(const delay of [
      80,
      220,
      420,
      700
    ]) {
      window.setTimeout(
        () => {
          /*
            If our own chat input is already focused, keyboardLayout owns
            the geometry. Otherwise force the stable normal layout.
          */
          if(document.activeElement !== this.input)
            normalLayout();
        },
        delay
      );
    }

    this.finishChatJoin(socket, data[PacketDataKeys.MESSAGES]);

  }

  joinLeaveMessages: Record<string, HTMLElement> = Object.create(null);
  lastMessage!: {
    user?: any,
    senderKey?: string,
    divM?: HTMLElement,
    time?: HTMLElement
  }

  private renderGlobalBubble(msg: HTMLElement, text: string, type: number, objectId: string, isMe: boolean, messageStyle: number){
    let cleanText = noXSS(text);
    if(text.includes(`[${App.user.username}]`))
      cleanText = cleanText.replaceAll(`${App.user.username}`, `<span style="${App.settings.data.hideUsername ? 'filter: blur(5px)' : 'color: #ab1457; font-weight: bold'}">${App.user.username}</span>`);
    processEmojis(msg, cleanText, 23);
    applyMessageStyleBackground(msg, messageStyle);
    msg.className = 'bgc-bubble' + (isMe?' bgc-bubble-own':'') + (messageStyle?' bgc-bubble-custom':'');
    Object.assign(msg.style, {
      display:'block',width:messageStyle?'100%':'fit-content',maxWidth:'100%',minWidth:'0',
      padding:'7px 11px',borderRadius:'5px 13px 13px 13px',
      color:type==9?'#186400':type==11?'gray':type==17?'#113B81':type==27?'#940000':'#352b2e',userSelect:'text'
    });
    if(!messageStyle)msg.style.background = '#fffdf9';
  }

  private updateGlobalTime(group: {divM?:HTMLElement,time?:HTMLElement}, created: unknown, isMe:boolean){
    const timestamp = Number(created);
    if(!group.divM || !Number.isFinite(timestamp) || timestamp<=0 || !Number.isFinite(new Date(timestamp).getTime()))return;
    const time = group.time || document.createElement('span');
    group.time = time;
    time.className = 'bgc-time';
    time.textContent = formatDate(timestamp);
    time.style.textAlign = 'left';
    time.style.padding = '2px 3px 3px';
    time.style.userSelect = 'text';
    group.divM.appendChild(time);
  }

  private chatWindow?: ChatWindow;
  private readonly chatAuthors = new ChatAuthors();

  private readonly chatMessageIds = new Set<string>();
  addMessage(m: any, _deleteFirst = false) {
    if (this.lifecycleClosed || !m) return;
    const messageId = m[PacketDataKeys.OBJECT_ID];
    if (typeof messageId === 'string' && messageId) {
      if (this.chatMessageIds.has(messageId)) return;
      this.chatMessageIds.add(messageId);
    }
    m = this.chatAuthors.compact(m, PacketDataKeys.USER);
    this.chatHistory.push(m);
    if (!this.chatWindow) {
      this.chatWindow = new ChatWindow(this.messagesElem, (i, target, interrupted) => {
        if (interrupted) this.lastMessage = {};
        this.paintMessage(this.chatHistory[i], i, target);
      }, () => {
        this.lastMessage = {};
        this.joinLeaveMessages = Object.create(null);
      }, () => {
        for (const key of Object.keys(this.joinLeaveMessages)) {
          if (!this.joinLeaveMessages[key].isConnected) delete this.joinLeaveMessages[key];
        }
      });
    }
    const presence = [2,3].includes(Number(m[PacketDataKeys.MESSAGE_TYPE]));
    this.chatWindow.append(!this.renderingHistory && m[PacketDataKeys.USER]?.[PacketDataKeys.PLAYER_OBJECT_ID] === App.user.playerObjectId,
      presence ? m[PacketDataKeys.USER]?.[PacketDataKeys.USERNAME] : undefined);
  }

  private paintMessage(m: any, index: number, target: DocumentFragment) {
    const text = m[PacketDataKeys.TEXT];
    const type = m[PacketDataKeys.MESSAGE_TYPE];
    const sticker = m[PacketDataKeys.MESSAGE_STICKER];
    const messageStyle = normalizeMessageStyle(m[PacketDataKeys.MESSAGE_STYLE]);
    const user = m[PacketDataKeys.USER];
    const objectId = user ? user[PacketDataKeys.OBJECT_ID] : '';
    const playerObjectId = user ? user[PacketDataKeys.PLAYER_OBJECT_ID] : '';
    const username = user?.[PacketDataKeys.USERNAME] ?? '';
    const created = m[PacketDataKeys.CREATED];
    const isMe = playerObjectId === App.user.playerObjectId;
    const senderKey = String(playerObjectId || objectId || username);

    if(user ? type != 2 && type != 3 : user){
      const msg = document.createElement('span');
      msg.dataset.chatIndex = String(index);
      this.renderGlobalBubble(msg,text,type,objectId,isMe,messageStyle);
      if(this.lastMessage?.divM && (this.messagesElem.contains(this.lastMessage.divM) || target.contains(this.lastMessage.divM)) && this.lastMessage.senderKey === senderKey){
        const column = this.lastMessage.divM;
        if(messageStyle){column.classList.add('bgc-styled-column');column.style.width='min(82%,600px)';}
        if(this.lastMessage.time)column.insertBefore(msg,this.lastMessage.time);
        else column.appendChild(msg);
        this.updateGlobalTime(this.lastMessage,created,isMe);
      } else {
        const div = document.createElement('div');
        div.className = 'bgc-row' + (isMe?' bgc-row-own':'');
        Object.assign(div.style,{display:'flex',textAlign:'left',width:'100%',boxSizing:'border-box',alignItems:'flex-end'});
        const divM = document.createElement('div');
        divM.className = 'bgc-column';
        Object.assign(divM.style,{display:'flex',flexDirection:'column',justifyContent:'center',wordBreak:'normal',flex:'0 1 auto',minWidth:'0',width:'fit-content'});
        if(messageStyle){divM.classList.add('bgc-styled-column');divM.style.width='min(82%,600px)';}
        const avatar = document.createElement('img');
        avatar.className='bgc-avatar'; avatar.alt='';
        bindChatAvatar(avatar,user);
        avatar.style.borderRadius='100%';avatar.width=34;avatar.height=34;
        avatar.style.margin='0';avatar.style.flexShrink='0';
        avatar.onmousedown=e=>e.preventDefault();
        avatar.onclick=()=>ProfileInfo(playerObjectId);
        const nick = document.createElement('span');
        paintChatIdentity(nick, avatar, username, user, "message");
        if(username==App.user.username && App.settings.data.hideUsername)nick.style.filter='blur(5px)';
        nick.className='black bgc-nick';
        keepChatInputFocus(nick, this.input);
        nick.onclick=()=>this.addNickToInput(username);
        div.appendChild(avatar);div.appendChild(divM);divM.appendChild(nick);divM.appendChild(msg);
        target.appendChild(div);
        this.lastMessage={user,senderKey,divM};
        this.updateGlobalTime(this.lastMessage,created,isMe);
      }
    } else {
      const div = document.createElement('div');
      if(type==2||type==3){
        const nickElement=document.createElement('span');
        nickElement.textContent=username;
        if(App.settings.data.hideUsername && (username===App.user.username || text===App.user.username))nickElement.style.filter='blur(5px)';
        div.appendChild(document.createTextNode('Игрок '));
        div.appendChild(nickElement);
        div.appendChild(document.createTextNode(type==2?' вошёл':' вышел'));
      }else div.textContent=noXSS(text);
      div.dataset.chatIndex = String(index);
      div.className='bgc-system'+(type==2?' bgc-system-join':type==3?' bgc-system-leave':'');
      div.style.color=type==2?'#22640A':type==3?'#940000':'#392c31';
      div.style.userSelect='text';div.style.margin='3px';
      target.appendChild(div);
      this.lastMessage={};
      if(type==2||type==3){
        if(this.joinLeaveMessages[username])this.joinLeaveMessages[username].remove();
        this.joinLeaveMessages[username]=div;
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

    this.input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  sendMessage(message: string, options: { messageStyle?: MessageStyle, messageSticker?: boolean } = {}){
    if (!this.currentLoad(App.server.webSocket) || !App.server.canSend() || this.historySocket !== App.server.webSocket) return false;
    if(message.startsWith(App.settings.data.game.barmanEffect)){
      const symbols = "?!&@#%^~<>*";
      message = Array.from({ length: [...message].length-1 }, () => symbols[Math.random() * symbols.length | 0]).join("");
    }
    
    if(CommandManager.executeCommand(message)) return true;

    return App.server.send(PacketDataKeys.CHAT_MESSAGE_CREATE, {
      [PacketDataKeys.MESSAGE]: {
        [PacketDataKeys.MESSAGE_STYLE]: options.messageStyle ?? 0,
        [PacketDataKeys.MESSAGE_STICKER]: options.messageSticker ?? false,
        [PacketDataKeys.TEXT]: message
      }
    });
  }

  updateUsers(users: any[]){
    this.playersListElem.innerHTML = '';

    for(let i = 0; i < users.length; i++){
      const user = users[i];
      const username = user[PacketDataKeys.USERNAME];
      const playerUser = user[PacketDataKeys.PLAYER_USER];
      const playerObjectId = user[PacketDataKeys.PLAYER_OBJECT_ID];
      const div = document.createElement('div');
      div.className='bgc-online-user';
      div.style.display = 'flex';
      div.style.textAlign = 'left';
      div.style.alignItems = 'center';
      const avatar = document.createElement('img');
      bindChatAvatar(avatar,user);
      avatar.style.borderRadius = '100%'
      avatar.width = avatar.height = 25;
      avatar.className='bgc-avatar';
      avatar.alt='';
      avatar.style.margin = '0';
      avatar.style.flexShrink='0';
      avatar.onmousedown = e => e.preventDefault();
      avatar.onclick = () => ProfileInfo(playerObjectId);
      const nick = document.createElement('span');
      // if(user[PacketDataKeys.VIP]) {
      //   const img = createElement('img', { width: 20, height: 20, css: { verticalAlign: 'text-bottom' } });
      //   getTexture(`vip/0M.png`).then(e => img.src = e);
      //   nick.appendChild(img);
      // }
      paintChatIdentity(nick, avatar, username, user, "online");
      if(username == App.user.username && App.settings.data.hideUsername) nick.style.filter = 'blur(5px)';
      nick.className = 'black bgc-nick';
      keepChatInputFocus(nick, this.input);
      nick.onclick = () => this.addNickToInput(username);
      div.appendChild(avatar);
      div.appendChild(nick);
      this.playersListElem.appendChild(div);
    }
  }
  destroy(){
    this.earlyMessages = [];
    this.earlyUsers = undefined;
    this.chatWindow?.destroy();
    this.screenDestroyed = true;
    this.input?.blur();
    this.initialTouchFocusCleanup?.();
    this.keyboardCleanup?.();
    try{super.destroy();}finally{this.restoreGlobalViewportHost();}
  }

}
