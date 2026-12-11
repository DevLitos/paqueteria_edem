import { z } from 'zod'

// POST /packages: qué datos manda recepción al dar de alta un paquete.
export const createPackageSchema = z.object({
  ownerId: z.number().int().positive(), // destinatario (debe existir en users)
  locationId: z.number().int().positive(), // dónde se guarda (debe existir en locations)
  sender: z.string().trim().min(1).max(150).optional(), // remitente
})

// GET /packages/:id: el id llega como texto en la URL, se convierte a número entero positivo.
export const packageIdParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
})

export const updatePackageLocationSchema = z.strictObject({
  locationId: z.number().int().positive(),
})

export const pickupCodeSchema = z.object({
  code: z.string().regex(/^\d{7}$/),
})

// Tipo del body del alta, derivado del esquema.
export type CreatePackageInput = z.infer<typeof createPackageSchema>
