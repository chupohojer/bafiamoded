/** Device-local typography preferences for the experimental chats only. */
type ChatSizes = { avatar:number; nick:number; text:number };
const BAFIA_CHAT_SIZE_KEY='bafia.chatSizes.v1';
const BAFIA_CHAT_SIZE_DEFAULT:ChatSizes={avatar:100,nick:100,text:100};
const BAFIA_CHAT_SIZE_LIMITS={avatar:[80,140],nick:[85,150],text:[85,145]} as const;
let currentChatSizes:ChatSizes|null=null;

function normalizeChatSizes(raw:any):ChatSizes {
  const size=(key:keyof ChatSizes)=>{
    const [min,max]=BAFIA_CHAT_SIZE_LIMITS[key];
    const value=raw?.[key];
    return typeof value==='number' && Number.isFinite(value) ? Math.max(min,Math.min(max,Math.round(value/5)*5)) : 100;
  };
  return {avatar:size('avatar'),nick:size('nick'),text:size('text')};
}
export function readChatSizes():ChatSizes{
  if(!currentChatSizes){
    try{currentChatSizes=normalizeChatSizes(JSON.parse(localStorage.getItem(BAFIA_CHAT_SIZE_KEY)||'null'));}
    catch{currentChatSizes={...BAFIA_CHAT_SIZE_DEFAULT};}
  }
  return {...currentChatSizes};
}
const BAFIA_CHAT_SIZE_CSS=`
[data-bct-avatar="1"] #bafia-private-chat .bpc-row>.bpc-avatar,
[data-bct-avatar="1"] #bafia-global-chat .bgc-row>.bgc-avatar{width:var(--bct-avatar-private)!important;height:var(--bct-avatar-private)!important;flex:0 0 var(--bct-avatar-private)!important}
[data-bct-avatar="1"] #bafia-room .brc-row>.brc-avatar{width:var(--bct-avatar-room)!important;height:var(--bct-avatar-room)!important;flex:0 0 var(--bct-avatar-room)!important}
[data-bct-nick="1"] #bafia-private-chat .bpc-row .bpc-nick,
[data-bct-nick="1"] #bafia-global-chat .bgc-row .bgc-nick{font-size:var(--bct-nick-private)!important}
[data-bct-nick="1"] #bafia-room .brc-row .brc-nick-text{font-size:var(--bct-nick-room)!important}
[data-bct-nick="1"] #bafia-room.brc-active .brc-row .brc-nick-text{font-size:var(--bct-nick-game)!important}
[data-bct-text="1"] #bafia-private-chat .bpc-row .bpc-bubble,
[data-bct-text="1"] #bafia-global-chat .bgc-row .bgc-bubble,
[data-bct-text="1"] #bafia-room .brc-row .brc-bubble{font-size:var(--bct-message)!important}
`;
function applyChatSizes(host:HTMLElement,values:ChatSizes){
  const px=(base:number,percent:number)=>String(Math.round(base*percent)/100)+'px';
  host.style.setProperty('--bct-avatar-private',px(34,values.avatar));
  host.style.setProperty('--bct-avatar-room',px(38,values.avatar));
  host.style.setProperty('--bct-nick-private',px(12,values.nick));
  host.style.setProperty('--bct-nick-room',px(13,values.nick));
  host.style.setProperty('--bct-nick-game',px(14,values.nick));
  host.style.setProperty('--bct-message',px(16,values.text));
  for(const key of ['avatar','nick','text'] as const)host.toggleAttribute('data-bct-'+key,values[key]!==100);
  // Attribute selectors require a value; default values leave all live chat styles untouched.
  for(const key of ['avatar','nick','text'] as const)if(values[key]!==100)host.setAttribute('data-bct-'+key,'1');
}
export function ensureChatSizes(host:HTMLElement){
  if(!host.querySelector('style[data-bafia-chat-sizes]')){
    const style=document.createElement('style');style.dataset.bafiaChatSizes='1';style.textContent=BAFIA_CHAT_SIZE_CSS;host.appendChild(style);
  }
  applyChatSizes(host,readChatSizes());
}
export function setChatSizes(host:HTMLElement,raw:ChatSizes){
  currentChatSizes=normalizeChatSizes(raw);
  try{localStorage.setItem(BAFIA_CHAT_SIZE_KEY,JSON.stringify(currentChatSizes));}catch{}
  ensureChatSizes(host);
  return {...currentChatSizes};
}
export function createChatSizesPanel(host:HTMLElement):HTMLElement{
  ensureChatSizes(host);
  let values=readChatSizes();
  const make=(tag:string,cls='',text='')=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text)e.textContent=text;return e;};
  const panel=make('section','bst-scroll bst-chat-panel');panel.id='bafia-chat-size-panel';panel.setAttribute('aria-label','Размеры чата');
  const css=make('style');
  css.textContent=`
#bafia-settings-screen .bst-chat-panel{gap:12px}
#bafia-chat-size-panel .bct-card{width:100%;max-width:650px;align-self:center;background:linear-gradient(130deg,rgba(49,43,44,.94),rgba(59,51,51,.91));border:1px solid var(--bst-line);border-radius:12px;padding:11px;display:flex;flex-direction:column;gap:10px;min-width:0;flex:none}
#bafia-chat-size-panel .bct-caption{font-size:14px;font-weight:700;color:var(--bst-text);display:flex;align-items:center;justify-content:space-between;gap:6px}
#bafia-chat-size-panel .bct-choices{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px}
#bafia-chat-size-panel .bct-choice{border:1px solid #8e7775;background:#51464a;min-width:0;border-radius:8px;color:#e9ded7;padding:7px 3px;font-size:12px;font-weight:650;min-height:34px;box-shadow:none;white-space:normal;line-height:1.2;cursor:pointer}
#bafia-chat-size-panel .bct-choice[aria-pressed="true"]{background:var(--bafia-button-gradient,#963b48);border-color:var(--bafia-button-border,#d18c92);color:#fff6f1}
#bafia-chat-size-panel .bct-preview{background:#eae5df;color:#352b30;border-radius:9px;border:1px solid #a69a94;padding:10px 8px;display:flex;flex-direction:column;gap:9px;min-height:150px;min-width:0;overflow:hidden;--bct-demo-avatar:var(--bct-avatar-private,34px);--bct-demo-nick:var(--bct-nick-private,12px);--bct-demo-text:var(--bct-message,16px)}
#bafia-chat-size-panel .bct-preview:not([data-mode="private"]){--bct-demo-avatar:var(--bct-avatar-room,38px);--bct-demo-nick:var(--bct-nick-game,14px);background:#eee9e1}
#bafia-chat-size-panel .bct-preview[data-mode="night"]{background:#22262d;border-color:#626775;color:#f2eeea}
#bafia-chat-size-panel .bct-msg{display:flex;gap:7px;align-items:flex-start;min-width:0}
#bafia-chat-size-panel .bct-preview[data-mode="private"] .bct-msg-own{flex-direction:row-reverse}
#bafia-chat-size-panel .bct-sample-avatar{width:var(--bct-demo-avatar);height:var(--bct-demo-avatar);flex:0 0 var(--bct-demo-avatar);border-radius:50%;color:#f2dfd5;display:grid;place-items:center;overflow:hidden;background:#84546d;border:1px solid #ceada6;box-sizing:border-box}
#bafia-chat-size-panel .bct-msg-own .bct-sample-avatar{background:#465971}
#bafia-chat-size-panel .bct-sample-avatar svg{width:76%;height:76%;display:block}
#bafia-chat-size-panel .bct-sample-column{display:flex;flex-direction:column;gap:3px;align-items:flex-start;flex:0 1 auto;min-width:0;max-width:calc(100% - var(--bct-demo-avatar) - 7px)}
#bafia-chat-size-panel .bct-preview[data-mode="private"] .bct-msg-own .bct-sample-column{align-items:flex-end}
#bafia-chat-size-panel .bct-sample-name{font-size:var(--bct-demo-nick);line-height:1.2;font-weight:700;color:#685154;max-width:100%;overflow-wrap:anywhere}
#bafia-chat-size-panel .bct-msg-own .bct-sample-name{color:#a33a49}
#bafia-chat-size-panel .bct-sample-text{font-size:var(--bct-demo-text);line-height:1.32;color:#352b2e;background:#fffdf9;border:1px solid #d6c8c0;border-radius:11px;padding:7px 10px;max-width:100%;overflow-wrap:anywhere;word-break:break-word}
#bafia-chat-size-panel .bct-preview[data-mode="night"] .bct-sample-name{color:#eee8e6}
#bafia-chat-size-panel .bct-preview[data-mode="night"] .bct-sample-text{background:#303640;border-color:#474e5a;color:#f2eeea}
#bafia-chat-size-panel .bct-control{display:flex;flex-direction:column;gap:6px;padding:3px 1px 10px;border-bottom:1px solid var(--bst-line)}
#bafia-chat-size-panel .bct-control:last-of-type{border-bottom:0}
#bafia-chat-size-panel .bct-control-top{display:flex;align-items:center;justify-content:space-between;gap:12px;color:var(--bst-text);font-size:15px;font-weight:600}
#bafia-chat-size-panel .bct-value{color:#f0d5ca;font-size:13px;font-weight:700;font-variant-numeric:tabular-nums}
#bafia-chat-size-panel .bct-control input{width:100%;height:28px;margin:0;accent-color:var(--bafia-button-border,#d28e94);background:transparent;padding:0}
#bafia-chat-size-panel .bct-help{color:var(--bst-muted);font-size:12px;line-height:1.35;margin:0}
#bafia-chat-size-panel .bct-reset{min-height:39px;width:100%;border:1px solid var(--bafia-button-border,#aa6b70);border-radius:8px;background:var(--bafia-button-muted,#673a41);color:#fff4ee;font-size:14px;font-weight:700;box-shadow:none;cursor:pointer}
#bafia-chat-size-panel .bct-reset:disabled{opacity:.55}
`;
  panel.append(css);
  const demo=make('div','bct-card');
  const caption=make('div','bct-caption','Предпросмотр');caption.append(make('span','bct-help','Меняется сразу'));
  const choices=make('div','bct-choices');
  const preview=make('div','bct-preview');preview.dataset.mode='private';preview.setAttribute('aria-label','Пример переписки');
  for(const [name,text,own] of [['Игрок','Привет! Скоро начинаем игру?',false],['Вы','Да, уже жду в комнате :)',true]] as const){
    const msg=make('div','bct-msg'+(own?' bct-msg-own':''));
    const avatar=make('div','bct-sample-avatar');avatar.setAttribute('aria-hidden','true');avatar.innerHTML='<svg viewBox="0 0 36 36" fill="currentColor"><circle cx="18" cy="12" r="7"/><path d="M4 34v-3a14 14 0 0 1 28 0v3Z"/></svg>';
    const col=make('div','bct-sample-column');col.append(make('div','bct-sample-name',name),make('div','bct-sample-text',text));
    msg.append(avatar,col);preview.append(msg);
  }
  const modeButtons:HTMLButtonElement[]=[];
  for(const [mode,label] of [['private','Личный'],['game','Игра · день'],['night','Игра · ночь']]){
    const b=make('button','bct-choice',label) as HTMLButtonElement;b.type='button';b.setAttribute('aria-pressed',String(mode==='private'));modeButtons.push(b);
    b.onclick=()=>{preview.dataset.mode=mode;for(const other of modeButtons)other.setAttribute('aria-pressed',String(other===b));};
    choices.appendChild(b);
  }
  demo.append(caption,choices,preview);panel.append(demo);
  const controls=make('div','bct-card');controls.append(make('div','bct-caption','Размеры элементов'));
  const ranges:Partial<Record<keyof ChatSizes,{range:HTMLInputElement;output:HTMLElement}>>={};
  const reset=make('button','bct-reset','Вернуть стандартные размеры') as HTMLButtonElement;reset.type='button';
  const refresh=()=>{for(const key of ['avatar','nick','text'] as const){const c=ranges[key];if(c){c.range.value=String(values[key]);c.output.textContent=values[key]+'%';}}reset.disabled=Object.values(values).every(v=>v===100);};
  for(const [key,label] of [['avatar','Аватарки'],['nick','Ники игроков'],['text','Текст сообщений']] as const){
    const row=make('label','bct-control');const top=make('span','bct-control-top');const labelEl=make('span','',label);const output=make('span','bct-value',values[key]+'%');top.append(labelEl,output);
    const range=make('input') as HTMLInputElement;range.type='range';range.min=String(BAFIA_CHAT_SIZE_LIMITS[key][0]);range.max=String(BAFIA_CHAT_SIZE_LIMITS[key][1]);range.step='5';range.value=String(values[key]);range.setAttribute('aria-label',label);
    range.oninput=()=>{values=setChatSizes(host,{...values,[key]:Number(range.value)});refresh();};
    ranges[key]={range,output};row.append(top,range);controls.append(row);
  }
  reset.onclick=()=>{values=setChatSizes(host,{...BAFIA_CHAT_SIZE_DEFAULT});refresh();};
  controls.append(reset,make('p','bct-help','Сохраняется автоматически на этом устройстве. Работает в личном, общем и комнатном чатах, включая игру.'));panel.append(controls);
  refresh();return panel;
}
