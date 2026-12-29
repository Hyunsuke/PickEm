// Simulateur : crée un tournoi interne et le joue de bout en bout, en passant par l'API
// comme de vrais utilisateurs (admin, joueurs, spectateurs). Seule la lecture de l'état
// du tournoi se fait directement dans Firestore (comme le web, qui lit en temps réel).

import { db } from '../firebase.js';
import { isMatchLocked } from '../predictions/lock.js';
import { isElimination, type PredictionMode } from '../predictions/modes.js';
import { toDate } from '../validation.js';
import { accounts, call, type SimAccount } from './accounts.js';
import { mapLimit } from './mapLimit.js';
import {
  createPlayer,
  createRandom,
  fakeTeamName,
  guessAnswer,
  guessBracket,
  guessWinner,
  playDuel,
  playFfa,
  type SimPlayer,
  type SimStat,
} from './play.js';

export type SimFormat =
  'single_elimination' | 'double_elimination' | 'round_robin' | 'swiss' | 'ffa';

export interface SimOptions {
  format: SimFormat;
  /** Participants : des joueurs, ou des équipes si `teamSize` est donné. */
  players: number;
  /** Joueurs par équipe (absent : tournoi en solo). */
  teamSize?: number;
  /** Mode de pronostic des étapes à élimination (par défaut : match par match). */
  predictionMode?: PredictionMode;
  spectators: number;
  /** fast : quelques dixièmes de seconde par match ; live : durée réaliste d'un match. */
  speed: 'fast' | 'live';
  /** Minutes avant le début : le public répond aux Pick'em pendant ce temps. */
  startInMinutes?: number;
  /** En temps réel : secondes pendant lesquelles un match prêt reste ouvert aux pronostics. */
  predictionWindowSeconds?: number;
  name?: string;
  visibility?: 'public' | 'invite';
  seed?: number;
  /** Questions Pick'em à poser (par défaut : toutes celles disponibles). */
  questions?: string[];
  /** Requêtes des spectateurs en vol en même temps (le test de charge l'augmente). */
  concurrency?: number;
  /** Donner un pseudo aux spectateurs (désactivé pour les tests de charge : quotas). */
  nameSpectators?: boolean;
  log?: (message: string) => void;
}

// Jeu fictif de la simulation (personnages inventés, aucune marque existante).
const GAME = {
  name: 'Arène Fictive (simulation)',
  kind: 'esport',
  stats: [
    {
      key: 'character',
      label: 'Personnage',
      type: 'choice',
      choices: [
        'Braise',
        'Givre',
        'Ronce',
        'Volt',
        'Ombre',
        'Rafale',
        'Granit',
        'Écho',
        'Nova',
        'Saphir',
      ],
    },
    { key: 'kills', label: 'Kills', type: 'number', choices: [] },
  ] satisfies (SimStat & { label: string })[],
};

const PHASES: Record<SimFormat, object[]> = {
  single_elimination: [{ name: 'Arbre', format: 'single_elimination', settings: { bestOf: 3 } }],
  double_elimination: [
    { name: 'Double élimination', format: 'double_elimination', settings: { bestOf: 3 } },
  ],
  round_robin: [{ name: 'Poules', format: 'round_robin', settings: { bestOf: 1, groupCount: 2 } }],
  swiss: [{ name: 'Ronde suisse', format: 'swiss', settings: { bestOf: 1 } }],
  ffa: [{ name: 'Manches', format: 'ffa', settings: { lobbySize: 8, ffaRounds: 3 } }],
};

