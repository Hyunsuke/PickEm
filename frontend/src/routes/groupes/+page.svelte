<!-- Mes groupes privés entre amis : la liste, et la création d'un groupe. -->
<script lang="ts">
  import { goto } from '$app/navigation';
  import { api, fieldError } from '#lib/api.ts';
  import { MyGroups } from '#lib/myGroups.svelte.ts';
  import { session } from '#lib/session.svelte.ts';

  const groups = new MyGroups();
  $effect(() => groups.watch(session.user?.uid));

  let name = $state('');
  let error = $state<unknown>(null);
  let busy = $state(false);
  const nameError = $derived(fieldError(error, 'name'));

  async function create(event: SubmitEvent) {
    event.preventDefault();
    busy = true;
    error = null;
    try {
      const { id } = await api<{ id: string }>('/groups', { method: 'POST', body: { name } });
      await goto(`/groupes/${id}`);
    } catch (e) {
      error = e;
    } finally {
      busy = false;
    }
  }
</script>

<svelte:head>
  <title>Mes groupes – NOSTRA</title>
</svelte:head>

<h1>Mes groupes</h1>

{#if !session.ready}
  <p role="status">Chargement…</p>
{:else if !session.user}
  <p class="card">
    <a href="/connexion?redirect=/groupes">Connectez-vous</a> pour créer un groupe privé et comparer vos
    pronostics entre amis.
  </p>
{:else}
  <section class="card" aria-labelledby="list-title">
    <h2 id="list-title">Vos groupes</h2>
    {#if !groups.loaded}
      <p role="status">Chargement…</p>
    {:else if groups.list.length === 0}
      <p>Aucun groupe pour le moment. Créez-en un, ou demandez un lien d’invitation à un ami.</p>
    {:else}
      <ul>
        {#each groups.list as group (group.id)}
          <li>
            <a href="/groupes/{group.id}">{group.name}</a>
            <span class="muted"
              >({group.members.length} membre{group.members.length > 1 ? 's' : ''})</span
            >
          </li>
        {/each}
      </ul>
    {/if}
  </section>

  <form class="card" onsubmit={create} novalidate>
    <h2>Créer un groupe</h2>
    <div class="field">
      <label for="group-name">Nom du groupe</label>
      <input
        id="group-name"
        bind:value={name}
        required
        maxlength="40"
        aria-invalid={nameError ? 'true' : undefined}
        aria-describedby={nameError ? 'group-name-error' : undefined}
      />
      {#if nameError}<p id="group-name-error" class="error">{nameError}</p>{/if}
    </div>
    <button type="submit" disabled={busy}>Créer le groupe</button>
    {#if error && !nameError}<p class="error" role="alert">{(error as Error).message}</p>{/if}
  </form>
{/if}
