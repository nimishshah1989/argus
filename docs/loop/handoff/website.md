# Handoff: public website, "In testing" removed (30 Dec 2026)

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
