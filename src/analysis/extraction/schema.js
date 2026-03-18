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

const extractedProjectSharedFields = {
  alternateNames: z.array(z.string().min(1)).default([]),
  categories: z.array(z.string().min(1)).default([]),
  people: z.array(z.string().min(1)).default([]),
  artifacts: z.array(extractedArtifactSchema).default([]),
  timelineEvents: z.array(extractedTimelineEventSchema).default([]),
  evidenceMessageIds: z.array(z.string().min(1)).default([]),
  confidence: z.number().min(0).max(1),
  notes: z.string().nullable().default(null)
};

export const extractedProjectSchema = z.discriminatedUnion("isProject", [
  z.object({
    isProject: z.literal(false),
    projectName: z.null().default(null),
    summary: z.null().default(null),
    ...extractedProjectSharedFields
  }),
  z.object({
    isProject: z.literal(true),
    projectName: z.string().min(1),
    summary: z.string().min(1),
    ...extractedProjectSharedFields
  })
]);

export function validateExtractedProject(payload) {
  return extractedProjectSchema.parse(payload);
}
