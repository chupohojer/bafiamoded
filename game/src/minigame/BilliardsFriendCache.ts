export function makeBafiaPoolFriendCache(app,transport,keys,onChanged){
  const server=app.server,account=String(app.user?.playerObjectId??'');
  const names=new Map(),peers=new Map();
  let disposed=false,storageKey='',snapshotAt=0,generation=0,loading=false;
  const live=()=>!disposed&&app.isAlive!==false&&app.element?.isConnected&&app.server===server&&String(app.user?.playerObjectId??'')===account;
  const validHash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
  const safeName=name=>typeof name==='string'?name.trim().slice(0,100):'';
  const fresh=()=>Date.now()-snapshotAt<300000;
  const metadata=id=>transport.getIncomingDirectInvites().find(x=>x.inviteId===id)??null;
  const sameMeta=meta=>!!meta&&metadata(meta.inviteId)?.peerHash===meta.peerHash;
  const ready=(async()=>{
    try{
      const accountHash=await transport.hashPlayerId(account);
      if(!live()||!validHash(accountHash))return;
      storageKey='bafia.pool.names.v1.'+accountHash;
      const raw=JSON.parse(localStorage.getItem(storageKey)||'{}');
      if(raw&&typeof raw==='object')for(const [hash,value] of Object.entries(raw).slice(-250)){
        const name=safeName(value);if(validHash(hash)&&name&&!names.has(hash))names.set(hash,name);
      }
      onChanged?.();
    }catch{}
  })();
  function persist(){
    if(!live()||!storageKey)return;
    try{localStorage.setItem(storageKey,JSON.stringify(Object.fromEntries(names)));}catch{}
  }
  function saveName(hash,name){
    const text=safeName(name);
    if(!validHash(hash)||!text||names.get(hash)===text)return false;
    names.delete(hash);names.set(hash,text);while(names.size>250)names.delete(names.keys().next().value);return true;
  }
  function getName(hash){return validHash(hash)?names.get(hash)||'':'';}
  async function rememberProfile(peerId,name){
    if(!live()||!peerId)return;
    const hash=await transport.hashPlayerId(peerId);
    if(!live())return;
    if(saveName(hash,name)){await ready;persist();onChanged?.();}
  }
  function parseFriendships(packet){
    if(packet?.[keys.TYPE]!==keys.FRIENDSHIP_LIST)return null;
    const payload=packet[keys.FRIENDSHIP_LIST],rows=Array.isArray(payload)?payload:payload?.[keys.FRIENDSHIP_LIST];
    return Array.isArray(rows)?rows:null;
  }
  async function readSnapshot(packet){
    const rows=parseFriendships(packet);if(!rows||!live())return;
    const accepted=rows.filter(e=>{const a=e?.[keys.ACCEPTED];return a!==0&&a!==false&&a!=='0';});
    // A pending-request-only response is not the ordinary accepted friend list.
    if(rows.length&&!accepted.length)return;
    const current=++generation,safeRows=[];
    for(const row of accepted){
      const peer=row?.[keys.FRIEND]??row?.[keys.USER];
      if(!peer||typeof peer!=='object')continue;
      const peerPlayerObjectId=String(peer[keys.PLAYER_OBJECT_ID]??''),friendship=String(row[keys.OBJECT_ID]??'');
      if(!peerPlayerObjectId||peerPlayerObjectId===account||!friendship)continue;
      safeRows.push({peerPlayerObjectId,name:safeName(peer[keys.USERNAME])});
    }
    const result=await Promise.all(safeRows.map(async row=>{try{return {...row,hash:await transport.hashPlayerId(row.peerPlayerObjectId)};}catch{return null;}}));
    if(!live()||current!==generation)return;
    peers.clear();let changed=false;
    for(const row of result)if(row&&validHash(row.hash)){
      peers.set(row.hash,row.peerPlayerObjectId);changed=saveName(row.hash,row.name)||changed;
    }
    snapshotAt=Date.now();
    if(changed){await ready;persist();}
    if(live())onChanged?.();
  }
  const handle=server?.on?.('message',packet=>{if(packet?.[keys.TYPE]===keys.FRIENDSHIP_LIST)void readSnapshot(packet);});
  function cachedPeer(meta){
    if(!live()||!sameMeta(meta)||!fresh())return null;
    const id=peers.get(meta.peerHash);return id?{inviteId:meta.inviteId,peerPlayerObjectId:id,name:getName(meta.peerHash)}:null;
  }
  function waitPacket(guard,timeout){
    return new Promise((resolve,reject)=>{
      let listener=null,done=false;
      const finish=(error,packet)=>{if(done)return;done=true;clearTimeout(timer);listener?.remove();error?reject(error):resolve(packet);};
      const timer=setTimeout(()=>finish(Error('Не удалось обновить список друзей Бафии.')),timeout);
      listener=server.on('message',packet=>{if(packet?.[keys.TYPE]!==keys.FRIENDSHIP_LIST)return;if(!guard()){finish(Error('Экран изменился. Вернитесь в главное меню.'));return;}finish(null,packet);});
    });
  }
  async function refreshNames(){
    // The relay invitation is accepted independently. This optional lookup
    // only makes actual friend nicknames available, never holds up a match.
    const screen=app.screen;
    if(!live()||screen?.name!=='Dashboard'||loading||fresh())return;
    if(!app.user?.objectId||!app.user?.token||!server?.send||!server?.on)return;
    const guard=()=>live()&&app.screen===screen&&screen.name==='Dashboard';
    const auth={[keys.USER_OBJECT_ID]:app.user.objectId,[keys.TOKEN]:app.user.token};
    let subscribed=false;loading=true;
    try{
      if(!guard())return;
      const answer=waitPacket(guard,3500);answer.catch(()=>{});
      subscribed=true;server.send(keys.ADD_CLIENT_TO_FRIENDSHIP_LIST,auth);
      await readSnapshot(await answer);
    }catch{}finally{
      loading=false;
      if(subscribed&&guard())try{server.send(keys.ADD_CLIENT_TO_DASHBOARD,auth);}catch{}
    }
  }
  function dispose(){disposed=true;handle?.remove();peers.clear();names.clear();}
  return {getName,rememberProfile,cachedPeer,refreshNames,dispose};
}
