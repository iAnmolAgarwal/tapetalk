<h1 align="center">tapetalk</h1>

<p align="center"><b>A voice order book for India's neighbourhood tailors and their customers.</b><br>
The tailor taps once and talks, in Hindi or English. The app asks the next question out loud, fills in the order and sends the customer a receipt on WhatsApp.</p>

<p align="center">
  <b><a href="https://tapetalk-shop.duckdns.org">Tailor app (live)</a></b> &nbsp;·&nbsp;
  <b><a href="https://tapetalk.duckdns.org">Customer app (live)</a></b> &nbsp;·&nbsp;
  <b><a href="https://youtu.be/OeZT0LeqhSI">Demo video</a></b> &nbsp;·&nbsp;
  <b><a href="docs/pitch-deck.pdf">Pitch deck (PDF)</a></b>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/tests-796%20passing-4B5563" alt="796 tests pass">
  <img src="https://img.shields.io/badge/npm%20dependencies-0-111827" alt="No npm dependencies">
  <img src="https://img.shields.io/badge/starts%20with-docker%20compose%20up-2563EB" alt="Starts with docker compose up">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-all%20rights%20reserved-9CA3AF" alt="All rights reserved"></a>
</p>

<p align="center">
  <a href="https://youtu.be/OeZT0LeqhSI"><img src="docs/demo-video.png" width="80%" alt="Still from the tapetalk demo video with a play button: 'One tap, then just talk.' next to the tailor app's Measure screen, where Ramesh Kumar's shirt sizes fill in as the tailor speaks"></a>
</p>
<p align="center"><a href="https://youtu.be/OeZT0LeqhSI">Watch the demo video on YouTube</a></p>

Built at the Scaler x Wispr Flow "India Runs on Voice" hackathon finale, Bengaluru, 13 December 2026.

## In 60 seconds

- **Two apps, one small server.** **tapetalk shop** is for the tailor: measuring, orders, customers and money. **tapetalk** is for the customer: their orders with every tailor, their saved sizes, paying by UPI, rating an order and finding a tailor nearby. Both run in the phone's web browser. There is nothing to install.
- **The whole app runs by voice after one tap.** The tailor taps the wave button and talks. A spoken assistant asks for the customer, then each size in turn, reads each size back, takes the prices, the advance and the ready-by day, and offers to send the receipt. The customer app works the same way: "show my orders", "pay the balance", "find a tailor near me".
- **Hindi or English.** The assistant always replies in the app's language, whatever mix of words the person uses. Only the language button, or a clear "speak English" / "हिंदी में बात करो", changes it.
- **Made for a noisy shop.** The microphone stays open, so the app ignores fillers ("hmm", "okay"), its own voice coming back, and people talking to each other nearby.
- **The customer keeps a copy.** The WhatsApp receipt links to the customer's order page: sizes on a drawing of each garment, the bill, the balance to pay by UPI, and a rating once the order is delivered.

<p align="center">
  <img src="docs/shop-measure-correction.png" width="32%" alt="The tailor app's Measure screen for Ramesh Kumar: a shirt drawing with Collar 15½, Shoulder 18, Chest 41 in orange, Sleeve 24½, Waist 36, Length 29 and Cuff 9 on their dimension lines, and the voice strip at the bottom with the dark voice button and the words 'no, chest 41'">
  <img src="docs/shop-sent-card.png" width="32%" alt="The 'Sent to Ramesh' screen: a paper slip from Meher Tailors, Order 0008, Shirt ₹650, Trousers ₹750, Balance ₹900 (Total ₹1,400, Advance ₹500), Ready by Fri 18 Dec, with the line 'This is what Ramesh sees on WhatsApp'">
  <img src="docs/customer-receipt-link.png" width="32%" alt="The customer page behind Ramesh's WhatsApp link: 'Hi Ramesh, it's booked.', Meher Tailors in Indiranagar, ready by Fri 18 Dec, Shirt and Trousers, the bill, and a 'Pay ₹900 by UPI' button">
</p>
<p align="center"><sub>One order from start to finish. The tailor says the sizes, including a correction ("no, chest 41"). The app draws Ramesh's order slip for WhatsApp, and the link in his receipt opens his order, with the balance he can pay by UPI.</sub></p>

## The problem

A tailor measures with both hands. To note each number, they put the tape down, write it in a paper register, then find the spot on the customer again. Three things go wrong with that register:

- A number gets misread. A rushed 34 can later look like 39. The tailor cuts the shirt to the wrong size, then has to alter it or make it again.
- A page goes missing. When a customer comes back and asks for "same as last time", the tailor has to find the old page. If it is smudged or lost, the tailor measures the customer all over again.
- A delivery date slips. Dates are scribbled in the margins, where they are easy to miss in the wedding rush.

