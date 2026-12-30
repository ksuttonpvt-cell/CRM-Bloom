// Ready-made messages for the businesses in the CRM. {name}, {business}, {link} and {me} are filled in.
// The link opens the page for their kind of business, tagged so Bloom can see that the message brought them.
const Messages = (() => {
  const KIND = { dealership: ['Car dealership', 'dealership-shuttle'], body_shop: ['Body shop', 'body-shop-shuttle'], repair: ['Repair or tire shop', 'repair-shop-shuttle'], hotel: ['Hotel', 'hotel-shuttle'], parking: ['Airport parking', 'airport-parking-shuttle'], airport: ['Airport shuttle', 'shuttle-service'], other: ['Something else', 'courtesy-shuttle'] };
  const WHY = {
    dealership: 'Your advisors book a ride in a few taps, the driver sees what’s next on a phone, and customers watch the van come to them from a text link.',
    body_shop: 'When a car is staying a few days, your front desk books the ride home in a few taps, and customers watch the van come to them from a text link.',
    repair: 'When someone doesn’t want to wait for their car, you can tell them how long the shuttle will be and book it on the spot.',
    hotel: 'Your front desk books airport and local rides in a few taps, and guests watch the van come to them from a text link.',
    parking: 'Drivers see who’s waiting and where, and your customers watch the van come to them from a text link.',
    airport: 'Drivers see who’s waiting and where, and riders watch the van come to them from a text link.',
    other: 'You book a ride in a few taps, the driver sees what’s next on a phone, and riders watch the van come to them from a text link.',
  };
  const LIST = {
    hello: ['First hello', 'A simpler way to run your shuttle', 'Hi {name},\n\nDo you run a shuttle at {business}? I built a program that makes it easier. {why}\n\nYou can see it here: {link}\n\nCould I show you for 10 minutes this week? If you’d rather not hear from me, just reply and say so.\n\n{me}', 'Hi {name}, this is {me}. I built a program that makes running a shuttle easier. Could I show {business} for 10 minutes this week? {link}'],
    asked: ['They asked for a demo', 'Your shuttle demo', 'Hi {name},\n\nThanks for asking about a demo for {business}. It takes about 10 minutes, and I’ll show it with your own setup in mind.\n\nWhat day and time work for you?\n\nIf you’d like a look first: {link}\n\n{me}', 'Hi {name}, this is {me}. Thanks for asking about a shuttle demo for {business}. It takes about 10 minutes. What day and time work for you?'],
    after: ['After the demo', 'Thanks for your time', 'Hi {name},\n\nThanks for looking at the shuttle program with me. The easiest next step is to try it with one van at {business} and see how your team likes it.\n\nWant me to set it up for you?\n\n{me}', 'Hi {name}, {me} here. Thanks for your time! Want me to set up the shuttle program at {business} so your team can try it with one van?'],
    trying: ['While they’re trying it', 'How is the shuttle going?', 'Hi {name},\n\nHow is the shuttle program working for {business} so far? If anything is confusing or missing, tell me and I’ll help.\n\n{me}', 'Hi {name}, {me} here. How is the shuttle program working for {business} so far? Tell me if anything is confusing or missing.'],
    quiet: ['Haven’t heard back', 'Still interested?', 'Hi {name},\n\nI wanted to check in about the shuttle program for {business}. If now isn’t a good time, just say so and I’ll try again later.\n\nHere it is again: {link}\n\n{me}', 'Hi {name}, {me} here, checking in about the shuttle program for {business}. If now isn’t a good time, just say so and I’ll try later.'],
  };
  // Which one fits where they are now.
  const pick = (lead, history) => ({ contacted: 'quiet', demo: 'after', trial: 'trying', customer: 'trying', lost: 'quiet' })[lead.stage] || (/demo request/i.test(lead.source || '') && !history.some((h) => ['call', 'email', 'text'].includes(h.kind)) ? 'asked' : 'hello');
  function fill(id, how, lead, me) {
    const kind = KIND[lead.kind] ? lead.kind : 'other'; const [, subject, email, text] = LIST[id]; const first = String(lead.contact || '').trim().split(/\s+/)[0];
    const words = { why: WHY[kind], name: first, business: lead.business, link: `https://turaslubtha.com/${KIND[kind][1]}?src=${how}`, me: me || '[your name]' };
    const put = (t) => (first ? t : t.replace('Hi {name}', 'Hi')).replace(/\{(\w+)\}/g, (_, k) => words[k]);
    return { subject: put(subject), body: put(how === 'email' ? email : text) };
  }
  return { KIND, LIST, pick, fill };
})();
if (typeof module !== 'undefined') module.exports = Messages;
