'use strict';
const get = id => document.getElementById(id);
const body = document.body;
const menu = get('toggle');
function toggleMenu(open) {
  get('links').classList.toggle('open', open);
  menu.setAttribute('aria-expanded', String(open));
  menu.querySelector('use').setAttribute('href', open ? '#close' : '#menu');
}
menu.onclick = () => toggleMenu(menu.getAttribute('aria-expanded') !== 'true');
get('links').onclick = () => toggleMenu(false);
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && get('links').classList.contains('open')) {
    toggleMenu(false);
    menu.focus();
  }
});
// A visitor can look at either half of the evening, independently of their task.
const clock = get('clock');
clock.onclick = () => {
  const home = clock.getAttribute('aria-checked') !== 'true';
  clock.setAttribute('aria-checked', String(home));
  document.querySelector('.rooms').classList.toggle('home', home);
  document.querySelectorAll('.rooms img').forEach((image, i) => {
    image.setAttribute('aria-hidden', String(i !== Number(home)));
  });
};

const scenes = {
  bookings: {
    context: 'Tomorrow’s appointments, 6.12 pm',
    title: '“Didn’t I already confirm?”',
    insight: 'Mei confirmed this morning. Her reply is six chats down in WhatsApp. Would you spot it before sending another reminder?',
    action: 'I’d link replies to your booking list. Mei’s already ticked. Sam just replied “Yes”. Tick his name to see who still needs a reminder.'
  },
  quotes: {
    context: 'A renovation quote, 6.12 pm',
    title: '“Can we drop the vanity and add two sockets?”',
    insight: 'You send “Quote_FINAL.pdf” on WhatsApp. Then this comes in. Which version will the customer approve?',
    action: 'I’d give your customer one link. Tick the changes and check their link. They only see the new price once you approve it.'
  },
  reports: {
    context: 'Friday’s figures, 6.12 pm',
    title: '“Are refunds in that total?”',
    insight: 'The sales figures are in. The refunds file is late. If an empty cell counts as zero, the report looks right until someone checks.',
    action: 'I’d hold the report until every source is in. Add the missing file to see what changes.'
  },
  team: {
    context: 'A delivery change, 6.12 pm',
    title: '“Has anyone told the driver?”',
    insight: 'You moved tomorrow’s delivery. The driver still has the old time on a printout.',
    action: 'I’d link dispatch to the driver’s schedule. Move the slot, then confirm as the driver. Change it again and see what happens to the confirmation.'
  },
  other: {
    context: 'Your last job',
    title: 'Where did you lose time?',
    insight: 'Take the last job that kept you late. Picture the moment you had to put it down or do part of it again.',
    action: 'Choose the closest description. I’ll give you something to try on the next job.'
  }
};

const people = [...document.querySelectorAll('[data-person]')];
function reminders() {
  const pending = people.filter(input => !input.checked);
  const names = pending.map(input => input.dataset.person);
  get('waiting').textContent = names.length ? 'Follow up with ' + names.join(' and ') : 'All confirmed';
  get('reminder').textContent = names.length ? pending.map(input =>
    'Hi ' + input.dataset.person + ', can you still make it tomorrow at ' + input.parentNode.querySelector('b').textContent + '?'
  ).join('\n') : 'No reminders needed. Everyone has replied.';
}
people.forEach(input => input.onchange = reminders);
reminders();

function report(ready) {
  get('deduct').textContent = ready ? '−S$180' : 'Missing';
  get('net').textContent = ready ? 'S$2,220 net sales' : 'S$2,400 before refunds';
  get('report-note').textContent = ready ? 'All three sources are in. Without the check, sales would look S$180 higher.' : 'On hold. The refunds file hasn’t arrived.';
  get('import').disabled = ready;
  get('import').textContent = ready ? 'File added' : 'Add refunds file';
}
get('import').onclick = () => report(true);
get('clear-report').onclick = () => report(false);

