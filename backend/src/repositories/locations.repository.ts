import { prisma } from '../db.js'

export const locationsRepository = {
  
  findAll: () =>
    prisma.location.findMany({
      select: { id: true, code: true },
      orderBy: { code: 'asc' },
    }),

  // Devuelve la ubicación o null si no existe.
  findById: (id: number) => prisma.location.findUnique({ where: { id } }),
}
