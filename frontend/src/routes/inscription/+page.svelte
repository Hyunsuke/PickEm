<!--
  Création de compte : Firebase Authentication crée le compte (mot de passe haché par Firebase),
  puis l'API enregistre le pseudo et le rôle choisi (joueur ou spectateur).
-->
<script lang="ts">
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { createUserWithEmailAndPassword } from 'firebase/auth';
  import { api, fieldError } from '#lib/api.ts';
  import { auth } from '#lib/firebase.ts';
  import { refreshRole } from '#lib/session.svelte.ts';

  let displayName = $state('');
  let email = $state('');
  let password = $state('');
  let role = $state<'player' | 'spectator'>('player');
  let error = $state<unknown>(null);
  let authError = $state<{ field: 'email' | 'password' | null; message: string } | null>(null);
  let loading = $state(false);

  async function signup(event: SubmitEvent) {
    event.preventDefault();
    error = null;
    authError = null;
    loading = true;
    try {
      if (!auth.currentUser) {
        await createUserWithEmailAndPassword(auth, email, password);
      }
      await api('/me', { method: 'PUT', body: { displayName, role } });
      await refreshRole();
      await goto(page.url.searchParams.get('redirect') ?? '/tournois');
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === 'auth/email-already-in-use') {
        authError = {
          field: 'email',
          message: 'Un compte existe déjà avec cet e-mail : connectez-vous.',
        };
      } else if (code === 'auth/invalid-email') {
        authError = { field: 'email', message: 'Adresse e-mail invalide (ex. nom@exemple.fr).' };
      } else if (code === 'auth/weak-password') {
        authError = {
          field: 'password',
          message: 'Mot de passe trop faible : au moins 8 caractères.',
        };
      } else if (code) {
        authError = {
          field: null,
          message: 'Création du compte impossible pour le moment. Réessayez.',
        };
      } else {
        error = e;
      }
    } finally {
      loading = false;
    }
  }

  const nameError = $derived(fieldError(error, 'displayName'));
</script>

<svelte:head>
  <title>Créer un compte – PickEm</title>
</svelte:head>

<div class="card narrow">
  <h1>Créer un compte</h1>
  <form onsubmit={signup} novalidate>
    <div class="field">
      <label for="display-name">Pseudo</label>
      <p id="display-name-hint" class="hint">Affiché dans les tournois et les classements.</p>
      <input
        id="display-name"
        autocomplete="nickname"
        required
        bind:value={displayName}
        aria-invalid={nameError ? 'true' : undefined}
        aria-describedby="display-name-hint{nameError ? ' display-name-error' : ''}"
      />
      {#if nameError}<p id="display-name-error" class="error">{nameError}</p>{/if}
    </div>
    {#if !auth.currentUser}
      <div class="field">
        <label for="email">E-mail</label>
        <input
          id="email"
          type="email"
          autocomplete="email"
          required
          bind:value={email}
          aria-invalid={authError?.field === 'email' ? 'true' : undefined}
          aria-describedby={authError?.field === 'email' ? 'email-error' : undefined}
        />
        {#if authError?.field === 'email'}<p id="email-error" class="error">
            {authError.message}
          </p>{/if}
      </div>
      <div class="field">
        <label for="password">Mot de passe</label>
        <p id="password-hint" class="hint">Au moins 8 caractères.</p>
        <input
          id="password"
          type="password"
          autocomplete="new-password"
          minlength="8"
          required
          bind:value={password}
          aria-invalid={authError?.field === 'password' ? 'true' : undefined}
          aria-describedby="password-hint{authError?.field === 'password' ? ' password-error' : ''}"
        />
        {#if authError?.field === 'password'}<p id="password-error" class="error">
            {authError.message}
          </p>{/if}
      </div>
    {/if}
    <fieldset class="field">
      <legend>Je veux</legend>
      <label class="choice"
        ><input type="radio" name="role" bind:group={role} value="player" /> Jouer dans des tournois (et
        pronostiquer)</label
      >
      <label class="choice"
        ><input type="radio" name="role" bind:group={role} value="spectator" /> Seulement suivre et pronostiquer</label
      >
      <p class="hint">Modifiable plus tard dans votre profil.</p>
    </fieldset>
    {#if authError && !authError.field}<p class="error" role="alert">{authError.message}</p>{/if}
    {#if error && !nameError}<p class="error" role="alert">{(error as Error).message}</p>{/if}
    <button type="submit" disabled={loading}>{loading ? 'Création…' : 'Créer mon compte'}</button>
  </form>
  <p>Déjà un compte ? <a href="/connexion">Se connecter</a></p>
</div>
