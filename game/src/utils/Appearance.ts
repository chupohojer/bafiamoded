const BAFIA_APPEARANCE_KEY='bafia.appearance.v1';
const BAFIA_APPEARANCE_LIMIT=550000;
const BAFIA_APPEARANCE_STYLE=`
[data-bafia-header-theme="1"] :is(.header,.bfd-header,.bff-header,.brl-header,.brt-header,.bsh-header,.bpc-header,.bgc-header,.bfc-header,.bf-title,.bfa-box-title,.bfa-shop-modal-title,.bfa-panel-title,.bpo-head){
 background:var(--bafia-header-gradient)!important;border-bottom-color:var(--bafia-header-border)!important;color:#fff7f3!important
}
[data-bafia-header-theme="1"] .bfa-box-title{border-radius:inherit}
[data-bafia-header-theme="1"] :is(.header,.bfd-header,.bff-header,.brl-header,.brt-header,.bsh-header,.bpc-header,.bgc-header,.bfc-header,.bf-title,.bfa-box-title,.bfa-shop-modal-title,.bfa-panel-title,.bpo-head) :is(.back,.bfb-entry,.bff-search-btn,.brl-head-btn,.brt-back,.bsh-back,.bpc-back,.bgc-back,button:not([class]),.bfa-header-tool){
 background:var(--bafia-header-tool)!important;border-color:var(--bafia-header-border)!important;color:#fff7f3!important
}
[data-bafia-header-theme="1"] :is(.header,.bfd-header,.bff-header,.brl-header,.brt-header,.bsh-header,.bpc-header,.bgc-header,.bfc-header,.bf-title,.bfa-box-title,.bfa-shop-modal-title,.bfa-panel-title,.bpo-head) :is(.back,.bfb-entry,.bff-search-btn,.brl-head-btn,.brt-back,.bsh-back,.bpc-back,.bgc-back,button:not([class]),.bfa-header-tool):enabled:is(:hover,:active){background:var(--bafia-header-base)!important}
[data-bafia-header-theme="1"] .brl-header .brl-head-btn:is([aria-pressed="true"],[aria-expanded="true"]){background:var(--bafia-header-light)!important;color:var(--bafia-header-base)!important}
[data-bafia-header-theme="1"] :is(.bfd-player,.bf-identity):not(.bfb-custom){background:var(--bafia-header-hero)!important;border-color:var(--bafia-header-border)!important}
[data-bafia-header-theme="1"] :is(.bfd-player,.bf-identity).bfb-custom{border-color:var(--bafia-header-border)!important}
[data-bafia-header-theme="1"] .bfd-player:not(.bfb-custom)::before{background:radial-gradient(circle at 88% 16%,var(--bafia-header-glow) 0%,transparent 26%),linear-gradient(115deg,transparent 60%,#190e1833 60% 61%,transparent 61%)!important}
[data-bafia-header-theme="1"] .bf-sheet{border-top-color:var(--bafia-header-border)!important}
[data-bafia-header-theme="1"] :is(.bsh-modal,.bfa-theme-shell,.bpo-panel){border-color:var(--bafia-header-border)!important}
[data-bafia-header-theme="1"] :is(.bfd-logo,.bf-title)::before,[data-bafia-header-theme="1"] .bf-title::after{color:#fff7f3!important}
[data-bafia-button-theme="1"] #bfd-dashboard button:is(.bfd-rooms,.bfd-social,.bfd-competitive,.bfd-rating,.bfd-history,.bfd-shop,.bfd-backpack,.bfd-edit,.bfd-icon-action){
 --bfd-bg:var(--bafia-button-gradient)!important;--bfd-border:var(--bafia-button-border)!important;--bfd-fg:#fff7f3!important
}
[data-bafia-button-theme="1"] #bfd-dashboard button:is(.bfd-competitive,.bfd-social){--bfd-bg:var(--bafia-button-secondary)!important}
[data-bafia-button-theme="1"] #bfd-dashboard button:is(.bfd-rating,.bfd-history,.bfd-shop,.bfd-backpack,.bfd-edit,.bfd-icon-action){--bfd-bg:var(--bafia-button-muted)!important}
[data-bafia-button-theme="1"] #bfd-dashboard :is(.bfd-icon-tile,.bfd-menu-icon){color:#fff1e9!important}
[data-bafia-button-theme="1"] #bfd-dashboard .bfd-icon-tile{background:#15151b25!important;border-color:#ffffff30!important}
[data-bafia-button-theme="1"] #bfd-dashboard .bfd-section:before{background:var(--bafia-button-border)!important}
[data-bafia-button-theme="1"] :is(button.bfa-primary:not(.bafia-pool-entry),button.bfc-create,button.bff-tab-active,button.brf-done,.brt-footer button,.bpc-composer .bpc-send,.bgc-composer .bgc-send,.brc-composer .brc-send,#bafia-room .brc-system button,#bafia-theme-editor .bfa-button.bfa-accent,#bafia-pool-online-setup .bpo-primary,button.bfa-banner-primary,button.bfa-banner-tab[aria-pressed="true"]){
 background:var(--bafia-button-gradient)!important;border-color:var(--bafia-button-border)!important;color:#fff7f3!important
}
[data-bafia-button-theme="1"] :is(button.bfa-primary:not(.bafia-pool-entry),button.bfc-create,button.bff-tab-active,button.brf-done,.brt-footer button,.bpc-composer .bpc-send,.bgc-composer .bgc-send,.brc-composer .brc-send,#bafia-room .brc-system button,#bafia-theme-editor .bfa-button.bfa-accent,#bafia-pool-online-setup .bpo-primary,button.bfa-banner-primary,button.bfa-banner-tab[aria-pressed="true"]):enabled:is(:hover,:active){background:var(--bafia-button-active)!important}
[data-bafia-button-theme="1"] :is(button.bfa-primary:not(.bafia-pool-entry),button.bfc-create,button.bff-tab-active,button.brf-done,.brt-footer button,.bpc-composer .bpc-send,.bgc-composer .bgc-send,.brc-composer .brc-send,#bafia-room .brc-system button,#bafia-theme-editor .bfa-button.bfa-accent,#bafia-pool-online-setup .bpo-primary,button.bfa-banner-primary,button.bfa-banner-tab[aria-pressed="true"]):disabled{background:var(--bafia-button-disabled)!important;border-color:var(--bafia-button-border)!important;color:#fff7f3!important;opacity:.58}
[data-bafia-button-theme="1"] .bf-actionbar button.bafia-pool-entry{background:var(--bafia-button-muted)!important;border-color:var(--bafia-button-border)!important;color:#fff7f3!important}
[data-bafia-button-theme="1"] .bf-actionbar button.bafia-pool-entry:enabled:is(:hover,:active){background:var(--bafia-button-active)!important}
[data-bafia-button-theme="1"] #bafia-room-filter .brf-row.brf-main{background:var(--bafia-button-gradient)!important;color:#fff7f3!important}
[data-bafia-button-theme="1"] #bafia-room-create button.bfc-step-btn:enabled{background:var(--bafia-button-light)!important;border-color:var(--bafia-button-border)!important;color:var(--bafia-button-base)!important}
[data-bafia-button-theme="1"] #bafia-room-create button.bfc-step-btn:enabled:is(:hover,:active){background:var(--bafia-button-wash)!important}
[data-bafia-button-theme="1"] #bafia-room-create :is(.bfc-role,.bfc-vip).bfc-selected{background:var(--bafia-button-light)!important;border-color:var(--bafia-button-border)!important}
[data-bafia-button-theme="1"] :is(.bfc-heading,.bf-section):before{background:var(--bafia-button-base)!important}
[data-bafia-button-theme="1"] :is(#bafia-room-create .bfc-field,#bafia-room-filter .brf-number input):focus{border-color:var(--bafia-button-border)!important;box-shadow:0 0 0 1px var(--bafia-button-border)!important}
[data-bafia-button-theme="1"] :is(button,select,input):focus-visible{outline-color:var(--bafia-button-border)!important}
[data-bafia-button-theme="1"] :is(input[type="checkbox"],input[type="radio"],input[type="range"]){accent-color:var(--bafia-button-base)!important}
[data-bafia-button-theme="1"] #bafia-room-filter .brf-main input[type="checkbox"]{accent-color:var(--bafia-button-border)!important}
[data-bafia-button-theme="1"] .bfd-xpfill{background:linear-gradient(90deg,var(--bafia-button-base),var(--bafia-button-border))!important}
[data-bafia-button-theme="1"] .bf-rank progress::-webkit-progress-value{background:var(--bafia-button-border)!important}
[data-bafia-button-theme="1"] .bf-rank progress::-moz-progress-bar{background:var(--bafia-button-border)!important}
[data-bafia-button-theme="1"] .range-active{background:var(--bafia-button-base)!important}
[data-bafia-header-theme="1"] button.bfa-header-tool{
 background:var(--bafia-header-tool)!important;border-color:var(--bafia-header-border)!important;color:#fff7f3!important
}
[data-bafia-header-theme="1"] button.bfa-header-tool:enabled:is(:hover,:active){background:var(--bafia-header-base)!important}
[data-bafia-header-theme="1"] .bfa-banner-sheet{border-color:var(--bafia-header-border)!important}
[data-bafia-button-theme="1"] :is(.bf-room-players,#bafia-rooms .brl-card[data-game-state="0"]:not([data-mine="0"]):not([data-mine="1"]) .brl-players){
 background:var(--bafia-button-muted)!important;border-color:var(--bafia-button-border)!important;color:#fff7f3!important
}
[data-bafia-button-theme="1"] :is(.bf-room-players,#bafia-rooms .brl-card[data-game-state="0"]:not([data-mine="0"]):not([data-mine="1"]) .brl-players):is(:hover,:active){background:var(--bafia-button-active)!important}
[data-bafia-button-theme="1"] .bf-stats button.bfa-help{background:var(--bafia-button-light)!important;border-color:var(--bafia-button-border)!important;color:var(--bafia-button-base)!important}
[data-bafia-button-theme="1"] .bf-dial{background:conic-gradient(from -90deg,var(--bafia-button-base) var(--fill),#ddd1c3 0)!important}
[data-bafia-button-theme="1"] .bf-dial>span{color:var(--bafia-button-base)!important}
[data-bafia-button-theme="1"] :is(.bff-unread,.bff-request-badge){background:var(--bafia-button-solid-active)!important;border-color:var(--bafia-button-border)!important;color:#fff7f3!important}
[data-bafia-button-theme="1"]:not([data-bafia-header-theme="1"]) .header:not(.bff-header,.brl-header,.bfc-header,.bpc-header,.bgc-header) > button.back{background:#d03a41!important}
[data-bafia-button-theme="1"]:not([data-bafia-header-theme="1"]) .header:not(.bff-header,.brl-header,.bfc-header,.bpc-header,.bgc-header) > button.back:enabled:hover{background:#A41B1E!important}
[data-bafia-button-theme="1"]:not([data-bafia-header-theme="1"]) .header:not(.bff-header,.brl-header,.bfc-header,.bpc-header,.bgc-header) > button.back:enabled:active{background:#7a1215!important}
[data-bafia-default-transparency="1"] #bfd-dashboard button.bfd-rooms{--bfd-bg:linear-gradient(105deg,rgba(198,60,69,var(--bafia-button-alpha)),rgba(170,45,56,var(--bafia-button-alpha)))!important}
[data-bafia-default-transparency="1"] #bfd-dashboard button.bfd-competitive{--bfd-bg:linear-gradient(105deg,rgba(135,53,65,var(--bafia-button-alpha)),rgba(104,46,56,var(--bafia-button-alpha)))!important}
[data-bafia-default-transparency="1"] #bfd-dashboard button.bfd-social{--bfd-bg:linear-gradient(105deg,rgba(150,51,61,var(--bafia-button-alpha)),rgba(125,41,51,var(--bafia-button-alpha)))!important}
[data-bafia-default-transparency="1"] #bfd-dashboard button:is(.bfd-rating,.bfd-history){--bfd-bg:linear-gradient(105deg,rgba(120,48,57,var(--bafia-button-alpha)),rgba(102,42,50,var(--bafia-button-alpha)))!important}
[data-bafia-default-transparency="1"] #bfd-dashboard button.bfd-shop{--bfd-bg:linear-gradient(145deg,rgba(101,81,61,var(--bafia-button-alpha)),rgba(71,57,45,var(--bafia-button-alpha)))!important}
[data-bafia-default-transparency="1"] #bfd-dashboard button.bfd-edit{--bfd-bg:rgba(81,49,54,var(--bafia-button-alpha))!important}
[data-bafia-default-transparency="1"] #bfd-dashboard button.bfd-icon-action{--bfd-bg:rgba(55,38,43,var(--bafia-button-alpha))!important}
[data-bafia-default-transparency="1"] #bfd-dashboard button.bfd-backpack{--bfd-bg:linear-gradient(145deg,rgba(145,64,75,var(--bafia-button-alpha)),rgba(101,45,54,var(--bafia-button-alpha)))!important}
[data-bafia-default-transparency="1"] #bfd-dashboard:has(.bfd-player.bfb-custom) button.bfd-rooms{--bfd-bg:linear-gradient(110deg,rgba(167,71,80,var(--bafia-button-alpha)),rgba(133,55,65,var(--bafia-button-alpha)))!important}
[data-bafia-default-transparency="1"] #bfd-dashboard:has(.bfd-player.bfb-custom) button.bfd-competitive{--bfd-bg:linear-gradient(110deg,rgba(120,58,69,var(--bafia-button-alpha)),rgba(97,48,59,var(--bafia-button-alpha)))!important}
[data-bafia-default-transparency="1"] #bfd-dashboard:has(.bfd-player.bfb-custom) button.bfd-social{--bfd-bg:linear-gradient(110deg,rgba(130,64,76,var(--bafia-button-alpha)),rgba(108,51,62,var(--bafia-button-alpha)))!important}
[data-bafia-default-transparency="1"] #bfd-dashboard:has(.bfd-player.bfb-custom) button:is(.bfd-rating,.bfd-history){--bfd-bg:linear-gradient(110deg,rgba(112,59,70,var(--bafia-button-alpha)),rgba(93,48,58,var(--bafia-button-alpha)))!important}
[data-bafia-default-transparency="1"] #bfd-dashboard:has(.bfd-player.bfb-custom) button.bfd-shop{--bfd-bg:linear-gradient(145deg,rgba(99,81,64,var(--bafia-button-alpha)),rgba(78,62,51,var(--bafia-button-alpha)))!important}
[data-bafia-default-transparency="1"] #bfd-dashboard:has(.bfd-player.bfb-custom) button:is(.bfd-edit,.bfd-icon-action,.bfd-backpack){--bfd-bg:rgba(67,44,52,var(--bafia-button-alpha))!important}
[data-bafia-button-transparency="1"] :is(#bfd-dashboard button.bfd-btn,#bfd-dashboard button.bfd-edit,button.bfa-primary,button.bfc-create,button.bff-tab-active,button.brf-done,.brt-footer button,#bafia-room .brc-system button,#bafia-pool-online-setup .bpo-primary,button.bfa-banner-primary,button.bfa-banner-tab[aria-pressed="true"],#bafia-theme-editor .bfa-button.bfa-accent){text-shadow:0 1px 2px #211b20,0 0 3px #211b2090}
#bafia-theme-editor{font:500 14px/1.35 -apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif}
#bafia-theme-editor .bfa-scroll{padding:12px;overflow:auto;min-height:0;flex:1;display:flex;flex-direction:column;gap:10px;box-sizing:border-box}
#bafia-theme-editor .bfa-button{appearance:none;box-sizing:border-box;min-height:42px;padding:7px 9px;border:1px solid #c1aca1;border-radius:9px;background:#e6dcd4;color:#43383a;box-shadow:none;font-size:13px;font-weight:700;line-height:1.2;cursor:pointer;min-width:0;white-space:normal;touch-action:manipulation}
#bafia-theme-editor .bfa-button:enabled:hover,#bafia-theme-editor .bfa-button:enabled:active{background:#e6dcd4;filter:brightness(.94)}
#bafia-theme-editor .bfa-button.bfa-accent{background:#933c49;color:#fff4ec;border-color:#74323d}
#bafia-theme-editor .bfa-button.bfa-accent:enabled:hover,#bafia-theme-editor .bfa-button.bfa-accent:enabled:active{background:#933c49}
#bafia-theme-editor .bfa-button:disabled{opacity:.45;background:#e6dcd4;color:#695a58}#bafia-theme-editor .bfa-button.bfa-accent:disabled{background:#933c49;color:#fff4ec}
#bafia-theme-editor .bfa-tabs,#bafia-theme-editor .bfa-two{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}
#bafia-theme-editor .bfa-tabs{grid-template-columns:repeat(3,minmax(0,1fr));padding:3px;background:#ded3ca;border-radius:10px}
#bafia-theme-editor .bfa-tabs .bfa-button{border:none;min-height:38px}
#bafia-theme-editor .bfa-layout{display:grid;grid-template-columns:minmax(88px,36%) minmax(0,1fr);align-items:start;gap:11px}
#bafia-theme-editor .bfa-preview{position:relative;isolation:isolate;overflow:hidden;border:1px solid #ab918b;border-radius:11px;background-color:#696969;background-size:cover;min-width:0;display:flex;flex-direction:column;gap:8px;align-items:stretch;box-shadow:0 3px 8px #33262325}
#bafia-theme-editor .bfa-preview-head{display:flex;align-items:center;justify-content:space-between;min-height:24px;padding:3px 6px;color:#fff;box-sizing:border-box;font-size:9px;font-weight:800}
#bafia-theme-editor .bfa-preview-hero{margin:0 7px;padding:7px 5px;display:flex;align-items:center;gap:5px;border-radius:7px;border:1px solid #ffffff35;color:white;font-size:10px}
#bafia-theme-editor .bfa-preview-avatar{width:23px;height:23px;border-radius:50%;display:grid;place-items:center;flex:none;border:1px solid #f9e3cd;background:#3b363d;color:#e4d0bf;font-size:12px}
#bafia-theme-editor .bfa-preview-action{margin:0 7px;padding:8px 2px;text-align:center;border:1px solid #ffffff40;border-radius:5px;color:#fff;font-size:10px;font-weight:700}
#bafia-theme-editor .bfa-control-panel{min-width:0;display:flex;flex-direction:column;gap:8px}
#bafia-theme-editor .bfa-control-panel[hidden]{display:none}
#bafia-theme-editor .bfa-caption{font-size:12px;line-height:1.35;color:#6e5b5b;margin:0}
.bfa-theme-shell label.bfa-range{display:flex;flex-direction:column;gap:2px;font-size:12px;font-weight:700}
.bfa-theme-shell label.bfa-range>span{display:flex;justify-content:space-between;gap:3px}
.bfa-theme-shell input[type="range"]{appearance:auto;margin:0;width:100%;height:28px;background:transparent;padding:0;accent-color:#933c49}
#bafia-theme-editor .bfa-color-row{display:grid;grid-template-columns:minmax(0,1fr) 42px;align-items:center;gap:6px;font-weight:700;font-size:13px}
.bfa-theme-shell input[type="color"]{width:42px;height:40px;margin:0;padding:3px;border:1px solid #b79c91;border-radius:8px;background:#e9dfd7;cursor:pointer;box-sizing:border-box}
#bafia-theme-editor .bfa-colors{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px}
#bafia-theme-editor .bfa-swatch{min-height:36px;padding:4px;border:1px solid #ab908b;color:#fff;font-size:10px;border-radius:7px;cursor:pointer;font-weight:700;box-sizing:border-box}
#bafia-theme-editor .bfa-swatch:enabled:hover,#bafia-theme-editor .bfa-swatch:enabled:active{filter:brightness(1.13)}
#bafia-theme-editor .bfa-footer{flex:none;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;padding:10px 12px;border-top:1px solid #d3c2b8;background:#f4efe6;box-sizing:border-box}
#bafia-theme-editor .bfa-state{font-size:12px;color:#765b5c;min-height:16px;overflow-wrap:anywhere}
`;
function bfaPhoto(value){return typeof value==='string'&&value.length<=BAFIA_APPEARANCE_LIMIT&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)?value:'';}
function bfaHex(v){return typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v)?v.toLowerCase():'';}
function bfaNumber(v,min,max,fallback){return typeof v==='number'&&Number.isFinite(v)?Math.max(min,Math.min(max,v)):fallback;}
function bfaNormalize(v={}){
 return {photo:bfaPhoto(v?.photo),x:bfaNumber(v?.x,0,100,50),y:bfaNumber(v?.y,0,100,50),shade:bfaNumber(v?.shade,0,75,35),button:bfaHex(v?.button),header:bfaHex(v?.header),buttonTransparency:Math.round(bfaNumber(v?.buttonTransparency,0,70,0))};
}
function bfaLoad(){
 try{const raw=localStorage.getItem(BAFIA_APPEARANCE_KEY);return raw&&raw.length<=BAFIA_APPEARANCE_LIMIT+512?bfaNormalize(JSON.parse(raw)):bfaNormalize();}catch{return bfaNormalize();}
}
function bfaMix(a,b,rate){
 const rgb=v=>[1,3,5].map(i=>parseInt(v.slice(i,i+2),16));
 const aa=rgb(a),bb=rgb(b);return '#'+aa.map((x,i)=>Math.round(x*(1-rate)+bb[i]*rate).toString(16).padStart(2,'0')).join('');
}
function bfaLum(color){
 const x=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
 return x[0]*.2126+x[1]*.7152+x[2]*.0722;
}
function bfaPaint(color,transparency=0){const t=Math.round(bfaNumber(transparency,0,70,0));return t?color+Math.round(255*(1-t/100)).toString(16).padStart(2,'0'):color;}
function bfaPalette(hex,transparency=0){
 let base=hex;
 while(bfaLum(base)>.13)base=bfaMix(base,'#161319',.09);
 const dark=bfaMix(base,'#15131a',.28),soft=bfaMix(base,'#28252b',.27),muted=bfaMix(base,'#29262b',.49);
 const paint=c=>bfaPaint(c,transparency);
 return {base,dark,paintBase:paint(base),paintDark:paint(dark),border:bfaMix(base,'#ffffff',.31),gradient:'linear-gradient(115deg,'+paint(base)+','+paint(dark)+')',secondary:'linear-gradient(115deg,'+paint(soft)+','+paint(dark)+')',muted:'linear-gradient(125deg,'+paint(muted)+','+paint(bfaMix(dark,'#241f27',.4))+')',hero:'linear-gradient(120deg,#2d282d,'+bfaMix(base,'#332731',.45)+' 63%,'+dark+')'};
}
function bfaApply(host,cfg){
 if(!host)return;
 const vars=host.style;
 const transparency=bfaNumber(cfg.buttonTransparency,0,70,0);
 host.removeAttribute('data-bafia-button-transparency');host.removeAttribute('data-bafia-default-transparency');vars.removeProperty('--bafia-button-alpha');
 if(transparency>0){host.setAttribute('data-bafia-button-transparency','1');vars.setProperty('--bafia-button-alpha',String(1-transparency/100));if(!cfg.button)host.setAttribute('data-bafia-default-transparency','1');}
 for(const [kind,hex] of [['button',cfg.button|| (transparency>0?'#c63c45':'')],['header',cfg.header]]){
  const attribute='data-bafia-'+kind+'-theme';
  for(const name of ['base','paint-base','border','gradient','secondary','muted','active','solid-active','tool','hero','hover','disabled','light','wash','glow'])vars.removeProperty('--bafia-'+kind+'-'+name);
  host.removeAttribute(attribute);
  if(!hex)continue;
  const amount=kind==='button'?transparency:0;const p=bfaPalette(hex,amount);host.setAttribute(attribute,'1');
  const values={base:p.base,'paint-base':p.paintBase,border:p.border,gradient:p.gradient,secondary:p.secondary,muted:p.muted,active:p.paintDark,'solid-active':p.dark,tool:p.dark,hero:p.hero,hover:p.paintDark,disabled:bfaPaint(bfaMix(p.base,'#252125',.63),amount),light:bfaPaint(bfaMix(p.base,'#f5eee6',.86),amount),wash:bfaPaint(bfaMix(p.base,'#f5eee6',.68),amount),glow:p.border+'40'};
  for(const [key,value] of Object.entries(values))vars.setProperty('--bafia-'+kind+'-'+key,value);
 }
 for(const key of ['--bafia-global-image','--bafia-scene-shade','--bafia-global-position'])vars.removeProperty(key);
 if(cfg.photo){
  vars.setProperty('--bafia-global-image','url('+JSON.stringify(cfg.photo)+')');
  const a=cfg.shade/100;vars.setProperty('--bafia-scene-shade','linear-gradient(rgba(22,21,25,'+a+'),rgba(22,21,25,'+a+'))');
  vars.setProperty('--bafia-global-position',cfg.x+'% '+cfg.y+'%');
 }
}
export function ensureBafiaAppearance(host){
 if(!host||host.hasAttribute('data-bafia-appearance-initialized'))return;
 host.setAttribute('data-bafia-appearance-initialized','1');
 const style=document.createElement('style');style.textContent=BAFIA_APPEARANCE_STYLE;host.prepend(style);
 bfaApply(host,bfaLoad());
}
export function openBafiaAppearance(host,makeBox,openBanner,prepareImage,initialMode='wall'){
 if(!host||host.querySelector('.bfa-theme-shell'))return;
 ensureBafiaAppearance(host);
 const old=bfaLoad();let pending={...old},alive=true,busy=false,seq=0,mode=initialMode==='colors'?'colors':'wall';
 const box=makeBox({title:'ОФОРМЛЕНИЕ',width:390,height:640,canCloseAnywhere:true});
 const sheet=box.element;sheet.classList.add('bfa-theme-shell');sheet.id='bafia-theme-editor';
 Object.assign(sheet.style,{maxWidth:'calc(100% - 20px)',maxHeight:'calc(100% - 20px)',boxSizing:'border-box',borderRadius:'14px',background:'#2e272c',overflow:'hidden',border:'1px solid #94676a'});
 const shell=sheet.firstElementChild;
 if(shell instanceof HTMLElement){Object.assign(shell.style,{display:'flex',flexDirection:'column',height:'100%',background:'#30272d'});const title=shell.firstElementChild;if(title instanceof HTMLElement)Object.assign(title.style,{flex:'0 0 37px',fontSize:'13px',letterSpacing:'.09em',fontWeight:'750',color:'#fff3e9'});}
 const wrap=box.content.parentElement;
 if(wrap)Object.assign(wrap.style,{height:'auto',minHeight:'0',flex:'1 1 0'});
 Object.assign(box.content.style,{display:'flex',flexDirection:'column',height:'100%',minHeight:'0',width:'100%',boxSizing:'border-box',margin:'0',overflow:'hidden',borderRadius:'0',background:'#f4efe6',color:'#3c3033'});
 const el=(tag,cls='',text='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=text;return n;};
 const btn=(text,accent=false)=>{const b=document.createElement('button');b.type='button';b.className='bfa-button'+(accent?' bfa-accent':'');b.textContent=text;return b;};
 const scroll=el('div','bfa-scroll'),footer=el('div','bfa-footer'),tabs=el('div','bfa-tabs');
 const wallTab=btn('Задник'),colorsTab=btn('Цвета'),banner=btn('Баннер');
 tabs.append(banner,wallTab,colorsTab);
 const layout=el('div','bfa-layout'),preview=el('div','bfa-preview');
 const ratio=host.clientWidth&&host.clientHeight?Math.max(.42,Math.min(1.3,host.clientWidth/host.clientHeight)):.48;
 preview.style.aspectRatio=String(ratio);preview.style.minHeight='162px';
 const head=el('div','bfa-preview-head','◆ БАФИЯ');
 const hero=el('div','bfa-preview-hero'),avatar=el('div','bfa-preview-avatar','●');hero.append(avatar,el('b','','Ваш профиль'));
 const action1=el('div','bfa-preview-action','Комнаты'),action2=el('div','bfa-preview-action','Друзья');
 preview.append(head,hero,action1,action2);
 const panels=el('div'),wall=el('div','bfa-control-panel'),colors=el('div','bfa-control-panel');panels.append(wall,colors);layout.append(preview,panels);
 const input=document.createElement('input');input.type='file';input.accept='image/jpeg,image/png,image/webp,image/gif,image/avif,image/bmp,image/heic,image/heif';input.hidden=true;
 const pick=btn('Выбрать фото',true),defaultWall=btn('Стандартный задник');
 const range=(title,max,update)=>{const label=el('label','bfa-range'),caption=el('span'),value=el('b');caption.append(el('span','',title),value);const control=document.createElement('input');control.type='range';control.min='0';control.max=String(max);control.step='1';control.setAttribute('aria-label',title);control.oninput=()=>{update(Number(control.value));refresh();};label.append(caption,control);return {label,control,value};};
 const sx=range('Горизонталь',100,v=>pending.x=v),sy=range('Вертикаль',100,v=>pending.y=v),sd=range('Затемнение',75,v=>pending.shade=v);
 wall.append(pick,defaultWall,sx.label,sy.label,sd.label,el('p','bfa-caption','Фон меню, комнат в списке, друзей и других вкладок. Чаты и день/ночь в партии сохраняются.'));
 const colorRow=(title,key)=>{const row=el('label','bfa-color-row');const color=document.createElement('input');color.type='color';color.setAttribute('aria-label',title);color.oninput=()=>{pending[key]=color.value;refresh();};row.append(el('span','',title),color);const reset=btn('Стандартный цвет');reset.onclick=()=>{pending[key]='';refresh();};colors.append(row,reset);return {color,reset};};
 const cb=colorRow('Кнопки','button');
 const tr=range('Прозрачность кнопок',70,v=>pending.buttonTransparency=v);
 colors.append(tr.label);
 const ch=colorRow('Шапки','header');
 const swatchTitle=el('p','bfa-caption','Готовые сочетания для обоих цветов'),swatches=el('div','bfa-colors');
 for(const [name,hex] of [['Вино','#aa3e4c'],['Синий','#315d83'],['Хвоя','#3c6d5c'],['Слива','#735189'],['Медь','#986343'],['Графит','#51575e']]){
  const b=el('button','bfa-swatch',name);b.type='button';b.style.background=bfaPalette(hex).gradient;b.setAttribute('aria-label',name);b.onclick=()=>{pending.button=hex;pending.header=hex;refresh();};swatches.appendChild(b);
 }
 colors.append(swatchTitle,swatches,el('p','bfa-caption','Текст и обводки остаются непрозрачными. Светлые цвета приглушаются для читаемости.'));
 const resetAll=btn('Сбросить задник и цвета'),msg=el('div','bfa-state');msg.setAttribute('role','status');msg.setAttribute('aria-live','polite');
 const cancel=btn('Отмена'),save=btn('Сохранить',true);footer.append(cancel,save);
 scroll.append(tabs,el('p','bfa-caption','Изменения видны только вам и сохраняются на этом устройстве.'),layout,input,resetAll,msg);
 box.content.append(scroll,footer);
 const changed=()=>JSON.stringify(pending)!==JSON.stringify(old);
 function refresh(){
  const p=bfaPalette(pending.button||'#c63c45',pending.buttonTransparency),h=bfaPalette(pending.header||'#bd3b45');
  const paint=c=>bfaPaint(c,pending.buttonTransparency);
  const a=pending.shade/100;
  preview.style.backgroundImage=pending.photo?'linear-gradient(rgba(22,21,25,'+a+'),rgba(22,21,25,'+a+')),url('+JSON.stringify(pending.photo)+')':'linear-gradient(140deg,#3d38361f,#2a272633),var(--bafia-scene-menu3,none)';
  preview.style.backgroundPosition=pending.photo?pending.x+'% '+pending.y+'%':'left center';
  head.style.background=pending.header?h.gradient:'linear-gradient(105deg,#c73b44,#a92a34)';
  hero.style.background=pending.header?h.hero:'linear-gradient(120deg,#32282b,#57282e 65%,#78303a)';
  action1.style.background=pending.button?p.gradient:'linear-gradient(105deg,'+paint('#c63c45')+','+paint('#aa2d38')+')';
  action2.style.background=pending.button?p.secondary:'linear-gradient(105deg,'+paint('#96333d')+','+paint('#7d2933')+')';
  action1.style.textShadow=action2.style.textShadow=pending.buttonTransparency?'0 1px 2px #211b20,0 0 3px #211b2090':'none';
  for(const [tab,on] of [[wallTab,mode==='wall'],[colorsTab,mode==='colors']]){tab.classList.toggle('bfa-accent',on);tab.setAttribute('aria-pressed',String(on));}
  wall.hidden=mode!=='wall';colors.hidden=mode!=='colors';
  for(const [f,k] of [[sx,'x'],[sy,'y'],[sd,'shade']]){f.control.value=String(pending[k]);f.value.textContent=pending[k]+'%';f.control.disabled=busy||!pending.photo;}
  tr.control.value=String(pending.buttonTransparency);tr.value.textContent=pending.buttonTransparency+'%';tr.control.disabled=busy;
  cb.color.value=pending.button||'#c63c45';ch.color.value=pending.header||'#c73b44';cb.reset.disabled=!pending.button;ch.reset.disabled=!pending.header;
  pick.disabled=busy;defaultWall.disabled=busy||!pending.photo;save.disabled=busy||!changed();banner.disabled=busy;resetAll.disabled=busy;
 }
 wallTab.onclick=()=>{mode='wall';refresh();};colorsTab.onclick=()=>{mode='colors';refresh();};
 pick.onclick=()=>{input.value='';input.click();};
 input.onchange=async()=>{const file=input.files?.[0];if(!file||!alive)return;const attempt=++seq;busy=true;msg.textContent='Обрабатываем фото…';refresh();try{const photo=await prepareImage(file);if(!alive||attempt!==seq)return;pending={...pending,photo,x:50,y:50};msg.textContent='Выберите положение и сохраните.';}catch(e){if(alive&&attempt===seq)msg.textContent=e?.message||'Не удалось открыть фото.';}finally{if(alive&&attempt===seq){busy=false;refresh();}}};
 defaultWall.onclick=()=>{pending={...pending,photo:'',x:50,y:50,shade:35};refresh();};
 resetAll.onclick=()=>{pending=bfaNormalize();msg.textContent='Будут восстановлены стандартные задник и цвета. Баннер не изменится.';refresh();};
 banner.onclick=()=>{if(changed()){msg.textContent='Сначала сохраните изменения или отмените их.';return;}alive=false;seq++;box.destroy();openBanner();};
 cancel.onclick=()=>{alive=false;seq++;box.close();};
 save.onclick=()=>{if(!alive||busy||!changed())return;try{const normalized=bfaNormalize(pending);if(JSON.stringify(normalized)===JSON.stringify(bfaNormalize()))localStorage.removeItem(BAFIA_APPEARANCE_KEY);else localStorage.setItem(BAFIA_APPEARANCE_KEY,JSON.stringify(normalized));bfaApply(host,normalized);alive=false;seq++;box.close();}catch{msg.textContent='Не удалось сохранить тему. Освободите место в хранилище браузера.';}};
 box.wait('destroy').then(()=>{alive=false;seq++;});
 refresh();
}
