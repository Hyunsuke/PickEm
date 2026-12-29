import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, as, auditActions, hours, store } from '../helpers/api.js';
import {
  createTournament,
  docsOf,
  matchAt as match,
  participantId,
  register,
  startedTournament,
} from './apiHelpers.js';

beforeEach(() => store.docs.clear());

describe('lancement', () => {
  it('le lancement génère l’arbre ; les exempts sont qualifiés d’office', async () => {
    const id = await startedTournament(3);
    const matches = docsOf(id, 'matches');
    expect(matches).toHaveLength(3);
    expect(matches.find((m) => m.bye)!.winnerId).toBe(participantId(id, 'U1'));
    expect(match(id, 2).slots[0].participantId).toBe(participantId(id, 'U1'));
    expect(store.docs.get(`tournaments/${id}`)!.status).toBe('ongoing');
  });

  it('les absents sont remplacés par la liste d’attente au lancement', async () => {
    const id = await createTournament({
      registration: { mode: 'open', maxParticipants: 2 },
      checkIn: { opensAt: hours(-1), closesAt: hours(1) },
    });
    await register(id, ['u1', 'u2', 'u3']);
    await request(app).post(`/tournaments/${id}/check-in`).set(as('u1'));
    await request(app).post(`/tournaments/${id}/check-in`).set(as('u3')); // en liste d'attente
    const res = await request(app).post(`/tournaments/${id}/start`).set(as('admin'));
    expect(res.status).toBe(200);
    const status = Object.fromEntries(docsOf(id, 'participants').map((p) => [p.name, p.status]));
    expect(status).toEqual({ U1: 'checked_in', U2: 'absent', U3: 'checked_in' });
  });

  it('il faut au moins 2 participants', async () => {
    const id = await createTournament();
    await register(id, ['u1']);
    const res = await request(app).post(`/tournaments/${id}/start`).set(as('admin'));
    expect(res.status).toBe(409);
    expect(docsOf(id, 'matches')).toHaveLength(0);
  });

  it('poules puis arbre : toutes les étapes sont générées, les places des qualifiés attendent les poules', async () => {
    const id = await createTournament({}, [
      { name: 'Poules', format: 'round_robin', settings: { groupCount: 2 } },
      {
        name: 'Phase finale',
        format: 'single_elimination',
        qualification: { fromPhase: 0, perGroup: 2, pairing: 'cross' },
      },
    ]);
    await register(id, ['u1', 'u2', 'u3', 'u4', 'u5', 'u6', 'u7', 'u8']);
    await request(app).post(`/tournaments/${id}/start`).set(as('admin'));
    const finalPhase = docsOf(id, 'phases').find((p) => p.name === 'Phase finale')!;
    const bracket = docsOf(id, 'matches').filter((m) => m.phaseId === finalPhase.id);
    expect(bracket).toHaveLength(3);
    expect(
      bracket.every((m) => m.slots.every((s: { participantId: null }) => s.participantId === null)),
    ).toBe(true);
    expect(docsOf(id, 'matches').filter((m) => m.phaseId !== finalPhase.id)).toHaveLength(12);
  });
});

