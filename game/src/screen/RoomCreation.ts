import fs from "../../../core/src/fs/fs";
import PacketDataKeys from "../../../core/src/PacketDataKeys";
import md5salt from "../../../core/src/utils/md5";
import { isIOS, isMobile } from "../../../core/src/utils/mobile";
import { getZoom } from "../../../core/src/utils/utils";
import App from "../App";
import { Role } from "../enums";
import { getRoleImg, getTexture } from "../utils/Resources";
import Room from "./Room";
import Rooms from "./Rooms";
import Screen from "./Screen";

export default class RoomCreation extends Screen {
  data!: {
    title: string
    dayTime: number
    minPlayers: number
    maxPlayers: number
    minLevel: number
    selectedRoles: Role[]
    password: string
    vip: boolean
  }

  private keyboardCleanup?: () => void;

  constructor(){
    super('RoomCreation');

    App.title = 'Создание комнаты';

    /*
      Same stable viewport model as the working iPhone chats.
      The page itself stays fixed; only the form below the header scrolls.
    */
    this.element.style.position = 'relative';
    this.element.style.width = '100%';
    this.element.style.height = App.height + 'px';
    this.element.style.maxHeight = App.height + 'px';
    this.element.style.display = 'flex';
    this.element.style.flexDirection = 'column';
    this.element.style.overflow = 'hidden';
    this.element.style.boxSizing = 'border-box';
    this.element.style.transformOrigin = 'top left';
    this.element.id='bafia-room-create';
    const visualStyle=document.createElement('style');visualStyle.textContent=`#bafia-room-create{color:#32292a;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif}
#bafia-room-create .bfc-header{display:flex;align-items:center;gap:10px;min-height:48px;height:auto;padding:5px 12px;box-sizing:border-box;background:linear-gradient(105deg,#c73b44,#a92a34);border-bottom:1px solid #973039;color:#fff5ef}
#bafia-room-create .bfc-header .back{display:grid;place-items:center;width:40px;height:40px;min-height:40px;padding:0;margin:0;flex:0 0 40px;border:1px solid #ec8d8e75;border-radius:10px;background:#9c26346b;box-shadow:none;cursor:pointer;touch-action:manipulation}
#bafia-room-create .bfc-header .back:enabled:hover,#bafia-room-create .bfc-header .back:enabled:active{background:#90232ec9;transform:none}
#bafia-room-create .bfc-header label{min-width:0;flex:1;font-size:18px;line-height:1.15;font-weight:750;color:#fff5ef;margin:0}
#bafia-room-create .bfc-form{display:flex;flex-direction:column;align-items:center;justify-content:flex-start;gap:8px;padding:9px 10px;flex:1 1 auto;min-height:0;overflow-x:hidden;overflow-y:auto;box-sizing:border-box;background:transparent;scrollbar-width:thin;scrollbar-color:#ac9c96 #3b3939;overscroll-behavior:contain}
#bafia-room-create .bfc-card{width:min(100%,560px);box-sizing:border-box;border:1px solid #d3bfb6;border-radius:11px;background:rgba(224,215,208,.86);padding:10px;flex:none;display:flex;flex-direction:column;gap:7px}
#bafia-room-create .bfc-heading{margin:0;font-size:15px;color:#513238;font-weight:750;line-height:1.2;display:flex;align-items:center;gap:6px}
#bafia-room-create .bfc-heading:before{content:'';display:block;width:3px;height:14px;border-radius:2px;background:#c23b47}
#bafia-room-create .bfc-label{display:block;font-size:12px;font-weight:650;color:#685254;line-height:1.25}
#bafia-room-create .bfc-card input.bfc-field{display:block;width:100%;box-sizing:border-box;height:40px;min-height:40px;margin:0;padding:0 11px;font-size:16px;color:#342a2b;border:1px solid #d1bdb3;border-radius:9px;background:#e5ded7;outline:none}
#bafia-room-create .bfc-card input.bfc-field:focus{border-color:#c15360;box-shadow:0 0 0 1px #d4a1a6}
#bafia-room-create .bfc-card input.bfc-field::placeholder{color:#93827b}
#bafia-room-create .bfc-fields{display:grid;gap:6px}
#bafia-room-create .bfc-metric-row{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}
#bafia-room-create .bfc-step{display:flex;flex-direction:column;min-width:0;gap:4px}
#bafia-room-create .bfc-stepper{display:grid;grid-template-columns:32px minmax(0,1fr) 32px;gap:2px;min-width:0;box-sizing:border-box;padding:3px;border:1px solid #d1bdb3;border-radius:9px;background:#dfd7d0;align-items:center}
#bafia-room-create button.bfc-step-btn{display:grid;place-items:center;width:32px;height:34px;padding:0;margin:0;border:1px solid #dfc9bf;background:#ecdcd4;color:#812e3b;border-radius:7px;box-shadow:none;font-size:22px;font-weight:650;line-height:1;cursor:pointer;touch-action:manipulation}
#bafia-room-create button.bfc-step-btn:enabled:hover,#bafia-room-create button.bfc-step-btn:enabled:active{background:#dfc1bc;transform:none}
#bafia-room-create button.bfc-step-btn:disabled{background:#f4efea;color:#b6a8a2;border-color:#eaded4;cursor:default}
#bafia-room-create select.bfc-value{width:100%;min-width:0;height:34px;box-sizing:border-box;border:0;border-radius:5px;background:#dfd7d0;color:#533039;font:700 16px/1 Arial,sans-serif;text-align:center;text-align-last:center;padding:0 2px;appearance:none;-webkit-appearance:none;cursor:pointer}
#bafia-room-create .bfc-single{max-width:190px;min-width:140px}
#bafia-room-create .bfc-level-row{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;padding-top:1px}
#bafia-room-create .bfc-level-row .bfc-stepper{min-width:125px}
#bafia-room-create .bfc-role-title{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:1px 0 0;color:#6b4b50;font-size:12px;font-weight:750}
#bafia-room-create .bfc-role-title.bfc-mafia{color:#a32e3d}
#bafia-room-create .bfc-role-title.bfc-civilian{color:#526449}
#bafia-room-create .bfc-count{font-size:11px;font-weight:650;color:#78645e}
#bafia-room-create .bfc-role-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px}
#bafia-room-create .bfc-role,#bafia-room-create .bfc-vip{display:flex;align-items:center;gap:6px;padding:4px 6px;box-sizing:border-box;min-width:0;min-height:43px;border:1px solid #ddcfc4;border-radius:8px;background:#e3dad3;cursor:pointer;touch-action:manipulation}
#bafia-room-create .bfc-role.bfc-selected,#bafia-room-create .bfc-vip.bfc-selected{border-color:#c56b73;background:#f4dfe0}
#bafia-room-create .bfc-role img{width:25px;height:34px;object-fit:contain;flex:0 0 25px}
#bafia-room-create .bfc-vip img{width:26px;height:26px;object-fit:contain;flex:0 0 26px}
#bafia-room-create .bfc-role-name{font-size:13px;line-height:1.12;font-weight:650;color:#45363a;min-width:0;overflow-wrap:anywhere;flex:1}
#bafia-room-create .bfc-card input.bfc-check{flex:0 0 19px;width:19px;height:19px;margin:0;padding:0;accent-color:#b33444;cursor:pointer;zoom:1}
#bafia-room-create .bfc-actions{height:64px;flex:0 0 64px;padding:7px 9px;display:flex;align-items:center;justify-content:center;box-sizing:border-box;background:#353133;box-shadow:inset 0 1px #564349}
#bafia-room-create button.bfc-create{width:100%;max-width:560px;height:50px;min-height:50px;box-sizing:border-box;margin:0;padding:0 12px;display:flex;align-items:center;justify-content:center;gap:8px;border:1px solid #a12d37;border-radius:10px;background:linear-gradient(140deg,#d94751,#b92e3b);color:#fff8f2;font-size:17px;font-weight:750;line-height:1.2;box-shadow:0 2px 4px #20151b50;cursor:pointer;touch-action:manipulation}
#bafia-room-create button.bfc-create:enabled:hover,#bafia-room-create button.bfc-create:enabled:active{background:#a92b35;transform:none}
#bafia-room-create button:focus-visible,#bafia-room-create select:focus-visible,#bafia-room-create input.bfc-check:focus-visible{outline:2px solid #d27883;outline-offset:1px}
@media(max-width:340px){#bafia-room-create .bfc-card{padding:8px}#bafia-room-create .bfc-role{gap:4px;padding:4px}#bafia-room-create .bfc-role-name{font-size:12px}#bafia-room-create .bfc-stepper{grid-template-columns:28px minmax(0,1fr) 28px}#bafia-room-create button.bfc-step-btn{width:28px}}
`;this.element.appendChild(visualStyle);

    
    
    
    const header = document.createElement('div');
    header.className = 'header bfc-header';
    header.style.flexShrink = '0';
    this.element.appendChild(header);
    const back = document.createElement('button');
    back.className = 'back';
    back.onclick = () => this.emit('back');
    header.appendChild(back);
    const backImg = document.createElement('img');
    backImg.width = 24;
    getTexture(`ui/Jb.png`).then(e => backImg.src = e);
    back.appendChild(backImg);
    const title = document.createElement('label');
    title.textContent = 'Создание комнаты';
    header.appendChild(title);
    
    this.on('back', () => {
      const active =
        document.activeElement as HTMLElement | null;

      if(
        active &&
        typeof active.blur === 'function'
      ) {
        active.blur();
      }

      this.keyboardCleanup?.();
      App.screen = new Rooms();
    });

    this.data = App.settings.data.roomCreate;

    this.init();
  }

