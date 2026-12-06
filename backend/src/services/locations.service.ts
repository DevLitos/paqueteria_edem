import { locationsRepository } from '../repositories/locations.repository.js'

export const locationsService = {
  
  list() {
    return locationsRepository.findAll()
  },
}