function schedule(confirmed) {
  const time = get('slot').value;
  get('dispatch').textContent = 'Driver’s schedule  /  ' + time;
  get('route').textContent = confirmed ? 'Dispatch sees the driver has confirmed ' + time + '.' : 'Dispatch is waiting for the driver to confirm this slot.';
  get('accept').disabled = confirmed;
  get('accept').textContent = confirmed ? 'Confirmed' : 'Confirm as driver';
}
get('slot').onchange = () => schedule(false);
get('accept').onclick = () => schedule(true);
schedule(true);

// Keep a draft and a separate customer copy. A tab switch never publishes edits.
const changes = [
  {field:get('vanity'), value:-650, label:'Vanity removed', original:'Vanity', state:'Included'},
  {field:get('sockets'), value:180, label:'Two sockets added', original:'Extra sockets', state:'None'}
];
let published = [false, false], revision = 1;
const money = n => 'S$' + n.toLocaleString('en-SG',{maximumFractionDigits:2,minimumFractionDigits:Number.isInteger(n) ? 0 : 2});
function showQuote(customerView) {
  const pending = changes.map(row => row.field.checked);
  const dirty = pending.some((on,i) => on !== published[i]);
  const active = customerView ? published : pending;
  const version = 'Quote ' + String(revision).padStart(2,'0');
  get('desk').setAttribute('aria-pressed',String(!customerView));
  get('customer').setAttribute('aria-pressed',String(customerView));
  get('controls').hidden = customerView;
  get('shared').hidden = !customerView;
  get('shared').replaceChildren();
  changes.forEach((row,i) => {
    if (!customerView) return;
    const line = document.createElement('div');
    line.className = 'line';
    const price = document.createElement('b');
    price.textContent = active[i] ? (row.value < 0 ? '−' : '+') + money(Math.abs(row.value)) : row.state;
    line.append(active[i] ? row.label : row.original,price);
    get('shared').append(line);
  });
  get('version').textContent = dirty && !customerView ? 'Draft' : version;
  get('amount-label').textContent = dirty && !customerView ? 'Draft total' : 'Total';
  get('amount').textContent = money(4800 + changes.reduce((sum,row,i) => sum + (active[i] ? row.value : 0),0));
  get('status').textContent = customerView
    ? (dirty ? 'The customer still sees ' + version + '. Your latest changes are waiting for approval.' : 'This is the quote your customer would see at this link.')
    : dirty ? 'Only you see this draft. Check the customer’s link before you approve.'
    : revision > 1 ? 'Your desk and the customer’s link match.' : 'Select the changes in the message.';
  get('approve').querySelector('svg').classList.toggle('back',customerView);
  get('approve').disabled = !dirty && !customerView;
  get('approve').firstChild.textContent = customerView ? 'Back to desk ' : 'Approve update ';
}
changes.forEach(row => row.field.onchange = () => showQuote(false));
get('desk').onclick = () => showQuote(false);
get('customer').onclick = () => showQuote(true);
get('approve').onclick = () => {
  if (get('controls').hidden) return showQuote(false);
  published = changes.map(row => row.field.checked);
  revision++;
  showQuote(true);
};
get('reset').onclick = () => {
  revision = 1;
  published = [false,false];
  changes.forEach(row => row.field.checked = false);
  showQuote(false);
};

// Optional personal calculation. Never put these numbers in the enquiry.
const amounts = ['original','remove','add'].map(get);
const summary = get('summary');
function previewChange() {
  get('copied').textContent = '';
  get('copy-summary').disabled = true;
  const [base,minus,plus] = amounts.map(el => Math.round(el.value * 100));
  if (amounts.some(el => !el.validity.valid || el.valueAsNumber > 999999999)) {
    summary.textContent = 'Use positive amounts below S$1 billion with up to two decimal places.';
  } else if (!amounts[0].value || !(minus || plus)) {
    summary.textContent = 'Enter the original price and a change.';
  } else if (minus > base) {
    summary.textContent = 'The amount removed exceeds the original quote.';
  } else {
    summary.textContent = ['Original quote ' + money(base / 100), minus && 'Removed ' + money(minus / 100),
      plus && 'Added ' + money(plus / 100), 'Revised total ' + money((base - minus + plus) / 100)]
      .filter(Boolean).join('\n');
    get('copy-summary').disabled = false;
  }
}
amounts.forEach(el => el.oninput = previewChange);
get('copy-summary').onclick = async () => {
  try {
    await navigator.clipboard.writeText(summary.textContent);
    get('copied').textContent = 'Copied.';
  } catch {
    const selection = window.getSelection();
    selection.selectAllChildren(summary);
    get('copied').textContent = 'Selected. Use Copy.';
  }
};

