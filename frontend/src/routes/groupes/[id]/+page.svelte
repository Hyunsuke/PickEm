<!--
  Un groupe privé : classement en temps réel (général, saison ou tournoi), pronostics des
  membres une fois verrouillés, invitation et gestion des membres.
-->
<script lang="ts">
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
  import { api } from '#lib/api.ts';
  import { describeMatch } from '#lib/bracket.ts';
  import LeaderTable from '#lib/components/LeaderTable.svelte';
  import { db } from '#lib/firebase.ts';
  import { stepsByRound, walkBracket } from '#lib/fullBracket.ts';
  import { boardId, groupRows } from '#lib/groups.ts';
  import { LiveTournament } from '#lib/live.svelte.ts';
  import { MyGroups } from '#lib/myGroups.svelte.ts';
  import { predictionOutcomeText, type MyPrediction, type Standings } from '#lib/predictions.ts';
  import { session } from '#lib/session.svelte.ts';
  import type { Tournament } from '#lib/types.ts';

  const id = $derived(page.params.id!);
  const groups = new MyGroups();
  $effect(() => groups.watch(session.user?.uid));
  const group = $derived(groups.list.find((g) => g.id === id));
  const isOwner = $derived(group?.ownerId === session.user?.uid);

  // ---------- Classement ----------
  // '' = général, « saison:2026-2027 », ou l'id d'un tournoi.
  let period = $state('');
  let seasons = $state<string[]>([]);
  let tournaments = $state<Tournament[]>([]);
  let standings = $state<Standings | null>(null);
  $effect(() =>
    onSnapshot(doc(db, 'leaderboard', 'general'), (snap) => {
      seasons = snap.data()?.seasons ?? [];
    }),
  );
  $effect(() =>
    onSnapshot(
      query(collection(db, 'tournaments'), where('visibility', '==', 'public')),
      (snap) => {
        tournaments = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as Tournament)
          .filter((t) => !t.isTemplate && t.status !== 'upcoming')
          .sort((a, b) => (b.startAt?.toMillis() ?? 0) - (a.startAt?.toMillis() ?? 0));
      },
    ),
  );
  const season = $derived(period.startsWith('saison:') ? period.slice(7) : '');
  const tournamentId = $derived(season ? '' : period);
  $effect(() => {
    const ref = tournamentId
      ? doc(db, 'tournaments', tournamentId, 'live', 'standings')
      : doc(db, 'leaderboard', boardId(season));
    standings = null;
    return onSnapshot(ref, (snap) => {
      standings = (snap.data() as Standings | undefined) ?? null;
    });
  });
  const caption = $derived(
    season
      ? `Saison ${season}`
      : tournamentId
        ? (tournaments.find((t) => t.id === tournamentId)?.name ?? 'Tournoi')
        : 'Général',
  );

  // ---------- Pronostics des membres ----------
  interface FriendPredictions {
    predictions: (MyPrediction & { userId: string })[];
    brackets: { userId: string; phaseId: string; picks: Record<string, string> }[];
  }
  const live = new LiveTournament();
  $effect(() => (tournamentId ? live.watch(tournamentId) : undefined));
  let friends = $state<FriendPredictions | null>(null);
  let friendsError = $state('');
  // Relu à chaque changement de statut d'un match : c'est là que de nouveaux pronostics
  // se verrouillent ou sont notés.
  const progress = $derived(live.matches.map((m) => `${m.id}:${m.status}:${m.winnerId}`).join());
  let shownFor = '';
  $effect(() => {
    const [groupId, tournament] = [group?.id, tournamentId];
    void progress;
    if (shownFor !== `${groupId}/${tournament}`) friends = null;
    shownFor = `${groupId}/${tournament}`;
    if (!groupId || !tournament) return;
    let cancelled = false;
    // Plusieurs résultats peuvent arriver d'un coup : une seule lecture.
    const timer = setTimeout(async () => {
      try {
        const data = await api<FriendPredictions>(`/groups/${groupId}/predictions/${tournament}`);
        if (cancelled) return;
        friends = data;
        friendsError = '';
      } catch (e) {
        if (!cancelled) friendsError = (e as Error).message;
      }
    }, 1000);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  });
  const memberName = (userId: string) =>
    group?.members.find((m) => m.userId === userId)?.name ?? 'Ancien membre';
  const predicted = $derived(
    live.matches
      .map((match) => ({
        match,
        list: (friends?.predictions ?? []).filter((p) => p.matchId === match.id),
      }))
      .filter(({ list }) => list.length),
  );

  // ---------- Invitation et membres ----------
  let inviteUrl = $state('');
  let message = $state('');
  let error = $state('');
  let busy = $state(false);

  async function invite() {
    error = '';
    try {
      const { code } = await api<{ code: string }>(`/groups/${id}/invite`);
      inviteUrl = `${location.origin}/groupes/rejoindre?code=${code}`;
      // Copie automatique si le navigateur l'autorise ; le lien reste affiché dans tous les cas.
      message = await navigator.clipboard.writeText(inviteUrl).then(
        () => 'Lien copié.',
        () => 'Copiez le lien ci-dessous.',
      );
    } catch (e) {
      error = (e as Error).message;
    }
  }

  async function removeMember(userId: string) {
    const self = userId === session.user?.uid;
    const question = self
      ? 'Quitter ce groupe ? Il faudra une nouvelle invitation pour y revenir.'
      : `Retirer ${memberName(userId)} du groupe ? L’ancien lien d’invitation ne marchera plus.`;
    if (!confirm(question)) return;
    busy = true;
    error = '';
    try {
      const name = memberName(userId);
      await api(`/groups/${id}/members/${userId}`, { method: 'DELETE' });
      inviteUrl = '';
      if (self) await goto('/groupes');
      else message = `${name} a été retiré du groupe.`;
    } catch (e) {
      error = (e as Error).message;
    } finally {
      busy = false;
    }
  }