About 1.1 crore custom tailors work in India, roughly 11 million people. 71% of them are women, and 8 in 10 work on their own account, with no hired help to write things down. The typical self-employed tailor earns Rs 6,000 a month. (Periodic Labour Force Survey 2025, as analysed by [Data For India](https://www.dataforindia.com/custom-tailoring/), 6 October 2025.)

The customer has problems of their own. Their sizes sit in one tailor's book, so a new tailor starts from nothing. They have no record of what they paid or when the order will be ready, and no fair way to tell a good tailor from a bad one before trying.

tapetalk replaces the paper register with the phone. The tailor keeps both hands on the tape and talks to the app, which asks, listens, says each number back and writes the order. The customer keeps a copy of every order and every set of sizes.

## Try it

Open the live apps on a phone: **[tailor app](https://tapetalk-shop.duckdns.org)** and **[customer app](https://tapetalk.duckdns.org)**. Or run it yourself with Docker:

```sh
git clone https://github.com/iAnmolAgarwal/tapetalk.git
cd tapetalk
docker compose up
```

Then open **http://localhost:3000** in Chrome for the tailor app, and **http://localhost:3000/me** for the customer app.

With no keys at all, the apps work and you can measure by voice with the microphone button on each screen, using the browser's own speech recognition. The hands-free voice mode (the wave button) needs a language model key: set one of `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` or `GEMINI_API_KEY`. Add `ELEVENLABS_API_KEY` for better speech recognition and the app's own voice; without it the app uses the phone's built-in voice.

```sh
ANTHROPIC_API_KEY=... ELEVENLABS_API_KEY=... docker compose up
```

**As a tailor, hands free**

1. Tap **Create my shop**. Tap the wave button and answer out loud: the shop's name, its area, your phone number, then the one-time code. No SMS service is set up, so the code is shown on the screen. The PIN is always typed, never spoken.
2. On Home, tap the wave button and say `new measurement`. The app asks for the customer's name, then the phone number (say `skip` to leave it out), then the garment.
3. The app asks each size in turn. Answer with the number (`40`), or say several at once: `chest 40 waist 36 shoulder 17 and a half`. Say `no, chest 41` to correct one, `skip` to leave one out, `trousers too` to add a garment.
4. When the sizes are done, the app asks for the prices, the advance and the ready-by day: `shirt 650 trousers 750, advance 500, ready by Friday`.
5. Say `send it`. The app asks once more, then opens WhatsApp with the receipt written in, including the customer's link.

In Hindi, tap **हिंदी** first. The app then asks in Hindi, and you can answer `छाती 40 कमर 34 कंधा साढ़े 17`, or the same in Latin letters: `chhati chaalis kamar chauntis kandha saadhe satrah`.

**As a customer**

Open the link from the receipt, or sign in at `/me` with the customer's phone number (the code is shown on the screen here too). Tap the wave button and ask: `show my orders`, `how much do I owe`, `pay the balance`, `rate my last order`, `find a tailor near Indiranagar`.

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
  <img src="docs/shop-welcome.png" width="32%" alt="The tailor app's Welcome screen: 'Hands on the tape, not the pen.', a photo of a smiling tailor with a measuring tape round his neck, the dark round voice button sitting on the top edge of Create my shop, and the link I already have a shop">
  <img src="docs/shop-code.png" width="32%" alt="The sign-in code screen: 'Enter the code.', 'Sent to +91 55500 00101' (a sample number), six empty boxes, the line 'No SMS service is set up on this server. Your code is 282768.', and the dark voice button on the Open my shop button">
  <img src="docs/shop-home.png" width="32%" alt="Home for Meher Tailors: 'Nothing due today.', ₹3,400 to collect, a shop icon at top right, and the coming orders by day: Priya Sharma's blouse tomorrow, Imran Qureshi's two shirts on Tue 15, Kiran Shetty's kurta on Thu 17 and Ramesh Kumar's shirt and trousers on Fri 18. The bottom bar shows Home, Orders, the voice button, the tape for a new measurement, and Customers">
</p>
<p align="center"><sub>Welcome, signing in with a one-time code (shown on the screen while no SMS service is set up), and Home: what is due, by day, and the money still to collect.</sub></p>

<p align="center">
  <img src="docs/shop-measure-shirt.png" width="32%" alt="The Measure screen for Imran Qureshi: a shirt drawing with Collar 16, Shoulder 18½, Chest 42, Sleeve 25, Waist 38, Length 30, and Cuff 9½ highlighted in orange because it was said last; the voice strip has the dark voice button, 'cuff 9 and a half' and the Done tick">
  <img src="docs/shop-wrap-up.png" width="32%" alt="The wrap-up screen for Ramesh Kumar: Shirt ₹650 and Trousers ₹750 with quantity steppers, Total ₹1,400, Advance ₹500, Balance ₹900, Fri 18 picked under Ready by, a camera button for the cloth, a note box, Save and send later, and the dark voice button beside Send on WhatsApp">
  <img src="docs/shop-order-ready.png" width="32%" alt="The Order screen for Arjun Rao, 'ready for pickup', with the steps Booked, Ready and Delivered, his shirt and trousers with their sizes, the bill, and the buttons Remind about ₹800 and Mark delivered">
</p>
<p align="center"><sub>Measuring: each size sits on the line it measures, and the one just said is in orange. Wrap-up: prices, advance and ready-by day, all said in one breath. One order: its stage, its garments and sizes, its bill and the next thing to do.</sub></p>

<p align="center">
  <img src="docs/shop-orders.png" width="32%" alt="Orders: a filter button set to All orders, 10 orders, and cards for Priya Sharma, Imran Qureshi, Kiran Shetty, Ramesh Kumar and Arjun Rao (₹800 to collect), each with a garment drawing, order number, due date and a Booked, Ready, Delivered track, above the bottom bar">
  <img src="docs/shop-my-shop.png" width="32%" alt="My shop, opened from the shop icon on Home: a drawing of a shop front with the sign Meher Tailors, Indiranagar, 4.6 rating, 80% on time and 5 ratings, and rows for Shop details, UPI ID, Language, Read sizes back and Voice understanding">
  <img src="docs/shop-measure-hindi.png" width="32%" alt="The Measure screen in Hindi for सुनील वर्मा: a kurta drawing with गला 15, कंधा 17½, छाती 40, कमर 38, बाजू 24 and लंबाई 40, with the Hindi words 'बाजू 24, लंबाई 40' in the voice strip">
</p>
<p align="center"><sub>Orders, searchable and filtered by stage and payment. My shop, with the rating and on-time figures that customers' ratings produce. And the whole app in Hindi: a kurta filled from a sentence spoken in Hindi.</sub></p>

- **Voice mode.** One tap on the wave button in the middle of the bottom bar, and the app is driven by voice across every screen: sign-up, Home, a new measurement, the wrap-up and sending the receipt. The app speaks first on each screen, asks one thing at a time, and says what it did. A tap while it speaks stops it and listens; a tap while it listens turns voice mode off. Sending a receipt, marking an order ready or delivered (both message the customer), recording a balance as paid, deleting and signing out wait for a spoken "yes".
- **Sign-up and sign-in.** A shop is a name, an area, the owner's phone number and a 6-digit PIN. Creating a shop and signing in both need a one-time code for that phone number. After that, the PIN alone unlocks the app on that phone, even with no signal.
- **Home.** Today's date, what is due today and in the coming days, late orders, and the money still to collect. The bottom bar has Home, Orders, the voice button, a new measurement and Customers.
- **Guided measuring.** Seven garments, each with its own drawing: shirt, kurta, trousers, blouse, salwar, sherwani and waistcoat. In voice mode the app asks the sizes in the garment's own order, says each one back and asks the next ("Chest forty. Shoulder?"). A card can hold several garments, and quantities ("2 shirts").
- **Live speech.** Words appear while the tailor is still speaking, and each number lands on its line as it is heard.
- **Corrections.** Say the number again ("no, chest 41"), say `undo` to take back the last thing said, or tap a size to type it. A size far outside the usual range is marked on the drawing.
- **Returning customers.** Last time's sizes show faintly on the lines, and "same as last time" (or "पिछली बार जैसा") fills the garment from the last order.
- **Wrap-up by voice.** "shirt 650", "advance 500", "ready by Friday", "total 2000" (split over the garments), "note slim fit", or the same in Hindi ("शर्ट छह सौ", "एडवांस पाँच सौ"). There are also day buttons and a calendar, up to three photos of the cloth, and a note.
- **WhatsApp receipt.** "Send on WhatsApp" draws a slip with the shop name, the garments and prices, the balance and the ready-by day. It then opens the tailor's own WhatsApp with the receipt text and a link to the customer's order page. On phones that can share files, the slip picture goes with it. Later, the Order screen sends a "ready" message and a "thank you" message the same way.
- **Orders.** Search by name, phone number or order number. Filter by stage (being stitched, ready for pickup, delivered) and by payment (balance to collect, paid in full). Mark an order ready, then delivered. When an order is delivered with a balance, the app asks whether the customer paid it at the counter.
- **Customers.** Everyone measured, with what they owe, their sizes and their orders, and buttons to call or message them.
- **My shop** (the settings icon on Home). The shop's rating, on-time share and number of ratings. Also the shop details, the UPI ID customers pay to, the language, and whether sizes are read back.
- **English and Hindi.** Every screen, every spoken line and the WhatsApp messages come in both languages. Hindi can be spoken or typed in Devanagari or in Latin letters. Names, areas and notes are shown in the app's language: a name typed as "गीता" shows as "Geeta" in English, and the other way round.
- **Works offline and syncs.** Cards are kept on the phone and backed up to the shop's server when there is a connection. A second phone signed in to the same shop gets them too. The app opens without a connection (voice mode needs one).

### The customer app: tapetalk

<p align="center">
  <img src="docs/customer-welcome.png" width="32%" alt="The customer app's Welcome screen: 'Your tailor remembers you.', 'Your sizes are saved. Your order is on your phone.', a photo of a tailor handing a folded shirt to a smiling customer, the white round voice button with a multicolour wave on top of See my orders, and the link Find a tailor near me">
  <img src="docs/customer-orders.png" width="32%" alt="Orders for the sample customer: filters All tailors and All garments, and four orders: Meher Tailors' shirt and trousers ready to collect with ₹800 due, Noor Stitch House's kurta ready by Sat 19 Dec with ₹700 due, a delivered shirt with ₹250 due, and Meher Tailors' trousers. The bottom bar shows Orders, the white voice button and My sizes">
  <img src="docs/customer-order-hindi.png" width="32%" alt="An order page in Hindi: 'नमस्ते Arjun, ऑर्डर तैयार है।', the steps बुक, तैयार and डिलीवर, शर्ट and पैंट, the bill कुल ₹1,300, एडवांस ₹500, बाकी ₹800, and the white voice button on top of the button UPI से ₹800 चुकाएँ">
</p>
<p align="center"><sub>Welcome, every order with every tailor in one list, and an order page (here in Hindi).</sub></p>

<p align="center">
  <img src="docs/customer-garment-sizes.png" width="32%" alt="A garment's sizes on the order page: 'Shirt, Measured on Mon 7 Dec at Meher Tailors', a shirt drawing with Collar 15½, Shoulder 18, Chest 40, Sleeve 24½, Waist 36 and Length 29, and the same sizes in a table, all in inches">
  <img src="docs/customer-pay-upi.png" width="32%" alt="The pay sheet: 'Pay Meher Tailors', ₹800, UPI ID mehertailors@okaxis, and the buttons Open my UPI app, Copy UPI ID and I've paid">
  <img src="docs/customer-rating.png" width="32%" alt="The rating sheet: 'How did it go?' for Noor Stitch House's shirt, with five stars for Fit, Yes picked for 'Was it ready by Fri 11 Dec?', four stars for Service, and a Send rating button">
</p>
<p align="center"><sub>On an order: the sizes of each garment on its drawing, the balance paid through the customer's own UPI app, and, once delivered, a rating in three parts: fit, on time and service.</sub></p>

<p align="center">
  <img src="docs/customer-my-sizes.png" width="32%" alt="My sizes: three garments (shirt, kurta, trousers), each with the shops and dates that measured it; the Meher Tailors shirt from 7 Dec is marked Best fit. The bottom bar shows Orders, the white voice button and My sizes">
  <img src="docs/customer-find-tailor.png" width="32%" alt="Find a tailor: 'Tailors near you.' in Indiranagar, with shop-front drawings for Meher Tailors (200 m, 4.6, 80% on time, 5 ratings), Noor Stitch House (Koramangala, 4.5 km, 4.3, 75% on time, 3 ratings), Kavya Boutique (HSR Layout, 6.7 km, new on tapetalk) and Sri Lakshmi Ladies Tailor (Jayanagar, 7.3 km)">
  <img src="docs/customer-tailor-page.png" width="32%" alt="A tailor's page: Meher Tailors, Indiranagar, 200 m away, on tapetalk since 2025; What customers say: Fit 4.6, On time 80%, Service 4.6, from 5 ratings; 2 orders with this tailor; Stitches: Shirt, Trousers, Kurta, Blouse; call and chat buttons and a Get directions button">
</p>
<p align="center"><sub>My sizes from every tailor, with one set per garment pinned as the best fit. Tailors near you, nearest first. And one tailor's page, built only from ratings on real orders.</sub></p>

- **Voice mode.** The same wave button, at the bottom centre of every screen. The app says what the screen expects and answers every request out loud. Answers about orders, sizes and money are built on the phone from the data on screen, so what it says always matches what the customer sees. Paying and calling a tailor wait for a spoken "yes".
- **Sign-in.** A phone number and a one-time code, with no PIN, no name and no profile. The number can be typed or said.
- **Orders.** Every order on the server whose customer phone is this number, with any tailor. Orders that need the customer come first: ready, then booked, then delivered. Filter by tailor and by garment.
- **The order page behind the WhatsApp link.** The receipt link works without signing in, and so does the same page reached from Orders. It shows the stage, the ready-by day, each garment with its sizes on a drawing, and the bill. It checks every 2 seconds, so "ready" and "delivered" show up as soon as the tailor marks them.
- **Paying by UPI.** The pay sheet opens the customer's UPI app with the tailor's UPI ID and the amount filled in, or copies the UPI ID. On a wide screen it shows a QR code. "I've paid" tells the tailor, whose Order screen shows the payment.
- **Rating.** For 14 days after delivery the customer can rate fit (1 to 5 stars), on time (yes or no, against the promised day) and service (1 to 5 stars). These ratings are the only source of a tailor's figures.
- **My sizes.** Every set of sizes any tailor took for this phone number, grouped by garment, each with its shop and date. Each set can be shown in inches or centimetres and copied as text. One set per garment can be pinned as **Best fit**.
- **Find a tailor.** Tailors near the customer's location, or near an area they pick, within 10 km and nearest first. Each shows its rating, on-time share and number of ratings, or "New on tapetalk".
- **A tailor's page.** Fit, on time and service from customers' ratings, the garments the shop stitches, how many orders the customer has had there, and buttons to call, message on WhatsApp or get directions.
- **English and Hindi** on every screen and in every spoken reply.

## How the voice loop works

```mermaid
flowchart TD
  TAP["One tap on the wave button"] --> SPEAK0["The app asks the screen's question out loud"]
  SPEAK0 --> HEAR["Listen: ElevenLabs realtime speech-to-text<br/>or the browser's own recognition"]
  HEAR -->|"Hindi app, a number in the sentence"| AGAIN["Second listen to the same audio<br/>ElevenLabs scribe_v2, OpenAI as backup<br/>2.5 s, else the live words stand"]
  HEAR --> NOISE
  AGAIN --> NOISE["Noise filter on the phone<br/>fillers, the app's own voice"]
  NOISE -->|"PIN, codes, phone numbers, yes or no,<br/>sizes on Measure"| RULES["Rules on the phone"]
  NOISE -->|"everything else"| AGENT["Server: the language model picks the next step<br/>from the actions this screen allows<br/>2.8 s, then a second model for 1.5 s"]
  AGENT --> CHECK["Server checks the answer<br/>allowed actions, sane sizes,<br/>reply language, chatter is ignored"]
  RULES --> APPLY["The phone presses the same buttons a tap would"]
  CHECK --> APPLY
  APPLY --> VOICE["Spoken reply: ElevenLabs voice<br/>or the phone's own voice"]
  VOICE --> HEAR
```

What each step does, as the code is written today:

1. **Listening.** With `ELEVENLABS_API_KEY` set, the page streams microphone audio (16 kHz PCM from an audio worklet) to ElevenLabs realtime speech-to-text (`scribe_v2_realtime` by default). The key stays on the server: the page asks for a single-use token ([`src/server/transcribe.js`](src/server/transcribe.js)) that works once and expires after 15 minutes. The server sends the garment and number words as key terms. Without a key, or if streaming fails, the page uses the browser's own speech recognition. One listener stays open across screens while voice mode is on.
2. **A second listen for Hindi.** The live stream writes Hindi number words as digits and gets halves and quarters wrong ("साढ़े चालीस" can come back as 45). When the app is in Hindi and a finished sentence has a number in it, the page sends that sentence's audio once more to an upload model that keeps the words (ElevenLabs `scribe_v2`, or OpenAI `gpt-4o-transcribe` if ElevenLabs fails and an OpenAI key is set). If no answer comes within 2.5 seconds, the live words stand ([`public/speech.js`](public/speech.js)).
3. **Turn-taking and noise.** While the app speaks, and for a short tail after, the microphone is ignored, so it does not hear itself. A finished line that is only filler ("hello", "hmm", "okay", "हम्म"), or that matches what the app just said, is dropped on the phone before anything is sent ([`public/voice/noise.js`](public/voice/noise.js)). "haan", "yes" and "no" count only when a yes-or-no question is waiting. A line that never finishes is closed after 8 seconds.
4. **What stays on the phone.** PIN screens ignore the microphone, and PINs never reach a model. Phone numbers, sign-in codes, the yes or no for a held action, and skip, repeat and the bill on Measure are read on the phone. On the Measure screen the rule parser (below) reads sizes first, and only a line it cannot place goes to the server ([`public/voice/driver.js`](public/voice/driver.js)).
5. **The model picks the next step.** Everything else goes to `POST /api/agent` with the screen, the step, what the screen shows, the last few lines of the conversation and the transcript ([`src/server/agent.js`](src/server/agent.js)). The server adds the list of actions that screen may use, from its own table; the phone never sends it. The model answers in JSON with a short spoken line and up to 6 actions, or with `{"ignore": true}` when the line was people talking to each other nearby, a fragment, or the app's own words. The first model has 2.8 seconds. If it fails or is late and a second service's key is set, that one gets 1.5 seconds more ([`src/server/llm.js`](src/server/llm.js) talks to Anthropic, OpenAI or Gemini over plain `fetch`; Anthropic's `claude-sonnet-5-5` is the default when its key is set). The phone waits at most 4.8 seconds in all, then falls back to its own rules.
6. **The server checks every answer.** Unknown actions, actions this screen does not allow, unknown measurement names and numbers outside a sane range are dropped, and the spoken line is cut to 190 characters. Actions that send a receipt, pay, call a tailor, sign out, delete, record a balance as collected, or mark an order ready or delivered (which messages the customer) come back marked `confirm`, so the phone asks for a spoken "yes" first. On a timeout, a bad reply or an error the answer is a short "Sorry, please say that again", in the app's language.
7. **The language lock.** The reply language is always the app's language, sent by the phone. What the person said (Hindi words, Hinglish, Devanagari from the recogniser) never changes it. Only the language button, or a spoken request to switch that the model turns into a `set_lang` action, does. If the model's line is in the wrong script, the server asks once more when the turn still has time; otherwise that line is not spoken.
8. **The spoken reply.** The phone fetches each line from `POST /api/tts`, which uses ElevenLabs (`eleven_flash_v2_5`) and keeps clips in a cache on disk, so fixed lines cost nothing the second time ([`src/server/tts.js`](src/server/tts.js), [`public/voice/say.js`](public/voice/say.js)). If the server's voice has not started in time, the phone's own Hindi or English (India) voice speaks instead. Speaking never blocks the next listen.
9. **Names in the app's language.** When a customer name, shop name, area or note is saved, the server asks the language model for an English (Latin script) and a Hindi (Devanagari) form, in batches, with every answer checked. Names are transliterated and notes are translated. The original text is never changed, the forms are stored encrypted, and nothing waits for the model: until the forms arrive, the text shows as typed ([`src/server/forms.js`](src/server/forms.js)).

With voice mode off, or with no model key, the tailor app still measures by voice the older way: the microphone button on each screen, the rule parser, and read-back from recorded clips.

## How the rest works

**Two apps, one server.** [`src/server/doors.js`](src/server/doors.js) picks the app by the address the visitor typed. A host whose first part ends in `-shop` (such as `tapetalk-shop.duckdns.org`) opens the tailor app at `/`. So does any host that is not a customer host, which includes `localhost` and a plain IP address. A host listed in `CUSTOMER_HOST` (default `tapetalk.duckdns.org`) opens the customer app at `/`, with the tailor app at `/shop`. On every host the customer app is also at `/me`, and receipt links `/r/<token>` open the customer's order page.

**Sizes are read by rules, not by a model.** A tailor says a few dozen kinds of words while measuring: parts of a garment such as chest and sleeve, numbers, prices, days, and commands such as undo. That vocabulary is closed, so fixed rules in `src/core` read it. The same sentence always gives the same card, nothing is paid per size, and each rule has its own tests. The language model is used for the conversation around the sizes, not for the numbers themselves.

**English and Hindi, in two scripts.** [`src/core/numbers.js`](src/core/numbers.js) reads spoken numbers in English ("forty and a half"), Hindi in Devanagari ("साढ़े चालीस", "३६") and Hindi in Latin letters ("saadhe chaalis", "sava ikkis", "paune pandrah", "dedh", "dhai"). [`src/core/garments.js`](src/core/garments.js) holds every garment's measurement lines with their spoken names in both languages and a sane range for each. Trade words with no line of their own, such as "ghera 60", are kept as a note.

**Common mishearings are repaired.** If speech recognition writes "chess 40", the rules see a number after it and read it as chest 40. The rewrite happens only where a measurement word is expected, so "test the zip" in a note stays as it is ([`src/core/mishear.js`](src/core/mishear.js)).

**The whole transcript is replayed.** The page keeps everything heard for the current card as one text and rebuilds the card from scratch on every change, final or not ([`src/core/session.js`](src/core/session.js)). So a pause never splits a measurement ("inseam", a pause, then "16" is still inseam 16). The card follows when the recogniser rewrites earlier words, and a later statement wins over an earlier one. The wrap-up screen reads prices, advance, dates and notes with its own rules ([`src/core/wrapvoice.js`](src/core/wrapvoice.js)).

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
| [`public/voice/`](public/voice) | Voice mode for the tailor app: the turn-taking driver, the noise filter, the actions it may press, the spoken replies |
| [`public/customer/voice.js`](public/customer/voice.js) | Voice mode for the customer app |
| [`src/server/agent.js`](src/server/agent.js), [`src/server/llm.js`](src/server/llm.js) | The voice agent: per-screen action lists, the prompt, the checks on every answer, the model clients |
| [`src/server/transcribe.js`](src/server/transcribe.js), [`src/server/tts.js`](src/server/tts.js) | Speech tokens, the second listen, and spoken replies with a disk cache |
| [`src/server/forms.js`](src/server/forms.js) | English and Hindi display forms of names, areas and notes |
| [`src/core/parse.js`](src/core/parse.js) | Turns one sentence into actions: customer, garment, set, adjust, unit, delivery, note, command |
| [`src/core/session.js`](src/core/session.js) | Replays the full transcript into a card, with undo, clear, tap edits and "same as last time" |
| [`src/core/wrapvoice.js`](src/core/wrapvoice.js) | Prices, a spoken total, the advance, the ready-by day and notes on the wrap-up screen |
| [`src/core/order.js`](src/core/order.js), [`src/core/message.js`](src/core/message.js) | The order around the sizes (garments, money, status) and the WhatsApp texts in English and Hindi |
| [`src/core/dates.js`](src/core/dates.js) | Spoken dates in English and Hindi to calendar dates: "Friday", "shukravar", "paanch din baad", "12 tareekh" |
| [`src/server/`](src/server) | `node:http` server, the two doors, JSON API, `node:sqlite` storage, encryption, sign-in, receipt links, ratings, Find a tailor |
| [`public/`](public) | The tailor app (`index.html`, `app.js`, `tailor/`) and the customer app (`customer/`): plain HTML, CSS and ES modules with no build step, phone first |

## Hackathon checklist

| Requirement | Where it is met |
|---|---|
| Theme: India Runs on Voice | Both apps can be used start to finish by talking, in Hindi or English, by people who measure with both hands busy |
| Voice-first: the main task is finished by speaking | A whole order (customer, sizes, corrections, prices, advance, ready-by day, sending the receipt) by voice after one tap. See [Try it](#try-it) |
| Public repository that starts with `docker compose up` | [`docker-compose.yml`](docker-compose.yml) builds the [`Dockerfile`](Dockerfile) and publishes port 3000 |
| Works with no secret key and no `.env` file | With no key the app measures by voice with the browser's speech recognition, and with no SMS service the one-time code is shown on the screen. Voice mode needs a model key |
| `.env.example` lists the environment variables | [`.env.example`](.env.example) has a comment for each; the full list is under [Develop](#develop) |
| Own code written during the hackathon | About 29,000 lines of JavaScript, HTML and CSS in [`src/`](src) and [`public/`](public), plus about 9,600 lines of tests. There is no starter template and no npm packages; one small QR code file is adapted from an MIT-licensed library (see Credits) |
| Demo video | [Finale demo video](https://youtu.be/OeZT0LeqhSI) |
| Pitch deck | [Finale pitch deck](docs/pitch-deck.pdf) |
| Live link | [Tailor app](https://tapetalk-shop.duckdns.org) and [customer app](https://tapetalk.duckdns.org): one Docker image on a small AWS EC2 instance, behind Caddy for https |

## Quality

- 796 tests on Node's built-in test runner, in 64 files under [`test/`](test), all passing. Run them with `npm test`. They cover:
  - numbers in English and Hindi in both scripts, mishearings, dates, the transcript replay with pauses and rewrites, and the wrap-up sentences;
  - voice mode: the noise filter, the language lock, the per-screen action lists, the checks on model answers, timeouts and the backup model, spoken replies, the customer app's voice answers, and the display forms of names;
  - the API, sign-in, codes and lockout, both doors, receipt links, the customer's orders and sizes, ratings and ranking, and Find a tailor;
  - backup and sync between phones, the offline worker, encryption, the speech routes (daily limit, no key, a failing upstream service), and the sample-data and demo-seed tools.
- A separate set of 96 cases runs against a live server with a real model: [`test/scripts/agent-run.mjs`](test/scripts/agent-run.mjs) posts typed lines to `/api/agent` for both apps (sign-up answers that fit or do not fit the question, sizes, wrap-up, navigation, payments, Hindi lines and background chatter that must be ignored), checks the actions that come back, and prints the score and the p50 and p95 times. It is not part of `npm test` because it calls a paid model.
- Some checks guard what must never happen:
  - one shop cannot read, change or delete another shop's cards;
  - no public route returns a phone number, a name or a size;
  - every GET leaves the database unchanged, because link previews and crawlers fetch with GET;
  - nothing sensitive is readable in the raw database files.
- The screenshots in this README come from the app, driven in headless Chrome at phone size (390 px wide), with the sample shops loaded. Three of them (the sent slip, the customer's receipt page and the Order screen) were taken a few days before the finale build and do not show the voice button.

## What is not done yet

- **Hindi half sizes are reliable only with the app in Hindi.** "साढ़े चालीस" (40½) needs the second listen, which runs only when the app's language is Hindi.
- **A new name shows as typed for a few seconds** before its form in the other language arrives from the server.
- **Two unpaid orders at one shop.** If a customer owes one shop for two orders, the spoken pay confirmation names only the first.
- **Customers cannot book a tailor in the app.** Find a tailor shows tailors and lets the customer call, message on WhatsApp or get directions. There is no booking.
- **Nothing checks who a tailor is.** Any phone number can create a shop. Ratings do come only from customers of real delivered orders.
- **Sign-in codes are shown on the screen**, because no SMS service is set up. This proves only that the person is at the screen, not that they own the number. `CODE_PROVIDER=sms` and `CODE_PROVIDER=whatsapp` are placeholders that refuse to send until they are written.
- **No automatic WhatsApp sending.** The tailor's own WhatsApp opens with the message ready, and the tailor taps send. WhatsApp gives no delivery or read confirmation for a message sent this way.
- **Distance in Find a tailor is approximate.** It is measured to the centre of the shop's area, not to the shop, and only areas in the Bengaluru table are known.
- **Voice mode needs a connection and a model key.** Without them the app falls back to the per-screen microphone and the rule parser.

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
| `DATA_DIR` | `./data` | Folder for the SQLite database, the key file, the cloth photos and the spoken-reply cache |
| `SHOP_NAME` | `tapetalk` | Fallback shop name, used when the app does not have the shop's own name |
| `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY` | empty | Optional. Any one turns on voice mode and the display forms of names. With more than one, the second is the backup model. `OPENAI_API_KEY` is also the backup for the second listen |
| `AGENT_PROVIDER` | first key set: `anthropic`, then `openai`, then `gemini` | Optional. Which language model service the voice agent uses first |
| `AGENT_MODEL` | `claude-sonnet-5-5` / `gpt-5.4-mini` / `gemini-2.5-flash` | Optional. The model name for that service |
| `VOICE_AGENT` | empty | `off`: the voice agent is off even with a key; the app behaves as it does without one |
| `ELEVENLABS_API_KEY` | empty | Optional. Turns on ElevenLabs streaming speech, the second listen and the spoken replies; the key stays on the server |
| `ELEVENLABS_REALTIME_MODEL` | `scribe_v2_realtime` | Optional. Streaming model, or `scribe_v3_live` |
| `TTS_VOICE_ID` | `3b8fXc91YHS1i2DYAlBQ` (Laura) | Optional. ElevenLabs voice for spoken replies |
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

With Docker, set a variable in your shell first, for example `ANTHROPIC_API_KEY=... docker compose up`. `docker-compose.yml` passes each of these to the container only when it is set, except `PORT`, `DATA_DIR`, `ELEVENLABS_BASE_URL` and `SMS_API_KEY`. The data is kept in the `tape-talk-data` volume.

</details>

<details>
<summary><b>Voice agent API</b></summary>
<br>

`POST /api/agent` takes `{ app, screen, step, state, transcript, lang, parser, history?, turn? }` and always answers 200 with `{ say, lang, actions, confirm, source, provider?, ms, turn?, ignore? }`. `source` is `llm` (with `provider` naming the service that answered), `fallback` (timeout, bad reply or error, with a short "please say that again"), `local` (a PIN step, never sent to a model), `off` (no key, or `VOICE_AGENT=off`), `limited` (too many calls from one network) or `denied` (sign in first). `ignore: true` means the line was not meant for the app and nothing should be said. An optional `turn` number comes back in the answer, so the phone can drop a reply to an older turn. On the Measure screen, `state.asking` names the field being asked: a bare number fills it, `skip_field` and `repeat_question` answer "skip" and "repeat", and `say` stays empty for plain measurements (the app speaks its own line).

`POST /api/tts` takes `{ text, lang }` (up to 200 characters) and streams back `audio/mpeg`. Clips are kept in `DATA_DIR/tts-cache` (about 2,000, oldest dropped). It answers 503 when no ElevenLabs key is set.

`node test/scripts/agent-run.mjs http://localhost:3000` runs the 96 real-model cases against a running server. `CHATTER_ONLY=1` runs only the background-chatter cases; `REPEAT=3` runs the set three times.

</details>

<details>
<summary><b>API</b></summary>
<br>

| Method and path | Who may call it | Returns |
|---|---|---|
| `GET /api/health` | anyone | `{ ok: true }` |
| `GET /api/config` | anyone | Which speech engine is on, how codes are delivered, and the receipt-link mode; `voiceAgent: true` when the voice agent answers (left out when it is off) |
| `POST /api/agent` | anyone on the sign-up, sign-in and PIN screens (tight limit per network); elsewhere the same rules as speech | One spoken line on one screen; see "Voice agent API" above |
| `POST /api/tts` | same rules as speech | A spoken reply as `audio/mpeg`; 503 when no ElevenLabs key is set |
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
| `POST /api/transcribe?lang=en\|hi` | as above | Transcribes one recorded clip, when a key is set; `verify=1` is the second listen |
| `POST /api/demo/shop` | anyone | A demo shop for 48 hours, signed in |

Pages: `/` (the tailor or customer app, by host), `/shop`, `/me` and everything under it, and `/r/<token>`.

</details>

<details>
<summary><b>Project layout</b></summary>
<br>

```
src/core/        parser, numbers, garments, dates, wrap-up rules, read-back plan, echo guard, orders,
                 messages, phone-number words and areas; shared by browser and server
src/server/      node:http server, the two doors, routes, node:sqlite storage, encryption, sign-in,
                 codes, receipt links, ratings, Find a tailor, speech, voice agent, spoken replies,
                 display forms
public/          the tailor app: index.html, app.js, tailor/ (screens, phone storage, sync), sw.js
public/voice/    voice mode for the tailor app (driver, noise filter, actions, spoken replies)
public/customer/ the customer app, with its own voice mode
public/clips/    the recorded read-back clips, one file per language
tools/           seed-demo.js (sample shops), seed-finale.js (the live demo data),
                 make-clips.mjs and check-clips.mjs (read-back clips)
test/            node:test suites for core, server and tools; scripts/agent-run.mjs (real-model run)
docs/            README images and the finale pitch deck
```

</details>

## Credits

- Designed and built by Anmol Agarwal ([anmolagarwal.vercel.app](https://anmolagarwal.vercel.app)).
- Tailor workforce figures: Periodic Labour Force Survey 2025, as analysed by [Data For India](https://www.dataforindia.com/custom-tailoring/).
- Speech services the app calls at run time: [ElevenLabs](https://elevenlabs.io) speech-to-text and text-to-speech, the browser's Web Speech API when no key is set, and OpenAI's transcription as a backup for the second listen.
- Language models the voice agent calls at run time: Anthropic Claude, OpenAI or Google Gemini, whichever keys are set.
- QR code on the pay sheet: adapted from the [QR Code generator library](https://www.nayuki.io/page/qr-code-generator-library) by Project Nayuki, MIT License ([`public/vendor/qr.js`](public/vendor/qr.js)).
- Shop names, customer names and phone numbers in the sample data and screenshots are invented. The sample phone numbers start with 555, which no Indian mobile number does.

## Licence

All rights reserved. The code is public to be read and judged; it may not be copied or reused without written permission. See [LICENSE](LICENSE).
