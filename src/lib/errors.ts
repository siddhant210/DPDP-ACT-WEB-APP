/** A message that is safe to show to the person using the app. */
export class UserError extends Error {
  constructor(message: string, public status = 400) { super(message) }
}
