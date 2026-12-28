import { openBafiaAppearance } from "../utils/Appearance";
import { openProfilePhotoViewer } from "../utils/ProfilePhotoViewer";
import { isBafiaPoolBlocked } from "../minigame/Billiards";
import { inviteBafiaPoolPlayer } from "../minigame/BilliardsOnlineUI";
import { getBafiaPoolOnline } from "../minigame/BilliardsOnline";
import App from '../App';
import { Role, Sex } from '../enums';
import PacketDataKeys from "../../../core/src/PacketDataKeys";
import Box from './Box';
import fs from '../../../core/src/fs/fs';
import { getAvatarImg, getDefaultAvatar, getTexture } from '../utils/Resources';
import Rooms from '../screen/Rooms';
import { formatDate } from '../../../core/src/utils/format';
import MessageBox from './MessageBox';
import ConfirmBox from './ConfirmBox';
import PrivateChat from '../screen/PrivateChat';
import { createElement } from '../../../core/src/utils/DOM';
import { applyPhotoBorder, decorationsFromActiveBackpack, renderUsernameDecorations, applyNeutralAnimationContrast } from '../utils/Decorations';

function calculateStatsWithRoles(profile: any) {
  const mafiaRoles = [Role.MAFIA, Role.TERRORIST, Role.BARMAN, Role.INFORMER];
  const peacefulRoles = [Role.CIVILIAN, Role.DOCTOR, Role.SHERIFF, Role.LOVER, Role.JOURNALIST, Role.BODYGUARD, Role.SPY];

  let gamesAsMafia = 0;
  let gamesAsPeaceful = 0;

  mafiaRoles.forEach(roleId => {
    gamesAsMafia += profile.roleStats[roleId] || 0;
  });

  peacefulRoles.forEach(roleId => {
    gamesAsPeaceful += profile.roleStats[roleId] || 0;
  });

  const totalGamesFromRoles = gamesAsMafia + gamesAsPeaceful;
  const totalWins = profile.winsAsPeaceful + profile.winsAsMafia;

  const overallWinRate = (totalWins * 100 / profile.playedGames).toFixed(2);

  const mafiaWinRatePercentOfTotalWins = (profile.winsAsMafia * 100 / totalWins).toFixed(1);
  const peacefulWinRatePercentOfTotalWins = (profile.winsAsPeaceful * 100 / totalWins).toFixed(1);

  const mafiaWinRatePercentOfGamesAsMafia = gamesAsMafia > 0 ? Math.round(profile.winsAsMafia * 100 / gamesAsMafia) : 0;
  const peacefulWinRatePercentOfGamesAsPeaceful = gamesAsPeaceful > 0 ? Math.round(profile.winsAsPeaceful * 100 / gamesAsPeaceful) : 0;

  return {
    totalWins: `(${overallWinRate}%) ${totalWins}`,
    winsAsMafia: `(${mafiaWinRatePercentOfTotalWins}%) ${profile.winsAsMafia}`,
    winsAsPeaceful: `(${peacefulWinRatePercentOfTotalWins}%) ${profile.winsAsPeaceful}`,

    gamesAsMafia,
    gamesAsPeaceful,
    mafiaWinRatePercentOfGamesAsMafia, // ≈41%
    peacefulWinRatePercentOfGamesAsPeaceful // ≈47%
  };
}

function winsNeededForRate(
  wins: number,
  games: number,
  targetRate: number
) {
  const currentRate = games > 0 ? wins / games : 0;

  if(currentRate >= targetRate)
    return 0;

  return Math.ceil((targetRate * games - wins) / (1 - targetRate));
}


function findDecorationsInProfilePacket(
  value: any,
  depth = 0
): Record<string, Record<string, any>> | null {
  if(
    !value ||
    typeof value !== 'object' ||
    depth > 6
  ) {
    return null;
  }

  const direct =
    value[PacketDataKeys.DECORATIONS] ??
    value.dcrs;

  if(
    direct &&
    typeof direct === 'object' &&
    !Array.isArray(direct)
  ) {
    return direct;
  }

  for(const child of Object.values(value)) {
    const found =
      findDecorationsInProfilePacket(
        child,
        depth + 1
      );

    if(found) {
      return found;
    }
  }

  return null;
}

const BANNER_MAX_DATA = 550000;
let bannerEditorOpen = false;

function bannerAccountId(): string {
  return String(App.user?.playerObjectId ?? '').trim();
}

function bannerStorageKey(id: string): string {
  return 'bafia.localBanner.v1.' + encodeURIComponent(id);
}

function validBanner(value: unknown): value is string {
  return typeof value === 'string' && value.length <= BANNER_MAX_DATA &&
    /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value);
}

type BannerConfig={data:string,x:number,y:number,zoom:number,allProfiles:boolean,darkness:number};

function bannerClamp(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value==='number' && Number.isFinite(value) ? Math.min(max,Math.max(min,value)) : fallback;
}

function bannerConfig(data = '', x = 50, y = 50, zoom = 1, allProfiles = false, darkness = 12): BannerConfig {
  return {data:validBanner(data)?data:'',x:bannerClamp(x,0,100,50),y:bannerClamp(y,0,100,50),zoom:bannerClamp(zoom,1,3,1),allProfiles:validBanner(data)&&allProfiles===true,darkness:bannerClamp(darkness,0,80,12)};
}

function readLocalBanner(id: string): BannerConfig {
  if(!id || id!==bannerAccountId())return bannerConfig();
  try{
    const saved=localStorage.getItem(bannerStorageKey(id));
    if(validBanner(saved))return bannerConfig(saved);
    if(!saved || saved.length>BANNER_MAX_DATA+256)return bannerConfig();
    const cfg=JSON.parse(saved);
    return cfg && validBanner(cfg.data)?bannerConfig(cfg.data,cfg.x,cfg.y,cfg.zoom,cfg.allProfiles===true,cfg.darkness):bannerConfig();
  }catch{return bannerConfig();}
}

function sameBanner(a: BannerConfig,b: BannerConfig): boolean {
  return a.data===b.data && a.x===b.x && a.y===b.y && a.zoom===b.zoom && a.allProfiles===b.allProfiles && a.darkness===b.darkness;
}

function paintLocalBanner(target: HTMLElement,cfg: BannerConfig,profile=target.classList.contains('bf-identity')): HTMLImageElement | null {
  let layer=target.querySelector('.bfb-image-layer') as HTMLElement | null;
  if(!validBanner(cfg.data)){
    target.classList.remove('bfb-custom');layer?.remove();
    return null;
  }
  target.classList.add('bfb-custom');
  if(!layer){
    layer=document.createElement('div');layer.className='bfb-image-layer';
    Object.assign(layer.style,{position:'absolute',inset:'0',overflow:'hidden',borderRadius:'inherit',zIndex:'-1',pointerEvents:'none'});
    const image=document.createElement('img');image.alt='';image.draggable=false;
    Object.assign(image.style,{position:'absolute',inset:'0',width:'100%',height:'100%',maxWidth:'none',maxHeight:'none',display:'block',objectFit:'cover',pointerEvents:'none'});
    const shade=document.createElement('div');Object.assign(shade.style,{position:'absolute',inset:'0',background:'linear-gradient(110deg, rgba(27,20,28,.76), rgba(33,19,29,.61))',pointerEvents:'none'});
    layer.append(image,shade);target.prepend(layer);
  }
  const image=layer.firstElementChild as HTMLImageElement;
  if(image.getAttribute('src')!==cfg.data)image.src=cfg.data;
  const shade=layer.lastElementChild;
  if(shade instanceof HTMLElement){
    const base='rgba(23,14,23,'+(cfg.darkness/100)+')';
    shade.style.background='linear-gradient(0deg,rgba(23,14,23,.94) 0%,rgba(23,14,23,.86) '+(profile?22:28)+'%,'+base+' '+(profile?33:42)+'%,'+base+' 100%)';
  }
  const pos=cfg.x+'% '+cfg.y+'%';
  image.style.objectPosition=pos;image.style.transformOrigin=pos;image.style.transform='scale('+cfg.zoom+')';
  return image;
}

function updateLocalBanner(id: string) {
  if (!id || id !== bannerAccountId()) return;
  const saved = readLocalBanner(id);
  for (const node of Array.from(document.querySelectorAll('.bfb-banner'))) {
    if(!(node instanceof HTMLElement))continue;
    const applies=node.dataset.bafiaLocalBanner===id &&
      (node.dataset.bafiaBannerScope!=='foreign'||saved.allProfiles);
    paintLocalBanner(node,applies?saved:bannerConfig());
  }
}

async function prepareLocalBanner(file: File): Promise<string> {
  if (!file.size || file.size > 24 * 1024 * 1024) throw new Error('Выберите изображение размером до 24 МБ.');
  const raster = /^image\/(jpeg|jpg|png|webp|gif|avif|bmp|heic|heif|x-ms-bmp)$/i;
  if (!(raster.test(file.type) || (!file.type && /\.(jpe?g|png|webp|gif|avif|bmp|heic|heif)$/i.test(file.name)))) {
    throw new Error('Выберите обычную фотографию или картинку, например JPG, PNG или WebP.');
  }
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve,reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Не удалось открыть изображение. Попробуйте JPG или PNG.'));
      el.src = url;
    });
    const w = image.naturalWidth, h = image.naturalHeight;
    if (!w || !h || w * h > 50e6) throw new Error('Изображение слишком большое. Выберите более компактную картинку.');
    const canvas = document.createElement('canvas');
    for (const [limit,quality] of [[1400,.84],[1150,.76],[950,.68],[760,.58]]) {
      const scale = Math.min(1, limit / Math.max(w,h));
      canvas.width = Math.max(1,Math.round(w*scale));
      canvas.height = Math.max(1,Math.round(h*scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Не удалось обработать изображение.');
      ctx.fillStyle = '#33282e';
      ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(image,0,0,canvas.width,canvas.height);
      const data = canvas.toDataURL('image/jpeg',quality);
      if (validBanner(data)) return data;
    }
    throw new Error('Не удалось уменьшить изображение. Попробуйте другой файл.');
  } finally { URL.revokeObjectURL(url); }
}

function bannerText(tag: string, value: string): HTMLElement {
  const el=document.createElement(tag);el.textContent=value;return el;
}

function bannerButton(text: string, primary = false): HTMLButtonElement {
  const button=document.createElement('button');
  button.type='button';button.textContent=text;if(primary)button.classList.add('bfa-banner-primary');
  Object.assign(button.style,{width:'100%',minWidth:'0',minHeight:'44px',boxSizing:'border-box',display:'flex',alignItems:'center',justifyContent:'center',gap:'6px',borderRadius:'9px',padding:'7px 10px',fontSize:'14px',fontWeight:'700',lineHeight:'1.15',whiteSpace:'normal',color:primary?'#fff4ea':'#47343d',background:primary?'#9d3e50':'#e9dcd0',border:primary?'1px solid #b75967':'1px solid #cbb5aa',boxShadow:'none',transform:'none',cursor:'pointer',touchAction:'manipulation'});
  return button;
}

function bannerLocalImage(source: HTMLImageElement | null): HTMLElement | null {
  if(!source)return null;
  const src=source.currentSrc||source.getAttribute('src')||'';
  if(/^data:image\/(?:jpeg|png|webp|gif|avif|bmp);base64,/i.test(src)){const image=document.createElement('img');image.src=src;image.alt='';return image;}
  if(!source.complete||!source.naturalWidth||!source.naturalHeight)return null;
  try{
    const canvas=document.createElement('canvas');const scale=Math.min(1,180/Math.max(source.naturalWidth,source.naturalHeight));
    canvas.width=Math.max(1,Math.round(source.naturalWidth*scale));canvas.height=Math.max(1,Math.round(source.naturalHeight*scale));
    const ctx=canvas.getContext('2d');if(!ctx)return null;ctx.drawImage(source,0,0,canvas.width,canvas.height);
    return canvas;
  }catch{return null;}
}

