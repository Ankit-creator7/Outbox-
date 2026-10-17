import { User as PrismaUser } from "@prisma/client";

declare global {
  namespace Express {
    // Extend Express.User with our Prisma User
    interface User extends PrismaUser {}
  }
}

export type SafeUser = Omit<PrismaUser, "createdAt" | "updatedAt"> & {
  createdAt: string;
  updatedAt: string;
};
