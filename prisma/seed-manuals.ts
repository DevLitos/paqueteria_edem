// Seed de desarrollo. Idempotente: se puede ejecutar varias veces seguidas.
// Ejecutar: npm run seed (necesita SEED_RECEPTION_PASSWORD en .env).
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, UserType } from "../generated/prisma/client.ts";
import { hashPassword } from "../backend/src/services/password.ts";

const NO_PASSWORD = "!"; // los destinatarios nunca tienen contraseña
const MIN_PASSWORD_LENGTH = 12;

// La contraseña del personal de recepción sale del entorno, nunca del repo.
function readSeedPassword(): string {
  const password = process.env.SEED_RECEPTION_PASSWORD;
  if (!password || password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(
      `Define SEED_RECEPTION_PASSWORD en .env (mínimo ${MIN_PASSWORD_LENGTH} caracteres)`,
    );
  }
  return password;
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

type SeedUser = {
  firstName: string;
  lastName: string | null;
  email: string;
  type: UserType;
  phone: string | null;
  isReception: boolean;
};

type SeedReceptionUser = SeedUser & { active: boolean };

// Personal de recepción (único rol que puede entrar en la app). Todos con SEED_RECEPTION_PASSWORD.
const receptionUsers: SeedReceptionUser[] = [
  { firstName: "Recepción", lastName: "Demo", email: "recepcion@paqueteria.local", type: UserType.staff, phone: null, isReception: true, active: true },
  { firstName: "Recepción", lastName: "Tarde", email: "recepcion2@paqueteria.local", type: UserType.staff, phone: null, isReception: true, active: true },
];

// Usuario de recepción dado de baja: con la contraseña correcta, el login responde 403.
// Es la única forma de probar ese caso (los destinatarios no tienen contraseña), así que
// solo existe fuera de producción.
if (process.env.NODE_ENV !== "production") {
  receptionUsers.push({ firstName: "Recepción", lastName: "Baja", email: "recepcion.baja@paqueteria.local", type: UserType.staff, phone: null, isReception: true, active: false });
}

const recipients: SeedUser[] = [
  { firstName: "Lucía", lastName: "Martín", email: "lucia.martin@example.com", type: UserType.student, phone: "+34600000001", isReception: false },
  { firstName: "Javier", lastName: "Soler", email: "javier.soler@example.com", type: UserType.student, phone: "+34600000002", isReception: false },
  { firstName: "Marta", lastName: "Ibáñez", email: "marta.ibanez@example.com", type: UserType.entrepreneur, phone: "+34600000003", isReception: false },
  { firstName: "Pablo", lastName: "Vidal", email: "pablo.vidal@example.com", type: UserType.staff, phone: null, isReception: false },
];

const locationCodes = ["A1", "A2", "A3", "B1", "B2", "B3", "C1", "C2", "SUELO"];

async function main() {
  // Una sola vez: Argon2 es lento a propósito. Fuera de la transacción para no alargarla.
  const receptionHash = await hashPassword(readSeedPassword());

  await prisma.$transaction(async (tx) => {
    // `update` también pone el hash: relanzar el seed actualiza la contraseña. El `active`
    // de cada uno sale de la lista (no se fuerza a true: reactivaría al usuario de baja).
    for (const user of receptionUsers) {
      const { email, ...data } = user;
      await tx.user.upsert({
        where: { email },
        update: { ...data, passwordHash: receptionHash },
        create: { email, ...data, passwordHash: receptionHash },
      });
    }

    for (const user of recipients) {
      const { email, ...data } = user;
      await tx.user.upsert({
        where: { email },
        update: { ...data, active: true },
        create: { email, ...data, passwordHash: NO_PASSWORD },
      });
    }

    for (const code of locationCodes) {
      await tx.location.upsert({
        where: { code },
        update: {},
        create: { code },
      });
    }
  });

  console.log(
    `Seed OK: ${receptionUsers.length} de recepción, ${recipients.length} destinatarios, ${locationCodes.length} ubicaciones`,
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
