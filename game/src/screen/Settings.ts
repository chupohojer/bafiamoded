import { getBafiaPoolOnline } from "../minigame/BilliardsOnline";
import Screen from './Screen';
import App from '../App';
import Dashboard from './Dashboard';
import MessageBox from '../dialog/MessageBox';
import { isMobile } from '../../../core/src/utils/mobile';
import Box from '../dialog/Box';
import { createElement } from '../../../core/src/utils/DOM';
import PacketDataKeys from '../../../core/src/PacketDataKeys';
import format from '../../../core/src/utils/format';
import { getLogs } from '../../../core/src/logger';
import { editLocalBanner } from '../dialog/ProfileInfo';
import { createChatSizesPanel } from '../utils/ChatSizes';
import { mountNicknameChange } from '../utils/NicknameChange';
import fs from '../../../core/src/fs/fs';

export default class Settings extends Screen{
  constructor(){
    super('Settings');

    this.element.id = 'bafia-settings-screen';
    Object.assign(this.element.style,{display:'flex',flexDirection:'column',overflow:'hidden',minHeight:'0',boxSizing:'border-box'});
    App.title = 'Настройки';
    const style=document.createElement('style');
    style.textContent=`
#bafia-settings-screen{--bst-text:#f0e7e1;--bst-muted:#d3c6be;--bst-line:rgba(222,194,184,.16);--bst-accent:var(--bafia-button-base,#a23844);color:var(--bst-text)}
#bafia-settings-screen *{box-sizing:border-box}
#bafia-settings-screen .header{flex:0 0 auto;width:100%;min-height:48px;display:flex;align-items:center;gap:11px;padding:6px 11px;background:var(--bafia-header-gradient,linear-gradient(125deg,#bf3943,#a02e3c));border-bottom:1px solid var(--bafia-header-border,#d17c80);color:#fff7f3}
#bafia-settings-screen .header .back{width:40px;height:38px;min-width:40px;margin:0;padding:0;display:grid;place-items:center;background:var(--bafia-header-tool,#ffffff12);border:1px solid var(--bafia-header-border,#e9a2a266);border-radius:9px;color:#fff7f3;box-shadow:none}
#bafia-settings-screen .bst-header-title{font-size:19px;font-weight:750;line-height:1.1;color:#fff7f3}
#bafia-settings-screen .bst-tabs{flex:0 0 auto;display:grid;grid-template-columns:1fr 1fr;gap:6px;padding:8px 11px 2px;max-width:650px;width:100%;align-self:center}
#bafia-settings-screen .bst-tab{min-height:40px;padding:6px 12px;border:1px solid #9e8783;border-radius:9px;background:#40383bdc;color:#eadecf;box-shadow:none;font-size:14px;font-weight:700;cursor:pointer}
#bafia-settings-screen .bst-tab[aria-selected="true"]{background:var(--bafia-button-gradient,#963b48);border-color:var(--bafia-button-border,#d18c92);color:#fff7f3}
#bafia-settings-screen .bst-scroll[hidden]{display:none!important}
#bafia-settings-screen .bst-scroll{min-height:0;flex:1 1 0;overflow:auto;overscroll-behavior-y:contain;overflow-x:hidden;-webkit-overflow-scrolling:touch;padding:12px 11px 18px;display:flex;flex-direction:column;gap:13px;scrollbar-width:thin;scrollbar-color:#8e7777 transparent}
#bafia-settings-screen .bst-group{width:100%;max-width:650px;align-self:center;flex:none;display:flex;flex-direction:column;gap:4px;min-width:0}
#bafia-settings-screen .bst-title{font-size:13px;font-weight:750;letter-spacing:.075em;color:#fff3e9;text-shadow:0 1px 3px #0009;margin:0 2px 4px;display:flex;align-items:center;gap:7px}
#bafia-settings-screen .bst-title svg{width:15px;height:15px;opacity:.82;flex:none}
#bafia-settings-screen .bst-card{border:1px solid var(--bst-line);background:linear-gradient(125deg,rgba(49,43,44,.94),rgba(59,51,51,.91));border-radius:12px;overflow:hidden;box-shadow:0 2px 5px #110e1314}
#bafia-settings-screen .bst-row{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:48px;padding:8px 12px;border-bottom:1px solid var(--bst-line);color:var(--bst-text);font-size:15px;line-height:1.25;min-width:0}
#bafia-settings-screen .bst-row:last-child{border-bottom:0}
#bafia-settings-screen .bst-label{color:var(--bst-text);flex:1 1 0;min-width:0;font-weight:550;overflow-wrap:anywhere}
#bafia-settings-screen .bst-value{color:var(--bst-muted);font-size:14px;font-weight:650;text-align:right;min-width:0;overflow-wrap:anywhere}
#bafia-settings-screen .bst-action,#bafia-settings-screen .bst-sex-option{flex:0 0 auto;min-height:36px;padding:6px 12px;margin:0;border:1px solid var(--bafia-button-border,#aa6b70);border-radius:8px;background:var(--bafia-button-muted,#673a41);color:#fff4ee;font-size:14px;font-weight:700;line-height:1.2;box-shadow:none;cursor:pointer;white-space:normal}
#bafia-settings-screen .bst-action:enabled:active,#bafia-settings-screen .bst-sex-option:enabled:active{background:var(--bafia-button-active,#8d303b)}
#bafia-settings-screen .bst-action:disabled,#bafia-settings-screen .bst-sex-option:disabled{opacity:.5;cursor:default}
#bafia-settings-screen .bst-switch{appearance:none;-webkit-appearance:none;width:43px;height:25px;border:1px solid #b1a19b77;border-radius:20px;padding:0;background:#696263;color:inherit;margin:0;flex:none;position:relative;cursor:pointer;box-shadow:none;transition:background .12s}
#bafia-settings-screen .bst-switch:checked{background:var(--bafia-button-solid-active,#a43b49);border-color:var(--bafia-button-border,#ba727b)}
#bafia-settings-screen .bst-switch:before{content:'';position:absolute;top:3px;left:3px;width:17px;height:17px;background:#efe4da;border-radius:50%;transition:transform .12s;box-shadow:0 1px 2px #0004}
#bafia-settings-screen .bst-switch:checked:before{transform:translateX(17px)}
#bafia-settings-screen .bst-field{width:100px;max-width:45%;min-height:36px;background:#282326;border:1px solid #8d7774;color:var(--bst-text);border-radius:7px;padding:6px 8px;font-size:16px;outline:none}
#bafia-settings-screen .bst-range{accent-color:var(--bafia-button-border,#c68087);padding:0;margin:0;width:135px;max-width:45%;height:30px}
#bafia-settings-screen .bst-sex-row{flex-direction:column;align-items:stretch;gap:8px}
#bafia-settings-screen .bst-sex-top{display:flex;justify-content:space-between;align-items:center;gap:8px}
#bafia-settings-screen .bst-segment{display:grid;grid-template-columns:1fr 1fr;gap:6px}
#bafia-settings-screen .bst-sex-option{width:100%;min-width:0;background:#51464a;border-color:#8e7775;color:#e9ded7;min-height:40px}
#bafia-settings-screen .bst-sex-option[aria-pressed="true"]{background:var(--bafia-button-gradient,#963b48);border-color:var(--bafia-button-border,#d18c92);color:#fff7f3}
#bafia-settings-screen .bst-save{width:100%;background:var(--bafia-button-gradient,#963b48);min-height:39px}
#bafia-settings-screen .bst-note{color:var(--bst-muted);font-size:13px;line-height:1.25;min-height:0}
#bafia-settings-screen .bst-note:empty{display:none}
#bafia-settings-screen .bst-save[hidden]{display:none!important}
#bafia-settings-screen .bst-note[data-error="true"]{color:#f0b5b5}
#bafia-settings-screen button:focus-visible,#bafia-settings-screen input:focus-visible{outline:2px solid var(--bafia-button-border,#db999b);outline-offset:2px}
@media(prefers-reduced-motion:reduce){#bafia-settings-screen .bst-switch,#bafia-settings-screen .bst-switch:before{transition:none}}
`;
    this.element.appendChild(style);
    const header=document.createElement('div');header.className='header';
    const back=document.createElement('button');back.type='button';back.className='back';back.setAttribute('aria-label','Назад');back.onclick=()=>this.emit('back');
    back.innerHTML='<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>';
    const title=document.createElement('label');title.className='bst-header-title';title.textContent='Настройки';header.append(back,title);this.element.appendChild(header);
    this.on('back',()=>{App.screen=new Dashboard();});
    this.init();
  }

