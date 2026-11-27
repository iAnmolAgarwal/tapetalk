<p align="center">
  <img src="docs/hero.gif" width="100%" alt="Tape Talk on a laptop: sentences such as 'customer 98765 43210 Ramesh', 'shirt', 'chest 40' and 'sleeve 24' go in one at a time, and each number appears on its dimension line of a shirt drawing, until the card is full, chest is corrected to 41, a Friday delivery date and the note 'double pocket' are added">
</p>
<p align="center"><sub>The card filling as the measurements come in. For this recording the sentences were typed into the box on the page; spoken sentences go through exactly the same rules.</sub></p>

<p align="center">
  <a href="https://tapetalk.onrender.com"><img src="https://img.shields.io/badge/live-try%20it%20in%20the%20browser-4d7c0f" alt="Live app"></a>
  <img src="https://img.shields.io/badge/tests-313%20passing-4B5563" alt="313 tests pass">
  <img src="https://img.shields.io/badge/npm%20dependencies-0-111827" alt="No npm dependencies">
  <img src="https://img.shields.io/badge/starts%20with-docker%20compose%20up-2563EB" alt="Starts with docker compose up">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-all%20rights%20reserved-9CA3AF" alt="All rights reserved"></a>
</p>

<p align="center">
  <b><a href="https://tapetalk.onrender.com">Live app</a></b> &nbsp;·&nbsp;
  <b><a href="VIDEO_URL">Demo video</a></b> &nbsp;·&nbsp;
  <b><a href="docs/pitch-deck.pdf">Pitch deck (PDF)</a></b>
</p>

Tape Talk is a measurement card for India's neighbourhood tailors that fills itself as the tailor speaks. The tailor keeps both hands on the tape and says each measurement out loud, in English or Hindi, and the number lands on a drawing of the garment. The card is saved under the customer's phone number and goes to the customer on WhatsApp with the delivery date. It runs in the phone's web browser, with nothing to install and no account.

Built for the Scaler x Wispr Flow hackathon "India Runs on Voice", Round 2, on the theme of livelihoods and small business.

## The problem

A tailor measures with both hands. To note each number, they put the tape down, write it in a paper register, then find the spot on the customer again. Three things go wrong with that register:

- A number gets misread. A rushed 34 can later look like 39. The tailor cuts the shirt to the wrong size, then has to alter it or make it again.
- A page goes missing. When a customer comes back and asks for "same as last time", the tailor has to find the old page. If it is smudged or lost, the tailor measures the customer all over again.
- A delivery date slips. Dates are scribbled in the margins, where they are easy to miss in the wedding rush.

