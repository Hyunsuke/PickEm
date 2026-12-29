<!-- Modération des comptes (admins) : rechercher, renommer, changer le rôle, suspendre. -->
<script lang="ts">
  import { tick } from 'svelte';
  import { api, fieldError } from '#lib/api.ts';
  import AdminOnly from '#lib/components/AdminOnly.svelte';
  import { session } from '#lib/session.svelte.ts';
  import { ROLE_LABELS } from '#lib/types.ts';

  interface Account {
    uid: string;
    name: string | null;
    email: string | null;
    role: string;
    suspended: boolean;
    createdAt: string;
    lastSignInAt: string | null;
  }
  interface Page {
    users: Account[];
    nextPage: string | null;
  }

  let text = $state('');
  let searched = $state('');
  let accounts = $state<Account[] | null>(null);
  let nextPage = $state<string | null>(null);
  let listError = $state('');
  let message = $state('');
  let busy = $state(false);

  // Compte ouvert, et le formulaire en erreur ('name', 'role' ou 'suspension').
  let selected = $state<Account | null>(null);
  let name = $state('');
  let nameReason = $state('');
  let role = $state('spectator');
  let suspensionReason = $state('');
  let error = $state<unknown>(null);
  let failed = $state('');
  let panelTitle = $state<HTMLHeadingElement>();

  const day = (date: string | null) =>
    date ? new Date(date).toLocaleDateString('fr-FR', { dateStyle: 'medium' }) : 'Jamais';
  const label = (account: Account) => account.name ?? account.email ?? account.uid;

  async function load(page: string | null = null) {
    busy = true;
    listError = '';
    message = '';
    try {
      const params = new URLSearchParams(page ? { page } : searched ? { q: searched } : {});
      const result = await api<Page>(`/users?${params}`);
      accounts = page ? [...(accounts ?? []), ...result.users] : result.users;
      nextPage = result.nextPage;
      message = `${accounts.length} compte${accounts.length > 1 ? 's' : ''} affiché${accounts.length > 1 ? 's' : ''}.`;
    } catch (e) {
      listError = (e as Error).message;
    } finally {
      busy = false;
    }
  }

  let started = false;
  $effect(() => {
    if (session.role !== 'admin' || started) return;
    started = true;
    void load();
  });

  function search(event: SubmitEvent) {
    event.preventDefault();
    selected = null;
    searched = text.trim();
    void load();
  }

  async function open(account: Account) {
    selected = account;
    name = account.name ?? '';
    role = account.role;
    nameReason = suspensionReason = '';
    error = null;
    message = '';
    await tick();
    panelTitle?.focus();
  }

  /** Envoie une action, puis met à jour la ligne du tableau. */
  async function act(
    form: string,
    event: SubmitEvent,
    path: string,
    body: object,
    change: Partial<Account>,
    done: string,
  ) {
    event.preventDefault();
    if (!selected) return;
    busy = true;
    error = null;
    message = '';
    const { uid } = selected;
    try {
      await api(`/users/${uid}/${path}`, { method: 'PUT', body });
      accounts = (accounts ?? []).map((a) => (a.uid === uid ? { ...a, ...change } : a));
      selected = { ...selected, ...change };
      nameReason = suspensionReason = '';
      message = done;
    } catch (e) {
      error = e;
      failed = form;
    } finally {
      busy = false;
    }
  }

  const errorOf = (form: string, key: string) => (failed === form ? fieldError(error, key) : '');
  const nameError = $derived(errorOf('name', 'displayName'));
  const nameReasonError = $derived(errorOf('name', 'reason'));
  const suspensionError = $derived(errorOf('suspension', 'reason'));
  const general = (form: string, ...fields: string[]) =>
    error && failed === form && fields.every((f) => !f) ? (error as Error).message : '';
</script>

<svelte:head>
  <title>Comptes – NOSTRA</title>
</svelte:head>

<h1>Comptes</h1>

