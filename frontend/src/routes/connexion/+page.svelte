<script lang="ts">
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { signInWithEmailAndPassword } from 'firebase/auth';
  import { auth } from '#lib/firebase.ts';

  let email = $state('');
  let password = $state('');
  let error = $state('');
  let loading = $state(false);

  async function login(event: SubmitEvent) {
    event.preventDefault();
    error = '';
    loading = true;
    try {
      await signInWithEmailAndPassword(auth, email, password);
      await goto(page.url.searchParams.get('redirect') ?? '/tournois');
    } catch (e) {
      const code = (e as { code?: string }).code;
      error =
        code === 'auth/user-disabled'
          ? 'Ce compte est suspendu : contactez un administrateur.'
          : code === 'auth/invalid-credential' || code === 'auth/invalid-email'
            ? 'E-mail ou mot de passe incorrect. Vérifiez l’adresse et réessayez.'
            : 'Connexion impossible pour le moment. Réessayez dans quelques instants.';
    } finally {
      loading = false;
    }
  }
</script>

<svelte:head>
  <title>Connexion – NOSTRA</title>
</svelte:head>

<div class="card login">
  <h1>Connexion</h1>

  <form onsubmit={login}>
    <div class="field">
      <label for="email">E-mail</label>
      <input
        id="email"
        type="email"
        autocomplete="email"
        required
        bind:value={email}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={error ? 'login-error' : undefined}
      />
    </div>
    <div class="field">
      <label for="password">Mot de passe</label>
      <input
        id="password"
        type="password"
        autocomplete="current-password"
        required
        bind:value={password}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={error ? 'login-error' : undefined}
      />
    </div>
    {#if error}
      <p id="login-error" class="error" role="alert">{error}</p>
    {/if}
    <button type="submit" disabled={loading}>{loading ? 'Connexion…' : 'Se connecter'}</button>
  </form>

  <p>
    Pas encore de compte ?
    <a href="/inscription{page.url.search}">Créer un compte</a>
  </p>
</div>

<style>
  .login {
    max-width: 24rem;
    margin: 2rem auto;
  }
</style>