const ideas = {
  team: {
    kind: 'Team handover', job: 'keeping my team up to date',
    title: 'Give each change an owner.',
    try: 'Use this note in your team chat. Keep one current version with the job. When the plan changes, ask the person taking over to confirm the new time.',
    sample: 'Job [number]\nWhat changed [old → new]\nNext step [action]\nOwner [role]\nDue [time]\nPlease reply with the new time to confirm.',
    check: 'Can you tell who has seen the latest change without calling them?',
    ask: 'Who is the last person to find out when plans change?'
  },
  quotes: {
    job: 'revising quotes', kind: 'Quote revision', title: 'Keep one approved version.',
    try: 'Send this with the new quote. Replace the brackets, remove any lines that don’t apply and keep a copy of the revision the customer accepts.',
    sample: 'Quote [job] · Revision [number]\nReplaces the quote dated [date].\nRemoved [item]   −S$[amount]\nAdded [item]   +S$[amount]\nNew total   S$[total]\nPlease reply with the revision number to confirm.',
    check: 'Can the customer and your team both find the last price you approved?',
    ask: 'How do you update the price, and who sees the new version first?'
  },
  orders: {
    job: 'copying order details between messages and spreadsheets', kind: 'Order handover', title: 'One row per order',
    try: 'Paste these headings into the first row of a shared sheet. Give each order a number and update its row when anything changes. Share the number with the team.',
    sample: 'Job number\tLast updated\tWhat changed\tDue by\tOwner\tNext step\tStatus',
    check: 'Count how many times someone has to type the same details again.',
    ask: 'Where do the details go after a WhatsApp order comes in?'
  },
  bookings: {
    job: 'chasing booking confirmations', kind: 'Booking reminder', title: 'Follow up only where needed.',
    try: 'Add a “Confirmed” column to your booking list. Filter for blanks before sending this reminder. Mark the reply against the booking.',
    sample: 'Hi [name], can you still make [appointment] on [day] at [time]? Reply YES to confirm, or send me a time that works better. Thanks!',
    check: 'Did anyone who had already confirmed get another reminder?',
    ask: 'Where do you check whether someone has already confirmed?'
  },
  replies: {
    job: 'answering the same customer questions', kind: 'Saved reply', title: '“How much, and when can I start?”',
    try: 'Choose the question you answered most this week. Fill in the parts that rarely change and save the reply. Check every bracket before sending.',
    sample: 'Hi [name], [service] includes [what’s covered]. It costs S$[price]. The next opening is [date and time]. Would you like me to hold it for you?',
    check: 'Did the customer need another message to get the answer?',
    ask: 'What’s the one question you keep getting, and which details change each time?'
  },
  reports: {
    job: 'putting together weekly reports', kind: 'Weekly report', title: 'One sheet for the Friday report',
    try: 'Paste these headings into a blank spreadsheet. Ask each person to fill in one row per number. Check the source before sharing the totals.',
    sample: 'Week ending\tOwner\tMeasure\tUnit\tThis week\tLast week\tReason for change\tSource',
    check: 'Can you produce the report without retyping a number or chasing a source?',
    ask: 'Which figures have to be copied from one file to another?'
  },
  other: {
    job: 'a recurring task that keeps me at work late', kind: 'Job walkthrough', title: 'Where did the job stall?',
    try: 'Keep this note beside you for one job. Fill it in when work stops or you find yourself repeating a step.',
    sample: 'I was trying to…\nI had to stop because…\nI needed this from…\nI’d already entered it in…\nThe person waiting for me was…',
    check: 'Does the same thing hold up the next job?',
    ask: 'What were you trying to finish the last time you got held up?'
  }
};
let task;
const mins = get('mins'), times = get('times'), after = get('after');
const draft = get('draft'), email = get('email'), notice = get('notice');
let edited = false;
function buildEmail() {
  const message = draft.value.trim() || 'Hi Nigel, could we arrange a free 45-minute call to look at one job?';
  email.href = 'mailto:nigel@halfspaces.co?subject=' + encodeURIComponent('Halfspaces enquiry') +
    '&body=' + encodeURIComponent(message);
  notice.textContent = '';
}
let announceTimer;
function durationParts(total) {
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  return [
    hours && hours + (hours === 1 ? ' hour' : ' hours'),
    minutes && minutes + (minutes === 1 ? ' minute' : ' minutes')
  ].filter(Boolean);
}
function compareTime(total) {
  if (!after.validity.valid || after.valueAsNumber * times.valueAsNumber > 10080) {
    return 'Use whole minutes from zero up to one week in total.';
  }
  if (!after.value) return '';
  const change = total - after.valueAsNumber * times.valueAsNumber;
  if (change === 0) return 'Same time either way. Keep the change only if it solves another problem, like missed orders.';
  const time = durationParts(Math.abs(change)).join(' and ');
  return change > 0
    ? 'At this pace you’d get back ' + time + ' a week. Try a few more jobs and check for mistakes before you switch.'
    : 'This would add ' + time + ' a week. Keep your old method for now and look for the extra step.';
}
function estimate() {
  const idea = ideas[task];
  const total = mins.valueAsNumber * times.valueAsNumber;
  const invalid = !mins.validity.valid || !times.validity.valid || total > 10080;
  const parts = !invalid && total > 0 ? durationParts(total) : [];
  const time = parts.join(' and ');
  const cost = get('cost');
  cost.replaceChildren();
  for (const part of parts) {
    const unit = document.createElement('span');
    unit.textContent = part;
    if (cost.childElementCount) cost.append(' ');
    cost.append(unit);
  }
  const message = invalid ? 'Use positive whole numbers up to one week in total.' :
    time ? 'spent on this task each week.' : 'Timings are optional.';
  get('message').textContent = message;
  get('compare').hidden = !time;
  const comparison = time && get('compare').open ? compareTime(total) : '';
  get('difference').textContent = comparison;
  const plan = [
    'Halfspaces  /  ' + idea.kind,
    time && 'Current time: ' + durationParts(mins.valueAsNumber).join(' and ') + ' × ' + times.valueAsNumber + ' per week = ' + time,
    idea.title + '\n' + idea.try, idea.sample,
    'Check: ' + idea.check,
    comparison && after.validity.valid && after.valueAsNumber * times.valueAsNumber <= 10080 ? comparison : 'Time a similar job, including checks. Did the change save time?',
    'One question for the team: ' + idea.ask,
    'Nigel Lin  ·  nigel@halfspaces.co  ·  halfspaces.co'
  ].filter(Boolean).join('\n\n');
  get('save-plan').href = 'data:text/plain;charset=utf-8,' + encodeURIComponent(plan);
  get('save-plan').download = 'Halfspaces-' + task + '.txt';
  clearTimeout(announceTimer);
  announceTimer = setTimeout(() => {
    get('spoken').textContent = [time,message,comparison].join(' ').trim();
  }, 650);
  if (!edited) prepareDraft(task, time);
  return time;
}
// Keep optional timings separate for each task. Only the text a visitor chooses to send accompanies an enquiry.
const timings = new Map();
function chooseTask(next) {
  if (task === next) return;
  if (task) timings.set(task, [mins.value, times.value, after.value, get('compare').open]);
  task = next;
  const idea = ideas[task];
  get('kind').textContent = idea.kind;
  get('tip').textContent = idea.title;
  get('explain').textContent = idea.try;
  const sample = get('sample');
  const columns = idea.sample.includes('\t');
  get('manual-copy').hidden = true;
  sample.classList.toggle('columns', columns);
  sample.textContent = '';
  for (const value of idea.sample.split('\t')) {
    if (sample.childElementCount) sample.append('\t');
    const span = document.createElement('span');
    span.textContent = value;
    sample.append(span);
  }
  get('copy-template').textContent = columns ? 'Copy headings' : 'Copy template';
  get('check').textContent = idea.check;
  get('template-status').textContent = '';
  [mins.value, times.value, after.value, get('compare').open] = timings.get(task) || ['', '', '', false];
  get('takeaway').textContent = 'Free ' + idea.kind.toLowerCase() + ' template ↓';
  get('prompt').textContent = idea.ask;
  if (edited && !draft.disabled) notice.textContent = 'Your edits are still here. Check the task before you send.';
  estimate();
}
const routes = [...document.querySelectorAll('[data-route]')];
const blockers = [...document.querySelectorAll('[data-block]')];
routes.forEach(link => {
  link.onclick = () => {
    const key = link.dataset.route;
    const scene = scenes[key];
    routes.forEach(item => {
      const match = item === link;
      item.toggleAttribute('data-active', match);
      get(item.dataset.route).hidden = !match;
    });
    get('context').textContent = scene.context;
    get('request').textContent = scene.title;
    get('insight').textContent = scene.insight;
    get('try-it').textContent = scene.action;
    get('example').hidden = get('first').hidden = false;
    get('example').classList.toggle('custom', key === 'other');
    get('request').focus({preventScroll:true});
    const selected = blockers.find(button => button.getAttribute('aria-pressed') === 'true');
    chooseTask(key === 'other' && selected ? selected.dataset.block : key);
  };
});
blockers.forEach(button => {
  button.onclick = () => {
    blockers.forEach(item => item.setAttribute('aria-pressed', String(item === button)));
    chooseTask(button.dataset.block);
    get('recommend').textContent = ideas[task].try;
  };
});
get('takeaway').onclick = () => get('first-heading').focus({preventScroll:true});
[mins,times,after].forEach(field => field.addEventListener('input',estimate));
get('compare').ontoggle = estimate;
get('copy-template').onclick = async () => {
  const field = get('sample');
  const sample = ideas[task].sample;
  const status = get('template-status');
  try {
    await navigator.clipboard.writeText(sample);
    if (field.textContent === sample) status.textContent = 'Copied. Paste into ' + (sample.includes('\t') ? 'a spreadsheet.' : 'your notes or messages.');
  } catch {
    if (field.textContent !== sample) return;
    const manual = get('manual-copy');
    manual.value = sample;
    manual.hidden = false;
    manual.focus();
    manual.select();
    status.textContent = 'Selected. Use Copy on your device.';
  }
};
document.querySelectorAll('a[href="#contact"]').forEach(link => {
  link.addEventListener('click', () => {
    if (task) estimate();
    const target = !get('sent').hidden ? get('sent') : get('enquiry').hidden ? email : draft;
    target.focus({preventScroll:true});
  });
});
function prepareDraft(key, time) {
  if (draft.disabled || !get('sent').hidden) return;
  if (!edited) {
    const job = ideas[key].job;
    draft.value = 'Hi Nigel, I’d like help with ' + job + '.' +
      (time ? ' It takes about ' + time + ' a week.' : '') + ' Could we arrange a free 45-minute call?';
    get('prompt').textContent = ideas[key].ask;
    buildEmail();
  } else {
    notice.textContent = 'Your edits are still here. Check the task and timing before you send.';
  }
}
draft.oninput = () => { edited = !!draft.value.trim(); buildEmail(); };
get('copy').onclick = async () => {
  if (!draft.value.trim()) {
    draft.focus();
    notice.textContent = 'Write a line above to copy it.';
    return;
  }
  try {
    await navigator.clipboard.writeText(draft.value);
    notice.textContent = 'Message copied. Send it to nigel@halfspaces.co.';
  } catch {
    draft.focus();
    draft.select();
    notice.textContent = 'Message selected. Use Copy on your device.';
  }
};
get('address-copy').onclick = async () => {
  const address = document.querySelector('.address a');
  try {
    await navigator.clipboard.writeText(address.textContent);
    notice.textContent = 'Email address copied.';
  } catch {
    const range = document.createRange();
    range.selectNodeContents(address);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    notice.textContent = 'Email address selected. Use Copy on your device.';
  }
};
showQuote(false);
previewChange();
buildEmail();
body.classList.add('ready');
