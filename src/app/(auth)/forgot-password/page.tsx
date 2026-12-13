"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Loader, ArrowLeft, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import {
  forgotPasswordAction,
  resetPasswordAction,
} from "@/app/api/auth/actions";
import {
  passwordSchema,
  passwordRequirementsText,
} from "lib/validations/password";

export default function ForgotPasswordPage() {
  const [step, setStep] = useState<"email" | "password" | "done">("email");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSendReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;

    setLoading(true);
    const result = await forgotPasswordAction(email.trim());
    setLoading(false);

    if (result?.success) {
      setStep("password");
    } else {
      toast.error(result?.message || "Email not found");
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();

    const passResult = passwordSchema.safeParse(password);
    if (!passResult.success) {
      toast.error(passResult.error.issues[0].message);
      return;
    }

    if (password !== confirmPassword) {
      toast.error("Passwords do not match.");
      return;
    }

    setLoading(true);
    const res = await resetPasswordAction("direct", password, email);
    setLoading(false);

    if (res?.success) {
      setStep("done");
    } else {
      toast.error(res?.message || "Failed to reset password");
    }
  };

  if (step === "done") {
    return (
      <div className="w-full h-full flex flex-col p-4 md:p-8 justify-center">
        <Card className="w-full md:max-w-md bg-background border-none mx-auto shadow-none">
          <CardHeader className="my-4 text-center">
            <div className="flex justify-center mb-4">
              <CheckCircle2 className="size-12 text-green-500" />
            </div>
            <CardTitle className="text-2xl">Password Reset!</CardTitle>
            <CardDescription className="text-muted-foreground mt-2">
              Your password has been successfully reset.
              <br />
              You can now sign in with your new password.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <Button className="w-full" asChild>
              <Link href="/sign-in">Sign In</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="w-full h-full flex flex-col p-4 md:p-8 justify-center">
      <Card className="w-full md:max-w-md bg-background border-none mx-auto shadow-none animate-in fade-in duration-1000">
        <CardHeader className="my-4">
          <CardTitle className="text-2xl text-center">
            {step === "email" ? "Forgot Password" : "Set New Password"}
          </CardTitle>
          <CardDescription className="text-center text-muted-foreground">
            {step === "email"
              ? "Enter your email address to reset your password."
              : `Resetting password for ${email}`}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col">
          {step === "email" ? (
            <form onSubmit={handleSendReset} className="flex flex-col gap-6">
              <div className="grid gap-2">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  autoFocus
                  disabled={loading}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  type="email"
                  placeholder="user@example.com"
                  required
                />
              </div>
              <Button className="w-full" type="submit" disabled={loading}>
                {loading ? (
                  <Loader className="size-4 animate-spin ml-1" />
                ) : (
                  "Continue"
                )}
              </Button>
            </form>
          ) : (
            <form
              onSubmit={handleResetPassword}
              className="flex flex-col gap-6"
            >
              <div className="grid gap-2">
                <Label htmlFor="password">New Password</Label>
                <Input
                  id="password"
                  autoFocus
                  disabled={loading}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  type="password"
                  placeholder="********"
                  required
                />
                <p className="text-xs text-muted-foreground">
                  {passwordRequirementsText}
                </p>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="confirmPassword">Confirm Password</Label>
                <Input
                  id="confirmPassword"
                  disabled={loading}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  type="password"
                  placeholder="********"
                  required
                />
              </div>
              <Button className="w-full" type="submit" disabled={loading}>
                {loading ? (
                  <Loader className="size-4 animate-spin ml-1" />
                ) : (
                  "Reset Password"
                )}
              </Button>
              <Button
                variant="ghost"
                type="button"
                className="w-full"
                onClick={() => setStep("email")}
                disabled={loading}
              >
                Use a different email
              </Button>
            </form>
          )}
          <div className="my-6 text-center text-sm text-muted-foreground">
            <Link
              href="/sign-in"
              className="underline-offset-4 text-primary hover:underline"
            >
              <ArrowLeft className="size-3 inline mr-1" />
              Back to Sign In
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
