<!-- Configuration d'un tournoi interne, lancement, code d'invitation (admin). -->
<script lang="ts">
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { api } from '#lib/api.ts';
  import AdminOnly from '#lib/components/AdminOnly.svelte';
  import AdminTournamentNav from '#lib/components/AdminTournamentNav.svelte';
  import TournamentEditor from '#lib/components/TournamentEditor.svelte';
  import { LiveTournament } from '#lib/live.svelte.ts';
  import { phaseToForm, tournamentToForm } from '#lib/tournamentForm.ts';
  import { STATUS_LABELS } from '#lib/types.ts';

  const id = $derived(page.params.id!);
  const live = new LiveTournament();
  $effect(() => live.watch(id));

  let inviteCode = $state<string | null>(null);
  let message = $state('');
  let error = $state('');
  let busy = $state(false);

  $effect(() => {
    if (live.tournament?.visibility === 'invite') {
      api<{ inviteCode: string | null }>(`/tournaments/${id}/admin`).then(
        (r) => (inviteCode = r.inviteCode),
      );
    }
  });

  const t = $derived(live.tournament);
  const started = $derived(live.matches.length > 0);
  const players = $derived(
    live.participants.filter((p) => ['registered', 'checked_in'].includes(p.status ?? '')).length,
  );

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

  const start = () => {
    const warning = t?.checkIn
      ? 'Le check-in sera clos : les inscrits sans check-in seront remplacés par la liste d’attente. '
      : '';
    if (!confirm(`${warning}Lancer le tournoi et générer les matchs ?`)) return;
    return run(async () => {
      const r = await api<{ matches: number }>(`/tournaments/${id}/start`, { method: 'POST' });
      return `Tournoi lancé : ${r.matches} matchs générés.`;
    });
  };

  const remove = () => {
    if (!confirm('Supprimer définitivement ce tournoi ?')) return;
    return run(async () => {
      await api(`/tournaments/${id}`, { method: 'DELETE' });
      await goto('/admin/tournois');
      return '';
    });
  };
</script>

<svelte:head>
  <title>{t?.name ?? 'Tournoi'} (admin) – PickEm</title>
</svelte:head>

<AdminOnly>
  {#if live.notFound}
    <h1>Tournoi introuvable</h1>
  {:else if !t || !live.loaded}
    <p role="status">Chargement…</p>
  {:else if t.readOnly}
    <h1>{t.name}</h1>
    <p class="card">
      Tournoi importé : il se gère depuis <a href="/admin/imports">la page d’import</a>.
    </p>
  {:else}
    <h1>
      {t.name} <span class="muted">— {t.isTemplate ? 'modèle' : STATUS_LABELS[t.status]}</span>
    </h1>
    <AdminTournamentNav {id} name={t.name} />

    {#if !t.isTemplate}
      <section class="card" aria-labelledby="launch-title">
        <h2 id="launch-title">Lancement</h2>
        {#if started}
          <p>
            Tournoi lancé. Suivez les matchs dans <a href="/admin/tournois/{id}/matchs"
              >Matchs et litiges</a
            >.
          </p>
        {:else}
          <p>
            {players} participant(s) inscrit(s). Le lancement clôt les inscriptions et génère toutes les
            étapes.
          </p>
          <div class="actions">
            <button type="button" disabled={busy} onclick={start}>Lancer le tournoi</button>
            <button type="button" class="secondary" disabled={busy} onclick={remove}
              >Supprimer le tournoi</button
            >
          </div>
        {/if}
        {#if inviteCode}
          <p>
            Tournoi sur invitation. Lien à partager :
            <code>{page.url.origin}/tournois/{id}?code={inviteCode}</code>
          </p>
        {/if}
        <p role="status">{message}</p>
        {#if error}<p class="error" role="alert">{error}</p>{/if}
      </section>
    {/if}

    {#key t.id}
      <TournamentEditor
        tournamentId={id}
        initial={tournamentToForm(t)}
        initialPhases={live.sortedPhases.map((p) => phaseToForm(p, live.phases))}
        phasesLocked={started}
      />
    {/key}
  {/if}
</AdminOnly>