describe('statistiques des manches', () => {
  const games = (winnerId: string, count = 2) =>
    Array.from({ length: count }, (_, i) => ({
      number: i + 1,
      winnerId,
      stats: [{ participantId: winnerId, key: 'character', value: 'Ryu' }],
    }));

  it('corriger un score sans ressaisir les manches garde les statistiques', async () => {
    const id = await startedTournament();
    const semi = match(id, 1, 0);
    const p1 = semi.slots[0].participantId;
    const save = (body: object) =>
      request(app).put(`/tournaments/${id}/matches/${semi.id}/result`).set(as('admin')).send(body);
    await save({ scores: [2, 1], games: games(p1, 3) });
    expect((await save({ scores: [2, 0] })).status).toBe(200);
    // 2-0 : la 3e manche n'existe plus, les deux autres restent.
    expect(match(id, 1, 0).games.map((g: { number: number }) => g.number)).toEqual([1, 2]);
    expect(match(id, 1, 0).games[0].stats[0].value).toBe('Ryu');
    // Une liste vide les efface : c'est un choix de l'admin.
    await save({ scores: [2, 0], games: [] });
    expect(match(id, 1, 0).games).toEqual([]);
  });

  it('double confirmation : les statistiques du premier joueur sont gardées si l’autre n’en donne pas', async () => {
    const id = await startedTournament();
    const semi = match(id, 1, 0);
    const p1 = semi.slots[0].participantId;
    const report = (user: string, body: object) =>
      request(app).post(`/tournaments/${id}/matches/${semi.id}/report`).set(as(user)).send(body);
    expect((await report('u1', { scores: [2, 0], games: games(p1) })).body.status).toBe(
      'waiting_confirmation',
    );
    expect((await report('u4', { scores: [2, 0], games: [] })).body.status).toBe('confirmed');
    expect(match(id, 1, 0).games).toHaveLength(2);
  });

  it('litige tranché sans statistiques : celles des déclarations sont gardées', async () => {
    const id = await startedTournament();
    const semi = match(id, 1, 0);
    const p1 = semi.slots[0].participantId;
    const path = `/tournaments/${id}/matches/${semi.id}`;
    await request(app)
      .post(`${path}/report`)
      .set(as('u1'))
      .send({ scores: [2, 0], games: games(p1) });
    await request(app)
      .post(`${path}/report`)
      .set(as('u4'))
      .send({ scores: [0, 2] });
    const res = await request(app)
      .post(`${path}/dispute/resolve`)
      .set(as('admin'))
      .send({ decision: 'Vidéo à l’appui', result: { scores: [2, 0] } });
    expect(res.status).toBe(200);
    expect(match(id, 1, 0).games).toHaveLength(2);
  });
});

