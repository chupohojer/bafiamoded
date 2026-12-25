import App from "../App";
import { getAvatarImg, getDefaultAvatar, getTexture } from "../utils/Resources";
import Dashboard from "./Dashboard";
import ProfileInfo from "../dialog/ProfileInfo";
import PacketDataKeys from "../../../core/src/PacketDataKeys";
import Screen from "./Screen";
import lottie from "lottie-web";
import arrows0 from "../assets/username_animations/arrows_0.json";
import arrows1 from "../assets/username_animations/arrows_1.json";
import arrows2 from "../assets/username_animations/arrows_2.json";
import arrows3 from "../assets/username_animations/arrows_3.json";

import gradient0 from "../assets/username_animations/gradient_0.json";
import gradient1 from "../assets/username_animations/gradient_1.json";
import gradient2 from "../assets/username_animations/gradient_2.json";

import rings0 from "../assets/username_animations/rings_0.json";
import starsPopStyle0 from "../assets/username_animations/stars_pop_style_0.json";
import dots0 from "../assets/username_animations/dots_0.json";
import dots1 from "../assets/username_animations/dots_1.json";
import skyBirds0 from "../assets/username_animations/sky_birds_0.json";

const usernameAnimations: Record<string, any> = {
    'arrows_0.json': arrows0,
    'arrows_1.json': arrows1,
    'arrows_2.json': arrows2,
    'arrows_3.json': arrows3,

    'gradient_0.json': gradient0,
    'gradient_1.json': gradient1,
    'gradient_2.json': gradient2,

    'rings_0.json': rings0,
    'stars_pop_style_0.json': starsPopStyle0,
    'dots_0.json': dots0,
    'dots_1.json': dots1,
    'sky_birds_0.json': skyBirds0
};

