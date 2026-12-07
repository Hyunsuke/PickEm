<!--
  Inscription du joueur connecté à un tournoi interne : s'inscrire (solo ou équipe, champs
  personnalisés, code d'invitation), gérer son équipe, faire son check-in, se désinscrire.
-->
<script lang="ts">
  import { page } from '$app/state';
  import { api, ApiError, fieldError } from '#lib/api.ts';
  import { session } from '#lib/session.svelte.ts';
  import {
    formatDate,
    PARTICIPANT_STATUS_LABELS,
    type Participant,
    type Tournament,
  } from '#lib/types.ts';

  let { tournament, participants }: { tournament: Tournament; participants: Participant[] } =
    $props();

  const mine = $derived(
    participants.find(
      (p) =>
        session.user &&
        p.memberIds?.includes(session.user.uid) &&
        !['withdrawn', 'rejected'].includes(p.status ?? ''),
    ),
  );
  const isCaptain = $derived(!!mine && mine.captainId === session.user?.uid);
  const isTeam = $derived(tournament.participantType === 'team');
  const open = $derived(tournament.status === 'upcoming' && !tournament.isTemplate);
  const checkInOpen = $derived.by(() => {
    if (!tournament.checkIn) return false;
    const now = Date.now();
    return (
      now >= tournament.checkIn.opensAt.toMillis() && now <= tournament.checkIn.closesAt.toMillis()
    );
  });

  let teamName = $state('');
  let inviteCode = $state(page.url.searchParams.get('code') ?? '');
  let fields = $state<Record<string, string>>({});
  let error = $state<unknown>(null);
  let message = $state('');
  let busy = $state(false);
  let inviteToken = $state<string | null>(null);

  // Lien d'invitation de l'équipe (visible par le capitaine uniquement).
  $effect(() => {
    if (isCaptain && mine) {
      api<{ inviteToken: string | null }>(`/tournaments/${tournament.id}/registrations/me`)
        .then((r) => (inviteToken = r.inviteToken))
        .catch(() => (inviteToken = null));
    }
  });
  const inviteUrl = $derived(
    inviteToken
      ? `${page.url.origin}/tournois/${tournament.id}/rejoindre?token=${inviteToken}`
      : '',
  );

  async function run(action: () => Promise<string>) {
    busy = true;
    error = null;
    message = '';
    try {
      message = await action();
    } catch (e) {
      error = e;
    } finally {
      busy = false;
    }
  }

  const register = (event: SubmitEvent) => {
    event.preventDefault();
    return run(async () => {
      const res = await api<{ status: string; inviteToken: string | null }>(
        `/tournaments/${tournament.id}/registrations`,
        {
          method: 'POST',
          body: {
            teamName: isTeam ? teamName : undefined,
            fields,
            inviteCode: inviteCode || undefined,
          },
        },
      );
      inviteToken = res.inviteToken;
      return res.status === 'waitlist'
        ? 'Le tournoi est complet : vous êtes sur liste d’attente.'
        : res.status === 'pending'
          ? 'Inscription envoyée : elle doit être validée par l’organisateur.'
          : 'Inscription confirmée.';
    });
  };

  const checkIn = () =>
    run(async () => {
      await api(`/tournaments/${tournament.id}/check-in`, { method: 'POST' });
      return 'Check-in enregistré.';
    });

  const withdraw = () => {
    const what = isCaptain
      ? 'désinscrire toute l’équipe'
      : isTeam
        ? 'quitter l’équipe'
        : 'vous désinscrire';
    if (!confirm(`Voulez-vous vraiment ${what} ?`)) return;
    return run(async () => {
      await api(`/tournaments/${tournament.id}/registrations/me`, { method: 'DELETE' });
      return 'C’est fait.';
    });
  };

  const setRole = (userId: string, role: 'starter' | 'sub') =>
    run(async () => {
      await api(`/tournaments/${tournament.id}/teams/${mine!.id}/members/${userId}`, {
        method: 'PUT',
        body: { role },
      });
      return 'Effectif mis à jour.';
    });

  const removeMember = (userId: string, name: string) => {
    if (!confirm(`Retirer ${name} de l’équipe ?`)) return;
    return run(async () => {
      await api(`/tournaments/${tournament.id}/teams/${mine!.id}/members/${userId}`, {
        method: 'DELETE',
      });
      return `${name} a été retiré de l’équipe.`;
    });
  };

  const copyInvite = () =>
    run(async () => {
      await navigator.clipboard.writeText(inviteUrl);
      return 'Lien d’invitation copié.';
    });

  const errorText = $derived(error instanceof Error ? error.message : '');
</script>

