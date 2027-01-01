const TODAY='2027-02-10';
const ses=(dates,t)=>dates.map((date,i)=>({date,start:'18:00',end:'20:00',title:t[i]||`Session ${i+1}`,desc:'',speaker:'',opt:false,pub:false}));
const mk=o=>({...structuredClone(base),type:'course',todo:'',apps:null,conf:0,att:'',...o});
const people4=[['Jonas Petersen','Confirmed'],['Aylin Demir','Confirmed'],['Lea Brandt','Confirmed']];
const DB=[
 {...mk({}),...SAMPLES.complex(),conf:20},
 mk({title:'Introduction to Design Thinking',tagline:'',weekday:'None'}),
 mk({title:'Startup Finance Basics',cover:true,reg:'apply',tagline:'Read a balance sheet, plan your cash and talk to investors.',h1:'What to expect',c1:'Short inputs and your own numbers.',locs:[{kind:'On site',addr:'Kuhnkestraße 6, Kiel'}],team:['Tobias Lorenz'],deadline:'2027-03-20',sessions:ses(['2027-04-07','2027-04-14','2027-04-21'],['Balance sheets','Cash planning','Investor talks'])}),
 mk({title:'Web Development with React',cover:true,published:true,reg:'apply',tagline:'From the first component to a deployed app.',h1:'What you need',c1:'HTML, CSS and some JavaScript.',locs:[{kind:'Online',addr:'https://meet.example.org/react'}],team:['Ines Albrecht'],certs:true,achieve:true,ects:'5',goals:'Build components\nDeploy an app',deadline:'2027-02-28',sessions:ses(['2027-03-10','2027-03-17','2027-03-24'],['Components','State','Deployment']),apps:18,conf:6,unr:5,todo:'5 applications to decide',regs:[...people4,['Emil Okafor','Applied']]}),
 mk({title:'Data Ethics Reading Group',cover:true,published:true,tagline:'One text a week, one good discussion.',h1:'How it works',c1:'We read before we meet.',locs:[{kind:'On site',addr:'Legienstraße 40, Kiel'}],team:['Mara Feldt'],certs:true,deadline:'2027-01-15',sessions:ses(['2027-01-20','2027-01-27','2027-02-03','2027-02-17'],['Consent','Bias','Transparency','Power']),conf:11,att:'82 %',todo:'Attendance of 3 Feb not checked',regs:people4}),
 mk({title:'Python for Beginners',cover:true,published:true,tagline:'Your first programs, step by step.',h1:'What you need',c1:'Only a laptop.',locs:[{kind:'On site',addr:'Kuhnkestraße 6, Kiel'}],team:['Tobias Lorenz'],certs:true,deadline:'2026-10-20',sessions:ses(['2026-11-03','2026-11-10','2027-01-19'],['Variables','Loops','Small projects']),conf:24,att:'75 %',todo:'19 certificates to issue',regs:people4}),
 {...mk({}),...SAMPLES.simple(),conf:0},
 mk({type:'event',title:'Demo Day',cover:true,tagline:'Twelve teams, five minutes each.',h1:'Programme',c1:'Pitches, then drinks.',locs:[{kind:'On site',addr:'Kuhnkestraße 6, Kiel'}],team:['Mara Feldt'],ticket:true,tiers:[{name:'Regular',price:'',cap:'120'}],sessions:ses(['2027-04-29'],['Demo Day'])}),
 mk({type:'event',title:'Founders Breakfast',cover:true,published:true,reg:'external',ext:'https://tickets.example.org/breakfast',tagline:'Coffee and honest questions.',h1:'What to expect',c1:'No slides.',locs:[{kind:'On site',addr:'Legienstraße 40, Kiel'}],team:['Ines Albrecht'],sessions:ses(['2027-02-24'],['Founders Breakfast'])})
];
const OPT={list:{1:'Pie per course',2:'A mark per part',3:'Pie and next step'},page:{1:'Marks on the tabs',2:'Checklist always open',3:'Tabs as progress tiles'}};
for(const c of DB){if(c.published||c.title==='Startup Finance Basics'){c.credits=c.credits||'Photo: opencampus.sh';c.max=c.max||'30'}}
const S={v:'A',scr:'list',o:{list:3,page:1},role:'admin',type:'course',exp:null,only:false,tab:'description',z:null,full:{},dev:innerWidth<860?'phone':'mon',pop:null,mob:'edit',open:{}};
let d=DB[0];
const idx=()=>DB.indexOf(d), withD=(i,fn)=>{const o=d;d=DB[i];try{return fn()}finally{d=o}};
const admin=()=>S.role==='admin', ev=()=>d.type==='event', word=()=>ev()?'event':'course';