  createRoom(data: {
    title: string
    dayTime: number
    minPlayers: number
    maxPlayers: number
    minLevel: number
    selectedRoles: Role[]
    password?: string
    vip: boolean
  }){
    if (this.lifecycleClosed || App.screen !== this) return;
    if (!App.server.send(PacketDataKeys.ROOM_CREATE, {
      [PacketDataKeys.TOKEN]: App.user.token,
      [PacketDataKeys.USER_OBJECT_ID]: App.user.objectId,
      [PacketDataKeys.ROOM]: {
        [PacketDataKeys.TITLE]: data.title,
        [PacketDataKeys.DAYTIME]: 0,
        [PacketDataKeys.MIN_PLAYERS]: data.minPlayers,
        [PacketDataKeys.MAX_PLAYERS]: data.maxPlayers,
        [PacketDataKeys.MIN_LEVEL]: data.minLevel,
        [PacketDataKeys.SELECTED_ROLES]: data.selectedRoles,
        [PacketDataKeys.PASSWORD]: data.password ? md5salt(data.password) : '',
        [PacketDataKeys.VIP_ENABLED]: data.vip
      }
    })) {
      this.networkError("Не удалось отправить запрос создания комнаты.");
      return;
    }
    App.screen = new Room('', {
      sendRoomEnter: false,
      creationAccountId: App.user.objectId
    });
  }


