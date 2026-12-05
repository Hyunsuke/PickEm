<script lang="ts">
  import { goto } from '$app/navigation';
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
      await goto('/');
    } catch (e) {
      const code = (e as { code?: string }).code;
      error =
        code === 'auth/invalid-credential' || code === 'auth/invalid-email'
          ? 'E-mail ou mot de passe incorrect. Vérifiez l’adresse et réessayez.'
          : 'Connexion impossible pour le moment. Réessayez dans quelques instants.';
    } finally {
      loading = false;
    }
  }
</script>

<svelte:head>
  <title>Connexion – PickEm</title>
</svelte:head>

<h1>Connexion</h1>

<form onsubmit={login}>
  <p>
    <label for="email">E-mail</label><br />
    <input
      id="email"
      type="email"
      autocomplete="email"
      required
      bind:value={email}
      aria-invalid={error ? 'true' : undefined}
      aria-describedby={error ? 'login-error' : undefined}
    />
  </p>
  <p>
    <label for="password">Mot de passe</label><br />
    <input
      id="password"
      type="password"
      autocomplete="current-password"
      required
      bind:value={password}
      aria-invalid={error ? 'true' : undefined}
      aria-describedby={error ? 'login-error' : undefined}
    />
  </p>
  {#if error}
    <p id="login-error" role="alert">{error}</p>
  {/if}
  <button type="submit" disabled={loading}>{loading ? 'Connexion…' : 'Se connecter'}</button>
</form>