/* ---------- what is done: always derived, never stored ---------- */
function checks(){const c=[],q=(sec,id,l,ok,o={})=>c.push({sec,id,l,ok:!!ok,...o});
 q('settings','title','Title',d.title.trim(),{req:1,p:'title'});
 q('settings','cover','Cover image',d.cover,{req:1});if(d.cover)q('settings','cred','Image credits',d.credits.trim(),{p:'credits'});
 if(d.reg==='external')q('settings','join','Registration link',d.ext,{req:1,p:'ext'});else q('settings','join','Registration deadline',d.deadline,{p:'deadline'});
 q('settings','team',ev()?'Organizer':'Instructor',d.team.length,{req:1});
 q('description','short','Short description',d.tagline.trim(),{req:1,p:'tagline'});
 q('description','info','Details (heading and text)',(d.h1.trim()&&d.c1.trim())||(d.h2.trim()&&d.c2.trim()),{req:1,p:d.h1.trim()?'c1':'h1'});
 {const os=d.locs.findIndex(l=>l.kind==='On site'&&!l.addr.trim()),on=d.locs.findIndex(l=>l.kind==='Online'&&!l.addr.trim());if(d.locs.some(l=>l.kind==='On site'))q('description','loc','Address',os<0,{req:ev(),p:`locs.${Math.max(0,os)}.addr`});if(d.locs.some(l=>l.kind==='Online'))q('description','lnk','Meeting link',on<0,{p:`locs.${Math.max(0,on)}.addr`})}
 q('description','max','Maximum participants',+d.max,{p:'max'});
 if(!ev()&&d.certs&&d.achieve)q('settings','goals','Learning goals',d.goals.trim(),{p:'goals'});
 q('sessions','ses',ev()?'Date and time':'First session',d.sessions.length,{req:1});
 if(d.sessions.length)q('sessions','ttl','Session titles',d.sessions.every(s=>s.title.trim()),{p:`sessions.${Math.max(0,d.sessions.findIndex(s=>!s.title.trim()))}.title`});
 if(d.ticket&&d.reg!=='external'){q('ticket','tt','Ticket type',d.tiers.length,{req:1});if(d.tiers.length)q('ticket','tp','Ticket names and prices',d.tiers.every(t=>t.name.trim()&&String(t.price).trim()!==''&&!isNaN(t.price)),{req:1,p:'tiers.0.price'})}
 return c}