  private setupIOSKeyboard(
    form: HTMLDivElement,
    inputs: HTMLInputElement[]
  ){
    /*
      Same proven iPhone behavior as PrivateChat / GlobalChat / Room.

      Home Screen icon (standalone): 20px native-accessory clearance.
      Normal Safari: 30px, but only after the keyboard is really opening.

      This keeps the first tap from moving the field under the finger,
      which was the cause of the "first tap jumps, second tap opens" bug.
    */
    if(
      !isMobile() ||
      !isIOS()
    ) {
      return;
    }

    const viewport =
      window.visualViewport;

    if(!viewport)
      return;

    const isStandaloneMode =
      window.matchMedia(
        '(display-mode: standalone)'
      ).matches ||
      (
        (navigator as any).standalone ===
        true
      );

    let keyboardFocused = false;
    let activeInput: HTMLInputElement | null = null;

    let viewportRaf = 0;
    let baselineRefreshTimer = 0;
    let keyboardOpenTransitionTimer = 0;
    let blurTimer = 0;

    let stableKeyboardInset = 0;
    let restoringKeyboardScroll = false;

    const appZoom = () => {
      const zoom =
        Number(App.zoom);

      return (
        Number.isFinite(zoom) &&
        zoom > 0.05
      )
        ? zoom
        : 1;
    };

    const iosAccessoryGapLogical = () => {
      const visualGapPx =
        isStandaloneMode
          ? 20
          : 30;

      return visualGapPx / appZoom();
    };

    const readVisibleBottom = () => {
      const offsetTop =
        Math.max(
          0,
          Number(viewport.offsetTop) || 0
        );

      const height =
        Math.max(
          0,
          Number(viewport.height) || 0
        );

      return offsetTop + height;
    };

    let closedVisibleBottom =
      readVisibleBottom();

    const refreshClosedBaseline = () => {
      if(keyboardFocused)
        return;

      const value =
        readVisibleBottom();

      if(
        Number.isFinite(value) &&
        value > 300
      ) {
        closedVisibleBottom =
          value;
      }
    };

    const ensureActiveInputVisible = () => {
      requestAnimationFrame(() => {
        if(
          !activeInput ||
          document.activeElement !== activeInput
        ) {
          return;
        }

        const formRect =
          form.getBoundingClientRect();

        const inputRect =
          activeInput.getBoundingClientRect();

        const safeTop =
          formRect.top + 12;

        const safeBottom =
          formRect.bottom - 12;

        if(inputRect.bottom > safeBottom) {
          form.scrollTop +=
            (
              inputRect.bottom -
              safeBottom
            ) / appZoom();
        } else if(inputRect.top < safeTop) {
          form.scrollTop -=
            (
              safeTop -
              inputRect.top
            ) / appZoom();
        }
      });
    };

    const startKeyboardOpenTransition = () => {
      if(isStandaloneMode)
        return;

      window.clearTimeout(
        keyboardOpenTransitionTimer
      );

      this.element.style.transition =
        'padding-bottom 120ms ease-out';

      keyboardOpenTransitionTimer =
        window.setTimeout(
          () => {
            this.element.style.transition =
              '';
          },
          420
        );
    };

    const stopKeyboardOpenTransition = () => {
      window.clearTimeout(
        keyboardOpenTransitionTimer
      );

      this.element.style.transition =
        '';
    };

    const normalLayout = () => {
      this.element.style.height =
        App.height + 'px';

      this.element.style.maxHeight =
        App.height + 'px';

      this.element.style.transform =
        'translate3d(0, 0, 0)';

      this.element.style.paddingBottom =
        '0px';

      window.scrollTo(0, 0);

      const scrollingElement =
        document.scrollingElement;

      if(scrollingElement) {
        scrollingElement.scrollTop = 0;
        scrollingElement.scrollLeft = 0;
      }

      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    };

    const applyStableKeyboardInset = () => {
      this.element.style.height =
        App.height + 'px';

      this.element.style.maxHeight =
        App.height + 'px';

      this.element.style.transform =
        'translate3d(0, 0, 0)';

      this.element.style.paddingBottom =
        `${Math.ceil(
          stableKeyboardInset
        )}px`;

      ensureActiveInputVisible();
    };

    const restoreKeyboardScrollOrigin = () => {
      if(
        !keyboardFocused ||
        restoringKeyboardScroll
      ) {
        return;
      }

      const scrollingElement =
        document.scrollingElement;

      const currentScroll =
        Math.max(
          window.scrollY || 0,
          scrollingElement?.scrollTop || 0
        );

      if(currentScroll <= 0)
        return;

      restoringKeyboardScroll =
        true;

      if(scrollingElement)
        scrollingElement.scrollTop = 0;

      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;

      window.scrollTo(0, 0);

      queueMicrotask(() => {
        restoringKeyboardScroll =
          false;
      });
    };

    const keyboardLayout = () => {
      if(
        !keyboardFocused ||
        !activeInput
      ) {
        normalLayout();
        return;
      }

      const offsetTop =
        Math.max(
          0,
          Number(viewport.offsetTop) || 0
        );

      const pageScroll =
        Math.max(
          window.scrollY || 0,
          document.scrollingElement?.scrollTop || 0
        );

      if(
        pageScroll > 1 ||
        offsetTop > 1
      ) {
        restoreKeyboardScrollOrigin();
        applyStableKeyboardInset();
        return;
      }

      cancelAnimationFrame(
        viewportRaf
      );

      viewportRaf =
        requestAnimationFrame(() => {
          const rafOffsetTop =
            Math.max(
              0,
              Number(viewport.offsetTop) || 0
            );

          const rafPageScroll =
            Math.max(
              window.scrollY || 0,
              document.scrollingElement?.scrollTop || 0
            );

          if(
            rafPageScroll > 1 ||
            rafOffsetTop > 1
          ) {
            restoreKeyboardScrollOrigin();
            applyStableKeyboardInset();
            return;
          }

          const visibleHeight =
            Math.max(
              260,
              Number(viewport.height) ||
                App.height
            );

          const keyboardInset =
            Math.max(
              0,
              closedVisibleBottom -
                visibleHeight
            );

          /*
            In Safari focus arrives before the keyboard is visible.
            Don't move the field during that first focus tap.
          */
          const accessoryGap =
            (
              isStandaloneMode ||
              keyboardInset > 90
            )
              ? iosAccessoryGapLogical()
              : 0;

          stableKeyboardInset =
            Math.max(
              0,
              Math.min(
                App.height * 0.65,
                keyboardInset +
                  accessoryGap
              )
            );

          applyStableKeyboardInset();
        });
    };

    const onViewportChange = () => {
      if(!keyboardFocused)
        return;

      if(
        (window.scrollY || 0) > 1 ||
        (Number(viewport.offsetTop) || 0) > 1
      ) {
        restoreKeyboardScrollOrigin();
        applyStableKeyboardInset();
        return;
      }

      keyboardLayout();
    };

    const onKeyboardWindowScroll = () => {
      if(keyboardFocused)
        restoreKeyboardScrollOrigin();
    };

    const onInputFocus =
      (event: FocusEvent) => {
        refreshClosedBaseline();

        activeInput =
          event.currentTarget as
            HTMLInputElement;

        keyboardFocused =
          true;

        stableKeyboardInset =
          0;

        startKeyboardOpenTransition();
        keyboardLayout();

        for(const delay of [
          60,
          180,
          320
        ]) {
          window.setTimeout(
            keyboardLayout,
            delay
          );
        }
      };

    const onInputBlur = () => {
      /*
        Switching title -> password should not collapse the whole layout
        for one frame, so wait until the next active element is known.
      */
      window.clearTimeout(
        blurTimer
      );

      blurTimer =
        window.setTimeout(
          () => {
            const next =
              document.activeElement;

            if(
              next instanceof HTMLInputElement &&
              inputs.includes(next)
            ) {
              activeInput = next;
              return;
            }

            keyboardFocused = false;
            activeInput = null;
            stableKeyboardInset = 0;
            restoringKeyboardScroll = false;

            stopKeyboardOpenTransition();
            normalLayout();

            window.clearTimeout(
              baselineRefreshTimer
            );

            for(const delay of [
              50,
              140,
              280,
              480,
              750
            ]) {
              window.setTimeout(
                normalLayout,
                delay
              );
            }

            baselineRefreshTimer =
              window.setTimeout(
                () => {
                  refreshClosedBaseline();
                  normalLayout();
                },
                850
              );
          },
          0
        );
    };

    for(const input of inputs) {
      input.addEventListener(
        'focus',
        onInputFocus
      );

      input.addEventListener(
        'blur',
        onInputBlur
      );
    }

    window.addEventListener(
      'scroll',
      onKeyboardWindowScroll,
      {
        capture: true,
        passive: true
      }
    );

    viewport.addEventListener(
      'resize',
      onViewportChange
    );

    viewport.addEventListener(
      'scroll',
      onViewportChange
    );

    this.on('resize', () => {
      if(keyboardFocused)
        keyboardLayout();
      else
        normalLayout();
    });

    const onVisibilityChange = () => {
      if(
        document.visibilityState ===
          'visible' &&
        !keyboardFocused
      ) {
        normalLayout();

        window.clearTimeout(
          baselineRefreshTimer
        );

        baselineRefreshTimer =
          window.setTimeout(
            refreshClosedBaseline,
            120
          );
      }
    };

    document.addEventListener(
      'visibilitychange',
      onVisibilityChange
    );

    this.keyboardCleanup = () => {
      cancelAnimationFrame(
        viewportRaf
      );

      window.clearTimeout(
        baselineRefreshTimer
      );

      window.clearTimeout(
        keyboardOpenTransitionTimer
      );

      window.clearTimeout(
        blurTimer
      );

      stopKeyboardOpenTransition();

      for(const input of inputs) {
        input.removeEventListener(
          'focus',
          onInputFocus
        );

        input.removeEventListener(
          'blur',
          onInputBlur
        );
      }

      window.removeEventListener(
        'scroll',
        onKeyboardWindowScroll,
        true
      );

      viewport.removeEventListener(
        'resize',
        onViewportChange
      );

      viewport.removeEventListener(
        'scroll',
        onViewportChange
      );

      document.removeEventListener(
        'visibilitychange',
        onVisibilityChange
      );

      this.element.style.paddingBottom =
        '0px';

      this.element.style.transition =
        '';

      window.scrollTo(0, 0);

      this.keyboardCleanup =
        undefined;
    };

    normalLayout();
    refreshClosedBaseline();
  }

