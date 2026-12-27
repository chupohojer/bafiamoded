import fs from "../../../core/src/fs/fs";
import App from "../App";
import { Role } from "../enums";
import PacketDataKeys from "../../../core/src/PacketDataKeys";

// Shared avatar loading: native browser scheduling for visible requests, bounded background retries.
type QueuedImageRequest = {
  url: string;
  resolve: (value: string | null) => void;
};

let activeRequests = 0;

const foregroundImageQueue: QueuedImageRequest[] = [];
const imageQueue: QueuedImageRequest[] = [];

const MAX_CONCURRENT_REQUESTS = 8;
const IMAGE_TIMEOUT_MS = 3000;
const PRIORITY_IMAGE_TIMEOUT_MS = 8000;

const VISIBLE_IMAGE_TIMEOUT_MS = 8000;

const pendingUrlPromises =
  new Map<string, Promise<string | null>>();

const pendingVisibleUrlPromises =
  new Map<string, Promise<string | null>>();

const pendingAvatarPromises =
  new Map<string, Promise<string>>();

/*
  If a visible avatar temporarily fails, do not require the user to
  reopen a profile. Retry quietly in the background and push the real
  image into every duplicate <img> as soon as one attempt succeeds.
*/
const avatarRetryTimers =
  new Map<string, number>();

const avatarRetryAttempts =
  new Map<string, number>();

const AVATAR_RETRY_DELAYS =
  [1000, 4000, 10000];

function processQueue() {
  while(
    (
      foregroundImageQueue.length > 0 ||
      imageQueue.length > 0
    ) &&
    activeRequests < MAX_CONCURRENT_REQUESTS
  ) {
    const request =
      foregroundImageQueue.shift() ??
      imageQueue.shift();

    if(!request)
      return;

    activeRequests++;

    const img = new Image();
    let finished = false;

    const finish = (
      result: string | null
    ) => {
      if(finished) return;

      finished = true;
      window.clearTimeout(timeoutId);

      img.onload = null;
      img.onerror = null;

      activeRequests--;
      request.resolve(result);

      processQueue();
    };

    const timeoutId = window.setTimeout(
      () => finish(null),
      IMAGE_TIMEOUT_MS
    );

    img.onload = () =>
      finish(request.url);

    img.onerror = () =>
      finish(null);

    img.src = request.url;
  }
}

