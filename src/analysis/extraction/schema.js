import { z } from "zod";

export const extractedArtifactSchema = z.object({
  type: z.string().min(1),
  label: z.string().min(1),
  url: z.string().url()
});

export const extractedTimelineEventSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  description: z.string().min(1)
});

export const extractedProjectSchema = z
  .object({
    isProject: z.boolean(),
    projectName: z.string().min(1).nullable(),
    alternateNames: z.array(z.string().min(1)).default([]),
    summary: z.string().min(1).nullable(),
    categories: z.array(z.string().min(1)).default([]),
    people: z.array(z.string().min(1)).default([]),
    artifacts: z.array(extractedArtifactSchema).default([]),
    timelineEvents: z.array(extractedTimelineEventSchema).default([]),
    evidenceMessageIds: z.array(z.string().min(1)).default([]),
    confidence: z.number().min(0).max(1),
    notes: z.string().nullable().default(null)
  })
  .superRefine((value, ctx) => {
    if (!value.isProject) {
      return;
    }

    if (!value.projectName) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["projectName"],
        message: "projectName is required when isProject is true"
      });
    }

    if (!value.summary) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["summary"],
        message: "summary is required when isProject is true"
      });
    }
  });

export function validateExtractedProject(payload) {
  return extractedProjectSchema.parse(payload);
}
