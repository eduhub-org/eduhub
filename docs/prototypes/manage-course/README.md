# PROTOTYPE: manage course list and page

Throwaway, sample data, never merge. Open the HTML files in a browser.

- `round-1.html`: three layouts of the course page. Chosen: **A** (form and
  live page).
- `round-2.html`: completion marks and the course list. Chosen: **list 3**
  (`#list-3`, pie and next step) and **page 1** (`#page-1`, marks on the tabs).

The bar at the bottom switches screen, version and role. `src/` holds the
sources the two files were generated from; the rules for what is needed to
publish are in `checks()`, `phase()` and `next()` in `src/app2.js`.
