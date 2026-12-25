export type DartsRing='miss'|'single'|'double'|'triple'|'outerBull'|'innerBull';
export type DartsScore={points:number;segment:number;multiplier:number;ring:DartsRing;label:string};
export type DartThrow=DartsScore&{x:number;y:number;player:0|1;bust:boolean};
export type DartsTurn={player:0|1;throws:DartThrow[];bust:boolean;points:number};
export type DartsState={
  scores:[number,number];
  turn:0|1;
  throwsLeft:number;
  turnStart:number;
  winner:null|0|1;
  lastThrow:DartThrow|null;
  turnThrows:DartThrow[];
  lastTurn:DartsTurn|null;
  history:DartThrow[];
  message:string;
};

/**
 * Deterministic, local two-player 101 darts.
 * Coordinates are normalized to the outside edge of the double ring.
 * x grows right and y grows down, so 20 is centered at (0,-1).
 * Three darts per turn; exact zero wins, no double-out.
 */
export const BafiaDartsEngine=(()=>{
  const wedges=[20,1,18,4,13,6,10,15,2,17,3,19,7,16,8,11,14,9,12,5];
  // Regulation-style radial dimensions in millimetres divided by the
  // 170 mm outside double radius. Wire boundaries use deterministic ties.
  const rings={
    innerBull:6.35/170,
    outerBull:15.9/170,
    tripleInner:99/170,
    tripleOuter:107/170,
    doubleInner:162/170,
    doubleOuter:1
  };
  const start=101,dartsPerTurn=3;
  const miss=():DartsScore=>({points:0,segment:0,multiplier:0,ring:'miss',label:'Мимо'});
  function score(x:number,y:number):DartsScore {
    if(!Number.isFinite(x)||!Number.isFinite(y))return miss();
    const r=Math.hypot(x,y);
    // Floating-point round trips of exact radial/wedge boundaries receive
    // a tiny tolerance only; a visually outside dart remains a real miss.
    const epsilon=1e-12;
    if(r>rings.doubleOuter+epsilon)return miss();
    if(r<=rings.innerBull+epsilon)
      return {points:50,segment:25,multiplier:2,ring:'innerBull',label:'50'};
    if(r<=rings.outerBull+epsilon)
      return {points:25,segment:25,multiplier:1,ring:'outerBull',label:'25'};
    const full=Math.PI*2,step=full/wedges.length;
    const angle=(Math.atan2(x,-y)+full)%full;
    // Each wedge is centered on its clockwise ordered number; a boundary
    // belongs to the next clockwise wedge. The first wedge straddles 0.
    const index=Math.floor((angle+step/2+epsilon)/step)%wedges.length;
    const segment=wedges[index];
    const multiplier=r>=rings.doubleInner-epsilon?2:
      r>=rings.tripleInner-epsilon&&r<=rings.tripleOuter+epsilon?3:1;
    const ring:DartsRing=multiplier===2?'double':multiplier===3?'triple':'single';
    return {points:segment*multiplier,segment,multiplier,ring,label:(multiplier===2?'D':multiplier===3?'T':'')+segment};
  }
  function create():DartsState{
    return {scores:[start,start],turn:0,throwsLeft:dartsPerTurn,turnStart:start,winner:null,
      lastThrow:null,turnThrows:[],lastTurn:null,history:[],message:'Игрок 1 — ваш ход'};
  }
  function recordTurn(state:DartsState,player:0|1,bust:boolean){
    state.lastTurn={
      player,throws:state.turnThrows.map(dart=>({...dart})),
      bust,points:bust?0:state.turnStart-state.scores[player]
    };
  }
  function pass(state:DartsState,bust:boolean) {
    const player=state.turn;
    recordTurn(state,player,bust);
    state.turn=(1-player) as 0|1;
    state.throwsLeft=dartsPerTurn;
    state.turnStart=state.scores[state.turn];
    state.turnThrows=[];
    state.message=bust?'Перебор! Ход игрока '+(state.turn+1):'Ход игрока '+(state.turn+1);
  }
  function throwDart(state:DartsState,x:number,y:number):boolean{
    // A finite dart outside the circular board counts as a miss. Coordinates
    // beyond this bounded aiming area are invalid input, not swallowed throws.
    if(!state||state.winner!==null||state.throwsLeft<=0||
      !Number.isFinite(x)||!Number.isFinite(y)||Math.abs(x)>2||Math.abs(y)>2)return false;
    const player=state.turn;
    const result=score(x,y);
    const remaining=state.scores[player]-result.points;
    const bust=remaining<0;
    const dart:DartThrow={...result,x,y,player,bust};
    state.lastThrow=dart;
    state.turnThrows.push(dart);
    state.history.push(dart);
    if(state.history.length>24)state.history.splice(0,state.history.length-24);
    state.throwsLeft--;
    if(bust){
      state.scores[player]=state.turnStart;
      pass(state,true);
      return true;
    }
    state.scores[player]=remaining;
    if(remaining===0){
      state.winner=player;
      recordTurn(state,player,false);
      state.message='Игрок '+(player+1)+' победил!';
      return true;
    }
    if(state.throwsLeft===0){
      pass(state,false);
      return true;
    }
    state.message=result.points>0?'Игрок '+(player+1)+' — '+result.points+' очков':'Мимо. Игрок '+(player+1)+' продолжает';
    return true;
  }
  return {wedges,rings,start,dartsPerTurn,create,score,throwDart};
})();
