import { initBafiaPoolOnline } from "../minigame/BilliardsOnlineUI";
import fs from "../../../core/src/fs/fs";
import App from "../App";
import ConfirmBox from "../dialog/ConfirmBox";
import ProfileInfo, { attachLocalBanner } from "../dialog/ProfileInfo";
import PromptBox from "../dialog/PromptBox";
import PacketDataKeys from "../../../core/src/PacketDataKeys";
import { getAvatarImg, getDefaultAvatar, getTexture } from "../utils/Resources";
import GlobalChat from "./GlobalChat";
import Rooms from "./Rooms";
import Ratings from "./Ratings";
import Screen from "./Screen";

import { isMobile } from "../../../core/src/utils/mobile";
import Friends from "./Friends";
import MessageBox from "../dialog/MessageBox";
import Settings from "./Settings";
import Box from "../dialog/Box";
import { Profile } from "../../../launcher/src/enums";
import { History } from "./History";
// @ts-ignore
import Matchmaking from "./Matchmaking";
import { createElement } from "../../../core/src/utils/DOM";
import Backpack from "./Backpack";
import Shop from "./Shop";
import { applyPhotoBorder, decorationsFromActiveBackpack, renderUsernameDecorations } from "../utils/Decorations";


type AvatarCropShape =
  'circle' |
  'square';

type AvatarUploadVariants = {
  hq: string;
  compatible: string;
};

async function cropAvatarForUpload(
  file: File
): Promise<AvatarUploadVariants | null> {
  const img =
    await new Promise<HTMLImageElement>(
      (resolve, reject) => {
        const reader =
          new FileReader();

        const image =
          new Image();

        reader.onload = () => {
          image.src =
            reader.result as string;
        };

        reader.onerror = () =>
          reject(
            new Error(
              'Ошибка чтения файла'
            )
          );

        image.onload = () =>
          resolve(image);

        image.onerror = () =>
          reject(
            new Error(
              'Не удалось открыть изображение'
            )
          );

        reader.readAsDataURL(file);
      }
    );

  return new Promise(resolve => {
    /*
      Messenger-style avatar cropper.

      We always export a square JPEG because that is what the server already
      accepts reliably. "Круг" changes the crop PREVIEW to match the way
      avatars are actually rendered throughout this client (border-radius:
      100%). "Квадрат" makes the exact square source region easier to inspect.
    */
    const cropSize = 320;

    const naturalWidth =
      img.naturalWidth || img.width;

    const naturalHeight =
      img.naturalHeight || img.height;

    let shape: AvatarCropShape =
      'circle';

    let zoom = 1;

    const baseScale =
      Math.max(
        cropSize / naturalWidth,
        cropSize / naturalHeight
      );

    let offsetX = 0;
    let offsetY = 0;

    const overlay =
      document.createElement('div');

    overlay.className = 'bafia-avatar-crop-overlay';
    Object.assign(overlay.style,{
      position:'fixed',top:'0',left:'0',right:'auto',bottom:'auto',zIndex:'2147483500',
      background:'rgba(0,0,0,.78)',display:'flex',alignItems:'center',justifyContent:'center',
      padding:'10px',boxSizing:'border-box',touchAction:'pan-y',overscrollBehavior:'contain',
      overflow:'hidden',fontFamily:'-apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif'
    });

    const panel=document.createElement('div');
    panel.className='bafia-avatar-crop-panel';
    panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');
    panel.setAttribute('aria-label','Обрезать фото');panel.tabIndex=-1;
    Object.assign(panel.style,{
      width:'100%',maxWidth:'350px',maxHeight:'100%',minHeight:'0',overflowY:'auto',overflowX:'hidden',
      overscrollBehavior:'contain',WebkitOverflowScrolling:'touch',
      boxSizing:'border-box',padding:'11px 12px',borderRadius:'13px',
      background:'linear-gradient(180deg,#d7d2cf,#c6c0bc)',boxShadow:'0 9px 28px rgba(0,0,0,.4)',
      color:'#242021',scrollbarWidth:'thin',scrollbarColor:'#9c8d87 transparent'
    });

    overlay.appendChild(panel);

    const title =
      document.createElement('div');

    title.textContent =
      'ОБРЕЗАТЬ ФОТО';
    title.style.textAlign =
      'center';
    title.style.fontSize =
      '18px';
    title.style.fontWeight =
      '800';
    title.style.marginBottom =
      '6px';

    panel.appendChild(title);

    const hint =
      document.createElement('div');

    hint.textContent =
      'Двигай фото пальцем. Масштаб — ползунком или щипком.';
    hint.style.textAlign =
      'center';
    hint.style.fontSize =
      '13px';
    hint.style.lineHeight =
      '1.25';
    hint.style.margin =
      '0 auto 7px';
    hint.style.opacity =
      '.78';
    hint.style.maxWidth =
      '310px';

    panel.appendChild(hint);

    const shapeRow =
      document.createElement('div');

    shapeRow.style.display =
      'grid';
    shapeRow.style.gridTemplateColumns =
      'minmax(0,1fr) minmax(0,1fr)';
    shapeRow.style.gap =
      '6px';
    shapeRow.style.marginBottom =
      '8px';

    panel.appendChild(shapeRow);

    const circleBtn =
      document.createElement('button');

    circleBtn.textContent =
      'Круг';

    const squareBtn =
      document.createElement('button');

    squareBtn.textContent =
      'Квадрат';

    for(
      const button of
      [circleBtn, squareBtn]
    ) {
      button.style.height =
        '36px';
      button.style.border =
        '1px solid #6d2c30';
      button.style.borderRadius =
        '10px';
      button.style.fontSize =
        '14px';
      button.style.fontWeight =
        '750';
      button.style.cursor =
        'pointer';

      shapeRow.appendChild(button);
    }

    const canvasWrap =
      document.createElement('div');

    canvasWrap.style.display =
      'flex';
    canvasWrap.style.justifyContent =
      'center';
    canvasWrap.style.alignItems =
      'center';
    canvasWrap.style.margin =
      '0 auto 9px';
    canvasWrap.style.minHeight='0';

    panel.appendChild(canvasWrap);

    const canvas =
      document.createElement('canvas');

    /*
      Retina/HQ preview:
      keep all crop math in the same logical 320x320 coordinate space,
      but give the canvas a denser backing store on iPhone/Retina screens.
      This changes only how sharp the cropper looks; server upload stays
      384x384 JPEG quality 0.90.
    */
    const previewPixelRatio =
      Math.min(
        3,
        Math.max(
          1,
          window.devicePixelRatio || 1
        )
      );

    canvas.width =
      Math.round(
        cropSize *
        previewPixelRatio
      );
    canvas.height =
      Math.round(
        cropSize *
        previewPixelRatio
      );

    canvas.className='bafia-avatar-crop-canvas';
    canvas.style.width='240px';
    canvas.style.height='240px';
    canvas.style.display =
      'block';
    canvas.style.background =
      '#111';
    canvas.style.boxShadow =
      '0 5px 18px rgba(0,0,0,.28)';
    canvas.style.touchAction =
      'none';
    canvas.style.userSelect =
      'none';

    canvasWrap.appendChild(canvas);

    const ctx =
      canvas.getContext('2d');

    if(!ctx) {
      overlay.remove();
      resolve(null);
      return;
    }

    /*
      Draw using logical crop coordinates while the browser renders into the
      higher-resolution backing store.
    */
    ctx.setTransform(
      previewPixelRatio,
      0,
      0,
      previewPixelRatio,
      0,
      0
    );
    ctx.imageSmoothingEnabled =
      true;
    ctx.imageSmoothingQuality =
      'high';

    const clampOffsets = () => {
      const scale =
        baseScale * zoom;

      const drawWidth =
        naturalWidth * scale;

      const drawHeight =
        naturalHeight * scale;

      const maxX =
        Math.max(
          0,
          (drawWidth - cropSize) / 2
        );

      const maxY =
        Math.max(
          0,
          (drawHeight - cropSize) / 2
        );

      offsetX =
        Math.max(
          -maxX,
          Math.min(
            maxX,
            offsetX
          )
        );

      offsetY =
        Math.max(
          -maxY,
          Math.min(
            maxY,
            offsetY
          )
        );
    };

    const getDrawRect = () => {
      const scale =
        baseScale * zoom;

      const width =
        naturalWidth * scale;

      const height =
        naturalHeight * scale;

      return {
        x:
          (cropSize - width) / 2 +
          offsetX,

        y:
          (cropSize - height) / 2 +
          offsetY,

        width,
        height
      };
    };

    const render = () => {
      clampOffsets();

      ctx.clearRect(
        0,
        0,
        cropSize,
        cropSize
      );

      ctx.fillStyle =
        '#111';

      ctx.fillRect(
        0,
        0,
        cropSize,
        cropSize
      );

      const rect =
        getDrawRect();

      ctx.drawImage(
        img,
        rect.x,
        rect.y,
        rect.width,
        rect.height
      );

      /*
        Keep the image itself unchanged; the rounded canvas is only a visual
        guide. The exported JPEG remains a full square so no pixels are lost
        through JPEG's lack of alpha.
      */
      canvas.style.borderRadius =
        shape === 'circle'
          ? '50%'
          : '12px';

      canvas.style.outline =
        '2px solid rgba(255,255,255,.82)';

      circleBtn.style.background =
        shape === 'circle'
          ? 'var(--bafia-button-gradient,#d93d47)'
          : '#ece8e5';

      circleBtn.style.color =
        shape === 'circle'
          ? 'white'
          : '#202020';

      squareBtn.style.background =
        shape === 'square'
          ? 'var(--bafia-button-gradient,#d93d47)'
          : '#ece8e5';

      squareBtn.style.color =
        shape === 'square'
          ? 'white'
          : '#202020';
    };

    circleBtn.setAttribute('aria-pressed','true');
    squareBtn.setAttribute('aria-pressed','false');
    circleBtn.onclick = () => {
      shape = 'circle';
      circleBtn.setAttribute('aria-pressed','true');squareBtn.setAttribute('aria-pressed','false');
      render();
    };

    squareBtn.onclick = () => {
      shape = 'square';
      circleBtn.setAttribute('aria-pressed','false');squareBtn.setAttribute('aria-pressed','true');
      render();
    };

    const zoomLabel =
      document.createElement('div');

    zoomLabel.textContent =
      'Масштаб';
    zoomLabel.style.fontSize =
      '14px';
    zoomLabel.style.fontWeight =
      '700';
    zoomLabel.style.marginBottom =
      '4px';

    panel.appendChild(zoomLabel);

    const zoomRow =
      document.createElement('div');

    zoomRow.style.display =
      'grid';
    zoomRow.style.gridTemplateColumns =
      '26px minmax(0,1fr) 26px';
    zoomRow.style.alignItems =
      'center';
    zoomRow.style.gap =
      '8px';
    zoomRow.style.marginBottom =
      '8px';

    panel.appendChild(zoomRow);

    const zoomMinus =
      document.createElement('span');

    zoomMinus.textContent =
      '−';
    zoomMinus.style.textAlign =
      'center';
    zoomMinus.style.fontSize =
      '24px';
    zoomMinus.style.fontWeight =
      '700';

    const zoomPlus =
      document.createElement('span');

    zoomPlus.textContent =
      '+';
    zoomPlus.style.textAlign =
      'center';
    zoomPlus.style.fontSize =
      '22px';
    zoomPlus.style.fontWeight =
      '700';

    const zoomInput =
      document.createElement('input');

    zoomInput.type =
      'range';
    zoomInput.setAttribute('aria-label','Масштаб аватарки');
    zoomInput.style.minWidth='0';
    zoomInput.style.accentColor='var(--bafia-button-border,#ae4957)';
    zoomInput.min =
      '100';
    zoomInput.max =
      '400';
    zoomInput.step =
      '1';
    zoomInput.value =
      '100';
    zoomInput.style.width =
      '100%';

    zoomInput.oninput = () => {
      zoom =
        Number(zoomInput.value) / 100;

      render();
    };

    zoomRow.appendChild(zoomMinus);
    zoomRow.appendChild(zoomInput);
    zoomRow.appendChild(zoomPlus);

    /*
      Pointer Events cover touch + mouse and give us proper two-finger pinch
      support on iPhone Safari.
    */
    const pointers =
      new Map<
        number,
        { x: number, y: number }
      >();

    let dragLast:
      { x: number, y: number } |
      null = null;

    let pinchStartDistance = 0;
    let pinchStartZoom = 1;

    const canvasPoint = (
      event: PointerEvent
    ) => {
      const rect =
        canvas.getBoundingClientRect();

      return {
        x:
          (
            event.clientX -
            rect.left
          ) *
          (
            cropSize /
            Math.max(1, rect.width)
          ),

        y:
          (
            event.clientY -
            rect.top
          ) *
          (
            cropSize /
            Math.max(1, rect.height)
          )
      };
    };

    const pointerDistance = (
      a: { x: number, y: number },
      b: { x: number, y: number }
    ) =>
      Math.hypot(
        a.x - b.x,
        a.y - b.y
      );

    canvas.onpointerdown =
      event => {
        event.preventDefault();

        try {
          canvas.setPointerCapture(
            event.pointerId
          );
        } catch {}

        const point =
          canvasPoint(event);

        pointers.set(
          event.pointerId,
          point
        );

        if(pointers.size === 1) {
          dragLast = point;
        } else if(
          pointers.size === 2
        ) {
          const [
            first,
            second
          ] =
            Array.from(
              pointers.values()
            );

          pinchStartDistance =
            pointerDistance(
              first,
              second
            );

          pinchStartZoom =
            zoom;

          dragLast = null;
        }
      };

    canvas.onpointermove =
      event => {
        if(
          !pointers.has(
            event.pointerId
          )
        ) {
          return;
        }

        event.preventDefault();

        const point =
          canvasPoint(event);

        pointers.set(
          event.pointerId,
          point
        );

        if(pointers.size >= 2) {
          const [
            first,
            second
          ] =
            Array.from(
              pointers.values()
            );

          const distance =
            pointerDistance(
              first,
              second
            );

          if(
            pinchStartDistance > 0
          ) {
            zoom =
              Math.max(
                1,
                Math.min(
                  4,
                  pinchStartZoom *
                  (
                    distance /
                    pinchStartDistance
                  )
                )
              );

            zoomInput.value =
              String(
                Math.round(
                  zoom * 100
                )
              );

            render();
          }

          return;
        }

        if(
          pointers.size === 1 &&
          dragLast
        ) {
          offsetX +=
            point.x -
            dragLast.x;

          offsetY +=
            point.y -
            dragLast.y;

          dragLast =
            point;

          render();
        }
      };

    const releasePointer = (
      event: PointerEvent
    ) => {
      pointers.delete(
        event.pointerId
      );

      if(pointers.size === 1) {
        dragLast =
          Array.from(
            pointers.values()
          )[0];

        pinchStartDistance = 0;
      } else if(
        pointers.size === 0
      ) {
        dragLast = null;
        pinchStartDistance = 0;
      }
    };

    canvas.onpointerup =
      releasePointer;

    canvas.onpointercancel =
      releasePointer;

    const actions =
      document.createElement('div');

    actions.style.display =
      'grid';
    actions.style.gridTemplateColumns =
      'minmax(0,1fr) minmax(0,1fr)';
    actions.style.gap =
      '7px';

    panel.appendChild(actions);

    const cancelBtn =
      document.createElement('button');

    cancelBtn.textContent =
      'Отмена';

    cancelBtn.style.height =
      '42px';
    cancelBtn.style.borderRadius =
      '11px';
    cancelBtn.style.border =
      '1px solid #555';
    cancelBtn.style.background =
      '#e1ddda';
    cancelBtn.style.color =
      '#202020';
    cancelBtn.style.fontSize =
      '15px';
    cancelBtn.style.fontWeight =
      '750';

    actions.appendChild(cancelBtn);

    const useBtn =
      document.createElement('button');

    useBtn.textContent =
      'Выбрать';

    useBtn.style.height =
      '42px';
    useBtn.style.borderRadius =
      '11px';
    useBtn.style.border =
      '1px solid #6d252a';
    useBtn.classList.add("bfa-primary");
    useBtn.style.background =
      '#d93d47';
    useBtn.style.color =
      'white';
    useBtn.style.fontSize =
      '15px';
    useBtn.style.fontWeight =
      '800';

    actions.appendChild(useBtn);

    let layoutFrame=0;
    const vv=window.visualViewport;
    const zoomOf=(element:HTMLElement)=>{
      const value=String(getComputedStyle(element).zoom||'1').trim();
      const num=parseFloat(value);
      return Number.isFinite(num)&&num>0?(value.endsWith('%')?num/100:num):1;
    };
    const fitViewport=()=>{
      if(!overlay.isConnected)return;
      const width=Math.max(1,vv?.width||window.innerWidth);
      const height=Math.max(1,vv?.height||window.innerHeight);
      const inheritedZoom=zoomOf(document.documentElement)*zoomOf(document.body);
      // Body is zoomed by 1.5. The upload preview must use actual viewport CSS pixels.
      let inverse=1/inheritedZoom;
      Object.assign(overlay.style,{zoom:String(inverse),width:width+'px',height:height+'px',
        left:(vv?.offsetLeft||0)+'px',top:(vv?.offsetTop||0)+'px'});
      // Correct against the rendered box in case the browser applies zoom differently.
      const measured=overlay.getBoundingClientRect();
      if(measured.width>0&&Math.abs(measured.width-width)>1){
        inverse*=width/measured.width;
        overlay.style.zoom=String(inverse);
      }
      const inset=20, panelPad=24;
      const maxWidth=Math.max(64,panel.clientWidth-panelPad-4);
      const setCanvasSide=(side:number)=>{
        canvas.style.width=Math.floor(side)+'px';
        canvas.style.height=Math.floor(side)+'px';
      };
      const provisional=Math.max(72,Math.min(270,maxWidth,height-inset-205));
      setCanvasSide(provisional);
      // Measure actual title, controls, and footer; only shrink the preview if needed.
      const chrome=Math.max(0,panel.scrollHeight-canvasWrap.offsetHeight);
      const available=Math.max(72,height-inset-chrome-3);
      setCanvasSide(Math.max(72,Math.min(270,maxWidth,available)));
    };
    const scheduleViewport=()=>{
      if(layoutFrame)cancelAnimationFrame(layoutFrame);
      layoutFrame=requestAnimationFrame(()=>{layoutFrame=0;fitViewport();});
    };
    const unbindViewport=()=>{
      if(layoutFrame)cancelAnimationFrame(layoutFrame);
      window.removeEventListener('resize',scheduleViewport);
      vv?.removeEventListener('resize',scheduleViewport);
      vv?.removeEventListener('scroll',scheduleViewport);
    };
    let finished = false;

    const finish = (
      value: AvatarUploadVariants | null
    ) => {
      if(finished)
        return;

      finished = true;
      unbindViewport();
      overlay.remove();
      resolve(value);
    };

    cancelBtn.onclick = () =>
      finish(null);
    overlay.onkeydown=event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();finish(null);}};

    /*
      Clicking the dark area outside the cropper acts like Cancel.
    */
    overlay.onclick = event => {
      if(event.target === overlay) {
        finish(null);
      }
    };

    panel.onclick = event =>
      event.stopPropagation();

    useBtn.onclick = () => {
      clampOffsets();

      /*
        HQ-FIRST + COMPATIBILITY FALLBACK

        Generate BOTH versions from the exact same crop:
        1) HQ: native crop up to 2048px, JPEG 0.98.
        2) APK-compatible: 384x384, JPEG 0.90.

        The upload flow below tries HQ first. After about one second it asks
        Dashboard for server truth; if the photo filename is still unchanged,
        it automatically sends the proven-compatible 384x384 version.
      */
      const rect =
        getDrawRect();

      const imageScale =
        rect.width /
        naturalWidth;

      const nativeCropSize =
        cropSize /
        Math.max(
          imageScale,
          0.000001
        );

      const sourceX =
        Math.max(
          0,
          -rect.x /
            imageScale
        );

      const sourceY =
        Math.max(
          0,
          -rect.y /
            imageScale
        );

      const sourceSize =
        Math.min(
          nativeCropSize,
          naturalWidth - sourceX,
          naturalHeight - sourceY
        );

      const encodeCrop = (
        outputSize: number,
        quality: number
      ) => {
        const output =
          document.createElement('canvas');

        output.width =
          outputSize;
        output.height =
          outputSize;

        const outputCtx =
          output.getContext('2d');

        if(!outputCtx) {
          return '';
        }

        outputCtx.imageSmoothingEnabled =
          true;
        outputCtx.imageSmoothingQuality =
          'high';

        outputCtx.fillStyle =
          '#ffffff';

        outputCtx.fillRect(
          0,
          0,
          outputSize,
          outputSize
        );

        outputCtx.drawImage(
          img,
          sourceX,
          sourceY,
          sourceSize,
          sourceSize,
          0,
          0,
          outputSize,
          outputSize
        );

        const dataUrl =
          output.toDataURL(
            'image/jpeg',
            quality
          );

        return (
          dataUrl.split(',')[1] ??
          ''
        );
      };

      /*
        2048 is intentionally the HQ ceiling: it is far above the size avatars
        are displayed at, while avoiding enormous multi-megabyte 48 MP canvas
        payloads on iPhone Safari.
      */
      const hqOutputSize =
        Math.max(
          1,
          Math.min(
            2048,
            Math.round(sourceSize)
          )
        );

      const hq =
        encodeCrop(
          hqOutputSize,
          0.98
        );

      const compatible =
        encodeCrop(
          384,
          0.90
        );

      if(
        !hq ||
        !compatible
      ) {
        finish(null);
        return;
      }

      finish({
        hq,
        compatible
      });
    };

    render();

    document.body.appendChild(overlay);
    fitViewport();
    window.addEventListener('resize',scheduleViewport);
    vv?.addEventListener('resize',scheduleViewport);
    vv?.addEventListener('scroll',scheduleViewport);
    scheduleViewport();

  });
}

