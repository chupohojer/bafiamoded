import ConfirmBox from '../dialog/ConfirmBox';
import { SAVED_GAME_LIMIT, historyViewer, historicalPlayer, visibleHistory, unassignedHistory, claimUnassignedHistory, readSavedHistory } from '../utils/HistoryStore';
import fs from "../../../core/src/fs/fs";
import PacketDataKeys from "../../../core/src/PacketDataKeys";
import App from "../App";
import { getTexture } from "../utils/Resources";
import Dashboard from "./Dashboard";
import { isMafia } from "./Room";
import Rooms from "./Rooms";
import Screen from "./Screen";

export class History extends Screen {
  constructor() {
    super('History');

    App.title = 'История игр';

    this.element.style.overflow = 'hidden';
    

    const header = document.createElement('div');
    header.className = 'header';
    this.element.appendChild(header);
    const back = document.createElement('button');
    back.className = 'back';
    back.onclick = () => this.emit('back');
    header.appendChild(back);
    const backImg = document.createElement('img');
    backImg.width = 24;
    getTexture(`ui/Jb.png`).then(e => backImg.src = e);
    back.appendChild(backImg);
    const titleElem = document.createElement('label');
    titleElem.textContent = 'История игр';
    titleElem.classList.add('bafia-history-title');
    header.appendChild(titleElem);

    this.on('back', () => {
      App.screen = new Dashboard();
    });

    this.init();
  }

  async init() {
    const viewer=historyViewer(App);
    const path=App.config.path;
    const current=()=>App.screen===this&&App.user.objectId===viewer.owner;
    const div = document.createElement('div');
    Object.assign(div.style,{textAlign:'center',overflowY:'auto',height:'calc(100% - 48px)',boxSizing:'border-box',paddingBottom:'8px'});
    this.element.appendChild(div);
    const notice=(text:string)=>{
      const item=document.createElement('div');item.textContent=text;
      Object.assign(item.style,{padding:'10px',margin:'8px',borderRadius:'8px',background:'#e8d9cd',color:'#533e42',fontSize:'14px',lineHeight:'1.4'});
      div.appendChild(item);return item;
    };
    try{
      const {data,recovered,writeFailed}=await readSavedHistory(fs,path);
      if(!current())return;
      const records=visibleHistory(data,viewer);
      const title=this.element.querySelector('.bafia-history-title');
      if(title)title.textContent='История игр · '+records.length+'/'+SAVED_GAME_LIMIT;
      if(recovered)notice('История восстановлена из локальной резервной копии.');
      if(writeFailed)notice('Последнюю игру не удалось записать. Предыдущие записи не очищены.');
      const unassigned=data.rooms.filter(r=>unassignedHistory(r,viewer)).length;
      if(unassigned){
        const old=notice('Найдено старых игр без привязки: '+unassigned+'. Их можно вернуть в историю.');
        const restore=document.createElement('button');restore.classList.add('bfa-primary');restore.textContent='Вернуть старые игры';
        Object.assign(restore.style,{display:'block',margin:'8px auto 0',minHeight:'36px',padding:'7px 12px',borderRadius:'8px'});
        old.appendChild(restore);
        restore.onclick=async()=>{
          if(!current())return;
          if(!(await ConfirmBox('Вернуть последние старые игры в этот аккаунт? Если на устройстве были другие аккаунты, часть записей может принадлежать им.',{title:'Вернуть историю',btnYes:'Вернуть',btnNo:'Отмена',height:220})))return;
          if(!current())return;
          restore.disabled=true;
          try{const restored=await claimUnassignedHistory(fs,path,viewer);if(current()){if(restored)App.screen=new History();else{restore.disabled=false;notice('Все 20 видимых игр новее этих записей. Старые игры не удалены.');}}}
          catch{if(current()){restore.disabled=false;notice('Не удалось вернуть историю. Старые файлы не удалены.');}}
        };
      }
      if(!records.length)notice('Здесь будут последние завершённые игры. История сохраняется на этом устройстве.');
      for(let i=0;i<records.length;i++){
        const room=records[i];
        if(!room||!room.playersData||typeof room.playersData!=='object'||!Array.isArray(room.messages)){
          notice('Одна старая запись недоступна для просмотра. Она не удалена.');continue;
        }
        try{
          const me=historicalPlayer(room,viewer);
          const role=room.playersData[me.id]?.role;
          const m=Number(room.playersStat?.m),c=Number(room.playersStat?.c);
          const result=room.outcome==='mafia'||room.outcome==='peaceful'||room.outcome==='draw'?room.outcome:
            Number.isFinite(m)&&Number.isFinite(c)?m>c?'mafia':c>m?'peaceful':'draw':null;
          let status=2,statusText=result==='draw'?'Ничья':'Итог неизвестен';
          if(typeof role==='number'&&role>0&&(result==='mafia'||result==='peaceful')){
            status=(result==='mafia')===isMafia(role)?0:1;
            statusText=status===0?'Победа':'Поражение';
          }
          const elem=Rooms.getRoomElement({
            isHistory:true,created:room.createdAt,data:{...room,replayViewerId:me.id,replayViewerName:me.name},
            historySource:room,status,statusText,
            [PacketDataKeys.OBJECT_ID]:String(i),
            [PacketDataKeys.TITLE]:room.title||'Старая игра',
            [PacketDataKeys.MAX_PLAYERS]:room.maxPlayers||8,
            [PacketDataKeys.MIN_PLAYERS]:room.minPlayers||5,
            [PacketDataKeys.MIN_LEVEL]:room.minLevel||1,
            [PacketDataKeys.PLAYERS_NUM]:Object.keys(room.playersData).length,
            [PacketDataKeys.ROOM_STATUS]:2,
            [PacketDataKeys.SELECTED_ROLES]:room.selectedRoles||[]
          });
          div.appendChild(elem.elem);
        }catch{notice('Не удалось открыть одну из старых записей. Файл сохранён.');}
      }
    } catch {
      if(current())notice('Не удалось прочитать историю. Файлы не удалены. Попробуйте открыть раздел снова.');
    }
  }
}
