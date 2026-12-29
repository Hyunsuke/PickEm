<!-- Mode de pronostic : pour tout le tournoi, puis pour chaque phase à élimination (admin). -->
<script lang="ts">
  import { collection, onSnapshot } from 'firebase/firestore';
  import { api, fieldError } from '#lib/api.ts';
  import { isElimination } from '#lib/bracket.ts';
  import { db } from '#lib/firebase.ts';
  import { MODE_LABELS, type PredictionMode } from '#lib/fullBracket.ts';
  import type { Phase, Tournament } from '#lib/types.ts';

  let { tournament }: { tournament: Tournament } = $props();

  let phases = $state<Phase[]>([]);
  $effect(() =>
    onSnapshot(collection(db, 'tournaments', tournament.id, 'phases'), (snap) => {
      phases = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }) as Phase)
        .filter(isElimination)
        .sort((a, b) => a.order - b.order);
    }),
  );

  // Saisie en cours ; vide = la valeur enregistrée.
  let mode = $state<PredictionMode | null>(null);
  let byPhase = $state<Record<string, PredictionMode | ''>>({});
  const savedMode = $derived(tournament.predictions?.mode ?? 'match');
  const phaseMode = (id: string) => byPhase[id] ?? tournament.predictions?.phases?.[id] ?? '';

  let error = $state<unknown>(null);
  let message = $state('');
  let busy = $state(false);
  const modes = Object.entries(MODE_LABELS) as [PredictionMode, string][];

  async function save(event: SubmitEvent) {
    event.preventDefault();
    busy = true;
    error = null;
    message = '';
    try {
      await api(`/tournaments/${tournament.id}/predictions/modes`, {
        method: 'PUT',
        body: {
          mode: mode ?? savedMode,
          phases: Object.fromEntries(
            phases.map((p) => [p.id, phaseMode(p.id)]).filter(([, value]) => value),
          ),
        },
      });
      message = 'Mode de pronostic enregistré.';
    } catch (e) {
      error = e;
    } finally {
      busy = false;
    }
  }
</script>

<section class="card" aria-labelledby="mode-title">
  <h2 id="mode-title">Mode de pronostic</h2>
  {#if tournament.readOnly}
    <p>Tournoi importé : match par match uniquement.</p>
  {:else if tournament.status !== 'upcoming'}
    <p>
      {MODE_LABELS[savedMode]}. Le tournoi est lancé : le mode ne change plus.
    </p>
  {:else}
    <form onsubmit={save} novalidate>
      <div class="field">
        <label for="mode">Pour tout le tournoi</label>
        <p id="mode-hint" class="hint">
          Les poules, rondes suisses et FFA restent match par match. À choisir avant le lancement.
        </p>
        <select
          id="mode"
          aria-describedby="mode-hint"
          value={mode ?? savedMode}
          onchange={(e) => (mode = e.currentTarget.value as PredictionMode)}
        >
          {#each modes as [value, label] (value)}<option {value}>{label}</option>{/each}
        </select>
      </div>
      {#if phases.length > 1 || tournament.predictions?.phases}
        {#each phases as phase (phase.id)}
          {@const err = fieldError(error, `phases.${phase.id}`)}
          <div class="field">
            <label for="mode-{phase.id}">Étape « {phase.name} »</label>
            <select
              id="mode-{phase.id}"
              value={phaseMode(phase.id)}
              onchange={(e) => (byPhase[phase.id] = e.currentTarget.value as PredictionMode | '')}
              aria-invalid={err ? 'true' : undefined}
              aria-describedby={err ? `mode-error-${phase.id}` : undefined}
            >
              <option value="">Comme le tournoi</option>
              {#each modes as [value, label] (value)}<option {value}>{label}</option>{/each}
            </select>
            {#if err}<p id="mode-error-{phase.id}" class="error">{err}</p>{/if}
          </div>
        {/each}
      {/if}
      <button type="submit" disabled={busy}>Enregistrer le mode</button>
      <p role="status">{message}</p>
      {#if error}<p class="error" role="alert">{(error as Error).message}</p>{/if}
    </form>
  {/if}
</section>
