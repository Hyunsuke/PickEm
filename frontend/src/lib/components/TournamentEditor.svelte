<!--
  Formulaire de création / modification d'un tournoi interne et de ses étapes (admin).
  Les erreurs renvoyées par l'API sont affichées sous le champ concerné.
-->
<script lang="ts">
  import { goto } from '$app/navigation';
  import { collection, onSnapshot } from 'firebase/firestore';
  import { api, ApiError, fieldError } from '#lib/api.ts';
  import { db } from '#lib/firebase.ts';
  import {
    emptyPhase,
    phasesBody,
    tournamentBody,
    type PhaseForm,
    type TournamentForm,
  } from '#lib/tournamentForm.ts';
  import { FORMAT_LABELS, TIEBREAKER_LABELS, type Game, type Tiebreaker } from '#lib/types.ts';

  let {
    tournamentId = null,
    initial,
    initialPhases,
    phasesLocked = false,
  }: {
    tournamentId?: string | null;
    initial: TournamentForm;
    initialPhases: PhaseForm[];
    phasesLocked?: boolean;
  } = $props();

  // svelte-ignore state_referenced_locally
  let form = $state<TournamentForm>(structuredClone(initial));
  // svelte-ignore state_referenced_locally
  let phases = $state<PhaseForm[]>(
    structuredClone(initialPhases.length ? initialPhases : [emptyPhase(0)]),
  );
  let games = $state<Game[]>([]);
  let configError = $state<unknown>(null);
  let phaseError = $state<unknown>(null);
  let message = $state('');
  let busy = $state(false);

  $effect(() =>
    onSnapshot(collection(db, 'games'), (snap) => {
      games = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Game);
    }),
  );

  const err = (key: string) => fieldError(configError, key);
  const perr = (key: string) => fieldError(phaseError, key);
  const describedBy = (id: string, error: string, hint = false) =>
    [hint ? `${id}-hint` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined;

  const addField = () =>
    (form.customFields = [
      ...form.customFields,
      { key: '', label: '', type: 'text', required: false, choices: '' },
    ]);
  const addPhase = () => (phases = [...phases, emptyPhase(phases.length)]);
  const removePhase = (index: number) => (phases = phases.filter((_, i) => i !== index));
  const moveTiebreaker = (phase: PhaseForm, index: number, delta: number) => {
    const list = [...phase.tiebreakers];
    const [item] = list.splice(index, 1);
    list.splice(index + delta, 0, item!);
    phase.tiebreakers = list;
  };
  const toggleTiebreaker = (phase: PhaseForm, tiebreaker: Tiebreaker, on: boolean) => {
    phase.tiebreakers = on
      ? [...phase.tiebreakers, tiebreaker]
      : phase.tiebreakers.filter((t) => t !== tiebreaker);
  };

  async function save(event: SubmitEvent) {
    event.preventDefault();
    busy = true;
    configError = null;
    phaseError = null;
    message = '';
    let id = tournamentId;
    try {
      const body = tournamentBody(form);
      if (id) await api(`/tournaments/${id}`, { method: 'PUT', body });
      else id = (await api<{ id: string }>('/tournaments', { method: 'POST', body })).id;
    } catch (e) {
      configError = e;
      busy = false;
      message = '';
      return;
    }
    try {
      if (!phasesLocked)
        await api(`/tournaments/${id}/phases`, { method: 'PUT', body: phasesBody(phases) });
      message = 'Tournoi enregistré.';
      if (!tournamentId) await goto(`/admin/tournois/${id}`);
    } catch (e) {
      phaseError = e;
      if (!tournamentId) await goto(`/admin/tournois/${id}`);
    } finally {
      busy = false;
    }
  }

  const globalError = $derived.by(() => {
    for (const e of [configError, phaseError]) {
      if (e instanceof ApiError)
        return Object.keys(e.fields).length ? 'Corrigez les champs signalés.' : e.message;
      if (e instanceof Error) return e.message;
    }
    return '';
  });
</script>

<form onsubmit={save} novalidate>
  <section class="card" aria-labelledby="general-title">
    <h2 id="general-title">Informations</h2>
    <div class="row">
      <div class="field">
        <label for="t-name">Nom du tournoi</label>
        <input
          id="t-name"
          bind:value={form.name}
          required
          aria-invalid={err('name') ? 'true' : undefined}
          aria-describedby={describedBy('t-name', err('name'))}
        />
        {#if err('name')}<p id="t-name-error" class="error">{err('name')}</p>{/if}
      </div>
      <div class="field">
        <label for="t-game">Jeu</label>
        <select
          id="t-game"
          bind:value={form.gameId}
          required
          aria-invalid={err('gameId') ? 'true' : undefined}
          aria-describedby={describedBy('t-game', err('gameId'), true)}
        >
          <option value="">— Choisir —</option>
          {#each games as game (game.id)}<option value={game.id}>{game.name}</option>{/each}
        </select>
        <p id="t-game-hint" class="hint">
          Absent de la liste ? <a href="/admin/jeux">Déclarer un jeu</a>.
        </p>
        {#if err('gameId')}<p id="t-game-error" class="error">{err('gameId')}</p>{/if}
      </div>
    </div>
    <div class="row">
      <div class="field">
        <label for="t-start">Début</label>
        <input
          id="t-start"
          type="datetime-local"
          bind:value={form.startAt}
          required
          aria-invalid={err('startAt') ? 'true' : undefined}
          aria-describedby={describedBy('t-start', err('startAt'))}
        />
        {#if err('startAt')}<p id="t-start-error" class="error">{err('startAt')}</p>{/if}
      </div>
      <div class="field">
        <label for="t-end">Fin (facultatif)</label>
        <input
          id="t-end"
          type="datetime-local"
          bind:value={form.endAt}
          aria-invalid={err('endAt') ? 'true' : undefined}
          aria-describedby={describedBy('t-end', err('endAt'))}
        />
        {#if err('endAt')}<p id="t-end-error" class="error">{err('endAt')}</p>{/if}
      </div>
    </div>
    <div class="row">
      <div class="field">
        <label for="t-location">Lieu</label>
        <select id="t-location" bind:value={form.locationMode}>
          <option value="online">En ligne</option>
          <option value="onsite">En présentiel</option>
          <option value="hybrid">Mixte</option>
        </select>
      </div>
      {#if form.locationMode !== 'online'}
        <div class="field">
          <label for="t-address">Adresse</label>
          <input
            id="t-address"
            bind:value={form.address}
            aria-invalid={err('location.address') ? 'true' : undefined}
            aria-describedby={describedBy('t-address', err('location.address'))}
          />
          {#if err('location.address')}<p id="t-address-error" class="error">
              {err('location.address')}
            </p>{/if}
        </div>
      {/if}
      <div class="field">
        <label for="t-visibility">Visibilité</label>
        <select id="t-visibility" bind:value={form.visibility} aria-describedby="t-visibility-hint">
          <option value="public">Publique</option>
          <option value="invite">Sur invitation</option>
        </select>
        <p id="t-visibility-hint" class="hint">
          Sur invitation : non listé, inscription avec un code.
        </p>
      </div>
    </div>
    <div class="field">
      <label for="t-description">Description</label>
      <textarea id="t-description" rows="3" bind:value={form.description}></textarea>
    </div>
    <div class="field">
      <label for="t-rules">Règlement</label>
      <textarea id="t-rules" rows="5" bind:value={form.rules}></textarea>
    </div>
    <label class="choice"
      ><input type="checkbox" bind:checked={form.isTemplate} /> C’est un modèle (pour les tournois récurrents,
      pas publié)</label
    >
  </section>

  <section class="card" aria-labelledby="participants-title">
    <h2 id="participants-title">Participants et inscriptions</h2>
    <div class="row">
      <div class="field">
        <label for="t-type">Participants</label>
        <select id="t-type" bind:value={form.participantType} disabled={phasesLocked}>
          <option value="solo">Solo</option>
          <option value="team">Équipes</option>
        </select>
      </div>
      {#if form.participantType === 'team'}
        <div class="field">
          <label for="t-team-min">Titulaires (minimum)</label>
          <input
            id="t-team-min"
            type="number"
            min="1"
            bind:value={form.teamMin}
            disabled={phasesLocked}
            aria-invalid={err('teamSize.min') || err('teamSize') ? 'true' : undefined}
            aria-describedby={describedBy('t-team-min', err('teamSize.min') || err('teamSize'))}
          />
          {#if err('teamSize.min') || err('teamSize')}<p id="t-team-min-error" class="error">
              {err('teamSize.min') || err('teamSize')}
            </p>{/if}
        </div>
        <div class="field">
          <label for="t-team-max">Membres au maximum (titulaires + remplaçants)</label>
          <input
            id="t-team-max"
            type="number"
            min="1"
            bind:value={form.teamMax}
            disabled={phasesLocked}
            aria-invalid={err('teamSize.max') ? 'true' : undefined}
            aria-describedby={describedBy('t-team-max', err('teamSize.max'))}
          />
          {#if err('teamSize.max')}<p id="t-team-max-error" class="error">
              {err('teamSize.max')}
            </p>{/if}
        </div>
      {/if}
    </div>
    <div class="row">
      <div class="field">
        <label for="t-reg-mode">Inscriptions</label>
        <select id="t-reg-mode" bind:value={form.registrationMode}>
          <option value="open">Ouvertes</option>
          <option value="approval">Sur validation de l’admin</option>
        </select>
      </div>
      <div class="field">
        <label for="t-max">Nombre de places</label>
        <input
          id="t-max"
          type="number"
          min="2"
          bind:value={form.maxParticipants}
          aria-invalid={err('registration.maxParticipants') ? 'true' : undefined}
          aria-describedby={describedBy('t-max', err('registration.maxParticipants'), true)}
        />
        <p id="t-max-hint" class="hint">Au-delà : liste d’attente.</p>
        {#if err('registration.maxParticipants')}<p id="t-max-error" class="error">
            {err('registration.maxParticipants')}
          </p>{/if}
      </div>
      <div class="field">
        <label for="t-reg-close">Fin des inscriptions (facultatif)</label>
        <input id="t-reg-close" type="datetime-local" bind:value={form.registrationClosesAt} />
      </div>
    </div>

    <label class="choice"
      ><input type="checkbox" bind:checked={form.checkIn} /> Check-in obligatoire avant le début</label
    >
    {#if form.checkIn}
      <div class="row">
        <div class="field">
          <label for="t-ci-open">Ouverture du check-in</label>
          <input
            id="t-ci-open"
            type="datetime-local"
            bind:value={form.checkInOpensAt}
            aria-invalid={err('checkIn.opensAt') ? 'true' : undefined}
            aria-describedby={describedBy('t-ci-open', err('checkIn.opensAt'))}
          />
          {#if err('checkIn.opensAt')}<p id="t-ci-open-error" class="error">
              {err('checkIn.opensAt')}
            </p>{/if}
        </div>
        <div class="field">
          <label for="t-ci-close">Fermeture du check-in</label>
          <input
            id="t-ci-close"
            type="datetime-local"
            bind:value={form.checkInClosesAt}
            aria-invalid={err('checkIn.closesAt') ? 'true' : undefined}
            aria-describedby={describedBy('t-ci-close', err('checkIn.closesAt'))}
          />
          {#if err('checkIn.closesAt')}<p id="t-ci-close-error" class="error">
              {err('checkIn.closesAt')}
            </p>{/if}
        </div>
      </div>
    {/if}

    <fieldset>
      <legend>Champs demandés à l’inscription</legend>
      <p class="hint">Ex. pseudo en jeu, rang, plateforme.</p>
      {#each form.customFields as field, i (i)}
        <div class="row">
          <div class="field">
            <label for="cf-label-{i}">Libellé</label>
            <input
              id="cf-label-{i}"
              bind:value={field.label}
              aria-invalid={err(`customFields.${i}.label`) ? 'true' : undefined}
            />
          </div>
          <div class="field">
            <label for="cf-key-{i}">Clé technique</label>
            <input
              id="cf-key-{i}"
              bind:value={field.key}
              placeholder="ex. rang"
              aria-invalid={err(`customFields.${i}.key`) ? 'true' : undefined}
              aria-describedby={describedBy(`cf-key-${i}`, err(`customFields.${i}.key`))}
            />
            {#if err(`customFields.${i}.key`)}<p id="cf-key-{i}-error" class="error">
                {err(`customFields.${i}.key`)}
              </p>{/if}
          </div>
          <div class="field">
            <label for="cf-type-{i}">Type</label>
            <select id="cf-type-{i}" bind:value={field.type}>
              <option value="text">Texte</option>
              <option value="number">Nombre</option>
              <option value="choice">Liste de choix</option>
            </select>
          </div>
        </div>
        {#if field.type === 'choice'}
          <div class="field">
            <label for="cf-choices-{i}">Choix (un par ligne)</label>
            <textarea
              id="cf-choices-{i}"
              rows="3"
              bind:value={field.choices}
              aria-invalid={err(`customFields.${i}.choices`) ? 'true' : undefined}
              aria-describedby={describedBy(`cf-choices-${i}`, err(`customFields.${i}.choices`))}
            ></textarea>
            {#if err(`customFields.${i}.choices`)}<p id="cf-choices-{i}-error" class="error">
                {err(`customFields.${i}.choices`)}
              </p>{/if}
          </div>
        {/if}
        <div class="actions">
          <label class="choice"
            ><input type="checkbox" bind:checked={field.required} /> Obligatoire</label
          >
          <button
            type="button"
            class="secondary"
            onclick={() => (form.customFields = form.customFields.filter((_, j) => j !== i))}
          >
            Retirer ce champ<span class="visually-hidden"> {field.label}</span>
          </button>
        </div>
      {/each}
      <button type="button" class="secondary" onclick={addField}>Ajouter un champ</button>
    </fieldset>
  </section>

  <section class="card" aria-labelledby="phases-title">
    <h2 id="phases-title">Étapes</h2>
    {#if phasesLocked}
      <p class="notice">Tournoi lancé : les étapes ne peuvent plus être modifiées.</p>
    {/if}
    {#if perr('_')}<p class="error">{perr('_')}</p>{/if}
    {#each phases as phase, i (i)}
      <fieldset class="phase" disabled={phasesLocked}>
        <legend>Étape {i + 1} : {phase.name}</legend>
        <div class="row">
          <div class="field">
            <label for="p-name-{i}">Nom</label>
            <input
              id="p-name-{i}"
              bind:value={phase.name}
              aria-invalid={perr(`${i}.name`) ? 'true' : undefined}
              aria-describedby={describedBy(`p-name-${i}`, perr(`${i}.name`))}
            />
            {#if perr(`${i}.name`)}<p id="p-name-{i}-error" class="error">
                {perr(`${i}.name`)}
              </p>{/if}
          </div>
          <div class="field">
            <label for="p-format-{i}">Format</label>
            <select id="p-format-{i}" bind:value={phase.format}>
              {#each ['single_elimination', 'double_elimination', 'round_robin', 'swiss', 'ffa'] as format (format)}
                <option value={format}>{FORMAT_LABELS[format]}</option>
              {/each}
            </select>
          </div>
          <div class="field">
            <label for="p-seeding-{i}">Seeding</label>
            <select
              id="p-seeding-{i}"
              bind:value={phase.seeding}
              aria-describedby="p-seeding-{i}-hint"
            >
              <option value="auto">Automatique (tirage au sort)</option>
              <option value="manual">Manuel (seeds saisis)</option>
            </select>
            <p id="p-seeding-{i}-hint" class="hint">
              Les seeds manuels se saisissent dans « Participants ».
            </p>
          </div>
        </div>

        {#if phase.format !== 'ffa'}
          <div class="row">
            <div class="field">
              <label for="p-bo-{i}">Nombre de manches (BO)</label>
              <select id="p-bo-{i}" bind:value={phase.bestOf}>
                {#each [1, 3, 5, 7] as bo (bo)}<option value={bo}>BO{bo}</option>{/each}
              </select>
            </div>
            <div class="field">
              <label for="p-bor-{i}">BO particulier par tour (facultatif)</label>
              <input
                id="p-bor-{i}"
                bind:value={phase.bestOfByRound}
                placeholder="ex. 3:5"
                aria-invalid={perr(`${i}.settings.bestOfByRound`) ? 'true' : undefined}
                aria-describedby="p-bor-{i}-hint"
              />
              <p id="p-bor-{i}-hint" class="hint">
                « tour:BO », séparés par des virgules. Ex. « 3:5 » = finale d’un arbre de 8 en BO5.
                Tours négatifs = perdants.
              </p>
            </div>
          </div>
        {/if}

        {#if phase.format === 'round_robin' || phase.format === 'swiss'}
          <div class="row">
            <div class="field">
              <label for="p-win-{i}">Points victoire</label>
              <input id="p-win-{i}" type="number" bind:value={phase.win} />
            </div>
            <div class="field">
              <label for="p-draw-{i}">Points nul</label>
              <input id="p-draw-{i}" type="number" bind:value={phase.draw} />
            </div>
            <div class="field">
              <label for="p-loss-{i}">Points défaite</label>
              <input id="p-loss-{i}" type="number" bind:value={phase.loss} />
            </div>
          </div>
        {/if}
        {#if phase.format === 'round_robin'}
          <div class="field">
            <label for="p-groups-{i}">Nombre de poules</label>
            <input id="p-groups-{i}" type="number" min="1" bind:value={phase.groupCount} />
          </div>
        {/if}
        {#if phase.format === 'swiss'}
          <div class="field">
            <label for="p-swiss-{i}">Nombre de rondes (vide = automatique)</label>
            <input id="p-swiss-{i}" type="number" min="1" bind:value={phase.swissRounds} />
          </div>
        {/if}
        {#if phase.format === 'ffa'}
          <div class="row">
            <div class="field">
              <label for="p-ffa-points-{i}">Points par place</label>
              <input
                id="p-ffa-points-{i}"
                bind:value={phase.placementPoints}
                aria-describedby="p-ffa-points-{i}-hint"
              />
              <p id="p-ffa-points-{i}-hint" class="hint">1er, 2e, 3e… séparés par des virgules.</p>
            </div>
            <div class="field">
              <label for="p-lobby-{i}">Participants par match (vide = tous)</label>
              <input id="p-lobby-{i}" type="number" min="2" bind:value={phase.lobbySize} />
            </div>
            <div class="field">
              <label for="p-ffa-rounds-{i}">Nombre de manches</label>
              <input id="p-ffa-rounds-{i}" type="number" min="1" bind:value={phase.ffaRounds} />
            </div>
          </div>
        {/if}
        {#if phase.format === 'double_elimination'}
          <label class="choice"
            ><input type="checkbox" bind:checked={phase.grandFinalReset} /> Revanche de grande finale
            si le joueur venu du bas gagne</label
          >
        {/if}

        {#if phase.format === 'round_robin' || phase.format === 'swiss' || phase.format === 'ffa'}
          <fieldset>
            <legend>Départage (dans l’ordre)</legend>
            <ol class="tiebreakers">
              {#each phase.tiebreakers as tiebreaker, t (tiebreaker)}
                <li>
                  {TIEBREAKER_LABELS[tiebreaker]}
                  <button
                    type="button"
                    class="secondary"
                    disabled={t === 0}
                    onclick={() => moveTiebreaker(phase, t, -1)}
                    >Monter<span class="visually-hidden">
                      {TIEBREAKER_LABELS[tiebreaker]}</span
                    ></button
                  >
                  <button
                    type="button"
                    class="secondary"
                    disabled={t === phase.tiebreakers.length - 1}
                    onclick={() => moveTiebreaker(phase, t, 1)}
                    >Descendre<span class="visually-hidden">
                      {TIEBREAKER_LABELS[tiebreaker]}</span
                    ></button
                  >
                </li>
              {/each}
            </ol>
            {#each ['head_to_head', 'game_difference', 'games_won', 'buchholz'] as Tiebreaker[] as tiebreaker (tiebreaker)}
              <label class="choice">
                <input
                  type="checkbox"
                  checked={phase.tiebreakers.includes(tiebreaker)}
                  onchange={(e) => toggleTiebreaker(phase, tiebreaker, e.currentTarget.checked)}
                />
                {TIEBREAKER_LABELS[tiebreaker]}
              </label>
            {/each}
            <p class="hint">En dernier recours : le seed.</p>
          </fieldset>
        {/if}

        {#if i > 0}
          <fieldset>
            <legend>Qualification depuis une étape précédente</legend>
            <div class="row">
              <div class="field">
                <label for="p-from-{i}">Étape d’origine</label>
                <select
                  id="p-from-{i}"
                  bind:value={phase.fromPhase}
                  aria-invalid={perr(`${i}.qualification`) || perr(`${i}.qualification.fromPhase`)
                    ? 'true'
                    : undefined}
                  aria-describedby={describedBy(
                    `p-from-${i}`,
                    perr(`${i}.qualification`) || perr(`${i}.qualification.fromPhase`),
                  )}
                >
                  {#each phases.slice(0, i) as previous, j (j)}<option value={String(j)}
                      >{previous.name}</option
                    >{/each}
                </select>
                {#if perr(`${i}.qualification`) || perr(`${i}.qualification.fromPhase`)}
                  <p id="p-from-{i}-error" class="error">
                    {perr(`${i}.qualification`) || perr(`${i}.qualification.fromPhase`)}
                  </p>
                {/if}
              </div>
              <div class="field">
                <label for="p-per-{i}">Qualifiés par poule</label>
                <input id="p-per-{i}" type="number" min="1" bind:value={phase.perGroup} />
              </div>
              <div class="field">
                <label for="p-pairing-{i}">Placement</label>
                <select id="p-pairing-{i}" bind:value={phase.pairing}>
                  <option value="cross">Croisé : 1er de A contre 2e de B</option>
                  <option value="standard">Par rang : tous les 1ers, puis les 2es…</option>
                </select>
              </div>
            </div>
          </fieldset>
          <button type="button" class="secondary" onclick={() => removePhase(i)}
            >Retirer l’étape « {phase.name} »</button
          >
        {/if}
      </fieldset>
    {/each}
    {#if !phasesLocked}
      <button type="button" class="secondary" onclick={addPhase}>Ajouter une étape</button>
    {/if}
  </section>

  <div class="actions">
    <button type="submit" disabled={busy}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button>
    <p role="status">{message}</p>
  </div>
  {#if globalError}<p class="error" role="alert">{globalError}</p>{/if}
</form>

<style>
  .phase {
    margin-bottom: 1rem;
  }
  .tiebreakers li {
    margin-bottom: 0.25rem;
  }
</style>
