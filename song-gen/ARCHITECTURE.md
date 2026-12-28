# Song-Gen — technical architecture

Status: prototype built at `/song-gen/` (static, client-side). This document is the
bridge from that prototype to a production system. It answers "how would this actually
work" — the business question is deliberately left to David.

---

## 1. What the prototype is, and what it is not

**Is:** the complete user-facing surface. All six intake steps, the free lyric preview,
checkout, the production/QC view, and the private delivery page. Real validation, real
pricing math, real state machine. The prototype is where product decisions get made
cheaply.

**Is not:** a backend. There is no server, no database, no model call, no audio render,
no payment. Everything is simulated in `js/songgen.js` behind a clean seam.

**The seam that matters.** Every simulated stage is one function the production system
replaces with a network call:

| Prototype function | Production replacement |
|---|---|
| `generateLyrics()` | one M2.7 call returning lyrics + caption JSON |
| `runPipeline()` | render + the six QC gates in `pipeline/qc.py` |
| `priceBreakdown()` | Stripe Checkout session, same line items |
| `localStorage` | Postgres + object storage |
| fake player | signed S3/R2 URL for the finished MP3 |

That means the prototype is not throwaway work. The screens, the validation rules, and
the pricing are the spec; only those five seams change.

---

## 2. Production system — shape

```
Browser (the prototype, unchanged)
   │
   ├── POST /api/intake/normalize     → validates + normalizes to intake.json
   ├── POST /api/preview              → M2.7 call, returns lyrics + caption  (FREE, no card)
   ├── POST /api/checkout             → Stripe Checkout session
   └── GET  /s/<token>                → private delivery page
                                        │
Worker (queue)                         │
   ├── render (Suno Pro / rented GPU)
   ├── QC: 6 gates (pipeline/qc.py)
   ├── human spot-check queue
   ├── delivery + email
   └── revision loop
```

**Why a queue and not a request/response render.** A render takes 30–90 seconds and may
need retries (Suno rate-limits; GPU jobs queue). Holding an HTTP connection open for
that is fragile and loses the job on a client disconnect. The render is a background
job with a durable record; the browser polls or we push via SSE.

**Why the free preview is free.** It costs one text-model call (~$0.01) and zero
renders. It is the highest-leverage thing in the funnel: the buyer approves lyrics
*before* money is spent, so the render is right the first time, and the buyer has
already emotionally invested. Competitors discovered this independently — MelodyKeep
(pre-launch lyric preview), Sung with Love (60-second audio preview), Dovetune (preview,
no card). We are not inventing it; we are not leaving it on the table either.

---

## 3. The model call (the core of the product)

One call to M2.7 returns **both** the lyrics and a structured music caption. This is
the single most important technical decision in the system, because splitting it into
two calls loses information: the caption must be derived from the lyrics' meter,
phrasing, and emotional register, not generated independently.

```
input:  intake.json (normalized) + prompts/lyrics_caption.md
output: { title, lyrics[ {section, text} ], caption{...}, coverage_check{...} }
```

`caption` carries the render direction:

```json
{
  "genre": "acoustic folk-pop",
  "tempo": "slow",
  "vocal": "warm female alto",
  "energy": "intimate",
  "instrumentation": ["fingerpicked guitar", "piano"],
  "exclude": ["drums", "electronic"],
  "pronunciation_hint": "AL-en, two syllables",
  "pronunciation_tier": 2,
  "structure": "verse-chorus-verse-chorus-bridge-chorus",
  "style_tags": ["driving with the windows down"]
}
```

Two rules the caption must obey:

1. **Never name an artist.** Genre and feel only. Naming an artist is a rights problem
   and it caps output quality.
2. **Never include a literal name in the render direction that could be mispronounced.**
   The caption carries *phonetics*, not orthography. `pronunciation_hint` is what the
   renderer is told; the name is only in the lyrics text.

---

## 4. Pronunciation — the quality gate

This is the product. "Allen" sung as "Al-en" is a refund, and a refund is a bad
review, and a bad review on a gift is worse than no review.

Three tiers, in descending reliability:

