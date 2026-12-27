import fs from "../../../core/src/fs/fs";
import App from "../App";
import { Role } from "../enums";
import PacketDataKeys from "../../../core/src/PacketDataKeys";

// Visible photos start immediately as before; only background retries are bounded.
// URL and photo-version deduplication still applies to every caller.
const MAX_BACKGROUND_REQUESTS = 8;
const MAX_AVATAR_URLS = 256;
const AVATAR_RETRY_DELAYS = [1000, 4000, 10000];
const avatarRetryTimers = new Map<string, number>();
const avatarRetryAttempts = new Map<string, number>();
const avatarKeys = new Set<string>();
type Demand = {priority:boolean; targets?:Set<HTMLImageElement>; url?:string; promise?:Promise<string>};
type RequestEntry = {
  url:string; priority:number; promise:Promise<string|null>;
  resolve:(value:string|null)=>void; needed:(()=>boolean)[];
  cancel?:()=>void;
};
const pendingAvatarPromises = new Map<string,Demand>();
const pendingUrlPromises = new Map<string,RequestEntry>();
const queues:RequestEntry[][] = [[],[],[]];
let activeBackgroundRequests = 0;
let watchingClose = false;

function rememberAvatar(key:string, src:string) {
  if(!App.isAlive) return;
  avatarKeys.delete(key);
  avatarKeys.add(key);
  App.resources[key] = src;
  if(avatarKeys.size > MAX_AVATAR_URLS) {
    const oldest = avatarKeys.values().next().value!;
    avatarKeys.delete(oldest);
    delete App.resources[oldest];
  }
}

function stopAvatars() {
  for(const timer of avatarRetryTimers.values()) window.clearTimeout(timer);
  avatarRetryTimers.clear();
  avatarRetryAttempts.clear();
  for(const queue of queues) queue.length = 0;
  for(const request of pendingUrlPromises.values()) {
    if(request.cancel) request.cancel();
    else request.resolve(null);
  }
  pendingUrlPromises.clear();
  pendingAvatarPromises.clear();
  avatarKeys.clear();
}

function processQueue() {
  while(App.isAlive) {
    const request = queues[2].shift() ?? queues[1].shift() ??
      (activeBackgroundRequests < MAX_BACKGROUND_REQUESTS ? queues[0].shift() : undefined);
    if(!request) return;
    if(!request.needed.some(check => check())) {
      pendingUrlPromises.delete(request.url);
      request.resolve(null);
      continue;
    }
    const background = request.priority===0;
    if(background)activeBackgroundRequests++;
    const img = new Image();
    const finish = (result:string|null) => {
      if(!request.cancel) return;
      request.cancel = undefined;
      window.clearTimeout(timer);
      img.onload = img.onerror = null;
      if(!result) img.removeAttribute?.('src');
      if(background)activeBackgroundRequests--;
      pendingUrlPromises.delete(request.url);
      request.resolve(result);
      processQueue();
    };
    request.cancel = () => finish(null);
    const timer = window.setTimeout(request.cancel, request.priority ? 8000 : 3000);
    img.onload = () => finish(request.url);
    img.onerror = request.cancel;
    img.src = request.url;
  }
}

function promoteAvatar(url:string, priority:number) {
  const entry = pendingUrlPromises.get(url);
  if(!entry || entry.cancel || priority <= entry.priority) return;
  const queue = queues[entry.priority];
  const index = queue.indexOf(entry);
  if(index === -1) return;
  queue.splice(index,1);
  entry.priority = priority;
  queues[priority].push(entry);
  processQueue();
}

function loadImageWithQueue(url:string, priority:number, needed:()=>boolean):Promise<string|null> {
  if(!App.isAlive) return Promise.resolve(null);
  if(!watchingClose) {
    watchingClose = true;
    App.closeSignal.addEventListener('abort', stopAvatars, {once:true});
  }
  const existing = pendingUrlPromises.get(url);
  if(existing) {
    if(!existing.cancel) existing.needed.push(needed);
    promoteAvatar(url, priority);
    return existing.promise;
  }
  let resolve!: (value:string|null)=>void;
  const promise = new Promise<string|null>(done => { resolve = done; });
  const entry = {url,priority,promise,resolve,needed:[needed]};
  pendingUrlPromises.set(url,entry);
  queues[priority].push(entry);
  processQueue();
  return promise;
}

