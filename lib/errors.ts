/** An expected failure whose message is safe to show to the user or the model. */
export class AppError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}
