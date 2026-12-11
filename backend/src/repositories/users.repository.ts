import { prisma } from '../db.js'
import type { CreateUserInput } from '../schemas/users.schema.js'

// Capa de acceso a datos: solo aquí se habla con Prisma.
export const usersRepository = {
  // Para la autenticación. Se busca sin distinguir mayúsculas (el índice único sobre
  // lower(email) está pendiente, ver plan sección 3).
  findByEmail: (email: string) =>
    prisma.user.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
      // Columnas de `users` que se usan: first_name, last_name, is_reception y active.
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        isReception: true,
        active: true,
      },
    }),

  search: (words: string[], limit?: number) =>
    prisma.user.findMany({
      where: {
        active: true,
        AND: words.map(word => ({
          OR: [
            { firstName: { contains: word, mode: 'insensitive' as const } },
            { lastName: { contains: word, mode: 'insensitive' as const } },
            { email: { contains: word, mode: 'insensitive' as const } },
          ],
        })),
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        type: true,
      },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
      take: limit,
    }),

  create: (data: CreateUserInput) =>
    prisma.user.create({
      data: { ...data, passwordHash: '!', isReception: false },
      select: { id: true, firstName: true, lastName: true, email: true, type: true },
    }),

  findById: (id: number) =>
    prisma.user.findUnique({
      where: { id },
      select: { id: true },
    }),
}
