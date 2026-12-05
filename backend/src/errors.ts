/**
 * Erreur avec un code HTTP. La lancer depuis n'importe quelle route : le gestionnaire
 * d'erreurs de app.ts renvoie { error: message } avec ce code.
 */
export class HttpError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
