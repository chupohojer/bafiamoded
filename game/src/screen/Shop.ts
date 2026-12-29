import { releaseDecoration, applyPhotoBorder, renderUsernameDecorations, applyNeutralAnimationContrast, neutralAnimationTone } from "../utils/Decorations";
import App from "../App";
import PacketDataKeys from "../../../core/src/PacketDataKeys";
import { getAvatarImg, getTexture } from "../utils/Resources";
import Dashboard from "./Dashboard";
import Screen from "./Screen";
import { isMobile } from "../../../core/src/utils/mobile";
import { attachLocalBanner } from "../dialog/ProfileInfo";

function androidColorToCss(color?: string) {
  if(!color) return "";

  if(/^#[0-9a-fA-F]{8}$/.test(color)) {
    const aa = color.slice(1, 3);
    const rrggbb = color.slice(3);
    return `#${rrggbb}${aa}`;
  }

  return color;
}

function marketCoinSvg(coinType: number, size = 26) {
  const isGold = Number(coinType) === 1;

  return `
    <svg width="${size}" height="${size}" viewBox="0 0 32 32">
      <circle cx="16" cy="16" r="14"
              fill="${isGold ? "#ffd438" : "#dce4ee"}"
              stroke="${isGold ? "#c99500" : "#76879d"}"
              stroke-width="2"/>
      <circle cx="16" cy="16" r="10"
              fill="${isGold ? "#ffb51b" : "#9badc4"}"
              stroke="${isGold ? "#ffe270" : "#edf3f9"}"
              stroke-width="2"/>
    </svg>
  `;
}

function openShopModal(
  root: HTMLElement,
  title: string,
  build: (
    body: HTMLDivElement,
    close: () => void,
    addCleanup: (fn: () => void) => void
  ) => void
) {
  const cleanup: Array<() => void> = [];

  const overlay = document.createElement("div");
    overlay.className = "bsh-overlay";
  overlay.style.position = "absolute";
  overlay.style.inset = "0";
  overlay.style.background = "rgba(25,19,17,0.64)";
  overlay.style.zIndex = "1000";
  overlay.style.display = "flex";
  overlay.style.alignItems = "center";
  overlay.style.justifyContent = "center";
  overlay.style.padding = "13px";
  overlay.style.boxSizing = "border-box";

  const panel = document.createElement("div");
    panel.className = "bsh-modal";
  panel.style.width = "100%";
  panel.style.maxWidth = "390px";
  panel.style.maxHeight = "100%";
  panel.style.display = "flex";
  panel.style.flexDirection = "column";
  panel.style.border = "1px solid #b83b45";
  panel.style.borderRadius = "12px";
  panel.style.overflow = "hidden";
  panel.style.boxSizing = "border-box";
  panel.style.boxShadow = "0 8px 30px rgba(0,0,0,0.35)";

  overlay.appendChild(panel);

  const modalHeader = document.createElement("div");
  modalHeader.style.minHeight = "48px";
  modalHeader.classList.add("bfa-shop-modal-title");
    modalHeader.style.background = "#c63b46";
  modalHeader.style.display = "grid";
  modalHeader.style.gridTemplateColumns = "minmax(0,1fr) 35px";
  modalHeader.style.alignItems = "center";
  modalHeader.style.gap = "8px";
  modalHeader.style.padding = "6px 7px 6px 10px";
  modalHeader.style.boxSizing = "border-box";

  panel.appendChild(modalHeader);

  const modalTitle = document.createElement("div");
  modalTitle.textContent = title;
  modalTitle.style.color = "white";
  modalTitle.style.fontSize = "17px";
  modalTitle.style.fontWeight = "700";
  modalTitle.style.textAlign = "center";
  modalTitle.style.whiteSpace = "normal";

  modalHeader.appendChild(modalTitle);

  const closeButton = document.createElement("button");
  closeButton.textContent = "×";
  closeButton.style.width = "33px";
  closeButton.style.height = "33px";
  closeButton.style.padding = "0";
  closeButton.style.background = "transparent";
  closeButton.style.color = "white";
  closeButton.style.border = "1px solid rgba(80,0,0,0.65)";
  closeButton.style.borderRadius = "9px";
  closeButton.style.fontSize = "27px";
  closeButton.style.fontWeight = "300";
  closeButton.style.lineHeight = "27px";

  modalHeader.appendChild(closeButton);

  const body = document.createElement("div");
    body.className = "bsh-modal-body";
  body.style.background = "#d6cec6";
  body.style.padding = "12px";
  body.style.boxSizing = "border-box";
  body.style.overflowY = "auto";
  body.style.setProperty("-webkit-overflow-scrolling", "touch");

  panel.appendChild(body);

  const close = () => {
    cleanup.forEach(fn => {
      try {
        fn();
      } catch(e) {
        console.warn(e);
      }
    });

    overlay.remove();
  };

  closeButton.onclick = close;

  build(
    body,
    close,
    fn => cleanup.push(fn)
  );

  root.appendChild(overlay);
}