  init(){
    const nav=document.createElement('div');nav.className='bst-tabs';nav.setAttribute('role','tablist');nav.setAttribute('aria-label','Разделы настроек');
    const e=document.createElement('div');e.className='bst-scroll';e.id='bafia-settings-general';e.setAttribute('role','tabpanel');e.setAttribute('aria-labelledby','bst-general-tab');
    const chat=createChatSizesPanel(App.element);chat.hidden=true;chat.setAttribute('role','tabpanel');chat.setAttribute('aria-labelledby','bst-chat-tab');
    const basicTab=document.createElement('button'),chatTab=document.createElement('button');
    basicTab.type=chatTab.type='button';basicTab.id='bst-general-tab';chatTab.id='bst-chat-tab';basicTab.className=chatTab.className='bst-tab';basicTab.textContent='Основные';chatTab.textContent='Чат';
    for(const [button,body] of [[basicTab,e],[chatTab,chat]] as const){button.setAttribute('role','tab');button.setAttribute('aria-controls',body.id);}
    const select=(isChat:boolean)=>{e.hidden=isChat;chat.hidden=!isChat;basicTab.setAttribute('aria-selected',String(!isChat));chatTab.setAttribute('aria-selected',String(isChat));};
    basicTab.onclick=()=>select(false);chatTab.onclick=()=>select(true);
    nav.append(basicTab,chatTab);this.element.append(nav,e,chat);select(false);
    let group:HTMLElement;
    const make=(tag:string,cls='',text='')=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text)el.textContent=text;return el;};
    const iconPaths={account:'<circle cx="12" cy="8" r="3.5"/><path d="M5 20v-2a7 7 0 0 1 14 0v2"/>',notifications:'<path d="M6 9a6 6 0 0 1 12 0v5l2 3H4l2-3zM10 20h4"/>',display:'<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8m-4-4v4"/>',game:'<path d="M8 8h8a5 5 0 0 1 5 5l-1 4a2 2 0 0 1-3 1l-3-3h-4l-3 3a2 2 0 0 1-3-1l-1-4a5 5 0 0 1 5-5Z"/><path d="M7 12h4m-2-2v4m6-1h.01m2-2h.01"/>',tech:'<path d="m8 6-6 6 6 6m8-12 6 6-6 6m-2-16-4 20"/>'};
    const begin=(title:string,icon:keyof typeof iconPaths)=>{const section=make('section','bst-group');const h=make('h2','bst-title');h.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+iconPaths[icon]+'</svg>';h.append(document.createTextNode(title));group=make('div','bst-card');section.append(h,group);e.append(section);};
    const row=(label:string)=>{const d=make('div','bst-row');d.append(make('span','bst-label',label));group.append(d);return d;};
    const addCheckbox=(text:string,onChange:(v:boolean)=>void,value=false)=>{const d=row(text);const cb=make('input','bst-switch') as HTMLInputElement;cb.type='checkbox';cb.checked=value;cb.setAttribute('aria-label',text);cb.onchange=()=>onChange(cb.checked);d.append(cb);return cb;};
    const addInput=(text:string,onChange:(v:string)=>void,value='',placeholder='')=>{const d=row(text);const inp=make('input','bst-field') as HTMLInputElement;inp.value=value;inp.placeholder=placeholder;inp.setAttribute('aria-label',text);inp.onchange=()=>onChange(inp.value);d.append(inp);};
    const addSlider=(text:string,onChange:(v:number)=>void,min=1,max=10,value=1,step=1)=>{const d=row(text);const range=make('input','bst-range') as HTMLInputElement;range.type='range';range.min=String(min);range.max=String(max);range.step=String(step);range.value=String(value);range.setAttribute('aria-label',text);const valueLabel=make('span','bst-value',Math.round(value*100)+'%');range.oninput=()=>valueLabel.textContent=Math.round(Number(range.value)*100)+'%';range.onchange=()=>onChange(Number(range.value));d.append(range,valueLabel);};
    const addButton=(text:string,btnText:string,onClick:()=>void)=>{const d=row(text);const btn=make('button','bst-action',btnText) as HTMLButtonElement;btn.type='button';btn.onclick=onClick;d.append(btn);return btn;};
    begin('АККАУНТ','account');
    const nameRow=row('Профиль');const profileName=make('span','bst-value',App.settings.data.hideUsername?'Скрыт':String(App.user.username||'—'));nameRow.append(profileName);
    mountNicknameChange(App,group,profileName,fs,PacketDataKeys);
    const dateRow=row('Дата регистрации');const dateValue=make('span','bst-value','Загрузка…');dateRow.append(dateValue);
    const genderRow=make('div','bst-row bst-sex-row');const genderTop=make('div','bst-sex-top');genderTop.append(make('span','bst-label','Пол'));const genderValue=make('span','bst-value','Загрузка…');genderTop.append(genderValue);
    const segment=make('div','bst-segment');const male=make('button','bst-sex-option','♂  Мужской') as HTMLButtonElement;const female=make('button','bst-sex-option','♀  Женский') as HTMLButtonElement;male.type=female.type='button';male.disabled=female.disabled=true;segment.append(male,female);
    const saveGender=make('button','bst-action bst-save','Сохранить пол') as HTMLButtonElement;saveGender.type='button';saveGender.disabled=true;saveGender.hidden=true;
    const profileNote=make('div','bst-note');profileNote.setAttribute('role','status');profileNote.setAttribute('aria-live','polite');genderRow.append(genderTop,segment,saveGender,profileNote);group.append(genderRow);
    const accountId=String(App.user.objectId||'');const playerId=String(App.user.playerObjectId||'');
    let alive=true,loading=true,known:number|null=null,selected:number|null=null,genderRequested=false;
    let cancelProfileRequest:(()=>void)|null=null;
    const sameAccount=()=>alive && String(App.user.objectId||'')===accountId && String(App.user.playerObjectId||'')===playerId;
    const parseSex=(v:unknown)=>v===0||v==='0'?0:v===1||v==='1'?1:null;
    const formatCreated=(v:unknown)=>{if(v===null||v===undefined||v==='')return '';let t:number;if(typeof v==='number'||(typeof v==='string'&&/^\d+$/.test(v))){t=Number(v);if(t<1e12)t*=1000;}else if(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}/.test(v))t=Date.parse(v);else return '';if(!Number.isFinite(t)||t<Date.UTC(2000,0,1)||t>Date.now()+86400000)return '';return new Intl.DateTimeFormat('ru-RU',{day:'2-digit',month:'2-digit',year:'numeric',timeZone:'UTC'}).format(t);};
    const renderGender=()=>{male.disabled=female.disabled=loading||known===null;male.setAttribute('aria-pressed',String(selected===0));female.setAttribute('aria-pressed',String(selected===1));genderValue.textContent=known===0?'Мужской':known===1?'Женский':loading?'Загрузка…':'Не указан';saveGender.disabled=loading||known===null||selected===null||selected===known;saveGender.textContent=genderRequested?'Сохранение…':'Сохранить пол';saveGender.hidden=!genderRequested&&(known===null||selected===known);};
    const note=(message:string,error=false)=>{profileNote.textContent=message;profileNote.dataset.error=String(error);};
    const readOwnProfile=()=>new Promise<any>((resolve,reject)=>{
      if(!sameAccount()||!accountId||!playerId){reject(new Error('Профиль недоступен'));return;}
      let finished=false;let timer:number;let sub:any;
      const finish=(value?:any,error?:Error)=>{if(finished)return;finished=true;clearTimeout(timer);sub?.remove();cancelProfileRequest=null;error?reject(error):resolve(value);};
      cancelProfileRequest=()=>finish(undefined,new Error('Закрыто'));
      sub=App.server.on('message',packet=>{
        if(packet?.[PacketDataKeys.TYPE]!==PacketDataKeys.USER_PROFILE)return;
        const profile=packet?.[PacketDataKeys.USER_PROFILE]?.[PacketDataKeys.PROFILE_USER_DATA];
        if(!profile)return;
        const returnedPlayer=String(profile[PacketDataKeys.PLAYER_OBJECT_ID]||'');const returnedAccount=String(profile[PacketDataKeys.OBJECT_ID]||'');
        if(returnedPlayer?returnedPlayer!==playerId:returnedAccount!==accountId&&returnedAccount!==playerId)return;
        finish(profile);
      });
      timer=window.setTimeout(()=>finish(undefined,new Error('Сервер не ответил')),4000);
      try{App.server.send(PacketDataKeys.GET_USER_PROFILE,{[PacketDataKeys.USER_RECEIVER]:playerId,[PacketDataKeys.USER_OBJECT_ID]:accountId,[PacketDataKeys.TOKEN]:App.user.token});}catch{finish(undefined,new Error('Нет соединения'));}
    });
    const applyProfile=(profile:any)=>{known=parseSex(profile[PacketDataKeys.SEX]);selected=known;if(known!==null)App.user.sex=known;const date=formatCreated(profile[PacketDataKeys.CREATED])||formatCreated(App.user.created);dateValue.textContent=date||'Не передана сервером';};
    const loadProfile=async()=>{try{const profile=await readOwnProfile();if(!sameAccount())return;applyProfile(profile);if(known===null)note('Сервер не передал пол аккаунта.');}catch{if(!sameAccount())return;known=null;selected=null;dateValue.textContent=formatCreated(App.user.created)||'Недоступна';note('Не удалось обновить данные профиля.',true);}finally{if(sameAccount()){loading=false;renderGender();}}};
    male.onclick=()=>{selected=0;renderGender();};female.onclick=()=>{selected=1;renderGender();};
    saveGender.onclick=async()=>{
      if(!sameAccount()||loading||known===null||selected===null||selected===known)return;
      const desired=selected;loading=true;genderRequested=true;renderGender();note('Проверяем ответ сервера…');
      try{
        App.server.send(PacketDataKeys.USER_CHANGE_SEX,{[PacketDataKeys.SEX]:desired,[PacketDataKeys.USER_OBJECT_ID]:accountId,[PacketDataKeys.TOKEN]:App.user.token});
        let confirmed=false;
        for(const delay of [450,900]){await new Promise(resolve=>window.setTimeout(resolve,delay));if(!sameAccount())return;const profile=await readOwnProfile();if(!sameAccount())return;applyProfile(profile);if(known===desired){confirmed=true;break;}}
        if(confirmed){App.user.sex=desired;note('Пол изменён.');}else note('Сервер не подтвердил смену пола.',true);
      }catch{if(sameAccount()){selected=known;note('Сервер не подтвердил изменение. Откройте настройки снова, чтобы проверить.',true);}}
      finally{if(sameAccount()){loading=false;genderRequested=false;renderGender();}}
    };
    const profileCleanup=App.on('screenChange',next=>{if(next!==this){alive=false;cancelProfileRequest?.();profileCleanup.remove();}});
    window.setTimeout(()=>{if(sameAccount())void loadProfile();},0);

    begin('УВЕДОМЛЕНИЯ','notifications');
    /*
      Stage 1 notification control.
      App keeps this preference in localStorage, so no Settings schema
      migration is required.
    */
    const poolInviteTransport=getBafiaPoolOnline(App);
    const poolInviteCheck=addCheckbox('Приглашения в мини-игры',v=>poolInviteTransport.setIncomingInvitesEnabled(v),poolInviteTransport.getIncomingInvitesEnabled());
    poolInviteCheck.id='bafia-pool-incoming-toggle';poolInviteCheck.setAttribute('aria-label','Приглашения в мини-игры');
    poolInviteCheck.style.flexShrink='0';
    const poolInviteRow=poolInviteCheck.parentElement;
    if(poolInviteRow){poolInviteRow.style.height='auto';}
    const poolInviteOff=poolInviteTransport.subscribe(()=>{poolInviteCheck.checked=poolInviteTransport.getIncomingInvitesEnabled();});
    const poolInviteCleanup=App.on('screenChange',next=>{if(next!==this){poolInviteOff();poolInviteCleanup.remove();}});
    
    let notificationButton:
      HTMLButtonElement;

    const refreshNotificationButton =
      () => {
        if(!notificationButton)
          return;

        notificationButton.textContent =
          App.privateMessageNotificationsEnabled
            ? 'Выключить'
            : 'Включить';
      };

    notificationButton =
      addButton(
        'Личные сообщения',
        App.privateMessageNotificationsEnabled
          ? 'Выключить'
          : 'Включить',
        async() => {
          if(notificationButton.disabled) return;
          notificationButton.disabled = true;
          try {
          if(
            App.privateMessageNotificationsEnabled
          ) {
            const stopped = await App.disablePrivateMessageNotifications();
            refreshNotificationButton();

            await MessageBox(
              stopped ? 'Системные и фоновые уведомления выключены.' : 'Обычные уведомления выключены, но отменить фоновую подписку пока не удалось. Отключите уведомления Бафии в настройках телефона.'
            );

            return;
          }

          const result =
            await App.enablePrivateMessageNotifications();

          refreshNotificationButton();

          if(result === 'enabled-background') {
            await MessageBox('Уведомления включены, фоновая подписка подтверждена сервером. Доставку при блокировке телефона можно проверить реальным сообщением.');
            return;
          }
          if(result === 'enabled') {
            await MessageBox(
              'Обычные уведомления включены, но фоновую подписку сервер пока не подтвердил. При следующем подключении Бафия попробует снова.'
            );

            return;
          }

          if(result === 'insecure') {
            await MessageBox(
              'Для системных уведомлений нужен HTTPS. На iPhone проверяйте через опубликованную HTTPS-версию Бафии, а не через обычный http://IP:8080.'
            );

            return;
          }

          if(result === 'denied') {
            await MessageBox(
              'Разрешение на уведомления не выдано. Если вы уже нажали «Не разрешать», включите уведомления для Бафии в настройках системы/браузера и попробуйте снова.'
            );

            return;
          }

          if(result === 'unsupported') {
            await MessageBox(
              'Этот режим браузера не поддерживает нужные системные уведомления. На iPhone используйте установленную на экран «Домой» PWA-версию Бафии.'
            );

            return;
          }

          await MessageBox(
            'Не удалось подготовить уведомления. Проверьте HTTPS и service worker.'
          );
          } finally { notificationButton.disabled = false; refreshNotificationButton(); }
        }
      );

    addButton(
      'Тест уведомления',
      'Отправить',
      async() => {
        if(
          !App.privateMessageNotificationsEnabled
        ) {
          await MessageBox(
            'Сначала включите уведомления о личных сообщениях.'
          );
          return;
        }

        const shown =
          await App.showPrivateMessageNotification({
            title:
              'Bafia Online',
            body:
              'Тестовое уведомление работает.'
          });

        if(!shown) {
          await MessageBox(
            'Тестовое уведомление не удалось показать. Значит проблема пока в Notification/Service Worker, а не в личных сообщениях.'
          );
        }
      }
    );

    begin('СЕРВЕР','account');
    addButton('Язык сервера', 'Выбрать', () => {
      const box = new Box({ title: 'ЯЗЫК СЕРВЕРА', width: 325, height: 255, canCloseAnywhere: true });
      const e = createElement('div', {
        css: {
          display: 'flex',
          padding: '5px',
          alignItems: 'center',
          flexDirection: 'column',
          gap: '3px'
        }
      });
      box.content.appendChild(e);

      const info = createElement('div', {
        css: {
          background: '#b52d3399',
          border: 'red solid 1px',
          borderRadius: '5px',
          textAlign: 'center',
          padding: '5px'
        },
        html: `Внимание!!!<br/>
Системой запрещено менять язык сервера часто. Смена языка разрешается каждые 8 часов<br/>
Будьте аккуратны в своем выборе`
      });
      e.appendChild(info);

      const ru = createElement('button', {
        text: 'Русский',
        css: {
          width: '100%'
        }
      });
      ru.onclick = async() => {
        App.server.send(PacketDataKeys.USER_SET_SERVER_LANGUAGE, {
          [PacketDataKeys.SERVER_LANGUAGE]: 'ru',
          [PacketDataKeys.TOKEN]: App.user.token,
          [PacketDataKeys.USER_OBJECT_ID]: App.user.objectId,
        });
        const data = await App.server.awaitPacket([PacketDataKeys.SERVER_LANGUAGE, PacketDataKeys.SET_SERVER_LANGUAGE_TIME_ERROR]);
        if (!data) return;
        if(data[PacketDataKeys.TYPE] == PacketDataKeys.SERVER_LANGUAGE)
          await MessageBox('Язык сервера сохранен\nРусский');
        else if(data[PacketDataKeys.TYPE] == PacketDataKeys.SET_SERVER_LANGUAGE_TIME_ERROR)
          await MessageBox('Нельзя часто менять язык сервера.\n\nВы можете изменить язык сервера через '+format(data[PacketDataKeys.DATA], 'genitive'))
        box.close();
      }
      e.appendChild(ru);

      const en = createElement('button', {
        text: 'English',
        css: {
          width: '100%'
        }
      });
      en.onclick = async() => {
        App.server.send(PacketDataKeys.USER_SET_SERVER_LANGUAGE, {
          [PacketDataKeys.SERVER_LANGUAGE]: 'en',
          [PacketDataKeys.TOKEN]: App.user.token,
          [PacketDataKeys.USER_OBJECT_ID]: App.user.objectId,
        });
        const data = await App.server.awaitPacket([PacketDataKeys.SERVER_LANGUAGE, PacketDataKeys.SET_SERVER_LANGUAGE_TIME_ERROR]);
        if (!data) return;
        if(data[PacketDataKeys.TYPE] == PacketDataKeys.SERVER_LANGUAGE)
          await MessageBox('Язык сервера сохранен\nEnglish');
        else if(data[PacketDataKeys.TYPE] == PacketDataKeys.SET_SERVER_LANGUAGE_TIME_ERROR)
          await MessageBox('Нельзя часто менять язык сервера.\n\nВы можете изменить язык сервера через '+format(data[PacketDataKeys.DATA], 'genitive'))
        box.close();
      }
      e.appendChild(en);

      const cancel = createElement('button', {
        text: 'Отмена',
        css: {
          width: '100%'
        }
      });
      cancel.onclick = () => {
        box.close();
      }
      e.appendChild(cancel);
    });
    begin('ИНТЕРФЕЙС','display');
    addButton('Оформление', 'Настроить', () => editLocalBanner(String(App.user.playerObjectId||'')));
    addSlider('Масштаб', v => {
      App.settings.data.window.zoom = v;
      App.element.style.zoom = v + '';
    }, isMobile() ? .4 : .3, isMobile() ? .9 : 1.5, App.settings.data.window.zoom, .1);
    addCheckbox('Скрывать никнейм', v => { App.settings.data.hideUsername = v; profileName.textContent=v?'Скрыт':String(App.user.username||'—'); }, App.settings.data.hideUsername);
    begin('ИГРОВОЙ ПРОЦЕСС','game');
    addInput('Эффект опьянения', v => {
      App.settings.data.game.barmanEffect = v;
    }, App.settings.data.game.barmanEffect);
    addCheckbox('Сообщение «Вы умерли»', v => {
      App.settings.data.game.showYouDiedMessage = v;
    }, App.settings.data.game.showYouDiedMessage);
    addCheckbox('Очищать чат при начале игры', v => {
      App.settings.data.game.clearMessages = v;
    }, App.settings.data.game.clearMessages);
    addCheckbox('Сохранять историю игр', v => {
      App.settings.data.game.saveHistory = v;
    }, App.settings.data.game.saveHistory);
    begin('ДОПОЛНИТЕЛЬНО','tech');
    addCheckbox('Режим разработчика', v => {
      App.settings.data.developer = v;
    }, App.settings.data.developer);
    addButton('Логи', 'Получить', () => {
      const box = new Box({ title: 'ЛОГИ', canCloseAnywhere: true, width: 350, height: 500 });
      const div = createElement('div', {
        css: {
          padding: '5px',
          height: '100%'
        },
        appendTo: box.content
      });
      const textbox = createElement('textarea', {
        value: getLogs().join('\n'),
        css: {
          width: '100%',
          height: '100%'
        },
        appendTo: div
      });
      let copied = false;
      textbox.onclick = async() => {
        if(copied) return;
        copied = true;
        textbox.select();
        textbox.setSelectionRange(0, 99999); 

        if(navigator.clipboard && navigator.clipboard.writeText) {
          try {
            await navigator.clipboard.writeText(textbox.value);
          } catch {
            try {
              document.execCommand('copy');
            } catch {}
          }
        }
      }
    });


  }
}
