import { deleteHistoryRecord, historyViewer } from '../utils/HistoryStore';
import fs from "../../../core/src/fs/fs";
import App from "../App";
import PromptBox from "../dialog/PromptBox";
import PacketDataKeys from "../../../core/src/PacketDataKeys";
import { getRoleImg, getTexture } from "../utils/Resources";
import Dashboard from "./Dashboard";
import GlobalChat from "./GlobalChat";
import Room from "./Room";
import Screen from "./Screen";
import Box from "../dialog/Box";
import MessageBox from "../dialog/MessageBox";
import ContextMenu from "../component/ContextMenu";
import { when } from "../../../core/src/utils/TypeScript";
import LoadingBox from "../dialog/LoadingBox";
import { noXSS, wait } from "../../../core/src/utils/utils";
import RoomCreation from "./RoomCreation";
import format, { formatDate } from "../../../core/src/utils/format";
import ConfirmBox from "../dialog/ConfirmBox";
import { History } from "./History";
import RoomPlayers from "../dialog/RoomPlayers";
import { createElement } from "../../../core/src/utils/DOM";
import { Role } from "../enums";

const defaultFilterOptions = {
  version: 1,
  enabled: false,
  minPl: 5,
  maxPl: 21,
  minLvl: 1,
  maxLvl: 14,
  friends: false,
  vip: false,
  withoutVip: false,
  withPassword: false,
  withoutPassword: false,
  isRegistration: true,
  isStarted: true,
  roles: [2,5,6,7,8,9,10,11],
  noRoles: false
}

interface LobbyEntry {
  id: string;
  room: any;
  key?: string;
  elem?: HTMLDivElement;
  rils?: (data: any) => void;
}

export default class Rooms extends Screen {
  div!: HTMLDivElement
  titleElem!: HTMLDivElement
  subtitleElem!: HTMLDivElement
  headerActions!: HTMLDivElement

  search = "";

  filterOptions = { ...defaultFilterOptions }

