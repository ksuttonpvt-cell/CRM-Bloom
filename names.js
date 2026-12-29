// Plain names for what the two websites count.
const SOURCES = { direct: 'Direct', google: 'Google search', bing: 'Other search engines', duckduckgo: 'Other search engines', facebook: 'Facebook or Instagram', instagram: 'Facebook or Instagram', flyer: 'Flyer', qr: 'QR code', email: 'Email link', text: 'Text message link', gbp: 'Google Business Profile' };
const RENTAL_SOURCES = { 'Direct (typed, bookmark or app)': 'Direct', 'QR code (brochure or sign)': 'QR code' };
const TAPS = { demo: 'Book a demo', live: 'See it live', pricing: 'Pricing', signup: 'Start sign-up', signin: 'Sign in', email: 'Email', call: 'Call', 'driver-app': 'Driver app', help: 'Help & questions', language: 'Switch language', 'who-for': '“Who it’s for” pages' };
const RENTAL_TAPS = { call: 'Call', start: 'Start your rental', email: 'Email', callback: 'Call me back', vehicles: 'See vehicles', compare: 'Compare', directions: 'Directions', brochure: 'Brochure', price: 'Get a price', question: 'Ask a question', 'brochure-qr': 'Brochure QR code', spanish: 'Spanish', print: 'Print', share: 'Share', text: 'Text', qr: 'QR code', lookup: 'Look up a request', 'all-prices': 'All prices', starter: 'Picked a starting option', 'text-us': 'Text us' };
const BUSINESS_PAGES = { 'dealership-shuttle': 'Car dealerships', 'hotel-shuttle': 'Hotels', 'body-shop-shuttle': 'Body shops', 'repair-shop-shuttle': 'Repair and tire shops', 'airport-parking-shuttle': 'Airport parking', 'shuttle-service': 'Starting a shuttle service', 'courtesy-shuttle': 'Other businesses' };
const STEPS = [['visit', 'Visited'], ['live', 'Went to see it live'], ['pricing', 'Looked at pricing'], ['demo', 'Opened the demo page'], ['form', 'Started a form'], ['sent', 'Sent it']];
const RENTAL_STEPS = [['landed', 'Visited'], ['prices', 'Looked at prices'], ['priced', 'Priced a rental'], ['form', 'Started the form'], ['sent', 'Sent it']];
const RENTAL_STAGES = { inquiry: 'Inquiry', quoted: 'Quote sent', reserved: 'Reserved', completed: 'Completed', canceled: 'Didn’t rent' };
const LOST = { price: 'Price too high', dates: 'No vehicle free for their dates', vehicle: 'Wanted a vehicle you don’t have', elsewhere: 'Rented somewhere else', noanswer: 'Couldn’t reach them', plans: 'Plans changed', other: 'Other' };
function shuttlePage(p) {
  const es = /^\/es(\/|$)/.test(p); const k = String(p).replace(/^\/(es(\/|$))?/, '');
  const name = { '': 'Home page', live: 'Live demo', demo: 'Book a demo page', signin: 'Sign in page', driver: 'Driver app page' }[k] || (k[0].toUpperCase() + k.slice(1)).replace(/-/g, ' ');
  return es ? `${name} (Spanish)` : name;
}
const shuttleSource = (s) => SOURCES[s] || s;
const rentalSource = (s) => RENTAL_SOURCES[s] || String(s).replace(/^Other website: /, '');
module.exports = { SOURCES, TAPS, RENTAL_TAPS, BUSINESS_PAGES, STEPS, RENTAL_STEPS, RENTAL_STAGES, LOST, shuttlePage, shuttleSource, rentalSource };
