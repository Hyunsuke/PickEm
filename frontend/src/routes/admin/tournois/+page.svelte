<!-- Tournois internes et modèles (admin). -->
<script lang="ts">
  import { goto } from '$app/navigation';
  import { collection, onSnapshot, query, where } from 'firebase/firestore';
  import { api } from '#lib/api.ts';
  import AdminOnly from '#lib/components/AdminOnly.svelte';
  import { db } from '#lib/firebase.ts';
  import { formatDate, STATUS_LABELS, type Tournament } from '#lib/types.ts';

  let tournaments = $state<Tournament[]>([]);
  $effect(() =>
    onSnapshot(query(collection(db, 'tournaments'), where('readOnly', '==', false)), (snap) => {
      tournaments = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }) as Tournament)
        .sort((a, b) => (b.startAt?.toMillis() ?? 0) - (a.startAt?.toMillis() ?? 0));
    }),
  );
  const templates = $derived(tournaments.filter((t) => t.isTemplate));
  const regular = $derived(tournaments.filter((t) => !t.isTemplate));

  let error = $state('');

  async function duplicate(source: Tournament, asTemplate: boolean) {
    const name = prompt(
      asTemplate ? 'Nom du modèle' : 'Nom du nouveau tournoi',
      asTemplate
        ? `Modèle – ${source.name}`
        : source.isTemplate
          ? source.name.replace(/^Modèle – /, '')
          : `${source.name} (copie)`,
    );
    if (!name) return;
    error = '';
    try {
      const { id } = await api<{ id: string }>(`/tournaments/${source.id}/duplicate`, {
        method: 'POST',
        body: { name, asTemplate },
      });
      await goto(`/admin/tournois/${id}`);
    } catch (e) {
      error = (e as Error).message;
    }
  }
</script>

<svelte:head>
  <title>Gérer les tournois – NOSTRA</title>
</svelte:head>

<h1>Gérer les tournois</h1>

<AdminOnly>
  <p><a class="btn btn-primary" href="/admin/tournois/nouveau">Créer un tournoi</a></p>
  {#if error}<p class="error" role="alert">{error}</p>{/if}

  <section class="card" aria-labelledby="list-title">
    <h2 id="list-title">Tournois internes</h2>
    {#if regular.length === 0}
      <p>Aucun tournoi pour le moment.</p>
    {:else}
      <div class="table-wrapper">
        <table>
          <thead>
            <tr>
              <th scope="col">Tournoi</th>
              <th scope="col">Début</th>
              <th scope="col">État</th>
              <th scope="col">Actions</th>
            </tr>
          </thead>
          <tbody>
            {#each regular as t (t.id)}
              <tr>
                <td><a href="/admin/tournois/{t.id}">{t.name}</a></td>
                <td class="mono">{formatDate(t.startAt)}</td>
                <td>
                  {#if t.status === 'ongoing'}<span class="live">En direct</span>
                  {:else}<span class="tag">{STATUS_LABELS[t.status]}</span>{/if}
                </td>
                <td>
                  <div class="actions">
                    <a class="btn btn-sm" href="/tournois/{t.id}"
                      >Page publique<span class="visually-hidden"> de {t.name}</span></a
                    >
                    <button
                      type="button"
                      class="secondary btn-sm"
                      onclick={() => duplicate(t, false)}
                      >Dupliquer<span class="visually-hidden"> {t.name}</span></button
                    >
                    <button
                      type="button"
                      class="secondary btn-sm"
                      onclick={() => duplicate(t, true)}
                      >Enregistrer comme modèle<span class="visually-hidden">
                        : {t.name}</span
                      ></button
                    >
                  </div>
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
  </section>

  <section class="card" aria-labelledby="templates-title">
    <h2 id="templates-title">Modèles</h2>
    <p class="hint">Pour les tournois récurrents : créez un tournoi à partir d’un modèle.</p>
    {#if templates.length === 0}
      <p>Aucun modèle. Un tournoi peut être enregistré comme modèle depuis sa page.</p>
    {:else}
      <ul class="items">
        {#each templates as t (t.id)}
          <li>
            <a href="/admin/tournois/{t.id}">{t.name}</a>
            <button type="button" class="secondary btn-sm" onclick={() => duplicate(t, false)}
              >Créer un tournoi<span class="visually-hidden"> à partir de {t.name}</span></button
            >
          </li>
        {/each}
      </ul>
    {/if}
  </section>
</AdminOnly>
