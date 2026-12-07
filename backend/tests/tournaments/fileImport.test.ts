import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import {
  parseCsv,
  parseCsvImport,
  parseJsonImport,
} from '../../src/tournaments/fileImport/parse.js';
import { app, as, auditActions, store } from '../helpers/api.js';
import { createTournament, docsOf } from './apiHelpers.js';

beforeEach(() => store.docs.clear());

describe('lecture des fichiers', () => {
  it('CSV : guillemets, virgules dans un champ, point-virgule comme séparateur', () => {
    expect(parseCsv('a,"b, c","d ""e"""\n1,2,3')).toEqual([
      ['a', 'b, c', 'd "e"'],
      ['1', '2', '3'],
    ]);
    expect(parseCsv('a;b\r\n1;2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });

  it('CSV : erreurs signalées ligne par ligne', () => {
    const parsed = parseCsvImport(
      'type,name,seed,participant1,participant2,score1,score2\n' +
        'participant,Alpha,1,,,,\n' +
        'participant,,x,,,,\n' +
        'result,,,Alpha,Beta,2,\n' +
        'match,,,,,,\n',
    );
    expect(parsed.participants.map((p) => p.name)).toEqual(['Alpha', '']);
    expect(parsed.errors.map((e) => e.location)).toEqual([
      'ligne 3',
      'ligne 3',
      'ligne 4',
      'ligne 5',
    ]);
  });

  it('JSON : participants, résultats en duel et en FFA', () => {
    const parsed = parseJsonImport(
      JSON.stringify({
        participants: [{ name: 'A', seed: 1, members: ['x', 'y'], fields: { rang: 'Or' } }],
        results: [
          { phase: 'Arbre', participants: ['A', 'B'], scores: [2, 1] },
          { phase: 'FFA', ranking: ['A', 'B', 'C'] },
          { phase: 'Arbre', participants: ['A'] },
        ],
      }),
    );
    expect(parsed.participants[0]).toMatchObject({ name: 'A', seed: 1, members: ['x', 'y'] });
    expect(parsed.results).toHaveLength(2);
    expect(parsed.errors).toEqual([
      { location: 'results[2]', message: expect.stringContaining('Attendu') },
    ]);
    expect(parseJsonImport('{').errors[0]!.message).toMatch(/JSON invalide/);
  });
});

describe('import dans un tournoi', () => {
  const participantsCsv =
    'type,name,seed,field:rang\n' +
    'participant,Alpha,1,Or\n' +
    'participant,Beta,2,Or\n' +
    'participant,Gamma,3,Or\n' +
    'participant,Delta,4,Or\n';

  const tournament = () =>
    createTournament(
      { customFields: [{ key: 'rang', label: 'Rang', type: 'choice', choices: ['Or', 'Argent'] }] },
      [{ name: 'Arbre', format: 'single_elimination', settings: { seeding: 'manual' } }],
    );

  it('aperçu : changements listés, rien n’est écrit', async () => {
    const id = await tournament();
    const res = await request(app)
      .post(`/tournaments/${id}/file-imports/preview`)
      .set(as('admin'))
      .send({ format: 'csv', content: participantsCsv });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      errors: [],
      participantsAdded: ['Alpha', 'Beta', 'Gamma', 'Delta'],
    });
    expect(docsOf(id, 'participants')).toHaveLength(0);
  });

  it('aperçu : champ personnalisé invalide et doublon signalés à leur ligne', async () => {
    const id = await tournament();
    const res = await request(app)
      .post(`/tournaments/${id}/file-imports/preview`)
      .set(as('admin'))
      .send({
        format: 'csv',
        content: 'type,name,field:rang\nparticipant,A,Bronze\nparticipant,A,Or\n',
      });
    expect(res.body.errors).toEqual([
      { location: 'ligne 2', message: expect.stringContaining('Or, Argent') },
      { location: 'ligne 3', message: '« A » apparaît deux fois dans le fichier' },
    ]);
  });

  it('import refusé tant qu’il reste des erreurs', async () => {
    const id = await tournament();
    const refused = await request(app)
      .post(`/tournaments/${id}/file-imports`)
      .set(as('admin'))
      .send({ format: 'csv', content: 'type,name,field:rang\nparticipant,A,Bronze\n' });
    expect(refused.status).toBe(400);
    expect(refused.body.errors).toHaveLength(1);
    expect(docsOf(id, 'participants')).toHaveLength(0);
  });

  it('participants puis résultats d’un tournoi joué hors ligne, même mécanique qu’une saisie', async () => {
    const id = await tournament();
    await request(app)
      .post(`/tournaments/${id}/file-imports`)
      .set(as('admin'))
      .send({ format: 'csv', content: participantsCsv });
    expect(docsOf(id, 'participants')).toHaveLength(4);
    await request(app).post(`/tournaments/${id}/start`).set(as('admin'));

    // La finale dépend des demi-finales du même fichier : elles sont rejouées dans l'ordre.
    const results = {
      results: [
        { phase: 'Arbre', participants: ['Alpha', 'Delta'], scores: [1, 0] },
        { phase: 'Arbre', participants: ['Gamma', 'Beta'], scores: [0, 1] },
        { phase: 'Arbre', participants: ['Beta', 'Alpha'], scores: [1, 0] },
      ],
    };
    const res = await request(app)
      .post(`/tournaments/${id}/file-imports`)
      .set(as('admin'))
      .send({ format: 'json', content: JSON.stringify(results) });
    expect(res.status).toBe(201);
    expect(res.body.results.map((r: { summary: string }) => r.summary)).toEqual([
      'Demi-finales : Alpha 1-0 Delta',
      'Demi-finales : Gamma 0-1 Beta',
      'Finale : Beta 1-0 Alpha',
    ]);
    expect(store.docs.get(`tournaments/${id}`)!.status).toBe('finished');
    const beta = docsOf(id, 'participants').find((p) => p.name === 'Beta')!;
    expect(beta.placement).toBe(1);
    expect(auditActions()).toContain('file_import');

    // Annulation : retour à l'état d'avant l'import des résultats.
    const undo = await request(app)
      .post(`/tournaments/${id}/file-imports/${res.body.importId}/undo`)
      .set(as('admin'));
    expect(undo.status).toBe(200);
    expect(docsOf(id, 'matches').filter((m) => m.status === 'finished' && !m.bye)).toHaveLength(0);
    expect(store.docs.get(`tournaments/${id}`)!.status).toBe('ongoing');
  });

  it('résultat d’un match qui n’existe pas : erreur claire', async () => {
    const id = await tournament();
    await request(app)
      .post(`/tournaments/${id}/file-imports`)
      .set(as('admin'))
      .send({ format: 'csv', content: participantsCsv });
    await request(app).post(`/tournaments/${id}/start`).set(as('admin'));
    const res = await request(app)
      .post(`/tournaments/${id}/file-imports/preview`)
      .set(as('admin'))
      .send({
        format: 'csv',
        content:
          'type,phase,participant1,participant2,score1,score2\nresult,Arbre,Alpha,Beta,1,0\n',
      });
    expect(res.body.errors).toEqual([
      { location: 'ligne 2', message: expect.stringContaining('Aucun match entre Alpha et Beta') },
    ]);
  });

  it('les fichiers d’exemple de la documentation s’importent sans erreur', async () => {
    const example = (name: string) =>
      readFileSync(new URL(`../../../docs/exemples/${name}`, import.meta.url), 'utf8');
    const id = await createTournament(
      {
        participantType: 'team',
        teamSize: { min: 3, max: 3 },
        customFields: [
          { key: 'rang', label: 'Rang', type: 'choice', choices: ['Or', 'Platine', 'Argent'] },
        ],
      },
      [{ name: 'Arbre', format: 'single_elimination', settings: { seeding: 'manual', bestOf: 3 } }],
    );
    const participants = await request(app)
      .post(`/tournaments/${id}/file-imports`)
      .set(as('admin'))
      .send({ format: 'csv', content: example('import-participants.csv') });
    expect(participants.status).toBe(201);
    await request(app).post(`/tournaments/${id}/start`).set(as('admin'));
    const results = await request(app)
      .post(`/tournaments/${id}/file-imports`)
      .set(as('admin'))
      .send({ format: 'json', content: example('import-resultats.json') });
    expect(results.status).toBe(201);
    expect(docsOf(id, 'participants').find((p) => p.placement === 1)!.name).toBe('Les Rapides');
  });
});
