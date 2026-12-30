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

export type DecorationMap =
  Record<string, Record<string, any>>;

const usernameAnimations: Record<string, any> = {
  "arrows_0.json": arrows0,
  "arrows_1.json": arrows1,
  "arrows_2.json": arrows2,
  "arrows_3.json": arrows3,

  "gradient_0.json": gradient0,
  "gradient_1.json": gradient1,
  "gradient_2.json": gradient2,

  "rings_0.json": rings0,
  "stars_pop_style_0.json": starsPopStyle0,
  "dots_0.json": dots0,
  "dots_1.json": dots1,
  "sky_birds_0.json": skyBirds0
};

// Only files verified in the official market catalogue. New assets are served
// locally with the client and fetched by Lottie only when actually rendered.
const additionalUsernameAnimations = new Set<string>(["anime_0.json","anime_1.json","bats_0.json","bats_1.json","blots_0.json","blots_1.json","branches_0.json","branches_1.json","cats_0.json","cats_1.json","christmas_toys_0.json","christmas_toys_1.json","crosses_0.json","crosses_1.json","fireworks_0.json","fireworks_1.json","fish_0.json","fish_1.json","flame_0.json","flame_1.json","flashes_0.json","flashes_1.json","grass_0.json","grass_1.json","hearts_0.json","hearts_1.json","kawaii_kitty_0.json","kawaii_kitty_1.json","lightning_0.json","lightning_1.json","playing_cards_0.json","playing_cards_1.json","rain_0.json","rain_1.json","sea_waves_0.json","sea_waves_1.json","skulls_0.json","skulls_1.json","snowflakes_0.json","snowflakes_1.json","space_cat_0.json","space_cat_1.json","spiders_0.json","spiders_1.json","stars_0.json","stars_1.json","teddy_bears_0.json","teddy_bears_1.json","wind_0.json","wind_1.json"]);

export function getUsernameAnimationAsset(filename: unknown): any {
  if(typeof filename !== "string") return null;
  if(Object.prototype.hasOwnProperty.call(usernameAnimations,filename)) return usernameAnimations[filename];
  if(!additionalUsernameAnimations.has(filename)) return null;
  return new URL("username_animations/"+filename,document.baseURI).href;
}

// Android Lottie uses max(widthScale,heightScale), centered and clipped.
export const USERNAME_ANIMATION_ASPECT = "xMidYMid slice";

export function usernameLottieInput(asset: any): {path:string}|{animationData:any} {
  return typeof asset === "string" ? {path:asset} : {animationData:JSON.parse(JSON.stringify(asset))};
}

export function androidColorToCss(
  color?: string
) {
  if(!color) return "";

  if(/^#[0-9a-fA-F]{8}$/.test(color)) {
    const aa = color.slice(1, 3);
    const rrggbb = color.slice(3);

    return `#${rrggbb}${aa}`;
  }

  return color;
}

/*
  bpg.bads -> тот же вид dcrs, который приходит
  в рейтинге / профиле.

  Важно: iea <= 0 означает, что decoration уже
  не действует. Такие записи визуально игнорируем.
*/
export function decorationsFromActiveBackpack(
  activeDecorations: any[]
): DecorationMap {
  const result: DecorationMap = {};

  if(!Array.isArray(activeDecorations)) {
    return result;
  }

  for(const item of activeDecorations) {
    if(!item) continue;

    const expireAfter =
      Number(item.iea ?? 0);

    if(expireAfter <= 0) {
      continue;
    }

    const type =
      String(item.dt ?? "");

    if(!type) continue;

    result[type] =
      item.dp && typeof item.dp === "object"
        ? item.dp
        : {};
  }

  return result;
}

export function applyPhotoBorder(
  avatar: HTMLImageElement,
  decorations: DecorationMap,
  widthPx = 5
) {
  const photoBorder =
    decorations?.["8"];

  avatar.style.boxSizing = "border-box";
  avatar.toggleAttribute("data-bafia-photo-border", Boolean(photoBorder?.["1"]));

  if(photoBorder?.["1"]) {
    avatar.style.border =
      `${widthPx}px solid ${
        androidColorToCss(
          String(photoBorder["1"])
        )
      }`;

    return;
  }

  avatar.style.border = "none";
}

type UsernameDecorationOptions = {
  backgroundPadding?: string;
  animationPadding?: string;
  animationMinHeight?: string;

  /*
    Android profile username decorations are not always just
    "text width + padding". Some animation contexts keep a wider
    pill around short nicknames. This option lets each screen
    reproduce that without changing Ratings/Dashboard globally.
  */
  animationMinWidth?: string;

  borderRadius?: string;
};

