<p align="center">
  <img src="docs/shop-measure-correction.png" width="32%" alt="The tailor app's Measure screen for Ramesh Kumar: a shirt drawing with Collar 15½, Shoulder 18, Chest 41, Sleeve 24½, Waist 36, Length 29 and Cuff 9 on their dimension lines, and the words 'no, chest 41' in the voice bar at the bottom">
  <img src="docs/shop-sent-card.png" width="32%" alt="The 'Sent to Ramesh' screen: a paper slip from Meher Tailors, Order 0008, Shirt ₹650, Trousers ₹750, Balance ₹900 (Total ₹1,400, Advance ₹500), Ready by Fri 18 Dec, with the line 'This is what Ramesh sees on WhatsApp'">
  <img src="docs/customer-receipt-link.png" width="32%" alt="The customer page behind Ramesh's WhatsApp link: 'Hi Ramesh, it's booked.', Meher Tailors in Indiranagar, ready by Fri 18 Dec, Shirt and Trousers, the bill, and a 'Pay ₹900 by UPI' button">
</p>
<p align="center"><sub>One order from start to finish. The tailor says the sizes, including a correction ("no, chest 41"). The app draws Ramesh's order slip for WhatsApp, and the link in his receipt opens his order, with the balance he can pay by UPI.</sub></p>

<p align="center">
  <a href="https://tapetalk-shop.duckdns.org"><img src="https://img.shields.io/badge/live-tailor%20app-FF5A0A" alt="Live tailor app"></a>
  <a href="https://tapetalk.duckdns.org"><img src="https://img.shields.io/badge/live-customer%20app-FF5A0A" alt="Live customer app"></a>
  <img src="https://img.shields.io/badge/tests-796%20passing-4B5563" alt="796 tests pass">
  <img src="https://img.shields.io/badge/npm%20dependencies-0-111827" alt="No npm dependencies">
  <img src="https://img.shields.io/badge/starts%20with-docker%20compose%20up-2563EB" alt="Starts with docker compose up">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-all%20rights%20reserved-9CA3AF" alt="All rights reserved"></a>
</p>

<p align="center">
  <b><a href="https://tapetalk-shop.duckdns.org">Tailor app</a></b> &nbsp;·&nbsp;
  <b><a href="https://tapetalk.duckdns.org">Customer app</a></b> &nbsp;·&nbsp;
  <b><a href="https://youtu.be/tknIw3Wnb40">Round 2 demo video</a></b> &nbsp;·&nbsp;
  <b><a href="docs/pitch-deck.pdf">Round 2 pitch deck</a></b>
</p>

tapetalk is a measurement book for India's neighbourhood tailors that fills itself as the tailor speaks. The tailor keeps both hands on the tape and says each size out loud, in English or Hindi. The number lands on a drawing of the garment and is read back in the earphone. After measuring, the tailor says the prices, the advance and the ready-by day. The customer gets a receipt on WhatsApp with a link to the order.

There are two apps, served by one small server:

- **tapetalk shop**, for the tailor: measuring by voice, orders, customers, money and the shop's ratings.
- **tapetalk**, for the customer: their orders with every tailor, their saved sizes, paying the balance by UPI, rating an order, and finding a tailor nearby.

Both run in the phone's web browser and can be added to the home screen. There is nothing to install.

Built for the Scaler x Wispr Flow hackathon "India Runs on Voice", on the theme of livelihoods and small business. The first version was made for Round 2. This one is for the finale on 13 December 2026.

## The problem

A tailor measures with both hands. To note each number, they put the tape down, write it in a paper register, then find the spot on the customer again. Three things go wrong with that register:

- A number gets misread. A rushed 34 can later look like 39. The tailor cuts the shirt to the wrong size, then has to alter it or make it again.
- A page goes missing. When a customer comes back and asks for "same as last time", the tailor has to find the old page. If it is smudged or lost, the tailor measures the customer all over again.
- A delivery date slips. Dates are scribbled in the margins, where they are easy to miss in the wedding rush.

