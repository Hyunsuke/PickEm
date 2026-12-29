<!-- Participants d'un tournoi (admin) : validation, seeds, check-in, disqualification. -->
<script lang="ts">
  import { page } from '$app/state';
  import { api } from '#lib/api.ts';
  import AdminOnly from '#lib/components/AdminOnly.svelte';
  import AdminTournamentNav from '#lib/components/AdminTournamentNav.svelte';
  import { LiveTournament } from '#lib/live.svelte.ts';
  import {
    formatDate,
    PARTICIPANT_STATUS_LABELS,
    type Participant,
    type ParticipantStatus,
  } from '#lib/types.ts';

  const id = $derived(page.params.id!);
  const live = new LiveTournament();
  $effect(() => live.watch(id));

  const t = $derived(live.tournament);
  const started = $derived(live.matches.length > 0);
  const order: ParticipantStatus[] = [
    'pending',
    'checked_in',
    'registered',
    'waitlist',
    'disqualified',
    'absent',
    'withdrawn',
    'rejected',
  ];
  const sorted = $derived(
    [...live.participants].sort(
      (a, b) =>
        order.indexOf(a.status ?? 'registered') - order.indexOf(b.status ?? 'registered') ||
        (a.seed ?? 999) - (b.seed ?? 999) ||
        (a.registeredAt?.toMillis() ?? 0) - (b.registeredAt?.toMillis() ?? 0),
    ),
  );

  let seeds = $state<Record<string, string>>({});
  let message = $state('');
  let error = $state('');
  let busy = $state(false);

  async function run(action: () => Promise<string>) {
    busy = true;
    error = '';
    message = '';
    try {
      message = await action();
    } catch (e) {
      error = (e as Error).message;
    } finally {
      busy = false;
    }
  }

  const decide = (p: Participant, decision: 'approve' | 'reject') =>
    run(async () => {
      await api(`/tournaments/${id}/participants/${p.id}/decision`, {
        method: 'POST',
        body: { decision },
      });
      return `${p.name} : inscription ${decision === 'approve' ? 'acceptée' : 'refusée'}.`;
    });

  const saveSeeds = () =>
    run(async () => {
      for (const [participantId, value] of Object.entries(seeds)) {
        await api(`/tournaments/${id}/participants/${participantId}`, {
          method: 'PUT',
          body: { seed: value === '' ? null : Number(value) },
        });
      }
      seeds = {};
      return 'Seeds enregistrés.';
    });

  const disqualify = (p: Participant) => {
    const reason = prompt(
      `Raison de la ${started ? 'disqualification' : 'suppression'} de ${p.name} :`,
    );
    if (!reason) return;
    return run(async () => {
      await api(`/tournaments/${id}/participants/${p.id}/disqualify`, {
        method: 'POST',
        body: { reason },
      });
      return started
        ? `${p.name} est disqualifié : ses matchs restants sont perdus par forfait.`
        : `${p.name} a été retiré.`;
    });
  };

  const closeCheckIn = () => {
    if (
      !confirm(
        'Clore le check-in maintenant ? Les absents seront remplacés par la liste d’attente.',
      )
    )
      return;
    return run(async () => {
      await api(`/tournaments/${id}/check-in/close`, { method: 'POST' });
      return 'Check-in clos.';
    });
  };
</script>

<svelte:head>
  <title>Participants – {t?.name ?? 'Tournoi'} – NOSTRA</title>
</svelte:head>

<AdminOnly>
  {#if !t}
    <p role="status">Chargement…</p>
  {:else}
    <AdminTournamentNav tournament={t} title="Participants" />

    <section class="card" aria-labelledby="list-title">
      <h2 id="list-title">Participants ({live.participants.length})</h2>
      {#if t.checkIn && !started}
        <div class="notice check-in">
          <span
            >Check-in du {formatDate(t.checkIn.opensAt)} au {formatDate(t.checkIn.closesAt)}.</span
          >
          <button type="button" class="secondary" disabled={busy} onclick={closeCheckIn}
            >Clore le check-in maintenant</button
          >
        </div>
      {/if}
      <p role="status">{message}</p>
      {#if error}<p class="error" role="alert">{error}</p>{/if}

      {#if sorted.length === 0}
        <p>Aucune inscription pour le moment.</p>
      {:else}
        <div class="table-wrapper">
          <table>
            <thead>
              <tr>
                <th scope="col">Seed</th>
                <th scope="col">Nom</th>
                <th scope="col">Statut</th>
                {#if t.participantType === 'team'}<th scope="col">Membres</th>{/if}
                {#each t.customFields ?? [] as field (field.key)}<th scope="col">{field.label}</th
                  >{/each}
                <th scope="col">Inscrit le</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {#each sorted as p (p.id)}
                <tr>
                  <td>
                    {#if started}
                      {p.seed ?? '—'}
                    {:else}
                      <label class="visually-hidden" for="seed-{p.id}">Seed de {p.name}</label>
                      <input
                        id="seed-{p.id}"
                        class="seed"
                        type="number"
                        min="1"
                        value={seeds[p.id] ?? p.seed ?? ''}
                        oninput={(e) => (seeds[p.id] = e.currentTarget.value)}
                      />
                    {/if}
                  </td>
                  <th scope="row">{p.name}</th>
                  <td>
                    <span class={['tag', { 'tag-danger': p.status === 'disqualified' }]}
                      >{PARTICIPANT_STATUS_LABELS[p.status ?? 'registered']}</span
                    >
                  </td>
                  {#if t.participantType === 'team'}
                    <td
                      >{p.members
                        ?.map((m) => m.name + (m.role === 'sub' ? ' (remplaçant)' : ''))
                        .join(', ')}</td
                    >
                  {/if}
                  {#each t.customFields ?? [] as field (field.key)}<td
                      >{p.fields?.[field.key] ?? '—'}</td
                    >{/each}
                  <td class="mono">{formatDate(p.registeredAt)}</td>
                  <td>
                    <div class="actions">
                      {#if p.status === 'pending'}
                        <button
                          type="button"
                          class="btn-sm"
                          disabled={busy}
                          onclick={() => decide(p, 'approve')}
                          >Accepter<span class="visually-hidden"> {p.name}</span></button
                        >
                        <button
                          type="button"
                          class="secondary btn-sm"
                          disabled={busy}
                          onclick={() => decide(p, 'reject')}
                          >Refuser<span class="visually-hidden"> {p.name}</span></button
                        >
                      {/if}
                      {#if !['withdrawn', 'rejected', 'disqualified', 'absent'].includes(p.status ?? '')}
                        <button
                          type="button"
                          class="secondary btn-sm"
                          disabled={busy}
                          onclick={() => disqualify(p)}
                        >
                          {started ? 'Disqualifier' : 'Retirer'}<span class="visually-hidden">
                            {p.name}</span
                          >
                        </button>
                      {/if}
                    </div>
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
        {#if !started}
          <p class="hint">
            Seeds utilisés quand l’étape est en seeding manuel (1 = meilleur). Vide = après les
            autres.
          </p>
          <button
            type="button"
            disabled={busy || Object.keys(seeds).length === 0}
            onclick={saveSeeds}>Enregistrer les seeds</button
          >
        {/if}
      {/if}
    </section>
  {/if}
</AdminOnly>

<style>
  .check-in {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    margin-bottom: var(--space-4);
  }
  .seed {
    width: 5rem;
  }
  tbody th {
    color: var(--color-text);
    font: 600 var(--text-base) / 1.5 var(--font-body);
  }
</style>
