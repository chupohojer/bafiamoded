// Account-local game history. The old primary format stays compatible with Classic.
export const SAVED_GAME_LIMIT = 20;
type HistoryOwner = { owner: string; playerId: string; username: string };
type HistoryRecord = Record<string, any>;
type HistoryData = { rooms: HistoryRecord[]; [key: string]: any };
type HistoryFS = Pick<typeof import('../../../core/src/fs/fs').default,'existsFile'|'readFile'|'writeFile'>;
const historyQueues = new Map<string, Promise<unknown>>();
const historyWriteErrors = new Set<string>();
const finishingGames = new WeakMap<object,{id:string,at:number,viewer:HistoryOwner,warned:boolean}>();
const primaryHistoryPath = (path:string) => path+'/history.json';
const backupHistoryPath = (path:string) => path+'/history.backup.json';

export function historyViewer(app: typeof import('../App').default): HistoryOwner {
  return {owner:String(app.user.objectId||''),playerId:String(app.user.playerObjectId||''),username:String(app.user.username||'')};
}

export function historicalPlayer(record:HistoryRecord, viewer:HistoryOwner): {id:string,name:string} {
  const players=record?.playersData;
  if(!players||typeof players!=='object')return {id:'',name:''};
  const keys=Object.keys(players);
  const stored=String(record.me?.playerObjectId||'');
  let key=stored&&Object.hasOwn(players,stored)?stored:'';
  if(!key && viewer.playerId && Object.hasOwn(players,viewer.playerId))key=viewer.playerId;
  if(!key&&viewer.owner){
    const candidates=keys.filter(k=>players[k]?.userObjectId===viewer.owner);
    if(candidates.length===1)key=candidates[0];
  }
  return {id:key,name:key?String(players[key]?.username||record.me?.username||''):''};
}

export function belongsToHistory(record:HistoryRecord, viewer:HistoryOwner) {
  if(!record||!viewer.owner)return false;
  if(typeof record.owner==='string'&&record.owner)return record.owner===viewer.owner;
  // Legacy records may only be attributed through a known player/account ID, never by nickname.
  return !!historicalPlayer({...record,me:undefined},viewer).id;
}

export function unassignedHistory(record:HistoryRecord, viewer:HistoryOwner) {
  return !!record&&!record.owner&&!belongsToHistory(record,viewer);
}
const newestHistory = (a:HistoryRecord,b:HistoryRecord)=>Number(b?.createdAt||0)-Number(a?.createdAt||0);

function parseHistory(raw:string):HistoryData {
  const value=JSON.parse(raw);
  if(!value||typeof value!=='object'||!Array.isArray(value.rooms))throw new Error('Повреждён файл истории');
  return value;
}

async function readHistoryFiles(storage:HistoryFS,path:string):Promise<{data:HistoryData,recovered:boolean,primaryValid:boolean}> {
  const primary=primaryHistoryPath(path),backup=backupHistoryPath(path);
  let primaryExists=false,backupExists=false;
  try{primaryExists=await storage.existsFile(primary);if(primaryExists)return {data:parseHistory(await storage.readFile(primary)),recovered:false,primaryValid:true};}catch{primaryExists=true;}
  try{backupExists=await storage.existsFile(backup);if(backupExists)return {data:parseHistory(await storage.readFile(backup)),recovered:true,primaryValid:false};}catch{backupExists=true;}
  if(primaryExists||backupExists)throw new Error('Не удалось прочитать историю или резервную копию. Файлы не изменены.');
  return {data:{rooms:[]},recovered:false,primaryValid:false};
}

function withHistoryLock<T>(path:string,task:()=>Promise<T>):Promise<T> {
  const prior=historyQueues.get(path)||Promise.resolve();
  const next=prior.catch(()=>{}).then(()=>{
    const locks=typeof navigator!=='undefined'?navigator.locks:undefined;
    return locks?.request?locks.request('bafia.history:'+path,task):task();
  });
  historyQueues.set(path,next);
  void next.finally(()=>{if(historyQueues.get(path)===next)historyQueues.delete(path);}).catch(()=>{});
  return next;
}

async function verifiedHistoryWrite(storage:HistoryFS,path:string,value:string) {
  await storage.writeFile(path,value);
  if(await storage.readFile(path)!==value)throw new Error('Не удалось проверить запись истории');
}

async function commitHistory(storage:HistoryFS,path:string,previous:HistoryData,next:HistoryData) {
  const backup=backupHistoryPath(path),primary=primaryHistoryPath(path),old=JSON.stringify(previous),value=JSON.stringify(next);
  // Verify a recoverable copy before modifying the primary. If storage is full,
  // leave the previous history intact instead of wiping it.
  let copyIsCurrent=false;
  try{copyIsCurrent=JSON.stringify(parseHistory(await storage.readFile(backup)))===old;}catch{}
  if(!copyIsCurrent)await verifiedHistoryWrite(storage,backup,old);
  await verifiedHistoryWrite(storage,primary,value);
  // Best effort: keep the backup current. The primary is already verified.
  try{await verifiedHistoryWrite(storage,backup,value);}catch{}
}

export function readSavedHistory(storage:HistoryFS,path:string) {
  return withHistoryLock(path,async()=>({...await readHistoryFiles(storage,path),writeFailed:historyWriteErrors.has(path)}));
}