| Tier | Input | Mechanism | Cost |
|---|---|---|---|
| 1 | Buyer records the name | Extract phonemes from the recording, pass to render as pronunciation guidance | ~free |
| 2 | Buyer types a hint ("AL-en") | Map hint → phoneme guidance in the caption | free |
| 3 | Nothing | Guess from spelling | free |

**Tier 1 is the killer feature.** A competitor's name sung wrong is a refund; if the
buyer gives us ground truth, that failure mode is gone. It also justifies the intake
length — the recording is the reason the buyer tolerates six steps.

**The gate.** After rendering, forced alignment checks the name token in the audio
against the expected phonemes. Alignment is a hard requirement; the tooling for it is
**not yet operational** on this stack (it needs a forced aligner such as Montreal
Forced Aligner or Whisper-based alignment running against the caption's phonemes).
Until it exists, tier 3 goes to a **human spot-check queue**, and tier 1/2 are spot
-checked opportunistically.

This is the one place where human labor is not optional, and it should be surfaced as
a cost line, not a hope.

---

## 5. The six QC gates

Implemented in `pipeline/qc.py`. A failure sends the render back — it never reaches the
buyer.

| # | Gate | Checks | On failure |
|---|---|---|---|
| 1 | File validity | Container decodes, duration in tolerance, sample rate | Re-render |
| 2 | Clipping | True peak below −1.0 dBTP | Re-master |
| 3 | Loudness | Integrated loudness −14 LUFS ±1.5 | Re-master |
| 4 | Structure | Section markers present, in order | Re-render |
| 5 | Lyric coverage | Every `verbatim` must-include token appears in the lyrics | Rewrite + re-render |
| 6 | Name pronunciation | Forced alignment of the name token vs. supplied phonetics | Re-render, or human review |

Gate 5 is the one that makes the questionnaire honest. `must_include` entries marked
verbatim become hard coverage requirements — the contract that the song actually
contains what the buyer asked for, not just what the model felt like writing.

---

## 6. Render backend — the open decision

| | Hosted API (Suno Pro) | Rented GPU (self-hosted MiniMax Music 3) |
|---|---|---|
| Ship speed | Days | Weeks |
| Marginal cost per song | Vendor pricing | GPU-hour cost |
| Vendor takes the order | Yes | No |
| Hardware needed | None | 24GB+ VRAM, two CUDA GPUs |
| Portability | Locked to vendor | We own the pipeline |
| What we have | No credential yet | Box has Radeon 780M iGPU, no CUDA |

**Facts established:** MiniMax hosted Music/Lyrics APIs closed to new users on
**2026-08-20** (HTTP 410, status 2153, verified live) — that path is dead, not
transient. The open-weights MiniMax Music 3 needs 24GB+ VRAM and two CUDA GPUs; this
host has none. So the realistic near-term choice is **hosted API**, with rented GPU as
the cost-optimization path later.

**Licensing constraint that matters commercially.** Suno free/basic output is limited
to "lawful, personal and non-commercial purposes." Only **Pro/Premier** assigns Suno's
rights in the output. **Any paid delivery must render on Pro/Premier** — otherwise we
are selling customers a song they do not legally own. This is a cost line item, not a
footnote.

**Recommendation:** hosted API to get to first revenue; migrate the render behind the
same interface once volume justifies GPU cost. The render adapter in
`pipeline/render_suno.py` is written so this swap is a config change.

---

## 7. Data model

`intake.json` is the contract between the frontend and everything downstream. It is
already specified in `pipeline/questionnaire.md`. The rule that keeps it honest:

> Anything collected in the questionnaire that no downstream stage consumes is waste —
> delete it, don't store it.

Three consumers, exactly: the composition prompt, the QC coverage list, and the render
tuning. Nothing else is allowed to read it.

Persistence sketch:

```
orders
  id, token (public delivery), status, created_at
  buyer_email, recipient_email, reveal_style
  price_cents, currency, stripe_session_id
  license, version_count, formats[], rush
  subject_name, occasion_type            # denormalized for the delivery page
  intake_json (jsonb)                    # the full normalized intake
  preview_lyrics (jsonb)                 # what the buyer approved
  render_backend, render_id
  qc_result (jsonb)
  revision_count
songs
  order_id, version_no, audio_url, duration, loudness_lufs, true_peak_dbtp
  qc_passed, human_reviewed_by, human_reviewed_at
revisions
  order_id, requested_by, note, status, result_song_id
```

`intake_json` as `jsonb` rather than columns — the questionnaire will change, and a
migration per field change is not worth it. Query only what you need columns for.

---

## 8. Private delivery

The delivery page is the surprise. It must be:

- **Unindexed** — `noindex` header and meta, robots exclusion on the path.
- **Unguessable** — a long random token, not a sequential id.
- **Recipient-scoped** — if we email the recipient, the link should bind to their
  email; the buyer should be able to revoke.
- **Not on YouTube.** Publishing gift songs destroys the surprise (searchable,
  shareable, algorithmically surfaced), collides with YouTube's "inauthentic content"
  policy for mass-produced AI output, and cannot be registered in Content ID because
  fully AI audio is ineligible — so other AI tracks can claim our uploads. Delivery
  stays on a private page; YouTube is a hand-curated public *catalog* for discovery, if
  we ever want one.

---

## 9. Costs — per song, at $39

Assumptions to be validated against live vendor pricing, not guesses.

| Line | Basis | Estimate |
|---|---|---|
| M2.7 preview + lyrics call | ~4K tokens in, ~1.5K out | ~$0.01–0.03 |
| Render (Suno Pro) | vendor pricing per generation | ~$0.10–0.25 |
| Extra versions | one render each | +$0.10–0.25 |
| Storage + bandwidth | S3/R2, one file | ~$0.01 |
| Stripe fee | 2.9% + 30¢ | ~$1.43 |
| **Human QC** | 1 song ≈ 4–6 min of listening | ~$3–5 |

**The human QC line is the real cost.** It is also the moat and the justification for
pricing above the $29.90 floor that Sung with Love established. ForeverSongs charges
$39 for a three-person check and sells it as the reason to pay more; we can deliver
comparable assurance at lower price and add the printed keepsake.

Marginal cost is roughly $4–7. At $39, contribution margin is ~$32. If QC can be pushed
to automated-forced-alignment with humans only on exceptions, that line drops to
~$0.50–1.00 and margin goes to ~$35. **That is the technical roadmap that actually
moves the business.**

---

## 10. Build order

1. **Prototype (done)** — screens, validation, pricing, state machine.
2. **Backend skeleton** — `/api/intake/normalize`, `/api/preview`, Postgres schema,
   auth for buyers.
3. **Real preview** — wire the M2.7 call behind `/api/preview`. No payments yet. The
   prototype's free-lyric-preview flow becomes real.
4. **Render + QC** — one render backend behind `render_suno.py`, then the six gates.
5. **Payments + delivery** — Stripe, entity account, private page, email.
6. **Forced alignment** — the pronunciation gate. Until this lands, human review on
   tier-3 names.
7. **Revision loop** — the buyer sees what changed, versions, and the keepsake print.

Steps 2–3 are the ones that make it a product instead of a mockup, and they need no
render credential and no business decision.

---

## 11. Open technical risks

| Risk | Impact | Mitigation |
|---|---|---|
| Forced alignment tooling unavailable | Pronunciation gate cannot automate | Human review queue; tier-1 recording reduces exposure |
| No render credential on this host | Cannot produce audio end-to-end | Suno Pro account, or rented GPU endpoint |
| Suno output not commercially licensable on free tier | Legal exposure on every sale | Pro/Premier only, enforced in the adapter |
| Model returns a name the buyer did not approve | Bad experience, refunds | Gate 5 coverage + tier-1 recording + human spot-check |
| Buyer abandons mid-intake | Lost conversion | Progress is saved (localStorage now, DB later); resume by token |

---

## 12. Deliberately not decided here

Brand name, entity structure, pricing tiers beyond the $39 base, and whether the
printed keepsake is a paid add-on or included. Those are business decisions and the
prototype is built so that all four can change without a rebuild.

<!-- project: path:/home/kat/.openclaw/workspace -->