const SEC=()=>{const c=checks();return [['settings','Organization settings','gear'],['description','Description','text'],['sessions',ev()?'Programme':'Sessions','cal'],['ticket','Ticket','tag']].map(([k,l,i])=>{const p=c.filter(x=>x.sec===k);return{k,l,i,p,ok:p.filter(x=>x.ok).length,n:p.length,st:p.some(x=>!x.ok&&x.req)?'miss':p.some(x=>!x.ok)?'open':'ok'}}).filter(s=>s.n)};
const sum=()=>{const c=checks(),o=c.filter(x=>!x.ok);return{n:c.length,ok:c.length-o.length,miss:o.filter(x=>x.req).length,open:o.filter(x=>!x.req).length,o}};
const ST={ok:['check','Done'],miss:['alert','Needed to publish'],open:['dash','Still open']};
I.dash='<path d="M6 12h12"/>';
const mk1=(st,s=18)=>`<span class="mk ${st}" style="--s:${s}px" role="img" aria-label="${ST[st][1]}">${ic(ST[st][0],s*.66)}</span>`;
function ring(size){const s=SEC(),m=sum(),R=15.9,g=s.length>1?4:0,w=100/s.length;
 return `<span class="ring" style="width:${size}px;height:${size}px"><svg viewBox="0 0 40 40" width="${size}" height="${size}" aria-hidden="true">${s.map((x,i)=>{const len=w-g,done=len*x.ok/x.n;const arc=(c,l)=>l>0?`<circle class="${c}" cx="20" cy="20" r="${R}" fill="none" stroke-width="6" pathLength="100" stroke-dasharray="${l} ${100-l}" stroke-dashoffset="${-(i*w+g/2)}" transform="rotate(-90 20 20)"/>`:'';return arc(x.st==='miss'?'r-miss':'r-open',len)+arc('r-ok',done)}).join('')}</svg><b>${m.ok===m.n?ic('check',size*.36):m.miss?'!':m.n-m.ok}</b></span>`}
function phase(){if(!d.published)return ['Draft',''];const a=[...d.sessions].map(s=>s.date).sort(),f=a[0],l=a.at(-1);if(l&&l<TODAY)return['Finished','fin'];if(f&&f<=TODAY)return['Running','run'];return d.deadline<TODAY&&d.reg!=='external'?['Registration closed','fin']:['Registration open','run']}
function next(){const m=sum(),x=m.o.find(x=>x.req)||m.o[0];if(d.published&&d.todo)return{t:d.todo,a:'tab',g:d.todo.includes('appl')?'regs':'part',u:1};if(x&&x.req)return{t:`${x.l} missing`+(m.miss>1?`, ${m.miss-1} more needed`:''),x,u:1};if(!d.published)return x?{t:`Ready to publish, ${m.open} still open`,x}:{t:'Ready to publish',pub:1};return x?{t:`${x.l} still open`,x}:{t:'Nothing to do'}}
function points(){return SEC().map(s=>`<h3>${s.l}${!admin()&&s.k==='settings'?' (your organization)':''}</h3>${s.p.map(x=>{const lk=!admin()&&x.sec==='settings',inner=`${mk1(x.ok?'ok':x.req?'miss':'open')}<span>${x.l}${x.ok?'':`<small>${x.req?'Needed to publish':'Recommended'}</small>`}</span>`;return lk?`<div class="row">${inner}${ic('lock',14)}</div>`:act('fix',`${idx()}|${x.sec}|${x.p||''}`,'row',inner)}).join('')}`).join('')}
const say=o=>[[o.filter(x=>x.req),'needed'],[o.filter(x=>!x.req),'open']].filter(a=>a[0].length).map(([a,w])=>a.map(x=>x.l).join(', ')+' '+w).join('. ');
const CM={'Title and image':'title,cover,cred','Introduction':'short','Details':'info','When and where':'loc,lnk,max','Place and language':'loc,lnk,max','Instructors':'team','Organizers':'team','How people join':'join','Sessions':'ses,ttl','Dates':'ses,ttl','Ticket types':'tt,tp'};
const LIVE={cm:a=>{const c=checks().filter(x=>a.split(',').includes(x.id)),o=c.filter(x=>!x.ok),r=o.some(x=>x.req);return !c.length?'':!o.length?mk1('ok',20):`<span class="cmt ${r?'miss':''}">${say(o)}</span>`}};

/*FIELDS*/
/* ---------- shared ---------- */
const live=(k,tag='div',cls='')=>{const[n,a]=k.split(':');return `<${tag} data-live="${k}" class="${cls}">${LIVE[n](a)}</${tag}>`};
const topbar=()=>`<div class="top"><b>EDU HUB</b>${admin()?act('list','course','tl'+(S.type==='course'?' on':''),'<span class="hm">Manage </span>courses')+act('list','event','tl'+(S.type==='event'?' on':''),'<span class="hm">Manage </span>events'):'<span>My courses</span>'}<span style="margin-left:auto">${admin()?'Org Admin':'Instructor'}</span></div>`;

