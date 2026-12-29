<!-- Jeux et statistiques suivies (admin). -->
<script lang="ts">
  import { collection, onSnapshot } from 'firebase/firestore';
  import { api, fieldError } from '#lib/api.ts';
  import AdminOnly from '#lib/components/AdminOnly.svelte';
  import { db } from '#lib/firebase.ts';
  import type { Game } from '#lib/types.ts';

  interface StatForm {
    key: string;
    label: string;
    type: 'choice' | 'number' | 'boolean';
    choices: string;
  }

  const KINDS: Record<string, string> = {
    esport: 'Jeu vidéo',
    board: 'Jeu de plateau',
    sport: 'Sport (babyfoot…)',
    other: 'Autre',
  };

  let games = $state<Game[]>([]);
  $effect(() =>
    onSnapshot(collection(db, 'games'), (snap) => {
      games = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }) as Game)
        .sort((a, b) => a.name.localeCompare(b.name));
    }),
  );

  let editing = $state<string | null>(null);
  let name = $state('');
  let kind = $state<Game['kind']>('esport');
  let stats = $state<StatForm[]>([]);
  let error = $state<unknown>(null);
  let message = $state('');
  let busy = $state(false);

  function edit(game: Game | null) {
    editing = game?.id ?? null;
    name = game?.name ?? '';
    kind = game?.kind ?? 'esport';
    stats = (game?.stats ?? []).map((s) => ({ ...s, choices: s.choices.join('\n') }));
    error = null;
    message = '';
  }

  const addStat = () => (stats = [...stats, { key: '', label: '', type: 'number', choices: '' }]);
  const removeStat = (index: number) => (stats = stats.filter((_, i) => i !== index));

  async function save(event: SubmitEvent) {
    event.preventDefault();
    busy = true;
    error = null;
    try {
      const body = {
        name,
        kind,
        stats: stats.map((s) => ({
          key: s.key.trim(),
          label: s.label,
          type: s.type,
          choices:
            s.type === 'choice'
              ? s.choices
                  .split('\n')
                  .map((c) => c.trim())
                  .filter(Boolean)
              : [],
        })),
      };
      if (editing) await api(`/games/${editing}`, { method: 'PUT', body });
      else await api('/games', { method: 'POST', body });
      message = `« ${name} » enregistré.`;
      edit(null);
    } catch (e) {
      error = e;
    } finally {
      busy = false;
    }
  }

  async function remove(game: Game) {
    if (!confirm(`Supprimer le jeu « ${game.name} » ?`)) return;
    try {
      await api(`/games/${game.id}`, { method: 'DELETE' });
      message = `« ${game.name} » supprimé.`;
    } catch (e) {
      error = e;
    }
  }

  const err = (key: string) => fieldError(error, key);
</script>

<svelte:head>
  <title>Jeux – NOSTRA</title>
</svelte:head>

<h1>Jeux et statistiques</h1>