About 1.1 crore custom tailors work in India, roughly 11 million people. 71% of them are women, and 8 in 10 work on their own account, with no hired help to write things down. The typical self-employed tailor earns Rs 6,000 a month. (Periodic Labour Force Survey 2025, as analysed by [Data For India](https://www.dataforindia.com/custom-tailoring/), 6 October 2025.)

The customer has problems of their own. Their sizes sit in one tailor's book, so a new tailor starts from nothing. They have no record of what they paid or when the order will be ready, and no fair way to tell a good tailor from a bad one before trying.

tapetalk replaces the paper register with the phone. The tailor says the number while still holding the tape, sees it on the drawing, hears it back, and corrects it by saying it again. The customer keeps a copy of every order and every set of sizes.

## Try it

Open the live apps on a phone: **[tailor app](https://tapetalk-shop.duckdns.org)** and **[customer app](https://tapetalk.duckdns.org)**. Or run it yourself. You need Docker and nothing else: no key and no `.env` file.

```sh
git clone https://github.com/iAnmolAgarwal/tapetalk.git
cd tapetalk
docker compose up
```

Then open **http://localhost:3000** in Chrome for the tailor app, and **http://localhost:3000/me** for the customer app.

**As a tailor**

1. Tap **Create my shop** and answer one question per screen: the shop's name, its area, your phone number, the one-time code for that number, and a 6-digit PIN. No SMS service is set up, so the code is shown on the screen.
2. Tap the round button at the bottom, then type or say the customer's name and phone number.
3. Tap the microphone and say `shirt`, then `chest 40 waist 36 shoulder 17 and a half sleeve 24 length 29 collar 15`. Say `no, chest 41` to correct a number. Say `trousers` and then the trouser sizes to add a second garment. To type instead of speaking, tap the bar at the bottom.
4. Tap the tick. On the wrap-up screen, tap the microphone and say `shirt 650 trousers 750`, then `advance 500, ready by Friday`.
5. Tap **Send on WhatsApp**. WhatsApp opens with the receipt written in, including the customer's link.

In Hindi, tap **हिंदी** and say `छाती 40 कमर 34 कंधा साढ़े 17 बाजू 24 लंबाई 29 गला 15`, or the same in Latin letters: `chhati chaalis kamar chauntis kandha saadhe satrah baju chaubis lambai untees gala pandrah`.

**As a customer**

Open the link from the receipt, or sign in at `/me` with the customer's phone number. The one-time code is shown on the screen here too.

**With sample shops**

To see Orders, My sizes and Find a tailor full of data, load five invented Bengaluru shops into a fresh data folder before starting the server. This needs Node.js 24 and a checkout of the repository; the tool is not part of the Docker image.

```sh
node tools/seed-demo.js
npm start
```

Every sample shop signs in with its phone number (`5550000101` to `5550000105`) and the PIN `246810`. The sample customer is `5550012345`, with orders at two of the shops. The tool refuses a data folder that already holds other shops, unless it is run with `--force`.

## What you get

### The tailor app: tapetalk shop

<p align="center">
  <img src="docs/shop-welcome.png" width="32%" alt="The tailor app's Welcome screen: 'Hands on the tape, not the pen.', a photo of a smiling tailor with a measuring tape round his neck, and the buttons Create my shop and I already have a shop">
  <img src="docs/shop-code.png" width="32%" alt="The sign-in code screen: 'Enter the code.', six empty boxes, and the line 'No SMS service is set up on this server. Your code is 814453.'">
  <img src="docs/shop-home.png" width="32%" alt="Home for Meher Tailors: 'Nothing due today.', ₹3,400 to collect, and the coming orders by day: Priya Sharma's blouse tomorrow, Imran Qureshi's two shirts on Tue 15, Kiran Shetty's kurta on Thu 17 and Ramesh Kumar's shirt and trousers on Fri 18">
</p>
<p align="center"><sub>Welcome, signing in with a one-time code (shown on the screen while no SMS service is set up), and Home: what is due, by day, and the money still to collect.</sub></p>

<p align="center">
  <img src="docs/shop-measure-shirt.png" width="32%" alt="The Measure screen for Imran Qureshi: a shirt drawing with Collar 16, Shoulder 18½, Chest 42, Sleeve 25, Waist 38, Length 30, and Cuff 9½ highlighted in orange because it was said last; the voice bar shows 'cuff 9 and a half'">
  <img src="docs/shop-wrap-up.png" width="32%" alt="The wrap-up screen for Ramesh Kumar: Shirt ₹650 and Trousers ₹750 with quantity steppers, Total ₹1,400, Advance ₹500, Balance ₹900, Fri 18 picked under Ready by, a camera button for the cloth, a note box, and the voice bar showing 'advance 500, ready by Friday'">
  <img src="docs/shop-order-ready.png" width="32%" alt="The Order screen for Arjun Rao, 'ready for pickup', with the steps Booked, Ready and Delivered, his shirt and trousers with their sizes, the bill, and the buttons Remind about ₹800 and Mark delivered">
</p>
<p align="center"><sub>Measuring: each size sits on the line it measures, and the one just said is in orange. Wrap-up: prices, advance and ready-by day, all said in one breath. One order: its stage, its garments and sizes, its bill and the next thing to do.</sub></p>

<p align="center">
  <img src="docs/shop-orders.png" width="32%" alt="Orders: a filter button set to All orders, 10 orders, and order cards with garment drawings, order numbers, due dates and a Booked, Ready, Delivered track for each">
  <img src="docs/shop-my-shop.png" width="32%" alt="My shop: a drawing of a shop front with the sign Meher Tailors, the area Indiranagar, the figures 4.6 rating, 80% on time and 5 ratings, and rows for Shop details, UPI ID, Language and Read sizes back">
  <img src="docs/shop-measure-hindi.png" width="32%" alt="The Measure screen in Hindi for सुनील वर्मा: a kurta drawing with गला 15, कंधा 17½, छाती 40, कमर 38, बाजू 24 and लंबाई 40, filled from the Hindi sentence shown in the voice bar">
</p>
<p align="center"><sub>Orders, searchable and filtered by stage and payment. My shop, with the rating and on-time figures that customers' ratings produce. And the whole app in Hindi: a kurta filled from a sentence spoken in Hindi.</sub></p>

- **Sign-up and sign-in.** A shop is a name, an area, the owner's phone number and a 6-digit PIN. Creating a shop and signing in both need a one-time code for that phone number. After that, the PIN alone unlocks the app on that phone, even with no signal.
- **Home.** Today's date, what is due today and in the coming days, late orders, and the money still to collect.
- **Measuring by voice.** Seven garments, each with its own drawing: shirt, kurta, trousers, blouse, salwar, sherwani and waistcoat. A card can hold several garments, and quantities ("2 shirts").
- **Live speech.** Words appear while the tailor is still speaking, and each number lands on its line as it is heard.
- **Read-back.** Each size is read back in the earphone once it settles, from short recorded clips in English or Hindi. Without earphones the microphone pauses while the phone speaks, so it does not hear itself.
- **Corrections.** Say the number again ("no, chest 41"), say `undo` to take back the last thing said, or tap a size to type it. A size far outside the usual range is marked on the drawing.
- **Returning customers.** Last time's sizes show faintly on the lines, and "same as last time" (or "पिछली बार जैसा") fills the garment from the last order.
- **Pocket screen.** On a phone, while the microphone is on, the screen turns black after 5 seconds. It shows only the last number in large type and ignores touches, so the phone can listen from a shirt pocket. Holding the bar for 2 seconds brings the card back.
- **Wrap-up by voice.** "shirt 650", "advance 500", "ready by Friday", "total 2000" (split over the garments), "note slim fit", or the same in Hindi ("शर्ट छह सौ", "एडवांस पाँच सौ"). There are also day buttons and a calendar, up to three photos of the cloth, and a note.
- **WhatsApp receipt.** "Send on WhatsApp" draws a slip with the shop name, the garments and prices, the balance and the ready-by day. It then opens the tailor's own WhatsApp with the receipt text and a link to the customer's order page. On phones that can share files, the slip picture goes with it. Later, the Order screen sends a "ready" message and a "thank you" message the same way.
- **Orders.** Search by name, phone number or order number. Filter by stage (being stitched, ready for pickup, delivered) and by payment (balance to collect, paid in full). Mark an order ready, then delivered. When an order is delivered with a balance, the app asks whether the customer paid it at the counter.
- **Customers.** Everyone measured, with what they owe, their sizes and their orders, and buttons to call or message them.
- **My shop.** The shop's rating, on-time share and number of ratings. Also the shop details, the UPI ID customers pay to, the language, and whether sizes are read back.
- **English and Hindi.** Every screen, the read-back and the WhatsApp messages come in both languages. Hindi can be spoken or typed in Devanagari or in Latin letters.
- **Works offline and syncs.** Cards are kept on the phone and backed up to the shop's server when there is a connection. A second phone signed in to the same shop gets them too. The app opens without a connection.

### The customer app: tapetalk

<p align="center">
  <img src="docs/customer-welcome.png" width="32%" alt="The customer app's Welcome screen: 'Your tailor remembers you.', 'Your sizes are saved. Your order is on your phone.', a photo of a tailor handing a folded shirt to a smiling customer, and the buttons See my orders and Find a tailor near me">
  <img src="docs/customer-orders.png" width="32%" alt="Orders for the sample customer: filters All tailors and All garments, and four orders: Meher Tailors' shirt and trousers ready to collect with ₹800 due, Noor Stitch House's kurta ready by Sat 19 Dec with ₹700 due, a delivered shirt with ₹250 due, and a paid pair of trousers">
  <img src="docs/customer-order-hindi.png" width="32%" alt="An order page in Hindi: 'नमस्ते Arjun, ऑर्डर तैयार है।', the steps बुक, तैयार and डिलीवर, शर्ट and पैंट, the bill कुल ₹1,300, एडवांस ₹500, बाकी ₹800, and the button UPI से ₹800 चुकाएँ">
</p>
<p align="center"><sub>Welcome, every order with every tailor in one list, and an order page (here in Hindi).</sub></p>

<p align="center">
  <img src="docs/customer-garment-sizes.png" width="32%" alt="A garment's sizes on the order page: 'Shirt, Measured on Mon 7 Dec at Meher Tailors', a shirt drawing with each size on its line, and the same sizes in a table, all in inches">
  <img src="docs/customer-pay-upi.png" width="32%" alt="The pay sheet: 'Pay Meher Tailors', ₹800, UPI ID mehertailors@okaxis, and the buttons Open my UPI app, Copy UPI ID and I've paid">
  <img src="docs/customer-rating.png" width="32%" alt="The rating sheet: 'How did it go?' for Noor Stitch House's shirt, with five stars for Fit, Yes picked for 'Was it ready by Fri 11 Dec?', four stars for Service, and a Send rating button">
</p>
<p align="center"><sub>On an order: the sizes of each garment on its drawing, the balance paid through the customer's own UPI app, and, once delivered, a rating in three parts: fit, on time and service.</sub></p>

<p align="center">
  <img src="docs/customer-my-sizes.png" width="32%" alt="My sizes: three garments (shirt, kurta, trousers), each with the shops and dates that measured it; the Meher Tailors shirt from 7 Dec is marked Best fit">
  <img src="docs/customer-find-tailor.png" width="32%" alt="Find a tailor: 'Tailors near you.' in Indiranagar, with shop-front drawings for Meher Tailors (200 m, 4.6, 80% on time, 5 ratings), Noor Stitch House (Koramangala, 4.5 km), Kavya Boutique (HSR Layout, new on tapetalk) and Sri Lakshmi Ladies Tailor (Jayanagar, 7.3 km)">
  <img src="docs/customer-tailor-page.png" width="32%" alt="A tailor's page: Meher Tailors, Indiranagar, 200 m away, on tapetalk since 2025; What customers say: Fit 4.6, On time 80%, Service 4.6, from 5 ratings; 2 orders with this tailor; Stitches: Shirt, Trousers, Kurta, Blouse; a Get directions button and call and chat buttons">
</p>
<p align="center"><sub>My sizes from every tailor, with one set per garment pinned as the best fit. Tailors near you, nearest first. And one tailor's page, built only from ratings on real orders.</sub></p>

- **Sign-in.** A phone number and a one-time code, with no PIN, no name and no profile. The number can be typed or said.
- **Orders.** Every order on the server whose customer phone is this number, with any tailor. Orders that need the customer come first: ready, then booked, then delivered. Filter by tailor and by garment.
- **The order page behind the WhatsApp link.** The receipt link works without signing in, and so does the same page reached from Orders. It shows the stage, the ready-by day, each garment with its sizes on a drawing, and the bill. It checks every 2 seconds, so "ready" and "delivered" show up as soon as the tailor marks them.
- **Paying by UPI.** The pay sheet opens the customer's UPI app with the tailor's UPI ID and the amount filled in, or copies the UPI ID. On a wide screen it shows a QR code. "I've paid" tells the tailor, whose Order screen shows the payment.
- **Rating.** For 14 days after delivery the customer can rate fit (1 to 5 stars), on time (yes or no, against the promised day) and service (1 to 5 stars). These ratings are the only source of a tailor's figures.
- **My sizes.** Every set of sizes any tailor took for this phone number, grouped by garment, each with its shop and date. Each set can be shown in inches or centimetres and copied as text. One set per garment can be pinned as **Best fit**.
- **Find a tailor.** Tailors near the customer's location, or near an area they pick, within 10 km and nearest first. Each shows its rating, on-time share and number of ratings, or "New on tapetalk".
- **A tailor's page.** Fit, on time and service from customers' ratings, the garments the shop stitches, how many orders the customer has had there, and buttons to call, message on WhatsApp or get directions.
- **English and Hindi** on every screen.

## How it works

```mermaid
flowchart LR
  M["Microphone"] -->|"key set: audio stream"| E["ElevenLabs realtime<br/>speech-to-text"]
  M -->|"no key, or streaming fails"| B["Browser's own<br/>speech recognition"]
  T["Typing"] --> X
  E -->|"running text"| X["Full transcript<br/>for this card"]
  B -->|"running text"| X
  X -->|"replay() on every change"| P["Rules for a closed vocabulary<br/>src/core, no AI model"]
  P --> C["The card on the phone<br/>IndexedDB"]
  C -->|"backup"| S[("Node server<br/>SQLite, encrypted")]
  C -->|"send"| W["WhatsApp with the receipt<br/>and a link"]
  W --> L["Customer order page<br/>/r/link"]
  S --> L
  S --> A["Customer app<br/>orders, sizes, tailors"]
```

**Two apps, one server.** [`src/server/doors.js`](src/server/doors.js) picks the app by the address the visitor typed. A host whose first part ends in `-shop` (such as `tapetalk-shop.duckdns.org`) opens the tailor app at `/`. So does any host that is not a customer host, which includes `localhost` and a plain IP address. A host listed in `CUSTOMER_HOST` (default `tapetalk.duckdns.org`) opens the customer app at `/`, with the tailor app at `/shop`. On every host the customer app is also at `/me`, and receipt links `/r/<token>` open the customer's order page.

**Why no AI model is needed.** A tailor only ever says a few dozen kinds of words: parts of a garment such as chest and sleeve, numbers, prices, days, and commands such as undo. That vocabulary is closed, so fixed rules written for it understand every sentence. The same sentence always gives the same card, nothing is paid per sentence, and the rules can be tested one by one.

**English and Hindi, in two scripts.** [`src/core/numbers.js`](src/core/numbers.js) reads spoken numbers in English ("forty and a half"), Hindi in Devanagari ("साढ़े चालीस", "३६") and Hindi in Latin letters ("saadhe chaalis", "sava ikkis", "paune pandrah", "dedh", "dhai"). [`src/core/garments.js`](src/core/garments.js) holds every garment's measurement lines with their spoken names in both languages and a sane range for each. Trade words with no line of their own, such as "ghera 60", are kept as a note.

**Common mishearings are repaired.** If speech recognition writes "chess 40", the rules see a number after it and read it as chest 40. The rewrite happens only where a measurement word is expected, so "test the zip" in a note stays as it is ([`src/core/mishear.js`](src/core/mishear.js)).

**The whole transcript is replayed.** The page keeps everything heard for the current card as one text and rebuilds the card from scratch on every change, final or not ([`src/core/session.js`](src/core/session.js)). So a pause never splits a measurement ("inseam", a pause, then "16" is still inseam 16). The card follows when the recogniser rewrites earlier words, and a later statement wins over an earlier one. The wrap-up screen reads prices, advance, dates and notes with its own rules ([`src/core/wrapvoice.js`](src/core/wrapvoice.js)).

**Speech, with a fallback at each step.** With `ELEVENLABS_API_KEY` set on the server, the page streams microphone audio (16 kHz PCM from an audio worklet) to ElevenLabs' realtime speech-to-text, `scribe_v2_realtime` by default. The key never reaches the browser. The page asks the server for a single-use token ([`/api/speech-token`](src/server/transcribe.js)), which works once and expires after 15 minutes, and opens the stream with it. The server sends the garment and number words as key terms and caps token requests per day (`TRANSCRIBE_DAILY_LIMIT`, 20,000 by default). If streaming is not available or fails, the page uses the browser's own speech recognition, which costs nothing. Where there is no speech at all, the tailor types the same sentence or taps the number.

**Read-back without the browser's voice.** Every read-back is put together from short recorded clips, one audio file per language, so "17½" sounds the same on every phone ([`src/core/speakplan.js`](src/core/speakplan.js), made by [`tools/make-clips.mjs`](tools/make-clips.mjs)). If the microphone hears the app's own read-back, an echo guard drops it, so a playing "chest forty" cannot undo a "no, 41" said over it ([`src/core/echo.js`](src/core/echo.js)).

**The phone is the home of the cards.** The tailor app keeps the shop's cards and customers in IndexedDB, writes the card being made within 300 ms of each change, and backs every changed card up to the server ([`public/tailor/store.js`](public/tailor/store.js), [`public/tailor/sync.js`](public/tailor/sync.js)). It sends changes after every save, when the connection comes back, and every 15 seconds. Each card has a revision number, so a repeated save is harmless and an older copy never overwrites a newer one. Every 45 seconds the app pulls what changed on the server: cards from the shop's other phones, payments and ratings from customers. A service worker keeps the app's files for opening with no connection; it always tries the network first, and never keeps API answers or customer pages ([`public/sw.js`](public/sw.js)).

**Phone numbers and sizes are encrypted at rest.** [`src/server/vault.js`](src/server/vault.js) encrypts with AES-256-GCM and a fresh nonce on every write. Each value is bound to its row, so a copied value will not decrypt anywhere else. The key comes from `DATA_KEY`, or is made on first start and kept in the data folder as `data.key`, never in the database.

- Every card is stored whole and encrypted. Only its status, dates, payment marks and an HMAC of the customer's phone stay readable, so the server can find a customer's orders without storing the number.
- Shop owners' and customers' phone numbers are stored encrypted, with an HMAC for lookup. Cloth photos are encrypted files.
- PINs are hashed with scrypt, a per-shop salt and a server secret. Five wrong PINs lock the number for 15 minutes.
- One-time codes are 6 digits, kept only as an HMAC and for 5 minutes. There are at most 5 requests per number in 15 minutes, and 5 wrong tries burn the code.
- Session tokens and receipt-link tokens are random. Only their SHA-256 is stored. A receipt link works for 90 days.
- The public side (Find a tailor and the ratings) has its own tables. They hold the shop's public details and, per order, the garment, price, dates, on-time and rating numbers. Never a customer's name, phone number or size.

**Ratings and ranking.** A tailor's figures come only from customers' ratings on delivered orders ([`src/server/community.js`](src/server/community.js), [`src/server/rank.js`](src/server/rank.js)). On time is measured against the promised day. A new tailor is ranked as if they already had five ratings of 4.0, and is shown as "New" until they have three. Find a tailor lists shops within 10 km, nearest first ([`src/server/directory.js`](src/server/directory.js)). A shop has no map pin of its own: its distance is measured to the centre of the area the tailor typed, from a table of Bengaluru areas ([`src/core/areas.js`](src/core/areas.js)).

**The same code on both sides.** The rules in `src/core` are plain functions with no input or output of their own. The server serves them to the browser at `/core/*.js`, so the page and the tests run the same parser.

| Piece | What it does |
|---|---|
| [`src/core/parse.js`](src/core/parse.js) | Turns one sentence into actions: customer, garment, set, adjust, unit, delivery, note, command |
| [`src/core/session.js`](src/core/session.js) | Replays the full transcript into a card, with undo, clear, tap edits and "same as last time" |
| [`src/core/wrapvoice.js`](src/core/wrapvoice.js) | Prices, a spoken total, the advance, the ready-by day and notes on the wrap-up screen |
| [`src/core/order.js`](src/core/order.js), [`src/core/message.js`](src/core/message.js) | The order around the sizes (garments, money, status) and the WhatsApp texts in English and Hindi |
| [`src/core/dates.js`](src/core/dates.js) | Spoken dates in English and Hindi to calendar dates: "Friday", "shukravar", "paanch din baad", "12 tareekh" |
| [`src/server/`](src/server) | `node:http` server, the two doors, JSON API, `node:sqlite` storage, encryption, sign-in, receipt links, ratings, Find a tailor, speech routes |
| [`public/`](public) | The tailor app (`index.html`, `app.js`, `tailor/`) and the customer app (`customer/`): plain HTML, CSS and ES modules with no build step, phone first |

## How it maps to the brief

| Requirement | Where it is met |
|---|---|
| Theme: livelihoods and small business | A working tool for self-employed tailors, one of India's largest groups of small-business workers, and an app for their customers |
| Voice-first: the main task is finished by speaking | Every size, corrections, undo, garments, prices, the advance, the ready-by day and notes can all be said. So can the shop's name, area and phone number at sign-up, and the customer's name and number. See [Try it](#try-it) |
| Public repository that starts with `docker compose up` | [`docker-compose.yml`](docker-compose.yml) builds the [`Dockerfile`](Dockerfile) and publishes port 3000 |
| The main screen works with no secret key and no `.env` file | With no key the page uses the browser's speech recognition, and with no SMS service the one-time code is shown on the screen |
| `.env.example` lists the environment variables | [`.env.example`](.env.example) has a comment for each. The full list, including four switches for testing (`CODE_PROVIDER`, `SMS_API_KEY`, `DEMO_PAGE`, `CLIENT_LOG`), is in the table under [Develop](#develop) |
| Own code written during the hackathon, well over 300 lines | About 23,000 lines of JavaScript, HTML and CSS in [`src/`](src) and [`public/`](public), plus about 7,600 lines of tests. There is no starter template and no npm packages; one small QR code file is adapted from an MIT-licensed library (see Credits) |
| Demo video | [Round 2 demo video](https://youtu.be/tknIw3Wnb40) (it shows the Round 2 version) |
| Pitch deck | [Round 2 pitch deck](docs/pitch-deck.pdf) |
| Live link | [Tailor app](https://tapetalk-shop.duckdns.org) and [customer app](https://tapetalk.duckdns.org): one Docker image on a small AWS EC2 instance, behind Caddy for https |

## Quality

- 796 tests on Node's built-in test runner, in 64 files under [`test/`](test). Run them with `npm test`. They cover:
  - numbers in English and Hindi in both scripts, mishearings, dates, the transcript replay with pauses and rewrites, and the wrap-up sentences;
  - read-back timing, the echo guard and the order and money rules behind the tailor's screens;
  - the API, sign-in, codes and lockout, both doors, receipt links, the customer's orders and sizes, ratings and ranking, and Find a tailor;
  - backup and sync between phones, the offline worker, encryption, and the speech routes (daily limit, no key, a failing upstream service), the voice agent and spoken replies, plus the sample-data and demo-seed tools.
- Some checks guard what must never happen:
  - one shop cannot read, change or delete another shop's cards;
  - no public route returns a phone number, a name or a size;
  - every GET leaves the database unchanged, because link previews and crawlers fetch with GET;
  - nothing sensitive is readable in the raw database files.
- The screenshots in this README come from the current app, driven in headless Chrome at phone size (390 px wide), with the sample shops loaded.

## What is not done yet

- **No automatic WhatsApp sending.** The tailor's own WhatsApp opens with the message ready, and the tailor taps send. Setting `WHATSAPP_TOKEN` and `WHATSAPP_PHONE_ID` only changes what hand-sent links may do (see `MANUAL_LINKS`); the sender that would use them is not written. WhatsApp gives no delivery or read confirmation for a message opened this way.
- **One-time codes are shown on the screen** when no SMS service is configured, which is the default. This proves only that the person is at the screen, not that they own the number. `CODE_PROVIDER=sms` and `CODE_PROVIDER=whatsapp` are placeholders that refuse to send until they are written.
- **Distance in Find a tailor is approximate.** It is measured to the centre of the shop's area, not to the shop, and only areas in the Bengaluru table are known. A shop in any other area is listed after the nearby ones, with no distance.
- **Speech without a key depends on the browser.** With no ElevenLabs key the app uses the browser's own speech recognition. A browser that has none gets a line to type into instead.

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
| `DATA_DIR` | `./data` | Folder for the SQLite database, the key file and the cloth photos |
| `SHOP_NAME` | `tapetalk` | Fallback shop name, used when the app does not have the shop's own name |
| `ELEVENLABS_API_KEY` | empty | Optional. Turns on ElevenLabs streaming speech; the key stays on the server |
| `ELEVENLABS_REALTIME_MODEL` | `scribe_v2_realtime` | Optional. Streaming model, or `scribe_v3_live` |
| `TRANSCRIBE_DAILY_LIMIT` | `20000` | Optional. ElevenLabs requests per day for the whole server, before the page falls back to the browser |
| `ELEVENLABS_BASE_URL` | empty | For tests only: a different address for the ElevenLabs API |
| `DATA_KEY` | empty | Optional. The encryption key (64 hex characters, base64 of 32 bytes, or a long passphrase). Empty: one is made on first start and kept in the data folder as `data.key` |
| `PUBLIC_URL` | empty | Optional. The public https address; receipt links use it, and sign-in cookies are marked Secure on it |
| `CUSTOMER_HOST` | `tapetalk.duckdns.org` | Host names (comma-separated) that open the customer app at `/` |
| `MANUAL_LINKS` | `full` without WhatsApp keys, `view` with them | What a hand-sent receipt link may do. `full`: the customer's rating counts. `view`: the link shows the order and takes payment, and a rating is stored but not counted |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID` | empty | Keys for a WhatsApp sender that is not written yet. With both set, `MANUAL_LINKS` defaults to `view` |
| `LEGACY_OPEN_ROUTES` | empty | Empty: the Round 2 open routes (`/api/orders`, `/api/customers`, `/card/:id`) are gone, and speech needs no sign-in. `on`: they answer as in Round 2. `off`: they are gone, and speech needs a signed-in shop, at most 3,000 requests per shop per day |
| `CODE_PROVIDER` | `none` | How one-time codes are delivered. `none` shows them on the screen; `sms` and `whatsapp` are placeholders |
| `SMS_API_KEY` | empty | Read for the `sms` placeholder; nothing uses it yet |
| `DEMO_PAGE` | empty | `1`: turns on `/demo`, a page that makes a demo shop with one tap. A demo shop starts with sample orders and is removed after 48 hours |
| `CLIENT_LOG` | empty | `1`: the phone sends trace lines to the server log, for testing on a real phone |
| `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY` | empty | Optional. Any one turns on the voice agent (`/api/agent`). With more than one, the second is tried once when the first fails |
| `AGENT_PROVIDER` | first key set: `anthropic`, then `openai`, then `gemini` | Optional. Which language model service the voice agent uses |
| `AGENT_MODEL` | `claude-sonnet-5-5` / `gpt-5.4-mini` / `gemini-2.5-flash` | Optional. The model name for that service |
| `VOICE_AGENT` | empty | `off`: the voice agent is off even with a key; the app behaves as it does without one |
| `TTS_VOICE_ID` | `3b8fXc91YHS1i2DYAlBQ` (Laura) | Optional. ElevenLabs voice for spoken replies (`/api/tts`, needs `ELEVENLABS_API_KEY`) |

With Docker, set a variable in your shell first, for example `ELEVENLABS_API_KEY=... docker compose up`. `docker-compose.yml` passes these to the container only when they are set: `ELEVENLABS_API_KEY`, `ELEVENLABS_REALTIME_MODEL`, `TRANSCRIBE_DAILY_LIMIT`, `SHOP_NAME`, `DATA_KEY`, `PUBLIC_URL`, `LEGACY_OPEN_ROUTES`, `MANUAL_LINKS`, `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`, `DEMO_PAGE`, `CLIENT_LOG` and the voice agent's `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, `AGENT_PROVIDER`, `AGENT_MODEL`, `VOICE_AGENT` and `TTS_VOICE_ID`. The data is kept in the `tape-talk-data` volume.

</details>

<details>
<summary><b>Voice agent</b></summary>
<br>

The phone's parser handles most speech by itself. A line it cannot place goes to `POST /api/agent` with `{ app, screen, step, state, transcript, lang, parser }`. The server (`src/server/agent.js`) picks the actions that screen may use from its own whitelist (the phone never sends it), asks a language model with a 2.2 second limit (and a second service, if its key is set, for 1.5 seconds more), and checks the answer: unknown actions, unknown measurement names, numbers outside a sane range and anything past 6 actions are dropped, and `say` is cut to 120 characters. The reply is Hindi when the line has Devanagari or `lang` is `hi`. Receipts, payment, sign out, calls and status changes that message the customer come back with `confirm: true`, so the phone asks first. PIN steps never reach a model (`source: "local"`). On a timeout, a bad answer or an error the answer is `source: "fallback"` with a short "please say that again". An optional `turn` number in the request comes back in the answer. On the Measure screen, `state.asking` names the field being asked: a bare number fills it, `skip_field` and `repeat_question` answer "skip" and "repeat", and `say` stays empty for plain measurements (the app speaks its own line). Spoken replies (`/api/tts`) are kept in `DATA_DIR/tts-cache` (about 2,000 clips, oldest dropped). `source` is also `off`, `limited` (too many calls from one network) or `denied` (sign in first).

`node test/scripts/agent-run.mjs http://localhost:3000` posts 40 typed lines to a running server and prints the score and timings.

</details>

<details>
<summary><b>API</b></summary>
<br>

| Method and path | Who may call it | Returns |
|---|---|---|
| `GET /api/health` | anyone | `{ ok: true }` |
| `GET /api/config` | anyone | Which speech engine is on, how codes are delivered, and the receipt-link mode; `voiceAgent: true` when the voice agent answers (left out when it is off) |
| `POST /api/agent` | anyone on the sign-up, sign-in and PIN screens (tight limit per network); elsewhere the same rules as speech | Always 200: `{ say, lang, actions, confirm, source, provider?, ms }` for one spoken line on one screen. See "Voice agent" below |
| `POST /api/tts` | same rules as speech | `{ text, lang }` (text up to 200 characters) streamed back as `audio/mpeg`; 503 when no ElevenLabs key is set |
| `POST /api/auth/code`, `POST /api/auth/verify` | anyone | A one-time code for a phone number, then a short-lived token for creating a shop or signing in |
| `POST /api/shops`, `POST /api/shops/login`, `POST /api/shops/logout` | anyone | Creates a shop or signs in (code token and PIN), and sets the `tt_shop` cookie; or signs out |
| `GET /api/shop/me`, `PUT /api/shop/me` | signed-in shop | The shop, or a change to its details, such as name, area and UPI ID |
| `GET /api/shop/cards?since=` | signed-in shop | The shop's cards changed since a sync number |
| `PUT /api/shop/cards/:id`, `DELETE /api/shop/cards/:id` | signed-in shop | Backs a card up, or deletes it |
| `PUT`, `GET`, `DELETE /api/shop/cards/:id/photos/:photo` | signed-in shop | A cloth photo of a card (at most three) |
| `POST /api/shop/cards/:id/messages` | signed-in shop | The receipt, ready or thank-you text, with the customer's link and a `wa.me` link |
| `GET /api/r/:token`, `GET /api/r/:token/state` | the link's holder | The customer's order page, and whether it changed |
| `POST /api/r/:token/rating`, `POST /api/r/:token/paid` | the link's holder | A three-part rating, or "I've paid" |
| `GET /api/me`, `POST /api/me/code`, `POST /api/me/verify`, `POST /api/me/logout` | anyone | Customer sign-in with a phone number and a code, in the `tt_me` cookie |
| `GET /api/me/orders`, `GET /api/me/orders/:id`, `GET /api/me/orders/:id/state` | signed-in customer | The customer's orders with every tailor, and one order |
| `POST /api/me/orders/:id/rating`, `POST /api/me/orders/:id/paid` | signed-in customer | A rating, or "I've paid" |
| `GET /api/me/sizes`, `PUT /api/me/best-fit` | signed-in customer | Every set of sizes for this phone, and the Best fit pin per garment |
| `GET /api/tailors?lat=&lng=&area=`, `GET /api/tailors/:id` | anyone | Tailors near a place, and one tailor's page |
| `POST /api/speech-token?lang=en\|hi` | anyone (a signed-in shop with `LEGACY_OPEN_ROUTES=off`) | A single-use token for streaming speech, when a key is set |
| `POST /api/transcribe?lang=en\|hi` | as above | Transcribes one recorded clip, when a key is set |
| `POST /api/demo/shop` | anyone | A demo shop for 48 hours, signed in |

Pages: `/` (the tailor or customer app, by host), `/shop`, `/me` and everything under it, and `/r/<token>`.

</details>

<details>
<summary><b>Project layout</b></summary>
<br>

```
src/core/        parser, numbers, garments, dates, wrap-up rules, read-back plan, echo guard, orders,
                 messages and areas; shared by browser and server
src/server/      node:http server, the two doors, routes, node:sqlite storage, encryption, sign-in,
                 codes, receipt links, ratings, Find a tailor, speech routes
public/          the tailor app: index.html, app.js, tailor/ (screens, phone storage, sync), sw.js
public/customer/ the customer app
public/clips/    the recorded read-back clips, one file per language
tools/           seed-demo.js (sample shops), make-clips.mjs and check-clips.mjs (read-back clips)
test/            node:test suites for core, server and tools
docs/            README images and the Round 2 pitch deck
```

</details>

## Credits

- Tailor workforce figures: Periodic Labour Force Survey 2025, as analysed by [Data For India](https://www.dataforindia.com/custom-tailoring/).
- Optional streaming speech: [ElevenLabs](https://elevenlabs.io) speech-to-text. Default speech: the browser's Web Speech API.
- QR code on the pay sheet: adapted from the [QR Code generator library](https://www.nayuki.io/page/qr-code-generator-library) by Project Nayuki, MIT License ([`public/vendor/qr.js`](public/vendor/qr.js)).
- Shop names, customer names and phone numbers in the sample data and screenshots are invented. The sample phone numbers start with 555, which no Indian mobile number does.

## Licence

All rights reserved. The code is public to be read and judged; it may not be copied or reused without written permission. See [LICENSE](LICENSE).