/* ---------- list ---------- */
LIVE.st=i=>withD(+i,()=>{const o=S.o.list,m=sum(),open=S.pop==='r'+i,lab=m.ok===m.n?'Complete':`${m.ok} of ${m.n} done`;
 const pop=open?`<div class="pop light">${points()}</div>`:'';
 if(o===2)return `<div class="marks">${SEC().map(s=>{const g=s.p.find(x=>!x.ok);return act('fix',`${i}|${s.k}|${g?.p||''}`,'mark '+s.st,`${ic(s.i,18)}${mk1(s.st,15)}`,`title="${s.l}: ${s.ok} of ${s.n} done" aria-label="${s.l}: ${s.ok} of ${s.n} done"`)}).join('')}</div>`;
 if(o===1)return act('rpop',i,'stb',ring(38)+`<span>${lab}</span>`,`aria-expanded="${open}"`)+pop;
 const[p,c]=phase(),n=next();return `<div class="ns">${act('rpop',i,'stb',ring(42),`aria-expanded="${open}" aria-label="${lab}, show points" title="${lab}"`)}<div><span class="pill ${c}">${p}</span>${n.pub?act('pub',i,'nx1','Ready to publish: publish now'):n.a?act('open',i+'|'+n.g,'nx1'+(n.u?' u':''),n.t):n.x?act('fix',`${i}|${n.x.sec}|${n.x.p||''}`,'nx1'+(n.u?' u':''),n.t):`<span class="nx0">${n.t}</span>`}</div></div>${pop}`});
function rowBody(){return `<div class="xr light"><div class="note" style="margin:0 0 16px">${ic('gear')}<span>These are the same settings as in the tab <b>Organization settings</b> on the ${word()} page. A change here shows up there, and the other way round.</span>${act('open',idx()+'|settings','btn sm',`Open ${word()} page`+ic('chev',15))}</div><div class="x2"><div class="cards">${F.title()+F.join()}</div><div class="cards">${F.team()+F.addons()}</div></div></div>`}
LIVE.cnt=()=>{const a=DB.filter(c=>c.type===S.type).filter(c=>withD(DB.indexOf(c),attn));return `Needs attention (${a.length})`};
const attn=()=>sum().miss>0||(!d.published&&sum().o.length>0)||!!(d.published&&d.todo);
function List(){const o=S.o.list,rows=DB.map((c,i)=>i).filter(i=>DB[i].type===S.type&&(!S.only||withD(i,attn)));
 const H=o===3?['Title','Registrations','Attendance','Deadline','Status and next step']:['Published','Title','Registrations','Attendance','To decide','Deadline',o===1?'Setup':'Parts'];
 const row=i=>withD(i,()=>{const x=S.exp===i,cell=(l,v,c='')=>`<div class="c ${c}"><em>${l}</em>${v}</div>`,dot=cell('Published',`<span class="pd ${d.published?'y':''}" title="${d.published?'Published':'Not published'}"></span>`,'mid'),
  title=`<div class="c ti"><input aria-label="Title" data-b="title" value="${esc(d.title)}" placeholder="Untitled ${word()}">${act('open',i+'|','ib',ic('ext',17),`aria-label="Open ${word()} page" title="Open ${word()} page"`)}</div>`,
  reg=cell('Registrations',d.reg==='external'?'External':d.apps!=null?`${d.apps} / ${d.conf}`:d.conf,'mid'),att=cell('Attendance',d.att||'–','mid'),dec=cell('To decide',d.reg==='apply'?d.unr||0:'–','mid'),dl=cell('Deadline',`<input type="date" aria-label="Registration deadline" data-b="deadline" value="${d.deadline}">`);
  return `<div class="rw ${x?'x':''}" data-c="${i}"><div class="r o${o}">${o===3?'':dot}${title}${reg}${att}${o===3?'':dec}${dl}${live('st:'+i,'div','c st')}${act('exp',i,'xb',ic(x?'x':'down',20),`aria-expanded="${x}" aria-label="${x?'Close':'Open'} settings"`)}</div>${x?rowBody():''}</div>`});
 return topbar()+`<div class="wrap lw"><div class="head"><h1>${S.type==='event'?'Events':'Courses'}</h1><span class="pill">Spring 2027</span><span class="sp"></span>${act('only','','pill fl'+(S.only?' on':''),`<span data-live="cnt">${LIVE.cnt()}</span>`,`aria-pressed="${S.only}"`)}${act('addc','','btn sm fill',ic('plus',16)+`Add ${S.type}`)}</div>
 ${o===2?`<p class="leg">${[['gear','Organization settings'],['text','Description'],['cal','Sessions'],['tag','Ticket']].map(([a,b])=>`<span>${ic(a,16)}${b}</span>`).join('')}<span>${mk1('ok',16)}Done</span><span>${mk1('open',16)}Still open</span><span>${mk1('miss',16)}Needed to publish</span></p>`:`<p class="leg"><span><i class="lg k"></i>Done</span><span><i class="lg p"></i>Still open</span><span><i class="lg m"></i>Needed to publish</span><span>One slice per tab. Click it for the list.</span></p>`}
 <div class="tb light"><div class="r hd o${o}">${H.map((h,i)=>`<div class="c ${h==='Title'||h.startsWith('Status')?'':'mid'}">${h}</div>`).join('')}<div></div></div>${rows.map(row).join('')||'<p style="padding:24px">Nothing needs your attention.</p>'}</div></div>`}

