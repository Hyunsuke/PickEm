<!--
  Arbre complet : un vainqueur pour chaque match d'une phase à élimination, avant son début.
  Chaque choix remplit le tour suivant. De vrais boutons radio, tour par tour : tout se fait au
  clavier. Après le verrouillage, la section montre l'arbre choisi et ses résultats.
-->
<script lang="ts">
  import { collection, onSnapshot, query, where } from 'firebase/firestore';
  import { api } from '#lib/api.ts';
  import { db } from '#lib/firebase.ts';
  import { bracketOpen, modeOf, stepsByRound, walkBracket } from '#lib/fullBracket.ts';
  import { session } from '#lib/session.svelte.ts';
  import type { Match, Phase, Tournament } from '#lib/types.ts';

  let {
    tournament,
    phases,
    matches,
    nameOf,
  }: {
    tournament: Tournament;
    phases: Phase[];
    matches: Match[];
    nameOf: (id: string | null) => string;
  } = $props();

  const bracketPhases = $derived(phases.filter((p) => modeOf(tournament, p) !== 'match'));

  // Mes arbres enregistrés, par phase, et la saisie en cours.
  let saved = $state<Record<string, Record<string, string>>>({});
  let drafts = $state<Record<string, Record<string, string>>>({});
  let messages = $state<Record<string, string>>({});
  let errors = $state<Record<string, string>>({});
  let busy = $state(false);
  // Le serveur fait foi : ici, l'heure ne sert qu'à l'affichage.
  let now = $state(Date.now());
  $effect(() => {
    const timer = setInterval(() => (now = Date.now()), 30_000);
    return () => clearInterval(timer);
  });

  $effect(() => {
    const uid = session.user?.uid;
    if (!uid) {
      saved = {};
      return;
    }
    return onSnapshot(
      query(
        collection(db, 'predictions'),
        where('tournamentId', '==', tournament.id),
        where('userId', '==', uid),
        where('kind', '==', 'bracket'),
      ),
      (snap) => {
        saved = Object.fromEntries(snap.docs.map((d) => [d.data().phaseId, d.data().picks]));
      },
    );
  });

  const picksOf = (phaseId: string) => ({ ...saved[phaseId], ...drafts[phaseId] });

  function choose(phaseId: string, matchId: string, winnerId: string) {
    drafts[phaseId] = { ...drafts[phaseId], [matchId]: winnerId };
    messages[phaseId] = '';
  }

  async function submit(event: SubmitEvent, phase: Phase) {
    event.preventDefault();
    busy = true;
    errors[phase.id] = '';
    messages[phase.id] = '';
    try {
      await api(`/tournaments/${tournament.id}/predictions/brackets/${phase.id}`, {
        method: 'PUT',
        body: { picks: picksOf(phase.id) },
      });
      drafts[phase.id] = {};
      messages[phase.id] = 'Arbre enregistré. Vous pouvez le modifier jusqu’au premier match.';
    } catch (e) {
      errors[phase.id] = (e as Error).message;
    } finally {
      busy = false;
    }
  }

  /** Résultat d'un choix, en toutes lettres. */
  function outcome(match: Match, winnerId: string) {
    if (match.status !== 'finished') return 'en attente';
    if (match.forfeit || match.winnerId === null) return 'match annulé, sans effet';
    return match.winnerId === winnerId
      ? '✓ juste'
      : `✗ faux, vainqueur : ${nameOf(match.winnerId)}`;
  }
</script>