About 1.1 crore custom tailors work in India, roughly 11 million people. 71% of them are women, and 8 in 10 work on their own account, with no hired help to write things down. The typical self-employed tailor earns Rs 6,000 a month. (Periodic Labour Force Survey 2025, as analysed by [Data For India](https://www.dataforindia.com/custom-tailoring/), 6 October 2025.)

Tape Talk replaces the paper register with a card on the phone. The tailor says the number while still holding the tape, sees it on the drawing, and corrects it by saying it again.

## Try it in 30 seconds

Open the **[live app](https://tapetalk.onrender.com)**, or run it yourself. You need Docker and nothing else: no key and no `.env` file.

```sh
git clone https://github.com/iAnmolAgarwal/tapetalk.git
cd tapetalk
docker compose up
```

Then open **http://localhost:3000** in Chrome. Tap the microphone and speak, or type the same sentences into the **Type a sentence** box and press Enter (on a phone, the box is behind the keyboard button).

1. `customer 98765 43210 Ramesh`, then `shirt`
2. `chest 40 waist 34 shoulder 17 and a half sleeve 24 length 29 neck 15`
3. `no, chest 41` to correct a number
4. `delivery Friday` and `note double pocket`
5. `save`, then `send` to open WhatsApp with the receipt written in

For a returning customer, try the sample one that is already saved: `new customer`, then `customer 98765 43210`, `pant`, `same as last time, waist one inch loose`.

In Hindi, tap **हिंदी** and say `छाती 40 कमर 34 कंधा साढ़े 17 बाजू 24 लंबाई 29 गला 15`, or the same in Latin letters: `chhati chaalis kamar chauntis kandha saadhe satrah baju chaubis lambai untees gala pandrah`.

## What you get

<p align="center">
  <img src="docs/laptop-saved.png" width="100%" alt="Tape Talk on a laptop after saving: the customer's phone number and name at the top, garment tabs on the left, a shirt drawing with shoulder 17½, neck 15, sleeve 24, chest 41, waist 34 and length 29 on its dimension lines, and on the right the delivery date Fri 4 Dec, the note 'double pocket', a SAVED No. 0004 stamp, Read back, Print, New customer and a Send button">
</p>
<p align="center"><sub>A saved shirt card on a laptop. Every number sits on the line it measures, so a slip is easy to spot.</sub></p>

<p align="center">
  <img src="docs/phone-card.png" width="32%" alt="The same shirt card on a phone, with the drawing filled and the delivery date and note below it">
  <img src="docs/phone-returning.png" width="32%" alt="A returning customer's trouser card on a phone: the waist shows 34 struck through and 35 beside it, the other measurements copied from the last order, and the line 'Copied from No. 0002'">
  <img src="docs/phone-hindi.png" width="32%" alt="The app in Hindi on a phone: a kurta card for सुनील with छाती 40, कमर 34, कंधा 17½, बाजू 24, लंबाई 29 and गला 15, filled from a sentence spoken in Hindi">
</p>
<p align="center"><sub>On a phone: a filled shirt card; a returning customer's trousers copied with one sentence, waist 34 struck through and 35 beside it; and a kurta card filled from a Hindi sentence.</sub></p>

<p align="center">
  <img src="docs/laptop-register.png" width="100%" alt="The Register: a list of saved cards, each with its number, the customer's name, the garment, the phone number and the delivery date, and a search box for phone or name">
</p>
<p align="center"><sub>The Register replaces the paper book: every card, newest first, searchable by phone number or name. The people in these screenshots are invented sample data.</sub></p>

- six garments, each with its own drawing: shirt, kurta, pant, blouse, salwar and kameez
- spoken entry in English and in Hindi, in Devanagari or in Latin letters, with inches or centimetres
- corrections by saying the number again ("no, chest 41"), and `undo` to take back the last thing said
- a warning when a number is far outside the usual range ("Chest 400? Say it again.")
- delivery dates said the way people say them: "Friday", "shukravar", "paanch din baad", "12 tareekh"
- free-form notes ("note double pocket")
- "same as last time" fetches the customer's last card for that garment, and a change such as "waist one inch loose" keeps the old figure on screen, struck through
- every card saved under the customer's phone number, and listed in the Register
- `send` opens WhatsApp with the receipt and the delivery date written in; the tailor taps send
- every card also has its own printable web page
- `read back` reads the whole card aloud, so the tailor can check it without looking
- every button can also be tapped, and every sentence can be typed

## How it works

```mermaid
flowchart LR
  M["Microphone"] -->|"key set: audio stream"| E["ElevenLabs realtime<br/>speech-to-text"]
  M -->|"no key"| B["Browser's own<br/>speech recognition"]
  T["Type a sentence box"] --> X
  E -->|"running text"| X["Full transcript<br/>for this card"]
  B -->|"running text"| X
  X -->|"replay() on every change"| P["Rules for a closed vocabulary<br/>src/core, no AI model"]
  P --> C["The card on screen"]
  C -->|"save"| S[("Node server<br/>SQLite file")]
  C -->|"send"| W["WhatsApp link<br/>with the receipt"]
```

**Why no AI model is needed.** A tailor only ever says a few dozen kinds of words: parts of a garment such as chest and sleeve, numbers, and commands such as save and send. That vocabulary is closed, so fixed rules written for it understand every sentence. The same sentence always gives the same card, nothing is paid per sentence, and the rules can be tested one by one.

**English and Hindi, in two scripts.** [`src/core/numbers.js`](src/core/numbers.js) reads spoken numbers in English ("forty and a half"), Hindi in Devanagari ("साढ़े चालीस", "३६") and Hindi in Latin letters ("saadhe chaalis", "sava ikkis", "paune pandrah", "dedh", "dhai"). [`src/core/garments.js`](src/core/garments.js) holds every garment's measurement lines with their spoken names in both languages and a sane range for each.

**Common mishearings are repaired.** If speech recognition writes "chess 40", the rules see a number after it and read it as chest 40. The rewrite happens only where a measurement word is expected, so "test the zip" in a note stays as it is ([`src/core/mishear.js`](src/core/mishear.js)).

**The whole transcript is replayed.** The page keeps everything heard for the current card as one text and rebuilds the card from scratch on every change, final or not ([`src/core/session.js`](src/core/session.js)). So a pause never splits a measurement ("inseam", a pause, then "16" is still inseam 16), the card follows when the recogniser rewrites earlier words, and a later statement wins over an earlier one. Commands such as save and send fire exactly once.

**Speech, with a fallback at each step.** Without a key, Tape Talk uses the browser's own speech recognition, which costs nothing. With `ELEVENLABS_API_KEY` set on the server, it streams audio to ElevenLabs' realtime speech-to-text for sharper results. The key never reaches the browser: the page asks the server for a single-use token ([`/api/speech-token`](src/server/transcribe.js)) and opens the stream with that. The server sends the garment words as key terms, limits requests per visitor and per day, and past the daily limit the page goes back to the browser's recogniser. Where speech is not available at all, the tailor types the same sentence or taps the number.

**The same code on both sides.** The rules in `src/core` are plain functions with no input or output of their own. The server serves them to the browser at `/core/*.js`, so the page and the tests run the same parser.

| Piece | What it does |
|---|---|
| [`src/core/parse.js`](src/core/parse.js) | Turns one sentence into actions: customer, garment, set, adjust, unit, delivery, note, command |
| [`src/core/card.js`](src/core/card.js) | Applies actions to a card, flags values out of range, builds the read-back sentence and the WhatsApp receipt |
| [`src/core/dates.js`](src/core/dates.js) | Spoken delivery dates in English and Hindi to calendar dates |
| [`src/core/session.js`](src/core/session.js) | Replays the full transcript into a card, with undo, clear, tap edits and "same as last time" |
| [`src/server/`](src/server) | `node:http` server, JSON API, static files, `node:sqlite` storage, the optional speech routes |
| [`public/`](public) | The page: plain HTML, CSS and ES modules with no build step, phone first |

## How it maps to the brief

| Requirement | Where it is met |
|---|---|
| Theme: livelihoods and small business | A working tool for self-employed tailors, one of India's largest groups of small-business workers |
| Voice-first: the main task is finished by speaking | Customer, garment, every measurement, corrections, delivery date, notes, save and send can all be said; see [Try it in 30 seconds](#try-it-in-30-seconds) |
| Public repository that starts with `docker compose up` | [`docker-compose.yml`](docker-compose.yml) builds the [`Dockerfile`](Dockerfile) and publishes port 3000 |
| The main screen works with no secret key and no `.env` file | With no key the page uses the browser's speech recognition; the server adds two invented sample customers on first start so the screen is not blank |
| `.env.example` lists every environment variable | [`.env.example`](.env.example), each with a comment |
| Own code written during the hackathon, well over 300 lines | About 6,600 lines of JavaScript, HTML and CSS in [`src/`](src) and [`public/`](public), plus about 2,000 lines of tests; no starter template and no npm packages |
| Demo video | [Demo video](VIDEO_URL) |
| Pitch deck | [docs/pitch-deck.pdf](docs/pitch-deck.pdf) |
| Live link | [Live app](https://tapetalk.onrender.com) |

## Quality

- 313 tests on Node's built-in test runner, in 13 files under [`test/`](test). They cover numbers in English and Hindi in both scripts, every demo sentence above, corrections, undo, dates, mishearings, the transcript replay with pauses and rewrites, the API, input validation, and the speech routes (rate limit, daily limit, no key, a failing upstream service). Run them with `npm test`.
- Every demo sentence was run through the real page in headless Chrome at phone width (390 px) and laptop width (1,440 px), with screenshots checked after each step. The screenshots in this README come from those runs.
- The streaming speech path was checked against the live ElevenLabs service with recorded English and Hindi clips of a computer voice. A pause between "inseam" and "16" still gave inseam 16.
- A full order was spoken into a real laptop microphone in Chrome, and again on a phone through the live link, with corrections and pauses. Both times the card filled correctly as the words arrived.

**Not yet checked:**

- Accuracy with a real microphone in a noisy shop, with sewing machines running, has not been measured.
- Hindi speech recognition on Android Chrome has not been confirmed on a real phone.
- WhatsApp gives no delivery or read confirmation for a message opened through a link.

## Develop

<details>
<summary><b>Run it without Docker</b></summary>
<br>

You need Node.js 24 or newer (for `node:sqlite`). There is nothing to install.

```sh
npm start        # node src/server/index.js, on http://localhost:3000
npm test         # node --test test/
```

| Variable | Default | What it does |
|---|---|---|
| `PORT` | `3000` | Port the server listens on |
| `DATA_DIR` | `./data` | Folder for the SQLite database file |
| `SHOP_NAME` | `Tape Talk Tailors` | Shop name on receipts and the card page |
| `ELEVENLABS_API_KEY` | empty | Optional. Turns on ElevenLabs streaming speech; kept on the server |
| `ELEVENLABS_REALTIME_MODEL` | `scribe_v2_realtime` | Optional. Streaming model, or `scribe_v3_live` |
| `TRANSCRIBE_DAILY_LIMIT` | `2000` | Optional. ElevenLabs requests per day before falling back to the browser |

With Docker, set the key in your shell first (`ELEVENLABS_API_KEY=... docker compose up`); `docker-compose.yml` passes it to the container only when it is set.

</details>

<details>
<summary><b>API</b></summary>
<br>

| Method and path | Returns |
|---|---|
| `GET /api/health` | `{ ok: true }` |
| `GET /api/config` | Shop name and which speech engine is on |
| `POST /api/orders` | Saves a card; checks a 10-digit phone, a known garment and numeric values |
| `GET /api/orders?limit=20` | Recent cards, for the Register |
| `GET /api/orders/:id`, `PUT /api/orders/:id` | One card, or an update to it |
| `GET /api/customers/:phone` | A customer and their cards, newest first |
| `GET /api/customers/:phone/last?garment=pant` | The customer's newest card for that garment, for "same as last time" |
| `POST /api/speech-token?lang=en\|hi` | A single-use token for streaming speech, when a key is set |
| `POST /api/transcribe?lang=en\|hi` | Transcribes one recorded clip, when a key is set |
| `GET /card/:id` | The printable card page |

</details>

<details>
<summary><b>Project layout</b></summary>
<br>

```
src/core/     parser, numbers, garments, dates, card and transcript replay; shared by browser and server
src/server/   node:http server, routes, node:sqlite storage, sample data, speech routes
public/       the page, the card page and the garment drawings
test/         node:test suites for core and server
docs/         README images and the pitch deck
```

</details>

## Credits

- Tailor workforce figures: Periodic Labour Force Survey 2025, as analysed by [Data For India](https://www.dataforindia.com/custom-tailoring/).
- Optional streaming speech: [ElevenLabs](https://elevenlabs.io) speech-to-text. Default speech: the browser's Web Speech API.
- Fonts: Archivo, IBM Plex Mono and IBM Plex Sans Devanagari, from Google Fonts, under the SIL Open Font License.
- Customer names and phone numbers in the sample data and screenshots are invented.

## Licence

All rights reserved. The code is public to be read and judged; it may not be copied or reused without written permission. See [LICENSE](LICENSE).
