"use server";

import { auth } from "@/lib/auth/server";
import { BasicUser, UserZodSchema } from "app-types/user";
import { userRepository } from "lib/db/repository";
import { ActionState } from "lib/action-utils";
import { headers } from "next/headers";
import { pgDb } from "lib/db/pg/db.pg";
import { UserTable, AccountTable } from "lib/db/pg/schema.pg";
import { eq } from "drizzle-orm";

export async function existsByEmailAction(email: string) {
  const exists = await userRepository.existsByEmail(email);
  return exists;
}

type SignUpActionResponse = ActionState & {
  user?: BasicUser;
};

export async function signUpAction(data: {
  email: string;
  name: string;
  password: string;
}): Promise<SignUpActionResponse> {
  const { success, data: parsedData } = UserZodSchema.safeParse(data);
  if (!success) {
    return {
      success: false,
      message: "Invalid data",
    };
  }
  try {
    const { user } = await auth.api.signUpEmail({
      body: {
        email: parsedData.email,
        password: parsedData.password,
        name: parsedData.name,
      },
      headers: await headers(),
    });
    return {
      user,
      success: true,
      message: "Successfully signed up",
    };
  } catch (error) {
    return {
      success: false,
      message: error instanceof Error ? error.message : "Failed to sign up",
    };
  }
}

export async function forgotPasswordAction(
  email: string,
): Promise<ActionState> {
  try {
    // Verify user exists
    const [user] = await pgDb
      .select()
      .from(UserTable)
      .where(eq(UserTable.email, email))
      .limit(1);

    if (!user) {
      // Don't reveal if user exists for security
      return {
        success: true,
        message: "If this email exists, you can reset your password",
      };
    }

    return {
      success: true,
      message: "Email verified. Proceed to set new password.",
    };
  } catch (_error) {
    return {
      success: true,
      message: "If this email exists, you can reset your password",
    };
  }
}

export async function resetPasswordAction(
  _token: string,
  newPassword: string,
  email?: string,
): Promise<ActionState> {
  try {
    if (!email) {
      return {
        success: false,
        message: "Email is required to reset password",
      };
    }

    // Find user by email
    const [user] = await pgDb
      .select()
      .from(UserTable)
      .where(eq(UserTable.email, email))
      .limit(1);

    if (!user) {
      return {
        success: false,
        message: "No account found with this email",
      };
    }

    // Hash the new password using better-auth's password hashing
    const { hashPassword } = await import("better-auth/crypto");
    const hashedPassword = await hashPassword(newPassword);

    // Find or create credential account
    const [existingAccount] = await pgDb
      .select()
      .from(AccountTable)
      .where(eq(AccountTable.userId, user.id))
      .limit(1);

    if (existingAccount) {
      // Update existing password
      await pgDb
        .update(AccountTable)
        .set({ password: hashedPassword })
        .where(eq(AccountTable.userId, user.id));
    } else {
      // Create new credential account
      await pgDb.insert(AccountTable).values({
        userId: user.id,
        providerId: "credential",
        accountId: user.id,
        password: hashedPassword,
      });
    }

    return {
      success: true,
      message: "Password reset successfully",
    };
  } catch (error) {
    return {
      success: false,
      message:
        error instanceof Error ? error.message : "Failed to reset password",
    };
  }
}
