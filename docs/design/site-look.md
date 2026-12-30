# How the website looks and works

The website follows the app's one look (the owner's rules of 23 December 2026) and uses the browser's own controls
wherever the browser has one. The rules live in `src/app/[locale]/_assets/globals.css`, under "One look and the
browser's own controls". A page uses these classes; it does not draw its own button, menu or sheet.

## Is there a native look for the web, as on iOS?

There is no system look like Liquid Glass that a website can switch on: a page can blur what is behind it
(`backdrop-filter`), not bend it. What a website can use is the browser's own *controls*. They bring Escape, a tap
outside, Android's back button, focus, screen readers and find-in-page with them, and they work before any script has
loaded. So frosted glass is kept for the site's bar, and everything that opens and closes is the browser's.

## The browser's own controls

| Need | Use | Not |
| --- | --- | --- |
| A menu or a note under a button | `popover="auto"` with `popovertarget`, in a `.pop-box`; class `.pop` (`.pop-note` for a line of text) | state, outside-click and Escape listeners |
| A sheet, a dialog, the phone's menu | `<dialog class="sheet sheet-foot">` (or `sheet-side`), opened by `commandfor` + `command="show-modal"` with a click handler for older browsers, `closedby="any"` and `onClick={closeOnBackdrop}` (`src/lib/close-on-backdrop.ts`); a `<form method="dialog">` closes it without a script | a fixed `<div>` with a backdrop and a scroll lock |
| Sharing | `shareByPhone` first: the phone's own share sheet; `ShareSheet` where there is none (both in `src/components/share/share-sheet.tsx`) | a sheet of our own on every device |
| Text that folds away | `<details class="fold">` with a heading inside `<summary>`; the text stays in the HTML | a button that mounts the text |
| A picker | `<select class="field">` | a hand-made list |
| One of a few | `Radio` (`src/components/ui/radio.tsx`): the browser's radio button. Never a bare `<input type="radio">`: React loses its mark when the page starts up | buttons with `aria-pressed` |
| How much of something | `<meter class="meter">`, `meter-quiet` for the second of two | a `<div>` with a width |
| Search | `<search><form role="search">` with `<input type="search" class="field">` and a `<label>` | a `<div>` with a key handler |
| A form only our script can answer | `method="dialog"`: sent before the script is there, it goes nowhere | no method: what was typed lands in the page's address, and with it in the statistics |
| Back to the top, jump links | `<a href="#…">` | scroll scripts |
| A long list | closed folds (`.fold`), a letter or a group each: the browser draws one when it opens, and all of it is in the HTML | mounting it on scroll |

Types for the newer attributes are in `src/native-html.d.ts`.

A link to a fold, or to a place inside one, opens it (`(composited)/_components/keep-place.tsx`; newer browsers do the second by
themselves). Such a link makes a history entry without the router's state, and Next passes over it on Back: `JumpEntries`
(`src/app/_components/jump-entries.tsx`, in both root layouts) gives it one. On Back to an address that names a place, Chrome
goes to the place, not to where the reader was: `keep-place.tsx` puts that right in the next frame. Gliding starts with the
reader's first press (`data-glides`), never while a page loads. A place that is drawn with an answer (System Dynamics) goes to
itself when it comes, if the address names it.

A link to the same page with another `?query` starts nothing anew, and in a finished build Back does not even draw the page
again. Whatever follows the address reads it with `useSearchParams()`, in a small part of its own inside
`<Suspense fallback={null}>` (`talk/[slug]/talk-landing-switch.tsx`). The development server draws more often than a finished
build does: press the button, then Back and Forward, on a build.

What a reader types or picks over a list is kept in the address with `useKept` (`(composited)/_components/use-kept.ts`), so
that Back, a reload and a shared link show the list as it was left. Open folds need nothing: the public layout keeps them
(`keep-place.tsx`). What a page asks our own API for once it is up, it reads with `useAnswer` (`src/lib/use-answer.ts`): Back
shows the earlier answer at once, so the page is as long as it was and the reader lands where they were. `pushState` and
`replaceState` always pass `window.history.state` on: with `null`, Back from the next page changes the address and leaves that
page on the screen.

