// Mes groupes privés, en temps réel. Utilisation dans un composant :
//   const myGroups = new MyGroups();
//   $effect(() => myGroups.watch(session.user?.uid));
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from './firebase';
import type { Group } from './groups';

export class MyGroups {
  list = $state<Group[]>([]);
  loaded = $state(false);

  /** Démarre l'écoute ; renvoie la fonction qui l'arrête (à retourner depuis $effect). */
  watch(uid: string | undefined) {
    this.loaded = false;
    this.list = [];
    if (!uid) return;
    return onSnapshot(
      // Les règles Firestore n'autorisent que les groupes dont on est membre.
      query(collection(db, 'groups'), where('memberIds', 'array-contains', uid)),
      (snap) => {
        this.list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as Group)
          .sort((a, b) => a.name.localeCompare(b.name));
        this.loaded = true;
      },
    );
  }
}
