// Only the active full-screen iOS standalone chat temporarily owns these bounds.
// Keep the launcher's stored maximized geometry intact for dismissal and rotation.
export function chatViewport(root: HTMLElement, field: HTMLInputElement, app: HTMLElement) {
  const vv = window.visualViewport;
  const content = app.parentElement;
  const frame = content?.parentElement;
  const host = frame?.parentElement;
  if (!vv || !content?.matches('.win > .content') || !frame || !host ||
      host.parentElement !== document.body || getComputedStyle(frame).position !== 'absolute') return;
  let sheet: HTMLStyleElement | undefined;
  let lastHeight = '';
  const reset = () => {
    if (!sheet) return;
    sheet.remove();
    sheet = undefined;
    root.removeAttribute('data-chat-window');
    root.removeAttribute('data-chat-short');
    frame.removeAttribute('data-chat-frame');
    host.removeAttribute('data-chat-host');
    lastHeight = '';
  };
  const apply = (closed: number) => {
    if (document.activeElement !== field || !root.isConnected || !root.contains(field) ||
        Math.abs(vv.scale - 1) > .02 || !Number.isFinite(vv.height) ||
        vv.height < 1 || closed - vv.height < 24) {
      reset();
      return false;
    }
    // CSS zoom on body is independent of the nested game's own zoom.
    const scale = parseFloat(getComputedStyle(document.body).zoom) || 1;
    const h = (vv.height / scale) + 'px';
    if (!sheet) {
      host.setAttribute('data-chat-host', '');
      frame.setAttribute('data-chat-frame', '');
      root.setAttribute('data-chat-window', '');
      sheet = document.createElement('style');
      document.head.append(sheet);
    }
    if (h !== lastHeight) {
      lastHeight = h;
      sheet.textContent = `
        body, [data-chat-host], [data-chat-frame] { height:${h} !important }
        [data-chat-host] { position:relative; overflow:clip }
        [data-chat-frame] { top:0 !important; transition:none !important }
        [data-chat-frame] > .content { min-height:0; overflow:hidden !important }
        [data-chat-window] { height:100% !important; max-height:100% !important;
          transform:none !important; padding-bottom:0 !important }
        [data-chat-short] > .brc-info-panel,
        [data-chat-short]:not(.brc-active) > .brc-roster-panel {
          max-height:max(0px, calc(100% - 180px)); overflow-y:auto !important
        }
      `;
      // The fitted frame ends at the keyboard. The native accessory can
      // composite against the page canvas instead of the covered chat.
      // Paint that canvas from the chat backdrop without changing bounds.
      try {
        const backdrop = getComputedStyle(root);
        const footer = root.querySelector<HTMLElement>('.brc-footer,.bpc-footer,.bgc-footer');
        const color = backdrop.backgroundColor;
        const fallback = footer ? getComputedStyle(footer).backgroundColor : '';
        const css = sheet.sheet;
        if (css) {
          const rule = css.cssRules[css.insertRule('body {}', css.cssRules.length)] as CSSStyleRule;
          const opaque = color && color !== 'transparent' && color !== 'rgba(0, 0, 0, 0)';
          rule.style.setProperty('background-color', opaque ? color : (fallback || '#eae2da'), 'important');
          for (const key of ['background-image','background-size','background-position','background-repeat']) {
            const value = backdrop.getPropertyValue(key);
            if (value) rule.style.setProperty(key, value, 'important');
          }
        }
      } catch {} // A purely visual enhancement must not affect the keyboard.
    }
    return true;
  };
  return { apply, reset };
}