function normalizeValue(
  value: unknown
) {
  if(
    value === undefined ||
    value === null
  ) {
    return "";
  }

  return String(value).trim();
}

function avatarSelector(identity:string, photo:string) {
  return 'img[data-bafia-avatar-id="'+CSS.escape(identity)+'"][data-bafia-avatar-photo="'+CSS.escape(photo)+'"]';
}

function syncAvatarElements(identity:string, src:string, photo:string) {
  if(!identity || !src || !App.isAlive) return;
  document.querySelectorAll<HTMLImageElement>(avatarSelector(identity,photo)).forEach(img => {
    if(img.src !== src) img.src = src;
  });
}

function scheduleAvatarRetry(identity: string, cacheKey: string, candidates: string[], photo: string) {
  if(!App.isAlive || !identity || !candidates.length || App.resources[cacheKey] || avatarRetryTimers.has(cacheKey)) return;
  const attempt = avatarRetryAttempts.get(cacheKey) ?? 0;
  if(attempt >= AVATAR_RETRY_DELAYS.length) {
    avatarRetryAttempts.delete(cacheKey);
    return;
  }
  const selector = avatarSelector(identity,photo);
  const visible = () => App.isAlive && !!document.querySelector(selector);
  const timer = window.setTimeout(async () => {
    let retry = false;
    try {
      if(!visible()) { avatarRetryAttempts.delete(cacheKey); return; }
      avatarRetryAttempts.set(cacheKey, attempt + 1);
      for(const url of candidates) {
        if(!visible()) { avatarRetryAttempts.delete(cacheKey); return; }
        const loaded = App.resources[cacheKey] || await loadImageWithQueue(url, 0, visible);
        if(!loaded) continue;
        const accepted = App.resources[cacheKey] || loaded;
        if(!visible()) { avatarRetryAttempts.delete(cacheKey); return; }
        rememberAvatar(cacheKey,accepted);
        syncAvatarElements(identity, accepted, photo);
        avatarRetryAttempts.delete(cacheKey);
        return;
      }
      retry = true;
    } finally {
      if(avatarRetryTimers.get(cacheKey) === timer) {
        avatarRetryTimers.delete(cacheKey);
        if(retry) scheduleAvatarRetry(identity, cacheKey, candidates, photo);
      }
    }
  }, AVATAR_RETRY_DELAYS[attempt]);
  avatarRetryTimers.set(cacheKey, timer);
}

function isDefaultPhotoId(
  photo: string
) {
  /*
    Official default-photo ids are values such as m1 / w1.
    Dashboard itself loads them from:
      /mafia/profile_photo/default/<id>.jpg
  */
  return /^[mw]\d+$/i.test(photo);
}

function addCandidate(
  list: string[],
  url: string
) {
  if(
    url &&
    !list.includes(url)
  ) {
    list.push(url);
  }
}

export type AvatarLoadOptions = {
  priority?: boolean;
  foreground?: boolean;
  target?: HTMLImageElement;
};

