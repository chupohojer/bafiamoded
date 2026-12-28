import { applyPhotoBorder, renderUsernameDecorations, applyNeutralAnimationContrast } from './Decorations';

const headerKeys = new WeakMap<HTMLElement, string>();

// Only use the record supplied by the caller for this exact sender.
export function paintChatIdentity(
  host: HTMLElement, avatar: HTMLImageElement, username: string, user: any,
  context: "message" | "online" | "header" | "private"
) {
  // The Android private-message constructor omits cosmetics, unlike its toolbar.
  const d = context === "private" ? undefined : user?.dcrs;
  const variant = String(user?.v ?? "").trim();
  const badge = variant && !["0", "null", "undefined"].includes(variant)
    ? (variant === "1" ? "👑" : variant) : "";
  if (context === "header") {
    const key = JSON.stringify([username, badge, d]);
    if (headerKeys.get(host) === key && host.firstElementChild) return;
    headerKeys.set(host, key);
  }
  const label = document.createElement("span");
  label.textContent = username;
  host.replaceChildren();
  if (context === "header") {
    avatar.style.removeProperty("border");
    avatar.removeAttribute("data-bafia-photo-border");
  }
  if (typeof d?.[8]?.[1] === "string") applyPhotoBorder(avatar, d, context === "header" ? 3 : 2);
  const decorated = [0,1,2,3].some(k => d?.[k]?.[k === 0 ? 2 : 1]);
  if (decorated) {
    const wrap = document.createElement("span");
    wrap.append(label);
    const compact = context !== "header";
    const player = renderUsernameDecorations(wrap, label, d, {
      animationMinHeight: "0px", animationMinWidth: "100px", animationPadding: compact ? "2px 12px" : "4px 16px",
      backgroundPadding: compact ? "2px 6px" : "4px 8px", borderRadius: "6px"
    });
    if (player && !d[1]?.[1] && !applyNeutralAnimationContrast(wrap, d)) wrap.style.background = "#ccc6";
    if (!player && !d[1]?.[1] && !d[3]?.[1]) label.style.color = "inherit";
    const row = document.createElement("span");
    row.style.cssText = "display:inline-flex;align-items:center;max-width:100%;vertical-align:middle";
    wrap.style.flex = "1 1 auto";
    wrap.style.minWidth = "0";
    row.append(wrap);
    if (player) {
      row.style.minWidth = badge ? "calc(104px + 1.2em)" : "100px";
      if (typeof IntersectionObserver !== "undefined") {
        // A path-based Lottie can autoplay after the first visibility callback.
        let visible = false;
        const sync = () => {
          if (!wrap.isConnected) return;
          if (visible) player.play();
          else player.pause();
        };
        player.addEventListener("DOMLoaded", sync);
        const watch = new IntersectionObserver(entries => {
          visible = entries[entries.length - 1]?.isIntersecting ?? false;
          sync();
        });
        watch.observe(wrap);
        player.addEventListener("destroy", () => watch.disconnect());
      }
    }
    Object.assign(label.style, {minWidth:"0", whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis"});
    host.replaceChildren(row);
    if (badge) {
      const icon = document.createElement("span");
      icon.textContent = badge;
      icon.style.cssText = "margin-left:4px;flex:none;width:1.2em";
      row.append(icon);
    }
  } else {
    if (context !== "header") label.style.marginLeft = "2px";
    label.textContent = username + (badge ? " " + badge : "");
    host.append(label);
  }
}
