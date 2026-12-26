import App from "../App";
import { ensureBafiaAppearance } from "../utils/Appearance";
import { ensureChatSizes } from "../utils/ChatSizes";
import { getBackgroundImg } from "../utils/Resources";
import Events from "../../../core/src/Events";
import { wait } from "../../../core/src/utils/utils";

interface ScreenEvents {
  tick: (dt: number) => void
  preBack: () => void
  back: () => void
  resize: (e: { oldWidth: number, oldHeight: number }) => void
  keydown: (e: KeyboardEvent) => void
  keyup: (e: KeyboardEvent) => void
  click: (e: PointerEvent) => void
  message: (data: any) => void
}

// @ts-ignore
export default class Screen extends Events<ScreenEvents> {
  element: HTMLDivElement

  intervals = new Map<string, number>();
  timeouts = new Map<string, number>();

  constructor(public name = "Screen"){
    super();
    this.element = document.createElement('div');
    this.element.tabIndex = 1;
    this.element.style.width = '100%';
    this.element.style.height = '100%';
    ensureBafiaAppearance(App.element);
    ensureChatSizes(App.element);
    if(name!=='Room' && name!=='PrivateChat' && name!=='GlobalChat')void this.setBackdrop();

    wait(50).then(() => {
      App.on('resize', e => this.emit('resize', e)).key(`screen_${name}`);
      App.on('keydown', e => this.emit('keydown', e)).key(`screen_${name}`);
      App.on('keyup', e => this.emit('keyup', e)).key(`screen_${name}`);
      App.on('click', e => this.emit('click', e)).key(`screen_${name}`);
      App.server.on('message', data => this.emit('message', data)).key(`screen_${name}`);
      this.element.focus();
    });

    this.on('preBack', () => {
      if(App.boxs.length > 0)
        App.boxs[0].close();
      else
        this.emit('back');
    });
    this.on('keydown', e => {
      if(e.key == 'Escape') {
        this.emit('preBack');
      }
    });
  }

  async setBackdrop(scene: 'menu3' | 'day3' | 'night3' = 'menu3') {
    const token='--bafia-scene-'+scene;
    const host=App.element;
    const shade=scene==='day3'
      ? 'linear-gradient(140deg,rgba(91,85,81,.14),rgba(71,66,64,.20))'
      : scene==='night3'
        ? 'linear-gradient(140deg,rgba(29,31,36,.06),rgba(22,25,30,.12))'
        : 'linear-gradient(140deg,rgba(61,56,54,.12),rgba(42,39,38,.20))';
    this.element.style.backgroundColor=scene==='night3'?'#3d3f41':scene==='day3'?'#c5c9c4':'#696969';
    this.element.style.backgroundImage='var(--bafia-scene-shade,'+shade+'), var(--bafia-global-image,var('+token+',none))';
    this.element.style.backgroundPosition='var(--bafia-global-position,'+(scene==='menu3'?'left center':'left top')+')';
    this.element.style.backgroundRepeat='no-repeat';
    this.element.style.backgroundSize='cover';

    // Keep scene assets separate from the optional app-wide photo token.
    // The resource is local; existing screens inherit the same cached value.
    if(!host || host.style.getPropertyValue(token))return;
    try {
      const source=await getBackgroundImg(scene);
      if(source && !host.style.getPropertyValue(token))
        host.style.setProperty(token,'url('+JSON.stringify(source)+')');
    } catch {}
  }

  reconnect() {

  }

  setInterval(name: string, handler: Function, timeout: number){
    this.intervals.set(name, setInterval(handler, timeout));
  }
  removeInterval(name: string) {
    return this.intervals.delete(name);
  }
  setTimeout(name: string, handler: Function, timeout: number){
    this.timeouts.set(name, setTimeout(handler, timeout));
  }
  removeTimeout(name: string) {
    return this.timeouts.delete(name);
  }

  tick(dt: number){
    this.emit('tick', dt);
  }

  destroy(){
    this.removeAllEvents();
    this.intervals.forEach(e => clearInterval(e));
    this.timeouts.forEach(e => clearTimeout(e));
    App.removeByKey(`screen_${this.name}`);
    App.server.removeByKey(`screen_${this.name}`);
    App.element.removeChild(this.element);
    this.element.remove();
  }
}
