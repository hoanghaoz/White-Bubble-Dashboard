(() => {
  'use strict';
  const Store=window.SalesStore,nav=window.GlassNavigation;
  const content=document.getElementById('page-content'),workspace=document.getElementById('workspace'),modal=document.getElementById('app-dialog'),toastStack=document.getElementById('toast-stack');
  const mediaModal=document.getElementById('media-dialog'),dialogSubmits=new WeakMap();
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=nav.icon;
  const slug=s=>s.toLowerCase().replace(/&/g,'and').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
  const routes=Object.entries(nav.groups).flatMap(([view,items])=>items.map(([label,i])=>({view,label,icon:i,hash:`#${view}/${slug(label)}`})));
  const chartsRoute={...routes.find(r=>r.view==='admin'&&r.label==='Components'),hash:'#admin/components/charts',charts:true};
  const editorDrafts=new Map();
  let pendingRoute=null;
  const blank=(pageSize=6)=>({search:'',status:'All',category:'All',segment:'All',role:'All',channel:'All',period:30,page:1,pageSize});
  let route={view:'home',label:'Dashboard'},ui=blank(),pendingFilters=null,renderedPage=null;
  let catalogView='grid',displayCurrency='USD';
  const catalogPageSizes={grid:12,list:6};
  const dateOptions={month:'short',day:'numeric',year:'numeric'};
  const dateFormat=new Intl.DateTimeFormat('en-US',dateOptions);
  const dateTimeFormat=new Intl.DateTimeFormat('en-US',{...dateOptions,hour:'numeric',minute:'2-digit'});
  const clockFormat=new Intl.DateTimeFormat('en-US',{hour:'numeric',minute:'2-digit'});
  const numberFormat=new Intl.NumberFormat('en-US');
  const date=(v,time=false)=>{
    if(!v)return '—';
    const d=new Date(/^\d{4}-\d{2}-\d{2}$/.test(v)?`${v}T12:00:00`:v);
    return Number.isFinite(d.getTime())?(time?dateTimeFormat:dateFormat).format(d):'—';
  };
  const currency=()=>displayCurrency;
  const amountFormats=new Map();
  function money(amount){
    const code=currency();
    if(!amountFormats.has(code))amountFormats.set(code,new Intl.NumberFormat('en-US',{style:'currency',currency:code,maximumFractionDigits:2}));
    return amountFormats.get(code).format(amount===0?0:amount/100);
  }
  const number=n=>numberFormat.format(n);
  const sum=(items,read)=>items.reduce((total,item)=>total+read(item),0);
  const countLabel=(n,singular,plural=singular+'s')=>`${number(n)} ${n===1?singular:plural}`;
  const percent=(n,base)=>base?Math.min(100,Math.max(0,n/base*100)):0;
  const unitsIn=order=>sum(order.items,line=>line.quantity);
  const byRecent=(a,b)=>Date.parse(b.date)-Date.parse(a.date)||String(b.number||'').localeCompare(String(a.number||''));
  const customer=(s,id)=>s.customers.find(c=>c.id===id)||{name:'Unknown customer',email:''};
  const product=(s,id)=>s.products.find(p=>p.id===id)||{name:'Unknown product',sku:'—',variant:''};
  const supplier=(s,id)=>s.suppliers.find(x=>x.id===id)||{name:'Unassigned supplier'};
  const option=(v,current,label=v)=>`<option value="${esc(v)}" ${String(v)===String(current)?'selected':''}>${esc(label)}</option>`;
  const statusDots=new Set(['Paid','Active','Completed','Received','Processing','Shipped','Ordered','Partial','Pending','Unpaid','Low stock','Out of stock','In stock','Cancelled','Suspended','Archived','Expired','Restocked','Write-off']);
  function badge(label){
    const color=({
      Paid:'green',Active:'green',Completed:'green',Received:'green',Processed:'green',Accepted:'green',
      Processing:'blue',Shipped:'blue',Ordered:'blue',Admin:'blue',Manager:'violet',Sales:'slate',Warehouse:'slate',
      Draft:'violet',Partial:'amber',Pending:'amber',Unpaid:'amber','Low stock':'amber','Out of stock':'rose',
      Cancelled:'rose',Suspended:'rose',Archived:'slate',Disabled:'slate',Expired:'rose',Credited:'violet',
      Refunded:'violet',Payment:'green',Refund:'rose','In stock':'green',Restocked:'green','Write-off':'amber',Overdue:'rose',
    })[label]||'slate';
    const text=esc(label);
    const dot=statusDots.has(label)?'<i class="status-dot" aria-hidden="true"></i>':'';
    return `<span class="badge ${color}" data-badge="${text}">${dot}${text}</span>`;
  }
  const btn=(action,label,i='',attrs='',kind='')=>`<button class="btn ${kind}" type="button" data-action="${action}" ${attrs}>${i?icon(i):''}${esc(label)}</button>`;
  const ib=(action,label,i,attrs='',kind='')=>`<button class="icon-btn ${kind}" type="button" data-action="${action}" title="${esc(label)}" aria-label="${esc(label)}" ${attrs}>${icon(i)}</button>`;
  const head=(title,description,actions='')=>`<header class="page-head"><div><h2>${esc(title)}</h2><p>${esc(description)}</p></div><div class="head-actions">${actions}</div></header>`;
  const empty=(title,desc,action='',i='box')=>`<div class="empty-state">${icon(i)}<h3>${esc(title)}</h3><p>${esc(desc)}</p>${action}</div>`;
  const search=(placeholder='Search records')=>`<label class="field search-field">${icon('search')}<input id="list-search" data-filter="search" value="${esc(ui.search)}" placeholder="${esc(placeholder)}" aria-label="Search records"></label>`;
  const filter=(key,label,values,current=ui[key])=>{
    const id=fieldId(`filter-${key}`);
    return `<div class="select-field"><label for="${id}">${label}:</label><select id="${id}" data-filter="${key}" aria-label="${label}">${values.map(v=>Array.isArray(v)?option(v[0],current,v[1]):option(v,current)).join('')}</select></div>`;
  };
  const period=()=>filter('period','Period',[['7','Last 7 days'],['30','Last 30 days'],['90','Last 90 days'],['all','All time']]);
  let fieldSerial=0;
  const fieldId=name=>`f-${name}-${++fieldSerial}`;
  const input=(label,name,value='',type='text',attrs='')=>{const id=fieldId(name);return `<div class="form-field"><label for="${id}">${label}</label><div class="control-wrap"><input id="${id}" name="${name}" value="${esc(value)}" type="${type}" ${attrs}></div></div>`;};
  const select=(label,name,values,current,attrs='')=>{const id=fieldId(name);return `<div class="form-field"><label for="${id}">${label}</label><div class="control-wrap"><select id="${id}" name="${name}" ${attrs}>${values.map(v=>Array.isArray(v)?option(v[0],current,v[1]):option(v,current)).join('')}</select></div></div>`;};
  const area=(label,name,value='')=>{const id=fieldId(name);return `<div class="form-field full"><label for="${id}">${label}</label><div class="control-wrap"><textarea id="${id}" name="${name}" maxlength="1000" rows="3">${esc(value)}</textarea></div></div>`;};
  const amountInput=(label,name,cents=0,attrs='')=>input(`${label} (${currency()})`,name,(cents/100).toFixed(2),'number',`min="0" step="0.01" required ${attrs}`);
  const formSection=(title,description,i,body,actions='')=>`<section class="form-sheet"><header class="form-section-head"><span class="form-section-icon">${icon(i)}</span><div><h3>${title}</h3>${description?`<p>${description}</p>`:''}</div>${actions}</header>${body}</section>`;
  const matches=(...values)=>values.join(' ').toLowerCase().includes(ui.search.toLowerCase());
  const activeOrders=s=>reportData(s).orders;
  const netSales=(s,orders)=>sum(orders,o=>o.total-Store.credits(s,o.id));
  const productCover=p=>Store.mediaImage(Store.productImageIds(p)[0]);
  const imageTag=(image,alt='')=>`<img src="${esc(image.src)}" alt="${esc(alt)}" width="${image.width}" height="${image.height}" loading="lazy" decoding="async">`;
  const initials=name=>String(name||'Guest').trim().split(/\s+/).slice(0,2).map(word=>word.charAt(0)).join('').toUpperCase();
  const accountPerson=s=>({
    id:'u10',name:s.settings.name,avatarId:s.settings.avatarId??s.users.find(u=>u.id==='u10')?.avatarId,
  });
  function avatar(x){
    const name=x.name||'Guest',key=Store.avatarImageId(x),image=Store.mediaImage(key);
    return `<span class="avatar ${['blue','violet','amber','rose','slate'][name.length%5]} ${image?'has-portrait':''}" aria-hidden="true">${image?imageTag(image):esc(initials(name))}</span>`;
  }
  const person=x=>`<div class="person">${avatar(x)}<div><div class="person-name">${esc(x.name)}</div><div class="person-email">${esc(x.email)}</div></div></div>`;
  function productPhoto(p,className='product-photo',alt=''){
    const image=productCover(p);
    return `<span class="${className}">${image?imageTag(image,alt):icon('box')}</span>`;
  }
  const productCell=p=>`<div class="person product-cell">${productPhoto(p,'product-photo product-thumb')}<div><div class="person-name">${esc(p.name)}</div><div class="person-email">${esc(p.sku)}${p.variant?' · '+esc(p.variant):''}</div></div></div>`;
  function toast(message,error=false){const el=document.createElement('div');el.className=`toast glass-popover${error?' error':''}`;el.setAttribute('role',error?'alert':'status');el.innerHTML=`${icon(error?'ban':'check')}<span>${esc(message)}</span>`;toastStack.append(el);setTimeout(()=>el.remove(),4500);}
  function download(name,text,type='text/plain'){const url=URL.createObjectURL(new Blob([text],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  const csv=rows=>rows.map(row=>row.map(v=>{let s=String(v??'');if(typeof v==='string'&&/^[=+@-]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';}).join(',')).join('\r\n');
  function dialog(title,body,submit=null,label='Save changes',danger=false,options={}){
    const target=options.target||modal,prefix=target===mediaModal?'media':'app';
    const titleId=`${prefix}-dialog-title`,formId=`${prefix}-form`;
    const focused=target.open?document.activeElement:null;
    const active=focused&&(window.GlassSelect?.source(focused)||focused);
    const previousTitle=target.querySelector(`#${titleId}`)?.textContent;
    const fieldName=title===previousTitle&&active?.matches('[data-form-change]')?active.name:'';
    dialogSubmits.set(target,submit);
    const mark=options.icon||(/product|stock|purchase/i.test(title)?'box':/customer|staff|teammate|role/i.test(title)?'users':/payment|return|order|discount/i.test(title)?'receipt':'edit');
    target.dataset.size=options.size||'standard';
    target.dataset.tone=danger?'danger':'neutral';
    target.innerHTML=`<form class="dialog-frame" id="${formId}">
      <header class="dialog-head"><span class="dialog-emblem" aria-hidden="true">${icon(danger?'ban':mark)}</span>
        <div class="dialog-heading"><h2 id="${titleId}" tabindex="-1" autofocus>${esc(title)}</h2>${options.subtitle?`<p>${esc(options.subtitle)}</p>`:''}</div>
        ${ib('close-dialog','Close dialog','close','','dialog-close')}
      </header>
      <div class="dialog-body">${body}</div>
      <footer class="dialog-footer">
        <p class="form-error" id="${formId}-error" role="alert"></p>
        <div class="dialog-actions">
          ${options.footerStatus||''}
          ${btn('close-dialog',submit?'Cancel':'Close')}
          ${options.actions||''}
          ${submit?`<button class="btn ${danger?'btn-danger':'btn-primary'}" type="submit">${icon('check')}${esc(label)}</button>`:''}
        </div>
      </footer>
    </form>`;
    target.setAttribute('aria-labelledby',titleId);
    if(!target.open)target.showModal();
    const field=fieldName?target.querySelector(`#${formId}`).elements.namedItem(fieldName):null;
    (field||target.querySelector(`#${titleId}`)).focus({preventScroll:true});
  }
  function confirm(title,message,fn,label='Confirm'){
    dialog(title,`<p class="dialog-message">${esc(message)}</p>`,()=>{fn();modal.close();render();},label,true,{size:'compact'});
  }
  for(const target of [modal,mediaModal])target.addEventListener('submit',e=>{
    e.preventDefault();
    try{dialogSubmits.get(target)?.(new FormData(e.target));}
    catch(err){target.querySelector('.form-error').textContent=err.message;}
  });
  function listFooter(total,label='records'){
    const pages=Math.max(1,Math.ceil(total/ui.pageSize));
    const start=(ui.page-1)*ui.pageSize+1;
    const end=Math.min(ui.page*ui.pageSize,total);
    const pageSizeId=fieldId('page-size');
    const pageButton=(action,title,mark,disabled)=>`<button class="btn btn-sm" type="button" data-action="${action}" aria-label="${title}" ${disabled?'disabled':''}>${icon(mark)}<span class="page-button-label">${title}</span></button>`;
    return `<footer class="table-footer">
      <span>Showing ${total?`${start}–${end}`:0} of ${number(total)} ${esc(label)}</span>
      <div class="pagination">
        <span class="pagination-size"><label for="${pageSizeId}">Rows</label> <select id="${pageSizeId}" data-filter="pageSize" aria-label="Rows per page">${[6,12,24].map(n=>option(n,ui.pageSize)).join('')}</select></span>
        ${pageButton('prev','Previous','left',ui.page===1)}
        <span class="page-count" aria-label="Page ${ui.page} of ${pages}">${ui.page} / ${pages}</span>
        ${pageButton('next','Next','right',ui.page===pages)}
      </div>
    </footer>`;
  }
  function pageItems(rows){
    ui.page=Math.min(Math.max(1,Math.ceil(rows.length/ui.pageSize)),Math.max(1,ui.page));
    return rows.slice((ui.page-1)*ui.pageSize,ui.page*ui.pageSize);
  }
  function table(headers,rows,label='Records',min=680,footer=true){
    const visible=footer?pageItems(rows):rows;
    const actionColumn=headers.at(-1)==='Actions'?' has-action-column':'';
    const body=visible.length?`<div class="table-scroll${footer?' paginated-scroll':''}" role="region" aria-label="${esc(label)} table" tabindex="0">
      <table class="data-table${actionColumn}" style="min-width:${min}px">
        <thead><tr>${headers.map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead>
        <tbody>${visible.join('')}</tbody>
      </table>
    </div>`:`${footer?'<div class="paginated-scroll">':''}${empty('No matching records','Try a different search or clear a filter.')}${footer?'</div>':''}`;
    return `<section class="glass-card table-shell${footer?' paginated-panel':''}" aria-label="${esc(label)}">${body}${footer?listFooter(rows.length):''}</section>`;
  }
  const metric=(label,value,note,i,tone='blue')=>`<article class="glass-card metric metric-${tone}">
    <div class="metric-label">${label}<span class="metric-icon">${icon(i)}</span></div>
    <strong>${value}</strong><small>${note}</small>
  </article>`;
  const metrics=(...cards)=>`<div class="metric-grid">${cards.join('')}</div>`;
  const channelInfo=[['Online','cart','ocean'],['In store','receipt','mint'],['Wholesale','truck','violet']];
  const shortDate=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric'});
  const calendarUnit=86400000;
  const dayIndex=value=>Date.parse(`${value}T00:00:00Z`)/calendarUnit;
  const dayFromIndex=value=>new Date(value*calendarUnit).toISOString().slice(0,10);
  function localDay(value){
    if(/^\d{4}-\d{2}-\d{2}$/.test(value))return value;
    const d=new Date(value);
    if(!Number.isFinite(d.getTime()))return '';
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  }
  function compactDay(value){return shortDate.format(new Date(`${value}T12:00:00`));}
  function rangeLabel(start,end){
    if(start===end)return date(end);
    return start.slice(0,4)===end.slice(0,4)?`${compactDay(start)} – ${date(end)}`:`${date(start)} – ${date(end)}`;
  }
  function reportData(s){
    const end=Store.day();
    const confirmed=s.orders.filter(Store.active)
      .map(o=>({o,day:localDay(o.date)})).filter(row=>/^\d{4}-\d{2}-\d{2}$/.test(row.day)&&Number.isFinite(dayIndex(row.day))&&row.day<=end);
    const initial=confirmed.reduce((least,row)=>row.day<least?row.day:least,end);
    const days=ui.period==='all'?null:Number(ui.period);
    const start=days?Store.day(1-days):initial;
    const rows=confirmed.filter(row=>row.day>=start);
    const orders=rows.map(row=>row.o);
    const gross=sum(orders,o=>o.total);
    const credits=sum(orders,o=>Store.credits(s,o.id));
    const priorOrders=days?confirmed.filter(row=>row.day>=Store.day(1-days*2)&&row.day<start).map(row=>row.o):[];
    return {rows,orders,gross,credits,net:gross-credits,prior:netSales(s,priorOrders),days,start,end};
  }
  function comparison(report){
    if(!report.days)return 'All confirmed orders';
    if(!report.prior)return 'No value in the previous period';
    const change=(report.net-report.prior)/report.prior*100;
    const sign=change>0?'+':change<0?'−':'';
    return `<span class="period-change ${change>=0?'positive':'negative'}">${sign}${Math.abs(change).toFixed(1)}%</span> vs prior period`;
  }
  function salesChart(s,report,showTotal=true){
    if(!report.orders.length){
      return `<div class="chart-empty">${icon('chart')}<strong>No confirmed orders in this period</strong><span>Choose a wider date range to see more activity.</span></div>`;
    }
    const first=dayIndex(report.start),last=dayIndex(report.end);
    const days=last-first+1;
    const step=days<=31?1:days<=180?7:Math.ceil(days/26);
    const buckets=Array.from({length:Math.ceil(days/step)},(_,i)=>{
      const start=dayFromIndex(first+i*step),end=dayFromIndex(Math.min(last,first+(i+1)*step-1));
      return {start,end,value:0,label:rangeLabel(start,end)};
    });
    for(const {o,day} of report.rows){
      buckets[Math.floor((dayIndex(day)-first)/step)].value+=o.total-Store.credits(s,o.id);
    }
    const peak=Math.max(100,...buckets.map(bucket=>bucket.value));
    const target=peak/3*1.07,magnitude=10**Math.floor(Math.log10(target));
    const tickStep=[1,1.5,2,2.5,3,4,5,6,7.5,10].find(n=>n*magnitude>=target)*magnitude;
    const max=tickStep*3,right=590,left=10;
    const points=buckets.map((bucket,i)=>({
      ...bucket,x:buckets.length===1?300:left+i*(right-left)/(buckets.length-1),
      y:188-bucket.value/max*176,
    }));
    const slopes=points.slice(1).map((p,i)=>(p.y-points[i].y)/(p.x-points[i].x));
    const tangents=points.map((p,i)=>{
      if(i===0)return slopes[0]||0;
      if(i===points.length-1)return slopes.at(-1)||0;
      const a=slopes[i-1],b=slopes[i];
      return a*b<=0?0:2*a*b/(a+b);
    });
    const n=x=>Math.round(x*100)/100;
    let path=`M${n(points[0].x)} ${n(points[0].y)}`;
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i],h=(b.x-a.x)/3;
      path+=`C${n(a.x+h)} ${n(a.y+tangents[i-1]*h)} ${n(b.x-h)} ${n(b.y-tangents[i]*h)} ${n(b.x)} ${n(b.y)}`;
    }
    const areaPath=`${path}L${points.at(-1).x} 188H${points[0].x}Z`;
    const ticks=[0,1,2,3].map(i=>({value:tickStep*i,y:188-i*176/3}));
    const tickFormat=new Intl.NumberFormat('en-US',{style:'currency',currency:currency(),notation:'compact',maximumFractionDigits:1});
    const xTicks=[...new Set(Array.from({length:5},(_,i)=>Math.round(i*(points.length-1)/4)))];
    return `<div class="sales-chart" data-sales-chart data-chart-points="${esc(JSON.stringify(points))}" tabindex="0" role="group" aria-label="Interactive net order value chart" aria-describedby="sales-chart-help">
      <div class="chart-summary"><div>${showTotal?`<strong>${money(report.net)}</strong>`:''}<span class="chart-total-label">${rangeLabel(report.start,report.end)}</span></div><span class="chart-series-label"><i aria-hidden="true"></i>${step===1?'Daily':step===7?'Weekly':`Every ${step} days`}</span></div>
      <div class="chart-plot-wrap"><div class="chart-y-axis" aria-hidden="true">${ticks.map(t=>`<span style="top:${t.y/2}%">${tickFormat.format(t.value/100)}</span>`).join('')}</div>
        <div class="chart-canvas" data-chart-canvas>
          <svg class="glass-sales-plot" viewBox="0 0 600 200" preserveAspectRatio="none" aria-hidden="true"><defs>
            <linearGradient id="sales-area-fill" x1="0" y1="0" x2="0" y2="1"><stop stop-color="var(--chart-main)" stop-opacity=".24"/><stop offset="1" stop-color="var(--chart-main)" stop-opacity=".02"/></linearGradient>
          </defs>${ticks.map(t=>`<line class="sales-gridline" x1="0" x2="600" y1="${n(t.y)}" y2="${n(t.y)}"/>`).join('')}
          <path d="${areaPath}" class="sales-area" fill="url(#sales-area-fill)" stroke="none"/>
          <path class="sales-line" d="${path}"/>
          <line class="chart-cursor" data-chart-guide x1="10" x2="10" y1="10" y2="188"/>
          </svg>${points.map(p=>`<span class="chart-dot" style="left:${p.x/6}%;top:${p.y/2}%" aria-hidden="true"></span>`).join('')}
          <span class="chart-active-dot" data-chart-active-dot aria-hidden="true"></span>
          <div class="sales-chart-tooltip" data-chart-tooltip role="tooltip" hidden><span data-chart-date></span><strong data-chart-value></strong></div>
        </div>
      </div>
      <div class="chart-x-axis" aria-hidden="true">${xTicks.map(i=>`<span style="left:${points[i].x/6}%">${compactDay(points[i].start)}</span>`).join('')}</div>
      <p class="visually-hidden" id="sales-chart-help">Use the arrow keys, Home or End to inspect dates. Escape dismisses the tooltip.</p>
      <span class="visually-hidden" data-chart-announcement role="status"></span>
      <ol class="visually-hidden">${points.map(p=>`<li>${p.label}: ${money(p.value)}</li>`).join('')}</ol>
    </div>`;
  }
  function channelBreakdown(s,orders,net){
    return `<div class="channel-breakdown">${channelInfo.map(([channel,i,tone])=>{
      const rows=orders.filter(o=>o.channel===channel),value=netSales(s,rows),share=percent(value,net);
      return `<article class="channel-row channel-${tone}">
        <div class="channel-heading"><span class="channel-icon">${icon(i)}</span><span class="channel-name">${channel}</span><strong class="channel-amount">${money(value)}</strong></div>
        <div class="progress channel-track" role="progressbar" aria-label="${channel} share of net order value" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${share.toFixed(1)}"><span style="width:${share}%"></span></div>
        <div class="channel-meta"><span>${countLabel(rows.length,'order')}</span><span>${share.toFixed(1)}%</span></div>
      </article>`;
    }).join('')}</div>`;
  }
  function sectionHeader(title,description='',actions=''){
    return `<header class="panel-heading"><div><h3>${esc(title)}</h3>${description?`<p>${esc(description)}</p>`:''}</div>${actions}</header>`;
  }
  function dashboard(s){
    const report=reportData(s);
    const queue=s.orders.filter(o=>o.status==='Processing');
    const low=s.products.filter(p=>p.status==='Active'&&p.stock<=p.reorder);
    const incoming=s.purchases.filter(p=>p.status==='Ordered');
    const open=s.orders.filter(o=>Store.balance(s,o)>0);
    const outstanding=sum(open,o=>Store.balance(s,o));
    const periodOpen=open.filter(o=>report.orders.includes(o));
    const recent=[...s.orders].sort(byRecent).slice(0,5);
    const work=[
      ['go-stock-alerts','Stock to replenish',`${countLabel(low.length,'SKU')} at or below reorder point`,'layers'],
      ['go-incoming','Incoming inventory',`${countLabel(incoming.length,'purchase order')} awaiting receipt`,'truck'],
      ['go-payments','Outstanding payments',`${money(outstanding)} across open orders`,'wallet'],
    ];
    const stats=[
      ['Confirmed orders',number(report.orders.length),`${countLabel(sum(report.orders,unitsIn),'unit')} sold in period`,'cart'],
      ['Buying customers',number(new Set(report.orders.map(o=>o.customerId)).size),'Distinct buyers in period','users'],
      ['Open balances',money(sum(periodOpen,o=>Store.balance(s,o))),`${countLabel(periodOpen.length,'open order')} in period`,'wallet'],
    ];
    return head('Sales overview',`${s.settings.workspace} · ${date(Store.day())}`,period()+btn('go-order','Create order','plus','','btn-primary'))
      +`<section class="overview-kpis" aria-label="Sales metrics">
        <div class="overview-total">
          <div class="overview-dial">
            <span>Net order value</span>
            <strong>${money(report.net)}</strong>
          </div>
          <p class="overview-comparison">${comparison(report)}</p>
        </div>
        <dl class="overview-stats">${stats.map(([label,value,note,mark])=>`
          <div class="overview-stat">
            <dt><span class="metric-icon">${icon(mark)}</span>${label}</dt>
            <dd><strong>${value}</strong><small>${note}</small></dd>
          </div>`).join('')}</dl>
      </section>`
      +`<div class="workspace-split overview-primary">
        <section class="glass-card workspace-card">${sectionHeader('Order value over time','Confirmed orders less return credits.',btn('go-charts','Data charts','chart','','btn-sm'))}${salesChart(s,report,false)}</section>
        <section class="glass-card dispatch-card">
          <img class="dispatch-image" src="images/daymark-studio.jpg" width="1200" height="614" alt="Canvas tote, blue bottle and parcels at a packing counter" decoding="async">
          <div class="dispatch-copy">
            <span class="section-tag">${icon('truck')} Fulfillment</span>
            <h3>${queue.length?`${countLabel(queue.length,'order')} to pack`:'All caught up'}</h3>
            <p>${queue.length?`${countLabel(sum(queue,unitsIn),'unit')} across your processing orders.`:'No orders are waiting to be packed.'}</p>
            ${btn('go-fulfillment','View fulfillment','','','btn-sm')}
          </div>
        </section>
      </div>
      <div class="workspace-split overview-secondary">
        <section class="workspace-card orders-preview">${sectionHeader('Recent orders','',btn('go-orders','View all','','','btn-sm'))}
          ${table(['Order','Customer','Total','Fulfillment','Payment'],recent.map(o=>orderRow(s,o,false)),'Recent orders',465,false)}
        </section>
        <section class="glass-card workspace-card">${sectionHeader('Sales channels','Share of net order value.')}${channelBreakdown(s,report.orders,report.net)}</section>
      </div>
      <section class="glass-card workspace-card queue-card">${sectionHeader('Needs attention')}
        <div class="queue-grid">${work.map(([action,label,description,i])=>`<button type="button" class="work-link" data-action="${action}"><span class="work-icon">${icon(i)}</span><span><strong>${label}</strong><small>${description}</small></span></button>`).join('')}</div>
      </section>`;
  }
  function orderRow(s,o,withAvatar=true){
    const personRecord=customer(s,o.customerId),credit=Store.credits(s,o.id);
    return `<tr>
      <td><button class="text-button order-reference" data-action="order-detail" data-id="${o.id}">${esc(o.number)}</button><small class="cell-sub">${date(o.date)}</small></td>
      <td><div class="record-ident">${withAvatar?avatar(personRecord):''}<div><strong>${esc(personRecord.name)}</strong><small class="cell-sub">${esc(o.channel)} · ${countLabel(unitsIn(o),'unit')}</small></div></div></td>
      <td class="nowrap mono"><strong>${money(o.total)}</strong>${credit?`<small class="cell-sub">${money(credit)} credited</small>`:''}</td>
      <td>${badge(o.status)}</td><td>${badge(Store.paymentStatus(s,o))}</td>
      ${withAvatar?`<td><div class="row-actions">${ib('order-detail','View '+o.number,'eye',`data-id="${o.id}"`)}${Store.balance(s,o)>0?ib('payment','Record payment for '+o.number,'wallet',`data-id="${o.id}"`):''}</div></td>`:''}
    </tr>`;
  }
  function orderList(s){
    return s.orders.filter(o=>matches(o.number,customer(s,o.customerId).name,customer(s,o.customerId).email,...o.items.flatMap(item=>[item.name,item.sku]))
      &&(ui.status==='All'||o.status===ui.status)&&(ui.channel==='All'||o.channel===ui.channel))
      .sort(byRecent);
  }
  function statusTabs(choices,label='Status'){
    return `<div class="view-tabs" role="group" aria-label="${esc(label)}">${choices.map(([value,name,count])=>
      `<button class="view-tab" type="button" data-action="status-filter" data-value="${esc(value)}" aria-pressed="${ui.status===value}">${esc(name)} <span>${number(count)}</span></button>`
    ).join('')}</div>`;
  }
  function ordersPage(s){
    const states=[['All','All orders'],['Processing','To fulfill'],['Shipped','Shipped'],['Completed','Completed'],['Draft','Drafts'],['Cancelled','Cancelled']];
    const tabs=states.map(([value,label])=>[value,label,value==='All'?s.orders.length:s.orders.filter(o=>o.status===value).length]);
    return head('Sales orders','Track fulfillment and payment across all sales channels.',
      btn('export-orders','Export CSV','download')+btn('go-order','Create order','plus','','btn-primary'))
      +statusTabs(tabs,'Order status')
      +`<div class="toolbar">${search('Search order, customer or SKU')}${filter('channel','Channel',['All','Online','In store','Wholesale'])}</div>`
      +table(['Order','Customer','Total','Fulfillment','Payment','Actions'],orderList(s).map(o=>orderRow(s,o)),'Sales orders',650);
  }
  function orderForm(s){
    const buyers=s.customers.filter(c=>c.status==='Active');
    const settings=s.settings;
    const contact=buyers[0]?customerPreview(buyers[0]):'';
    return head('Create a sales order','Select a customer and add products. Review the total before confirming.',
      '<button class="btn btn-sm" type="reset" form="order-form">Reset order</button>')
      +`<form id="order-form" class="order-form">
        <div class="order-layout">
          <div class="order-editor">
            ${formSection('Order details','','users',`<div class="form-grid">
              ${select('Customer','customerId',buyers.map(c=>[c.id,c.name]),buyers[0]?.id,'required')}
              ${select('Sales channel','channel',['Online','In store','Wholesale'],'Online')}
            </div><div class="selected-customer" data-order-customer>${contact}</div>`)}
            ${formSection('Order items','','box',`<div id="order-lines">${orderLine(s,0)}</div>`,btn('add-order-line','Add item','plus','','btn-sm'))}
            ${formSection('Adjustments','','tag',`<div class="form-grid">
              ${input('Discount code','discountCode','','text','placeholder="Enter code" maxlength="30"')}
              ${amountInput('Shipping','shipping',settings.shippingDefault,`data-shipping-default="${settings.shippingDefault}"`)}
              ${input('Tax rate (%)','taxRate',settings.taxRate,'number','min="0" max="100" step="0.01" required')}
              ${select('Order status','status',[['Processing','Confirm order'],['Draft','Save as draft']],'Processing')}
            </div><p class="summary-stock-note" data-stock-note>${icon('box')}<span>Confirming this order deducts stock.</span></p>`)}
            ${formSection('Order note','Optional · appears on the order summary.','document',area('Notes','notes'))}
          </div>
          <aside class="order-summary form-sheet" aria-label="Order summary">
            <header class="summary-heading"><span class="form-section-icon">${icon('receipt')}</span><h3>Order summary</h3><span class="summary-currency">${esc(currency())}</span></header>
            <div class="order-estimate" id="order-estimate" aria-live="polite" aria-atomic="true"></div>
            <p class="stock-warning" data-order-warning hidden></p>
            <p class="form-error" role="alert"></p>
            <button class="btn btn-primary order-submit" type="submit">${icon('check')}<span data-order-submit>Create order</span></button>
          </aside>
        </div>
      </form>`;
  }
  function customerPreview(c){
    return `${avatar(c)}<div><span>${esc(c.email)}</span><span>${esc(c.address||'')}</span></div>${badge(c.segment)}`;
  }
  function orderLine(s,n,purchase=false,line={}){
    const items=s.products.filter(p=>p.status==='Active'),qtyId=fieldId(`quantity-${n}`);
    const item=line.productId===undefined?items[0]:items.find(p=>p.id===line.productId);
    const products=[...(!item?[['','Choose a product']]:[]),...items.map(p=>[p.id,`${p.name} · ${p.sku}`])];
    const amounts=purchase
      ?input(`Unit cost (${currency()})`,`cost-${n}`,line.unitCost??decimal(item?.cost),'number','min="0" step="0.01" required data-line-cost')
      :`<div class="line-price"><small>Unit price</small><strong data-line-price>${money(item?.price||0)}</strong><small class="line-stock" data-line-stock>${item?.stock||0} available</small></div>
        <div class="line-total"><small>Amount</small><strong data-line-total>${money(item?.price||0)}</strong></div>`;
    return `<div class="order-line${purchase?' purchase-line':''}" data-line="${n}">
      <div class="order-product"><span class="line-product-icon" data-line-photo data-sku="${esc(item?.sku||'')}">${productPhoto(item||{})}</span>
        ${select('Product',`product-${n}`,products,item?.id||'','required data-line-product')}</div>
      <div class="form-field line-quantity"><label for="${qtyId}">Quantity</label><div class="quantity-control">
        ${btn('quantity-step','','minus','data-step="-1" aria-label="Decrease quantity"')}
        <input id="${qtyId}" name="quantity-${n}" value="${esc(line.quantity??1)}" type="number" min="1" max="100000" required data-line-qty>
        ${btn('quantity-step','','plus','data-step="1" aria-label="Increase quantity"')}
      </div></div>
      ${amounts}${ib('remove-line','Remove item','trash','','danger')}
    </div>`;
  }
  function paymentsPage(s){
    const list=s.payments.filter(p=>{
      const o=s.orders.find(row=>row.id===p.orderId);
      return matches(p.reference,o.number,customer(s,o.customerId).name,p.method)&&(ui.status==='All'||p.type===ui.status);
    }).sort(byRecent);
    const incoming=s.payments.filter(p=>p.type==='Payment'),refunds=s.payments.filter(p=>p.type==='Refund');
    const open=s.orders.filter(o=>Store.balance(s,o)>0).sort((a,b)=>Store.balance(s,b)-Store.balance(s,a));
    return head('Payments & refunds','Review collections, refund entries and unpaid order balances.',
      btn('export-payments','Export CSV','download')+btn('payment','Record payment','plus','','btn-primary'))
      +metrics(
        metric('Collected',money(sum(incoming,p=>p.amount)),countLabel(incoming.length,'payment'),'wallet','mint'),
        metric('Refunded',money(sum(refunds,p=>p.amount)),countLabel(refunds.length,'refund'),'return','violet'),
        metric('Outstanding',money(sum(open,o=>Store.balance(s,o))),countLabel(open.length,'open order'),'receipt','amber'),
      )
      +`<div class="toolbar">${search('Search reference, order or customer')}${filter('status','Type',['All','Payment','Refund'])}${btn('view-balances','View open balances','document','','btn-sm')}</div>`
      +table(['Reference','Order / customer','Type','Amount','Method','Recorded'],list.map(p=>{
        const o=s.orders.find(row=>row.id===p.orderId);
        return `<tr><td><strong class="mono">${esc(p.reference||'Manual entry')}</strong></td>
          <td><button class="text-button" data-action="order-detail" data-id="${o.id}">${esc(o.number)}</button><small class="cell-sub">${esc(customer(s,o.customerId).name)}</small></td>
          <td>${badge(p.type)}</td><td class="nowrap mono"><strong>${money(p.type==='Refund'?-p.amount:p.amount)}</strong></td>
          <td>${esc(p.method)}</td><td class="nowrap">${date(p.date,true)}</td></tr>`;
      }),'Payments',670);
  }
  function returnsPage(s){
    const list=s.returns.filter(r=>{
      const o=s.orders.find(row=>row.id===r.orderId);
      const disposition=r.restock?'Restocked':'Write-off';
      return matches(r.number,r.reason,o.number,customer(s,o.customerId).name)
        &&(ui.status==='All'||ui.status===disposition);
    }).sort(byRecent);
    const returnedUnits=sum(s.returns,unitsIn),restocked=sum(s.returns.filter(r=>r.restock),unitsIn);
    const refundRefs=new Set(s.returns.map(r=>r.number));
    const refunded=sum(s.payments.filter(p=>p.type==='Refund'&&refundRefs.has(p.reference)),p=>p.amount);
    return head('Returns & credits','Review returned products, issued credits and stock disposition.',btn('return','Process return','plus','','btn-primary'))
      +metrics(
        metric('Credits issued',money(sum(s.returns,r=>r.amount)),countLabel(s.returns.length,'return'),'receipt','violet'),
        metric('Units returned',number(returnedUnits),`${number(restocked)} returned to sellable stock`,'box'),
        metric('Payments refunded',money(refunded),'Refunds linked to return credits','return','mint'),
      )
      +`<div class="toolbar">${search('Search return, order or customer')}${filter('status','Disposition',['All','Restocked','Write-off'])}</div>`
      +table(['Return','Order / customer','Units','Credit','Disposition','Reason'],list.map(r=>{
        const o=s.orders.find(row=>row.id===r.orderId);
        return `<tr><td><strong>${esc(r.number)}</strong><small class="cell-sub">${date(r.date)}</small></td>
          <td><button class="text-button" data-action="order-detail" data-id="${o.id}">${esc(o.number)}</button><small class="cell-sub">${esc(customer(s,o.customerId).name)}</small></td>
          <td class="mono">${number(unitsIn(r))}</td><td class="nowrap mono"><strong>${money(r.amount)}</strong></td>
          <td>${badge(r.restock?'Restocked':'Write-off')}</td><td class="wrap-cell">${esc(r.reason)}</td></tr>`;
      }),'Returns',720);
  }
  function discountState(d,used){
    if(d.expires&&d.expires<Store.day())return 'Expired';
    if(d.status==='Disabled')return 'Disabled';
    return d.limit&&used>=d.limit?'Limit reached':'Active';
  }
  function discountsPage(s){
    const codes=s.discounts.map(d=>{
      const used=s.orders.filter(o=>Store.active(o)&&o.discountId===d.id).length;
      return {d,used,status:discountState(d,used)};
    });
    const list=codes.filter(({d,status})=>matches(d.code)&&(ui.status==='All'||ui.status===status));
    return head('Discounts','Manage codes and track redemptions on confirmed orders.',btn('discount','Create discount','plus','','btn-primary'))
      +metrics(
        metric('Active codes',number(codes.filter(row=>row.status==='Active').length),countLabel(codes.length,'code')+' in catalog','tag','mint'),
        metric('Redemptions',number(sum(codes,row=>row.used)),'Confirmed orders with a code','receipt'),
        metric('Discounts applied',money(sum(s.orders.filter(Store.active),o=>o.discount)),'From confirmed orders','wallet','violet'),
      )
      +`<div class="toolbar">${search('Search discount code')}${filter('status','Status',['All','Active','Limit reached','Disabled','Expired'])}</div>`
      +table(['Code','Offer','Minimum order','Redemptions','Expires','Status','Actions'],list.map(({d,used,status})=>{
        const share=percent(used,d.limit);
        return `<tr><td><span class="coupon-code">${icon('tag')}${esc(d.code)}</span></td>
          <td class="nowrap"><strong>${d.type==='Percent'?d.value+'%':money(d.value)} off</strong></td><td>${money(d.minimum)}</td>
          <td class="usage-cell"><span class="mono">${number(used)} / ${d.limit?number(d.limit):'Unlimited'}</span>
            ${d.limit?`<div class="progress" aria-hidden="true"><span style="width:${share}%"></span></div>`:''}</td>
          <td class="nowrap">${d.expires?date(d.expires):'No expiry'}</td><td>${badge(status)}</td>
          <td>${ib('discount','Edit discount '+d.code,'edit',`data-id="${d.id}"`)}</td></tr>`;
      }),'Discount codes',700);
  }

  const stockStatus=p=>p.stock===0?'Out of stock':p.stock<=p.reorder?'Low stock':'In stock';
  const categoryName=(s,p)=>s.categories.find(c=>c.id===p.categoryId)?.name||'Uncategorized';
  function productList(s){
    return s.products.filter(p=>matches(p.name,p.sku,p.variant,categoryName(s,p))
      &&(ui.status==='All'||p.status===ui.status)&&(ui.category==='All'||p.categoryId===ui.category));
  }
  function catalogCard(s,p){
    const status=p.status==='Archived'?'Archived':stockStatus(p);
    return `<article class="glass-card catalog-card">
      <button type="button" class="catalog-image-link" data-action="product-detail" data-id="${p.id}" aria-label="View ${esc(p.name)} (${esc(p.sku)})">
        ${productPhoto(p,'product-photo catalog-media')}
      </button>
      <div class="catalog-card-body">
        <div class="catalog-caption"><span>${esc(categoryName(s,p))}</span><span class="mono" title="${esc(p.sku)}">${esc(p.sku)}</span></div>
        <h3><button type="button" class="text-button" data-action="product-detail" data-id="${p.id}">${esc(p.name)}</button></h3>
        ${p.variant?`<p class="catalog-variant">${esc(p.variant)}</p>`:''}
        <div class="catalog-card-foot">
          <strong class="catalog-price">${money(p.price)}</strong>
          ${ib('product','Edit '+p.sku,'edit',`data-id="${p.id}"`,'catalog-edit')}
          <div class="catalog-stock">${badge(status)}<span>${number(p.stock)} on hand</span></div>
        </div>
      </div>
    </article>`;
  }
  function productsPage(s){
    const list=productList(s);
    const filtered=`<div class="toolbar">
      ${search('Search product or SKU')}
      ${filter('category','Category',[['All','All'],...s.categories.map(c=>[c.id,c.name])])}
      ${filter('status','Status',['All','Active','Archived'])}
      <div class="view-toggle" role="group" aria-label="Catalog layout">
        ${ib('catalog-view','Grid view','grid',`data-value="grid" aria-pressed="${catalogView==='grid'}"`)}
        ${ib('catalog-view','List view','list',`data-value="list" aria-pressed="${catalogView==='list'}"`)}
      </div>
    </div>`;
    let records;
    if(catalogView==='grid'){
      const visible=pageItems(list);
      records=`<section class="paginated-panel catalog-results" aria-label="Products">
        <div class="paginated-scroll" role="region" aria-label="Product cards" tabindex="0">${visible.length
          ?`<div class="catalog-grid">${visible.map(p=>catalogCard(s,p)).join('')}</div>`
          :`<section class="glass-card">${empty('No matching products','Search another SKU or clear the category and status filters.')}</section>`}</div>
        ${listFooter(list.length,'products')}</section>`;
    }else{
      records=table(['Product','Category','Price','On hand','Status','Actions'],list.map(p=>`<tr>
        <td>${productCell(p)}</td><td>${esc(categoryName(s,p))}</td><td class="nowrap mono"><strong>${money(p.price)}</strong></td>
        <td class="mono">${number(p.stock)}</td><td>${badge(p.status==='Archived'?'Archived':stockStatus(p))}</td>
        <td><div class="row-actions">${ib('product-detail','View '+p.sku,'eye',`data-id="${p.id}"`)}${ib('product','Edit product','edit',`data-id="${p.id}"`)}${ib('adjust','Adjust stock','layers',`data-id="${p.id}"`)}</div></td>
      </tr>`),'Products',650);
    }
    return `<div class="product-catalog">${head('Product catalog',`${countLabel(s.products.filter(p=>p.status==='Active').length,'active SKU')} across ${countLabel(s.categories.length,'category','categories')}.`,
      btn('export-products','Export CSV','download')
      +`<label class="btn" for="product-import">${icon('upload')}Import CSV</label><input id="product-import" type="file" accept=".csv" hidden>`
      +btn('product','Add product','plus','','btn-primary'))}${filtered}${records}</div>`;
  }
  const categoryProducts=(s,id)=>s.products.filter(p=>p.categoryId===id&&p.status==='Active');
  function categoryAutoImages(items){
    return [...new Set(items.map(p=>Store.productImageIds(p)[0]).filter(Boolean))].slice(0,Store.imageLimits.perCategory);
  }
  function categoriesPage(s){
    const cards=s.categories.map(c=>{
      const items=categoryProducts(s,c.id);
      const images=(c.mediaIds??categoryAutoImages(items)).map(Store.mediaImage).filter(Boolean);
      return `<article class="glass-card category-card">
        <button type="button" class="category-mosaic" data-action="open-category" data-id="${c.id}" aria-label="Browse ${esc(c.name)}">
          ${images.length?images.map(image=>`<span class="product-photo">${imageTag(image)}</span>`).join(''):`<span class="product-photo">${icon('grid')}</span>`}
        </button>
        <div class="category-body"><div class="panel-heading"><h3>${esc(c.name)}</h3><div class="row-actions">
          ${ib('category','Edit category','edit',`data-id="${c.id}"`)}
          ${!s.products.some(p=>p.categoryId===c.id)?ib('delete-category','Delete category','trash',`data-id="${c.id}"`,'danger'):''}
        </div></div>
        <p>${esc(c.description||'No description provided.')}</p>
        <div class="category-foot"><strong>${countLabel(items.length,'active SKU')}</strong><span>${countLabel(sum(items,p=>p.stock),'unit')} on hand</span></div>
        </div>
      </article>`;
    });
    return head('Product categories','Organize inventory by product family.',btn('category','New category','plus','','btn-primary'))
      +`<div class="collection-grid">${cards.join('')||empty('No categories','Create a category before adding products.',btn('category','New category','plus'))}</div>`;
  }
  function inventoryPage(s){
    const active=s.products.filter(p=>p.status==='Active');
    const list=active.filter(p=>matches(p.name,p.sku,p.variant,supplier(s,p.supplierId).name)
      &&(ui.status==='All'||stockStatus(p)===ui.status||(ui.status==='Needs restock'&&p.stock<=p.reorder)));
    list.sort((a,b)=>a.stock/(a.reorder||1)-b.stock/(b.reorder||1)||a.name.localeCompare(b.name));
    const low=active.filter(p=>p.stock<=p.reorder),out=active.filter(p=>p.stock===0);
    return head('Inventory','Track sellable units, reorder points and incoming stock.',
      btn('go-purchases','Purchase orders','truck')+btn('adjust','Adjust stock','plus','','btn-primary'))
      +metrics(
        metric('Units on hand',number(sum(active,p=>p.stock)),countLabel(active.length,'active SKU'),'box'),
        metric('Stock value',money(sum(active,p=>p.stock*p.cost)),'At recorded unit costs','wallet','mint'),
        metric('At reorder point',number(low.length),`${countLabel(out.length,'SKU')} out of stock`,'bell','amber'),
      )
      +`<div class="toolbar">${search('Search product, SKU or supplier')}${filter('status','Stock',['All','Needs restock','In stock','Low stock','Out of stock'])}</div>`
      +table(['Product','Availability','On hand','Reorder at','Unit cost','Incoming','Actions'],list.map(p=>{
        const incoming=sum(s.purchases.filter(po=>po.status==='Ordered'),po=>sum(po.items.filter(l=>l.productId===p.id),l=>l.quantity));
        return `<tr><td>${productCell(p)}</td><td>${badge(stockStatus(p))}</td><td class="mono"><strong>${number(p.stock)}</strong></td>
          <td class="mono">${number(p.reorder)}</td><td class="nowrap mono">${money(p.cost)}</td>
          <td>${incoming?countLabel(incoming,'unit'):'—'}</td><td>${ib('adjust','Adjust '+p.sku,'edit',`data-id="${p.id}"`)}</td></tr>`;
      }),'Inventory',660);
  }
  function referenceButton(s,value,label='View record',compact=false){
    const text=String(value);
    const orderNumber=text.match(/\bSO-\d+\b/)?.[0];
    const purchaseNumber=text.match(/\bPO-\d+\b/)?.[0];
    const returnNumber=text.match(/\bRT-\d+\b/)?.[0];
    const order=orderNumber&&s.orders.find(o=>o.number===orderNumber);
    const purchase=purchaseNumber&&s.purchases.find(p=>p.number===purchaseNumber);
    const credit=returnNumber&&s.returns.find(r=>r.number===returnNumber);
    const matchProduct=s.products.find(p=>p.sku===text.split(' · ')[0]);
    const target=order?['order-detail',order.id]:purchase?['purchase-detail',purchase.id]:credit?['return-reference',credit.number]:matchProduct?['product-detail',matchProduct.id]:null;
    if(!target)return compact?esc(value):'';
    const [action,id]=target;
    return compact?`<button type="button" class="text-button" data-action="${action}" data-id="${esc(id)}">${esc(value)}</button>`:btn(action,label,'',`data-id="${esc(id)}"`,'btn-sm');
  }
  function movementsPage(s){
    const list=s.movements.filter(m=>matches(product(s,m.productId).name,product(s,m.productId).sku,m.reference,m.note)
      &&(ui.status==='All'||m.type===ui.status)).sort(byRecent);
    return head('Stock movements','Reconcile every sale, receipt, return and manual change.',btn('export-movements','Export CSV','download'))
      +`<div class="toolbar">${search('Search product, SKU or reference')}${filter('status','Type',['All','Sale','Purchase','Return','Adjustment','Opening','Cancellation'])}</div>`
      +table(['Product','Movement','Change','Balance after','Reference','Recorded'],list.map(m=>`<tr>
          <td>${productCell(product(s,m.productId))}</td><td>${badge(m.type)}</td>
          <td><span class="stock-delta ${m.quantity>0?'positive':m.quantity<0?'negative':''}">${m.quantity>0?'+':''}${number(m.quantity)}</span></td><td class="mono">${number(m.balance)}</td>
          <td class="wrap-cell">${referenceButton(s,m.reference,'',true)}${m.note?`<small class="cell-sub">${esc(m.note)}</small>`:''}</td>
          <td class="nowrap">${date(m.date,true)}</td>
        </tr>`),'Stock movements',750);
  }
  function suppliersPage(s){
    const list=s.suppliers.filter(x=>matches(x.name,x.email,x.phone)&&(ui.status==='All'||x.status===ui.status));
    return head('Suppliers','Manage trade contacts, stock sources and lead times.',btn('supplier','Add supplier','plus','','btn-primary'))
      +`<div class="toolbar">${search('Search supplier or contact')}${filter('status','Status',['All','Active','Archived'])}</div>`
      +table(['Supplier','Contact','Lead time','Active SKUs','Open purchases','Status','Actions'],list.map(x=>{
        const items=s.products.filter(p=>p.supplierId===x.id&&p.status==='Active');
        const open=s.purchases.filter(p=>p.supplierId===x.id&&p.status==='Ordered');
        return `<tr><td><div class="record-ident"><span class="record-mark">${icon('truck')}</span><button class="text-button" data-action="supplier-detail" data-id="${x.id}">${esc(x.name)}</button></div></td>
          <td>${esc(x.email)}<small class="cell-sub">${esc(x.phone||'—')}</small></td><td class="nowrap">${countLabel(x.leadDays,'day')}</td>
          <td class="mono">${items.length}</td><td class="mono">${open.length}</td><td>${badge(x.status)}</td>
          <td>${ib('supplier','Edit supplier','edit',`data-id="${x.id}"`)}</td></tr>`;
      }),'Suppliers',715);
  }
  const isOverdue=p=>p.status==='Ordered'&&p.expected&&p.expected<Store.day();
  const purchaseValue=p=>sum(p.items,line=>line.quantity*line.unitCost);
  function purchasesPage(s){
    const list=s.purchases.filter(p=>matches(p.number,supplier(s,p.supplierId).name,...p.items.map(l=>product(s,l.productId).sku))
      &&(ui.status==='All'||p.status===ui.status||(ui.status==='Overdue'&&isOverdue(p)))).sort(byRecent);
    const ordered=s.purchases.filter(p=>p.status==='Ordered'),late=ordered.filter(isOverdue);
    return head('Purchase orders','Track replenishment from supplier order to stock receipt.',btn('purchase','New purchase','plus','','btn-primary'))
      +metrics(
        metric('Awaiting receipt',number(ordered.length),`${countLabel(sum(ordered,unitsIn),'unit')} on order`,'truck'),
        metric('Open purchase value',money(sum(ordered,purchaseValue)),'Ordered stock at unit cost','wallet','violet'),
        metric('Past expected date',number(late.length),`${countLabel(late.length,'purchase order')} to follow up`,'clock','amber'),
      )
      +`<div class="toolbar">${search('Search purchase, supplier or SKU')}${filter('status','Status',['All','Draft','Ordered','Overdue','Received','Cancelled'])}</div>`
      +table(['Purchase','Supplier','Units','Total cost','Expected','Status','Actions'],list.map(p=>`<tr>
        <td><button class="text-button" data-action="purchase-detail" data-id="${p.id}">${esc(p.number)}</button><small class="cell-sub">${date(p.date)}</small></td>
        <td>${esc(supplier(s,p.supplierId).name)}</td><td class="mono">${number(unitsIn(p))}</td><td class="nowrap mono"><strong>${money(purchaseValue(p))}</strong></td>
        <td class="nowrap">${date(p.expected)}${isOverdue(p)?`<small class="cell-sub">${badge('Overdue')}</small>`:''}</td>
        <td>${badge(p.status)}</td><td>${ib('purchase-detail','View purchase','eye',`data-id="${p.id}"`)}</td>
      </tr>`),'Purchase orders',660);
  }
  function customerStats(s,cid){
    const orders=s.orders.filter(o=>o.customerId===cid&&Store.active(o)).sort(byRecent);
    return {orders:orders.length,spent:netSales(s,orders),balance:sum(orders,o=>Store.balance(s,o)),latest:orders[0]?.date||''};
  }
  function customerList(s){
    return s.customers.filter(c=>matches(c.name,c.email,c.phone,c.address)
      &&(ui.segment==='All'||c.segment===ui.segment)&&(ui.status==='All'||c.status===ui.status));
  }
  function customersPage(s){
    const list=customerList(s),active=s.customers.filter(c=>c.status==='Active');
    const repeat=active.filter(c=>customerStats(s,c.id).orders>=2).length;
    const wholesale=active.filter(c=>c.segment==='Wholesale').length;
    return head('Customers','Find contacts, order history and open balances.',
      btn('export-customers','Export CSV','download')+btn('customer','Add customer','plus','','btn-primary'))
      +metrics(
        metric('Active customers',number(active.length),countLabel(active.filter(c=>c.segment==='VIP').length,'VIP customer'),'users','mint'),
        metric('Repeat buyers',number(repeat),'At least two confirmed orders','heart','violet'),
        metric('Wholesale accounts',number(wholesale),'Active trade customers','truck'),
      )
      +`<div class="toolbar">${search('Search name, email or city')}${filter('segment','Segment',['All','Retail','Wholesale','VIP'])}${filter('status','Status',['All','Active','Archived'])}</div>`
      +table(['Customer','Segment','Orders','Net order value','Last order','Status','Actions'],list.map(c=>{
        const status=c.status,stats=customerStats(s,c.id);
        return `<tr><td>${person(c)}</td><td>${badge(c.segment)}</td><td class="mono">${number(stats.orders)}</td>
          <td class="nowrap mono"><strong>${money(stats.spent)}</strong></td><td class="nowrap">${date(stats.latest)}</td>
          <td>${badge(status)}</td><td><div class="row-actions">${ib('customer-detail','View '+c.name,'eye',`data-id="${c.id}"`)}${ib('customer','Edit customer','edit',`data-id="${c.id}"`)}</div></td></tr>`;
      }),'Customers',745);
  }
  function segmentsPage(s){
    const allOrders=s.orders.filter(Store.active),total=netSales(s,allOrders);
    const group=[['Retail','Individual shoppers','user','blue'],['Wholesale','Trade accounts','truck','violet'],['VIP','Priority customer profiles','heart','mint']];
    return head('Customer segments','Compare buying activity across customer groups.')
      +`<div class="collection-grid segment-grid">${group.map(([segment,label,i,tone])=>{
        const members=s.customers.filter(c=>c.segment===segment),ids=new Set(members.map(c=>c.id));
        const orders=allOrders.filter(o=>ids.has(o.customerId));
        const activeMembers=members.filter(c=>c.status==='Active');
        const booked=netSales(s,orders),avg=orders.length?Math.round(booked/orders.length):0;
        const share=percent(booked,total);
        return `<article class="glass-card segment-card metric-${tone}">
          <div class="panel-heading"><div><h3>${segment}</h3><p>${label}</p></div><span class="metric-icon">${icon(i)}</span></div>
          <div class="segment-value"><strong>${money(booked)}</strong><span>Net order value</span></div>
          <div class="progress" role="progressbar" aria-label="${segment} share of net order value" aria-valuenow="${share.toFixed(1)}"><span style="width:${share}%"></span></div>
          <p class="segment-share">${share.toFixed(1)}% of all confirmed order value</p>
          <dl class="segment-detail"><div><dt>Active customers</dt><dd>${number(activeMembers.length)}</dd></div><div><dt>Orders</dt><dd>${number(orders.length)}</dd></div><div><dt>Avg. order</dt><dd>${money(avg)}</dd></div></dl>
          <div class="segment-footer"><div class="avatar-stack">${activeMembers.slice(0,4).map(avatar).join('')}</div>${btn('open-segment','View customers','',`data-segment="${segment}"`,'btn-sm')}</div>
        </article>`;
      }).join('')}</div>`;
  }
  function salesReport(s){
    const report=reportData(s);
    return head('Sales performance',rangeLabel(report.start,report.end),period()+btn('export-sales-report','Export CSV','download'))
      +metrics(
        metric('Gross order value',money(report.gross),'Before return credits','receipt'),
        metric('Return credits',money(report.credits),'Credits against these orders','return','amber'),
        metric('Net order value',money(report.net),comparison(report),'chart','violet'),
        metric('Average net order',money(report.orders.length?Math.round(report.net/report.orders.length):0),countLabel(report.orders.length,'confirmed order'),'cart','mint'),
      )
      +`<div class="workspace-split overview-split">
        <section class="glass-card workspace-card">${sectionHeader('Order value over time','Includes tax and shipping, less return credits.')}${salesChart(s,report)}</section>
        <section class="glass-card workspace-card">${sectionHeader('Channel mix','Share of net order value.')}${channelBreakdown(s,report.orders,report.net)}</section>
      </div>
      <section class="workspace-card">
        ${sectionHeader('Channel breakdown',rangeLabel(report.start,report.end))}
        ${table(['Channel','Orders','Units','Gross order value','Net order value','Outstanding'],channelInfo.map(([c,i])=>{
          const rows=report.orders.filter(o=>o.channel===c);
          return `<tr><td><span class="record-ident"><span class="record-mark">${icon(i)}</span><strong>${c}</strong></span></td>
            <td>${number(rows.length)}</td><td>${number(sum(rows,unitsIn))}</td><td class="nowrap mono">${money(sum(rows,o=>o.total))}</td>
            <td class="nowrap mono"><strong>${money(netSales(s,rows))}</strong></td><td class="nowrap mono">${money(sum(rows,o=>Store.balance(s,o)))}</td></tr>`;
        }),'Channel report',605,false)}
      </section>`;
  }
  function productReportRows(s,orders=activeOrders(s)){
    const map=new Map(s.products.map(p=>[p.id,{...p,sold:0,returned:0,revenue:0}]));
    for(const o of orders){
      const discountedSubtotal=o.subtotal-o.discount;
      let remaining=discountedSubtotal;
      for(const [i,line] of o.items.entries()){
        const row=map.get(line.productId);
        const value=i===o.items.length-1?remaining:(o.subtotal?Math.floor(discountedSubtotal*line.quantity*line.unitPrice/o.subtotal):0);
        remaining-=value;
        row.sold+=line.quantity;
        row.revenue+=value;
      }
      for(const r of s.returns.filter(r=>r.orderId===o.id))for(const line of r.items)map.get(line.productId).returned+=line.quantity;
    }
    return [...map.values()].sort((a,b)=>b.revenue-a.revenue||b.sold-a.sold||a.name.localeCompare(b.name));
  }
  function productReport(s){
    const report=reportData(s),all=productReportRows(s,report.orders),rows=all.filter(p=>matches(p.name,p.sku,p.variant));
    const leading=all.filter(p=>p.sold>0).slice(0,3);
    return head('Product performance',rangeLabel(report.start,report.end),period()+btn('export-product-report','Export CSV','download'))
      +metrics(
        metric('Item sales',money(sum(all,p=>p.revenue)),'After discounts, before return credits','chart','violet'),
        metric('Units sold',number(sum(all,p=>p.sold)),countLabel(all.filter(p=>p.sold>0).length,'SKU')+' sold','box'),
        metric('Units returned',number(sum(all,p=>p.returned)),'Against orders in the selected period','return','amber'),
      )
      +(leading.length?`<section class="glass-card workspace-card product-leaders">
        ${sectionHeader('Top products','Ranked by item sales in this period.')}
        <div class="leader-grid">${leading.map(p=>`<button type="button" class="leader-product" data-action="product-detail" data-id="${p.id}">
          ${productPhoto(p,'product-photo leader-photo')}
          <span><strong>${esc(p.name)}</strong><small>${countLabel(p.sold,'unit')} sold</small><b>${money(p.revenue)}</b></span>
        </button>`).join('')}</div>
      </section>`:'')
      +`<div class="toolbar">${search('Search product, variant or SKU')}</div>`
      +table(['Product','Units sold','Returned','Item sales','On hand'],rows.map(p=>`<tr>
        <td><button type="button" class="product-table-link" data-action="product-detail" data-id="${p.id}">${productCell(p)}</button></td>
        <td class="mono">${number(p.sold)}</td><td class="mono">${number(p.returned)}</td>
        <td class="nowrap mono"><strong>${money(p.revenue)}</strong></td><td class="mono">${number(p.stock)}</td>
      </tr>`),'Product performance',545);
  }
  const eventType={
    sale:['Order','cart'],payment:['Payment','wallet'],return:['Return','return'],catalog:['Catalog','box'],
    inventory:['Inventory','layers'],customer:['Customer','users'],system:['System','settings'],
  };
  const eventTypes=Object.entries(eventType).map(([key,[name]])=>[key,name]);
  const eventLabel=type=>Object.hasOwn(eventType,type)?eventType[type]:eventType.system;
  function dateGroup(value){
    const day=localDay(value);
    return day===Store.day()?'Today':day===Store.day(-1)?'Yesterday':date(value);
  }
  function activityPage(s){
    const rows=s.activity.filter(a=>matches(a.title,a.detail,eventLabel(a.type)[0])&&(ui.status==='All'||a.type===ui.status)).sort(byRecent);
    const visible=pageItems(rows);
    const timeline=visible.map((a,i)=>{
      const [kind,mark]=eventLabel(a.type);
      const time=new Date(a.date);
      return `${i===0||localDay(a.date)!==localDay(visible[i-1].date)?`<h3 class="date-label">${dateGroup(a.date)}</h3>`:''}
        <article class="event-row">
          <span class="record-mark event-${slug(kind)}">${icon(mark)}</span>
          <div class="event-text"><strong>${esc(a.title)}</strong><p>${esc(a.detail)}</p></div>
          <div class="event-meta"><span>${kind}</span><time datetime="${esc(a.date)}">${Number.isFinite(time.getTime())?clockFormat.format(time):'—'}</time></div>
          ${referenceButton(s,a.detail)}
        </article>`;
    }).join('');
    return head('Activity log','Review recorded actions in order of occurrence.')
      +`<div class="toolbar">${search('Search action or reference')}${filter('status','Type',['All',...eventTypes])}</div>
      <section class="glass-card activity-feed paginated-panel" aria-label="Activity log">
        <div class="paginated-scroll" role="region" aria-label="Activity events" tabindex="0">${timeline||empty('No matching activity','Try a different action, reference or filter.','','clock')}</div>
        ${listFooter(rows.length,'events')}</section>`;
  }
  const permissionName={
    'sales.read':'View sales and orders','sales.write':'Create and update orders','payments.write':'Record payments',
    'catalog.write':'Manage products','inventory.write':'Adjust stock and receive purchases','customers.write':'Manage customer records',
    'reports.read':'View sales reports','team.write':'Manage team access','settings.write':'Edit store settings',
  };
  function staffPage(s){
    const rows=s.users.filter(u=>matches(u.name,u.email)&&(ui.role==='All'||u.role===ui.role)&&(ui.status==='All'||u.status===ui.status));
    const active=s.users.filter(u=>u.status==='Active').length,pending=s.users.filter(u=>u.status==='Pending').length;
    return head('Store team','Manage team profiles and their roles.',btn('staff','Add staff member','plus','','btn-primary'))
      +metrics(metric('Team members',number(s.users.length),countLabel(active,'active profile'),'users'),
        metric('Pending profiles',number(pending),'Awaiting activation','mail','amber'),
        metric('Roles',number(s.roles.length),'Available access profiles','shield','violet'))
      +`<div class="toolbar">${search('Search team member or email')}${filter('role','Role',['All',...s.roles.map(r=>r.name)])}${filter('status','Status',['All','Active','Pending','Suspended'])}</div>`
      +table(['Team member','Role','Status','Joined','Last active','Actions'],rows.map(u=>`<tr>
        <td>${person(u)}</td><td>${badge(u.role)}</td><td>${badge(u.status)}</td><td class="nowrap">${date(u.joined)}</td>
        <td class="nowrap">${u.lastActive?date(u.lastActive,true):'Never'}</td><td>${ib('staff','Edit '+u.name,'edit',`data-id="${u.id}"`)}</td></tr>`),'Team members',685);
  }
  function rolesPage(s){
    return head('Roles & permissions','Configure access profiles in the template.',btn('role','Create role','plus','','btn-primary'))
      +`<div class="collection-grid role-grid">${s.roles.map(r=>{
        const members=s.users.filter(u=>u.role===r.name);
        const editable=!['Admin','Manager','Sales','Warehouse'].includes(r.name);
        return `<article class="glass-card workspace-card role-profile">
          <div class="panel-heading"><span class="record-mark">${icon('shield')}</span><div><h3>${esc(r.name)}</h3><p>${countLabel(members.length,'member')} · ${countLabel(r.permissions.length,'permission')}</p></div>
            <div class="row-actions">${ib('role','Edit '+r.name,'edit',`data-id="${r.id}"`)}${editable?ib('delete-role','Delete '+r.name,'trash',`data-id="${r.id}"`,'danger'):''}</div>
          </div>
          <p class="role-description">${esc(r.description||'Custom access profile.')}</p>
          <ul class="rights-list">${r.permissions.map(p=>`<li>${icon('check')}${permissionName[p]}</li>`).join('')||'<li>No permissions selected</li>'}</ul>
          ${members.length?`<div class="role-people"><span class="avatar-stack">${members.slice(0,5).map(avatar).join('')}</span><span>${countLabel(members.length,'assigned profile')}</span></div>`:''}
        </article>`;
      }).join('')}</div>`;
  }
  function invitationsPage(s){
    const pending=s.invitations.filter(i=>i.status==='Pending').length;
    const list=s.invitations.filter(i=>matches(i.email,i.role)&&(ui.status==='All'||i.status===ui.status))
      .sort((a,b)=>Date.parse(b.sent)-Date.parse(a.sent));
    return head('Team invitations',`${countLabel(pending,'pending invitation')}. Invitations are recorded locally.`,btn('invite','Invite teammate','plus','','btn-primary'))
      +`<div class="toolbar">${search('Search email or role')}${filter('status','Status',['All','Pending','Accepted'])}</div>`
      +table(['Email','Role','Status','Created','Actions'],list.map(i=>`<tr>
        <td><span class="record-ident"><span class="record-mark">${icon('mail')}</span><strong>${esc(i.email)}</strong></span></td>
        <td>${badge(i.role)}</td><td>${badge(i.status)}</td><td class="nowrap">${date(i.sent,true)}</td>
        <td>${i.status==='Pending'?btn('revoke-invite','Revoke','',`data-id="${i.id}"`,'btn-sm btn-danger'):'—'}</td></tr>`),'Team invitations',515);
  }
  function notificationsPage(s){
    const unread=s.notifications.filter(n=>!n.archived&&n.unread).length;
    const tabs=[['All','Inbox',s.notifications.filter(n=>!n.archived).length],['Unread','Unread',unread],['Archived','Archived',s.notifications.filter(n=>n.archived).length]];
    const notes=s.notifications.filter(n=>(ui.status==='Archived'?n.archived:!n.archived)&&(ui.status!=='Unread'||n.unread)).sort(byRecent);
    return head('Notifications',`${countLabel(unread,'unread update')} in your inbox.`,btn('read-all','Mark all read','check',unread?'':'disabled'))
      +statusTabs(tabs,'Notification inbox')
      +`<section class="glass-card activity-feed">${notes.map(n=>{
        const [kind,mark]=eventLabel(n.type);
        return `<article class="notice-row ${n.unread&&!n.archived?'is-unread':''}">
          <span class="record-mark event-${slug(kind)}">${icon(mark)}</span>
          <div class="notice-copy"><div class="notice-meta">${n.unread&&!n.archived?'<i aria-label="Unread" class="unread-indicator"></i>':''}<span>${kind}</span><time datetime="${esc(n.date)}">${dateGroup(n.date)}</time></div>
            <h3>${esc(n.title)}</h3><p>${esc(n.body)}</p>${referenceButton(s,n.body)}
          </div>
          <div class="row-actions">
            ${!n.archived?ib('notice-read',n.unread?'Mark as read':'Mark as unread',n.unread?'check':'mail',`data-id="${n.id}"`):''}
            ${ib('notice-archive',n.archived?'Restore to inbox':'Archive notification',n.archived?'refresh':'archive',`data-id="${n.id}"`)}
          </div>
        </article>`;
      }).join('')||empty(ui.status==='Unread'?'You’re caught up':'No notifications',ui.status==='Unread'?'There are no unread updates.':'New store updates will appear here.','','bell')}</section>`;
  }
  function settingsPage(s){
    const a=s.settings;
    const account=formSection('Store & account','The details behind your business.','users',`<div class="form-grid">
      ${input('Store name','workspace',a.workspace,'text','required maxlength="80"')}
      ${input('Your name','name',a.name,'text','required maxlength="60"')}
      ${input('Account email','email',a.email,'email','required')}
      ${area('Store address','address',a.address)}
    </div>${avatarField(accountPerson(s))}`);
    const defaults=formSection('Order defaults','A starting point for every new order.','receipt',`<div class="form-grid">
      ${select('Display currency','currency',['USD','EUR','GBP','VND'],a.currency)}
      ${input('Default tax rate (%)','taxRate',a.taxRate,'number','min="0" max="100" step="0.01" required')}
      ${amountInput('Default shipping','shippingDefault',a.shippingDefault)}
      ${area('Order summary note','invoiceNote',a.invoiceNote)}
    </div><p class="form-hint">Currency changes relabel demo values; they do not convert amounts. New orders snapshot prices, discounts and tax defaults.</p>`);
    const appearance=formSection('Appearance','Make the workspace feel right for you.','settings',
      select('Accent','accent',[['Iridescent','Theme default'],'Cyan','Violet'],a.accent)
      +[['compact','Compact tables','Use a denser table layout.'],['motion','Motion effects','Animate navigation, cards, counters and charts.']].map(([key,label,desc])=>`<div class="setting-row">
        <div><strong>${label}</strong><p>${desc}</p></div>
        <input class="switch" type="checkbox" name="${key}" aria-label="${label}" ${a[key]?'checked':''}></div>`).join(''));
    const localData=formSection('Local data','Backup and restore your workspace.','document',`
      <p class="small">${Store.persistent?'Your changes are saved in this browser.':'Storage is unavailable. This preview is running in memory.'} Export a backup to move demo data to another device.</p>
      ${s.sampleVersion!==2?'<p class="form-hint">This browser is using an earlier dataset. Export a backup before loading Daymark Supply.</p>':''}
      <div class="component-row">${btn('backup','Export backup','download')}
        <label class="btn" for="restore-backup">${icon('upload')}Restore backup</label><input type="file" id="restore-backup" accept=".json" hidden>
        ${btn('reset',s.sampleVersion===2?'Reset sample data':'Load Daymark sample','refresh','','btn-danger')}
      </div>`);
    return head('Store settings','Manage your store, order defaults and workspace preferences.')+`
      <form class="settings-form" id="settings-form">${account}${defaults}${appearance}
        <p class="form-error" role="alert"></p>
        <div class="form-actions settings-actions"><button class="btn btn-primary" type="submit">${icon('check')}Save settings</button></div>
      </form>${localData}`;
  }
  function componentsPage(){
    return head('Template components','Preview the controls used across catalog, orders and inventory.',btn('go-charts','Data charts','chart','','btn-primary'))
      +`<div class="preview-cards">
        <section class="glass-card workspace-card">
          ${sectionHeader('Actions','Primary, secondary and destructive actions.')}
          <div class="component-row">${btn('demo-toast','Save changes','check','','btn-primary')}${btn('demo-modal','Preview dialog','eye')}${btn('demo-remove','Remove item','trash','','btn-danger')}</div>
          ${sectionHeader('Order status')}
          <div class="component-row">${['Draft','Processing','Shipped','Completed','Cancelled'].map(badge).join('')}</div>
        </section>
        <section class="glass-card workspace-card">
          ${sectionHeader('Form controls','Inputs, selects and toggles with keyboard focus.')}
          <div class="form-grid">${input('Order reference','example','','text','placeholder="SO-1201"')}${select('Sales channel','example-choice',['Online','In store','Wholesale'],'Online')}</div>
          <label class="setting-row"><span>Record inventory movements</span><input class="switch" type="checkbox" checked></label>
        </section>
        <section class="glass-card workspace-card">
          ${sectionHeader('Receiving progress')}
          <div class="component-progress"><strong>34 of 50 units</strong><span>68% received</span></div>
          <div class="progress" role="progressbar" aria-label="Example receiving progress" aria-valuenow="68"><span style="width:68%"></span></div>
          ${sectionHeader('Feedback')}
          <div class="component-row">${btn('demo-toast','Success toast','check')}${btn('demo-error','Error toast','ban')}</div>
          ${sectionHeader('Loading state')}<div class="loading-preview" aria-label="Example loading placeholders"><span class="skeleton"></span><span class="skeleton"></span><span class="skeleton"></span></div>
        </section>
        <section class="glass-card workspace-card">
          ${sectionHeader('Empty state')}${empty('No orders found','Clear your filters or create an order to get started.',btn('go-order','Create an order','plus','','btn-primary'),'cart')}
        </section>
      </div>`;
  }

  const compactNumberFormat=new Intl.NumberFormat('en-US',{notation:'compact',maximumFractionDigits:1});
  const chartStatuses=[['Processing','amber'],['Shipped','blue'],['Completed','green']];
  function chartScale(peak){
    if(!peak)return 1;
    const quarter=peak/4,power=10**Math.floor(Math.log10(quarter));
    return [1,2,2.5,5,10].find(n=>n*power>=quarter)*power*4;
  }
  function chartValues(title,headers,rows){
    return `<details class="chart-values"><summary>View data<span class="visually-hidden"> for ${esc(title)}</span></summary>
      <div class="chart-values-scroll" tabindex="0" role="region" aria-label="${esc(title)} data"><table>
        <thead><tr>${headers.map(label=>`<th scope="col">${esc(label)}</th>`).join('')}</tr></thead>
        <tbody>${rows.map(([label,...values])=>`<tr><th scope="row">${esc(label)}</th>${values.map(value=>`<td>${esc(value)}</td>`).join('')}</tr>`).join('')}</tbody>
      </table></div></details>`;
  }
  function chartCard(type,title,description,figure,values=''){
    return `<section class="glass-card workspace-card chart-example" data-chart-type="${type}">
      <header class="panel-heading"><div><p class="chart-example-type">${type}</p><h3>${title}</h3><p>${description}</p></div></header>
      ${figure||'<p class="chart-example-empty">No data in this period.</p>'}${values}</section>`;
  }
  function chartAxis(max,format){
    return `<div class="chart-example-y" aria-hidden="true">${[max,max/2,0].map(value=>`<span>${esc(format(value))}</span>`).join('')}</div>`;
  }
  function chartLegend(entries){
    return `<ul class="chart-example-legend">${entries.map(([label,tone,value])=>`<li><i class="chart-ink-${tone}" aria-hidden="true"></i><span>${esc(label)}</span>${value?`<strong>${esc(value)}</strong>`:''}</li>`).join('')}</ul>`;
  }
  function chartColumns(entries,max,tone){
    return `<div class="chart-example-columns" aria-hidden="true" style="--chart-columns:${entries.length}">
      ${chartAxis(max,value=>compactNumberFormat.format(value))}
      <div class="chart-example-plot chart-column-plot">${entries.map(({label,value})=>`<div class="chart-example-column">
        <span class="chart-ink-${tone}" style="--bar-height:${percent(value,max)}%" title="${esc(label)}: ${number(value)}"></span></div>`).join('')}</div>
      <div class="chart-column-labels">${entries.map(({label})=>`<span title="${esc(label)}">${esc(label)}</span>`).join('')}</div>
    </div>`;
  }
  function categoryChart(s,orders){
    const categoryOf=new Map(s.products.map(p=>[p.id,p.categoryId]));
    const rows=new Map(s.categories.map(category=>[category.id,{label:category.name,value:0}]));
    for(const order of orders)for(const item of order.items)rows.get(categoryOf.get(item.productId)).value+=item.quantity;
    const all=[...rows.values()].filter(row=>row.value>0).sort((a,b)=>b.value-a.value||a.label.localeCompare(b.label));
    const visible=all.length<=5?all:[...all.slice(0,4),{label:'Other categories',value:sum(all.slice(4),row=>row.value)}];
    return chartCard('Columns','Units by category','Items in confirmed orders, before returns.',visible.length
      ?chartColumns(visible,chartScale(Math.max(...visible.map(row=>row.value))),'ocean'):'',
      all.length?chartValues('units by category',['Category','Units'],all.map(row=>[row.label,number(row.value)])):'');
  }
  function channelChart(orders,channels){
    let cursor=0;
    const slices=channels.filter(row=>row.count).map(row=>{
      const start=cursor;
      cursor+=row.count/orders.length*100;
      return `var(--chart-${row.tone}) ${start}% ${cursor}%`;
    });
    return chartCard('Donut','Order mix by channel','Share of confirmed orders by sales channel.',orders.length?`
      <div class="chart-donut-layout">
        <div class="chart-donut" style="--chart-slices:${slices.join(',')}" aria-hidden="true"><div><strong>${number(orders.length)}</strong><span>Orders</span></div></div>
        ${chartLegend(channels.map(row=>[row.label,row.tone,`${percent(row.count,orders.length).toFixed(1)}%`]))}
      </div>`:'',orders.length?chartValues('order mix by channel',['Channel','Orders','Share'],channels.map(row=>[row.label,number(row.count),`${percent(row.count,orders.length).toFixed(1)}%`])):'');
  }
  function fulfillmentChart(orders,channels){
    const maximum=Math.max(...channels.map(row=>row.count));
    return chartCard('Stacked bars','Fulfillment by channel','Compare order volumes and current fulfillment status.',orders.length?`
      ${chartLegend(chartStatuses)}
      <div class="chart-bars" aria-hidden="true">${channels.map(row=>`<div class="chart-bar-row">
        <div><span>${row.label}</span><strong>${number(row.count)}</strong></div>
        <div class="chart-bar-track">${chartStatuses.map(([status,tone],i)=>row.statuses[i]?`<span class="chart-ink-${tone}" style="width:${percent(row.statuses[i],maximum)}%" title="${status}: ${row.statuses[i]}"></span>`:'').join('')}</div>
      </div>`).join('')}</div>`:'',orders.length?chartValues('fulfillment by channel',['Channel',...chartStatuses.map(([label])=>label),'Total'],channels.map(row=>[row.label,...row.statuses.map(number),number(row.count)])):'');
  }
  function scatterChart(orders,channels){
    const points=[...orders].sort(byRecent).slice(0,120).map(order=>({...order,units:unitsIn(order)}));
    const xMax=Math.max(4,chartScale(Math.max(0,...points.map(point=>point.units))));
    const yMax=Math.max(100,chartScale(Math.max(0,...points.map(point=>point.total))));
    const tick=new Intl.NumberFormat('en-US',{style:'currency',currency:currency(),notation:'compact',maximumFractionDigits:1});
    const toneOf=new Map(channels.map(row=>[row.label,row.tone]));
    const summary=orders.length>points.length?'Gross value for the most recent 120 orders.':'Each point is one order, before return credits.';
    return chartCard('Scatter','Order size and value',summary,points.length?`
      ${chartLegend(channels.map(row=>[row.label,row.tone]))}
      <div class="chart-example-columns chart-scatter" aria-hidden="true">
        ${chartAxis(yMax,value=>tick.format(value/100))}
        <div class="chart-example-plot chart-scatter-plot">${points.map(point=>`<span class="chart-ink-${toneOf.get(point.channel)}" style="left:${percent(point.units,xMax)}%;bottom:${percent(point.total,yMax)}%" title="${esc(`${point.number} · ${countLabel(point.units,'unit')} · ${money(point.total)}`)}"></span>`).join('')}</div>
        <div class="chart-scatter-labels"><span>0</span><span>${number(xMax/2)}</span><span>${number(xMax)}</span></div><div class="chart-scatter-unit">Units per order</div>
      </div>`:'',points.length?chartValues('order size and value',['Order','Channel','Units','Gross value'],points.map(point=>[point.number,point.channel,number(point.units),money(point.total)])):'');
  }
  function activityHeatmap(report){
    const last=dayIndex(report.end),first=Math.max(dayIndex(report.start),last-41);
    const weekday=(first+3)%7, counts=new Map();
    for(const {day} of report.rows)counts.set(day,(counts.get(day)||0)+1);
    const days=Array.from({length:last-first+1},(_,i)=>{
      const day=dayFromIndex(first+i);
      return {day,count:counts.get(day)||0};
    });
    const max=Math.max(...days.map(day=>day.count));
    return chartCard('Heatmap','Order activity calendar',rangeLabel(days[0].day,days.at(-1).day),`
      <div class="chart-heatmap" aria-hidden="true">
        ${['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d=>`<span class="chart-heatmap-day">${d}</span>`).join('')}
        ${Array.from({length:weekday},()=>'<span></span>').join('')}${days.map(({day,count})=>`<span class="chart-heatmap-cell" data-level="${Math.ceil(percent(count,max)/25)}" title="${esc(`${date(day)} · ${countLabel(count,'order')}`)}"><span>${Number(day.slice(-2))}</span><strong>${number(count)}</strong></span>`).join('')}
      </div>${max?`<div class="chart-heatmap-key" aria-hidden="true"><span>0 orders</span>${[0,1,2,3,4].map(level=>`<i class="chart-heatmap-cell" data-level="${level}"></i>`).join('')}<span>${countLabel(max,'order')}</span></div>`:''}`,
      chartValues('order activity calendar',['Date','Orders'],days.map(row=>[date(row.day),number(row.count)])));
  }
  function histogramChart(orders){
    const peak=orders.reduce((highest,order)=>Math.max(highest,order.total),0);
    const width=Math.max(100,Math.ceil(chartScale(peak)/4/100)*100);
    const compactMoney=new Intl.NumberFormat('en-US',{style:'currency',currency:currency(),notation:'compact',maximumFractionDigits:1});
    const rows=Array.from({length:4},(_,i)=>({label:`${compactMoney.format(i*width/100)}–${compactMoney.format((i+1)*width/100)}`,value:0}));
    for(const order of orders)rows[Math.min(3,Math.floor(order.total/width))].value++;
    const max=chartScale(Math.max(...rows.map(row=>row.value)));
    const values=rows.map((row,i)=>[money(i*width),`${i===3?'Up to':'Below'} ${money((i+1)*width)}`,number(row.value)]);
    return chartCard('Histogram','Order value distribution','Counts by gross order value before return credits.',orders.length
      ?chartColumns(rows,max,'violet'):'',orders.length?chartValues('order value distribution',['From','Upper limit','Orders'],values):'');
  }
  function chartsPage(s){
    const report=reportData(s);
    const channels=channelInfo.map(([label,,tone])=>({label,tone,count:0,statuses:chartStatuses.map(()=>0)}));
    const channelByName=new Map(channels.map(row=>[row.label,row]));
    for(const order of report.orders){
      const channel=channelByName.get(order.channel);
      channel.count++;
      channel.statuses[chartStatuses.findIndex(([status])=>status===order.status)]++;
    }
    return head('Data charts',`Confirmed orders · ${rangeLabel(report.start,report.end)}`,btn('go-components','Components','layers')+period())
      +`<div class="chart-gallery">
        ${chartCard('Area / line','Net order value','Order totals less return credits over time.',salesChart(s,report))}
        ${categoryChart(s,report.orders)}${channelChart(report.orders,channels)}
        ${fulfillmentChart(report.orders,channels)}${scatterChart(report.orders,channels)}
        ${activityHeatmap(report)}${histogramChart(report.orders)}
      </div>`;
  }

  const detailFacts=entries=>`<dl class="detail-facts">${entries.map(([label,value])=>`<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>`;
  function detailAmounts(entries){
    return `<dl class="detail-amounts">${entries.map(([label,value])=>`<div><dt>${esc(label)}</dt><dd>${money(value)}</dd></div>`).join('')}</dl>`;
  }
  function dialogItems(s,items,purchase=false){
    return `<div class="table-scroll" role="region" aria-label="Line items" tabindex="0"><table class="data-table detail-table">
      <thead><tr><th scope="col">Item</th><th scope="col">Qty</th><th scope="col">${purchase?'Unit cost':'Unit price'}</th><th scope="col">Amount</th></tr></thead>
      <tbody>${items.map(l=>{
        const p=product(s,l.productId),unit=purchase?l.unitCost:l.unitPrice;
        // Order lines keep the name and SKU that were recorded at the sale.
        const item=purchase?p:{...p,name:l.name||p.name,sku:l.sku||p.sku,variant:''};
        return `<tr><td>${productCell(item)}</td><td class="mono">${number(l.quantity)}</td><td class="nowrap mono">${money(unit)}</td><td class="nowrap mono"><strong>${money(unit*l.quantity)}</strong></td></tr>`;
      }).join('')}</tbody>
    </table></div>`;
  }
  function orderStages(order){
    if(order.status==='Cancelled')return '';
    const steps=[
      ...(order.status==='Draft'?[['Draft','Draft']]:[]),
      ['Processing','Confirmed'],
      ...(order.channel!=='In store'||order.status==='Shipped'?[['Shipped','Shipped']]:[]),
      ['Completed','Completed'],
    ];
    const current=steps.findIndex(([status])=>status===order.status);
    return `<ol class="order-stages" aria-label="Fulfillment progress">${steps.map(([,label],i)=>
      `<li class="${current>i?'is-past':current===i?'is-current':''}" ${current===i?'aria-current="step"':''}><i aria-hidden="true"></i><span>${label}</span></li>`
    ).join('')}</ol>`;
  }
  function orderDetail(oid){
    const s=Store.readView(),o=s.orders.find(o=>o.id===oid);
    if(!o)return;
    const c=customer(s,o.customerId),credit=Store.credits(s,o.id),balance=Store.balance(s,o);
    const control={Draft:['Processing','Confirm order'],Processing:['Shipped','Mark shipped'],Shipped:['Completed','Mark completed']}[o.status];
    const eligible=o.status==='Completed'&&o.items.some(l=>{
      const returned=sum(s.returns.filter(r=>r.orderId===o.id).flatMap(r=>r.items).filter(x=>x.productId===l.productId),line=>line.quantity);
      return l.quantity>returned;
    });
    const ledger=s.payments.filter(p=>p.orderId===o.id).sort(byRecent);
    const status=Store.paymentStatus(s,o);
    const actions=(control?btn('order-transition',control[1],'check',`data-id="${o.id}" data-next="${control[0]}"`,'btn-primary'):'')
      +(balance>0?btn('payment','Record payment','wallet',`data-id="${o.id}"`,control?'':'btn-primary'):'')
      +(eligible?btn('return','Process return','return',`data-id="${o.id}"`):'');
    const canVoid=o.status==='Draft'||o.status==='Processing';
    dialog(o.number,`<div class="record-detail">
      <div class="record-overview">
        ${person(c)}
        <div class="record-statuses">${badge(o.status)}${status!==o.status?badge(status):''}</div>
      </div>
      ${detailFacts([['Placed',date(o.date,true)],['Channel',o.channel],['Customer address',c.address||'No address provided']].filter(([label])=>label!=='Customer address'||o.channel!=='In store'))}
      ${orderStages(o)}
      ${sectionHeader('Order items',countLabel(unitsIn(o),'unit'))}${dialogItems(s,o.items)}
      <div class="order-detail-split">
        <section>
          ${sectionHeader('Payment activity')}
          ${ledger.length?`<ul class="payment-feed">${ledger.map(p=>`<li><div><strong>${p.type==='Refund'?'Refund':esc(p.method)}</strong><small>${date(p.date)}${p.reference?' · '+esc(p.reference):''}</small></div><strong class="mono nowrap">${money(p.type==='Refund'?-p.amount:p.amount)}</strong></li>`).join('')}</ul>`:'<p class="quiet-detail">No payments recorded.</p>'}
          ${o.notes?`<div class="record-note"><strong>Order note</strong><p>${esc(o.notes)}</p></div>`:''}
        </section>
        ${detailAmounts([['Subtotal',o.subtotal],['Discount',-o.discount],['Tax',o.tax],['Shipping',o.shipping],['Order total',o.total],...(credit?[['Return credits',-credit]]:[]),['Open balance',balance]])}
      </div>
      <div class="record-extra-actions">
        ${btn('invoice','Download summary','download',`data-id="${o.id}"`)}
        ${canVoid?btn('order-transition',o.status==='Draft'?'Cancel draft':'Cancel order','',`data-id="${o.id}" data-next="Cancelled"`,'btn-danger'):''}
      </div>
    </div>`,null,'',false,{actions,size:'wide',icon:'receipt',subtitle:'Sales order'});
  }
  function viewBalances(){
    const s=Store.readView(),rows=s.orders.filter(o=>Store.balance(s,o)>0).sort((a,b)=>Store.balance(s,b)-Store.balance(s,a));
    const body=rows.length?`<div class="record-detail">
      <div class="record-overview"><div><small>Outstanding across ${countLabel(rows.length,'order')}</small><h3 class="detail-balance">${money(sum(rows,o=>Store.balance(s,o)))}</h3></div>${icon('wallet')}</div>
      <ul class="payment-feed open-balances">${rows.map(o=>`<li>
        <div><button class="text-button" type="button" data-action="order-detail" data-id="${o.id}">${esc(o.number)}</button><small>${esc(customer(s,o.customerId).name)} · ${date(o.date)}</small></div>
        <strong class="mono">${money(Store.balance(s,o))}</strong>
        ${ib('payment','Record payment for '+o.number,'wallet',`data-id="${o.id}"`)}
      </li>`).join('')}</ul></div>`:empty('No open balances','All confirmed orders are settled.','','wallet');
    dialog('Open balances',body,null,'',false,{size:'wide',icon:'wallet'});
  }
  function productDetail(pid){
    const s=Store.readView(),p=s.products.find(p=>p.id===pid);
    if(!p)return;
    const open=s.purchases.filter(order=>order.status==='Ordered'&&order.items.some(l=>l.productId===pid)).sort((a,b)=>a.expected.localeCompare(b.expected));
    const totalIncoming=sum(open,order=>sum(order.items.filter(l=>l.productId===pid),l=>l.quantity));
    const actions=btn('product','Edit product','edit',`data-id="${p.id}"`,'btn-primary')+btn('adjust','Adjust stock','layers',`data-id="${p.id}"`);
    const images=Store.productImageIds(p).map(Store.mediaImage).filter(Boolean);
    const gallery=images.length>1?`<div class="product-detail-gallery" role="group" aria-label="Product images">
      ${images.map((image,i)=>`<button type="button" data-action="preview-product-image" data-id="${image.id}" aria-pressed="${i===0}" aria-label="View ${esc(image.name)}">${imageTag(image)}</button>`).join('')}
    </div>`:'';
    dialog(p.name,`<div class="record-detail">
      <div class="product-profile">
        <div>${productPhoto(p,'product-photo product-hero-photo',p.name+(p.variant?' · '+p.variant:''))}${gallery}</div>
        <div class="product-profile-main">
          <span class="product-class">${esc(categoryName(s,p))}</span>
          <strong class="product-profile-price mono">${money(p.price)}</strong>
          ${badge(p.status==='Archived'?'Archived':stockStatus(p))}
          ${p.description?`<p>${esc(p.description)}</p>`:''}
          ${detailFacts([['Variant',p.variant||'Standard'],['Supplier',supplier(s,p.supplierId).name],['Unit cost',money(p.cost)]])}
        </div>
      </div>
      ${detailFacts([['On hand',countLabel(p.stock,'unit')],['Reorder at',countLabel(p.reorder,'unit')],['Incoming',countLabel(totalIncoming,'unit')]])}
      ${open.length?`<section class="record-section">${sectionHeader('Incoming purchases')}<ul class="payment-feed">${open.map(po=>`<li><div>${referenceButton(s,po.number,'',true)}<small>Expected ${date(po.expected)}</small></div><strong>${countLabel(sum(po.items.filter(l=>l.productId===pid),l=>l.quantity),'unit')}</strong></li>`).join('')}</ul></section>`:''}
    </div>`,null,'',false,{actions,size:'wide',icon:'box',subtitle:p.sku});
  }
  function customerDetail(cid){
    const s=Store.readView(),c=customer(s,cid),stats=customerStats(s,cid);
    const orders=s.orders.filter(o=>o.customerId===cid).sort(byRecent);
    dialog(c.name,`<div class="record-detail">
      <div class="record-overview">${person(c)}<div class="record-statuses">${badge(c.segment)}${badge(c.status||'Active')}</div></div>
      ${detailFacts([['Confirmed orders',number(stats.orders)],['Net order value',money(stats.spent)],['Open balance',money(stats.balance)]])}
      <div class="record-section">
        ${sectionHeader('Contact details')}
        ${detailFacts([['Phone',c.phone||'—'],['Address',c.address||'—'],['Customer since',date(c.created)]])}
      </div>
      <div class="record-section">
        ${sectionHeader('Order history',countLabel(orders.length,'order'))}
        ${orders.length?`<ul class="payment-feed customer-orders">${orders.slice(0,8).map(o=>`<li><div>${referenceButton(s,o.number,'',true)}<small>${date(o.date)} · ${esc(o.channel)}</small></div>${badge(o.status)}<strong class="mono nowrap">${money(o.total)}</strong></li>`).join('')}</ul>`:'<p class="quiet-detail">No orders yet.</p>'}
        ${orders.length>8?btn('customer-orders','View all orders','',`data-id="${esc(c.email)}"`,'btn-sm'):''}
      </div>
    </div>`,null,'',false,{actions:btn('customer','Edit customer','edit',`data-id="${c.id}"`,'btn-primary'),size:'wide',icon:'users',subtitle:'Customer profile'});
  }
  function supplierDetail(sid){
    const s=Store.readView(),x=s.suppliers.find(x=>x.id===sid);
    if(!x)return;
    const sourced=s.products.filter(p=>p.supplierId===sid&&p.status==='Active');
    const open=s.purchases.filter(po=>po.supplierId===sid&&po.status==='Ordered').sort((a,b)=>a.expected.localeCompare(b.expected));
    dialog(x.name,`<div class="record-detail">
      <div class="record-overview"><div><strong>${esc(x.email)}</strong><small>${esc(x.phone||'No phone provided')}</small></div>${badge(x.status)}</div>
      ${detailFacts([['Lead time',countLabel(x.leadDays,'day')],['Active products',number(sourced.length)],['Awaiting receipt',number(open.length)]])}
      <div class="record-section">${sectionHeader('Open purchases')}
        ${open.length?`<ul class="payment-feed">${open.map(po=>`<li><div>${referenceButton(s,po.number,'',true)}<small>Expected ${date(po.expected)}</small></div>${isOverdue(po)?badge('Overdue'):badge(po.status)}<strong class="mono">${money(purchaseValue(po))}</strong></li>`).join('')}</ul>`:'<p class="quiet-detail">No purchases awaiting receipt.</p>'}
      </div>
      ${sourced.length?`<div class="record-section">${sectionHeader('Supplied products')}<div class="supplier-products">${sourced.map(p=>`<button type="button" class="product-table-link" data-action="product-detail" data-id="${p.id}">${productCell(p)}</button>`).join('')}</div></div>`:''}
    </div>`,null,'',false,{actions:btn('supplier','Edit supplier','edit',`data-id="${x.id}"`,'btn-primary'),size:'wide',icon:'truck',subtitle:'Supplier profile'});
  }
  function purchaseDetail(pid){
    const s=Store.readView(),p=s.purchases.find(p=>p.id===pid);
    if(!p)return;
    const x=supplier(s,p.supplierId);
    const received=s.movements.find(m=>m.type==='Purchase'&&m.reference===p.number)?.date;
    const actions=p.status==='Draft'?btn('purchase-transition','Mark ordered','check',`data-id="${p.id}" data-next="Ordered"`,'btn-primary')
      :p.status==='Ordered'?btn('purchase-transition','Receive goods','box',`data-id="${p.id}" data-next="Received"`,'btn-primary'):'';
    dialog(p.number,`<div class="record-detail">
      <div class="record-overview"><div><button type="button" class="text-button" data-action="supplier-detail" data-id="${x.id}">${esc(x.name)}</button><small>${esc(x.email||'')}</small></div>
        <div class="record-statuses">${badge(p.status)}${isOverdue(p)?badge('Overdue'):''}</div>
      </div>
      ${detailFacts([['Created',date(p.date)],['Expected',date(p.expected)],['Received',date(received)]])}
      ${sectionHeader('Purchase items',countLabel(unitsIn(p),'unit'))}
      ${dialogItems(s,p.items,true)}
      <div class="order-detail-split">
        <section>${p.notes?`<div class="record-note"><strong>Purchasing note</strong><p>${esc(p.notes)}</p></div>`:''}
          ${p.status==='Ordered'?'<p class="quiet-detail">Receiving adds these quantities to sellable stock and updates average unit cost.</p>':''}</section>
        ${detailAmounts([['Total cost',purchaseValue(p)]])}
      </div>
      ${['Draft','Ordered'].includes(p.status)?`<div class="record-extra-actions">${btn('purchase-transition','Cancel purchase','',`data-id="${p.id}" data-next="Cancelled"`,'btn-danger')}</div>`:''}
    </div>`,null,'',false,{actions,size:'wide',icon:'truck',subtitle:'Purchase order'});
  }

  function paymentForm(oid){const s=Store.readView(),eligible=s.orders.filter(o=>Store.balance(s,o)>0);if(!eligible.length){toast('There are no outstanding confirmed orders.');return;}const o=eligible.find(o=>o.id===oid)||eligible[0];dialog('Record payment',`<div class="form-hint ledger-warning">${icon('wallet')} Record an existing payment in the local ledger.</div><div class="form-grid">${select('Order','orderId',eligible.map(o=>[o.id,`${o.number} · ${customer(s,o.customerId).name}`]),o.id,'data-form-change="payment-order"')}${amountInput('Amount','amount',Store.balance(s,o))}${select('Method','method',['Bank transfer','Card','Cash','Other'],'Bank transfer')}${input('Reference','reference','','text','maxlength="80"')}</div><p class="small">Outstanding: <strong>${money(Store.balance(s,o))}</strong></p>`,data=>{Store.recordPayment({orderId:data.get('orderId'),amount:Store.money(data.get('amount')),method:data.get('method'),reference:data.get('reference')});modal.close();render();toast('Payment recorded.');},'Record payment');}
  function returnForm(oid){const s=Store.readView(),eligible=s.orders.filter(o=>o.status==='Completed'&&o.items.some(l=>l.quantity>s.returns.filter(r=>r.orderId===o.id).flatMap(r=>r.items).filter(x=>x.productId===l.productId).reduce((n,x)=>n+x.quantity,0)));if(!eligible.length){toast('No completed orders have returnable units.');return;}const o=eligible.find(o=>o.id===oid)||eligible[0];dialog('Process return',`${select('Completed order','orderId',eligible.map(o=>[o.id,`${o.number} · ${customer(s,o.customerId).name}`]),o.id,'data-form-change="return-order"')}<div class="return-items">${o.items.map(l=>{const used=s.returns.filter(r=>r.orderId===o.id).flatMap(r=>r.items).filter(x=>x.productId===l.productId).reduce((n,x)=>n+x.quantity,0),remaining=l.quantity-used;return `<div class="return-line"><div class="record-ident">${productPhoto({...product(s,l.productId),sku:l.sku},'product-photo product-thumb')}<div><strong>${esc(l.name)}</strong><small class="cell-sub">${remaining} units eligible · ${esc(l.sku)}</small></div></div><label>Qty <input type="number" name="return-${l.productId}" min="0" max="${remaining}" value="0" data-return-qty ${!remaining?'disabled':''}></label></div>`;}).join('')}</div><div class="form-grid">${amountInput('Credit amount','amount',0)}${select('Disposition','restock',['Restock','Write-off'],'Restock')}${area('Reason','reason')}</div><p class="small">The credit reduces this order’s balance. Any overpayment is automatically recorded as a demo refund. You can edit the suggested credit to match your return policy.</p>`,data=>{const items=o.items.map(l=>({productId:l.productId,quantity:Number(data.get(`return-${l.productId}`)||0)}));Store.processReturn({orderId:o.id,items,amount:Store.money(data.get('amount')),restock:data.get('restock')==='Restock',reason:data.get('reason')});modal.close();render();toast('Return processed; stock and ledger updated.');},'Process return');}
  const decimal=cents=>((cents??0)/100).toFixed(2);
  const priceField=(label,name,value)=>input(`${label} (${currency()})`,name,value,'number','min="0" step="0.01" required');
  const stockField=(label,name,value)=>input(label,name,value,'number','min="0" max="100000" required');
  const productNameField=p=>input('Product name','name',p.name,'text','required maxlength="100"');
  const productSkuField=p=>input('SKU','sku',p.sku,'text','required maxlength="40"');
  const productCategoryField=(s,p)=>select('Category','categoryId',s.categories.map(c=>[c.id,c.name]),p.categoryId,'required');
  const formValues=form=>Object.fromEntries(new FormData(form));
  const editorSubmit=label=>`<button class="btn btn-primary" type="submit">${icon('check')}<span data-editor-submit>${label}</span></button>`;
  const fullEditorButton=(kind,pid='')=>btn('open-full-editor','Open full editor','expand',`data-editor="${kind}" data-id="${pid}"`,'open-full-editor');

  function productFields(s,p){
    return {
      name:p?.name??'',sku:p?.sku??'',categoryId:p?.categoryId??s.categories[0]?.id??'',
      supplierId:p?.supplierId??'',variant:p?.variant??'',description:p?.description??'',
      price:decimal(p?.price),cost:decimal(p?.cost),stock:0,reorder:p?.reorder??5,status:p?.status??'Active',
    };
  }

  function productForm(pid){
    const s=Store.readView(),p=s.products.find(item=>item.id===pid);
    if(pid&&!p)throw Error('Product not found.');
    const fields=productFields(s,p);
    const body=`<div class="form-grid quick-product-fields">
      ${productNameField(fields)}${productSkuField(fields)}
      ${productCategoryField(s,fields)}${priceField('Sale price','price',fields.price)}
    </div>${mediaField('product',null,Store.productImageIds(p||{}))}
    <p class="quick-editor-note">${icon('layers')}<span>Open the full editor to manage variants, stock and image order.</span></p>`;
    dialog(p?'Quick edit product':'Quick add product',body,data=>{
      const {imageSelection,...values}=Object.fromEntries(data);
      const mediaIds=readImageSelection(imageSelection);
      Store.saveProduct({...values,price:Store.money(values.price),mediaIds:mediaIds??undefined},pid);
      editorDrafts.delete(editorRoute('product',pid).hash);
      modal.close();
      render();
      toast(p?'Product updated.':'Product added.');
    },p?'Save changes':'Add product',false,{
      icon:'box',subtitle:p?`${p.name} · ${p.sku}`:'',
      actions:fullEditorButton('product',pid),
    });
  }

  function editorHead(title,description,back,save,i){
    return `<header class="editor-head">
      <div class="editor-heading">
        ${btn('editor-back',back,'left','','btn-ghost editor-back')}
        <div class="editor-title"><span class="form-section-icon">${icon(i)}</span><div>
          <h2 tabindex="-1" data-editor-title>${esc(title)}</h2><p>${esc(description)}</p>
        </div></div>
      </div>
      <div class="editor-actions">${editorSubmit(save)}</div>
    </header>`;
  }
  function editorFooter(label){
    return `<footer class="editor-footer"><p class="form-error" role="alert" tabindex="-1"></p>
      <div class="editor-actions">${btn('discard-editor','Cancel')}${editorSubmit(label)}</div>
    </footer>`;
  }

  function editorImages(keys){
    const images=keys.map(Store.mediaImage).filter(Boolean);
    if(!images.length)return `<div class="product-image-placeholder">${icon('image')}<span>No images yet</span></div>`;
    const [cover,...others]=images;
    return `<figure class="editor-cover" data-product-image="${cover.id}">
      ${imageTag(cover,cover.name)}
      <figcaption><span>Cover image</span>${ib('remove-product-image','Remove cover image','close',`data-id="${cover.id}"`)}</figcaption>
    </figure>
    ${others.length?`<div class="editor-image-list">${others.map(image=>`<figure data-product-image="${image.id}">
      ${imageTag(image,image.name)}
      <figcaption>
        ${ib('set-product-cover',`Use ${image.name} as cover`,'star',`data-id="${image.id}"`)}
        ${ib('remove-product-image',`Remove ${image.name}`,'close',`data-id="${image.id}"`)}
      </figcaption>
    </figure>`).join('')}</div>`:''}`;
  }
  function editorImageIds(form){
    return [...form.querySelectorAll('[data-product-image]')].map(image=>image.dataset.productImage);
  }
  function setEditorImages(form,ids){
    form.querySelector('[data-editor-media]').innerHTML=editorImages(ids);
    queueFeather();
  }

  const variantValues=p=>({
    id:p.id,variant:p.variant||'',sku:p.sku,price:decimal(p.price),cost:decimal(p.cost),status:p.status,
  });
  function variantFields(s,row,index){
    const item=s.products.find(p=>p.id===row.id);
    return `<div class="variant-editor-row" data-variant-row="${index}" data-id="${esc(row.id||'')}">
      <div class="variant-row-head"><strong>${item?esc(item.variant||item.sku):'New variant'}</strong>
        ${item?`<small>${countLabel(item.stock,'unit')} on hand</small>`:ib('remove-variant','Remove variant','trash','','danger')}
      </div>
      <div class="form-grid variant-fields">
        ${input('Option',`variant-option-${index}`,row.variant,'text','required maxlength="80" placeholder="e.g. Navy / Medium"')}
        ${input('SKU',`variant-sku-${index}`,row.sku,'text','required maxlength="40"')}
        ${priceField('Sale price',`variant-price-${index}`,row.price)}
        ${priceField('Unit cost',`variant-cost-${index}`,row.cost)}
        ${item?select('Status',`variant-status-${index}`,['Active','Archived'],row.status):stockField('Opening stock',`variant-stock-${index}`,row.stock)}
      </div>
    </div>`;
  }
  function readVariants(form,data){
    return [...form.querySelectorAll('[data-variant-row]')].map(el=>{
      const n=el.dataset.variantRow;
      return {id:el.dataset.id,variant:data[`variant-option-${n}`],sku:data[`variant-sku-${n}`],
        price:data[`variant-price-${n}`],cost:data[`variant-cost-${n}`],
        status:data[`variant-status-${n}`],stock:data[`variant-stock-${n}`]};
    });
  }

  function productEditorPage(s,current,draft={}){
    const p=s.products.find(item=>item.id===current.id);
    if(current.id&&!p)return `<section class="form-sheet">${empty('Product not found','This SKU is missing from the local catalog.',btn('editor-back','Back to products','left'))}</section>`;
    const fields={...productFields(s,p),...draft};
    const variants=draft.variantRows??(p?Store.productVariants(s,p).map(variantValues):[]);
    const mediaIds=draft.mediaIds??Store.productImageIds(p||{});
    const label=p?'Save product':'Create product';
    const details=formSection('Product details','','box',`<div class="form-grid editor-fields">
      <div class="full">${productNameField(fields)}</div>
      ${productSkuField(fields)}
      ${input('Variant option','variant',fields.variant,'text','maxlength="80" placeholder="e.g. Oak"')}
      ${productCategoryField(s,fields)}
      ${select('Supplier','supplierId',[['','Unassigned'],...s.suppliers.map(x=>[x.id,x.name])],fields.supplierId)}
      ${area('Description','description',fields.description)}
    </div>`);
    const pricing=formSection('Pricing & inventory','','tag',`<div class="form-grid editor-fields">
      ${priceField('Sale price','price',fields.price)}${priceField('Unit cost','cost',fields.cost)}
      ${stockField('Reorder point','reorder',fields.reorder)}
      ${p?select('Status','status',['Active','Archived'],fields.status):stockField('Opening stock','stock',fields.stock)}
    </div>${p?`<div class="editor-stock">${icon('layers')}<strong>${countLabel(p.stock,'unit')} on hand</strong>
      ${btn('adjust','Adjust stock','edit',`data-id="${p.id}"`,'btn-sm')}</div>`:''}`);
    const media=formSection('Product images','The cover appears in your catalog.','image',`
      <div data-editor-media>${editorImages(mediaIds)}</div>
      ${btn('choose-product-images','Choose images','image','','editor-media-trigger')}
    `);
    const variantSection=formSection('Additional variants','Give each option its own SKU, price and stock.','layers',`
      <div class="variant-editor-list" data-editor-variants>
        ${variants.map((row,i)=>variantFields(s,row,i)).join('')}
      </div><p class="variant-empty">Add an option for another color, size or finish.</p>
    `,btn('add-variant','Add variant','plus','','btn-sm'));
    return `<form id="product-editor-form" class="record-editor" data-editor-route="${esc(current.hash)}">
      ${editorHead(p?'Edit product':'New product',p?`${p.name} · ${p.sku}`:'Add an item to your catalog.','Back to products',label,'box')}
      <div class="product-editor-layout">
        <div class="editor-sections">${details}${pricing}</div>
        <aside class="editor-sections">${media}</aside>
      </div>
      ${variantSection}
      ${editorFooter(label)}
    </form>`;
  }

  function addVariant(form){
    const list=form.querySelector('[data-editor-variants]');
    const ids=[...list.children].map(row=>Number(row.dataset.variantRow));
    const n=Math.max(-1,...ids)+1;
    const row={variant:'',sku:'',price:form.elements.price.value,cost:form.elements.cost.value,stock:0};
    list.insertAdjacentHTML('beforeend',variantFields(Store.readView(),row,n));
    list.lastElementChild.querySelector('input').focus();
    queueFeather();
  }

  function saveProductPage(form){
    const {variantRows,...draft}=readProductEditor(form);
    const value={...draft,price:Store.money(draft.price),cost:Store.money(draft.cost)};
    const variants=variantRows.map(row=>({...row,price:Store.money(row.price),cost:Store.money(row.cost)}));
    Store.saveProductEditor(value,route.id,variants);
    leaveEditor(true);
    toast('Product saved.');
  }

  function readProductEditor(form){
    const data=formValues(form);
    const keys=['name','sku','categoryId','supplierId','variant','description','price','cost','reorder','status','stock'];
    const fields=Object.fromEntries(keys.filter(key=>key in data).map(key=>[key,data[key]]));
    return {...fields,mediaIds:editorImageIds(form),variantRows:readVariants(form,data)};
  }

  let mediaPicker=null;
  const pickerOpen=picker=>picker&&picker===mediaPicker&&mediaModal.open;
  const mediaFileTypes=/^image\/(jpeg|png|webp)$/i;
  const mediaInputLimit=8*1024*1024;
  const mediaFields={
    product:{label:'Product images',button:'Choose images',limit:Store.imageLimits.perProduct},
    category:{label:'Category images',button:'Choose images',limit:Store.imageLimits.perCategory,reset:'Use product photos'},
    avatar:{label:'Profile photo',button:'Choose photo',limit:1,reset:'Remove photo'},
  };
  const readImageSelection=value=>value?JSON.parse(value):null;

  function mediaFieldPreview(kind,ids){
    const images=ids.slice(0,3).map(Store.mediaImage).filter(Boolean);
    if(!images.length)return `<span class="media-field-thumb">${icon(kind==='avatar'?'user':'image')}</span>`;
    return images.map(image=>`<span class="media-field-thumb">${imageTag(image)}</span>`).join('');
  }
  function mediaFieldSummary(kind,ids,automatic){
    if(kind==='category'&&automatic)return ids.length?'Using product photos':'Uses product photos when available';
    if(kind==='avatar')return ids.length?'Photo selected':'Uses initials';
    return ids.length?`${countLabel(ids.length,'image')} selected`:'No images selected';
  }
  const showMediaReset=(kind,selection)=>kind==='category'?selection!==null:!!selection?.length;
  function mediaField(kind,selection,fallback=[],includeOriginal=false){
    const {label,button,reset}=mediaFields[kind],ids=selection??fallback;
    return `<div class="media-field" data-form-media="${kind}" data-media-fallback="${esc(JSON.stringify(fallback))}"${includeOriginal?' data-original-photo':''}>
      <input type="hidden" name="imageSelection" value="${selection===null?'':esc(JSON.stringify(selection))}">
      <div class="media-field-preview" data-field-preview aria-hidden="true">${mediaFieldPreview(kind,ids)}</div>
      <div class="media-field-copy"><strong>${label}</strong><small data-field-summary role="status">${mediaFieldSummary(kind,ids,selection===null)}</small></div>
      <div class="media-field-actions">
        ${btn('choose-form-images',button,'image','aria-haspopup="dialog"','btn-sm')}
        ${reset?`<button type="button" class="media-field-reset" data-action="reset-form-images" ${showMediaReset(kind,selection)?'':'hidden'}>${reset}</button>`:''}
      </div>
    </div>`;
  }
  function avatarField(person){
    const key=Store.avatarImageId(person);
    return mediaField('avatar',key?[key]:[],[],person.id==='u10');
  }
  function profileValues(data){
    const {imageSelection,...fields}=Object.fromEntries(data);
    return imageSelection===undefined?fields:{...fields,avatarId:readImageSelection(imageSelection)?.[0]||''};
  }
  function updateMediaField(field,selection){
    const kind=field.dataset.formMedia,fallback=readImageSelection(field.dataset.mediaFallback),ids=selection??fallback;
    field.querySelector('[name=imageSelection]').value=selection===null?'':JSON.stringify(selection);
    field.querySelector('[data-field-preview]').innerHTML=mediaFieldPreview(kind,ids);
    field.querySelector('[data-field-summary]').textContent=mediaFieldSummary(kind,ids,selection===null);
    const reset=field.querySelector('[data-action=reset-form-images]');
    if(reset)reset.hidden=!showMediaReset(kind,selection);
    queueFeather();
  }
  function chooseFormImages(trigger){
    const field=trigger.closest('[data-form-media]'),kind=field.dataset.formMedia;
    const initial=readImageSelection(field.querySelector('[name=imageSelection]').value)??readImageSelection(field.dataset.mediaFallback);
    openImagePicker(initial,ids=>{if(field.isConnected)updateMediaField(field,ids);},{
      title:kind==='category'?'Choose category images':kind==='avatar'?'Choose profile photo':'Choose images',
      limit:mediaFields[kind].limit,portraitsFirst:kind==='avatar',
      includeOriginal:field.hasAttribute('data-original-photo')||initial.includes(Store.originalProfilePhoto),
    });
  }
  function resetFormImages(trigger){
    const field=trigger.closest('[data-form-media]');
    updateMediaField(field,field.dataset.formMedia==='category'?null:[]);
    field.querySelector('[data-action=choose-form-images]').focus({preventScroll:true});
  }

  function chooseProductImages(trigger){
    const form=trigger.closest('form');
    openImagePicker(editorImageIds(form),ids=>{if(form.isConnected)setEditorImages(form,ids);});
  }
  function openImagePicker(initial,applySelection,options={}){
    const {title='Choose images',limit=Store.imageLimits.perProduct,portraitsFirst=false,includeOriginal=false}=options;
    const single=limit===1;
    const picker={initial,selected:new Set(initial),limit,portraitsFirst,includeOriginal,uploading:false};
    mediaPicker=picker;
    const body=`<div class="media-library-controls">
      <label class="field media-search">${icon('search')}<input type="search" data-media-search aria-label="Search images" placeholder="Search images or SKU"></label>
      ${select('Source','mediaSource',['All images','Sample','Upload'],'All images')}
      ${select('Sort by','mediaSort',[['newest','Newest first'],['name','Name A–Z']],'newest')}
    </div>
    <div class="media-dropzone" data-media-drop>
      <span class="form-section-icon">${icon('upload')}</span>
      <div><strong>Drop images here</strong><small>JPG, PNG or WebP · Up to 8 MB each</small></div>
      ${btn('upload-media',single?'Upload image':'Upload images','plus')}
      <input type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" ${single?'':'multiple'} hidden data-media-upload>
    </div>
    <div class="media-library-label"><h3>Image library</h3><span data-media-results></span></div>
    <div class="media-grid" data-media-grid></div>`;
    dialog(title,body,()=>{
      if(pickerOpen(picker)){
        applySelection([...picker.selected]);
        mediaModal.close();
      }
    },single?'Use image':'Use images',false,{
      target:mediaModal,size:'media',icon:'image',subtitle:single?'Select a photo from your library or upload one.':'Select photos from your library or upload new ones.',
      footerStatus:'<span class="media-selection" data-media-selection role="status"></span>',
    });
    renderMediaGrid(picker);
  }

  function syncMediaSelection(picker){
    const count=picker.selected.size;
    mediaModal.querySelector('[data-media-selection]').textContent=picker.limit===1?`${countLabel(count,'image')} selected`:`${count} of ${picker.limit} selected`;
    mediaModal.querySelector('button[type=submit]').disabled=picker.uploading||!(count||picker.initial.length);
    mediaModal.querySelector('[data-action=upload-media]').disabled=picker.uploading;
  }
  function renderMediaGrid(picker){
    const query=mediaModal.querySelector('[data-media-search]').value.trim().toLowerCase();
    const form=mediaModal.querySelector('#media-form');
    const source=form.elements.mediaSource.value,sort=form.elements.mediaSort.value;
    const images=Store.mediaLibrary({portraitsFirst:picker.portraitsFirst,includeOriginal:picker.includeOriginal}).filter(image=>
      (source==='All images'||source===image.source)&&`${image.name} ${image.sku||''}`.toLowerCase().includes(query));
    images.sort(sort==='name'?(a,b)=>a.name.localeCompare(b.name):(a,b)=>b.added.localeCompare(a.added));
    mediaModal.querySelector('[data-media-results]').textContent=countLabel(images.length,'image');
    mediaModal.querySelector('[data-media-grid]').innerHTML=images.length?images.map(image=>`
      <button type="button" class="media-tile" data-action="select-media" data-id="${image.id}" aria-pressed="${picker.selected.has(image.id)}">
        <span class="media-tile-preview">${imageTag(image)}<span class="media-tile-check" aria-hidden="true">${icon('check')}</span></span>
        <strong title="${esc(image.name)}">${esc(image.name)}</strong>
        <small>${image.format} · ${image.sku?esc(image.sku):`${image.width} × ${image.height}`}</small>
      </button>`).join(''):`<div class="media-empty">${empty('No images found','Try a different search or source, or upload an image.','','image')}</div>`;
    syncMediaSelection(picker);
  }
  function toggleMedia(tile){
    const picker=mediaPicker, {id}=tile.dataset;
    if(!pickerOpen(picker))return;
    const selected=picker.selected.has(id);
    if(selected)picker.selected.delete(id);
    else{
      if(picker.limit===1){
        picker.selected.clear();
        mediaModal.querySelector('.media-tile[aria-pressed=true]')?.setAttribute('aria-pressed','false');
      }else if(picker.selected.size>=picker.limit)throw Error(`Select up to ${picker.limit} images.`);
      picker.selected.add(id);
    }
    tile.setAttribute('aria-pressed',String(!selected));
    mediaModal.querySelector('.form-error').textContent='';
    syncMediaSelection(picker);
  }

  async function prepareImage(file){
    if(!(mediaFileTypes.test(file.type)||!file.type&&/\.(jpe?g|png|webp)$/i.test(file.name))||file.size>mediaInputLimit)
      throw Error('Choose a JPG, PNG or WebP file up to 8 MB.');
    const url=URL.createObjectURL(file);
    try{
      const image=new Image();
      image.src=url;
      try{await image.decode();}catch{throw Error('One of the files is not a readable image.');}
      const canvas=document.createElement('canvas'),context=canvas.getContext('2d');
      const name=file.name.replace(/\.[^.]+$/,'').trim().slice(0,120)||'Image';
      for(const maxSize of [1024,800,600,420,300]){
        const scale=Math.min(1,maxSize/Math.max(image.naturalWidth,image.naturalHeight));
        const width=Math.max(1,Math.round(image.naturalWidth*scale));
        const height=Math.max(1,Math.round(image.naturalHeight*scale));
        canvas.width=width;
        canvas.height=height;
        context.drawImage(image,0,0,width,height);
        let src=canvas.toDataURL('image/webp',.8);
        if(!src.startsWith('data:image/webp;')){
          context.globalCompositeOperation='destination-over';
          context.fillStyle='#fff';
          context.fillRect(0,0,width,height);
          src=canvas.toDataURL('image/jpeg',.8);
        }
        if(src.length<=Store.imageLimits.perFile)return {name,src,width,height};
      }
      throw Error('This image is too large for the local library.');
    }finally{URL.revokeObjectURL(url);}
  }

  async function uploadImages(files){
    const picker=mediaPicker;
    if(!pickerOpen(picker)||picker.uploading||!files.length)return;
    const error=mediaModal.querySelector('.form-error');
    if(files.length>picker.limit){
      error.textContent=picker.limit===1?'Choose one file.':`Upload up to ${picker.limit} files at a time.`;
      return;
    }
    const upload=mediaModal.querySelector('[data-action=upload-media]');
    const results=mediaModal.querySelector('[data-media-results]');
    picker.uploading=true;
    error.textContent='';
    results.textContent='Preparing images…';
    syncMediaSelection(picker);
    try{
      const ready=[],errors=[];
      for(const file of files){
        try{ready.push(await prepareImage(file));}catch(err){errors.push(err.message);}
        if(!pickerOpen(picker))return;
      }
      if(ready.length){
        const ids=Store.addImages(ready);
        if(picker.limit===1)picker.selected.clear();
        for(const id of ids){
          if(picker.selected.size>=picker.limit)break;
          picker.selected.add(id);
        }
        mediaModal.querySelector('[data-media-search]').value='';
        const source=mediaModal.querySelector('#media-form').elements.mediaSource;
        source.value='Upload';
        window.GlassSelect?.refresh(source);
      }
      if(errors.length)error.textContent=errors[0];
    }catch(err){
      error.textContent=err.name==='QuotaExceededError'?'Your browser storage is full. Choose an existing image.':err.message;
    }finally{
      if(pickerOpen(picker)){
        picker.uploading=false;
        renderMediaGrid(picker);
        if(document.activeElement===mediaModal||document.activeElement===document.body)upload.focus();
      }
    }
  }

  mediaModal.addEventListener('close',()=>{
    if(!mediaModal.open){mediaPicker=null;dialogSubmits.delete(mediaModal);mediaModal.replaceChildren();}
  });
  mediaModal.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('[data-media-search]'))e.preventDefault();});
  mediaModal.addEventListener('input',e=>{if(e.target.matches('[data-media-search]')&&pickerOpen(mediaPicker))renderMediaGrid(mediaPicker);});
  mediaModal.addEventListener('change',e=>{
    if(!pickerOpen(mediaPicker))return;
    if(e.target.matches('[data-media-upload]')){
      const files=[...e.target.files];
      e.target.value='';
      uploadImages(files);
    }else if(['mediaSource','mediaSort'].includes(e.target.name))renderMediaGrid(mediaPicker);
  });
  mediaModal.addEventListener('dragover',e=>{
    if(!pickerOpen(mediaPicker)||!e.dataTransfer.types.includes('Files'))return;
    e.preventDefault();
    if(e.target.closest('[data-media-drop]'))mediaModal.querySelector('[data-media-drop]').classList.add('is-dragging');
  });
  mediaModal.addEventListener('dragleave',e=>{
    const zone=e.target.closest('[data-media-drop]');
    if(zone&&!zone.contains(e.relatedTarget))zone.classList.remove('is-dragging');
  });
  mediaModal.addEventListener('drop',e=>{
    if(!pickerOpen(mediaPicker)||!e.dataTransfer.files.length)return;
    e.preventDefault();
    const zone=mediaModal.querySelector('[data-media-drop]');
    zone.classList.remove('is-dragging');
    if(zone.contains(e.target))uploadImages([...e.dataTransfer.files]);
  });
  function stockForm(pid){const s=Store.readView(),p=s.products.find(p=>p.id===pid)||s.products.find(p=>p.status==='Active');if(!p){toast('Add a product first.');return;}dialog('Adjust stock',`<div class="form-grid">${select('Product','productId',s.products.map(p=>[p.id,`${p.name} · ${p.sku} (${p.stock} on hand)`]),p.id)}${input('Adjustment (+ / − units)','quantity',1,'number','required step="1" min="-100000" max="100000"')}${area('Reason','reason')}</div><p class="small">Positive units add stock; negative units reduce it. Changes are recorded in Stock Movements.</p>`,data=>{Store.adjustStock(Object.fromEntries(data));modal.close();render();toast('Stock adjustment recorded.');},'Record adjustment');}
  function customerForm(cid){
    const s=Store.readView(),c=s.customers.find(c=>c.id===cid)||{name:'',email:'',phone:'',address:'',segment:'Retail',status:'Active'};
    const body=`<div class="form-grid">
      ${input('Full name / business','name',c.name,'text','required maxlength="100"')}
      ${input('Email','email',c.email,'email','required')}
      ${input('Phone','phone',c.phone,'tel','maxlength="60"')}
      ${select('Segment','segment',['Retail','Wholesale','VIP'],c.segment)}
      ${area('Address','address',c.address)}
      ${select('Status','status',['Active','Archived'],c.status)}
    </div>${avatarField(c)}`;
    dialog(cid?'Edit customer':'Add customer',body,data=>{
      Store.saveCustomer(profileValues(data),cid);
      modal.close();
      render();
      toast('Customer saved.');
    },cid?'Save customer':'Add customer');
  }
  function supplierForm(sid){const s=Store.readView(),x=s.suppliers.find(x=>x.id===sid)||{name:'',email:'',phone:'',leadDays:7,status:'Active'};dialog(sid?'Edit supplier':'Add supplier',`<div class="form-grid">${input('Supplier name','name',x.name,'text','required maxlength="100"')}${input('Email','email',x.email,'email','required')}${input('Phone','phone',x.phone,'tel')}${input('Lead time (days)','leadDays',x.leadDays,'number','min="0" max="365" required')}${select('Status','status',['Active','Archived'],x.status)}</div>`,data=>{Store.saveSupplier(Object.fromEntries(data),sid);modal.close();render();toast('Supplier saved.');},sid?'Save supplier':'Add supplier');}
  const activeSuppliers=s=>s.suppliers.filter(x=>x.status==='Active').map(x=>[x.id,x.name]);
  function quickPurchaseDraft(s,fields){
    const item=s.products.find(p=>p.id===fields.productId);
    return {supplierId:fields.supplierId,expected:fields.expected,status:'Draft',
      items:[{productId:fields.productId,quantity:fields.quantity,unitCost:decimal(item?.cost)}]};
  }
  function purchaseForm(){
    const s=Store.readView(),suppliers=activeSuppliers(s),products=s.products.filter(p=>p.status==='Active');
    const activeSupplier=s.suppliers.find(x=>x.id===suppliers[0]?.[0]);
    const body=`<div class="form-grid quick-product-fields">
      ${select('Supplier','supplierId',suppliers,suppliers[0]?.[0],'required')}
      ${input('Expected delivery','expected',Store.day(activeSupplier?.leadDays??7),'date')}
      ${select('Product','productId',products.map(p=>[p.id,`${p.name} · ${p.sku}`]),products[0]?.id,'required')}
      ${input('Quantity','quantity',1,'number','min="1" max="100000" required')}
    </div><p class="quick-editor-note">${icon('list')}<span>Save one item as a draft at its current unit cost. Open the full editor to add more items or change costs.</span></p>`;
    dialog('Quick purchase draft',body,data=>{
      const draft=quickPurchaseDraft(Store.readView(),Object.fromEntries(data));
      Store.createPurchase({...draft,items:draft.items.map(l=>({...l,unitCost:Store.money(l.unitCost)}))});
      editorDrafts.delete(editorRoute('purchase').hash);
      modal.close();
      render();
      toast('Purchase draft saved.');
    },'Save draft',false,{icon:'truck',actions:fullEditorButton('purchase')});
  }
  function purchaseEditorPage(s,current,draft={}){
    const suppliers=activeSuppliers(s),first=s.suppliers.find(x=>x.id===suppliers[0]?.[0]);
    const fields={supplierId:first?.id,expected:Store.day(first?.leadDays??7),status:'Draft',notes:'',items:[{}],...draft};
    const label=fields.status==='Draft'?'Save draft':'Create purchase';
    const details=formSection('Supplier & delivery','','truck',`<div class="form-grid">
      ${select('Supplier','supplierId',suppliers,fields.supplierId,'required')}
      ${input('Expected delivery','expected',fields.expected,'date')}
      ${select('Save as','status',['Draft','Ordered'],fields.status)}
    </div>`);
    const items=formSection('Purchase items','','box',`<div id="purchase-lines">
      ${fields.items.map((line,n)=>orderLine(s,n,true,line)).join('')}
    </div>`,btn('add-purchase-line','Add item','plus','','btn-sm'));
    return `<form class="order-form record-editor" id="purchase-editor-form" data-editor-route="${esc(current.hash)}">
      ${editorHead('New purchase order','Set up a supplier order for replenishment.','Back to purchase orders',label,'truck')}
      <div class="order-layout">
        <div class="order-editor">${details}${items}${formSection('Purchase notes','','document',area('Notes','notes',fields.notes))}</div>
        <aside class="form-sheet order-summary">
          <header class="summary-heading"><span class="form-section-icon">${icon('receipt')}</span><h3>Purchase summary</h3><span class="summary-currency">${esc(currency())}</span></header>
          <div class="summary-total"><span>Estimated cost</span><strong data-purchase-total>${money(0)}</strong><small data-purchase-units></small></div>
          <p class="summary-stock-note">${icon('layers')}<span>Stock updates when you mark the purchase as received.</span></p>
        </aside>
      </div>
      ${editorFooter(label)}
    </form>`;
  }
  function readPurchaseEditor(form){
    const {supplierId,expected,status,notes}=formValues(form);
    const items=[...form.querySelectorAll('[data-line]')].map(row=>({
      productId:row.querySelector('[data-line-product]').value,
      quantity:row.querySelector('[data-line-qty]').value,
      unitCost:row.querySelector('[data-line-cost]').value,
    }));
    return {supplierId,expected,status,notes,items};
  }
  function savePurchasePage(form){
    const {supplierId,expected,status,notes}=form.elements;
    Store.createPurchase({supplierId:supplierId.value,expected:expected.value,status:status.value,notes:notes.value,items:collectLines(form,true)});
    leaveEditor(true);
    toast(status.value==='Draft'?'Purchase draft saved.':'Purchase order created.');
  }
  function updatePurchaseEstimate(){
    const form=document.getElementById('purchase-editor-form');
    if(!form)return;
    const items=[...form.querySelectorAll('[data-line]')].map(row=>{
      const quantity=row.querySelector('[data-line-qty]').valueAsNumber;
      const cost=row.querySelector('[data-line-cost]').valueAsNumber;
      return {quantity:Number.isFinite(quantity)&&quantity>0?quantity:0,cost:Number.isFinite(cost)&&cost>=0?Math.round(cost*100):0};
    });
    form.querySelector('[data-purchase-total]').textContent=money(sum(items,l=>l.quantity*l.cost));
    form.querySelector('[data-purchase-units]').textContent=`${countLabel(sum(items,l=>l.quantity),'unit')} · ${countLabel(items.length,'line')}`;
    for(const label of form.querySelectorAll('[data-editor-submit]'))label.textContent=form.elements.status.value==='Draft'?'Save draft':'Create purchase';
  }
  function discountForm(did){const s=Store.readView(),d=s.discounts.find(d=>d.id===did)||{code:'',type:'Percent',value:10,minimum:0,limit:0,expires:'',status:'Active'};dialog(did?'Edit discount':'Create discount',`<div class="form-grid">${input('Code','code',d.code,'text','required maxlength="30"')}${select('Type','type',['Percent','Fixed'],d.type,'data-form-change="discount-type"')}${input(d.type==='Percent'?'Value (%)':`Value (${currency()})`,'value',d.type==='Percent'?d.value:(d.value/100).toFixed(2),'number',`min="${d.type==='Percent'?'1':'0.01'}" step="${d.type==='Percent'?'1':'0.01'}" required`)}${amountInput('Minimum spend','minimum',d.minimum)}${input('Usage limit (0 = unlimited)','limit',d.limit,'number','min="0" required')}${input('Expiry date','expires',d.expires,'date')}${select('Status','status',['Active','Disabled'],d.status)}</div>`,data=>{const value=Object.fromEntries(data);value.value=value.type==='Fixed'?Store.money(value.value):Number(value.value);value.minimum=Store.money(value.minimum);Store.saveDiscount(value,did);modal.close();render();toast('Discount saved.');},'Save discount');}
  function categoryForm(cid){
    const s=Store.readView(),c=s.categories.find(c=>c.id===cid)||{name:'',description:''};
    const automatic=categoryAutoImages(categoryProducts(s,c.id));
    dialog(cid?'Edit category':'New category',`<div class="category-form-fields">
      ${input('Category name','name',c.name,'text','required maxlength="80"')}
      ${area('Description','description',c.description)}
    </div>${mediaField('category',c.mediaIds??null,automatic)}`,data=>{
      const {imageSelection,...values}=Object.fromEntries(data);
      Store.saveCategory({...values,mediaIds:readImageSelection(imageSelection)},cid);
      modal.close();
      render();
      toast('Category saved.');
    },cid?'Save changes':'Add category',false,{icon:'grid'});
  }
  function staffForm(uid){
    const s=Store.readView(),u=s.users.find(u=>u.id===uid)||{name:'',email:'',role:'Sales',status:'Active'};
    const person=uid==='u10'?accountPerson(s):u;
    const body=`<div class="form-grid">
      ${input('Full name','name',u.name,'text','required maxlength="80"')}
      ${input('Email','email',u.email,'email','required')}
      ${select('Role','role',s.roles.map(r=>r.name),u.role)}
      ${select('Status','status',['Active','Pending','Suspended'],u.status)}
    </div>${avatarField(person)}`;
    dialog(uid?'Edit staff member':'Add staff member',body,data=>{
      Store.saveUser(profileValues(data),uid);
      modal.close();
      render();
      toast('Staff member saved.');
    });
  }
  function accountForm(){
    const person=accountPerson(Store.readView());
    dialog('Edit profile',`${input('Full name','name',person.name,'text','required maxlength="60" autocomplete="name"')}${avatarField(person)}`,data=>{
      Store.saveSettings(profileValues(data));
      modal.close();
      render();
      toast('Profile saved.');
    },'Save changes',false,{size:'compact',icon:'user'});
  }
  function roleForm(rid){const s=Store.readView(),r=s.roles.find(r=>r.id===rid)||{name:'',description:'',permissions:['sales.read']},locked=['Admin','Manager','Sales','Warehouse'].includes(r.name);dialog(rid?'Edit role':'Create role',`<div class="form-grid">${input('Role name','name',r.name,'text',`required maxlength="40" ${locked?'readonly':''}`)}${area('Description','description',r.description)}<div class="form-field full"><span class="form-label">Permissions</span>${Store.permissions.map(p=>`<label class="check"><input type="checkbox" name="permissions" value="${p}" ${r.permissions.includes(p)?'checked':''}>${permissionName[p]}</label>`).join('')}</div></div>`,data=>{const name=String(data.get('name')).trim();if(!name)throw Error('Enter a role name.');Store.mutate(s=>{if(s.roles.some(r=>r.id!==rid&&r.name.toLowerCase()===name.toLowerCase()))throw Error('This role already exists.');const value={name,description:String(data.get('description')),permissions:data.getAll('permissions'),color:'violet'},old=s.roles.find(r=>r.id===rid);if(old){const before=old.name;Object.assign(old,value);for(const u of s.users)if(u.role===before)u.role=name;for(const i of s.invitations)if(i.role===before)i.role=name;}else s.roles.push({...value,id:Store.id()});});modal.close();render();toast('Role saved.');});}
  function invitationForm(){const s=Store.readView();dialog('Invite a teammate',`<div class="form-grid">${input('Email','email','','email','required')}${select('Role','role',s.roles.map(r=>r.name),'Sales')}</div><p class="small">Local invitation preview. No email is sent.</p>`,data=>{const email=String(data.get('email')).trim().toLowerCase();Store.mutate(s=>{if(s.users.some(u=>u.email===email)||s.invitations.some(i=>i.email===email&&i.status==='Pending'))throw Error('This person is already a teammate or has a pending invitation.');s.invitations.push({id:Store.id(),email,role:data.get('role'),status:'Pending',sent:Store.now()});});modal.close();render();toast('Invitation added to preview.');},'Create invitation');}

  function collectLines(form,purchase=false){return [...form.querySelectorAll('[data-line]')].map(row=>({productId:row.querySelector('[data-line-product]').value,quantity:Number(row.querySelector('[data-line-qty]').value),...(purchase?{unitCost:Store.money(row.querySelector('[data-line-cost]').value)}:{})}));}
  function orderInput(form){const data=new FormData(form);return {...Object.fromEntries(data),items:collectLines(form),shipping:Store.money(data.get('shipping'))};}
  function updateLinePhoto(row,p){
    const photo=row.querySelector('[data-line-photo]');
    if(photo&&photo.dataset.sku!==p.sku){
      photo.dataset.sku=p.sku;
      photo.innerHTML=productPhoto(p);
    }
  }
  function updateEstimate(){
    const form=document.getElementById('order-form');if(!form)return;
    const s=Store.readView(),rows=[...form.querySelectorAll('[data-line]')];
    form.querySelector('.form-error').textContent='';
    const buyer=customer(s,form.elements.customerId.value);
    const preview=form.querySelector('[data-order-customer]');
    if(preview.dataset.buyer!==buyer.id){
      preview.dataset.buyer=buyer.id||'';
      preview.innerHTML=buyer.id?customerPreview(buyer):'';
    }
    const draft=form.elements.status.value==='Draft';
    const warning=form.querySelector('[data-order-warning]');
    warning.hidden=true;
    for(const row of rows){const p=product(s,row.querySelector('[data-line-product]').value),qty=Number(row.querySelector('[data-line-qty]').value);updateLinePhoto(row,p);row.querySelector('[data-line-price]').textContent=money(p.price||0);row.querySelector('[data-line-stock]').textContent=`${p.stock||0} available`;row.querySelector('[data-line-total]').textContent=money((p.price||0)*(Number.isFinite(qty)?qty:0));}
    const target=document.getElementById('order-estimate');
    try{
      const q=Store.quoteOrder(orderInput(form)),units=rows.reduce((n,row)=>n+Number(row.querySelector('[data-line-qty]').value),0);
      target.innerHTML=`<div class="summary-total"><span>Order total</span><strong>${money(q.total)}</strong><small>${units} ${units===1?'item':'items'} · ${rows.length} product ${rows.length===1?'line':'lines'}</small></div><div class="summary-breakdown">${[['Subtotal',q.subtotal],['Discount',-q.discount],['Tax',q.tax],['Shipping',q.shipping]].map(([label,value])=>`<div><span>${label}</span><strong>${money(value)}</strong></div>`).join('')}</div>`;
      const short=!draft&&q.items.find(line=>product(s,line.productId).stock<line.quantity);
      if(short){
        const available=product(s,short.productId).stock;
        warning.textContent=`${short.name}: only ${countLabel(available,'unit')} in stock. Reduce the quantity or save a draft.`;
        warning.hidden=false;
      }
    }catch(err){target.innerHTML=`<p class="estimate-error">${esc(err.message)}</p>`;}
    form.querySelector('[data-stock-note] span').textContent=draft?'A draft keeps your stock unchanged.':'Confirming this order deducts stock.';
    form.querySelector('[data-order-submit]').textContent=draft?'Save draft':'Create order';
  }
  function updateLineTotals(){updateEstimate();updatePurchaseEstimate();}
  function addLine(purchase){
    const container=document.getElementById(purchase?'purchase-lines':'order-lines');
    const n=Math.max(-1,...[...container.querySelectorAll('[data-line]')].map(r=>Number(r.dataset.line)))+1;
    container.insertAdjacentHTML('beforeend',orderLine(Store.readView(),n,purchase));
    if(purchase)container.lastElementChild.querySelector('[data-line-product]').focus();
    updateLineTotals();
    queueFeather();
  }
  function updateReturnCredit(){const form=document.getElementById('app-form'),s=Store.readView(),o=s.orders.find(o=>o.id===form.elements.orderId?.value);if(!o)return;const gross=o.items.reduce((n,l)=>n+l.unitPrice*Number(form.elements[`return-${l.productId}`]?.value||0),0),amount=Math.min(Store.payable(s,o),o.subtotal?Math.round((o.total-o.shipping)*gross/o.subtotal):0);form.elements.amount.value=(amount/100).toFixed(2);}
  function invoice(oid){const s=Store.readView(),o=s.orders.find(o=>o.id===oid);if(!o)return;const c=customer(s,o.customerId);download(`${o.number}-summary.html`,`<!doctype html><html lang="en"><meta charset="utf-8"><title>${esc(o.number)} · Order summary</title><style>body{font:15px/1.6 system-ui;max-width:800px;margin:48px auto;padding:24px;color:#000}h1{font-size:28px}header{display:flex;justify-content:space-between;gap:32px}table{width:100%;border-collapse:collapse;margin:28px 0}td,th{text-align:left;padding:12px;border-bottom:1px solid #ddd}small{display:block}footer{margin-top:36px}section{margin-left:auto;max-width:320px}section div{display:flex;justify-content:space-between;padding:5px 0}@media print{body{margin:0}}</style><header><div><h1>${esc(s.settings.workspace)}</h1><p>${esc(s.settings.address)}</p><p>${esc(c.name)}<br>${esc(c.email)}<br>${esc(c.address)}</p></div><div><h2>Order summary</h2><strong>${esc(o.number)}</strong><p>${date(o.date)}<br>${esc(o.status)} · ${esc(Store.paymentStatus(s,o))}</p></div></header><table><thead><tr><th>Product</th><th>Quantity</th><th>Unit price</th><th>Total</th></tr></thead><tbody>${o.items.map(l=>`<tr><td>${esc(l.name)}<small>${esc(l.sku)}</small></td><td>${l.quantity}</td><td>${money(l.unitPrice)}</td><td>${money(l.unitPrice*l.quantity)}</td></tr>`).join('')}</tbody></table><section>${[['Subtotal',o.subtotal],['Discount',-o.discount],['Tax',o.tax],['Shipping',o.shipping],['Order total',o.total],['Return credits',-Store.credits(s,o.id)],['Net payments',Store.paid(s,o.id)],['Outstanding',Store.balance(s,o)]].map(([label,value])=>`<div><span>${label}</span><strong>${money(value)}</strong></div>`).join('')}</section><footer><p>${esc(o.notes)}</p><p>${esc(s.settings.invoiceNote)}</p><small>Demo order summary · ${esc(s.settings.currency)} · Not a tax invoice or payment receipt.</small></footer></html>`,'text/html');}
  function exportData(type){const s=Store.readView();let rows,name=type;
    if(type==='orders')rows=[['Order','Customer','Channel','Status','Payment status','Total','Credit','Outstanding','Currency','Date'],...orderList(s).map(o=>[o.number,customer(s,o.customerId).name,o.channel,o.status,Store.paymentStatus(s,o),o.total/100,Store.credits(s,o.id)/100,Store.balance(s,o)/100,currency(),o.date])];
    if(type==='payments')rows=[['Reference','Order','Type','Amount','Currency','Method','Date'],...s.payments.filter(p=>(ui.status==='All'||ui.status===p.type)&&matches(p.reference,s.orders.find(o=>o.id===p.orderId)?.number,customer(s,s.orders.find(o=>o.id===p.orderId)?.customerId).name)).map(p=>[p.reference,s.orders.find(o=>o.id===p.orderId).number,p.type,p.amount/100,currency(),p.method,p.date])];
    if(type==='products')rows=[['sku','name','category','price','cost','stock','reorder','variant','status'],...s.products.filter(p=>matches(p.name,p.sku,p.variant)&&(ui.category==='All'||p.categoryId===ui.category)&&(ui.status==='All'||p.status===ui.status)).map(p=>[p.sku,p.name,s.categories.find(c=>c.id===p.categoryId).name,p.price/100,p.cost/100,p.stock,p.reorder,p.variant,p.status])];
    if(type==='customers')rows=[['Name','Email','Phone','Segment','Status','Orders','Net order value','Outstanding','Currency'],...customerList(s).map(c=>{const x=customerStats(s,c.id);return[c.name,c.email,c.phone,c.segment,c.status,x.orders,x.spent/100,x.balance/100,currency()];})];
    if(type==='movements')rows=[['SKU','Product','Type','Quantity','Balance','Reference','Note','Date'],...s.movements.filter(m=>matches(product(s,m.productId).name,product(s,m.productId).sku,m.reference,m.note)&&(ui.status==='All'||ui.status===m.type)).map(m=>[product(s,m.productId).sku,product(s,m.productId).name,m.type,m.quantity,m.balance,m.reference,m.note,m.date])];
    if(type==='sales-report')rows=[['Order','Date','Channel','Gross order value','Credits','Net order value','Outstanding','Currency'],...activeOrders(s).map(o=>[o.number,o.date,o.channel,o.total/100,Store.credits(s,o.id)/100,(o.total-Store.credits(s,o.id))/100,Store.balance(s,o)/100,currency()])];
    if(type==='product-report')rows=[['SKU','Product','Units sold','Returned','Item sales before returns','Current stock','Currency'],...productReportRows(s).filter(p=>matches(p.name,p.sku,p.variant)).map(p=>[p.sku,p.name,p.sold,p.returned,p.revenue/100,p.stock,currency()])];
    if(rows){download(`${name}-${Store.day()}.csv`,'\ufeff'+csv(rows),'text/csv;charset=utf-8');toast('CSV exported with the current filters.');}}
  function parseCSV(raw){const text=raw.replace(/^\ufeff/,''),rows=[];let row=[],value='',quoted=false;for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){value+='"';i++;}else quoted=!quoted;}else if(!quoted&&c===','){row.push(value);value='';}else if(!quoted&&(c==='\n'||c==='\r')){if(c==='\r'&&text[i+1]==='\n')i++;row.push(value);if(row.some(v=>v.trim()))rows.push(row);row=[];value='';}else value+=c;}if(quoted)throw Error('The CSV has an unclosed quoted field.');row.push(value);if(row.some(v=>v.trim()))rows.push(row);const headers=rows.shift()?.map(h=>h.trim().toLowerCase());if(!headers||!['sku','name','category','price'].every(k=>headers.includes(k)))throw Error('CSV headers must include sku, name, category and price.');if(rows.length<1||rows.length>500)throw Error('Import between 1 and 500 products at a time.');return rows.map(r=>{if(r.length!==headers.length)throw Error('Every CSV row must match the header columns.');return Object.fromEntries(headers.map((key,i)=>[key,r[i].trim()]));});}
  async function readImport(file,backup=false){if(!file)return;try{if(file.size>(backup?6:2)*1024*1024)throw Error(backup?'Choose a backup smaller than 6 MB.':'Choose a CSV smaller than 2 MB.');const raw=await file.text();if(backup){const data=JSON.parse(raw);if(!Store.valid(data))throw Error('This is not a valid Glass Sales v2 backup.');confirm('Restore backup?','This replaces the sales demo data in this browser. Export your current backup first if you need it.',()=>{Store.restoreBackup(data);editorDrafts.clear();ui=blank();toast('Backup restored.');},'Restore backup');}else{const rows=parseCSV(raw);dialog('Review product import',`<p>${rows.length} new products. Existing SKUs are rejected. Categories must already exist. Amounts use ${esc(currency())}.</p><div class="table-scroll"><table class="data-table"><thead><tr><th>SKU</th><th>Name</th><th>Category</th><th>Price</th></tr></thead><tbody>${rows.slice(0,5).map(r=>`<tr><td>${esc(r.sku)}</td><td>${esc(r.name)}</td><td>${esc(r.category)}</td><td>${esc(r.price)}</td></tr>`).join('')}</tbody></table></div><p class="small">Columns: sku, name, category, price; optional cost, stock, reorder, variant. Opening stock is logged in Stock Movements.</p>`,()=>{Store.importProducts(rows);modal.close();render();toast(`${rows.length} products imported.`);},'Import products',false,{size:'wide',icon:'upload'});}}catch(err){toast(err.message,true);}}
  function editorRoute(kind,pid){
    const parent=routes.find(r=>r.view==='catalog'&&r.label===(kind==='product'?'Products':'Purchase Orders'));
    const hash=pid?`${parent.hash}/edit/${encodeURIComponent(pid)}`:`${parent.hash}/new`;
    return {...parent,hash,editor:kind,id:pid};
  }
  function matchRoute(hash){
    const productEdit=hash.match(/^#catalog\/products\/edit\/([0-9a-zA-Z_-]{1,80})$/);
    if(productEdit)return editorRoute('product',productEdit[1]);
    if(hash==='#catalog/products/new')return editorRoute('product');
    if(hash==='#catalog/purchase-orders/new')return editorRoute('purchase');
    if(hash===chartsRoute.hash)return chartsRoute;
    return routes.find(r=>r.hash===hash)||routes[0];
  }
  function navigateRoute(next,filters=null){
    pendingRoute=next;
    pendingFilters=filters;
    nav.navigate(next.view,next.label);
  }
  function navigate(view,label,filters=null){
    const next=routes.find(r=>r.view===view&&r.label===label);
    if(next)navigateRoute(next,filters);
  }
  function openFullEditor(trigger){
    const {editor,id}=trigger.dataset,next=editorRoute(editor,id||undefined);
    const {imageSelection,...basic}=formValues(trigger.closest('form'));
    const draft=editor==='purchase'?quickPurchaseDraft(Store.readView(),basic):basic;
    const mediaIds=readImageSelection(imageSelection);
    if(editor==='product'&&mediaIds!==null)draft.mediaIds=mediaIds;
    editorDrafts.set(next.hash,{...editorDrafts.get(next.hash),...draft});
    modal.close();
    navigateRoute(next);
  }
  function cacheEditorDraft(){
    if(!route.editor)return;
    const form=content.querySelector('[data-editor-route]');
    if(form?.dataset.editorRoute!==route.hash)return;
    editorDrafts.set(route.hash,route.editor==='product'?readProductEditor(form):readPurchaseEditor(form));
  }
  function leaveEditor(discard=false){
    const {hash,view,label}=route;
    navigate(view,label);
    if(discard)editorDrafts.delete(hash);
  }
  const actions={
    command:()=>focusSearch(), 'close-dialog':el=>el.closest('dialog').close(),prev:()=>{ui.page--;render({resetListScroll:true});},next:()=>{ui.page++;render({resetListScroll:true});},
    'go-order':()=>navigate('sales','Create Order'),
    'go-charts':()=>navigateRoute(chartsRoute,{period:ui.period}),
    'go-components':()=>navigate('admin','Components'),
    'go-fulfillment':()=>navigate('sales','Orders',{status:'Processing'}),
    'go-stock-alerts':()=>navigate('catalog','Inventory',{status:'Needs restock'}),
    'go-incoming':()=>navigate('catalog','Purchase Orders',{status:'Ordered'}),
    'view-balances':viewBalances,
    'product-detail':el=>productDetail(el.dataset.id),
    'supplier-detail':el=>supplierDetail(el.dataset.id),
    'return-reference':el=>{if(modal.open)modal.close();navigate('sales','Returns',{search:el.dataset.id,status:'All'});},
    'customer-orders':el=>{if(modal.open)modal.close();navigate('sales','Orders',{search:el.dataset.id,status:'All',channel:'All'});},
    'status-filter':el=>{ui.status=el.dataset.value;ui.page=1;render({resetListScroll:true});content.querySelector('.view-tab[aria-pressed=true]')?.focus({preventScroll:true});},
    'catalog-view':el=>{
      if(catalogView===el.dataset.value)return;
      catalogView=el.dataset.value;
      ui.pageSize=catalogPageSizes[catalogView];
      ui.page=1;
      render({resetListScroll:true});
      content.querySelector('.view-toggle [aria-pressed=true]')?.focus({preventScroll:true});
    },
    'go-orders':()=>navigate('sales','Orders'), 'go-payments':()=>navigate('sales','Payments'),'go-stock':()=>navigate('catalog','Inventory'),'go-purchases':()=>navigate('catalog','Purchase Orders'),
    'order-detail':el=>orderDetail(el.dataset.id),payment:el=>paymentForm(el.dataset.id),return:el=>returnForm(el.dataset.id),invoice:el=>invoice(el.dataset.id),
    'order-transition':el=>{const {id,next}=el.dataset;if(next==='Cancelled')confirm('Cancel this order?','Confirmed stock will be restored and any recorded payment will be refunded in the demo ledger.',()=>{Store.transitionOrder(id,next);toast('Order cancelled.');},'Cancel order');else{Store.transitionOrder(id,next);orderDetail(id);render();toast(`Order marked ${next.toLowerCase()}.`);}},
    discount:el=>discountForm(el.dataset.id),product:el=>productForm(el.dataset.id),adjust:el=>stockForm(el.dataset.id),
    'open-full-editor':openFullEditor,'editor-back':()=>leaveEditor(),'discard-editor':()=>leaveEditor(true),
    'choose-product-images':chooseProductImages,'select-media':toggleMedia,
    'choose-form-images':chooseFormImages,'reset-form-images':resetFormImages,
    'preview-product-image':el=>{
      const image=Store.mediaImage(el.dataset.id);
      if(!image)return;
      modal.querySelector('.product-hero-photo').innerHTML=imageTag(image,image.name);
      for(const sibling of el.parentElement.children)sibling.setAttribute('aria-pressed',String(sibling===el));
    },
    'upload-media':()=>mediaModal.querySelector('[data-media-upload]').click(),
    'add-variant':el=>addVariant(el.closest('form')),
    'remove-variant':el=>{
      const form=el.closest('form');
      el.closest('[data-variant-row]').remove();
      form.querySelector('[data-action=add-variant]').focus({preventScroll:true});
      queueFeather();
    },
    'set-product-cover':el=>{
      const form=el.closest('form'),id=el.dataset.id;
      setEditorImages(form,[id,...editorImageIds(form).filter(key=>key!==id)]);
      form.querySelector('[data-action=choose-product-images]').focus({preventScroll:true});
    },
    'remove-product-image':el=>{
      const form=el.closest('form');
      setEditorImages(form,editorImageIds(form).filter(key=>key!==el.dataset.id));
      form.querySelector('[data-action=choose-product-images]').focus({preventScroll:true});
    },
    category:el=>categoryForm(el.dataset.id),'delete-category':el=>confirm('Delete category?','A category can only be deleted when no products use it.',()=>{Store.mutate(s=>{if(s.products.some(p=>p.categoryId===el.dataset.id))throw Error('Reassign all products to another category before deleting this category.');s.categories=s.categories.filter(c=>c.id!==el.dataset.id);});toast('Category deleted.');},'Delete category'),
    'open-category':el=>navigate('catalog','Products',{category:el.dataset.id}),supplier:el=>supplierForm(el.dataset.id),purchase:()=>purchaseForm(),'purchase-detail':el=>purchaseDetail(el.dataset.id),
    'purchase-transition':el=>{const {id,next}=el.dataset;confirm(next==='Received'?'Receive all goods?':'Update purchase?',next==='Received'?'This adds all purchase quantities to stock and updates average unit cost. Each purchase can be received once.':`Mark this purchase ${next.toLowerCase()}?`,()=>{Store.transitionPurchase(id,next);toast(`Purchase ${next.toLowerCase()}.`);},next==='Received'?'Receive goods':'Confirm');},
    customer:el=>customerForm(el.dataset.id),'customer-detail':el=>customerDetail(el.dataset.id),'open-segment':el=>navigate('customers','All Customers',{segment:el.dataset.segment}),
    staff:el=>staffForm(el.dataset.id),role:el=>roleForm(el.dataset.id),'delete-role':el=>confirm('Delete role?','Roles assigned to staff or pending invitations cannot be deleted.',()=>Store.mutate(s=>{const r=s.roles.find(r=>r.id===el.dataset.id);if(!r||['Admin','Manager','Sales','Warehouse'].includes(r.name)||s.users.some(u=>u.role===r.name)||s.invitations.some(i=>i.role===r.name&&i.status==='Pending'))throw Error('This role is still in use.');s.roles=s.roles.filter(r=>r.id!==el.dataset.id);s.invitations=s.invitations.filter(i=>i.role!==r.name);}), 'Delete role'),
    invite:()=>invitationForm(),'revoke-invite':el=>confirm('Revoke invitation?','Remove this local invitation record.',()=>Store.mutate(s=>{s.invitations=s.invitations.filter(i=>i.id!==el.dataset.id);}), 'Revoke'),
    'read-all':()=>{Store.mutate(s=>s.notifications.forEach(n=>n.unread=false));render();toast('Notifications marked read.');},
    'notice-read':el=>{Store.mutate(s=>{const n=s.notifications.find(n=>n.id===el.dataset.id);n.unread=!n.unread;});render();},'notice-archive':el=>{Store.mutate(s=>{const n=s.notifications.find(n=>n.id===el.dataset.id);n.archived=!n.archived;});render();},
    backup:()=>download(`glass-sales-backup-${Store.day()}.json`,JSON.stringify(Store.read(),null,2),'application/json'),
    reset:()=>confirm('Reset sample data?','This replaces local sales demo changes with a fresh sample dataset. Export a backup first if needed.',()=>{Store.reset();editorDrafts.clear();ui=blank();toast('Sample data restored.');},'Reset data'),
    'demo-remove':()=>confirm('Remove item?','This preview shows the confirmation used before removing an item.',()=>toast('Example item removed.'),'Remove item'),
    'demo-toast':()=>toast('Your changes were saved.'),'demo-error':()=>toast('Example error: check the required fields.',true),'demo-modal':()=>dialog('Stock movement details','<p class="dialog-message">A movement records the quantity change, stock balance and source reference.</p>',null,'',false,{size:'compact',icon:'layers'}),
    'quantity-step':el=>{const field=el.closest('[data-line]').querySelector('[data-line-qty]'),current=Number(field.value);field.value=String(Math.max(1,Math.min(100000,(Number.isFinite(current)&&current>=1?Math.floor(current):1)+Number(el.dataset.step))));updateLineTotals();},
    'add-order-line':()=>addLine(false),'add-purchase-line':()=>addLine(true),'remove-line':el=>{const row=el.closest('[data-line]');if(row.parentElement.children.length===1)throw Error('Keep at least one item.');row.remove();updateLineTotals();queueFeather();},
  };
  function onAction(e){
    const el=e.target.closest('[data-action]');
    if(!el||el.disabled)return;
    try{
      const action=el.dataset.action;
      if(action.startsWith('export-'))exportData(action.slice(7));
      else actions[action]?.(el);
    }catch(err){
      const message=el.closest('form')?.querySelector('.form-error')||el.closest('dialog')?.querySelector('.form-error');
      if(message)message.textContent=err.message;
      else toast(err.message,true);
    }
  }
  for(const host of [content,modal,mediaModal])host.addEventListener('click',onAction);
  content.addEventListener('submit',e=>{
    e.preventDefault();
    const form=e.target;
    try{
      if(form.id==='order-form'){
        const oid=Store.createOrder(orderInput(form));
        navigate('sales','Orders');orderDetail(oid);toast('Order created.');
      }else if(form.id==='settings-form'){
        const d=new FormData(form);
        Store.saveSettings({...profileValues(d),shippingDefault:Store.money(d.get('shippingDefault')),compact:d.has('compact'),motion:d.has('motion')});
        render();toast('Settings saved.');
      }else if(form.dataset.editorRoute===route.hash){
        if(form.id==='product-editor-form')saveProductPage(form);
        else if(form.id==='purchase-editor-form')savePurchasePage(form);
      }
    }catch(err){
      const target=form.querySelector('.form-error');
      target.textContent=err.message;
      if(form.dataset.editorRoute)target.focus();
      queueFeather();
    }
  });
  content.addEventListener('reset',e=>{if(e.target.id!=='order-form')return;setTimeout(()=>{const rows=[...e.target.querySelectorAll('[data-line]')];rows.slice(1).forEach(row=>row.remove());const shipping=e.target.elements.shipping;shipping.dataset.shippingDefault=String(Store.money(shipping.defaultValue));updateEstimate();queueFeather();},0);});
  content.addEventListener('input',e=>{if(e.target.matches('input[data-filter]')){const pos=e.target.selectionStart;ui[e.target.dataset.filter]=e.target.value;ui.page=1;render({resetListScroll:true});const input=content.querySelector('input[data-filter]');input?.focus();if(input?.type==='text')input.setSelectionRange(pos,pos);}else if(e.target.closest('#order-form'))updateEstimate();else if(e.target.closest('#purchase-editor-form')&&!e.target.matches('[data-line-product]'))updatePurchaseEstimate();});
  content.addEventListener('change',e=>{const el=e.target;if(el.matches('select[data-filter]')){
      const key=el.dataset.filter;
      ui[key]=el.value;
      if(route.label==='Products'&&key==='pageSize')catalogPageSizes[catalogView]=Number(el.value);
      ui.page=1;
      render({resetListScroll:true});
      content.querySelector(`select[data-filter="${key}"]`)?.focus({preventScroll:true});
    }else if(el.id==='product-import')readImport(el.files[0]);else if(el.id==='restore-backup')readImport(el.files[0],true);else if(el.closest('#order-form')){
      if(el.name==='channel'){
        const shipping=el.form.elements.shipping;
        const lastDefault=Number(shipping.dataset.shippingDefault);
        const nextDefault=el.value==='In store'?0:Store.readView().settings.shippingDefault;
        if(shipping.validity.valid&&Math.round(shipping.valueAsNumber*100)===lastDefault)shipping.value=(nextDefault/100).toFixed(2);
        shipping.dataset.shippingDefault=String(nextDefault);
      }
      updateEstimate();
    }else if(el.closest('#purchase-editor-form')){
      if(el.matches('[data-line-product]')){
        const row=el.closest('[data-line]'),p=product(Store.readView(),el.value);
        updateLinePhoto(row,p);
        row.querySelector('[data-line-cost]').value=decimal(p.cost);
      }
      updatePurchaseEstimate();
    }});
  modal.addEventListener('input',e=>{if(e.target.matches('[data-return-qty]'))updateReturnCredit();});
  modal.addEventListener('change',e=>{const el=e.target;if(el.dataset.formChange==='payment-order')paymentForm(el.value);if(el.dataset.formChange==='return-order')returnForm(el.value);if(el.dataset.formChange==='discount-type'){const fixed=el.value==='Fixed',field=modal.querySelector('[name=value]');field.value=fixed?'5.00':'10';field.min=fixed?'.01':'1';field.step=fixed?'.01':'1';modal.querySelector(`label[for="${field.id}"]`).textContent=fixed?`Value (${currency()})`:'Value (%)';}});

  // Inspect the existing daily values without adding an animation loop.
  const chartData=new WeakMap();
  function chartPoints(chart){if(!chartData.has(chart))chartData.set(chart,JSON.parse(chart.dataset.chartPoints));return chartData.get(chart);}
  function inspectChart(chart,index,announce=false){
    const points=chartPoints(chart);index=Math.max(0,Math.min(points.length-1,index));const p=points[index];
    chart.dataset.activePoint=String(index);chart.classList.add('is-inspecting');
    const guide=chart.querySelector('[data-chart-guide]');guide.setAttribute('x1',p.x);guide.setAttribute('x2',p.x);
    const marker=chart.querySelector('[data-chart-active-dot]');marker.style.left=`${p.x/6}%`;marker.style.top=`${p.y/2}%`;
    const tooltip=chart.querySelector('[data-chart-tooltip]');tooltip.hidden=false;tooltip.style.setProperty('--tooltip-left',`${p.x/6}%`);tooltip.style.setProperty('--tooltip-top',`${p.y/2}%`);tooltip.dataset.placement=p.y<72?'below':'above';
    chart.querySelector('[data-chart-date]').textContent=p.label;chart.querySelector('[data-chart-value]').textContent=money(p.value);
    if(announce)chart.querySelector('[data-chart-announcement]').textContent=`${p.label}: ${money(p.value)}`;
  }
  function closeChart(chart){chart.classList.remove('is-inspecting');chart.querySelector('[data-chart-tooltip]').hidden=true;}
  function inspectPointer(e){const canvas=e.target.closest('[data-chart-canvas]');if(!canvas)return;const chart=canvas.closest('[data-sales-chart]'),rect=canvas.getBoundingClientRect();if(!rect.width)return;const points=chartPoints(chart),index=Math.max(0,Math.min(points.length-1,Math.round(((e.clientX-rect.left)/rect.width*600-10)/580*(points.length-1))));if(chart.dataset.activePoint!==String(index)||!chart.classList.contains('is-inspecting'))inspectChart(chart,index);}
  content.addEventListener('pointermove',inspectPointer);
  content.addEventListener('pointerdown',e=>{inspectPointer(e);if(!e.target.closest('[data-sales-chart]'))for(const c of content.querySelectorAll('[data-sales-chart].is-inspecting'))closeChart(c);});
  content.addEventListener('pointerout',e=>{const canvas=e.target.closest('[data-chart-canvas]');if(!canvas||e.pointerType==='touch'||canvas.contains(e.relatedTarget))return;const chart=canvas.closest('[data-sales-chart]');if(document.activeElement!==chart)closeChart(chart);});
  content.addEventListener('focusin',e=>{if(e.target.matches('[data-sales-chart]')&&!e.target.classList.contains('is-inspecting'))inspectChart(e.target,0);});
  content.addEventListener('focusout',e=>{if(e.target.matches('[data-sales-chart]')&&!e.target.contains(e.relatedTarget))closeChart(e.target);});
  content.addEventListener('keydown',e=>{const chart=e.target.closest('[data-sales-chart]');if(!chart)return;const max=chartPoints(chart).length-1,current=Number(chart.dataset.activePoint||0);const next={ArrowLeft:current-1,ArrowRight:current+1,Home:0,End:max}[e.key];if(next!==undefined){e.preventDefault();inspectChart(chart,next,true);}else if(e.key==='Escape'){e.preventDefault();closeChart(chart);}});

  const pages={'Dashboard':dashboard,'Sales Reports':salesReport,'Product Reports':productReport,'Activity':activityPage,'Orders':ordersPage,'Create Order':orderForm,'Payments':paymentsPage,'Returns':returnsPage,'Discounts':discountsPage,'Products':productsPage,'Categories':categoriesPage,'Inventory':inventoryPage,'Stock Movements':movementsPage,'Suppliers':suppliersPage,'Purchase Orders':purchasesPage,'All Customers':customersPage,'Segments':segmentsPage,'Team Members':staffPage,'Roles & Permissions':rolesPage,'Invitations':invitationsPage,'Notifications':notificationsPage,'Settings':settingsPage,'Components':componentsPage};
  let featherFrame=0;
  function updateFeather(){featherFrame=0;const max=Math.max(0,content.scrollHeight-content.clientHeight),size=Math.min(28,Math.max(16,content.clientHeight*.05)),top=max>1&&content.scrollTop>1?Math.min(size,content.scrollTop):0,bottom=max>1&&max-content.scrollTop>1?Math.min(size,max-content.scrollTop):0;content.style.setProperty('--content-fade-top',`${top}px`);content.style.setProperty('--content-fade-bottom',`${bottom}px`);}
  function queueFeather(){if(!featherFrame)featherFrame=requestAnimationFrame(updateFeather);}
  function fitOverviewAmount(dial) {
    const amount = dial.querySelector('strong');
    // Leave room between the value and the curved rim of the inner circle.
    const availableWidth = dial.clientWidth * .58;
    const scale = Math.min(1, availableWidth / Math.max(1, amount.offsetWidth));
    amount.style.setProperty('--dial-amount-scale', scale);
  }
  const dialObserver = new ResizeObserver(([entry]) => fitOverviewAmount(entry.target.closest('.overview-dial')));

  function render(options={}){
    const current=route,pageKey=current.hash,entering=renderedPage!==pageKey,s=Store.readView();
    const enteringComponents=entering&&(current.charts||(current.label==='Components'&&renderedPage===chartsRoute.hash));
    if(!entering)cacheEditorDraft();
    const draft=editorDrafts.get(current.hash);
    const markup=current.editor==='product'?productEditorPage(s,current,draft)
      :current.editor==='purchase'?purchaseEditorPage(s,current,draft):current.charts?chartsPage(s):(pages[current.label]||dashboard)(s);
    const update=()=>{
      const previousList=entering||options.resetScroll||options.resetListScroll?null:content.querySelector('.paginated-scroll');
      const listScroll=previousList&&{top:previousList.scrollTop,left:previousList.scrollLeft};
      dialObserver.disconnect();
      content.innerHTML=markup;
      const dial = content.querySelector('.overview-dial');
      if (dial) {
        fitOverviewAmount(dial);
        dialObserver.observe(dial);
        dialObserver.observe(dial.querySelector('strong'));
      }
      if(options.resetScroll)content.scrollTop=0;
      const nextList=listScroll&&content.querySelector('.paginated-scroll');
      if(nextList){nextList.scrollTop=listScroll.top;nextList.scrollLeft=listScroll.left;}
      updateLineTotals();
      queueFeather();
      const session=document.documentElement.dataset.session;
      window.GlassMotion?.mount(content,{enter:entering&&(!session||session==='signed-in')});
      renderedPage=pageKey;
      if(entering&&current.editor)content.querySelector('[data-editor-title]')?.focus({preventScroll:true});
      if(enteringComponents){
        const heading=content.querySelector('.page-head h2');
        if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true});}
      }
    };
    if(window.GlassMotion)window.GlassMotion.swap(content,update,{enter:entering&&renderedPage!==null});else update();
  }
  function applyPreferences(){
    const s=Store.readView(),a=s.settings,photo=Store.avatarImageId(accountPerson(s));
    displayCurrency=a.currency;
    document.documentElement.dataset.accent=a.accent;
    document.documentElement.dataset.density=a.compact?'compact':'comfortable';
    document.documentElement.dataset.motion=a.motion?'full':'reduced';
    document.getElementById('account-name').textContent=a.name;
    document.getElementById('account-toggle').setAttribute('aria-label',`Account menu for ${a.name}`);
    const avatarSlot=document.getElementById('account-avatar'),key=photo||initials(a.name);
    if(avatarSlot.dataset.avatarKey!==key){
      const image=Store.mediaImage(photo);
      avatarSlot.dataset.avatarKey=key;
      avatarSlot.innerHTML=image?imageTag(image):esc(key);
    }
    window.dispatchEvent(new CustomEvent('glass:preferences'));
  }
  workspace.addEventListener('viewchange',e=>{
    const found=routes.find(r=>r.view===e.detail.view&&r.label===(e.detail.subview||workspace.dataset.subview));
    if(!found)return;
    const next=pendingRoute||found,changed=route.hash!==next.hash;
    pendingRoute=null;
    if(changed){
      cacheEditorDraft();
      if(mediaModal.open)mediaModal.close();
    }
    if(route.view!==found.view||route.label!==found.label)ui=blank(found.label==='Products'?catalogPageSizes[catalogView]:6);
    route=next;
    if(pendingFilters){Object.assign(ui,pendingFilters);ui.page=1;pendingFilters=null;}
    if(location.hash!==next.hash)history.pushState(null,'',next.hash);
    render({resetScroll:changed});
  });
  window.addEventListener('popstate',()=>navigateRoute(matchRoute(location.hash)));
  window.addEventListener('glass:datachange',applyPreferences);
  workspace.addEventListener('account:editprofile',accountForm);
  content.addEventListener('scroll',queueFeather,{passive:true});
  content.addEventListener('toggle',e=>{if(e.target.matches('.chart-values'))queueFeather();},true);
  window.addEventListener('resize',queueFeather);if(typeof ResizeObserver!=='undefined')new ResizeObserver(queueFeather).observe(content);

  const searchBox=document.getElementById('global-search'),searchInput=document.getElementById('global-search-input'),searchResults=document.getElementById('global-search-results');
  const searchLimit=8;
  const searchPages=[...routes.map(r=>({title:r.label,kind:'Page',icon:r.icon,run:()=>navigate(r.view,r.label)})),
    {title:'Data charts',kind:'Page',icon:'chart',run:()=>navigateRoute(chartsRoute)}];
  let searchEntries=[],searchSelected=-1;
  function searchMatches(query){
    const entries=searchPages.filter(page=>page.title.toLowerCase().includes(query)).slice(0,searchLimit);
    if(entries.length===searchLimit)return entries;
    const s=Store.readView();
    const customerNames=new Map(s.customers.map(c=>[c.id,c.name]));
    const addMatch=(title,kind,icon,run)=>{
      if(title.toLowerCase().includes(query))entries.push({title,kind,icon,run});
      return entries.length===searchLimit;
    };
    for(const o of s.orders){
      if(addMatch(`${o.number} · ${customerNames.get(o.customerId)??'Unknown customer'}`,'Order','cart',()=>{
        navigate('sales','Orders');orderDetail(o.id);
      }))return entries;
    }
    for(const p of s.products){
      if(addMatch(`${p.name} · ${p.sku}`,'Product','box',()=>navigate('catalog','Products',{search:p.sku})))return entries;
    }
    for(const c of s.customers){
      if(addMatch(`${c.name} · ${c.email}`,'Customer','users',()=>{
        navigate('customers','All Customers');customerDetail(c.id);
      }))return entries;
    }
    return entries;
  }
  function buildSearch(){
    searchEntries=searchMatches(searchInput.value.trim().toLowerCase());
    searchSelected=-1;
    searchInput.removeAttribute('aria-activedescendant');
    searchResults.innerHTML=searchEntries.length?searchEntries.map((x,i)=>`<div class="global-search-option" id="search-result-${i}" role="option" aria-selected="false" data-search-result="${i}">${icon(x.icon)}<span>${esc(x.title)}</span><small>${x.kind}</small></div>`).join(''):'<p class="search-empty" role="status">No results found.</p>';
    searchResults.hidden=false;
    searchInput.setAttribute('aria-expanded','true');
  }
  function openSearch(){searchBox.classList.add('is-open');buildSearch();}
  function focusSearch(){if(document.activeElement===searchInput)openSearch();else searchInput.focus();}
  function closeSearch(){searchBox.classList.remove('is-open');searchResults.hidden=true;searchInput.setAttribute('aria-expanded','false');searchInput.removeAttribute('aria-activedescendant');searchSelected=-1;}
  function runSearch(i){const entry=searchEntries[i];if(entry){closeSearch();searchInput.value='';searchInput.blur();entry.run();}}
  searchInput.addEventListener('focus',openSearch);searchInput.addEventListener('input',buildSearch);
  searchResults.addEventListener('pointerdown',e=>{const row=e.target.closest('[data-search-result]');if(row){e.preventDefault();runSearch(Number(row.dataset.searchResult));}});
  searchInput.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();closeSearch();searchInput.blur();}else if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();if(!searchEntries.length)return;searchSelected=searchSelected<0?(e.key==='ArrowDown'?0:searchEntries.length-1):(searchSelected+(e.key==='ArrowDown'?1:-1)+searchEntries.length)%searchEntries.length;for(const [i,row]of [...searchResults.querySelectorAll('[role=option]')].entries())row.setAttribute('aria-selected',i===searchSelected?'true':'false');searchInput.setAttribute('aria-activedescendant',`search-result-${searchSelected}`);searchResults.children[searchSelected]?.scrollIntoView({block:'nearest'});}else if(e.key==='Enter'){e.preventDefault();runSearch(searchSelected<0?0:searchSelected);}});
  document.addEventListener('pointerdown',e=>{if(!searchBox.contains(e.target))closeSearch();});searchBox.addEventListener('focusout',e=>{if(!searchBox.contains(e.relatedTarget))closeSearch();});
  document.addEventListener('keydown',e=>{const session=document.documentElement.dataset.session;if((!session||session==='signed-in')&&(e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();if(!modal.open&&!document.querySelector('dialog[open]'))focusSearch();}});
  window.GlassApp={version:'2.8.0',navigate,pages:Object.keys(pages)};
  applyPreferences();
  navigateRoute(matchRoute(location.hash));
})();