<section class="card" aria-labelledby="registration-title">
  <h2 id="registration-title">Mon inscription</h2>

  {#if !session.ready}
    <p role="status">Chargement…</p>
  {:else if !session.user}
    <p>
      <a href="/connexion">Connectez-vous</a> ou <a href="/inscription">créez un compte</a> pour vous
      inscrire.
    </p>
  {:else if mine}
    <p>
      {isTeam ? `Équipe « ${mine.name} »` : 'Statut'} :
      <strong>{PARTICIPANT_STATUS_LABELS[mine.status ?? 'registered']}</strong>
      {#if mine.seed}· seed {mine.seed}{/if}
      {#if mine.placement}· classement final : {mine.placement}{/if}
    </p>

    {#if isTeam && mine.members}
      <h3>Effectif</h3>
      <p class="hint">
        Il faut au moins {tournament.teamSize?.min} titulaires, et au plus {tournament.teamSize
          ?.max}
        membres au total.
      </p>
      <ul>
        {#each mine.members as member (member.userId ?? member.name)}
          <li>
            {member.name} — {member.role === 'starter' ? 'titulaire' : 'remplaçant'}
            {#if member.userId === mine.captainId}(capitaine){/if}
            {#if isCaptain && open && member.userId && member.userId !== mine.captainId}
              <button
                type="button"
                class="secondary"
                disabled={busy}
                onclick={() =>
                  setRole(member.userId!, member.role === 'starter' ? 'sub' : 'starter')}
              >
                Passer {member.role === 'starter' ? 'remplaçant' : 'titulaire'}<span
                  class="visually-hidden"
                >
                  : {member.name}</span
                >
              </button>
              <button
                type="button"
                class="secondary"
                disabled={busy}
                onclick={() => removeMember(member.userId!, member.name)}
              >
                Retirer<span class="visually-hidden"> {member.name}</span>
              </button>
            {/if}
          </li>
        {/each}
      </ul>
      {#if isCaptain && open && inviteUrl}
        <div class="field">
          <label for="invite-url">Lien d’invitation à envoyer à vos coéquipiers</label>
          <div class="inline-form">
            <input id="invite-url" readonly value={inviteUrl} />
            <button type="button" class="secondary" onclick={copyInvite}>Copier</button>
          </div>
        </div>
      {/if}
    {/if}

    {#if open && tournament.checkIn}
      <p>
        Check-in du {formatDate(tournament.checkIn.opensAt)} au {formatDate(
          tournament.checkIn.closesAt,
        )}. Sans check-in, votre place est donnée à la liste d’attente.
      </p>
      {#if checkInOpen && !mine.checkedInAt && (!isTeam || isCaptain)}
        <button type="button" disabled={busy} onclick={checkIn}>Faire mon check-in</button>
      {:else if mine.checkedInAt}
        <p>✓ Check-in fait le {formatDate(mine.checkedInAt)}.</p>
      {/if}
    {/if}

    {#if open}
      <p>
        <button type="button" class="secondary" disabled={busy} onclick={withdraw}>
          {isCaptain ? 'Désinscrire l’équipe' : isTeam ? 'Quitter l’équipe' : 'Me désinscrire'}
        </button>
      </p>
    {/if}
  {:else if !open}
    <p>Les inscriptions sont fermées.</p>
  {:else if session.role === 'spectator' || session.role === null}
    <p>
      Pour vous inscrire, passez votre profil en « joueur » sur <a href="/profil">votre profil</a>.
    </p>
  {:else}
    <form onsubmit={register} novalidate>
      {#if isTeam}
        <div class="field">
          <label for="team-name">Nom de l’équipe (vous en serez le capitaine)</label>
          <input
            id="team-name"
            bind:value={teamName}
            required
            aria-invalid={fieldError(error, 'teamName') ? 'true' : undefined}
            aria-describedby={fieldError(error, 'teamName') ? 'team-name-error' : undefined}
          />
          {#if fieldError(error, 'teamName')}
            <p id="team-name-error" class="error">{fieldError(error, 'teamName')}</p>
          {/if}
        </div>
      {/if}

      {#each tournament.customFields ?? [] as field (field.key)}
        {@const err = fieldError(error, `fields.${field.key}`)}
        <div class="field">
          <label for="field-{field.key}">
            {field.label}{#if field.required}<span aria-hidden="true"> *</span><span
                class="visually-hidden"
              >
                (obligatoire)</span
              >{/if}
          </label>
          {#if field.type === 'choice'}
            <select
              id="field-{field.key}"
              bind:value={fields[field.key]}
              required={field.required}
              aria-invalid={err ? 'true' : undefined}
              aria-describedby={err ? `field-${field.key}-error` : undefined}
            >
              <option value="">— Choisir —</option>
              {#each field.choices as choice (choice)}<option>{choice}</option>{/each}
            </select>
          {:else}
            <input
              id="field-{field.key}"
              type={field.type === 'number' ? 'number' : 'text'}
              bind:value={fields[field.key]}
              required={field.required}
              aria-invalid={err ? 'true' : undefined}
              aria-describedby={err ? `field-${field.key}-error` : undefined}
            />
          {/if}
          {#if err}<p id="field-{field.key}-error" class="error">{err}</p>{/if}
        </div>
      {/each}

      {#if tournament.visibility === 'invite'}
        <div class="field">
          <label for="invite-code">Code d’invitation</label>
          <p id="invite-code-hint" class="hint">
            Fourni par l’organisateur avec le lien du tournoi.
          </p>
          <input
            id="invite-code"
            bind:value={inviteCode}
            aria-invalid={fieldError(error, 'inviteCode') ? 'true' : undefined}
            aria-describedby="invite-code-hint{fieldError(error, 'inviteCode')
              ? ' invite-code-error'
              : ''}"
          />
          {#if fieldError(error, 'inviteCode')}
            <p id="invite-code-error" class="error">{fieldError(error, 'inviteCode')}</p>
          {/if}
        </div>
      {/if}

      <button type="submit" disabled={busy}>
        {isTeam ? 'Inscrire mon équipe' : 'M’inscrire'}
      </button>
    </form>
  {/if}

  <p role="status">{message}</p>
  {#if errorText && !(error instanceof ApiError && Object.keys(error.fields).length)}
    <p class="error" role="alert">{errorText}</p>
  {:else if errorText}
    <p class="error" role="alert">Corrigez les champs signalés ci-dessus.</p>
  {/if}
</section>