export default class Dashboard extends Screen {
  constructor(){
    super('Dashboard');

    App.title = 'Меню';

this.element.style.height = '100%';
this.element.style.maxHeight = '100%';
this.element.style.overflow = 'hidden';
this.element.style.boxSizing = 'border-box';

    

    const header = document.createElement('div');
    this.element.id='bfd-dashboard';this.element.classList.add('bfd-screen');header.className='bfd-header';
    this.element.appendChild(header);
    const logo = document.createElement('label');
    logo.textContent = 'Мафия онлайн';
    logo.className='bfd-logo';header.appendChild(logo);const wordmark=document.createElement('span');wordmark.className='bfd-wordmark';wordmark.textContent='BAFIA / ONLINE';header.appendChild(wordmark);

    this.on('back', () => App.destroy())

    this.init();
  }
  async init(){
    let dashboardAvatarRequestKey = '';

    const clearCurrentUserAvatarCache = () => {
      const identities =
        [
          App.user.playerObjectId,
          App.user.objectId
        ]
          .filter(Boolean)
          .map(String);

      for(const key of Object.keys(
        App.resources
      )) {
        if(
          identities.some(identity =>
            key.startsWith(
              `avatars_${identity}_`
            )
          )
        ) {
          delete App.resources[key];
        }
      }

      dashboardAvatarRequestKey = '';
    };
    let competitiveScore = 0;
    let dashboardVipVariant = '';
    let matchmakingOnline = 0;

const div = createElement('div', {
  css: {
    width: '100%',
    boxSizing: 'border-box',
    padding: '14px',
    textAlign: 'center',
    fontSize: 'smaller'
  }
});

this.element.appendChild(div);


/* ================================
   ОБНОВЛЕНИЕ ДАННЫХ ПРОФИЛЯ
================================ */

function updateInfo() {
  nick.textContent = App.user.username;
  rankEl.classList.toggle("bafia-star-rank",Number(App.user.level)>=9);

  getTexture(`rank/rank${Math.round(App.user.level / 2)}_36.png`)
    .then(e => rankImg.src = e);

  /*
    Dashboard avatar is always important and must not wait behind Ratings.
    Also, updateInfo() can run once before the Dashboard packet has updated
    App.user.photo and again afterwards. The old changedAvatar boolean
    permanently kept the first fallback. Track the actual photo version
    instead.
  */
  const avatarIdentity =
    String(
      App.user.playerObjectId ??
      App.user.objectId ??
      ''
    );

  avatar.dataset.bafiaAvatarId =
    avatarIdentity;
  avatar.dataset.bafiaAvatarPhoto = String(App.user.photo ?? '').trim();

  const avatarRequestKey =
    `${avatarIdentity}|${String(App.user.photo ?? '')}`;

  if(
    avatarRequestKey !==
    dashboardAvatarRequestKey
  ) {
    dashboardAvatarRequestKey =
      avatarRequestKey;

    const currentRequestKey =
      avatarRequestKey;

    getDefaultAvatar()
      .then(src => {
        if(
          !avatar.src &&
          dashboardAvatarRequestKey ===
            currentRequestKey
        ) {
          avatar.src = src;
        }
      })
      .catch(() => {});

    getAvatarImg(
      {
        [PacketDataKeys.PLAYER_OBJECT_ID]:
          App.user.playerObjectId,

        [PacketDataKeys.OBJECT_ID]:
          App.user.objectId,

        [PacketDataKeys.PHOTO]:
          App.user.photo,
      },
      { priority: true }
    )
      .then(src => {
        /*
          Ignore an older request if App.user.photo changed while it
          was loading.
        */
        if(
          dashboardAvatarRequestKey !==
          currentRequestKey
        ) {
          return;
        }

        if(src)
          avatar.src = src;
      })
      .catch(() => {});
  }

  rankLvl.textContent = `Уровень ${App.user.level}`;

  const experience = Number(App.user.experience) || 0;
  const nextExperience = Number(App.user.nextLevelExperience) || 1;

  const percent = Math.max(
    0,
    Math.min(100, (experience / nextExperience) * 100)
  );

  xpFill.style.width = `${percent}%`;

  rankLvl2.textContent =
    `${App.user.experience} / ${App.user.nextLevelExperience}`;

  trophyValue.textContent = `${competitiveScore}`;
  silverCoinsValue.textContent = `${App.user.sliverCoins}`;
  goldCoinsValue.textContent = `${App.user.goldCoins}`;

  const vipValue = String(dashboardVipVariant ?? '').trim();
  vipBadge.classList.toggle('bfd-vip-active',!!vipValue&&vipValue!=='0');

  if(vipValue && vipValue !== '0') {
    vipBadge.textContent =
      vipValue === '1'
        ? '👑'
        : vipValue;

    vipBadge.style.display = 'inline-flex';
  } else {
    vipBadge.textContent = '';
    vipBadge.style.display = 'none';
  }

  mmOnlineText.textContent = `в сети: ${matchmakingOnline}`;
}


/* ================================
   УРОВЕНЬ + ПОЛОСКА ОПЫТА
================================ */

const rankEl = createElement('div', {
  css: {
    display: 'flex',
    width: '100%',
    boxSizing: 'border-box',
    alignItems: 'center',
    gap: '7px',
    marginBottom: '18px'
  },
  appendTo: div
});

const rankImg = createElement('img', {
  width: 30,
  height: 30,
  appendTo: rankEl
});

const rankLvl = createElement('span', {
  css: {
    fontSize: '23px',
    fontWeight: 'bold'
  },
  appendTo: rankEl
});

const xpTrack = createElement('div', {
  css: {
    flex: '1',
    height: '20px',
    position: 'relative',
    /*
      Create a local stacking context so rankLvl2's z-index:2
      cannot escape above dialogs such as ProfileInfo.
    */
    zIndex: '0',
    isolation: 'isolate',
    background: 'rgba(255,255,255,0.45)',
    border: '2px solid rgba(70,70,70,0.5)',
    borderRadius: '12px',
    overflow: 'hidden'
  },
  appendTo: rankEl
});

const xpFill = createElement('div', {
  css: {
    position: 'absolute',
    left: '0',
    top: '0',
    height: '100%',
    width: '0%',
    background: '#d93d47',
    borderRadius: '10px',
    transition: 'width 0.25s'
  },
  appendTo: xpTrack
});

const rankLvl2 = createElement('span', {
  css: {
    position: 'absolute',
    left: '0',
    right: '0',
    top: '0',
    height: '100%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '17px',
    fontWeight: 'bold',
    color: 'white',
    textShadow: '0 1px 2px #555',
    zIndex: '2'
  },
  appendTo: xpTrack
});


/* ================================
   ПРОФИЛЬ
================================ */

const profileArea = createElement('div', {
  css: {
    display: 'grid',
    gridTemplateColumns: isMobile()
  ? '90px minmax(120px, 1fr) 90px'
  : '120px 1fr 120px',
    width: '100%',
    minHeight: '184px',
    alignItems: 'center',
    gap: isMobile() ? '4px' : '10px',
    marginBottom: '14px'
  },
  appendTo: div
});


/* -------- Левая сторона -------- */

const leftProfile = createElement('div', {
  css: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '30px'
  },
  appendTo: profileArea
});

const trophyBox = createElement('div', {
  css: {
    minWidth: '75px',
    padding: '8px 10px',
    background: 'rgba(210,210,210,0.65)',
    borderRadius: '12px',
    color: '#111',
    fontSize: '21px',
    fontWeight: 'bold',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '6px'
  },
  appendTo: leftProfile
});

const trophyIcon = createElement('span', {
  appendTo: trophyBox
});

trophyIcon.innerHTML = `
  <svg width="28" height="28" viewBox="0 0 24 24"
       fill="none" stroke="#9b6a00" stroke-width="1.5"
       stroke-linecap="round" stroke-linejoin="round">
    <path fill="#f5c542" d="M7 3h10v6a5 5 0 0 1-10 0V3Z"/>
    <path d="M7 5H4v2a3 3 0 0 0 3 3"/>
    <path d="M17 5h3v2a3 3 0 0 1-3 3"/>
    <path d="M12 14v4"/>
    <path d="M8 21h8"/>
    <path d="M9 18h6"/>
  </svg>
`;

trophyIcon.style.display = 'flex';
trophyIcon.style.alignItems = 'center';

const trophyValue = createElement('span', {
  text: '0',
  appendTo: trophyBox
});

const btnBackpackTop = createElement('button', {
  css: {
    width: isMobile() ? '96px' : '112px',
    minHeight: isMobile() ? '52px' : '58px',
    padding: '0 10px',
    fontSize: isMobile() ? '15px' : '17px',
    fontWeight: '700',
    background:
      'linear-gradient(180deg, #e34b55 0%, #d63843 100%)',
    color: 'white',
    border: '1px solid #5d2529',
    borderRadius: '10px',
    boxShadow:
      '0 3px 8px rgba(45, 18, 20, .18), inset 0 1px 0 rgba(255,255,255,.16)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '7px',
    boxSizing: 'border-box'
  },
  appendTo: leftProfile
});

const backpackIcon = document.createElement('span');
backpackIcon.style.display = 'flex';
backpackIcon.style.alignItems = 'center';
backpackIcon.style.justifyContent = 'center';
backpackIcon.style.flexShrink = '0';

backpackIcon.innerHTML = `
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M9 5V3.9A1.9 1.9 0 0 1 10.9 2h2.2A1.9 1.9 0 0 1 15 3.9V5"/>
    <path d="M5.5 9A5 5 0 0 1 10.5 4h3a5 5 0 0 1 5 5v10.5A2.5 2.5 0 0 1 16 22H8a2.5 2.5 0 0 1-2.5-2.5V9Z"/>
    <path d="M5.5 10H4a1 1 0 0 0-1 1v5a2 2 0 0 0 2 2h.5M18.5 10H20a1 1 0 0 1 1 1v5a2 2 0 0 1-2 2h-.5"/>
    <rect x="8" y="12.5" width="8" height="6.5" rx="2"/><path d="M8.5 14.8h7M10.5 7.7h3"/>
  </svg>
`;

const backpackText = document.createElement('span');
backpackText.textContent = 'Рюкзак';

btnBackpackTop.appendChild(backpackIcon);
btnBackpackTop.appendChild(backpackText);

btnBackpackTop.onclick = () => App.screen = new Backpack();


/* -------- Центр: аватар -------- */

const centerProfile = createElement('div', {
  css: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center'
  },
  appendTo: profileArea
});

