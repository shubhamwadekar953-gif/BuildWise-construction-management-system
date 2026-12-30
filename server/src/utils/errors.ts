export interface FieldError {
  field: string;
  message: string;
}

export class AppError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code: string = 'ERROR',
    public readonly errors?: FieldError[],
  ) {
    super(message);
  }
}

export const badRequest = (m: string, errors?: FieldError[]) => new AppError(400, m, 'BAD_REQUEST', errors);
export const unauthorized = (m = 'Sign in to continue') => new AppError(401, m, 'UNAUTHORIZED');
export const forbidden = (m = 'You do not have permission to do this') => new AppError(403, m, 'FORBIDDEN');
export const notFound = (m = 'Record not found') => new AppError(404, m, 'NOT_FOUND');
export const conflict = (m: string) => new AppError(409, m, 'CONFLICT');
export const invalid = (errors: FieldError[], m = 'Please correct the highlighted fields') =>
  new AppError(422, m, 'VALIDATION_ERROR', errors);
