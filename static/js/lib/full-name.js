// Nombre para mostrar de un usuario de la API. `lastName` puede venir null.
export function formatFullName({ firstName, lastName }) {
  return [firstName, lastName].filter(Boolean).join(' ')
}
