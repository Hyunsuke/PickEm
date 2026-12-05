// Fausse base Firestore en mémoire pour les tests (aucune connexion, aucun identifiant).
// Couvre seulement ce que le code utilise : collection, doc, get, set (merge), update,
// where('champ', '==', valeur) et bulkWriter. À compléter si besoin.
//
// Utilisation :
//   const fake = createFakeFirestore();
//   vi.mock('../src/firebase.js', () => ({ db: fake.db, auth: { verifyIdToken } }));
//   fake.docs.get('tournaments/abc') → contenu du document

type Data = Record<string, unknown>;

export function createFakeFirestore() {
  const docs = new Map<string, Data>();
  let writeCount = 0;

  const docRef = (path: string) => ({
    path,
    id: path.split('/').at(-1),
    async get() {
      return { exists: docs.has(path), id: this.id, data: () => docs.get(path) };
    },
    async set(value: Data, options?: { merge?: boolean }) {
      writeCount++;
      docs.set(path, options?.merge ? { ...docs.get(path), ...value } : value);
    },
    async update(value: Data) {
      if (!docs.has(path)) throw new Error(`Document ${path} inexistant`);
      writeCount++;
      docs.set(path, { ...docs.get(path), ...value });
    },
    collection: (name: string) => collectionRef(`${path}/${name}`),
  });

  // Documents directement dans cette collection (pas dans les sous-collections).
  const childrenOf = (path: string) =>
    [...docs.keys()].filter(
      (key) => key.startsWith(`${path}/`) && !key.slice(path.length + 1).includes('/'),
    );

  const collectionRef = (path: string) => ({
    doc: (id: string) => docRef(`${path}/${id}`),
    where: (field: string, _op: '==', value: unknown) => ({
      async get() {
        const matching = childrenOf(path).filter((key) => docs.get(key)?.[field] === value);
        return {
          docs: matching.map((key) => ({ id: key.split('/').at(-1), data: () => docs.get(key)! })),
        };
      },
    }),
  });

  const db = {
    collection: (name: string) => collectionRef(name),
    bulkWriter: () => ({
      set: (ref: ReturnType<typeof docRef>, value: Data) => ref.set(value),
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
