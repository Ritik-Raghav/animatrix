import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/prisma/client";

export * from "./generated/prisma/client";

export interface CreatePrismaOptions {
  connectionString: string;
  /** Pool size per process. */
  max?: number;
}

/** Creates a Prisma client backed by the `pg` driver adapter. One per process. */
export function createPrismaClient({ connectionString, max = 10 }: CreatePrismaOptions) {
  const adapter = new PrismaPg({ connectionString, max });
  return new PrismaClient({ adapter });
}

export type Database = ReturnType<typeof createPrismaClient>;
