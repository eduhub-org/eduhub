import base64
b=lambda p:base64.b64encode(open(p,'rb').read()).decode()
css=open('style.css').read().replace('__FONT__',b('/home/user/eduhub/frontend-nx/apps/edu-hub/public/fonts/plus-jakarta-sans/plus-jakarta-sans-latin-wght-normal.woff2'))
js=open('app.js').read().replace('__COVER__',b('cover.jpg'))
open('../manage-course-prototypes.html','w').write(f'<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PROTOTYPE: Manage course page</title><meta name="claude:search" content="Clickable prototype with three layouts for managing a course or event in EduHub: a form beside a live page preview, editing directly on the page, and a guided setup with topic cards. Switch layout, role and example in the bar at the bottom. Dark interface, sample data, nothing is saved."><style>{css}</style></head><body><div id="app"></div><script>{js}</script></body></html>')
