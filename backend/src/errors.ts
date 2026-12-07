/**
 * Erreur avec un code HTTP. La lancer depuis n'importe quelle route : le gestionnaire
 * d'erreurs de app.ts renvoie { error: message } avec ce code, et `fields`
 * ({ champ: message }) quand l'erreur concerne des champs précis d'un formulaire.
 */
export class HttpError extends Error {
  status: number;
  fields?: Record<string, string>;

  constructor(status: number, message: string, fields?: Record<string, string>) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}
