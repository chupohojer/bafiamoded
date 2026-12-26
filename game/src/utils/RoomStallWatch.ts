/** Room-only liveness. No game state is invented, and nothing is reported externally. */
export type RoomStallAction='reattach'|'reconnect'|null;
const validTimer=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
export function isLiveRoomPacket(packet:any,roomId:string):boolean{
  if(!packet||typeof packet!=='object'||Array.isArray(packet))return false;
  const explicit=packet.ro??packet.rst?.ro;
  if(typeof explicit==='string'&&explicit&&explicit!==roomId)return false;
  const type=packet.ty;
  // The bare timer is a room heartbeat; do not mistake an arbitrary typed packet's "t" field for it.
  if(type===undefined)return Object.keys(packet).length===1&&validTimer(packet.t);
  if(type==='t')return validTimer(packet.t);
  switch(type){
    case 'rst':return !!packet.rst&&typeof packet.rst==='object'&&!Array.isArray(packet.rst)&&!!packet.rst.gs;
    case 'gs':return !!packet.gs&&typeof packet.gs==='object';
    case 'gd':return typeof packet.d==='number'&&Number.isFinite(packet.d);
    case 'ps':return typeof packet.m==='number'&&typeof packet.c==='number';
    case 'ud':return Array.isArray(packet.data);
    case 'roles':return Array.isArray(packet.roles);
    case 'pls':return Array.isArray(packet.pls);
    case 'm':return !!packet.m&&typeof packet.m==='object';
    case 'gf':return true;
    default:return false;
  }
}
export class RoomStallWatch{
  private socket:object|null=null;
  private lastPacket=0;
  private lastTick=0;
  private triedAt:number|null=null;
  private resetSent=false;
  private snapshotUntil=0;
  private lastFullReconnectAt=-Infinity;
  constructor(private record:(message:string)=>void=()=>{}){}
  reset(){this.socket=null;this.lastPacket=0;this.lastTick=0;this.triedAt=null;this.resetSent=false;this.snapshotUntil=0;}
  beginReattach(now:number,socket:object){
    this.socket=socket;this.lastPacket=now;this.lastTick=now;this.triedAt=now;
    this.resetSent=false;this.snapshotUntil=now+14000;
    this.record('Соединение вернулось: восстановление текущего стола');
  }
  check(now:number,socket:object|null,eligible:boolean):RoomStallAction{
    if(!socket||!eligible){this.reset();return null;}
    // A stale tab or OS suspension can jump wall time; start a fresh observation window on return.
    if(this.socket!==socket||now<this.lastTick||now-this.lastTick>4000){
      this.socket=socket;this.lastPacket=now;this.lastTick=now;this.triedAt=null;this.resetSent=false;this.snapshotUntil=0;return null;
    }
    this.lastTick=now;
    if(this.resetSent)return null;
    const silence=now-this.lastPacket;
    if(this.triedAt===null&&silence>=6000){
      this.triedAt=now;this.snapshotUntil=now+14000;this.record('Комната не отвечает 6 с: повторная подписка');return 'reattach';
    }
    if(this.triedAt!==null&&silence>=14000&&now-this.triedAt>=7000&&now-this.lastFullReconnectAt>=30000){
      this.lastFullReconnectAt=now;this.resetSent=true;this.record('Комната не ответила после восстановления: переподключение');return 'reconnect';
    }
    return null;
  }
  observe(packet:any,roomId:string,now:number,socket:object|null):boolean{
    if(!socket||socket!==this.socket||!isLiveRoomPacket(packet,roomId))return false;
    // A timer may arrive before the full snapshot; deduplicate the latter independently.
    const snapshot=packet.ty==='rst'&&this.snapshotUntil>0&&now<=this.snapshotUntil;
    if(snapshot)this.snapshotUntil=0;
    if(this.triedAt!==null||this.resetSent)this.record('Комната снова присылает данные');
    this.lastPacket=now;this.triedAt=null;this.resetSent=false;
    return snapshot;
  }
}
function roomMessageKey(value:any):string{
  if(value===null||typeof value!=='object')return JSON.stringify(value)??'undefined';
  if(Array.isArray(value))return '['+value.map(roomMessageKey).join(',')+']';
  return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+roomMessageKey(value[k])).join(',')+'}';
}
/** Keep prior chat and add only missing occurrences from a fresh snapshot. */
export function missingRoomSnapshotMessages(existing:any[],snapshot:any[]):any[]{
  const counts=new Map<string,number>();
  for(const m of existing){const key=roomMessageKey(m);counts.set(key,(counts.get(key)||0)+1);}
  return snapshot.filter(m=>{const k=roomMessageKey(m),count=counts.get(k)||0;if(count){counts.set(k,count-1);return false;}return true;});
}
