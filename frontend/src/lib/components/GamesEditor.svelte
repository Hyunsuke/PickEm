<!--
  Saisie des manches d'un match : vainqueur, carte et statistiques de chaque participant
  (personnage joué, kills, buts, MVP…), selon les statistiques déclarées pour le jeu.
  Ces données alimentent les Pick'em. Facultatif : on peut n'envoyer que le score.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import type { GameStat, Match, PlayedGame } from '#lib/types.ts';

  let {
    match,
    stats,
    nameOf,
    games = $bindable([]),
  }: {
    match: Match;
    stats: GameStat[];
    nameOf: (id: string | null) => string;
    games: PlayedGame[];
  } = $props();

  const ids = $derived(match.slots.map((s) => s.participantId).filter((id): id is string => !!id));
  const prefix = $derived(`games-${match.id}`);

  // Valeurs saisies : manche → participant → clé → valeur (texte du champ).
  // Au départ, les manches reçues : corriger un score ne fait pas perdre les statistiques.
  const given = untrack(() => $state.snapshot(games));
  const byNumber = <T,>(value: (game: PlayedGame) => T) =>
    Object.fromEntries(given.map((game) => [game.number, value(game)]));
  let values = $state<Record<number, Record<string, Record<string, string>>>>(
    byNumber((game) => {
      const own: Record<string, Record<string, string>> = {};
      for (const { participantId, key, value } of game.stats) {
        const boolean = untrack(() => stats).some((s) => s.key === key && s.type === 'boolean');
        (own[participantId] ??= {})[key] = boolean ? 'true' : String(value);
      }
      return own;
    }),
  );
  let winners = $state<Record<number, string>>(byNumber((game) => game.winnerId ?? ''));
  let maps = $state<Record<number, string>>(byNumber((game) => game.map ?? ''));
  let count = $state(given.length);

  // Recalcule la liste envoyée à l'API à chaque modification.
  $effect(() => {
    games = Array.from({ length: count }, (_, i) => {
      const number = i + 1;
      return {
        number,
        winnerId: winners[number] || null,
        map: maps[number]?.trim() || null,
        stats: ids.flatMap((participantId) =>
          stats
            .map((stat) => {
              const raw = values[number]?.[participantId]?.[stat.key] ?? '';
              if (raw === '' || (stat.type === 'boolean' && raw === 'false')) return null;
              const value =
                stat.type === 'number' ? Number(raw) : stat.type === 'boolean' ? 1 : raw;
              return { participantId, key: stat.key, value };
            })
            .filter((s) => s !== null),
        ),
      };
    });
  });

  const read = (number: number, participantId: string, key: string) =>
    values[number]?.[participantId]?.[key] ?? '';
  function write(number: number, participantId: string, key: string, value: string) {
    const game = (values[number] ??= {});
    (game[participantId] ??= {})[key] = value;
  }
</script>

<details open={given.length > 0}>
  <summary>Détail des manches et statistiques (facultatif)</summary>
  <div class="actions">
    <button
      type="button"
      class="secondary"
      disabled={count >= (match.bestOf ?? 9)}
      onclick={() => count++}
    >
      Ajouter la manche {count + 1}
    </button>
    {#if count > 0}
      <button type="button" class="secondary" onclick={() => count--}
        >Retirer la manche {count}</button
      >
    {/if}
  </div>
  {#each Array.from({ length: count }, (_, i) => i + 1) as number (number)}
    <fieldset>
      <legend>Manche {number}</legend>
      <div class="row">
        <div class="field">
          <label for="{prefix}-{number}-winner">Vainqueur de la manche</label>
          <select id="{prefix}-{number}-winner" bind:value={winners[number]}>
            <option value="">— Non renseigné —</option>
            {#each ids as id (id)}<option value={id}>{nameOf(id)}</option>{/each}
          </select>
        </div>
        <div class="field">
          <label for="{prefix}-{number}-map">Carte / terrain</label>
          <input id="{prefix}-{number}-map" bind:value={maps[number]} />
        </div>
      </div>
      {#if stats.length}
        {#each ids as participantId (participantId)}
          <fieldset>
            <legend>{nameOf(participantId)}</legend>
            <div class="row">
              {#each stats as stat (stat.key)}
                {@const id = `${prefix}-${number}-${participantId}-${stat.key}`}
                <div class="field">
                  {#if stat.type === 'boolean'}
                    <label class="choice">
                      <input
                        type="checkbox"
                        checked={read(number, participantId, stat.key) === 'true'}
                        onchange={(e) =>
                          write(number, participantId, stat.key, String(e.currentTarget.checked))}
                      />
                      {stat.label}
                    </label>
                  {:else}
                    <label for={id}>{stat.label}</label>
                    {#if stat.type === 'choice'}
                      <select
                        {id}
                        bind:value={
                          () => read(number, participantId, stat.key),
                          (v) => write(number, participantId, stat.key, v)
                        }
                      >
                        <option value="">—</option>
                        {#each stat.choices as choice (choice)}<option>{choice}</option>{/each}
                      </select>
                    {:else}
                      <input
                        {id}
                        type="number"
                        min="0"
                        bind:value={
                          () => read(number, participantId, stat.key),
                          (v) => write(number, participantId, stat.key, String(v ?? ''))
                        }
                      />
                    {/if}
                  {/if}
                </div>
              {/each}
            </div>
          </fieldset>
        {/each}
      {/if}
    </fieldset>
  {/each}
</details>
