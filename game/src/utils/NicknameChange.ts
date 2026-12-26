// A rename is a paid server operation; never manufacture a balance or retry a write.
const pendingNicknameChanges = new WeakMap<object, Set<string>>();

export function mountNicknameChange(
  app: typeof import('../App').default,
  group: HTMLElement,
  profileName: HTMLElement,
  storage: typeof import('../../../core/src/fs/fs').default,
  K: typeof import('../../../core/src/PacketDataKeys').default
) {
  const server = app.server;
  const account = String(app.user.objectId || '');
  const player = String(app.user.playerObjectId || '');
  const sameAccount = () => !!account && !!player && app.server === server &&
    app.user.objectId === account && app.user.playerObjectId === player;
  const locks = pendingNicknameChanges.get(server) || new Set<string>();
  pendingNicknameChanges.set(server, locks);
  const price = () => {
    const value = Number(server.config.PRICE_USERNAME_SET);
    return Number.isSafeInteger(value) && value > 0 ? value : null;
  };
  const fmt = (value: number) => value.toLocaleString('ru-RU');
  const el = <T extends keyof HTMLElementTagNameMap>(tag: T, cls: string, value = '') => {
    const node = document.createElement(tag); node.className = cls;
    if (value) node.textContent = value;
    return node;
  };
  const row = el('div', 'bst-row');
  const label = el('span', 'bst-label', 'Никнейм');
  const open = el('button', 'bst-action', 'Изменить');
  open.type = 'button'; open.setAttribute('aria-expanded','false');
  row.append(label, open);
  const form = el('div', 'bst-row bst-sex-row bst-nick-form');
  form.hidden = true; form.id = 'bst-nickname-form'; open.setAttribute('aria-controls', form.id);
  const balanceLabel = el('div', 'bst-note');
  const priceLabel = el('div', 'bst-value');
  priceLabel.style.textAlign = 'left';
  const input = el('input', 'bst-field');
  input.type='text'; input.placeholder='Новый никнейм'; input.maxLength=24;
  input.autocomplete='off'; input.autocapitalize='off'; input.spellcheck=false;
  input.setAttribute('aria-label','Новый никнейм');
  Object.assign(input.style,{width:'100%',maxWidth:'none'});
  const controls = el('div','bst-segment');
  const cancel = el('button','bst-sex-option','Отмена');
  const submit = el('button','bst-action','Продолжить');
  cancel.type=submit.type='button'; controls.append(cancel,submit);
  const status = el('div','bst-note'); status.setAttribute('role','status'); status.setAttribute('aria-live','polite');
  form.append(priceLabel,balanceLabel,input,controls,status);
  group.append(row,form);
  const style=el('style','');
  style.textContent='#bafia-settings-screen .bst-nick-form[hidden]{display:none!important}';
  form.append(style);
  let actualName = String(app.user.username || '');
  let balance: number|null = null, busy = false, approved: {name:string,price:number}|null = null;
  const tell = (message: string, error=false) => {status.textContent=message;status.dataset.error=String(error);};
  const readBalance = (value: unknown) => {
    if (value === null || value === undefined || value === '') return null;
    const amount=Number(value);
    return Number.isSafeInteger(amount)&&amount>=0?amount:null;
  };
  const candidate = () => input.value.trim();
  const valid = () => {
    const name = candidate();
    const length = [...name].length;
    return length >= 3 && length <= 12 && name !== actualName;
  };
  const render = () => {
    const cost = price(), locked = locks.has(account);
    priceLabel.textContent=cost===null?'Стоимость недоступна':'Стоимость: '+fmt(cost)+' серебра';
    balanceLabel.textContent=balance===null?(busy?'Баланс: проверяем у сервера…':'Баланс: недоступен'):'На счету: '+fmt(balance)+' серебра';
    input.disabled=busy||locked;
    cancel.disabled=busy;
    submit.disabled=busy||locked||!valid()||cost===null||balance===null||balance<cost;
    submit.textContent=busy?'Проверка…':approved?'Подтвердить':'Продолжить';
    open.disabled=!sameAccount()||busy;
    if (locked&&!busy) tell('Предыдущий запрос ещё не подтверждён. Перезайдите в игру и проверьте ник и баланс.',true);
  };
  // Subscribe before sending; every path removes its timer and handles.
  const request = (type: string, fields: object, accept: (packet:any)=>boolean, timeout=6000) =>
    new Promise<any>((resolve,reject)=>{
      if(!sameAccount()||server.webSocket?.readyState!==WebSocket.OPEN){reject(new Error('Нет соединения'));return;}
      const socket=server.webSocket;
      let done=false, timer: ReturnType<typeof setTimeout>;
      let messageSub: ReturnType<typeof server.on>, closeSub: ReturnType<typeof server.on>;
      const finish=(packet?:any,error?:Error)=>{
        if(done)return;done=true;clearTimeout(timer);messageSub?.remove();closeSub?.remove();
        error?reject(error):resolve(packet);
      };
      messageSub=server.on('message',packet=>{
        if(!sameAccount()||server.webSocket!==socket){finish(undefined,new Error('Соединение изменилось'));return;}
        if(accept(packet))finish(packet);
      });
      closeSub=server.on('close',()=>finish(undefined,new Error('Соединение прервано')));
      timer=setTimeout(()=>finish(undefined,new Error('Сервер не ответил')),timeout);
      try{server.send(type,{...fields,[K.USER_OBJECT_ID]:account,[K.TOKEN]:app.user.token});}
      catch{finish(undefined,new Error('Не удалось отправить запрос'));}
    });
  const readOwn = async () => {
    const data=await request(K.GET_USER_PROFILE,{[K.USER_RECEIVER]:player}, packet=>{
      if(packet?.[K.TYPE]!==K.USER_PROFILE)return false;
      const p=packet?.[K.USER_PROFILE]?.[K.PROFILE_USER_DATA];
      if(!p)return false;
      const pid=String(p[K.PLAYER_OBJECT_ID]||'');
      const uid=String(p[K.OBJECT_ID]||'');
      return pid ? pid===player : uid===account||uid===player;
    });
    const payload=data[K.USER_PROFILE];
    return {name:payload[K.PROFILE_USER_DATA][K.USERNAME],balance:readBalance(payload[K.USER_ACCOUNT_COINS]?.[K.SILVER_COINS])};
  };
  const applyOwn = (snapshot: {name:unknown,balance:number|null}) => {
    if(!sameAccount())return;
    if(typeof snapshot.name==='string'&&snapshot.name){
      actualName=snapshot.name;app.user.username=actualName;
      profileName.textContent=app.settings.data.hideUsername?'Скрыт':actualName;
    }
    balance=snapshot.balance;
    if(balance!==null) app.user.sliverCoins=balance;
  };
  const persistName = async (name: string) => {
    if(!sameAccount())return;
    try{
      const path=app.getPathProfiles();
      const profiles=JSON.parse(await storage.readFile(path));
      if(!Array.isArray(profiles)||!sameAccount())return;
      const profile=profiles.find(p=>String(p.userId||'')===account)||
        profiles.find(p=>!p.userId&&String(p.playerUserId||'')===player);
      if(profile){profile.name=name;await storage.writeFile(path,JSON.stringify(profiles));}
    }catch{/* Normal login also refreshes the launcher profile. */}
  };
  const close = () => {form.hidden=true;open.setAttribute('aria-expanded','false');approved=null;input.value='';tell('');};
  open.onclick=async()=>{
    if(busy||!sameAccount())return;
    if(!form.hidden){close();return;}
    form.hidden=false;open.setAttribute('aria-expanded','true');approved=null;input.value='';balance=null;
    busy=true;tell('');render();
    try{applyOwn(await readOwn());if(balance===null)tell('Сервер не передал баланс. Смена ника недоступна.',true);}
    catch{tell('Не удалось проверить профиль. Закройте и откройте форму снова.',true);}
    finally{busy=false;render();}
  };
  cancel.onclick=close;
  input.oninput=()=>{approved=null;tell('');render();};
  submit.onclick=async()=>{
    if(busy||locks.has(account)||!sameAccount()||!valid()||balance===null)return;
    const name=candidate(),cost=price();
    if(cost===null||balance<cost)return;
    if(!approved||approved.name!==name||approved.price!==cost){
      approved={name,price:cost};
      tell('Сменить ник на «'+name+'» за '+fmt(cost)+' серебра? Нажмите «Подтвердить».');
      render();return;
    }
    busy=true;render();
    const oldName=actualName;
    let sent=false, explicitFailure=false;
    locks.add(account);
    try{
      const fresh=await readOwn();applyOwn(fresh);
      if(fresh.name===name){tell('Этот ник уже установлен.');return;}
      if(!sameAccount()||fresh.name!==oldName||price()!==cost||balance===null||balance<cost){
        tell('Ник, цена или баланс изменились. Проверьте данные и подтвердите заново.',true);return;
      }
      const errors:Record<string,string>={
        [K.USERNAME_HAS_WRONG_SYMBOLS]:'Ник содержит недопустимые символы.',
        [K.USERNAME_IS_EMPTY]:'Введите никнейм.',
        [K.USERNAME_IS_EXISTS]:'Этот никнейм уже занят.',
        [K.USERNAME_IS_OUT_OF_BOUNDS]:'Никнейм должен содержать от 3 до 12 символов.',
        [K.USER_SET_USERNAME_ERROR]:'Сервер отказал в смене ника. Проверьте баланс и условия игры.',
        [K.NO_CHANGES]:'Сервер не принял изменение.'
      };
      sent=true;
      const reply=await request(K.USERNAME_SET,{[K.USERNAME]:name},packet=>{
        const type=packet?.[K.TYPE];
        if(type!==K.USERNAME_SET&&!Object.hasOwn(errors,type))return false;
        if(packet?.[K.USER_OBJECT_ID]&&String(packet[K.USER_OBJECT_ID])!==account)return false;
        return type!==K.USERNAME_SET||!packet[K.USERNAME]||String(packet[K.USERNAME])===name;
      });
      if(reply[K.TYPE]!==K.USERNAME_SET){explicitFailure=true;tell(errors[reply[K.TYPE]],true);return;}
      // The server's success response and subsequent own profile are authoritative.
      let snapshot: {name:unknown,balance:number|null}|null=null;
      try{snapshot=await readOwn();}catch{}
      if(snapshot?.name===name||reply[K.USERNAME]===name){
        applyOwn({name,balance:snapshot?.name===name?snapshot.balance:null});
        await persistName(name);
        explicitFailure=true; // Safe to unlock after a confirmed result.
        input.value='';tell('Никнейм изменён.'+(balance===null?' Баланс обновится в главном меню.':''));
      }else tell('Ответ получен, но новый ник не подтверждён. Проверьте профиль после входа.',true);
    }catch{
      tell(sent?'Ответ на смену не получен. Не повторяйте оплату: проверьте профиль после входа.':'Не удалось проверить данные. Попробуйте открыть форму снова.',true);
    }finally{
      if(!sent||explicitFailure)locks.delete(account);
      busy=false;approved=null;render();
    }
  };
  render();
}