const avatarWrap = createElement('div', {
  css: {
    position: 'relative',
    width: isMobile() ? '115px' : '130px',
    height: isMobile() ? '115px' : '130px'
  },
  appendTo: centerProfile
});

const avatar = createElement('img', {
  css: {
    width: isMobile() ? '115px' : '130px',
    height: isMobile() ? '115px' : '130px',
    objectFit: 'cover',
    borderRadius: '100%',
    cursor: 'pointer'
  },
  appendTo: avatarWrap
});

const editAvatar = createElement('button', {
  css: {
    position: 'absolute',
    width: '38px',
    height: '38px',
    left: '-8px',
    bottom: '-5px',
    padding: '0',
    background:
      'linear-gradient(180deg, #d7d7d7 0%, #bebebe 100%)',
    color: '#2f2f2f',
    border: '1px solid #555',
    borderRadius: '10px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow:
      '0 2px 6px rgba(0,0,0,.16), inset 0 1px 0 rgba(255,255,255,.35)'
  },
  appendTo: avatarWrap
});

editAvatar.innerHTML = `
  <svg
    width="21"
    height="21"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.9"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path d="M4 20h4l10.2-10.2a2.1 2.1 0 0 0-3-3L5 17v3Z"/>
    <path d="m13.8 8.2 3 3"/>
  </svg>
`;

editAvatar.onclick = () => avatar.click();

const nickRow = createElement('div', {
  css: {
    marginTop: '12px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '8px',
    minHeight: '32px',
    maxWidth: isMobile() ? '235px' : '290px',

    /*
      Keep the nickname/Lottie z-index local to Dashboard.
      Without this, usernameElement's zIndex:2 from Decorations.ts
      can escape above ProfileInfo and become visible through the modal.
    */
    position: 'relative',
    zIndex: '0',
    isolation: 'isolate'
  },
  appendTo: centerProfile
});

const nickWrap = createElement('div', {
  css: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    maxWidth: isMobile() ? '180px' : '225px'
  },
  appendTo: nickRow
});

const nick = createElement('span', {
  css: {
    display: 'block',
    color: '#111',
    fontSize: '23px',
    fontWeight: 'bold',
    whiteSpace: 'nowrap'
  },
  appendTo: nickWrap
});

const vipBadge = createElement('span', {
  css: {
    display: 'none',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: '0',
    fontSize: isMobile() ? '24px' : '26px',
    lineHeight: '1'
  },
  appendTo: nickRow
});


/* -------- Правая сторона -------- */

const rightProfile = createElement('div', {
  css: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '10px'
  },
  appendTo: profileArea
});

const silverBox = createElement('div', {
  css: {
    width: isMobile() ? '82px' : '100px',
    padding: '8px',
    background: 'rgba(190,190,190,0.65)',
    color: '#111',
    borderRadius: '12px',
    fontSize: isMobile() ? '16px' : '18px',
    fontWeight: 'bold',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '6px'
  },
  appendTo: rightProfile
});

const silverCoinsValue = createElement('span', {
  text: '0',
  appendTo: silverBox
});

const silverIcon = createElement('span', {
  appendTo: silverBox
});

silverIcon.innerHTML = `
  <svg width="24" height="24" viewBox="0 0 24 24">
    <circle cx="12" cy="12" r="10"
            fill="#e5e8eb"
            stroke="#9ca4ab"
            stroke-width="2"/>
    <circle cx="12" cy="12" r="6.5"
            fill="none"
            stroke="#bcc3c9"
            stroke-width="1.5"/>
  </svg>
`;

silverIcon.style.display = 'flex';
silverIcon.style.alignItems = 'center';

const goldBox = createElement('div', {
  css: {
    width: isMobile() ? '82px' : '100px',
    padding: '8px',
    background: 'rgba(190,190,190,0.65)',
    color: '#111',
    borderRadius: '12px',
    fontSize: isMobile() ? '16px' : '18px',
    fontWeight: 'bold',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '6px'
  },
  appendTo: rightProfile
});

const goldCoinsValue = createElement('span', {
  text: '0',
  appendTo: goldBox
});

const goldIcon = createElement('span', {
  appendTo: goldBox
});

goldIcon.innerHTML = `
  <svg width="24" height="24" viewBox="0 0 24 24">
    <circle cx="12" cy="12" r="10"
            fill="#ffd438"
            stroke="#c99500"
            stroke-width="2"/>
    <circle cx="12" cy="12" r="6.5"
            fill="none"
            stroke="#e4ad00"
            stroke-width="1.5"/>
  </svg>
`;

goldIcon.style.display = 'flex';
goldIcon.style.alignItems = 'center';


/* Настройки + профиль */

const profileButtons = createElement('div', {
  css: {
    display: 'flex',
    gap: '8px',
    marginTop: '16px'
  },
  appendTo: rightProfile
});

const btnSettings = createElement('button', {
  css: {
    width: '50px',
    height: '50px',
    padding: '0',
    background:
      'linear-gradient(180deg, #d7d7d7 0%, #bdbdbd 100%)',
    color: '#2f3a41',
    border: '1px solid #3d3d3d',
    borderRadius: '10px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow:
      '0 2px 6px rgba(0,0,0,.15), inset 0 1px 0 rgba(255,255,255,.35)'
  },
  appendTo: profileButtons
});

btnSettings.innerHTML = `
  <svg
    width="27"
    height="27"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <circle cx="12" cy="12" r="3.2"/>
    <path d="M19.2 13.6a7.8 7.8 0 0 0 .1-1.6 7.8 7.8 0 0 0-.1-1.6l2-1.5-2-3.4-2.4 1a8.2 8.2 0 0 0-2.8-1.6L13.7 2h-3.4L10 4.9a8.2 8.2 0 0 0-2.8 1.6l-2.4-1-2 3.4 2 1.5a7.8 7.8 0 0 0-.1 1.6c0 .5 0 1 .1 1.6l-2 1.5 2 3.4 2.4-1A8.2 8.2 0 0 0 10 19.1l.3 2.9h3.4l.3-2.9a8.2 8.2 0 0 0 2.8-1.6l2.4 1 2-3.4-2-1.5Z"/>
  </svg>
`;

btnSettings.onclick = () => App.screen = new Settings();

const btnProfile = createElement('button', {
  css: {
    width: '50px',
    height: '50px',
    padding: '0',
    background:
      'linear-gradient(180deg, #e34b55 0%, #d63843 100%)',
    color: 'white',
    border: '1px solid #5d2529',
    borderRadius: '10px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow:
      '0 2px 6px rgba(45,18,20,.18), inset 0 1px 0 rgba(255,255,255,.15)'
  },
  appendTo: profileButtons
});

btnProfile.innerHTML = `
  <svg
    width="27"
    height="27"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.9"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <circle cx="12" cy="8" r="3.2"/>
    <path d="M5.5 20a6.5 6.5 0 0 1 13 0"/>
  </svg>
`;

