const BafiaDismissedResults = new WeakMap<object,Map<string,string>>();
function key(app,slot) {
  return 'bafia.minigame.dismissed.v1.'+String(app?.user?.playerObjectId??slot);
}
export function isBafiaResultDismissed(app,matchId,slot) {
  if(!matchId)return false;
  if(BafiaDismissedResults.get(app?.element)?.get(key(app,slot))===matchId)return true;
  try{
    return localStorage.getItem(key(app,slot))===matchId;
  }catch{return false;}
}
export function dismissBafiaResult(app,matchId,slot) {
  if(app?.element){
    const saved=BafiaDismissedResults.get(app.element)??new Map();
    saved.set(key(app,slot),matchId);BafiaDismissedResults.set(app.element,saved);
  }
  try{localStorage.setItem(key(app,slot),matchId);}catch{}
}