function bannerCopyVisual(source: HTMLElement): HTMLElement {
  const copy=document.createElement('div');
  const css=window.getComputedStyle(source);
  for(const prop of ['display','position','inset','top','right','bottom','left','z-index','box-sizing','width','height','min-width','max-width','min-height','max-height','flex','flex-direction','flex-wrap','align-items','justify-content','align-self','justify-self','grid-template-columns','grid-template-rows','grid-template-areas','grid-auto-flow','grid-area','grid-column','grid-row','gap','padding','margin','border','border-radius','outline','outline-offset','color','background-color','font-family','font-size','font-weight','line-height','letter-spacing','text-align','white-space','overflow-wrap','overflow','object-fit','filter','text-shadow','box-shadow','opacity']){
    const value=css.getPropertyValue(prop);if(value&&!/url\(/i.test(value))copy.style.setProperty(prop,value);
  }
  if(/^(linear-gradient|radial-gradient)\(/.test(css.backgroundImage)&&!/url\(/i.test(css.backgroundImage))copy.style.backgroundImage=css.backgroundImage;
  if(source instanceof HTMLImageElement){
    const image=bannerLocalImage(source);
    if(image){Object.assign(image.style,{width:'100%',height:'100%',display:'block',objectFit:css.objectFit||'cover',borderRadius:'inherit'});copy.appendChild(image);}
    else copy.style.backgroundColor='#5c4952';
    return copy;
  }
  for(const child of Array.from(source.childNodes)){
    if(child.nodeType===3){copy.appendChild(document.createTextNode(child.textContent||''));continue;}
    if(child instanceof HTMLElement){
      if(child.classList.contains('bfb-image-layer')||['STYLE','SCRIPT','CANVAS','IFRAME','VIDEO','INPUT'].includes(child.tagName))continue;
      copy.appendChild(bannerCopyVisual(child));
    }else if(child instanceof SVGElement){
      const markup=child.outerHTML;
      if(markup.length<15000&&!/(?:href\s*=|url\(|<image|<foreignObject|<script|\son[a-z]+\s*=)/i.test(markup))copy.appendChild(child.cloneNode(true));
    }
  }
  return copy;
}

function profileWalletIcon(index: number): HTMLElement {
  const icon=document.createElement('span');icon.setAttribute('aria-hidden','true');
  icon.innerHTML=["<svg width=\"28\" height=\"28\" viewBox=\"0 0 24 24\"\n       fill=\"none\" stroke=\"#9b6a00\" stroke-width=\"1.5\"\n       stroke-linecap=\"round\" stroke-linejoin=\"round\">\n    <path fill=\"#f5c542\" d=\"M7 3h10v6a5 5 0 0 1-10 0V3Z\"/>\n    <path d=\"M7 5H4v2a3 3 0 0 0 3 3\"/>\n    <path d=\"M17 5h3v2a3 3 0 0 1-3 3\"/>\n    <path d=\"M12 14v4\"/>\n    <path d=\"M8 21h8\"/>\n    <path d=\"M9 18h6\"/>\n  </svg>","<svg width=\"24\" height=\"24\" viewBox=\"0 0 24 24\">\n    <circle cx=\"12\" cy=\"12\" r=\"10\"\n            fill=\"#e5e8eb\"\n            stroke=\"#9ca4ab\"\n            stroke-width=\"2\"/>\n    <circle cx=\"12\" cy=\"12\" r=\"6.5\"\n            fill=\"none\"\n            stroke=\"#bcc3c9\"\n            stroke-width=\"1.5\"/>\n  </svg>","<svg width=\"24\" height=\"24\" viewBox=\"0 0 24 24\">\n    <circle cx=\"12\" cy=\"12\" r=\"10\"\n            fill=\"#ffd438\"\n            stroke=\"#c99500\"\n            stroke-width=\"2\"/>\n    <circle cx=\"12\" cy=\"12\" r=\"6.5\"\n            fill=\"none\"\n            stroke=\"#e4ad00\"\n            stroke-width=\"1.5\"/>\n  </svg>"][index]||'';
  Object.assign(icon.style,{display:'flex',alignItems:'center'});return icon;
}

function bannerPreviewScene(mode: string, source: HTMLElement | null): {deck:HTMLElement,width:number} {
  const u=App.user;
  const val=(selector:string,fallback:string)=>source?.querySelector(selector)?.textContent?.trim()||fallback;
  const viewport=Math.min(window.innerWidth||390,document.documentElement?.clientWidth||390,window.visualViewport?.width||390);
  if(mode==='menu'&&source&&source.offsetWidth){
    const deck=bannerCopyVisual(source);const width=source.offsetWidth;
    Object.assign(deck.style,{width:width+'px',height:source.offsetHeight+'px',margin:'0',background:'transparent',borderColor:'transparent',boxShadow:'none',overflow:'hidden'});
    return {deck,width};
  }
  const width=Math.max(300,Math.min(390,viewport-18))-2;
  const narrow=window.matchMedia('(max-width:350px)').matches;
  const portraitSize=narrow?94:window.matchMedia('(min-width:650px)').matches?108:100;
  const deck=document.createElement('div');
  Object.assign(deck.style,{display:'grid',width:width+'px',gridTemplateColumns:portraitSize+'px minmax(0,1fr)',gridTemplateRows:'minmax(59px,auto) minmax(41px,auto) auto',gap:narrow?'0 10px':'0 17px',padding:narrow?'21px 12px 0':'27px 16px 0',boxSizing:'border-box',color:'#fff8ee',fontFamily:'-apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif',fontVariantNumeric:'tabular-nums'});
  const avatar=document.createElement('div');
  Object.assign(avatar.style,{gridArea:'1/1/3/2',alignSelf:'start',width:portraitSize+'px',height:portraitSize+'px',position:'relative',borderRadius:'50%',boxShadow:'0 0 0 2px #291c24,0 0 0 3.5px #ffcfaa,0 4px 16px #10061466',background:'#31282a'});
  const sourceAvatar=source?.querySelector('.bfd-avatar img') as HTMLImageElement|null;
  const img=bannerLocalImage(sourceAvatar||null);
  if(img){Object.assign(img.style,{width:'100%',height:'100%',objectFit:'cover',borderRadius:'50%',display:'block',boxSizing:'border-box'});if(sourceAvatar?.hasAttribute('data-bafia-photo-border')){avatar.style.boxShadow='0 4px 16px #10061466';img.style.border=getComputedStyle(sourceAvatar).border;}avatar.appendChild(img);}
  const dot=document.createElement('span');Object.assign(dot.style,{position:'absolute',bottom:'2px',right:'1px',width:'14px',height:'14px',background:'#65c94a',border:'2px solid #30272d',borderRadius:'50%'});avatar.appendChild(dot);
  const bio=document.createElement('div');Object.assign(bio.style,{gridArea:'1/2',alignSelf:'start',paddingTop:'6px',minWidth:'0',display:'flex',flexDirection:'column',gap:'3px',textShadow:'0 1px 2px #110a13,0 0 4px #170e17a8'});
  const nick=bannerText('h4',val('.bfd-nick',String(u.username||'—')));Object.assign(nick.style,{margin:'0',fontSize:'26px',lineHeight:'1.1',fontWeight:'750',overflowWrap:'anywhere',color:'#fff8ed'});
  const liveNick=source?.querySelector('.bfd-nick');if(liveNick instanceof HTMLElement&&liveNick.style.filter)nick.style.filter=liveNick.style.filter;
  const status=bannerText('span','В сети');Object.assign(status.style,{fontSize:'13px',color:'#ffeadb'});bio.append(nick,status);
  const starScale=Number(u.level)>=9?'scale(1.0625)':'none';
  const rank=document.createElement('div');Object.assign(rank.style,{display:'grid',gridArea:'2/2',alignSelf:'end',marginBottom:'3px',gridTemplateColumns:narrow?'14px minmax(0,1fr)':'16px auto minmax(0,1fr)',alignItems:'center',gap:narrow?'4px':'10px 4px',minWidth:'0',filter:'drop-shadow(0 1px 1.5px #110a13) drop-shadow(0 0 4px #170e17a8)'});
  const rankImage=bannerLocalImage(source?.querySelector('.bfd-rank img') as HTMLImageElement|null);
  const rankIcon=document.createElement('span');Object.assign(rankIcon.style,{width:'16px',height:'16px',display:'grid',placeItems:'center'});
  if(rankImage){Object.assign(rankImage.style,{width:'16px',height:'16px',objectFit:'contain',transform:starScale});rankIcon.appendChild(rankImage);}
  const level=bannerText('span',val('.bfd-level','Уровень '+(u.level??'—')));Object.assign(level.style,{fontSize:'13px',fontWeight:'650'});
  const exp=bannerText('span',val('.bfd-xpnum',(u.experience??'—')+' / '+(u.nextLevelExperience??'—')));Object.assign(exp.style,{font:'700 11px/1.2 sans-serif',color:'#f9e6df',textAlign:narrow?'left':'right',minWidth:'0',overflowWrap:'anywhere'});if(narrow)exp.style.gridColumn='1/-1';
  const track=document.createElement('div');Object.assign(track.style,{gridColumn:'1/-1',height:'4px',borderRadius:'8px',overflow:'hidden',background:'#ffede63d'});
  const fill=document.createElement('div');const pct=Math.max(0,Math.min(100,(Number(u.experience)||0)/Math.max(1,Number(u.nextLevelExperience)||1)*100));
  Object.assign(fill.style,{height:'100%',width:pct+'%',background:'linear-gradient(90deg,#e84963,#ffb278)',borderRadius:'8px'});track.appendChild(fill);rank.append(rankIcon,level,exp,track);
  const wallet=document.createElement('div');Object.assign(wallet.style,{gridArea:'3/1/4/-1',display:'grid',gridTemplateColumns:'repeat(3,minmax(0,1fr))',marginTop:narrow?'10px':'13px',alignItems:'center',minHeight:'46px',marginInline:narrow?'-12px':'-16px',paddingInline:narrow?'12px':'16px',borderTop:'1px solid #fccebc40',borderRadius:'0',background:'rgba(23,14,23,.28)',gap:'0'});
  const currencies=source?.querySelectorAll('.bfd-currency');
  for(const [i,label,value] of [[0,'Рейтинг',u.matchMakingScore],[1,'Серебро',u.sliverCoins],[2,'Золото',u.goldCoins]] as const){
    const shown=currencies?.[i]?.querySelector('span:nth-child(2)')?.textContent?.trim()||String(value??'—');
    const pair=document.createElement('span');Object.assign(pair.style,{display:'grid',gridTemplateColumns:narrow?'16px minmax(0,max-content)':'20px minmax(0,max-content)',gap:narrow?'2px 4px':'2px 7px',justifyContent:'start',alignItems:'center',padding:narrow?'0 2px':'0 6px',fontSize:narrow?'12px':'13px',fontWeight:'730',position:'relative',minWidth:'0'});
    const icon=profileWalletIcon(i);icon.style.gridRow='1/3';const svg=icon.querySelector('svg');if(svg){svg.style.width=narrow?'16px':'20px';svg.style.height=narrow?'16px':'20px';}
    const amount=bannerText('span',shown);Object.assign(amount.style,{minWidth:'0',overflowWrap:'anywhere'});
    const labelEl=bannerText('small',label);Object.assign(labelEl.style,{gridColumn:'2',color:'#ecdcd9',fontSize:'10px',fontWeight:'400'});
    if(i){const sep=document.createElement('span');Object.assign(sep.style,{position:'absolute',left:'0',top:'50%',transform:'translateY(-50%)',width:'1px',height:'21px',background:'#fccebc30'});pair.appendChild(sep);}
    pair.append(icon,amount,labelEl);wallet.appendChild(pair);
  }
  deck.append(avatar,bio,rank,wallet);return {deck,width};
}

export function editLocalBanner(id: string) {
  if (bannerEditorOpen || !id || id !== bannerAccountId()) return;
  const box = new Box({title:'ОФОРМЛЕНИЕ',width:390,height:640,canCloseAnywhere:true});
  box.element.classList.add('bfa-banner-sheet');
  bannerEditorOpen=true;
  let alive=true, sequence=0, busy=false;
  const previous=readLocalBanner(id);
  let pending={...previous};

  Object.assign(box.element.style,{maxWidth:'calc(100% - 20px)',maxHeight:'calc(100% - 20px)',boxSizing:'border-box',background:'#2c252b',border:'1px solid var(--bafia-header-border,#71505b)',borderRadius:'14px',overflow:'hidden'});
  const shell=box.element.firstElementChild;
  if(shell instanceof HTMLElement){
    Object.assign(shell.style,{height:'100%',display:'flex',flexDirection:'column',background:'#30272d'});
    const heading=shell.firstElementChild;
    if(heading instanceof HTMLElement)Object.assign(heading.style,{flex:'0 0 36px',color:'#f1dfd6',fontSize:'13px',letterSpacing:'.12em',fontWeight:'750'});
  }
  const wrap=box.content.parentElement;
  if(wrap)Object.assign(wrap.style,{flex:'1 1 0',height:'auto',minHeight:'0'});
  Object.assign(box.content.style,{height:'100%',minHeight:'0',display:'flex',flexDirection:'column',overflow:'hidden',boxSizing:'border-box',margin:'0',borderRadius:'0',background:'#f4efe6',color:'#352930',padding:'0',fontSize:'14px'});
  const content=document.createElement('div');
  Object.assign(content.style,{display:'flex',flexDirection:'column',gap:'8px',width:'100%',flex:'1 1 0',minHeight:'0',overflowY:'auto',overflowX:'hidden',padding:'11px 12px',boxSizing:'border-box',scrollbarWidth:'thin',scrollbarColor:'#a78680 #f4efe6',WebkitOverflowScrolling:'touch'});
  const nav=document.createElement('div');Object.assign(nav.style,{display:'grid',gridTemplateColumns:'repeat(3,minmax(0,1fr))',gap:'5px',padding:'3px',background:'#ded3ca',borderRadius:'10px',flexShrink:'0'});
  const bannerNav=bannerButton('Баннер',true),wallNav=bannerButton('Задник'),colorNav=bannerButton('Цвета');
  bannerNav.setAttribute('aria-pressed','true');wallNav.setAttribute('aria-pressed','false');colorNav.setAttribute('aria-pressed','false');
  for(const tab of [bannerNav,wallNav,colorNav])Object.assign(tab.style,{minHeight:'38px',fontSize:'13px',padding:'4px 6px',border:'none'});
  nav.append(bannerNav,wallNav,colorNav);
  const navNotice=bannerText('div','');navNotice.setAttribute('role','status');Object.assign(navNotice.style,{fontSize:'12px',color:'#765b5c',display:'none'});
  const note=bannerText('p','Один кадр для двух шапок. Перетаскивайте фото прямо на предпросмотре.');
  Object.assign(note.style,{margin:'0',lineHeight:'1.35',fontSize:'12px',color:'#68575b'});
  const tabs=document.createElement('div');Object.assign(tabs.style,{display:'grid',gridTemplateColumns:'repeat(2,minmax(0,1fr))',gap:'5px',padding:'3px',background:'#e7d9d2',borderRadius:'10px',flexShrink:'0'});
  const menuTab=bannerButton('Меню');const profileTab=bannerButton('Профиль');
  for(const tab of [menuTab,profileTab])Object.assign(tab.style,{minHeight:'34px',fontSize:'13px',border:'none',boxShadow:'none'});
  tabs.append(menuTab,profileTab);
  const preview=document.createElement('div');preview.className='bfb-crop-preview';
  Object.assign(preview.style,{position:'relative',isolation:'isolate',width:'100%',minHeight:'110px',flexShrink:'0',borderRadius:'11px',boxSizing:'border-box',overflow:'hidden',background:'linear-gradient(115deg,#2b262c,#432933 52%,#772f3e)',color:'#fff2e7',border:'1px solid #855763'});
  let mode='menu';let scene:HTMLElement|null=null;let sceneWidth=0;let measuredWidth=0;
  const renderScene=()=>{
    scene?.remove();
    const source=document.querySelector('#bfd-dashboard .bfd-player');
    const result=bannerPreviewScene(mode,source instanceof HTMLElement?source:null);
    scene=result.deck;sceneWidth=result.width;
    Object.assign(scene.style,{position:'absolute',top:'0',left:'0',width:sceneWidth+'px',transformOrigin:'0 0',pointerEvents:'none',userSelect:'none'});
    preview.appendChild(scene);
    preview.style.borderRadius=mode==='menu'?'12px':'3px';
    preview.style.background='var(--bafia-header-hero,'+(mode==='menu'?'linear-gradient(120deg,#32282b,#57282e 65%,#78303a)':'linear-gradient(115deg,#2b262c,#432933 52%,#772f3e)')+')';
    fitScene();
    for(const [button,selected] of [[menuTab,mode==='menu'],[profileTab,mode==='profile']] as const){
      button.classList.add('bfa-banner-tab');button.style.background=selected?'#9d3e50':'transparent';button.style.color=selected?'#fff4ea':'#60444e';button.setAttribute('aria-pressed',String(selected));
    }
  };
  const fitScene=()=>{
    if(!scene||!sceneWidth)return;
    const w=preview.clientWidth||300;measuredWidth=w;
    const scale=w/sceneWidth;scene.style.transform='scale('+scale+')';
    preview.style.height=Math.ceil((scene.offsetHeight||180)*scale)+'px';preview.style.minHeight='0';
  };
  const controls=document.createElement('div');
  Object.assign(controls.style,{display:'flex',flexDirection:'column',gap:'2px'});
  const slider=(label: string,min: number,max: number,step: number)=>{
    const row=document.createElement('label');
    Object.assign(row.style,{display:'grid',gridTemplateColumns:'minmax(82px,auto) minmax(0,1fr) 36px',gap:'6px',alignItems:'center',minHeight:'35px',fontSize:'12px',fontWeight:'650',color:'#5d4650'});
    const name=bannerText('span',label);const range=document.createElement('input');
    range.type='range';range.min=String(min);range.max=String(max);range.step=String(step);range.setAttribute('aria-label',label);
    Object.assign(range.style,{width:'100%',height:'30px',minWidth:'0',padding:'0',margin:'0',accentColor:'#a44456',background:'transparent'});
    const value=bannerText('span','');value.style.textAlign='right';value.style.fontVariantNumeric='tabular-nums';
    row.append(name,range,value);controls.appendChild(row);return {range,value};
  };
  const zoomControl=slider('Масштаб',1,3,.05);
  const xControl=slider('Горизонталь',0,100,1);
  const yControl=slider('Вертикаль',0,100,1);
  const darknessControl=slider('Затемнение',0,80,1);
  const center=bannerButton('Сбросить кадр');Object.assign(center.style,{minHeight:'33px',fontSize:'12px',padding:'4px 8px'});
  controls.appendChild(center);
  const input=document.createElement('input');input.type='file';input.accept='image/jpeg,image/png,image/webp,image/gif,image/avif,image/bmp,image/heic,image/heif';input.hidden=true;
  const choose=bannerButton('Выбрать изображение',true);
  const reset=bannerButton('Стандартный фон');
  const filesRow=document.createElement('div');Object.assign(filesRow.style,{display:'grid',gridTemplateColumns:'repeat(2,minmax(0,1fr))',gap:'7px'});filesRow.append(choose,reset);
  const message=bannerText('div','');
  message.setAttribute('role','status');message.setAttribute('aria-live','polite');
  Object.assign(message.style,{fontSize:'12px',lineHeight:'1.25',minHeight:'15px',overflowWrap:'anywhere',color:'#68575b'});
  const actions=document.createElement('div');
  Object.assign(actions.style,{display:'grid',gridTemplateColumns:'repeat(2,minmax(0,1fr))',gap:'7px'});
  const cancel=bannerButton('Отмена');const save=bannerButton('Сохранить',true);
  actions.append(cancel,save);
  const footer=document.createElement('div');Object.assign(footer.style,{flex:'0 0 auto',padding:'8px 12px 10px',borderTop:'1px solid #d7c7be',background:'#f4efe6',boxShadow:'0 -5px 9px #3c283011',boxSizing:'border-box'});
  const allRow=document.createElement('label');Object.assign(allRow.style,{display:'flex',alignItems:'center',gap:'10px',minHeight:'44px',padding:'7px 10px',boxSizing:'border-box',border:'1px solid #d9c7be',borderRadius:'9px',background:'#eee2d9',color:'#47343d',cursor:'pointer',flexShrink:'0'});
  const allCheck=document.createElement('input');allCheck.type='checkbox';allCheck.setAttribute('aria-label','Украсить все профили');
  Object.assign(allCheck.style,{appearance:'auto',width:'21px',height:'21px',minWidth:'21px',padding:'0',margin:'0',accentColor:'#a44456',flexShrink:'0'});
  const allCopy=document.createElement('span');Object.assign(allCopy.style,{display:'flex',flexDirection:'column',gap:'2px',minWidth:'0'});
  const allTitle=bannerText('strong','Украсить все профили');allTitle.style.fontSize='13px';
  const allNote=bannerText('span','Только для вас, на этом устройстве.');Object.assign(allNote.style,{fontSize:'11px',color:'#79636a'});
  allCopy.append(allTitle,allNote);allRow.append(allCheck,allCopy);
  footer.appendChild(actions);content.append(nav,navNotice,note,tabs,preview,controls,input,filesRow,allRow,message);box.content.append(content,footer);
  renderScene();
  let observer: ResizeObserver | null=null;
  if(typeof ResizeObserver!=='undefined'){observer=new ResizeObserver(()=>{if(preview.clientWidth&&preview.clientWidth!==measuredWidth)fitScene();});observer.observe(content);observer.observe(preview);}

  let cropImage: HTMLImageElement | null=null;
  let drag: {id:number,startX:number,startY:number,x:number,y:number,overflowX:number,overflowY:number} | null=null;
  const refresh=()=>{
    cropImage=paintLocalBanner(preview,pending,mode==='profile');
    const hasPhoto=!!pending.data;
    
    preview.style.touchAction=hasPhoto?'none':'auto';preview.style.cursor=hasPhoto?(drag?'grabbing':'grab'):'default';preview.style.userSelect='none';
    controls.style.display=hasPhoto?'flex':'none';
    zoomControl.range.value=String(pending.zoom);zoomControl.value.textContent=pending.zoom.toFixed(2)+'×';
    xControl.range.value=String(pending.x);xControl.value.textContent=Math.round(pending.x)+'%';
    yControl.range.value=String(pending.y);yControl.value.textContent=Math.round(pending.y)+'%';
    darknessControl.range.value=String(pending.darkness);darknessControl.value.textContent=Math.round(pending.darkness)+'%';
    for(const item of [zoomControl,xControl,yControl,darknessControl])item.range.disabled=busy || !hasPhoto;
    center.disabled=busy || (pending.x===50&&pending.y===50&&pending.zoom===1);center.style.opacity=center.disabled?'.55':'1';
    save.disabled=busy || sameBanner(pending,previous);save.style.opacity=save.disabled?'.55':'1';
    reset.disabled=busy || !hasPhoto;reset.style.opacity=reset.disabled?'.55':'1';
    wallNav.disabled=colorNav.disabled=busy;choose.disabled=busy;choose.style.opacity=busy?'.55':'1';allCheck.checked=pending.allProfiles;allCheck.disabled=busy||!hasPhoto;allRow.style.opacity=allCheck.disabled?'.6':'1';
  };
  const switchAppearance=section=>{
    if(busy || !alive)return;
    if(!sameBanner(pending,previous)){navNotice.textContent='Сначала сохраните изменения баннера или отмените их.';navNotice.style.display='block';return;}
    alive=false;++sequence;box.destroy();bannerEditorOpen=false;
    openBafiaAppearance(App.element,options=>new Box(options),()=>editLocalBanner(id),prepareLocalBanner,section);
  };
  wallNav.onclick=()=>switchAppearance('wall');colorNav.onclick=()=>switchAppearance('colors');
  menuTab.onclick=()=>{drag=null;mode='menu';renderScene();refresh();};profileTab.onclick=()=>{drag=null;mode='profile';renderScene();refresh();};
  allCheck.onchange=()=>{pending=bannerConfig(pending.data,pending.x,pending.y,pending.zoom,allCheck.checked,pending.darkness);refresh();};
  zoomControl.range.oninput=()=>{pending=bannerConfig(pending.data,pending.x,pending.y,Number(zoomControl.range.value),pending.allProfiles,pending.darkness);refresh();};
  xControl.range.oninput=()=>{pending=bannerConfig(pending.data,Number(xControl.range.value),pending.y,pending.zoom,pending.allProfiles,pending.darkness);refresh();};
  yControl.range.oninput=()=>{pending=bannerConfig(pending.data,pending.x,Number(yControl.range.value),pending.zoom,pending.allProfiles,pending.darkness);refresh();};
  darknessControl.range.oninput=()=>{pending=bannerConfig(pending.data,pending.x,pending.y,pending.zoom,pending.allProfiles,Number(darknessControl.range.value));refresh();};
  center.onclick=()=>{pending=bannerConfig(pending.data,50,50,1,pending.allProfiles,pending.darkness);refresh();};
  preview.onpointerdown=event=>{
    if(busy || !pending.data || !cropImage || !cropImage.naturalWidth || !cropImage.naturalHeight || (event.pointerType==='mouse'&&event.button!==0))return;
    const rect=preview.getBoundingClientRect();
    if(!rect.width || !rect.height)return;
    const cover=Math.max(rect.width/cropImage.naturalWidth,rect.height/cropImage.naturalHeight);
    drag={id:event.pointerId,startX:event.clientX,startY:event.clientY,x:pending.x,y:pending.y,overflowX:Math.max(0,cropImage.naturalWidth*cover*pending.zoom-rect.width),overflowY:Math.max(0,cropImage.naturalHeight*cover*pending.zoom-rect.height)};
    event.preventDefault();try{preview.setPointerCapture(event.pointerId);}catch{}preview.style.cursor='grabbing';
  };
  preview.onpointermove=event=>{
    if(!drag || drag.id!==event.pointerId)return;
    event.preventDefault();
    const nx=drag.overflowX>1?drag.x-(event.clientX-drag.startX)*100/drag.overflowX:drag.x;
    const ny=drag.overflowY>1?drag.y-(event.clientY-drag.startY)*100/drag.overflowY:drag.y;
    pending=bannerConfig(pending.data,nx,ny,pending.zoom,pending.allProfiles,pending.darkness);refresh();
  };
  const stopDrag=(event: PointerEvent)=>{
    if(drag?.id!==event.pointerId)return;drag=null;preview.style.cursor=pending.data?'grab':'default';
    try{if(preview.hasPointerCapture(event.pointerId))preview.releasePointerCapture(event.pointerId);}catch{}
  };
  preview.onpointerup=stopDrag;preview.onpointercancel=stopDrag;preview.onlostpointercapture=stopDrag;
  choose.onclick=()=>{input.value='';input.click();};
  input.onchange=async()=>{
    const selected=input.files?.[0];if(!selected || !alive)return;
    const attempt=++sequence;busy=true;message.textContent='Обрабатываем изображение…';message.style.color='#68575b';refresh();
    try{
      const next=await prepareLocalBanner(selected);
      if(!alive || attempt!==sequence)return;
      pending=bannerConfig(next,50,50,1,pending.allProfiles,pending.darkness);message.textContent='Выберите кадр и сохраните.';
    }catch(error){
      if(!alive || attempt!==sequence)return;
      message.textContent=error instanceof Error?error.message:'Не удалось обработать файл.';
      message.style.color='#9d3145';
    }finally{if(alive && attempt===sequence){busy=false;refresh();}}
  };
  reset.onclick=()=>{++sequence;pending=bannerConfig();busy=false;message.textContent='Будет восстановлен стандартный фон.';message.style.color='#68575b';refresh();};
  cancel.onclick=()=>{alive=false;++sequence;box.close();};
  save.onclick=()=>{
    if(!alive || busy || id!==bannerAccountId() || sameBanner(pending,previous))return;
    try {
      if(validBanner(pending.data))localStorage.setItem(bannerStorageKey(id),JSON.stringify(pending));
      else localStorage.removeItem(bannerStorageKey(id));
    }catch{
      message.textContent='Не удалось сохранить фон. Возможно, хранилище браузера заполнено или недоступно.';message.style.color='#9d3145';return;
    }
    updateLocalBanner(id);alive=false;++sequence;box.close();
  };
  box.wait('destroy').then(()=>{alive=false;++sequence;observer?.disconnect();bannerEditorOpen=false;});
  refresh();
}

export function attachLocalBanner(target: HTMLElement, host: HTMLElement | null, accountId: unknown, foreign = false) {
  const id=String(accountId??'').trim();
  if(!id || id!==bannerAccountId())return;
  target.classList.add('bfb-banner');target.dataset.bafiaLocalBanner=id;target.dataset.bafiaBannerScope=foreign?'foreign':'own';
  const saved=readLocalBanner(id);paintLocalBanner(target,!foreign||saved.allProfiles?saved:bannerConfig());
  updateLocalBanner(id);
  if(!host)return;
  const existing=host.querySelector('.bfb-entry');
  if(existing instanceof HTMLElement){if(existing.dataset.bafiaBannerAccount===id)return;existing.remove();}
  host.querySelector('.bfd-wordmark')?.remove();
  host.classList.add('bfb-has-action');
  const entry=bannerButton('Оформление');
  entry.className='bfb-entry';entry.dataset.bafiaBannerAccount=id;entry.title='Оформление';entry.setAttribute('aria-label','Оформление');
  entry.innerHTML='<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="m4 16 4.5-5 4 4 3-3 5 5"/><circle cx="15.5" cy="8.5" r="1.4"/></svg><span>Оформление</span>';
  Object.assign(entry.style,{width:'auto',minHeight:'40px',padding:'5px 9px',fontSize:'12px',marginLeft:'auto',background:'#86262e',border:'1px solid #e88a8f',color:'#fff1e9',flexShrink:'0'});
  entry.onclick=()=>editLocalBanner(id);host.appendChild(entry);
}



// Only the most recently read public profile is kept in memory for a few seconds.
// Avoid rapid duplicate gup calls; no disk cache, automatic retries, or rate-limit bypass.
type ProfileRequestState = {busy: boolean, account: string, socket: any, until: number, last?: {target: string, at: number, data: any}};
const profileRequests = new WeakMap<object,ProfileRequestState>();
function profileRequestState(server:any, account:string):ProfileRequestState {
  let s=profileRequests.get(server);
  if(!s || s.account!==account || s.socket!==server.webSocket) {
    s={busy:false,account,socket:server.webSocket,until:0};
    profileRequests.set(server,s);
  }
  return s;
}
export async function readPlayerProfile(server:any, K:any, target:string, account:string, token:string, force=false, signal?:AbortSignal):Promise<{kind:string,data?:any}> {
  if(signal?.aborted || !target||!account||!token||!server?.webSocket||server.webSocket.readyState!==1) return {kind:'offline'};
  const s=profileRequestState(server,account);
  if(s.busy) return {kind:'busy'};
  if(!force && s.last?.target===target && Date.now()-s.last.at<5000) return {kind:'ok',data:s.last.data};
  if(Date.now()<s.until) return {kind:'cooldown'};
  s.busy=true;
  try {
    const data=await new Promise<any|null>(resolve=>{
      let done=false;let timer:any;let sub:any;
      const finish=(data:any|null)=>{if(done)return;done=true;clearTimeout(timer);sub?.remove();App.closeSignal.removeEventListener('abort',stop);signal?.removeEventListener('abort',stop);resolve(data);};
      const stop=()=>finish(null);
      App.closeSignal.addEventListener('abort',stop,{once:true});
      signal?.addEventListener('abort',stop,{once:true});
      sub=server.on('message',(packet:any)=>{
        if(packet?.[K.TYPE]!==K.USER_PROFILE)return;
        const ud=packet?.[K.USER_PROFILE],pud=ud?.[K.PROFILE_USER_DATA];
        if(!pud||typeof pud!=='object')return;
        const player=String(pud[K.PLAYER_OBJECT_ID]??''),object=String(pud[K.OBJECT_ID]??'');
        if(player!==target&&object!==target)return;
        finish(packet);
      });
      timer=setTimeout(()=>finish(null),7000);
      try{if(!server.send(K.GET_USER_PROFILE,{[K.USER_RECEIVER]:target,[K.USER_OBJECT_ID]:account,[K.TOKEN]:token}))finish(null);}catch{finish(null);}
    });
    if(profileRequests.get(server)!==s||server.webSocket!==s.socket)return{kind:'offline'};
    if(signal?.aborted)return{kind:'cancelled'};
    if(!data){s.until=Date.now()+2500;return{kind:'timeout'};}
    s.last={target,at:Date.now(),data};return{kind:'ok',data};
  }finally{s.busy=false;}
}

export default async function ProfileInfo(playerObjectId: string, force=false){
    const sourceScreen = App.screen;
    const profileServer = App.server;
    const profileAccount = String(App.user?.objectId ?? '');
    const result = await readPlayerProfile(profileServer,PacketDataKeys,String(playerObjectId??''),profileAccount,String(App.user?.token??''),force);
    if(!App.isAlive || App.screen !== sourceScreen || App.server !== profileServer || String(App.user?.objectId??'') !== profileAccount) return;
    if(result.kind==='busy') return;
    if(result.kind!=='ok') {
      void MessageBox(result.kind==='cooldown' ? 'Слишком много запросов профиля. Подождите немного.' : 'Профиль пока не загрузился. Попробуйте ещё раз через несколько секунд.');
      return;
    }
    let data = result.data;
  /*
    Do not calculate modal size from App.width / getZoom().

    On iPhone Safari those values can briefly disagree while the browser
    chrome/visual viewport is changing (a slow network/VPN simply makes
    that timing easier to hit). The old formula could therefore create a
    profile wider than the actual screen.

    Use the REAL CSS viewport and clamp the Box to it.
  */
  const widthCandidates = [
    window.innerWidth,
    document.documentElement?.clientWidth,
    window.visualViewport?.width
  ].filter(
    (value): value is number =>
      typeof value === 'number' &&
      Number.isFinite(value) &&
      value > 0
  );

  const heightCandidates = [
    window.innerHeight,
    document.documentElement?.clientHeight,
    window.visualViewport?.height
  ].filter(
    (value): value is number =>
      typeof value === 'number' &&
      Number.isFinite(value) &&
      value > 0
  );

  const viewportWidth =
    widthCandidates.length
      ? Math.min(...widthCandidates)
      : 390;

  const viewportHeight =
    heightCandidates.length
      ? Math.min(...heightCandidates)
      : 700;

  const profileBoxWidth =
    Math.max(
      300,
      Math.min(
        390,
        viewportWidth - 18
      )
    );

  const profileBoxHeight =
    Math.max(
      500,
      Math.min(
        720,
        viewportHeight - 22
      )
    );

  const box = new Box({
    title: 'ПРОФИЛЬ',
    width: profileBoxWidth,
    height: profileBoxHeight,
    canCloseAnywhere: true
  });

    let profileClosed=false;
    let stopInvitePresence=()=>{};
    const closedProfile=new Promise<void>(resolve=>box.once('destroy',()=>{
      profileClosed=true;
      try{stopInvitePresence();}catch(error){console.warn('Profile presence cleanup failed',error);}
      resolve();
    }));
    try {
  /*
    Second line of defence: even if a future Box implementation changes,
    the profile itself can never grow outside the visible browser area.
  */
  box.element.style.maxWidth =
    'min(calc(100% - 16px), calc(100vw - 16px))';

  box.element.style.maxHeight =
    'min(calc(100% - 18px), calc(100dvh - 18px))';

  box.element.style.boxSizing =
    'border-box';

  /*
    Visual shell only. Keep Box lifecycle/z-index behavior untouched so
    ConfirmBox, RoomPlayers, winrate and other dialogs can still open above it.
  */
  box.element.style.borderRadius = "14px";
  box.element.style.border = "1px solid #a62f38";
  box.element.style.overflow = 'hidden';
  box.element.style.boxShadow =
    "0 14px 36px rgba(28, 18, 18, .30)";

  box.content.style.overflowY = 'auto';
  box.content.style.overflowX = 'hidden';
  box.content.style.padding = "0 0 12px";
  box.content.style.boxSizing = 'border-box';
  box.content.style.setProperty(
    '-webkit-overflow-scrolling',
    'touch'
  );

  /*
    Keep the profile content opaque, but DO NOT force a giant z-index
    on the whole profile Box. New dialogs opened from the profile
    (room players, confirm boxes, winrate, etc.) must be able to appear
    above it in normal Box creation order.

    The Dashboard XP leak is fixed at its source in Dashboard.ts by
    isolating the XP track's own stacking context.
  */
  box.content.style.position = 'relative';
  box.content.style.background =
    "#eee8e3";
    const profileShell=box.element.firstElementChild;
    box.element.classList.add('bf-sheet');
    box.element.style.border='1px solid #554047';box.element.style.borderTopColor='#d04b52';box.element.style.borderRadius='14px';box.element.style.background='#272426';
    box.content.classList.add('bf-scroll');box.content.style.padding='0';box.content.style.margin='0';box.content.style.borderRadius='0';box.content.style.background='#f4efe6';
    if(profileShell instanceof HTMLElement){
      profileShell.style.background='#272426';profileShell.style.height='100%';profileShell.style.display='flex';profileShell.style.flexDirection='column';
      const titleD=profileShell.firstElementChild;
      if(titleD instanceof HTMLElement){titleD.removeAttribute('style');titleD.classList.add('bf-title');titleD.style.flexShrink='0';}
      const wrapD=box.content.parentElement;
      if(wrapD){wrapD.style.height='auto';wrapD.style.minHeight='0';wrapD.style.flex='1';box.content.style.height='100%';}
    }
    const profileVisualStyle=document.createElement('style');profileVisualStyle.textContent=`.bf-identity.bfb-custom:before,.bf-identity.bfb-custom:after{display:none}
.bf-sheet{--ink:#292328;--wine:#ae3047;--paper:#f4efe6;--line:#d9cfc2;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif;font-variant-numeric:tabular-nums;background:var(--paper)}
.bf-sheet .bf-title{height:35px;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:0 14px;box-sizing:border-box;color:#fff5ef;background:linear-gradient(105deg,#c73b44,#a92a34);border-bottom:1px solid #973039;font-weight:750;font-size:13px;letter-spacing:.12em}
.bf-title:before{content:'◆';color:#ffc7c6;font-size:12px}.bf-title:after{content:'BAFIA  /  ONLINE';color:#ffe0db;font-size:9px;font-weight:650;letter-spacing:.17em;margin-left:auto}
.bf-scroll{scrollbar-width:thin;scrollbar-color:#a6948d #f4efe6}.bf-scroll::-webkit-scrollbar{width:5px}.bf-scroll::-webkit-scrollbar-thumb{background:#ac9992;border-radius:6px}
.bf-page{width:100%;box-sizing:border-box;display:flex;flex-direction:column;align-items:stretch;gap:0;color:var(--ink);font:500 15px/1.35 -apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif}
.bf-identity{--bf-portrait-size:100px;position:relative;isolation:isolate;color:#fff8ee;background:linear-gradient(115deg,#2b262c 0%,#432933 52%,#772f3e 100%);padding:18px 16px 12px;box-sizing:border-box;display:grid;grid-template-columns:var(--bf-portrait-size) minmax(0,1fr);gap:11px 14px;align-items:center}
.bf-identity:before,.bf-identity:after{content:'';pointer-events:none;position:absolute;z-index:-1}
.bf-identity:before{right:10px;top:3px;border:1px solid #f4b7a82c;width:90px;height:90px;border-radius:50%}
.bf-identity:after{right:0;bottom:0;width:61%;height:75%;opacity:.4;background:#261d28;clip-path:polygon(0 100%,0 73%,7% 73%,7% 60%,13% 60%,13% 67%,19% 67%,19% 42%,23% 42%,23% 36%,26% 36%,26% 42%,30% 42%,30% 78%,36% 78%,36% 57%,43% 57%,43% 47%,48% 47%,48% 72%,54% 72%,54% 53%,59% 53%,59% 28%,61% 28%,61% 15%,63% 28%,68% 28%,68% 66%,75% 66%,75% 43%,82% 43%,82% 64%,87% 64%,87% 37%,94% 37%,94% 55%,100% 55%,100% 100%)}
.bf-portrait{width:var(--bf-portrait-size);height:var(--bf-portrait-size);position:relative;align-self:center;border-radius:50%;outline:1px solid #ddaa98;outline-offset:3px;background:#31282a}.bf-portrait>img{box-sizing:border-box}
@media(max-width:350px){.bf-sheet .bf-identity{--bf-portrait-size:94px}}
@media(min-width:650px){.bf-sheet .bf-identity{--bf-portrait-size:108px}}
.bf-bio{min-width:0;display:flex;align-items:flex-start;flex-direction:column;gap:3px}
.bf-identity.bfb-custom .bf-bio{text-shadow:0 1px 3px #170e17,0 0 5px #170e17b0}
.bf-name{display:flex;align-items:center;flex-wrap:wrap;gap:4px;max-width:100%}.bf-name h4{letter-spacing:-.02em}.bf-line{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:13px;color:#e4d1ca}.bf-sex{display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;flex:none;line-height:1;color:#a9d7ff}.bf-sex.bf-female{color:#f3bdc3}.bf-sex svg{display:block;width:16px;height:16px}.bf-presence{font-size:13px}
.bf-rank{display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:5px 8px;grid-column:1/-1;padding-top:10px;border-top:1px solid #fff2}.bf-rank img{width:19px}.bf-level{font-size:13px;font-weight:650}.bf-xp{font:600 11px/1.2 ui-monospace,monospace;color:#f1d5cc;letter-spacing:.02em}.bf-rank progress{appearance:none;-webkit-appearance:none;grid-column:1/-1;width:100%;height:4px;border:0;border-radius:8px;overflow:hidden;background:#ffffff24}.bf-rank progress::-webkit-progress-bar{background:#ffffff24}.bf-rank progress::-webkit-progress-value{background:#fb8e77;border-radius:8px}.bf-rank progress::-moz-progress-bar{background:#fb8e77}
.bf-wallet{grid-column:1/-1;display:flex;flex-wrap:wrap;align-items:center;gap:4px 15px;font-size:14px;color:#f8eae0}.bf-balance{display:flex;align-items:center;gap:5px;min-width:0;font-weight:650}.bf-balance small{order:-1;color:#e8c5ba;font-size:11px;font-weight:500}.bf-balance>span{max-width:100%;overflow-wrap:anywhere}.bf-wallet .bf-currency{width:14px;height:14px;font-size:8px;border-width:1px}
.bf-actionbar{display:flex;justify-content:flex-start;gap:7px;flex-wrap:wrap;padding:10px 14px 0}.bf-actionbar:empty{display:none}
.bf-page>h4.bf-section{display:flex;align-items:center;gap:8px;margin:16px 14px 8px;padding:0;width:auto;font-size:18px;letter-spacing:-.035em;color:#32262a;line-height:1.1;font-weight:750}.bf-section:before{content:'';width:4px;height:15px;background:#b33b4e;border-radius:1px}
.bf-stats,.bf-roles{margin:0 14px;min-width:0}.bf-summary{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:12px 0 14px;border-bottom:1px solid var(--line)}
.bf-dial{--fill:0%;width:69px;height:69px;flex:none;box-sizing:border-box;padding:5px;border-radius:50%;background:conic-gradient(from -90deg,#aa3548 var(--fill),#ddd1c3 0);display:grid;place-items:center}.bf-dial>span{width:100%;height:100%;border-radius:50%;background:var(--paper);display:grid;place-items:center;font-size:15px;font-weight:800;letter-spacing:-.055em;color:#912c40}.bf-record{min-width:0;flex:1}.bf-lead{font-size:24px;font-weight:800;color:var(--ink);line-height:1.07;letter-spacing:-.035em;overflow-wrap:anywhere}.bf-lead small{font-size:14px;color:#58494a;font-weight:600;letter-spacing:0}.bf-caption{font-size:13px;color:#66575a;line-height:1.4}.bf-stats button{cursor:pointer}
.bf-sides{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px;padding:11px 0}.bf-side{min-width:0;border-radius:8px;background:#eae3d9;padding:9px 10px;box-sizing:border-box}.bf-side:first-child{background:#efdedc}.bf-side b{display:block;font-size:14px;color:#352a2c}.bf-side:first-child b{color:#8e2f42}.bf-side hr{border:0;height:3px;margin:7px 0;background:linear-gradient(to right,var(--side) var(--part),#d9cec3 0);border-radius:4px}.bf-side strong{color:#332b2b;font-size:17px}.bf-side span{display:block;font-size:12px;line-height:1.4;color:#635456}.bf-side span small{font:inherit}.bf-ratio{display:flex;justify-content:space-between;align-items:center;font-size:12px;color:#655657;border-top:1px solid var(--line);padding-top:7px}.bf-ratio strong{font-size:15px;color:#33272a}
.bf-roles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:7px 5px;padding:3px 0 13px}.bf-role{min-width:0;margin:0;display:flex;flex-direction:column;align-items:center;gap:3px;color:#45363b;text-align:center}.bf-role img{display:block;width:35px;height:47px;max-width:100%;object-fit:contain}.bf-role figcaption{display:flex;align-items:center;flex-direction:column;gap:1px;max-width:100%;font-size:14px;font-weight:750;line-height:1.12;font-variant-numeric:tabular-nums}.bf-role small{max-width:100%;overflow-wrap:anywhere;font-size:10px;line-height:1.2;font-weight:550;color:#66565a}
.bf-sheet button:focus-visible,.bf-sheet img[tabindex]:focus-visible{outline:2px solid #bb4a59;outline-offset:2px}

.bf-room-card{display:flex;flex-direction:column;gap:9px;margin:0 14px;width:auto;min-width:0;max-width:calc(100% - 28px);box-sizing:border-box;padding:11px;border:1px solid #d4c4b6;border-left:3px solid #a74756;border-radius:10px;background:linear-gradient(120deg,#f3e8dd,#e8ddd1);color:#45353a;cursor:pointer;touch-action:manipulation}
.bf-room-card .bf-room-title{display:flex;align-items:flex-start;gap:7px;min-width:0;width:100%;font-size:16px;font-weight:750;line-height:1.25}
.bf-room-card .bf-room-title>span{min-width:0;max-width:100%;overflow-wrap:anywhere;white-space:normal}
.bf-room-card .bf-room-title>img{margin:0;width:22px;height:22px;flex:0 0 22px;object-fit:contain}
.bf-room-card .bf-room-roles{display:flex;flex-wrap:wrap;gap:3px;min-width:0;max-width:100%;align-items:center}
.bf-room-card .bf-room-roles:empty{display:none}
.bf-room-card .bf-room-roles img{width:22px;height:30px;flex:none;object-fit:contain}
.bf-room-footer{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:6px;min-width:0;border-top:1px solid #cdbcaf;padding-top:8px}
.bf-room-card .bf-room-status{display:inline-flex;align-items:center;flex:none;max-width:100%;border-radius:6px;background:#e1d0c5;padding:5px 7px;white-space:normal;overflow-wrap:anywhere;font-size:12px;font-weight:700;color:#9b3646}
.bf-room-card.bf-room-open .bf-room-status{background:#d8e1d4;color:#376a49}
.bf-room-card .bf-room-players{display:flex;align-items:center;justify-content:center;gap:4px;min-height:44px;min-width:0;max-width:100%;margin-left:auto;box-sizing:border-box;padding:7px 9px;border-radius:7px;border:1px solid #9d7b73;background:#534047;color:#fff0e5;font-size:13px;line-height:1.2;font-weight:650;white-space:normal;overflow-wrap:anywhere;cursor:pointer}
.bf-room-players>span{min-width:0;overflow-wrap:anywhere}
.bf-room-players>img{flex:none}
.bf-room-notice{max-width:calc(100% - 28px);align-self:center}
.bf-sheet .bf-identity{padding:27px 16px 0;grid-template-columns:var(--bf-portrait-size) minmax(0,1fr);grid-template-rows:minmax(59px,auto) minmax(41px,auto) auto;gap:0 17px}
.bf-sheet .bf-portrait{grid-area:1/1/3/2;align-self:start;outline:0;box-shadow:0 0 0 2px #291c24,0 0 0 3.5px #ffcfaa,0 4px 16px #10061466}
.bf-sheet .bf-portrait:has(>img[data-bafia-photo-border]){outline:0;box-shadow:0 4px 16px #10061466}
.bf-sheet .bf-bio{grid-area:1/2;align-self:start;padding-top:6px;gap:3px}
.bf-sheet .bf-bio,.bf-sheet .bf-rank{filter:drop-shadow(0 1px 1.5px #110a13) drop-shadow(0 0 4px #170e17a8)}
.bf-sheet .bf-line{color:#ffeadb;gap:6px}
.bf-sheet .bf-rank{grid-area:2/2;align-self:end;margin-bottom:3px;padding:0;border:none;grid-template-columns:16px auto minmax(0,1fr);gap:10px 4px}
.bf-sheet .bf-rank img{width:16px;height:16px;object-fit:contain}
.bf-sheet .bf-rank.bafia-star-rank img{transform:scale(1.0625)}
.bf-sheet .bf-xp{font-family:inherit;color:#f9e6df;letter-spacing:0;font-weight:700;text-align:right}
.bf-sheet .bf-rank progress::-webkit-progress-bar{background:#ffede63d}
.bf-sheet .bf-rank progress::-webkit-progress-value{background:linear-gradient(90deg,#e84963,#ffb278)}
.bf-sheet .bf-wallet{margin-top:13px;grid-area:3/1/4/-1;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));align-items:center;min-height:46px;margin-inline:-16px;padding-inline:16px;border-top:1px solid #fccebc40;border-radius:0;background:rgba(23,14,23,.28);gap:0}
.bf-sheet .bf-balance{position:relative;display:grid;grid-template-columns:20px minmax(0,max-content);gap:2px 7px;justify-content:start;align-items:center;padding:0 6px;line-height:1.1;font-size:13px;font-weight:730}
.bf-sheet .bf-balance>span:first-child{grid-row:1/3;display:flex}
.bf-sheet .bf-balance svg{width:20px;height:20px;display:block}
.bf-sheet .bf-balance>small{order:initial;grid-column:2;color:#ecdcd9;font-size:10px;font-weight:400;text-align:left}
.bf-sheet .bf-balance+.bf-balance:before{content:'';position:absolute;left:0;width:1px;height:21px;background:#fccebc30}
.bf-sheet .bf-rank{min-width:0}
.bf-sheet .bf-xp{min-width:0;overflow-wrap:anywhere;white-space:normal}
.bf-sheet .bf-bio{filter:none;text-shadow:0 1px 2px #110a13,0 0 4px #170e17a8}
.bf-sheet .bf-name{min-width:0;overflow-wrap:anywhere}
.bf-sheet .bf-balance>span:nth-child(2){text-align:left;min-width:0;overflow-wrap:anywhere}
.bf-sheet .bf-balance>span:first-child{min-width:0}
@media(max-width:350px){.bf-sheet .bf-identity{padding:21px 12px 0;gap:0 10px}.bf-sheet .bf-rank{grid-template-columns:14px minmax(0,1fr);row-gap:4px}.bf-sheet .bf-rank .bf-xp{grid-column:1/-1;text-align:left}.bf-sheet .bf-wallet{margin-top:10px;margin-inline:-12px;padding-inline:12px}.bf-sheet .bf-balance{grid-template-columns:16px minmax(0,max-content);gap:2px 4px;padding:0 2px;font-size:12px}.bf-sheet .bf-balance svg{width:16px;height:16px}.bf-sheet .bf-balance>small{font-size:10px}}
[data-bafia-button-theme="1"] .bf-sheet .bf-rank progress::-webkit-progress-value{background:var(--bafia-button-border,#fb8e77)!important}
[data-bafia-button-theme="1"] .bf-sheet .bf-rank progress::-moz-progress-bar{background:var(--bafia-button-border,#fb8e77)!important}

`;box.element.appendChild(profileVisualStyle);


  const ud = data[PacketDataKeys.USER_PROFILE];
  const room = ud[PacketDataKeys.ROOM];
  const pud = ud[PacketDataKeys.PROFILE_USER_DATA];
  const profile = {
    isOnline: pud[PacketDataKeys.IS_ONLINE],
    experience: pud[PacketDataKeys.EXPERIENCE],
    level: pud[PacketDataKeys.LEVEL],
    matchMakingScore: pud[PacketDataKeys.MATCH_MAKING_SCORE],
    nextLevelExperience: pud[PacketDataKeys.NEXT_LEVEL_EXPERIENCE],
    prevLevelExperience: pud[PacketDataKeys.PREVIOUS_LEVEL_EXPERIENCE],
    objectId: pud[PacketDataKeys.OBJECT_ID],
    playerObjectId: pud[PacketDataKeys.PLAYER_OBJECT_ID],
    photo: pud[PacketDataKeys.PHOTO],
    roleStats: pud[PacketDataKeys.PLAYER_ROLE_STATISTICS] ?? {},
    sex: pud[PacketDataKeys.SEX],
    playedGames: pud[PacketDataKeys.PLAYED_GAMES],
    serverLanguage: pud[PacketDataKeys.SERVER_LANGUAGE],
    status: pud[PacketDataKeys.STATUS],
    updated: pud[PacketDataKeys.UPDATED],
    username: pud[PacketDataKeys.USERNAME],
    vip: pud[PacketDataKeys.VIP],

    decorations:
      findDecorationsInProfilePacket(ud) ??
      {},

    winsAsMafia: pud[PacketDataKeys.WINS_AS_MAFIA],
    winsAsPeaceful: pud[PacketDataKeys.WINS_AS_PEACEFUL],

    sliver: ud[PacketDataKeys.USER_ACCOUNT_COINS]?.[PacketDataKeys.SILVER_COINS],
    gold: ud[PacketDataKeys.USER_ACCOUNT_COINS]?.[PacketDataKeys.GOLD_COINS],

    friend: ud[PacketDataKeys.FRIENDSHIP],
    friendFlag: ud[PacketDataKeys.FRIENDSHIP_FLAG]
  }

  const isMe =
    profile.playerObjectId ==
    App.user.playerObjectId;

  /*
    USER_PROFILE does not always expose dcrs in the same place as Ratings.
    For our own profile the reliable source is the active Backpack:
      bpg -> bp.bads
  */
  if(
    isMe &&
    (
      !profile.decorations ||
      Object.keys(
        profile.decorations
      ).length === 0
    )
  ) {
    try {
      App.server.send(
        PacketDataKeys.BACKPACK_GET,
        {
          [PacketDataKeys.USER_OBJECT_ID]:
            App.user.objectId,

          [PacketDataKeys.TOKEN]:
            App.user.token
        }
      );

      const backpackPacket =
        await App.server.awaitPacket(
          PacketDataKeys.BACKPACK_GET, 4000
        );

      profile.decorations =
        decorationsFromActiveBackpack(
          backpackPacket?.bp?.bads ?? []
        );
    } catch(error) {
      console.warn(
        'Profile decorations fallback error:',
        error
      );
    }
  }

  if(profileClosed) return;
  const div = createElement('div', {
    css: {
      width: '100%',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      overflow: 'visible',
      padding: "10px 10px 4px",
      boxSizing: 'border-box',
      color: "#2b2523",
      fontSize: '14px'
    }
  });

  const rankEl = createElement('div', {
    css: {
      display: 'flex',
      width: '100%',
      minHeight: "40px",
      padding: "0 0 10px",
      alignItems: 'center',
      gap: "6px",
      color: "#2b2523",
      background: "transparent",
      border: "0",
      borderRadius: "0",
      boxSizing: 'border-box',
      boxShadow: "none"
    },
    appendTo: div
  });
  const rankImg = createElement('img', {
    width: 25,
    appendTo: rankEl,
  });
  rankImg.style.flexShrink = '0';
  rankEl.classList.toggle('bafia-star-rank',Number(profile.level)>=9);
  getTexture(`rank/rank${Math.round(profile.level / 2)}_36.png`).then(e => rankImg.src = e);
  const rankLvl = createElement('span', {
    text: profile.level + '',
    appendTo: rankEl
  });
  rankLvl.style.fontSize = "18px";
  rankLvl.style.fontWeight = "750";
  rankLvl.style.flexShrink = '0';
    rankEl.style.borderBottom = "1px solid #e6ddd7";
  const rankProgress = createElement('progress', {
    css: {
      flex: '1 1 auto',
      minWidth: "30px",
      height: "8px",
      margin: "0 1px"
    },
    value: '0',
    appendTo: rankEl
  });
  rankProgress.style.accentColor = '#d93d47';
    rankProgress.classList.add("bafia-profile-progress");
  rankProgress.max = profile.nextLevelExperience;
  rankProgress.value = profile.experience;
  const rankLvl2 = createElement('span', {
    appendTo: rankEl,
    text: `${profile.experience}/${profile.nextLevelExperience}`
  });
  rankLvl2.style.fontSize = "13px";
  rankLvl2.style.fontWeight = "600";
  rankLvl2.style.whiteSpace = 'nowrap';
  rankLvl2.style.flexShrink = '0';

  const hero = createElement('div', {
    css: {
      width: '100%',
      display: 'grid',
      gridTemplateColumns: "minmax(0, 1fr) minmax(80px, 112px) minmax(0, 1fr)",
      alignItems: 'center',
      gap: "9px",
      marginTop: "12px",
      color: "#2b2523"
    },
    appendTo: div
  });

  const heroLeft = createElement('div', {
    css: {
      minWidth: "0",
      width: "100%",
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      gap: "7px"
    },
    appendTo: hero
  });

  const sexBadge = createElement('div', {
    text: profile.sex == Sex.WOMEN ? '♀' : '♂',
    css: {
      width: "100%",
      minWidth: "0",
      height: "34px",
      padding: "0",
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: "transparent",
      borderRadius: "0",
      fontSize: "26px",
      fontWeight: 'bold',
      color: profile.sex == Sex.WOMEN ? '#d85b85' : '#2782c7',
      boxSizing: 'border-box'
    },
    appendTo: heroLeft
  });

  const ratingBadge = createElement('div', {
    css: {
      width: "100%",
      maxWidth: "96px",
      minHeight: "34px",
      flexWrap: "wrap",
      minWidth: "0",
      height: "auto",
      padding: "5px 3px",
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: "5px",
      background: "#f4eeea",
      borderRadius: "8px",
      fontSize: "16px",
      fontWeight: "700",
      boxSizing: 'border-box'
    },
    appendTo: heroLeft
  });

  const ratingIcon = document.createElement('span');
  ratingIcon.textContent = '🏆';
  ratingIcon.style.fontSize = "19px";
  ratingBadge.appendChild(ratingIcon);

  const ratingValue = document.createElement('span');
  ratingValue.textContent = `${Number(profile.matchMakingScore) || 0}`;
  ratingBadge.appendChild(ratingValue);

  const avatarWrap = createElement('div', {
    css: {
      aspectRatio: "1 / 1",
      position: 'relative',
      width: "100%",
      height: "auto",
      justifySelf: 'center'
    },
    appendTo: hero
  });

  const avatar = createElement('img', {
    css: {
      width: "100%",
      height: "100%",
      objectFit: 'cover',
      borderRadius: '100%',
      cursor: 'pointer',
      display: 'block'
    },
    appendTo: avatarWrap
  });

  const avatarIdentity =
    String(
      profile.playerObjectId ??
      profile.objectId ??
      ""
    );

  avatar.dataset.bafiaAvatarPhoto = String(pud[PacketDataKeys.PHOTO] ?? pud.photo ?? '').trim();
  avatar.dataset.bafiaAvatarId =
    avatarIdentity;

  /* 8 = PhotoBorder */
  applyPhotoBorder(
    avatar,
    profile.decorations,
    5
  );

  /*
    An explicitly opened profile gets a PRIORITY avatar request.
    It bypasses the leaderboard queue instead of waiting behind it.
    Resources.ts also pushes the loaded result into every duplicate
    avatar for this player that is still visible behind the dialog.
  */
  getDefaultAvatar()
    .then(src => {
      if(!avatar.src)
        avatar.src = src;
    })
    .catch(() => {});

  getAvatarImg(
    pud,
    { priority: true }
  )
    .then(src => {
      if(src)
        avatar.src = src;
    })
    .catch(() => {});

  avatar.onmousedown = e => e.preventDefault();

  const onlineBadge = createElement('div', {
    css: {
      width: "16px",
      height: "16px",
      boxSizing: 'border-box',
      background: profile.isOnline ? '#6ed525' : '#777',
      border: '2px solid white',
      borderRadius: '50%',
      position: 'absolute',
      left: "3px",
      top: "3px"
    },
    appendTo: avatarWrap
  });

  // Keep the viewer above the profile and tear it down if the profile closes.
  let closeProfilePhoto:(()=>void)|null=null;
  avatar.setAttribute('aria-label','Открыть фото профиля');
  avatar.setAttribute('role','button');avatar.tabIndex=0;
  avatar.onclick=()=>{
    if(closeProfilePhoto)return;
    const displayName=isMe&&App.settings.data.hideUsername?'Ваше фото':String(profile.username||'');
    closeProfilePhoto=openProfilePhotoViewer(avatar,avatarIdentity,displayName,App.element,()=>{closeProfilePhoto=null;});
  };
  avatar.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();avatar.click();}};
  box.on('destroy',()=>closeProfilePhoto?.());


  const heroRight = createElement('div', {
    css: {
      minWidth: "0",
      width: "100%",
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      gap: "7px"
    },
    appendTo: hero
  });

  function createCoinBadge(
    amount: number,
    type: 'silver' | 'gold'
  ) {
    const badge = document.createElement('div');

    badge.style.minWidth = "0";
    badge.style.height = "auto";
    badge.style.padding = "5px 3px";
    badge.style.display = 'flex';
    badge.style.alignItems = 'center';
    badge.style.justifyContent = 'center';
    badge.style.gap = "5px";
    badge.style.background = "#f4eeea";
    badge.style.border = "0";
    badge.style.borderRadius = "8px";
    badge.style.fontSize = "16px";
    badge.style.fontWeight = "700";
    badge.style.boxSizing = 'border-box';
    badge.style.boxShadow = "none";
    badge.style.width = "100%";
    badge.style.maxWidth = "96px";
    badge.style.minHeight = "34px";
    badge.style.flexWrap = "wrap";
    badge.style.fontVariantNumeric = "tabular-nums";

    const value = document.createElement('span');
    value.textContent = amount==null ? "—" : `${Number(amount) || 0}`;
    value.style.minWidth = "0";
    value.style.overflowWrap = "anywhere";
    value.style.textAlign = "center";

    const coin = document.createElement('span');

    coin.style.width = "20px";
    coin.style.height = "20px";
    coin.style.borderRadius = '50%';
    coin.style.display = 'inline-flex';
    coin.style.alignItems = 'center';
    coin.style.justifyContent = 'center';
    coin.style.boxSizing = 'border-box';

    if(type === 'silver') {
      coin.style.background = '#cbd5df';
      coin.style.border = '2px solid #71869d';
      coin.style.boxShadow = 'inset 0 0 0 3px #e8edf2';
      coin.textContent = '♙';
      coin.style.color = '#71869d';
      coin.style.fontSize = '15px';
    } else {
      coin.style.background = '#ffd22e';
      coin.style.border = '2px solid #c58b00';
      coin.style.boxShadow = 'inset 0 0 0 3px #ffe878';
      coin.textContent = '★';
      coin.style.color = '#b67600';
      coin.style.fontSize = '13px';
    }

    badge.appendChild(value);
    badge.appendChild(coin);

    return badge;
  }

  heroRight.appendChild(
    createCoinBadge(profile.sliver, 'silver')
  );

  heroRight.appendChild(
    createCoinBadge(profile.gold, 'gold')
  );

  function addH(text: string, userSelect = false){
    const h = document.createElement('h4');
    if(userSelect) h.style.userSelect = 'text';
    h.style.width = "100%";
    h.style.boxSizing = 'border-box';
    h.style.color = "#59443e";
    h.style.margin = "18px 0 8px";
    h.style.padding = "0 3px";
    h.style.textAlign = "left";
    h.style.fontSize = "16px";
    h.style.fontWeight = "750";
    h.style.lineHeight = "1.25";
    h.textContent = text;
    h.removeAttribute('style');h.className='bf-section';if(userSelect)h.style.userSelect='text';
    div.appendChild(h);
    return h;
  }

  /*
    Username decorations:
      0 animation
      1 background
      2 shadow
      3 text

    VIP stays OUTSIDE profileNameWrap so the animation width
    depends only on the nickname.
  */
  const profileNameRow =
    document.createElement('div');

  profileNameRow.style.display =
    'inline-flex';

  profileNameRow.style.alignItems =
    'center';

  profileNameRow.style.justifyContent =
    'center';

  profileNameRow.style.gap =
    '7px';

  profileNameRow.style.margin =
    "10px 0 0";

  profileNameRow.style.width =
    "100%";

  profileNameRow.style.maxWidth =
    "100%";

  profileNameRow.style.minWidth =
    '0';

  profileNameRow.style.alignSelf =
    'center';
    profileNameRow.style.flexWrap = "wrap";

  const profileNameWrap =
    document.createElement('div');

  profileNameWrap.style.maxWidth =
    'calc(100% - 34px)';

  const profileName =
    document.createElement('h4');

  profileName.textContent =
    profile.username;
  if (isMe && App.settings.data.hideUsername) profileName.style.filter = "blur(5px)";

  profileName.style.color = 'black';
  profileName.style.margin = '0';
  profileName.style.fontSize = "21px";
  profileName.style.fontWeight = "750";
  profileName.style.lineHeight = "1.2";
  profileName.style.whiteSpace = "normal";
    profileName.style.overflowWrap = "anywhere";
    profileName.style.textAlign = "center";
  profileName.style.userSelect = 'text';

  profileNameWrap.appendChild(
    profileName
  );

  profileNameRow.appendChild(
    profileNameWrap
  );

  div.appendChild(
    profileNameRow
  );

  renderUsernameDecorations(
    profileNameWrap,
    profileName,
    profile.decorations,
    {
      backgroundPadding: '2px 8px',
      animationPadding: '2px 16px',
      animationMinHeight: '32px',

      /*
        Official profile screenshot: the animated username pill is
        roughly 1.17x the avatar diameter even for a short nickname.
        Our profile avatar is 112px, so ~132px reproduces that geometry.
        Longer nicknames can still grow naturally beyond this minimum.
      */
      animationMinWidth: '132px',

      borderRadius: '8px'
    }
  );

  applyNeutralAnimationContrast(profileNameWrap, profile.decorations);

  /*
    Avoid chained ?? here: VS Code/TS can mark it as an error when
    profile.vip is inferred as non-nullable. Build the value explicitly.
  */
  let vipVariant = '';

  const profileVip =
    profile.vip;

  if(
    profileVip !== undefined &&
    profileVip !== null &&
    String(profileVip).trim() !== '' &&
    String(profileVip).trim() !== '0'
  ) {
    vipVariant =
      String(profileVip).trim();
  } else if(isMe) {
    const ownVip =
      (App.user as any)[
        PacketDataKeys.VIP
      ];

    if(
      ownVip !== undefined &&
      ownVip !== null
    ) {
      vipVariant =
        String(ownVip).trim();
    }
  }

  if(
    vipVariant &&
    vipVariant !== '0'
  ) {
    const vipBadge =
      document.createElement('span');

    vipBadge.textContent =
      vipVariant === '1'
        ? '👑'
        : vipVariant;

    vipBadge.style.display =
      'inline-flex';

    vipBadge.style.alignItems =
      'center';

    vipBadge.style.justifyContent =
      'center';

    vipBadge.style.flexShrink =
      '0';

    vipBadge.style.fontSize =
      '22px';

    vipBadge.style.lineHeight =
      '1';

    profileNameRow.appendChild(
      vipBadge
    );
  }

  const btns = document.createElement('div');
  btns.style.width = '100%';
  btns.style.display = 'flex';
  btns.style.flexWrap = 'wrap';
  btns.style.justifyContent = 'center';
  btns.style.gap = "7px";
  btns.style.marginTop = "0";
  div.appendChild(btns);

  function addButton(
    text: string,
    callback?: (
      this: GlobalEventHandlers,
      ev: PointerEvent
    ) => any
  ){
    const e = document.createElement('button');

    e.style.minHeight = "42px";
    e.style.padding = "8px 11px";
    e.style.border = "1px solid #ac2f38";
    e.style.borderRadius = "8px";
    e.classList.add("bfa-primary");
    e.style.background = "#c63b45";
    e.style.color = 'white';
    e.style.fontSize = '15px';
    e.style.fontWeight = "700";
    e.style.boxShadow = "none";
    e.style.touchAction = 'manipulation';

    e.textContent = text;

    if(callback) {
      e.onclick = callback;
    } else {
      e.disabled = true;
      e.style.opacity = '.55';
    }

    btns.appendChild(e);
    

    return e;
  }

  /*
    Group all identity controls into one clear surface. Elements are moved,
    not recreated, so every existing click handler and server flow survives.
  */
  const identityCard = document.createElement('section');

  identityCard.style.width = "100%";
  identityCard.style.padding = "10px 10px 13px";
  identityCard.style.boxSizing = 'border-box';
  identityCard.style.display = 'flex';
  identityCard.style.flexDirection = 'column';
  identityCard.style.alignItems = 'center';
  identityCard.style.background =
    "#fffdfb";
  identityCard.style.border =
    "1px solid #ddd1c9";
  identityCard.style.borderRadius = "12px";
  identityCard.style.boxShadow =
    "none";

  div.insertBefore(identityCard, rankEl);

  identityCard.appendChild(rankEl);
  identityCard.appendChild(hero);
  identityCard.appendChild(profileNameRow);
  identityCard.appendChild(btns);
    // Reuse the live portrait, decorated nickname, wallet and invitation actions.
    const resetD = (node: HTMLElement, cls: string) => { node.removeAttribute('style'); node.classList.add(cls); return node; };
    const labelD = (cls: string, text: string) => { const n=document.createElement('span'); n.className=cls; n.textContent=text; return n; };
    resetD(div,'bf-page');
    resetD(identityCard,'bf-identity');
    resetD(avatarWrap,'bf-portrait');
    resetD(profileNameRow,'bf-name');
    profileNameWrap.style.maxWidth='100%';
    if(profileNameWrap.style.minWidth)profileNameRow.style.width='100%';
    profileNameWrap.style.minWidth=profileNameWrap.style.minWidth?'min(132px, 100%)':'0';
    profileName.style.fontSize='26px'; profileName.style.lineHeight='1.1'; profileName.style.textAlign='left';
    if (!profile.decorations?.['3']?.['1'] && !profile.decorations?.['1']?.['1'] && !profile.decorations?.['0']?.['2']) profileName.style.color='#fff8ed';
    const bio=document.createElement('div'); bio.className='bf-bio';
    const statusLine=document.createElement('div'); statusLine.className='bf-line';
    const femaleD=sexBadge.textContent==='♀';
    resetD(sexBadge,'bf-sex');
    if(femaleD)sexBadge.classList.add('bf-female');
    sexBadge.setAttribute('role','img');sexBadge.setAttribute('aria-label',femaleD?'Женский пол':'Мужской пол');sexBadge.title=femaleD?'Женский пол':'Мужской пол';
    sexBadge.innerHTML='<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(femaleD?'<circle cx="10" cy="7" r="4.4"/><path d="M10 11.5v6.5M6.7 15h6.6"/>':'<circle cx="8" cy="12" r="4.5"/><path d="M11.2 8.8 17 3m-5 0h5v5"/>')+'</svg>';
    statusLine.append(labelD('bf-presence', profile.isOnline?'В сети':'Не в сети'),sexBadge);
    bio.append(profileNameRow,statusLine);
    onlineBadge.style.left='auto'; onlineBadge.style.right='1px'; onlineBadge.style.top='auto'; onlineBadge.style.bottom='2px';onlineBadge.style.borderColor='#30272d';
    resetD(rankEl,'bf-rank');resetD(rankImg,'bf-rank-icon');resetD(rankLvl,'bf-level');resetD(rankLvl2,'bf-xp');resetD(rankProgress,'bf-progress');rankProgress.classList.remove('bafia-profile-progress');
    rankLvl.textContent='Уровень '+profile.level;
    rankLvl2.textContent=String(profile.experience)+' / '+String(profile.nextLevelExperience);
    rankEl.append(rankImg,rankLvl,rankLvl2,rankProgress);
    const wallet=document.createElement('div');wallet.className='bf-wallet';
    resetD(ratingBadge,'bf-balance');ratingBadge.title='Рейтинг';
    ratingBadge.replaceChildren(profileWalletIcon(0),ratingValue,labelD('','Рейтинг'));
    const ratingLabel=document.createElement('small');ratingLabel.textContent='Рейтинг';ratingBadge.lastElementChild?.replaceWith(ratingLabel);
    wallet.appendChild(ratingBadge);
    for(const [i,b] of Array.from(heroRight.children).entries()){
      if(!(b instanceof HTMLElement)) continue;
      resetD(b,'bf-balance');b.title=i===0?'Серебро':'Золото';
      const value=b.firstElementChild;
      const label=document.createElement('small');label.textContent=b.title;
      if(value instanceof HTMLElement){value.style.textAlign="left";b.replaceChildren(profileWalletIcon(i+1),value,label);}
      wallet.appendChild(b);
    }
    resetD(btns,'bf-actionbar');
    identityCard.replaceChildren(avatarWrap,bio,rankEl,wallet);
    attachLocalBanner(identityCard,null,App.user.playerObjectId,!isMe);

    div.insertBefore(btns,identityCard.nextSibling);
    if(!isMe){
      let localPoolButton=null;
      stopInvitePresence=getBafiaPoolOnline(App).watchPlayerAvailable(playerObjectId,available=>{
        if(!available){localPoolButton?.remove();localPoolButton=null;return;}
        if(localPoolButton)return;
        localPoolButton=addButton('Пригласить в игру',()=>inviteBafiaPoolPlayer(App,playerObjectId,profile.username));
        localPoolButton.classList.add('bafia-pool-entry');
        localPoolButton.title='Пригласить в мини-игру';
        Object.assign(localPoolButton.style,{minHeight:'42px',fontSize:'14px',background:'#d5cbb7',color:'#504631',border:'1px solid #a99b7a',boxShadow:'none'});
        if(isBafiaPoolBlocked(App.screen)){localPoolButton.disabled=true;localPoolButton.title='Доступно в меню или во время регистрации';localPoolButton.style.opacity='.55';}
      });
    }
    


  if(!isMe) {
    if(!profile.friend){
      addButton('Добавить в друзья', async() => {
        const e = await ConfirmBox(`Отправить заявку на добавление данного пользователя в друзья?`, { title: `ДОБАВИТЬ В ДРУЗЬЯ` });
        if(e){
          App.server.send(PacketDataKeys.ADD_FRIEND, {
            [PacketDataKeys.FRIEND_USER_OBJECT_ID]: playerObjectId
          });
          const data = await App.server.awaitPacket([PacketDataKeys.ADD_FRIEND, PacketDataKeys.YOUR_FRIENDSHIP_LIST_FULL]);
          if (!data) return;
          if(data[PacketDataKeys.TYPE] == PacketDataKeys.YOUR_FRIENDSHIP_LIST_FULL){
            MessageBox(`Список ваших друзей полон. Вы уже добавили ${data[PacketDataKeys.FRIENDSHIP_LIST_LIMIT]} друзей в список друзей\n\nВы сможете добавить 200 друзей, если подключите VIP\n\nПожалуйста, освободите список ваших друзей`);
            return;
          }
          if(data[PacketDataKeys.TYPE] == PacketDataKeys.ADD_FRIEND){
            box.destroy();
            ProfileInfo(playerObjectId,true);
          }
        }
      });
    } else if(profile.friendFlag == 2){
      addButton('Принять дружбу', async() => {
        const e = await ConfirmBox(`Принять заявку в друзья от данного пользователя?`, { title: `ПРИНЯТЬ ДРУЖБУ` });
        if(e) {
          App.server.send(PacketDataKeys.ADD_FRIEND, {
            [PacketDataKeys.FRIEND_USER_OBJECT_ID]: playerObjectId
          });
          const data = await App.server.awaitPacket([PacketDataKeys.ADD_FRIEND, PacketDataKeys.YOUR_FRIENDSHIP_LIST_FULL]);
          if (!data) return;
          if(data[PacketDataKeys.TYPE] == PacketDataKeys.YOUR_FRIENDSHIP_LIST_FULL){
            MessageBox(`Список ваших друзей полон. Вы уже добавили ${data[PacketDataKeys.FRIENDSHIP_LIST_LIMIT]} друзей в список друзей\n\nВы сможете добавить 200 друзей, если подключите VIP\n\nПожалуйста, освободите список ваших друзей`);
            return;
          }
          if(data[PacketDataKeys.TYPE] == PacketDataKeys.ADD_FRIEND){
            box.destroy();
            ProfileInfo(playerObjectId,true);
          }
        }
      });
    } else if(profile.friendFlag == 1) {
      addButton('Отменить запрос', async() => {
        const e = await ConfirmBox(`Отменить запрос дружбы?`, { title: `ОТМЕНИТЬ ЗАПРОС` });
        if(e) {
          App.server.send(PacketDataKeys.REMOVE_FRIEND, {
            [PacketDataKeys.FRIEND_USER_OBJECT_ID]: playerObjectId
          });
          const data = await App.server.awaitPacket([PacketDataKeys.REMOVE_FRIEND]);
          if (!data) return;
          if(data[PacketDataKeys.TYPE] == PacketDataKeys.REMOVE_FRIEND){
            box.destroy();
            ProfileInfo(playerObjectId,true);
          }
        }
      });
    } if(profile.friendFlag == 3) {
      addButton('Отменить дружбу', async() => {
        const e = await ConfirmBox(`Удалить данного пользователя из друзей? Все личные сообщения так-же будут удалены.`, { title: `УДАЛИТЬ ИЗ ДРУЗЕЙ`, height: 175 });
        if(e) {
          App.server.send(PacketDataKeys.REMOVE_FRIEND, {
            [PacketDataKeys.FRIEND_USER_OBJECT_ID]: playerObjectId
          });
          const data = await App.server.awaitPacket([PacketDataKeys.REMOVE_FRIEND]);
          if (!data) return;
          if(data[PacketDataKeys.TYPE] == PacketDataKeys.REMOVE_FRIEND){
            box.destroy();
            ProfileInfo(playerObjectId,true);
          }
        }
      });
      const messageButton =
        addButton('Написать', async()=>{
        /*
          ProfileInfo is a dialog, so while it is open App.screen is still
          the Room underneath it. Detect that capability without importing
          Room here (avoids a Room -> ProfileInfo -> Room circular import).
        */
        const sourceScreen =
          App.screen as any;

        let navigation:
          {
            onBack?: () => void
          } = {};

        if(
          sourceScreen &&
          typeof sourceScreen.preservePlayerOnNextDestroy ==
            'function' &&
          sourceScreen.roomObjectId
        ) {
          const RoomCtor =
            sourceScreen.constructor as any;

          const roomObjectId =
            String(sourceScreen.roomObjectId);

          const roomState = {
            modelType:
              Number(sourceScreen.modelType) || 0,
            title:
              String(sourceScreen.title || 'Комната'),
            maxPlayers:
              Number(sourceScreen.maxPlayers) || 8,
            minPlayers:
              Number(sourceScreen.minPlayers) || 1,
            minLevel:
              Number(sourceScreen.minLevel) || 1,
            isVipEnabled:
              Boolean(sourceScreen.isVipEnabled),
            selectedRoles:
              Array.isArray(sourceScreen.selectedRoles)
                ? sourceScreen.selectedRoles.slice()
                : [],
            status:
              Number(sourceScreen.status) || 0,
            gameDayTime:
              Number(sourceScreen.gameDayTime) || 0
          };

          sourceScreen
            .preservePlayerOnNextDestroy();

          navigation.onBack = () => {
            App.screen =
              new RoomCtor(
                roomObjectId,
                {
                  sendRoomEnter: false,
                  dontWaitForAnswer: true,
                  isMM:
                    roomState.modelType === 1,
                  resumeState:
                    roomState
                }
              );
          };
        }

        box.destroy();

        App.screen =
          new PrivateChat(
            profile.friend,
            playerObjectId,
            pud,
            navigation
          );
      });

      messageButton.innerHTML = `
        <svg
          viewBox="0 0 24 24"
          width="18"
          height="18"
          aria-hidden="true"
          focusable="false"
          style="display:block;flex:0 0 auto"
        >
          <path
            d="M4 5.5h16v10.5H9l-4.2 3.1.9-3.1H4z"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linejoin="round"
          />
          <path
            d="M7.2 9h9.6M7.2 12.2h6.4"
            fill="none"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linecap="round"
          />
        </svg>
        <span>Написать</span>
      `;

      messageButton.style.display =
        'inline-flex';
      messageButton.style.alignItems =
        'center';
      messageButton.style.justifyContent =
        'center';
      messageButton.style.gap =
        '7px';
      messageButton.style.minWidth =
        '132px';
      messageButton.style.background =
        'linear-gradient(180deg, #e34b55 0%, #cf313d 100%)';
      messageButton.style.boxShadow =
        '0 3px 8px rgba(110, 28, 35, .18), inset 0 1px 0 rgba(255,255,255,.18)';
    }
  }

  if(room){
    if(room[PacketDataKeys.SAME_ROOM] && !isMe)
      addButton('Выгнать', async() => {
        const c = await ConfirmBox(`Если все проголосуют за исключение игрока из комнаты, это будет стоить вам 200 серебряных монет`, { title: `ВЫГНАТЬ ИГРОКА`, height: 180 });
        if(c){
          App.server.send(PacketDataKeys.KICK_USER, {
            [PacketDataKeys.ROOM_OBJECT_ID]: room[PacketDataKeys.OBJECT_ID],
            [PacketDataKeys.PLAYER_OBJECT_ID]: playerObjectId
          });
          box.destroy();
        }
      });
    const roomTitle =
      addH(`Сейчас играет в комнате`);

    roomTitle.style.fontSize = '17px';
    roomTitle.style.margin = '15px 14px 7px';

    const roomElem =
      Rooms.getRoomElement(room);

    /*
      A rejected room join from inside ProfileInfo must NOT open another
      Box/MessageBox above the profile. On iOS Safari the nested modal stack
      could leave an invisible backdrop that intercepted every tap after the
      profile was closed.

      Show the reason directly inside ProfileInfo instead.
    */
    const roomJoinNotice =
      document.createElement('div');

    roomJoinNotice.style.display = 'none';
    roomJoinNotice.style.width = "100%";
    roomJoinNotice.style.margin = '7px 0 0';
    roomJoinNotice.style.padding = '9px 11px';
    roomJoinNotice.style.boxSizing = 'border-box';
    roomJoinNotice.style.borderRadius = '10px';
    roomJoinNotice.style.border =
      '1px solid rgba(177, 45, 55, .42)';
    roomJoinNotice.style.background =
      'rgba(217, 61, 71, .13)';
    roomJoinNotice.style.color = '#8c222b';
    roomJoinNotice.style.fontSize = '14px';
    roomJoinNotice.style.fontWeight = '750';
    roomJoinNotice.style.textAlign = 'center';
    roomJoinNotice.style.lineHeight = '1.25';

    let roomJoinNoticeTimer:
      number | undefined;

    box.on('destroy',()=>window.clearTimeout(roomJoinNoticeTimer));
    roomElem.onJoinBlocked(message => {
      window.clearTimeout(
        roomJoinNoticeTimer
      );

      roomJoinNotice.textContent =
        message;

      roomJoinNotice.style.display =
        'block';

      roomJoinNoticeTimer =
        window.setTimeout(
          () => {
            roomJoinNotice.style.display =
              'none';
          },
          2600
        );
    });

    /*
      When joining is actually allowed, destroy the dialog immediately so
      no profile backdrop survives over the Room screen.
    */
    roomElem.onJoin(() => {
      window.clearTimeout(
        roomJoinNoticeTimer
      );

      box.destroy();
    });

    
    const cardD=roomElem.elem;
    cardD.removeAttribute('style');cardD.classList.remove('room');cardD.classList.add('bf-room-card');
    cardD.onmouseenter=null;cardD.onmouseleave=null;
    const titleD=cardD.querySelector('.room-title');
    const statusD=cardD.querySelector('.room-status');
    const playersD=cardD.querySelector('.room-btn-players');
    const rolesD=Array.from(cardD.children).find(child=>child!==titleD&&child!==statusD&&child!==playersD);
    if(titleD instanceof HTMLElement){
      titleD.removeAttribute('style');titleD.classList.remove('room-title');titleD.classList.add('bf-room-title');
      const nameD=document.createElement('span');
      for(const node of Array.from(titleD.childNodes)){
        if(node.nodeType===3)nameD.appendChild(node);
      }
      titleD.appendChild(nameD);const rankD=titleD.querySelector('img');if(rankD)rankD.classList.remove('room-lvl');
    }
    if(rolesD instanceof HTMLElement){rolesD.removeAttribute('style');rolesD.classList.add('bf-room-roles');}
    const footerD=document.createElement('div');footerD.className='bf-room-footer';
    if(statusD instanceof HTMLElement){
      statusD.removeAttribute('style');statusD.classList.remove('room-status');statusD.classList.add('bf-room-status');
      if(Number(room[PacketDataKeys.STATUS])===0)cardD.classList.add('bf-room-open');
      footerD.appendChild(statusD);
    }
    if(playersD instanceof HTMLElement){playersD.removeAttribute('style');playersD.classList.remove('room-btn-players');playersD.classList.add('bf-room-players');footerD.appendChild(playersD);}
    cardD.appendChild(footerD);
    roomJoinNotice.classList.add('bf-room-notice');
    div.appendChild(roomElem.elem);
    div.appendChild(roomJoinNotice);
  }
  // if(!isMe) addButton('Подать жалобу', async()=>{
  //   'MAKE_COMPLAINT';
  //   const w = new Box({ title: 'ПОДАТЬ ЖАЛОБУ', height: 200, canCloseAnywhere: true });
  //   const div = createElement('div', {
  //     css: {
  //       display: 'flex',
  //       flexDirection: 'column',
  //       justifyContent: 'space-around',
  //       alignItems: 'center',
  //       height: '100%',
  //       color: 'black'
  //     }
  //   });
  //   const input = createElement('input', { type: 'text', placeholder: 'Причина' });
  //   const btn = createElement('button', { text: 'Отправить', css: { width: '100%' } });
  //   btn.onclick = () => {
  //     App.server.send(PacketDataKeys.MAKE_COMPLAINT, {
  //       [PacketDataKeys.REASON]: input.value,
  //       [PacketDataKeys.PLAYER_OBJECT_ID]: profile.playerObjectId
  //     });
  //     w.close();
  //   }
  //   div.appendChild(createElement('div', { text: `Подать жалобу на игрока: [${profile.username}]` }));
  //   div.appendChild(createElement('div', { text: `Пожалуйста введите причину` }));
  //   div.appendChild(input);
  //   div.appendChild(btn);
  //   w.content.appendChild(div);
  // });

  addH(`Статистика`);

  const btn = createElement('button', {
    text: '?',
    css: {
      width: "28px",
      height: "28px",
      padding: '0',
      marginLeft: "5px",
      borderRadius: "7px",
      border: "1px solid var(--bafia-button-border,#ebc7c7)",
      background: "var(--bafia-button-light,#f5e4e2)",
      color: "var(--bafia-button-base,#a9313c)",
      fontWeight: 'bold'
    },
    appendTo: vr
  });
  btn.onclick = () => {
    const box = new Box({ title: 'ВИНРЕЙТ', width: 250, height: 250, canCloseAnywhere: true });

    const div = createElement('div', {
      css: {
        display: 'flex',
        flexDirection: 'column',
        padding: '10px',
        color: 'black'
      }
    });

    const totalWins = profile.winsAsMafia + profile.winsAsPeaceful;

    const currentRate = profile.playedGames > 0 ? totalWins / profile.playedGames : 0;
    
    const currentPercent = currentRate * 100;

    const targets =
      currentPercent >= 90
        ? [95, 100]
        : currentPercent >= 80
          ? [85, 90, 100]
          : currentPercent >= 70
            ? [75, 80, 90, 100]
            : currentPercent >= 60
              ? [70, 75, 80, 90]
              : currentPercent >= 50
                ? [55, 60, 70]
                : [50, 60];

    for(const percent of targets) {
      const target = percent / 100;

      if(target <= currentRate)
        continue;

      const needed = winsNeededForRate(
        totalWins,
        profile.playedGames,
        target
      );

      div.appendChild(
        createElement('div', {
          text: `До ${percent}% нужно ${needed} побед`
        })
      );
    }

    box.content.appendChild(div);
  }
  
    const playedD=Math.max(0,Number(profile.playedGames)||0);
    const mafWinsD=Math.max(0,Number(profile.winsAsMafia)||0);
    const townWinsD=Math.max(0,Number(profile.winsAsPeaceful)||0);
    const winsD=mafWinsD+townWinsD;
    const rateD=playedD?winsD*100/playedD:0;
    const numberD=(v: number, digits: number)=>v.toLocaleString('ru-RU',{minimumFractionDigits:digits,maximumFractionDigits:digits});
    const countD=(v: number)=>v.toLocaleString('ru-RU');
    const stat=document.createElement('section');stat.className='bf-stats';div.appendChild(stat);
    const summaryD=document.createElement('div');summaryD.className='bf-summary';
    const dialD=document.createElement('div');dialD.className='bf-dial';dialD.style.setProperty('--fill',String(Math.min(100,Math.max(0,rateD)))+'%');dialD.appendChild(labelD('',playedD?numberD(rateD,2)+'%':'—'));dialD.setAttribute('aria-label','Доля побед');
    const recordD=document.createElement('div');recordD.className='bf-record';
    const leadD=document.createElement('div');leadD.className='bf-lead';leadD.append(labelD('',countD(playedD)),document.createTextNode(' '));
    const winWordD=(winsD%10===1&&winsD%100!==11)?'победа':(winsD%10>=2&&winsD%10<=4&&(winsD%100<12||winsD%100>14))?'победы':'побед';
    const gamesWordD=(playedD%10===1&&playedD%100!==11)?'игра':(playedD%10>=2&&playedD%10<=4&&(playedD%100<12||playedD%100>14))?'игры':'игр';
    const gamesTitleD=document.createElement('small');gamesTitleD.textContent=gamesWordD;leadD.appendChild(gamesTitleD);
    recordD.append(leadD,labelD('bf-caption',countD(winsD)+' '+winWordD));
    btn.setAttribute('aria-label','Подробнее о винрейте');btn.title='Подробнее о винрейте';btn.style.width='32px';btn.style.height='32px';btn.style.flexShrink='0';btn.style.marginLeft='0';
    summaryD.append(dialD,recordD,btn);stat.appendChild(summaryD);
    const sidesD=document.createElement('div');sidesD.className='bf-sides';
    const dataStats=calculateStatsWithRoles(profile);
    for(const [nameD,g,w,colorD] of [['Мафия',dataStats.gamesAsMafia,mafWinsD,'#a5364a'],['Мирные',dataStats.gamesAsPeaceful,townWinsD,'#55776b']] as const){
      const teamD=document.createElement('div');teamD.className='bf-side';teamD.style.setProperty('--side',colorD);
      const pctD=winsD?w*100/winsD:0;teamD.style.setProperty('--part',Math.min(100,pctD)+'%');
      const teamNameD=document.createElement('b');teamNameD.textContent=nameD;
      const shareD=labelD('',winsD?numberD(pctD,1)+'% всех побед':'Доля побед: —');
      teamD.append(teamNameD,document.createElement('hr'),labelD('','Игр: '+countD(g)),labelD('','Побед: '+countD(w)),shareD);sidesD.appendChild(teamD);
    }
    const ratioD=document.createElement('div');ratioD.className='bf-ratio';const ratioNumD=document.createElement('strong');ratioNumD.textContent=mafWinsD?numberD(townWinsD/mafWinsD,2):'—';ratioD.append(labelD('','М/М · победы мирных / мафии'),ratioNumD);
    stat.append(sidesD,ratioD);
addH(`Сыгранные роли`);
  
    const statRoles=document.createElement('div');statRoles.className='bf-roles';
    const roleNamesD=['','Овощ','Доктор','Шериф','Мафия','Любовница','Террорист','Журналист','Телохранитель','Бармен','Шпион','Информатор'];
    for(let id=1;id<=11;id++){
      const roleD=document.createElement('figure');roleD.className='bf-role';
      const img=document.createElement('img');img.alt='';img.draggable=false;
      fs.loadImageAsDataURL(App.config.path+'/assets/textures/roles/'+id+'.png').then(e=>img.src=e);
      const capD=document.createElement('figcaption');const roleNameD=document.createElement('small');roleNameD.textContent=roleNamesD[id];
      capD.append(roleNameD,labelD('',String(profile.roleStats[id]??0)));roleD.append(img,capD);statRoles.appendChild(roleD);
    }
    div.appendChild(statRoles);
box.content.appendChild(div);

    return await closedProfile;
    } catch(error) {
      console.warn('Could not display player profile',error);
      box.destroy();
      if(!profileClosed) profileClosed=true;
      void MessageBox('Не удалось открыть профиль. Попробуйте ещё раз.');
    }
}
