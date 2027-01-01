import base64
s=open('app.js').read()
def cut(a,b): i=s.index(a); return s[i:s.index(b,i)]
def r(t,a,b):
    assert t.count(a)==1,(t.count(a),a); return t.replace(a,b)
lib=s[:s.index("const VN=")]
lib=lib.replace("Three variants (#A, #B, #C)","Round 2: list and course page, three ways each,")
lib=r(lib,"const SAMPLES={","const SAMPLES={")
fields=cut("const get=p=>","/* ---------- checklist")
fields=r(fields,"const card=(h,sub,body)=>`<section class=\"card\">${h?`<h2>${h}</h2>`:''}","const card=(h,sub,body)=>`<section class=\"card\">${h?`<div class=\"ch\"><h2>${h}</h2>${CM[h]?`<span data-live=\"cm:${CM[h]}\">${LIVE.cm(CM[h])}</span>`:''}</div>`:''}")
pg=cut("const LOCKED=","/* ---------- variants")
pg=r(pg,"const edit=()=>S.v==='B';","const edit=()=>false;")
new=open('app2.js').read()
tail=cut("const fit=()=>","function render(")
zt=cut("const ZT=","const ACT={")
js=lib+new.split('/*FIELDS*/')[0]+fields+pg+new.split('/*FIELDS*/')[1].replace('/*FIT*/',tail).replace('/*ZT*/',zt)
b=lambda p:base64.b64encode(open(p,'rb').read()).decode()
css=(open('style.css').read()+open('style2.css').read()).replace('__FONT__',b('/home/user/eduhub/frontend-nx/apps/edu-hub/public/fonts/plus-jakarta-sans/plus-jakarta-sans-latin-wght-normal.woff2'))
js=js.replace('__COVER__',b('cover.jpg'))
meta='<meta name="claude:search" content="Clickable prototype for managing courses in EduHub: a course list with a setup status per course and an expandable settings row, and a course page with a form beside a live preview. Completion marks show what is done and what is open, in three switchable designs. Dark interface, sample data, nothing is saved.">'
open('../manage-course-prototypes-2.html','w').write(f'<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PROTOTYPE 2: Course list and course page</title>{meta}<style>{css}</style></head><body><div id="app"></div><script>{js}</script></body></html>')
