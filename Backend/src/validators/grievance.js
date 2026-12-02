import { z } from "zod";
export const grievanceSchema = z.object({
  packageId: z.string().min(1),
  category: z.enum(["PAYMENT_DELAY","RFI_INSPECTION_DELAY","DRAWING_APPROVAL_DELAY","LAND_SITE_HINDRANCE","UTILITY_SHIFTING","EXTENSION_OF_TIME","OTHER"]),
  subject: z.string().min(5).max(200),
  description: z.string().min(10),
  amount: z.coerce.number().nonnegative().optional(),
  relatedReference: z.string().max(100).optional(),
  duplicateOfId: z.string().min(1).optional()
});