  constructor(){
    super('Rooms', true);

    App.title = 'Комнаты';

    this.element.style.overflow = 'hidden';
    this.element.style.display = 'flex';
    this.element.style.flexDirection = 'column';
    this.element.style.height = '100%';
    

    this.element.id='bafia-rooms';
    const roomListStyle=document.createElement('style');
    roomListStyle.textContent=`#bafia-rooms{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif;color:#352d2d}
#bafia-rooms .brl-header{background:linear-gradient(115deg,#cb3d48,#a62833);border-bottom:1px solid #9d2932;color:#fff4ed;box-shadow:0 2px 7px #24202142;flex:none}
#bafia-rooms .brl-head-btn{width:44px;height:44px;flex:0 0 44px;margin:0;padding:9px;border-radius:11px;display:grid;place-items:center;background:#9c263455;border:1px solid #ef9b9c67;box-shadow:none;cursor:pointer;touch-action:manipulation;color:#fff7f0}
#bafia-rooms .brl-head-btn svg,#bafia-rooms .brl-head-btn img{width:24px;height:24px;object-fit:contain;pointer-events:none}
#bafia-rooms .brl-head-btn:enabled:hover,#bafia-rooms .brl-head-btn:enabled:active{background:#8d2434c9;transform:none}
#bafia-rooms .brl-head-btn[aria-pressed="true"],#bafia-rooms .brl-head-btn[aria-expanded="true"]{background:#f1d9cd;color:#922b35;border-color:#f2d6c7}
#bafia-rooms .brl-head-btn svg{stroke:currentColor}
#bafia-rooms .brl-head-btn:focus-visible{outline:2px solid #fff3db;outline-offset:1px}
#bafia-rooms .brl-search input{background:#dfd7d0;color:#352d2d;border:1px solid #baa99f;border-radius:10px}
#bafia-rooms .brl-search input:focus{border-color:#c75b61;box-shadow:0 0 0 2px #c75b6140}
#bafia-rooms .brl-list{scrollbar-width:thin;scrollbar-color:#8d827d transparent}
#bafia-rooms .brl-card{display:grid;grid-template-columns:minmax(0,1fr) auto;grid-template-areas:"name status" "roles players";align-items:center;gap:9px 8px;padding:12px 11px;margin:5px auto 8px;width:100%;min-height:94px;max-width:700px;border:1px solid #a49a92;border-left:3px solid #a39a93;border-radius:12px;box-sizing:border-box;color:#352d2d;box-shadow:0 2px 5px #18141730;cursor:pointer;touch-action:manipulation}
#bafia-rooms .brl-card[data-mine="0"]{grid-template-areas:"notice notice" "name status" "roles players";border-left-color:#638b65}
#bafia-rooms .brl-card[data-mine="1"]{grid-template-areas:"notice notice" "name status" "roles players";border-left-color:#ba6169}
#bafia-rooms .brl-notice{grid-area:notice;font-size:12px;line-height:1.2;font-weight:650;color:#37553d;overflow-wrap:anywhere;padding:3px 6px;background:#eef2dc85;border-radius:5px}
#bafia-rooms .brl-card[data-mine="1"] .brl-notice{color:#8e303b;background:#f2dede90}
#bafia-rooms .brl-title{grid-area:name;display:flex;align-items:center;gap:5px;min-width:0;font-weight:730;font-size:17px;line-height:1.18;overflow:hidden;cursor:pointer}
#bafia-rooms .brl-title .room-lvl{margin:0;width:23px;height:18px;object-fit:contain;flex:0 0 23px}
#bafia-rooms .brl-name{min-width:0;overflow:hidden;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow-wrap:anywhere;max-height:2.36em;line-height:1.18;white-space:normal;text-overflow:ellipsis}
#bafia-rooms .brl-vip{padding:2px 5px;font-size:10px;font-weight:800;line-height:1.1;flex:none;border:1px solid #b49a55;background:#d9c48d;color:#76571d;border-radius:5px;letter-spacing:.04em}
#bafia-rooms .brl-status{grid-area:status;justify-self:end;font-size:12px;font-weight:700;line-height:1.15;border-radius:6px;padding:5px 7px;white-space:nowrap;background:#ecd6d4;border:1px solid #cba2a0;color:#8b3138}
#bafia-rooms .brl-status[data-state="0"]{background:#d9e1cf;color:#405d37;border-color:#aab69a}
#bafia-rooms .brl-status[data-state="1"],#bafia-rooms .brl-status[data-state="2"]{background:#e4d6b6;color:#765723;border-color:#c6b183}
#bafia-rooms .brl-roles{grid-area:roles;display:flex;align-items:center;flex-wrap:wrap;gap:2px;min-width:0}
#bafia-rooms .brl-roles img{width:23px;height:27px;object-fit:contain;flex:none}
#bafia-rooms .brl-players{grid-area:players;justify-self:end;display:flex;align-items:center;justify-content:center;gap:2px;min-height:40px;padding:5px 9px;border-radius:8px;border:1px solid #aa9b91;background:#e7ded6;color:#55463e;font-weight:700;font-size:13px;line-height:1.2;box-sizing:border-box;white-space:nowrap;cursor:pointer}
#bafia-rooms .brl-players img{width:17px;height:17px;object-fit:contain}
#bafia-rooms .brl-players:hover{background:#f0e7de}

#bafia-rooms .brl-card{
  background:linear-gradient(110deg,#a79a92,#968980);
  color:#2b2220;border:1px solid #c3b4aa;border-left:3px solid #d2c1b7;
  box-shadow:0 2px 6px #241a1d50;gap:8px 8px;
}
#bafia-rooms .brl-card[data-game-state="0"]:not([data-mine="0"]):not([data-mine="1"]){
  background:linear-gradient(110deg,#b0a39b,#a09389);
  border-left-color:#e0d0c6;
}
#bafia-rooms .brl-card:is([data-game-state="1"],[data-game-state="2"]):not([data-mine="0"]):not([data-mine="1"]){
  background:linear-gradient(110deg,#b69a70,#a18154);
  border-color:#c3a478;border-left-color:#e2bf8a;
}
#bafia-rooms .brl-card[data-game-state="3"]:not([data-mine="0"]):not([data-mine="1"]){
  background:linear-gradient(110deg,#804d55,#653c46);
  border-color:#a9797d;border-left-color:#d29a9b;color:#fff1e9;
}
#bafia-rooms .brl-card[data-mine="0"]{
  background:linear-gradient(110deg,#516d55,#405b46);border-color:#9db198;border-left-color:#b8d0ae;color:#f5f5e8;
}
#bafia-rooms .brl-card[data-mine="1"]{
  background:linear-gradient(110deg,#89535a,#683f46);border-color:#b48283;border-left-color:#e2a09c;color:#fff0e8;
}
@media (hover:hover) and (pointer:fine){
  #bafia-rooms .brl-card:hover{filter:brightness(1.045)}
}
#bafia-rooms .brl-title{color:inherit;font-weight:730;text-shadow:none}
#bafia-rooms .brl-vip{background:transparent;border:0;border-radius:0;color:#4c3417;padding:0 0 0 2px;font-size:10px;letter-spacing:.07em}
#bafia-rooms .brl-card[data-mine="0"] .brl-vip,#bafia-rooms .brl-card[data-mine="1"] .brl-vip,#bafia-rooms .brl-card[data-game-state="3"] .brl-vip{color:#f5d487}
#bafia-rooms .brl-status{border:0;border-radius:0;background:none;color:#362229;padding:3px 0;font-size:12px;font-weight:750;letter-spacing:0;display:flex;align-items:center;gap:5px}
#bafia-rooms .brl-status::before{content:'';width:6px;height:6px;background:currentColor;flex:none;border-radius:50%}
#bafia-rooms .brl-status[data-state="0"]{background:none;color:#165719;border:0;font-size:13px}
#bafia-rooms .brl-status[data-state="1"],#bafia-rooms .brl-status[data-state="2"]{background:none;color:#392610;border:0}
#bafia-rooms .brl-card[data-game-state="3"] .brl-status,#bafia-rooms .brl-card[data-mine="1"] .brl-status{color:#ffe2db}
#bafia-rooms .brl-card[data-mine="0"] .brl-status{color:#c8f8a7}
#bafia-rooms .brl-card[data-mine="0"] .brl-status[data-state="1"],#bafia-rooms .brl-card[data-mine="0"] .brl-status[data-state="2"]{color:#ffe1a6}
#bafia-rooms .brl-notice{background:none;border-radius:0;color:#e0eecf;font-size:12px;font-weight:650;border-bottom:1px solid #b9c9b16a;padding:0 0 6px}
#bafia-rooms .brl-card[data-mine="1"] .brl-notice{background:none;color:#ffe0d9;border-color:#e1b4b36a}
#bafia-rooms .brl-players{color:#fff1e8;background:linear-gradient(135deg,#6b5e58,#524844);border:1px solid #67534e;border-radius:8px;box-shadow:inset 0 1px 0 #fff2e01c,0 2px 3px #281d1f3d;padding:6px 9px;font-size:12px;font-weight:680;gap:3px;min-height:40px;text-shadow:none;cursor:pointer}
#bafia-rooms .brl-players:hover{background:linear-gradient(135deg,#756762,#5f514d);border-color:#735b55}
#bafia-rooms .brl-players:active{background:#433936;box-shadow:inset 0 1px 3px #241c1c44}
#bafia-rooms .brl-card:is([data-game-state="1"],[data-game-state="2"]):not([data-mine="0"]):not([data-mine="1"]) .brl-players{background:linear-gradient(135deg,#725936,#5b4328);border-color:#876840}
#bafia-rooms .brl-card[data-mine="0"] .brl-players{background:linear-gradient(135deg,#3c5740,#304934);border-color:#a2ba99}
#bafia-rooms .brl-card[data-mine="1"] .brl-players,#bafia-rooms .brl-card[data-game-state="3"]:not([data-mine="0"]) .brl-players{background:linear-gradient(135deg,#60333e,#4e2832);border-color:#c09398}
#bafia-rooms .brl-roles{gap:3px}
#bafia-rooms .brl-roles img{width:23px;height:27px;filter:drop-shadow(0 1px 1px #18161745)}

@keyframes brl-enter{from{opacity:0;transform:translateY(-5px)}to{opacity:1;transform:none}}
@keyframes brl-exit{from{opacity:1}to{opacity:0}}`;
    this.element.appendChild(roomListStyle);
    const header = document.createElement('div');
    header.className = 'header brl-header';

    /*
      Android-like Rooms header:
      back | title + shown count | search / sort / filter
    */
    header.style.height = '64px';
    header.style.minHeight = '64px';
    header.style.display = 'flex';
    header.style.alignItems = 'center';
    header.style.padding = '6px 9px';
    header.style.boxSizing = 'border-box';
    header.style.gap = '8px';

    this.element.appendChild(header);

    const back = document.createElement('button');
    back.className = 'brl-head-btn';back.type='button';back.setAttribute('aria-label','Назад');
    back.onclick = () => this.emit('back');
    back.style.flexShrink = '0';
    header.appendChild(back);

    const backImg = document.createElement('img');
    backImg.width = 26;
    getTexture(`ui/Jb.png`).then(e => backImg.src = e);
    back.appendChild(backImg);

    const titleWrap = document.createElement('div');
    titleWrap.style.display = 'flex';
    titleWrap.style.flexDirection = 'column';
    titleWrap.style.justifyContent = 'center';
    titleWrap.style.minWidth = '0';
    titleWrap.style.flex = '1';
    titleWrap.style.color = 'white';
    header.appendChild(titleWrap);

    this.titleElem = document.createElement('div');
    this.titleElem.textContent = 'Комнаты';
    this.titleElem.style.fontSize = '22px';
    this.titleElem.style.fontWeight = '750';
    this.titleElem.style.lineHeight = '1.08';
    titleWrap.appendChild(this.titleElem);

    this.subtitleElem = document.createElement('div');
    this.subtitleElem.textContent = 'Показано: 0 из 0';
    this.subtitleElem.style.marginTop = '4px';
    this.subtitleElem.style.fontSize = '12px';
    this.subtitleElem.style.lineHeight = '1';
    this.subtitleElem.style.opacity='.88';titleWrap.appendChild(this.subtitleElem);

    this.headerActions = document.createElement('div');
    this.headerActions.style.display = 'flex';
    this.headerActions.style.alignItems = 'center';
    this.headerActions.style.gap = '4px';
    this.headerActions.style.flexShrink = '0';
    header.appendChild(this.headerActions);

    this.on('back', () => {
      App.screen = new Dashboard();
    });

    this.on('message', data => this.receiveListPacket(data));
    this.init();
  }

  reconnect() { void this.init(); }