export async function getAvatarImg(
  user?: any,
  options: AvatarLoadOptions = {}
): Promise<string> {
  if(!App.isAlive) return '';
  if(user == 'Бармен')
    return App.resources['barmanChat'];

  if(user == 'Информатор')
    return App.resources['unknownChat'];

  if(user == 'Мафия')
    return App.resources['mafiaChat'];

  if(
    !user ||
    typeof user == 'string'
  ) {
    return (
      App.resources['unknownChat'] ??
      await getDefaultAvatar()
    );
  }

  const photo = normalizeValue(
    user[PacketDataKeys.PHOTO] ??
    user.photo
  );

  /*
    IMPORTANT:
    PLAYER_OBJECT_ID must win over OBJECT_ID.
    Profile/Friends packets can contain both, and the photo endpoint
    is associated with the public/player id used by ProfileInfo.
  */
  const playerObjectId =
    normalizeValue(
      user[PacketDataKeys.PLAYER_OBJECT_ID] ??
      user.playerObjectId ??
      user.puo
    );

  const objectId =
    normalizeValue(
      user[PacketDataKeys.OBJECT_ID] ??
      user.objectId
    );

  /*
    Include both id and photo version in the key.
    Users with an empty/same photo value must not share one cache entry.
  */
  const identity =
    playerObjectId ||
    objectId ||
    "unknown";

  const cacheKey =
    `avatars_${identity}_${photo || "no-photo"}`;

  const cached =
    App.resources[cacheKey];

  /*
    Real remote avatars are cached here.
    If an older build left a local data: fallback in this cache,
    priority mode ignores it and retries the real image immediately.
  */
  if(
    cached &&
    !(
      options.priority &&
      String(cached).startsWith("data:")
    )
  ) {
    // The caller sets its own image. Cache hits must not scan the document.
    if(avatarKeys.delete(cacheKey)) avatarKeys.add(cacheKey);
    return cached;
  }

  const pendingKey =
    `${identity}|${photo}`;

  const existing = pendingAvatarPromises.get(pendingKey);
  if(existing) {
    if(!options.target) existing.targets = undefined;
    else existing.targets?.add(options.target);
    if(options.priority) {
      existing.priority = true;
      if(existing.url) promoteAvatar(existing.url,2);
    }
    return existing.promise!;
  }

  const demand:Demand = {
    priority:!!options.priority,
    targets:options.target ? new Set([options.target]) : undefined
  };
  // A row may still be in a DocumentFragment on the first synchronous pass.
  let initial = true;
  const wanted = () => initial || !demand.targets || Array.from(demand.targets).some(img =>
    img.isConnected && img.dataset.bafiaAvatarId === identity && img.dataset.bafiaAvatarPhoto === photo);
  queueMicrotask(() => { initial = false; });

  const avatarPromise =
    (async () => {
      const candidates: string[] = [];

      if(
        photo.startsWith("http://") ||
        photo.startsWith("https://") ||
        photo.startsWith("data:")
      ) {
        addCandidate(
          candidates,
          photo
        );
      } else {
        /*
          Default game photos have their OWN endpoint.
          Trying this first removes the long broken-image delay
          for m1/w1-style avatars.
        */
        if(
          photo &&
          isDefaultPhotoId(photo)
        ) {
          addCandidate(
            candidates,
            `https://dottap.com/mafia/profile_photo/default/${encodeURIComponent(photo)}.jpg`
          );
        }

        if(photo) {
          addCandidate(
            candidates,
            `https://dottap.com/mafia/profile_photo/${encodeURIComponent(photo)}`
          );
        }

        /*
          Stable cache-buster: when "ph" changes the URL changes,
          but repeated renders of the same avatar remain browser-cacheable.
        */
        const version =
          photo
            ? `?v=${encodeURIComponent(photo)}`
            : "";

        if(playerObjectId) {
          addCandidate(
            candidates,
            `https://dottap.com/mafia/profile_photo/${encodeURIComponent(playerObjectId)}${version}`
          );
        }

        /*
          Some older packets only expose OBJECT_ID.
          Keep it as the final remote fallback, but never prefer it
          over PLAYER_OBJECT_ID.
        */
        if(
          objectId &&
          objectId !== playerObjectId
        ) {
          addCandidate(
            candidates,
            `https://dottap.com/mafia/profile_photo/${encodeURIComponent(objectId)}${version}`
          );
        }
      }

      const acceptLoadedAvatar = (
        loaded: string | null
      ) => {
        if(!loaded)
          return null;

        rememberAvatar(cacheKey,loaded);

        const retryTimer =
          avatarRetryTimers.get(
            cacheKey
          );

        if(retryTimer !== undefined) {
          window.clearTimeout(
            retryTimer
          );

          avatarRetryTimers.delete(
            cacheKey
          );
        }

        avatarRetryAttempts.delete(
          cacheKey
        );

        syncAvatarElements(
          identity,
          loaded, photo
        );

        return loaded;
      };

      for(let i = 0; i < candidates.length; i++) {
        demand.url = candidates[i];
        const loaded = await loadImageWithQueue(demand.url, demand.priority ? 2 : 1, wanted);
        if(!App.isAlive) return '';
        if(!loaded && !wanted()) return '';

        const accepted =
          acceptLoadedAvatar(
            loaded
          );

        if(accepted)
          return accepted;

        /*
          Another request for the same player may have finished while
          this queued request was waiting. Reuse it instead of continuing
          toward a fallback that could overwrite the visible real image.
        */
        const siblingLoaded =
          App.resources[cacheKey];

        if(
          siblingLoaded &&
          !String(siblingLoaded).startsWith("data:")
        ) {
          syncAvatarElements(
            identity,
            siblingLoaded, photo
          );

          return siblingLoaded;
        }
      }

      /*
        Do NOT store the local fallback under the player's real-avatar key.
        Otherwise a temporary CDN failure becomes permanent until refresh.

        For normal list loads, return the local placeholder immediately
        BUT keep retrying the real remote photo in the background.
        When it eventually succeeds, syncAvatarElements() replaces the
        placeholder in-place — no profile click / refresh is required.
      */
      /*
        Priority requests (Dashboard / explicitly opened ProfileInfo) must also
        recover from a temporary dottap.com failure. Previously they tried each
        URL once and then stayed on the local placeholder until the screen/photo
        key changed, while ordinary list avatars kept retrying in background.

        Use the same shared retry scheduler for both paths. It remains
        deduplicated by cacheKey and still goes through the bounded image queue.
      */
      scheduleAvatarRetry(
        identity,
        cacheKey,
        candidates,
        photo
      );

      const fallback =
        await getDefaultAvatar();

      /*
        A parallel priority request may have completed while the local
        fallback was being resolved. Prefer the real cached image.
      */
      const loadedMeanwhile =
        App.resources[cacheKey];

      if(
        loadedMeanwhile &&
        !String(loadedMeanwhile).startsWith("data:")
      ) {
        syncAvatarElements(
          identity,
          loadedMeanwhile, photo
        );

        return loadedMeanwhile;
      }

      return fallback;
    })().finally(() => {
      pendingAvatarPromises.delete(pendingKey);
    });

  demand.promise = avatarPromise;
  pendingAvatarPromises.set(pendingKey, demand);

  return avatarPromise;
}

