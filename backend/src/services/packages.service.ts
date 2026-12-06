import { NotFoundError } from '../errors/app-error.js'
import { locationsRepository } from '../repositories/locations.repository.js'
import { packagesRepository } from '../repositories/packages.repository.js'
import { usersRepository } from '../repositories/users.repository.js'

interface CreatePackageInput {
  ownerId: number
  locationId: number
  trackingCode?: string | undefined
  sender?: string | undefined
}

export const packagesService = {
  // POST /packages. `receptorId` = id del usuario autenticado (req.user.sub), que queda como
  // quien recibió el paquete y como autor del evento "received".
  async create(input: CreatePackageInput, receptorId: number) {
    const owner = await usersRepository.findById(input.ownerId)
    if (!owner) throw new NotFoundError('Owner') // error 404: el destinatario no existe

    const location = await locationsRepository.findById(input.locationId)
    if (!location) throw new NotFoundError('Location') // error 404

    return packagesRepository.createWithReceivedEvent({ ...input, receptorId })
  },

  // GET /packages/:id
  async getById(id: number) {
    const found = await packagesRepository.findById(id)
    if (!found) throw new NotFoundError('Package') // error 404
    return found
  },
}
