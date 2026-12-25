// Puts the notes on the sand and wakes the bird. The page only ever reads.
const BOTTLES = ['bottle-lit.webp', 'bottle-low.webp', 'bottle-deep.webp'];
const MOST = 500;

/** Keeps the entries that are whole, newest first. Everything in them is treated as plain text. */
const sift = (data) =>
  (Array.isArray(data) ? data : [])
    .filter(
      (n) =>
        /^\d{4}-\d{2}-\d{2}$/.test(n?.date) &&
        !Number.isNaN(Date.parse(n.date)) &&
        typeof n.text === 'string' &&
        n.text.trim() &&
        n.text.length <= 400 &&
        (n.seen === undefined || (typeof n.seen === 'string' && n.seen.length <= 80)),
    )
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, MOST);

const day = (date) =>
  new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

const make = (tag, props = {}, ...children) => {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children);
  return el;
};

const lay = ({ date, text, seen }, i) => {
  // The newest bottle still holds most of its light.
  const src = i === 0 ? BOTTLES[0] : BOTTLES[1 + (i % 2 ? 0 : 1)];
  const when = make('time', { dateTime: date, textContent: day(date) });
  return make(
    'li',
    {},
    make(
      'div',
      { className: 'note' },
      make('img', { className: 'bottle', src, alt: '', width: 640, height: 420, loading: i < 2 ? 'eager' : 'lazy' }),
      make(
        'div',
        {},
        make('blockquote', {}, make('p', { textContent: text })),
        make('footer', {}, when, seen ? `, seen at ${seen}` : ''),
      ),
    ),
    make('img', { className: 'steps', src: 'steps.svg', alt: '', width: 420, height: 150, loading: 'lazy' }),
  );
};

fetch('notes.json')
  .then((r) => (r.ok ? r.json() : []))
  .catch(() => [])
  .then((data) => {
    const notes = sift(data);
    document.getElementById('notes').append(...notes.map(lay));
    document.getElementById('empty').hidden = notes.length > 0;
  });

window.settle?.({
  shore: document.getElementById('shore'),
  bird: document.getElementById('bird'),
  still: document.getElementById('still'),
});
