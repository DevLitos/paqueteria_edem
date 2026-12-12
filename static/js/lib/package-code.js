// El prefijo "P-" solo existe en el front: la API devuelve y recibe el id normal.
export function formatPackageCode(id) {
  return `P-${id}`
}

// Mayor id que admite la BD (Int de Postgres): más allá, el back respondería 400.
const MAX_PACKAGE_ID = 2_147_483_647

/**
 * Lee lo que escribe recepción ("P-34", "p-34", "34", con espacios alrededor) y devuelve el id.
 * @param {string} text
 * @returns {number | null} null si no es un código válido.
 */
export function parsePackageCode(text) {
  const match = /^\s*(?:P-)?(\d+)\s*$/i.exec(text)
  if (!match) return null
  const id = Number(match[1])
  return id >= 1 && id <= MAX_PACKAGE_ID ? id : null
}