  init(){
    const data = this.data;
    const form = document.createElement('div');
    form.className = 'bfc-form';
    form.style.setProperty('-webkit-overflow-scrolling','touch');
    this.element.appendChild(form);

    function makeCard(title:string) {
      const el = document.createElement('section');
      el.className = 'bfc-card';
      const heading = document.createElement('h3');
      heading.className = 'bfc-heading';
      heading.textContent = title;el.appendChild(heading);
      form.appendChild(el);return el;
    }
    function field(parent:HTMLElement, label:string, password:boolean, value:string, update:(value:string)=>void) {
      const row = document.createElement('label');row.className='bfc-fields';
      const caption=document.createElement('span');caption.className='bfc-label';caption.textContent=label;
      const input=document.createElement('input');input.className='input-chat bfc-field';
      input.type=password?'password':'text';input.placeholder=password?'Без пароля':'Введите название';input.value=value;
      input.autocomplete=password?'new-password':'off';input.enterKeyHint='done';
      if(password){input.autocapitalize='none';input.spellcheck=false;}
      input.oninput=()=>update(input.value);row.append(caption,input);parent.appendChild(row);return input;
    }
    const clamp=(value:number,min:number,max:number)=>Math.max(min,Math.min(max,Math.round(Number(value)||min)));
    function stepper(label:string,min:number,max:number,value:number,onChange:(value:number)=>void) {
      const root=document.createElement('div');root.className='bfc-step';
      const caption=document.createElement('span');caption.className='bfc-label';caption.textContent=label;
      const row=document.createElement('div');row.className='bfc-stepper';
      const minus=document.createElement('button');minus.type='button';minus.className='bfc-step-btn';minus.textContent='−';minus.setAttribute('aria-label',label+': уменьшить');
      const plus=document.createElement('button');plus.type='button';plus.className='bfc-step-btn';plus.textContent='+';plus.setAttribute('aria-label',label+': увеличить');
      const select=document.createElement('select');select.className='bfc-value';select.setAttribute('aria-label',label);
      for(let n=min;n<=max;n++){const option=document.createElement('option');option.value=String(n);option.textContent=String(n);select.appendChild(option);}
      function set(n:number){const v=clamp(n,min,max);select.value=String(v);minus.disabled=v<=min;plus.disabled=v>=max;}
      function change(n:number){set(n);onChange(Number(select.value));}
      minus.onclick=()=>change(Number(select.value)-1);plus.onclick=()=>change(Number(select.value)+1);
      select.onchange=()=>change(Number(select.value));set(value);
      row.append(minus,select,plus);root.append(caption,row);return {root,row,set};
    }
    function makeToggle(parent:HTMLElement,label:string,checked:boolean,image:Promise<string>,kind:string,changed:(checked:boolean)=>void) {
      const tile=document.createElement('label');tile.className=kind;
      const img=document.createElement('img');img.alt='';image.then(src=>img.src=src);
      const name=document.createElement('span');name.className='bfc-role-name';name.textContent=label;
      const cb=document.createElement('input');cb.className='bfc-check';cb.type='checkbox';cb.checked=checked;
      function paint(){tile.classList.toggle('bfc-selected',cb.checked);}
      cb.onchange=()=>{paint();changed(cb.checked);};paint();tile.append(img,name,cb);parent.appendChild(tile);return cb;
    }

    const basics=makeCard('Настройки комнаты');
    const roomName=field(basics,'Название комнаты',false,data.title,value=>data.title=value);
    const metrics=document.createElement('div');metrics.className='bfc-metric-row';
    let a=clamp(data.minPlayers,5,21), b=clamp(data.maxPlayers,5,21);if(a>b)a=b;
    data.minPlayers=a;data.maxPlayers=b;
    const min=stepper('Игроков от',5,21,a,value=>{data.minPlayers=value;if(value>data.maxPlayers){data.maxPlayers=value;max.set(value);}});
    const max=stepper('Игроков до',5,21,b,value=>{data.maxPlayers=value;if(value<data.minPlayers){data.minPlayers=value;min.set(value);}});
    metrics.append(min.root,max.root);basics.appendChild(metrics);
    data.minLevel=clamp(data.minLevel,1,14);
    const level=stepper('Минимальный уровень',1,14,data.minLevel,value=>data.minLevel=value);
    const levelRow=document.createElement('div');levelRow.className='bfc-level-row';
    const levelCaption=document.createElement('span');levelCaption.className='bfc-label';levelCaption.textContent='Минимальный уровень';
    level.row.classList.add('bfc-single');levelRow.append(levelCaption,level.row);basics.appendChild(levelRow);

    const access=makeCard('Доступ');
    const roomPass=field(access,'Пароль · необязательно',true,data.password,value=>data.password=value);
    makeToggle(access,'VIP-комната',!!data.vip,getTexture('vip/_u.png'),'bfc-vip',value=>data.vip=value);

    const roles=makeCard('Дополнительные роли');
    const selectedCount=document.createElement('span');selectedCount.className='bfc-count';
    function updateCount(){selectedCount.textContent='Выбрано: '+[6,9,11,2,5,7,8,10].filter(role=>data.selectedRoles.includes(role)).length;}
    function group(title:string,kind:string,entries:[Role,string][],showCount=false){
      const heading=document.createElement('div');heading.className='bfc-role-title '+kind;heading.textContent=title;
      if(showCount)heading.appendChild(selectedCount);
      const grid=document.createElement('div');grid.className='bfc-role-grid';roles.append(heading,grid);
      for(const [id,name] of entries){
        makeToggle(grid,name,data.selectedRoles.includes(id),getRoleImg(id),'bfc-role',()=>{
          data.selectedRoles=data.selectedRoles.includes(id)?data.selectedRoles.filter(v=>v!==id):[...data.selectedRoles,id];
          updateCount();
        });
      }
    }
    group('Команда мафии','bfc-mafia',[[Role.TERRORIST,'Террорист'],[Role.BARMAN,'Бармен'],[Role.INFORMER,'Информатор']],true);
    group('Мирные жители','bfc-civilian',[[Role.DOCTOR,'Доктор'],[Role.LOVER,'Любовница'],[Role.JOURNALIST,'Журналист'],[Role.BODYGUARD,'Телохранитель'],[Role.SPY,'Шпион']]);
    updateCount();

    const actions=document.createElement('div');actions.className='bfc-actions';
    const create=document.createElement('button');create.type='button';create.className='bfc-create';create.textContent='Создать комнату';
    create.onclick=()=>this.createRoom(this.data);actions.appendChild(create);this.element.appendChild(actions);
    this.setupIOSKeyboard(form,[roomName,roomPass]);
  }

  destroy() {
    const active =
      document.activeElement as HTMLElement | null;

    if(
      active &&
      typeof active.blur === 'function'
    ) {
      active.blur();
    }

    this.keyboardCleanup?.();

    App.settings.data.roomCreate =
      this.data;

    super.destroy();
  }
}