{#if bracketPhases.length}
  <section class="card" id="arbre-complet" aria-labelledby="full-bracket-title">
    <h2 id="full-bracket-title">Arbre complet</h2>
    <p class="hint">
      Choisissez tous les vainqueurs avant le premier match de la phase : chaque bon vainqueur
      rapporte des points, de plus en plus à chaque tour.
    </p>
    {#each bracketPhases as phase (phase.id)}
      {@const own = matches.filter((m) => m.phaseId === phase.id)}
      {@const steps = walkBracket(own, picksOf(phase.id))}
      {@const missing = steps.filter((s) => s.winnerId === undefined).length}
      {#if bracketPhases.length > 1}<h3>{phase.name}</h3>{/if}

      {#if bracketOpen(own, now)}
        {#if !session.user}
          <p><a href="/connexion">Connectez-vous</a> pour remplir votre arbre.</p>
        {:else}
          <form onsubmit={(e) => submit(e, phase)} novalidate>
            <div class="rounds">
              {#each stepsByRound(steps) as round (round.name)}
                {@const shown = round.steps.filter((s) => s.toPick || s.winnerId === undefined)}
                {#if shown.length}
                  <fieldset class="round">
                    <legend>{round.name}</legend>
                    {#each shown as step, index (step.match.id)}
                      {#if step.toPick}
                        <div
                          class="duel"
                          role="radiogroup"
                          aria-label="{round.name}, match {index + 1} : {step.slots
                            .map((id) => nameOf(id ?? null))
                            .join(' contre ')}"
                        >
                          {#each step.slots as id (id)}
                            <label class="choice pick">
                              <input
                                type="radio"
                                name="bracket-{step.match.id}"
                                value={id}
                                checked={step.winnerId === id}
                                onchange={() => choose(phase.id, step.match.id, id!)}
                              />
                              <span>{nameOf(id!)}</span>
                            </label>
                          {/each}
                        </div>
                      {:else}
                        <p class="muted waiting">Dépend de vos choix précédents</p>
                      {/if}
                    {/each}
                  </fieldset>
                {/if}
              {/each}
            </div>
            <p>
              {missing === 0
                ? 'Arbre rempli.'
                : `Encore ${missing} match${missing > 1 ? 's' : ''} à choisir.`}
            </p>
            <button type="submit" disabled={busy || missing > 0}>
              {saved[phase.id] ? 'Modifier mon arbre' : 'Enregistrer mon arbre'}
            </button>
            <p role="status">{messages[phase.id]}</p>
            {#if errors[phase.id]}<p class="error" role="alert">{errors[phase.id]}</p>{/if}
          </form>
        {/if}
      {:else if saved[phase.id]}
        <details>
          <summary>Mon arbre (verrouillé)</summary>
          {#each stepsByRound(walkBracket(own, saved[phase.id]!)) as round (round.name)}
            {@const mine = round.steps.filter((s) => s.toPick && s.winnerId)}
            {#if mine.length}
              <p class="label">{round.name}</p>
              <ul>
                {#each mine as step (step.match.id)}
                  <li>
                    {step.slots.map((id) => nameOf(id ?? null)).join(' contre ')} : vous avez choisi
                    <strong>{nameOf(step.winnerId!)}</strong>
                    <span class="mono">({outcome(step.match, step.winnerId!)})</span>
                  </li>
                {/each}
              </ul>
            {/if}
          {/each}
        </details>
      {:else}
        <p>
          {own.some((m) => !m.bye && m.status !== 'upcoming')
            ? 'La phase a commencé : son arbre ne se pronostique plus.'
            : 'L’arbre ouvrira dès que ses participants seront connus.'}
        </p>
      {/if}
    {/each}
  </section>
{/if}

<style>
  .rounds {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(18rem, 100%), 1fr));
    gap: var(--space-4);
    align-items: start;
  }
  .round {
    min-width: 0;
    background: var(--color-bg);
  }
  .duel {
    margin-bottom: var(--space-4);
  }
  .pick {
    min-height: 44px;
    margin: 0;
    padding: var(--space-2) var(--space-3);
    border: var(--border) solid var(--color-line-strong);
    background: var(--color-surface);
    overflow-wrap: anywhere;
    cursor: pointer;
  }
  .pick + .pick {
    border-top: 0;
  }
  .pick:has(input:checked) {
    box-shadow: inset 6px 0 0 var(--color-accent);
  }
  .waiting {
    padding: var(--space-3);
    border: var(--border) dashed var(--color-line);
  }
</style>
