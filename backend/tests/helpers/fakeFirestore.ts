// Fausse base Firestore en mémoire pour les tests (aucune connexion, aucun identifiant).
// Couvre ce que le code utilise : collection, doc, add, get, set (merge), update, delete,
// where('champ', '==' | 'in' | '!=' | '>=' | '<=' | 'array-contains', valeur) chaînables, orderBy, limit, batch,
// runTransaction et bulkWriter. À compléter si besoin.
//
// Utilisation :
//   const fake = createFakeFirestore();
//   vi.mock('../src/firebase.js', () => ({ db: fake.db, auth: { verifyIdToken } }));
//   fake.docs.get('tournaments/abc') → contenu du document

type Data = Record<string, unknown>;
type Filter = {
  field: string;
  op: '==' | 'in' | '!=' | '>=' | '<=' | 'array-contains';
  value: unknown;
};

export function createFakeFirestore() {
  const docs = new Map<string, Data>();
  let writeCount = 0;
  let autoId = 0;

  // Les données sont copiées à l'écriture et à la lecture, comme une vraie base.
  const copy = <T>(value: T): T => structuredClone(value);

  const snapshot = (path: string) => ({
    exists: docs.has(path),
    id: path.split('/').at(-1)!,
    ref: docRef(path),
    data: () => (docs.has(path) ? copy(docs.get(path)!) : undefined),
  });

  const docRef = (path: string) => ({
    path,
    id: path.split('/').at(-1)!,
    async get() {
      return snapshot(path);
    },
    async set(value: Data, options?: { merge?: boolean }) {
      writeCount++;
      docs.set(path, copy(options?.merge ? { ...docs.get(path), ...value } : value));
    },
    async update(value: Data) {
      if (!docs.has(path)) throw new Error(`Document ${path} inexistant`);
      writeCount++;
      docs.set(path, copy({ ...docs.get(path), ...value }));
    },
    async delete() {
      writeCount++;
      docs.delete(path);
    },
    collection: (name: string) => collectionRef(`${path}/${name}`),
  });

  // Documents directement dans cette collection (pas dans les sous-collections).
  const childrenOf = (path: string) =>
    [...docs.keys()].filter(
      (key) => key.startsWith(`${path}/`) && !key.slice(path.length + 1).includes('/'),
    );

  const query = (
    path: string,
    filters: Filter[] = [],
    order: { field: string; dir: 'asc' | 'desc' } | null = null,
    max: number | null = null,
  ) => ({
    where: (field: string, op: Filter['op'], value: unknown) =>
      query(path, [...filters, { field, op, value }], order, max),
    orderBy: (field: string, dir: 'asc' | 'desc' = 'asc') =>
      query(path, filters, { field, dir }, max),
    limit: (n: number) => query(path, filters, order, n),
    async get() {
      let keys = childrenOf(path).filter((key) =>
        filters.every(({ field, op, value }) => {
          const actual = docs.get(key)?.[field];
          if (op === 'in') return (value as unknown[]).includes(actual);
          if (op === 'array-contains') return Array.isArray(actual) && actual.includes(value);
          if (op === '!=') return actual !== value;
          if (op === '>=') return (actual as string) >= (value as string);
          if (op === '<=') return (actual as string) <= (value as string);
          return actual === value;
        }),
      );
      if (order) {
        keys.sort((a, b) => {
          const x = docs.get(a)?.[order.field] as never;
          const y = docs.get(b)?.[order.field] as never;
          const cmp = x < y ? -1 : x > y ? 1 : 0;
          return order.dir === 'asc' ? cmp : -cmp;
        });
      }
      if (max !== null) keys = keys.slice(0, max);
      const list = keys.map(snapshot);
      return { docs: list, empty: list.length === 0, size: list.length };
    },
  });

  const collectionRef = (path: string) => ({
    ...query(path),
    doc: (id?: string) => docRef(`${path}/${id ?? `auto${++autoId}`}`),
    async add(value: Data) {
      const ref = docRef(`${path}/auto${++autoId}`);
      await ref.set(value);
      return ref;
    },
  });

  type Ref = ReturnType<typeof docRef>;
  type Query = ReturnType<typeof query>;
  const writes = () => {
    const pending: (() => Promise<unknown>)[] = [];
    return {
      set(ref: Ref, value: Data, options?: { merge?: boolean }) {
        pending.push(() => ref.set(value, options));
        return this;
      },
      update(ref: Ref, value: Data) {
        pending.push(() => ref.update(value));
        return this;
      },
      delete(ref: Ref) {
        pending.push(() => ref.delete());
        return this;
      },
      async commit() {
        for (const write of pending.splice(0)) await write();
      },
    };
  };

  const db = {
    collection: (name: string) => collectionRef(name),
    doc: (path: string) => docRef(path),
    batch: () => writes(),
    async runTransaction<T>(fn: (tx: unknown) => Promise<T>) {
      const tx = {
        ...writes(),
        get: (target: Ref | Query) => target.get(),
      };
      const result = await fn(tx);
      await tx.commit();
      return result;
    },
    bulkWriter: () => ({
      set: (ref: Ref, value: Data) => ref.set(value),
      close: async () => {},
    }),
  };

  return {
    db,
    docs,
    /** Nombre total d'écritures depuis la création. */
    writeCount: () => writeCount,
  };
}
