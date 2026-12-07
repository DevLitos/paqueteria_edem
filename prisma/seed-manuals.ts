import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, UserType } from "../generated/prisma/client.ts";

const NO_PASSWORD = "!";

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

// Tiene que coincidir con DEMO_USER_EMAIL (config.ts y .env.example), si no requireAuth da 401.
const demoUser: SeedUser = {
  firstName: "Recepción",
  lastName: "Demo",
  email: "recepcion@paqueteria.local",
  type: UserType.staff,
  phone: null,
  isReception: true, // único rol que puede entrar en la app
};

const recipients: SeedUser[] = [
  { firstName: "Lucía", lastName: "Martín", email: "lucia.martin@example.com", type: UserType.student, phone: "+34600000001", isReception: false },
  { firstName: "Javier", lastName: "Soler", email: "javier.soler@example.com", type: UserType.student, phone: "+34600000002", isReception: false },
  { firstName: "Marta", lastName: "Ibáñez", email: "marta.ibanez@example.com", type: UserType.entrepreneur, phone: "+34600000003", isReception: false },
  { firstName: "Pablo", lastName: "Vidal", email: "pablo.vidal@example.com", type: UserType.staff, phone: null, isReception: false },
];

const locationCodes = ["A1", "A2", "A3", "B1", "B2", "B3", "C1", "C2", "SUELO"];

async function main() {
  await prisma.$transaction(async (tx) => {
    for (const user of [demoUser, ...recipients]) {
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

  console.log(`Seed OK: ${1 + recipients.length} usuarios, ${locationCodes.length} ubicaciones`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
