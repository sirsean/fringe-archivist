import { z } from "zod";

const attachmentVisionSchema = z.object({
  isInteresting: z.boolean(),
  interestingScore: z.number().min(0).max(1),
  artifactType: z
    .enum(["poster", "flyer", "zine", "cover", "logo", "screenshot", "photo", "illustration", "document", "other"])
    .nullable()
    .default(null),
  summary: z.string().min(1).nullable().default(null),
  labels: z.array(z.string().min(1)).max(8).default([]),
  rationale: z.string().min(1)
});

export function validateAttachmentVisionResult(payload) {
  return attachmentVisionSchema.parse(payload);
}
