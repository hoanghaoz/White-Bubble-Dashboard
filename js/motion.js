(() => {
  'use strict';
  const root=document.documentElement;
  const media=window.matchMedia('(prefers-reduced-motion: reduce)');
  const content=document.getElementById('page-content');
  const animations=new Set(),counters=new Map(),rippleNodes=new Set();
  let generation=0,pendingUpdate=null,pendingHost=null;
  const reduced=()=>media.matches||root.dataset.motion==='reduced';
  const supported=()=>typeof content?.animate==='function';
  const ease='cubic-bezier(.2,.8,.2,1)';

  function play(el,frames,options){
    const animation=el.animate(frames,{fill:'both',easing:ease,...options});
    animations.add(animation);
    const release=()=>{animations.delete(animation);};
    animation.finished.then(()=>{release();animation.cancel();},release);
    return animation;
  }
  function settleCounters(){for(const settle of counters.values())settle();}
  function stopAnimations(){
    for(const animation of [...animations])animation.cancel();animations.clear();
    settleCounters();
    for(const node of rippleNodes)node.remove();rippleNodes.clear();
    if(content)delete content.dataset.pageMoving;
  }
  function releaseHost(host){if(!host)return;host.style.pointerEvents='';host.removeAttribute('aria-busy');}
  function finish(){
    generation++;stopAnimations();
    const update=pendingUpdate,host=pendingHost;pendingUpdate=null;pendingHost=null;releaseHost(host);
    if(update)update();
  }
  function swap(host,update,{enter=false}={}){
    const version=++generation;
    stopAnimations();releaseHost(pendingHost);pendingUpdate=null;pendingHost=null;
    if(!enter||reduced()||document.hidden||!supported()){update();return;}
    pendingUpdate=update;pendingHost=host;
    host.dataset.pageMoving='true';host.style.pointerEvents='none';host.setAttribute('aria-busy','true');
    const exit=play(host,[{opacity:1,transform:'translateY(0)'},{opacity:0,transform:'translateY(-5px)'}],{duration:85});
    exit.finished.then(()=>{
      if(version!==generation)return;
      pendingUpdate=null;pendingHost=null;releaseHost(host);delete host.dataset.pageMoving;
      update();
    }).catch(()=>{});
  }

  function counterReels(el) {
    const existing = [...el.querySelectorAll('.fx-counter-reel')];
    if (existing.length) return existing;

    const text = el.firstChild;
    const value = text?.nodeValue ?? '';
    if (text?.nextSibling || !/\d/.test(value)) return [];

    const range = document.createRange();
    range.selectNodeContents(text);
    const lines = range.getClientRects();
    if (lines.length !== 1 || !lines[0].width) return [];

    const reels = [];
    const characters = Array.from(value, char => {
      if (!/\d/.test(char)) return document.createTextNode(char);

      const cell = document.createElement('span');
      cell.className = 'fx-counter-digit';
      const reel = document.createElement('span');
      reel.className = 'fx-counter-reel';
      reel.textContent = char;
      cell.append(reel);
      reels.push(reel);
      return cell;
    });

    const readable = document.createElement('span');
    readable.className = 'visually-hidden fx-counter-value';
    readable.append(text);
    const visible = document.createElement('span');
    visible.setAttribute('aria-hidden', 'true');
    visible.append(...characters);
    el.replaceChildren(readable, visible);
    return reels;
  }

  function rollNumber(el, delay) {
    if (counters.has(el)) return;
    const reels = counterReels(el);
    if (!reels.length) return;

    const trails = [];
    const settle = () => {
      if (counters.get(el) !== settle) return;
      for (const trail of trails) trail.remove();
      counters.delete(el);
    };
    counters.set(el, settle);
    const jobs = reels.map((reel, index) => {
      // The final glyph stays in flow. Only the offscreen rows are removed at rest.
      const steps = Number(reel.textContent) || 10;
      const trail = document.createElement('span');
      trail.className = 'fx-counter-trail';
      trail.setAttribute('aria-hidden', 'true');
      for (let i = 0; i < steps; i++) {
        const row = document.createElement('span');
        row.dataset.digit = String(i);
        trail.append(row);
      }
      reel.append(trail);
      trails.push(trail);

      const stagger = Math.min(index, 7) * 16;
      return play(reel, [
        { transform: `translate3d(0, ${100 * steps}%, 0)` },
        { transform: 'translate3d(0, 0%, 0)' },
      ], {
        duration: 560 - stagger,
        delay: delay + stagger,
        easing: 'cubic-bezier(.23, .72, .28, 1)',
      }).finished;
    });
    Promise.allSettled(jobs).then(settle);
  }

  function drawCharts(host,delay){
    const lineDuration=720;
    for(const svg of host.querySelectorAll('.glass-sales-plot')){
      for(const path of svg.querySelectorAll('.sales-line')){
        const length=path.getTotalLength();
        if(length>0)play(path,[{strokeDasharray:`${length} ${length}`,strokeDashoffset:length},{strokeDasharray:`${length} ${length}`,strokeDashoffset:0}],{duration:lineDuration,delay});
      }
      const area=svg.querySelector('.sales-area');
      if(area)play(area,[{opacity:0},{opacity:1}],{duration:500,delay:delay+120});
    }
    const dots=[...host.querySelectorAll('.chart-dot')];
    const dotDuration=180;
    const dotStagger=Math.min(35,(lineDuration-dotDuration)/Math.max(1,dots.length-1));
    for(const [i,dot]of dots.entries())play(dot,[{opacity:0,transform:'translate(-50%,-50%) scale(.45)'},{opacity:1,transform:'translate(-50%,-50%) scale(1)'}],{duration:dotDuration,delay:delay+i*dotStagger});
    for(const [i,bar]of [...host.querySelectorAll('.progress > span')].entries()){
      bar.style.transformOrigin='left center';
      play(bar,[{transform:'scaleX(0)',opacity:.4},{transform:'scaleX(1)',opacity:1}],{duration:560,delay:delay+Math.min(i,5)*55});
    }
  }

  function animateDetails(host,{numbersAt=80,chartsAt=150,rowsAt=90}={}){
    if(!host||reduced()||document.hidden||!supported())return;
    for(const [i,row] of [...host.querySelectorAll('.data-table tbody > tr')].entries()){
      play(row,[{opacity:0,transform:'translateX(6px)'},{opacity:1,transform:'translateX(0)'}],
        {duration:240,delay:rowsAt+Math.min(i,7)*22});
    }
    const values=host.querySelectorAll('.metric > strong, .overview-dial > strong, .overview-stat dd > strong, .chart-summary > div > strong, .segment-stats > strong');
    for(const [i,value] of [...values].entries()){
      if(!value.querySelector('small'))rollNumber(value,numbersAt+Math.min(i,5)*32);
    }
    drawCharts(host,chartsAt);
  }

  function mount(host,{enter=false}={}){
    const cards=[...host.querySelectorAll('.glass-card')];
    if(!enter||reduced()||document.hidden||!supported())return;
    host.dataset.pageMoving='true';
    const arrival=play(host,[{opacity:0,transform:'translateY(8px)'},{opacity:1,transform:'translateY(0)'}],{duration:240});
    arrival.finished.then(()=>{delete host.dataset.pageMoving;}).catch(()=>{});
    const heading=host.querySelector('.page-head');
    if(heading)play(heading,[{opacity:0,transform:'translateY(6px)'},{opacity:1,transform:'translateY(0)'}],{duration:260});
    const topCards=cards.filter(card=>!card.parentElement?.closest('.glass-card'));
    for(const [i,card]of topCards.entries())play(card,[{opacity:0,transform:'translateY(13px) scale(.985)'},{opacity:1,transform:'translateY(0) scale(1)'}],{duration:350,delay:Math.min(i,7)*34});
    animateDetails(host);
  }

  function ripple(event){
    if(reduced()||event.button!==0||!supported())return;
    const button=event.target.closest('.btn,.icon-btn,.sub-menu-button,.account-action');
    if(!button||button.disabled||button.getAttribute('aria-disabled')==='true')return;
    const rect=button.getBoundingClientRect(),size=Math.max(rect.width,rect.height)*1.8;
    if(!size)return;
    const drop=document.createElement('span');drop.className='fx-ripple';drop.setAttribute('aria-hidden','true');
    Object.assign(drop.style,{width:`${size}px`,height:`${size}px`,left:`${event.clientX-rect.left-size/2}px`,top:`${event.clientY-rect.top-size/2}px`});
    button.append(drop);rippleNodes.add(drop);
    const animation=play(drop,[{transform:'scale(.08)',opacity:.6},{transform:'scale(1)',opacity:0}],{duration:480});
    animation.finished.finally(()=>{drop.remove();rippleNodes.delete(drop);}).catch(()=>{});
  }

  document.addEventListener('pointerdown',ripple,{passive:true});
  window.addEventListener('glass:preferences',()=>{if(reduced())finish();});
  media.addEventListener('change',()=>{if(reduced())finish();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)finish();});
  window.GlassMotion={mount,animateDetails,swap,finish,reduced,get activeAnimations(){return animations.size;}};
})();
