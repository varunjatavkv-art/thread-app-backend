import { randomBytes, scryptSync } from "node:crypto";
import JWT from "jsonwebtoken";
import { prismaClient } from "../../lib/db.js";

export interface CreateUserPayload {
  firstName: string;
  lastName?: string;
  email: string;
  password: string;
}
export interface GetUserTokenPayload {
  email: string;
  password: string;
}

class UserService {
  private static generateHash(salt: string, password: string) {
    const hashedPassword = scryptSync(password, salt, 64).toString("hex");
    return hashedPassword;
  }
  public static createUser(payload: CreateUserPayload) {
    const { firstName, lastName, email, password } = payload;
    const salt = randomBytes(16).toString("hex");

    const hashedPassword = UserService.generateHash(salt, password);

    return prismaClient.user.create({
      data: {
        firstName,
        lastName: lastName ?? null,
        email,
        password: hashedPassword,
        salt,
      },
    });
  }

  private static getUserByEmail(email: string) {
    return prismaClient.user.findUnique({ where: { email } });
  }

  public static async getUserToken(payload: GetUserTokenPayload) {
    const { email, password } = payload;
    const user = await UserService.getUserByEmail(email);
    if (!user) throw new Error("User Not Found");

    const userSalt = user.salt;
    const userHashPassword = UserService.generateHash(userSalt, password);

    if (userHashPassword !== user.password)
      throw new Error("Incorrect Password");

    // Generate Token
    const token = JWT.sign({ id: user.id, email: user.email }, "$uperm@n");
    return token;
  }

  public static decodeJWTToken(token: string) {
    return JWT.verify(token, "$uperm@n");
  }

  public static getUserbyId(id: string) {
    return prismaClient.user.findUnique({ where: { id } });
  }
}

export default UserService;
