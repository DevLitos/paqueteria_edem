// Errores de dominio con su código HTTP. El errorHandler los traduce a respuestas.
export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
  ) {
    super(message)
    this.name = new.target.name
  }
}

export class NotFoundError extends AppError {
  constructor(resource: string) {
    super(404, `${resource} not found`)
  }
}

export class ConflictError extends AppError {
  constructor(message: string) {
    super(409, message)
  }
}

export class GoneError extends AppError {
  constructor(message: string) {
    super(410, message)
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Unauthorized') {
    super(401, message)
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Forbidden') {
    super(403, message)
  }
}

// Funcionalidad prevista pero sin implementar.
export class NotImplementedError extends AppError {
  constructor(message = 'Not implemented') {
    super(501, message)
  }
}
