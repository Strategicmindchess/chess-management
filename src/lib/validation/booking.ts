import { z } from "zod";

const baseBookingSchema = z.object({
  fullName: z.string().min(2, "Full name is required.").max(100),
  chessLevel: z.enum(["BEGINNER", "INTERMEDIATE", "ADVANCED"]),
  chessComRating: z.coerce.number().int().min(0).max(4000).optional().nullable(),
  fideRating: z.coerce.number().int().min(0).max(4000).optional().nullable(),
  dateOfBirth: z.string().min(1, "Date of birth is required."),
  city: z.string().min(2, "City is required.").max(80),
  contactNumber: z
    .string()
    .trim()
    .min(7, "Contact number is required.")
    .max(20),
  whatsappNumber: z
    .string()
    .trim()
    .min(7, "WhatsApp number is required.")
    .max(20),
  email: z.string().email("Invalid email address."),
});

export const demoBookingSchema = baseBookingSchema;
export type DemoBookingInput = z.infer<typeof demoBookingSchema>;

export const masterclassBookingSchema = baseBookingSchema.extend({
  preferredTopic: z.string().max(200).optional().nullable(),
});
export type MasterclassBookingInput = z.infer<typeof masterclassBookingSchema>;

export const demoBookingStatusValues = [
  "PENDING",
  "CONTACTED",
  "SCHEDULED",
  "COMPLETED",
  "CANCELLED",
] as const;

export const updateDemoBookingStatusSchema = z.object({
  bookingId: z.string().min(1),
  status: z.enum(demoBookingStatusValues),
  adminNote: z.string().max(500).optional().nullable(),
});

export const updateMasterclassBookingStatusSchema = updateDemoBookingStatusSchema;
