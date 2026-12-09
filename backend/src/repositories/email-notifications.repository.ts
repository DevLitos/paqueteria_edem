import { prisma } from '../db.js'

export const emailNotificationsRepository = {
  create: (data: {
    packageId: number
    status: 'sent' | 'failed'
    sentAt?: Date
    error?: string
  }) => prisma.emailNotification.create({ data }),
}
