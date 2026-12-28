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

export function applyNeutralAnimationContrast(wrapper: HTMLElement, decorations: DecorationMap): boolean {
  if (decorations?.['1']?.['1'] || decorations?.['3']?.['1']) return false;
  const layer = wrapper.querySelector('[data-bafia-username-animation="1"]');
  if (!(layer instanceof HTMLElement)) return false;
  const tone = neutralAnimationTone(decorations?.['0']?.['1']);
  if (tone === null) return false;
  wrapper.style.background = tone >= 190 ? '#898481' : '#ded7d1';
  if (tone >= 105 && tone < 215) {
    layer.style.filter = 'drop-shadow(0 0 0.65px rgba(30,24,27,.75))';
    layer.style.clipPath = 'inset(0 round ' + (wrapper.style.borderRadius || '8px') + ')';
  }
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

  return animation;
}
