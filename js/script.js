(() => {
  const tabs = [...document.querySelectorAll('[data-view][role="tab"]')];
  const workspace = document.getElementById('workspace');
  const status = document.getElementById('navigation-status');
  const dock = document.querySelector('.dock');
  const dockTabs = document.querySelector('.dock-tabs');
  const dockOutline = document.querySelector('.dock-outline');
  const desktopDockViewBox = dockOutline.getAttribute('viewBox');
  const contour = document.getElementById('dock-contour');
  const indicator = document.querySelector('.active-indicator');
  const mobileDock = window.matchMedia('(max-width: 650px)');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const motionReduced = () => reducedMotion.matches || document.documentElement.dataset.motion === 'reduced';
  const pageTitle = document.getElementById('page-title');
  const pageTitleText = document.getElementById('page-title-text');
  const pageTitleIcon = document.getElementById('page-title-icon');
  const submenuContent = document.querySelector('.sub-menu-content');
  const shell = document.querySelector('.dashboard-shell');
  const baseContour = document.getElementById('panel-base-contour');
  const liquidEdge = document.getElementById('panel-liquid-edge');
  const panelContour = document.getElementById('panel-contour');
  const panelEdge = document.getElementById('panel-edge');
  const globalSearch = document.getElementById('global-search');
  const searchSection = document.getElementById('panel-search-section');
  const searchFillContour = document.getElementById('panel-search-fill-contour');
  const searchRimContour = document.getElementById('panel-search-recess-contour');
  const panelInset = 1.5;
  const searchStripHeight = 68;
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const smoothstep = (min, max, value) => {
    const t = clamp((value - min) / (max - min), 0, 1);
    return t * t * (3 - 2 * t);
  };
  let selectedTab = tabs.find(tab => tab.getAttribute('aria-selected') === 'true') || tabs[0];
  let frame = 0;
  let lastTime = 0;
  let velocity = 0;
  let layout;
  let pullY = null;
  let pullStrength = 1;
  let notchProgress = 1;
  let hoverTab = null, hoverTarget = 0, hoverStrength = 0, hoverY = null, hoverTargetY = null;

  // Tab geometry stays in the unscaled dock's coordinate system.
  function centerOf(tab) {
    const horizontal = mobileDock.matches;
    let center = (horizontal ? tab.offsetWidth : tab.offsetHeight) / 2;
    for (let element = tab; element && element !== dock; element = element.offsetParent) {
      center += horizontal ? element.offsetLeft : element.offsetTop;
    }
    return center;
  }
  let position = centerOf(selectedTab);
  let target = position;
  let originPosition = position;
  let motionStart = null;
  let motionDuration = 0;

  function panelY(localY) {
    return clamp(layout.dockTop + localY * layout.scale,
      layout.radius + layout.notchDepth + layout.span + 4,
      layout.height - layout.radius - layout.span - 4);
  }

  function circleY() { return panelY(position); }

  function measureLayout() {
    const mobile = mobileDock.matches;
    const dockModeChanged = layout?.mobile !== mobile;
    const width = workspace.clientWidth;
    const height = workspace.clientHeight;
    const radius = parseFloat(getComputedStyle(workspace).borderTopLeftRadius);
    const panelRect = workspace.getBoundingClientRect();
    const dockRect = mobile ? panelRect : dock.getBoundingClientRect();
    const scale = !mobile && dock.offsetWidth ? dockRect.width / dock.offsetWidth : 0;
    const notchDepth = width < 300 ? 44 : 52;
    workspace.style.setProperty('--panel-step-depth', `${notchDepth}px`);
    const subRect = submenu.getBoundingClientRect();
    const subRadius = parseFloat(getComputedStyle(submenu).borderTopLeftRadius);
    const accountLeft = accountMenu.getBoundingClientRect().left - panelRect.left;
    const shoulder = mobile ? 20 : Math.min(28, Math.max(12, submenu.clientWidth * .14));
    const ledge = mobile ? Math.max(radius + shoulder * 2, accountLeft - 10) : subRect.right - panelRect.left + shoulder;
    const end = Math.min(ledge, width - radius - 12);
    layout = {
      width, height, radius, scale, end, mobile,
      bottomCap: mobile ? 0 : (dock.offsetHeight || 720) - 50.5,
      subTop: subRect.top - panelRect.top,
      subWidth: submenu.clientWidth,
      subHeight: submenu.clientHeight,
      subRadius,
      notchDepth,
      shoulder,
      dockTop: dockRect.top - panelRect.top,
      span: Math.min(64, Math.max(30, 36 * scale * 2.25), Math.max(12, (height - radius * 2 - notchDepth) / 2 - 6)),
      pullDepth: scale ? clamp(panelRect.left - (dockRect.left + 124 * scale) - 3, 0, 18) : 0,
    };
    if (!mobile) workspace.style.setProperty('--content-left', `${subRect.right - panelRect.left + 28}px`);
    const titleLeft = mobile ? 18 : subRect.left - panelRect.left + parseFloat(getComputedStyle(submenuContent).paddingLeft) + 13;
    const titleRight = mobile ? accountLeft - 10 : end - shoulder * 2 - 8;
    workspace.style.setProperty('--title-left', `${titleLeft}px`);
    workspace.style.setProperty('--title-width', `${Math.max(44, titleRight - titleLeft)}px`);
    if (globalSearch) {
      const available = Math.max(100, accountLeft - end - 24);
      layout.searchCenter = end + available / 2;
      layout.searchRoom = Math.min(400, Math.max(100, available - 44));
      workspace.style.setProperty('--search-center', `${layout.searchCenter}px`);
      workspace.style.setProperty('--search-room', `${layout.searchRoom}px`);
      if (searchSection) {
        const searchNotch = window.innerWidth > 1100 && available > 300;
        searchSection.hidden = !searchNotch;
        if (searchNotch) {
          const {searchCenter: center, searchRoom: room} = layout;
          const half = room / 2 + 10 + 48 + 2;
          const start = Math.max(Math.ceil(end + panelInset), Math.floor(center - half));
          const finish = Math.min(Math.floor(width - radius), Math.ceil(center + half));
          layout.searchStrip = {start, finish};
          searchSection.style.setProperty('--search-strip-left', `${start}px`);
          searchSection.style.setProperty('--search-strip-width', `${finish - start}px`);
          searchSection.style.setProperty('--search-strip-height', `${searchStripHeight}px`);
          searchSection.style.setProperty('--search-panel-width', `${width + 24}px`);
          searchSection.style.setProperty('--search-panel-height', `${height}px`);
          drawSearchRecess(globalSearch.getBoundingClientRect().width);
        } else {
          searchRimContour.removeAttribute('d');
          searchFillContour.removeAttribute('d');
        }
      }
    }
    drawFrame();
    if (mobile || dockModeChanged) {
      if (dockModeChanged) dockTabs.setAttribute('aria-orientation', mobile ? 'horizontal' : 'vertical');
      if (mobile) {
        layout.dockWidth = dock.clientWidth;
        layout.dockHeight = dock.clientHeight;
        layout.indicatorSize = indicator.offsetWidth;
        layout.indicatorY = parseFloat(getComputedStyle(dock).getPropertyValue('--mobile-dock-circle-y'));
        dockOutline.setAttribute('viewBox', `0 0 ${layout.dockWidth} ${layout.dockHeight}`);
      } else {
        dockOutline.setAttribute('viewBox', desktopDockViewBox);
      }
      target = centerOf(selectedTab);
      hoverTab = null;
      hoverTarget = 0;
      hoverTargetY = null;
      hoverY = panelY(target);
      settle();
      if (mobile) drawPanel();
      return;
    }
    if (pullY === null || motionReduced()) pullY = circleY();
    if (hoverTab) hoverTargetY = panelY(centerOf(hoverTab));
    if (hoverY === null) hoverY = circleY();
    paint();
    if (!motionReduced() && Math.abs(pullY - circleY()) > .15) startMotion();
  }

  // The outer contour changes only when layout changes.
  function drawFrame() {
    const {width, height, radius, end, notchDepth, shoulder, span} = layout;
    function outline(inset) {
      const r = Math.max(8, radius - inset);
      const right = width - inset;
      const bottom = height - inset;
      const x2 = end + inset * .4;
      const floor = notchDepth + inset;
      const first = `M${inset + r} ${floor} H${x2 - shoulder * 2}
        C${x2 - shoulder} ${floor} ${x2 - shoulder} ${inset} ${x2} ${inset}`;
      const last = `H${right - r} Q${right} ${inset} ${right} ${inset + r}
        V${bottom - r} Q${right} ${bottom} ${right - r} ${bottom}
        H${inset + r} Q${inset} ${bottom} ${inset} ${bottom - r}`;
      const corner = `Q${inset} ${floor} ${inset + r} ${floor}`;
      const strip = layout.searchStrip;
      // The top strip has its own clip and rim, so search can resize without redrawing this frame.
      const fillCut = strip ? `H${strip.start} V${searchStripHeight} H${strip.finish} V${inset}` : '';
      const rimCut = strip ? `H${strip.start} M${strip.finish} ${inset}` : '';
      return {
        base: `${first} ${fillCut} ${last} V${floor + r} ${corner} Z`,
        rim: `${first} ${rimCut} ${last} M${inset} ${floor + r} ${corner}`,
      };
    }
    const outer = outline(panelInset);
    baseContour.setAttribute('d', outer.base);
    panelContour.setAttribute('d', outer.rim);
    panelEdge.setAttribute('gradientTransform', `scale(${width} ${height})`);
    if (layout.mobile) return;
    const {subWidth: sw, subHeight: sh, subRadius: sr} = layout;
    layout.subSpan = Math.min(span, Math.max(8, (sh - sr * 2) / 2 - 4));
    submenuStaticEdge.setAttribute('d', `M1.5 ${sr} Q1.5 1.5 ${sr} 1.5
      H${sw - sr} Q${sw - 1.5} 1.5 ${sw - 1.5} ${sr}
      V${sh - sr} Q${sw - 1.5} ${sh - 1.5} ${sw - sr} ${sh - 1.5}
      H${sr} Q1.5 ${sh - 1.5} 1.5 ${sh - sr}`);
    submenuEdge.setAttribute('gradientTransform', `scale(${sw} ${sh})`);
  }

  function drawSearchRecess(width) {
    const {searchStrip, searchCenter: center} = layout;
    const {start, finish} = searchStrip;
    const left = center - width / 2 - 10;
    const right = center + width / 2 + 10;
    const shoulder = clamp(Math.min(left - start, finish - right) / 2, 0, 24);
    const floor = 62 + panelInset;
    const rim = `M${start} ${panelInset} H${left - 2 * shoulder}
      C${left - shoulder} ${panelInset} ${left - shoulder} ${floor} ${left} ${floor}
      H${right} C${right + shoulder} ${floor} ${right + shoulder} ${panelInset} ${right + 2 * shoulder} ${panelInset} H${finish}`;
    searchRimContour.setAttribute('d', rim);
    searchFillContour.setAttribute('d', `${rim} V${searchStripHeight} H${start} Z`);
  }

  function bendPath(x, y, above, below, depth) {
    const round = value => Math.round(value * 100) / 100;
    const tip = round(x - depth);
    return `V${round(y - above)}
      C${x} ${round(y - above * .58)} ${tip} ${round(y - above * .5)} ${tip} ${round(y)}
      C${tip} ${round(y + below * .5)} ${x} ${round(y + below * .58)} ${x} ${round(y + below)}`;
  }

  function edgePath(x, start, end, cy, span, depth, hy, hoverSpan, hoverDepth) {
    const selected = bendPath(x, cy, span, span, depth);
    const previewAbove = hy < cy;
    const above = Math.min(hoverSpan, hy - (previewAbove ? start : cy + span));
    const below = Math.min(hoverSpan, (previewAbove ? cy - span : end) - hy);
    // Taper the preview as it runs out of room beside the selected curve.
    const previewDepth = hoverDepth * smoothstep(0, hoverSpan / 2, Math.min(above, below));
    const preview = previewDepth >= .005 ? bendPath(x, hy, above, below, previewDepth) : '';
    return `M${x} ${start} ${previewAbove ? preview + selected : selected + preview} V${end}`;
  }

  function updatePath(element, path) {
    if (element.getAttribute('d') !== path) element.setAttribute('d', path);
  }

  function drawPanel() {
    if (!layout) return;
    const {height,radius,notchDepth,span} = layout;
    const cy=clamp(pullY,radius+notchDepth+span+4,height-radius-span-4);
    const hy=clamp(hoverY,radius+notchDepth+span+4,height-radius-span-4);
    const depth=layout.pullDepth*pullStrength, hoverDepth=layout.pullDepth*.38*hoverStrength;
    // Each left edge supplies both the stroke and the fill of its moving lobe.
    updatePath(liquidEdge,edgePath(panelInset,radius+notchDepth,height-radius,cy,span,depth,hy,span*.85,hoverDepth));
    if (layout.mobile) return;
    const {subSpan:ss,subRadius:sr,subHeight:sh,subTop}=layout;
    const sy=clamp(cy-subTop,sr+ss+4,sh-sr-ss-4), shy=clamp(hy-subTop,sr+ss+4,sh-sr-ss-4);
    updatePath(submenuLiquidEdge,edgePath(panelInset,sr,sh-sr,sy,ss,depth*.85,shy,ss*.85,hoverDepth*.85));
  }

  function makeContour(center) {
    const edge = 94;
    const notchRadius = 52;
    const circleX = edge + notchRadius - (edge + notchRadius - 88) * notchProgress;
    const filletRadius = 32;
    const filletX = edge - filletRadius;
    const distance = notchRadius + filletRadius;
    const shoulder = Math.sqrt(distance ** 2 - (filletX - circleX) ** 2);
    const tangentX = circleX + (filletX - circleX) * notchRadius / distance;
    const tangentY = shoulder * notchRadius / distance;
    const largeArc = tangentX >= circleX ? 1 : 0;
    const bottomCap = layout.bottomCap;
    return `M48.5 5 A45.5 45.5 0 0 1 94 50.5
      V${center - shoulder}
      A${filletRadius} ${filletRadius} 0 0 1 ${tangentX} ${center - tangentY}
      A${notchRadius} ${notchRadius} 0 ${largeArc} 0 ${tangentX} ${center + tangentY}
      A${filletRadius} ${filletRadius} 0 0 1 ${edge} ${center + shoulder}
      V${bottomCap} A45.5 45.5 0 0 1 3 ${bottomCap}
      V50.5 A45.5 45.5 0 0 1 48.5 5 Z`;
  }

  function makeMobileContour(center) {
    const {dockWidth, dockHeight, indicatorSize, indicatorY} = layout;
    const left = 1, top = 1, right = dockWidth - 1, bottom = dockHeight - 1;
    const cap = Math.min((bottom - top) / 2, (right - left) / 2);
    const leftCap = left + cap, rightCap = right - cap, capY = top + cap;
    const capArc = (x, y) => `A${cap} ${cap} 0 0 1 ${x} ${y}`;
    const capsule = `M${leftCap} ${top} H${rightCap} ${capArc(rightCap, bottom)}
      H${leftCap} ${capArc(leftCap, top)} Z`;
    if (notchProgress === 0) return capsule;

    const notchRadius = indicatorSize / 2 + 4;
    const circleY = top - notchRadius + (indicatorY - top + notchRadius) * notchProgress;
    const fillet = Math.min(13, cap / 2);
    const reach = notchRadius + fillet;
    const flatY = top + fillet;
    const span = Math.sqrt(Math.max(0, reach ** 2 - (flatY - circleY) ** 2));

    function shoulder(side) {
      const flatX = center + side * span;
      let x = flatX, y = top, filletX = flatX, filletY = flatY, edge = 'top';

      if (flatX < leftCap || flatX > rightCap) {
        edge = flatX < leftCap ? 'left' : 'right';
        const capX = edge === 'left' ? leftCap : rightCap;
        const innerRadius = cap - fillet;
        const dx = center - capX, dy = circleY - capY;
        const distance = Math.hypot(dx, dy);
        if (distance >= cap + notchRadius || distance <= Math.abs(reach - innerRadius)) return null;

        // A shoulder on an end cap is tangent to both the cap and the notch.
        const along = (innerRadius ** 2 - reach ** 2 + distance ** 2) / (2 * distance);
        const across = Math.sqrt(Math.max(0, innerRadius ** 2 - along ** 2)) * side;
        filletX = capX + (dx * along - dy * across) / distance;
        filletY = capY + (dy * along + dx * across) / distance;
        x = capX + (filletX - capX) * cap / innerRadius;
        y = capY + (filletY - capY) * cap / innerRadius;
      }

      return {
        edge, x, y,
        notchX: center + (filletX - center) * notchRadius / reach,
        notchY: circleY + (filletY - circleY) * notchRadius / reach,
      };
    }

    const start = shoulder(-1), end = shoulder(1);
    if (!start || !end) return capsule;
    let lead = capArc(start.x, start.y);
    if (start.edge === 'top') lead = `${capArc(leftCap, top)} H${start.x}`;
    if (start.edge === 'right') lead = `${capArc(leftCap, top)} H${rightCap} ${lead}`;
    let tail = capArc(rightCap, bottom);
    if (end.edge === 'top') tail = `H${rightCap} ${tail}`;
    if (end.edge === 'left') tail = `${capArc(leftCap, top)} H${rightCap} ${tail}`;
    return `M${leftCap} ${bottom} ${lead}
      A${fillet} ${fillet} 0 0 1 ${start.notchX} ${start.notchY}
      A${notchRadius} ${notchRadius} 0 0 0 ${end.notchX} ${end.notchY}
      A${fillet} ${fillet} 0 0 1 ${end.x} ${end.y}
      ${tail} H${leftCap} Z`;
  }

  function drawDock() {
    updatePath(contour, layout.mobile ? makeMobileContour(position) : makeContour(position));
  }

  function paint() {
    const {mobile, indicatorSize} = layout;
    drawDock();
    const stretch = !mobile && !motionReduced() ? Math.min(.16, Math.abs(velocity) / 9000) : 0;
    const transform = mobile ? `translate3d(${position - indicatorSize / 2}px, 0, 0)`
      : `translate3d(0, ${position - 36}px, 0) scale(${1 - stretch * .28}, ${1 + stretch})`;
    if (indicator.style.transform !== transform) indicator.style.transform = transform;
    if (!mobile) drawPanel();
  }

  function settle() {
    cancelAnimationFrame(frame);
    frame = 0;
    shell.classList.remove('is-animating');
    lastTime = 0;
    velocity = 0;
    pullStrength = 1;
    hoverStrength = hoverTarget;
    if (hoverTargetY !== null) hoverY = hoverTargetY;
    position = target;
    pullY = circleY();
    paint();
  }

  function animate(now) {
    const dt = lastTime ? Math.min((now - lastTime) / 1000, .05) : 1 / 60;
    lastTime = now;
    if (motionStart === null) motionStart = now;
    const elapsed = now - motionStart;
    const progress = motionDuration ? clamp(elapsed / motionDuration, 0, 1) : 1;
    const previous = position;
    position = originPosition + (target - originPosition) * (1 - (1 - progress) ** 3);
    velocity = (position - previous) / dt;

    if (layout.mobile) {
      if (progress === 1) settle();
      else {
        paint();
        frame = requestAnimationFrame(animate);
      }
      return;
    }

    const arrival = 1 - smoothstep(18, 110, Math.abs(target - position));
    const calm = 1 - smoothstep(80, 900, Math.abs(velocity));
    const attraction = arrival * calm;
    pullStrength += (attraction - pullStrength) * (1 - Math.exp(-dt * (attraction < pullStrength ? 30 : 24)));
    pullY += (circleY() - pullY) * (1 - Math.exp(-dt * 30));
    hoverStrength += (hoverTarget-hoverStrength)*(1-Math.exp(-dt*20));
    if (hoverTargetY !== null) hoverY += (hoverTargetY-hoverY)*(1-Math.exp(-dt*24));
    const hoverDone = Math.abs(hoverStrength-hoverTarget)<.003 && (!hoverTarget || Math.abs(hoverY-hoverTargetY)<.2);

    if (progress === 1 && hoverDone && ((Math.abs(circleY() - pullY) < .2 && pullStrength > .995)
      || elapsed >= motionDuration + 180)) {
      settle();
      return;
    }
    paint();
    frame = requestAnimationFrame(animate);
  }

  function startMotion() {
    if (!frame) {
      originPosition = position;
      motionStart = null;
      motionDuration = Math.min(360, 240 + Math.abs(target - position) * .25);
      lastTime = 0;
      shell.classList.add('is-animating');
      frame = requestAnimationFrame(animate);
    }
  }

  function moveTo(tab) {
    selectedTab = tab;
    target = centerOf(tab);
    originPosition = position;
    motionStart = null;
    motionDuration = Math.min(360, 240 + Math.abs(target - position) * .25);
    if (motionReduced()) settle();
    else if (Math.abs(target - position) > .01 || (!layout.mobile && (Math.abs(circleY() - pullY) > .2 || pullStrength < .995))) startMotion();
  }

  const iconNames = new Set([
    'archive', 'ban', 'bell', 'box', 'cart', 'chart', 'check', 'clock',
    'close', 'document', 'download', 'edit', 'expand', 'eye', 'grid', 'heart',
    'image', 'layers', 'left', 'list', 'mail', 'minus', 'plus', 'receipt',
    'refresh', 'return', 'right', 'search', 'settings', 'shield', 'star', 'tag',
    'trash', 'truck', 'upload', 'user', 'users', 'wallet',
  ]);
  const iconPath = name => 'images/icons/' + (iconNames.has(name) ? name : 'grid') + '.svg';
  const icon = name => '<img class="ui-icon" src="' + iconPath(name) + '" alt="">';

  function setPageHeading(title, imageSource) {
    const shortTitle = {'Roles & Permissions':'Permissions','Stock Movements':'Stock History','Purchase Orders':'Purchases','All Customers':'Customers','Team Members':'Team','Product Reports':'Products Report'}[title] || title;
    pageTitleText.textContent = shortTitle;
    pageTitle.title = title;
    pageTitleIcon.setAttribute('src', imageSource);
    const session = document.documentElement.dataset.session;
    if (!session || session === 'signed-in') document.title = `${title} · Daymark Supply`;
  }
  function updateTitle(tab) {
    const imageSource = tab.querySelector('.ui-icon').getAttribute('src');
    setPageHeading(tab.dataset.pageTitle || tab.getAttribute('aria-label'), imageSource);
  }

  const submenu = document.getElementById('sub-menu');
  const submenuItems = document.getElementById('sub-menu-items');
  const submenuToggle = document.getElementById('mobile-submenu-toggle');
  const submenuStaticEdge = document.getElementById('sub-menu-static-edge');
  const submenuLiquidEdge = document.getElementById('sub-menu-liquid-edge');
  const submenuEdge = document.getElementById('sub-menu-edge');
  const groups = {
    home: [['Dashboard','grid'],['Sales Reports','chart'],['Product Reports','box'],['Activity','clock']],
    sales: [['Orders','cart'],['Create Order','plus'],['Payments','wallet'],['Returns','return'],['Discounts','tag']],
    catalog: [['Products','box'],['Categories','grid'],['Inventory','layers'],['Stock Movements','clock'],['Suppliers','truck'],['Purchase Orders','receipt']],
    customers: [['All Customers','users'],['Segments','layers']],
    admin: [['Team Members','users'],['Roles & Permissions','shield'],['Invitations','mail'],['Notifications','bell'],['Settings','settings'],['Components','layers']],
  };
  const selectedChildren = new Map();
  let submenuPill=null,pillAnimation=null,pillY=0,pillHeight=46;
  function placeSubmenuPill(button,animated=false){
    if(!button||!submenuPill)return;
    const current=pillAnimation?.playState==='running'?getComputedStyle(submenuPill):null;
    const currentY=current?parseFloat(current.top):pillY,currentHeight=current?parseFloat(current.height):pillHeight;
    const y=button.offsetTop||0,height=button.offsetHeight||46,from=Number.isFinite(currentY)?currentY:pillY,fromHeight=Number.isFinite(currentHeight)?currentHeight:pillHeight;
    pillAnimation?.cancel();pillAnimation=null;
    submenuPill.style.top=`${y}px`;submenuPill.style.height=`${height}px`;pillY=y;pillHeight=height;
    if(!animated||motionReduced()||!submenuPill.animate||(Math.abs(y-from)<.5&&Math.abs(height-fromHeight)<.5))return;
    // Keep the trailing edge still until the leading edge covers the new item.
    const expandedTop=Math.min(from,y),expandedBottom=Math.max(from+fromHeight,y+height);
    const expandedHeight=expandedBottom-expandedTop;
    const needsExpansion=expandedTop<from-.5||expandedHeight>fromHeight+.5;
    const frames=needsExpansion?[
      {top:`${from}px`,height:`${fromHeight}px`,easing:'cubic-bezier(.22,.8,.2,1)'},
      {offset:.46,top:`${expandedTop}px`,height:`${expandedHeight}px`},
      {offset:.54,top:`${expandedTop}px`,height:`${expandedHeight}px`,easing:'cubic-bezier(.22,.8,.2,1)'},
      {top:`${y}px`,height:`${height}px`},
    ]:[{top:`${from}px`,height:`${fromHeight}px`},{top:`${y}px`,height:`${height}px`}];
    pillAnimation=submenuPill.animate(frames,{duration:needsExpansion?480:240,easing:needsExpansion?'linear':'cubic-bezier(.22,.8,.2,1)'});
  }


  function renderSubmenu(tab) {
    const entries = groups[tab.dataset.view];
    const active = selectedChildren.get(tab.dataset.view) || entries[0][0];
    workspace.dataset.subview = active;
    submenu.setAttribute('aria-label', `${tab.dataset.pageTitle} submenu`);
    pillAnimation?.cancel();
    const buttons=entries.map(([label, iconName]) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'sub-menu-button';
      button.innerHTML = `${icon(iconName)}<span></span>`;
      button.querySelector('span:last-child').textContent = label;
      if (label === active) button.setAttribute('aria-current', 'page');
      button.addEventListener('click', () => {
        selectedChildren.set(tab.dataset.view, label);
        for (const sibling of submenuItems.children) sibling.removeAttribute('aria-current');
        button.setAttribute('aria-current', 'page');
        workspace.dataset.subview = label;
        placeSubmenuPill(button, !mobileDock.matches);
        setMobileSubmenuOpen(false, true);
        setPageHeading(label, iconPath(iconName));
        workspace.dispatchEvent(new CustomEvent('viewchange', {
          bubbles: true, detail: {view: tab.dataset.view, subview: label},
        }));
      });
      return button;
    });
    submenuPill=document.createElement('span');submenuPill.className='submenu-active-pill';submenuPill.setAttribute('aria-hidden','true');
    submenuItems.classList.add('has-moving-pill');
    submenuItems.replaceChildren(submenuPill,...buttons);
    placeSubmenuPill(buttons.find(button=>button.getAttribute('aria-current')==='page'));
  }

  function selectTab(tab, moveFocus = false) {
    setMobileSubmenuOpen(false, submenu.contains(document.activeElement));
    hoverTab = null; hoverTarget = 0;
    for (const item of tabs) {
      const selected = item === tab;
      item.setAttribute('aria-selected', String(selected));
      item.tabIndex = selected ? 0 : -1;
    }
    renderSubmenu(tab);
    const activeEntry = groups[tab.dataset.view].find(([name]) => name === workspace.dataset.subview);
    setPageHeading(activeEntry[0], iconPath(activeEntry[1]));
    workspace.dataset.view = tab.dataset.view;
    workspace.setAttribute('aria-labelledby', pageTitle.id);
    status.textContent = `${tab.getAttribute('aria-label')} workspace selected.`;
    moveTo(tab);
    if (moveFocus) tab.focus();
    workspace.dispatchEvent(new CustomEvent('viewchange', {
      bubbles: true, detail: {view: tab.dataset.view, subview: workspace.dataset.subview},
    }));
  }

  const accountMenu = document.getElementById('account-menu');
  const accountToggle = document.getElementById('account-toggle');
  const accountDropdown = document.getElementById('account-dropdown');

  const mobileSubmenuOpen = () => submenu.hasAttribute('data-mobile-open');

  function setMobileSubmenuOpen(open, restoreFocus = false) {
    if (open === mobileSubmenuOpen()) return;
    submenuToggle.setAttribute('aria-expanded', String(open));
    if (restoreFocus) submenuToggle.focus({preventScroll: true});
    submenu.toggleAttribute('data-mobile-open', open);
    submenu.inert = mobileDock.matches && !open;
  }

  function syncSubmenuMode() {
    setMobileSubmenuOpen(false);
    submenu.inert = mobileDock.matches;
  }

  function dismissMobileSubmenu(event) {
    if (!submenu.contains(event.target) && !submenuToggle.contains(event.target)) setMobileSubmenuOpen(false);
  }

  submenuToggle.addEventListener('click', () => {
    const open = !mobileSubmenuOpen();
    if (open) {
      setAccountOpen(false);
      const currentPage = submenuItems.querySelector('[aria-current="page"]');
      if (currentPage) {
        placeSubmenuPill(currentPage);
        submenuContent.scrollTop = currentPage.offsetTop;
      }
    }
    setMobileSubmenuOpen(open);
  });
  workspace.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !mobileSubmenuOpen()) return;
    event.preventDefault();
    setMobileSubmenuOpen(false, true);
  });
  document.addEventListener('focusin', dismissMobileSubmenu);
  mobileDock.addEventListener('change', syncSubmenuMode);

  function setAccountOpen(open, restoreFocus = false) {
    accountDropdown.hidden = !open;
    accountToggle.setAttribute('aria-expanded', String(open));
    if (restoreFocus) accountToggle.focus();
  }
  accountToggle.addEventListener('click', () => setAccountOpen(accountDropdown.hidden));
  document.addEventListener('pointerdown', event => {
    if (!accountMenu.contains(event.target)) setAccountOpen(false);
    dismissMobileSubmenu(event);
  });
  accountMenu.addEventListener('focusout', event => {
    if (!accountMenu.contains(event.relatedTarget)) setAccountOpen(false);
  });
  accountMenu.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      setAccountOpen(false, true);
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const items = [...accountDropdown.querySelectorAll('[role="menuitem"]')];
    const index = items.indexOf(document.activeElement);
    setAccountOpen(true);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
      : event.key === 'ArrowDown' ? (index + 1) % items.length
      : (index < 0 ? items.length - 1 : (index - 1 + items.length) % items.length);
    items[next].focus();
  });
  document.getElementById('edit-profile').addEventListener('click', () => {
    setAccountOpen(false, true);
    workspace.dispatchEvent(new CustomEvent('account:editprofile'));
  });
  document.getElementById('log-out').addEventListener('click', () => {
    setAccountOpen(false);
    settle();
    workspace.dispatchEvent(new CustomEvent('account:logout', {bubbles: true}));
  });

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => selectTab(tab));
    tab.addEventListener('pointerenter', event => {
      if (layout.mobile || event.pointerType === 'touch' || tab === selectedTab) return;
      hoverTab = tab; hoverTarget = 1; hoverTargetY = panelY(centerOf(tab));
      const immediate = motionReduced();
      if (immediate || hoverStrength < .02) hoverY = hoverTargetY;
      if (immediate) { hoverStrength=1; paint(); } else startMotion();
    });
    tab.addEventListener('pointerleave', () => {
      if (hoverTab !== tab) return;
      hoverTab=null; hoverTarget=0;
      if (motionReduced()) { hoverStrength=0; paint(); } else startMotion();
    });
    tab.addEventListener('keydown', event => {
      let next = index;
      if (event.key === 'ArrowRight' || (!layout.mobile && event.key === 'ArrowDown')) next = (index + 1) % tabs.length;
      else if (event.key === 'ArrowLeft' || (!layout.mobile && event.key === 'ArrowUp')) next = (index - 1 + tabs.length) % tabs.length;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = tabs.length - 1;
      else return;
      event.preventDefault();
      selectTab(tabs[next], true);
    });
  });
  reducedMotion.addEventListener('change', () => {
    if (motionReduced()) { settle();pillAnimation?.cancel(); }
  });
  const layoutObserver = new ResizeObserver(measureLayout);
  layoutObserver.observe(workspace);
  layoutObserver.observe(accountMenu);
  if (globalSearch) new ResizeObserver(([entry]) => {
    if (layout?.searchStrip) drawSearchRecess(entry.contentRect.width);
  }).observe(globalSearch);
  window.addEventListener('resize', () => {
    measureLayout();
    moveTo(selectedTab);
  });
  window.addEventListener('glass:preferences', () => { if (motionReduced()) { settle();pillAnimation?.cancel(); } });
  window.GlassNavigation = {
    groups, icon,
    setDockNotch(progress) {
      const next = clamp(progress, 0, 1);
      if (next === notchProgress) return;
      notchProgress = next;
      if (next === 0) settle();
      else drawDock();
    },
    navigate(view, label) {
      const tab = tabs.find(t => t.dataset.view === view);
      const entry = groups[view]?.find(([name]) => name === label);
      if (!tab || !entry) return false;
      selectedChildren.set(view, label);
      selectTab(tab);
      setPageHeading(label, iconPath(entry[1]));
      return true;
    },
  };
  syncSubmenuMode();
  measureLayout();
  updateTitle(selectedTab);
  renderSubmenu(selectedTab);
})();
