import {
  BadRequestException,
  InternalServerErrorException,
  NotFoundException,
} from "../nest";
import { Prisma } from "../generated/prisma";
import { PrismaService } from "../prisma/prisma.service";
type CreateUserDto = { email: string };
import { nameFromEmail } from "./name-from-email";
import { langToDb } from "./user-response";
import type { UpdateUserInput as UpdateUserDto } from "@/shared";

export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async create(createUserDto: CreateUserDto) {
    try {
      // The per-(user, provider) UserEncryptionKey is provisioned lazily on the
      // first `POST /integrations` for that provider (see IntegrationsService),
      // not here — a user who never connects a DLU account never gets one.
      return await this.prisma.user.create({
        data: {
          ...createUserDto,
          name: nameFromEmail(createUserDto.email),
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      )
        throw new BadRequestException("Email already exists");
      throw new InternalServerErrorException();
    }
  }

  async update(id: string, updateUserDto: UpdateUserDto) {
    const { onboarded, ...rest } = updateUserDto;
    try {
      if (onboarded) {
        // Idempotent: only the first completion stamps the time.
        await this.prisma.user.updateMany({
          where: { id, onboardedAt: null },
          data: { onboardedAt: new Date() },
        });
      }
      return await this.prisma.user.update({
        where: { id },
        data: {
          ...rest,
          lang: updateUserDto.lang ? langToDb(updateUserDto.lang) : undefined,
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2025"
      )
        throw new NotFoundException("Cannot find user with the given id");
      throw new InternalServerErrorException();
    }
  }

  /** Turns the phone calendar on or off. */
  async setCalendarTarget(userId: string, target: "NONE" | "DEVICE") {
    return this.prisma.user.update({
      where: { id: userId },
      data: { calendarTarget: target },
    });
  }

  async findByEmail(email: string) {
    try {
      return await this.prisma.user.findUnique({ where: { email } });
    } catch {
      throw new InternalServerErrorException();
    }
  }

  async findById(id: string) {
    try {
      return await this.prisma.user.findUnique({ where: { id } });
    } catch {
      throw new InternalServerErrorException();
    }
  }

  async remove(id: string) {
    try {
      await this.prisma.user.delete({ where: { id } });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2025"
      )
        throw new NotFoundException("User with that id does not exist");
      throw new InternalServerErrorException();
    }
  }
}
