<!--
  Barème et mode de pronostic d'un tournoi (interne ou importé). L'API vérifie les valeurs
  (validateRules) et recalcule les points déjà gagnés avec le nouveau barème.
-->
<script lang="ts">
  import { page } from '$app/state';
  import { doc, onSnapshot } from 'firebase/firestore';
  import { api, fieldError } from '#lib/api.ts';
  import AdminOnly from '#lib/components/AdminOnly.svelte';
  import AdminTournamentNav from '#lib/components/AdminTournamentNav.svelte';
  import PredictionModeForm from '#lib/components/PredictionModeForm.svelte';
  import { db } from '#lib/firebase.ts';
  import type { Scoring, Tournament } from '#lib/types.ts';

  // Même barème par défaut que l'API (backend/src/predictions/rules.ts).
  const DEFAULT: Scoring = {
    winnerPoints: 10,
    exactScoreBonus: 5,
    bracketPoints: 10,
    roundGrowth: 2,
  };

  const id = $derived(page.params.id!);
  let tournament = $state<Tournament | null>(null);
  let form = $state<Scoring | null>(null);
  let error = $state<unknown>(null);
  let message = $state('');
  let busy = $state(false);

  $effect(() =>
    onSnapshot(doc(db, 'tournaments', id), (s) => {
      tournament = s.exists() ? ({ id: s.id, ...s.data() } as Tournament) : null;
      // Le formulaire part du barème enregistré, une seule fois (sans écraser une saisie).
      form ??= { ...DEFAULT, ...(tournament?.scoring ?? {}) };
    }),
  );

  async function save(event: SubmitEvent) {
    event.preventDefault();
    busy = true;
    error = null;
    message = '';
    try {
      await api(`/tournaments/${id}/predictions/scoring`, { method: 'PUT', body: form });
      message = 'Barème enregistré : les points déjà gagnés ont été recalculés.';
    } catch (e) {
      error = e;
    } finally {
      busy = false;
    }
  }

  // Aperçu sur un arbre de 8 : la valeur d'un pronostic est multipliée à chaque tour.
  const preview = $derived(
    form
      ? ['Quarts', 'Demies', 'Finale'].map((round, i) => {
          const factor = Number(form!.roundGrowth) ** i;
          return {
            round,
            winner: Math.round(Number(form!.winnerPoints) * factor),
            exact: Math.round(
              (Number(form!.winnerPoints) + Number(form!.exactScoreBonus)) * factor,
            ),
          };
        })
      : [],
  );

  const fields = [
    {
      key: 'winnerPoints',
      label: 'Points pour le bon vainqueur',
      hint: 'Au premier tour. Entier de 0 à 1000.',
      step: '1',
    },
    {
      key: 'exactScoreBonus',
      label: 'Bonus pour le score exact',
      hint: 'Ajouté au vainqueur si le score est juste (duels). Entier de 0 à 1000.',
      step: '1',
    },
    {
      key: 'bracketPoints',
      label: 'Points par bon vainqueur, arbre complet',
      hint: 'Au premier tour, pour chaque match de l’arbre. Entier de 0 à 1000.',
      step: '1',
    },
    {
      key: 'roundGrowth',
      label: 'Multiplicateur à chaque tour',
      hint: "Élimination simple ou double uniquement. 1 = mêmes points à chaque tour, 2 = double à chaque tour (jusqu'à 4).",
      step: '0.5',
    },
  ] as const;
</script>

<svelte:head>
  <title>Pronostics – {tournament?.name ?? 'Tournoi'} – NOSTRA</title>
</svelte:head>

<AdminOnly>
  {#if !tournament || !form}
    <p role="status">Chargement…</p>
  {:else}
    <AdminTournamentNav {tournament} title="Pronostics" />

    <form class="card" onsubmit={save} novalidate>
      <h2>Barème</h2>
      {#each fields as field (field.key)}
        {@const err = fieldError(error, field.key)}
        <div class="field">
          <label for={field.key}>{field.label}</label>
          <p id="{field.key}-hint" class="hint">{field.hint}</p>
          <input
            id={field.key}
            class="short"
            type="number"
            min={field.key === 'roundGrowth' ? 1 : 0}
            max={field.key === 'roundGrowth' ? 4 : 1000}
            step={field.step}
            bind:value={form[field.key]}
            aria-invalid={err ? 'true' : undefined}
            aria-describedby="{field.key}-hint{err ? ` ${field.key}-error` : ''}"
          />
          {#if err}<p id="{field.key}-error" class="error">{err}</p>{/if}
        </div>
      {/each}

      <table class="preview">
        <caption>Aperçu sur un arbre à 8 participants</caption>
        <thead>
          <tr>
            <th scope="col">Tour</th>
            <th scope="col">Bon vainqueur</th>
            <th scope="col">Avec score exact</th>
          </tr>
        </thead>
        <tbody>
          {#each preview as row (row.round)}
            <tr>
              <th scope="row">{row.round}</th>
              <td class="mono">{row.winner} points</td>
              <td class="mono">{row.exact} points</td>
            </tr>
          {/each}
        </tbody>
      </table>

      <p><button type="submit" disabled={busy}>Enregistrer le barème</button></p>
      <p role="status">{message}</p>
      {#if error && !Object.keys(DEFAULT).some((k) => fieldError(error, k))}
        <p class="error" role="alert">{(error as Error).message}</p>
      {/if}
    </form>

    <PredictionModeForm {tournament} />
  {/if}
</AdminOnly>

<style>
  .preview {
    margin-block: var(--space-6) var(--space-4);
  }
</style>
