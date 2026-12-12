// Alta de un usuario de RECEPCIÓN desde la terminal (no hay registro en la app y Prisma Studio
// no sirve porque no genera el hash de la contraseña).
// Ejecutar: npm run create-user
// Limitación conocida: la contraseña se ve al teclearla (es un script local).
import "dotenv/config";
import { stdin as input, stdout as output } from "node:process";
import { createInterface } from "node:readline/promises";
import { PrismaPg } from "@prisma/adapter-pg";
import { z } from "zod";
import { PrismaClient, UserType } from "../generated/prisma/client.ts";
import { hashPassword } from "../backend/src/services/password.ts";

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

// Mismas reglas que el resto de la app: email en minúsculas y longitudes de la tabla users.
const newUserSchema = z
  .object({
    email: z.string().trim().toLowerCase().pipe(z.email().max(150)),
    firstName: z.string().trim().min(1).max(80),
    lastName: z
      .string()
      .trim()
      .max(120)
      .transform((s) => (s === "" ? null : s)),
    password: z.string().min(12).max(128),
    confirm: z.string(),
  })
  .refine((data) => data.password === data.confirm, {
    message: "Las contraseñas no coinciden",
    path: ["confirm"],
  });

async function main() {
  // Se leen las líneas con el iterador (guarda en buffer las que llegan antes de preguntar):
  // rl.question las perdería si la entrada llega de golpe, p. ej. por una tubería.
  const rl = createInterface({ input, output });
  const lines = rl[Symbol.asyncIterator]();
  const ask = async (prompt: string) => {
    output.write(prompt);
    const { value, done } = await lines.next();
    return done ? "" : String(value);
  };

  const answers = {
    email: await ask("Email: "),
    firstName: await ask("Nombre: "),
    lastName: await ask("Apellidos (opcional): "),
    password: await ask("Contraseña (mín. 12): "),
    confirm: await ask("Repite la contraseña: "),
  };
  rl.close();

  const result = newUserSchema.safeParse(answers);
  if (!result.success) {
    for (const issue of result.error.issues) {
      console.error(`- ${issue.path.join(".")}: ${issue.message}`);
    }
    process.exitCode = 1;
    return;
  }
  const { email, firstName, lastName, password } = result.data;

  // Sin distinguir mayúsculas, igual que el índice ux_users_email_lower. No se promociona
  // a un destinatario existente en silencio: eso se hace a mano y a propósito.
  const existing = await prisma.user.findFirst({
    where: { email: { equals: email, mode: "insensitive" } },
    select: { id: true },
  });
  if (existing) {
    console.error(`Ya existe un usuario con el email ${email} (id ${existing.id}).`);
    process.exitCode = 1;
    return;
  }

  const user = await prisma.user.create({
    data: {
      email,
      firstName,
      lastName,
      type: UserType.staff,
      isReception: true,
      active: true,
      passwordHash: await hashPassword(password),
    },
    select: { id: true, email: true },
  });
  console.log(`Usuario de recepción creado: ${user.email} (id ${user.id})`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
