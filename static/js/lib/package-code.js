// El prefijo "P-" solo existe en el front: la API devuelve y recibe el id normal.
export function formatPackageCode(id) {
  return `P-${id}`
}
