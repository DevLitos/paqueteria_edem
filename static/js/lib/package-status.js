// Nombre en español de los estados de un paquete (la API usa `stored` y `delivered`).
const STATUS_LABELS = {
  stored: 'Guardado',
  delivered: 'Entregado',
}

export function formatPackageStatus(status) {
  return STATUS_LABELS[status] ?? status
}
