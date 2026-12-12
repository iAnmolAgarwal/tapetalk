// Every word the tailor app shows, in English and Hindi. One table per language with the same keys;
// a function value takes the numbers or names it needs. The language pill cycles through LANGS.

export const LANGS = [
  { code: 'en', speech: 'en-IN', name: 'English', latin: true },
  { code: 'hi', speech: 'hi-IN', name: 'हिंदी', latin: false },
];

const en = {
  back: 'Back', close: 'Close', next: 'Next', save: 'Save', cancel: 'Cancel', of: (a, b) => `${a} of ${b}`,
  switchTo: 'Switch to English', working: 'Please wait…', offline: 'No connection. Try again when there is signal.',
  wrong: 'Something went wrong. Try again.',

  // Welcome
  'w.h1': 'Hands on the tape,', 'w.h2': 'not the pen.', 'w.sub': "Say each size aloud. Hear it back. It's saved.",
  'w.create': 'Create my shop', 'w.have': 'I already have a shop',
  heroAlt: 'A smiling tailor in a bright printed kurta with a yellow measuring tape round his neck',

  // Create my shop
  'c.q1a': 'What is your', 'c.q1b': 'shop called?', 'c.q2a': 'Where is', 'c.q2b': 'your shop?',
  'c.q3a': 'What is your', 'c.q3b': 'phone number?', 'c.q4a': 'Choose a', 'c.q4b': '6-digit PIN.',
  'c.mic': 'Type it, or tap the mic and say it.', 'c.type': 'Type it here.', 'c.listen': 'Listening…',
  'c.phoneHelp': 'Customers get their receipt from this number.', 'c.pinHelp': "You'll use this PIN to open the app.",
  'c.create': 'Create my shop', 'c.empty': 'Please fill this in.', 'c.badPhone': 'Enter a 10-digit number.', 'c.badPin': 'Enter all 6 digits.',
  'c.ready': 'is ready.', 'c.readyHelp': "Your shop sign is up. Let's take the first measurement.", 'c.start': 'Start measuring',
  'c.namePh': 'Sharma Tailors', 'c.areaPh': 'Indiranagar, Bengaluru', 'c.micLabel': 'Say it instead of typing',
  'c.taken': 'This number already has a shop.', 'c.signInstead': 'Sign in instead', 'c.noMic': 'The microphone did not start. Type it instead.',
  'c.noNum': "Didn't catch a number. Try again, or type it.",
  pinDigit: (n) => `PIN digit ${n}`,

  // Sign in and the one-time code
  's.h1': 'Welcome', 's.h2': 'back.', 's.phone': 'Your phone number', 's.help': "We'll send you a 6-digit code.",
  's.send': 'Send code', 's.open': 'Open my shop', 's.noshop': 'No shop found with this number.', 's.create': 'Create my shop',
  'o.h1': 'Enter the', 'o.h2': 'code.', 'o.sent': (n) => `Sent to ${n}`, 'o.change': 'Change',
  'o.resendIn': (s) => `Resend code in ${s}`, 'o.resend': 'Resend code', 'o.resent': 'New code sent.',
  'o.wrong': "That code didn't match. Try again.", 'o.wrongLeft': (n) => `That code didn't match. ${n} ${n === 1 ? 'try' : 'tries'} left.`,
  'o.short': 'Enter all 6 digits of the code.', 'o.ok': 'Code matched.', 'o.expired': 'This code has expired. Tap "Resend code".',
  'o.tooMany': 'Too many wrong codes. Tap "Resend code" for a new one.', 'o.group': '6-digit code', 'o.digit': (n) => `Code digit ${n}`,
  'o.noSms': (c) => `No SMS service is set up on this server. Your code is ${c}.`,
  'o.wait': (m) => `Too many codes asked for this number. Try again in ${m} min.`,

  // Welcome back (PIN)
  'p.hello': 'Welcome back', 'p.enter': 'Enter your PIN', 'p.wrong': (n) => (n === 1 ? 'Wrong PIN. 1 try left.' : `Wrong PIN. ${n} tries left.`),
  'p.locked': (m) => `Too many wrong PINs. Try again in ${m} min.`, 'p.ok': 'Opening your shop…', 'p.notyou': 'Not your shop?',
  'p.other': 'Sign in with another number', 'p.del': 'Delete last digit', 'p.dots': (n) => `${n} of 6 digits entered`,
  'p.signin': 'Enter your shop PIN', 'p.forShop': (p) => `For the shop on ${p}`,

  // Menu bar
  nav: { home: 'Home', orders: 'Orders', measure: 'Take a new measurement', customers: 'Customers', shop: 'My shop' }, navLabel: 'Main',

  // Home
  days: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  dshort: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  months: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  mshort: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  hlCount: (n) => [`${n} to finish`, 'today.'], hlNone: ['Nothing due', 'today.'], hlNew: ['Ready for your', 'first customer.'],
  collect: (a) => `${a} to collect`, nextDue: (day, n) => `Next: ${day} · ${n} ${n === 1 ? 'order' : 'orders'}`,
  today: 'Today', tomorrow: 'Tomorrow', late: 'Late', listLabel: 'Work due',
  emptyLine: 'Tap the round button to take your first measurement.', noDates: (n) => `${n} ${n === 1 ? 'order has' : 'orders have'} no ready-by date yet. See Orders.`,

  // Orders
  ordersHl: ['All', 'orders.'], findPh: 'Name, phone or order number', segAll: 'All', segDue: 'Being made', segReady: 'Ready', segDone: 'Delivered',
  noOrders: 'No orders yet. Tap the round button to take a measurement.', noMatch: 'Nothing matches that search.',
  noName: 'No name', due: (d) => `Due ${d}`, orderNo: (n) => `No. ${n}`,

  // Customers
  custHl: ['Your', 'customers.'], custFind: 'Name or phone number', noCustomers: 'Customers appear here after their first order.',
  lastSeen: (when) => `Last order ${when}`, savedSizes: 'Saved sizes', pastOrders: 'Orders', measureAgain: 'Measure again',
  callLabel: 'Phone', ago: { today: 'today', yesterday: 'yesterday', days: (n) => `${n} days ago`, weeks: (n) => `${n} ${n === 1 ? 'week' : 'weeks'} ago`, months: (n) => `${n} ${n === 1 ? 'month' : 'months'} ago`, years: (n) => `${n} ${n === 1 ? 'year' : 'years'} ago` },

  // My shop
  shopHl: ['My', 'shop.'], shopDetails: 'Shop details', shopName: 'Shop name', shopArea: 'Area', upi: 'UPI ID', upiPh: 'yourname@okaxis',
  upiHint: 'Customers pay the balance to this UPI ID from their receipt page.', upiBad: 'A UPI ID looks like name@bank.',
  saveShop: 'Save changes', savedShop: 'Saved.', language: 'Language', langNow: 'English', phoneLine: 'Shop phone',
  receipts: 'Receipts and ratings', ratingsNone: 'Customers rate each order from the receipt link you send. No ratings yet.',
  ratingsSome: (avg, n) => `${avg} out of 5 from ${n} ${n === 1 ? 'rating' : 'ratings'}.`, backup: 'Backup',
  backupAll: 'Every card is backed up.', backupSome: (n) => `${n} ${n === 1 ? 'card is' : 'cards are'} waiting to back up.`,
  signOut: 'Sign out', signOutQ: (s) => `Sign out of ${s}?`,
  signOutBody: 'Your cards are kept on the server. You can sign in again with your phone number, a code and your PIN.',
  signOutUnsaved: (n) => `${n} ${n === 1 ? 'card has' : 'cards have'} not reached the server yet and will be lost from this phone.`,
  stay: 'Stay signed in', demoShop: 'This is a practice shop. It is removed 48 hours after it was made.',

  // Who is it for
  'who.q1': 'Who is it', 'who.q2': 'for?', 'who.ph': 'Name or phone number', 'who.help': 'Type it, or tap the mic and say it.',
  'who.helpType': 'Type a name or a phone number.', 'who.say': 'Say the name now…', 'who.sayNum': 'Say the number now…', 'who.mic': 'Say it instead of typing', 'who.new': 'New customer:',
  'who.empty': 'Type a name or number first.', 'who.pq1': 'Their phone', 'who.pq2': 'number?', 'who.phelp': 'Their receipt goes to this number on WhatsApp.',
  'who.nq1': 'Their', 'who.nq2': 'name?', 'who.namePh': 'Their name', 'who.start': 'Start measuring', 'who.skip': 'Skip for now',
  'who.badPhone': 'Enter a 10-digit number, or skip for now.', 'who.orders': (g, when) => `${g} · ${when}`,

  // Measure
  // Names on screen where they differ from the card's own garment names.
  garmentNames: { pant: 'Trousers' },
  newCust: 'New customer', earOn: 'Earphones on', earOff: 'No earphones', earLabel: 'Earphones: tap if this is wrong',
  hint: 'Say a size, like “chest 40”', hintBack: 'Say a size, or “same as last time”', paused: 'Tap the mic to talk',
  micOn: 'Microphone on. Tap to turn off.', micOff: 'Microphone off. Tap to turn on.',
  notSize: 'not a size', addNote: 'Add as note', noted: 'Added as a note.', moreToGo: (n) => `${n} more to go`,
  saved: (g, n) => `${g} saved · ${n} ${n === 1 ? 'size' : 'sizes'}`, lastTime: (v) => `${v} last time`,
  pause: 'Pause', resume: 'Resume', done: 'Done', garments: 'Garments', edit: (f) => `Change ${f}`,
  inches: 'inches', cms: 'cm', typeSize: 'Type a size, like chest 40', typeLabel: 'Type what you would say',
  noSpeech: 'This browser cannot listen. Type each size below.', micBlocked: 'The microphone is blocked. Allow it in the browser, or type below.',
  sayFirst: 'Say a size first.', checkThese: (m) => `${m} Tap Done again to keep it.`, whichCustomer: 'Which customer?',
  speechOff: 'Listening stopped. Tap the mic to start again.', leftSaved: (n) => `Saved as No. ${n}.`,

  // Wrap-up (after Done)
  wrapHl: (g) => [`${g}`, 'all measured.'], wrapSizes: 'Sizes', wrapMoney: 'Price', wrapWhen: 'Ready by', wrapNote: 'Note',
  price: 'Price', priceOf: (g) => `${g} price`, qty: 'Quantity', total: 'Total', advance: 'Advance', balance: 'Balance', paidUpi: 'Paid by UPI',
  readyBy: 'Ready-by date', notePh: 'Anything to remember, like "double pocket"', addNoteBtn: 'Add note',
  custPhone: 'Customer phone', custPhoneHint: 'Needed to send the receipt on WhatsApp.', custName: 'Customer name',
  addGarment: 'Measure another garment', sendWa: 'Send receipt on WhatsApp', saveOnly: 'Save without sending',
  savedNo: (n) => `Saved · No. ${n}`, removeItem: 'Remove', editSizes: 'Change sizes',

  // Order screen
  status: { taken: 'Being made', ready: 'Ready', delivered: 'Delivered' },
  markReady: 'Mark ready', markDelivered: 'Mark delivered', editCard: 'Change sizes', messages: 'Messages to the customer',
  kinds: { receipt: 'Receipt', ready: '“Ready to collect” message', delivered: '“Collected” message' },
  states: { sent: 'sent', waiting_hi: "waiting for the customer's Hi", manual: 'ready to send', failed: 'not sent', queued: 'waiting to send' },
  sendNow: (k) => `Send ${k.charAt(0).toLowerCase()}${k.slice(1)} on WhatsApp`, sendReceipt: 'Send receipt on WhatsApp', noMessages: 'Nothing sent yet.',
  paidLine: (a) => `Customer says ${a} paid by UPI`, rated: 'Customer rating', noPrice: 'No price yet',
  notesK: 'Notes', dueK: 'Ready by', noDue: 'No date yet', sync: { phone: 'Saved on this phone', backedUp: 'Backed up', offline: 'Saved on this phone · no signal', auth: 'Saved on this phone · sign in again to back up', error: (e) => `Saved on this phone · backup refused: ${e}` },

  // Errors from voice and the card
  needPhone: 'Add the customer phone number first.', needGarment: 'Choose the garment first.', needNums: 'No sizes yet.',
  already: (n) => `Already saved · No. ${n}`, loaded: (n) => `Copied from No. ${n}`, noEarlier: (g) => `No earlier ${g.toLowerCase()} card`,
  notNumber: 'Type a number, like 40 or 17½', notSaved: (e) => `Not saved: ${e}`, phoneDigits: 'Phone needs 10 digits',
  balanceIs: (a) => `Balance ${a}`,

  // Wrap-up after measuring (approved W1) and the customer's card (R1)
  wPrice: 'Price', wReady: 'Ready by', wCloth: 'Cloth', wNote: 'Note',
  addPrice: 'Add price', each: (p) => `${p} each`, less: 'One less', more: 'One more', priceOne: (g) => `Price of one ${g}`,
  paidFull: 'Paid in full', addAmt: 'Add', otherDate: 'Pick another date', camera: 'Take a photo of the cloth', removePhoto: 'Remove photo',
  notePh2: 'Anything special? e.g. slim fit', wrapHint: 'Say it, like “advance 500, ready Friday”',
  sendOnWa: 'Send on WhatsApp', sending: 'Sending…',
  phoneHelp: (n) => (n ? `${n}'s WhatsApp number` : "Customer's WhatsApp number"),
  sentHl: (n) => ['Sent to', `${n}.`], sentSub: (n) => `This is what ${n} sees on WhatsApp.`, theCustomer: 'the customer',
  nextCust: 'Next customer', backHome: 'Back to home', openWa: 'Open WhatsApp again', sendLater: 'Save and send later',
  missPrice: 'Add the price of each garment.', missDate: 'Pick the ready-by day.', missPhone: 'Add their WhatsApp number.',
  zeroPrice: 'A price cannot be ₹0.', advTooBig: (a) => `The advance cannot be more than the total, ${a}.`,
  signInAgain: 'Sign in again to back up your orders.', uneven: (a, n) => `${a} does not split evenly over ${n} pieces. Say each price.`,
  cardOrder: (n) => `Order ${n}`, cardReady: 'Ready by', cardMade: 'made with {m} {w}', cardMore: (n) => `+ ${n} more`,
  cardTotalAdv: (t, a) => `Total ${t} · Advance ${a}`, cardTotal: (t) => `Total ${t}`,
  cardAlt: (n) => `The card ${n} gets on WhatsApp`, heardNot: 'Not understood. Say a price, the advance or a day.',

  // Orders tab (approved O4 + F1/F3)
  ordersTitle: 'Orders', searchOrders: 'Search orders', closeSearch: 'Close search', allOrders: 'All orders',
  countN: (n) => `${n} ${n === 1 ? 'order' : 'orders'}`, filterLabel: 'Filter orders',
  stage: { all: 'All', stitched: 'Being stitched', ready: 'Ready for pickup', delivered: 'Delivered' },
  pay: { any: 'Any', balance: 'Balance to collect', paid: 'Paid in full' },
  showMe: 'Show me', stageLab: 'Stage', payLab: 'Payment', clear: 'Clear',
  showN: (n) => (n === 0 ? 'No orders match' : `Show ${n} ${n === 1 ? 'order' : 'orders'}`),
  steps: ['Booked', 'Ready', 'Delivered'], dueToday: 'due today', dueOn: (d) => `due ${d}`, lateWas: (d) => `late · was due ${d}`,
  waiting: 'waiting for pickup', paidW: 'paid', deliveredW: 'delivered', toCollect: (a) => `${a} to collect`, ratedN: (n) => `Rated ${n} out of 5`,
  noDateW: 'no ready-by date',
  emptyStage: { stitched: 'No orders are being stitched.', ready: 'No orders are ready for pickup.', delivered: 'No orders have been delivered yet.' },
  emptyPay: { balance: 'No orders have a balance to collect.', paid: 'No orders are paid in full.' },
  emptyBoth: (s, p) => `No orders are ${{ stitched: 'being stitched', ready: 'ready for pickup', delivered: 'delivered' }[s]}${{ balance: ' with a balance to collect', paid: ' and paid in full' }[p]}.`,
  showAll: 'Show all orders', noMatchQ: (q) => `Nothing matches “${q}”`,

  // One order (prototype finale/design/order)
  hDueToday: 'due today.', hDueTomorrow: 'due tomorrow.', hDueDay: (d) => `due ${d}.`, hLate: (d) => `was due ${d}.`,
  hReady: 'ready for pickup.', hDelivered: 'delivered.', hNoDate: 'no date yet.',
  garmentsLbl: 'Garments', nSizes: (n) => `${n} ${n === 1 ? 'size' : 'sizes'}`, billLbl: 'Bill', editBill: 'Edit',
  getsMsg: (n) => `${n} gets a message on WhatsApp`, getsMsgManual: (n) => `Next: send ${n} the message on WhatsApp`,
  remind: (a) => `Remind about ${a}`, sendReadyMsg: 'Send the “ready” message', sendThanksMsg: 'Send the “thank you” message',
  waitingHi: "Waiting for the customer's Hi on WhatsApp",
  deliveredOn: (d) => `Delivered on ${d}`, payQ: (n, a) => `Did ${n} pay the ${a}?`, payYes: 'Yes, paid', payNo: 'Not yet',
  markedReady: 'Marked ready.', undo: 'Undo', noSizes: 'No sizes on this garment yet.',
  receiptAgain: 'Send the receipt again',
  od: {
    phoneBtn: (n) => `Call ${n} or copy the number`, chatBtn: (n) => `Send ${n} a WhatsApp message again`,
    pieces: (n) => `${n} pieces`, showSizes: (g) => `Show ${g} sizes`, editLabel: 'Edit the bill and ready date',
    paid: (n, a, d) => `${n ? `${n} paid` : 'Paid'} ${a}${d ? ` · ${d}` : ''}`,
    rated: (n, s) => `${n || 'The customer'} rated you ${s} ${s === 1 ? 'star' : 'stars'}`, stars: (s) => `${s} out of 5 stars`,
    parts: (r) => [`Fit ${r.fit}`, r.onTime === true ? 'On time' : r.onTime === false ? 'Late' : '', `Service ${r.service}`].filter(Boolean).join(' · '),
    openPhoto: 'Open the cloth photo', photo: 'Cloth photo',
    deliveredHint: (n) => `When ${n} has collected it`, sendSlip: 'Send the order slip',
    toldReady: (n) => `${n} has been told it's ready`, wasDelivered: (n) => `Marked as delivered to ${n}`, undone: 'Undone',
    reminded: (n) => `Reminder sent to ${n}`, sentTo: (n) => `Sent to ${n}`,
    call: (n) => `Call ${n}`, copy: 'Copy number', copied: 'Number copied',
    sendAgain: 'Send again on WhatsApp', slip: 'Order slip', readyMsg: 'Ready message', readyOff: "You can send this once it's ready",
    measureAgain: 'Measure again', tabs: 'Garments',
  },


  // Customers tab (approved K1) and one customer
  custTitle: 'Customers', peopleN: (n) => `${n} ${n === 1 ? 'person' : 'people'}`, searchCust: 'Search customers',
  custEmpty: 'People you measure appear here.', dueAmt: (a) => `${a} due`,
  custSince: (n, m) => `${n} orders since ${m}.`, firstOn: (d) => `first order ${d}.`, firstToday: 'first order today.', firstYesterday: 'first order yesterday.',
  sizesLbl: 'Sizes', ordersLbl: 'Orders', measuredOn: (n, d) => `${n} ${n === 1 ? 'size' : 'sizes'} · measured ${d}`,
  stDue: (d) => `due ${d}`, stNoDate: 'no date yet', stReady: 'ready', stDelivered: 'delivered', stPaid: 'delivered · paid', stDeliveredDue: (a) => `delivered · ${a} due`,
  editCust: 'Edit name or phone', custNameL: 'Name', custPhoneL: 'Phone number', badPhone10: 'Enter a 10-digit number.', savedCust: 'Saved.',
  callCust: (n) => `Call ${n}`, chatCust: (n) => `WhatsApp ${n}`, orderRow: (n, g, st) => `Order ${n}, ${g}, ${st}`,

  // My shop (approved S3 with the S2 figures)
  shopTitle: 'My shop', statRating: 'Rating', statOnTime: 'On time', statRatings: (n) => (n === 1 ? 'Rating' : 'Ratings'),
  noRatings: 'No ratings yet. They appear here after your first delivery.',
  rowDetails: 'Shop details', rowDetailsV: 'Name, area, phone', rowUpi: 'UPI ID', addV: 'Add', rowLang: 'Language', rowRead: 'Read sizes back', onV: 'On', offV: 'Off',
  phoneFixed: 'This is the number you sign in with. It cannot be changed here.', backupFailed: (n) => `${n} ${n === 1 ? 'card was' : 'cards were'} not backed up. It will try again.`,
  shopArtLabel: (n) => `A drawing of a small tailor shop with the sign ${n}`, readBackLabel: 'Read each size back in the earphone',
  wrapMic: 'Say the price, advance or ready day',

  pocket: { hold: 'Hold for 2 seconds to open the card', holding: 'Keep holding…', listening: 'Listening. Last size heard:' },
};