export function visibleHistory(data:HistoryData,viewer:HistoryOwner) {
  return data.rooms.filter(r=>belongsToHistory(r,viewer)).sort(newestHistory).slice(0,SAVED_GAME_LIMIT);
}

export function appendSavedGame(data:HistoryData,record:HistoryRecord,viewer:HistoryOwner):HistoryData {
  if(!viewer.owner||record.owner!==viewer.owner||!record.historyId)throw new Error('Нет владельца записи');
  const previous=data.rooms.find(r=>r?.historyId===record.historyId&&r?.owner===viewer.owner);
  if(previous){
    const players={...previous.playersData};
    for(const [id,player] of Object.entries(record.playersData??{})){
      const nextPlayer=player as Record<string,any>;
      players[id]={...players[id],...nextPlayer};
      if((nextPlayer.role??0)<=0&&previous.playersData?.[id]?.role>0)players[id].role=previous.playersData[id].role;
    }
    record={...previous,...record,playersData:players,
      messages:(previous.messages?.length??0)>(record.messages?.length??0)?previous.messages:record.messages,
      playersStat:{...previous.playersStat,...record.playersStat},outcome:record.outcome??previous.outcome};
  }
  const rest=data.rooms.filter(r=>!(r?.historyId===record.historyId&&r?.owner===viewer.owner));
  const merged=[record,...rest];
  // Cap only this account. Other accounts and unidentified legacy games stay untouched.
  const mine=merged.filter(r=>belongsToHistory(r,viewer)).sort(newestHistory).slice(0,SAVED_GAME_LIMIT);
  const retained=new Set(mine);
  return {...data,rooms:merged.filter(r=>!belongsToHistory(r,viewer)||retained.has(r))};
}

export function saveHistoryRecord(storage:HistoryFS,path:string,record:HistoryRecord,viewer:HistoryOwner) {
  // Snapshot synchronously; the live room can change while the filesystem write is queued.
  const snapshot=JSON.parse(JSON.stringify(record));
  return withHistoryLock(path,async()=>{
    const {data}=await readHistoryFiles(storage,path);
    const next=appendSavedGame(data,snapshot,viewer);
    if(JSON.stringify(next)!==JSON.stringify(data))await commitHistory(storage,path,data,next);
    historyWriteErrors.delete(path);
  }).catch(error=>{historyWriteErrors.add(path);throw error;});
}

export function claimUnassignedHistory(storage:HistoryFS,path:string,viewer:HistoryOwner) {
  return withHistoryLock(path,async()=>{
    const {data}=await readHistoryFiles(storage,path);
    if(!viewer.owner)return 0;
    // Only claim slots among the latest limit; don't erase unclaimed older files or other owners.
    const candidates=data.rooms.filter(r=>belongsToHistory(r,viewer)||unassignedHistory(r,viewer)).sort(newestHistory).slice(0,SAVED_GAME_LIMIT);
    const claimed=new Set(candidates.filter(r=>unassignedHistory(r,viewer)));
    if(!claimed.size)return 0;
    const next={...data,rooms:data.rooms.map(r=>claimed.has(r)?{...r,owner:viewer.owner}:r)};
    await commitHistory(storage,path,data,next);
    return claimed.size;
  });
}

export function deleteHistoryRecord(storage:HistoryFS,path:string,record:HistoryRecord,viewer:HistoryOwner) {
  return withHistoryLock(path,async()=>{
    const {data}=await readHistoryFiles(storage,path);
    const index=data.rooms.findIndex(r=>belongsToHistory(r,viewer)&&
      (record.historyId? r.historyId===record.historyId&&r.owner===record.owner : JSON.stringify(r)===JSON.stringify(record)));
    if(index<0)return;
    const rooms=data.rooms.slice();rooms.splice(index,1);
    await commitHistory(storage,path,data,{...data,rooms});
  });
}

// One ID per actual finished game, so final role packets and repeated snapshots update rather than duplicate.
export function resetFinishedHistory(room:object) { finishingGames.delete(room); }
export function rememberFinishedHistory(room:any,app:typeof import('../App').default,storage:HistoryFS) {
  if(room.isHistory||room.status!==4||!app.settings.data.game.saveHistory||!room.playersData||!Object.keys(room.playersData).length)return;
  let game=finishingGames.get(room);
  const viewer=historyViewer(app);
  if(!viewer.owner)return;
  if(!game){game={id:Date.now().toString(36)+'-'+Array.from(crypto.getRandomValues(new Uint8Array(12)),n=>n.toString(16).padStart(2,'0')).join(''),at:Date.now(),viewer,warned:false};finishingGames.set(room,game);}
  if(game.viewer.owner!==viewer.owner)return;
  const record={historyId:game.id,owner:game.viewer.owner,me:{playerObjectId:game.viewer.playerId,username:game.viewer.username},
    messages:room.messages??[],playersStat:room.playersStat??{},playersData:room.playersData,
    modelType:room.modelType,title:room.title,maxPlayers:room.maxPlayers,minPlayers:room.minPlayers,
    minLevel:room.minLevel,isVipEnabled:room.isVipEnabled,selectedRoles:room.selectedRoles??[],
    gameDayTime:room.gameDayTime,isMM:room.options?.isMM,createdAt:game.at,outcome:room.endGameResult};
  void saveHistoryRecord(storage,app.config.path,record,game.viewer).catch(()=>{
    if(!game!.warned){game!.warned=true;app.logger.info('Не удалось сохранить новую игру. Проверьте локальную историю.');}
  });
}