btnProfile.onclick = () =>
  ProfileInfo(App.user.playerObjectId);

    avatar.onclick = async() => {
      App.server.send(PacketDataKeys.USER_GET_DEFAULT_PHOTOS, {});
      const data = await App.server.awaitPacket(PacketDataKeys.USER_DEFAULT_PHOTOS);
      if (!data) return;
      const photos = data[PacketDataKeys.USER_DEFAULT_PHOTOS][PacketDataKeys.USER_DEFAULT_PHOTOS_IDS] as string[];
      photos.sort((a, b) => {
        const [ta, na] = [a[0], Number(a.slice(1))];
        const [tb, nb] = [b[0], Number(b.slice(1))];

        if(ta !== tb) return ta === 'm' ? -1 : 1;
        return na - nb;
      });

      const avatarBoxWidth =
        Math.min(
          372,
          Math.max(
            304,
            window.innerWidth - 18
          )
        );

      const avatarBoxHeight =
        Math.min(
          500,
          Math.max(
            410,
            window.innerHeight - 28
          )
        );

      const box =
        new Box({
          title: 'ФОТО ПРОФИЛЯ',
          width: avatarBoxWidth,
          height: avatarBoxHeight,
          canCloseAnywhere: true
        });

      box.element.style.maxWidth =
        'calc(100vw - 14px)';

      box.element.style.maxHeight =
        'calc(100dvh - 14px)';

      box.content.style.background =
        'linear-gradient(180deg, #d8d3d0 0%, #c9c3bf 100%)';

      box.content.style.overflowY =
        'auto';

      box.content.style.overflowX =
        'hidden';

      const e = createElement('div', {
        css: {
          width: '100%',
          display: 'flex',
          padding: '12px 11px 14px',
          boxSizing: 'border-box',
          alignItems: 'stretch',
          flexDirection: 'column',
          gap: '10px',
          color: '#181818'
        }
      });

      box.content.appendChild(e);

      /*
        Small preview card makes the modal read like a profile-photo editor,
        rather than a loose stack of buttons.
      */
      const currentPhotoCard =
        document.createElement('div');

      currentPhotoCard.style.width =
        '100%';

      currentPhotoCard.style.display =
        'grid';

      currentPhotoCard.style.gridTemplateColumns =
        '72px 1fr';

      currentPhotoCard.style.alignItems =
        'center';

      currentPhotoCard.style.gap =
        '12px';

      currentPhotoCard.style.padding =
        '10px';

      currentPhotoCard.style.boxSizing =
        'border-box';

      currentPhotoCard.style.background =
        'rgba(255,255,255,.42)';

      currentPhotoCard.style.border =
        '1px solid rgba(85,70,66,.18)';

      currentPhotoCard.style.borderRadius =
        '14px';

      e.appendChild(
        currentPhotoCard
      );

      const currentPhotoPreview =
        document.createElement('img');

      currentPhotoPreview.style.width =
        '72px';

      currentPhotoPreview.style.height =
        '72px';

      currentPhotoPreview.style.objectFit =
        'cover';

      currentPhotoPreview.style.borderRadius =
        '50%';

      currentPhotoPreview.style.display =
        'block';

      currentPhotoPreview.style.background =
        '#777';

      currentPhotoPreview.style.boxShadow =
        '0 3px 10px rgba(40,20,20,.18)';

      if(avatar.src) {
        currentPhotoPreview.src =
          avatar.src;
      } else {
        getDefaultAvatar()
          .then(src => {
            currentPhotoPreview.src =
              src;
          })
          .catch(() => {});
      }

      currentPhotoCard.appendChild(
        currentPhotoPreview
      );

      const currentPhotoText =
        document.createElement('div');

      currentPhotoText.style.minWidth =
        '0';

      currentPhotoCard.appendChild(
        currentPhotoText
      );

      const currentPhotoTitle =
        document.createElement('div');

      currentPhotoTitle.textContent =
        'Текущее фото';

      currentPhotoTitle.style.fontSize =
        '17px';

      currentPhotoTitle.style.fontWeight =
        '800';

      currentPhotoTitle.style.marginBottom =
        '4px';

      currentPhotoText.appendChild(
        currentPhotoTitle
      );

      const currentPhotoHint =
        document.createElement('div');

      currentPhotoHint.textContent =
        'Загрузи своё фото или выбери готовую аватарку ниже.';

      currentPhotoHint.style.fontSize =
        '13px';

      currentPhotoHint.style.lineHeight =
        '1.28';

      currentPhotoHint.style.opacity =
        '.72';

      currentPhotoText.appendChild(
        currentPhotoHint
      );
      const btnDeleteAva =
        document.createElement('button');

      btnDeleteAva.textContent =
        'Удалить текущее фото';

      btnDeleteAva.style.width =
        '100%';

      btnDeleteAva.style.height =
        '42px';

      btnDeleteAva.style.border =
        '1px solid rgba(123,39,45,.62)';

      btnDeleteAva.style.borderRadius =
        '11px';

      btnDeleteAva.style.background =
        'rgba(255,255,255,.28)';

      btnDeleteAva.style.color =
        '#7d252b';

      btnDeleteAva.style.fontSize =
        '15px';

      btnDeleteAva.style.fontWeight =
        '750';

      btnDeleteAva.style.touchAction =
        'manipulation';

      btnDeleteAva.onclick = async() => {
        if(!await ConfirmBox('Вы уверены, что хотите удалить фото профиля?', { btnYes: 'Удалить' })) return;
        
        App.server.send(PacketDataKeys.REMOVE_PHOTO, {
          [PacketDataKeys.USER_OBJECT_ID]: App.user.objectId,
          // [PacketDataKeys.PLAYER_OBJECT_ID]: App.user.playerObjectId,
          [PacketDataKeys.TOKEN]: App.user.token,
        });

        const data = await App.server.awaitPacket([
          PacketDataKeys.DASHBOARD,
          PacketDataKeys.REMOVE_PHOTO
        ]);
        if (!data) return;

        clearCurrentUserAvatarCache();
        App.user.photo = data ? data.db && data.db?.du?.ph || '1' : '1';
        await box.close();
        App.screen = new Dashboard();
      }
      const btnUpload =
        document.createElement('button');

      btnUpload.innerHTML = `
        <span style="
          display:inline-flex;
          align-items:center;
          justify-content:center;
          gap:8px;
        ">
          <svg
            width="21"
            height="21"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M12 16V4"/>
            <path d="m7 9 5-5 5 5"/>
            <path d="M5 20h14"/>
          </svg>
          <span>Загрузить своё фото</span>
        </span>
      `;

      btnUpload.style.width =
        '100%';

      btnUpload.style.height =
        '50px';

      btnUpload.style.border =
        '1px solid #7b252b';

      btnUpload.style.borderRadius =
        '12px';

      btnUpload.classList.add("bfa-primary");

      btnUpload.style.background =
        'linear-gradient(180deg, #df4650 0%, #cf3540 100%)';

      btnUpload.style.color =
        'white';

      btnUpload.style.fontSize =
        '17px';

      btnUpload.style.fontWeight =
        '800';

      btnUpload.style.boxShadow =
        '0 3px 8px rgba(91,27,31,.20)';

      btnUpload.style.touchAction =
        'manipulation';

      btnUpload.onclick = () => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/png, image/jpeg';
        input.style.display = 'none';

        input.onchange = async() => {
          const file = input.files?.[0];
          if(!file) return;

          if(!['image/png', 'image/jpeg'].includes(file.type)) {
            MessageBox('Допустимы только PNG и JPG');
            return;
          }

          let uploadVariants:
            AvatarUploadVariants |
            null;

          try {
            uploadVariants =
              await cropAvatarForUpload(
                file
              );
          } catch(e) {
            MessageBox(
              `Ошибка обработки изображения..\n${e}`
            );
            return;
          }

          /*
            User pressed "Отмена" in the cropper.
          */
          if(!uploadVariants) {
            return;
          }

          /*
            IMPORTANT:
            Our live diagnostic proved that { ty:'upp', f:'...' } without
            credentials is rejected by this server as:
              siner / e:-1

            So this browser client MUST keep the authenticated payload used by
            the original project: uo + t + f.
          */
          const oldPhoto =
            String(
              App.user.photo ?? ''
            );

          const uploadPacketTypes = [
            PacketDataKeys.DASHBOARD,
            PacketDataKeys.UPLOAD_PHOTO,
            PacketDataKeys.WRONG_FILE_TYPE,
            PacketDataKeys.WRONG_FILE_SIZE,
            PacketDataKeys.USER_LEVEL_NOT_ENOUGH,
            PacketDataKeys.SIGN_IN_ERROR
          ];

          const sendPhotoPayload =
            async(
              payload: string,
              timeoutMs: number
            ) => {
              /*
                Register the waiter BEFORE send() so a fast response cannot
                slip past us.
              */
              const responsePromise =
                App.server.awaitPacket(
                  uploadPacketTypes,
                  timeoutMs
                ).catch(() => null);

              App.server.send(
                PacketDataKeys.UPLOAD_PHOTO,
                {
                  [PacketDataKeys.USER_OBJECT_ID]:
                    App.user.objectId,

                  [PacketDataKeys.TOKEN]:
                    App.user.token,

                  [PacketDataKeys.FILE]:
                    payload
                }
              );

              return await responsePromise;
            };

          const getDashboardPhoto = (
            packet: any
          ) =>
            packet?.[
              PacketDataKeys.DASHBOARD
            ]?.[
              PacketDataKeys.DASHBOARD_USER
            ]?.[
              PacketDataKeys.PHOTO
            ];

          const hasChangedPhoto = (
            packet: any
          ) => {
            const value =
              getDashboardPhoto(packet);

            return (
              value != null &&
              String(value) !== oldPhoto
            );
          };

          const requestFreshDashboard =
            async(
              delayMs: number,
              timeoutMs = 3000
            ) => {
              if(delayMs > 0) {
                await new Promise(
                  resolve =>
                    window.setTimeout(
                      resolve,
                      delayMs
                    )
                );
              }

              const dashboardPromise =
                App.server.awaitPacket(
                  PacketDataKeys.DASHBOARD,
                  timeoutMs
                ).catch(() => null);

              App.server.send(
                PacketDataKeys.ADD_CLIENT_TO_DASHBOARD,
                {
                  [PacketDataKeys.USER_OBJECT_ID]:
                    App.user.objectId,

                  [PacketDataKeys.TOKEN]:
                    App.user.token
                }
              );

              return await dashboardPromise;
            };

          const showNonRetryableError = (
            response: any
          ) => {
            const responseType =
              response?.[
                PacketDataKeys.TYPE
              ];

            if(
              responseType ==
              PacketDataKeys.USER_LEVEL_NOT_ENOUGH
            ) {
              MessageBox(
                'Недостаточный уровень для загрузки своей аватарки'
              );
              return true;
            }

            if(
              responseType ==
              PacketDataKeys.SIGN_IN_ERROR
            ) {
              MessageBox(
                `Сервер отклонил авторизацию загрузки (код: ${
                  response?.[
                    PacketDataKeys.ERROR
                  ] ?? '?'
                })`
              );
              return true;
            }

            return false;
          };

          /*
            Stage 1: try the HQ version.

            Give it about one second. A direct size/type rejection immediately
            goes to the compatibility version. If there is no changed photo in
            the response, ask Dashboard once for current server truth.
          */
          const hqStartedAt =
            Date.now();

          let base64 =
            uploadVariants.hq;

          let uploadResponse =
            await sendPhotoPayload(
              uploadVariants.hq,
              1000
            );

          if(
            showNonRetryableError(
              uploadResponse
            )
          ) {
            return;
          }

          let dashboardPacket =
            (
              uploadResponse?.[
                PacketDataKeys.TYPE
              ] ==
              PacketDataKeys.DASHBOARD
            )
              ? uploadResponse
              : null;

          const hqResponseType =
            uploadResponse?.[
              PacketDataKeys.TYPE
            ];

          const hqExplicitlyRejected =
            hqResponseType ==
              PacketDataKeys.WRONG_FILE_TYPE ||
            hqResponseType ==
              PacketDataKeys.WRONG_FILE_SIZE;

          if(
            !hqExplicitlyRejected &&
            !hasChangedPhoto(
              dashboardPacket
            )
          ) {
            const remainingMs =
              1000 -
              (
                Date.now() -
                hqStartedAt
              );

            if(remainingMs > 0) {
              await new Promise(
                resolve =>
                  window.setTimeout(
                    resolve,
                    remainingMs
                  )
              );
            }

            dashboardPacket =
              await requestFreshDashboard(
                0,
                1600
              );
          }

          /*
            Stage 2: if HQ still is not the server's current photo, fall back to
            the exact Android-compatible 384x384 / JPEG 0.90 payload.
          */
          if(
            !hasChangedPhoto(
              dashboardPacket
            )
          ) {
            base64 =
              uploadVariants.compatible;

            uploadResponse =
              await sendPhotoPayload(
                uploadVariants.compatible,
                3000
              );

            if(
              showNonRetryableError(
                uploadResponse
              )
            ) {
              return;
            }

            const fallbackResponseType =
              uploadResponse?.[
                PacketDataKeys.TYPE
              ];

            if(
              fallbackResponseType ==
              PacketDataKeys.WRONG_FILE_TYPE
            ) {
              MessageBox(
                'Сервер отклонил формат изображения'
              );
              return;
            }

            if(
              fallbackResponseType ==
              PacketDataKeys.WRONG_FILE_SIZE
            ) {
              MessageBox(
                'Сервер отклонил размер фотографии'
              );
              return;
            }

            dashboardPacket =
              (
                fallbackResponseType ==
                PacketDataKeys.DASHBOARD
              )
                ? uploadResponse
                : null;

            if(
              !hasChangedPhoto(
                dashboardPacket
              )
            ) {
              const pushedDashboard =
                await App.server.awaitPacket(
                  PacketDataKeys.DASHBOARD,
                  900
                ).catch(() => null);

              if(pushedDashboard) {
                dashboardPacket =
                  pushedDashboard;
              }
            }

            if(
              !hasChangedPhoto(
                dashboardPacket
              )
            ) {
              for(const delayMs of [
                500,
                1500
              ]) {
                const freshDashboard =
                  await requestFreshDashboard(
                    delayMs
                  );

                if(freshDashboard) {
                  dashboardPacket =
                    freshDashboard;
                }

                if(
                  hasChangedPhoto(
                    dashboardPacket
                  )
                ) {
                  break;
                }
              }
            }
          }

          const dashboardUser =
            dashboardPacket?.[
              PacketDataKeys.DASHBOARD
            ]?.[
              PacketDataKeys.DASHBOARD_USER
            ];

          if(dashboardUser) {
            App.user.update(
              dashboardUser
            );
          }

          const newPhoto =
            dashboardUser?.[
              PacketDataKeys.PHOTO
            ];

          /*
            If the server still reports exactly the old photo after an
            authenticated upload, do not fake success. Show a useful message
            instead so the next investigation is about the server response,
            not about browser avatar rendering.
          */
          if(
            !newPhoto ||
            String(newPhoto) === oldPhoto
          ) {
            MessageBox(
              'Сервер получил фото, но профиль пока не обновился. Попробуй ещё раз чуть позже.'
            );
            return;
          }

          clearCurrentUserAvatarCache();

          const localPreview =
            `data:image/jpeg;base64,${base64}`;

          const avatarIdentity =
            String(
              App.user.playerObjectId ??
              App.user.objectId ??
              ''
            );

          if(avatarIdentity) {
            App.resources[
              `avatars_${avatarIdentity}_${String(
                App.user.photo || 'no-photo'
              )}`
            ] = localPreview;
          }

          avatar.src =
            localPreview;

          await box.close();
          App.screen = new Dashboard();
        }

        const cleanupFileInput = () => {
          if(input.isConnected) {
            input.remove();
          }
        };

        input.addEventListener(
          'cancel',
          cleanupFileInput,
          { once: true }
        );

        const originalOnchange =
          input.onchange;

        input.onchange = async event => {
          try {
            if(originalOnchange) {
              await originalOnchange.call(
                input,
                event
              );
            }
          } finally {
            cleanupFileInput();
          }
        };

        document.body.appendChild(input);
        input.click();
      }
      e.appendChild(
        btnUpload
      );

      const uploadHint =
        document.createElement('div');

      uploadHint.textContent =
        'PNG / JPG • перед загрузкой можно двигать фото и менять масштаб';

      uploadHint.style.fontSize =
        '12px';

      uploadHint.style.lineHeight =
        '1.25';

      uploadHint.style.textAlign =
        'center';

      uploadHint.style.opacity =
        '.62';

      uploadHint.style.marginTop =
        '-3px';

      e.appendChild(
        uploadHint
      );

      const defaultsHeader =
        document.createElement('div');

      defaultsHeader.style.display =
        'flex';

      defaultsHeader.style.alignItems =
        'center';

      defaultsHeader.style.gap =
        '9px';

      defaultsHeader.style.marginTop =
        '3px';

      e.appendChild(
        defaultsHeader
      );

      const defaultsLineLeft =
        document.createElement('div');

      defaultsLineLeft.style.height =
        '1px';

      defaultsLineLeft.style.flex =
        '1';

      defaultsLineLeft.style.background =
        'rgba(70,55,52,.22)';

      defaultsHeader.appendChild(
        defaultsLineLeft
      );

      const orList =
        document.createElement('span');

      orList.textContent =
        'СТАНДАРТНЫЕ';

      orList.style.fontSize =
        '12px';

      orList.style.fontWeight =
        '850';

      orList.style.letterSpacing =
        '.55px';

      orList.style.opacity =
        '.68';

      defaultsHeader.appendChild(
        orList
      );

      const defaultsLineRight =
        document.createElement('div');

      defaultsLineRight.style.height =
        '1px';

      defaultsLineRight.style.flex =
        '1';

      defaultsLineRight.style.background =
        'rgba(70,55,52,.22)';

      defaultsHeader.appendChild(
        defaultsLineRight
      );
      const images = createElement('div', {
        css: {
          display: 'grid',
          gridTemplateColumns:
            'repeat(5, minmax(0, 1fr))',
          width: '100%',
          maxHeight: '148px',
          gap: '8px',
          background:
            'rgba(255,255,255,.32)',
          border:
            '1px solid rgba(80,65,61,.16)',
          borderRadius: '14px',
          overflowY: 'auto',
          overflowX: 'hidden',
          padding: '9px',
          boxSizing: 'border-box',
          WebkitOverflowScrolling: 'touch'
        }
      });
      for(const p of photos){
        const img = document.createElement('img');
        img.src = `https://dottap.com/mafia/profile_photo/default/${p}.jpg`;
        img.style.width =
          '100%';

        img.style.aspectRatio =
          '1 / 1';

        img.style.height =
          'auto';

        img.style.objectFit =
          'cover';

        img.style.borderRadius =
          '50%';

        img.style.padding =
          '2px';

        img.style.boxSizing =
          'border-box';

        img.style.cursor =
          'pointer';

        img.style.background =
          'rgba(255,255,255,.50)';

        img.style.border =
          String(App.user.photo ?? '') ===
            String(p)
            ? '3px solid var(--bafia-button-border,#d93d47)'
            : '3px solid transparent';

        img.style.boxShadow =
          '0 2px 7px rgba(40,20,20,.13)';

        img.style.transition =
          'transform .12s ease, border-color .12s ease';

        img.onmousedown =
          e => e.preventDefault();

        img.onclick = async() => {
          img.style.transform =
            'scale(.94)';
          App.server.send('ussdph', {
            [PacketDataKeys.PHOTO]: p,
            [PacketDataKeys.PLAYER_OBJECT_ID]: App.user.playerObjectId,
            [PacketDataKeys.USER_OBJECT_ID]: App.user.objectId,
            [PacketDataKeys.TOKEN]: App.user.token
          });
          if (!await App.server.awaitPacket('ussdph')) return;
          clearCurrentUserAvatarCache();

          App.user.photo = p;
          avatar.src = img.src;
          currentPhotoPreview.src =
            img.src;

          images
            .querySelectorAll<HTMLImageElement>(
              'img'
            )
            .forEach(photoImg => {
              photoImg.style.border =
                '3px solid transparent';

              photoImg.style.transform =
                'scale(1)';
            });

          img.style.border =
            '3px solid var(--bafia-button-border,#d93d47)';

          img.style.transform =
            'scale(1)';
        }

        images.appendChild(img);
      }
      e.appendChild(
        images
      );

      const bottomDivider =
        document.createElement('div');

      bottomDivider.style.height =
        '1px';

      bottomDivider.style.background =
        'rgba(70,55,52,.18)';

      bottomDivider.style.margin =
        '2px 0 0';

      e.appendChild(
        bottomDivider
      );

      e.appendChild(
        btnDeleteAva
      );

      await box.wait('destroy');
    }
 avatar.onmousedown = e => e.preventDefault();

nick.textContent = App.user.username;

if(App.settings.data.hideUsername) {
  nick.style.filter = 'blur(5px)';
}

 /* ================================
   ГЛАВНОЕ МЕНЮ
================================ */

const menu = createElement('div', {
  css: {
    width: '100%',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    boxSizing: 'border-box',
    marginTop: '14px'
  },
  appendTo: div
});


/* Общий стиль красных кнопок */