## A page

`src/app/[locale]/(composited)/(answers)/animal-powers/page.tsx` (a list page) and `.../how-it-works/page.tsx` (a page that
explains) are built this way. Copy them.

1. `<div className="page flex flex-col gap-12 md:gap-16">`: the page's width (at most 88 rem, on every page), edges and room.
   Never a second `<main>`: the layout has it.
2. `<header className="page-head">`: a breadcrumb `<nav>` on pages below a list, then `<h1>` and one `<p>`. Left, not centred.
3. The thing itself, as high as it can go: the search, the picture, the list, the answer.
4. Sections: `<h2 className="part-title">`, if it helps one `<p className="part-intro">`, then the content straight on the page.
   A section has no box, no border and no fill of its own, and never a box inside a box.
5. At the foot, where to go next: `NextLinks` (`_components/next-links.tsx`). One offer of the app on a page, not three.

| Need | Use |
| --- | --- |
| Titles | `page-title`, `part-title`, `part-title-sm`; a small title over a list or a number: `label`, `label-sm` |
| Things to open, each with a picture and a line | `<ul className="picks">` with `<li><a><img><div><h3>…</h3><p>…</p></div></a></li>` |
| Things to look at first | `<ul className="tiles">` (cut-out animals) or `tiles tiles-photo` (photos), same markup; `tiles tiles-small` for many small ones |
| Page numbers | `HubPaginationNav` (`_components/hub-pagination-nav.tsx`) |
| While a page loads | `PageSkeleton` (`_components/page-skeleton.tsx`), from the folder's `loading.tsx` |
| Plain links to other pages | `rows` with `<Link className="row">`; the arrow comes by itself. `NextLinks` for a whole section |
| Facts | a `<dl>` with a hairline between them |
| Questions and answers | `FaqList` (`_components/faq-list.tsx`) |
| Long text few people read first | `<details className="fold"><summary><h2>…</h2></summary>…</details>` |
| A link in a sentence | `link` (underlined: a colour alone does not tell a link from the words around it) |
| Numbered steps | `StepLabel` (`(home)/_components/home-section-head.tsx`) |
| A table with its sources, a photo with its maker, somebody else's film | `SourcedTableSection`, `CreditedFigure`, `CreditedVideoFigure` (`_components/sourced-blocks.tsx`) |
| A tool, a note, a quote | `box` |

Running text is at most 44 rem wide and at least 16 px; nothing on a page is smaller than 13 px. The look of a list is said once,
on the list: a hundred cards that each carry their own classes are half the page's weight. A `grid` that holds a strip which slides
sideways needs `grid-cols-1`, and the strip's parent `min-w-0`, or the strip pushes a phone's page wider than its screen. A strip
without a link or a button in it gets `tabIndex={0}`, so that the arrow keys can move it.

Text grows. A reader's browser may be set to words twice as large, and the page has to hold: words in `rem`, pictures beside words
and icon-only buttons in `px`, the wide columns of a table in `%`; `grid-cols-1` on a grid that is one column on a phone; `min-w-0`
on the words beside a picture, and `flex-wrap` on a row of short words. A picture with words over it grows with them: a `grid` with `before:aspect-[4/5]`, picture and
words in the same cell, not a box of a set height with `absolute` words.

A name never breaks inside a word on a wide screen. A table makes a column as narrow as its words may break, so `[overflow-wrap:anywhere]`,
which helps a long name on a phone, needs `md:[overflow-wrap:normal]` beside it where a table begins ("Dolp-hin", December 2026).

In the system's high-contrast mode fills and drawn pictures vanish: `btn`, `btn-icon`, `chip-link` and pickers get an edge or the
browser's own look there by themselves. A map or a bar that is only a colour needs `[forced-color-adjust:none]`.