  async init() {
    if (!this.beginLoad()) return;
    const self = this;
    const socket = App.server.webSocket;
    this.readyList = false;
    this.pendingList = [];
    const requested = App.server.send(PacketDataKeys.ADD_CLIENT_TO_ROOMS_LIST, {
      [PacketDataKeys.USER_OBJECT_ID]: App.user.objectId,
      [PacketDataKeys.TOKEN]: App.user.token
    });
    const data = requested ? await this.readPacket(PacketDataKeys.ROOMS) : null;
    if (this.lifecycleClosed || this.loadSocket !== socket) return;
    if (!requested || !this.currentLoad(socket) || !Array.isArray(data?.[PacketDataKeys.ROOMS])) {
      this.pendingList = undefined;
      if (!requested) this.loadSocket = undefined;
      this.networkError("Не удалось получить список комнат.", () => void this.init());
      return;
    }
    if (this.div) {
      this.acceptList(data[PacketDataKeys.ROOMS]);
      return;
    }
    if(!(await fs.existsFile(App.config.path + '/filter.json')))
      await fs.writeFile(App.config.path + '/filter.json', JSON.stringify(defaultFilterOptions));
    try {
      const filter = await fs.readFile(App.config.path + '/filter.json');
      this.filterOptions = { ...defaultFilterOptions, ...JSON.parse(filter) };
    } catch {}
    if(this.filterOptions.version != 1) {
      this.filterOptions.version = 1;
      this.filterOptions.enabled = false;
      await fs.writeFile(App.config.path + '/filter.json', JSON.stringify(this.filterOptions));
    }

    if (!this.currentLoad(socket)) return;
    const filterElem = document.createElement('div');
    filterElem.className='rooms-filter brl-search';filterElem.style.margin='0';filterElem.style.flexShrink='0';

    /*
      Search is hidden until the magnifier is tapped, like the original.
      Filter/sort remain functional through the header icon buttons.
    */
    filterElem.style.display = 'none';
    filterElem.style.padding = '7px 9px';
    filterElem.style.boxSizing = 'border-box';
    filterElem.style.background = 'rgba(77,70,69,.82)';

    this.element.appendChild(filterElem);

    {
      const inputSearch = document.createElement('input');
      inputSearch.placeholder = 'Поиск';
      inputSearch.size = 30;
      inputSearch.style.width = '100%';
      inputSearch.style.height = '44px';
      inputSearch.style.boxSizing = 'border-box';
      inputSearch.style.fontSize = '16px';
      inputSearch.style.padding = '0 14px';
      inputSearch.style.borderRadius = '10px';
      inputSearch.style.border = '1px solid #baa99f';
      inputSearch.onchange = inputSearch.onkeyup = () => {
        this.search = inputSearch.value;
        this.updateRooms();
      }
      filterElem.appendChild(inputSearch);

      const filterBtn = document.createElement('button');
      filterBtn.textContent = `Фильтр`;
      filterBtn.onclick = () => {
        const box = new Box({ title: 'ФИЛЬТР', width: 380, height: 620, canCloseAnywhere: true });
        box.element.classList.add('bafia-rooms-filter-box');box.element.id='bafia-room-filter';
        Object.assign(box.element.style,{width:'min(380px,calc(100% - 20px))',height:'min(620px,calc(100% - 20px))'});
        const shell=box.content.parentElement?.parentElement;
        const contentHost=box.content.parentElement;
        if(shell && contentHost){
          Object.assign(shell.style,{height:'100%',display:'flex',flexDirection:'column',background:'var(--bafia-header-gradient,linear-gradient(115deg,#c63b46,#aa2f39))'});
          Object.assign(contentHost.style,{height:'auto',minHeight:'0',flex:'1',display:'flex'});
          if(shell.firstElementChild instanceof HTMLElement){shell.firstElementChild.style.flexShrink='0';shell.firstElementChild.style.fontWeight='700';}
        }
        box.content.classList.add('brf-content');
        Object.assign(box.content.style,{height:'auto',minHeight:'0',overflow:'hidden',display:'flex',flexDirection:'column',background:'#c9c0b8'});
        const filterDesign=document.createElement('style');
        filterDesign.textContent=`#bafia-room-filter{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif}
#bafia-room-filter .brf-content{background:#c9c0b8;color:#392f2d;overflow:hidden;border:1px solid #a99c95;box-sizing:border-box}
#bafia-room-filter .brf-scroll{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#998a82 transparent;padding:10px;box-sizing:border-box;display:flex;flex-direction:column;gap:7px}
#bafia-room-filter .brf-heading{font-size:12px;font-weight:740;letter-spacing:.04em;text-transform:uppercase;color:#6c5650;margin:7px 4px 0;line-height:1.2}
#bafia-room-filter .brf-section{display:flex;flex-direction:column;gap:4px;padding:6px;border:1px solid #b9ada4;border-radius:10px;background:#d9d1c9;box-sizing:border-box}
#bafia-room-filter .brf-range{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
#bafia-room-filter .brf-row{display:flex;align-items:center;justify-content:space-between;gap:9px;min-height:39px;padding:5px 8px;border-radius:7px;background:#e1d9d1;box-sizing:border-box;color:#4b3c37;font-size:14px;line-height:1.24;cursor:pointer}
#bafia-room-filter .brf-row span{flex:1;min-width:0;overflow-wrap:anywhere}
#bafia-room-filter .brf-row.brf-main{min-height:49px;background:#aa3943;color:#fff5ee;font-weight:730;box-shadow:0 2px 5px #62403922;padding:7px 11px}
#bafia-room-filter .brf-row.brf-main span{color:inherit}
#bafia-room-filter .brf-row.brf-number{display:flex;flex-direction:column;align-items:stretch;gap:5px;cursor:default}
#bafia-room-filter .brf-number input{width:100%;min-width:0;min-height:40px;background:#e4dcd5;color:#4c3934;border:1px solid #bba99d;border-radius:7px;font-weight:700;text-align:center;font-size:16px;box-sizing:border-box;padding:5px}
#bafia-room-filter .brf-number input:focus{border-color:#b8454e;box-shadow:0 0 0 1px #b8454e}
#bafia-room-filter .brf-row input[type="checkbox"]{appearance:auto;accent-color:#b53541;width:22px;height:22px;margin:0;flex:0 0 22px;padding:0;cursor:pointer}
#bafia-room-filter .brf-main input[type="checkbox"]{accent-color:#e8afab}
#bafia-room-filter .brf-role img{width:25px;height:30px;flex:none;object-fit:contain}
#bafia-room-filter .brf-footer{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.3fr);gap:8px;padding:9px;flex:none;border-top:1px solid #b4a59c;background:#d6ccc3;border-radius:0 0 10px 10px}
#bafia-room-filter .brf-footer button{width:100%;min-height:44px;padding:5px 7px;margin:0;font-size:15px;font-weight:700;border:1px solid #baa69b;border-radius:8px;box-shadow:none;background:#e6dcd3;color:#574540;touch-action:manipulation;cursor:pointer}
#bafia-room-filter .brf-footer button:enabled:hover,#bafia-room-filter .brf-footer button:enabled:active{background:#d7c7ba;transform:none}
#bafia-room-filter .brf-footer .brf-done{background:linear-gradient(140deg,#c9434d,#a82e39);border-color:#96303a;color:#fff4ec}
#bafia-room-filter .brf-footer .brf-done:enabled:hover,#bafia-room-filter .brf-footer .brf-done:enabled:active{background:#9c3039;transform:none}`;
        box.element.appendChild(filterDesign);
        const e = createElement('div', {
          css: {
            display: 'flex',
            flexDirection: 'column',
            padding: '10px',
            color: 'black'
          },
          appendTo: box.content
        });

        e.style.cssText='';e.className='brf-scroll';
        let section=e;
        const footer=document.createElement('div');footer.className='brf-footer';box.content.appendChild(footer);
                let mainEl!: HTMLInputElement
        function add<T extends string | number | boolean>(name: string, value: T, onChange?: (value: T) => void, main = false, limits?: [number, number]){
          const isBool = typeof value == 'boolean';
          const isNum = typeof value == 'number';

          const el = createElement('label', {
            css: {
              display: 'flex',
              flexDirection: isBool ? 'row' : 'column',
              justifyContent: isBool ? 'space-between' : 'flex-start',
              alignItems: isBool ? 'center' : 'stretch',
              marginBottom: '12px',
              gap: '6px'
            },
            appendTo: section
          });


          el.style.cssText='';
          el.className='brf-row'+(isNum?' brf-number':'')+(main?' brf-main':'');
                    createElement('span', {
            css: {
              fontSize: '14px',
              color: 'inherit'
            },
            text: name,
            appendTo: el
          });

          const val = createElement('input', {
            type: isBool ? 'checkbox' : isNum ? 'number' : 'text',
            css: {
              padding: isBool ? '0' : '6px 8px',
              borderRadius: '4px',
              border: isBool ? 'none' : '1px solid #ccc',
              zoom: isBool ? '1.5' : undefined
            },
            appendTo: el
          });
          

          if(isNum && limits){val.min=String(limits[0]);val.max=String(limits[1]);}

          val.style.cssText='';
                              if(main)
            mainEl = val;

          if(isBool) {
            (val as HTMLInputElement).checked = value as boolean;
          } else {
            val.value = String(value ?? '');
          }

          val.onchange = () => {
            if(!onChange) return;

            if(isBool) {
              onChange((val as HTMLInputElement).checked as T);
            } else if(isNum) {
              let parsed = parseInt(val.value, 10);if(limits){parsed=Math.max(limits[0],Math.min(limits[1],isNaN(parsed)?limits[0]:parsed));val.value=String(parsed);}
              onChange((isNaN(parsed) ? 0 : parsed) as T);
            } else {
              onChange(val.value as T);
            }

            if(!main && !self.filterOptions.enabled) {
              self.filterOptions.enabled = true;
              mainEl.checked = true;
            }

            self.updateRooms();
            fs.writeFile(App.config.path + '/filter.json', JSON.stringify(self.filterOptions));
          };
        }
        function addBtn(text: string, onClick?: () => void){
          const btn = createElement('button', {
            text,
            css: {
              width: '100%'
            },
            appendTo: footer
          });
          btn.onclick = () => onClick?.();return btn;
        }
        function addH(text: string, { fontSize = 16, margin = '10px' } = {}, range = false){
          const h=document.createElement('div');h.className='brf-heading';h.textContent=text;e.appendChild(h);
          section=document.createElement('div');section.className='brf-section'+(range?' brf-range':'');e.appendChild(section);
        }
        function addRole(name: string, key: number, image: Promise<string>){
          const div = createElement('label', {
            css: {
              display: 'flex',
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '12px',
              gap: '6px'
            },
            appendTo: section
          });
          div.style.cssText='';div.className='brf-row brf-role';
          const img = document.createElement('img');
          img.width = 25;
          image.then(e => img.src = e);
          div.appendChild(img);
          const span = document.createElement('span');
          span.style.width = '100%'
          span.style.textAlign = 'left';
          span.textContent = name;
          div.appendChild(span);
          const cb = document.createElement('input');
          
          cb.type = 'checkbox';
          cb.checked = self.filterOptions.roles.includes(key);
          cb.onchange = () => {
            self.filterOptions.roles =
              self.filterOptions.roles.includes(key)
                ? self.filterOptions.roles.filter(v => v !== key)
                : [...self.filterOptions.roles, key];
            self.updateRooms();
          }
          div.appendChild(cb);
        }
        addBtn('Сбросить', () => {
          this.filterOptions = { ...defaultFilterOptions };
          fs.writeFile(App.config.path + '/filter.json', JSON.stringify(defaultFilterOptions));
          this.updateRooms();
          box.destroy();
          filterBtn.click();
        });

        addBtn('Готово',()=>box.close()).className='brf-done';
                add('Включить фильтр', this.filterOptions.enabled, v => this.filterOptions.enabled = v, true);

        addH('Игроки и уровень',{},true);
                add('Мин. игроков', this.filterOptions.minPl, v => this.filterOptions.minPl = v);
        add('Макс. игроков', this.filterOptions.maxPl, v => this.filterOptions.maxPl = v);
        add('Мин. лвл', this.filterOptions.minLvl, v => this.filterOptions.minLvl = v, false, [1,14]);
        add('Макс. лвл', this.filterOptions.maxLvl, v => this.filterOptions.maxLvl = v, false, [1,14]);

        addH('Тип комнаты');
                add('Есть друзья в комнате', this.filterOptions.friends, v => this.filterOptions.friends = v);
        add('Только VIP комнаты', this.filterOptions.vip, v => this.filterOptions.vip = v);
        add('Без VIP комнат', this.filterOptions.withoutVip, v => this.filterOptions.withoutVip = v);
        add('Комнаты без пароля', this.filterOptions.withoutPassword, v => this.filterOptions.withoutPassword = v);
        add('Комнаты с паролем', this.filterOptions.withPassword, v => this.filterOptions.withPassword = v);
        addH(`Статус комнаты`, { fontSize: 13, margin: '5px' });
        add('Идет регистрация', this.filterOptions.isRegistration, v => this.filterOptions.isRegistration = v);
        add('Игра началась', this.filterOptions.isStarted, v => this.filterOptions.isStarted = v);
        addH(`Команда мафии`, { fontSize: 13, margin: '5px' });
        addRole(`Террорист`, 6, getRoleImg(Role.TERRORIST))
        addRole(`Бармен`, 9, getRoleImg(Role.BARMAN))
        addRole(`Информатор`, 11, getRoleImg(Role.INFORMER))
        addH(`Команда мирных жителей`, { fontSize: 13, margin: '5px' });
        addRole(`Доктор`, 2, getRoleImg(Role.DOCTOR))
        addRole(`Любовница`, 5, getRoleImg(Role.LOVER))
        addRole(`Журналист`, 7, getRoleImg(Role.JOURNALIST))
        addRole(`Телохранитель`, 8, getRoleImg(Role.BODYGUARD))
        addRole(`Шпион`, 10, getRoleImg(Role.SPY));
        add('Только комнаты без этих ролей', this.filterOptions.noRoles, v => this.filterOptions.noRoles = v);
      }
      filterBtn.style.display = 'none';
      filterElem.appendChild(filterBtn);

      const sortBtn = document.createElement('button');
      sortBtn.textContent = `Сортировка`;
      sortBtn.onclick = () => {
        MessageBox('Скоро..');
        // const box = new Box({ title: 'СОРТИРОВКА', width: 150, height: 150, canCloseAnywhere: true });
      }
      sortBtn.style.display = 'none';
      filterElem.appendChild(sortBtn);

      const makeHeaderButton = (
        svg: string,
        ariaLabel: string
      ) => {
        const button =
          document.createElement('button');

        button.type = 'button';
        button.setAttribute(
          'aria-label',
          ariaLabel
        );

        button.innerHTML = svg;
        button.className='brl-head-btn';
        this.headerActions.appendChild(
          button
        );

        return button;
      };

      const searchAction =
        makeHeaderButton(
          `<svg viewBox="0 0 24 24" width="36" height="36"
                fill="none" stroke="white" stroke-width="1.8"
                stroke-linecap="round">
             <circle cx="10.5" cy="10.5" r="6.5"/>
             <path d="M15.5 15.5 21 21"/>
           </svg>`,
          'Поиск'
        );

      const sortAction =
        makeHeaderButton(
          `<svg viewBox="0 0 24 24" width="35" height="35"
                fill="none" stroke="white" stroke-width="2.1"
                stroke-linecap="square">
             <path d="M5 7h14"/>
             <path d="M5 12h10"/>
             <path d="M5 17h6"/>
           </svg>`,
          'Сортировка'
        );

      const filterAction =
        makeHeaderButton(
          `<svg viewBox="0 0 24 24" width="36" height="36"
                fill="none" stroke="white" stroke-width="1.8"
                stroke-linejoin="round">
             <path d="M4 5h16l-6.2 7.2V19l-3.6-2v-4.8L4 5Z"/>
           </svg>`,
          'Фильтр'
        );

      searchAction.setAttribute('aria-expanded','false');
      searchAction.onclick = () => {
        const opening =
          filterElem.style.display === 'none';

        filterElem.style.display =
          opening ? 'block' : 'none';


        searchAction.setAttribute('aria-expanded',String(opening));        if(opening) {
          inputSearch.focus();
        } else {
          inputSearch.blur();
        }
      };

      sortAction.onclick = () =>
        sortBtn.click();

      filterAction.setAttribute('aria-pressed',String(this.filterOptions.enabled));filterAction.onclick = () => filterBtn.click();

      this.on('keydown', e => {
        if(e.ctrlKey && e.key == 'f'){

          if(filterElem.style.display==='none')searchAction.click();          inputSearch.focus();
          e.preventDefault();
        }
      });
    }

    this.div = document.createElement('div');
    this.div.className='brl-list';this.div.style.textAlign='center';
    this.div.style.overflowY = 'auto';
    this.div.style.overflowX = 'hidden';
    this.div.style.flex = '1';
    this.div.style.minHeight = '0';
    this.div.style.boxSizing = 'border-box';
    this.div.style.padding = '7px 9px 8px';
    this.element.appendChild(this.div);

    this.acceptList(data[PacketDataKeys.ROOMS]);

    const divBtns = document.createElement('div');
    divBtns.style.height = '64px';
    divBtns.style.display = 'flex';
    divBtns.style.alignItems = 'center';
    divBtns.style.justifyContent = 'center';
    divBtns.style.padding = '7px 9px';
    divBtns.style.boxSizing = 'border-box';
    divBtns.style.flexShrink = '0';
    this.element.appendChild(divBtns);

    divBtns.id='bafia-rooms-create-actions';
    const createButtonStyle=document.createElement('style');createButtonStyle.textContent=`#bafia-rooms-create-actions button.bfc-create{width:100%;max-width:560px;height:50px;min-height:50px;box-sizing:border-box;margin:0;padding:0 12px;display:flex;align-items:center;justify-content:center;gap:8px;border:1px solid #a12d37;border-radius:10px;background:linear-gradient(140deg,#d94751,#b92e3b);color:#fff8f2;font-size:17px;font-weight:750;line-height:1.2;box-shadow:0 2px 4px #20151b50;cursor:pointer;touch-action:manipulation}
#bafia-rooms-create-actions button.bfc-create:enabled:hover,#bafia-rooms-create-actions button.bfc-create:enabled:active{background:#a92b35;transform:none}
#bafia-rooms-create-actions button.bfc-create:focus-visible{outline:2px solid #d27883;outline-offset:1px}`;divBtns.appendChild(createButtonStyle);
    const btnCreateRoom = document.createElement('button');
    btnCreateRoom.type='button';btnCreateRoom.className='bfc-create';
    btnCreateRoom.textContent = 'Создать комнату';
    btnCreateRoom.onclick = () => App.screen = new RoomCreation();
    divBtns.appendChild(btnCreateRoom);
  }