<AdminOnly>
  <section class="card" aria-labelledby="games-title">
    <h2 id="games-title">Jeux déclarés</h2>
    {#if games.length === 0}
      <p>Aucun jeu pour le moment.</p>
    {:else}
      <ul class="items">
        {#each games as game (game.id)}
          <li>
            <div>
              <strong>{game.name}</strong>
              <div class="tags">
                <span class="tag">{KINDS[game.kind] ?? game.kind}</span>
                <span class="muted">
                  {game.stats.map((s) => s.label).join(', ') || 'Aucune statistique'}</span
                >
              </div>
            </div>
            <div class="actions">
              <button type="button" class="secondary btn-sm" onclick={() => edit(game)}>
                Modifier<span class="visually-hidden"> {game.name}</span>
              </button>
              <button type="button" class="secondary btn-sm" onclick={() => remove(game)}>
                Supprimer<span class="visually-hidden"> {game.name}</span>
              </button>
            </div>
          </li>
        {/each}
      </ul>
    {/if}
    <p role="status">{message}</p>
  </section>

  <section class="card" aria-labelledby="game-form-title">
    <h2 id="game-form-title">{editing ? `Modifier « ${name} »` : 'Ajouter un jeu'}</h2>
    <form onsubmit={save} novalidate>
      <div class="row">
        <div class="field">
          <label for="game-name">Nom du jeu</label>
          <input
            id="game-name"
            bind:value={name}
            required
            aria-invalid={err('name') ? 'true' : undefined}
            aria-describedby={err('name') ? 'game-name-error' : undefined}
          />
          {#if err('name')}<p id="game-name-error" class="error">{err('name')}</p>{/if}
        </div>
        <div class="field">
          <label for="game-kind">Type</label>
          <select id="game-kind" bind:value={kind}>
            {#each Object.entries(KINDS) as [value, label] (value)}
              <option {value}>{label}</option>
            {/each}
          </select>
        </div>
      </div>

      <fieldset>
        <legend>Statistiques relevées à chaque manche</legend>
        <p class="hint">
          Elles alimentent les Pick’em : personnage joué (liste de choix), kills, buts (nombre), MVP
          (oui/non)…
        </p>
        {#if err('stats')}<p class="error">{err('stats')}</p>{/if}
        {#each stats as stat, i (i)}
          <div class="stat">
            <div class="row">
              <div class="field">
                <label for="stat-label-{i}">Libellé</label>
                <input
                  id="stat-label-{i}"
                  bind:value={stat.label}
                  aria-invalid={err(`stats.${i}.label`) ? 'true' : undefined}
                  aria-describedby={err(`stats.${i}.label`) ? `stat-label-${i}-error` : undefined}
                />
                {#if err(`stats.${i}.label`)}<p id="stat-label-{i}-error" class="error">
                    {err(`stats.${i}.label`)}
                  </p>{/if}
              </div>
              <div class="field">
                <label for="stat-key-{i}">Clé technique</label>
                <input
                  id="stat-key-{i}"
                  bind:value={stat.key}
                  placeholder="ex. kills"
                  aria-invalid={err(`stats.${i}.key`) ? 'true' : undefined}
                  aria-describedby={err(`stats.${i}.key`) ? `stat-key-${i}-error` : undefined}
                />
                {#if err(`stats.${i}.key`)}<p id="stat-key-{i}-error" class="error">
                    {err(`stats.${i}.key`)}
                  </p>{/if}
              </div>
              <div class="field">
                <label for="stat-type-{i}">Type</label>
                <select id="stat-type-{i}" bind:value={stat.type}>
                  <option value="number">Nombre</option>
                  <option value="choice">Liste de choix</option>
                  <option value="boolean">Oui / non</option>
                </select>
              </div>
            </div>
            {#if stat.type === 'choice'}
              <div class="field">
                <label for="stat-choices-{i}">Choix possibles (un par ligne)</label>
                <textarea
                  id="stat-choices-{i}"
                  rows="4"
                  bind:value={stat.choices}
                  aria-invalid={err(`stats.${i}.choices`) ? 'true' : undefined}
                  aria-describedby={err(`stats.${i}.choices`)
                    ? `stat-choices-${i}-error`
                    : undefined}></textarea>
                {#if err(`stats.${i}.choices`)}<p id="stat-choices-{i}-error" class="error">
                    {err(`stats.${i}.choices`)}
                  </p>{/if}
              </div>
            {/if}
            <button type="button" class="secondary" onclick={() => removeStat(i)}>
              Retirer cette statistique<span class="visually-hidden"> {stat.label}</span>
            </button>
          </div>
        {/each}
        <button type="button" class="secondary" onclick={addStat}>Ajouter une statistique</button>
      </fieldset>

      <div class="actions">
        <button type="submit" disabled={busy}>Enregistrer</button>
        {#if editing}<button type="button" class="secondary" onclick={() => edit(null)}
            >Annuler</button
          >{/if}
      </div>
      {#if error && !Object.keys((error as { fields?: object }).fields ?? {}).length}
        <p class="error" role="alert">{(error as Error).message}</p>
      {/if}
    </form>
  </section>
</AdminOnly>

<style>
  .stat {
    border-bottom: var(--border) solid var(--color-line);
    padding-bottom: var(--space-3);
    margin-bottom: var(--space-3);
  }
  .actions {
    margin-top: var(--space-4);
  }
</style>
