// The screen owns the packet history. Only the current range owns DOM nodes.
// The spacers approximate off-screen heights. For adjacent ranges preserve the
// actual position of a bubble, including inside a very long sender group.
export class ChatWindow {
  private start = 0;
  private end = 0;
  private received = 0;
  private readonly order: number[] = [];
  private readonly presence = new Map<string, number>();
  private get total() { return this.order.length; }
  private frame = 0;
  private follow = false;
  private readonly limit = 112;
  private readonly keep = 80;
  private readonly estimate = 56;
  private readonly before = document.createElement('div');
  private readonly after = document.createElement('div');

  constructor(
    private readonly list: HTMLElement,
    private readonly paint: (index: number, target: DocumentFragment, interrupted: boolean) => void,
    private readonly reset: () => void,
    private readonly trimmed?: () => void
  ) {
    list.style.setProperty('overflow-anchor', 'none');
    list.addEventListener('scroll', this.scroll, {passive: true});
  }

  append(own = false, presenceName?: string) {
    // Match the chat's join/leave coalescing without reserving empty space
    // for hundreds of superseded notices. Keep the raw history untouched.
    const raw = this.received++;
    if (presenceName !== undefined) {
      const previous = this.presence.get(presenceName);
      if (previous !== undefined) {
        const pos = this.order.lastIndexOf(previous);
        if (pos >= 0) {
          this.order.splice(pos, 1);
          if (pos < this.start) --this.start;
          if (pos < this.end) --this.end;
        }
      }
      this.presence.set(presenceName, raw);
    }
    this.order.push(raw);
    this.follow ||= own;
    if (!this.frame) this.frame = requestAnimationFrame(this.flush);
  }

  private flush = () => {
    this.frame = 0;
    const d = this.list;
    const pinned = this.follow || !this.end || (!this.after.parentNode &&
      d.scrollHeight - d.clientHeight - d.scrollTop < 90);
    this.follow = false;
    if (!pinned) {
      // Don't rebuild the selection or move the reader as packets arrive.
      this.spacer(this.after, this.total - this.end);
      return;
    }
    const start = this.total - this.start > this.limit ? this.total - this.keep : this.start;
    if (start >= this.end || this.after.parentNode) this.replace(start, this.total);
    else {
      this.extend(this.total);
      if (start > this.start) this.trim(start);
    }
    d.scrollTop = d.scrollHeight;
  };

  private spacer(element: HTMLElement, count: number) {
    if (!count) { element.remove(); return; }
    element.style.flex = '0 0 ' + count * this.estimate + 'px';
    element.setAttribute('aria-hidden', 'true');
    if (!element.parentNode) {
      if (element === this.before) this.list.prepend(element);
      else this.list.append(element);
    }
  }

  private extend(end: number) {
    const fragment = document.createDocumentFragment();
    for (let i = this.end; i < end; i++) {
      const raw = this.order[i];
      this.paint(raw, fragment, i > 0 && raw !== this.order[i-1] + 1);
    }
    this.list.append(fragment);
    this.end = end;
  }

  // Keep the remaining groups alive (avatars, animations, receipt and timer).
  // If the cut is inside a group, remove just its outgoing bubbles.
  private trim(start: number) {
    const d = this.list;
    const nodes = d.querySelectorAll<HTMLElement>('[data-chat-index]');
    let first: HTMLElement | undefined;
    for (let i = 0; i < nodes.length; ++i) {
      if (Number(nodes[i].dataset.chatIndex) >= this.order[start]) { first = nodes[i]; break; }
    }
    if (!first) { this.replace(start, this.total); return; }
    let row = first;
    while (row.parentElement && row.parentElement !== d) row = row.parentElement;
    this.before.remove();
    while (d.firstChild && d.firstChild !== row) d.firstChild.remove();
    if (row !== first) {
      for (let i = 0; nodes[i] !== first; ++i) {
        if (row.contains(nodes[i])) nodes[i].remove();
      }
    }
    this.start = start;
    this.spacer(this.before, start);
    this.trimmed?.();
  }

  private replace(start: number, end: number) {
    this.reset();
    this.list.replaceChildren();
    this.start = this.end = start;
    this.spacer(this.before, start);
    this.extend(end);
    this.spacer(this.after, this.total - end);
  }

  private scroll = () => {
    const d = this.list;
    if (!this.before.parentNode && !this.after.parentNode) return;
    const top = d.scrollTop;
    const gap = d.scrollHeight - d.clientHeight - top;
    const above = this.start * this.estimate;
    const below = this.after.parentNode ? (this.total - this.end) * this.estimate : 0;
    const up = above > 0 && top < above + 240;
    const down = below > 0 && gap < below + 90;
    if (!up && !down) return;

    // A scrollbar drag or keyboard pin can skip the entire mounted range.
    if (up && top <= 0) {
      this.replace(0, Math.min(this.total, this.limit));
      d.scrollTop = 0;
      return;
    }
    if (down && gap <= 1) {
      this.replace(Math.max(0, this.total - this.limit), this.total);
      d.scrollTop = d.scrollHeight;
      return;
    }
    const bounds = d.getBoundingClientRect();
    const scale = bounds.height / (d.offsetHeight || 1) || 1;
    const nodes = d.querySelectorAll<HTMLElement>('[data-chat-index]');
    let anchor: HTMLElement | undefined;
    for (let i = 0; i < nodes.length; i++) {
      const rect = nodes[i].getBoundingClientRect();
      if (rect.bottom > bounds.top && rect.top < bounds.bottom) { anchor = nodes[i]; break; }
    }
    const index = anchor ? Math.max(this.start, this.order.indexOf(Number(anchor.dataset.chatIndex), this.start)) :
      up ? Math.floor(top / this.estimate) : this.total - Math.ceil(gap / this.estimate);
    const y = anchor?.getBoundingClientRect().top;
    const start = Math.max(0, Math.min(index - 48, this.total - this.limit));
    const end = Math.min(this.total, start + this.limit);
    if (start === this.start && end === this.end) return;
    this.replace(start, end);
    const next = d.querySelector<HTMLElement>('[data-chat-index="' + this.order[index] + '"]');
    if (next) {
      d.scrollTop += (next.getBoundingClientRect().top - (y ?? bounds.top)) / scale;
    } else {
      d.scrollTop = up ? start * this.estimate :
        d.scrollHeight - (this.total - end) * this.estimate - d.clientHeight;
    }
  };

  destroy() {
    cancelAnimationFrame(this.frame);
    this.list.removeEventListener('scroll', this.scroll);
    this.presence.clear();
    this.order.length = 0;
    this.reset();
  }
}

// Server packets are plain JSON. Share only identical snapshots, so changes
// to the name, avatar, decorations or role stay local to the right messages.
export class ChatAuthors {
  private readonly snapshots = new Map<string, object>();

  compact(message: any, field: string) {
    const author = message[field];
    if (!author || typeof author !== 'object') return message;
    const key = JSON.stringify(author);
    const saved = this.snapshots.get(key);
    if (saved) return {...message, [field]: saved};
    if (this.snapshots.size >= 64) this.snapshots.delete(this.snapshots.keys().next().value!);
    this.snapshots.set(key, author);
    return message;
  }
}
