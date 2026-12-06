import { prisma } from '../db.js'

export const locationsRepository = {
  // Devuelve la ubicación o null si no existe.
  findById: (id: number) => prisma.location.findUnique({ where: { id } }),
}
