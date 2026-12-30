# 0383 — Plate reading on Qwen3-VL in Mumbai, the lookup on Amazon Nova, and every online value checked on its page

Date: 30 Dec 2026 · Thread "Add machines from photos". Supersedes ADR 0380's providers (Claude for the plate,
Anthropic's API for the lookup) and the provider lines of ADR 0382 item 3. Every other rule of 0380–0382 stands.

Nimish, 30 Dec 05:02Z (project chat): "Anthropic, I'm not going to add funds to the credits ... we can directly use a
good cheap model on Amazon Bedrock because it's not some complex set of information. So choose like the most
appropriate open source model or some like a good model that can work from the Bedrock itself ... So just integrate
that accordingly." 05:05Z: "we cant afford to have any source less data".

## Decision

1. **Plate photos are read by Qwen3-VL 235B (`qwen.qwen3-vl-235b-a22b`) on Amazon Bedrock in Mumbai** (on demand in
   `ap-south-1`, no cross-region profile), through Bedrock's Converse API on the server's Bedrock key
   (`AWS_BEARER_TOKEN_BEDROCK`). `AI_PLATE_MODEL` may name another model; a cross-region profile other than India's
   (`us.`, `apac.`, `global.` …) or another region turns plate reading off ("not_india"), so a photo stays in India.
   The other AI features keep their own model (`AI_MODEL`).
2. **Why Qwen3-VL:** a trial on 30 Dec on 8 freely licensed nameplate photos (motors, a transformer, a generator, a
   compressor, and an asset tag with no ratings, to catch invention), 64 values per model, every model from Mumbai:

   | Model                                 | right | blank | wrong | USD per photo   |
   | ------------------------------------- | ----- | ----- | ----- | --------------- |
   | qwen.qwen3-vl-235b-a22b               | 61    | 0     | 3     | 0.0010          |
   | in.moonshotai.kimi-k3                 | 60    | 1     | 3     | 0.022           |
   | moonshotai.kimi-k2.5                  | 59    | 1     | 4     | 0.0014          |
   | google.gemma-3-27b-it                 | 52    | 1     | 11    | 0.00015         |
   | mistral.mistral-large-3-675b-instruct | 49    | 1     | 14    | 0.0011          |
   | in.anthropic.claude-sonnet-5          | —     | —     | —     | account blocked |

   Qwen's three misses: a serial with dots for spaces, one of two speeds on a two-speed motor, a smudged C read as G.
   It invented nothing on the tag. 3 of 64 is about 5%, above the target of under 2% (ADR 0380), on 8 photos only:
   doubtful readings start unticked, a person checks every value, and the score is taken again on real plates from
   the plant before Cosmos relies on it.

3. **The online lookup runs on Amazon Nova 2 Lite with Web Grounding** (`us.amazon.nova-2-lite-v1:0`, system tool
   `nova_grounding`, Converse API, `us-east-1`), on the same Bedrock key. Web Grounding runs in US regions only; only
   the make and model words go there, which Nimish ruled public (ADR 0382). It returns the pages it cited. No Anthropic
   key is used anywhere. Price: 12 USD per 1,000 grounded requests plus tokens, about 1.2 US cents a lookup (AWS price
   list, 30 Dec 2026). Nova 2 Lite's token price was not confirmed, so it is set at 1 / 5 USD per million tokens, high
   on purpose, until read. The key's IAM user needs `bedrock:InvokeTool` on
   `arn:aws:bedrock::<account>:system-tool/amazon.nova_grounding`.
4. **The server checks every online value on its page** (`machine-photos/page-check.ts`). A value is kept only when:
   - its page is one the grounding cited (as before), and
   - the server opens that page itself (HTTPS, port 443, a public address only, checked on the connection's own DNS
     answer, up to 3 redirects, at most 5 MB, 10 s), reads its words (HTML, plain text, or a PDF's text through
     `unpdf`, at most 40 pages), and
   - the page names the machine's model (spelled as `modelKey` reads it, at least 3 characters), and
   - the page prints the figure next to its unit (mm, kg, rpm, kW; for the tool count, words such as tools, pockets,
     stations), or a text value (a spindle taper) as written.
     Otherwise the value is blank. A scanned PDF, a page that will not load or a figure with no unit is blank too. The
     trial showed why: Nova guessed "about 800 kW" for a generator whose plate says 5,000 kW.
5. **The lookup is off until the server is told `AI_LOOKUP=on`.** On 30 Dec the organisation's region rule (service
   control policy p-z1rjqdgl on the management account) denied Bedrock API keys and the grounding tool in us-east-1, so
   a lookup would fail. Changing that rule, or letting containers reach the instance role, is Nimish's decision; until
   then the screen says the lookup is off, in words. `AI_LOOKUP_REGION` names another US region if one is allowed.
6. **Prompts are new versions** (`plate.2`, `lookup.2`), so an old answer is never read as a new one.

## Consequences

- Plate reading works today without Amazon's Anthropic verification, at about a tenth of a rupee a photo.
- Fewer online values than before will show, by design. A value shown has been seen on its page by our own server.
- AWS requires Web Grounding's citations to be kept and shown with the values that use them: each value already shows
  its page.
- The server now opens web pages that a model chose. The checks in item 4 keep it to public HTTPS pages; nothing from
  the page is stored except the value, the page address, its title and the quote the model gave.
