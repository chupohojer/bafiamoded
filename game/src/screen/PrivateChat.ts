import { chatViewport } from "../utils/ChatViewport";
import { paintChatIdentity } from '../utils/ChatCosmetics';
import { keyboardFocusAnchor, keyboardDismissalGuard } from "../utils/KeyboardFocusAnchor";
import { ChatWindow, ChatAuthors } from "../utils/ChatWindow";
import { missingRoomSnapshotMessages } from "../utils/RoomStallWatch";
import PacketDataKeys from "../../../core/src/PacketDataKeys";
import { formatDate } from "../../../core/src/utils/format";
import { isIOS, isMobile } from "../../../core/src/utils/mobile";
import { noXSS } from "../../../core/src/utils/utils";
import App from "../App";
import ProfileInfo, { readPlayerProfile } from "../dialog/ProfileInfo";
import { MessageStyle } from "../enums";
import { createElement, keepChatInputFocus, insertAtCaret } from '../../../core/src/utils/DOM'
import { bindChatAvatar, getAvatarImg, getTexture, getDefaultAvatar } from "../utils/Resources";
import Friends from "./Friends";
import Screen from "./Screen";
import { applyMessageStyleBackground, currentUserHasVip, makeMessageStylePaletteButton, normalizeMessageStyle, openMessageStylePicker, readSelectedMessageStyle, saveSelectedMessageStyle } from "../utils/MessageStyleUI";

export default class PrivateChat extends Screen {
  messagesElem!: HTMLDivElement
  input!: HTMLInputElement
  emojiPanel!: HTMLDivElement;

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
  private renderingHistory = false;

  /*
    Private-chat delivery/read receipts.

    The server already provides PacketDataKeys.ACCEPTED for private
    messages and this screen already sends ACCEPT_MESSAGES when the chat
    opens. We only add the missing UI on top of that existing protocol.

    privateMessagesById lets us recognize a later status update for
    an already-rendered message instead of accidentally rendering the same
    message twice.
  */
  private privateMessagesById = new Map<string, any>();

  private receiptByMessageId =
    new Map<string, HTMLElement>();

  private latestReceiptMessageId?: string;

  private notificationReadBefore = 0;
  private notificationClearedBefore = 0;

  private confirmReadNotifications() {
    const before = this.notificationReadBefore;
    if(!before || before<=this.notificationClearedBefore || this.lifecycleClosed ||
      this.renderingHistory || App.screen!==this || document.visibilityState!=='visible' ||
      !this.historySocket || !this.currentLoad(this.historySocket)) return;
    const peer=String(this.friendUserObjectId??'');
    const friendship=String(this.friendObjectId??'');
    if(!peer || !friendship) return;
    const incoming=this.chatHistory.filter(m=>String(m?.[PacketDataKeys.PLAYER_OBJECT_ID]??'')===peer);
    const isAccepted=(v:unknown)=>v===true||v===1||v==='1'||String(v??'').toLowerCase()==='true';
    // The local send of ACCEPT_MESSAGES is not a server acknowledgement.
    if(!incoming.length || !incoming.every(m=>m[PacketDataKeys.OBJECT_ID] && isAccepted(m[PacketDataKeys.ACCEPTED]))) return;
    this.notificationClearedBefore=before;
    void App.closeConfirmedPrivateNotifications([{friendship,player:peer,before}]);
  }