describe('saisie et correction des scores', () => {
  it('un résultat fait avancer l’arbre ; une correction recalcule et est journalisée', async () => {
    const id = await startedTournament();
    const semi = match(id, 1, 0);
    const [p1, p4] = semi.slots.map((s: { participantId: string }) => s.participantId);

    const bad = await request(app)
      .put(`/tournaments/${id}/matches/${semi.id}/result`)
      .set(as('admin'))
      .send({ scores: [1, 0] });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toMatch(/BO3/);

    await request(app)
      .put(`/tournaments/${id}/matches/${semi.id}/result`)
      .set(as('admin'))
      .send({ scores: [2, 1] });
    await request(app)
      .put(`/tournaments/${id}/matches/${match(id, 1, 1).id}/result`)
      .set(as('admin'))
      .send({ scores: [2, 0] });
    const final = match(id, 2);
    expect(final.slots[0].participantId).toBe(p1);
    await request(app)
      .put(`/tournaments/${id}/matches/${final.id}/result`)
      .set(as('admin'))
      .send({ scores: [2, 0] });
    expect(store.docs.get(`tournaments/${id}`)!.status).toBe('finished');
    expect(docsOf(id, 'participants').find((p) => p.id === p1)!.placement).toBe(1);

    // Correction de la demi-finale : p4 l'avait en fait gagnée.
    await request(app)
      .put(`/tournaments/${id}/matches/${semi.id}/result`)
      .set(as('admin'))
      .send({ scores: [1, 2] });
    const corrected = match(id, 2);
    expect(corrected.slots[0].participantId).toBe(p4);
    expect(corrected.status).toBe('upcoming');
    expect(store.docs.get(`tournaments/${id}`)!.status).toBe('ongoing');
    expect(auditActions()).toEqual(
      expect.arrayContaining(['score_correction', 'result_invalidated']),
    );
  });

  it('statistiques de manche vérifiées avec la définition du jeu', async () => {
    const id = await startedTournament();
    const semi = match(id, 1, 0);
    const [a] = semi.slots.map((s: { participantId: string }) => s.participantId);
    const res = await request(app)
      .put(`/tournaments/${id}/matches/${semi.id}/result`)
      .set(as('admin'))
      .send({
        scores: [2, 0],
        games: [
          {
            number: 1,
            winnerId: a,
            stats: [{ participantId: a, key: 'character', value: 'Zangief' }],
          },
        ],
      });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/Zangief/);
  });

  it('un tournoi importé est en lecture seule', async () => {
    await store.db
      .collection('tournaments')
      .doc('startgg-1')
      .set({ readOnly: true, name: 'Import' });
    await store.db
      .collection('tournaments')
      .doc('startgg-1')
      .collection('matches')
      .doc('m1')
      .set({ phaseId: 'p', slots: [] });
    const res = await request(app)
      .put('/tournaments/startgg-1/matches/m1/result')
      .set(as('admin'))
      .send({ scores: [1, 0] });
    expect(res.status).toBe(403);
  });

  it('ronde suisse : la ronde suivante est générée quand la précédente est finie', async () => {
    const id = await createTournament({}, [
      { name: 'Suisse', format: 'swiss', settings: { swissRounds: 2 } },
    ]);
    await register(id, ['u1', 'u2', 'u3', 'u4']);
    await request(app).post(`/tournaments/${id}/start`).set(as('admin'));
    for (const m of docsOf(id, 'matches')) {
      await request(app)
        .put(`/tournaments/${id}/matches/${m.id}/result`)
        .set(as('admin'))
        .send({ scores: [1, 0] });
    }
    const standings = docsOf(id, 'phases')[0]!.standings;
    expect(standings[0].rows).toHaveLength(4);
    expect(standings[0].rows[0].points).toBe(3);
    const round2 = docsOf(id, 'matches').filter((m) => m.round === 2);
    expect(round2).toHaveLength(2);
    expect(round2.every((m) => m.roundName === 'Ronde 2' && m.reports && m.dispute === null)).toBe(
      true,
    );
  });

  it('poules puis arbre final : les qualifiés arrivent quand les poules sont finies', async () => {
    const id = await createTournament({}, [
      { name: 'Poules', format: 'round_robin', settings: { groupCount: 2 } },
      {
        name: 'Phase finale',
        format: 'single_elimination',
        qualification: { fromPhase: 0, perGroup: 2, pairing: 'cross' },
      },
    ]);
    await register(id, ['u1', 'u2', 'u3', 'u4', 'u5', 'u6', 'u7', 'u8']);
    await request(app).post(`/tournaments/${id}/start`).set(as('admin'));
    const phases = docsOf(id, 'phases');
    const finalPhase = phases.find((p) => p.name === 'Phase finale')!;
    expect(finalPhase.qualification.fromPhaseId).toBe(phases.find((p) => p.name === 'Poules')!.id);
    const bracket = () => docsOf(id, 'matches').filter((m) => m.phaseId === finalPhase.id);
    expect(bracket()).toHaveLength(3);
    expect(
      bracket().every((m) =>
        m.slots.every((s: { participantId: null }) => s.participantId === null),
      ),
    ).toBe(true);

    for (const m of docsOf(id, 'matches').filter((m) => m.phaseId !== finalPhase.id)) {
      await request(app)
        .put(`/tournaments/${id}/matches/${m.id}/result`)
        .set(as('admin'))
        .send({ scores: [1, 0] });
    }
    expect(
      bracket()
        .filter((m) => m.round === 1)
        .every((m) => m.slots.every((s: { participantId: string }) => s.participantId)),
    ).toBe(true);
    expect(docsOf(id, 'phases').find((p) => p.name === 'Poules')!.status).toBe('finished');
  });
});