const hi = {
  back: 'वापस', close: 'बंद करें', next: 'आगे', save: 'सेव करें', cancel: 'रहने दें', of: (a, b) => `${b} में से ${a}`,
  switchTo: 'हिंदी में बदलें', working: 'रुकिए…', offline: 'इंटरनेट नहीं है। सिग्नल आने पर फिर कोशिश कीजिए।',
  wrong: 'कुछ गड़बड़ हुई। फिर से कोशिश कीजिए।',

  'w.h1': 'हाथ फीते पर,', 'w.h2': 'क़लम पर नहीं।', 'w.sub': 'नाप बोलिए। वापस सुनिए। सेव हो गया।',
  'w.create': 'मेरी दुकान बनाएँ', 'w.have': 'मेरी दुकान पहले से है',
  heroAlt: 'रंगीन कुर्ते में मुस्कुराते दर्ज़ी, गले में पीला फीता',

  'c.q1a': 'आपकी दुकान का', 'c.q1b': 'नाम क्या है?', 'c.q2a': 'आपकी दुकान', 'c.q2b': 'कहाँ है?',
  'c.q3a': 'आपका फ़ोन', 'c.q3b': 'नंबर क्या है?', 'c.q4a': '6 अंकों का', 'c.q4b': 'पिन चुनिए।',
  'c.mic': 'लिखिए, या माइक दबाकर बोलिए।', 'c.type': 'यहाँ लिखिए।', 'c.listen': 'सुन रहे हैं…',
  'c.phoneHelp': 'ग्राहकों को उनकी रसीद इसी नंबर से मिलेगी।', 'c.pinHelp': 'ऐप खोलने के लिए यही पिन डालना होगा।',
  'c.create': 'मेरी दुकान बनाएँ', 'c.empty': 'पहले इसे भरिए।', 'c.badPhone': '10 अंकों का नंबर डालिए।', 'c.badPin': 'पूरे 6 अंक डालिए।',
  'c.ready': 'तैयार है।', 'c.readyHelp': 'आपकी दुकान का बोर्ड लग गया। चलिए, पहला नाप लेते हैं।', 'c.start': 'नाप लेना शुरू करें',
  'c.namePh': 'शर्मा टेलर्स', 'c.areaPh': 'इंदिरानगर, बेंगलुरु', 'c.micLabel': 'लिखने की जगह बोलिए',
  'c.taken': 'इस नंबर पर पहले से एक दुकान है।', 'c.signInstead': 'उसमें साइन इन करें', 'c.noMic': 'माइक शुरू नहीं हुआ। लिखकर डालिए।',
  'c.noNum': 'नंबर समझ नहीं आया। फिर से बोलिए, या लिखिए।',
  pinDigit: (n) => `पिन का अंक ${n}`,

  's.h1': 'फिर से', 's.h2': 'स्वागत है।', 's.phone': 'आपका फ़ोन नंबर', 's.help': 'हम आपको 6 अंकों का कोड भेजेंगे।',
  's.send': 'कोड भेजें', 's.open': 'मेरी दुकान खोलें', 's.noshop': 'इस नंबर से कोई दुकान नहीं मिली।', 's.create': 'मेरी दुकान बनाएँ',
  'o.h1': 'आया हुआ', 'o.h2': 'कोड डालिए।', 'o.sent': (n) => `${n} पर भेजा गया`, 'o.change': 'बदलें',
  'o.resendIn': (s) => `${s} बाद कोड दोबारा भेज सकते हैं`, 'o.resend': 'कोड दोबारा भेजें', 'o.resent': 'नया कोड भेज दिया।',
  'o.wrong': 'कोड मेल नहीं खाया। फिर से डालिए।', 'o.wrongLeft': (n) => `कोड मेल नहीं खाया। ${n} कोशिश बाकी।`,
  'o.short': 'कोड के पूरे 6 अंक डालिए।', 'o.ok': 'कोड सही है।', 'o.expired': 'यह कोड पुराना हो गया। "कोड दोबारा भेजें" दबाइए।',
  'o.tooMany': 'बहुत बार गलत कोड। नया कोड मँगाइए।', 'o.group': '6 अंकों का कोड', 'o.digit': (n) => `कोड का अंक ${n}`,
  'o.noSms': (c) => `इस सर्वर पर SMS सेवा नहीं लगी है। आपका कोड ${c} है।`,
  'o.wait': (m) => `इस नंबर के लिए बहुत कोड माँगे गए। ${m} मिनट बाद कोशिश कीजिए।`,

  'p.hello': 'फिर से स्वागत है', 'p.enter': 'अपना पिन डालिए', 'p.wrong': (n) => (n === 1 ? 'पिन गलत है। 1 कोशिश बाकी है।' : `पिन गलत है। ${n} कोशिश बाकी हैं।`),
  'p.locked': (m) => `बहुत बार गलत पिन। ${m} मिनट बाद कोशिश कीजिए।`, 'p.ok': 'आपकी दुकान खुल रही है…', 'p.notyou': 'यह आपकी दुकान नहीं?',
  'p.other': 'दूसरे नंबर से खोलिए', 'p.del': 'आख़िरी अंक मिटाइए', 'p.dots': (n) => `6 में से ${n} अंक डाले`,
  'p.signin': 'दुकान का पिन डालिए', 'p.forShop': (p) => `${p} वाली दुकान के लिए`,

  nav: { home: 'होम', orders: 'ऑर्डर', measure: 'नया नाप लें', customers: 'ग्राहक', shop: 'मेरी दुकान' }, navLabel: 'मुख्य',

  days: ['रविवार', 'सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार'],
  dshort: ['रवि', 'सोम', 'मंगल', 'बुध', 'गुरु', 'शुक्र', 'शनि'],
  months: ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'],
  mshort: ['जन', 'फ़र', 'मार्च', 'अप्रै', 'मई', 'जून', 'जुला', 'अग', 'सित', 'अक्टू', 'नव', 'दिस'],
  hlCount: (n) => [`आज ${n} ऑर्डर`, n === 1 ? 'पूरा करना है।' : 'पूरे करने हैं।'], hlNone: ['आज कुछ भी', 'बाकी नहीं।'], hlNew: ['पहले ग्राहक के', 'लिए तैयार।'],
  collect: (a) => `${a} मिलने बाकी`, nextDue: (day, n) => `अगला: ${day} · ${n} ऑर्डर`,
  today: 'आज', tomorrow: 'कल', late: 'देर हो गई', listLabel: 'बाकी काम',
  emptyLine: 'पहला नाप लेने के लिए गोल बटन दबाइए।', noDates: (n) => `${n} ऑर्डर की तैयार होने की तारीख़ अभी नहीं है। ऑर्डर में देखिए।`,

  ordersHl: ['सारे', 'ऑर्डर।'], findPh: 'नाम, फ़ोन या ऑर्डर नंबर', segAll: 'सब', segDue: 'बन रहे हैं', segReady: 'तैयार', segDone: 'दे दिए',
  noOrders: 'अभी कोई ऑर्डर नहीं। नाप लेने के लिए गोल बटन दबाइए।', noMatch: 'इस खोज से कुछ नहीं मिला।',
  noName: 'बिना नाम', due: (d) => `${d} तक`, orderNo: (n) => `नं. ${n}`,

  custHl: ['आपके', 'ग्राहक।'], custFind: 'नाम या फ़ोन नंबर', noCustomers: 'पहले ऑर्डर के बाद ग्राहक यहाँ दिखेंगे।',
  lastSeen: (when) => `पिछला ऑर्डर ${when}`, savedSizes: 'सेव किए नाप', pastOrders: 'ऑर्डर', measureAgain: 'फिर से नाप लें',
  callLabel: 'फ़ोन', ago: { today: 'आज', yesterday: 'कल', days: (n) => `${n} दिन पहले`, weeks: (n) => (n === 1 ? '1 हफ़्ता पहले' : `${n} हफ़्ते पहले`), months: (n) => (n === 1 ? '1 महीना पहले' : `${n} महीने पहले`), years: (n) => `${n} साल पहले` },

  shopHl: ['मेरी', 'दुकान।'], shopDetails: 'दुकान की जानकारी', shopName: 'दुकान का नाम', shopArea: 'इलाका', upi: 'UPI आईडी', upiPh: 'yourname@okaxis',
  upiHint: 'ग्राहक रसीद वाले पेज से बाकी पैसे इसी UPI आईडी पर भेजते हैं।', upiBad: 'UPI आईडी ऐसी होती है: name@bank',
  saveShop: 'बदलाव सेव करें', savedShop: 'सेव हो गया।', language: 'भाषा', langNow: 'हिंदी', phoneLine: 'दुकान का फ़ोन',
  receipts: 'रसीद और रेटिंग', ratingsNone: 'आप जो रसीद लिंक भेजते हैं, उससे ग्राहक हर ऑर्डर को रेटिंग देते हैं। अभी कोई रेटिंग नहीं।',
  ratingsSome: (avg, n) => `${n} रेटिंग से 5 में से ${avg}।`, backup: 'बैकअप',
  backupAll: 'हर कार्ड का बैकअप हो गया है।', backupSome: (n) => `${n} कार्ड का बैकअप होना बाकी है।`,
  signOut: 'साइन आउट', signOutQ: (s) => `${s} से साइन आउट करें?`,
  signOutBody: 'आपके कार्ड सर्वर पर रहते हैं। फ़ोन नंबर, कोड और पिन से फिर साइन इन कर सकते हैं।',
  signOutUnsaved: (n) => `${n} कार्ड अभी सर्वर तक नहीं पहुँचे हैं और इस फ़ोन से मिट जाएँगे।`,
  stay: 'साइन इन रहने दें', demoShop: 'यह अभ्यास वाली दुकान है। बनने के 48 घंटे बाद हट जाती है।',

  'who.q1': 'किसका नाप', 'who.q2': 'लेना है?', 'who.ph': 'नाम या फ़ोन नंबर', 'who.help': 'लिखिए, या माइक दबाकर बोलिए।',
  'who.helpType': 'नाम या फ़ोन नंबर लिखिए।', 'who.say': 'अब नाम बोलिए…', 'who.sayNum': 'अब नंबर बोलिए…', 'who.mic': 'लिखने की जगह बोलिए', 'who.new': 'नया ग्राहक:',
  'who.empty': 'पहले नाम या नंबर लिखिए।', 'who.pq1': 'उनका फ़ोन', 'who.pq2': 'नंबर?', 'who.phelp': 'रसीद इसी नंबर पर WhatsApp से जाएगी।',
  'who.nq1': 'उनका', 'who.nq2': 'नाम?', 'who.namePh': 'उनका नाम', 'who.start': 'नाप लेना शुरू करें', 'who.skip': 'अभी नहीं',
  'who.badPhone': '10 अंकों का नंबर डालिए, या अभी छोड़िए।', 'who.orders': (g, when) => `${g} · ${when}`,

  newCust: 'नया ग्राहक', earOn: 'ईयरफ़ोन लगे', earOff: 'ईयरफ़ोन नहीं', earLabel: 'ईयरफ़ोन: गलत हो तो दबाइए',
  hint: 'नाप बोलिए, जैसे “छाती 40”', hintBack: 'नाप बोलिए, या “पिछली बार जैसा”', paused: 'बोलने के लिए माइक दबाइए',
  micOn: 'माइक चालू है। बंद करने के लिए दबाइए।', micOff: 'माइक बंद है। चालू करने के लिए दबाइए।',
  notSize: 'यह नाप नहीं', addNote: 'नोट में डालें', noted: 'नोट में डाल दिया।', moreToGo: (n) => `${n} नाप बाकी`,
  saved: (g, n) => `${g} सेव · ${n} नाप`, lastTime: (v) => `पिछली बार ${v}`,
  pause: 'रोकिए', resume: 'फिर शुरू', done: 'हो गया', garments: 'कपड़े', edit: (f) => `${f} बदलिए`,
  inches: 'इंच', cms: 'सेमी', typeSize: 'नाप लिखिए, जैसे कमर 38', typeLabel: 'जो बोलते, वह लिखिए',
  noSpeech: 'यह ब्राउज़र सुन नहीं सकता। हर नाप नीचे लिखिए।', micBlocked: 'माइक बंद है। ब्राउज़र में इजाज़त दीजिए, या नीचे लिखिए।',
  sayFirst: 'पहले कोई नाप बोलिए।', checkThese: (m) => `${m} रखना हो तो फिर से "हो गया" दबाइए।`, whichCustomer: 'कौन सा ग्राहक?',
  speechOff: 'सुनना बंद हुआ। फिर शुरू करने के लिए माइक दबाइए।', leftSaved: (n) => `नं. ${n} पर सेव हो गया।`,

  wrapHl: (g) => [`${g} का`, 'नाप पूरा।'], wrapSizes: 'नाप', wrapMoney: 'दाम', wrapWhen: 'कब तक तैयार', wrapNote: 'नोट',
  price: 'दाम', priceOf: (g) => `${g} का दाम`, qty: 'गिनती', total: 'कुल', advance: 'एडवांस', balance: 'बाकी', paidUpi: 'UPI से मिला',
  readyBy: 'तैयार होने की तारीख़', notePh: 'याद रखने की बात, जैसे "दो जेब"', addNoteBtn: 'नोट जोड़ें',
  custPhone: 'ग्राहक का फ़ोन', custPhoneHint: 'WhatsApp पर रसीद भेजने के लिए ज़रूरी।', custName: 'ग्राहक का नाम',
  addGarment: 'दूसरे कपड़े का नाप लें', sendWa: 'WhatsApp पर रसीद भेजें', saveOnly: 'बिना भेजे सेव करें',
  savedNo: (n) => `सेव · नं. ${n}`, removeItem: 'हटाएँ', editSizes: 'नाप बदलें',

  status: { taken: 'बन रहा है', ready: 'तैयार', delivered: 'दे दिया' },
  markReady: 'तैयार हो गया', markDelivered: 'दे दिया', editCard: 'नाप बदलें', messages: 'ग्राहक को संदेश',
  kinds: { receipt: 'रसीद', ready: '"तैयार है" संदेश', delivered: '"ले गए" संदेश' },
  states: { sent: 'भेजा गया', waiting_hi: 'ग्राहक के Hi का इंतज़ार', manual: 'भेजने को तैयार', failed: 'नहीं गया', queued: 'भेजना बाकी' },
  sendNow: (k) => `WhatsApp पर ${k} भेजें`, sendReceipt: 'WhatsApp पर रसीद भेजें', noMessages: 'अभी कुछ नहीं भेजा।',
  paidLine: (a) => `ग्राहक के अनुसार ${a} UPI से दिए`, rated: 'ग्राहक की रेटिंग', noPrice: 'अभी दाम नहीं',
  notesK: 'नोट', dueK: 'कब तक तैयार', noDue: 'तारीख़ नहीं', sync: { phone: 'इस फ़ोन पर सेव', backedUp: 'बैकअप हो गया', offline: 'इस फ़ोन पर सेव · सिग्नल नहीं', auth: 'इस फ़ोन पर सेव · बैकअप के लिए फिर साइन इन करें', error: (e) => `इस फ़ोन पर सेव · बैकअप नहीं हुआ: ${e}` },

  needPhone: 'पहले ग्राहक का फ़ोन नंबर डालिए।', needGarment: 'पहले कपड़ा चुनिए।', needNums: 'अभी कोई नाप नहीं।',
  already: (n) => `पहले से सेव · नं. ${n}`, loaded: (n) => `नं. ${n} से कॉपी`, noEarlier: () => 'इस कपड़े का पुराना कार्ड नहीं',
  notNumber: 'नंबर लिखिए, जैसे 40 या 17½', notSaved: (e) => `सेव नहीं हुआ: ${e}`, phoneDigits: 'फ़ोन में 10 अंक चाहिए',
  balanceIs: (a) => `बाकी ${a}`,

  wPrice: 'दाम', wReady: 'डिलीवरी', wCloth: 'कपड़ा', wNote: 'नोट',
  addPrice: 'दाम डालें', each: (p) => `${p} एक पीस`, less: 'एक कम', more: 'एक और', priceOne: (g) => `एक ${g} का दाम`,
  paidFull: 'पूरा भुगतान', addAmt: 'डालें', otherDate: 'दूसरी तारीख चुनें', camera: 'कपड़े की फ़ोटो लें', removePhoto: 'फ़ोटो हटाएँ',
  notePh2: 'कुछ खास? जैसे स्लिम फ़िट', wrapHint: 'बोलिए, जैसे “एडवांस 500, शुक्रवार तक”',
  sendOnWa: 'WhatsApp पर भेजें', sending: 'भेज रहे हैं…',
  phoneHelp: (n) => (n ? `${n} का WhatsApp नंबर` : 'ग्राहक का WhatsApp नंबर'),
  sentHl: (n) => [`${n} को`, 'भेज दिया।'], sentSub: (n) => `${n} को WhatsApp पर यही दिखेगा।`, theCustomer: 'ग्राहक',
  nextCust: 'अगला ग्राहक', backHome: 'होम पर वापस', openWa: 'WhatsApp फिर खोलें', sendLater: 'सेव करें, बाद में भेजें',
  missPrice: 'हर कपड़े का दाम डालिए।', missDate: 'तैयार होने का दिन चुनिए।', missPhone: 'उनका WhatsApp नंबर डालिए।',
  zeroPrice: 'दाम ₹0 नहीं हो सकता।', advTooBig: (a) => `एडवांस कुल ${a} से ज़्यादा नहीं हो सकता।`,
  signInAgain: 'ऑर्डर का बैकअप रखने के लिए फिर से साइन इन करें।', uneven: (a, n) => `${a} को ${n} पीस में बराबर नहीं बाँट सकते। हर दाम अलग बोलिए।`,
  cardOrder: (n) => `ऑर्डर ${n}`, cardReady: 'तैयार होगा', cardMade: '{m} {w} से बना', cardMore: (n) => `+ ${n} और`,
  cardTotalAdv: (t, a) => `कुल ${t} · एडवांस ${a}`, cardTotal: (t) => `कुल ${t}`,
  cardAlt: (n) => `${n} को WhatsApp पर मिलने वाला कार्ड`, heardNot: 'समझ नहीं आया। दाम, एडवांस या दिन बोलिए।',

  ordersTitle: 'ऑर्डर', searchOrders: 'ऑर्डर खोजें', closeSearch: 'खोज बंद करें', allOrders: 'सभी ऑर्डर',
  countN: (n) => `${n} ऑर्डर`, filterLabel: 'ऑर्डर छाँटें',
  stage: { all: 'सभी', stitched: 'सिलाई चल रही', ready: 'लेने के लिए तैयार', delivered: 'दे दिए' },
  pay: { any: 'कोई भी', balance: 'पैसे बाकी', paid: 'पूरे पैसे मिले' },
  showMe: 'क्या दिखाएँ', stageLab: 'काम कहाँ तक', payLab: 'पैसे', clear: 'हटाएँ',
  showN: (n) => (n === 0 ? 'कोई ऑर्डर नहीं' : `${n} ऑर्डर दिखाएँ`),
  steps: ['बुक हुआ', 'तैयार', 'दे दिया'], dueToday: 'आज देना है', dueOn: (d) => `${d} तक देना है`, lateWas: (d) => `देर · ${d} तक देना था`,
  waiting: 'लेने का इंतज़ार', paidW: 'पैसे मिल गए', deliveredW: 'दे दिया', toCollect: (a) => `${a} मिलने बाकी`, ratedN: (n) => `5 में से ${n} स्टार`,
  noDateW: 'तारीख़ नहीं',
  emptyStage: { stitched: 'अभी किसी ऑर्डर की सिलाई नहीं चल रही।', ready: 'लेने के लिए कोई ऑर्डर तैयार नहीं।', delivered: 'अभी तक कोई ऑर्डर नहीं दिया गया।' },
  emptyPay: { balance: 'किसी ऑर्डर के पैसे बाकी नहीं।', paid: 'किसी ऑर्डर के पूरे पैसे नहीं मिले।' },
  emptyBoth: (s, p) => `“${{ stitched: 'सिलाई चल रही', ready: 'लेने के लिए तैयार', delivered: 'दे दिए' }[s]} · ${{ balance: 'पैसे बाकी', paid: 'पूरे पैसे मिले' }[p]}” में कोई ऑर्डर नहीं।`,
  showAll: 'सभी ऑर्डर दिखाएँ', noMatchQ: (q) => `“${q}” से कुछ नहीं मिला`,

  hDueToday: 'आज देना है।', hDueTomorrow: 'कल देना है।', hDueDay: (d) => `${d} तक देना है।`, hLate: (d) => `${d} को देना था।`,
  hReady: 'लेने के लिए तैयार।', hDelivered: 'दे दिया।', hNoDate: 'तारीख़ अभी नहीं।',
  garmentsLbl: 'कपड़े', nSizes: (n) => `${n} नाप`, billLbl: 'बिल', editBill: 'बदलें',
  getsMsg: (n) => `${n} को WhatsApp पर मैसेज जाएगा`, getsMsgManual: (n) => `फिर ${n} को WhatsApp पर मैसेज भेजें`,
  remind: (a) => `${a} की याद दिलाएँ`, sendReadyMsg: '“तैयार है” मैसेज भेजें', sendThanksMsg: '“धन्यवाद” मैसेज भेजें',
  waitingHi: 'WhatsApp पर ग्राहक के Hi का इंतज़ार',
  deliveredOn: (d) => `${d} को दे दिया`, payQ: (n, a) => `क्या ${n} ने ${a} दे दिए?`, payYes: 'हाँ, दे दिए', payNo: 'अभी नहीं',
  markedReady: 'तैयार हो गया।', undo: 'वापस लें', noSizes: 'इस कपड़े का अभी कोई नाप नहीं।',
  receiptAgain: 'रसीद फिर से भेजें',
  od: {
    phoneBtn: (n) => `${n} को फ़ोन करें या नंबर कॉपी करें`, chatBtn: (n) => `${n} को WhatsApp पर फिर भेजें`,
    pieces: (n) => `${n} पीस`, showSizes: (g) => `${g} के नाप देखें`, editLabel: 'बिल और तारीख बदलें',
    paid: (n, a, d) => `${n ? `${n} ने` : ''} ${a} दे दिए${d ? ` · ${d}` : ''}`.trim(),
    rated: (n, s) => `${n || 'ग्राहक'} ने आपको ${s} स्टार दिए`, stars: (s) => `5 में से ${s} स्टार`,
    parts: (r) => [`फ़िटिंग ${r.fit}`, r.onTime === true ? 'समय पर' : r.onTime === false ? 'देर से' : '', `सेवा ${r.service}`].filter(Boolean).join(' · '),
    openPhoto: 'कपड़े की फ़ोटो खोलें', photo: 'कपड़े की फ़ोटो',
    deliveredHint: (n) => `जब ${n} कपड़े ले जाएँ`, sendSlip: 'ऑर्डर की पर्ची भेजें',
    toldReady: (n) => `${n} को बता दिया कि कपड़े तैयार हैं`, wasDelivered: (n) => `${n} को दे दिया`, undone: 'वापस ले लिया',
    reminded: (n) => `${n} को याद दिला दिया`, sentTo: (n) => `${n} को भेज दिया`,
    call: (n) => `${n} को फ़ोन करें`, copy: 'नंबर कॉपी करें', copied: 'नंबर कॉपी हो गया',
    sendAgain: 'WhatsApp पर फिर भेजें', slip: 'ऑर्डर की पर्ची', readyMsg: 'तैयार होने का मैसेज', readyOff: 'कपड़े तैयार होने के बाद भेज सकते हैं',
    measureAgain: 'फिर से नाप लें', tabs: 'कपड़े',
  },


  custTitle: 'ग्राहक', peopleN: (n) => `${n} लोग`, searchCust: 'ग्राहक खोजें',
  custEmpty: 'जिनका नाप लेंगे, वे यहाँ दिखेंगे।', dueAmt: (a) => `${a} बाकी`,
  custSince: (n, m) => `${m} से ${n} ऑर्डर।`, firstOn: (d) => `पहला ऑर्डर ${d} को।`, firstToday: 'पहला ऑर्डर आज।', firstYesterday: 'पहला ऑर्डर कल।',
  sizesLbl: 'नाप', ordersLbl: 'ऑर्डर', measuredOn: (n, d) => `${n} नाप · ${d} को लिए`,
  stDue: (d) => `${d} तक देना है`, stNoDate: 'तारीख़ नहीं', stReady: 'तैयार', stDelivered: 'दे दिया', stPaid: 'दे दिया · पैसे मिले', stDeliveredDue: (a) => `दे दिया · ${a} बाकी`,
  editCust: 'नाम या फ़ोन बदलें', custNameL: 'नाम', custPhoneL: 'फ़ोन नंबर', badPhone10: '10 अंकों का नंबर डालिए।', savedCust: 'सेव हो गया।',
  callCust: (n) => `${n} को फ़ोन करें`, chatCust: (n) => `${n} को WhatsApp करें`, orderRow: (n, g, st) => `ऑर्डर ${n}, ${g}, ${st}`,

  shopTitle: 'मेरी दुकान', statRating: 'रेटिंग', statOnTime: 'समय पर', statRatings: (n) => (n === 1 ? 'रेटिंग मिली' : 'रेटिंग मिलीं'),
  noRatings: 'अभी कोई रेटिंग नहीं। पहली डिलीवरी के बाद यहाँ दिखेंगी।',
  rowDetails: 'दुकान की जानकारी', rowDetailsV: 'नाम, इलाका, फ़ोन', rowUpi: 'UPI आईडी', addV: 'डालें', rowLang: 'भाषा', rowRead: 'नाप दोहराएँ', onV: 'चालू', offV: 'बंद',
  phoneFixed: 'इसी नंबर से साइन इन होता है। इसे यहाँ नहीं बदल सकते।', backupFailed: (n) => `${n} कार्ड का बैकअप नहीं हुआ। फिर कोशिश होगी।`,
  shopArtLabel: (n) => `${n} नाम के बोर्ड वाली छोटी दर्ज़ी की दुकान का चित्र`, readBackLabel: 'हर नाप ईयरफ़ोन में दोहराएँ',
  wrapMic: 'दाम, एडवांस या दिन बोलिए',

  pocket: { hold: 'कार्ड खोलने के लिए 2 सेकंड दबाए रखें', holding: 'दबाए रखें…', listening: 'सुन रहा है। आख़िरी नाप:' },
};

export const WORDS = { en, hi };
