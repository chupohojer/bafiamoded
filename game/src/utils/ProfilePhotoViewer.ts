/** Read-only photo viewer, independent of the zoomed game window. */
export function openProfilePhotoViewer(
  avatar:HTMLImageElement,
  avatarIdentity:string,
  displayName:string,
  themeHost:HTMLElement,
  onClose:()=>void=()=>{}
):()=>void {
  const overlay=document.createElement('div');overlay.className='bafia-photo-overlay';
  overlay.setAttribute('role','dialog');overlay.setAttribute('aria-modal','true');overlay.setAttribute('aria-label','Фото профиля');
  Object.assign(overlay.style,{
    position:'fixed',left:'0',top:'0',right:'auto',bottom:'auto',zIndex:'2147483000',
    display:'flex',alignItems:'center',justifyContent:'center',padding:'12px',boxSizing:'border-box',
    background:'rgba(12,10,12,.84)',overflow:'hidden',overscrollBehavior:'contain',
    fontFamily:'-apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif'
  });
  // Copy only existing theme tokens: the overlay lives outside the zoomed App element.
  const theme=getComputedStyle(themeHost);
  for(const token of ['--bafia-header-gradient','--bafia-header-border','--bafia-header-tool']){
    const value=theme.getPropertyValue(token).trim();if(value)overlay.style.setProperty(token,value);
  }
  const panel=document.createElement('div');panel.className='bafia-photo-panel';
  Object.assign(panel.style,{
    width:'100%',maxWidth:'490px',maxHeight:'100%',display:'flex',flexDirection:'column',minWidth:'0',minHeight:'0',
    overflow:'hidden',boxSizing:'border-box',background:'#292529',border:'1px solid var(--bafia-header-border,#8b5358)',
    borderRadius:'14px',boxShadow:'0 12px 38px #0007'
  });

  const header=document.createElement('div');header.className='bafia-photo-header';
  Object.assign(header.style,{
    flex:'0 0 auto',display:'flex',alignItems:'center',justifyContent:'space-between',gap:'12px',
    padding:'9px 11px',boxSizing:'border-box',minHeight:'52px',
    background:'var(--bafia-header-gradient,linear-gradient(120deg,#633037,#3d2a31))',
    borderBottom:'1px solid var(--bafia-header-border,#87545b)',color:'#fff4ee'
  });
  const meta=document.createElement('div');Object.assign(meta.style,{minWidth:'0',flex:'1 1 0'});
  const label=document.createElement('div');label.textContent='Фото профиля';
  Object.assign(label.style,{fontSize:'15px',fontWeight:'750',lineHeight:'1.2',color:'#fff6f2'});
  const name=document.createElement('div');name.textContent=displayName;
  Object.assign(name.style,{fontSize:'12px',fontWeight:'500',lineHeight:'1.25',color:'#ead5d0',marginTop:'3px',whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'});
  meta.append(label,name);
  const closeBtn=document.createElement('button');closeBtn.className='bafia-photo-close';closeBtn.type='button';closeBtn.setAttribute('aria-label','Закрыть фото');
  closeBtn.innerHTML='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>';
  Object.assign(closeBtn.style,{
    display:'grid',placeItems:'center',flex:'0 0 40px',width:'40px',height:'40px',padding:'0',margin:'0',cursor:'pointer',
    border:'1px solid var(--bafia-header-border,#aa757b)',borderRadius:'9px',
    background:'var(--bafia-header-tool,#7d424b)',color:'#fff4ed',boxShadow:'none',touchAction:'manipulation'
  });
  header.append(meta,closeBtn);panel.append(header);

  const stage=document.createElement('div');stage.className='bafia-photo-stage';
  Object.assign(stage.style,{
    display:'flex',alignItems:'center',justifyContent:'center',position:'relative',minWidth:'0',minHeight:'0',
    boxSizing:'border-box',padding:'9px',overflow:'hidden',background:'#1c191d',flex:'0 0 auto'
  });
  const img=document.createElement('img');img.className='bafia-photo-full';img.alt='Фото профиля';img.dataset.bafiaAvatarId=avatarIdentity;
  img.dataset.bafiaAvatarPhoto=avatar.dataset.bafiaAvatarPhoto ?? '';
  Object.assign(img.style,{display:'block',width:'100%',height:'100%',maxWidth:'100%',maxHeight:'100%',objectFit:'contain',visibility:'hidden',userSelect:'none'});
  img.draggable=false;img.hidden=true;
  const status=document.createElement('span');status.className='bafia-photo-status';status.setAttribute('role','status');status.textContent='Загрузка фото…';
  Object.assign(status.style,{position:'absolute',fontSize:'14px',color:'#d4c8c6',textAlign:'center',padding:'8px',pointerEvents:'none'});
  stage.append(img,status);panel.append(stage);overlay.append(panel);
  let closed=false,layoutFrame=0;
  const vv=window.visualViewport;
  const zoomOf=(el:HTMLElement)=>{
    const v=String(getComputedStyle(el).zoom||'1').trim(),n=parseFloat(v);
    return Number.isFinite(n)&&n>0?(v.endsWith('%')?n/100:n):1;
  };
  const fit=()=>{
    if(closed||!overlay.isConnected)return;
    const width=Math.max(1,vv?.width||window.innerWidth),height=Math.max(1,vv?.height||window.innerHeight);
    let inverse=1/(zoomOf(document.documentElement)*zoomOf(document.body));
    Object.assign(overlay.style,{zoom:String(inverse),width:width+'px',height:height+'px',left:(vv?.offsetLeft||0)+'px',top:(vv?.offsetTop||0)+'px'});
    const actual=overlay.getBoundingClientRect();if(actual.width>0&&Math.abs(actual.width-width)>1){inverse*=width/actual.width;overlay.style.zoom=String(inverse);}
    const availableWidth=Math.max(80,panel.clientWidth-18);
    const availableHeight=Math.max(48,height-24-header.offsetHeight-20);
    const ratio=img.naturalWidth&&img.naturalHeight?img.naturalHeight/img.naturalWidth:1;
    const imageHeight=Math.max(48,Math.min(availableHeight,availableWidth*ratio));
    stage.style.height=String(imageHeight+18)+'px';
  };
  const schedule=()=>{if(layoutFrame)cancelAnimationFrame(layoutFrame);layoutFrame=requestAnimationFrame(()=>{layoutFrame=0;fit();});};
  const syncSource=()=>{
    if(closed)return;const source=avatar.src;
    if(source&&img.src!==source){status.textContent='Загрузка фото…';status.hidden=false;img.hidden=true;img.style.visibility='hidden';img.src=source;}
  };
  img.onload=()=>{if(closed)return;img.hidden=false;img.style.visibility='visible';status.hidden=true;schedule();};
  img.onerror=()=>{if(closed)return;img.hidden=true;img.style.visibility='hidden';status.textContent='Не удалось загрузить фото';status.hidden=false;schedule();};
  const observer=new MutationObserver(syncSource);observer.observe(avatar,{attributes:true,attributeFilter:['src']});
  const keydown=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();close();}};
  const close=()=>{
    if(closed)return;closed=true;
    if(layoutFrame)cancelAnimationFrame(layoutFrame);
    observer.disconnect();avatar.removeEventListener('load',syncSource);
    window.removeEventListener('keydown',keydown,true);window.removeEventListener('resize',schedule);
    vv?.removeEventListener('resize',schedule);vv?.removeEventListener('scroll',schedule);
    img.onload=null;img.onerror=null;overlay.remove();onClose();
  };
  closeBtn.onclick=close;overlay.onclick=e=>{if(e.target===overlay)close();};
  avatar.addEventListener('load',syncSource);
  window.addEventListener('keydown',keydown,true);window.addEventListener('resize',schedule);
  vv?.addEventListener('resize',schedule);vv?.addEventListener('scroll',schedule);
  document.body.appendChild(overlay);syncSource();fit();schedule();
  try{closeBtn.focus({preventScroll:true});}catch{}
  return close;
}