function styleRedButton(button: HTMLButtonElement) {
  button.style.background =
    'linear-gradient(180deg, #e34b55 0%, #d63843 100%)';
  button.style.color = 'white';
  button.style.border = '1px solid #5d2529';
  button.style.borderRadius = '11px';
  button.style.height = isMobile() ? '48px' : '50px';
  button.style.fontSize = isMobile() ? '17px' : '20px';
  button.style.fontWeight = '650';
  button.style.cursor = 'pointer';
  button.style.whiteSpace = 'nowrap';
  button.style.boxSizing = 'border-box';
  button.style.padding = isMobile() ? '0 12px' : '0 16px';
  button.style.boxShadow =
    '0 3px 8px rgba(45, 18, 20, .16), inset 0 1px 0 rgba(255,255,255,.14)';
}


/* ================================
   КОМНАТЫ
================================ */

const btnRooms = document.createElement('button');

const roomsIcon = document.createElement('span');
roomsIcon.style.width = '24px';
roomsIcon.style.height = '18px';
roomsIcon.style.display = 'flex';
roomsIcon.style.flexDirection = 'column';
roomsIcon.style.justifyContent = 'space-between';

for(let i = 0; i < 3; i++) {
  const line = document.createElement('span');
  line.style.display = 'block';
  line.style.width = '24px';
  line.style.height = '3px';
  line.style.background = 'white';
  line.style.borderRadius = '2px';
  roomsIcon.appendChild(line);
}

const roomsText = document.createElement('span');
roomsText.textContent = 'Комнаты';

btnRooms.appendChild(roomsIcon);
btnRooms.appendChild(roomsText);

styleRedButton(btnRooms);

btnRooms.style.display = 'flex';
btnRooms.style.alignItems = 'center';
btnRooms.style.justifyContent = 'center';
btnRooms.style.gap = '18px';
btnRooms.style.width = isMobile() ? '56%' : '58%';
btnRooms.style.fontWeight = 'bold';

btnRooms.onclick = () => {
  App.screen = new Rooms();
};

menu.appendChild(btnRooms);


/* ================================
   СОРЕВНОВАТЕЛЬНЫЙ
================================ */

const btnMM = document.createElement('button');

const mmIcon = document.createElement('span');
mmIcon.innerHTML = `
  <svg width="28" height="28" viewBox="0 0 24 24"
       fill="none" stroke="white" stroke-width="2.2"
       stroke-linecap="round" stroke-linejoin="round">
    <path d="M8 21h8"/>
    <path d="M12 17v4"/>
    <path d="M7 4h10v5a5 5 0 0 1-10 0V4Z"/>
    <path d="M7 6H4a2 2 0 0 0 2 4h1"/>
    <path d="M17 6h3a2 2 0 0 1-2 4h-1"/>
  </svg>
`;

mmIcon.style.display = 'flex';
mmIcon.style.alignItems = 'center';

const mmTextWrap = document.createElement('span');
mmTextWrap.style.display = 'flex';
mmTextWrap.style.flexDirection = 'column';
mmTextWrap.style.alignItems = 'center';
mmTextWrap.style.justifyContent = 'center';
mmTextWrap.style.lineHeight = '1.05';

const mmText = document.createElement('span');
mmText.textContent = 'Соревновательный';

const mmOnlineText = document.createElement('span');
mmOnlineText.textContent = 'в сети: 0';
mmOnlineText.style.marginTop = '3px';
mmOnlineText.style.fontSize = isMobile() ? '13px' : '14px';
mmOnlineText.style.fontWeight = '400';
mmOnlineText.style.opacity = '0.95';

mmTextWrap.appendChild(mmText);
mmTextWrap.appendChild(mmOnlineText);

btnMM.appendChild(mmIcon);
btnMM.appendChild(mmTextWrap);

styleRedButton(btnMM);

btnMM.style.display = 'flex';
btnMM.style.alignItems = 'center';
btnMM.style.justifyContent = 'center';
btnMM.style.gap = '10px';

btnMM.style.width = isMobile() ? '56%' : '58%';
btnMM.style.height = isMobile() ? '60px' : '62px';
btnMM.style.marginTop = '8px';
btnMM.style.fontWeight = 'bold';

btnMM.onclick = () => {
  App.screen = new Matchmaking();
};

menu.appendChild(btnMM);


/* Большой промежуток как в оригинале */

const menuSpace1 = document.createElement('div');
menuSpace1.style.height = isMobile() ? '52px' : '64px';
menu.appendChild(menuSpace1);


/* ================================
   ЧАТ
================================ */

const btnGlobalChat = document.createElement('button');

const chatIcon = document.createElement('img');
chatIcon.width = 28;
chatIcon.height = 22;
chatIcon.style.objectFit = 'contain';

getTexture('ui/0Y.png').then(e => chatIcon.src = e);

const chatText = document.createElement('span');
chatText.textContent = 'Чат';

btnGlobalChat.appendChild(chatIcon);
btnGlobalChat.appendChild(chatText);

styleRedButton(btnGlobalChat);

btnGlobalChat.style.display = 'flex';
btnGlobalChat.style.alignItems = 'center';
btnGlobalChat.style.justifyContent = 'center';
btnGlobalChat.style.gap = '12px';

btnGlobalChat.style.width = isMobile() ? '44%' : '44%';
btnGlobalChat.style.fontWeight = 'bold';

btnGlobalChat.onclick = () => {
  App.screen = new GlobalChat();
};

menu.appendChild(btnGlobalChat);


/* ================================
   ДРУЗЬЯ
================================ */

const btnFriends = document.createElement('button');

const friendsIcon = document.createElement('img');
friendsIcon.width = 28;
friendsIcon.height = 28;
friendsIcon.style.objectFit = 'contain';

getTexture('ui/-8.png').then(e => friendsIcon.src = e);

const friendsText = document.createElement('span');
friendsText.textContent = 'Друзья';

btnFriends.appendChild(friendsIcon);
btnFriends.appendChild(friendsText);

styleRedButton(btnFriends);

btnFriends.style.display = 'flex';
btnFriends.style.alignItems = 'center';
btnFriends.style.justifyContent = 'center';
btnFriends.style.gap = '12px';

btnFriends.style.width = isMobile() ? '44%' : '44%';
btnFriends.style.marginTop = '8px';
btnFriends.style.fontWeight = 'bold';

btnFriends.onclick = () => {
  App.screen = new Friends();
};

menu.appendChild(btnFriends);


/* Второй большой промежуток */

const menuSpace2 = document.createElement('div');
menuSpace2.style.height = isMobile() ? '62px' : '78px';
menu.appendChild(menuSpace2);


/* ================================
   НИЖНИЙ БЛОК
================================ */

const bottomMenu = createElement('div', {
  css: {
    width: isMobile() ? '76%' : '72%',
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: '10px'
  },
  appendTo: menu
});


/* Левая колонка */

const bottomLeft = createElement('div', {
  css: {
    display: 'flex',
    flexDirection: 'column',
    gap: '8px'
  },
  appendTo: bottomMenu
});


/* РЕЙТИНГИ */

const btnRatings = document.createElement('button');
btnRatings.textContent = 'Рейтинги';

styleRedButton(btnRatings);

btnRatings.style.width = '100%';
btnRatings.style.fontWeight = 'bold';

btnRatings.onclick = () => {
  App.screen = new Ratings();
};

bottomLeft.appendChild(btnRatings);


/* ИСТОРИЯ МАТЧЕЙ */

const btnHistory = document.createElement('button');
btnHistory.textContent = 'История';

styleRedButton(btnHistory);

btnHistory.style.width = '100%';
btnHistory.style.fontWeight = 'bold';

btnHistory.onclick = () => {
  App.screen = new History();
};

bottomLeft.appendChild(btnHistory);


/* ================================
   МАГАЗИН
================================ */

const btnShop = document.createElement('button');

btnShop.style.width = '100%';
btnShop.style.height = '104px';
btnShop.style.background =
  'linear-gradient(180deg, #b5c97d 0%, #9fb56a 100%)';
btnShop.style.color = '#17200f';
btnShop.style.border = '1px solid #4d5c32';
btnShop.style.borderRadius = '11px';
btnShop.style.fontSize = '22px';
btnShop.style.fontWeight = '750';
btnShop.style.cursor = 'pointer';
btnShop.style.display = 'flex';
btnShop.style.alignItems = 'center';
btnShop.style.justifyContent = 'center';
btnShop.style.gap = '10px';
btnShop.style.padding = '0 12px';
btnShop.style.boxSizing = 'border-box';
btnShop.style.boxShadow =
  '0 3px 8px rgba(35, 45, 20, .16), inset 0 1px 0 rgba(255,255,255,.18)';

const shopIcon = document.createElement('span');
shopIcon.style.display = 'flex';
shopIcon.style.alignItems = 'center';
shopIcon.style.justifyContent = 'center';
shopIcon.style.flexShrink = '0';

shopIcon.innerHTML = `
  <svg
    width="31"
    height="31"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path d="M5.5 9.2h13l-1 11H6.5l-1-11Z"/>
    <path d="M8.3 9.2V7a3.7 3.7 0 0 1 7.4 0v2.2"/>
    <path d="M9.2 13h5.6"/>
  </svg>
`;

const shopText = document.createElement('span');
shopText.textContent = 'Магазин';

btnShop.appendChild(shopIcon);
btnShop.appendChild(shopText);

btnShop.onclick = () => {
  App.screen = new Shop();
};

