import PacketDataKeys from '../../../core/src/PacketDataKeys';
import { createElement } from '../../../core/src/utils/DOM';
import { formatDate } from '../../../core/src/utils/format';
import { wait } from '../../../core/src/utils/utils';
import App from '../App';
import ConfirmBox from '../dialog/ConfirmBox';
import MessageBox from '../dialog/MessageBox';
import ProfileInfo from '../dialog/ProfileInfo';
import RoomPlayers from '../dialog/RoomPlayers';
import { getAvatarImg, getDefaultAvatar, getTexture } from '../utils/Resources';
import { applyPhotoBorder, renderUsernameDecorations } from '../utils/Decorations';
import Dashboard from './Dashboard';
import PrivateChat from './PrivateChat';
import Room from './Room';
import Screen from './Screen';

export default class Friends extends Screen {
  div!: HTMLDivElement
  list!: HTMLDivElement
  title!: HTMLLabelElement;
  headerSearch!: HTMLButtonElement;
  requestBadge?: HTMLSpanElement;

  /*
    Pending request direction is encoded by the side of the friendship
    relation returned in the normal FRIENDSHIP_LIST snapshot.

    In this client:
      - FRIEND (ff) is the other user when WE initiated the relation;
      - USER is the other user when THEY initiated the relation.

    This matches the live test:
      gpp221  -> incoming
      45511   -> outgoing

    Do not infer direction from GET_SENT_FRIEND_REQUESTS_LIST: on the live
    server it did not separate these two cases reliably.
  */
  friendshipEntries: any[] = [];
  requestEntries: any[] = [];

  /*
    gsfrl returns the same packet type (FRIENDSHIP_LIST) as the ordinary
    friends subscription. While that request is in flight, ignore its packet
    in the live-presence listener below.
  */
  private requestRefreshInFlight = false;
  private friendsRefreshInFlight = false;
  private liveRefreshTimer?: number;
  private lastFriendsSnapshotSignature = '';

  isSearch = false
  isRequests = false
  searchValue = ""

  private isPendingRequest(entry: any) {
    const accepted =
      entry?.[PacketDataKeys.ACCEPTED];

    return (
      accepted === 0 ||
      accepted === false ||
      accepted === '0'
    );
  }

  private requestDirection(
    entry: any
  ): 'incoming' | 'outgoing' | '' {
    if(!this.isPendingRequest(entry))
      return '';

    if(entry?.[PacketDataKeys.FRIEND])
      return 'outgoing';

    if(entry?.[PacketDataKeys.USER])
      return 'incoming';

    return '';
  }

  private peerRequestKey(entry: any) {
    const peer =
      entry?.[PacketDataKeys.FRIEND] ??
      entry?.[PacketDataKeys.USER] ??
      entry;

    const playerObjectId =
      peer?.[PacketDataKeys.PLAYER_OBJECT_ID];

    if(
      playerObjectId !== undefined &&
      playerObjectId !== null &&
      String(playerObjectId) !== ''
    ) {
      return `p:${String(playerObjectId)}`;
    }

    const objectId =
      entry?.[PacketDataKeys.OBJECT_ID];

    return `o:${String(objectId ?? '')}`;
  }

  private incomingRequestEntries() {
    return this.requestEntries.filter(
      entry =>
        this.requestDirection(entry) ===
          'incoming'
    );
  }

  private syncRequestBadge() {
    if(!this.requestBadge)
      return;

    const count =
      this.incomingRequestEntries().length;

    this.requestBadge.style.display =
      count > 0
        ? 'inline-flex'
        : 'none';

    if(count <= 0) {
      this.requestBadge.innerHTML = '';
      return;
    }

    this.requestBadge.innerHTML = `
      <span>${count}</span>
      <svg width="16" height="16"
           viewBox="0 0 24 24"
           fill="currentColor"
           aria-hidden="true">
        <circle cx="8.5" cy="7.5" r="3"/>
        <path d="M3 19a5.5 5.5 0 0 1 11 0H3Z"/>
        <path d="M18 7v6M15 10h6"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"/>
      </svg>
    `;
  }

  private friendsSnapshotSignature(
    entries: any[]
  ) {
    /*
      Only include values that affect the visible Friends screen.
      This prevents a full DOM/Lottie rebuild every poll when nothing changed.
    */
    return JSON.stringify(
      entries.map(entry => {
        const peer =
          entry?.[PacketDataKeys.FRIEND] ??
          entry?.[PacketDataKeys.USER] ??
          entry ??
          {};

        const room =
          entry?.[PacketDataKeys.ROOM];

        return [
          peer?.[PacketDataKeys.PLAYER_OBJECT_ID] ??
            peer?.[PacketDataKeys.OBJECT_ID] ??
            entry?.[PacketDataKeys.OBJECT_ID] ??
            '',
          peer?.[PacketDataKeys.IS_ONLINE] ??
            entry?.[PacketDataKeys.IS_ONLINE] ??
            '',
          entry?.[PacketDataKeys.NEW_MESSAGES] ?? 0,
          entry?.[PacketDataKeys.UPDATED] ?? '',
          room?.[PacketDataKeys.OBJECT_ID] ?? '',
          room?.[PacketDataKeys.STATUS] ??
            room?.[PacketDataKeys.GAME_STATUS] ??
            '',
          peer?.[PacketDataKeys.VIP] ?? '',
          peer?.[PacketDataKeys.DECORATIONS] ??
            peer?.dcrs ??
            entry?.[PacketDataKeys.DECORATIONS] ??
            entry?.dcrs ??
            {}
        ];
      })
    );
  }