// Rows are often moved, sorted or assembled off-screen before insertion.
// Only dispose layers that are still detached after the DOM update.
const decorationPlayers = new Map<HTMLElement, ReturnType<typeof lottie.loadAnimation>>();
let decorationCheck = 0;
const decorationObserver = new MutationObserver(records => {
  for (const record of records) {
    for (let i = 0; i < record.removedNodes.length; i++) {
      const node = record.removedNodes[i];
      if (node instanceof HTMLElement && !node.isConnected) {
        scheduleDecorationCheck();
        return;
      }
    }
  }
});

function scheduleDecorationCheck() {
  if (decorationCheck) return;
  decorationCheck = window.setTimeout(() => {
    decorationCheck = 0;
    for (const [layer, player] of decorationPlayers) {
      if (!layer.isConnected) player.destroy();
    }
  }, 0);
}

export function releaseDecoration(layer: HTMLElement) {
  decorationPlayers.get(layer)?.destroy();
}

export function trackDecoration(layer: HTMLElement, player: ReturnType<typeof lottie.loadAnimation>) {
  if (!decorationPlayers.size) {
    decorationObserver.observe(document.documentElement, {childList: true, subtree: true});
  }
  decorationPlayers.set(layer, player);
  player.addEventListener("destroy", () => {
    if (decorationPlayers.get(layer) !== player) return;
    decorationPlayers.delete(layer);
    if (!decorationPlayers.size) {
      decorationObserver.disconnect();
      window.clearTimeout(decorationCheck);
      decorationCheck = 0;
    }
  });
  if (!layer.isConnected) scheduleDecorationCheck();
}

