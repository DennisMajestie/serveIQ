/** Everything the landing page says. Only claim what the apps really do. */

export const ICONS = {
  check: 'M20 6 9 17l-5-5',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  bill: 'M6 3h12v18l-6-4-6 4z',
  clock: 'M12 8v4l3 3M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
  qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2z',
  card: 'M3 7h18v10H3zM3 11h18M7 15h4',
  grid: 'M4 4h16v16H4zM9 4v16M4 10h16',
  chart: 'M4 19V9M10 19V5M16 19v-7M22 19H2',
  list: 'M4 6h16M4 12h16M4 18h16',
  mail: 'M4 4h16v12H4zM4 4l8 7 8-7',
  plus: 'M12 5v14M5 12h14',
  file: 'M6 3h8l4 4v14H6zM14 3v4h4M9 13h6M9 17h6',
  pen: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  sunrise: 'M4 18h16M7 18a5 5 0 0 1 10 0M12 4v5M9 7l3-3 3 3M4.5 11.5l1.5 1M19.5 11.5l-1.5 1',
  people: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M3 20a6 6 0 0 1 12 0M16 4.5a3.5 3.5 0 0 1 0 6M18 14.5a6 6 0 0 1 3 5.5',
  chat: 'M4 5h16v11H10l-5 4v-4H4zM8 9h8M8 12h5',
  bell: 'M6 16V11a6 6 0 1 1 12 0v5l2 2H4zM10 21h4',
  phone: 'M7 3h10v18H7zM11 18h2',
  play: 'M8 5v14l11-7z',
  menu: 'M4 7h16M4 12h16M4 17h16',
  close: 'M6 6l12 12M18 6 6 18',
} as const;

const IMG = '/assets/landing/';

export const NAV = [
  { label: 'Why ServeIQ', id: 'why' },
  { label: 'Live demo', id: 'demo' },
  { label: 'Features', id: 'features' },
  { label: 'FAQ', id: 'faq' },
];

export const RIBBON = [
  'Spoken kitchen orders',
  'Works offline',
  'QR menus',
  'Alerts on locked phones',
  'Cash, card, transfer and USSD',
  'Live floor plan',
  'Cash count for every shift',
  'WhatsApp receipts',
];

export interface Product {
  name: string;
  category: 'Mains' | 'Drinks' | 'Desserts';
  price: number;
  stock: number;
}

export const PRODUCTS: Product[] = [
  { name: 'Jollof rice', category: 'Mains', price: 4500, stock: 12 },
  { name: 'Grilled chicken', category: 'Mains', price: 6500, stock: 8 },
  { name: 'Fresh juice', category: 'Drinks', price: 1800, stock: 20 },
  { name: 'Cheesecake', category: 'Desserts', price: 3200, stock: 3 },
  { name: 'Chapman', category: 'Drinks', price: 2200, stock: 15 },
  { name: 'Pepper soup', category: 'Mains', price: 5800, stock: 6 },
];

export const CATEGORIES = ['All', 'Mains', 'Drinks', 'Desserts'] as const;
export const PAY_METHODS = ['Cash', 'Card', 'Transfer', 'Paystack'] as const;

export const FLOOR_TABLES = ['07', '08', '09', '10', '11', '12', '13', '14'].map((no) => ({
  no,
  busy: ['08', '11', '12', '14'].includes(no),
}));

export const APPS = [
  {
    title: 'Guest menu',
    text: 'Opens in the browser. No login.',
    icon: ICONS.qr,
    items: [
      'Menu with photos, prices and sold-out marks',
      'Call a waiter from the table',
      'Takeaway orders for pickup or delivery',
      'Special requests, like “no onions”',
      'Live order tracking',
      'Table bookings and reviews',
    ],
  },
  {
    title: 'Waiter app',
    text: 'For waiters, cooks and supervisors.',
    icon: ICONS.phone,
    items: [
      'Orders added to a table, round by round',
      'Kitchen screen with photos and spoken orders',
      'Supervisor approval for new orders',
      'Alerts that ring on a locked phone',
      'Orders and payments without internet',
      'Cash, card, transfer and USSD',
    ],
  },
  {
    title: 'Owner dashboard',
    text: 'Opens on any phone or computer.',
    icon: ICONS.chart,
    items: [
      'Today’s sales, busy hours and top dishes',
      'Cash count for every shift',
      'Stock levels, restocking and stock counts',
      'A role and PIN for each staff member',
      'A record of who changed what',
      'Riders, deliveries and bookings',
    ],
  },
];