  rooms: LobbyEntry[] = [];
  private readonly byRoom = new Map<string, LobbyEntry>();
  private readonly leaving = new Map<string, HTMLDivElement>();
  private shown = 0;
  private pendingList?: any[];
  private readyList = false;

  getRoomByObjectId(id: string) {
    return this.byRoom.get(String(id));
  }

  private receiveListPacket(data: any) {
    const k = PacketDataKeys;
    const type = data?.[k.TYPE];
    if (type !== k.ADD && type !== k.REMOVE && type !== k.GAME_STATUS_IN_ROOMS_LIST &&
        type !== k.ROOM_IN_LOBBY_STATE) return;
    if (!this.currentLoad(App.server.webSocket)) return;
    if (this.pendingList) {
      this.pendingList.push(data);
      return;
    }
    if (!this.readyList) return;
    if (type === k.ADD) return this.addRoom(data[k.ROOM], true);
    if (type === k.REMOVE) return this.removeRoom(String(data[k.ROOM_OBJECT_ID]));
    if (type === k.GAME_STATUS_IN_ROOMS_LIST) {
      const row = this.getRoomByObjectId(data[k.ROOM_OBJECT_ID]);
      const raw = data[k.STATUS];
      const status = typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : raw;
      if (!row || !Number.isInteger(status) || status < 0 || status === row.room[k.STATUS]) return;
      this.changeRoom(row, {...row.room, [k.STATUS]: status}, false);
      return;
    }
    const state = data[k.ROOM_IN_LOBBY_STATE];
    const row = this.getRoomByObjectId(state?.[k.ROOM_OBJECT_ID]);
    const count = state?.[k.PLAYERS_IN_ROOM];
    if (!row || !Number.isInteger(count) || count < 0 || count === row.room[k.PLAYERS_NUM]) return;
    // Keep hidden rows current as well. The open roster receives the original packet.
    row.room[k.PLAYERS_NUM] = count;
    row.rils?.(state);
  }