const SHOP_PREVIEW_NAMES: Record<string,string> = {"playing_cards_0":"Карты 1","stars_pop_style_0":"Искры","bats_0":"Летучие мыши 1","hearts_0":"Сердца 1","flame_0":"Пламя 1","cats_0":"Кошки 1","sky_birds_0":"Птицы","sea_waves_1":"Волны 2","lightning_1":"Молнии 2","branches_0":"Ветви 1","snowflakes_0":"Снежинки 1","arrows_2":"Стрелки 3","arrows_0":"Стрелки 1","arrows_1":"Стрелки 2","arrows_3":"Стрелки 4","dots_0":"Точки 1","dots_1":"Точки 2","gradient_0":"Градиент 1","gradient_1":"Градиент 2","gradient_2":"Градиент 3","rings_0":"Кольца","anime_0":"Аниме 1","anime_1":"Аниме 2","bats_1":"Летучие мыши 2","blots_0":"Кляксы 1","blots_1":"Кляксы 2","branches_1":"Ветви 2","cats_1":"Кошки 2","christmas_toys_0":"Гирлянда 1","christmas_toys_1":"Гирлянда 2","crosses_0":"Крестики 1","crosses_1":"Крестики 2","fireworks_0":"Салют 1","fireworks_1":"Салют 2","fish_0":"Рыбки 1","fish_1":"Рыбки 2","flame_1":"Пламя 2","flashes_0":"Вспышки 1","flashes_1":"Вспышки 2","grass_0":"Трава 1","grass_1":"Трава 2","hearts_1":"Сердца 2","kawaii_kitty_0":"Котята 1","kawaii_kitty_1":"Котята 2","lightning_0":"Молнии 1","playing_cards_1":"Карты 2","rain_0":"Дождь 1","rain_1":"Дождь 2","sea_waves_0":"Волны 1","skulls_0":"Черепа 1","skulls_1":"Черепа 2","snowflakes_1":"Снежинки 2","space_cat_0":"Кот в космосе 1","space_cat_1":"Кот в космосе 2","spiders_0":"Пауки 1","spiders_1":"Пауки 2","stars_0":"Звездопад 1","stars_1":"Звездопад 2","teddy_bears_0":"Мишки 1","teddy_bears_1":"Мишки 2","wind_0":"Ветер 1","wind_1":"Ветер 2"};
const SHOP_GALLERY_CSS = "#bafia-shop{container-type:inline-size;box-sizing:border-box;font:15px/1.25 Arial,sans-serif;text-align:left;color:#392f2c;--bsh-paper:#e0d9d2;--bsh-surface:#d4cbc3;--bsh-line:#b7aaa0;--bsh-ink:#3b302f;--bsh-muted:#685954;--bsh-selected:#e2c3c1}\n#bafia-shop *,#bafia-shop *:before,#bafia-shop *:after{box-sizing:border-box}\n#bafia-shop [hidden]{display:none!important}\n#bafia-shop button{font:inherit;cursor:pointer;min-width:0;touch-action:manipulation;-webkit-tap-highlight-color:transparent;color:var(--bsh-ink)}\n#bafia-shop button:disabled{cursor:default;opacity:.55}\n#bafia-shop button:focus-visible{outline:2px solid var(--bafia-button-border,#b63d48);outline-offset:-2px}\n#bafia-shop .bsh-header{position:relative;display:grid;grid-template-columns:42px minmax(0,1fr) auto;gap:8px;align-items:center;min-height:51px;flex:none;padding:5px 10px;background:var(--bafia-header-gradient,linear-gradient(180deg,#e04a54,#c4323e));border-bottom:1px solid #a52c36;color:#fff}\n#bafia-shop .bsh-header label{font-size:19px;font-weight:700;white-space:nowrap;text-align:left;color:white;min-width:0}\n#bafia-shop .bsh-back{width:38px;height:38px;display:grid;place-items:center;padding:0;background:#ffffff16;border:1px solid #ffffff55;border-radius:9px;color:white;font-size:30px}\n#bafia-shop .bsh-wallet{display:flex;align-items:center;gap:6px;max-width:100%;padding:7px 9px;border:1px solid #ffffff30;border-radius:9px;background:#44191c38;color:#fff8f1;font-variant-numeric:tabular-nums;font-size:15px;white-space:nowrap}\n#bafia-shop .bsh-wallet svg,#bafia-shop .bsh-price-box svg,#bafia-shop .bsh-term-price svg{display:block;flex:none}\n#bafia-shop .bsh-loading{padding:20px;text-align:center;color:#fff4eb}\n#bafia-shop .bsh-nav{display:grid;grid-template-columns:1.25fr repeat(4,minmax(0,1fr));gap:4px;flex:none;background:rgba(207,199,191,.97);padding:6px 8px;border-bottom:1px solid var(--bsh-line)}\n#bafia-shop .bsh-tab{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;border:1px solid transparent;border-radius:8px;min-height:48px;background:transparent;font-weight:700;font-size:12px;padding:4px 2px;white-space:nowrap}\n#bafia-shop .bsh-tab svg{width:20px;height:20px;color:#78544e}\n#bafia-shop .bsh-tab[aria-pressed=true]{background:var(--bafia-button-gradient,linear-gradient(145deg,#ca4851,#ad303d));border-color:var(--bafia-button-border,#ac3541);color:#fff}\n#bafia-shop .bsh-tab[aria-pressed=true] svg{color:#fff4e9}\n#bafia-shop .bsh-stage{display:flex;flex-direction:column;min-height:0;flex:1;width:100%;max-width:1050px;margin:0 auto;overflow:hidden}\n#bafia-shop .bsh-top{flex:none;padding:10px 12px 0}\n#bafia-shop .bsh-hero{display:flex;align-items:center;gap:14px;min-height:94px;padding:12px 15px;position:relative;isolation:isolate;overflow:hidden;border:1px solid #b48c84;border-radius:12px;background:var(--bafia-header-hero,linear-gradient(112deg,#35262c,#582733 60%,#8d3d45));color:#fff6ed}\n#bafia-shop .bsh-avatar-box{height:62px;width:62px;border-radius:50%;flex:none;position:relative;background:#45383b;overflow:hidden;outline:none;box-shadow:none}\n#bafia-shop .bsh-avatar{display:block;width:100%;height:100%;object-fit:cover;border-radius:50%;outline:none}\n#bafia-shop .bsh-bio{display:flex;flex-direction:column;align-items:flex-start;gap:6px;min-width:0}\n#bafia-shop .bsh-bio>small{font-size:12px;font-weight:700;color:#fff4eb;text-shadow:0 1px 3px #26171b;text-transform:uppercase;letter-spacing:1px}\n#bafia-shop .bsh-nick-wrap{min-width:0;max-width:100%}\n#bafia-shop .bsh-nick{font-size:18px;font-weight:800;max-width:100%;overflow-wrap:anywhere;line-height:1.15}\n#bafia-shop .bsh-gallery{min-height:0;flex:1;display:flex;flex-direction:column;padding:0 12px 6px;overflow:hidden}\n#bafia-shop .bsh-gallery-head{padding:8px 0;min-height:36px;display:flex;align-items:center;justify-content:space-between;gap:8px;color:#fff4ec;text-shadow:0 1px 3px #302526;font-size:15px;flex:none}\n#bafia-shop .bsh-gallery-head small{font-size:12px;font-weight:700}\n#bafia-shop .bsh-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));grid-auto-rows:max-content;align-content:start;gap:7px;min-height:0;flex:1;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#ab9284 transparent;padding:1px 1px 6px}\n#bafia-shop .bsh-tile{display:flex;min-height:0;min-width:0;flex-direction:column;align-items:stretch;gap:3px;padding:4px 9px;background:rgba(224,217,210,.94);border:1px solid var(--bsh-line);border-radius:9px;box-shadow:0 1px 2px #51392a12}\n#bafia-shop .bsh-tile[aria-pressed=true]{background:var(--bsh-selected);border-color:var(--bafia-button-border,#b73b48);box-shadow:inset 0 0 0 1px var(--bafia-button-border,#b73b48)}\n#bafia-shop .bsh-pattern{display:block;width:94%;align-self:center;aspect-ratio:5;flex:none;background:var(--bsh-pattern-color,#bf3745);mask-size:contain;mask-position:center;mask-repeat:no-repeat;-webkit-mask-size:contain;-webkit-mask-position:center;-webkit-mask-repeat:no-repeat}\n#bafia-shop .bsh-pattern:not([style*=\"mask\"]){background:transparent}\n#bafia-shop .bsh-caption{font-size:12px;min-height:16px;display:flex;align-items:center;gap:5px;text-align:left;line-height:1.15;overflow-wrap:anywhere;color:var(--bsh-ink)}\n#bafia-shop .bsh-tile[aria-pressed=true] .bsh-caption{font-weight:bold}\n#bafia-shop .bsh-tile[aria-pressed=true] .bsh-caption:after{content:\"✓\";font-size:11px;display:grid;place-items:center;border-radius:50%;margin-left:auto;width:16px;height:16px;flex:none;background:var(--bafia-button-border,#b73b48);color:white}\n#bafia-shop .bsh-color-tile{height:46px;display:flex;align-items:center;justify-content:center;min-width:0;overflow:hidden;border-radius:6px;background:#cfc5bc}\n#bafia-shop .bsh-sample{font-size:15px;font-weight:bold;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:block;border-radius:7px;color:#241f1e}\n#bafia-shop .bsh-tile-avatar{width:42px;height:42px;object-fit:cover;border-radius:50%;background:#8a7c76}\n#bafia-shop .bsh-dock{flex:none;background:rgba(214,206,198,.98);padding:8px 12px 10px;border-top:1px solid var(--bsh-line);box-shadow:0 -3px 9px #30252620}\n#bafia-shop .bsh-tools,#bafia-shop .bsh-confirm-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}\n#bafia-shop .bsh-setting,#bafia-shop .bsh-secondary{display:flex;align-items:center;justify-content:center;gap:6px;padding:5px 8px;border:1px solid #b5a79b;border-radius:8px;background:#e3dad2;min-height:51px;font-weight:700;font-size:16px}\n#bafia-shop .bsh-dot{width:18px;height:18px;border:1px solid #9e8b80;border-radius:50%;display:inline-block;flex:none}\n#bafia-shop .bsh-caption .bsh-dot{width:12px;height:12px}\n#bafia-shop .bsh-setting:after{content:\"⌄\";font-size:14px;color:#78645d;margin-left:3px}\n#bafia-shop .bsh-summary{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:8px}\n#bafia-shop .bsh-price-box{min-width:0}\n#bafia-shop .bsh-price-box small{display:block;font-size:13px;color:var(--bsh-muted);margin-bottom:3px}\n#bafia-shop .bsh-price-box strong,#bafia-shop .bsh-term-price{display:flex;align-items:center;gap:5px;font-variant-numeric:tabular-nums;font-size:20px;white-space:nowrap}\n#bafia-shop .bsh-buy{display:flex;align-items:center;justify-content:center;min-height:54px;min-width:51%;padding:7px 16px;background:var(--bafia-button-gradient,linear-gradient(145deg,#ce424d,#b9303e));border:1px solid var(--bafia-button-border,#a83a43);border-radius:9px;color:white;font-size:18px;font-weight:700}\n#bafia-shop .bsh-empty,#bafia-shop .bsh-vip-note{background:rgba(224,217,210,.94);border:1px solid var(--bsh-line);padding:15px;border-radius:10px;color:var(--bsh-ink)}\n#bafia-shop .bsh-empty{grid-column:1/-1;margin:0}\n#bafia-shop .bsh-vip-note{margin:12px;min-height:140px;display:flex;flex-direction:column;justify-content:center;text-align:center;gap:8px}\n#bafia-shop .bsh-vip-note strong{font-size:20px;color:#705733}\n#bafia-shop .bsh-vip-note p{margin:0;color:var(--bsh-muted)}\n#bafia-shop .bsh-modal,#bafia-shop .bsh-modal-body{min-height:0;color:#382d2a}\n#bafia-shop .bsh-modal-body{scrollbar-width:thin;scrollbar-color:#a48e83 transparent}\n#bafia-shop .bsh-message{font-size:16px;line-height:1.4;margin:0 0 12px;color:#332923}\n#bafia-shop .bsh-colors{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:9px}\n#bafia-shop .bsh-swatch{height:42px;border-radius:8px;border:1px solid #ad9b8c}\n#bafia-shop .bsh-swatch[aria-pressed=true],#bafia-shop .bsh-term[aria-pressed=true]{outline:2px solid var(--bafia-button-border,#be3947);outline-offset:1px}\n#bafia-shop .bsh-terms{display:flex;flex-direction:column;gap:8px}\n#bafia-shop .bsh-term{min-height:44px;display:flex;justify-content:space-between;align-items:center;gap:9px;padding:8px 11px;background:#e2d9d0;border:1px solid #b7aaa0;border-radius:8px}\n@container (max-width:345px){#bafia-shop .bsh-header{gap:4px;padding-inline:7px}#bafia-shop .bsh-header label{font-size:16px}#bafia-shop .bsh-wallet{font-size:13px;padding-inline:6px}#bafia-shop .bsh-tab{font-size:11px}#bafia-shop .bsh-top{padding-inline:8px}#bafia-shop .bsh-gallery{padding-inline:8px}#bafia-shop .bsh-hero{gap:10px;padding:10px;min-height:82px}#bafia-shop .bsh-avatar-box{width:53px;height:53px}#bafia-shop .bsh-tile{padding:4px 6px;gap:3px}#bafia-shop .bsh-caption{font-size:11px}#bafia-shop .bsh-dock{padding-inline:8px}}\n@container (min-width:700px){#bafia-shop .bsh-nav{padding-inline:max(12px,calc((100% - 820px)/2));gap:8px}#bafia-shop .bsh-tab{flex-direction:row;font-size:15px}#bafia-shop .bsh-stage{display:grid;grid-template-columns:minmax(240px,305px) minmax(0,1fr);grid-template-rows:auto minmax(0,1fr);gap:14px 18px;padding:16px}#bafia-shop .bsh-top{padding:0;grid-area:1/1}#bafia-shop .bsh-hero{min-height:150px;flex-direction:column;padding:20px}#bafia-shop .bsh-bio{align-items:center}#bafia-shop .bsh-avatar-box{width:82px;height:82px}#bafia-shop .bsh-gallery{grid-area:1/2/3/3;padding:0}#bafia-shop .bsh-grid{grid-template-columns:repeat(3,minmax(0,1fr))}#bafia-shop .bsh-dock{grid-area:2/1;align-self:start;border:1px solid var(--bsh-line);border-radius:10px}#bafia-shop .bsh-vip-note{grid-area:1/1/3/3;align-self:start;margin:0}}\n@media(max-height:550px){#bafia-shop .bsh-stage{overflow:auto}#bafia-shop .bsh-gallery{min-height:160px}#bafia-shop .bsh-hero{min-height:72px;padding-block:8px}#bafia-shop .bsh-tab{min-height:40px;gap:2px}}\n\n#bafia-shop .bsh-color-option{position:relative;padding:5px}\n#bafia-shop .bsh-color-option[aria-pressed=true]:after{content:\"✓\";position:absolute;right:7px;top:7px;width:18px;height:18px;display:grid;place-items:center;font-size:12px;background:var(--bafia-button-border,#b73b48);color:#fff;border-radius:50%;pointer-events:none}\n\n#bafia-shop .bsh-tile:enabled:is(:hover,:active){background:rgba(224,217,210,.94);transform:none}\n#bafia-shop .bsh-tile[aria-pressed=true]:enabled:is(:hover,:active){background:var(--bsh-selected);transform:none}\n\n#bafia-shop .bsh-pattern-plate{display:block;width:94%;align-self:center;aspect-ratio:5;flex:none;border-radius:5px;background:var(--bsh-pattern-plate,transparent);overflow:hidden}\n#bafia-shop .bsh-pattern-plate .bsh-pattern{width:100%;height:100%}\n";
export default class Shop extends Screen {
  private shopCleanup: (() => void) | null = null;