export function bindChatAvatar(img: HTMLImageElement, user?: any) {
  if(user && typeof user === 'object') {
    const identity = normalizeValue(user[PacketDataKeys.PLAYER_OBJECT_ID] ?? user.playerObjectId ?? user.puo) ||
      normalizeValue(user[PacketDataKeys.OBJECT_ID] ?? user.objectId);
    img.dataset.bafiaAvatarId = identity;
    img.dataset.bafiaAvatarPhoto = normalizeValue(user[PacketDataKeys.PHOTO] ?? user.photo);
  } else {
    delete img.dataset.bafiaAvatarId;
    delete img.dataset.bafiaAvatarPhoto;
  }
  const id = img.dataset.bafiaAvatarId, photo = img.dataset.bafiaAvatarPhoto;
  const current = () => App.isAlive && img.dataset.bafiaAvatarId === id && img.dataset.bafiaAvatarPhoto === photo;
  getDefaultAvatar().then(src => {
    if(current() && src && !img.getAttribute('src')) img.src = src;
  }).catch(() => {});
  getAvatarImg(user,{target:id ? img : undefined}).then(src => {
    if(current() && src) img.src = src;
  }).catch(() => {});
}

let pendingDefaultAvatar: Promise<string> | null = null;
export async function getDefaultAvatar(ph = "") {
  const cacheKey = "defaultAvatar_local";
  if(App.resources[cacheKey]) return App.resources[cacheKey];
  if(!pendingDefaultAvatar) {
    pendingDefaultAvatar = fs.loadImageAsDataURL(
      `${App.config.path}/assets/textures/logo/avatar.jpg`
    ).then(src => {
      App.resources[cacheKey] = src;
      return src;
    }).finally(() => { pendingDefaultAvatar = null; });
  }
  return pendingDefaultAvatar;
}

export async function getRoleImg(role: Role){
  if(App.resources[`role_${role}`]) return App.resources[`role_${role}`];
  App.resources[`role_${role}`] = await fs.loadImageAsDataURL(`${App.config.path}/assets/textures/roles/${role}.png`);
  return App.resources[`role_${role}`];
}
export async function getBackgroundImg(bg: string){
  if(App.resources[`background_${bg}`]) return App.resources[`background_${bg}`]
  App.resources[`background_${bg}`] = await fs.loadImageAsDataURL(`${App.config.path}/assets/textures/backgrounds/${bg}.png`);
  return App.resources[`background_${bg}`]
}
export async function getTexture(path: string){
  if(App.resources[`assets/textures/`+path]) return App.resources[`assets/textures/`+path]
  App.resources[`assets/textures/`+path] = await fs.loadImageAsDataURL(`${App.config.path}/assets/textures/${path}`);
  return App.resources[`assets/textures/`+path];
}
export async function getImage(path: string){
  if(App.resources[path]) return App.resources[path];
  App.resources[path] = await fs.loadImageAsDataURL(`${App.config.path}/${path}`);
  return App.resources[path];
}