  refreshTitle() {
    const label = 'Показано: ' + this.shown + ' из ' + this.rooms.length;
    if (this.subtitleElem.textContent !== label) this.subtitleElem.textContent = label;
    const button = this.headerActions.querySelector('[aria-label="Фильтр"]');
    const pressed = String(this.filterOptions.enabled);
    if (button && button.getAttribute('aria-pressed') !== pressed) button.setAttribute('aria-pressed', pressed);
  }

  private compareRooms(a: any, b: any) {
    const k = PacketDataKeys;
    return (a[k.ROOM_STATUS] ?? 2) - (b[k.ROOM_STATUS] ?? 2) ||
      a[k.STATUS] - b[k.STATUS] || a[k.MIN_LEVEL] - b[k.MIN_LEVEL];
  }

  private cardKey(room: any) {
    const k = PacketDataKeys;
    // The game state and the live player count have their own in-place updates.
    return JSON.stringify([room[k.ROOM_STATUS], room[k.MIN_LEVEL], room[k.TITLE],
      room[k.MIN_PLAYERS], room[k.MAX_PLAYERS], room[k.SELECTED_ROLES], room[k.PASSWORD],
      room[k.VIP], room[k.FRIEND_IN_ROOM], room[k.SAME_ROOM], room.statusText]);
  }

  private static statusLabel(state: number) {
    return state == 0 ? 'Регистрация' : state == 3 ? 'Игра началась' : 'Подготовка';
  }

  private reconcileCard(row: LobbyEntry, room: any, animate = false) {
    const k = PacketDataKeys;
    const visible = this.filter(room);
    const key = this.cardKey(room);
    if (row.elem && (!visible || key !== row.key)) {
      row.elem.remove();
      row.elem = undefined;
      row.rils = undefined;
      this.shown--;
    }
    row.key = key;
    if (!row.elem) {
      row.room = {...room};
      if (!visible) return;
      const card = Rooms.getRoomElement(row.room, true);
      row.elem = card.elem;
      row.rils = card.updateLobbyState;
      if (animate) row.elem.style.animation = 'brl-enter .28s ease-out both';
      this.shown++;
      return;
    }
    // Handlers in getRoomElement close over this exact object.
    if (row.room[k.STATUS] !== room[k.STATUS]) {
      const status = row.elem.querySelector<HTMLElement>('.brl-status')!;
      status.textContent = Rooms.statusLabel(room[k.STATUS]);
      status.dataset.state = row.elem.dataset.gameState = String(room[k.STATUS]);
    }
    if (row.room[k.PLAYERS_NUM] !== room[k.PLAYERS_NUM]) {
      row.rils?.({[k.PLAYERS_IN_ROOM]: room[k.PLAYERS_NUM]});
    }
    if (row.room !== room) Object.assign(row.room, room);
  }

