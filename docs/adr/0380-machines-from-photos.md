# 0380 — Add machines from photos: plate reading and an online model lookup

Date: 30 Dec 2026 · Thread "Add machines from photos". Nimish (29 Dec 17:45Z) asked for a machine photo and its
details plate to be taken while the machine is set up, the plate's details read and stored, more found online, and
everything shown for a person's approval. Nimish (30 Dec 02:12Z): "Take the right call, go ahead." Nimish (02:17Z):
make and model information is public, any model may be used for the lookup.

## Decision

1. **Plate photo only, read by Claude on Amazon Bedrock in Mumbai** (as the manuals, ADR 0165), behind the same
   locks as every AI call (ADR 0007): a real key, the data-protection record in production, the company's signed
   consent and its monthly limit. This widens ADR 0007's "text only" for one picture: a machine's details plate,
   which carries no person's data. The **machine photo is never sent anywhere**; it stays in the machine's files.
2. **Online lookup on Anthropic's own API with web search** (`web_search_20260318`, at most 5 searches a call).
   Bedrock's web search runs only in US regions and only for GPT models (AWS docs, checked 30 Dec), so it cannot be
   used from Mumbai. The lookup's input is the machine's **make and model words only**: never the serial, the
   machine code, a photo or the company's name. Because that is public information (Nimish 02:17Z), the lookup needs
   only `ANTHROPIC_API_KEY` on the server, not the company's consent; the monthly limit still counts it.
3. **Nothing read or found is saved until a person ticks it.** A clear reading starts ticked; a doubtful one (not
   fully legible, or not a plain number in the field's unit) starts unticked with its reason; a value that cannot be
   read is blank and is never guessed. Typing over a value corrects it and ticks it. Values found online start
   unticked, each with the page it was found on.
4. **A value found online is kept only if its page is one the search really returned** (`groundLookup`): the
   structured answer carries no citations, so its URLs are matched against the search results; a value must also be
   valid for its spec and quote the page. Pages are ranked maker's own site, then other, then dealer listing; the
   screen marks a dealer listing as less sure.
5. **Where approved values go, no new store:** plate values to the machine's own columns (make, model, serial, year,
   controller, controller model and serial, power kW, kVA); online values to the model's specs (`machine_model`,
   ADR 0280), each with `{url, kind}` beside it; both photos to the machine's files (ADR 0222). One lookup per model
   key serves every machine of that model (the subject id is a hash of the model key). No migration.
6. **Screen S91**, phone first: Settings > Machines > Add machine > "Add from photos"
   (`/settings/machines?photos=new`; `?photos=<machine id>` for a machine already on the list). Step 1 machine photo
   (wide) and plate photo; step 2 the plate kept in view while every value is checked in one card; step 3 the values
   found online. "Add next machine" keeps the kind, for a row of machines. Photos are shrunk on the phone to 2,000 px
   JPEG before they go up.

## Consent wording (plain words, for the company's AI consent document)

"Uptimo may send a photo of a machine's details plate to Claude, run by Amazon in Mumbai, India, to read the
values printed on it. No photo of people, of the machine itself, or of anything else is sent. Uptimo may look a
machine's make and model up on the internet; only those two words are sent. Nothing read or found is saved until
someone at the company ticks it."

There is no consent screen in the app: consent is the signed document recorded per company (ADR 0007).

## Cost (estimate, not measured)

About ₹1–2 to read one plate. About ₹5–10 to look one model up (mostly the searches at $10 per 1,000), shared by every
machine of that model. To be replaced by measured numbers on the plant's real plates.

## Accuracy

Measured on about 30 real plate photos from the plant before it is switched on for a company: each field scored
right, blank or wrong; target wrong under 2 in 100 fields. The repo holds made-up plates only (it is public).