describe('déclarations des joueurs et litiges', () => {
  it('double confirmation par les joueurs', async () => {
    const id = await startedTournament();
    const semi = match(id, 1, 0);
    const first = await request(app)
      .post(`/tournaments/${id}/matches/${semi.id}/report`)
      .set(as('u1'))
      .send({ scores: [2, 1] });
    expect(first.body.status).toBe('waiting_confirmation');
    const outsider = await request(app)
      .post(`/tournaments/${id}/matches/${semi.id}/report`)
      .set(as('u2'))
      .send({ scores: [2, 1] });
    expect(outsider.status).toBe(403);
    const second = await request(app)
      .post(`/tournaments/${id}/matches/${semi.id}/report`)
      .set(as('u4'))
      .send({ scores: [2, 1] });
    expect(second.body.status).toBe('confirmed');
    expect(match(id, 1, 0).status).toBe('finished');
  });

  it('désaccord → litige, puis l’admin tranche', async () => {
    const id = await startedTournament();
    const semi = match(id, 1, 0);
    await request(app)
      .post(`/tournaments/${id}/matches/${semi.id}/report`)
      .set(as('u1'))
      .send({ scores: [2, 1] });
    const res = await request(app)
      .post(`/tournaments/${id}/matches/${semi.id}/report`)
      .set(as('u4'))
      .send({ scores: [1, 2] });
    expect(res.body.status).toBe('disputed');
    expect(match(id, 1, 0).dispute.status).toBe('open');

    const resolved = await request(app)
      .post(`/tournaments/${id}/matches/${semi.id}/dispute/resolve`)
      .set(as('admin'))
      .send({ decision: 'Capture d’écran fournie par U1', result: { scores: [2, 1] } });
    expect(resolved.status).toBe(200);
    expect(match(id, 1, 0).dispute.status).toBe('resolved');
    expect(match(id, 1, 0).status).toBe('finished');
    expect(auditActions()).toContain('dispute_decision');
  });

  it('litige : la preuve doit être un lien http(s)', async () => {
    const id = await startedTournament();
    const semi = match(id, 1, 0);
    const res = await request(app)
      .post(`/tournaments/${id}/matches/${semi.id}/dispute`)
      .set(as('u1'))
      .send({ reason: 'Adversaire déconnecté', evidenceUrl: 'javascript:alert(1)' });
    expect(res.status).toBe(400);
    expect(res.body.fields.evidenceUrl).toBeDefined();
  });

  it('litige avec pièce jointe : visible par l’admin et les joueurs du match seulement', async () => {
    const id = await startedTournament();
    const semi = match(id, 1, 0); // U1 contre U4
    const png = Buffer.from('89504e470d0a1a0a', 'hex'); // en-tête d'un fichier PNG
    const opened = await request(app)
      .post(`/tournaments/${id}/matches/${semi.id}/dispute`)
      .set(as('u1'))
      .send({
        reason: 'Score faux, voir la capture',
        evidenceFile: { name: 'capture.png', type: 'image/png', data: png.toString('base64') },
      });
    expect(opened.status).toBe(201);
    expect(match(id, 1, 0).dispute.evidenceFile).toMatchObject({
      name: 'capture.png',
      type: 'image/png',
      size: png.length,
    });
    // Le contenu n'est pas dans le match (lisible par tous), seulement sa description.
    expect(JSON.stringify(match(id, 1, 0))).not.toContain(png.toString('base64'));

    const url = `/tournaments/${id}/matches/${semi.id}/dispute/evidence`;
    for (const user of ['admin', 'u1', 'u4']) {
      const res = await request(app).get(url).set(as(user));
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toBe('image/png');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(Buffer.from(res.body).equals(png)).toBe(true);
    }
    for (const user of ['u2', 'spectateur']) {
      expect((await request(app).get(url).set(as(user))).status).toBe(403);
    }
  });

  it('nouveau litige sur le même match : l’ancienne pièce jointe est supprimée', async () => {
    const id = await startedTournament();
    const semi = match(id, 1, 0);
    const file = (name: string) => ({
      name,
      type: 'image/png',
      data: Buffer.from(name).toString('base64'),
    });
    const evidence = () => [...store.docs.keys()].filter((k) => k.startsWith('disputeEvidence/'));
    const url = `/tournaments/${id}/matches/${semi.id}/dispute`;
    await request(app)
      .post(url)
      .set(as('u1'))
      .send({ reason: 'Premier litige, capture', evidenceFile: file('a.png') });
    const first = evidence();
    expect(first).toHaveLength(1);
    await request(app)
      .post(`${url}/resolve`)
      .set(as('admin'))
      .send({ decision: 'Résultat maintenu' });
    await request(app)
      .post(url)
      .set(as('u1'))
      .send({ reason: 'Second litige, capture', evidenceFile: file('b.png') });
    expect(evidence()).toHaveLength(1);
    expect(evidence()).not.toEqual(first);
  });

  it('pièce jointe refusée : format non accepté ou fichier trop lourd', async () => {
    const id = await startedTournament();
    const url = `/tournaments/${id}/matches/${match(id, 1, 0).id}/dispute`;
    const send = (evidenceFile: object) =>
      request(app)
        .post(url)
        .set(as('u1'))
        .send({ reason: 'Score faux, voir la pièce', evidenceFile });

    const svg = await send({ name: 'x.svg', type: 'image/svg+xml', data: 'PHN2Zz4=' });
    expect(svg.status).toBe(400);
    expect(svg.body.fields['evidenceFile.type']).toContain('PNG, JPEG, WebP ou PDF');

    const big = Buffer.alloc(500 * 1024 + 1).toString('base64');
    const heavy = await send({ name: 'grosse.png', type: 'image/png', data: big });
    expect(heavy.status).toBe(400);
    expect(heavy.body.fields.evidenceFile).toBe('500 Ko maximum');
    expect(match(id, 1, 0).dispute).toBeNull();
  });
});

