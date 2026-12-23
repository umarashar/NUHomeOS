// Notifications wait a moment and then go out as one per person, so adding ten things rings a phone once.
export function createOutbox({ send, ready, load, save, wait = 30000, longest = 180000 }) {
  let items = [], timer = 0, since = 0;

  function arm() {
    clearTimeout(timer);
    if (!items.length) { since = 0; return; }
    since = since || Date.now();
    timer = setTimeout(flush, Math.max(0, Math.min(wait, since + longest - Date.now())));
  }
  function flush() {
    clearTimeout(timer);
    if (!items.length) return;
    if (!ready()) { since = 0; arm(); return; }
    const batch = items;
    items = []; since = 0;
    save(items);
    send(batch);
  }
  return {
    // one entry per person and thing: a later change replaces the earlier one
    add(entry) {
      items = items.filter((x) => !(x.to === entry.to && x.id === entry.id));
      items.push(entry);
      save(items); arm();
    },
    // taken off the list again before anyone was told
    drop(id) {
      const kept = items.filter((x) => x.id !== id);
      const dropped = items.length - kept.length;
      items = kept;
      if (dropped) { save(items); arm(); }
      return dropped;
    },
    flush,
    find: (id) => items.find((x) => x.id === id),
    // anything left over from when the app was closed
    resume() { items = load(); arm(); },
    reset() { clearTimeout(timer); items = []; since = 0; },
  };
}