Some articles exist only in the database (the admin's Content Studio), and a local build never shows them. Their hand-made parts are
drawn in frames (`src/app/_components/rendered-code-frame.tsx`) that borrow this site's stylesheet and stand on a dark panel in both
themes. The classes they use are listed in `tailwind.config.js` (`safelist`): do not shorten that list because the code does not use one.

This is Tailwind 3.2: `ps-4`, `pe-4`, `ms-2`, `me-2`, `max-md:` and `min-[360px]:` have no style there and do nothing. Write `pl-4`,
`mr-2`, `[padding-inline-end:1rem]` and `[@media(min-width:360px)]:`.

## Shapes

- Corners: 8 for buttons, fields, boxes, photos and menus (`rounded-control`); 6 for chips and tags (`rounded-tag`);
  12 for the top of a sheet (`rounded-t-sheet`); a section of the page has none. Circles are for faces and for buttons
  that are only an icon. Pills are for progress bars and the system's own switches.
- Buttons: `btn` with `btn-main` (one a screen), `btn-second` or `btn-text`; `btn-sm` in a row; `btn-icon` for an icon.
- Lists of things to open: `rows` with `row`, edge to edge with a hairline, not a stack of cards.
- `box` for a boxed group, `chip` for a label, `chip-link` for a chip that opens or filters.
- Spacing in 4, 8, 12, 16, 24 and 32; 16 at the side of a phone.
- No glow and no coloured shadow. A black shadow only where white words sit on a photo.
- `text-white`, `border-white/10` and `bg-white/10` turn dark in the light theme; only a solid `bg-white` stays white, so a mark drawn
  with it vanishes on a light page (write its strength into the colour: `bg-white/[.18]`, not `opacity`). Words on a photo need the fixed
  `text-[#fff]`, or `theme-dark` around them; what lies over the Ark, a photo or a dark picture stands in `theme-dark` as a whole. Words
  on the lime fill are always `#07100B`.
- Words on a photo bring their own dark ground: a gradient on the element that holds them, so it is as tall as they are
  (the photo head in `src/components/wildlife-guides/guide-detail.tsx`). A photo can be white right under a word, and a server
  without the private key draws no photos: look at such a page with bright ones before you call it readable.
- A picture that may wait: `loading="lazy"` stands in front of `src` in an `<img>`. React sets an element's attributes in the order they
  are written, so behind `src` it comes too late and the browser asks for every picture of the page at once.
- A colour written into `style` does not turn with the theme. Write `rgb(var(--c-white) / 0.6)` for a white,
  `rgb(var(--c-primary-text-400))` for the lime as words (dark green on a light page), or `light-dark(<light>, <dark>)`.
- Motion 0.15 s for a press, 0.3 s for what opens; none for people who ask for less motion.

## Words

- One `h1`, one plain sentence under it, and then the thing itself.
- Words are written as words: no labels in CAPITALS. No label above a title that says the same thing again; a breadcrumb goes
  there, or nothing.
- One link to a place in a list item, not three (picture, title and "Read more"): the whole item is the link.
- No arrow, plus or emoji typed into a link's words; the arrow of a `row` and a `fold` is drawn by the style sheet.
- No row of number boxes unless the number helps somebody choose.
- Text that people and search engines need, but few read first, goes into a `fold` or lower down. It is not removed.

`src/lib/app-design-guards.test.ts` checks what a test can check: the corner sizes, labels in CAPITALS and classes this Tailwind has no
style for.

## For search engines and AI readers

- Everything a page says is in the delivered HTML, folded or not.
- Every guide, every list of guides and the pages that explain the app have a Markdown copy (`/page.md`). The page names it in
  its `Link` header and in its head; `/llms.txt` lists them. A new family of pages gets one in `src/lib/machine-copies/`.
- Real `<a>`, `<button>`, `<label>`, `<nav>`, `<main>` and `<search>`: an agent uses a page through the same tree a
  screen reader does. Nothing smaller than 24 × 24 to press, 44 × 44 where a finger goes.