export const FORMAT_NAMES: Record<SimFormat, string> = {
  single_elimination: 'Élimination simple',
  double_elimination: 'Double élimination',
  round_robin: 'Poules',
  swiss: 'Ronde suisse',
  ffa: 'FFA',
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Le jeu de la simulation, créé par l'API la première fois. */
async function simulationGame(admin: SimAccount) {
  const existing = await db.collection('games').where('name', '==', GAME.name).limit(1).get();
  if (existing.docs[0]) return existing.docs[0].id;
  const { id } = await call<{ id: string }>(admin, 'POST', '/games', GAME);
  return id;
}

interface MatchDoc {
  id: string;
  phaseId: string;
  round: number;
  bestOf: number;
  status: string;
  bye?: boolean;
  skipped?: boolean;
  bracketOnly?: boolean;
  startAt?: unknown;
  slots: { participantId: string | null }[];
}

export async function simulateTournament(options: SimOptions) {
  const log = options.log ?? console.log;
  const random = createRandom(options.seed ?? Date.now());
  const minutes = options.startInMinutes ?? 5;
  const startAt = new Date(Date.now() + minutes * 60_000);

  // 1. Comptes générés.
  const [admin] = await accounts('admin', 1);
  const teamSize = options.teamSize ?? 1;
  const isTeam = teamSize > 1;
  const players = await accounts('player', options.players * teamSize);
  const spectators = options.spectators > 0 ? await accounts('spectator', options.spectators) : [];
  log(`Comptes prêts : ${players.length} joueurs, ${spectators.length} spectateurs`);

  // 2. Tournoi, étapes et inscriptions.
  const gameId = await simulationGame(admin!);
  const name =
    options.name ??
    `[Simulation] ${FORMAT_NAMES[options.format]} — ${options.players} ${isTeam ? 'équipes' : 'joueurs'}`;
  const { id } = await call<{ id: string }>(admin!, 'POST', '/tournaments', {
    name,
    gameId,
    startAt: startAt.toISOString(),
    location: { mode: 'online' },
    visibility: options.visibility ?? 'public',
    description: 'Tournoi généré par le simulateur : joueurs, spectateurs et résultats fictifs.',
    participantType: isTeam ? 'team' : 'solo',
    ...(isTeam ? { teamSize: { min: teamSize, max: teamSize } } : {}),
    registration: { mode: 'open', maxParticipants: options.players },
  });
  await call(admin!, 'PUT', `/tournaments/${id}/phases`, PHASES[options.format]);
  if (options.predictionMode) {
    await call(admin!, 'PUT', `/tournaments/${id}/predictions/modes`, {
      mode: options.predictionMode,
    });
  }
  // Tournoi sur invitation : les joueurs s'inscrivent avec le code, comme avec le lien reçu.
  const { inviteCode } = await call<{ inviteCode: string | null }>(
    admin!,
    'GET',
    `/tournaments/${id}/admin`,
  );
  await mapLimit(players, 10, (player) =>
    call(player, 'PUT', '/me', { displayName: player.name, role: 'player' }),
  );
  // Un groupe de joueurs par participant : le premier est capitaine, les autres rejoignent
  // l'équipe avec le lien d'invitation, un par un (en solo, il n'y a que le premier).
  const teams = Array.from({ length: options.players }, (_, i) =>
    players.slice(i * teamSize, (i + 1) * teamSize),
  );
  await mapLimit(teams, 10, async ([captain, ...members]) => {
    const { inviteToken } = await call<{ inviteToken: string | null }>(
      captain!,
      'POST',
      `/tournaments/${id}/registrations`,
      {
        ...(isTeam ? { teamName: fakeTeamName(players.indexOf(captain!) / teamSize) } : {}),
        ...(inviteCode ? { inviteCode } : {}),
      },
    );
    for (const member of members) {
      await call(member, 'POST', `/tournaments/${id}/teams/join`, { token: inviteToken });
    }
  });
  log(`Tournoi créé : ${name} (${id})`);

  // 3. Niveau caché de chaque joueur inscrit.
  const participants = await db.collection('tournaments').doc(id).collection('participants').get();
  const characters = GAME.stats[0]!.choices;
  const sim = new Map<string, SimPlayer>(
    participants.docs.map((doc) => [doc.id, createPlayer(random, doc.id, characters)]),
  );

  // 4. Pick'em : toutes les questions disponibles, closes au début du tournoi.
  const available = (
    await call<{ id: string }[]>(admin!, 'GET', `/tournaments/${id}/pickems/available`)
  ).filter((q) => !options.questions || options.questions.includes(q.id));
  for (const question of available) {
    await call(admin!, 'POST', `/tournaments/${id}/pickems`, {
      questionId: question.id,
      points: 10,
      closesAt: startAt.toISOString(),
    });
  }
  const questions = available as unknown as (Parameters<typeof guessAnswer>[1] & { id: string })[];
  const concurrency = options.concurrency ?? 20;
  // Durée de chaque requête des spectateurs (test de charge).
  const answerTimes: number[] = [];
  const predictionTimes: number[] = [];
  const timed = async (times: number[], request: Promise<unknown>) => {
    const before = performance.now();
    await request;
    times.push(performance.now() - before);
  };
  await mapLimit(spectators, concurrency, async (spectator) => {
    if (options.nameSpectators !== false) {
      await call(spectator, 'PUT', '/me', { displayName: spectator.name, role: 'spectator' });
    }
    for (const question of questions) {
      const answer = guessAnswer(random, question, [...sim.values()]);
      await timed(
        answerTimes,
        call(spectator, 'PUT', `/tournaments/${id}/pickems/${question.id}/answer`, { answer }),
      );
    }
  });
  log(`${questions.length} Pick'em posés, ${spectators.length} spectateurs ont répondu`);

  // 5. Lancement, puis tous les matchs, tour après tour.
  // En temps réel, on attend l'heure de début : le public peut encore répondre aux Pick'em.
  if (options.speed === 'live' && startAt.getTime() > Date.now()) {
    log(`Début à ${startAt.toLocaleTimeString('fr-FR')} : le public peut répondre aux Pick'em`);
    await sleep(startAt.getTime() - Date.now());
  }
  await call(admin!, 'POST', `/tournaments/${id}/start`);
  log('Tournoi lancé');
  const phases = await db.collection('tournaments').doc(id).collection('phases').get();
  const formatOf = new Map(phases.docs.map((doc) => [doc.id, String(doc.data().format)]));

  // Arbres complets : avant le premier match de l'étape (seules les étapes déjà prêtes).
  if (options.predictionMode && options.predictionMode !== 'match') {
    const generated = await db.collection('tournaments').doc(id).collection('matches').get();
    for (const phase of phases.docs.filter((p) => isElimination(String(p.data().format)))) {
      const own = generated.docs
        .map((doc) => ({ ...(doc.data() as MatchDoc), id: doc.id }))
        .filter((m) => m.phaseId === phase.id);
      if (own.some((m) => m.round === 1 && !m.bye && m.slots.some((s) => !s.participantId)))
        continue;
      await mapLimit(spectators, concurrency, (spectator) =>
        call(spectator, 'PUT', `/tournaments/${id}/predictions/brackets/${phase.id}`, {
          picks: guessBracket(random, own, sim),
        }),
      );
      log(`${spectators.length} arbres complets pronostiqués (${String(phase.data().name)})`);
    }
  }

  const predictionWindow = options.predictionWindowSeconds ?? 60;
  if (options.speed === 'live')
    log(`Chaque match reste ouvert aux pronostics ${predictionWindow} s avant son appel`);
  let played = 0;
  // Durée de chaque saisie de résultat : elle inclut toute la chaîne (arbre, Pick'em…).
  const resultTimes: number[] = [];
  for (let idle = 0; idle < 5;) {
    const tournament = await db.collection('tournaments').doc(id).get();
    if (tournament.data()?.status === 'finished') break;
    const snapshot = await db.collection('tournaments').doc(id).collection('matches').get();
    const matches = snapshot.docs.map((doc) => ({ ...(doc.data() as MatchDoc), id: doc.id }));
    const playable = matches.filter(
      (m) =>
        m.status !== 'finished' && !m.bye && !m.skipped && m.slots.every((s) => s.participantId),
    );
    if (playable.length === 0) {
      idle++; // le moteur prépare la suite (ronde suisse suivante…)
      await sleep(1000);
      continue;
    }
    idle = 0;
    // Les matchs prêts se jouent en parallèle, comme dans une vraie salle.
    await Promise.all(
      playable.map(async (match) => {
        if (match.status === 'upcoming') {
          // Avant l'appel du match, les spectateurs pronostiquent (ensuite c'est verrouillé).
          // Un match dont l'heure prévue est passée est déjà fermé : pas de pronostic.
          const players = match.slots.map((s) => sim.get(s.participantId!)!);
          const locked = isMatchLocked(
            { status: match.status, startAt: toDate(match.startAt) },
            new Date(),
          );
          if (!locked && !match.bracketOnly) {
            await mapLimit(spectators, concurrency, (spectator) =>
              timed(
                predictionTimes,
                call(
                  spectator,
                  'PUT',
                  `/tournaments/${id}/predictions/${match.id}`,
                  guessWinner(random, players, match.bestOf),
                ),
              ),
            );
            // En temps réel, le vrai public (le jury en démo) a le temps de pronostiquer avant
            // l'appel du match, qui ferme les pronostics.
            if (options.speed === 'live') await sleep(predictionWindow * 1000);
          }
          await call(admin!, 'POST', `/tournaments/${id}/matches/${match.id}/call`);
        }
        const duration = options.speed === 'live' ? 60_000 + random() * 60_000 : 200;
        await sleep(duration);
        const ids = match.slots.map((s) => s.participantId!);
        const result =
          formatOf.get(match.phaseId) === 'ffa'
            ? playFfa(
                random,
                ids.map((pid) => sim.get(pid)!),
              )
            : playDuel(random, sim.get(ids[0]!)!, sim.get(ids[1]!)!, match.bestOf, GAME.stats);
        const before = performance.now();
        await call(admin!, 'PUT', `/tournaments/${id}/matches/${match.id}/result`, result);
        resultTimes.push(performance.now() - before);
        played++;
      }),
    );
    log(`${played} matchs joués`);
  }

  const final = (await db.collection('tournaments').doc(id).get()).data();
  if (final?.status !== 'finished') {
    throw new Error(`Le tournoi ${id} ne s'est pas terminé (aucun match jouable)`);
  }
  log(`Tournoi terminé : ${played} matchs, Pick'em résolus. Page : /tournois/${id}`);
  return {
    id,
    name,
    played,
    resultTimes,
    answerTimes,
    predictionTimes,
    startedAt: toDate(final.startedAt),
  };
}
