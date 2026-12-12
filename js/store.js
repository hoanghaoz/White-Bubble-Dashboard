/* Sales-domain demo adapter. Integer minor units; atomic local transactions. */
(() => {
  'use strict';
  const KEY='glass-sales-dashboard:v1';
  const copy=x=>JSON.parse(JSON.stringify(x));
  const id=()=>globalThis.crypto?.randomUUID?.()||`s-${Date.now()}-${Math.random().toString(36).slice(2,9)}`;
  const now=()=>new Date().toISOString();
  const day=(offset=0)=>{const d=new Date();d.setDate(d.getDate()+offset);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
  const stamp=(offset,hour=12,minute=0)=>{
    const d=new Date();
    const latest=d.getHours()*60+d.getMinutes();
    const at=offset===0?Math.min(hour*60+minute,latest):hour*60+minute;
    return `${day(offset)}T${String(Math.floor(at/60)).padStart(2,'0')}:${String(at%60).padStart(2,'0')}:00`;
  };
  const permissions=['sales.read','sales.write','payments.write','catalog.write','inventory.write','customers.write','reports.read','team.write','settings.write'];
  const positive=(value,label,zero=false)=>{const n=Number(value);if(!Number.isSafeInteger(n)||n<(zero?0:1))throw Error(`${label} must be ${zero?'a non-negative':'a positive'} whole number.`);return n;};
  const text=(v,label,max=100)=>{const s=String(v??'').trim();if(!s||s.length>max)throw Error(`Enter ${label.toLowerCase()} (1–${max} characters).`);return s;};
  const email=v=>{const s=String(v||'').trim().toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s))throw Error('Enter a valid email address.');return s;};
  const money=v=>{const n=Number(v);if(!Number.isFinite(n)||n<0||n>1e9)throw Error('Enter a valid non-negative amount.');return Math.round((n+Number.EPSILON)*100);};
  function totals(lines,discount=0,taxRate=0,shipping=0){const subtotal=lines.reduce((n,l)=>n+l.quantity*l.unitPrice,0);const tax=Math.round((subtotal-discount)*taxRate/100),total=subtotal-discount+tax+shipping;if(![subtotal,discount,tax,shipping,total].every(n=>Number.isSafeInteger(n)&&n>=0)||discount>subtotal)throw Error('Order amounts are too large or inconsistent.');return {subtotal,discount,tax,shipping,total};}
  const active=o=>!['Draft','Cancelled'].includes(o.status);
  const credits=(s,oid)=>s.returns.filter(r=>r.orderId===oid).reduce((n,r)=>n+r.amount,0);
  const paid=(s,oid)=>s.payments.filter(p=>p.orderId===oid).reduce((n,p)=>n+(p.type==='Refund'?-p.amount:p.amount),0);
  const payable=(s,o)=>o.status==='Cancelled'?0:Math.max(0,o.total-credits(s,o.id));
  const balance=(s,o)=>!active(o)?0:Math.max(0,payable(s,o)-paid(s,o.id));
  const paymentStatus=(s,o)=>o.status==='Draft'?'Draft':o.status==='Cancelled'?(s.payments.some(p=>p.orderId===o.id&&p.type==='Refund')?'Refunded':'Cancelled'):payable(s,o)===0?'Credited':paid(s,o.id)>=payable(s,o)?'Paid':paid(s,o.id)>0?'Partial':'Unpaid';
  const movement=(s,p,qty,type,reference,note='',date=now())=>{p.stock+=qty;s.movements.unshift({id:id(),productId:p.id,quantity:qty,type,reference,note,date,balance:p.stock});};
  const log=(s,title,detail,type='system')=>{s.activity.unshift({id:id(),title,detail,type,date:now()});s.activity=s.activity.slice(0,150);};
  const nextNumber=(rows,prefix)=>`${prefix}-${Math.max(1000,...rows.map(r=>Number(String(r.number).split('-').at(-1))||0))+1}`;

  const imageLimits=Object.freeze({perFile:105000,library:1350000,perProduct:8,perCategory:3});
  const originalProfilePhoto='portrait-account';
  const sampleImages=new Map([
    ['acc-001','Everyday Tote'],['acc-002','Insulated Bottle'],['off-001','Desk Organizer'],
    ['off-002','Wireless Mouse'],['off-003','Everyday Notebook'],['hom-001','Ceramic Mug'],
    ['hom-002','Linen Cushion'],['app-001','Cotton T-shirt · Navy'],['hom-003','Art Print'],
    ['acc-003','Travel Pouch'],['app-002','Canvas Cap'],['app-002-b','Cotton T-shirt · Black'],
  ].map(([sku,name])=>[`sample-${sku}`,{
    id:`sample-${sku}`,name,sku:sku.toUpperCase(),src:`images/products/${sku}.jpg`,
    width:358,height:358,format:'JPG',source:'Sample',added:'',
  }]));
  const portraitSlug=name=>String(name||'').toLowerCase().replace(/&/g,'and').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
  for(const name of ['Emma Wilson','Liam Chen','Olivia Martin','Noah Kim','Ava Patel','Emma Thompson','Mia Nguyen','Lucas Garcia']){
    const key=portraitSlug(name),id=`portrait-${key}`;
    sampleImages.set(id,{id,name,src:`images/people/${key}.jpg`,width:192,height:192,format:'JPG',source:'Sample',kind:'Portrait',added:''});
  }
  sampleImages.set(originalProfilePhoto,{
    id:originalProfilePhoto,name:'Demo avatar',src:'images/people/demo-avatar.svg',width:192,height:192,
    format:'SVG',source:'Sample',kind:'Portrait',added:'',
  });
  const imageUrl=/^data:image\/(jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
  const validImage=x=>x&&typeof x.id==='string'&&/^image-[a-zA-Z0-9_-]{1,72}$/.test(x.id)
    &&typeof x.name==='string'&&x.name.trim().length>0&&x.name.length<=120
    &&typeof x.src==='string'&&x.src.length<=imageLimits.perFile&&imageUrl.test(x.src)
    &&['JPG','WEBP'].includes(x.format)&&x.source==='Upload'&&Number.isFinite(Date.parse(x.added))
    &&[x.width,x.height].every(n=>Number.isInteger(n)&&n>0&&n<=1024);
  const imageById=(s,key)=>sampleImages.get(key)||(s.media||[]).find(x=>x.id===key);
  const validImageIds=(s,keys,limit=imageLimits.perProduct)=>Array.isArray(keys)&&keys.length<=limit
    &&new Set(keys).size===keys.length&&keys.every(key=>typeof key==='string'&&imageById(s,key));
  const validAvatarId=(s,key)=>key===undefined||key===''||(typeof key==='string'&&!!imageById(s,key));
  function avatarImageId(person){
    if(person.avatarId!==undefined)return person.avatarId;
    if(person.id==='u10')return originalProfilePhoto;
    const key=`portrait-${portraitSlug(person.name)}`;
    return key!==originalProfilePhoto&&sampleImages.has(key)?key:'';
  }
  function mediaLibrary({portraitsFirst=false,includeOriginal=false}={}){
    const samples=[...sampleImages.values()].filter(image=>includeOriginal||image.id!==originalProfilePhoto);
    if(portraitsFirst)samples.sort((a,b)=>Number(b.kind==='Portrait')-Number(a.kind==='Portrait'));
    return [...(state.media||[]),...samples].map(image=>({...image}));
  }
  function productImageIds(p){
    if(p.mediaIds)return [...p.mediaIds];
    const key=`sample-${String(p.sku||'').toLowerCase()}`;
    return sampleImages.has(key)?[key]:[];
  }
  const legacyTeeSkus={'product-8':'APP-001','product-12':'APP-002-B'};
  const productFamily=p=>p.familyId||(p.sku&&legacyTeeSkus[p.id]===p.sku?'daymark-cotton-tee':'');
  function productVariants(s,p){
    const family=productFamily(p);
    return family?s.products.filter(x=>x.id!==p.id&&productFamily(x)===family):[];
  }

  // A rolling sample store. Orders, money and movements are generated together so
  // every report, low-stock alert and drill-down can use the same records.
  function seed(){
    const s={
      version:2, sampleVersion:2,
      settings:{
        name:'Demo User',email:'demo@example.com',workspace:'Daymark Supply',
        currency:'USD',taxRate:8.25,shippingDefault:590,accent:'Iridescent',
        compact:false,motion:true,emailUpdates:true,address:'411 Willow Row, Austin, TX 78701',
        invoiceNote:'Thank you for shopping with Daymark Supply.',
      },
      users:[],roles:[],invitations:[],products:[],categories:[],suppliers:[],customers:[],
      orders:[],payments:[],returns:[],discounts:[],purchases:[],movements:[],activity:[],notifications:[],
    };
    s.roles=[
      ['role-admin','Admin','Manages people, settings and all store operations.',permissions,'blue'],
      ['role-manager','Manager','Oversees sales, fulfillment, stock and reporting.',permissions.filter(p=>!['team.write','settings.write'].includes(p)),'violet'],
      ['role-sales','Sales','Creates orders, records payments and maintains customer profiles.',['sales.read','sales.write','payments.write','customers.write'],'slate'],
      ['role-warehouse','Warehouse','Tracks stock and manages catalog and receiving.',['sales.read','catalog.write','inventory.write'],'slate'],
    ].map(([id,name,description,rights,color])=>({id,name,description,permissions:[...rights],color}));
    s.users=[
      ['u1','Emma Wilson','emma@example.com','Manager','Active',-560,-1],
      ['u2','Liam Chen','liam@example.com','Sales','Active',-430,0],
      ['u3','Olivia Martin','olivia@example.com','Sales','Pending',-3,null],
      ['u4','Noah Kim','noah@example.com','Warehouse','Active',-295,0],
      ['u5','Ava Patel','ava@example.com','Manager','Active',-240,-2],
      ['u6','Lucas Brown','lucas.brown@example.com','Warehouse','Suspended',-200,-20],
      ['u10','Demo User','demo@example.com','Admin','Active',-600,0],
    ].map(([id,name,email,role,status,joined,seen],i)=>({
      id,name,email,role,status,joined:day(joined),
      lastActive:seen===null?'':stamp(seen,8+i,i*7),verified:status==='Active',
    }));
    s.invitations=[
      ['invite-1','olivia@example.com','Sales','Pending',-3],
      ['invite-2','samira.owens@example.com','Warehouse','Pending',-1],
      ['invite-3','noah@example.com','Warehouse','Accepted',-301],
      ['invite-4','ava@example.com','Manager','Accepted',-243],
    ].map(([id,email,role,status,offset])=>({id,email,role,status,sent:stamp(offset,10,25)}));
    s.categories=[
      ['cat-1','Accessories','Canvas carryalls, drinkware and compact organizers for the daily commute.'],
      ['cat-2','Home & Living','Soft natural textiles, glazed ceramics and small pieces for the home.'],
      ['cat-3','Office','Desk storage, stationery and tools that keep the workday organized.'],
      ['cat-4','Apparel','Everyday cotton layers and adjustable canvas caps.'],
    ].map(([id,name,description])=>({id,name,description}));
    s.suppliers=[
      ['sup-1','Northline Supply','orders@northline.example.com',4,'Active'],
      ['sup-2','Everyday Goods Co.','trade@everyday.example.com',7,'Active'],
      ['sup-3','Studio Wholesale','stock@studiowholesale.example.com',9,'Active'],
      ['sup-4','Common Thread Textiles','trade@commonthread.example.com',12,'Active'],
      ['sup-5','Fieldstone Trading','orders@fieldstone.example.com',14,'Archived'],
    ].map(([id,name,email,leadDays,status],i)=>({id,name,email,leadDays,status,phone:`+1 (512) 555-01${80+i}`}));
    const inventory=[
      ['Everyday Tote','ACC-001','cat-1',2490,1100,'sup-1','Natural',82,12,'Heavyweight natural canvas with wide straps, a flat base and an inside pocket. Sized for daily groceries, books or a laptop sleeve.'],
      ['Insulated Bottle','ACC-002','cat-1',3290,1500,'sup-1','Ocean / 500 ml',56,10,'A double-wall stainless steel bottle with a textured ocean-blue finish and a screw-top lid.'],
      ['Desk Organizer','OFF-001','cat-3',1890,800,'sup-3','Oak',28,8,'A low solid-oak tray with separate compartments for pens, clips and small desk accessories.'],
      ['Wireless Mouse','OFF-002','cat-3',3990,2100,'sup-3','Graphite',31,8,'Compact graphite mouse with a low-profile shape, quiet buttons and a wireless receiver.'],
      ['Everyday Notebook','OFF-003','cat-3',1290,450,'sup-3','A5 / Dotted',87,15,'Indigo hardcover notebook with dotted pages, a lay-flat binding and a ribbon marker.'],
      ['Ceramic Mug','HOM-001','cat-2',1690,650,'sup-2','Cream',5,10,'A cream-glazed stoneware mug with a rounded handle and a softly speckled finish.'],
      ['Linen Cushion','HOM-002','cat-2',2990,1400,'sup-4','Sand',4,6,'Sand-colored linen cushion with a concealed zip and textured weave. Insert included.'],
      ['Cotton T-shirt','APP-001','cat-4',2290,950,'sup-4','Navy / Medium',21,8,'Relaxed medium-weight cotton crewneck in navy with a straight hem.'],
      ['Art Print','HOM-003','cat-2',1990,700,'sup-3','A4',2,6,'A geometric A4 print in ochre and blue, presented in a narrow oak frame.'],
      ['Travel Pouch','ACC-003','cat-1',1490,550,'sup-1','Sage',0,8,'Sage fabric zip pouch for chargers and toiletries, with an easy-clean lining.'],
      ['Canvas Cap','APP-002','cat-4',1990,800,'sup-4','Stone',26,8,'Soft six-panel canvas cap with a curved brim and an adjustable metal clasp.'],
      ['Cotton T-shirt','APP-002-B','cat-4',2290,950,'sup-4','Black / Large',9,8,'Relaxed medium-weight cotton crewneck in black with a straight hem.'],
    ];
    s.products=inventory.map(([name,sku,categoryId,price,cost,supplierId,variant,,reorder,description],i)=>({
      id:`product-${i+1}`,name,sku,categoryId,price,cost,supplierId,variant,reorder,description,
      stock:0,status:'Active',created:stamp(-110,9),
    }));
    const contacts=[
      ['Emma Thompson','emma.thompson','Retail','Austin, TX'],['Liam Parker','liam.parker','VIP','Round Rock, TX'],
      ['Olivia Reed','olivia.reed','Retail','Austin, TX'],['Elm & Alder Studio','orders.elm-alder','Wholesale','Austin, TX'],
      ['Ava Morgan','ava.morgan','Retail','Georgetown, TX'],['Lucas Garcia','lucas.garcia','Retail','San Marcos, TX'],
      ['Mia Nguyen','mia.nguyen','VIP','Austin, TX'],['Paper Mile Books','buying.paper-mile','Wholesale','San Antonio, TX'],
      ['Sofia Lee','sofia.lee','Retail','Austin, TX'],['James Wilson','james.wilson','Retail','Pflugerville, TX'],
      ['Isabel Flores','isabel.flores','VIP','Cedar Park, TX'],['Henry Brooks','henry.brooks','Retail','Austin, TX'],
      ['Willow House Market','orders.willow-house','Wholesale','Houston, TX'],['Priya Patel','priya.patel','Retail','Dallas, TX'],
      ['Jules Martin','jules.martin','Retail','Austin, TX'],['Theo Kim','theo.kim','VIP','San Antonio, TX'],
      ['Morning Bay Coffee','trade.morning-bay','Wholesale','Austin, TX'],['Amara Johnson','amara.johnson','Retail','Houston, TX'],
      ['Ethan Brooks','ethan.brooks','Retail','Austin, TX'],['Nina Collins','nina.collins','Retail','Cedar Park, TX'],
      ['Paige Bennett','paige.bennett','Retail','Taylor, TX'],['Rowan Lee','rowan.lee','Retail','Austin, TX'],
      ['Goodkind Gifts','orders.goodkind','Wholesale','Dallas, TX'],['Maya Santos','maya.santos','VIP','Austin, TX'],
      ['Owen Hart','owen.hart','Retail','Dripping Springs, TX'],['Sam Rivera','sam.rivera','Retail','San Marcos, TX'],
      ['Hannah Price','hannah.price','Retail','Austin, TX'],['Cove Design Office','orders.cove','Wholesale','Waco, TX'],
    ];
    const streets=['Juniper Walk','Silverleaf Lane','Willow Row','Bluebonnet Court','Cedar Run'];
    s.customers=contacts.map(([name,handle,segment,location],i)=>({
      id:`customer-${i+1}`,name,email:`${handle}@example.com`,segment,phone:`+1 (512) 555-01${20+i}`,
      address:`${118+i*13} ${streets[i%streets.length]}, ${location}`,status:i===26?'Archived':'Active',created:stamp(-107-i,10),
    }));
    s.discounts=[
      {id:'discount-1',code:'WELCOME10',type:'Percent',value:10,minimum:2000,expires:day(50),status:'Active',limit:100},
      {id:'discount-2',code:'SAVE5',type:'Fixed',value:500,minimum:5000,expires:day(24),status:'Active',limit:50},
      {id:'discount-3',code:'SPRING15',type:'Percent',value:15,minimum:0,expires:day(-20),status:'Disabled',limit:0},
      {id:'discount-4',code:'STUDIO12',type:'Percent',value:12,minimum:16000,expires:day(10),status:'Active',limit:24},
      {id:'discount-5',code:'POPUP20',type:'Percent',value:20,minimum:4000,expires:'',status:'Disabled',limit:12},
    ];

    const changes=[];
    const queue=(p,qty,type,reference,note,date)=>changes.push({productId:p.id,qty,type,reference,note,date});
    const purchase=(n,supplierId,status,items,placed,expected,notes,received)=>{
      const number=`PO-${1000+n}`,record={
        id:`purchase-${n}`,number,supplierId,status,
        items:items.map(([i,quantity])=>({productId:s.products[i].id,quantity,unitCost:s.products[i].cost})),
        expected:day(expected),date:stamp(placed,9,20),notes,
      };
      s.purchases.push(record);
      if(received!==undefined)for(const [i,quantity] of items){
        queue(s.products[i],quantity,'Purchase',number,'Counted and checked at receiving.',stamp(received,10,40));
      }
      return record;
    };
    purchase(1,'sup-1','Ordered',[[9,20],[1,10]],-2,2,'Restock the sage pouch and ocean bottle before the weekend.');
    purchase(2,'sup-2','Draft',[[5,24]],-1,7,'Confirm the next kiln batch before sending.');
    purchase(3,'sup-3','Received',[[2,24],[4,60]],-31,-22,'Partial boxes counted as individual units.',-22);
    purchase(4,'sup-4','Received',[[7,35],[10,25],[11,20]],-23,-12,'Checked color and size against packing list.',-12);
    purchase(5,'sup-3','Ordered',[[8,20],[3,16]],-16,-3,'Follow up on revised delivery date.');
    purchase(6,'sup-2','Cancelled',[[5,12]],-44,-37,'Supplier could not match the glaze sample.');
    purchase(7,'sup-4','Ordered',[[6,16],[7,20]],-8,4,'Hold four cushions for the store display when received.');

    let randomState=64271;
    function pickIndex(length){
      randomState=randomState*16807%2147483647;
      return randomState%length;
    }
    const retail=s.customers.filter(c=>c.segment!=='Wholesale'&&c.status==='Active');
    const trade=s.customers.filter(c=>c.segment==='Wholesale');
    const retailMix=[0,0,1,1,2,3,4,4,5,6,7,7,8,9,10,11];
    const tradeMix=[0,0,1,2,3,4,4,5,7,10,11];
    const notes={
      Online:['','Leave at the covered entry if no one is home.','Gift order. Keep prices off the packing slip.','Use recyclable padding inside the parcel.'],
      'In store':['','Customer picked up at the Austin counter.'],
      Wholesale:['','Include a packing list by SKU.','Ship together in one carton if possible.','Deliver to receiving, weekdays before 3 pm.'],
    };
    const recordPayment=(order,amount,type,method,reference,date)=>s.payments.push({
      id:`payment-${s.payments.length+1}`,orderId:order.id,amount,type,method,reference,date,
    });
    for(let offset=-91;offset<=0;offset++){
      const count=1+pickIndex(offset>=-30?4:3)+(offset%9===0?1:0);
      for(let j=0;j<count;j++){
        const index=s.orders.length+1,roll=pickIndex(100);
        const channel=roll<56?'Online':roll<86?'In store':'Wholesale';
        const wholesale=channel==='Wholesale',contacts=wholesale?trade:retail;
        const buyer=contacts[pickIndex(contacts.length)],mix=wholesale?tradeMix:retailMix;
        const picks=new Set();
        const lineCount=1+pickIndex(100)%((j%3===0)?3:2);
        while(picks.size<lineCount){
          const candidate=mix[pickIndex(mix.length)];
          if(candidate!==9||offset<-6)picks.add(candidate);
        }
        const items=[...picks].map(i=>{
          const p=s.products[i];
          return {productId:p.id,name:p.name,sku:p.sku,quantity:wholesale?4+pickIndex(13):1+(pickIndex(10)>7?1:0),unitPrice:p.price,unitCost:p.cost};
        });
        const subtotal=items.reduce((sum,item)=>sum+item.quantity*item.unitPrice,0);
        const activeDiscounts=s.discounts.filter(d=>subtotal>=d.minimum&&d.status==='Active'&&s.orders.filter(o=>active(o)&&o.discountId===d.id).length<d.limit);
        const wanted=wholesale?'discount-4':channel==='Online'?'discount-1':'discount-2';
        const offer=pickIndex(10)<(wholesale?5:2)?activeDiscounts.find(d=>d.id===wanted):null;
        const discount=offer?(offer.type==='Fixed'?offer.value:Math.round(subtotal*offer.value/100)):0;
        const shipping=channel==='In store'?0:wholesale?(subtotal>=35000?0:1450):(subtotal>=7500?0:590);
        const taxRate=wholesale?0:8.25;
        let status='Completed';
        if(channel!=='In store'&&offset>=-8)status=offset>=-2?'Processing':'Shipped';
        if(channel!=='In store'&&offset>=-6&&index%4===0)status='Draft';
        if(index%41===0)status='Cancelled';
        const o={
          id:`order-${index}`,number:`SO-${1000+index}`,customerId:buyer.id,
          items,status,channel,discountId:offer?.id||null,taxRate,
          notes:notes[channel][pickIndex(notes[channel].length)],
          date:stamp(offset,9+j*2,pickIndex(56)),...totals(items,discount,taxRate,shipping),
        };
        s.orders.push(o);
        const wasCancelled=index%82===0;
        if(active(o)||wasCancelled)for(const l of items){
          const p=s.products.find(p=>p.id===l.productId);
          queue(p,-l.quantity,'Sale',o.number,'Allocated to confirmed order.',o.date);
          if(wasCancelled)queue(p,l.quantity,'Cancellation',o.number,'Returned to sellable stock.',stamp(offset,18,15));
        }
        if(active(o)||wasCancelled){
          const partial=wholesale&&offset>=-22&&index%3===0;
          const open=wholesale&&offset>=-14&&index%3===1;
          const amount=wasCancelled?o.total:open?0:partial?Math.round(o.total*.4):o.total;
          const method=wholesale?'Bank transfer':channel==='In store'&&index%4===0?'Cash':'Card';
          if(amount)recordPayment(o,amount,'Payment',method,method==='Bank transfer'?`ACH-${3200+index}`:method==='Cash'?`POS-${6000+index}`:`CARD-${8000+index}`,o.date);
          if(wasCancelled)recordPayment(o,o.total,'Refund','Original method',`Cancel ${o.number}`,stamp(offset,18,15));
        }
      }
    }
    const reasons=[
      'Unopened item returned at the Austin counter.',
      'Damaged in transit. Removed from sellable stock.',
      'Customer ordered two colors and kept the other one.',
      'Duplicate gift. Packaging was intact on return.',
      'Received with a cosmetic defect. Not fit for resale.',
      'Unopened wholesale overage returned after approval.',
    ];
    const candidates=s.orders.filter(o=>o.status==='Completed'&&o.date.slice(0,10)<day(-12)).reverse();
    reasons.forEach((reason,i)=>{
      const o=i===5?candidates.slice(i*8).find(row=>row.channel==='Wholesale'):candidates[i*8];
      const line=o.items[0],p=s.products.find(p=>p.id===line.productId);
      const restock=i!==1&&i!==4,number=`RT-${1001+i}`,date=stamp(-1-i*4,14,11+i);
      const amount=Math.round((o.total-o.shipping)*line.unitPrice/o.subtotal);
      s.returns.push({id:`return-${i+1}`,number,orderId:o.id,items:[{productId:p.id,quantity:1}],amount,restock,reason,date});
      const refund=Math.max(0,paid(s,o.id)-payable(s,o));
      if(refund)recordPayment(o,refund,'Refund','Original method',number,date);
      if(restock)queue(p,1,'Return',number,'Inspected and put back on the shelf.',date);
    });
    queue(s.products[3],-2,'Adjustment','Cycle count','Two units removed after packaging inspection.',stamp(-8,17,22));
    queue(s.products[4],3,'Adjustment','Cycle count','Three units found in the display cabinet.',stamp(-3,9,52));

    // Size opening balances from the real events, then replay in recorded order.
    changes.sort((a,b)=>a.date.localeCompare(b.date));
    for(const [i,p] of s.products.entries()){
      let delta=0,lowest=0;
      for(const event of changes.filter(e=>e.productId===p.id)){
        delta+=event.qty;
        lowest=Math.min(lowest,delta);
      }
      const opening=Math.max(inventory[i][7]-delta,-lowest,0);
      movement(s,p,opening,'Opening','Opening stock','Opening stock take for the sample store.',stamp(-110,9));
    }
    for(const e of changes){
      const p=s.products.find(p=>p.id===e.productId);
      movement(s,p,e.qty,e.type,e.reference,e.note,e.date);
    }

    const latestProcessing=s.orders.filter(o=>o.status==='Processing').at(-1);
    const latestPaid=s.payments.filter(p=>p.type==='Payment').at(-1);
    const paidOrder=s.orders.find(o=>o.id===latestPaid.orderId);
    s.activity=[
      ['Order ready for fulfillment',`${latestProcessing.number} · Packing slip ready for ${s.customers.find(c=>c.id===latestProcessing.customerId).name}.`,'sale',latestProcessing.date],
      ['Payment recorded',`${paidOrder.number} · ${latestPaid.method} reference ${latestPaid.reference}.`,'payment',latestPaid.date],
      ['Return processed','RT-1001 · Inspected and returned to available stock.','return',s.returns[0].date],
      ['Supplier order placed','PO-1001 · Northline Supply confirmed the replenishment order.','inventory',s.purchases[0].date],
      ['Stock count reconciled','OFF-003 · Three notebooks added after the display stock count.','inventory',stamp(-3,9,52)],
      ['Catalog updated','HOM-001 · Cream glaze variant confirmed for the next batch.','catalog',stamp(-5,11,8)],
      ['Incoming delivery received','PO-1004 · Cotton staples and canvas caps counted into stock.','inventory',stamp(-12,10,40)],
      ['Return processed','RT-1002 · Damaged stock was written off.','return',s.returns[1].date],
    ].map(([title,detail,type,date],i)=>({id:`activity-${i+1}`,title,detail,type,date}));
    s.notifications=[
      ['Travel Pouch is out of stock','ACC-003 · 20 sage pouches are on order with Northline Supply (PO-1001).','inventory',true,false,0],
      ['Supplier delivery overdue','PO-1005 · Studio Wholesale has not been marked received. Check the expected delivery with your supplier.','inventory',true,false,-1],
      ['Order ready to pack',`${latestProcessing.number} · Review the items before marking the order shipped.`,'sale',true,false,0],
      ['Return credit recorded','RT-1001 · One item was restocked and the original payment was adjusted.','return',false,false,0],
      ['Purchase order needs review','PO-1002 · Review quantities and confirm the supplier before marking the order placed.','inventory',false,false,-1],
      ['Cotton and canvas shipment received','PO-1004 · Receiving was completed and item stock was updated.','inventory',false,true,-11],
    ].map(([title,body,type,unread,archived,offset],i)=>({id:`notice-${i+1}`,title,body,type,unread,archived,date:stamp(offset,9,i*7)}));
    return s;
  }
  let state,persistent=true;
  function valid(s){try{return validData(s);}catch{return false;}}
  function validData(s){
    if(!s||s.version!==2||!s.settings||!['USD','EUR','GBP','VND'].includes(s.settings.currency)||typeof s.settings.name!=='string'||typeof s.settings.workspace!=='string')return false;
    const arrays=['users','roles','invitations','products','categories','suppliers','customers','orders','payments','returns','discounts','purchases','movements','activity','notifications'];
    for(const key of arrays){if(!Array.isArray(s[key])||s[key].length>20000||!s[key].every(x=>x&&/^[a-zA-Z0-9_-]{1,80}$/.test(x.id)))return false;if(new Set(s[key].map(x=>x.id)).size!==s[key].length)return false;}
    const str=v=>typeof v==='string',int=v=>Number.isSafeInteger(v)&&v>=0;
    if(s.media!==undefined){
      if(!Array.isArray(s.media)||!s.media.every(validImage)||new Set(s.media.map(x=>x.id)).size!==s.media.length
        ||s.media.reduce((bytes,x)=>bytes+x.src.length,0)>imageLimits.library)return false;
    }
    if(!s.roles.every(r=>str(r.name)&&str(r.description)&&Array.isArray(r.permissions)&&r.permissions.every(p=>permissions.includes(p))))return false;
    if(!s.users.every(u=>str(u.name)&&str(u.email)&&s.roles.some(r=>r.name===u.role)&&['Active','Pending','Suspended'].includes(u.status)))return false;
    if(!s.products.every(p=>str(p.name)&&str(p.sku)&&int(p.price)&&int(p.cost)&&int(p.stock)&&int(p.reorder)&&s.categories.some(c=>c.id===p.categoryId)&&['Active','Archived'].includes(p.status)))return false;
    if(!s.products.every(p=>(p.mediaIds===undefined||validImageIds(s,p.mediaIds))
      &&(p.familyId===undefined||(str(p.familyId)&&/^[a-zA-Z0-9_-]{1,80}$/.test(p.familyId)))))return false;
    if(new Set(s.products.map(p=>p.sku.toLowerCase())).size!==s.products.length)return false;
    if(!s.categories.every(c=>str(c.name)&&str(c.description))||!s.suppliers.every(x=>str(x.name)&&str(x.email))||!s.customers.every(x=>str(x.name)&&str(x.email)&&['Retail','Wholesale','VIP'].includes(x.segment)))return false;
    if(!s.categories.every(c=>c.mediaIds==null||validImageIds(s,c.mediaIds,imageLimits.perCategory)))return false;
    if(!validAvatarId(s,s.settings.avatarId)||s.users.some(u=>!validAvatarId(s,u.avatarId))
      ||s.customers.some(c=>!validAvatarId(s,c.avatarId)))return false;
    const line=l=>s.products.some(p=>p.id===l.productId)&&Number.isSafeInteger(l.quantity)&&l.quantity>0&&int(l.unitCost);
    if(!s.orders.every(o=>s.customers.some(c=>c.id===o.customerId)&&['Draft','Processing','Shipped','Completed','Cancelled'].includes(o.status)&&Array.isArray(o.items)&&o.items.length>0&&o.items.every(l=>line(l)&&int(l.unitPrice))&&['subtotal','discount','tax','shipping','total'].every(k=>int(o[k]))&&o.total===o.subtotal-o.discount+o.tax+o.shipping))return false;
    if(!s.payments.every(p=>s.orders.some(o=>o.id===p.orderId)&&int(p.amount)&&p.amount>0&&['Payment','Refund'].includes(p.type)&&str(p.method)&&str(p.date)))return false;
    if(!s.returns.every(r=>s.orders.some(o=>o.id===r.orderId)&&int(r.amount)&&Array.isArray(r.items)&&r.items.every(l=>s.products.some(p=>p.id===l.productId)&&Number.isSafeInteger(l.quantity)&&l.quantity>0)))return false;
    if(!s.discounts.every(d=>str(d.code)&&['Percent','Fixed'].includes(d.type)&&int(d.value)&&int(d.minimum)&&int(d.limit)))return false;
    if(!s.purchases.every(p=>s.suppliers.some(x=>x.id===p.supplierId)&&Array.isArray(p.items)&&p.items.every(line)&&['Draft','Ordered','Received','Cancelled'].includes(p.status)))return false;
    if(!s.movements.every(m=>s.products.some(p=>p.id===m.productId)&&Number.isSafeInteger(m.quantity)&&int(m.balance)&&str(m.date)))return false;
    if(!s.products.every(p=>s.movements.filter(m=>m.productId===p.id).reduce((n,m)=>n+m.quantity,0)===p.stock))return false;
    if(!s.activity.every(a=>str(a.title)&&str(a.detail)&&str(a.date))||!s.notifications.every(n=>str(n.title)&&str(n.body)&&str(n.date)))return false;
    const unique=(rows,key)=>new Set(rows.map(x=>String(x[key]).toLowerCase())).size===rows.length;
    if(!unique(s.roles,'name')||!unique(s.categories,'name')||!unique(s.customers,'email')||!unique(s.users,'email')||!unique(s.orders,'number')||!unique(s.purchases,'number')||!unique(s.discounts,'code'))return false;
    if(!str(s.settings.email)||!str(s.settings.address)||!str(s.settings.invoiceNote)||!int(s.settings.shippingDefault)||!Number.isFinite(Number(s.settings.taxRate))||s.settings.taxRate<0||s.settings.taxRate>100||typeof s.settings.motion!=='boolean'||typeof s.settings.compact!=='boolean'||!['Iridescent','Cyan','Violet'].includes(s.settings.accent))return false;
    if(!s.products.every(p=>str(p.variant)&&(p.description===undefined||(str(p.description)&&p.description.length<=1000))&&(!p.supplierId||s.suppliers.some(x=>x.id===p.supplierId))))return false;
    if(!s.customers.every(c=>str(c.phone)&&str(c.address)&&['Active','Archived'].includes(c.status))||!s.suppliers.every(x=>int(x.leadDays)&&['Active','Archived'].includes(x.status)))return false;
    if(!s.invitations.every(i=>str(i.email)&&s.roles.some(r=>r.name===i.role)&&['Pending','Accepted'].includes(i.status)))return false;
    if(!s.discounts.every(d=>d.value>0&&(d.type!=='Percent'||d.value<=100)&&['Active','Disabled'].includes(d.status)&&str(d.expires)))return false;
    if(!s.purchases.every(p=>p.items.length>0&&str(p.number)&&str(p.date)&&str(p.expected)&&str(p.notes)))return false;
    for(const o of s.orders){
      if(!str(o.number)||!str(o.date)||!str(o.notes)||!['Online','In store','Wholesale'].includes(o.channel)||!Number.isFinite(o.taxRate)||o.taxRate<0||o.taxRate>100||o.discount>o.subtotal||o.subtotal!==o.items.reduce((n,l)=>n+l.quantity*l.unitPrice,0)||o.tax!==Math.round((o.subtotal-o.discount)*o.taxRate/100)||new Set(o.items.map(l=>l.productId)).size!==o.items.length)return false;
      if(o.discountId&&!s.discounts.some(d=>d.id===o.discountId))return false;
      if(credits(s,o.id)>o.total||paid(s,o.id)<0||paid(s,o.id)>payable(s,o)||(!active(o)&&paid(s,o.id)!==0))return false;
      for(const l of o.items){const qty=s.returns.filter(r=>r.orderId===o.id).flatMap(r=>r.items).filter(x=>x.productId===l.productId).reduce((n,x)=>n+x.quantity,0);if(qty>l.quantity)return false;}
    }
    if(!s.returns.every(r=>{const o=s.orders.find(o=>o.id===r.orderId);return o.status==='Completed'&&r.items.length>0&&r.items.every(l=>o.items.some(x=>x.productId===l.productId))&&typeof r.restock==='boolean'&&str(r.reason)&&str(r.date)&&str(r.number);}))return false;
    const balances=new Map(s.products.map(p=>[p.id,0]));for(const m of [...s.movements].reverse()){const value=balances.get(m.productId)+m.quantity;if(value<0||value!==m.balance||!str(m.type)||!str(m.reference)||!str(m.note))return false;balances.set(m.productId,value);}
    if(!s.notifications.every(n=>typeof n.unread==='boolean'&&typeof n.archived==='boolean'))return false;
    return true;
  }
  try{const raw=localStorage.getItem(KEY),parsed=raw?JSON.parse(raw):null;state=valid(parsed)?parsed:seed();localStorage.setItem(KEY,JSON.stringify(state));}catch{state=seed();persistent=false;}
  function commit(next){if(persistent)localStorage.setItem(KEY,JSON.stringify(next));state=next;window.dispatchEvent(new CustomEvent('glass:datachange'));}
  function mutate(fn){const s=copy(state),result=fn(s);if(!valid(s))throw Error('The change would leave inconsistent demo records.');commit(s);return result;}
  function checkStock(s,items){for(const l of items){const p=s.products.find(p=>p.id===l.productId);if(!p||p.status!=='Active')throw Error('One of these products is unavailable.');if(p.stock<l.quantity)throw Error(`${p.name} has only ${p.stock} units available.`);}}
  function discountAmount(s,code,subtotal){if(!code)return {id:null,amount:0};const d=s.discounts.find(d=>d.code===String(code).trim().toUpperCase());if(!d||d.status!=='Active'||(d.expires&&d.expires<day()))throw Error('This discount code is inactive or expired.');if(subtotal<d.minimum)throw Error('This order does not meet the discount minimum.');if(d.limit&&s.orders.filter(o=>active(o)&&o.discountId===d.id).length>=d.limit)throw Error('This discount has reached its usage limit.');return {id:d.id,amount:Math.min(subtotal,d.type==='Percent'?Math.round(subtotal*d.value/100):d.value)};}
  function normalizeLines(s,items,purchase=false){const grouped=new Map();for(const raw of items){const qty=positive(raw.quantity,'Quantity');const p=s.products.find(p=>p.id===raw.productId);if(!p||p.status!=='Active')throw Error('Choose an active product.');const previous=grouped.get(p.id);if(previous){if(purchase&&previous.unitCost!==Number(raw.unitCost))throw Error('Duplicate purchase items must have the same unit cost.');previous.quantity+=qty;}else grouped.set(p.id,{productId:p.id,name:p.name,sku:p.sku,quantity:qty,unitPrice:p.price,unitCost:purchase?positive(raw.unitCost,'Unit cost',true):p.cost});}if(!grouped.size)throw Error('Add at least one item.');return [...grouped.values()];}

  function writeProduct(s,input,pid){
    let p=s.products.find(record=>record.id===pid);
    if(pid&&!p)throw Error('Product not found.');
    const name=text(input.name??p?.name,'Product name');
    const sku=text(input.sku??p?.sku,'SKU',40).toUpperCase();
    const categoryId=input.categoryId??p?.categoryId;
    const supplierId=input.supplierId??p?.supplierId??'';
    if(!s.categories.some(c=>c.id===categoryId))throw Error('Choose a category.');
    if(input.supplierId&&!s.suppliers.some(x=>x.id===supplierId))throw Error('Choose a supplier.');
    if(input.mediaIds!==undefined&&!validImageIds(s,input.mediaIds))throw Error('Choose valid images from the library.');
    const value={
      name,sku,categoryId,supplierId,variant:String(input.variant??p?.variant??'').trim().slice(0,80),
      price:positive(input.price??p?.price,'Sale price',true),
      cost:positive(input.cost??p?.cost??0,'Unit cost',true),
      reorder:positive(input.reorder??p?.reorder??5,'Reorder point',true),
      status:(input.status??p?.status)==='Archived'?'Archived':'Active',
    };
    if(input.description!==undefined)value.description=String(input.description).trim().slice(0,1000);
    if(input.mediaIds!==undefined)value.mediaIds=[...input.mediaIds];
    else if(!p||sku!==p.sku)value.mediaIds=productImageIds(p||{});
    const family=p?productFamily(p):'';
    if(family)value.familyId=family;
    if(p)Object.assign(p,value);
    else{
      p={...value,id:id(),stock:0,created:now()};
      s.products.unshift(p);
      const stock=positive(input.stock??0,'Opening stock',true);
      if(stock)movement(s,p,stock,'Opening','New product');
    }
    log(s,pid?'Product updated':'Product added',sku,'catalog');
    return p;
  }
  function checkSkus(s){
    const seen=new Set();
    for(const p of s.products){
      const sku=p.sku.toLowerCase();
      if(seen.has(sku))throw Error(`SKU ${p.sku} already exists.`);
      seen.add(sku);
    }
  }

  function saveProductEditor(input,pid,variants){
    return mutate(s=>{
      const existing=s.products.find(p=>p.id===pid);
      const available=new Set(existing?productVariants(s,existing).map(p=>p.id):[]);
      const base=writeProduct(s,input,pid);
      if(variants.length)base.familyId ||= base.id;
      for(const row of variants){
        if(row.id&&!available.delete(row.id))throw Error('This variant is no longer part of the product.');
        const detail={
          sku:row.sku,variant:text(row.variant,'Variant option',80),price:row.price,
          cost:row.cost,stock:row.stock,status:row.status,
        };
        const variant=writeProduct(s,row.id?detail:{
          ...detail,name:base.name,categoryId:base.categoryId,supplierId:base.supplierId,
          description:base.description??'',reorder:base.reorder,mediaIds:productImageIds(base),
        },row.id);
        variant.familyId=base.familyId;
      }
      checkSkus(s);
      return base.id;
    });
  }

  function saveCategory(input,cid){
    return mutate(s=>{
      const name=text(input.name,'Category name',80);
      if(s.categories.some(c=>c.id!==cid&&c.name.toLowerCase()===name.toLowerCase()))throw Error('This category already exists.');
      const category=s.categories.find(c=>c.id===cid);
      if(cid&&!category)throw Error('Category not found.');
      const value={name,description:String(input.description??'').slice(0,1000)};
      if(input.mediaIds!==undefined){
        if(input.mediaIds!==null&&!validImageIds(s,input.mediaIds,imageLimits.perCategory))throw Error('Choose up to three valid category images.');
        value.mediaIds=input.mediaIds===null?null:[...input.mediaIds];
      }
      if(category){Object.assign(category,value);return category.id;}
      const key=id();
      s.categories.push({...value,id:key});
      return key;
    });
  }

  function photoFields(s,input,previous){
    const avatarId=input.avatarId===undefined&&previous?avatarImageId(previous):input.avatarId;
    if(!validAvatarId(s,avatarId))throw Error('Choose a valid profile photo.');
    return avatarId===undefined?{}:{avatarId};
  }
  function saveCustomer(input,cid){
    return mutate(s=>{
      const name=text(input.name,'Customer name'),mail=email(input.email);
      if(s.customers.some(c=>c.id!==cid&&c.email===mail))throw Error('This email already belongs to a customer.');
      const customer=s.customers.find(c=>c.id===cid);
      if(cid&&!customer)throw Error('Customer not found.');
      const value={
        name,email:mail,phone:String(input.phone||''),address:String(input.address||''),
        segment:['Retail','Wholesale','VIP'].includes(input.segment)?input.segment:'Retail',
        status:input.status==='Archived'?'Archived':'Active',...photoFields(s,input,customer),
      };
      if(customer)Object.assign(customer,value);
      else s.customers.unshift({...value,id:id(),created:now()});
      log(s,cid?'Customer updated':'Customer added',name,'customer');
    });
  }
  function saveUser(input,uid){
    return mutate(s=>{
      const name=text(input.name,'Name',80),mail=email(input.email);
      if(s.users.some(u=>u.id!==uid&&u.email===mail))throw Error('This staff email already exists.');
      if(!s.roles.some(r=>r.name===input.role))throw Error('Choose a role.');
      const user=s.users.find(u=>u.id===uid);
      if(uid&&!user)throw Error('Staff member not found.');
      const value={
        name,email:mail,role:input.role,status:['Active','Pending','Suspended'].includes(input.status)?input.status:'Active',
        ...photoFields(s,input,user),
      };
      if(user)Object.assign(user,value);
      else s.users.push({...value,id:id(),joined:day(),lastActive:null,verified:false});
      if(uid==='u10')Object.assign(s.settings,{name,email:mail,avatarId:value.avatarId});
    });
  }
  function saveSettings(input){
    return mutate(s=>{
      const name=text(input.name??s.settings.name,'Name',60),mail=email(input.email??s.settings.email),workspace=text(input.workspace??s.settings.workspace,'Store name',80);
      if(s.users.some(u=>u.id!=='u10'&&u.email===mail))throw Error('This email belongs to another staff member.');
      const currency=input.currency||s.settings.currency;
      if(!['USD','EUR','GBP','VND'].includes(currency))throw Error('Choose a supported display currency.');
      const taxRate=Number(input.taxRate??s.settings.taxRate);
      if(taxRate<0||taxRate>100||!Number.isFinite(taxRate))throw Error('Tax rate must be between 0 and 100.');
      const photo=photoFields(s,input);
      Object.assign(s.settings,input,{name,email:mail,workspace,currency,taxRate});
      const owner=s.users.find(u=>u.id==='u10');
      if(owner)Object.assign(owner,{name,email:mail,...photo});
    });
  }

  function addImages(files){
    return mutate(s=>{
      const library=s.media??=[];
      const added=[];
      for(const file of files){
        // The same file can be picked again without duplicating its data.
        const duplicate=library.find(x=>x.src===file.src);
        if(duplicate){added.push(duplicate.id);continue;}
        const item={
          id:`image-${id()}`,name:file.name,src:file.src,width:file.width,height:file.height,
          format:file.src.startsWith('data:image/webp;')?'WEBP':'JPG',source:'Upload',added:now(),
        };
        if(!validImage(item))throw Error('An image could not be stored. Try a smaller JPG, PNG or WebP.');
        library.unshift(item);
        added.push(item.id);
      }
      if(library.reduce((bytes,x)=>bytes+x.src.length,0)>imageLimits.library)
        throw Error('The local image library is full. Try a smaller image or select an existing one.');
      return added;
    });
  }
  window.SalesStore={
    read:()=>copy(state),id,day,now,money,permissions,active,credits,paid,payable,balance,paymentStatus,valid,get persistent(){return persistent;},mutate,
    readView:()=>{const {media,...data}=state;return copy(data);},
    imageLimits,productImageIds,productVariants,avatarImageId,originalProfilePhoto,addImages,mediaLibrary,
    mediaImage:key=>{const image=imageById(state,key);return image?{...image}:null;},
    quoteOrder:input=>{
      const items=normalizeLines(state,input.items),subtotal=items.reduce((n,l)=>n+l.quantity*l.unitPrice,0),discount=discountAmount(state,input.discountCode,subtotal),taxRate=Number(input.taxRate??state.settings.taxRate),shipping=positive(input.shipping??state.settings.shippingDefault,'Shipping',true);
      if(!Number.isFinite(taxRate)||taxRate<0||taxRate>100)throw Error('Tax rate must be between 0 and 100.');
      return {...totals(items,discount.amount,taxRate,shipping),items};
    },
    importProducts:rows=>mutate(s=>{for(const row of rows){const name=text(row.name,'Product name'),sku=text(row.sku,'SKU',40).toUpperCase();if(s.products.some(p=>p.sku.toUpperCase()===sku))throw Error(`SKU ${sku} already exists.`);const category=s.categories.find(c=>c.name.toLowerCase()===String(row.category).trim().toLowerCase());if(!category)throw Error(`Category ${row.category} does not exist.`);const p={id:id(),name,sku,categoryId:category.id,supplierId:'',variant:String(row.variant||''),price:money(row.price),cost:money(row.cost||0),stock:0,reorder:positive(row.reorder??5,'Reorder point',true),status:'Active',created:now()};s.products.unshift(p);const qty=positive(row.stock||0,'Opening stock',true);if(qty)movement(s,p,qty,'Opening','CSV import');}log(s,'Products imported',`${rows.length} catalog records`,'catalog');}),
    createOrder:input=>mutate(s=>{const c=s.customers.find(c=>c.id===input.customerId&&c.status==='Active');if(!c)throw Error('Choose an active customer.');const items=normalizeLines(s,input.items),subtotal=items.reduce((n,l)=>n+l.quantity*l.unitPrice,0),discount=discountAmount(s,input.discountCode,subtotal);const taxRate=Number(input.taxRate??s.settings.taxRate);if(!Number.isFinite(taxRate)||taxRate<0||taxRate>100)throw Error('Tax rate must be between 0 and 100.');const shipping=positive(input.shipping??s.settings.shippingDefault,'Shipping',true);const status=input.status==='Draft'?'Draft':'Processing';if(status!=='Draft')checkStock(s,items);const o={id:id(),number:nextNumber(s.orders,'SO'),customerId:c.id,items,status,channel:input.channel||'Online',discountId:discount.id,taxRate,notes:String(input.notes||''),date:now(),...totals(items,discount.amount,taxRate,shipping)};if(!o.total)throw Error('Order total must be greater than zero.');s.orders.unshift(o);if(status!=='Draft')for(const l of items)movement(s,s.products.find(p=>p.id===l.productId),-l.quantity,'Sale',o.number);log(s,'Sales order created',o.number,'sale');return o.id;}),
    transitionOrder:(oid,status)=>mutate(s=>{const o=s.orders.find(o=>o.id===oid);if(!o)throw Error('Order not found.');const allowed={Draft:['Processing','Cancelled'],Processing:['Shipped','Cancelled'],Shipped:['Completed'],Completed:[],Cancelled:[]};if(!allowed[o.status]?.includes(status))throw Error('This order cannot move to that status.');if(o.status==='Draft'&&status==='Processing'){const d=s.discounts.find(d=>d.id===o.discountId);if(d&&d.limit&&s.orders.filter(x=>active(x)&&x.discountId===d.id).length>=d.limit)throw Error('This discount has reached its usage limit.');checkStock(s,o.items);for(const l of o.items)movement(s,s.products.find(p=>p.id===l.productId),-l.quantity,'Sale',o.number);}if(status==='Cancelled'&&o.status!=='Draft'){for(const l of o.items)movement(s,s.products.find(p=>p.id===l.productId),l.quantity,'Cancellation',o.number);const amount=paid(s,o.id);if(amount>0)s.payments.unshift({id:id(),orderId:o.id,amount,type:'Refund',method:'Original method',reference:`Cancel ${o.number}`,date:now()});}o.status=status;log(s,`Order ${status.toLowerCase()}`,o.number,'sale');}),
    recordPayment:input=>mutate(s=>{const o=s.orders.find(o=>o.id===input.orderId);if(!o||!active(o))throw Error('Choose a confirmed, non-cancelled order.');const amount=positive(input.amount,'Payment amount');if(amount>balance(s,o))throw Error('Payment exceeds the outstanding balance.');s.payments.unshift({id:id(),orderId:o.id,amount,type:'Payment',method:input.method||'Bank transfer',reference:String(input.reference||''),date:now()});log(s,'Payment recorded',o.number,'payment');}),
    processReturn:input=>mutate(s=>{const o=s.orders.find(o=>o.id===input.orderId);if(!o||o.status!=='Completed')throw Error('Returns are available for completed orders.');const items=[];for(const raw of input.items){if(!Number(raw.quantity))continue;const quantity=positive(raw.quantity,'Return quantity'),original=o.items.find(l=>l.productId===raw.productId);if(!original)throw Error('This item is not on the order.');const returned=s.returns.filter(r=>r.orderId===o.id).flatMap(r=>r.items).filter(l=>l.productId===raw.productId).reduce((n,l)=>n+l.quantity,0);if(quantity>original.quantity-returned)throw Error('Return quantity exceeds the quantity still eligible.');if(items.some(l=>l.productId===raw.productId))throw Error('Duplicate return line.');items.push({productId:raw.productId,quantity});}if(!items.length)throw Error('Select at least one item to return.');const amount=positive(input.amount,'Credit amount',true);if(amount>payable(s,o))throw Error('Credit exceeds the remaining order value.');const r={id:id(),number:nextNumber(s.returns,'RT'),orderId:o.id,items,amount,restock:!!input.restock,reason:text(input.reason,'Reason',200),date:now()};s.returns.unshift(r);if(r.restock)for(const l of items)movement(s,s.products.find(p=>p.id===l.productId),l.quantity,'Return',r.number,r.reason);const refund=Math.max(0,paid(s,o.id)-payable(s,o));if(refund)s.payments.unshift({id:id(),orderId:o.id,amount:refund,type:'Refund',method:'Original method',reference:r.number,date:now()});log(s,'Return processed',r.number,'return');return r.id;}),
    saveProduct:(input,pid)=>mutate(s=>{const p=writeProduct(s,input,pid);checkSkus(s);return p.id;}),
    saveProductEditor,saveCategory,
    adjustStock:input=>mutate(s=>{const p=s.products.find(p=>p.id===input.productId);if(!p)throw Error('Product not found.');const qty=Number(input.quantity);if(!Number.isSafeInteger(qty)||!qty)throw Error('Enter a non-zero whole-unit adjustment.');if(p.stock+qty<0)throw Error('Stock cannot become negative.');movement(s,p,qty,'Adjustment','Manual adjustment',text(input.reason,'Reason',200));log(s,'Stock adjusted',`${p.sku}: ${qty>0?'+':''}${qty}`,'inventory');}),
    saveCustomer,
    saveSupplier:(input,sid)=>mutate(s=>{const name=text(input.name,'Supplier name'),mail=email(input.email);const value={name,email:mail,phone:String(input.phone||''),leadDays:positive(input.leadDays??7,'Lead time',true),status:input.status==='Archived'?'Archived':'Active'};let x=s.suppliers.find(x=>x.id===sid);if(sid&&!x)throw Error('Supplier not found.');if(x)Object.assign(x,value);else s.suppliers.push({...value,id:id()});}),
    createPurchase:input=>mutate(s=>{const supplier=s.suppliers.find(x=>x.id===input.supplierId&&x.status==='Active');if(!supplier)throw Error('Choose an active supplier.');const items=normalizeLines(s,input.items,true);const p={id:id(),number:nextNumber(s.purchases,'PO'),supplierId:supplier.id,items,status:input.status==='Draft'?'Draft':'Ordered',expected:input.expected||'',notes:String(input.notes||''),date:now()};s.purchases.unshift(p);log(s,'Purchase order created',p.number,'inventory');return p.id;}),
    transitionPurchase:(pid,status)=>mutate(s=>{const p=s.purchases.find(p=>p.id===pid);const allowed={Draft:['Ordered','Cancelled'],Ordered:['Received','Cancelled'],Received:[],Cancelled:[]};if(!p||!allowed[p.status]?.includes(status))throw Error('This purchase cannot move to that status.');if(status==='Received')for(const l of p.items){const item=s.products.find(x=>x.id===l.productId);item.cost=Math.round((item.stock*item.cost+l.quantity*l.unitCost)/(item.stock+l.quantity));movement(s,item,l.quantity,'Purchase',p.number);}p.status=status;log(s,`Purchase ${status.toLowerCase()}`,p.number,'inventory');}),
    saveDiscount:(input,did)=>mutate(s=>{const code=text(input.code,'Discount code',30).toUpperCase();if(s.discounts.some(d=>d.id!==did&&d.code===code))throw Error('This code already exists.');const value=positive(input.value,'Discount value');if(input.type==='Percent'&&value>100)throw Error('Percentage cannot exceed 100.');const d={code,type:input.type==='Fixed'?'Fixed':'Percent',value,minimum:positive(input.minimum??0,'Minimum spend',true),limit:positive(input.limit??0,'Usage limit',true),expires:input.expires||'',status:input.status==='Disabled'?'Disabled':'Active'};const old=s.discounts.find(d=>d.id===did);if(did&&!old)throw Error('Discount not found.');if(old)Object.assign(old,d);else s.discounts.push({...d,id:id()});}),
    saveUser,saveSettings,
    restoreBackup:data=>{if(!valid(data))throw Error('Choose a valid Glass Sales v2 backup with consistent stock records.');commit(copy(data));},
    reset:()=>commit(seed()),
  };
})();