/* ---------- course page ---------- */
LIVE.head=()=>{const m=sum(),open=S.pop==='head',[p,c]=phase();return `${admin()?act('list',S.type,'lnk bk',ic('left',16)+(ev()?'Events':'Courses')):''}<h1>${esc(d.title)||'<span class="ph">Untitled</span>'}</h1><span class="pill ${c}">${p}</span><span class="saved">All changes saved</span><span class="sp"></span>
 ${S.o.page===2?'':act('pop','','stb dk',ring(38)+`<span>${m.ok===m.n?'Complete':`${m.ok} of ${m.n} done`}</span>`,`aria-expanded="${open}"`)}${act('noop','','btn sm',`View ${word()} page`+ic('ext',15))}
 ${admin()?act('publish','','btn sm fill',d.published?'Unpublish':'Publish',m.miss&&!d.published?'disabled title="Something needed is missing"':''):d.published?'':'<span class="saved">Your organization publishes it</span>'}${open?`<div class="pop light">${points()}</div>`:''}`};
function tabs(){const t=SEC().filter(s=>admin()||s.k!=='settings');const run=d.reg==='external'?[]:[['regs',d.reg==='apply'?'Applications':'Registrations'],['part',d.certs&&d.achieve&&!ev()?'Participations and achievements':'Participations']];return[t,run]}
LIVE.nav=()=>{const[t,run]=tabs(),o=S.o.page,rb=run.map(([k,l])=>act('tab',k,S.tab===k?'on':'',l,`aria-pressed="${S.tab===k}"`)).join('');
 if(o===3)return `<div class="tiles">${t.map(s=>{const g=s.p.filter(x=>!x.ok);return act('tab',s.k,'tt '+(S.tab===s.k?'on ':'')+s.st,`<span class="tr"><b>${s.l}</b>${mk1(s.st,20)}</span><span class="bar2">${s.p.map(x=>`<i class="${x.ok?'ok':x.req?'miss':''}"></i>`).join('')}</span><small>${g.length?say(g):'All done'}</small>`,`aria-pressed="${S.tab===s.k}"`)}).join('')}<div class="rt tabs">${rb}</div></div>`;
 return `<nav class="tabs" aria-label="Course">${t.map(s=>act('tab',s.k,S.tab===s.k?'on':'',s.l+(o===1?mk1(s.st,18):''),`aria-pressed="${S.tab===s.k}"`)).join('')}${run.length?'<span class="div"></span>':''}${rb}</nav>`};