bottomMenu.appendChild(btnShop);
    const resetDash=(node: HTMLElement, cls: string)=>{node.removeAttribute('style');node.classList.add(cls);return node;};
    const textDash=(tag: string, cls: string, str: string)=>{const node=document.createElement(tag);node.className=cls;node.textContent=str;return node;};
    const titleDash=(str: string)=>textDash('h2','bfd-section',str);
    const arrowDash=()=>textDash('span','bfd-arrow','›');
    const iconDash=(pathD: string)=>{const node=document.createElement('span');node.className='bfd-menu-icon';node.innerHTML='<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+pathD+'</svg>';return node;};
    const dashboardCSS=document.createElement('style');dashboardCSS.textContent=`#bfd-dashboard .bfd-header.bfb-has-action{padding-top:12px;padding-bottom:4px}.bfd-player.bfb-custom:before,.bfd-player.bfb-custom:after{display:none}
#bfd-dashboard{display:flex;flex-direction:column;min-height:0;color:#f7ede5;font:500 16px/1.3 -apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif}
#bfd-dashboard .bfd-header{flex:0 0 auto;display:flex;justify-content:space-between;align-items:center;gap:12px;padding:9px 16px;background:linear-gradient(105deg,#c73b44,#a92a34);border-bottom:1px solid #e56a70;box-sizing:border-box}
.bfd-logo{display:flex;gap:8px;align-items:center;letter-spacing:.07em;font-size:15px;font-weight:780;color:#fff5f0;text-transform:uppercase}.bfd-logo::before{content:"◆";color:#ffd2cf;font-size:12px}.bfd-wordmark{color:#ffe1dc;font-size:10px;letter-spacing:.18em;font-weight:650}
.bfd-scroll{container-type:inline-size;flex:1 1 0;min-height:0;width:100%;overflow:auto;box-sizing:border-box;scrollbar-width:thin;scrollbar-color:#795e62 #292327;-webkit-overflow-scrolling:touch}
.bfd-content{max-width:680px;min-height:100%;box-sizing:border-box;margin:0 auto;padding:12px 15px 18px;display:flex;flex-direction:column;gap:16px;justify-content:flex-start}
.bfd-player{position:relative;isolation:isolate;display:grid;grid-template-columns:minmax(0,1fr);gap:10px;padding:15px;border:1px solid #b95a61;border-radius:14px;box-sizing:border-box;background:linear-gradient(120deg,#32282b,#57282e 65%,#78303a);box-shadow:0 10px 22px #100b0e60}
.bfd-player::before{content:"";position:absolute;z-index:-1;inset:0;border-radius:inherit;pointer-events:none;background:radial-gradient(circle at 88% 16%,#ef888240 0%,transparent 26%),linear-gradient(115deg,transparent 60%,#190e1833 60% 61%,transparent 61%)}
.bfd-player::after{content:"";position:absolute;z-index:-1;right:0;bottom:0;width:60%;height:70%;border-bottom-right-radius:13px;background:#25191d4c;pointer-events:none;clip-path:polygon(0 100%,0 75%,8% 75%,8% 57%,15% 57%,15% 69%,24% 69%,24% 42%,29% 42%,29% 32%,33% 32%,33% 42%,38% 42%,38% 73%,48% 73%,48% 56%,56% 56%,56% 69%,62% 69%,62% 24%,65% 14%,68% 24%,72% 24%,72% 65%,83% 65%,83% 45%,91% 45%,91% 72%,100% 72%,100% 100%)}
.bfd-identity{display:grid;grid-template-columns:92px minmax(0,1fr) 62px;grid-template-areas:"portrait nick bag" "portrait tools bag";gap:3px 13px;align-items:center;min-width:0;padding:3px 1px}
.bfd-avatar{grid-area:portrait;position:relative;width:92px;height:92px;align-self:center;border-radius:50%;outline:1px solid #deb6a2;outline-offset:3px;background:#332b30}
.bfd-avatar img{display:block;width:100%;height:100%;box-sizing:border-box;object-fit:cover;cursor:pointer;border-radius:50%}
#bfd-dashboard .bfd-avatar>button.bfd-edit{position:absolute;inset:0;width:100%;height:100%;min-width:0;min-height:0;padding:0;border:0;border-radius:50%;background:transparent;box-shadow:none;z-index:2;overflow:visible}
#bfd-dashboard .bfd-avatar>button.bfd-edit:enabled:is(:hover,:active){background:transparent;filter:none;transform:none}
#bfd-dashboard .bfd-avatar>button.bfd-edit:focus-visible{outline:2px solid var(--bafia-button-border,#ffac93);outline-offset:4px}
#bfd-dashboard .bfd-edit .bfd-edit-mark{position:absolute;right:-4px;bottom:-4px;display:grid;place-items:center;width:28px;height:28px;box-sizing:border-box;border-radius:50%;border:1px solid var(--bfd-border,#c5948761);background:var(--bfd-bg,#513136dd);color:var(--bfd-fg,#fff4e9);box-shadow:0 2px 5px #100b0e5c;pointer-events:auto}
#bfd-dashboard .bfd-edit .bfd-edit-mark svg{display:block;width:15px;height:15px;flex:none}
#bfd-dashboard .bfd-avatar>button.bfd-edit:enabled:hover .bfd-edit-mark{filter:brightness(1.15)}
#bfd-dashboard .bfd-avatar>button.bfd-edit:enabled:active .bfd-edit-mark{filter:brightness(.9)}

.bfd-bio{display:contents}.bfd-identity .bfd-nickrow{grid-area:nick;align-self:end}.bfd-identity .bfd-quick{grid-area:tools;align-self:start}.bfd-identity .bfd-backpack{grid-area:bag;justify-self:end}
.bfd-nickrow{display:flex;align-items:center;gap:4px;flex-wrap:wrap;min-width:0;position:relative;isolation:isolate;z-index:0}
.bfd-nickrow>*{max-width:100%}
.bfd-nickrow{--bfd-nick-reserve:18px}
.bfd-nickrow:has(>.bfd-vip-active){--bfd-nick-reserve:54px}
.bfd-nick{font-size:25px;font-weight:800;line-height:1.12;letter-spacing:-.03em;white-space:normal;overflow-wrap:anywhere;min-width:0;text-align:left}
.bfd-rank{display:grid;grid-template-columns:auto auto minmax(0,1fr);gap:3px 6px;align-items:center;padding-top:7px;border-top:1px solid #dba8ac35;min-width:0}
.bfd-rank img{width:20px;height:20px;object-fit:contain}
.bfd-rank.bafia-star-rank img{transform:scale(1.05)}
.bfd-level{font-size:14px;font-weight:700;color:#ffebd8;white-space:nowrap}
.bfd-xpnum{font:600 12px/1.2 ui-monospace,monospace;text-align:right;color:#f3d4ce;overflow-wrap:anywhere;min-width:0}
.bfd-xptrack{grid-column:1/-1;min-width:0;position:relative;height:5px;border-radius:10px;background:#ffffff24;overflow:hidden;isolation:isolate;z-index:0}
.bfd-xpfill{position:absolute;inset:0 auto 0 0;border-radius:10px;background:linear-gradient(90deg,#d63c45,#f37e7e);transition:width .2s ease}
.bfd-wallet{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:0;padding:7px 0;border:1px solid #ecb7ac28;border-radius:9px;background:#281d24a8}
.bfd-currency{display:grid;grid-template-columns:17px minmax(0,1fr);gap:2px 4px;align-items:center;padding:0 8px;min-width:0;box-sizing:border-box;color:#f5e9e0;font-size:15px;font-weight:730;font-variant-numeric:tabular-nums;text-align:left}
.bfd-currency+.bfd-currency{border-inline-start:1px solid #efc5b736}.bfd-currency svg{width:17px;height:17px;display:block}.bfd-currency>span{min-width:0;overflow-wrap:anywhere}
.bfd-currency small{grid-column:1/-1;color:#d4b7b3;font-size:10px;font-weight:550;line-height:1.1}
.bfd-quick{display:flex;flex-wrap:wrap;align-items:center;gap:3px;min-width:0}
#bfd-dashboard button.bfd-btn,#bfd-dashboard button.bfd-edit{box-sizing:border-box;font-family:inherit;font-size:16px;font-weight:650;line-height:1.18;letter-spacing:0;display:flex;align-items:center;justify-content:center;gap:8px;padding:9px 10px;min-height:48px;width:100%;min-width:0;text-align:center;border:1px solid var(--bfd-border,#55454a);border-radius:10px;background:var(--bfd-bg,#332c30);color:var(--bfd-fg,#f4e6de);cursor:pointer;white-space:normal;box-shadow:0 3px 7px #160e142e;touch-action:manipulation;transition:filter .12s,transform .12s}
#bfd-dashboard button.bfd-btn:enabled:hover,#bfd-dashboard button.bfd-edit:enabled:hover{background:var(--bfd-bg,#332c30);filter:brightness(1.12)}
#bfd-dashboard button.bfd-btn:enabled:active,#bfd-dashboard button.bfd-edit:enabled:active{background:var(--bfd-bg,#332c30);filter:brightness(.9);transform:translateY(1px)}
#bfd-dashboard button.bfd-btn:focus-visible,#bfd-dashboard button.bfd-edit:focus-visible{outline:2px solid #ffac93;outline-offset:2px}
#bfd-dashboard button.bfd-btn svg,#bfd-dashboard button.bfd-btn img{display:block;flex:none;width:22px;height:22px;object-fit:contain}
#bfd-dashboard button.bfd-edit,#bfd-dashboard button.bfd-icon-action{--bfd-bg:#37262bd6;--bfd-fg:#ffede3;--bfd-border:#c594873f;box-shadow:none;position:static;min-height:49px;min-width:49px;width:49px;padding:0;gap:5px;border:1px solid var(--bfd-border);border-radius:9px;display:inline-flex;align-items:center;justify-content:center}
#bfd-dashboard button.bfd-edit{width:49px;padding:0;font-size:13px;--bfd-bg:#513136dd;--bfd-border:#c5948761}
#bfd-dashboard button.bfd-edit svg{width:19px;height:19px;flex:none}#bfd-dashboard button.bfd-icon-action svg{width:19px;height:19px}
#bfd-dashboard button.bfd-backpack{--bfd-bg:linear-gradient(145deg,#91404be8,#652d36eb);--bfd-border:#ce7c756e;--bfd-fg:#ffede2;width:62px;min-height:62px;flex-direction:column;gap:5px;padding:6px 3px;font-size:11px;box-shadow:inset 0 1px 0 #ffffff0d}
.bfd-section{display:flex;align-items:center;gap:8px;margin:0 0 8px;padding:3px 7px 3px 0;border-radius:4px;background:linear-gradient(90deg,#29272ab8 0 145px,#33303555 205px,transparent 76%);color:#eee4df;text-shadow:0 1px 2px #211c20;font-size:12px;letter-spacing:.095em;text-transform:uppercase;font-weight:750}
.bfd-section::before{content:"";width:3px;height:14px;border-radius:1px;background:#dc737a}.bfd-section::after{content:"";height:1px;flex:1;background:#b8a2a32d}
.bfd-play{display:grid;gap:10px;width:100%;margin:0 auto}
#bfd-dashboard .bfd-play button.bfd-btn{min-height:57px;padding:8px 15px;gap:12px;text-align:start;justify-content:start}.bfd-play .bfd-mode-text{align-items:flex-start;text-align:start}.bfd-play button::after{content:"";display:block;flex:0 0 7px;width:7px;height:7px;margin-inline-start:auto;border-inline-end:2px solid currentColor;border-top:2px solid currentColor;transform:rotate(45deg);opacity:.7}
.bfd-icon-tile{display:grid;place-items:center;width:35px;height:35px;flex:none;border:1px solid #ffd8c628;border-radius:9px;background:#3a161d32}
.bfd-room-lines{display:flex;flex-direction:column;justify-content:space-between;width:21px;height:16px}.bfd-room-lines>span{width:100%;height:2px;background:currentColor;border-radius:3px}
#bfd-dashboard button.bfd-rooms{--bfd-bg:linear-gradient(105deg,#c63c45,#aa2d38);--bfd-border:#e46a70;--bfd-fg:#fff5f0}
#bfd-dashboard button.bfd-competitive{--bfd-bg:linear-gradient(105deg,#873541,#682e38);--bfd-border:#ad6069;--bfd-fg:#fff0e9}
#bfd-dashboard button.bfd-competitive svg{stroke:currentColor}
.bfd-mode-text{display:flex;min-width:0;flex-direction:column;align-items:center;gap:3px;text-align:center;line-height:1.15}
.bfd-mode-text>span:first-child{font-size:17px;font-weight:740;overflow-wrap:anywhere;letter-spacing:-.02em}
.bfd-online{color:#e0f3d6;display:flex;align-items:center;gap:5px}.bfd-online::before{content:"";width:6px;height:6px;flex:none;border-radius:50%;background:#a5dca0}
.bfd-other{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
#bfd-dashboard .bfd-other button.bfd-btn{font-size:15px;min-height:53px;padding:8px 10px}
#bfd-dashboard .bfd-other .bfd-shop{flex-direction:column;gap:8px}#bfd-dashboard .bfd-other .bfd-shop svg{width:24px;height:24px}
.bfd-other>.bfd-rating,.bfd-other>.bfd-history{grid-column:1}.bfd-other>.bfd-shop{grid-column:2;grid-row:2/4}
#bfd-dashboard button.bfd-social{--bfd-bg:linear-gradient(105deg,#96333d,#7d2933);--bfd-border:#b75960;--bfd-fg:#fff0eb}
#bfd-dashboard button.bfd-rating,#bfd-dashboard button.bfd-history{--bfd-bg:linear-gradient(105deg,#783039,#662a32);--bfd-border:#a14b54;--bfd-fg:#ffede8}
.bfd-menu-icon{color:#f8c5c1;flex:none;display:flex;align-items:center}
.bfd-notice{display:flex;align-items:center;flex-wrap:wrap;justify-content:flex-start;gap:4px;font-size:12px;color:#ffceb7;background:#622129;padding:3px 5px;border-radius:6px}
#bfd-dashboard .bfd-notice img{width:14px;height:14px}
#bfd-dashboard button.bfd-shop{--bfd-bg:linear-gradient(145deg,#65513d,#47392d);--bfd-border:#a0805b;--bfd-fg:#f6e5bd;flex-wrap:wrap;align-content:center}
.bfd-shop .bfd-mode-text>span:first-child{font-size:17px}
#bfd-dashboard:has(.bfd-player.bfb-custom) .bfd-player{border-color:#a782857d;box-shadow:0 8px 20px #100b0e45}
#bfd-dashboard .bfd-player.bfb-custom button.bfd-edit,#bfd-dashboard .bfd-player.bfb-custom button.bfd-icon-action,#bfd-dashboard .bfd-player.bfb-custom button.bfd-backpack{--bfd-bg:#432c34cf;--bfd-border:#d1a4a44d;--bfd-fg:#fff1e8}
#bfd-dashboard .bfd-player.bfb-custom .bfd-wallet{background:#2b2029b8;border-color:#e3c7c92d}
#bfd-dashboard .bfd-player.bfb-custom .bfd-currency small{color:#d9d2d5}
#bfd-dashboard .bfd-player.bfb-custom .bfd-xpfill{background:linear-gradient(90deg,#b86b73,#de9799)}
#bfd-dashboard:has(.bfd-player.bfb-custom) button.bfd-rooms{--bfd-bg:linear-gradient(110deg,#a74750,#853741);--bfd-border:#c4747b;--bfd-fg:#fff5ef}
#bfd-dashboard:has(.bfd-player.bfb-custom) button.bfd-competitive{--bfd-bg:linear-gradient(110deg,#783a45,#61303b);--bfd-border:#a26b72;--bfd-fg:#f7eee9}
#bfd-dashboard:has(.bfd-player.bfb-custom) button.bfd-rooms .bfd-icon-tile{background:#97484f5c;border-color:#d88a8859;color:#f7c0ba}
#bfd-dashboard:has(.bfd-player.bfb-custom) button.bfd-competitive .bfd-icon-tile{background:#43272ea6;border-color:#b88c9136;color:#e5c9c9}
#bfd-dashboard:has(.bfd-player.bfb-custom) button.bfd-social{--bfd-bg:linear-gradient(110deg,#82404c,#6c333e);--bfd-border:#a1636c;--bfd-fg:#f5ece8}
#bfd-dashboard:has(.bfd-player.bfb-custom) button.bfd-rating,#bfd-dashboard:has(.bfd-player.bfb-custom) button.bfd-history{--bfd-bg:linear-gradient(110deg,#703b46,#5d303a);--bfd-border:#94606a;--bfd-fg:#f3eae6}
#bfd-dashboard:has(.bfd-player.bfb-custom) .bfd-menu-icon{color:#d8c8cc}
#bfd-dashboard:has(.bfd-player.bfb-custom) button.bfd-shop{--bfd-bg:linear-gradient(145deg,#635140,#4e3e33);--bfd-border:#9a8568;--bfd-fg:#efdfbe}

@media (min-height:700px) and (max-width:650px){
#bfd-dashboard .bfd-content{gap:23px}
#bfd-dashboard .bfd-section{margin-bottom:10px}
#bfd-dashboard .bfd-play,#bfd-dashboard .bfd-other{gap:13px}
#bfd-dashboard .bfd-play button.bfd-btn{min-height:64px}
#bfd-dashboard .bfd-other button.bfd-btn{min-height:59px}
}
@container (max-width:422px){
.bfd-identity{grid-template-columns:88px minmax(0,1fr) 59px;grid-template-areas:"portrait nick bag" "portrait tools tools";gap:4px 10px}
.bfd-avatar{width:88px;height:88px}
#bfd-dashboard button.bfd-backpack{width:59px;min-height:42px;gap:3px}
#bfd-dashboard button.bfd-backpack svg{width:17px;height:17px}
}
@container (max-width:310px){
#bfd-dashboard .bfd-player.bfd-panorama .bfd-wallet{margin:0 -15px -15px;padding:7px 15px 22px;border-radius:0 0 13px 13px;border-inline:0;border-bottom:0}
#bfd-dashboard .bfd-player.bfd-panorama .bfd-currency{font-size:12px}
.bfd-identity{grid-template-columns:80px minmax(0,1fr);grid-template-areas:"portrait nick" "portrait bag" "tools tools";row-gap:6px}
.bfd-avatar{width:80px;height:80px}.bfd-identity .bfd-backpack{justify-self:start}
#bfd-dashboard .bfd-other{gap:6px}
}
@container (min-width:520px){
.bfd-content{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;align-content:start;justify-content:normal}
.bfd-content>.bfd-player{grid-column:1/-1}
.bfd-content>section{min-width:0}
}
/* Panorama: the live card only. Keep the original controls, decoration layers,
   crop transform and Appearance.ts theme variables. Rows grow for wrapped text. */
.bfd-panorama-default-art{display:none}
#bfd-dashboard .bfd-player.bfd-panorama .bfd-avatar:has(>img[data-bafia-photo-border]){outline:0;box-shadow:0 4px 16px #10061466}
@container (min-width:311px){
.bfd-player.bfd-panorama:not(.bfb-custom)>.bfd-panorama-default-art{display:block;position:absolute;z-index:-1;inset:0;pointer-events:none;border-radius:inherit;overflow:hidden;isolation:isolate}
.bfd-panorama-default-art::before{content:"";position:absolute;z-index:-1;inset:0;border-radius:inherit;pointer-events:none;background:radial-gradient(circle at 88% 16%,#ef888240 0%,transparent 26%),linear-gradient(115deg,transparent 60%,#190e1833 60% 61%,transparent 61%)}
.bfd-panorama-default-art::after{content:"";position:absolute;z-index:-1;right:0;bottom:0;width:60%;height:70%;border-bottom-right-radius:13px;background:#25191d4c;pointer-events:none;clip-path:polygon(0 100%,0 75%,8% 75%,8% 57%,15% 57%,15% 69%,24% 69%,24% 42%,29% 42%,29% 32%,33% 32%,33% 42%,38% 42%,38% 73%,48% 73%,48% 56%,56% 56%,56% 69%,62% 69%,62% 24%,65% 14%,68% 24%,72% 24%,72% 65%,83% 65%,83% 45%,91% 45%,91% 72%,100% 72%,100% 100%)}

  #bfd-dashboard .bfd-player.bfd-panorama{
    --portrait:92px;
    --upper:128.5px;
    --inset:19px;
    --gutter:18px;
    padding:0;
    gap:0;
    grid-template-columns:var(--inset) var(--portrait) var(--gutter) minmax(0,1fr) 44px 44px 9px;
    grid-template-rows:1fr calc(var(--portrait) - 84px) auto minmax(40px,auto) auto auto;
    color:#fff3e8;
    text-shadow:0 1px 3px #140c19a0;
    font-variant-numeric:tabular-nums;
  }
  /* Balance: reduce empty upper space by 44 CSS pixels. Keep 1px borders separate from
     content because the launcher scales and rounds each border independently. */
  #bfd-dashboard .bfd-player.bfd-panorama:before,
  #bfd-dashboard .bfd-player.bfd-panorama:after{
    display:block;position:static;visibility:hidden;box-sizing:content-box;
    width:0;height:auto;min-height:var(--upper);grid-area:1/1/5/-1;
    border-block:1px solid transparent;background:none;clip-path:none;
  }
  #bfd-dashboard .bfd-player.bfd-panorama:after{grid-area:5/1/6/-1;min-height:12px;border:none}
  .bfd-player.bfd-panorama :is(.bfd-identity,.bfd-bio,.bfd-quick){display:contents}
  .bfd-player.bfd-panorama .bfd-avatar{
    grid-area:2/2/5/3;
    align-self:end;
    width:var(--portrait);height:var(--portrait);
    outline:none;
    box-shadow:0 0 0 2px #291c24,0 0 0 3.5px #ffcfaa,0 4px 16px #10061466;
  }
  #bfd-dashboard .bfd-player.bfd-panorama button.bfd-edit{
    --bfd-bg:linear-gradient(155deg,#b95157,#7c2838);
    --bfd-border:#ffccae;
  }
  #bfd-dashboard .bfd-player.bfd-panorama .bfd-edit-mark{height:27px;width:27px;border-width:1.5px}
  #bfd-dashboard .bfd-player.bfd-panorama .bfd-edit-mark svg{width:15px;height:15px}
  #bfd-dashboard .bfd-player.bfd-panorama .bfd-identity .bfd-nickrow{
    grid-area:3/4;
    align-self:center;margin-top:8px;
    flex-wrap:nowrap;
    gap:5px;
    pointer-events:none;
  }
  .bfd-player.bfd-panorama .bfd-nickrow>div:not(:has([data-bafia-username-animation])){min-width:0!important}
  .bfd-player.bfd-panorama .bfd-nickrow:has([data-bafia-username-animation]) .bfd-nick{font-size:clamp(18px,5cqi,25px)!important;text-align:center}
  .bfd-player.bfd-panorama .bfd-nickrow:after{
    content:"";width:6px;height:6px;flex:none;
    border:solid #ffd1b5;border-width:2px 2px 0 0;
    transform:rotate(45deg);margin:0 5px 0 1px;
  }
  #bfd-dashboard .bfd-player.bfd-panorama .bfd-identity button.bfd-btn{
    --bfd-bg:transparent;--bfd-border:transparent;
    width:44px;height:44px;min-width:0;min-height:44px;
    padding:0;box-shadow:none;align-self:center;
    filter:drop-shadow(0 1px 2px #1c0c1bb0);
  }
  #bfd-dashboard .bfd-player.bfd-panorama .bfd-identity button.bfd-btn svg{width:24px;height:24px}
  /* The existing, named profile button covers the nickname and chevron.
     It stays focusable even with an empty or not-yet-loaded nickname. */
  #bfd-dashboard .bfd-player.bfd-panorama .bfd-quick button.bfd-icon-action:first-child{
    grid-area:3/4;width:100%;height:auto;align-self:stretch;z-index:1;
    background:transparent;border:0;filter:none;color:transparent;
  }
  .bfd-player.bfd-panorama .bfd-quick button:first-child svg,
  .bfd-player.bfd-panorama .bfd-backpack>span:last-child{display:none!important}
  #bfd-dashboard .bfd-player.bfd-panorama .bfd-identity .bfd-backpack{grid-area:3/5;position:relative;top:4px}
  #bfd-dashboard .bfd-player.bfd-panorama .bfd-quick button:last-child{grid-area:3/6;position:relative;top:4px}
  .bfd-player.bfd-panorama .bfd-quick button:last-child:before{
    content:"";position:absolute;left:-1px;height:15px;width:1px;background:#ffebd547;
  }
  .bfd-player.bfd-panorama .bfd-rank{
    grid-area:4/4/5/-1;
    padding:0;margin:0 17px 3px 0;border:0;
    grid-template-columns:16px auto minmax(0,1fr);gap:10px 4px;align-content:end;
  }
  .bfd-player.bfd-panorama .bfd-rank img{width:16px;height:16px}
  .bfd-player.bfd-panorama .bfd-rank.bafia-star-rank img{transform:scale(1.0625)}
  .bfd-player.bfd-panorama .bfd-rank:not(:has(img[src])) img{display:none}
  .bfd-player.bfd-panorama .bfd-rank:not(:has(img[src])):before{
    content:"";width:12px;height:12px;background:#ffbc91;
    clip-path:polygon(0 36%,50% 0,100% 36%,50% 72%,0 36%,0 51%,50% 87%,100% 51%,100% 65%,50% 100%,0 65%);
  }
  .bfd-player.bfd-panorama .bfd-level{font-size:13px}
  .bfd-player.bfd-panorama .bfd-xpnum{font-weight:700;font-family:inherit;line-height:1.25;color:#f9e6df}
  .bfd-player.bfd-panorama .bfd-xptrack{height:4px;background:#ffede63d}
  #bfd-dashboard .bfd-player.bfd-panorama .bfd-xpfill{background:linear-gradient(90deg,#e84963,#ffb278)}
  #bfd-dashboard .bfd-player.bfd-panorama .bfd-wallet{
    grid-area:6/1/7/-1;align-items:center;
    box-sizing:content-box;min-height:37px;padding:4px 14px;margin:0;
    border:0;border-top:1px solid #fccebc30;border-radius:0 0 13px 13px;background:rgba(23,14,23,.36);
  }
  .bfd-player.bfd-panorama .bfd-currency{
    grid-template-columns:21px minmax(0,max-content);
    gap:2px 8px;justify-content:center;
    padding:0 4px;line-height:1.1;font-size:13px;position:relative;border:0;
  }
  .bfd-player.bfd-panorama .bfd-currency>span:first-child{grid-row:1/3}
  .bfd-player.bfd-panorama .bfd-currency svg{width:21px;height:21px}
  #bfd-dashboard .bfd-player.bfd-panorama .bfd-currency small{grid-column:2;color:#ecdcd9;font-size:10px;font-weight:400}
  .bfd-player.bfd-panorama .bfd-currency+.bfd-currency:before{
    content:"";position:absolute;left:0;width:1px;height:21px;background:#fccebc30;
  }
}
@container (min-width:311px) and (max-width:422px){
  #bfd-dashboard .bfd-player.bfd-panorama{--portrait:88px;--upper:136.47px}
  #bfd-dashboard .bfd-player.bfd-panorama:after{min-height:10px;border-block:1px solid transparent}
}
@container (min-width:311px) and (max-width:370px){
  #bfd-dashboard .bfd-player.bfd-panorama{--inset:13px;--gutter:12px}
  .bfd-player.bfd-panorama .bfd-rank{margin-right:10px}
  .bfd-player.bfd-panorama .bfd-level,.bfd-player.bfd-panorama .bfd-xpnum{font-size:11px}
  .bfd-player.bfd-panorama .bfd-currency{gap:2px 4px;font-size:12px}
  .bfd-player.bfd-panorama .bfd-nick{font-size:19px!important}
  .bfd-player.bfd-panorama .bfd-nickrow>div:has([data-bafia-username-animation]){padding-inline:5px!important}
  .bfd-player.bfd-panorama .bfd-nickrow>span{font-size:18px!important}
}

/* Animated nicknames need the same wide plate on narrow banners. Reuse the
   empty upper area for the two controls only when the animation would compete
   for width; keep the profile hit target over the entire nickname row. */
@container (min-width:311px) and (max-width:450px){
  #bfd-dashboard .bfd-player.bfd-panorama:has(.bfd-nickrow [data-bafia-username-animation]) .bfd-identity .bfd-nickrow{grid-area:3/4/4/7}
  #bfd-dashboard .bfd-player.bfd-panorama:has(.bfd-nickrow [data-bafia-username-animation]) .bfd-quick button.bfd-icon-action:first-child{grid-area:3/4/4/7}
  #bfd-dashboard .bfd-player.bfd-panorama:has(.bfd-nickrow [data-bafia-username-animation]) .bfd-identity .bfd-backpack{grid-area:1/5;align-self:end;top:0}
  #bfd-dashboard .bfd-player.bfd-panorama:has(.bfd-nickrow [data-bafia-username-animation]) .bfd-quick button:last-child{grid-area:1/6;align-self:end;top:0}
}

/* Duet, with the requested larger Rooms tile. Banner selectors unchanged. */
#bfd-dashboard .bfd-content>section>.bfd-section{background:transparent;margin-bottom:9px;font-size:13px;letter-spacing:.095em}
#bfd-dashboard .bfd-play{grid-template-columns:minmax(0,.9fr) minmax(0,1.1fr);gap:11px}
#bfd-dashboard .bfd-play button.bfd-btn{position:relative;isolation:isolate;overflow:hidden;display:grid;grid-template-columns:auto minmax(0,1fr);grid-template-rows:auto 1fr;align-items:start;align-content:stretch;justify-content:stretch;gap:10px 3px;min-height:108px;padding:13px 12px;border-radius:14px;box-shadow:0 4px 11px #1b12152b}
#bfd-dashboard .bfd-play button.bfd-btn::before{content:"";position:absolute;z-index:-1;right:-13px;top:-46px;width:115px;height:128px;border:1px solid #ffdec120;border-radius:12px;transform:rotate(38deg);box-shadow:0 0 0 9px #ffdbb90b,0 0 0 21px #ffdbb908;pointer-events:none}
#bfd-dashboard .bfd-play .bfd-icon-tile{width:32px;height:32px;grid-column:1;grid-row:1;align-self:start;justify-self:start;border:0;border-radius:0;background:transparent;color:#ffd1bd}
#bfd-dashboard .bfd-play .bfd-icon-tile svg{width:31px;height:31px;stroke:currentColor}
#bfd-dashboard .bfd-play .bfd-mode-text{display:contents}
#bfd-dashboard .bfd-play .bfd-mode-text>span:first-child{grid-area:2/1/3/-1;align-self:end;text-align:left;font-size:18px;font-weight:750;letter-spacing:-.025em;line-height:1.12;min-width:0;overflow-wrap:anywhere}
#bfd-dashboard .bfd-play .bfd-competitive .bfd-mode-text>span:first-child{font-size:clamp(12px,3.35cqi,16px)}
#bfd-dashboard .bfd-play .bfd-online{grid-area:1/2;justify-self:end;align-self:start;min-width:0;gap:4px;font-size:12px;line-height:1.15;color:#ffede3;text-align:right;overflow-wrap:anywhere;margin-top:7px}
#bfd-dashboard .bfd-play button.bfd-rooms::after{content:"";display:block;grid-area:1/2;justify-self:end;align-self:start;margin:7px 3px 0 0;width:10px;height:10px;border-width:2px;opacity:.85}
#bfd-dashboard .bfd-play button.bfd-competitive::after{display:none}
#bfd-dashboard .bfd-other{display:grid;grid-template-columns:minmax(0,1fr);gap:0;border:1px solid #c5a09582;border-radius:14px;overflow:hidden;box-shadow:0 3px 10px #1b12152b;--bfd-duet-social:linear-gradient(100deg,#39252a,#2c2025);background:var(--bfd-duet-social)}
#bfd-dashboard .bfd-other button.bfd-btn{display:grid;grid-template-columns:26px minmax(0,1fr) auto 9px;align-items:center;justify-content:stretch;gap:10px;min-height:54px;padding:9px 14px;border:0;border-radius:0;box-shadow:none;text-align:left;font-size:16px;position:relative;grid-column:auto;grid-row:auto}
#bfd-dashboard .bfd-other button.bfd-btn:not(.bfd-shop),#bfd-dashboard .bfd-other button.bfd-btn:not(.bfd-shop):enabled:is(:hover,:active){background:var(--bfd-duet-social);color:#fff0e9}
#bfd-dashboard .bfd-other button.bfd-btn:not(.bfd-shop)::before{content:"";position:absolute;left:50px;right:14px;bottom:0;height:1px;background:#ffded224;pointer-events:none}
#bfd-dashboard .bfd-other button.bfd-btn::after{content:"";grid-column:4;width:7px;height:7px;border-top:2px solid currentColor;border-right:2px solid currentColor;transform:rotate(45deg);justify-self:center;opacity:.62}
#bfd-dashboard .bfd-other .bfd-menu-icon,#bfd-dashboard .bfd-other .bfd-shop>span:first-child{grid-column:1;display:grid;place-items:center;color:#f7c8b9}
#bfd-dashboard .bfd-other .bfd-menu-icon svg,#bfd-dashboard .bfd-other .bfd-shop svg{width:23px;height:23px}
#bfd-dashboard .bfd-other .bfd-link-label{grid-column:2;font-size:16px;font-weight:700;min-width:0;overflow-wrap:anywhere;text-align:left}
#bfd-dashboard .bfd-other .bfd-notice{grid-column:3;background:transparent;color:#ffd1bf;gap:3px;padding:0;justify-content:flex-end;flex-wrap:wrap;max-width:105px;font-weight:700;font-variant-numeric:tabular-nums}
#bfd-dashboard .bfd-other .bfd-notice img{width:13px;height:13px;margin-left:2px!important}
#bfd-dashboard .bfd-other button.bfd-shop{--bfd-bg:linear-gradient(105deg,#704a32,#51352a);color:var(--bfd-fg,#ffe4b7)}
#bfd-dashboard .bfd-other button.bfd-shop::after,#bfd-dashboard .bfd-other button.bfd-shop>span:first-child{color:#f7d79c}
[data-bafia-button-theme="1"] #bfd-dashboard .bfd-other{--bfd-duet-social:var(--bafia-button-secondary);border-color:var(--bafia-button-border)}
[data-bafia-button-theme="1"] #bfd-dashboard .bfd-other button.bfd-btn:not(.bfd-shop){color:var(--bfd-fg,#fff7f3)}
@container(max-width:370px){
  #bfd-dashboard .bfd-play{gap:8px}
  #bfd-dashboard .bfd-play button.bfd-btn{min-height:98px;padding:10px 8px;gap:8px 2px}
  #bfd-dashboard .bfd-play .bfd-icon-tile,#bfd-dashboard .bfd-play .bfd-icon-tile svg{width:26px;height:26px}
  #bfd-dashboard .bfd-play .bfd-online{font-size:11px!important;margin-top:4px}
  #bfd-dashboard .bfd-play .bfd-competitive .bfd-mode-text>span:first-child{font-size:clamp(11px,3.35cqi,13px)}
  #bfd-dashboard .bfd-other button.bfd-btn{padding-inline:11px;gap:8px;min-height:52px}
  #bfd-dashboard .bfd-other .bfd-link-label{font-size:15px}
}
@container(min-width:520px){
  #bfd-dashboard .bfd-content{grid-template-columns:minmax(0,1fr)}
  #bfd-dashboard .bfd-other{grid-template-columns:repeat(2,minmax(0,1fr))}
  #bfd-dashboard .bfd-other button.bfd-btn:nth-child(odd):not(.bfd-shop){border-right:1px solid #ffded224}
  #bfd-dashboard .bfd-other button.bfd-shop{grid-column:1/-1}
}

@container(max-width:519px){
  #bfd-dashboard .bfd-other button.bfd-btn{min-height:clamp(54px,calc(10dvh - 20px),66px)}
}
@container(max-width:370px){
  #bfd-dashboard .bfd-other button.bfd-btn{min-height:clamp(52px,calc(10dvh - 22px),62px)}
}
`;
    const scrollDash=document.createElement('div');scrollDash.className='bfd-scroll';
    resetDash(div,'bfd-content');
    this.element.appendChild(dashboardCSS);this.element.appendChild(scrollDash);scrollDash.appendChild(div);
    resetDash(profileArea,'bfd-player');
    profileArea.classList.add('bfd-panorama');
    const standardBannerArt=document.createElement('span');standardBannerArt.className='bfd-panorama-default-art';standardBannerArt.setAttribute('aria-hidden','true');
    resetDash(centerProfile,'bfd-identity');
    resetDash(avatarWrap,'bfd-avatar');
    avatar.style.width='100%';avatar.style.height='100%';
    resetDash(editAvatar,'bfd-edit');editAvatar.title='Изменить фото';editAvatar.setAttribute('aria-label','Изменить фото');
    resetDash(nickRow,'bfd-nickrow');nickWrap.style.maxWidth='100%';nick.style.whiteSpace='normal';nick.style.overflowWrap='anywhere';nick.style.fontSize='25px';nick.style.lineHeight='1.12';nick.style.color='#fff4e9';nick.classList.add('bfd-nick');
    const bioDash=document.createElement('div');bioDash.className='bfd-bio';bioDash.appendChild(nickRow);
    centerProfile.appendChild(bioDash);
    resetDash(rankEl,'bfd-rank');resetDash(rankLvl,'bfd-level');resetDash(rankLvl2,'bfd-xpnum');resetDash(xpTrack,'bfd-xptrack');resetDash(xpFill,'bfd-xpfill');xpFill.style.width='0%';
    rankEl.append(rankImg,rankLvl,rankLvl2,xpTrack);
    const walletDash=document.createElement('div');walletDash.className='bfd-wallet';
    for(const [fieldD,iconD,valueD,labelD] of [[trophyBox,trophyIcon,trophyValue,'Рейтинг'],[silverBox,silverIcon,silverCoinsValue,'Серебро'],[goldBox,goldIcon,goldCoinsValue,'Золото']] as const){
      resetDash(fieldD,'bfd-currency');fieldD.replaceChildren(iconD,valueD,textDash('small','',labelD));walletDash.appendChild(fieldD);
    }
    resetDash(profileButtons,'bfd-quick');
    for(const [bD,labelD] of [[btnProfile,'Профиль'],[btnSettings,'Настройки']] as const){resetDash(bD,'bfd-btn');bD.classList.add('bfd-icon-action');bD.title=labelD;bD.setAttribute('aria-label',labelD);}
    resetDash(btnBackpackTop,'bfd-btn');btnBackpackTop.classList.add('bfd-backpack');btnBackpackTop.title='Рюкзак';btnBackpackTop.setAttribute('aria-label','Рюкзак');
    editAvatar.type='button';const editMarkD=document.createElement('span');editMarkD.className='bfd-edit-mark';editMarkD.setAttribute('aria-hidden','true');editMarkD.append(...Array.from(editAvatar.childNodes));const pencilD=editMarkD.querySelector('svg');pencilD?.setAttribute('width','15');pencilD?.setAttribute('height','15');editAvatar.appendChild(editMarkD);avatarWrap.appendChild(editAvatar);profileButtons.replaceChildren(btnProfile,btnSettings);bioDash.appendChild(profileButtons);centerProfile.appendChild(btnBackpackTop);
    profileArea.replaceChildren(standardBannerArt,centerProfile,rankEl,walletDash);
    const bannerHost=this.element.querySelector('.bfd-header');
    if(bannerHost instanceof HTMLElement)attachLocalBanner(profileArea,bannerHost,App.user.playerObjectId);

    const gameDash=document.createElement('section');const modesDash=document.createElement('div');modesDash.className='bfd-play';
    resetDash(btnRooms,'bfd-btn');btnRooms.classList.add('bfd-rooms');
    resetDash(roomsIcon,'bfd-room-lines');for(const lineD of Array.from(roomsIcon.children)){if(lineD instanceof HTMLElement)lineD.removeAttribute('style');}
    const roomTileD=document.createElement('span');roomTileD.className='bfd-icon-tile';roomTileD.appendChild(iconDash('<path d="M3 21h18M6 21V5l10-2v18M16 6h3v15M11 12h.1"/>'));
    const roomTextD=document.createElement('span');roomTextD.className='bfd-mode-text';roomTextD.appendChild(roomsText);
    btnRooms.replaceChildren(roomTileD,roomTextD);
    resetDash(btnMM,'bfd-btn');btnMM.classList.add('bfd-competitive');resetDash(mmTextWrap,'bfd-mode-text');resetDash(mmOnlineText,'bfd-online');
    mmOnlineText.style.fontWeight='500';
    const mmTileD=document.createElement('span');mmTileD.className='bfd-icon-tile';mmTileD.appendChild(mmIcon);
    btnMM.replaceChildren(mmTileD,mmTextWrap);
    modesDash.append(btnMM,btnRooms);gameDash.append(titleDash('Играть'),modesDash);
    const linksDash=document.createElement('section');const gridDash=document.createElement('div');gridDash.className='bfd-other';
    for(const bD of [btnGlobalChat,btnFriends,btnRatings,btnHistory])resetDash(bD,'bfd-btn');btnGlobalChat.classList.add('bfd-social');btnFriends.classList.add('bfd-social');
    chatText.classList.add('bfd-link-label');friendsText.classList.add('bfd-link-label');
    btnGlobalChat.replaceChildren(iconDash('<path d="M21 11.5a9 9 0 0 1-9 9 9 9 0 0 1-4-.9L3 21l1.4-4.8A9 9 0 1 1 21 11.5Z"/><path d="M8 10h8M8 14h5"/>'),chatText);
    btnFriends.replaceChildren(iconDash('<circle cx="9" cy="8" r="3.5"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 5a3.5 3.5 0 0 1 0 7M21 20v-2a6 6 0 0 0-4-5.5"/>'),friendsText);
    btnRatings.replaceChildren(iconDash('<path d="M5 20V11h4v9M10 20V4h4v16m1 0v-6h4v6M3 20h18"/>'),textDash('span','bfd-link-label','Рейтинги'));
    btnHistory.replaceChildren(iconDash('<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5.2l3.6 2.2"/>'),textDash('span','bfd-link-label','История'));
    btnRatings.classList.add('bfd-rating');btnHistory.classList.add('bfd-history');gridDash.append(btnGlobalChat,btnFriends,btnRatings,btnHistory);linksDash.append(titleDash('Сообщество'),gridDash);
    resetDash(btnShop,'bfd-btn');btnShop.classList.add('bfd-shop');
    const shopCopyD=document.createElement('span');shopCopyD.className='bfd-link-label';shopCopyD.appendChild(shopText);
    btnShop.replaceChildren(shopIcon,shopCopyD);gridDash.appendChild(btnShop);
    initBafiaPoolOnline(App);
    
    menu.replaceChildren();
    div.replaceChildren(profileArea,gameDash,linksDash);




    // const btnShop = document.createElement('button');
    // btnShop.textContent = 'Магазин';
    // btnShop.style.width = '60%';
    // btnShop.style.margin = '3px';
    // btnShop.disabled = true;
    // div.appendChild(btnShop);
    // div.appendChild(document.createElement('br'));

    // const btnRules = document.createElement('button');
    // btnRules.textContent = 'Правила';
    // btnRules.style.width = '60%'
    // btnRules.style.margin = '3px'
    // btnRules.disabled = true;
    // div.appendChild(btnRules);
    // div.appendChild(document.createElement('br'));

    
    
    updateInfo();

    App.server.send(PacketDataKeys.ADD_CLIENT_TO_DASHBOARD, {
      [PacketDataKeys.USER_OBJECT_ID]: App.user.objectId,
      [PacketDataKeys.TOKEN]: App.user.token
    });
    const data = await this.readPacket(PacketDataKeys.DASHBOARD);
    if (this.lifecycleClosed || App.screen !== this) return;
    if (!data) {
      this.networkError("Не удалось обновить главное меню.", () => { App.screen = new Dashboard(); });
      return;
    }
    
    const db = data[PacketDataKeys.DASHBOARD];
    const du = db[PacketDataKeys.DASHBOARD_USER];
    App.user.update(du);
    initBafiaPoolOnline(App);
    if(bannerHost instanceof HTMLElement)attachLocalBanner(profileArea,bannerHost,App.user.playerObjectId);


    competitiveScore =
  Number(du[PacketDataKeys.MATCH_MAKING_SCORE]) || 0;

    dashboardVipVariant =
      String(
        du?.[PacketDataKeys.VIP] ??
        ''
      );

    const wallet = db[PacketDataKeys.USER_ACCOUNT_COINS];
    if (wallet?.[PacketDataKeys.GOLD_COINS] != null) App.user.goldCoins = wallet[PacketDataKeys.GOLD_COINS];
    if (wallet?.[PacketDataKeys.SILVER_COINS] != null) App.user.sliverCoins = wallet[PacketDataKeys.SILVER_COINS];
    
    /*
      Restore active Dashboard decorations.
      VIP stays outside nickWrap so the animation never covers it.
    */
    try {
      App.server.send("bpg", {
        [PacketDataKeys.USER_OBJECT_ID]: App.user.objectId,
        [PacketDataKeys.TOKEN]: App.user.token
      });

      const backpackPacket =
        await this.readPacket("bpg", 3500);
      if (this.lifecycleClosed || App.screen !== this) return;

      const dashboardDecorations =
        decorationsFromActiveBackpack(
          backpackPacket?.bp?.bads ?? []
        );

      applyPhotoBorder(
        avatar,
        dashboardDecorations,
        isMobile() ? 5 : 6
      );

      renderUsernameDecorations(
        nickWrap,
        nick,
        dashboardDecorations,
        {
          backgroundPadding: "2px 9px",
          animationPadding:
            isMobile()
              ? "2px 16px"
              : "3px 18px",
          animationMinHeight:
            isMobile()
              ? "34px"
              : "38px",

          /*
            Match the same Android-like wide pill we use in ProfileInfo.
            Dashboard avatar is 115px on mobile / 130px on desktop.
            ~1.17x avatar width gives ~135px / ~152px.
          */
          animationMinWidth:
            isMobile()
              ? "135px"
              : "152px",

          borderRadius: "9px"
        }
      );
    if(nickWrap.style.minWidth)nickWrap.style.minWidth='min('+nickWrap.style.minWidth+', max(0px, calc(100% - var(--bfd-nick-reserve, 54px))))';nickWrap.style.flexShrink='1';
    if(!dashboardDecorations?.['3']?.['1'] && !dashboardDecorations?.['1']?.['1'] && !dashboardDecorations?.['0']?.['2']) nick.style.color='#fff4e9';
    } catch(error) {
      console.warn(
        "Dashboard decorations error:",
        error
      );
    }

    /*
      Real "в сети" count.
      mmfun = players found during search, NOT current online.
      The old client uses:
        mmguiabk { mmbpa: 12 } -> mmuiabk
    */
    App.server.send("mmguiabk", {
      mmbpa: 12
    });

    App.server
      .awaitPacket("mmuiabk")
      .then((packet: any) => {
        matchmakingOnline =
          Number(packet?.mmuiabk) || 0;

        mmOnlineText.textContent =
          `в сети: ${matchmakingOnline}`;
      })
      .catch(() => {});

    updateInfo();
    if (wallet?.[PacketDataKeys.GOLD_COINS] == null) goldCoinsValue.textContent = "—";
    if (wallet?.[PacketDataKeys.SILVER_COINS] == null) silverCoinsValue.textContent = "—";

    if(du[PacketDataKeys.USERNAME] == '') (async () => {
      async function send() {
        const uu = await PromptBox(`Для игры и общения с другими игроками у вас должен быть установлен Никнэйм`);

        App.server.send(PacketDataKeys.USERNAME_SET, {
          [PacketDataKeys.USER_OBJECT_ID]: App.user.objectId,
          [PacketDataKeys.TOKEN]: App.user.token,
          [PacketDataKeys.USERNAME]: uu
        });
      }

      this.on('message', async json => {
        if(json[PacketDataKeys.TYPE] == PacketDataKeys.USERNAME_HAS_WRONG_SYMBOLS) {
          await MessageBox(`Для никнейма вы можете использовать только 0-9 а-Я a-Z символы`);
          send();
        } else if(json[PacketDataKeys.TYPE] == PacketDataKeys.USERNAME_IS_EXISTS) {
          await MessageBox(`Данный никнейм уже зарегистрирован`);
          await send()
        } else if(json[PacketDataKeys.TYPE] == PacketDataKeys.USERNAME_IS_OUT_OF_BOUNDS) {
          await MessageBox(`Никнейм слишком короткий или длинный.\nНикнейм должен состоять из 3-12 символы`);
          await send()
        } else if(json[PacketDataKeys.TYPE] == PacketDataKeys.USERNAME_IS_EMPTY) {
          await MessageBox(`Никнейм не может быть пустым`);
          await send()
        } else if(json[PacketDataKeys.TYPE] == PacketDataKeys.USERNAME_SET) {
          const profiles = JSON.parse(await fs.readFile(App.getPathProfiles())) as Profile[];

          const acc = profiles.find(e => e.name == '');
          if(!acc) {
            alert(`Ошибка... Отправь эту ошибку разработчику\n\n ${JSON.stringify(profiles)}`);
            return;
          }
          acc.name = json[PacketDataKeys.USERNAME];

          await fs.writeFile(App.getPathProfiles(), JSON.stringify(profiles));
          App.screen = new Dashboard();
        } else if(json[PacketDataKeys.TYPE] == PacketDataKeys.SIGN_IN_ERROR) {
          await MessageBox(`Что-то не пошло так\nКод ошибки: ${json[PacketDataKeys.ERROR]}`);
          await send();
        }
      });

      send();
    })();

    const requests = Number(db[PacketDataKeys.FRIENDSHIP_REQUESTS]);
    const newMessages = Number(db[PacketDataKeys.NEW_MESSAGES]);

    // пиздец говнокод, похуй
    if(newMessages > 0 || requests > 0){
      {
        const div1 = document.createElement('div');
        div1.className='bfd-notice';div1.style.display='flex';
        div1.style.alignItems = 'center';
        div1.textContent = newMessages > 0 ? newMessages + '' : '';
        if(newMessages > 0) {
          const img = document.createElement('img');
          img.width = 18;
          img.height = 14;
          img.style.marginLeft = '5px';
          getTexture('ui/0Y.png').then(e => img.src = e);
          div1.appendChild(img);
        }
        btnFriends.appendChild(div1);
        {
          const e = document.createElement('div');
          e.style.display = 'flex';
          e.style.alignItems = 'center';
          e.style.justifyContent = 'flex-end';
          e.textContent = requests > 0 ? requests + '' : '';
          if(requests > 0) {
            const img = document.createElement('img');
            img.width = 18;
            img.height = 18;
            img.style.marginLeft = '5px';
            getTexture('ui/-8.png').then(e => img.src = e);
            e.appendChild(img);
          }
          div1.appendChild(e);
        }
      }
    }
  }
}