// Standard, neutral animation plate: never change the nickname or purchased tint.
export function neutralAnimationTone(color: unknown): number | null {
  const hex = String(color ?? '');
  if (!/^#(?:[0-9a-f]{6}|[0-9a-f]{8})$/i.test(hex)) return null;
  const rgb = hex.slice(-6);
  const channels = [0, 2, 4].map(i => parseInt(rgb.slice(i, i + 2), 16));
  const low = Math.min(...channels), high = Math.max(...channels);
  return high - low <= 18 ? (high + low) / 2 : null;
}

// Keep the Android plate and the selected fill exactly as received. A narrow
// halo on low-contrast neutral particles does not touch text or backgrounds.
export function neutralAnimationShadow(color: unknown, background: unknown = undefined): string {
  const tone = neutralAnimationTone(color);
  if (tone === null) return 'none';
  const hex = String(background ?? '');
  if (/^#(?:[0-9a-f]{6}|[0-9a-f]{8})$/i.test(hex) && (hex.length === 7 || parseInt(hex.slice(1, 3), 16) >= 192)) {
    const rgb = hex.slice(-6);
    const [r,g,b] = [0,2,4].map(i => parseInt(rgb.slice(i,i+2),16));
    const bgTone = .2126*r + .7152*g + .0722*b;
    if (Math.abs(tone - bgTone) >= 75) return 'none';
    return bgTone < 128 ? 'drop-shadow(0 0 0.45px rgba(255,255,255,.40))' : 'drop-shadow(0 0 0.45px rgba(27,22,25,.38))';
  }
  return tone >= 105 ? 'drop-shadow(0 0 0.45px rgba(27,22,25,.38))' : 'none';
}

export function applyNeutralAnimationContrast(wrapper: HTMLElement, decorations: DecorationMap): boolean {
  const layer = wrapper.querySelector('[data-bafia-username-animation="1"]');
  if (!(layer instanceof HTMLElement)) return false;
  if (layer.dataset.bafiaDirectTint === '1') {layer.style.filter='';layer.style.clipPath='';return false;}
  const shadow = neutralAnimationShadow(decorations?.['0']?.['1'], decorations?.['1']?.['1']);
  layer.style.filter = shadow === 'none' ? '' : shadow;
  layer.style.clipPath = shadow === 'none' ? '' : 'inset(0 round ' + (wrapper.style.borderRadius || '8px') + ')';
  return shadow !== 'none';
}


// Both lightning assets contain monochrome shapes and gradients. For opaque
// tints, paint the visible geometry directly instead of relying on an SVG
// filter composited over the nickname. Keep paths, gradient opacity, masks,
// timing, speed and alpha intact. Other assets and translucent tints retain
// the normal pipeline.
export function directLightningTint(svg: SVGSVGElement, asset: unknown, color: string): boolean {
  if(typeof asset!=='string' || !/(?:^|\/)lightning_[01]\.json$/i.test(asset)) return false;
  const match=/^#([0-9a-f]{6})(?:ff)?$/i.exec(color);
  if(!match) return false;
  const root=Array.from(svg.children).find(el=>el.localName==='g');
  if(!root) return false;
  const rgb='#'+match[1];
  const paints: Array<[SVGElement,string]> = [];
  const ids=new Set<string>();
  for(const el of Array.from(root.querySelectorAll<SVGElement>('[fill],[stroke]'))) {
    for(const key of ['fill','stroke']) {
      const value=el.getAttribute(key);
      if(!value || value==='none' || value==='transparent') continue;
      const ref=/^url\(["']?(?:[^#]*#)([^)"']+)["']?\)$/.exec(value);
      if(ref) ids.add(ref[1]);
      else if (/^(?:#(?:000|000000)|rgb\(\s*0\s*,\s*0\s*,\s*0\s*\)|black)$/i.test(value)) paints.push([el,key]);
      else return false;
    }
  }
  const stops: SVGElement[] = [];
  const gradients=Array.from(svg.querySelectorAll('linearGradient,radialGradient'));
  for(const id of ids) {
    const gradient=gradients.find(el=>el.id===id);
    if(!gradient) return false;
    const own=Array.from(gradient.querySelectorAll<SVGElement>('stop'));
    if(!own.length) return false;
    stops.push(...own);
  }
  if(!paints.length&&!stops.length) return false;
  for(const [el,key] of paints) el.style.setProperty(key,rgb,'important');
  for(const el of stops) el.style.setProperty('stop-color',rgb,'important');
  return true;
}

export function renderUsernameDecorations(
  wrapper: HTMLElement,
  usernameElement: HTMLElement,
  decorations: DecorationMap,
  options: UsernameDecorationOptions = {}
) {
  const usernameAnimation =
    decorations?.["0"];

  const usernameBackground =
    decorations?.["1"];

  const usernameShadow =
    decorations?.["2"];

  const usernameText =
    decorations?.["3"];

  /*
    Удаляем только наш старый Lottie-layer.
    Сам usernameElement остаётся на месте.
  */
  wrapper
    .querySelectorAll(
      '[data-bafia-username-animation="1"]'
    )
    .forEach(node => {
      if (node instanceof HTMLElement) releaseDecoration(node);
      node.remove();
    });

  wrapper.style.position = "relative";
  // Keep nickname animation layers below unrelated dialogs.
  wrapper.style.isolation = "isolate";
  wrapper.style.display = "inline-flex";
  wrapper.style.alignItems = "center";
  wrapper.style.justifyContent = "center";
  wrapper.style.width = "fit-content";
  wrapper.style.maxWidth = "100%";
  wrapper.style.flexShrink = "0";
  /*
    Keep the nickname wrapper open so UsernameShadow can bloom outside the
    text/pill bounds like in the Android client.

    The Lottie layer below still has overflow="hidden" on its own element, so
    username animations remain clipped to the rounded pill exactly as before.
  */
  wrapper.style.overflow = "visible";
  wrapper.style.boxSizing = "border-box";
  wrapper.style.borderRadius =
    options.borderRadius ?? "9px";

  wrapper.style.background = "transparent";
  wrapper.style.padding = "0";
  wrapper.style.minHeight = "";
  wrapper.style.minWidth = "";

  usernameElement.style.position = "relative";
  usernameElement.style.zIndex = "2";

  usernameElement.style.color = "#111";
  usernameElement.style.textShadow = "none";

  if(usernameText?.["1"]) {
    usernameElement.style.color =
      androidColorToCss(
        String(usernameText["1"])
      );
  }

  if(usernameShadow?.["1"]) {
    const shadowColor =
      androidColorToCss(
        String(usernameShadow["1"])
      );

    /*
      Android UsernameShadow is centered around the glyphs rather than shifted
      downward. Zero X/Y offset lets the blur expand evenly in every direction.
    */
    /*
      The original Android shadow is not only centered; visually it also has
      a denser core plus a wider halo around the glyphs. Two centered CSS
      shadows reproduce that better than one large blur.
    */
    usernameElement.style.textShadow =
      `0 0 3px ${shadowColor}, 0 0 7px ${shadowColor}`;
  }

  if(usernameBackground?.["1"]) {
    wrapper.style.background =
      androidColorToCss(
        String(usernameBackground["1"])
      );

    wrapper.style.padding =
      options.backgroundPadding ??
      "2px 9px";
  }

  const filename =
    String(
      usernameAnimation?.["2"] ?? ""
    );

  if(!filename) {
    return null;
  }

  const animationData =
    getUsernameAnimationAsset(filename);

  /*
    В отличие от старого Ratings.ts тут есть guard:
    неизвестный новый filename с сервера не должен
    ронять весь Dashboard/Profile.
  */
  if(!animationData) {
    console.warn(
      "Unknown username animation:",
      filename
    );

    return null;
  }

  /*
    Original Android keeps UsernameAnimation on a neutral translucent
    rounded plate even when the player has no separate UsernameBackground.
    A real UsernameBackground from the server always has priority.
  */
  if(!usernameBackground?.["1"]) {
    wrapper.style.background =
      "rgba(190, 190, 190, 0.55)";
  }

  wrapper.style.padding =
    options.animationPadding ??
    "2px 16px";

  wrapper.style.minHeight =
    options.animationMinHeight ??
    "34px";

  if(options.animationMinWidth) {
    wrapper.style.minWidth =
      options.animationMinWidth;
  }

  const animationLayer =
    document.createElement("div");

  animationLayer.dataset.bafiaUsernameAnimation =
    "1";

  animationLayer.style.position = "absolute";
  animationLayer.style.inset = "0";
  animationLayer.style.width = "100%";
  animationLayer.style.height = "100%";
  animationLayer.style.borderRadius = "inherit";
  animationLayer.style.overflow = "hidden";
  animationLayer.style.pointerEvents = "none";
  animationLayer.style.zIndex = "1";

  wrapper.insertBefore(
    animationLayer,
    usernameElement
  );

  const animation =
    lottie.loadAnimation({
      container: animationLayer,
      renderer: "svg",
      loop: true,
      autoplay: true,

      rendererSettings: {
        preserveAspectRatio: USERNAME_ANIMATION_ASPECT
      },

      ...usernameLottieInput(animationData)
    });

  const speed =
    Number(
      usernameAnimation?.["3"] ?? 100
    ) / 100;

  const alpha =
    Number(
      usernameAnimation?.["0"] ?? 100
    ) / 100;

  trackDecoration(animationLayer, animation);
  animation.setSpeed(speed);

  animationLayer.style.opacity =
    `${alpha}`;

  const animationColor =
    androidColorToCss(
      String(
        usernameAnimation?.["1"] ?? ""
      )
    );

  if(animationColor) {
    animation.addEventListener(
      "DOMLoaded",
      () => {
        const svg =
          animationLayer.querySelector("svg");

        if(!svg) return;
        if(directLightningTint(svg, filename, animationColor)) {animationLayer.style.filter='';animationLayer.style.clipPath='';animationLayer.dataset.bafiaDirectTint='1';return;}

        const rootGroup =
          svg.querySelector("g");

        if(!rootGroup) return;

        const ns =
          "http://www.w3.org/2000/svg";

        let defs =
          svg.querySelector("defs");

        if(!defs) {
          defs =
            document.createElementNS(
              ns,
              "defs"
            );

          svg.insertBefore(
            defs,
            svg.firstChild
          );
        }

        const filter =
          document.createElementNS(
            ns,
            "filter"
          );

        const filterId =
          `usernameTint_${
            Math.random()
              .toString(36)
              .slice(2)
          }`;

        filter.setAttribute(
          "id",
          filterId
        );

        filter.setAttribute(
          "x",
          "-50%"
        );

        filter.setAttribute(
          "y",
          "-50%"
        );

        filter.setAttribute(
          "width",
          "200%"
        );

        filter.setAttribute(
          "height",
          "200%"
        );

        const flood =
          document.createElementNS(
            ns,
            "feFlood"
          );

        flood.setAttribute(
          "flood-color",
          animationColor
        );

        flood.setAttribute(
          "result",
          "tintColor"
        );

        const composite =
          document.createElementNS(
            ns,
            "feComposite"
          );

        composite.setAttribute(
          "in",
          "tintColor"
        );

        composite.setAttribute(
          "in2",
          "SourceAlpha"
        );

        composite.setAttribute(
          "operator",
          "in"
        );

        filter.appendChild(flood);
        filter.appendChild(composite);
        defs.appendChild(filter);

        rootGroup.setAttribute(
          "filter",
          `url(#${filterId})`
        );
      }
    );
  }

  applyNeutralAnimationContrast(wrapper, decorations);
  return animation;
}
