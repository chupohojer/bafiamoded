import App from "../App";
import { ensureBafiaAppearance } from "../utils/Appearance";
import { ensureChatSizes } from "../utils/ChatSizes";
import { getBackgroundImg } from "../utils/Resources";
import Events from "../../../core/src/Events";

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

  protected lifecycleClosed = false;
  private bindingTimer = 0;
  private bindings: {remove(): void}[] = [];
  constructor(public name = "Screen", listenImmediately = false){
    super();
    this.element = document.createElement('div');
    this.element.tabIndex = 1;
    this.element.style.width = '100%';
    this.element.style.height = '100%';
    ensureBafiaAppearance(App.element);
    ensureChatSizes(App.element);
    if(name!=='Room' && name!=='PrivateChat' && name!=='GlobalChat')void this.setBackdrop();

    const listen = () => this.bindings.push(App.server.on('message', data => this.emit('message', data)).key(`screen_${name}`));
    if (listenImmediately) listen();
    this.bindingTimer = window.setTimeout(() => {
      this.bindingTimer = 0;
      if (this.lifecycleClosed || !App.isAlive) return;
      this.bindings.push(
        App.on('resize', e => this.emit('resize', e)).key(`screen_${name}`),
        App.on('keydown', e => this.emit('keydown', e)).key(`screen_${name}`),
        App.on('keyup', e => this.emit('keyup', e)).key(`screen_${name}`),
        App.on('click', e => this.emit('click', e)).key(`screen_${name}`),
      );
      if (!listenImmediately) listen();
      this.element.focus();
    }, 50);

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

  protected network = new AbortController();
  protected loadSocket?: WebSocket;
  private networkNotice?: HTMLElement;

  protected beginLoad() {
    const socket = App.server.webSocket;
    if (this.lifecycleClosed || (socket && this.loadSocket === socket)) return false;
    this.network.abort();
    this.network = new AbortController();
    this.loadSocket = socket;
    this.clearNetworkError();
    return true;
  }

  protected currentLoad(socket: WebSocket) {
    return !this.lifecycleClosed && App.isAlive && App.screen === this &&
      this.loadSocket === socket && App.server.currentSocket(socket);
  }

  protected readPacket(type: string|string[], ms = 10000, accepts?: (data:any) => boolean) {
    return App.server.awaitPacket(type, ms, this.network.signal, accepts);
  }

  protected clearNetworkError() {
    this.networkNotice?.remove();
    this.networkNotice = undefined;
  }

  protected networkError(text: string, retry?: () => void) {
    if (this.lifecycleClosed || !App.isAlive) return;
    this.networkNotice?.remove();
    const notice = this.networkNotice = document.createElement('div');
    notice.className = 'bafia-connection-error';
    notice.setAttribute('role','status');
    notice.style.cssText = 'background:#342c31;color:#fff4ec;padding:12px;text-align:center;flex:none;z-index:5';
    notice.textContent = text;
    const actions = document.createElement('div');
    const button = (label:string, action:()=>void) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.style.cssText='margin:8px 4px 0;padding:9px 16px;border:0;border-radius:8px;background:#962b38;color:white';
      b.onclick = () => {
        if (this.lifecycleClosed || !notice.isConnected || App.screen !== this) return;
        notice.remove();
        action();
      };
      actions.appendChild(b);
    };
    if (retry) button('Повторить', () => { this.loadSocket = undefined; retry(); });
    button('Назад', () => this.emit('back'));
    notice.appendChild(actions);
    this.element.prepend(notice);
  }

  reconnect() {

  }

  setInterval(name: string, handler: Function, timeout: number) {
    if (this.lifecycleClosed) return;
    this.removeInterval(name);
    this.intervals.set(name, window.setInterval(handler, timeout));
  }
  removeInterval(name: string) {
    const id = this.intervals.get(name);
    if (id !== undefined) window.clearInterval(id);
    return this.intervals.delete(name);
  }
  setTimeout(name: string, handler: Function, timeout: number) {
    if (this.lifecycleClosed) return;
    this.removeTimeout(name);
    const id = window.setTimeout(() => {
      if (this.timeouts.get(name) !== id) return;
      this.timeouts.delete(name);
      handler.call(window);
    }, timeout);
    this.timeouts.set(name, id);
  }
  removeTimeout(name: string) {
    const id = this.timeouts.get(name);
    if (id !== undefined) window.clearTimeout(id);
    return this.timeouts.delete(name);
  }

  tick(dt: number){
    this.emit('tick', dt);
  }

  destroy() {
    if (this.lifecycleClosed) return;
    this.lifecycleClosed = true;
    this.network.abort();
    window.clearTimeout(this.bindingTimer);
    for (const binding of this.bindings) binding.remove();
    this.bindings.length = 0;
    this.removeAllEvents();
    this.intervals.forEach(id => window.clearInterval(id));
    this.timeouts.forEach(id => window.clearTimeout(id));
    this.intervals.clear();
    this.timeouts.clear();
    this.element.remove();
  }
}