LIVE.cl=()=>{const m=sum();return `<div class="clh">${ring(46)}<div><b>${m.ok===m.n?'Complete':`${m.ok} of ${m.n} done`}</b><small>${m.miss?`${m.miss} needed to publish`:d.published?'Published':'Ready to publish'}</small></div></div>${points()}`};
LIVE.page=()=>page(S.dev);LIVE.crop=()=>crop((CROPS[S.tab]||CROPS.title)());
const people=k=>{const part=k==='part';return `<table><thead><tr><th>Name</th><th>${part?'Attendance':'Status'}</th></tr></thead><tbody>${d.regs.map(([n,s])=>`<tr><td>${n}</td><td>${part?`0 of ${d.sessions.length}`:s}</td></tr>`).join('')}</tbody></table><div class="note">${ic('alert')}This tab stays as it is today. It is only hinted at here.</div>`};
function Page(){const[t,run]=tabs();if(![...t.map(s=>s.k),...run.map(x=>x[0])].includes(S.tab))S.tab='description';const o=S.o.page;
 const body={settings:allSettings,description:()=>F.essentials()+F.short()+F.info()+F.when(),sessions:F.sessions,ticket:F.ticket}[S.tab],canCrop=S.tab==='sessions'||S.tab==='ticket',full=!canCrop||(S.full[S.tab]&&S.tab!=='ticket');
 const main=!body?people(S.tab):`<div class="mobsw"><div class="seg">${act('mob','edit',S.mob==='edit'?'on':'','Edit')}${act('mob','prev',S.mob==='prev'?'on':'','Preview')}</div></div><div class="split ${full?'':'narrow'} m-${S.mob}"><div class="cards cards-w">${body()}</div><div class="side"><div class="pvbar"><span>${S.tab==='ticket'?'What buyers see':'What people see'}</span>${S.tab==='sessions'?`<div class="seg">${act('full','',full?'':'on','This part')}${act('full','1',full?'on':'','Whole page')}</div>`:''}${full?`<div class="seg">${act('dev','mon',S.dev==='mon'?'on':'',ic('mon',15)+'Desktop')}${act('dev','phone',S.dev==='phone'?'on':'',ic('phone',15)+'Phone')}</div>`:''}</div><div class="pv ${full?'':'crop'}" id="pv">${live(full?'page':'crop')}</div></div></div>`;
 return topbar()+`<div class="wrap" data-c="${idx()}"><div class="head" data-live="head">${LIVE.head()}</div><div data-live="nav">${LIVE.nav()}</div>${o===2?`<div class="withcl">${live('cl','aside','cl')}<div style="min-width:0">${main}</div></div>`:main}</div>`}