  // Keep the first stationary visible card at its old offset when rows above
  // it move. offsetTop is independent of the entry animation's transform.
  private rememberPosition(moving?: HTMLElement) {
    const list = this.div;
    const scroll = list.scrollTop;
    if (scroll <= 0) return (_moved?: Set<HTMLElement>) => {};
    const bounds = list.getBoundingClientRect();
    let lo = 0, hi = list.children.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (list.children[mid].getBoundingClientRect().bottom <= bounds.top) lo = mid + 1;
      else hi = mid;
    }
    const anchors: {node: HTMLElement, offset: number}[] = [];
    for (let i = lo; i < list.children.length; i++) {
      const node = list.children[i] as HTMLElement;
      if (node.getBoundingClientRect().top >= bounds.bottom) break;
      if (node !== moving && !node.inert) anchors.push({node, offset: node.offsetTop});
    }
    return (moved?: Set<HTMLElement>) => {
      const keep = anchors.find(a => a.node.parentNode === list && !moved?.has(a.node));
      const next = scroll + (keep ? keep.node.offsetTop - keep.offset : 0);
      if (Math.abs(list.scrollTop - next) > 0.5) list.scrollTop = next;
    };
  }

  private acceptList(snapshot: any[]) {
    const restore = this.rememberPosition();
    for (const id of this.leaving.keys()) this.finishExit(id);
    const incoming = new Map<string, any>();
    for (const room of snapshot) {
      const id = room?.[PacketDataKeys.OBJECT_ID];
      if (id != null && id !== '') incoming.set(String(id), room);
    }
    for (const [id, row] of this.byRoom) {
      if (incoming.has(id)) continue;
      if (row.elem) { row.elem.remove(); this.shown--; }
      this.byRoom.delete(id);
    }
    const moved = new Set<HTMLElement>();
    this.rooms = [];
    for (const [id, room] of incoming) {
      const row: LobbyEntry = this.byRoom.get(id) ?? {id, room};
      // Moving a single sort key must not detach all intervening siblings.
      if (row.elem && this.compareRooms(row.room, room) !== 0) {
        moved.add(row.elem);
        row.elem.remove();
      }
      this.byRoom.set(id, row);
      this.reconcileCard(row, room);
      this.rooms.push(row);
    }
    this.rooms.sort((a,b) => this.compareRooms(a.room, b.room));
    this.placeList();
    restore(moved);
    const packets = this.pendingList ?? [];
    this.pendingList = undefined;
    this.readyList = true;
    for (const packet of packets) this.receiveListPacket(packet);
  }

  private placeList() {
    if (!this.div.firstChild) {
      const fragment = document.createDocumentFragment();
      for (const row of this.rooms) if (row.elem) fragment.append(row.elem);
      this.div.append(fragment);
    } else {
      let next: ChildNode | null = this.div.firstChild;
      for (const {elem} of this.rooms) {
        if (!elem) continue;
        if (elem === next) next = next.nextSibling;
        else this.div.insertBefore(elem, next);
      }
    }
    this.refreshTitle();
  }

  updateRooms() {
    const restore = this.rememberPosition();
    for (const id of this.leaving.keys()) this.finishExit(id);
    for (const row of this.rooms) this.reconcileCard(row, row.room);
    this.placeList();
    restore();
  }

  private changeRoom(row: LobbyEntry, data: any, animate: boolean) {
    const before = this.shown;
    const index = this.rooms.indexOf(row);
    const restore = this.rememberPosition(row.elem);
    this.finishExit(row.id);
    if (index >= 0) this.rooms.splice(index, 1);
    // Match stable Array.sort: retain the old relative order of equal keys.
    let pos = index < 0 ? this.rooms.length : index;
    while (pos > 0 && this.compareRooms(this.rooms[pos-1].room, data) > 0) pos--;
    while (pos < this.rooms.length && this.compareRooms(this.rooms[pos].room, data) < 0) pos++;
    const old = row.elem;
    this.reconcileCard(row, data, animate);
    this.rooms.splice(pos, 0, row);
    if (row.elem && (old !== row.elem || pos !== index)) {
      let next = pos + 1;
      while (next < this.rooms.length && !this.rooms[next].elem) next++;
      const sibling = this.rooms[next]?.elem ?? null;
      if (row.elem.parentNode !== this.div || row.elem.nextSibling !== sibling)
        this.div.insertBefore(row.elem, sibling);
    }
    if (index < 0 || before !== this.shown) this.refreshTitle();
    restore();
  }

  addRoom(room: any, animation = false) {
    const k = PacketDataKeys;
    if (room?.[k.OBJECT_ID] == null || room[k.OBJECT_ID] === '') return;
    const id = String(room[k.OBJECT_ID]);
    const row = this.byRoom.get(id);
    if (row && row.key === this.cardKey(room) && row.room[k.STATUS] === room[k.STATUS]) {
      const count = room[k.PLAYERS_NUM];
      if (Number.isInteger(count) && count >= 0 && count !== row.room[k.PLAYERS_NUM]) {
        row.room[k.PLAYERS_NUM] = count;
        row.rils?.({[k.PLAYERS_IN_ROOM]: count});
      }
      return;
    }
    if (row) return this.changeRoom(row, room, false);
    const entry = {id, room};
    this.byRoom.set(id, entry);
    this.changeRoom(entry, room, animation);
  }

  private finishExit(id: string) {
    const node = this.leaving.get(id);
    if (!node) return;
    this.removeTimeout('room-exit:' + id);
    this.leaving.delete(id);
    node.remove();
  }

  private removeRoom(id: string) {
    const row = this.byRoom.get(id);
    if (!row) return;
    this.byRoom.delete(id);
    this.rooms.splice(this.rooms.indexOf(row), 1);
    const node = row.elem;
    if (node) {
      this.shown--;
      node.inert = true;
      node.style.pointerEvents = 'none';
      node.style.animation = 'brl-exit 1s ease-out forwards';
      this.leaving.set(id, node);
      this.setTimeout('room-exit:' + id, () => {
        if (this.leaving.get(id) !== node) return;
        const restore = this.rememberPosition(node);
        this.finishExit(id);
        restore();
      }, 1250);
    }
    this.refreshTitle();
  }

  destroy() {
    this.pendingList = undefined;
    this.readyList = false;
    this.leaving.clear();
    this.byRoom.clear();
    this.rooms.length = 0;
    super.destroy();
  }

  // getRoleImg/getTexture cache completed reads. A single list render can
  // request the same icon hundreds of times before the first read resolves.
  private static readonly pendingIcons = new Map<string, Promise<string>>();
  private static listIcon(key: string, load: () => Promise<string>) {
    const current = Rooms.pendingIcons.get(key);
    if (current) return current;
    const pending = load().finally(() => Rooms.pendingIcons.delete(key));
    Rooms.pendingIcons.set(key, pending);
    return pending;
  }

  filter(room: any): boolean {
    if(!room) return false;

    const searchStr = this.search.trim().toLowerCase();
    if(searchStr !== '') {
      const title = (room[PacketDataKeys.TITLE] as string || '').toLowerCase();
      if(!title.includes(searchStr)) return false;
    }

    if(!this.filterOptions.enabled) return true;

    const status = room[PacketDataKeys.STATUS];
    if(status == 0 && !this.filterOptions.isRegistration) return false;
    if(status == 3 && !this.filterOptions.isStarted) return false;

    const roomLvl = room[PacketDataKeys.MIN_LEVEL];
    if(roomLvl < this.filterOptions.minLvl || roomLvl > this.filterOptions.maxLvl) return false;

    if(room[PacketDataKeys.MIN_PLAYERS] < this.filterOptions.minPl) return false;
    if(room[PacketDataKeys.MAX_PLAYERS] > this.filterOptions.maxPl) return false;

    if(!room[PacketDataKeys.VIP] && this.filterOptions.vip) return false;
    if(room[PacketDataKeys.VIP] && this.filterOptions.withoutVip) return false;

    if(!room[PacketDataKeys.PASSWORD] && this.filterOptions.withPassword) return false;
    if(room[PacketDataKeys.PASSWORD] && this.filterOptions.withoutPassword) return false;

    if(!room[PacketDataKeys.FRIEND_IN_ROOM] && this.filterOptions.friends) return false;

    const roomRoles: number[] = room[PacketDataKeys.SELECTED_ROLES] || [];
    const hasMatch = roomRoles.some(role => this.filterOptions.roles.includes(role));

    if(this.filterOptions.noRoles) {
      if(hasMatch) return false;
    } else {
      if(!hasMatch) return false;
    }

    return true;
  }

  static orderRoles = [2, 7, 10, 11, 9, 5, 6, 8];
  static getRoomElement(room: any, listStyle = false): {
    elem: HTMLDivElement
    onJoin: (callback: Function) => void
    onJoinBlocked: (callback: (message: string) => void) => void
    onViewRoomPlayers: (callback: Function) => void
    updateLobbyState: (data: any) => void
  } {
    const isHistory = typeof room.isHistory == 'boolean' && room.isHistory;
    const isProfileInfo = typeof room[PacketDataKeys.SAME_ROOM] == 'boolean';
    const objectId = room[PacketDataKeys.OBJECT_ID];
    const level = room[PacketDataKeys.MIN_LEVEL];
    const rawMyStatus =
      isProfileInfo
        ? 2
        : room[PacketDataKeys.ROOM_STATUS];

    const myStatus =
      typeof rawMyStatus == 'number'
        ? rawMyStatus
        : 2;
    const statusText = room.statusText;
    const rank = level == 3 ? 2 : level == 5 ? 3 : level == 7 ? 4 : level == 9 ? 5 : level == 11 ? 6 : 1;
    const selectedRoles = room[PacketDataKeys.SELECTED_ROLES] ?? [];
    const hasPassword = room[PacketDataKeys.PASSWORD];
    const friends = room[PacketDataKeys.FRIEND_IN_ROOM];

    let clickType = '';
    let joinCallback: Function = () => {}
    let joinBlockedCallback:
      (message: string) => void =
        message => {
          MessageBox(message);
        };

    let viewRoomPlayersCallback: Function = () => {}

    let prompting = false;
    async function join() {
      const owner = App.screen;
      await new Promise(res => setTimeout(res, 0));
      if (prompting || owner !== App.screen || !div.isConnected || div.inert) return;
      if(clickType) {
        viewRoomPlayersCallback();
        RoomPlayers(
          objectId,
          Number(
            room[PacketDataKeys.STATUS]
          ) || 0
        );
        clickType = '';
        return;
      }

      if(
        isProfileInfo &&
        !isHistory &&
        Number(
          room[PacketDataKeys.STATUS] ?? 0
        ) !== 0
      ) {
        joinBlockedCallback(
          'Игра уже началась'
        );

        return;
      }

      joinCallback();

      if(hasPassword) {
        prompting = true;
        let password = await PromptBox(`Эта комната под замком\n\nПожалуйста введите пароль`, { btnText: `Применить`, placeholder: `Пароль`, title: 'ВВЕСТИ ПАРОЛЬ', height: 200, canCloseAnywhere: true });
        prompting = false;
        if (!password || owner !== App.screen || (listStyle && (!div.isConnected || div.inert))) return;
        App.screen = new Room(objectId, { password });
        return;
      }
      if(isHistory) {
        App.screen = new Room(objectId, { isHistory, data: room.data });
      } else {
        App.screen = new Room(objectId);
      }
    }

    const div = document.createElement('div');
    div.className = 'room';

    if (!listStyle) {
      div.style.position = 'relative';
      div.style.height = '96px';
      div.style.minHeight = '96px';
      div.style.maxHeight = '96px';
      div.style.margin = '5px 9px';
      div.style.padding = '10px 10px';
      div.style.borderRadius = '9px';
      div.style.boxSizing = 'border-box';
      div.style.overflow = 'hidden';
      div.style.textAlign = 'left';
    }
    const levelImg = document.createElement('img');
    levelImg.className = 'room-lvl'
    const title = document.createElement('div');
    title.className = 'room-title';
    if (!listStyle) {
      title.style.display = 'flex';
      title.style.alignItems = 'center';
      title.style.gap = '7px';
      title.style.padding = '0';
      title.style.margin = '0';
      title.style.maxWidth = 'calc(100% - 150px)';
      title.style.fontSize = '20px';
      title.style.fontWeight = '700';
      title.style.lineHeight = '1.15';
      title.style.whiteSpace = 'nowrap';
      title.style.overflow = 'hidden';
      title.style.textOverflow = 'ellipsis';
    }
    const status = document.createElement('div');
    status.className = 'room-status';
    if (!listStyle) {
      status.style.position = 'absolute';
      status.style.right = '12px';
      status.style.top = '13px';
      status.style.fontSize = '17px';
      status.style.fontWeight = '400';
    }
    const btnPlayers = document.createElement('div');
    btnPlayers.className = 'room-btn-players';
    if (!listStyle) {
      btnPlayers.style.position = 'absolute';
      btnPlayers.style.right = '10px';
      btnPlayers.style.bottom = '10px';
      btnPlayers.style.minHeight = '42px';
      btnPlayers.style.display = 'flex';
      btnPlayers.style.alignItems = 'center';
      btnPlayers.style.justifyContent = 'center';
      btnPlayers.style.padding = '0 12px';
      btnPlayers.style.borderRadius = '9px';
      btnPlayers.style.background = 'rgba(215, 208, 205, .58)';
      btnPlayers.style.fontSize = '17px';
      btnPlayers.style.boxSizing = 'border-box';
      btnPlayers.style.whiteSpace = 'nowrap';
    }
    if(myStatus == 0 || myStatus == 1){
      const text = document.createElement('div');
      text.className = 'black';
      text.style.position = 'absolute';
      text.style.left = '10px';
      text.style.right = '150px';
      text.style.top = '6px';
      text.style.textAlign = 'center';
      text.style.padding = '0';
      text.style.fontSize = '13px';
      text.style.lineHeight = '1';
      text.style.whiteSpace = 'nowrap';
      text.style.overflow = 'hidden';
      text.style.textOverflow = 'ellipsis';
      text.textContent =
        statusText ??
        (
          myStatus == 0
            ? `Вы играете в этой комнате`
            : `Вас убили в этой комнате`
        );
      div.appendChild(text);

      title.style.marginTop = '18px';
    }
    if (!listStyle) {
      const baseBackground =
        myStatus == 0
          ? 'rgb(137 242 165 / 40%)'
          : myStatus == 1
            ? 'rgb(255 138 146 / 40%)'
            : 'rgba(200,200,200,.4)';

      const hoverBackground =
        myStatus == 0
          ? 'rgb(114 202 137 / 40%)'
          : myStatus == 1
            ? 'rgb(219 103 111 / 40%)'
            : 'rgba(200,200,200,.3)';

      div.style.background = baseBackground;

      const canHover =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(hover: hover) and (pointer: fine)').matches;

      if(canHover) {
        div.onmouseenter = () => {
          div.style.background = hoverBackground;
        };

        div.onmouseleave = () => {
          div.style.background = baseBackground;
        };
      }
    }
    div.onclick = () => join();
    if(!isProfileInfo) div.oncontextmenu = async(e)=>{
      e.preventDefault();
      const joinPl = `Зайти, когда ${room[PacketDataKeys.MAX_PLAYERS]-1} игроков будет`;
      const cx = new ContextMenu(isHistory ? ['Посмотреть', 'Удалить'] : ['Зайти',joinPl,'Скопировать object id'], e);
      const result = await cx.waitForResult();
      when(result)
        .case(joinPl, async() => {
          const loading = LoadingBox({ title: 'ЖДЁМ', text: `Кол-во игроков в комнате: ${room[PacketDataKeys.PLAYERS_NUM]}`, canCloseAnywhere: true });
          const maxPl = room[PacketDataKeys.MAX_PLAYERS];
          App.server.on('message', async data => {
            if(data[PacketDataKeys.TYPE] == PacketDataKeys.ROOM_IN_LOBBY_STATE) {
              const oid = data[PacketDataKeys.ROOM_IN_LOBBY_STATE][PacketDataKeys.ROOM_OBJECT_ID];
              const numPl = data[PacketDataKeys.ROOM_IN_LOBBY_STATE][PacketDataKeys.PLAYERS_IN_ROOM];
              if(objectId == oid){
                loading.changeText(`Кол-во игроков в комнате: ${numPl}`);
                if(maxPl - numPl == 1){
                  await wait(50);
                  loading.done();
                  join();
                }
              }
            } else if(data[PacketDataKeys.TYPE] == PacketDataKeys.GAME_STATUS_IN_ROOMS_LIST){
              const oid = data[PacketDataKeys.ROOM_OBJECT_ID];
              if(objectId == oid){
                const status = data[PacketDataKeys.STATUS];
                if(status == 2){
                  loading.done();
                  MessageBox(`Игра началась`);
                }
              }
            }
          }).key('waitingRils');
          loading.box.on('destroy', () => App.server.removeByKey('waitingRils'));
        })
        .case('Посмотреть', () => join())
        .case('Зайти', () => join())
        .case('Удалить', async () => {
          if(!isHistory) return;
          if(!(await ConfirmBox(`Вы уверены что хотите удалить?`))) return;
          try { await deleteHistoryRecord(fs,App.config.path,room.historySource||room.data,historyViewer(App)); }
          catch { MessageBox('Не удалось удалить запись. История не очищена.');return; }
          App.screen = new History();
        })
        .case(`Скопировать object id`, () => {

        });
    };
    levelImg.style.width = '26px';
    levelImg.style.height = '18px';
    levelImg.style.objectFit = 'contain';
    levelImg.style.flexShrink = '0';

    (listStyle ? Rooms.listIcon('rank:' + rank, () => getTexture(`rank/rank${rank}_36.png`)) : getTexture(`rank/rank${rank}_36.png`)).then(e => levelImg.src = e);
    title.textContent = `${room[PacketDataKeys.PASSWORD] ? '🔒 ' : ''}` + room[PacketDataKeys.TITLE];
    status.textContent = isHistory ? formatDate(room['created']) : Rooms.statusLabel(room[PacketDataKeys.STATUS]);
    status.style.color = isHistory ? 'black' : room[PacketDataKeys.STATUS] == 0 ? `green` : `red`
    title.prepend(levelImg);
    title.appendChild(status);
    div.appendChild(title);

    const rolesWrap =
      document.createElement('div');

    if (!listStyle) {
      rolesWrap.style.position = 'relative';
      rolesWrap.style.display = 'flex';
      rolesWrap.style.alignItems = 'center';
      rolesWrap.style.gap = '2px';
      rolesWrap.style.marginTop =
        myStatus < 2 ? '4px' : '8px';
      rolesWrap.style.maxWidth = 'calc(100% - 150px)';
      rolesWrap.style.minHeight = '31px';
      rolesWrap.style.overflow = 'hidden';
    }
    div.appendChild(rolesWrap);

    const arr = selectedRoles
      .slice()
      .sort(
        (a: number, b: number) =>
          this.orderRoles.indexOf(a) -
          this.orderRoles.indexOf(b)
      );

    for(const role of arr){
      const img = document.createElement('img');
      (listStyle ? Rooms.listIcon('role:' + role, () => getRoleImg(role)) : getRoleImg(role)).then(e => img.src = e);
      img.width = 28;
      img.height = 31;
      img.style.margin = '0';
      img.style.objectFit = 'contain';
      img.style.flexShrink = '0';
      img.onmousedown = e => e.preventDefault();
      rolesWrap.appendChild(img);
    }
    if(friends > 0) {
      const img = createElement('img', { width: 20, height: 20, css: { verticalAlign: 'text-bottom' } });
      (listStyle ? Rooms.listIcon('friend', () => getTexture(`ui/4v.png`)) : getTexture(`ui/4v.png`)).then(e => img.src = e);
      btnPlayers.appendChild(img);
    }
    const playersText = createElement('span', {
      css: {
        marginLeft: '2px'
      },
      appendTo: btnPlayers
    });

    const updatePlayersText = () => {
      playersText.textContent =
        typeof room[PacketDataKeys.MIN_PLAYERS] == 'number'
          ? `Игроки: ${room[PacketDataKeys.PLAYERS_NUM]} [${room[PacketDataKeys.MIN_PLAYERS]}/${room[PacketDataKeys.MAX_PLAYERS]}] ⭣`
          : `Игроки: [${room[PacketDataKeys.PLAYERS_NUM]}]`;
    };

    updatePlayersText();

    btnPlayers.onclick = () => clickType = 'btnPlayers';
    div.appendChild(btnPlayers);
    if(listStyle){
      const label=document.createElement('span');
      label.className='brl-name';
      label.textContent=Array.from(title.childNodes).filter(node=>node.nodeType===3).map(node=>node.textContent||'').join('');
      title.replaceChildren(levelImg,label);
      if(room[PacketDataKeys.VIP]){
        const badge=document.createElement('span');badge.className='brl-vip';badge.textContent='VIP';title.appendChild(badge);
      }
      div.classList.add('brl-card');div.dataset.mine=String(myStatus);
      div.style.cssText='';div.onmouseenter=null;div.onmouseleave=null;
      title.className='brl-title';title.style.cssText='';
      status.className='brl-status';status.style.cssText='';status.dataset.state=String(room[PacketDataKeys.STATUS]);div.dataset.gameState=status.dataset.state;
      div.appendChild(status);
      rolesWrap.className='brl-roles';rolesWrap.style.cssText='';
      btnPlayers.className='brl-players';btnPlayers.style.cssText='';
      if(myStatus<2){
        const notice=div.firstElementChild;
        if(notice instanceof HTMLElement){notice.className='brl-notice';notice.style.cssText='';}
      }
    }
    

    return {
      elem: div,
      onJoin: (c) => joinCallback = c,
      onJoinBlocked: (c) => {
        joinBlockedCallback = c;
      },
      onViewRoomPlayers: (c) => viewRoomPlayersCallback = c,

      updateLobbyState: (data: any) => {
        const playersInRoom =
          data[PacketDataKeys.PLAYERS_IN_ROOM];

        if(typeof playersInRoom == 'number') {
          room[PacketDataKeys.PLAYERS_NUM] =
            playersInRoom;

          updatePlayersText();
        }
      },
    };
  }
}