describe('forfaits et disqualifications', () => {
  it('disqualification : forfait sur le match et sur les suivants', async () => {
    const id = await startedTournament();
    const semi = match(id, 1, 0);
    const p1 = semi.slots[0].participantId;
    await request(app)
      .put(`/tournaments/${id}/matches/${semi.id}/result`)
      .set(as('admin'))
      .send({ scores: [2, 0] });
    const res = await request(app)
      .post(`/tournaments/${id}/participants/${p1}/disqualify`)
      .set(as('admin'))
      .send({ reason: 'Triche avérée' });
    expect(res.status).toBe(200);
    await request(app)
      .put(`/tournaments/${id}/matches/${match(id, 1, 1).id}/result`)
      .set(as('admin'))
      .send({ scores: [2, 0] });
    const final = match(id, 2);
    expect(final.forfeit).toBe(true);
    expect(final.winnerId).not.toBe(p1);
  });

  it('forfait pour retard : l’adversaire gagne, c’est journalisé', async () => {
    const id = await startedTournament();
    const semi = match(id, 1, 0);
    const late = semi.slots[1].participantId;
    const res = await request(app)
      .post(`/tournaments/${id}/matches/${semi.id}/forfeit`)
      .set(as('admin'))
      .send({ participantId: late, reason: 'late' });
    expect(res.status).toBe(200);
    expect(match(id, 1, 0)).toMatchObject({
      forfeit: true,
      forfeitReason: 'late',
      winnerId: semi.slots[0].participantId,
    });
    expect(match(id, 2).slots[0].participantId).toBe(semi.slots[0].participantId);
    expect(auditActions()).toContain('forfeit');
  });
});

describe('planning', () => {
  it('planning : changement d’horaire notifié aux participants', async () => {
    const id = await startedTournament();
    const semi = match(id, 1, 0);
    await request(app)
      .patch(`/tournaments/${id}/matches/${semi.id}`)
      .set(as('admin'))
      .send({ startAt: hours(3), station: 'Table 4', durationMinutes: 30 });
    const notes = [...store.docs.entries()]
      .filter(([k]) => k.startsWith('notifications/'))
      .map(([, v]) => v);
    expect(
      notes
        .filter((n) => n.type === 'schedule_changed')
        .map((n) => n.userId)
        .sort(),
    ).toEqual(['u1', 'u4']);
    expect(match(id, 1, 0).station).toBe('Table 4');
  });

  it('horaire de tout un tour, appel d’un match', async () => {
    const id = await startedTournament();
    const res = await request(app)
      .patch(`/tournaments/${id}/matches/rounds/${match(id, 1).phaseId}/1`)
      .set(as('admin'))
      .send({ startAt: hours(1) });
    expect(res.body.updated).toBe(2);
    await request(app)
      .post(`/tournaments/${id}/matches/${match(id, 1).id}/call`)
      .set(as('admin'));
    expect(match(id, 1).status).toBe('ongoing');
    const final = await request(app)
      .post(`/tournaments/${id}/matches/${match(id, 2).id}/call`)
      .set(as('admin'));
    expect(final.status).toBe(409);
  });
});
