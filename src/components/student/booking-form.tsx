"use client";

import { useState, FormEvent, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { buttonVariants } from "@/components/ui/button";
import { Loader2, CheckCircle2 } from "lucide-react";

export type BookingVariant = "demo" | "masterclass";

interface Props {
  variant: BookingVariant;
  defaults?: {
    fullName?: string;
    email?: string;
    contactNumber?: string;
  };
  onSubmit: (data: any) => Promise<{ success: boolean; error?: string }>;
}

export function BookingForm({ variant, defaults, onSubmit }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    const form = new FormData(e.currentTarget);
    const payload: Record<string, any> = {
      fullName: form.get("fullName"),
      chessLevel: form.get("chessLevel"),
      chessComRating: form.get("chessComRating") || null,
      fideRating: form.get("fideRating") || null,
      dateOfBirth: form.get("dateOfBirth"),
      city: form.get("city"),
      contactNumber: form.get("contactNumber"),
      whatsappNumber: form.get("whatsappNumber"),
      email: form.get("email"),
    };

    if (variant === "masterclass") {
      payload.preferredTopic = form.get("preferredTopic") || null;
    }

    startTransition(async () => {
      const result = await onSubmit(payload);
      if (!result.success) {
        setError(result.error || "Something went wrong.");
        return;
      }
      setSubmitted(true);
      router.refresh();
    });
  }

  if (submitted) {
    return (
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50 dark:bg-emerald-900/20 dark:border-emerald-700 p-8 text-center space-y-3">
        <CheckCircle2 className="w-14 h-14 text-emerald-600 dark:text-emerald-400 mx-auto" />
        <h2 className="text-xl font-bold text-emerald-800 dark:text-emerald-200">
          Booking submitted!
        </h2>
        <p className="text-sm text-emerald-700 dark:text-emerald-300">
          Our team will reach out to you soon on the contact details you provided.
        </p>
        <button
          type="button"
          onClick={() => setSubmitted(false)}
          className={buttonVariants({ variant: "secondary", size: "sm" })}
        >
          Submit another request
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <Label htmlFor="fullName">Full Name *</Label>
          <Input id="fullName" name="fullName" required defaultValue={defaults?.fullName} />
        </div>

        <div>
          <Label htmlFor="chessLevel">Chess Level *</Label>
          <Select id="chessLevel" name="chessLevel" required defaultValue="BEGINNER">
            <option value="BEGINNER">Beginner</option>
            <option value="INTERMEDIATE">Intermediate</option>
            <option value="ADVANCED">Advanced</option>
          </Select>
        </div>

        <div>
          <Label htmlFor="chessComRating">Chess.com Rating (Optional)</Label>
          <Input id="chessComRating" name="chessComRating" type="number" min={0} max={4000} />
        </div>

        <div>
          <Label htmlFor="fideRating">FIDE Rating (Optional)</Label>
          <Input id="fideRating" name="fideRating" type="number" min={0} max={4000} />
        </div>

        <div>
          <Label htmlFor="dateOfBirth">Date of Birth *</Label>
          <Input id="dateOfBirth" name="dateOfBirth" type="date" required />
        </div>

        <div>
          <Label htmlFor="city">City *</Label>
          <Input id="city" name="city" required />
        </div>

        <div>
          <Label htmlFor="contactNumber">Contact Number *</Label>
          <Input
            id="contactNumber"
            name="contactNumber"
            required
            defaultValue={defaults?.contactNumber}
          />
        </div>

        <div>
          <Label htmlFor="whatsappNumber">WhatsApp Number *</Label>
          <Input id="whatsappNumber" name="whatsappNumber" required />
        </div>

        <div className="md:col-span-2">
          <Label htmlFor="email">Email ID *</Label>
          <Input
            id="email"
            name="email"
            type="email"
            required
            defaultValue={defaults?.email}
          />
        </div>

        {variant === "masterclass" && (
          <div className="md:col-span-2">
            <Label htmlFor="preferredTopic">Preferred Topic (Optional)</Label>
            <Input
              id="preferredTopic"
              name="preferredTopic"
              placeholder="e.g. Endgame principles, Attacking play, Sicilian defence"
            />
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-lg bg-rose-50 dark:bg-rose-900/20 border border-rose-200 dark:border-rose-700 px-4 py-2 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      <button
        type="submit"
        disabled={isPending}
        className={buttonVariants({ variant: "primary", size: "md" })}
      >
        {isPending ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            Submitting...
          </>
        ) : (
          <>Submit Booking</>
        )}
      </button>
    </form>
  );
}
