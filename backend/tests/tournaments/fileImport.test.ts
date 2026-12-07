import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import {
  parseCsv,
  parseCsvImport,
  parseJsonImport,
} from '../../src/tournaments/fileImport/parse.js';
import { app, as, store } from '../helpers/api.js';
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
});