/* ---------- shell ---------- */
const bar=()=>{const seg=(a,cur,o)=>`<div class="seg">${o.map(([v,l])=>act(a,v,String(cur)===String(v)?'on':'',l)).join('')}</div>`,n=S.o[S.scr];return `<div class="bar" role="group" aria-label="Prototype controls">${seg('scr',S.scr,[['list','List'],['page','Course page']])}${act('v',-1,'ib',ic('left'),'aria-label="Previous version"')}<span class="vn">${n}: ${OPT[S.scr][n]}</span>${act('v',1,'ib',ic('chev'),'aria-label="Next version"')}${seg('role',S.role,[['instructor','Instructor'],['admin','Org Admin']])}</div>`};
let toastT;const toast=(m,l,a,g)=>{document.querySelector('.toast')?.remove();document.body.insertAdjacentHTML('beforeend',`<div class="toast" role="status">${m}${l?act(a,g,'',l):''}</div>`);clearTimeout(toastT);toastT=setTimeout(()=>document.querySelector('.toast')?.remove(),5000)};
const app=document.getElementById('app');
/*FIT*/
function render(top){const pv=document.getElementById('pv')?.scrollTop||0,y=scrollY,ae=document.activeElement,cw=ae?.closest?.('[data-c]')?.dataset.c,pre=cw!=null?`[data-c="${cw}"] `:'',key=ae?.dataset?.a?`[data-a="${ae.dataset.a}"][data-g="${CSS.escape(ae.dataset.g)}"]`:ae?.dataset?.b?`${pre}[data-b="${ae.dataset.b}"]${ae.type==='radio'?`[value="${ae.value}"]`:''}`:null;
 app.innerHTML=(S.scr==='list'?List():Page())+bar();fit();const n=document.getElementById('pv');if(n){n.style.scrollBehavior='auto';n.scrollTop=pv;n.style.scrollBehavior=''}scrollTo(0,top?0:y);if(key)document.querySelector(key)?.focus({preventScroll:true});
 try{history.replaceState(null,'','#'+S.scr+'-'+S.o[S.scr])}catch{}}
function refresh(){document.querySelectorAll('[data-live]').forEach(e=>{const[n,a]=e.dataset.live.split(':');e.innerHTML=LIVE[n](a)});fit();document.querySelectorAll('[data-count]').forEach(e=>e.textContent=`${(get(e.dataset.count)||'').length} / ${e.dataset.max}`)}
function show(){const pv=document.getElementById('pv'),e=pv?.querySelector(`[data-z="${S.z}"]`);if(!e)return;const a=pv.getBoundingClientRect(),b=e.getBoundingClientRect();if(b.top<a.top+20||b.bottom>a.bottom-20)pv.scrollTop+=b.top-a.top-60}
/*ZT*/
const openPage=(i,t)=>{d=DB[i];S.type=d.type;S.scr='page';S.tab=t||'description';S.z=null;S.pop=null;S.mob='edit'};
const ACT={
 scr:g=>{if(g==='list'){S.role='admin';S.type=d.type}S.scr=g;S.pop=null;return 1},
 v:g=>{S.o[S.scr]=(S.o[S.scr]-1+ +g+3)%3+1;S.pop=null},
 role:g=>{S.role=g;S.pop=null;if(g==='instructor'&&S.scr==='list'){S.scr='page';S.tab='description';setTimeout(()=>toast('Instructors have no course list, so this is the course page.'));return 1}},
 list:g=>{S.scr='list';S.type=g;S.pop=null;return 1},open:g=>{const[i,t]=g.split('|');openPage(+i,t);return 1},
 exp:g=>{S.exp=S.exp===+g?null:+g;S.pop=null;S.open={};if(S.exp!=null)d=DB[S.exp]},only:()=>{S.only=!S.only},
 addc:()=>{const c=mk({type:S.type});if(S.type==='event')c.weekday='None';DB.push(c);d=c;S.exp=DB.length-1;S.only=false;setTimeout(()=>document.querySelector(`[data-c="${S.exp}"]`)?.scrollIntoView({block:'start'}))},
 rpop:g=>{S.pop=S.pop==='r'+g?null:'r'+g},pop:()=>{S.pop=S.pop?null:'head'},pub:g=>{DB[g].published=true;toast('Published.')},
 tab:g=>{S.tab=g;S.z=null;S.mob='edit';S.pop=null;return 1},mob:g=>{S.mob=g},dev:g=>{S.dev=g},full:g=>{S.full[S.tab]=!!g},
 go:g=>{openPage(idx(),g);return 1},
 fix:g=>{const[i,t,p]=g.split('|');openPage(+i,t);if(p==='deadline')S.open.join=1;setTimeout(()=>{focusP(p);show()});return 1},
 tog:g=>{if(g==='ticket'&&d.ticket){const n=d.tiers.reduce((a,t)=>a+(t.sold||0),0);if(n){toast(`${n} tickets are already sold, so this can't be switched off.`);return}}
  d[g]=!d[g];if(d[g]&&g==='ticket'){if(!d.tiers.length)d.tiers=[{name:'',price:'',cap:''}];toast('There is now a Ticket tab.','Open it','open',idx()+'|ticket')}},
 publish:()=>{d.published=!d.published;toast(d.published?'Published.':'No longer published.')},cover:()=>{d.cover=!d.cover},b2:()=>{S.open.b2=1},
 locadd:()=>{d.locs.push({kind:'Online',addr:''})},locdel:g=>{d.locs.splice(g,1)},teamadd:()=>{d.team.push(['Mara Feldt','Tobias Lorenz','Ines Albrecht'].find(n=>!d.team.includes(n))||'New person')},teamdel:g=>{if(d.published&&d.team.length===1){toast(`A published ${word()} needs at least one person.`);return}d.team.splice(g,1)},
 sopen:g=>{S.open['s'+g]=!S.open['s'+g]},sdel:g=>{d.sessions.splice(g,1);Object.keys(S.open).forEach(k=>/^s\d/.test(k)&&delete S.open[k]);S.z=null},
 sadd:()=>{const l=d.sessions.at(-1),n=l?new Date(new Date(l.date+'T12:00').getTime()+7*864e5).toISOString().slice(0,10):'2027-03-16';d.sessions.push({date:n,start:l?.start||'18:00',end:l?.end||'20:00',title:'',desc:'',speaker:'',opt:false,pub:false})},
 radd:g=>{d[g].push(g==='qs'?{text:'',req:false}:{name:'',price:'',cap:''})},rdel:g=>{const[k,i]=g.split('.');d[k].splice(i,1)},noop:()=>{toast('Not part of this prototype.');return 'skip'}
};
const own=e=>{const c=e.target.closest('[data-c]');if(c)d=DB[c.dataset.c]};
document.addEventListener('click',e=>{own(e);const b=e.target.closest('[data-a]');if(b){if(b.disabled)return;document.querySelector('.toast')?.remove();const r=ACT[b.dataset.a](b.dataset.g);if(r!=='skip')render(r);return}
 const k=e.target.closest('[data-z]')?.dataset.z;
 if(k){const m=k.match(/^s(\d+)$/);let[t,p]=m?['sessions',`sessions.${m[1]}.title`]:ZT[k];if(k==='f-price'&&!d.ticket)[t,p]=['settings',''];if(k==='f-when'&&ev())[t,p]=['sessions','sessions.0.date'];S.tab=t==='settings'&&!admin()?'description':t;S.z=k;S.mob='edit';render();focusP(p);return}
 if(S.pop&&!e.target.closest('.pop')){S.pop=null;refresh()}});
