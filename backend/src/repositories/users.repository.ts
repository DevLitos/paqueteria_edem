import { prisma } from '../db.js'

// Capa de acceso a datos: solo aquí se habla con Prisma.
// Únicamente la consulta que necesita el proveedor mock.
export const usersRepository = {
  // En la BD el índice único es sobre lower(email): se busca sin distinguir mayúsculas.
  findByEmail: (email: string) =>
    prisma.user.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
      // Columnas de `users` que se usan: first_name, last_name, type, is_admin y active.
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        type: true,
        isAdmin: true,
        active: true,
      },
    }),

  findById: (id: number) =>
    prisma.user.findUnique({
      where: { id },
      select: { id: true },
    }),
}
