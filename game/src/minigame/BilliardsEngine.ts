export type BilliardsBall = {id:number;x:number;y:number;vx:number;vy:number;pocketed:boolean};
export type BilliardsState = {
  balls:BilliardsBall[];
  turn:0|1;
  scores:[number,number];
  moving:boolean;
  winner:null|0|1;
  message:string;
  accumulator:number;
  shotElapsed:number;
  shotPocketed:number;
  scratch:boolean;
};

/**
 * A deliberately small, local two-player pool variant.
 * Coordinates are in table units, angle is clockwise from horizontal right.
 * Ball 0 is the cue. Nine object balls; first to five points wins.
 */
export const BafiaPoolEngine = (() => {
  const width=360, height=620, radius=10;
  const pockets=[
    // The visible holes sit within the wooden surround, not on the felt.
    // captureR allows a ball centred just inside a rail to roll over the lip.
    {x:-4,y:-4,r:25,captureR:31},{x:width+4,y:-4,r:25,captureR:31},
    {x:-11,y:height/2,r:23,captureR:28},{x:width+11,y:height/2,r:23,captureR:28},
    {x:-4,y:height+4,r:25,captureR:31},{x:width+4,y:height+4,r:25,captureR:31}
  ];
  const fixedDt=1/240;
  const maxShotTime=18;
  const drag=62, stopSpeed=5;
  const wallRestitution=.84, ballRestitution=.96;
  const diameter=radius*2;
  const cueHome={x:width/2,y:height-125};

  function create():BilliardsState {
    const balls:BilliardsBall[]=[
      {id:0,...cueHome,vx:0,vy:0,pocketed:false}
    ];
    // Diamond rack: apex faces the cue ball at the bottom of the table.
    // Slight separation prevents initial overlaps and pseudo-collisions.
    const spacing=diameter+.6;
    const vertical=spacing*Math.sqrt(3)/2;
    let id=1;
    [1,2,3,2,1].forEach((count,row)=>{
      for(let i=0;i<count;i++)balls.push({
        id:id++,x:width/2+(i-(count-1)/2)*spacing,
        y:245-row*vertical,vx:0,vy:0,pocketed:false
      });
    });
    return {
      balls,turn:0,scores:[0,0],moving:false,winner:null,
      message:'Игрок 1 — разбой',accumulator:0,shotElapsed:0,shotPocketed:0,scratch:false
    };
  }

  function shoot(state:BilliardsState,angleRadians:number,power01:number):boolean {
    if(!state||state.moving||state.winner!==null||
        !Number.isFinite(angleRadians)||!Number.isFinite(power01)||power01<=0||power01>1)
      return false;
    const cue=state.balls.find(b=>b.id===0);
    if(!cue||cue.pocketed)return false;
    const speed=95+685*power01;
    cue.vx=Math.cos(angleRadians)*speed;
    cue.vy=Math.sin(angleRadians)*speed;
    state.moving=true;state.accumulator=0;state.shotElapsed=0;
    state.shotPocketed=0;state.scratch=false;
    state.message='Игрок '+(state.turn+1)+' — удар';
    return true;
  }

  function pocketedAt(x:number,y:number,margin=0):boolean {
    return pockets.some(p=>(x-p.x)**2+(y-p.y)**2<=(p.captureR+margin)**2);
  }

  function capture(state:BilliardsState,ball:BilliardsBall):boolean {
    if(ball.pocketed||!pocketedAt(ball.x,ball.y))return false;
    ball.pocketed=true;ball.vx=0;ball.vy=0;
    if(ball.id===0)state.scratch=true;
    else state.shotPocketed++;
    return true;
  }

  function bounce(ball:BilliardsBall) {
    if(ball.x<radius){ball.x=radius;if(ball.vx<0)ball.vx=-ball.vx*wallRestitution;}
    else if(ball.x>width-radius){ball.x=width-radius;if(ball.vx>0)ball.vx=-ball.vx*wallRestitution;}
    if(ball.y<radius){ball.y=radius;if(ball.vy<0)ball.vy=-ball.vy*wallRestitution;}
    else if(ball.y>height-radius){ball.y=height-radius;if(ball.vy>0)ball.vy=-ball.vy*wallRestitution;}
  }

  function collide(a:BilliardsBall,b:BilliardsBall) {
    const dx=b.x-a.x,dy=b.y-a.y;
    const d2=dx*dx+dy*dy;
    if(d2>=diameter*diameter)return;
    const distance=Math.sqrt(d2);
    // Exact overlap can occur after loading a saved/custom state.
    // Resolve it with a deterministic unit normal, never a division by zero.
    const nx=distance>1e-9?dx/distance:1;
    const ny=distance>1e-9?dy/distance:0;
    const correction=(diameter-distance+.0001)/2;
    a.x-=nx*correction;a.y-=ny*correction;
    b.x+=nx*correction;b.y+=ny*correction;
    const relative=(b.vx-a.vx)*nx+(b.vy-a.vy)*ny;
    if(relative>=0)return;
    const impulse=-(1+ballRestitution)*relative/2;
    a.vx-=impulse*nx;a.vy-=impulse*ny;
    b.vx+=impulse*nx;b.vy+=impulse*ny;
  }

  function respawn(state:BilliardsState) {
    const cue=state.balls.find(b=>b.id===0);
    if(!cue)return;
    const legal=(x:number,y:number)=>x>=radius&&x<=width-radius&&y>=radius&&y<=height-radius&&
      !pocketedAt(x,y,radius*.3)&&state.balls.every(b=>b.id===0||b.pocketed||(x-b.x)**2+(y-b.y)**2>=(diameter+.4)**2);
    let spot=legal(cueHome.x,cueHome.y)?cueHome:null;
    // Prefer the head string, then search the entire actual table on a
    // fine grid; with at most nine balls this always finds a free spot.
    const offsets=[0,22,-22,44,-44,66,-66,88,-88,110,-110,132,-132,154,-154];
    if(!spot)for(const oy of offsets){
      for(const ox of offsets)if(legal(cueHome.x+ox,cueHome.y+oy)){spot={x:cueHome.x+ox,y:cueHome.y+oy};break;}
      if(spot)break;
    }
    if(!spot)for(let y=radius;y<=height-radius&&!spot;y+=radius){
      for(let x=radius;x<=width-radius;x+=radius)if(legal(x,y)){spot={x,y};break;}
    }
    if(!spot)return; // Defensive: invalid external state, no unsafe placement.
    cue.x=spot.x;cue.y=spot.y;cue.vx=0;cue.vy=0;cue.pocketed=false;
  }

  function finishShot(state:BilliardsState) {
    const shooter=state.turn,other=(1-shooter) as 0|1;
    const awarded=state.scratch?other:shooter;
    state.scores[awarded]+=state.shotPocketed;
    state.balls.forEach(b=>{b.vx=0;b.vy=0;});
    if(state.scratch)respawn(state);
    state.moving=false;state.accumulator=0;
    const count=state.shotPocketed,scratch=state.scratch;
    state.shotPocketed=0;state.scratch=false;state.shotElapsed=0;
    const winner=state.scores[0]>=5?0:state.scores[1]>=5?1:null;
    if(winner!==null){
      state.winner=winner;state.turn=winner;
      state.message='Игрок '+(winner+1)+' победил!';
      return;
    }
    if(scratch||count===0)state.turn=other;
    state.message=scratch
      ? 'Фол: белый шар в лузе. Ход игрока '+(other+1)
      : count>0
        ? 'Забито: '+count+'. Игрок '+(shooter+1)+' продолжает'
        : 'Ход игрока '+(other+1);
  }

  function tick(state:BilliardsState) {
    state.shotElapsed+=fixedDt;
    for(const ball of state.balls){
      if(ball.pocketed)continue;
      ball.x+=ball.vx*fixedDt;ball.y+=ball.vy*fixedDt;
      if(!capture(state,ball))bounce(ball);
    }
    // Two deterministic contact passes keep dense break shots stable.
    for(let pass=0;pass<2;pass++){
      for(let i=0;i<state.balls.length;i++){
        const a=state.balls[i];if(a.pocketed)continue;
        for(let j=i+1;j<state.balls.length;j++){
          const b=state.balls[j];if(!b.pocketed)collide(a,b);
        }
      }
      for(const ball of state.balls)if(!ball.pocketed&&!capture(state,ball))bounce(ball);
    }
    let moving=false;
    for(const ball of state.balls){
      if(ball.pocketed)continue;
      const speed=Math.hypot(ball.vx,ball.vy);
      const remaining=Math.max(0,speed-drag*fixedDt);
      if(remaining<=stopSpeed){ball.vx=0;ball.vy=0;}
      else{
        const ratio=remaining/speed;
        ball.vx*=ratio;ball.vy*=ratio;moving=true;
      }
    }
    if(!moving||state.shotElapsed>=maxShotTime)finishShot(state);
  }

  function step(state:BilliardsState,dtSeconds:number):BilliardsState {
    if(!state||!state.moving||!Number.isFinite(dtSeconds)||dtSeconds<=0)return state;
    // Ignore unusually long inactive-tab frames rather than simulating an
    // unbounded backlog; ordinary frames subdivide into identical fixed ticks.
    state.accumulator+=Math.min(dtSeconds,.25);
    while(state.moving&&state.accumulator+1e-10>=fixedDt){
      state.accumulator=Math.max(0,state.accumulator-fixedDt);
      tick(state);
    }
    return state;
  }

  return {width,height,radius,pockets,create,shoot,step};
})();