export default class Ratings extends Screen {
  private ratingCleanup?:()=>void;
  destroy(){this.ratingCleanup?.();super.destroy();}
  constructor() {
    super('Ratings');

    App.title = 'Рейтинги';

    this.element.id = 'bafia-ratings';
    Object.assign(this.element.style,{overflow:'hidden',height:'100%',maxHeight:'100%',display:'flex',flexDirection:'column',boxSizing:'border-box'});
    const style=document.createElement('style');
    style.textContent=`
#bafia-ratings{color:#392e2b;font-family:Arial,sans-serif;text-align:left}
#bafia-ratings .brt-header{position:relative;flex:0 0 auto;min-height:49px;display:flex;align-items:center;justify-content:center;padding:7px 43px;background:linear-gradient(180deg,#e04a54,#c4323e);color:#fff;border-bottom:1px solid #a52c36;box-sizing:border-box}
#bafia-ratings .brt-header label{font-weight:700;font-size:19px;line-height:1.2;text-align:center;white-space:normal;color:#fff;text-shadow:none}
#bafia-ratings .brt-header button{position:absolute;left:8px;top:50%;transform:translateY(-50%);height:34px;width:34px;padding:0;display:grid;place-items:center;background:#ffffff16;border:1px solid #ffffff55;border-radius:9px;box-shadow:none}
#bafia-ratings .brt-controls{flex:none;padding:11px 11px 9px;display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:7px;background:rgba(214,206,198,.88);border-bottom:1px solid #b7aaa0}
#bafia-ratings .brt-filter{min-width:0;display:flex;flex-direction:column;gap:4px;font-size:11px;font-weight:700;color:#776763;letter-spacing:.5px;text-transform:uppercase}
#bafia-ratings .brt-filter select{appearance:auto;box-sizing:border-box;width:100%;min-width:0;height:38px;border:1px solid #b6a79b;border-radius:9px;background:#e4dcd5;color:#3c3030;font-family:inherit;font-weight:700;font-size:13px;padding:0 5px;box-shadow:0 1px 2px #392a2010;cursor:pointer;text-transform:none;letter-spacing:normal}
#bafia-ratings .brt-filter select:focus-visible{outline:2px solid #b43b47;outline-offset:1px}
#bafia-ratings .brt-list{position:relative;min-height:0;flex:1 1 0%;overflow:auto;scroll-behavior:auto;overscroll-behavior:contain;padding:9px 10px;box-sizing:border-box;scrollbar-width:thin;scrollbar-color:#a48e83 transparent}
#bafia-ratings .brt-row{width:100%;max-width:780px;margin-left:auto;margin-right:auto;display:grid;grid-template-columns:minmax(29px,auto) 47px minmax(0,1fr);gap:7px;align-items:center;min-height:66px;padding:8px 10px;margin-bottom:6px;border:1px solid #bcafa4;border-radius:10px;background:rgba(224,217,210,.84);box-shadow:0 1px 2px #5436240e;box-sizing:border-box;cursor:pointer;color:#382e2b}
#bafia-ratings .brt-row:last-child{margin-bottom:0}
#bafia-ratings .brt-row:hover,#bafia-ratings .brt-row:focus-visible{border-color:#c45b64;outline:none}
#bafia-ratings .brt-own{background:#e6d0ca;border-color:#bc8586;box-shadow:inset 3px 0 #c74650}
#bafia-ratings .brt-place{font-size:17px;font-weight:700;line-height:1.1;text-align:center;color:#6d605a;font-variant-numeric:tabular-nums}
#bafia-ratings .brt-place[data-top="1"]{color:#99701e}
#bafia-ratings .brt-place[data-top="2"]{color:#666f7a}
#bafia-ratings .brt-place[data-top="3"]{color:#9c5d40}
#bafia-ratings .brt-name{font-size:16px;font-weight:700;color:inherit;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#bafia-ratings .brt-value{display:flex;align-items:baseline;gap:5px;min-width:0;font-size:13px;font-weight:600;color:#6d5c54;line-height:1.2}
#bafia-ratings .brt-value strong{font-size:16px;font-weight:700;font-variant-numeric:tabular-nums;color:#463330;white-space:nowrap}
#bafia-ratings .brt-value span{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
#bafia-ratings .brt-footer{flex:0 0 auto;display:flex;align-items:center;gap:9px;box-sizing:border-box;padding:9px 12px;background:rgba(222,210,201,.90);border-top:1px solid #b99d93;color:#463330;box-shadow:0 -2px 7px #3d2c2212}
#bafia-ratings .brt-footer[hidden]{display:none}
#bafia-ratings .brt-footer-rank{font-size:18px;font-weight:800;color:#b73945;font-variant-numeric:tabular-nums;min-width:30px;text-align:center}
#bafia-ratings .brt-footer-text{flex:1;min-width:0;display:flex;flex-direction:column;font-size:12px;color:#6d5c54}
#bafia-ratings .brt-footer-text strong{font-size:15px;color:#3d2f2c;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#bafia-ratings .brt-footer button{flex:0 0 auto;border:1px solid #ae3440;background:#ca3b47;color:#fff;border-radius:9px;padding:8px 10px;font-size:12px;font-weight:700;cursor:pointer;box-shadow:none}
#bafia-ratings .brt-state{padding:24px 13px;text-align:center;color:#f4e9df;text-shadow:0 1px 2px #312b29;font-size:14px}
`;
    this.element.appendChild(style);

    /* ================================
       ВЕРХНЯЯ ПАНЕЛЬ
    ================================ */

    const header = document.createElement('div');
    header.className = 'brt-header';
    this.element.appendChild(header);

    const back = document.createElement('button');
    back.setAttribute('aria-label','Назад');
    back.onclick = () => this.emit('back');
    header.appendChild(back);

    const backImg = document.createElement('img');
    backImg.width = 24;

    getTexture('ui/Jb.png').then(e => backImg.src = e);

    back.appendChild(backImg);

    const title = document.createElement('label');
    title.textContent = 'Опыт';
    header.appendChild(title);

    /* Возврат в главное меню */
    /* ================================
       ФИЛЬТРЫ
    ================================ */

    let selectedMetric = 'Опыт';
    let selectedPeriod = 'Сегодня';
    function androidColorToCss(color?: string) {
  if(!color) return '';

  if(/^#[0-9a-fA-F]{8}$/.test(color)) {
    const aa = color.slice(1, 3);
    const rrggbb = color.slice(3);

    return `#${rrggbb}${aa}`;
  }

  return color;
}
function recolorLottie(data: any, androidColor?: string) {
    const result = JSON.parse(JSON.stringify(data));

    if(!androidColor) {
        return result;
    }

    const cssColor = androidColorToCss(androidColor);

    if(!/^#[0-9a-fA-F]{6,8}$/.test(cssColor)) {
        return result;
    }

    const r = parseInt(cssColor.slice(1, 3), 16) / 255;
    const g = parseInt(cssColor.slice(3, 5), 16) / 255;
    const b = parseInt(cssColor.slice(5, 7), 16) / 255;
    const solidColor =
    '#' +
    Math.round(r * 255).toString(16).padStart(2, '0') +
    Math.round(g * 255).toString(16).padStart(2, '0') +
    Math.round(b * 255).toString(16).padStart(2, '0');

    function replaceColorProperty(property: any) {
        if(!property || !Array.isArray(property.k)) {
            return;
        }

        // Обычный статический цвет
        if(typeof property.k[0] === 'number') {
            property.k[0] = r;
            property.k[1] = g;
            property.k[2] = b;
            return;
        }

        // Анимированный цвет
        property.k.forEach((frame: any) => {
            if(Array.isArray(frame?.s) && frame.s.length >= 3) {
                frame.s[0] = r;
                frame.s[1] = g;
                frame.s[2] = b;
            }

            if(Array.isArray(frame?.e) && frame.e.length >= 3) {
                frame.e[0] = r;
                frame.e[1] = g;
                frame.e[2] = b;
            }
        });
    }

    function replaceGradient(gradient: any) {
        if(!gradient?.k || !gradient?.p) {
            return;
        }

        const points = Number(gradient.p);

        function replaceValues(values: any[]) {
            if(!Array.isArray(values)) {
                return;
            }

            // Каждый цветовой stop:
            // position, R, G, B
            for(let i = 0; i < points; i++) {
                const index = i * 4;

                if(index + 3 >= values.length) {
                    break;
                }

                values[index + 1] = r;
                values[index + 2] = g;
                values[index + 3] = b;
            }
        }

        const property = gradient.k;

        if(Array.isArray(property.k)) {
            if(typeof property.k[0] === 'number') {
                replaceValues(property.k);
            }
            else {
                property.k.forEach((frame: any) => {
                    if(Array.isArray(frame?.s)) {
                        replaceValues(frame.s);
                    }

                    if(Array.isArray(frame?.e)) {
                        replaceValues(frame.e);
                    }
                });
            }
        }
    }

    function walk(node: any) {
        if(!node) return;

        if(Array.isArray(node)) {
            node.forEach(walk);
            return;
        }

        if(typeof node !== 'object') {
            return;
        }
        // Solid layer Lottie
if(node.ty === 1 && typeof node.sc === 'string') {
    node.sc = solidColor;
}

        // Fill / Stroke
        if((node.ty === 'fl' || node.ty === 'st') && node.c) {
            replaceColorProperty(node.c);
        }

        // Gradient Fill / Gradient Stroke
        if(node.ty === 'gf' || node.ty === 'gs') {
            replaceGradient(node.g);
        }

        Object.values(node).forEach(walk);
    }

    walk(result);

    return result;
}
   function getRatingType() {
  if(selectedMetric === 'Побед') return 'wins';
  if(selectedMetric === 'Сыграно игр') return 'games';
  if(selectedMetric === 'Серебряных монет') return 'silverCoins';
  if(selectedMetric === 'Соревновательный') return 'matchMakingScore';

  return 'experience';
}

 
    function getRatingMode() {
  if(selectedPeriod === 'Вчера') return 'yesterday';
  if(selectedPeriod === 'Всё время') return 'all_time';

  return 'today';
}

    const filters = document.createElement('div');
    filters.className='brt-controls';
    this.element.appendChild(filters);
    function updateTitle() {
      title.textContent = selectedMetric === 'Соревновательный' ? 'Соревновательный рейтинг' : selectedMetric;
    }
    function createSelect(values:string[],currentValue:string,onSelect:(value:string)=>void) {
      const wrap=document.createElement('label');
      wrap.className='brt-filter';
      wrap.textContent=values.length===5?'Показатель':'Период';
      const select=document.createElement('select');
      select.setAttribute('aria-label',wrap.textContent);
      for(const value of values){const option=document.createElement('option');option.value=value;option.textContent=value;select.appendChild(option);}
      select.value=currentValue;
      select.onchange=()=>{onSelect(select.value);updateTitle();};
      wrap.appendChild(select);
      return wrap;
    }

    const metricSelect = createSelect(
      [
        'Опыт',
        'Побед',
        'Сыграно игр',
        'Серебряных монет',
        'Соревновательный'
      ],
      selectedMetric,
      value => {
  selectedMetric = value;
  loadRating();
}
    );

    const periodSelect = createSelect(
      [
        'Сегодня',
        'Вчера',
        'Всё время'
      ],
      selectedPeriod,
      value => {
  selectedPeriod = value;
    loadRating();
}
    );

    filters.appendChild(metricSelect);
    filters.appendChild(periodSelect);
        /* ================================
       СПИСОК РЕЙТИНГА
    ================================ */

    const ratingList = document.createElement('div');

    ratingList.className='brt-list';
    this.element.appendChild(ratingList);
    const footer=document.createElement('div');footer.className='brt-footer';footer.hidden=true;
    this.element.appendChild(footer);
    let ownRow:HTMLElement|null=null;
    function syncFooter() {
      if(!ownRow){footer.hidden=true;return;}
      const row=ownRow.getBoundingClientRect(),list=ratingList.getBoundingClientRect();
      // Include footer's reserved height when deciding whether the original row would already be visible.
      const expandedBottom=list.bottom+(footer.hidden?0:footer.getBoundingClientRect().height);
      footer.hidden=row.top>=list.top&&row.bottom<=expandedBottom+1;
    }
    ratingList.addEventListener('scroll',syncFooter,{passive:true});
    this.on('resize',syncFooter);
    const animations:any[]=[];
    let disposed=false,loadingRating=false,pendingRating=false;
    this.ratingCleanup=()=>{disposed=true;avatarObserver?.disconnect();for(const animation of animations)animation.destroy();animations.length=0;};

    /*
      Long leaderboard avatar loading:
      only visible/nearby rows are requested.
      The real image is assigned the instant it finishes loading.
    */
    const avatarLoaders =
      new WeakMap<
        HTMLImageElement,
        () => void
      >();

    const avatarObserver =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(
            entries => {
              for(const entry of entries) {
                if(!entry.isIntersecting)
                  continue;

                const img =
                  entry.target as HTMLImageElement;

                avatarObserver?.unobserve(img);

                const load =
                  avatarLoaders.get(img);

                avatarLoaders.delete(img);
                load?.();
              }
            },
            {
              root: ratingList,
              rootMargin: "500px 0px",
              threshold: 0.01
            }
          )
        : null;

        /* ================================
       ЗАГРУЗКА НАСТОЯЩЕГО РЕЙТИНГА
    ================================ */

    async function loadRating() {
      if(disposed)return;
      if(loadingRating){pendingRating=true;return;}
      loadingRating=true;
      const requestMode=getRatingMode(),requestType=getRatingType(),requestMetric=selectedMetric;
      avatarObserver?.disconnect();
      for(const animation of animations)animation.destroy();animations.length=0;
      ownRow=null;footer.hidden=true;footer.replaceChildren();
      ratingList.innerHTML = '';

      const loading = document.createElement('div');
      loading.textContent = 'Загрузка рейтинга...';
      loading.className='brt-state';

      ratingList.appendChild(loading);

      try {
  App.server.send(PacketDataKeys.GET_RATING, {
    [PacketDataKeys.RATING_MODE]: requestMode,
    [PacketDataKeys.RATING_TYPE]: requestType
  });

  const data =
    await App.server.awaitPacket(PacketDataKeys.RATING);

  if(disposed||pendingRating)return;
  const users = data[PacketDataKeys.RATING_USERS_LIST] as any[];
  if(!Array.isArray(users))throw new Error('Некорректный ответ');

  ratingList.innerHTML = '';ratingList.scrollTop=0;
  if(!users.length){const empty=document.createElement('div');empty.className='brt-state';empty.textContent='В этом рейтинге пока нет игроков';ratingList.appendChild(empty);}

        users.forEach((user, index) => {

          /* Карточка игрока */

          const playerRow = document.createElement('div');

          const playerId=user[PacketDataKeys.PLAYER_OBJECT_ID];
          const isOwn=!!App.user?.playerObjectId && playerId===App.user.playerObjectId;
          playerRow.className='brt-row'+(isOwn?' brt-own':'');
          playerRow.tabIndex=0;playerRow.setAttribute('role','button');
          playerRow.onclick=()=>ProfileInfo(playerId);
          playerRow.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();playerRow.click();}};
          if(isOwn)ownRow=playerRow;

          ratingList.appendChild(playerRow);


          /* Аватар */

          const avatarWrap = document.createElement('div');

          avatarWrap.style.position = 'relative';
          avatarWrap.style.width = '47px';
          avatarWrap.style.height = '47px';

          playerRow.appendChild(avatarWrap);

          const avatar = document.createElement('img');

          avatar.style.width = '47px';
          avatar.style.height = '47px';
          avatar.style.objectFit = 'cover';
          avatar.style.borderRadius = '50%';
          avatar.style.background = '#777';

          avatar.dataset.bafiaAvatarId =
            String(
              user[PacketDataKeys.PLAYER_OBJECT_ID] ??
              user[PacketDataKeys.OBJECT_ID] ??
              ""
            );

          /*
  8 = PhotoBorder
*/

const avatarDecorations = user.dcrs ?? {};
const photoBorder = avatarDecorations['8'];

if(photoBorder?.['1']) {
  avatar.style.border =
    `3px solid ${androidColorToCss(photoBorder['1'])}`;

  avatar.style.boxSizing = 'border-box';
}

          avatarWrap.appendChild(avatar);

          const photo =
            user[PacketDataKeys.PHOTO];

          const avatarUser = {
            [PacketDataKeys.PLAYER_OBJECT_ID]:
              user[PacketDataKeys.PLAYER_OBJECT_ID],

            [PacketDataKeys.OBJECT_ID]:
              user[PacketDataKeys.OBJECT_ID],

            [PacketDataKeys.PHOTO]:
              photo,
          };

          /*
            Show a local avatar immediately. The real photo replaces it
            in-place as soon as that request completes — no reload needed.
          */
          getDefaultAvatar()
            .then(src => {
              if(!avatar.src)
                avatar.src = src;
            })
            .catch(() => {});

          const loadRealAvatar = () => {
            getAvatarImg(
              avatarUser,
              { foreground: true }
            )
              .then(src => {
                if(src)
                  avatar.src = src;
              })
              .catch(() => {});
          };

          if(avatarObserver) {
            avatarLoaders.set(
              avatar,
              loadRealAvatar
            );

            avatarObserver.observe(
              avatar
            );
          } else {
            loadRealAvatar();
          }


          /* Онлайн */

          const online = document.createElement('span');

          online.style.position = 'absolute';
          online.style.left = '-2px';
          online.style.top = '-2px';
          online.style.width = '10px';
          online.style.height = '10px';

          online.style.background =
            Number(user[PacketDataKeys.IS_ONLINE]) === 1
              ? '#7fe12d'
              : '#8d8d8d';

          online.style.border = '2px solid white';
          online.style.borderRadius = '50%';

          avatarWrap.appendChild(online);


          /* Ник + опыт */

          const playerInfo = document.createElement('div');

          playerInfo.style.display = 'flex';
          playerInfo.style.flexDirection = 'column';
          playerInfo.style.alignItems = 'flex-start';
          playerInfo.style.paddingLeft = '2px';
          playerInfo.style.minWidth = '0';

          playerRow.appendChild(playerInfo);


          const playerNameRow = document.createElement('div');

playerNameRow.style.display = 'flex';
playerNameRow.style.alignItems = 'center';
playerNameRow.style.gap = '4px';
playerNameRow.style.minWidth = '0';
playerNameRow.style.maxWidth = '100%';

playerInfo.appendChild(playerNameRow);
          const playerName = document.createElement('div');

          playerName.textContent =
            user[PacketDataKeys.USERNAME];

          playerName.className='brt-name';
          playerName.style.fontWeight = 'bold';
          playerName.style.maxWidth = '100%';
          playerName.style.overflow = 'hidden';
          playerName.style.textOverflow = 'ellipsis';
          playerName.style.whiteSpace = 'nowrap';
          const decorations = user.dcrs ?? {};

/*
  1 = UsernameBackground
  2 = UsernameShadow
  3 = UsernameText
*/

const usernameBackground = decorations['1'];
const usernameShadow = decorations['2'];
const usernameText = decorations['3'];


/* Цвет текста */

if(usernameText?.['1']) {
  playerName.style.color =
    androidColorToCss(usernameText['1']);
}


/* Тень ника */

if(usernameShadow?.['1']) {
  const shadowColor =
    androidColorToCss(usernameShadow['1']);

  playerName.style.textShadow =
    `0 1px 4px ${shadowColor}`;
}

          const playerNameWrap = document.createElement('div');

playerNameWrap.style.position = 'relative';
playerNameWrap.style.display = 'inline-flex';
playerNameWrap.style.alignItems = 'center';
playerNameWrap.style.width = 'fit-content';
playerNameWrap.style.flexShrink = '1';
playerNameWrap.style.minWidth='0';
playerNameWrap.style.maxWidth='100%';
playerNameWrap.style.overflow = 'hidden';
playerNameWrap.style.borderRadius = '10px';
playerNameWrap.style.boxSizing = 'border-box';

playerNameRow.appendChild(playerNameWrap);
playerNameWrap.appendChild(playerName);
if(usernameBackground?.['1']) {
    playerNameWrap.style.background =
        androidColorToCss(usernameBackground['1']);

    playerNameWrap.style.padding = '2px 8px';
    playerNameWrap.style.borderRadius = '8px';
}
          const usernameAnimation = user.dcrs?.['0'];

if(usernameAnimation?.['2'] && usernameAnimations[usernameAnimation['2']]) {

   
    /*
   
      Same Android-like animation plate as shared Decorations.ts.
   
      Explicit UsernameBackground keeps its server color.
   
    */
   
    if(!usernameBackground?.['1']) {
   
        playerNameWrap.style.background =
   
            'rgba(190, 190, 190, 0.55)';
   
    }

   
    playerNameWrap.style.padding = '2px 16px';
    playerNameWrap.style.minHeight = '32px';

    const animationLayer = document.createElement('div');
    animationLayer.style.position = 'absolute';
    animationLayer.style.left = '0';
    animationLayer.style.right = '0';
    animationLayer.style.top = '0';
    animationLayer.style.bottom = '0';
    animationLayer.style.width = '100%';
    animationLayer.style.height = '100%';
    animationLayer.style.borderRadius = 'inherit';
    animationLayer.style.overflow = 'hidden';
    animationLayer.style.pointerEvents = 'none';
    animationLayer.style.zIndex = '0';

    playerName.style.position = 'relative';
    playerName.style.zIndex = '1';

    playerNameWrap.insertBefore(animationLayer, playerName);
    playerName.style.position = 'relative';
    playerName.style.zIndex = '2';

    animationLayer.style.zIndex = '1';


    
    const animationData =
    usernameAnimations[usernameAnimation?.['2']];

const animation = lottie.loadAnimation({
    container: animationLayer,
    renderer: 'svg',
    loop: true,
    autoplay: true,

    rendererSettings: {
        preserveAspectRatio: 'none'
    },

    animationData: JSON.parse(JSON.stringify(animationData))
});

    animations.push(animation);
    const speed =
        Number(usernameAnimation['3'] ?? 100) / 100;

    const alpha =
        Number(usernameAnimation['0'] ?? 100) / 100;


        animation.setSpeed(speed);
    animationLayer.style.opacity = `${alpha}`;
    const animationColor =
    androidColorToCss(usernameAnimation['1']);

if(animationColor) {
    animation.addEventListener('DOMLoaded', () => {
        const svg =
            animationLayer.querySelector('svg');

        if(!svg) return;

        const rootGroup =
            svg.querySelector('g');

        if(!rootGroup) return;

        const ns =
            'http://www.w3.org/2000/svg';

        let defs =
            svg.querySelector('defs');

        if(!defs) {
            defs = document.createElementNS(ns, 'defs');
            svg.insertBefore(defs, svg.firstChild);
        }

        const filter =
            document.createElementNS(ns, 'filter');

        const filterId =
            `usernameTint_${index}_${Math.random()
                .toString(36)
                .slice(2)}`;

        filter.setAttribute('id', filterId);
        filter.setAttribute('x', '-50%');
        filter.setAttribute('y', '-50%');
        filter.setAttribute('width', '200%');
        filter.setAttribute('height', '200%');

        const flood =
            document.createElementNS(ns, 'feFlood');

        flood.setAttribute(
            'flood-color',
            animationColor
        );

        flood.setAttribute(
            'result',
            'tintColor'
        );

        const composite =
            document.createElementNS(
                ns,
                'feComposite'
            );

        composite.setAttribute(
            'in',
            'tintColor'
        );

        composite.setAttribute(
            'in2',
            'SourceAlpha'
        );

        composite.setAttribute(
            'operator',
            'in'
        );

        filter.appendChild(flood);
        filter.appendChild(composite);
        defs.appendChild(filter);

        rootGroup.setAttribute(
            'filter',
            `url(#${filterId})`
        );
    });
}


} 

const vipVariant = user.v;

if(vipVariant) {
  const vip = document.createElement('span');

  vip.textContent =
  vipVariant === '1'
    ? '👑'
    : vipVariant;
  vip.style.fontSize = '15px';
  vip.style.flexShrink = '0';

  playerNameRow.appendChild(vip);
}

          const playerValue=document.createElement('div');playerValue.className='brt-value';
          const ratingLabel=requestMetric==='Соревновательный'?'Очки рейтинга':requestMetric;
          const actualValue=user[PacketDataKeys.RATING_VALUE] ?? 0;
          const value=document.createElement('strong');value.textContent=String(actualValue);
          const label=document.createElement('span');label.textContent=ratingLabel;
          playerValue.append(value,label);playerInfo.appendChild(playerValue);
          const playerPlace=document.createElement('div');playerPlace.className='brt-place';
          playerPlace.textContent=String(index+1);if(index<3)playerPlace.dataset.top=String(index+1);
          playerRow.prepend(playerPlace);
          if(isOwn){
            const rank=document.createElement('span');rank.className='brt-footer-rank';rank.textContent='#'+(index+1);
            const details=document.createElement('div');details.className='brt-footer-text';
            const heading=document.createElement('strong');heading.textContent='Ваше место';
            const info=document.createElement('span');info.textContent=String(actualValue)+' · '+ratingLabel;
            details.append(heading,info);
            const jump=document.createElement('button');jump.textContent='Перейти';let jumpGeneration=0;
            jump.onclick=()=>{
              const generation=++jumpGeneration;
              let scale=0,attempts=0;
              const valid=()=>generation===jumpGeneration&&!disposed&&ownRow===playerRow&&ratingList.contains(playerRow);
              const measure=()=>{
                const row=playerRow.getBoundingClientRect(),list=ratingList.getBoundingClientRect();
                return {row,list,visible:row.top>=list.top-1&&row.bottom<=list.bottom+1,
                  delta:(row.top+row.bottom-list.top-list.bottom)/2};
              };
              const move=(amount:number)=>{
                const before=playerRow.getBoundingClientRect().top,start=ratingList.scrollTop;
                ratingList.scrollTop=Math.max(0,start+amount);
                const units=ratingList.scrollTop-start;
                const pixels=before-playerRow.getBoundingClientRect().top;
                if(Math.abs(units)>.25&&Math.abs(pixels)>.25&&pixels/units>0)
                  scale=pixels/units;
              };
              const correct=()=>{
                if(!valid())return;
                const current=measure();
                if(current.visible){syncFooter();return;}
                // Calibrate against a small actual movement, in the direction of the row.
                // Native scroll bounds clamp the probe; try the opposite if at an edge.
                if(!scale){
                  const direction=current.delta>=0?1:-1;
                  move(32*direction);
                  if(!scale)move(-32*direction);
                }
                const next=measure();
                if(!next.visible){
                  const fallback=next.list.height/ratingList.clientHeight;
                  const ratio=scale||(Number.isFinite(fallback)&&fallback>0?fallback:1);
                  move(next.delta/ratio);
                }
                syncFooter();
                // The footer can collapse as the target becomes visible, and layout/scroll
                // updates can settle on the next frame. Verify against the final viewport.
                if(valid()&&!measure().visible&&++attempts<5)requestAnimationFrame(correct);
              };
              correct();
            };
            footer.replaceChildren(rank,details,jump);
          }
        });
        syncFooter();

      } catch(error) {
        if(disposed||pendingRating)return;
        ownRow=null;footer.hidden=true;ratingList.innerHTML = '';

        const errorText = document.createElement('div');
        errorText.textContent = `Ошибка загрузки рейтинга: ${error}`;
        errorText.className='brt-state';

        ratingList.appendChild(errorText);
      } finally {
        loadingRating=false;
        if(pendingRating&&!disposed){pendingRating=false;void loadRating();}
      }
    }

    loadRating();
    this.on('back', () => {
      App.screen = new Dashboard();
    });
  }
}