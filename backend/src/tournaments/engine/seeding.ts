// Seeding : ordre des têtes de série et placement dans un arbre.

/** Puissance de 2 immédiatement supérieure ou égale (taille de l'arbre). */
export function bracketSize(count: number) {
  let size = 1;
  while (size < count) size *= 2;
  return size;
}

/**
 * Ordre des seeds dans un arbre de `size` places, pour que les meilleurs se rencontrent
 * le plus tard possible. Pour 8 : [1, 8, 4, 5, 2, 7, 3, 6] → 1-8, 4-5, 2-7, 3-6.
 */
export function seedOrder(size: number): number[] {
  let order = [1];
  while (order.length < size) {
    const total = order.length * 2 + 1;
    order = order.flatMap((seed) => [seed, total - seed]);
  }
  return order;
}

/** Générateur pseudo-aléatoire reproductible (même graine = même tirage). */
function random(seedText: string) {
  let h = 1779033703 ^ seedText.length;
  for (let i = 0; i < seedText.length; i++) {
    h = Math.imul(h ^ seedText.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

/**
 * Attribue les seeds 1..n.
 * - 'manual' : par seed saisi (les participants sans seed passent après, par ordre d'inscription).
 * - 'auto' : tirage au sort reproductible à partir de `drawKey` (id de l'étape).
 */
export function assignSeeds<T extends { id: string; seed: number | null }>(
  participants: T[],
  mode: 'auto' | 'manual',
  drawKey: string,
): { id: string; seed: number }[] {
  let ordered: T[];
  if (mode === 'manual') {
    ordered = participants
      .map((participant, index) => ({ participant, index }))
      .sort(
        (a, b) =>
          (a.participant.seed ?? Infinity) - (b.participant.seed ?? Infinity) || a.index - b.index,
      )
      .map(({ participant }) => participant);
  } else {
    const next = random(drawKey);
    ordered = [...participants].sort((a, b) => a.id.localeCompare(b.id));
    for (let i = ordered.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      [ordered[i], ordered[j]] = [ordered[j]!, ordered[i]!];
    }
  }
  return ordered.map((participant, index) => ({ id: participant.id, seed: index + 1 }));
}