  constructor() {
    super("Shop");
    App.title = "Магазин";
    const root = this.element;
    root.id = "bafia-shop";
    Object.assign(root.style, {height:"100%",maxHeight:"100%",overflow:"hidden",display:"flex",flexDirection:"column",position:"relative"});
    const style = document.createElement("style");
    style.textContent = SHOP_GALLERY_CSS;
    root.appendChild(style);
    const el = (tag: string, cls = "", text = "") => {
      const node = document.createElement(tag);
      if(cls) node.className=cls;
      if(text) node.textContent=text;
      return node;
    };
    const btn = (cls: string, text = "") => {
      const node=document.createElement("button"); node.type="button"; node.className=cls; node.textContent=text; return node;
    };
    const header=el("header","bsh-header"), back=btn("bsh-back");
    back.setAttribute("aria-label","Назад");
    const backImage=document.createElement("img");backImage.width=24;backImage.alt="";
    getTexture("ui/Jb.png").then(src=>{backImage.src=src;}).catch(()=>{back.textContent="‹";});
    back.appendChild(backImage);back.onclick=()=>this.emit("back");
    const title=el("label","","Магазин");
    const balance=el("div","bsh-wallet"), balanceIcon=el("span","bsh-balance-icon");
    balanceIcon.innerHTML=marketCoinSvg(0,21);
    const balanceText=el("strong","","—");
    balance.setAttribute("aria-label","Серебро");balance.append(balanceIcon,balanceText);
    header.append(back,title,balance);root.appendChild(header);
    const loading=el("div","bsh-loading","Загрузка магазина…");
    root.appendChild(loading);
    const format=(n: number)=>n.toLocaleString("ru-RU");
    const duration=(offer: any)=> {
      const days=Math.round(Number(offer.mod)/86400);
      const mod10=days%10, mod100=days%100;
      return days+" "+(mod10===1&&mod100!==11?"день":mod10>=2&&mod10<=4&&(mod100<12||mod100>14)?"дня":"дней");
    };
    const silverOffer=(offer: any)=>(offer?.moct===0||offer?.moct==="0")&&Number.isFinite(Number(offer.mop))&&Number(offer.mop)>0&&Number.isFinite(Number(offer.mod))&&Number(offer.mod)>0&&Number.isFinite(Number(offer.moid));
    const notify=(heading: string, message: string)=> {
      if(this.lifecycleClosed) return;
      openShopModal(root,heading,(body)=> {
        const paragraph=el("p","bsh-message",message); body.appendChild(paragraph);
      });
    };
    let silver=0, pending:any=null, confirming=false, timer=0, purchaseBlocked=false;
    const coinAmount=(raw:any)=>{
      if((typeof raw!=="number"&&typeof raw!=="string")||String(raw).trim()==="")return null;
      const n=Number(raw);return Number.isSafeInteger(n)&&n>=0?n:null;
    };
    const syncCoins=(coins:any)=>{
      if(!coins)return false;
      const sc=coinAmount(coins[PacketDataKeys.SILVER_COINS]);
      if(sc!==null){silver=sc;App.user.sliverCoins=sc;balanceText.textContent=format(sc);}
      const gc=coinAmount(coins[PacketDataKeys.GOLD_COINS]);if(gc!==null)App.user.goldCoins=gc;
      return sc!==null;
    };
    let active:any=null;
    let buy:HTMLButtonElement|null=null;
    let refreshPurchase=()=>{};
    let destroyed=false;
    const accountCurrent=(p:any)=>pending===p&&!destroyed&&!this.lifecycleClosed&&App.screen===this&&String(App.user.objectId)===p.account;
    const connectionCurrent=(p:any)=>accountCurrent(p)&&App.server.currentSocket(p.socket);
    const finish=(p:any,heading:string,message:string,block=false)=>{
      if(pending!==p)return;
      const visible=accountCurrent(p);
      pending=null;window.clearTimeout(timer);timer=0;
      purchaseBlocked=block;refreshPurchase();
      if(visible)notify(heading,message);
    };
    const inventoryRows=(packet:any)=>{
      const data=packet?.bp;
      if(!data||typeof data!=="object"||Array.isArray(data))return null;
      if(data.bds==null){
        // The backpack renderer treats omitted lists as empty in a valid snapshot.
        if(data.bps==null||coinAmount(data.bps)===null)return null;
        return [];
      }
      if(!Array.isArray(data.bds))return null;
      return data.bds;
    };
    const itemId=(item:any)=>((typeof item?.bio==="string"&&item.bio.trim()!=="")||(typeof item?.bio==="number"&&Number.isSafeInteger(item.bio)))?String(item.bio):null;
    const snapshot=(packet:any)=>{
      const rows=inventoryRows(packet);
      if(!rows)return null;
      const ids=new Set<string>();
      for(const item of rows){const id=itemId(item);if(id===null||ids.has(id))return null;ids.add(id);}
      return {rows,ids};
    };
    const colorKey=(value:any)=>typeof value==="string"?value.trim().toLowerCase():"";
    const fileKey=(value:any)=>typeof value==="string"?value.trim().replace(/\.json$/i,""):"";
    const matchesPurchase=(item:any,p:any)=>{
      if(coinAmount(item?.dt)!==p.type||!item?.dp||colorKey(item.dp["1"])!==p.color||!p.color)return false;
      if(p.type===0&&(!p.file||fileKey(item.dp["2"])!==p.file))return false;
      if(item.did!=null&&String(item.did)!==String(p.did))return false;
      return coinAmount(item.bid)===p.duration;
    };
    const readSnapshot=async(p:any,type:string,accepts:(packet:any)=>boolean,timeout=7000)=>{
      if(!connectionCurrent(p))return null;
      try{
        const response=this.readPacket(type,timeout,accepts);
        if(!App.server.send(type,{[PacketDataKeys.USER_OBJECT_ID]:App.user.objectId,[PacketDataKeys.TOKEN]:App.user.token}))return null;
        const result=await response;
        return connectionCurrent(p)?result:null;
      }catch{return null;}
    };
    const balanceTextFor=(known:boolean)=>known?" Серебро: "+format(silver)+".":" Баланс не удалось обновить.";
    const unknown=(p:any)=>finish(p,"ПОКУПКА НЕ ПОДТВЕРЖДЕНА","Не удалось достоверно подтвердить покупку. Проверь рюкзак и баланс перед следующей покупкой. Запрос не повторялся.",true);
    const checkOutcome=async(p:any)=>{
      if(pending!==p||p.checking)return;
      p.checking=true;window.clearTimeout(timer);timer=0;refreshPurchase();
      if(!connectionCurrent(p)){unknown(p);return;}
      const [bp,mr]=await Promise.all([
        readSnapshot(p,PacketDataKeys.BACKPACK_GET,packet=>snapshot(packet)!==null),
        readSnapshot(p,PacketDataKeys.MARKET_GET,packet=>coinAmount(packet?.[PacketDataKeys.MARKET]?.[PacketDataKeys.USER_ACCOUNT_COINS]?.[PacketDataKeys.SILVER_COINS])!==null)
      ]);
      if(pending!==p)return;
      if(!connectionCurrent(p)){unknown(p);return;}
      const known=syncCoins(mr?.[PacketDataKeys.MARKET]?.[PacketDataKeys.USER_ACCOUNT_COINS]);
      const after=snapshot(bp);
      const matching=after&&p.before?after.rows.filter((item:any)=>{
        const id=itemId(item);return id!==null&&!p.before.ids.has(id)&&matchesPurchase(item,p);
      }):[];
      if(matching.length===1){
        finish(p,"ПОКУПКА УСПЕШНА",p.title+" приобретено."+balanceTextFor(known));
      }else unknown(p);
    };
    const onPurchaseReply=(json:any)=>{
      const p=pending;
      if(!p||!p.sent||!connectionCurrent(p)||(json?.ty!=="umbds"&&json?.ty!=="nece"))return;
      if(json.ty==="umbds"){
        if(json.dt!=null&&coinAmount(json.dt)!==p.type)return;
        const coins=json[PacketDataKeys.USER_ACCOUNT_COINS];
        const sc=coinAmount(coins?.[PacketDataKeys.SILVER_COINS]);
        // An unchanged or malformed balance may be a delayed duplicate ACK.
        // In that case only a fresh matching backpack item proves success.
        if(sc!==null&&sc<=p.balanceBefore-p.price){
          syncCoins(coins);
          finish(p,"ПОКУПКА УСПЕШНА",p.title+" приобретено."+balanceTextFor(true));
        }else void checkOutcome(p);
      }else{
        finish(p,"НЕДОСТАТОЧНО МОНЕТ","Сервер отклонил покупку. Не хватает серебра.");
      }
    };
    this.on("message",onPurchaseReply);
    const purchase=(state:any)=>{
      if(destroyed||pending||purchaseBlocked||confirming||!state||state.type===9)return;
      const offer=state.offers.find((o:any)=>String(o.moid)===state.offerId);
      if(!silverOffer(offer))return;
      const parameters:Record<string,number>={"1":Number(state.colorId)};
      if(state.type===0)parameters["2"]=Number(state.fileId);
      const color=state.colors.find((item:any)=>item[0]===state.colorId);
      const file=state.files.find((item:any)=>item[0]===state.fileId);
      if(!color||!Object.values(parameters).every(Number.isFinite)||!Number.isFinite(Number(state.did)))return;
      if(state.type===0&&!file)return;
      const price=Number(offer.mop);
      if(silver<price){notify("НЕДОСТАТОЧНО МОНЕТ","Нужно "+format(price)+" серебра, доступно "+format(silver)+".");return;}
      const product={title:state.title,type:state.type,did:Number(state.did),offerId:Number(offer.moid),duration:Number(offer.mod),price,color:colorKey(color[1]),file:fileKey(file?.[1]),parameters};
      confirming=true;
      openShopModal(root,"ПОДТВЕРЖДЕНИЕ ПОКУПКИ",(body,close,addCleanup)=>{
        addCleanup(()=>{confirming=false;});
        body.appendChild(el("p","bsh-message",product.title+". Срок: "+duration(offer)+". С баланса спишется "+format(price)+" серебра."));
        const actions=el("div","bsh-confirm-actions"),cancel=btn("bsh-secondary","Отмена"),confirm=btn("bsh-buy bfa-primary","Купить");
        actions.append(cancel,confirm);body.appendChild(actions);cancel.onclick=close;
        confirm.onclick=async()=>{
          if(destroyed||pending||purchaseBlocked||!confirming||!silverOffer(offer)||silver<price)return;
          confirm.disabled=true;close();
          const p:any={...product,account:String(App.user.objectId),socket:App.server.webSocket,before:null,sent:false,checking:false,balanceBefore:silver};
          pending=p;refreshPurchase();
          if(!connectionCurrent(p)||!App.server.canSend()){
            finish(p,"ОШИБКА","Нет соединения. Покупка не отправлена.");return;
          }
          // Read the original backpack before the one permitted purchase command.
          p.before=snapshot(await readSnapshot(p,PacketDataKeys.BACKPACK_GET,packet=>snapshot(packet)!==null,3500));
          if(pending!==p)return;
          if(!connectionCurrent(p)||!App.server.canSend()){
            finish(p,"ОШИБКА","Соединение изменилось. Покупка не отправлена.");return;
          }
          const request={
            [PacketDataKeys.USER_OBJECT_ID]:App.user.objectId,
            [PacketDataKeys.TOKEN]:App.user.token,
            [PacketDataKeys.BUY_DECORATION_REQUEST]:{
              [PacketDataKeys.DECORATION_ID]:product.did,
              [PacketDataKeys.MARKET_OFFER_ID]:product.offerId,
              [PacketDataKeys.SELECTED_PARAMETERS_IDS]:product.parameters
            }
          };
          p.sent=true;
          timer=window.setTimeout(()=>{if(pending===p)void checkOutcome(p);},5000);
          try{if(!App.server.send(PacketDataKeys.BUY_DECORATION,request))void checkOutcome(p);}
          catch{void checkOutcome(p);}
        };
      });
    };

    let previewPlayer: any=null, previewWrap: HTMLElement | null=null;
    this.shopCleanup=()=>{
      destroyed=true;window.clearTimeout(timer);pending=null;confirming=false;
      if(previewPlayer){previewPlayer.destroy();previewPlayer=null;}
      if(previewWrap)previewWrap.querySelectorAll('[data-bafia-username-animation]').forEach(node=>{if(node instanceof HTMLElement)releaseDecoration(node);});
    };
    this.on("back",()=>{App.screen=new Dashboard();});
    (async()=>{
      try{
        const marketPromise=this.readPacket(PacketDataKeys.MARKET_GET,10000);
        App.server.send(PacketDataKeys.MARKET_GET,{
          [PacketDataKeys.USER_OBJECT_ID]:App.user.objectId,[PacketDataKeys.TOKEN]:App.user.token
        });
        const packet=await marketPromise;
        if(destroyed||this.lifecycleClosed)return;
        const market=packet?.[PacketDataKeys.MARKET];
        if(!market)throw new Error("Нет данных магазина");
        syncCoins(market[PacketDataKeys.USER_ACCOUNT_COINS]);
        const entries=Array.isArray(market.mdcrs)?market.mdcrs:[];
        const configs=[
          {type:0,tab:"Анимации",title:"Анимация никнейма",icon:"<path d='m12 3 2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4Z'/>"},
          {type:1,tab:"Фон",title:"Фон никнейма",icon:"<rect x='3' y='5' width='18' height='14' rx='3'/><path d='M7 15l4-5 3 3 3-4'/>"},
          {type:2,tab:"Тень",title:"Тень никнейма",icon:"<circle cx='10' cy='10' r='6'/><path d='M17 10a6 6 0 1 1-7 7'/>"},
          {type:8,tab:"Рамка",title:"Рамка фотографии",icon:"<circle cx='12' cy='12' r='9'/><circle cx='12' cy='12' r='5'/>"},
          {type:9,tab:"VIP",title:"VIP аккаунт",icon:"<path d='m3 7 4.5 5L12 4l4.5 8L21 7l-2 12H5Z'/>"}
        ];
        const states=configs.map(cfg=>{
          const entry=entries.find((x: any)=>Number(x?.mdcr?.dt)===cfg.type);
          const values=entry?.mdcr?.dp??{};
          const colors=Object.entries(values["1"]??{}).filter(([id,c])=>Number.isFinite(Number(id))&&typeof c==="string"&&CSS.supports("color",androidColorToCss(String(c))));
          const files=cfg.type===0?Object.entries(values["2"]??{}).filter(([id,f])=>Number.isFinite(Number(id))&&typeof f==="string"):[];
          const offers=Array.isArray(entry?.mos)?entry.mos.filter(silverOffer):[];
          const initial=colors.find(x=>String(x[1]).toLowerCase()==="#ffd33f49")||colors[0];
          return {...cfg,did:entry?.mdcr?.did,colors,files,offers,colorId:initial?.[0]??"",fileId:files[0]?.[0]??"",offerId:offers[0]?String(offers[0].moid):""};
        });
        loading.remove();
        const nav=el("nav","bsh-nav"), stage=el("main","bsh-stage"), top=el("section","bsh-top"), hero=el("div","bsh-hero"), gallery=el("section","bsh-gallery"), heading=el("div","bsh-gallery-head"), galleryTitle=el("strong"), count=el("small"), grid=el("div","bsh-grid"), dock=el("footer","bsh-dock"), tools=el("div","bsh-tools");
        const avatar=document.createElement("img");avatar.className="bsh-avatar";avatar.alt="Аватар";
        const avatarBox=el("div","bsh-avatar-box");avatarBox.appendChild(avatar);
        const bio=el("div","bsh-bio"), previewLabel=el("small","","Примерка"), nickWrap=el("div","bsh-nick-wrap"), nick=el("span","bsh-nick",App.user.username||"Никнейм");
        if (App.settings.data.hideUsername) nick.style.filter = "blur(5px)";
        previewWrap=nickWrap;nickWrap.appendChild(nick);bio.append(previewLabel,nickWrap);hero.append(avatarBox,bio);top.appendChild(hero);
        attachLocalBanner(hero,null,App.user.playerObjectId);
        let avatarSrc="";
        void getAvatarImg({[PacketDataKeys.PLAYER_OBJECT_ID]:App.user.playerObjectId,[PacketDataKeys.PHOTO]:App.user.photo}).then(src=>{
          if(destroyed)return;avatarSrc=src;avatar.src=src;
          grid.querySelectorAll<HTMLImageElement>(".bsh-tile-avatar").forEach(image=>{image.src=src;});
        }).catch(()=>{});
        heading.append(galleryTitle,count);gallery.append(heading,grid);
        const colorButton=btn("bsh-setting"),termButton=btn("bsh-setting");
        const colorDot=el("span","bsh-dot"), colorText=el("span","","Цвет"),termText=el("span");
        colorButton.append(colorDot,colorText);termButton.append(termText);tools.append(colorButton,termButton);
        const summary=el("div","bsh-summary"), priceBox=el("div","bsh-price-box"), priceLabel=el("small","","Стоимость"), priceText=el("strong"),priceIcon=el("span");
        priceIcon.innerHTML=marketCoinSvg(0,21);priceBox.append(priceLabel,priceText);buy=btn("bsh-buy bfa-primary","Купить");
        summary.append(priceBox,buy);dock.append(tools,summary);stage.append(top,gallery,dock);root.append(nav,stage);
        const vip=el("section","bsh-vip-note");vip.append(el("strong","","VIP аккаунт"),el("p","","Пока не реализовано"));stage.appendChild(vip);
        const selectedColor=(state: any)=>String(state.colors.find((item: any)=>item[0]===state.colorId)?.[1]??"");
        const fileName=(state: any)=>String(state.files.find((item: any)=>item[0]===state.fileId)?.[1]??"");
        const colorName=(value: any)=>androidColorToCss(String(value));
        const patternTitle=(filename: string)=>SHOP_PREVIEW_NAMES[filename.replace(/\.json$/,"")]??filename.replace(/\.json$/,"").replace(/_/g," ");
        const setMask=(node: HTMLElement,filename: string)=>{
          const stem=filename.replace(/\.json$/,"");
          if(!Object.prototype.hasOwnProperty.call(SHOP_PREVIEW_NAMES,stem))return;
          const url="url("+JSON.stringify(new URL("username_animation_previews/"+stem+".webp",document.baseURI).href)+")";
          node.style.maskImage=url;node.style.webkitMaskImage=url;
        };
        function paintPreview(){
          if(!active||active.type===9)return;
          if(previewPlayer){previewPlayer.destroy();previewPlayer=null;}
          const color=selectedColor(active);
          const dec: any={};
          if(active.type===0&&color&&fileName(active))dec["0"]={"1":color,"2":fileName(active)};
          if(active.type===1&&color)dec["1"]={"1":color};
          if(active.type===2&&color)dec["2"]={"1":color};
          previewPlayer=renderUsernameDecorations(nickWrap,nick,dec,{
            animationPadding:isMobile()?"2px 16px":"3px 18px",animationMinHeight:isMobile()?"34px":"38px",
            animationMinWidth:isMobile()?"135px":"152px",backgroundPadding:"2px 9px",borderRadius:"9px"
          });
          if(active.type===0)applyNeutralAnimationContrast(nickWrap,dec);
          if(active.type===2||active.type===8||(!color&&active.type!==0))nick.style.color="#fff5ed";
          applyPhotoBorder(avatar,active.type===8&&color?{"8":{"1":color}}:{},isMobile()?5:6);
          colorDot.style.background=colorName(color)||"transparent";
          grid.style.setProperty("--bsh-pattern-color",colorName(color)||"#bf3745");
          const tone=active.type===0?neutralAnimationTone(color):null;
          grid.style.setProperty("--bsh-pattern-plate",tone===null?"transparent":tone>=115?"#494243":"#ded7d1");
        }
        refreshPurchase=()=>{
          if(!active||!buy)return;
          const offer=active.offers.find((item: any)=>String(item.moid)===active.offerId);
          termText.textContent=offer?duration(offer):"Нет срока";
          termButton.disabled=!active.offers.length;colorButton.disabled=!active.colors.length;
          priceText.replaceChildren();
          if(offer){priceText.append(priceIcon,document.createTextNode(format(Number(offer.mop))));}
          else priceText.textContent="Недоступно";
          const enabled=!!offer&&!!active.colorId&&(active.type!==0||!!active.fileId)&&!pending&&!purchaseBlocked;
          buy.disabled=!enabled;buy.textContent=purchaseBlocked?"Проверьте рюкзак":pending?(pending.checking?"Проверка…":"Покупка…"):"Купить";
        };
        const setSelected=()=>{
          const selected=active.type===0?active.fileId:active.colorId;
          for(const tile of Array.from(grid.querySelectorAll("button")))tile.setAttribute("aria-pressed",String(tile.dataset.option===selected));
        };
        const paintGrid=(reset=true)=>{
          const scroll=reset?0:grid.scrollTop;grid.replaceChildren();
          const options=active.type===0?active.files:active.colors;
          count.textContent=options.length+" шт.";
          if(!options.length){grid.appendChild(el("p","bsh-empty","Нет доступных вариантов"));return;}
          for(const [id,raw] of options){
            const tile=btn("bsh-tile");tile.dataset.option=id;
            const pattern=el("div","bsh-pattern");
            if(active.type===0){setMask(pattern,String(raw));const plate=el("div","bsh-pattern-plate");plate.appendChild(pattern);tile.append(plate,el("span","bsh-caption",patternTitle(String(raw))));}
            else{
              pattern.className="bsh-color-tile";
              const color=colorName(raw);
              if(active.type===8){
                const image=document.createElement("img");image.className="bsh-tile-avatar";image.alt="";if(avatarSrc)image.src=avatarSrc;
                image.style.border="3px solid "+color;pattern.appendChild(image);
              }else{
                const sample=el("span","bsh-sample",App.user.username||"Никнейм");
                if(active.type===1){sample.style.background=color;sample.style.padding="2px 6px";}
                else sample.style.textShadow="0 0 3px "+color+",0 0 7px "+color;
                pattern.appendChild(sample);
              }
              tile.classList.add("bsh-color-option");
              tile.setAttribute("aria-label","Цвет "+color.toUpperCase());
              tile.appendChild(pattern);
            }
            tile.onclick=()=>{
              if(active.type===0)active.fileId=id;else active.colorId=id;
              setSelected();paintPreview();refreshPurchase();
            };
            grid.appendChild(tile);
          }
          setSelected();grid.scrollTop=scroll;
        };
        colorButton.onclick=()=>{
          const state=active;if(!state||!state.colors.length)return;
          openShopModal(root,"ВЫБЕРИТЕ ЦВЕТ",(body,close)=>{
            body.classList.add("bsh-colors");
            for(const [id,raw] of state.colors){
              const swatch=btn("bsh-swatch");swatch.style.background=colorName(raw);
              swatch.setAttribute("aria-label",colorName(raw));swatch.setAttribute("aria-pressed",String(state.colorId===id));
              swatch.onclick=()=>{state.colorId=id;close();paintPreview();setSelected();refreshPurchase();};
              body.appendChild(swatch);
            }
          });
        };
        termButton.onclick=()=>{
          const state=active;if(!state||!state.offers.length)return;
          openShopModal(root,"ВЫБЕРИТЕ СРОК",(body,close)=>{
            body.classList.add("bsh-terms");
            for(const offer of state.offers){
              const row=btn("bsh-term");row.setAttribute("aria-pressed",String(state.offerId===String(offer.moid)));
              const cost=el("span","bsh-term-price");const coin=el("span");coin.innerHTML=marketCoinSvg(0,21);
              cost.append(coin,document.createTextNode(format(Number(offer.mop))));row.append(el("span","",duration(offer)),cost);
              row.onclick=()=>{state.offerId=String(offer.moid);close();refreshPurchase();};body.appendChild(row);
            }
          });
        };
        buy.onclick=()=>purchase(active);
        const tabButtons=states.map(state=>{
          const b=btn("bsh-tab");b.innerHTML="<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.7' stroke-linecap='round' stroke-linejoin='round' aria-hidden='true'>"+state.icon+"</svg>";
          b.appendChild(el("span","",state.tab));
          b.onclick=()=>selectTab(state);nav.appendChild(b);return b;
        });
        function selectTab(state: any){
          if(active===state)return;active=state;
          tabButtons.forEach((b,index)=>b.setAttribute("aria-pressed",String(states[index]===state)));
          const isVip=state.type===9;top.hidden=isVip;gallery.hidden=isVip;dock.hidden=isVip;vip.hidden=!isVip;
          if(isVip){if(previewPlayer){previewPlayer.destroy();previewPlayer=null;}nickWrap.querySelectorAll('[data-bafia-username-animation]').forEach(node=>node.remove());grid.replaceChildren();return;}
          galleryTitle.textContent=state.type===0?"Все анимации":"Выберите цвет";
          paintGrid();paintPreview();refreshPurchase();
        }
        selectTab(states.find(state=>state.files.length)||states.find(state=>state.colors.length)||states[0]);
      }catch(error){
        if(!destroyed&&!this.lifecycleClosed){loading.textContent="Не удалось загрузить магазин. Вернитесь назад и попробуйте снова.";console.warn("Shop load failed",error);}
      }
    })();
  }
  destroy(){
    this.shopCleanup?.();this.shopCleanup=null;super.destroy();
  }
}
