// UIKit may reveal the caret as keyboard frames change, separately from the
// initial focus({preventScroll:true}). Keep the real input in a safe area
// during that handoff; a non-interactive mirror occupies its normal flex slot.
export function keyboardFocusAnchor(field: HTMLInputElement, eligible: () => boolean) {
  const viewport = window.visualViewport;
  let mirror: HTMLInputElement | undefined;
  let initialHeight = 0, initialWidth = 0, deadline = 0;
  const properties = ['position','top','bottom','left','right','width','max-width',
    'margin','opacity','pointer-events','transition','transform'] as const;
  let saved: [string,string,string][] = [];

  function reset() {
    if (deadline) { window.clearTimeout(deadline); deadline = 0; }
    if (!mirror) return;
    const oldMirror = mirror;
    mirror = undefined;
    for (const [property,value,priority] of saved) {
      if (value) field.style.setProperty(property,value,priority);
      else field.style.removeProperty(property);
    }
    saved = [];
    oldMirror.remove();
  }

  function prepare() {
    if (mirror || !viewport || !eligible() || !field.isConnected ||
        field.disabled || field.readOnly || !field.parentElement ||
        Math.abs(viewport.scale-1)>.02) return;
    const original = field.getBoundingClientRect();
    if (original.width<20 || original.height<8 ||
        original.bottom<viewport.offsetTop+viewport.height*.48) return;
    initialHeight=viewport.height;
    initialWidth=window.innerWidth;
    mirror=field.cloneNode(false) as HTMLInputElement;
    for (const attr of ['id','name','form','required','autofocus','aria-labelledby','aria-describedby'])
      mirror.removeAttribute(attr);
    mirror.inert=true;
    mirror.readOnly=true;
    mirror.tabIndex=-1;
    mirror.setAttribute('aria-hidden','true');
    mirror.setAttribute('autocomplete','off');
    mirror.style.setProperty('pointer-events','none','important');
    mirror.value=field.value;
    saved=properties.map(key=>[key,field.style.getPropertyValue(key),field.style.getPropertyPriority(key)]);
    try {
      field.after(mirror);
      const values=['fixed','8px','auto','8px','auto','96px','96px',
        '0','0','none','none','none'];
      properties.forEach((key,i)=>field.style.setProperty(key,values[i],'important'));
      const anchored=field.getBoundingClientRect();
      // Unexpected containing block or zoom: use the unchanged native path.
      if (anchored.height<1 || anchored.top<viewport.offsetTop-1 ||
          anchored.bottom>viewport.offsetTop+initialHeight*.4) { reset(); return; }
      // Hardware keyboards don't resize VisualViewport. This is a failsafe,
      // never the normal release path. First input/blur also releases at once.
      deadline=window.setTimeout(reset,650);
    } catch { reset(); }
  }

  function settle() {
    if (!mirror || !viewport) return;
    if (initialWidth!==window.innerWidth || !field.isConnected) { reset(); return; }
    if (initialHeight-viewport.height<48) return;
    const slot=mirror.getBoundingClientRect();
    // Release after the real composer layout is visible above the keyboard.
    if (slot.top>=viewport.offsetTop && slot.bottom<=viewport.offsetTop+viewport.height-2)
      reset();
  }

  field.addEventListener('blur',reset,true);
  field.addEventListener('beforeinput',reset,true);
  field.addEventListener('compositionstart',reset,true);
  const dispose=()=>{
    reset();
    field.removeEventListener('blur',reset,true);
    field.removeEventListener('beforeinput',reset,true);
    field.removeEventListener('compositionstart',reset,true);
  };
  return {prepare,settle,reset,dispose};
}

// An iOS keyboard can be dismissed by the system while the DOM input keeps
// focus. If its viewport really returns to the closed size (or only the native
// accessory remains), release that stale focus. Never blur during opening,
// momentary geometry changes, rotation, or hardware-keyboard-only use.
export function keyboardDismissalGuard(field: HTMLInputElement, enabled: () => boolean) {
  let opened=false, width=0, baseline=0, timer=0, nearSince=-1;
  const clear=()=>{if(timer)window.clearTimeout(timer);timer=0;nearSince=-1;};
  const reset=()=>{clear();opened=false;width=0;baseline=0;};
  const nearClosed=(height:number)=>baseline-height<=Math.min(90,baseline*.14);
  const canRecoverOnTap=()=>{
    const v=window.visualViewport;
    return opened && nearSince>=0 && performance.now()-nearSince>=100 &&
      enabled() && !!v && field.isConnected && document.activeElement===field &&
      Math.abs(window.innerWidth-width)<=2 && Math.abs(v.scale-1)<=.02 &&
      Math.abs(v.offsetTop)<=1 && Math.abs(window.scrollY)<=1 && nearClosed(v.height);
  };
  const observe=(closed:number)=>{
    const viewport=window.visualViewport;
    if(!enabled() || !viewport || !field.isConnected || document.activeElement!==field ||
      Math.abs(viewport.scale-1)>.02){reset();return;}
    if(opened && (Math.abs(window.innerWidth-width)>2 || Math.abs(closed-baseline)>8)){reset();return;}
    if(Math.abs(viewport.offsetTop)>1 || Math.abs(window.scrollY)>1){clear();return;}
    if(!opened){
      if(closed-viewport.height>=Math.min(140,closed*.30)){
        opened=true;width=window.innerWidth;baseline=closed;
      }
      return;
    }
    if(!nearClosed(viewport.height)){clear();return;}
    if(nearSince<0)nearSince=performance.now();
    if(timer)return;
    timer=window.setTimeout(()=>{
      timer=0;
      const current=window.visualViewport;
      if(!opened || !enabled() || !current || !field.isConnected ||
        document.activeElement!==field || Math.abs(window.innerWidth-width)>2 ||
        Math.abs(current.scale-1)>.02 || Math.abs(current.offsetTop)>1 ||
        Math.abs(window.scrollY)>1 || !nearClosed(current.height))return;
      reset();
      field.blur();
    },320);
  };
  return {observe,reset,canRecoverOnTap};
}