export const STORY = [
  {
    badge: 'At the table',
    title: 'Order, bill, done.',
    text: 'From the first order to the final receipt, keep service moving. Take cash, card or transfer, and share a receipt your guests can keep.',
    bullets: ['Orders added round by round', 'Open tabs for guests who pay later', 'Printed or WhatsApp receipts'],
    link: 'Try the billing demo',
    section: 'demo',
    shot: IMG + 'phone-2.webp',
    note: 'A bill made. A task off your list.',
  },
  {
    badge: 'On the floor',
    title: 'Orders that find the kitchen.',
    text: 'Every order goes to the right station the moment it is approved. No shouting across the pass, no lost tickets.',
    bullets: ['Kitchen tickets by department', 'Live order tracking for guests', 'Orders kept safe when the network drops'],
    link: 'Explore QR menus',
    route: '/features/qr-menu',
    shot: IMG + 'phone-7.webp',
    note: 'The right order. At the right station.',
  },
  {
    badge: 'In the books',
    title: 'Close the day clearly.',
    text: 'Sales, open tabs and payments in one place. Count the cash and see how the floor did today.',
    bullets: ['Shifts with cash handoff', 'Sales by staff member and branch', 'Reports you can export as CSV'],
    link: 'See plans',
    route: '/pricing',
    shot: IMG + 'phone-9.webp',
    note: 'A clear picture before you close.',
  },
];

export const SHOPS = [
  {
    name: 'Restaurants & cafés',
    shot: IMG + 'cafe.webp',
    text: 'Fast table billing, kitchen routing and payments that keep the floor moving.',
    bullets: ['QR menus, waiter calls and live tracking', 'Itemised bills and table payments', 'Kitchen tickets by station'],
    example: ['Every table has its own bill', 'Table 12 · 6 items · ₦16,400'],
  },
  {
    name: 'Bars & lounges',
    shot: IMG + 'bar.webp',
    text: 'Open tabs, round-by-round orders and a clean close at the end of the night.',
    bullets: ['Open tabs across many tables', 'Add rounds to a running tab', 'See which tabs are still unpaid'],
    example: ['A running tab, settled cleanly', 'Table 07 · 3 rounds · ₦24,600'],
  },
  {
    name: 'Hotels',
    shot: IMG + 'hotel.webp',
    text: 'Run the restaurant, the bar and the poolside from one business account.',
    bullets: ['Each outlet set up as its own branch', 'Separate menus, tables and staff', 'One dashboard across them all'],
    example: ['Every outlet in one dashboard', 'Pool bar · Table 04 · ₦38,000'],
  },
  {
    name: 'Nightclubs',
    shot: IMG + 'nightclub.webp',
    text: 'Busy nights, many guests, one clean set of books at closing.',
    bullets: ['Quick ordering on a waiter’s phone', 'Itemised table bills', 'Sales as they happen'],
    example: ['A busy night, one clean close', 'Table 18 · 9 items · ₦71,200'],
  },
];

export const SOURCES = [
  { label: 'A CSV file', note: 'Upload it and your items appear', icon: ICONS.file, file: 'my-menu.csv', action: 'Import 3 items' },
  { label: 'Excel or Google Sheets', note: 'Save the sheet as CSV, then upload it', icon: ICONS.grid, file: 'menu-sheet.csv', action: 'Import 3 items' },
  { label: 'A printed menu', note: 'Add dishes one by one, with photos', icon: ICONS.pen, file: 'New dishes', action: 'Add 3 dishes' },
];

export const SAMPLE_MENU = [
  { name: 'Jollof rice', category: 'Mains', price: 4500, photo: IMG + 'dish-jollof.webp' },
  { name: 'Suya', category: 'Grill', price: 3000, photo: IMG + 'dish-suya.webp' },
  { name: 'Chapman', category: 'Drinks', price: 2200, photo: IMG + 'dish-chapman.webp' },
];