<AdminOnly>
  <section class="card" aria-labelledby="accounts-title">
    <h2 id="accounts-title">Rechercher un compte</h2>
    <form onsubmit={search}>
      <label for="search">Pseudo ou adresse e-mail</label>
      <p id="search-hint" class="hint">
        Le début du pseudo, en respectant les majuscules, ou une partie de l’adresse. Vide : tous
        les comptes.
      </p>
      <div class="inline-form">
        <input id="search" type="search" bind:value={text} aria-describedby="search-hint" />
        <button type="submit" disabled={busy}>Rechercher</button>
      </div>
    </form>
    <p role="status">{message}</p>
    {#if listError}<p class="error" role="alert">Échec : {listError}</p>{/if}

    {#if !accounts}
      {#if !listError}<p>Chargement…</p>{/if}
    {:else if accounts.length === 0}
      <p>Aucun compte trouvé.</p>
    {:else}
      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <div class="table-wrapper" role="region" aria-label="Comptes" tabindex="0">
        <table>
          <thead>
            <tr>
              <th scope="col">Pseudo</th>
              <th scope="col">E-mail</th>
              <th scope="col">Rôle</th>
              <th scope="col">État</th>
              <th scope="col">Dernière connexion</th>
              <th scope="col">Action</th>
            </tr>
          </thead>
          <tbody>
            {#each accounts as account (account.uid)}
              <tr>
                <td>{account.name ?? 'Sans pseudo'}</td>
                <td>{account.email ?? '—'}</td>
                <td><span class="tag">{ROLE_LABELS[account.role] ?? account.role}</span></td>
                <td>
                  {#if account.suspended}<span class="tag tag-danger">Suspendu</span
                    >{:else}Actif{/if}
                </td>
                <td class="mono">{day(account.lastSignInAt)}</td>
                <td>
                  {#if account.uid === session.user?.uid}
                    Votre compte
                  {:else}
                    <button
                      type="button"
                      class="secondary btn-sm"
                      aria-expanded={selected?.uid === account.uid}
                      onclick={() => open(account)}
                    >
                      Modérer<span class="visually-hidden"> {label(account)}</span>
                    </button>
                  {/if}
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
      {#if nextPage}
        <p>
          <button type="button" class="secondary" disabled={busy} onclick={() => load(nextPage)}>
            Afficher plus de comptes
          </button>
        </p>
      {/if}
    {/if}
  </section>

  {#if selected}
    {@const account = selected}
    <section class="card" aria-labelledby="account-title">
      <h2 id="account-title" bind:this={panelTitle} tabindex="-1">Modérer {label(account)}</h2>
      <p>Compte créé le {day(account.createdAt)}. Chaque action est notée dans le journal.</p>

      <h3>Remplacer le pseudo</h3>
      <form
        novalidate
        onsubmit={(event) =>
          act(
            'name',
            event,
            'name',
            { displayName: name, reason: nameReason },
            { name: name.trim() },
            'Pseudo remplacé. Les classements suivent au prochain calcul des points.',
          )}
      >
        <div class="row">
          <div class="field">
            <label for="account-name">Nouveau pseudo</label>
            <input
              id="account-name"
              bind:value={name}
              required
              aria-invalid={nameError ? 'true' : undefined}
              aria-describedby={nameError ? 'account-name-error' : undefined}
            />
            {#if nameError}<p id="account-name-error" class="error">{nameError}</p>{/if}
          </div>
          <div class="field">
            <label for="name-reason">Raison du changement</label>
            <input
              id="name-reason"
              bind:value={nameReason}
              required
              aria-invalid={nameReasonError ? 'true' : undefined}
              aria-describedby={nameReasonError ? 'name-reason-error' : undefined}
            />
            {#if nameReasonError}
              <p id="name-reason-error" class="error">{nameReasonError}</p>
            {/if}
          </div>
        </div>
        <button type="submit" class="secondary" disabled={busy}>Remplacer le pseudo</button>
        {#if general('name', nameError, nameReasonError)}
          <p class="error" role="alert">{general('name')}</p>
        {/if}
      </form>

      <h3>Changer le rôle</h3>
      <form
        onsubmit={(event) =>
          act(
            'role',
            event,
            'role',
            { role },
            { role },
            'Rôle changé. Il s’applique dans l’heure.',
          )}
      >
        <div class="field">
          <label for="account-role">Rôle</label>
          <select id="account-role" bind:value={role}>
            {#each Object.entries(ROLE_LABELS) as [value, text] (value)}
              <option {value}>{text}</option>
            {/each}
          </select>
          <p class="hint">Un administrateur a tous les droits : tournois, scores et comptes.</p>
        </div>
        <button type="submit" class="secondary" disabled={busy || role === account.role}>
          Changer le rôle
        </button>
        {#if general('role')}<p class="error" role="alert">{general('role')}</p>{/if}
      </form>

      <h3>{account.suspended ? 'Rétablir le compte' : 'Suspendre le compte'}</h3>
      <p>
        {account.suspended
          ? 'La personne pourra de nouveau se connecter et retrouvera ses points.'
          : 'La personne ne peut plus se connecter, s’inscrire ni pronostiquer. Ses résultats et ses points restent. C’est réversible.'}
      </p>
      <form
        novalidate
        onsubmit={(event) =>
          act(
            'suspension',
            event,
            'suspension',
            { suspended: !account.suspended, reason: suspensionReason },
            { suspended: !account.suspended },
            account.suspended ? 'Compte rétabli.' : 'Compte suspendu.',
          )}
      >
        <div class="field">
          <label for="suspension-reason">Raison</label>
          <input
            id="suspension-reason"
            bind:value={suspensionReason}
            required
            aria-invalid={suspensionError ? 'true' : undefined}
            aria-describedby={suspensionError ? 'suspension-error' : undefined}
          />
          {#if suspensionError}<p id="suspension-error" class="error">{suspensionError}</p>{/if}
        </div>
        <button type="submit" class="secondary" disabled={busy}>
          {account.suspended ? 'Rétablir le compte' : 'Suspendre le compte'}
        </button>
        {#if general('suspension', suspensionError)}
          <p class="error" role="alert">{general('suspension')}</p>
        {/if}
      </form>
    </section>
  {/if}
</AdminOnly>
