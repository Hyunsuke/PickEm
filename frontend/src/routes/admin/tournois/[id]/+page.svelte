<!-- Configuration d'un tournoi interne, code d'invitation (admin). -->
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

    <section class="card" aria-labelledby="manage-title">
      <h2 id="manage-title">Gestion</h2>
      {#if inviteCode}
        <p>
          Tournoi sur invitation. Lien à partager :
          <code>{page.url.origin}/tournois/{id}?code={inviteCode}</code>
        </p>
      {/if}
      {#if !started}
        <button type="button" class="secondary" disabled={busy} onclick={remove}
          >Supprimer le tournoi</button
        >
      {/if}
      <p role="status">{message}</p>
      {#if error}<p class="error" role="alert">{error}</p>{/if}
    </section>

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
