import { plainError } from '../../data/errors';

export const failureText = (error: unknown) =>
  plainError(error, 'That did not work. Please try again.');
