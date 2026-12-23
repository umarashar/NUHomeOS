// Talks to Firestore. `fs` is the Firestore module, passed in so tests can use their own.
export function firebaseStore(db, fs) {
  const plain = (snap) => {
    const d = { ...snap.data({ serverTimestamps: 'estimate' }) };
    for (const k of Object.keys(d)) if (d[k] && typeof d[k].toMillis === 'function') d[k] = d[k].toMillis();
    return d;
  };
  return {
    now: () => fs.serverTimestamp(),
    inc: (n) => fs.increment(n),
    newId: (col) => fs.doc(fs.collection(db, col)).id,
    watch(spec, cb, onError) {
      const opts = { includeMetadataChanges: true };
      if (spec.id) {
        return fs.onSnapshot(fs.doc(db, spec.col, spec.id), opts,
          (s) => cb(s.exists() ? { id: s.id, ...plain(s) } : null, s.metadata), onError);
      }
      const parts = [];
      if (spec.where) parts.push(fs.where(spec.where[0], '==', spec.where[1]));
      if (spec.order) parts.push(fs.orderBy(spec.order, 'desc'));
      if (spec.limit) parts.push(fs.limit(spec.limit));
      return fs.onSnapshot(fs.query(fs.collection(db, spec.col), ...parts), opts,
        (s) => cb(s.docs.map((d) => ({ id: d.id, ...plain(d) })), s.metadata), onError);
    },
    batch(ops) {
      const b = fs.writeBatch(db);
      for (const o of ops) {
        const ref = fs.doc(db, o.col, o.id);
        if (o.op === 'set') b.set(ref, o.data);
        else if (o.op === 'update') b.update(ref, o.data);
        else b.delete(ref);
      }
      return b.commit();
    },
    async all(col) {
      return (await fs.getDocs(fs.collection(db, col))).docs.map((d) => ({ id: d.id, ...plain(d) }));
    },
    async get(col, id) {
      const s = await fs.getDoc(fs.doc(db, col, id));
      return s.exists() ? { id: s.id, ...plain(s) } : null;
    },
  };
}