  private async refreshFriendsSnapshot(
    render = true
  ) {
    /*
      The live server does NOT push presence changes after acfl.
      Re-entering Friends works because it sends acfl again and receives a
      fresh FRIENDSHIP_LIST snapshot.

      Poll the same official endpoint, but serialize it against gsfrl because
      both replies use the same FRIENDSHIP_LIST packet type.
    */
    if(
      this.friendsRefreshInFlight ||
      this.requestRefreshInFlight
    ) {
      return null;
    }

    this.friendsRefreshInFlight = true;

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

      const packet =
        await App.server.awaitPacket(
          [PacketDataKeys.FRIENDSHIP_LIST],
          2200
        );
      if (!packet) return null;

      const payload =
        packet?.[
          PacketDataKeys.FRIENDSHIP_LIST
        ];

      const entries =
        Array.isArray(payload)
          ? payload
          : payload?.[
              PacketDataKeys.FRIENDSHIP_LIST
            ];

      if(!Array.isArray(entries))
        return null;

      this.friendshipEntries =
        entries;

      const accepted =
        entries.filter(
          entry =>
            !this.isPendingRequest(entry)
        );

      const signature =
        this.friendsSnapshotSignature(
          accepted
        );

      const changed =
        signature !==
          this.lastFriendsSnapshotSignature;

      this.lastFriendsSnapshotSignature =
        signature;

      if(
        render &&
        changed &&
        !this.isSearch &&
        !this.isRequests
      ) {
        const scrollTop =
          this.list?.scrollTop ?? 0;

        this.updateFriends(accepted);

        requestAnimationFrame(() => {
          if(this.list) {
            this.list.scrollTop =
              scrollTop;
          }
        });
      }

      return accepted;
    } catch {
      return null;
    } finally {
      this.friendsRefreshInFlight = false;
    }
  }

  private startLiveFriendsPolling() {
    const poll = async() => {
      /*
        Stop permanently when this Friends instance is no longer the active
        screen. No global timer survives navigation.
      */
      if(App.screen !== this) {
        this.liveRefreshTimer =
          undefined;
        return;
      }

      if(
        !this.isSearch &&
        !this.isRequests &&
        !this.requestRefreshInFlight
      ) {
        await this.refreshFriendsSnapshot(
          true
        );
      }

      if(App.screen === this) {
        this.liveRefreshTimer =
          window.setTimeout(
            poll,
            3000
          );
      }
    };

    window.clearTimeout(
      this.liveRefreshTimer
    );

    this.liveRefreshTimer =
      window.setTimeout(
        poll,
        3000
      );
  }

  private async refreshRequests() {
    /*
      Live server behaviour:
      GET_SENT_FRIEND_REQUESTS_LIST (gsfrl) actually returns the pending
      friendship rows needed by the Requests screen, including both sides.
      The direction is NOT inferred from the endpoint name; it is inferred
      from ff / USER in each returned row.

      Important for live presence:
      gsfrl answers with the SAME FRIENDSHIP_LIST packet type as acfl.
      Mark this request so the live friends listener does not render pending
      requests as the normal friends list.
    */
    if(this.friendsRefreshInFlight) {
      return this.requestEntries;
    }

    this.requestRefreshInFlight = true;

    try {
      App.server.send(
        PacketDataKeys.GET_SENT_FRIEND_REQUESTS_LIST,
        {
          [PacketDataKeys.USER_OBJECT_ID]:
            App.user.objectId,

          [PacketDataKeys.TOKEN]:
            App.user.token
        }
      );

      const packet =
        await App.server.awaitPacket(
          [PacketDataKeys.FRIENDSHIP_LIST]
        );
      if (!packet) return this.requestEntries;

      const entries =
        packet?.[
          PacketDataKeys.FRIENDSHIP_LIST
        ]?.[
          PacketDataKeys.FRIENDSHIP_LIST
        ];

      this.requestEntries =
        Array.isArray(entries)
          ? entries.filter(entry =>
              this.isPendingRequest(entry)
            )
          : [];

      this.syncRequestBadge();

      return this.requestEntries;
    } finally {
      this.requestRefreshInFlight = false;
    }
  }


  constructor(){
    super('Friends');

    this.element.style.overflow = 'hidden';
    this.element.style.height = '100%';
    this.element.style.maxHeight = '100%';
    this.element.style.display = 'flex';
    this.element.style.flexDirection = 'column';
    this.element.style.boxSizing = 'border-box';

    App.title = 'Друзья';

    this.element.id='bafia-friends';
    const friendsStyle=document.createElement('style');friendsStyle.textContent=`#bafia-friends{color:#393033;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif}
#bafia-friends .bff-header{display:flex;align-items:center;gap:10px;padding:8px 12px;box-sizing:border-box;min-height:68px;height:auto;background:linear-gradient(110deg,#bb414b,#a5323d);border-bottom:1px solid #84313b;color:#f8eae4}
#bafia-friends .bff-header .back,#bafia-friends .bff-header button.bff-search-btn{display:grid;place-items:center;width:42px;height:42px;min-width:42px;min-height:42px;padding:0;margin:0;flex:none;border-radius:10px;border:1px solid #d88a8f;background:#872b3863;color:#f8eae4;box-shadow:none;cursor:pointer;touch-action:manipulation}
#bafia-friends .bff-header .back:enabled:hover,#bafia-friends .bff-header .back:enabled:active,#bafia-friends .bff-header button.bff-search-btn:enabled:hover,#bafia-friends .bff-header button.bff-search-btn:enabled:active{background:#862b38;transform:none}
#bafia-friends .bff-header .bff-search-btn svg{width:25px;height:25px}
#bafia-friends .bff-caption{min-width:0;margin:0;overflow:hidden}
#bafia-friends .bff-caption>span:first-child{font-weight:750;letter-spacing:-.025em}
#bafia-friends .bff-caption>span:last-child{color:#f5d2d0;white-space:normal}
#bafia-friends .bff-content{width:100%;max-width:780px;align-self:center}
#bafia-friends .bff-tabs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;width:100%;margin:0 0 8px;flex:none}
#bafia-friends button.bff-tab{min-width:0;min-height:46px;box-sizing:border-box;height:46px;display:flex;align-items:center;justify-content:center;gap:6px;padding:0 7px;margin:0;border:1px solid #aa9c92;border-radius:9px;background:#beb3ab;color:#514246;font-size:15px;font-weight:650;box-shadow:none;cursor:pointer;touch-action:manipulation}
#bafia-friends button.bff-tab.bff-tab-active{border-color:#933640;background:#a6404a;color:#fae9e5;font-weight:750}
#bafia-friends button.bff-tab:enabled:hover,#bafia-friends button.bff-tab:enabled:active{background:#b3a59b;transform:none}
#bafia-friends button.bff-tab.bff-tab-active:enabled:hover,#bafia-friends button.bff-tab.bff-tab-active:enabled:active{background:#923640;transform:none}
#bafia-friends .bff-tab>svg{width:20px;height:20px;flex:none}
#bafia-friends .bff-tab>span:not(.bff-request-badge){min-width:0;white-space:nowrap}
#bafia-friends .bff-request-badge{flex:none;align-items:center;justify-content:center;gap:3px;min-width:23px;height:24px;box-sizing:border-box;padding:0 5px;background:#82343d;border:1px solid #b65d64;color:#fae8e1;border-radius:7px;font-size:12px;font-weight:800;line-height:1;white-space:nowrap}
#bafia-friends .bff-tab-active .bff-request-badge{background:#633039;border-color:#d08c8c}
#bafia-friends .bff-request-badge svg{width:13px;height:13px}
#bafia-friends .bff-list{scrollbar-width:thin;scrollbar-color:#a89a90 transparent;overscroll-behavior:contain;container-type:inline-size}
#bafia-friends .bff-row{background:rgba(221,212,205,.84);min-height:72px;padding:7px 9px;margin:5px 0;border:1px solid #b9aaa0;border-radius:10px;display:grid;grid-template-columns:56px minmax(0,1fr) auto;align-items:center;gap:6px 9px;box-sizing:border-box;cursor:pointer}
#bafia-friends .bff-row:active{background:rgba(211,201,193,.91)}
#bafia-friends .bff-avatar-wrap{position:relative;width:56px;height:56px;align-self:center}
#bafia-friends .bff-avatar{width:56px;height:56px;display:block;box-sizing:border-box;border-radius:50%;object-fit:cover;border:1px solid #ae9c90;background:#b7aaa0}
#bafia-friends .bff-avatar-wrap .bff-presence{border-color:#ddd4cd}
#bafia-friends .bff-name-row{width:100%;min-width:0;max-width:100%}
#bafia-friends .bff-nick-wrap{min-width:0;max-width:100%;flex:0 1 auto;box-sizing:border-box}
#bafia-friends .bff-nick{min-width:0;max-width:100%;flex:0 1 auto}
#bafia-friends .bff-vip-badge{flex:0 0 auto;min-width:1.35em;display:inline-flex;align-items:center;justify-content:center;white-space:nowrap;overflow:visible}
#bafia-friends .bff-info{min-width:0}
#bafia-friends .bff-date{font-variant-numeric:tabular-nums}
#bafia-friends .bff-actions{display:flex;align-items:center;justify-content:flex-end;gap:5px;min-width:0;flex-wrap:wrap}
#bafia-friends .bff-actions:empty{display:none}
#bafia-friends .bff-row-room:not(.bff-row-wide) .bff-actions{max-width:156px;flex-wrap:wrap;align-content:center}
#bafia-friends .bff-row-room:not(.bff-row-wide) .bff-actions .bff-room-open,#bafia-friends .bff-row-room:not(.bff-row-wide) .bff-actions .bff-room-playing{white-space:nowrap;flex:none;order:0}
#bafia-friends .bff-row-room:not(.bff-row-wide) .bff-actions .bff-remove{order:1}
#bafia-friends .bff-row-room:not(.bff-row-wide) .bff-actions .bff-unread{order:2;max-width:100%;overflow-wrap:anywhere}
@container(max-width:279px){#bafia-friends .bff-row-room:not(.bff-row-wide){grid-template-columns:56px minmax(0,1fr)}#bafia-friends .bff-row-room:not(.bff-row-wide) .bff-avatar-wrap{grid-row:1/3}#bafia-friends .bff-row-room:not(.bff-row-wide) .bff-actions{grid-column:2;max-width:100%;justify-content:flex-start}}

#bafia-friends button.bff-action{height:40px;min-height:40px;max-width:100%;box-sizing:border-box;margin:0;display:inline-flex;align-items:center;justify-content:center;gap:4px;border:1px solid #b29f95;border-radius:8px;background:#cfc2b9;color:#665050;padding:0 9px;font-size:13px;font-weight:750;white-space:normal;line-height:1.15;cursor:pointer;touch-action:manipulation}
#bafia-friends button.bff-action:enabled:hover,#bafia-friends button.bff-action:enabled:active{background:#c4b2a8;transform:none}
#bafia-friends button.bff-action.bff-room-open,#bafia-friends button.bff-action.bff-accept{background:#cbd4c0;border-color:#a0ae93;color:#35482e}
#bafia-friends button.bff-action.bff-room-open:enabled:hover,#bafia-friends button.bff-action.bff-room-open:enabled:active,#bafia-friends button.bff-action.bff-accept:enabled:hover,#bafia-friends button.bff-action.bff-accept:enabled:active{background:#b9c6aa;transform:none}
#bafia-friends button.bff-action.bff-room-playing{background:#a84b54;border-color:#94404b;color:#faebe5}
#bafia-friends button.bff-action.bff-room-playing:enabled:hover,#bafia-friends button.bff-action.bff-room-playing:enabled:active{background:#953e48;transform:none}
#bafia-friends button.bff-action.bff-remove{width:40px;padding:0;flex:none}
#bafia-friends .bff-unread{min-width:30px;min-height:28px;padding:4px 6px;display:inline-flex;align-items:center;justify-content:center;gap:4px;border:1px solid #96404b;border-radius:8px;background:#a74551;color:#f8e8e5;font-size:13px;line-height:1;font-weight:750;box-sizing:border-box}
#bafia-friends .bff-unread img{width:15px;height:11px;object-fit:contain}
#bafia-friends .bff-sent{min-height:34px;padding:0 8px;display:inline-flex;align-items:center;justify-content:center;border-radius:8px;background:#cfc3ba;border:1px solid #b6a69c;color:#61524e;font-size:12px;font-weight:700;white-space:nowrap;box-sizing:border-box}
#bafia-friends .bff-search{display:flex;align-items:center;gap:8px;margin:2px 0 8px;padding:0 12px;height:46px;border-radius:10px;background:#ded6d0;border:1px solid #ad9f96;box-sizing:border-box}
#bafia-friends .bff-search:focus-within{border-color:#a6505a;box-shadow:0 0 0 1px #c19b9c}
#bafia-friends .bff-search input::placeholder{color:#897b72}
#bafia-friends .bff-empty{padding:17px 12px;margin:7px 0;border:1px dashed #b09e93;border-radius:10px;background:rgba(221,212,205,.84);color:#51443f;text-align:center;font-size:14px;line-height:1.4}
#bafia-friends button:focus-visible,#bafia-friends .bff-search input:focus-visible{outline:2px solid #a64b57;outline-offset:1px}
@media(max-width:430px){#bafia-friends .bff-row.bff-row-wide{grid-template-columns:56px minmax(0,1fr);row-gap:5px}#bafia-friends .bff-row-wide .bff-avatar-wrap{grid-row:1/3}#bafia-friends .bff-row-wide .bff-actions{grid-column:2;justify-content:flex-start}}
@container(max-width:405px){#bafia-friends .bff-row.bff-row-wide{grid-template-columns:56px minmax(0,1fr);row-gap:5px}#bafia-friends .bff-row-wide .bff-avatar-wrap{grid-row:1/3}#bafia-friends .bff-row-wide .bff-actions{grid-column:2;justify-content:flex-start}}
@media(max-width:340px){#bafia-friends .bff-tab{gap:4px}#bafia-friends .bff-tab>svg{width:17px;height:17px}#bafia-friends .bff-request-badge svg{display:none}#bafia-friends .bff-row{padding:7px 7px;column-gap:7px}}
`;this.element.appendChild(friendsStyle);

    const header =
      document.createElement('div');

    header.className='header bff-header';header.style.flexShrink='0';
    this.element.appendChild(header);

    const back =
      document.createElement('button');

    back.className='back';back.setAttribute('aria-label','Назад');
    back.onclick = () => this.emit('back');
    header.appendChild(back);

    const backImg =
      document.createElement('img');

    backImg.width = 24;

    getTexture('ui/Jb.png')
      .then(src => backImg.src = src);

    back.appendChild(backImg);

    this.title =
      document.createElement('label');

    this.title.innerHTML = `
      <span style="
        display:block;
        font-size:22px;
        line-height:1.05
      ">Друзья</span>
      <span style="
        display:block;
        font-size:13px;
        line-height:1.15;
        margin-top:4px;
        opacity:.92
      ">Загрузка…</span>
    `;

    this.title.className='bff-caption';this.title.style.display='block';
    this.title.style.textAlign = 'left';
    this.title.style.flex = '1';
    this.title.style.minWidth = '0';

    header.appendChild(this.title);

    this.headerSearch =
      document.createElement('button');

    this.headerSearch.type='button';this.headerSearch.className='bff-search-btn';this.headerSearch.title='Поиск друзей';this.headerSearch.setAttribute('aria-label','Поиск друзей');
    this.headerSearch.innerHTML = `
      <svg width="29" height="29"
           viewBox="0 0 24 24"
           fill="none"
           stroke="currentColor"
           stroke-width="1.8"
           stroke-linecap="round"
           stroke-linejoin="round"
           aria-hidden="true">
        <circle cx="10.8" cy="10.8" r="6.4"/>
        <path d="m16 16 4.3 4.3"/>
      </svg>
    `;

    header.appendChild(this.headerSearch);

    this.on('back', () => {
      App.screen = new Dashboard();
    });

    this.init();
  }

  async init(){
    App.server.send(
      PacketDataKeys.ADD_CLIENT_TO_FRIENDSHIP_LIST,
      {
        [PacketDataKeys.USER_OBJECT_ID]:
          App.user.objectId,

        [PacketDataKeys.TOKEN]:
          App.user.token
      }
    );

    this.div =
      document.createElement('div');

    this.div.className='bff-content';this.div.style.display='flex';
    this.div.style.flexDirection = 'column';
    this.div.style.flex = '1';
    this.div.style.minHeight = '0';
    this.div.style.padding = '10px 12px 0';
    this.div.style.boxSizing = 'border-box';

    this.element.appendChild(this.div);

    const tabs =
      document.createElement('div');

    tabs.className='bff-tabs';
    this.div.appendChild(tabs);

    const styleTab = (button: HTMLButtonElement, active: boolean) => {
      button.className='bff-tab'+(active?' bff-tab-active':'');button.type='button';button.setAttribute('aria-pressed',String(active));
    };
    const friends =
      document.createElement('button');

    friends.innerHTML = `
      <svg width="23" height="23"
           viewBox="0 0 24 24"
           fill="currentColor"
           aria-hidden="true">
        <circle cx="12" cy="7.2" r="3.3"/>
        <path d="M5.5 20a6.5 6.5 0 0 1 13 0H5.5Z"/>
      </svg>
      <span>Друзья</span>
    `;

    tabs.appendChild(friends);

    const requests =
      document.createElement('button');

    requests.innerHTML = `
      <svg width="25" height="25"
           viewBox="0 0 24 24"
           fill="currentColor"
           aria-hidden="true">
        <circle cx="9" cy="7.2" r="3"/>
        <path d="M3.3 19a5.7 5.7 0 0 1 11.4 0H3.3Z"/>
        <path d="M18.2 7v6M15.2 10h6"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"/>
      </svg>
      <span>Запросы</span>
    `;

    requests.style.position = 'relative';

    this.requestBadge =
      document.createElement('span');

    this.requestBadge.className='bff-request-badge';this.requestBadge.style.display='none';
    requests.appendChild(
      this.requestBadge
    );

    tabs.appendChild(requests);

    const syncTabs = () => {
      styleTab(
        friends,
        !this.isSearch &&
          !this.isRequests
      );

      styleTab(
        requests,
        !this.isSearch &&
          this.isRequests
      );
    };

    friends.onclick = async() => {
      this.isSearch = false;
      this.isRequests = false;
      syncTabs();

      const accepted =
        await this.refreshFriendsSnapshot(
          false
        );

      /*
        The normal "Друзья" tab must not show pending requests.
        They have their own tab now.
      */
      this.updateFriends(
        accepted ??
          this.friendshipEntries.filter(
            entry =>
              !this.isPendingRequest(entry)
          )
      );

      this.lastFriendsSnapshotSignature =
        this.friendsSnapshotSignature(
          accepted ??
            this.friendshipEntries.filter(
              entry =>
                !this.isPendingRequest(entry)
            )
        );

      await this.refreshRequests()
        .catch(() => {
          this.requestEntries = [];
          this.syncRequestBadge();
        });
    };

    requests.onclick = async() => {
      this.isSearch = false;
      this.isRequests = true;
      syncTabs();

      const pending =
        await this.refreshRequests();

      const requestRows =
        pending
          .map(entry => ({
            ...entry,
            __bafiaRequestDirection:
              this.requestDirection(entry)
          }))
          .filter(entry =>
            entry.__bafiaRequestDirection
          );

      this.updateFriends(
        requestRows
      );
    };

    this.headerSearch.onclick = () => {
      this.isRequests = false;
      this.isSearch = true;
      syncTabs();
      this.updateFriends([]);
    };

    syncTabs();

    this.list =
      document.createElement('div');

    this.list.className='bff-list';this.list.style.overflowY='auto';
    this.list.style.overflowX = 'hidden';
    this.list.style.flex = '1';
    this.list.style.minHeight = '0';
    this.list.style.paddingBottom = '12px';
    this.list.style.boxSizing = 'border-box';
    this.list.style.setProperty(
      '-webkit-overflow-scrolling',
      'touch'
    );

    this.div.appendChild(this.list);

    const data =
      await App.server.awaitPacket(
        [PacketDataKeys.FRIENDSHIP_LIST]
      );
    if (!data) return;

    const initialEntries =
      data?.[
        PacketDataKeys.FRIENDSHIP_LIST
      ]?.[
        PacketDataKeys.FRIENDSHIP_LIST
      ];

    this.friendshipEntries =
      Array.isArray(initialEntries)
        ? initialEntries
        : [];

    const initialAcceptedFriends =
      this.friendshipEntries.filter(
        entry =>
          !this.isPendingRequest(entry)
      );

    this.updateFriends(
      initialAcceptedFriends
    );

    this.lastFriendsSnapshotSignature =
      this.friendsSnapshotSignature(
        initialAcceptedFriends
      );

    /*
      REAL-TIME FRIENDS PRESENCE
      ==========================
      ADD_CLIENT_TO_FRIENDSHIP_LIST subscribes this screen to friendship
      updates. Screen already forwards server packets through its "message"
      event (same pattern used by Rooms), but Friends previously only awaited
      the first snapshot and never reacted to later FRIENDSHIP_LIST packets.

      When the server pushes an updated snapshot:
        - update online/offline dots;
        - move online friends to the top;
        - update room buttons/status;
        - keep the current scroll position.

      Do not touch Search / Requests UI, and do not consume the gsfrl response.
    */
    this.on('message', packet => {
      if(
        packet?.[PacketDataKeys.TYPE] !==
          PacketDataKeys.FRIENDSHIP_LIST ||
        this.requestRefreshInFlight ||
        this.friendsRefreshInFlight ||
        this.isSearch ||
        this.isRequests
      ) {
        return;
      }

      const payload =
        packet?.[
          PacketDataKeys.FRIENDSHIP_LIST
        ];

      const entries =
        Array.isArray(payload)
          ? payload
          : payload?.[
              PacketDataKeys.FRIENDSHIP_LIST
            ];

      if(!Array.isArray(entries))
        return;

      const scrollTop =
        this.list?.scrollTop ?? 0;

      this.friendshipEntries =
        entries;

      this.updateFriends(
        entries.filter(
          entry =>
            !this.isPendingRequest(entry)
        )
      );

      /*
        updateFriends rebuilds the rows, so restore where the user was.
        requestAnimationFrame waits until the new list has its final height.
      */
      requestAnimationFrame(() => {
        if(this.list) {
          this.list.scrollTop =
            scrollTop;
        }
      });
    });

    /*
      Pending requests are a separate server snapshot. Load them immediately
      so the red badge is already visible on the "Запросы" button before
      the user opens that tab.
    */
    this.refreshRequests()
      .catch(() => {
        this.requestEntries = [];
        this.syncRequestBadge();
      })
      .finally(() => {
        this.startLiveFriendsPolling();
      });
  }

  updateFriends(data: any){
    this.list.innerHTML = '';

    const safeData =
      Array.isArray(data)
        ? data
        : [];

    const isOnlineValue = (value: any) =>
      value === true ||
      value === 1 ||
      value === '1' ||
      String(value ?? '')
        .trim()
        .toLowerCase() === 'true';

    const getEntryUser = (entry: any) =>
      entry?.[PacketDataKeys.FRIEND] ??
      entry?.[PacketDataKeys.USER] ??
      entry;

    const entryIsOnline = (entry: any) => {
      const friendUser =
        getEntryUser(entry);

      return isOnlineValue(
        friendUser?.[
          PacketDataKeys.IS_ONLINE
        ] ??
        entry?.[
          PacketDataKeys.IS_ONLINE
        ]
      );
    };

    const formatActivity = (value: any) => {
      if(
        value === undefined ||
        value === null
      ) {
        return '';
      }

      let formatted = '';

      try {
        formatted =
          formatDate(value);
      } catch {
        formatted =
          String(value);
      }

      const now =
        new Date();

      const today =
        `${String(now.getDate()).padStart(2, '0')}.` +
        `${String(now.getMonth() + 1).padStart(2, '0')}.` +
        `${now.getFullYear()}`;

      if(formatted.startsWith(today)) {
        const time =
          formatted
            .slice(today.length)
            .trim();

        return time || formatted;
      }

      const dateOnly =
        formatted.match(
          /^\d{2}\.\d{2}\.\d{4}/
        )?.[0];

      return dateOnly ?? formatted;
    };

    let inputSearch!: HTMLInputElement;

    if(this.isSearch) {
      this.title.innerHTML = `
        <span style="
          display:block;
          font-size:22px;
          line-height:1.05
        ">Поиск друзей</span>
        <span style="
          display:block;
          font-size:13px;
          line-height:1.15;
          margin-top:4px;
          opacity:.92
        ">Введите никнейм</span>
      `;

      const searchWrap =
        document.createElement('div');

      searchWrap.className='bff-search';
      searchWrap.innerHTML = `
        <svg width="21" height="21"
             viewBox="0 0 24 24"
             fill="none"
             stroke="#5f5955"
             stroke-width="1.8"
             stroke-linecap="round"
             stroke-linejoin="round"
             aria-hidden="true">
          <circle cx="10.8" cy="10.8" r="6.2"/>
          <path d="m15.8 15.8 4.2 4.2"/>
        </svg>
      `;

      inputSearch =
        createElement('input', {
          value: this.searchValue,
          css: {
            width: '100%',
            height: '100%',
            minWidth: '0',
            padding: '0',
            border: 'none',
            outline: 'none',
            background: 'transparent',
            color: '#222',
            fontSize: '17px'
          }
        });

      inputSearch.placeholder =
        'Никнейм';

      const searchUser = async() => {
        this.searchValue =
          inputSearch.value;

        if(
          !this.searchValue.trim()
        ) {
          this.updateFriends([]);
          return;
        }

        App.server.send(
          PacketDataKeys.SEARCH_USER,
          {
            [PacketDataKeys.SEARCH_TEXT]:
              this.searchValue
          }
        );

        const response =
          await App.server.awaitPacket(
            [PacketDataKeys.SEARCH_USER]
          );
        if (!response) return;

        this.updateFriends(
          response[
            PacketDataKeys.USERS
          ]
        );
      };

      inputSearch.onchange =
        searchUser;

      inputSearch.onkeydown =
        event => {
          if(event.key === 'Enter') {
            event.preventDefault();
            searchUser();
          }
        };

      searchWrap.appendChild(
        inputSearch
      );

      this.list.appendChild(
        searchWrap
      );
    } else if(this.isRequests) {
      const incomingCount =
        safeData.filter(
          entry =>
            entry?.__bafiaRequestDirection ===
              'incoming'
        ).length;

      const outgoingCount =
        safeData.filter(
          entry =>
            entry?.__bafiaRequestDirection ===
              'outgoing'
        ).length;

      this.title.innerHTML = `
        <span style="
          display:block;
          font-size:22px;
          line-height:1.05
        ">Друзья</span>
        <span style="
          display:block;
          font-size:13px;
          line-height:1.15;
          margin-top:4px;
          opacity:.92
        ">Входящие: ${incomingCount} · Исходящие: ${outgoingCount}</span>
      `;
    } else {
      const online =
        safeData
          .filter(entryIsOnline)
          .length;

      this.title.innerHTML = `
        <span style="
          display:block;
          font-size:22px;
          line-height:1.05
        ">Друзья</span>
        <span style="
          display:block;
          font-size:13px;
          line-height:1.15;
          margin-top:4px;
          opacity:.92
        ">Онлайн: ${online} из ${safeData.length}</span>
      `;
    }

    const displayData =
      !this.isSearch &&
      !this.isRequests
        ? safeData
            .map(
              (
                entry: any,
                index: number
              ) => ({
                entry,
                index,
                online:
                  entryIsOnline(entry)
              })
            )
            .sort(
              (a: any, b: any) =>
                Number(b.online) -
                  Number(a.online) ||
                a.index - b.index
            )
            .map(
              (item: any) =>
                item.entry
            )
        : safeData;

    for(const f of displayData) {
      const isFriend =
        !!f[
          PacketDataKeys.FRIEND
        ];

      const objectId =
        f[
          PacketDataKeys.OBJECT_ID
        ];

      const user =
        isFriend
          ? f[
              PacketDataKeys.FRIEND
            ]
          : this.isSearch
            ? {
                photo:
                  f[
                    PacketDataKeys.PHOTO
                  ],

                objectId
              }
            : f[
                PacketDataKeys.USER
              ];

      const userObjectId =
        this.isSearch
          ? f[
              PacketDataKeys.PLAYER_OBJECT_ID
            ]
          : user[
              PacketDataKeys.PLAYER_OBJECT_ID
            ];

      const username =
        !this.isSearch
          ? user[
              PacketDataKeys.USERNAME
            ]
          : f[
              PacketDataKeys.USERNAME
            ];

      const newMessages =
        Number(
          f[
            PacketDataKeys.NEW_MESSAGES
          ]
        );

      const accepted =
        f[
          PacketDataKeys.ACCEPTED
        ];

      const requestDirection =
        f?.__bafiaRequestDirection ??
        (
          this.isRequests
            ? this.requestDirection(f)
            : ''
        );

      const isIncomingRequest =
        this.isRequests &&
        requestDirection === 'incoming';

      const isOutgoingRequest =
        this.isRequests &&
        requestDirection === 'outgoing';

      let isClicked = false;

      const row =
        document.createElement('div');

      row.className='bff-row'+(this.isRequests?' bff-row-wide':'')+(f[PacketDataKeys.ROOM]?' bff-row-room':'');
      row.onclick = () => {
        wait(5).then(() => {
          if(this.isSearch) {
            ProfileInfo(userObjectId);
            return;
          }

          if(!isClicked) {
            App.screen =
              new PrivateChat(
                objectId,
                userObjectId,
                user
              );
          }
        });
      };

      const avatarWrap =
        document.createElement('div');

      avatarWrap.className='bff-avatar-wrap';
      const avatar =
        document.createElement('img');

      avatar.width =
        avatar.height =
          56;

      avatar.className='bff-avatar';avatar.alt='';
      avatar.dataset.bafiaAvatarId =
        String(
          userObjectId ?? ''
        );

      avatar.onmousedown =
        event =>
          event.preventDefault();

      avatar.onclick = event => {
        /*
          Opening ProfileInfo from the avatar must not poison this friend's
          row click state.

          Previously we set isClicked = true so the same bubbling click would
          not also open PrivateChat. But that flag was local to this row and
          was never reset when ProfileInfo closed. Result: after viewing one
          friend's profile, only that friend's chat row stopped opening.

          Stop the avatar click from bubbling to row.onclick instead. Then no
          sticky flag is needed at all.
        */
        event.preventDefault();
        event.stopPropagation();

        ProfileInfo(userObjectId);
      };

      let avatarFallbackApplied =
        false;

      const applyAvatarFallback =
        async() => {
          if(avatarFallbackApplied)
            return;

          avatarFallbackApplied =
            true;

          try {
            avatar.src =
              await getDefaultAvatar();
          } catch {}
        };

      avatar.onerror = () => {
        applyAvatarFallback();
      };

      getDefaultAvatar()
        .then(src => {
          if(!avatar.src)
            avatar.src = src;
        })
        .catch(() => {});

      const avatarUser =
        this.isSearch
          ? {
              [PacketDataKeys.PHOTO]:
                f[
                  PacketDataKeys.PHOTO
                ],

              [PacketDataKeys.PLAYER_OBJECT_ID]:
                f[
                  PacketDataKeys.PLAYER_OBJECT_ID
                ],

              [PacketDataKeys.OBJECT_ID]:
                objectId
            }
          : user;

      avatar.dataset.bafiaAvatarPhoto = String(avatarUser[PacketDataKeys.PHOTO] ?? avatarUser.photo ?? '').trim();
      getAvatarImg(avatarUser,{target:avatar})
        .then(src => {
          if(src) {
            avatarFallbackApplied =
              false;

            avatar.src = src;
          }
        })
        .catch(() => {
          applyAvatarFallback();
        });

      avatarWrap.appendChild(
        avatar
      );

      const badge =
        document.createElement('div');

      badge.className='bff-presence';badge.style.width = '15px';
      badge.style.height = '15px';
      badge.style.boxSizing =
        'border-box';

      badge.style.background =
        isOnlineValue(
          user
            ? user[
                PacketDataKeys.IS_ONLINE
              ]
            : f[
                PacketDataKeys.IS_ONLINE
              ]
        )
          ? '#67994f'
          : '#85817e';

      badge.style.border =
        '2px solid #ddd4cd';
      badge.style.borderRadius =
        '100%';
      badge.style.position =
        'absolute';
      badge.style.left = '-1px';
      badge.style.top = '-1px';
      badge.style.zIndex = '2';

      avatarWrap.appendChild(
        badge
      );

      row.appendChild(
        avatarWrap
      );

      const info =
        document.createElement('div');

      info.className='bff-info';info.style.display = 'flex';
      info.style.flexDirection =
        'column';
      info.style.justifyContent =
        'center';
      info.style.minWidth = '0';
      info.style.textAlign = 'left';

      row.appendChild(info);

      /*
        Friendship packets already carry dcrs on the peer user on servers
        that support decorations. The redesign accidentally replaced the
        old decorated nickname wrapper with a plain <span>, so Lottie /
        background / shadow / text color disappeared.

        Restore the shared Decorations.ts renderer without changing the
        new Friends layout.
      */
      const decorations =
        (
          user?.[
            PacketDataKeys.DECORATIONS
          ] ??
          user?.dcrs ??
          f?.[
            PacketDataKeys.DECORATIONS
          ] ??
          f?.dcrs ??
          {}
        );

      if (decorations?.[8]?.[1]) applyPhotoBorder(avatar, decorations, 3);
      const nameRow =
        document.createElement('div');

      nameRow.style.display =
        'flex';
      nameRow.style.alignItems =
        'center';
      nameRow.style.gap =
        '5px';
      nameRow.style.maxWidth =
        '100%';
      nameRow.style.minWidth =
        '0';
      nameRow.style.position =
        'relative';
      nameRow.style.zIndex =
        '0';
      nameRow.style.isolation =
        'isolate';

      const nickWrap =
        document.createElement('span');

      nickWrap.style.display =
        'inline-flex';
      nickWrap.style.alignItems =
        'center';
      nickWrap.style.maxWidth =
        '100%';
      nickWrap.style.minWidth =
        '0';

      const nick =
        document.createElement('span');

      nick.textContent =
        username;

      nick.className='bff-nick';nick.style.color = '#171717';
      nick.style.fontSize='17px';
      nick.style.fontWeight = '750';
      nick.style.lineHeight = '1.15';
      nick.style.whiteSpace = 'nowrap';
      nick.style.overflow = 'hidden';
      nick.style.textOverflow =
        'ellipsis';

      nickWrap.appendChild(nick);
      nameRow.appendChild(nickWrap);

      renderUsernameDecorations(
        nickWrap,
        nick,
        decorations,
        {
          backgroundPadding:
            '2px 7px',
          animationPadding:
            '2px 10px',
          animationMinHeight:
            '34px',
          animationMinWidth:
            '104px',
          borderRadius:
            '9px'
        }
      );

      /*
        VIP/smiley must stay OUTSIDE the Lottie wrapper so it does not
        stretch the animation itself.
      */
      nickWrap.className='bff-nick-wrap';nameRow.className='bff-name-row';const preferredNickWidth=nickWrap.style.minWidth;if(preferredNickWidth)nickWrap.style.flexBasis=preferredNickWidth;nickWrap.style.minWidth='0';nickWrap.style.flexShrink='1';
      const vipVariant =
        String(
          user?.[
            PacketDataKeys.VIP
          ] ?? ''
        ).trim();

      if(
        vipVariant &&
        vipVariant !== '0'
      ) {
        const vipBadge =
          document.createElement(
            'span'
          );

        vipBadge.className='bff-vip-badge';vipBadge.textContent =
          vipVariant === '1'
            ? '👑'
            : vipVariant;

        vipBadge.style.flexShrink =
          '0';
        vipBadge.style.fontSize =
          '18px';
        vipBadge.style.lineHeight='1.2';

        nameRow.appendChild(
          vipBadge
        );
      }

      info.appendChild(nameRow);

      const date =
        document.createElement('span');

      date.textContent =
        this.isSearch
          ? (
              isOnlineValue(
                f[
                  PacketDataKeys.IS_ONLINE
                ]
              )
                ? 'В сети'
                : 'Не в сети'
            )
          : formatActivity(
              f[
                PacketDataKeys.UPDATED
              ]
            );

      date.className='bff-date';date.style.marginTop='4px';
      date.style.fontSize = '13px';
      date.style.lineHeight = '1.1';
      date.style.color='#675952';
      date.style.opacity = '.9';

      info.appendChild(date);

      const actions =
        document.createElement('div');

      actions.className='bff-actions';
      row.appendChild(actions);

      if(
        f[
          PacketDataKeys.ROOM
        ]
      ) {
        const friendRoom =
          f[PacketDataKeys.ROOM];

        const roomGameStatus =
          Number(
            friendRoom?.[
              PacketDataKeys.STATUS
            ] ??
            friendRoom?.[
              PacketDataKeys.GAME_STATUS
            ] ??
            0
          );

        const roomIsRegistration =
          roomGameStatus === 0;

        const btnRoom =
          document.createElement('button');

        btnRoom.textContent =
          'В комнате';

        btnRoom.className='bff-action '+(roomIsRegistration?'bff-room-open':'bff-room-playing');btnRoom.type='button';
        btnRoom.onclick = async event => {
          event.stopPropagation();
          isClicked = true;

          /*
            Match the normal Rooms flow:
            tapping "В комнате" should first open the player list.
            The user decides whether to join from RoomPlayers -> "Войти".

            Keep the known room status so RoomPlayers can show
            "Регистрация / Подготовка / Игра началась" correctly.
          */
          try {
            await RoomPlayers(
              friendRoom[
                PacketDataKeys.OBJECT_ID
              ],
              roomGameStatus
            );
          } finally {
            /*
              RoomPlayers may close without navigation. Allow normal row
              interaction again in that case.
            */
            isClicked = false;
          }
        };

        actions.appendChild(
          btnRoom
        );
      }

      if(newMessages > 0) {
        const unread =
          document.createElement('div');

        unread.className='bff-unread';
        const count =
          document.createElement('span');

        count.textContent =
          `${newMessages}`;

        unread.appendChild(count);

        const img =
          document.createElement('img');

        img.width = 17;
        img.height = 13;
        img.style.objectFit =
          'contain';

        getTexture('ui/0Y.png')
          .then(src => {
            img.src = src;
          });

        unread.appendChild(img);
        actions.appendChild(unread);
      }

      if(isOutgoingRequest) {
        const sentLabel =
          document.createElement('span');

        sentLabel.textContent =
          'Отправлено';

        sentLabel.className='bff-sent';
        actions.appendChild(
          sentLabel
        );
      }

      if(isIncomingRequest) {
        const btnAcceptFriend=createElement('button',{text:'Принять',className:'bff-action bff-accept',appendTo:actions});
        btnAcceptFriend.type='button';
        btnAcceptFriend.onclick =
          async() => {
            isClicked = true;

            const confirmed =
              await ConfirmBox(
                'Принять заявку в друзья от данного пользователя?',
                {
                  title:
                    'ПРИНЯТЬ ДРУЖБУ'
                }
              );

            if(!confirmed)
              return;

            App.server.send(
              PacketDataKeys.ADD_FRIEND,
              {
                [PacketDataKeys.FRIEND_USER_OBJECT_ID]:
                  userObjectId
              }
            );

            const response =
              await App.server.awaitPacket(
                [
                  PacketDataKeys.ADD_FRIEND,
                  PacketDataKeys.YOUR_FRIENDSHIP_LIST_FULL
                ]
              );
            if (!response) return;

            if(
              response[
                PacketDataKeys.TYPE
              ] ==
                PacketDataKeys.YOUR_FRIENDSHIP_LIST_FULL
            ) {
              MessageBox(
                `Список ваших друзей полон. Вы уже добавили ${response[PacketDataKeys.FRIENDSHIP_LIST_LIMIT]} друзей в список друзей\n\nВы сможете добавить 200 друзей, если подключите VIP\n\nПожалуйста, освободите список ваших друзей`
              );

              return;
            }

            if(
              response[
                PacketDataKeys.TYPE
              ] ==
                PacketDataKeys.ADD_FRIEND
            ) {
              const key =
                this.peerRequestKey(f);

              this.requestEntries =
                this.requestEntries.filter(
                  entry =>
                    this.peerRequestKey(entry) !==
                    key
                );

              this.syncRequestBadge();
              row.remove();
            }
          };
      }

      if(!this.isSearch) {
        const btnRemoveFriend=createElement('button',{className:'bff-action bff-remove',appendTo:actions});
        btnRemoveFriend.type='button';
        btnRemoveFriend.title =
          isOutgoingRequest
            ? 'Отменить заявку'
            : isIncomingRequest
              ? 'Отклонить заявку'
              : 'Удалить из друзей';

        btnRemoveFriend.setAttribute('aria-label',btnRemoveFriend.title);
        btnRemoveFriend.innerHTML = `
          <svg width="20" height="20"
               viewBox="0 0 24 24"
               fill="none"
               stroke="currentColor"
               stroke-width="1.8"
               stroke-linecap="round"
               stroke-linejoin="round"
               aria-hidden="true">
            <path d="M4 7h16"/>
            <path d="M9 7V4h6v3"/>
            <path d="m7 7 1 13h8l1-13"/>
            <path d="M10 11v5M14 11v5"/>
          </svg>
        `;

        btnRemoveFriend.onclick =
          async() => {
            isClicked = true;

            const confirmed =
              await ConfirmBox(
                isOutgoingRequest
                  ? 'Отменить отправленную заявку в друзья?'
                  : isIncomingRequest
                    ? 'Отклонить входящую заявку в друзья?'
                    : 'Удалить данного пользователя из друзей? Все личные сообщения так-же будут удалены.',
                {
                  title:
                    isOutgoingRequest
                      ? 'ОТМЕНИТЬ ЗАЯВКУ'
                      : isIncomingRequest
                        ? 'ОТКЛОНИТЬ ЗАЯВКУ'
                        : 'УДАЛИТЬ ИЗ ДРУЗЕЙ',
                  height:
                    (
                      isOutgoingRequest ||
                      isIncomingRequest
                    )
                      ? 150
                      : 175
                }
              );

            if(!confirmed)
              return;

            App.server.send(
              PacketDataKeys.REMOVE_FRIEND,
              {
                [PacketDataKeys.FRIEND_USER_OBJECT_ID]:
                  userObjectId
              }
            );

            const response =
              await App.server.awaitPacket(
                [
                  PacketDataKeys.REMOVE_FRIEND
                ]
              );
            if (!response) return;

            if(
              response[
                PacketDataKeys.TYPE
              ] ==
                PacketDataKeys.REMOVE_FRIEND
            ) {
              const key =
                this.peerRequestKey(f);

              if(
                isOutgoingRequest ||
                isIncomingRequest
              ) {
                this.requestEntries =
                  this.requestEntries.filter(
                    entry =>
                      this.peerRequestKey(entry) !==
                      key
                  );
              } else {
                this.friendshipEntries =
                  this.friendshipEntries.filter(
                    entry =>
                      this.peerRequestKey(entry) !==
                      key
                  );
              }

              this.syncRequestBadge();
              row.remove();
            }
          };
      }

      this.list.appendChild(
        row
      );
    }

    if(displayData.length===0){
      const empty=document.createElement('div');empty.className='bff-empty';
      empty.textContent=this.isSearch?(this.searchValue.trim()?'Ничего не найдено':'Введите никнейм для поиска'):this.isRequests?'Пока нет заявок':'Список друзей пока пуст';
      this.list.appendChild(empty);
    }
    inputSearch?.focus();
  }
}