</script>

<svelte:head>
  <title>{group?.name ?? 'Groupe'} – NOSTRA</title>
</svelte:head>

{#if !session.ready || (session.user && !groups.loaded)}
  <p role="status">Chargement…</p>
{:else if !group}
  <h1>Groupe introuvable</h1>
  <p>
    Ce groupe n’existe pas, ou vous n’en êtes pas membre.
    {#if session.user}<a href="/groupes">Voir vos groupes</a>{:else}<a href="/connexion"
        >Connectez-vous</a
      >{/if}
  </p>
{:else}
  <p><a href="/groupes">Mes groupes</a></p>
  <h1>{group.name}</h1>

  <section class="card" aria-labelledby="ranking-title">
    <h2 id="ranking-title">Classement du groupe</h2>
    <div class="field">
      <label for="period">Classement affiché</label>
      <select id="period" bind:value={period}>
        <option value="">Général</option>
        {#if seasons.length}
          <optgroup label="Saisons">
            {#each seasons as s (s)}<option value="saison:{s}">Saison {s}</option>{/each}
          </optgroup>
        {/if}
        {#if tournaments.length}
          <optgroup label="Tournois">
            {#each tournaments as t (t.id)}<option value={t.id}>{t.name}</option>{/each}
          </optgroup>
        {/if}
      </select>
    </div>
    <LeaderTable {caption} rows={groupRows(group, standings)} players={group.members.length} />
  </section>

  <section class="card" aria-labelledby="friends-title">
    <h2 id="friends-title">Pronostics des membres</h2>
    <p class="hint">
      Visibles une fois verrouillés : au début de chaque match, ou de la phase pour un arbre
      complet.
    </p>
    {#if !tournamentId}
      <p>Choisissez un tournoi ci-dessus pour voir ses pronostics.</p>
    {:else if friendsError}
      <p class="error" role="alert">{friendsError}</p>
    {:else if !friends}
      <p role="status">Chargement…</p>
    {:else}
      {#each friends.brackets as bracket (`${bracket.userId}/${bracket.phaseId}`)}
        {@const own = live.matches.filter((m) => m.phaseId === bracket.phaseId)}
        <details>
          <summary
            >Arbre complet de {memberName(bracket.userId)}{live.phases.length > 1
              ? ` (${live.phases.find((p) => p.id === bracket.phaseId)?.name})`
              : ''}</summary
          >
          <ul>
            {#each stepsByRound(walkBracket(own, bracket.picks)) as round (round.name)}
              {@const picks = round.steps.filter((s) => s.toPick && s.winnerId)}
              {#if picks.length}
                <li>
                  {round.name} : {picks.map((s) => live.nameOf(s.winnerId!)).join(', ')}
                </li>
              {/if}
            {/each}
          </ul>
        </details>
      {/each}
      {#each predicted as { match, list } (match.id)}
        <h3>{match.roundName} : {describeMatch(match, live.nameOf)}</h3>
        <ul>
          {#each list as p (p.userId)}
            <li>
              <strong>{memberName(p.userId)}</strong> : {live.nameOf(p.winnerId)}{p.score
                ? ` (${p.score.winner}-${p.score.loser})`
                : ''}
              <span class="muted">— {predictionOutcomeText(p)}</span>
            </li>
          {/each}
        </ul>
      {/each}
      {#if predicted.length === 0 && friends.brackets.length === 0}
        <p>Aucun pronostic verrouillé dans le groupe pour ce tournoi.</p>
      {/if}
    {/if}
  </section>

  <section class="card" aria-labelledby="members-title">
    <h2 id="members-title">Membres ({group.members.length})</h2>
    <ul class="members">
      {#each group.members as member (member.userId)}
        <li>
          <span>
            {member.name}
            {#if member.userId === group.ownerId}<span class="tag">Propriétaire</span>{/if}
          </span>
          {#if member.userId === session.user?.uid}
            <button
              type="button"
              class="secondary btn-sm"
              disabled={busy}
              onclick={() => removeMember(member.userId)}>Quitter le groupe</button
            >
          {:else if isOwner}
            <button
              type="button"
              class="secondary btn-sm"
              disabled={busy}
              onclick={() => removeMember(member.userId)}
              >Retirer<span class="visually-hidden"> {member.name}</span></button
            >
          {/if}
        </li>
      {/each}
    </ul>
    <button type="button" onclick={invite}>Inviter avec un lien</button>
    <p role="status">{message}</p>
    {#if inviteUrl}
      <div class="field">
        <label for="invite-url">Lien d’invitation</label>
        <input
          id="invite-url"
          readonly
          value={inviteUrl}
          onfocus={(e) => e.currentTarget.select()}
        />
      </div>
    {/if}
    {#if error}<p class="error" role="alert">{error}</p>{/if}
  </section>
{/if}

<style>
  .members {
    margin: 0 0 var(--space-4);
    padding: 0;
    list-style: none;
  }
  .members li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    max-width: none;
    padding: var(--space-3) 0;
    border-bottom: var(--border) solid var(--color-line);
  }
  h3 {
    margin-bottom: var(--space-2);
  }
</style>
