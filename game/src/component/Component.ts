import Events from '../../../core/src/Events';
import App from '../App'

function generateSafeUUID() {
  if(typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();

  // Fallback using crypto.getRandomValues()
  const pattern = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx';
  return pattern.replace(/[xy]/g, (c) => {
    const r = crypto.getRandomValues(new Uint8Array(1))[0] % 16;
    const v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}

interface ComponentEvents {
  tick: (dt: number) => void
  resize: (e: { oldWidth: number, oldHeight: number }) => void
  keydown: (e: KeyboardEvent) => void
  keyup: (e: KeyboardEvent) => void
  click: (e: PointerEvent) => void
  contextmenu: (e: PointerEvent) => void
  message: (data: any) => void
  destroy: () => void
}

// @ts-ignore
export default class Component extends Events<ComponentEvents> {


  elem: HTMLElement

  protected lifecycleClosed = false;
  private bindingTimer = 0;
  private bindings: {remove(): void}[] = [];
  constructor(public uuid = generateSafeUUID()){
    super();

    App.components.push(this);

    this.elem = document.createElement('div');
    App.element.appendChild(this.elem);

    this.bindingTimer = window.setTimeout(() => {
      this.bindingTimer = 0;
      if (this.lifecycleClosed || !App.isAlive) return;
      this.bindings.push(
        App.on('resize', e => this.emit('resize', e)).key(`component_${uuid}`),
        App.on('keydown', e => this.emit('keydown', e)).key(`component_${uuid}`),
        App.on('keyup', e => this.emit('keyup', e)).key(`component_${uuid}`),
        App.on('click', e => this.emit('click', e)).key(`component_${uuid}`),
        App.on('contextmenu', e => this.emit('contextmenu', e)).key(`component_${uuid}`),
        App.server.on('message', data => this.emit('message', data)).key(`component_${uuid}`),
      );
    }, 50);
  }

  destroy() {
    if (this.lifecycleClosed) return;
    this.lifecycleClosed = true;
    window.clearTimeout(this.bindingTimer);
    for (const binding of this.bindings) binding.remove();
    this.bindings.length = 0;
    this.emit("destroy");
    this.removeAllEvents();
    const index = App.components.indexOf(this);
    if (index >= 0) App.components.splice(index, 1);
    this.elem.remove();
  }
}
