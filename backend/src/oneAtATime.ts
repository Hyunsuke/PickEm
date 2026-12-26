// Exécute les tâches d'une même clé l'une après l'autre, jamais en même temps.
// Les tâches de clés différentes, elles, restent en parallèle.
// Limite : vaut pour un seul serveur (un seul processus Node), ce qui est le cas du projet.

const queues = new Map<string, Promise<unknown>>();

export function oneAtATime<T>(key: string, task: () => Promise<T>): Promise<T> {
  const previous = queues.get(key) ?? Promise.resolve();
  // On attend la tâche précédente, même si elle a échoué, avant de lancer la suivante.
  const current = previous.catch(() => {}).then(task);
  queues.set(key, current);
  // Une fois la file vide, on oublie la clé (pas de fuite de mémoire).
  current
    .finally(() => {
      if (queues.get(key) === current) queues.delete(key);
    })
    .catch(() => {});
  return current;
}
