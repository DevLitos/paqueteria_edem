import { Resend } from 'resend'
import { config } from '../config.js'
import { emailNotificationsRepository } from '../repositories/email-notifications.repository.js'

const resend = new Resend(config.RESEND_API_KEY)

// Plantilla del email: contiene solo el código.
const pickupCodeEmail = (code: string) => ({
  subject: 'Tienes un paquete en recepción',
  html: `<p>Tienes un paquete en recepción.</p><p>Código de recogida: <strong>${code}</strong></p>`,
})

export const notificationsService = {
  async sendPickupCode(packageId: number, to: string, code: string) {
    try {
      const { subject, html } = pickupCodeEmail(code)
      // Resend no lanza en errores de la API: los devuelve en `error`.
      const { error } = await resend.emails.send({
        from: config.EMAIL_FROM,
        to,
        subject,
        html,
      })
      if (error) throw new Error(error.message)
      await emailNotificationsRepository.create({
        packageId,
        status: 'sent',
        sentAt: new Date(),
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error'
      await emailNotificationsRepository
        .create({ packageId, status: 'failed', error: message })
        .catch(console.error)
    }
  },
}