  constructor(
    public friendObjectId: string,
    public friendUserObjectId: string,
    public user: any,
    public navigation: {
      onBack?: () => void
    } = {}
  ){
    super('PrivateChat', true);

    /*
      IMPORTANT FOR SAFARI:
      If the previous screen had an input focused, iOS can keep that
      keyboard/focus alive while the new Screen is being mounted.

      That is exactly the state where PrivateChat could open as a full
      black page: Safari is still trying to keep an OLD input visible
      while we are replacing the screen underneath it.

      Close any previous-screen keyboard FIRST. Only after that do we
      restore the document origin.
    */
    const previousActive =
      document.activeElement as HTMLElement | null;

    if(
      previousActive &&
      previousActive !== document.body &&
      typeof previousActive.blur === 'function'
    ) {
      previousActive.blur();
    }

    const restoreDocumentOrigin = () => {
      if(!this.element.isConnected)return;
      /*
        Do not fight Safari while some other editable field is still
        focused during the keyboard-close animation.
      */
      const active =
        document.activeElement as HTMLElement | null;

      const editableStillFocused =
        active instanceof HTMLInputElement ||
        active instanceof HTMLTextAreaElement ||
        Boolean(active?.isContentEditable);

      if(editableStillFocused)
        return;

      this.element.style.transform =
        'translate3d(0, 0, 0)';

      this.element.style.height =
        App.height + 'px';

      this.element.style.maxHeight =
        App.height + 'px';

      window.scrollTo(0, 0);

      const scrollingElement =
        document.scrollingElement;

      if(scrollingElement) {
        scrollingElement.scrollTop = 0;
        scrollingElement.scrollLeft = 0;
      }

      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
      this.normalizePrivateViewportHost();
    };

    /*
      Safari keyboard dismissal is animated, so re-assert the normal
      entry position while it settles.
    */
    this.chatFrame(
      restoreDocumentOrigin
    );

    for(const delay of [
      60,
      160,
      320,
      520
    ]) {
      this.chatDelay(
        restoreDocumentOrigin,
        delay
      );
    }

    App.title = user[PacketDataKeys.USERNAME];

    /*
      Keep the normal Bafia screen height when the keyboard is CLOSED.
      We deliberately use App.height here because the rest of the game
      already sizes itself with that value and it correctly fills the
      Safari content area on this project.

      Previous keyboard fixes replaced this with innerHeight/100dvh and
      that was the source of the big black strip.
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

    this.element.id='bafia-private-chat';
    const privateStyle=document.createElement('style');privateStyle.textContent=`#bafia-private-chat{background:linear-gradient(160deg,#f3efea,#eae2da);color:#392c31;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif}
#bafia-private-chat .bpc-header{height:auto;min-height:68px;display:grid;grid-template-columns:48px minmax(0,1fr) 48px;align-items:center;gap:8px;padding:7px 12px;box-sizing:border-box;background:linear-gradient(105deg,#c73b44,#a92a34);border-bottom:1px solid #973039;color:#fff5ef}
#bafia-private-chat button.bpc-back{display:grid;place-items:center;width:40px;height:40px;min-height:40px;padding:0;margin:0;flex:0 0 40px;border:1px solid #ec8d8e75;border-radius:10px;background:#9c26346b;box-shadow:none;cursor:pointer;touch-action:manipulation}
#bafia-private-chat button.bpc-back:enabled:hover,#bafia-private-chat button.bpc-back:enabled:active{background:#90232ec9;transform:none}
#bafia-private-chat .bpc-back img{width:21px;height:21px;object-fit:contain}
#bafia-private-chat .bpc-peer-details{min-width:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;text-align:center}
#bafia-private-chat .bpc-title{display:block;width:100%;min-width:0;margin:0;font-size:19px;font-weight:750;letter-spacing:-.02em;line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:center;color:#fff5ef}
#bafia-private-chat .bpc-peer-status{display:flex;align-items:center;justify-content:center;gap:6px;max-width:100%;font-size:13px;font-weight:500;line-height:1.2;color:#f0d7d2;white-space:nowrap}
#bafia-private-chat .bpc-peer-status::before{content:'';width:8px;height:8px;border-radius:50%;background:#d7c5c6;flex:none}
#bafia-private-chat .bpc-peer-status[data-state="online"]{color:#e4f6dd}
#bafia-private-chat .bpc-peer-status[data-state="online"]::before{background:#a8e29b}
#bafia-private-chat .bpc-peer-status[data-state="typing"]{color:#e4f6dd;font-weight:650}
#bafia-private-chat .bpc-peer-status[data-state="typing"]::before{background:#a8e29b}
#bafia-private-chat .bpc-peer-photo{display:block;width:48px;height:48px;padding:0;border:1px solid #e8c1aa;border-radius:50%;overflow:hidden;background:#5b3e44;box-sizing:border-box;cursor:pointer;box-shadow:none}
#bafia-private-chat .bpc-peer-photo img{display:block;width:100%;height:100%;object-fit:cover;border-radius:50%}
#bafia-private-chat .bpc-peer-photo:focus-visible{outline:2px solid #f4c5bd;outline-offset:2px}
#bafia-private-chat .bpc-messages{padding:10px 12px 6px;scrollbar-width:thin;scrollbar-color:#bba7a1 transparent}
#bafia-private-chat .bpc-row{flex:0 0 auto;gap:8px;margin-top:8px;min-width:0;justify-content:flex-start}
#bafia-private-chat .bpc-row-own{flex-direction:row-reverse}
#bafia-private-chat .bpc-avatar{display:block;border:1px solid #c8afa5;box-sizing:border-box;object-fit:cover;background:#d9cbc4;cursor:pointer}
#bafia-private-chat .bpc-column{gap:3px;max-width:min(82%,600px);min-width:0;align-items:flex-start;line-height:1.36}
#bafia-private-chat .bpc-row-own .bpc-column{align-items:flex-end}
#bafia-private-chat .bpc-column.bpc-styled-column{flex:0 1 auto}
#bafia-private-chat .bpc-column .bpc-bubble-custom{align-self:stretch;box-shadow:none}
#bafia-private-chat .bpc-nick{display:block;max-width:100%;font-size:12px;font-weight:700;color:#685154;line-height:1.2;overflow-wrap:anywhere;cursor:pointer;margin:0 3px 1px}
#bafia-private-chat .bpc-row-own .bpc-nick{color:#a33a49}
#bafia-private-chat .bpc-bubble{font-size:16px;line-height:1.38;color:#352b2e;white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word;box-sizing:border-box;border:1px solid #d6c8c0;box-shadow:0 1px 2px #49312a0b}
#bafia-private-chat .bpc-bubble-custom{border-color:#7f64542b}
#bafia-private-chat .bpc-bubble img{display:inline-block;width:23px;height:23px;vertical-align:middle;object-fit:contain;margin:0 2px}
#bafia-private-chat .bpc-time{flex:0 0 auto;width:100%;box-sizing:border-box;font-size:11px;line-height:1.22;font-variant-numeric:tabular-nums;color:#857575}
#bafia-private-chat .bpc-time span{white-space:normal}
#bafia-private-chat .bpc-footer{background:#f3ebe5;border-top:1px solid #d9c7bd;box-sizing:border-box;box-shadow:0 -3px 9px #46342a0b}
#bafia-private-chat .bpc-composer{gap:7px;padding:7px 9px;box-sizing:border-box}
#bafia-private-chat .bpc-composer input.bpc-input{height:44px;max-height:44px;min-height:44px;box-sizing:border-box;border:1px solid #cfbdb2;border-radius:13px;outline:none;padding:0 12px;background:#fffdf9;color:#352b30;box-shadow:inset 0 1px 1px #4f30220b}
#bafia-private-chat .bpc-composer input.bpc-input:focus{border-color:#c15360;box-shadow:0 0 0 1px #d4a1a6}
#bafia-private-chat .bpc-input::placeholder{color:#92817c}
#bafia-private-chat .bpc-composer .bpc-emoji,#bafia-private-chat .bpc-composer .bpc-send,#bafia-private-chat .bpc-composer .bpc-palette{width:44px;height:44px;min-width:44px;min-height:44px;flex:0 0 44px;box-sizing:border-box;border-radius:12px;cursor:pointer;object-fit:contain;touch-action:manipulation}
#bafia-private-chat .bpc-composer .bpc-emoji{background:#fff8f1;border:1px solid #d6c1b5;padding:6px}
#bafia-private-chat .bpc-composer .bpc-send-hit{display:contents}
#bafia-private-chat .bpc-composer .bpc-send-hit.is-mobile{display:flex;align-items:center;box-sizing:border-box;width:72px;height:48px;flex:0 0 72px;margin-inline:-7px -9px;padding-inline:7px 9px;touch-action:none;cursor:pointer}
#bafia-private-chat .bpc-composer .bpc-send-hit.is-mobile .bpc-send{width:56px;min-width:56px;height:48px;min-height:48px;flex:0 0 56px}
#bafia-private-chat .bpc-composer.is-mobile input.bpc-input{height:48px;min-height:48px;max-height:48px}
#bafia-private-chat .bpc-composer.is-mobile :is(.bpc-emoji,.bpc-palette){width:48px!important;height:48px!important;min-width:48px;min-height:48px;flex:0 0 48px}
#bafia-private-chat .bpc-composer .bpc-send{background:linear-gradient(120deg,#c63c45,#aa2d38);border:1px solid #d9626b;padding:10px;box-shadow:0 2px 5px #6a29302a}
#bafia-private-chat .bpc-composer button.bpc-palette{background:#fff8f1;border:1px solid #d6c1b5;padding:4px}
#bafia-private-chat .bpc-emoji-panel{border:1px solid #ceb7aa;border-bottom:0;scrollbar-width:thin}
#bafia-private-chat .bpc-emoji-panel img{background:#fffaf4;border:1px solid #e3d5cb;border-radius:8px;box-sizing:border-box;padding:3px}
#bafia-private-chat button.bpc-back:focus-visible,#bafia-private-chat .bpc-send:focus-visible,#bafia-private-chat .bpc-emoji:focus-visible,#bafia-private-chat .bpc-palette:focus-visible{outline:2px solid #e18a8c;outline-offset:2px}`;this.element.appendChild(privateStyle);

    const header = document.createElement('div');
    header.className="header bpc-header";
    header.style.flexShrink = '0';
    this.element.appendChild(header);
    const back = document.createElement('button');
    back.className="back bpc-back";back.setAttribute("aria-label","Назад");
    back.onclick = () => this.emit('back');
    header.appendChild(back);
    const backImg = document.createElement('img');
    backImg.width = 24;
    getTexture(`ui/Jb.png`).then(e => backImg.src = e);
    back.appendChild(backImg);
    const title = document.createElement('label');title.className="bpc-title";
    title.textContent = user[PacketDataKeys.USERNAME];
    this.peerHeaderName=title;
    const details=document.createElement('div');details.className='bpc-peer-details';
    const status=document.createElement('span');status.className='bpc-peer-status';
    this.peerHeaderStatus=status;this.showPeerStatus(user[PacketDataKeys.IS_ONLINE]);
    details.append(title,status);header.appendChild(details);
    const avatarButton=document.createElement('button');avatarButton.type='button';avatarButton.className='bpc-peer-photo';
    avatarButton.setAttribute('aria-label','Открыть профиль собеседника');avatarButton.onclick=()=>void this.openPeerProfile();
    const avatar=document.createElement('img');avatar.alt='';this.peerHeaderAvatar=avatar;
    avatarButton.appendChild(avatar);header.appendChild(avatarButton);this.showPeerAvatar(user);
    paintChatIdentity(title, avatar, user[PacketDataKeys.USERNAME], user, "header");

    this.on('back', () => {
      /*
        Never carry PrivateChat's keyboard/focus into Friends.
        Without this, Safari can mount the next screen while the old input
        is still the keyboard target.
      */
      this.input?.blur();
      this.keyboardCleanup?.();

      window.scrollTo(0, 0);

      /*
        When PrivateChat was opened from a profile over an active Room,
        return directly to that room instead of going through Friends.
        All ordinary PrivateChat entry points keep the old Friends behavior.
      */
      if(this.navigation.onBack) {
        this.navigation.onBack();
        return;
      }

      App.screen = new Friends();
    });

    this.on('message', data => {
      this.readPeerTypingPacket(data);
      // Only during first load, on this socket, with explicit friendship.
      if (!this.input && this.currentLoad(App.server.webSocket) &&
          data?.[PacketDataKeys.TYPE] === 'pcmr' &&
          data[PacketDataKeys.FRIENDSHIP] === this.friendObjectId &&
          this.friendObjectId && data[PacketDataKeys.MESSAGE]) {
        this.earlyDirect.push(data[PacketDataKeys.MESSAGE]);
      }
    });
    this.init();
  }

  private clearVisibleReceipt(){
    const messageId =
      this.latestReceiptMessageId;

    if(!messageId)
      return;

    const receipt =
      this.receiptByMessageId.get(
        messageId
      );

    /*
      The receipt is useful only for the latest unanswered own message.
      Remove the old DOM node as well as its mapping; deleting only the map
      was the reason old checkmarks stayed visible forever.
    */
    receipt?.remove();

    this.receiptByMessageId.delete(
      messageId
    );

    this.latestReceiptMessageId =
      undefined;
  }

  private setReceiptState(
    receipt: HTMLElement,
    accepted: unknown
  ){
    const isRead =
      accepted === true ||
      accepted === 1 ||
      accepted === '1' ||
      String(accepted ?? '')
        .toLowerCase() ===
        'true';

    receipt.textContent =
      isRead
        ? '✓✓'
        : '✓';

    receipt.title =
      isRead
        ? 'Прочитано'
        : 'Отправлено, не прочитано';

    receipt.style.color = isRead?"#64816d":"#8d7a79";

    receipt.style.fontWeight =
      '600';

    receipt.style.whiteSpace =
      'nowrap';

    /*
      The official Android checks sit very close to each other.
    */
    receipt.style.letterSpacing =
      isRead
        ? '-3px'
        : '0';

    receipt.style.marginLeft =
      isRead
        ? '3px'
        : '4px';

    receipt.style.transform =
      'translateY(-1px)';
  }

  private renderDateAndReceipt(
    elem: HTMLElement,
    dateText: string,
    isMe: boolean,
    accepted: unknown,
    objectId?: string
  ){
    elem.innerHTML =
      '';

    elem.style.display =
      'flex';

    elem.style.alignItems =
      'center';

    elem.style.justifyContent = isMe?"flex-end":"flex-start";

    elem.style.gap =
      '3px';

    elem.style.textAlign = isMe?"right":"left";

    elem.style.padding = "2px 42px 3px";

    elem.style.boxSizing =
      'border-box';

    elem.className="bpc-time";elem.style.color="#857575";

    const date =
      document.createElement('span');

    date.textContent =
      noXSS(dateText);

    elem.appendChild(
      date
    );

    if(
      !isMe ||
      !objectId || this.chatHistory.at(-1)?.[PacketDataKeys.OBJECT_ID] !== objectId
    ) {
      return;
    }

    /*
      Only ONE receipt is ever visible in the whole private chat:
      the latest own message, as long as nobody has replied after it.
    */
    this.clearVisibleReceipt();

    const receipt =
      document.createElement('span');

    receipt.setAttribute(
      'aria-label',
      'Статус сообщения'
    );

    this.setReceiptState(
      receipt,
      accepted
    );

    elem.appendChild(
      receipt
    );

    /*
      Track exactly one visible receipt globally. If another own message is
      sent, renderDateAndReceipt() removes this one before attaching the new
      receipt to the newer message.
    */
    this.latestReceiptMessageId =
      objectId;

    this.receiptByMessageId.set(
      objectId,
      receipt
    );
  }

  private updateReceiptForCurrentOwnBlock(
    objectId: string,
    created: number,
    accepted: unknown
  ){
    const elem =
      this.lastMessageDate?.elem;

    if(!elem)
      return;

    const dateText =
      `${formatDate(created)}`;

    this.renderDateAndReceipt(
      elem,
      dateText,
      true,
      accepted,
      objectId
    );
  }

  private tryUpdateExistingReceipt(
    message: any
  ){
    if(!message)
      return false;

    const objectId =
      message[
        PacketDataKeys.OBJECT_ID
      ];

    if(
      !objectId ||
      !this.privateMessagesById.has(
        objectId
      )
    ) {
      return false;
    }

    const saved = this.privateMessagesById.get(objectId);
    if (PacketDataKeys.ACCEPTED in message) saved[PacketDataKeys.ACCEPTED] = message[PacketDataKeys.ACCEPTED];
    else return true;
    const receipt =
      this.receiptByMessageId.get(
        objectId
      );

    if(receipt) {
      this.setReceiptState(
        receipt,
        message[
          PacketDataKeys.ACCEPTED
        ]
      );
    }

    /*
      Even if this was an older message in the same sender block and no
      longer owns the visible receipt, its objectId is already rendered.
      Do not duplicate its text.
    */
    return true;
  }

  private chatTimers = new Set<number>();
  private chatFrames = new Set<number>();

  private chatDelay(callback: () => void, delay: number) {
    if (this.lifecycleClosed) return 0;
    const id = window.setTimeout(() => {
      this.chatTimers.delete(id);
      if (!this.lifecycleClosed) callback();
    }, delay);
    this.chatTimers.add(id);
    return id;
  }

  private clearChatDelay(id: number) {
    if (this.chatTimers.delete(id)) window.clearTimeout(id);
  }

  private chatFrame(callback: FrameRequestCallback) {
    if (this.lifecycleClosed) return 0;
    const id = requestAnimationFrame(time => {
      this.chatFrames.delete(id);
      if (!this.lifecycleClosed) callback(time);
    });
    this.chatFrames.add(id);
    return id;
  }

  private clearChatFrame(id: number) {
    if (this.chatFrames.delete(id)) cancelAnimationFrame(id);
  }

  private historySocket?: WebSocket;
  private chatHistory: any[] = [];
  private readonly earlyDirect: any[] = [];

  
  private peerHeaderName!: HTMLLabelElement;
  private peerHeaderStatus!: HTMLElement;
  private peerHeaderAvatar!: HTMLImageElement;
  private peerHeaderPhotoKey = '';
  private peerPresencePending?: Promise<void>;
  private peerProfileOpening = false;

  
  private peerTyping = false;
  private peerOnlineValue: unknown = null;
  private lastTypingSent = -Infinity;

  private renderPeerPresence() {
    const value=this.peerOnlineValue;
    const online=value===true || value===1 || value==='1';
    const offline=value===false || value===0 || value==='0';
    this.peerHeaderStatus.dataset.state=this.peerTyping?'typing':online?'online':offline?'offline':'unknown';
    this.peerHeaderStatus.textContent=this.peerTyping?'Печатает…':online?'В сети':offline?'Не в сети':'Статус уточняется';
  }

  private showPeerStatus(value: unknown) {
    this.peerOnlineValue=value;
    this.renderPeerPresence();
  }

  private setPeerTyping(typing: boolean) {
    this.removeTimeout('private-peer-typing');
    this.peerTyping=typing;
    if(typing){
      this.peerOnlineValue=true;
      this.setTimeout('private-peer-typing',()=>this.setPeerTyping(false),12000);
    }
    this.renderPeerPresence();
  }

  private readPeerTypingPacket(data: any) {
    const type=data?.[PacketDataKeys.TYPE];
    if(type!=='pruit'&&type!=='pruint')return;
    const socket=App.server.webSocket;
    if(this.lifecycleClosed || this.loadSocket!==socket || !App.server.currentSocket(socket))return;
    const friend=data[PacketDataKeys.FRIENDSHIP];
    if(typeof friend==='string'&&friend!==this.friendObjectId)return;
    const origin=data[PacketDataKeys.PLAYER_OBJECT_ID]??data[PacketDataKeys.USER]?.[PacketDataKeys.PLAYER_OBJECT_ID];
    if(typeof origin==='string'&&origin!==this.friendUserObjectId)return;
    this.setPeerTyping(type==='pruit');
  }

  private notifyPeerTyping() {
    const socket=App.server.webSocket;
    if(!this.input?.value.trim()||!this.friendObjectId||this.historySocket!==socket||!this.currentLoad(socket)||!App.server.canSend())return;
    const now=performance.now();
    if(now-this.lastTypingSent<3000)return;
    // The official Android client sends only pruit + friendship ID; the server emits pruint.
    if(App.server.send('pruit',{[PacketDataKeys.FRIENDSHIP]:this.friendObjectId}))this.lastTypingSent=now;
  }

  private showPeerAvatar(peer: any) {
    const target=String(this.friendUserObjectId??'');
    const data={...peer,[PacketDataKeys.PLAYER_OBJECT_ID]:target};
    const key=JSON.stringify([target,data[PacketDataKeys.PHOTO]??data.photo??'']);
    if(this.peerHeaderPhotoKey===key)return;
    this.peerHeaderPhotoKey=key;
    this.peerHeaderAvatar.dataset.bafiaAvatarId=target;
    this.peerHeaderAvatar.dataset.bafiaAvatarPhoto=String(data[PacketDataKeys.PHOTO]??data.photo??'').trim();
    getDefaultAvatar().then(src=>{
      if(!this.lifecycleClosed&&this.peerHeaderPhotoKey===key&&src&&!this.peerHeaderAvatar.getAttribute('src'))this.peerHeaderAvatar.src=src;
    }).catch(()=>{});
    this.peerHeaderAvatar.onerror=()=>{
      const fallback=App.resources.defaultAvatar_local;
      if(fallback&&this.peerHeaderAvatar.getAttribute('src')!==fallback)this.peerHeaderAvatar.src=fallback;
    };
    getAvatarImg(data).then(src=>{
      if(!this.lifecycleClosed&&this.peerHeaderPhotoKey===key&&src)this.peerHeaderAvatar.src=src;
    }).catch(()=>{});
  }

  private startPeerPresence(socket: WebSocket) {
    this.removeTimeout('private-peer-presence');
    const signal=this.network.signal;
    const valid=()=>!signal.aborted&&this.currentLoad(socket)&&this.historySocket===socket;
    const schedule=(delay:number)=>{if(valid())this.setTimeout('private-peer-presence',poll,delay);};
    const poll=()=>{
      if(!valid()){if(!this.lifecycleClosed&&!signal.aborted)this.showPeerStatus(null);return;}
      if(document.visibilityState==='hidden'||App.boxs.length||this.peerPresencePending||!App.server.canSend()){
        schedule(8000);return;
      }
      const server=App.server;
      const task=(async()=>{
        let delay=8000;
        try{
          const result=await readPlayerProfile(server,PacketDataKeys,String(this.friendUserObjectId??''),String(App.user?.objectId??''),String(App.user?.token??''),false,signal);
          if(!valid()||App.server!==server)return;
          if(result.kind==='ok'){
            const peer=result.data?.[PacketDataKeys.USER_PROFILE]?.[PacketDataKeys.PROFILE_USER_DATA];
            if(peer){
              this.showPeerStatus(peer[PacketDataKeys.IS_ONLINE]);
              if(typeof peer[PacketDataKeys.USERNAME]==="string" && (String(peer[PacketDataKeys.PLAYER_OBJECT_ID] ?? "") === String(this.friendUserObjectId) || String(peer[PacketDataKeys.OBJECT_ID] ?? "") === String(this.friendUserObjectId))) {
                paintChatIdentity(this.peerHeaderName, this.peerHeaderAvatar, peer[PacketDataKeys.USERNAME], peer, "header");
              }
              this.showPeerAvatar(peer);
            }else this.showPeerStatus(null);
          }else if(result.kind!=='busy'&&result.kind!=='cancelled'){
            this.showPeerStatus(null);delay=30000;
          }
        }finally{if(valid())schedule(delay);}
      })();
      this.peerPresencePending=task;
      void task.catch(()=>{if(valid())this.showPeerStatus(null);}).finally(()=>{if(this.peerPresencePending===task)this.peerPresencePending=undefined;});
    };
    schedule(0);
  }

  private async openPeerProfile() {
    if(this.peerProfileOpening||this.lifecycleClosed)return;
    this.peerProfileOpening=true;
    try{
      await this.peerPresencePending?.catch(()=>{});
      if(!this.lifecycleClosed&&App.screen===this)await ProfileInfo(this.friendUserObjectId);
    }finally{this.peerProfileOpening=false;}
  }

  reconnect() { void this.init(); }

  async init() {
    if (!this.beginLoad()) return;
    const socket = App.server.webSocket;
    this.setPeerTyping(false);
    this.lastTypingSent=-Infinity;
    if(this.historySocket)this.showPeerStatus(null);
    this.removeTimeout('private-peer-presence');
    this.historySocket = undefined;
    this.earlyDirect.length = 0;
    this.notificationReadBefore = Date.now();
    const requested = App.server.send(PacketDataKeys.ADD_CLIENT_TO_PRIVATE_CHAT, {
      [PacketDataKeys.USER_OBJECT_ID]: App.user.objectId,
      [PacketDataKeys.TOKEN]: App.user.token,
      [PacketDataKeys.FRIENDSHIP]: this.friendObjectId
    });
    const data = requested ? await this.readPacket("pcmsr", 10000, packet => {
      const peer = packet[PacketDataKeys.FRIENDSHIP];
      return typeof peer !== "string" || peer === this.friendObjectId;
    }) : null;
    if (this.lifecycleClosed || this.loadSocket !== socket) return;
    if (!requested || !this.currentLoad(socket) || !Array.isArray(data?.[PacketDataKeys.MESSAGES])) {
      if (!requested) this.loadSocket = undefined;
      this.networkError("Не удалось загрузить сообщения.", () => void this.init());
      return;
    }
    this.historySocket = socket;
    this.startPeerPresence(socket);
    if (this.input) {
      // Keep the composer, selection, keyboard handlers and unsent text intact.
      const history = data[PacketDataKeys.MESSAGES];
      const seen = new Set(this.chatHistory.map(m => m[PacketDataKeys.OBJECT_ID]).filter(Boolean));
      this.renderingHistory = true;
      try {
        for (const m of missingRoomSnapshotMessages(this.chatHistory, history)) {
          const id = m?.[PacketDataKeys.OBJECT_ID];
          if (m && this.tryUpdateExistingReceipt(m)) continue;
          if (!m || (id && seen.has(id))) continue;
          if (id) seen.add(id);
          this.addMessage(m, false);
        }
      } finally {
        this.renderingHistory = false;
      }
      App.server.send(PacketDataKeys.ACCEPT_MESSAGES, {[PacketDataKeys.FRIENDSHIP]:this.friendObjectId});
      this.confirmReadNotifications();
      return;
    }
    this.element.style.transform =
      'translate3d(0, 0, 0)';

    this.element.style.height =
      App.height + 'px';

    this.element.style.maxHeight =
      App.height + 'px';

    this.messagesElem = document.createElement('div');this.messagesElem.className="bpc-messages";

    /*
      Only the message list scrolls.
      flex:1 makes it automatically consume the exact space left between
      the header and composer on every iPhone size.
    */
    this.messagesElem.style.flex = '1 1 auto';
    this.messagesElem.style.minHeight = '0';
    this.messagesElem.style.height = 'auto';
    this.messagesElem.style.textAlign = 'left';
    this.messagesElem.style.overflowX = 'hidden';
    this.messagesElem.style.overflowY = 'auto';
    this.messagesElem.style.setProperty('-webkit-overflow-scrolling', 'touch');
    this.messagesElem.style.overscrollBehavior = 'contain';
    this.messagesElem.style.margin = '0';
    this.messagesElem.style.outline = 'none';
    this.messagesElem.style.borderRadius = '0';
    this.messagesElem.style.background = 'transparent';
    this.messagesElem.style.display = 'flex';
    this.messagesElem.style.flexDirection = 'column';
    this.messagesElem.style.justifyContent = 'flex-start';
    this.messagesElem.style.boxSizing = 'border-box';
    this.element.appendChild(this.messagesElem);

    

    const footer = createElement('div', {className:"bpc-footer",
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
    const footer2 = createElement('div', {className:"bpc-composer",
      css: {
        display: 'flex',
        alignItems: 'center',
        width: '100%',
        flexShrink: '0',
        boxSizing: 'border-box'
      },
      appendTo: footer
    });

    let lastValue = '';
    this.input = document.createElement('input');
    this.input.className="input-chat bpc-input";
    this.input.type = `text`;
    this.input.placeholder = `Сообщение`;

    /*
      16px prevents Safari input auto-zoom.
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

        /*
          Enter must keep the keyboard open, like the original app.
        */
        this.input.focus({
          preventScroll: true
        });
      }
    });
    
    /*
      Emoji tray must NOT participate in flex layout.

      The old tray increased footer height while iOS was animating the
      keyboard/VisualViewport. That could trigger the "everything dark /
      spinning / broken" Safari state.

      Float it above the composer instead: opening it changes zero layout
      dimensions.
    */
    this.emojiPanel = createElement('div', {className:"bpc-emoji-panel",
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
        appendTo: this.emojiPanel
      });

      img.draggable = false;

      getTexture(`emoji/${e}.png`)
        .then(src => img.src = src);

      /*
        pointerdown keeps Safari from moving focus away from the input
        before we insert the emoji.
      */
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

    const emojiBtn = createElement('img', {className:"bpc-emoji",
      width: isMobile() ? 40 : 25,
      height: isMobile() ? 40 : 25,
      css: {
        flexShrink: '0',
        cursor: 'pointer',
        touchAction: 'manipulation'
      },
      appendTo: footer2
    });

    emojiBtn.draggable = false;emojiBtn.alt="Эмодзи";emojiBtn.setAttribute("aria-label","Эмодзи");

    getTexture('emoji/sm1.png')
      .then(src => emojiBtn.src = src);

    /*
      Toggle on pointerdown, not click.
      This prevents the button from blurring the text field and avoids
      Safari starting a keyboard-close animation at the same time as the
      emoji tray opens.
    */
    emojiBtn.onpointerdown = event => {
      event.preventDefault();

      const opening =
        this.emojiPanel.style.display === 'none';

      this.emojiPanel.style.display =
        opening ? 'flex' : 'none';

      if(
        document.activeElement ===
        this.input
      ) {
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
    sendHit.className = "bpc-send-hit";
    footer2.classList.toggle("is-mobile", isMobile());
    sendHit.classList.toggle("is-mobile", isMobile());
    footer2.appendChild(sendHit);
    const sendBtn = createElement('img', {className:"bpc-send",
      width: isMobile() ? 40 : 25, height: isMobile() ? 40 : 25,
      css: {},
      appendTo: sendHit
    });
    sendBtn.src='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#fff8f1" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 3 10 14M21 3l-7 18-4-7-7-4 18-7z"/></svg>');
    sendBtn.alt="Отправить";sendBtn.setAttribute("aria-label","Отправить сообщение");sendBtn.setAttribute("role","button");sendBtn.tabIndex=0;

    /*
      iOS send arrow
      --------------
      The 20px accessory clearance now places the arrow in the page-owned
      area, but iPhone Safari is still more reliable on TOUCHSTART than on
      pointerdown for this control.

      This is the same event strategy that was sending successfully in the
      previous accessory-gap test. Do not touch keyboard geometry or
      message scrolling here.
    */
    sendBtn.draggable = false;
    sendBtn.style.flexShrink = '0';
    sendBtn.style.touchAction = 'none';
    sendBtn.style.userSelect = 'none';

    let sendTouchLocked = false;

    const sendFromArrow =
      (event: Event) => {
        event.preventDefault();
        event.stopPropagation();

        if(sendTouchLocked)
          return;

        sendTouchLocked = true;

        sendCurrentMessage();

        /*
          touchstart.preventDefault() should preserve focus. Only restore it
          if WebKit actually moved focus away.
        */
        this.chatFrame(() => {
          if(
            document.activeElement !==
            this.input
          ) {
            this.input.focus({
              preventScroll: true
            });
          }
        });

        this.chatDelay(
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

    /*
      Desktop / mouse fallback. Touch is already handled above.
    */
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

    sendBtn.addEventListener("keydown",event=>{if(event.key==="Enter"||event.key===" "){sendFromArrow(event);}});
    const paletteBtn = makeMessageStylePaletteButton();paletteBtn.classList.add("bpc-palette");
    footer2.appendChild(paletteBtn);

    let closeStylePicker: (() => void) | undefined;

    const openStylePicker = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();

      if(!currentUserHasVip() || this.input.value.length > 0) return;

      this.emojiPanel.style.display = 'none';
      this.input.blur();
      closeStylePicker?.();

      this.chatDelay(() => {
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

    this.input.addEventListener('input', updateComposerAction);
    this.input.addEventListener('input',event=>{if(event.isTrusted)this.notifyPeerTyping();});
    updateComposerAction();

    this.on('message', data => {
      if (!this.currentLoad(App.server.webSocket)) return;
      const peer = data[PacketDataKeys.FRIENDSHIP];
      if (typeof peer === "string" && peer !== this.friendObjectId) return;
      const packetMessage =
        data[
          PacketDataKeys.MESSAGE
        ];

      /*
        Some server builds send an updated private-message object after the
        recipient accepts/reads it. If it is an objectId we already drew,
        this is a receipt update, not a new chat line.
      */
      const updatedExisting =
        this.tryUpdateExistingReceipt(
          packetMessage
        );

      const packetMessages =
        data[
          PacketDataKeys.MESSAGES
        ];

      if(
        Array.isArray(
          packetMessages
        )
      ) {
        for(
          const message of
          packetMessages
        ) {
          this.tryUpdateExistingReceipt(
            message
          );
        }
      }

      if(
        data[PacketDataKeys.TYPE] ==
          "pcmr"
      ){
        if(!updatedExisting) {
          if(String(packetMessage?.[PacketDataKeys.PLAYER_OBJECT_ID]??'')===String(this.friendUserObjectId))this.setPeerTyping(false);
          this.addMessage(packetMessage);
        }
      }
      if(updatedExisting || Array.isArray(packetMessages)) this.confirmReadNotifications();
    });

    /*
      iOS Safari keyboard handling
      ============================

      Key rule: when keyboard is CLOSED, do NOT use VisualViewport for
      screen sizing at all. App.height remains the source of truth.

      Safari/iOS 26 currently has WebKit regressions where
      visualViewport.offsetTop/height can stay stale after keyboard close.
      That was why the previous fixes could leave the chat frozen/short.

      We consult VisualViewport ONLY while the input is focused.
    */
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

    /*
      SMALL iOS NATIVE-ACCESSORY CLEARANCE
      ====================================
      Keep v19 keyboard behavior unchanged and only raise the whole
      composer by ~20 real viewport pixels.

      Previous test used 48px and was visibly too large.

      App content is CSS-zoomed, so convert the desired REAL visual gap
      into the game's logical coordinate system.
    */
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
          const dismissalGuard=keyboardDismissalGuard(this.input,()=>isStandaloneMode && isIOS() && isMobile());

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

        this.clearChatDelay(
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
          this.chatDelay(
            () => {
              this.element.style.transition =
                '';
            },
            420
          );
      };

    const stopKeyboardOpenTransition =
      () => {
        this.clearChatDelay(
          keyboardOpenTransitionTimer
        );

        this.element.style.transition =
          '';
      };

    const normalLayout = () => {
      // A delayed keyboard-close callback must not undo a new focus.
      if((keyboardFocused && viewport) || !this.element.isConnected)return;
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

      window.scrollTo(0, 0);

      const scrollingElement =
        document.scrollingElement;

      if(scrollingElement) {
        scrollingElement.scrollTop = 0;
        scrollingElement.scrollLeft = 0;
      }

      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
      this.normalizePrivateViewportHost();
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
      dismissalGuard.observe(closedVisibleBottom);
      if(
        !keyboardFocused ||
        !viewport
      ) {
        normalLayout();
        return;
      }
      if (fitted?.apply(closedVisibleBottom)) {
        this.clearChatFrame(viewportRaf);
        restoreKeyboardScrollOrigin();
        viewportRaf = this.chatFrame(() => {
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

      this.clearChatFrame(
        viewportRaf
      );

      viewportRaf =
        this.chatFrame(() => {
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
            This is the good v7 measurement that already sat flush with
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

          this.chatFrame(pinMessagesToBottom);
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
        dismissalGuard.reset();
        stableKeyboardInset = 0;

        startKeyboardOpenTransition();

        keyboardLayout();

        /*
          Keyboard animation reports several intermediate viewport sizes.
        */
        this.chatDelay(
          keyboardLayout,
          60
        );

        this.chatDelay(
          keyboardLayout,
          180
        );

        this.chatDelay(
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
        dismissalGuard.reset();
        restoringKeyboardScroll = false;

        stopKeyboardOpenTransition();

        /*
          If the keyboard is explicitly dismissed, close the floating
          emoji tray too. This leaves no invisible/interactive layer behind.
        */
        this.emojiPanel.style.display =
          'none';

        normalLayout();

        this.clearChatDelay(
          baselineRefreshTimer
        );

        for(const delay of [
          50,
          140,
          280,
          480,
          750
        ]) {
          this.chatDelay(
            normalLayout,
            delay
          );
        }

        /*
          Do not learn the baseline during the keyboard-close animation.
          Wait until Safari has restored the closed visual viewport.
        */
        baselineRefreshTimer =
          this.chatDelay(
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

        this.clearChatDelay(
          baselineRefreshTimer
        );

        baselineRefreshTimer =
          this.chatDelay(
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

        this.clearChatDelay(
          baselineRefreshTimer
        );

        baselineRefreshTimer =
          this.chatDelay(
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
      dismissalGuard.reset();
      this.initialTouchFocusCleanup?.();
      this.clearChatFrame(
        viewportRaf
      );

      this.clearChatDelay(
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

      window.scrollTo(0, 0);

      this.keyboardCleanup =
        undefined;
    };

    this.installInitialTouchFocus();
    normalLayout();
    refreshClosedBaseline();

    this.chatFrame(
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
      this.chatDelay(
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

    /*
      Build history first, then scroll ONCE to the real bottom.
      Do not leave a queue of smooth-scroll animations behind on Safari.
    */
    this.renderingHistory = true;

    for(
      const m of
      data[PacketDataKeys.MESSAGES]
    ) {
      this.addMessage(
        m,
        false
      );
    }

    for (const m of missingRoomSnapshotMessages(data[PacketDataKeys.MESSAGES], this.earlyDirect)) {
      this.addMessage(m, false);
    }
    this.earlyDirect.length = 0;
    this.renderingHistory = false;

    App.server.send(PacketDataKeys.ACCEPT_MESSAGES, {
      [PacketDataKeys.FRIENDSHIP]: this.friendObjectId
    });
    this.confirmReadNotifications();
  }

  lastMessage!: {
    objectId?: string
    playerObjectId?: string,
    divM?: HTMLElement
  }
  lastMessageDate!: {
    objectId?: string
    playerObjectId?: string,
    elem?: HTMLElement
  }
  private renderPrivateBubble(msg: HTMLElement,text: unknown,isMe: boolean,messageStyle: number) {
    applyMessageStyleBackground(msg,messageStyle);
    msg.className="bpc-bubble"+(isMe?" bpc-bubble-own":"")+(messageStyle?" bpc-bubble-custom":"");
    Object.assign(msg.style,{display:"block",width:messageStyle?"100%":"fit-content",maxWidth:"100%",minWidth:"0",padding:"7px 11px",borderRadius:isMe?"13px 5px 13px 13px":"5px 13px 13px 13px",color:"#352b2e",userSelect:"text"});
    if(!messageStyle)msg.style.background="#fffdf9";
    for(const part of String(text??"").split(/(:sm[1-6]:)/g)){
      if(/^:sm[1-6]:$/.test(part)){
        const icon=document.createElement("img");icon.alt=part;icon.draggable=false;
        getTexture("emoji/"+part.slice(1,-1)+".png").then(src=>icon.src=src);
        msg.appendChild(icon);
      }else if(part)msg.appendChild(document.createTextNode(part));
    }
  }

  private chatWindow?: ChatWindow;
  private readonly chatAuthors = new ChatAuthors();

  addMessage(m: any, _deleteFirst = false) {
    if (this.lifecycleClosed || !m || this.tryUpdateExistingReceipt(m)) return;
    m = this.chatAuthors.compact(m, PacketDataKeys.USER);
    const id = m[PacketDataKeys.OBJECT_ID];
    if (id) this.privateMessagesById.set(id, m);
    this.chatHistory.push(m);
    if (!this.chatWindow) {
      this.chatWindow = new ChatWindow(this.messagesElem, (i, target) => {
        this.paintMessage(this.chatHistory[i], i, target);
      }, () => {
        this.lastMessage = {};
        this.clearVisibleReceipt();
        this.lastMessageDate = {};
      });
    }
    this.chatWindow.append(!this.renderingHistory && m[PacketDataKeys.PLAYER_OBJECT_ID] === App.user.playerObjectId);
  }

  private paintMessage(m: any, index: number, target: DocumentFragment) {
    const text = m[PacketDataKeys.TEXT];
    const type = m[PacketDataKeys.MESSAGE_TYPE];
    const sticker = m[PacketDataKeys.MESSAGE_STICKER];
    const messageStyle = normalizeMessageStyle(m[PacketDataKeys.MESSAGE_STYLE]);
    const objectId = m[PacketDataKeys.OBJECT_ID];
    const playerObjectId = m[PacketDataKeys.PLAYER_OBJECT_ID];
    const isMe = App.user.playerObjectId == playerObjectId;
    const user = isMe ? App.user : this.user;
    const username = isMe ? App.user.username : this.user[PacketDataKeys.USERNAME];
    const created = m[PacketDataKeys.CREATED];
    const accepted = m[PacketDataKeys.ACCEPTED];

    /*
      If the other person sends a real message after ours, the old checkmark
      is redundant: a reply already proves the conversation moved forward.
      Keep the UI clean and remove the previous own-message receipt.
    */
    if(
      objectId &&
      !m.isDate &&
      !isMe
    ) {
      this.clearVisibleReceipt();
    }

    if(objectId && !m.isDate){
      if(
        this.lastMessage &&
        this.lastMessage.divM &&
        this.lastMessage.playerObjectId ==
          playerObjectId
      ){
        const msg =
          document.createElement('span');
        msg.dataset.chatIndex = String(index);
        this.renderPrivateBubble(msg,text,isMe,messageStyle);
        if(messageStyle){this.lastMessage.divM.classList.add("bpc-styled-column");this.lastMessage.divM.style.width="min(82%,600px)";}

        /*
          Keep each message as its own full-width row inside the existing
          nickname/avatar group, matching the official chat behavior.
        */
        this.lastMessage.divM.appendChild(
          msg
        );

        /*
          Consecutive messages from the same player remain inside one
          avatar/nickname group. Move the block timestamp/receipt to the
          newest message, exactly like the original app.
        */
        this.lastMessage.objectId =
          objectId;

        if(isMe) {
          this.updateReceiptForCurrentOwnBlock(
            objectId,
            created,
            accepted
          );
        } else if(
          this.lastMessageDate?.elem
        ) {
          this.renderDateAndReceipt(
            this.lastMessageDate.elem,
            `${formatDate(created)}`,
            false,
            accepted
          );
        }
      } else {
        const div = document.createElement('div');
div.className="bpc-row"+(isMe?" bpc-row-own":"");div.style.display="flex";
        div.style.textAlign = 'left';
        div.style.width = '100%';
        div.style.boxSizing = 'border-box';
        div.style.alignItems="flex-end";
        const divM = document.createElement('div');divM.className="bpc-column";
        divM.style.display = 'flex';
        divM.style.flexDirection = 'column';
        divM.style.justifyContent = 'center';
        divM.style.wordBreak="normal";
        divM.style.flex="0 1 auto";
        divM.style.minWidth = '0';
        divM.style.width="fit-content";
        const avatar = document.createElement('img');avatar.className="bpc-avatar";avatar.alt="";
        bindChatAvatar(avatar,user);
        avatar.style.borderRadius = '100%'
        avatar.width = 34;
        avatar.height = 34;
        avatar.style.margin="0";
        avatar.style.flexShrink = '0';
        avatar.onmousedown = e => e.preventDefault();
        avatar.onclick = () => ProfileInfo(playerObjectId);
        const nick = document.createElement('span');
        // if(user[PacketDataKeys.VIP]) {
        //   const img = createElement('img', { width: 20, height: 20 });
        //   getTexture(`vip/0M.png`).then(e => img.src = e);
        //   nick.appendChild(img);
        // }
        paintChatIdentity(nick, avatar, username, (isMe || (playerObjectId && playerObjectId === user?.[PacketDataKeys.PLAYER_OBJECT_ID])) ? user : null, "private");
        if(App.settings.data.hideUsername && username == App.user.username) nick.style.filter = 'blur(5px)';
        nick.className="bpc-nick";
        keepChatInputFocus(nick, this.input);
        nick.onclick = () => this.addNickToInput(username);
        const msg =
          document.createElement('span');
        msg.dataset.chatIndex = String(index);
        this.renderPrivateBubble(msg,text,isMe,messageStyle);
        if(messageStyle){divM.classList.add("bpc-styled-column");divM.style.width="min(82%,600px)";}

        target.appendChild(
          div
        );

        this.lastMessage = {
          objectId,
          playerObjectId,
          divM
        }
        div.appendChild(avatar);
        div.appendChild(divM);
        divM.appendChild(nick);
        divM.appendChild(msg);

        this.paintMessage(
          {
            isDate: true,
            [PacketDataKeys.TEXT]:
              `${formatDate(created)}`,
            [PacketDataKeys.ACCEPTED]:
              accepted,
            [PacketDataKeys.OBJECT_ID]:
              objectId,
            [PacketDataKeys.PLAYER_OBJECT_ID]:
              playerObjectId,
            [PacketDataKeys.CREATED]:
              created
          },
          index, target
        );
      }
    } else {
      const div =
        document.createElement('div');

      div.style.userSelect =
        'text';

      target.appendChild(
        div
      );

      this.lastMessageDate = {
        objectId,
        playerObjectId,
        elem: div
      };

      this.renderDateAndReceipt(
        div,
        `${text}`,
        isMe,
        accepted,
        objectId
      );
    }
  }

  destroy() {
    this.chatWindow?.destroy();
    if (this.lifecycleClosed) return;
    try {
      this.keyboardCleanup?.();
      this.initialTouchFocusCleanup?.();
      super.destroy();
    } finally {
      for (const id of this.chatTimers) window.clearTimeout(id);
      for (const id of this.chatFrames) cancelAnimationFrame(id);
      this.chatTimers.clear();
      this.chatFrames.clear();
      this.restorePrivateViewportHost();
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
  }

  sendMessage(message: string, options: { messageStyle?: MessageStyle, messageSticker?: boolean } = {}){
    if (!this.currentLoad(App.server.webSocket) || !App.server.canSend() || this.historySocket !== App.server.webSocket) return false;
    if(message.startsWith(App.settings.data.game.barmanEffect)){
      const symbols = "?!&@#%^~<>*";
      message = Array.from({ length: [...message].length-1 }, () => symbols[Math.random() * symbols.length | 0]).join("");
    }

    return App.server.send(PacketDataKeys.PRIVATE_CHAT_MESSAGE_CREATE, {
      [PacketDataKeys.FRIENDSHIP]: this.friendObjectId,
      [PacketDataKeys.MESSAGE]: {
        [PacketDataKeys.TEXT]: message,
        [PacketDataKeys.MESSAGE_STYLE]: options.messageStyle ?? 0,
        [PacketDataKeys.MESSAGE_STICKER]: options.messageSticker ?? false
      }
    });
  }
}