export const DEVICES = [
  {
    label: 'Phone',
    title: 'Start with the phone in your pocket.',
    shot: IMG + 'phone-3.webp',
    items: [
      ['Waiter app', 'Installs from the browser'],
      ['Guest menu', 'Any phone camera opens the QR code'],
      ['Staff PINs', 'Each person signs in as themselves'],
    ],
  },
  {
    label: 'Tablet',
    title: 'A bigger view of the floor.',
    shot: IMG + 'tablet-1.webp',
    items: [
      ['Kitchen display', 'Live tickets for each station'],
      ['Floor plan', 'Every table and its status'],
      ['Menu', 'Switch a dish off when it runs out'],
    ],
  },
  {
    label: 'Computer',
    title: 'The whole business in one browser tab.',
    shot: IMG + 'floor.webp',
    items: [
      ['Owner dashboard', 'Opens in any browser'],
      ['Stock and suppliers', 'From the Pro plan'],
      ['Reports', 'Export as CSV'],
    ],
  },
];

export const RECEIPTS = [
  { title: 'Printed receipts', note: 'From your browser’s print menu', icon: ICONS.bill },
  { title: 'WhatsApp receipts', note: 'Share straight to the guest', icon: ICONS.mail },
  { title: 'PDF receipts', note: 'Made for each bill', icon: ICONS.list },
];

/** The screenshots are all of the floor screen. The notes match the numbers in them. */
export const TABLET_SHOTS = [
  { label: 'Before opening', note: 'All 53 seats are free', icon: ICONS.sunrise, src: IMG + 'tablet-3.webp' },
  { label: 'Filling up', note: '24 of 48 seats are taken', icon: ICONS.people, src: IMG + 'tablet-2.webp' },
  { label: 'Busy service', note: '28 of 50 seats are taken', icon: ICONS.chart, src: IMG + 'tablet-1.webp' },
];

export const FAQS = [
  {
    q: 'What is ServeIQ?',
    a: 'ServeIQ is a restaurant POS and management system made for Nigeria. It joins a guest QR menu, a waiter and kitchen app, and an owner dashboard. It suits restaurants, cafés, bars, lounges, hotels and nightclubs.',
  },
  {
    q: 'How much does ServeIQ cost?',
    a: 'The Basic plan is free for up to 5 tables and 3 staff PINs. Pro is ₦35,000 a month and Enterprise is ₦100,000 a month. Prices do not include VAT.',
  },
  {
    q: 'Does ServeIQ work without internet?',
    a: 'Yes. The waiter app keeps orders and payments on the device, then sends them when the connection returns. The same order is never sent twice.',
  },
  {
    q: 'How does the kitchen get orders?',
    a: 'Each order appears on the kitchen screen with a photo of the dish, the quantity and the table. A chime sounds and the order is read aloud. Cooks can also get an alert on a locked phone. You switch the kitchen screen on for each branch.',
  },
  {
    q: 'How does ServeIQ help me find missing cash?',
    a: 'Staff count the cash when they close a shift. ServeIQ compares it with the cash it expected and shows any amount over or short. Owners can also see a record of changes and compare stock counts. Shifts and stock are on the Pro plan.',
  },
  {
    q: 'Can guests pay at the table?',
    a: 'Yes. A waiter can take cash, card or transfer at the table and record it on the bill. Guests can also ask to pay from their own phone, and staff are told at once.',
  },
  {
    q: 'Do guests need to install an app?',
    a: 'No. The QR code opens your menu in their browser. At a table, guests can call a waiter and follow their food. For takeaway, they can place the order themselves.',
  },
  {
    q: 'Which payment methods can I record?',
    a: 'Cash, card, bank transfer, USSD and online payments. Each one is recorded against the right bill and branch.',
  },
  {
    q: 'Can I run more than one branch?',
    a: 'Yes. Each branch has its own menu, tables and staff. The Enterprise plan adds one dashboard across all of them.',
  },
  {
    q: 'Does it handle VAT and service charge?',
    a: 'Yes. Set the rates for each branch, and bills show both as separate lines.',
  },
  {
    q: 'How do I bring in my existing menu?',
    a: 'Upload it as a CSV file. Excel and Google Sheets can both save as CSV. You can also add dishes one by one.',
  },
  {
    q: 'Do I need special hardware?',
    a: 'No. ServeIQ runs in the browser on the phones, tablets and computers you already have.',
  },
  {
    q: 'How do I get started?',
    a: 'Create an account, add your menu and tables, then print your table codes. The Basic plan is free.',
  },
];
