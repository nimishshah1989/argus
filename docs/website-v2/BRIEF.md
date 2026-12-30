# Uptimo website v2: team brief (30 Dec 2026, 00:10 IST)

## What Nimish (the owner) asked, his words

- 18:33Z: "screenshots are partial; unnecessary empty space; also the website feels more like a landing page than a website - i expected a lot more depth; actual screenshots playing in - different elements of the capabilities showcased; whats there for floor workers; supervisors; engineers and management well shown; desk unleashed; capabilities around chat; tickets in chat; attribution; ease of pm scheduling etc; shown properly - it lacks complete depth"
- 18:39Z: "you need a proper professional team designing this ... someone knitting the story, someone writing the copy, someone building the proper animations, someone writing the entire structure of the website, someone going through all the things that if they are properly fine tuned, fine printed, nothing is getting cut off ... It needs to be interactive, motion driven, animated in a certain way, yet modern, classic, B2B driven, something that can be taken seriously by enterprises, organizations."
- Earlier (still true): tell the business value story through capabilities, ELI5, value first, not a feature list. English only on the site (languages only exist in the floor app: speaking a report in Gujarati/Hindi/English). No pricing anywhere (pricing on request). Apple-clean, restrained.
- Coordinator: motion must SHOW HOW THE PRODUCT WORKS (a ticket being raised, taken, closed), not decorate.

## Who reads it

Owners, plant heads and maintenance heads of mid-size Indian manufacturers (many still run on paper registers and WhatsApp), plus enterprise buyers who need to take it seriously. Read /mnt/project-files/marketing/STORY.md (incl. "Who is reading": banned words platform/module/dashboard/analytics/solution/leverage).

## Hard rules (break one and the page fails)

- Claims authority: /mnt/project-files/marketing/claims.md. Only say what the app does today. No result numbers, no customer names (never "Cosmos"), no quotes, no testimonials, no invented logos.
- Phone-free shift: always tagged "In testing", "Android 11 and later. There is no iPhone version." Never "Play Store". Emergency button: never "safety system". Chat: "instead of personal WhatsApp groups", never "replaces WhatsApp"; notices = "announcement-only rooms".
- AI likely causes = pilot only. Sensors/energy/production signals = roadmap only ("where Uptimo is going").
- Every app screen shown is labelled as the demo company. Never use screens showing "Document no. CE-MTN-F-0x" / "DOC. NO." lines, nor any *-busy.png, nor the 1440 desktop d01/d02/d19/d32/d35/d38/d49 (busy day).
- Colours only from website/tokens.css (CSS var(--...)); no raw hex/rgb outside tokens.css (CI rejects it). Plain HTML/CSS/JS, no libraries, no build step needed to serve. Fast on a mid-range Android phone. prefers-reduced-motion respected.
- Contact: Bhaven, +91 73597 56467 (tel + https://wa.me/917359756467), bhaven@parallaxindia.com. Form posts to /api/interest (keep site.js form code and the honeypot as is).

## Material

- Real app screens, whole and readable: /home/user/site/screens/_.webp (d-_ = laptop screen 1200 css px wide at 2x-ish, 1600 px files; p-* = phone 390 css wide, 780x1688). List: `ls /home/user/site/screens`. Source captures and their notes: /mnt/project-files/marketing/screenshots/INDEX.md (+ desktop-1200/w-*.png full pages if a different crop is needed; brochures/img/ has ready crops).
- What the app does, page by page in plain words: /mnt/project-files/marketing/brochures/guide-outline.md (38-page guide) and the guide source in /mnt/project-files/marketing/brochures/src/.
- Current live site: https://uptimo.parallaxindia.com (source /home/user/site: index.html, site.css, site.js, tokens.css, brand/). Home = hero with CSS-3D plant animation, six "places plants lose" scenes, downtime calculator, plans ahead, FAQ, Book a demo form.
- A rough draft of 7 inner pages exists as raw material only: /mnt/project-files/marketing/website-v2/draft-pages.py (generator) and /home/user/site/{floor,supervisors,engineers,management,desk,chat,pm}.html + pages.js. Reuse what's good, discard the rest.
- Known slips on the current home page (coordinator): (1) calculator before input shows a thick white bar and loose dashes, looks broken: needs a proper empty state, amount and label on one baseline; (2) calculator dark card ends halfway down the form, hole at bottom right; (3) hero: the breakdown card covers the back machines and the dashed line to its machine; (4) phone hero: gaps between headline, text and buttons too loose. Also: "Six places" section has tall empty gaps beside small pictures; chat screenshots were cut off inside small boxes.

## Team outputs (all in /mnt/project-files/marketing/website-v2/)

STORY.md (story) · STRUCTURE.md (site map, page skeletons, screen/animation per section) · COPY.md (every word) · build in /home/user/site · CHECK.md (checker's findings).
