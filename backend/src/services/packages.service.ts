import { NotFoundError } from '../errors/app-error.js'
import { locationsRepository } from '../repositories/locations.repository.js'
import { packagesRepository } from '../repositories/packages.repository.js'
import { usersRepository } from '../repositories/users.repository.js'
import type { CreatePackageInput } from '../schemas/packages.schema.js'
import { notificationsService } from './notifications.service.js'
import {
  PICKUP_CODE_TTL_MS,
  generatePickupCode,
  hashPickupCode,
} from './pickup-code.js'

const MAX_ATTEMPTS = 3
const newExpiry = () => new Date(Date.now() + PICKUP_CODE_TTL_MS)
// P2002 = violación de unicidad: ese código ya existía, se genera otro.
const isUniqueViolation = (err: unknown) =>
  (err as { code?: string } | null)?.code === 'P2002'

export const packagesService = {
  // POST /packages. `receptorId` = id del usuario autenticado (req.user.sub), que queda como
  // quien recibió el paquete.
  async create(input: CreatePackageInput, receptorId: number) {
    const owner = await usersRepository.findById(input.ownerId)
    if (!owner) throw new NotFoundError('Owner') // 404: el destinatario no existe

    const location = await locationsRepository.findById(input.locationId)
    if (!location) throw new NotFoundError('Location') // 404

    for (let attempt = 1; ; attempt++) {
      const code = generatePickupCode()
      try {
        const created = await packagesRepository.createWithPickupCode(
          { ...input, receptorId },
          hashPickupCode(code),
          newExpiry(),
        )
        // Tras el commit y sin await: el email no retrasa ni rompe la respuesta.
        void notificationsService.sendPickupCode(
          created.id,
          created.owner.email,
          code,
        )
        return created // el código NO se devuelve en la respuesta HTTP
      } catch (err) {
        if (isUniqueViolation(err) && attempt < MAX_ATTEMPTS) continue
        throw err
      }
    }
  },

  // GET /packages/:id
  async getById(id: number) {
    const found = await packagesRepository.findById(id)
    if (!found) throw new NotFoundError('Package') // 404
    return found
  },

  // POST /packages/:id/resend-notification
  async resendNotification(id: number) {
    const pkg = await packagesRepository.findById(id)
    if (!pkg) throw new NotFoundError('Package')

    for (let attempt = 1; ; attempt++) {
      const code = generatePickupCode()
      try {
        await packagesRepository.replacePickupCode(
          id,
          hashPickupCode(code),
          newExpiry(),
        )
        void notificationsService.sendPickupCode(pkg.id, pkg.owner.email, code)
        return
      } catch (err) {
        if (isUniqueViolation(err) && attempt < MAX_ATTEMPTS) continue
        throw err
      }
    }
  },
}