function loadImageWithQueue(
  url: string,
  foreground = false
): Promise<string | null> {
  const visible = pendingVisibleUrlPromises.get(url);
  if(visible) return visible;
  const existing =
    pendingUrlPromises.get(url);

  if(existing) {
    /*
      If the same URL was previously waiting as background work and has
      just become visible, promote that queued request instead of making
      the visible row wait behind background retries.
    */
    if(foreground) {
      const queuedIndex =
        imageQueue.findIndex(
          request =>
            request.url === url
        );

      if(queuedIndex >= 0) {
        const [request] =
          imageQueue.splice(
            queuedIndex,
            1
          );

        foregroundImageQueue.push(
          request
        );

        processQueue();
      }
    }

    return existing;
  }

  const promise =
    new Promise<string | null>(
      resolve => {
        const request = {
          url,
          resolve
        };

        if(foreground) {
          foregroundImageQueue.push(
            request
          );
        } else {
          imageQueue.push(
            request
          );
        }

        processQueue();
      }
    ).finally(() => {
      pendingUrlPromises.delete(url);
    });

  pendingUrlPromises.set(
    url,
    promise
  );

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

/*
  When the same player's avatar appears in several places at once
  (for example: a Ratings row behind an opened ProfileInfo dialog),
  update every visible copy as soon as ANY request gets the real image.
*/
function syncAvatarElements(
  identity: string,
  src: string,
  photo: string
) {
  if(
    !identity ||
    !src ||
    typeof document === "undefined"
  ) {
    return;
  }

  const images =
    document.querySelectorAll<HTMLImageElement>(
      "img[data-bafia-avatar-id]"
    );

  images.forEach(img => {
    if(
      img.dataset.bafiaAvatarId === identity &&
      (img.dataset.bafiaAvatarPhoto === undefined || img.dataset.bafiaAvatarPhoto === photo) &&
      img.src !== src
    ) {
      img.src = src;
    }
  });
}

function scheduleAvatarRetry(identity: string, cacheKey: string, candidates: string[], photo: string) {
  if(!identity || !candidates.length || App.resources[cacheKey] || avatarRetryTimers.has(cacheKey)) return;
  const attempt = avatarRetryAttempts.get(cacheKey) ?? 0;
  if(attempt >= AVATAR_RETRY_DELAYS.length) return;
  const visible = () => Array.from(document.querySelectorAll<HTMLImageElement>('img[data-bafia-avatar-id]')).some(img =>
    img.dataset.bafiaAvatarId === identity &&
    (img.dataset.bafiaAvatarPhoto === undefined || img.dataset.bafiaAvatarPhoto === photo));
  const timer = window.setTimeout(async () => {
    let retry = false;
    try {
      if(!visible()) { avatarRetryAttempts.delete(cacheKey); return; }
      avatarRetryAttempts.set(cacheKey, attempt + 1);
      for(const url of candidates) {
        if(!visible()) { avatarRetryAttempts.delete(cacheKey); return; }
        const loaded = App.resources[cacheKey] || await loadImageWithQueue(url);
        if(!loaded) continue;
        const accepted = App.resources[cacheKey] || loaded;
        App.resources[cacheKey] = accepted;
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
  /*
    Priority = explicit profile/dashboard request.
    It bypasses all list queues and starts immediately.
  */
  priority?: boolean;

  /*
    Foreground = visible/near-visible list row (legacy caller option).
  */
  foreground?: boolean;
};

function loadImageDirect(
  url: string,
  timeoutMs = 5000
): Promise<string | null> {
  return new Promise(resolve => {
    const img = new Image();
    let finished = false;

    const finish = (
      result: string | null
    ) => {
      if(finished) return;

      finished = true;
      window.clearTimeout(timeoutId);

      img.onload = null;
      img.onerror = null;

      resolve(result);
    };

    const timeoutId =
      window.setTimeout(
        () => finish(null),
        timeoutMs
      );

    img.onload = () =>
      finish(url);

    img.onerror = () =>
      finish(null);

    img.src = url;
  });
}

/*
  Shared immediate loader for avatars that are requested by a real screen.

  The exact same URL is still deduplicated, so Dashboard/Profile/Room/Rating
  cannot accidentally start duplicate preloads for one URL at the same time.
*/
function loadVisibleImage(
  url: string,
  timeoutMs: number
): Promise<string | null> {
  const background = pendingUrlPromises.get(url);
  if(background) return loadImageWithQueue(url, true);
  const existing =
    pendingVisibleUrlPromises.get(url);

  if(existing)
    return existing;

  const promise =
    loadImageDirect(
      url,
      timeoutMs
    ).finally(() => {
      pendingVisibleUrlPromises.delete(
        url
      );
    });

  pendingVisibleUrlPromises.set(
    url,
    promise
  );

  return promise;
}

// Request one known URL at a time; the next valid form is tried only if it fails.
function loadAvatarUrl(url: string, options: AvatarLoadOptions) {
  return loadVisibleImage(url, options.priority ? PRIORITY_IMAGE_TIMEOUT_MS : VISIBLE_IMAGE_TIMEOUT_MS);
}

export async function getAvatarImg(
  user?: any,
  options: AvatarLoadOptions = {}
): Promise<string> {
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
    syncAvatarElements(
      identity,
      cached, photo
    );

    return cached;
  }

  const pendingKey =
    `${identity}|${photo}`;

  const existing =
    pendingAvatarPromises.get(
      pendingKey
    );

  // All visible requests already start immediately; share the same photo load.
  if(existing) return existing;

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

        App.resources[cacheKey] =
          loaded;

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
        const loaded =
          await loadAvatarUrl(
            candidates[i],
            options
          );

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

  pendingAvatarPromises.set(pendingKey, avatarPromise);

  return avatarPromise;
}

export function bindChatAvatar(img: HTMLImageElement, user?: any) {
  if(user && typeof user === 'object') {
    const identity = normalizeValue(user[PacketDataKeys.PLAYER_OBJECT_ID] ?? user.playerObjectId ?? user.puo) ||
      normalizeValue(user[PacketDataKeys.OBJECT_ID] ?? user.objectId);
    if(identity) img.dataset.bafiaAvatarId = identity;
    img.dataset.bafiaAvatarPhoto = normalizeValue(user[PacketDataKeys.PHOTO] ?? user.photo);
  }
  getDefaultAvatar().then(src => {
    if(src && !img.getAttribute('src')) img.src = src;
  }).catch(() => {});
  getAvatarImg(user).then(src => {
    if(src) img.src = src;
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
