# Handoff: Hindi in place of Gujarati: Safety emergency screens + Hindi film (30 Dec 2026)

- Nimish, 07:51Z: show Hindi and regional languages, not Gujarati. On the site, Gujarati appeared only on the three
  emergency screens on Safety (hold, sent, alarm). The app printed those labels in three languages. PR 1329 makes the
  demo show English and Hindi (other companies keep their own language), and the brochures thread took fresh shots
  from a local demo running it (`marketing/brochures/img/p-sos-*.jpg`). They are now `img/p/p-sos-*-hi.webp`, at the
  same size and layout as before, so the highlight on "I'm going" still fits. New names keep browsers from showing the
  cached Gujarati copies.
- Film: the Hindi film from the film thread (`/mnt/project-files/uptimo-film-web-hindi.mp4`, Mac master
  `uptimo-v5-web4.mp4`): no Gujarati anywhere (the emergency phone at 85.5-90 s now reads English and Hindi), Aakash
  end card. `day.mp4?v=20261230hi`, 1280x720, 8.5 MB. All seven inside-page scenes are recut from it, at the same
  times as before (found by frame matching): breakdowns 24.0-26.7 + 35.0-47.0, pm 9.5-21.5, machines 62.5-69.5 +
  103.5-108.6, chat 75.0-84.6, costs 91.0-103.0 + 111.3-115.5, safety 84.6-90.2, who 0.5-4.3 + 117.0-121.5. No tag blur
  is needed any more. Their URLs carry `?v=hi`. Script: `marketing/website-v3/tools/cut2.sh`.

# Earlier: public website, faster loading + ₹1,000 screens + new film + new Home line (30 Dec 2026)

- Live before this PR: 9dc3edd (contact = Aakash, "In testing" removed), deployed 07:5xZ, invalidation
  IDGZ5CWT4X9CP7YTYEPAP5TXHF. Backup: Mac `~/argus-backups/website-live-202612301316`, bucket `_live-202612301316/`.
- Faster loading (Nimish 07:27Z asked; coordinator timed the live site):
  - `Archivo.ttf` (658 KB) -> `Archivo.woff2` (91 KB): same variable font (wght 100-900, wdth 62-125), cut to Latin,
    Latin-1, punctuation, arrows, ₹ (`pyftsubset ... --flavor=woff2`). No preload: on slow 4G it made first paint
    later on inside pages.
  - Step-player pictures are cut to the part the page can show (`img/c/`, 3.4 MB -> 0.8 MB). Tool:
    `marketing/website-v3/tools/slim.py`, run after `gen.py`; it rewrites the steps' fractions and keeps a manifest
    so it can run again. 85 pictures nothing uses any more were dropped from the repo copy.
  - Step-player pictures and clips load only when within ~600-800 px of the screen (`site.js`); clips are
    `preload="none"` until then. Hidden (phone-only / desk-only) players never load.
  - Slow 4G (1.6 Mbps, 150 ms) on a 390 px phone, local copy: Home load 19.0 s -> 3.1 s (1.65 MB -> 0.56 MB),
    Breakdowns 15.7 s -> 3.6 s, Plant heads 10.4 s -> 2.6 s. First paint about the same (1.2-1.7 s).
  - Home hero: the old line fades out (0.25 s) before the next fades in (after 0.3 s). At 390 px with 4x CPU
    slowdown the second line's opacity during a change was 0.50 before, 0.00 now.
- ₹1,000 an hour (Bhaven via Nimish 07:04Z): Money Matters, Compare and the money clip retaken on the Mac's local
  demo. Money Matters' total (₹6.19 lakh, 619 h) is not in any crop (the morning's clip tickets added 2 h; the
  brochure says 617 h). Compare's cards changed order (no Availability row), so its alt text and lead changed.
- Film: the new master from the film thread (no demo tag, "Kind" heading fixed, Aakash end card), 1280x720,
  8.5 MB, `day.mp4?v=20261230d`. Inside-page film scenes are unchanged.
- Home line, title and description now use Nimish's wording (07:50Z): "Uptimo: Maintenance Intelligence Platform
  for Shopfloors, by Parallax India". The stray `claude:search` meta (preview-only) is gone.
- Next: Hindi in place of Gujarati across the site (Nimish 07:51Z); the film thread is making a Hindi film.

# Earlier: public website, "In testing" removed (30 Dec 2026)

- Nimish, 30 Dec 07:22Z: remove the "In testing" wording everywhere. On the website it appeared three times, all on
  Safety: the page description, the lead, and the badge on "Phone-free shift". It now reads "a phone-free shift on
  their own Android phones". "Android 11 and later. There is no iPhone version." stays. No picture or film frame
  carried the badge.

# Earlier: public website contact is now Aakash (30 Dec 2026)

- Bhaven's request, passed on by Nimish at 07:04Z on 30 Dec: the public contact is now Aakash, sales@parallaxindia.com,
  +91 88666 11715. That covers the footer of every page, the call and mail links, the form messages and the film's end
  card (0:2:05 to the end; the old line is covered and the new one drawn in Archivo, so it matches). Entries from the
  form still go by email to Bhaven (the Lambda's leads_email is unchanged) until Nimish says otherwise.
- css/js/form.js are now `?v=20261230c`, and the film is `day.mp4?v=20261230c`.
- Still open: the made-up machine-hour value changes from ₹1,800 to ₹1,000. Screens and clips showing rupees need
  retaking once the demo data changes. That is owned by the brochures thread. The film shows no rupee figures.

# Earlier: film button and Plant heads chart (30 Dec 2026)

- v3 (PR 1312) went live at https://uptimo.parallaxindia.com at 05:29Z on 30 Dec, from 6be9f42. The old
  one-page site is backed up on Nimish's Mac (`~/argus-backups/website-live-202612301059`) and in the bucket under
  `_live-20261230/`. Rollback: sync that backup back, or `git checkout d7203b4 -- website && ./deploy.sh`.
- This change:
  - "Watch a factory day" button on Home and a "Watch the whole film (2:10)" link under every inside page's film
    scene. They open the whole silent film (`website/film/day.mp4`, 1280x720 H.264, 8.6 MB, 130 s) in a
    `<dialog>` built by `site.js` on the first click. Nothing loads until then (`preload="none"`). Escape, Close
    or a click outside closes it and pauses the film.
  - The film is the website version from the film thread (`uptimo-v5-web.mp4`: demo tag removed, result lines
    reworded), re-encoded for the web. There's no WebM copy, because H.264 MP4 plays in every current browser
    and keeps the repo smaller.
  - Plant heads, "Hours lost, in rupees": the second frame cut off the chart's bottom axis label. The frame is now
    a little taller (`A_HP2` in the generator).
  - `site.css` and `site.js` are now `?v=20261230b`, so browsers that cached this morning's copy pick up the new
    ones.
- Checked here: Playwright at 1440 and 390. The button opens the dialog, the film plays (130.2 s), Escape and
  Close shut it and pause the film, and there are no console errors. The Plant heads frame now shows the axis
  label. eslint and prettier are clean, and site.css has no raw colours.
- Known flaw in the film (not the site): at 1:48 the Warranty/AMC table in the captured app screen shows the
  "Kind" column heading twice. It needs a re-cut by the film thread.
- Deploy runs from Nimish's Mac (`~/argus-website`, `AWS_PROFILE=uptimo-tf`; if the sign-in has expired:
  `aws login --profile argus-demo`).