document.addEventListener('input',e=>{const p=e.target.dataset?.b;if(!p)return;own(e);const t=e.target;set(p,t.type==='checkbox'?t.checked:t.value);if(t.hasAttribute('data-r')||t.tagName==='SELECT'&&p.endsWith('.kind'))render();else refresh();
 document.querySelectorAll(`[data-c="${idx()}"] [data-b="${p}"]`).forEach(x=>{if(x!==t&&x.type!=='radio')x.value=t.value})});
document.addEventListener('focusin',e=>{const k=e.target.dataset?.fz;if(!k||S.scr==='list')return;S.z=k;refresh();show()});
document.addEventListener('toggle',e=>{if(e.target.dataset?.d)S.open[e.target.dataset.d]=e.target.open},true);
document.addEventListener('keydown',e=>{if(e.target.matches('input,textarea,select'))return;if(e.key==='ArrowLeft'||e.key==='ArrowRight'){ACT.v(e.key==='ArrowLeft'?-1:1);render()}if(e.key==='Escape'&&(S.pop||S.z)){S.pop=null;S.z=null;render()}});
addEventListener('resize',fit);
const hm=location.hash.match(/^#(list|page)-([123])$/);if(hm){S.scr=hm[1];S.o[hm[1]]=+hm[2]}
render(1);
